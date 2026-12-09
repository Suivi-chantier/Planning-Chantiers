#!/usr/bin/env python3
"""Cas des variantes 3B versionnées de Profero Plan (projet « Division de bâtiments », tâche 14).

Fait tourner le VRAI Profero Plan (API FastAPI + persistance des variantes, base SQLite temporaire jetée à la
fin) sur les scénarios de ses tests (`test_redistribution_api.py`, `test_rt2.py`) et sur quelques variantes, et
enregistre, étape par étape :

- `scenarios` : création d'une variante depuis un scénario 3A, générateur mode B, aperçu, opérations
  (acceptées ou refusées), annuler, rétablir, sauvegarder, conflits de version, lecture, comparaison au relevé
  courant et rebasage (aperçu, refus, application). Pour chaque étape : la requête, la réponse de l'API et
  TOUT ce que Profero Plan a lu en base pour la calculer (environnement du niveau : plan, niveau, statut,
  paramètres, gamme, relevé, poids ; bases de calcul ; états du plan comparés ; fiches du relevé ; versions du
  plan ; réglages des règles PRO ; scénario 3A de départ), puis la variante telle qu'elle est en base après
  l'étape (toutes ses révisions). Le JavaScript rejoue chaque étape à partir de ces entrées ;
- `fonctions` : fonctions pures du rebasage (`plan_changes`, `references`, `conflicts`,
  `apply_attribute_updates`, `uses_to_review`) sur des plans construits en mémoire (cas de `test_rt2.py` et
  variantes : murs, pièces ajoutées, contraintes ajoutées, supprimées, modifiées) ;
- `bilans` : règles non évaluables et existence d'une variante pour le bilan de préparation
  (`survey.service._rules_not_evaluable`, `_latest_variant`), avec leurs entrées interceptées.

Exemple issu des tests, données fictives : plans synthétiques de Profero Plan, aucun chantier réel.

Usage (même environnement Python que generer_references.py) :

    <venv>/bin/python tests/division/redecoupage/generer_cas_redecoupage.py /chemin/vers/Planning-chantier

Sortie : tests/division/redecoupage/cas-redecoupage.json (identique d'une exécution à l'autre : identifiants tirés
au hasard remplacés par des compteurs « id-0001 », « ctr-0001 », « lot-0001 », horodatages retirés). La règle de
départage du générateur 3A (departage_3a.py, décision de François du 09/12/2026) est appliquée comme pour les
autres références. Le dépôt Profero Plan n'est pas modifié.
"""

import copy
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI.parent))

from generer_references import Depot, charger_profero, ecrire, norm  # noqa: E402

FORMAT = "division-redecoupage/1"
HORODATAGES = ("created_at", "updated_at")


class Compteur:
    def __init__(self, prefixe: str) -> None:
        self.prefixe, self.n = prefixe, 0

    def uuid4(self) -> str:
        self.n += 1
        return f"{self.prefixe}-{self.n:04d}"


def identifiants_deterministes() -> None:
    import app.domain.plan_state as ps
    import app.persistence.models as models
    import app.persistence.redistribution as red
    ps.uuid = Compteur("ctr")
    models.uuid = Compteur("id")
    red.uuid = Compteur("lot")


def sans_horodatage(x: Any) -> Any:
    if isinstance(x, dict):
        return {k: sans_horodatage(v) for k, v in x.items() if k not in HORODATAGES}
    if isinstance(x, list):
        return [sans_horodatage(v) for v in x]
    return x


def etat_plan(st) -> dict[str, Any]:
    return {"objects": copy.deepcopy(st.objects), "constraints": copy.deepcopy(st.constraints)}


# ---------------------------------------------------------------------------------------------- banc

class Banc:
    """Profero Plan complet sur une base SQLite temporaire (schéma des migrations, comme ses tests)."""

    def __init__(self, dossier: Path) -> None:
        from fastapi.testclient import TestClient

        from app.config import settings
        from app.main import app
        from app.persistence import db
        from tests.conftest import migrate
        settings.storage_dir = str(dossier / "storage")
        url = f"sqlite:///{dossier / 'redecoupage.db'}"
        migrate(url)
        db.configure(url)
        self.db = db
        self.api = TestClient(app)

    def session(self):
        return self.db._session_factory()


class Lectures:
    """Intercepte, pendant un appel de l'API, ce que la persistance des variantes lit en base."""

    def __init__(self, depot: Depot) -> None:
        self.depot = depot

    def __enter__(self):
        import app.persistence.redistribution as red
        self.red = red
        self.orig = {k: getattr(red, k) for k in ("build_env", "_env", "basis", "compare", "_sheet_data", "_scenario_base")}
        self.envs: list[dict[str, Any]] = []
        self.bases: list[dict[str, Any]] = []
        self.comparaisons: list[dict[str, Any]] = []
        self.fiches: list[dict[str, Any]] = []
        self.scenarios: list[dict[str, Any]] = []
        dernier: dict[str, Any] = {}
        o = self.orig

        def build_env(state, level, status, gp, tier):
            env = o["build_env"](state, level, status, gp, tier)
            dernier.update(plan=etat_plan(state), niveau=level.model_dump(mode="json"), statut=copy.deepcopy(status),
                           generation=gp.model_dump(mode="json"), gamme=tier.model_dump(mode="json"))
            return env

        def _env(s, project_id, level_id, plan_version, rp):
            dernier.clear()
            env, w, pv = o["_env"](s, project_id, level_id, plan_version, rp)
            self.envs.append(self.depot({**dernier, "survey": copy.deepcopy(env.survey), "poids": w.model_dump(mode="json")}))
            return env, w, pv

        def basis(s, project_id, level_id, plan_version):
            b = o["basis"](s, project_id, level_id, plan_version)
            if b not in self.bases:
                self.bases.append(copy.deepcopy(b))
            return b

        def compare(s, v, cur=None):
            r = o["compare"](s, v, cur)
            self.comparaisons.append({"plan_ancien": self.depot(etat_plan(r["old_state"])),
                                      "plan_nouveau": self.depot(etat_plan(r["new_state"])),
                                      "version_plan_recente": r["latest_pv"].version})
            return r

        def _sheet_data(s, pid, scope, tid, version):
            data, al = o["_sheet_data"](s, pid, scope, tid, version)
            f = {"scope": scope, "version": version, "data": copy.deepcopy(data), "alignment": copy.deepcopy(al)}
            if f not in self.fiches:
                self.fiches.append(f)
            return data, al

        def _scenario_base(s, project_id, scenario_id):
            sc, run, units, circs = o["_scenario_base"](s, project_id, scenario_id)
            self.scenarios.append({"scenario_id": sc.id, "label": sc.label, "units": copy.deepcopy(units),
                                   "circulations": copy.deepcopy(circs), "run_params": copy.deepcopy(run.params)})
            return sc, run, units, circs

        red.build_env, red._env, red.basis, red.compare = build_env, _env, basis, compare
        red._sheet_data, red._scenario_base = _sheet_data, _scenario_base
        return self

    def __exit__(self, *exc):
        for k, f in self.orig.items():
            setattr(self.red, k, f)
        return False

    def entrees(self) -> dict[str, Any]:
        out: dict[str, Any] = {"environnements": self.envs, "bases": self.bases}
        if self.comparaisons:
            out["comparaisons"] = self.comparaisons
        if self.fiches:
            out["fiches"] = self.fiches
        if self.scenarios:
            out["scenarios"] = self.scenarios
        return out


def instantane(banc, depot: Depot, vid: str) -> dict[str, Any]:
    """La variante telle qu'elle est en base (toutes ses révisions), au format du module JavaScript."""
    from sqlalchemy import select

    from app.persistence.models import RedistributionVariant, ScenarioRevision
    with banc.session() as s:
        v = s.get(RedistributionVariant, vid)
        revs = s.scalars(select(ScenarioRevision).where(ScenarioRevision.variant_id == vid)
                         .order_by(ScenarioRevision.revision)).all()
        return {
            "id": v.id, "level_id": v.level_id, "source_scenario_id": v.source_scenario_id, "plan_version": v.plan_version,
            "state_version": v.state_version, "label": v.label, "origin": v.origin, "batch_id": v.batch_id, "rank": v.rank,
            "template": v.template, "params": v.params, "version": v.version, "current_revision": v.current_revision,
            "redo_stack": list(v.redo_stack or []), "saved_revision": v.saved_revision,
            "revisions": [{"revision": r.revision, "parent_revision": r.parent_revision, "operation": r.operation,
                           "state": depot(r.state), "ordre": ordre_cles(r.state), "evaluation": depot(r.evaluation),
                           "issues": r.issues, "basis": r.basis}
                          for r in revs]}


def ordre_cles(state: dict[str, Any]) -> dict[str, list[str]]:
    """Ordre d'insertion des dictionnaires de l'état (les JSON de référence trient les clés ; l'ordre compte,
    par exemple pour les correspondances pièces source -> espaces du rebasage)."""
    return {k: list(state[k]) for k in ("spaces", "circulations", "partitions", "doors", "assignments", "uses",
                                         "use_status", "use_review") if isinstance(state.get(k), dict)}


def contexte_niveau(banc, pid: str, lid: str) -> dict[str, Any]:
    """Versions du plan du niveau et réglages des règles PRO (lus en base par annuler / rétablir et le rebasage)."""
    from sqlalchemy import select

    from app.persistence.models import PlanVersion, ProRuleConfigRow
    with banc.session() as s:
        pvs = s.scalars(select(PlanVersion).where(PlanVersion.project_id == pid, PlanVersion.level_id == lid)
                        .order_by(PlanVersion.version)).all()
        row = s.scalars(select(ProRuleConfigRow).where(ProRuleConfigRow.project_id == pid)
                        .order_by(ProRuleConfigRow.version.desc())).first()
        return {"versions_plan": {str(p.version): p.state_version or p.version for p in pvs},
                "version_plan_recente": max(p.version for p in pvs) if pvs else None,
                "reglages_pro": copy.deepcopy(row.settings) if row else {}}


class Scenario:
    """Suite d'étapes sur des variantes d'un même niveau."""

    def __init__(self, banc, depot: Depot, nom: str, source: str, pid: str, lid: str) -> None:
        self.banc, self.depot, self.pid, self.lid = banc, depot, pid, lid
        self.doc: dict[str, Any] = {"nom": nom, "source": source, "depart": {}, "etapes": []}

    @property
    def api(self):
        return self.banc.api

    def depart(self, vid: str) -> None:
        """Variante existante (créée hors du parcours enregistré) : point de départ du rejeu JavaScript."""
        self.doc["depart"][vid] = instantane(self.banc, self.depot, vid)

    def etape(self, action: str, methode: str, url: str, corps: dict[str, Any] | None, variantes: list[str] | None = None,
              note: str | None = None) -> dict[str, Any]:
        with Lectures(self.depot) as lu:
            r = self.api.post(url, json=corps) if methode == "POST" else self.api.get(url)
        rep = r.json()
        ids = list(variantes or [])
        if action in ("creer",) and r.status_code < 300:
            ids = [rep["id"]]
        if action == "generer" and r.status_code < 300:
            ids = [v["id"] for v in rep["variants"]]
        e = {"action": action, "requete": corps, "statut_http": r.status_code, "variantes": ids,
             "entrees": {**lu.entrees(), **contexte_niveau(self.banc, self.pid, self.lid)},
             "attendu": sans_horodatage(rep),
             "apres": {vid: instantane(self.banc, self.depot, vid) for vid in ids}}
        if note:
            e["note"] = note
        self.doc["etapes"].append(e)
        return rep

    def contexte(self, description: str) -> None:
        """Changement du plan, du niveau ou du relevé (hors variantes) : pas de rejeu, seulement noté."""
        self.doc["etapes"].append({"action": "contexte", "note": description})

    # raccourcis ------------------------------------------------------------------------------
    def creer(self, sc_id: str, corps: dict[str, Any]):
        return self.etape("creer", "POST", f"/api/projects/{self.pid}/scenarios/{sc_id}/variants", corps)

    def lire(self, v):
        return self.etape("lire", "GET", f"/api/projects/{self.pid}/variants/{v['id']}", None, [v["id"]])

    def apercu(self, v, op):
        return self.etape("apercu", "POST", f"/api/projects/{self.pid}/variants/{v['id']}/preview", op, [v["id"]])

    def op(self, v, op, base=None):
        return self.etape("operation", "POST", f"/api/projects/{self.pid}/variants/{v['id']}/operations",
                          {"op": op, "base_version": v["version"] if base is None else base}, [v["id"]])

    def annuler(self, v, base=None):
        return self.etape("annuler", "POST", f"/api/projects/{self.pid}/variants/{v['id']}/undo",
                          {"base_version": v["version"] if base is None else base}, [v["id"]])

    def retablir(self, v, base=None):
        return self.etape("retablir", "POST", f"/api/projects/{self.pid}/variants/{v['id']}/redo",
                          {"base_version": v["version"] if base is None else base}, [v["id"]])

    def sauver(self, v, label=None, base=None):
        return self.etape("sauvegarder", "POST", f"/api/projects/{self.pid}/variants/{v['id']}/save",
                          {"base_version": v["version"] if base is None else base, "label": label}, [v["id"]])

    def apercu_rebasage(self, v, resolutions=None):
        return self.etape("apercu_rebasage", "POST", f"/api/projects/{self.pid}/variants/{v['id']}/rebase/preview",
                          {"resolutions": resolutions or {}}, [v["id"]])

    def rebaser(self, v, p, confirm=True, resolutions=None, base=None, token=None):
        return self.etape("rebasage", "POST", f"/api/projects/{self.pid}/variants/{v['id']}/rebase",
                          {"base_version": v["version"] if base is None else base, "token": token or p["token"],
                           "confirm": confirm, "resolutions": resolutions or {}}, [v["id"]])


# ---------------------------------------------------------------------------------------------- parcours

def plan_ops(api, pid, lid, operations):
    plan = api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()
    r = api.post(f"/api/projects/{pid}/levels/{lid}/plan/operations",
                 json={"base_version": plan["version"]["version"], "operations": operations})
    assert r.status_code == 201, r.text
    return r.json()


def nouveau_niveau(api, nom="Projet A"):
    p = api.post("/api/projects", json={"name": nom}).json()
    b = api.post(f"/api/projects/{p['id']}/buildings", json={"label": "Bât. A"}).json()
    lv = api.post(f"/api/projects/{p['id']}/buildings/{b['id']}/levels", json={"label": "RDC"}).json()
    return p["id"], lv["id"]


def plateau_prepare(api, pid, lid, verrouiller=False):
    """_setup de test_redistribution_api : plateau importé, saisie, géométrie validée, génération 3A (graine 1)."""
    from tests.conftest import plateau_dxf, plateau_operations
    r = api.post(f"/api/projects/{pid}/levels/{lid}/sources", files={"file": ("plateau.dxf", plateau_dxf())})
    assert r.status_code == 201, r.text
    plan = api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()
    rooms = {o["layer"].removeprefix("Piece__"): o["stable_id"] for o in plan["objects"] if o["element_type"] == "ROOM"}
    ops = plateau_operations(rooms)
    if verrouiller:
        ops = ops + [{"op": "set_locked", "stable_id": rooms["L1"], "locked": True}]
    r = api.post(f"/api/projects/{pid}/levels/{lid}/plan/operations",
                 json={"base_version": plan["version"]["version"], "operations": ops})
    assert r.status_code == 201, r.text
    v = r.json()["version"]["version"]
    assert api.post(f"/api/projects/{pid}/levels/{lid}/validations/geometry",
                    json={"base_version": v, "scale_confirmed": True}).status_code == 201
    run = api.post(f"/api/projects/{pid}/levels/{lid}/generation/runs",
                   json={"seed": 1, **({"n_min": 1} if verrouiller else {})}).json()
    assert run["status"] == "COMPLETED", run["diagnostics"]
    return rooms, run["scenarios"]


def parcours_api(banc, depot) -> list[dict[str, Any]]:
    api = banc.api
    out = []
    # --- test_copie_de_travail / test_cycle_complet / test_operation_refusee / test_transformations_composees
    pid, lid = nouveau_niveau(api)
    rooms, scs = plateau_prepare(api, pid, lid)
    sc = Scenario(banc, depot, "cycle complet : copie de travail, opérations, annuler, rétablir, sauvegarder",
                  "test_redistribution_api.py (cycle complet, opération refusée, transformations composées)", pid, lid)
    v = sc.creer(scs[0]["id"], {"label": "Essai"})
    L1, L2 = rooms["L1"], rooms["L2"]
    sc.apercu(v, {"op": "split_space", "space_id": L1, "line": [[0, 6.6], [7, 6.6]]})
    v = sc.op(v, {"op": "split_space", "space_id": L1, "line": [[0, 6.6], [7, 6.6]]})
    (pid1,) = v["state"]["partitions"]
    v = sc.op(v, {"op": "add_door", "line": [[3.5, 6.4], [3.5, 6.8]]})
    v = sc.op(v, {"op": "move_partition", "partition_id": pid1, "offset_m": 1.0})
    ((_, door),) = v["state"]["doors"].items()
    d = sc.op(v, {"op": "delete_partition", "partition_id": door["wall_ref"]})
    v = sc.annuler(d)
    u = sc.annuler(v)
    rd = sc.retablir(u)
    sc.annuler(rd, base=1)  # conflit de version : 409, rien n'est écrasé
    sv = sc.sauver(rd, "V1")
    sc.lire(sv)
    sv = sc.retablir(sv)  # rétablit la suppression de cloison annulée plus haut
    sc.retablir(sv)  # rien à rétablir
    sc.op(sv, {"op": "split_space", "space_id": L2, "line": [[7.12, 1.6], [7.12, 11.6]]})  # espace résiduel
    sc.op(sv, {"op": "create_circulation", "polygon": [[6, 2], [8, 2], [8, 3], [6, 3], [6, 2]]})  # traverse un mur
    sc.op(sv, {"op": "split_even", "space_id": "inconnu", "parts": 2})  # introuvable
    sc.apercu(sv, {"op": "corridor_cells", "space_id": L2, "parts": 2})
    v2 = sc.op(sv, {"op": "split_with_door", "space_id": L2})
    sc.apercu(v2, {"op": "corridor_cells", "space_id": L2, "parts": 3})
    sc.apercu(v2, {"op": "delete_partition", "partition_id": "inconnue"})
    w = v2
    for _ in range(10):
        if not w["can_undo"]:
            break
        w = sc.annuler(w)
    sc.annuler(w)  # rien à annuler
    v3 = sc.op(w, {"op": "split_even", "space_id": L1, "parts": 3})  # nouvelle branche : pile de rétablissement vidée
    v3 = sc.op(v3, {"op": "assign", "space_id": sorted(v3["state"]["spaces"])[0], "lot": "Z"})
    sc.sauver(v3, None)
    out.append(sc.doc)

    # --- deuxième variante du même scénario, paramètres explicites, et générateur mode B
    sc = Scenario(banc, depot, "générateur mode B et copie avec paramètres explicites",
                  "test_redistribution_api.py (générateur mode B, isolation)", pid, lid)
    sc.creer(scs[1]["id"] if len(scs) > 1 else scs[0]["id"],
             {"label": None, "params": {"partition_thickness_m": 0.1, "corridor_width_m": 1.4}})
    res = sc.etape("generer", "POST", f"/api/projects/{pid}/levels/{lid}/redistribution/generate", {"scenario_id": scs[0]["id"]})
    g = res["variants"][0]
    g = sc.op(g, {"op": "set_use", "space_id": sorted(g["state"]["spaces"])[0], "use": "BEDROOM"})
    sc.etape("generer", "POST", f"/api/projects/{pid}/levels/{lid}/redistribution/generate",
             {"scenario_id": None, "params": {"max_variants": 2, "templates": ["SPLIT"]}})
    out.append(sc.doc)

    # --- test_piece_verrouillee_refusee_423
    pid, lid = nouveau_niveau(api, "Verrou")
    rooms, scs = plateau_prepare(api, pid, lid, verrouiller=True)
    sc = Scenario(banc, depot, "pièce verrouillée : découpe refusée", "test_redistribution_api.py (pièce verrouillée)", pid, lid)
    v = sc.creer(scs[0]["id"], {})
    sc.op(v, {"op": "split_even", "space_id": rooms["L1"], "parts": 2})
    sc.apercu(v, {"op": "split_space", "space_id": rooms["L1"], "line": [[0, 6.6], [7, 6.6]]})
    out.append(sc.doc)
    return out


def contraintes(api, pid, lid, t):
    return [c for c in api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()["constraints"] if c["type"] == t]


def ctx_rt2(banc, depot, nom, source):
    """Fixture `ctx` de test_rt2 : plateau, lot A redécoupé, affectation proposée ; usages confirmés, cuisine verrouillée."""
    from tests.test_assistant import setup
    api = banc.api
    pid, lid, _base, props = setup(api)
    sc = Scenario(banc, depot, nom, source, pid, lid)
    v = api.get(f"/api/projects/{pid}/variants/{props[0]['id']}").json()
    sc.depart(v["id"])
    v = sc.op(v, {"op": "confirm_uses"})
    kitchen = next(k for k, u in v["state"]["uses"].items() if u in ("KITCHEN", "LIVING_KITCHEN"))
    v = sc.op(v, {"op": "lock_use", "space_id": kitchen})
    return api, pid, lid, sc, v, kitchen


def parcours_rt2(banc, depot) -> list[dict[str, Any]]:
    out = []
    # --- test_chute_deplacee_sans_geometrie_rebasage_complet
    api, pid, lid, sc, v, kitchen = ctx_rt2(banc, depot, "chute déplacée : rebasage complet, annuler, rétablir",
                                            "test_rt2.py (chute déplacée sans géométrie)")
    stack = contraintes(api, pid, lid, "SOIL_STACK")[0]
    plan_ops(api, pid, lid, [{"op": "update_constraint", "stable_id": stack["stable_id"],
                              "geometry": {"type": "Point", "coordinates": [6.8, 11.2]}}])
    sc.contexte("chute EU/EV déplacée au nord (6,8 ; 11,2)")
    v = sc.lire(v)
    p = sc.apercu_rebasage(v)
    nv = sc.rebaser(v, p)
    u = sc.annuler(nv)
    rd = sc.retablir(u)
    sc.op(rd, {"op": "review_uses"})
    out.append(sc.doc)

    # --- test_fenetre_ajoutee_et_porte_deconfirmee
    api, pid, lid, sc, v, _k = ctx_rt2(banc, depot, "fenêtre ajoutée, porte déconfirmée : réévaluation honnête",
                                       "test_rt2.py (fenêtre ajoutée et porte déconfirmée)")
    plan_ops(api, pid, lid, [{"op": "add_constraint", "type": "WINDOW", "existence": "EXISTING", "values": {"width_m": 1},
                              "geometry": {"type": "LineString", "coordinates": [[6.99, 7.2], [6.99, 8.2]]}}])
    sc.contexte("fenêtre ajoutée (mur est du lot A)")
    sc.apercu_rebasage(v)
    door = next(c for c in contraintes(api, pid, lid, "INTERIOR_DOOR") if c["geometry"]["coordinates"][0][0] == 0.6)
    plan_ops(api, pid, lid, [{"op": "update_constraint", "stable_id": door["stable_id"], "confirmation": "OBSERVED"}])
    sc.contexte("porte intérieure (x 0,6) repassée « observée »")
    p = sc.apercu_rebasage(v)
    sc.rebaser(v, p)
    out.append(sc.doc)

    # --- test_hauteur_du_niveau_et_fiche_de_releve
    api, pid, lid, sc, v, _k = ctx_rt2(banc, depot, "hauteur du niveau et fiche de relevé",
                                       "test_rt2.py (hauteur du niveau et fiche de relevé)")
    api.patch(f"/api/projects/{pid}/levels/{lid}", json={"ceiling_height_m": 2.2})
    api.put(f"/api/projects/{pid}/survey/LEVEL/{lid}", json={"base_version": 0, "data": {
        "windows_survey_complete": {"value": True}, "target_units": {"value": 2}}})
    sc.contexte("hauteur sous plafond 2,2 m ; fiche du niveau : relevé des fenêtres exhaustif, 2 logements visés")
    v = sc.lire(v)
    p = sc.apercu_rebasage(v)
    nv = sc.rebaser(v, p)
    bid = api.get(f"/api/projects/{pid}/buildings").json()[0]["id"]
    api.put(f"/api/projects/{pid}/survey/BUILDING/{bid}", json={"base_version": 0, "data": {"heating": {"value": "COLLECTIF"}}})
    api.put(f"/api/projects/{pid}/survey/LEVEL/{lid}", json={"base_version": 1, "data": {
        "windows_survey_complete": {"value": False}, "stacks_survey_complete": {"value": True}}})
    api.patch(f"/api/projects/{pid}/levels/{lid}", json={"elevation_m": 3.0, "floor_thickness_m": 0.25})
    l2 = api.post(f"/api/projects/{pid}/buildings/{bid}/levels", json={"label": "R+4", "elevation_m": 6.0}).json()["id"]
    api.put(f"/api/projects/{pid}/survey/LEVEL/{l2}", json={"base_version": 0, "alignment": {"reference_level_id": lid}})
    sc.contexte("fiche du bâtiment, fiche du niveau modifiée, altitude et plancher du niveau, second niveau rattaché")
    nv = sc.lire(nv)
    p = sc.apercu_rebasage(nv)
    sc.rebaser(nv, p)
    out.append(sc.doc)

    # --- test_refus_conflit_confirmation_et_concurrence
    api, pid, lid, sc, v, _k = ctx_rt2(banc, depot, "refus : confirmation, concurrence, relevé modifié, conflit",
                                       "test_rt2.py (refus, conflit, confirmation et concurrence)")
    stack = contraintes(api, pid, lid, "SOIL_STACK")[0]
    plan_ops(api, pid, lid, [{"op": "update_constraint", "stable_id": stack["stable_id"], "values": {"diameter_mm": 100}}])
    sc.contexte("diamètre de la chute renseigné (100 mm)")
    p = sc.apercu_rebasage(v)
    sc.rebaser(v, p, confirm=False)
    sc.rebaser(v, p, base=v["version"] - 1)
    plan_ops(api, pid, lid, [{"op": "set_comment", "stable_id": stack["stable_id"], "comment": "vu sur place"}])
    sc.contexte("commentaire ajouté sur la chute")
    sc.rebaser(v, p)  # relevé modifié depuis l'aperçu
    sc.apercu_rebasage(v)
    plan = api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()
    l2 = next(o["stable_id"] for o in plan["objects"] if o["layer"] == "Piece__L2")
    plan_ops(api, pid, lid, [{"op": "classify", "stable_id": l2, "element_type": None}])
    sc.contexte("pièce source L2 reclassée (n'est plus une pièce)")
    p3 = sc.apercu_rebasage(v)
    sc.rebaser(v, p3)
    out.append(sc.doc)

    # --- test_rien_a_actualiser_et_isolation
    api, pid, lid, sc, v, _k = ctx_rt2(banc, depot, "rien à actualiser", "test_rt2.py (rien à actualiser)")
    p = sc.apercu_rebasage(v)
    sc.rebaser(v, p)
    out.append(sc.doc)

    # --- variantes : pièce ajoutée (résolution explicite), mur qualifié porteur
    api, pid, lid, sc, v, _k = ctx_rt2(banc, depot, "fenêtre et tableau électrique ajoutés au relevé",
                                       "test_rt2.py (variante : ajouts informatifs et réévalués, par l'API)")
    plan_ops(api, pid, lid, [{"op": "add_constraint", "type": "WINDOW", "existence": "EXISTING", "values": {"width_m": 0.9},
                              "geometry": {"type": "LineString", "coordinates": [[10, 11.65], [10.9, 11.65]]}},
                             {"op": "add_constraint", "type": "ELECTRICAL", "existence": "EXISTING",
                              "geometry": {"type": "Point", "coordinates": [1, 1]}, "values": {"kind": "TABLEAU"}}])
    sc.contexte("fenêtre au nord du lot B et tableau électrique ajoutés")
    p = sc.apercu_rebasage(v)
    sc.rebaser(v, p, resolutions={})
    out.append(sc.doc)
    return out


# ---------------------------------------------------------------------------------------------- fonctions pures

def fonctions(depot) -> list[dict[str, Any]]:
    from app.domain.tiers import default_config
    from app.generator.model import GenerationParams
    from app.redistribution.context import build_env, initial_state
    from app.redistribution.evaluate import evaluate as ev3
    from app.redistribution.rebase import apply_attribute_updates, conflicts, plan_changes, references
    from tests.test_redistribution_engine import LEVEL, OK, W, plateau

    def env_entree(b, tier="EQUILIBREE"):
        env = build_env(b.st, LEVEL, OK, GenerationParams(), getattr(default_config(), tier))
        return env, depot({"plan": etat_plan(b.st), "niveau": LEVEL.model_dump(mode="json"), "statut": OK,
                           "generation": GenerationParams().model_dump(mode="json"),
                           "gamme": getattr(default_config(), tier).model_dump(mode="json"),
                           "survey": copy.deepcopy(env.survey), "poids": W.model_dump(mode="json")})

    def lots(env):
        st = initial_state(env)
        st["assignments"] = {"L1": "A", "L2": "B"}
        return st

    out = []

    def cas(nom, old, new, st, resolutions=None, env_new=None, env_old=None):
        ch = plan_changes(old.st, new.st)
        cf = conflicts(st, ch, new.st)
        c = {"nom": nom, "plan_ancien": depot(etat_plan(old.st)), "plan_nouveau": depot(etat_plan(new.st)),
             "etat": depot(st), "resolutions": resolutions or {},
             "attendu": {"changements": ch, "references": references(st), "conflits": cf}}
        if all(x["resolvable"] and (resolutions or {}).get(x["id"]) in x["resolutions"] for x in cf):
            c["attendu"]["mises_a_jour"] = depot(apply_attribute_updates(st, new.st, resolutions or {}, cf))
        if env_old is not None:
            (eo, ko), (en, kn) = env_old, env_new
            c["env_ancien"], c["env_nouveau"] = ko, kn
            c["attendu"]["evaluations"] = [depot(ev3(st, eo, W)), depot(ev3(st, en, W))]
        out.append(c)

    # test_mur_porteur_qualifie_validite_et_mur_reference_modifie_conflit
    old = plateau("NON_BEARING")
    new = copy.deepcopy(old)
    new.st.constraints["ws-W"]["values"]["status"] = "BEARING"
    eo = env_entree(old, "AMBITIEUSE")
    st = lots(eo[0])
    st["removed_walls"] = ["W"]
    cas("mur qualifié porteur, mur supprimé par la variante", old, new, st, env_old=eo, env_new=env_entree(new, "AMBITIEUSE"))
    moved = copy.deepcopy(new)
    fp = moved.st.objects["W"]["properties"]["footprint_m"]
    moved.st.objects["W"]["properties"]["footprint_m"] = [[x + 0.5, y] for x, y in fp]
    cas("mur déplacé alors que la variante le supprime", old, moved, st)
    cas("mur déplacé, non utilisé par la variante", old, moved, lots(eo[0]))
    cas("mur déplacé, non utilisé, accepté", old, moved, lots(eo[0]), {"wall:W": "ACCEPT"})
    # test_piece_ajoutee_resolution_explicite_sans_repositionnement
    old = plateau()
    eo = env_entree(old)
    st = lots(eo[0])
    new = copy.deepcopy(old)
    new.room("L3", 14.2, 0, 18, 5)
    cas("pièce ajoutée, sans résolution", old, new, st)
    cas("pièce ajoutée comme espace non affecté", old, new, st, {"room:L3": "ADD_AS_UNASSIGNED"},
        env_old=eo, env_new=env_entree(new))
    over = copy.deepcopy(old)
    over.room("L4", 6, 5, 9, 8)
    cas("pièce ajoutée qui chevauche la variante", old, over, st, {"room:L4": "ADD_AS_UNASSIGNED"})
    # variantes : pièce source supprimée, reclassée, modifiée ; contraintes ajoutées, supprimées, modifiées
    rem = copy.deepcopy(old)
    del rem.st.objects["L2"]
    cas("pièce source supprimée", old, rem, st)
    cl = copy.deepcopy(old)
    cl.st.objects["L1"]["classification"] = "PROPOSED"
    cl.st.objects["C"]["locked"] = True
    cas("pièce reclassée « proposée », couloir verrouillé", old, cl, st, env_old=eo, env_new=env_entree(cl))
    gm = copy.deepcopy(old)
    g = gm.st.objects["L2"]["geometry"]
    g["coordinates"] = [[[x + (1e-8 if x > 10 else 0), y] for x, y in g["coordinates"][0]]]
    cas("pièce source modifiée à 1e-8 m près (même géométrie)", old, gm, st)
    gm2 = copy.deepcopy(old)
    g = gm2.st.objects["L2"]["geometry"]
    g["coordinates"] = [[[x + (0.2 if x > 10 else 0), y] for x, y in g["coordinates"][0]]]
    cas("pièce source agrandie", old, gm2, st)
    cs = copy.deepcopy(old)
    k = next(k for k, c in cs.st.constraints.items() if c["type"] == "INTERIOR_DOOR")
    cs.st.constraints[k]["confirmation"] = "OBSERVED"
    cs.st.constraints[k]["comment"] = "à vérifier"
    e = next(k for k, c in cs.st.constraints.items() if c["type"] == "ENTRANCE")
    cs.st.constraints[e]["geometry"] = {"type": "Point", "coordinates": [-0.1, 0.8]}
    z = next(k for k, c in cs.st.constraints.items() if c["type"] == "CORRIDOR")
    del cs.st.constraints[z]
    cs.st.constraints["ctr-x1"] = {"type": "SOIL_STACK", "geometry": {"type": "Point", "coordinates": [6.8, 2.0]},
                                   "target_stable_id": None, "values": {"kind": "EU", "diameter_mm": 100.0},
                                   "existence": "EXISTING", "confirmation": "CONFIRMED", "locked": False, "comment": None}
    cs.st.constraints["ctr-x2"] = {"type": "ELECTRICAL", "geometry": {"type": "Point", "coordinates": [1, 1]},
                                   "target_stable_id": None, "values": {"kind": "TABLEAU"},
                                   "existence": "EXISTING", "confirmation": "PROPOSED", "locked": False, "comment": None}
    cas("contraintes : porte observée, entrée déplacée, couloir supprimé, chute et tableau ajoutés", old, cs, st,
        env_old=eo, env_new=env_entree(cs))
    cv = copy.deepcopy(cs)
    cv.st.constraints["ctr-x1"]["values"] = {"kind": "EU", "diameter_mm": 125.0, "material": "PVC"}
    cv.st.constraints["ctr-x1"]["existence"] = "PLANNED"
    cv.st.constraints["ctr-x1"]["locked"] = True
    cv.st.constraints["ctr-x2"]["comment"] = "tableau neuf"
    cas("contraintes : valeurs, existence, verrou, commentaire seul", cs, cv, st)
    dr = copy.deepcopy(old)
    st2 = lots(eo[0])
    st2["doors"] = {"dr-1": {"line": [[7, 5], [7.1, 5]], "kind": "IN_EXISTING_WALL", "wall_ref": "W", "width_m": 0.9},
                    "dr-2": {"line": [[3, 5], [3, 6]], "kind": "IN_NEW_PARTITION", "wall_ref": None, "width_m": 0.9}}
    del dr.st.objects["W"]
    cas("mur percé par une porte de la variante, supprimé du relevé", old, dr, st2)
    return out


# ---------------------------------------------------------------------------------------------- bilans

def bilans(banc, depot) -> list[dict[str, Any]]:
    """_rules_not_evaluable et _latest_variant (bilan de préparation), entrées interceptées."""
    import app.survey.service as svc
    from tests.test_assistant import setup
    api = banc.api
    out = []

    def b(nom, pid, lid):
        lu: dict[str, Any] = {}
        orig = {"rne": svc._rules_not_evaluable, "lv": svc._latest_variant}

        def latest(s, p, l):
            v = orig["lv"](s, p, l)
            if p == pid and l == lid and "variante" not in lu:
                lu["variante"] = None if v is None else {"id": v.id, "label": v.label}
            return v

        def rne(s, p, l):
            from app.persistence import redistribution as rsvc
            with Lectures(depot) as lec:
                r = orig["rne"](s, p, l)
            lu["envs"] = lec.envs
            v = orig["lv"](s, p, l)
            if v is not None:
                cur = rsvc._revision(s, v)
                lu["revision"] = {"state": depot(cur.state), "evaluation": depot(cur.evaluation)}
            from sqlalchemy import select

            from app.persistence.models import Level, ProRuleConfigRow
            row = s.scalars(select(ProRuleConfigRow).where(ProRuleConfigRow.project_id == p)
                            .order_by(ProRuleConfigRow.version.desc())).first()
            lu["reglages_pro"] = copy.deepcopy(row.settings) if row else {}
            autres = []
            for olv in s.scalars(select(Level).where(Level.project_id == p, Level.id != l)).all():
                ov = orig["lv"](s, p, olv.id)
                if ov is not None:
                    autres.append({"elevation_m": olv.elevation_m, "state": depot(rsvc._revision(s, ov).state), "level_id": olv.id})
            lu["autres"] = autres
            lu["attendu"] = r
            return r

        svc._rules_not_evaluable, svc._latest_variant = rne, latest
        try:
            api.get(f"/api/projects/{pid}/levels/{lid}/survey/readiness")
        finally:
            svc._rules_not_evaluable, svc._latest_variant = orig["rne"], orig["lv"]
        out.append({"nom": nom, "entrees": {k: lu.get(k) for k in ("variante", "revision", "envs", "reglages_pro", "autres")},
                    "attendu": {"a_variante": lu.get("variante") is not None, "regles_non_evaluables": lu.get("attendu")}})

    pid, lid = nouveau_niveau(api, "Bilan")
    plateau_prepare(api, pid, lid)
    b("plateau préparé, aucune variante : plan sans affectation", pid, lid)
    pid, lid, _base, props = setup(api)
    b("plateau du test des usages : dernière variante (affectation proposée)", pid, lid)
    api.put(f"/api/projects/{pid}/pro-rules", json={"base_version": 0, "settings": {"PRO-003": {"params": {"windows_survey_complete": 1}}}})
    b("même plateau, réglage PRO-003 « relevé des fenêtres exhaustif »", pid, lid)
    return out


# ---------------------------------------------------------------------------------------------- main

def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    import departage_3a  # modification locale du générateur 3A (décision de François du 09/12/2026)
    departage_3a.appliquer()
    identifiants_deterministes()
    depot = Depot()
    with tempfile.TemporaryDirectory() as d:
        banc = Banc(Path(d))
        scenarios = parcours_api(banc, depot) + parcours_rt2(banc, depot)
        bs = bilans(banc, depot)
    fs = fonctions(depot)
    doc = {
        "format": FORMAT,
        "nature": "exemple issu des tests, données fictives (scénarios des tests de Profero Plan)",
        "profero_plan": {**profero, "modifications_locales_regle": "règle de départage (décision de François du "
                         "09/12/2026) : tests/division/departage_3a.py"},
        "scenarios": scenarios,
        "fonctions": fs,
        "bilans": bs,
        "entrees_partagees": depot.items,
    }
    n = ecrire(ICI / "cas-redecoupage.json", norm(doc))
    etapes = sum(1 for s in scenarios for e in s["etapes"] if e["action"] != "contexte")
    print(f"cas-redecoupage.json : {n} octets ; {len(scenarios)} parcours, {etapes} étapes, {len(fs)} cas de fonctions pures, "
          f"{len(bs)} bilans, {len(depot.items)} entrées partagées")


if __name__ == "__main__":
    main()
