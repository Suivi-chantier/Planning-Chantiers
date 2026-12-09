#!/usr/bin/env python3
"""Cas du relevé technique de Profero Plan (projet « Division de bâtiments », tâche 11).

Fait tourner le VRAI Profero Plan (API FastAPI + service du relevé, base SQLite temporaire jetée à la fin)
sur les scénarios de ses tests (`test_survey.py`, `test_rt2.py`, `test_survey_compare.py`) et sur quelques
variantes, et enregistre les réponses :

- `fiches` : enregistrements, annulations et rétablissements des fiches A–F et du rattachement des niveaux
  (requêtes envoyées + réponse de l'API : fiche ou erreur) ;
- `bilans` : bilan de préparation (`survey.service.readiness`). Le calcul de Profero Plan lit la base ; ici,
  pendant l'appel, les lectures faites par le bilan (fiches, niveau, état du plan, statut de la géométrie,
  rapport de préparation 3A, règles non évaluables, existence d'une variante) sont interceptées et
  enregistrées comme ENTRÉES du cas, à côté de la réponse. Le bilan JavaScript reçoit exactement ces entrées ;
- `contextes` : données du relevé transmises aux moteurs (`survey.service.level_context`) ;
- `comparaisons` : comparaison des pièces à un rapport de métrés (`importers.survey_compare`) ;
- `affectations` : affectation optimale d'OR-Tools (`SimpleLinearSumAssignment`) sur des matrices de coûts
  entiers tirées par un générateur à graine fixe, avec beaucoup d'égalités (départage des ex æquo).

Exemple issu des tests, données fictives : plans synthétiques de Profero Plan, aucun chantier réel.

Usage (même environnement Python que generer_references.py) :

    <venv>/bin/python tests/division/releve/generer_cas_releve.py /chemin/vers/Planning-chantier

Sortie : tests/division/releve/cas-releve.json (identique d'une exécution à l'autre : identifiants tirés
au hasard remplacés par des compteurs « id-0001 », « ctr-0001 », aucune horloge dans la sortie).
Le dépôt Profero Plan n'est pas modifié.
"""

import copy
import os
import random
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI.parent))

from generer_references import charger_profero, ecrire, norm  # noqa: E402

FORMAT = "division-releve/1"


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


# ---------------------------------------------------------------------------------------------- API

class Banc:
    """Profero Plan complet sur une base SQLite temporaire (schéma des migrations, comme ses tests)."""

    def __init__(self, dossier: Path) -> None:
        from fastapi.testclient import TestClient

        from app.config import settings
        from app.main import app
        from app.persistence import db
        from tests.conftest import migrate
        settings.storage_dir = str(dossier / "storage")
        url = f"sqlite:///{dossier / 'releve.db'}"
        migrate(url)
        db.configure(url)
        self.db = db
        self.api = TestClient(app)

    def session(self):
        return self.db._session_factory()


def ops(api, pid, lid, operations):
    plan = api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()
    r = api.post(f"/api/projects/{pid}/levels/{lid}/plan/operations",
                 json={"base_version": plan["version"]["version"], "operations": operations})
    assert r.status_code == 201, r.text
    return r.json()


def nouveau_projet(api, nom="Relevé", ceiling=2.6):
    pid = api.post("/api/projects", json={"name": nom}).json()["id"]
    bid = api.post(f"/api/projects/{pid}/buildings", json={"label": "B"}).json()["id"]
    lid = api.post(f"/api/projects/{pid}/buildings/{bid}/levels", json={"label": "R+3", "ceiling_height_m": ceiling}).json()["id"]
    return pid, bid, lid


def importer(api, pid, lid, contenu, nom="p.dxf"):
    r = api.post(f"/api/projects/{pid}/levels/{lid}/sources", files={"file": (nom, contenu)})
    assert r.status_code == 201, r.text
    return api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()


def valider(api, pid, lid):
    plan = api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()
    r = api.post(f"/api/projects/{pid}/levels/{lid}/validations/geometry",
                 json={"base_version": plan["version"]["version"], "scale_confirmed": True})
    assert "detail" not in r.json(), r.text


# ---------------------------------------------------------------------------------------------- bilan

def bilan(banc, pid, lid):
    """readiness() réel, avec enregistrement de tout ce qu'il lit (entrées du bilan pur)."""
    from sqlalchemy import select

    import app.survey.service as svc
    from app.persistence.models import Level
    lu = {}
    orig = {"load_state": svc.load_state, "level_status": svc.validation.level_status,
            "preparation": svc.gsvc.preparation, "rne": svc._rules_not_evaluable, "variant": svc._latest_variant}

    def load_state(*a, **k):
        st = orig["load_state"](*a, **k)
        lu["state"] = st
        return st

    def level_status(*a, **k):
        r = orig["level_status"](*a, **k)
        lu["status"] = r
        return r

    def preparation(*a, **k):
        r = orig["preparation"](*a, **k)
        lu["prep"] = r
        return r

    def rne(*a, **k):
        r = orig["rne"](*a, **k)
        lu["rne"] = r
        return r

    def variant(*a, **k):
        r = orig["variant"](*a, **k)
        lu["variant"] = r is not None
        return r

    svc.load_state, svc.validation.level_status, svc.gsvc.preparation = load_state, level_status, preparation
    svc._rules_not_evaluable, svc._latest_variant = rne, variant
    try:
        with banc.session() as s:
            sortie = svc.readiness(s, pid, lid)
            lv = s.get(Level, lid)
            lsheet = svc.latest(s, pid, "LEVEL", lid)
            bsheet = svc.latest(s, pid, "BUILDING", lv.building_id)
            nb = len(s.scalars(select(Level).where(Level.project_id == pid)).all())
            st = lu.get("state")
            prep = lu.get("prep") or {}
            entrees = {
                "niveau": {"id": lv.id, "label": lv.label, "elevation_m": lv.elevation_m,
                           "ceiling_height_m": lv.ceiling_height_m, "floor_thickness_m": lv.floor_thickness_m},
                "nb_niveaux": nb,
                "fiche_niveau": {"data": lsheet.data, "alignment": lsheet.alignment} if lsheet else None,
                "fiche_batiment": {"data": bsheet.data} if bsheet else None,
                "plan": None if st is None else {
                    "objects": {k: {"element_type": o["element_type"], "classification": o["classification"]}
                                for k, o in st.objects.items()},
                    "constraints": {k: {f: c[f] for f in ("type", "confirmation", "existence", "values", "target_stable_id")}
                                    for k, c in st.constraints.items()}},
                "statut_geometrie": None if "status" not in lu else {
                    "available_for_generator": lu["status"]["available_for_generator"]},
                "preparation": None if "prep" not in lu else {
                    "missing": [{"code": m.get("code"), "message": m.get("message")} for m in prep.get("missing") or []],
                    "blockers": [{"code": m.get("code"), "message": m.get("message")} for m in prep.get("blockers") or []],
                    "uncertainties": [{"code": m.get("code"), "message": m.get("message")}
                                      for m in prep.get("uncertainties") or []]},
                "regles_non_evaluables": lu.get("rne", []),
                "a_variante": lu.get("variant", False),
            }
    finally:
        svc.load_state, svc.validation.level_status, svc.gsvc.preparation = (
            orig["load_state"], orig["level_status"], orig["preparation"])
        svc._rules_not_evaluable, svc._latest_variant = orig["rne"], orig["variant"]
    return {"entrees": entrees, "attendu": sortie}


def contexte(banc, pid, lid):
    from sqlalchemy import select

    import app.survey.service as svc
    from app.persistence.models import Level
    with banc.session() as s:
        lv = s.get(Level, lid)
        niveaux = []
        for o in s.scalars(select(Level).where(Level.project_id == pid)):
            r = svc.latest(s, pid, "LEVEL", o.id)
            niveaux.append({"id": o.id, "elevation_m": o.elevation_m, "alignment": r.alignment if r else None})
        ls, bs = svc.latest(s, pid, "LEVEL", lid), svc.latest(s, pid, "BUILDING", lv.building_id)
        entrees = {"level_id": lid, "fiche_niveau": {"data": ls.data} if ls else None,
                   "fiche_batiment": {"data": bs.data} if bs else None, "niveaux": niveaux}
        return {"entrees": entrees, "attendu": svc.level_context(s, pid, lid)}


# ---------------------------------------------------------------------------------------------- fiches

class Sequence:
    """Suite de requêtes sur les fiches d'un projet ; chaque réponse de l'API est enregistrée."""

    def __init__(self, api, nom, pid, niveaux, batiments):
        self.api, self.pid = api, pid
        self.cas = {"nom": nom, "niveaux": niveaux, "batiments": batiments, "etapes": []}

    def _rep(self, r):
        return {"statut_http": r.status_code, **({"fiche": r.json()} if r.status_code == 200 else
                                                  {"erreur": {k: r.json().get(k) for k in ("code", "message")}})}

    def save(self, scope, tid, base, data=None, alignment=None):
        body = {"base_version": base, "data": data or {}}
        if alignment is not None:
            body["alignment"] = alignment
        r = self.api.put(f"/api/projects/{self.pid}/survey/{scope}/{tid}", json=body)
        assert "detail" not in r.json(), r.text  # contrôles de forme de l'API (pydantic) : hors du module pur
        e = {"action": "enregistrer", "portee": scope, "cible": tid, "requete": body, **self._rep(r)}
        self.cas["etapes"].append(e)
        return e

    def undo_redo(self, scope, tid, base, redo):
        r = self.api.post(f"/api/projects/{self.pid}/survey/{scope}/{tid}/{'redo' if redo else 'undo'}",
                          json={"base_version": base})
        e = {"action": "retablir" if redo else "annuler", "portee": scope, "cible": tid, "requete": {"base_version": base},
             **self._rep(r)}
        self.cas["etapes"].append(e)
        return e

    def view(self, scope, tid):
        r = self.api.get(f"/api/projects/{self.pid}/survey/{scope}/{tid}")
        e = {"action": "lire", "portee": scope, "cible": tid, **self._rep(r)}
        self.cas["etapes"].append(e)
        return e


def fiches(api):
    out = []
    # 1. test_fiche_progressive_statuts_versions_annulation (+ cas d'erreur supplémentaires)
    pid, bid, lid = nouveau_projet(api)
    q = Sequence(api, "fiche progressive, versions, annuler / rétablir", pid, [lid], [bid])
    q.view("LEVEL", lid)
    q.save("LEVEL", lid, 0, {"windows_survey_complete": {"value": True}, "target_units": {"status": "TO_CONFIRM"}})
    q.save("LEVEL", lid, 0, {})                                                   # conflit de version
    q.save("LEVEL", lid, 1, {"floor_structure": {"value": "PAILLE"}})             # BAD_VALUE
    q.save("LEVEL", lid, 1, {"heating": {"value": "COLLECTIF"}})                  # BAD_SCOPE
    q.save("LEVEL", lid, 1, {"inconnu": {"value": 1}})                            # UNKNOWN_FIELD
    q.save("LEVEL", lid, 1, {"target_typologies": {"value": ["T2", "T3"]}})
    q.undo_redo("LEVEL", lid, 2, False)
    q.undo_redo("LEVEL", lid, 3, True)
    q.undo_redo("LEVEL", lid, 4, True)                                            # rien à rétablir
    q.undo_redo("LEVEL", lid, 3, False)                                           # conflit
    q.undo_redo("LEVEL", lid, 4, False)
    q.undo_redo("LEVEL", lid, 5, False)
    q.undo_redo("LEVEL", lid, 6, False)                                           # rien à annuler (parent None)
    q.undo_redo("LEVEL", lid, 6, True)
    q.undo_redo("LEVEL", lid, 7, True)
    q.save("LEVEL", lid, 8, {"target_units": {"value": 2.5}})
    q.save("LEVEL", lid, 9, {"target_units": {"value": True}})                    # booléen refusé pour un nombre
    q.save("LEVEL", lid, 9, {"target_units": {"value": "3"}})                     # texte refusé pour un nombre
    q.save("LEVEL", lid, 9, {"variable_heights": {"value": 1}})                   # nombre refusé pour un booléen
    q.save("LEVEL", lid, 9, {"preserve_notes": {"value": "é" * 2000}})            # 2000 caractères : accepté
    q.save("LEVEL", lid, 10, {"preserve_notes": {"value": "x" * 2001}})           # trop long
    q.save("LEVEL", lid, 10, {"target_typologies": {"value": ["T2", "T9"]}})      # option inconnue
    q.save("LEVEL", lid, 10, {"target_typologies": {"value": "T2"}})              # liste attendue
    q.save("LEVEL", lid, 10, {"floor_structure": {"value": "BOIS", "status": "TO_CONFIRM"},
                              "survey_tolerance_m": {"value": 0.02}, "target_units": {"value": None, "status": "UNKNOWN"}})
    q.save("LEVEL", lid, 11, {"floor_structure": {}})                             # entrée vide : inconnue
    q.save("LEVEL", lid, 12, {"bearing_walls_identified": {"value": False}, "inconnu": {"value": 1}})  # atomique
    q.save("BUILDING", bid, 0, {"heating": {"value": "COLLECTIF"}})
    q.save("BUILDING", bid, 1, {"target_units": {"value": 2}})                    # portée niveau sur le bâtiment
    q.save("BUILDING", bid, 1, {}, {"dx_m": 1})                                   # rattachement d'un bâtiment
    q.save("BUILDING", bid, 1, {"copro_constraints": {"value": "Règlement à lire"}, "gas_present": {"value": False}})
    q.undo_redo("BUILDING", bid, 2, False)
    q.view("BUILDING", bid)
    q.view("LEVEL", lid)
    out.append(q.cas)
    # premier enregistrement annulable (retour à la fiche vide), isolation entre projets
    first, fb, fl = nouveau_projet(api, "Première fiche")
    other, ob, ol = nouveau_projet(api, "Autre")
    q = Sequence(api, "premier enregistrement annulable, isolation", first, [fl], [fb])
    q.save("LEVEL", fl, 0, {"target_units": {"value": 3}})
    q.undo_redo("LEVEL", fl, 1, False)
    q.undo_redo("LEVEL", fl, 2, True)
    q.undo_redo("LEVEL", fl, 3, False)
    q.undo_redo("LEVEL", fl, 4, False)
    q.view("LEVEL", ol)                                                           # niveau d'un autre projet
    q.save("LEVEL", ol, 0, {"target_units": {"value": 1}})
    q.save("BUILDING", ob, 0, {"heating": {"value": "PAC"}})
    q.undo_redo("BUILDING", fb, 0, False)                                         # aucune fiche : conflit
    q.undo_redo("BUILDING", fb, 0, True)
    out.append(q.cas)
    # 2. test_rattachement_jamais_suppose_confirme (+ variantes)
    pid, bid, l1 = nouveau_projet(api)
    l2 = api.post(f"/api/projects/{pid}/buildings/{bid}/levels", json={"label": "R+4", "elevation_m": 12}).json()["id"]
    _o, _ob, olid = nouveau_projet(api, "Autre")
    q = Sequence(api, "rattachement des niveaux", pid, [l1, l2], [bid])
    q.view("LEVEL", l2)
    q.save("LEVEL", l2, 0, alignment={"reference_level_id": l1, "dx_m": -100})
    q.save("LEVEL", l2, 1, alignment={"confirmed": True})
    q.save("LEVEL", l2, 2, alignment={"dy_m": 0.5})
    q.save("LEVEL", l2, 3, alignment={"reference_level_id": olid})
    q.save("LEVEL", l2, 3, alignment={"reference_level_id": l2})
    q.save("LEVEL", l2, 3, alignment={"dy_m": 0.5, "confirmed": True})            # rien ne bouge + confirmation
    q.save("LEVEL", l2, 4, {"target_units": {"value": 4}})                        # fiche seule : confirmation gardée
    q.save("LEVEL", l2, 5, alignment={"rotation_deg": 90})                        # rotation : confirmation perdue
    q.save("LEVEL", l2, 6, alignment={"rotation_deg": 90, "dx_m": -100, "confirmed": True})
    q.save("LEVEL", l2, 7, alignment={"rotation_deg": 90.0})                      # même valeur : confirmation gardée
    q.save("LEVEL", l2, 8, alignment={"reference_level_id": None})                # référence retirée
    q.save("LEVEL", l2, 9, alignment={"reference_level_id": l1, "dx_m": None, "confirmed": False})
    q.save("LEVEL", l2, 10, alignment={})
    q.undo_redo("LEVEL", l2, 11, False)
    q.undo_redo("LEVEL", l2, 12, False)
    q.undo_redo("LEVEL", l2, 13, True)
    q.save("LEVEL", l1, 0, alignment={"dx_m": 3, "dy_m": -2.5, "confirmed": True})  # sans référence
    out.append(q.cas)
    return out


# ---------------------------------------------------------------------------------------------- scénarios

def bilans(banc):
    from tests.conftest import plateau_dxf, plateau_operations
    from tests.test_assistant import setup
    from build_fixtures import architectural_dxf, imapper_like_dxf
    api = banc.api
    out, ctx = [], []

    def b(nom, pid, lid):
        out.append({"nom": nom, **bilan(banc, pid, lid)})

    pid, _bid, lid = nouveau_projet(api)
    b("niveau sans plan (test_bilan_de_preparation_et_aptitudes)", pid, lid)

    pid, lid, _base, _props = setup(api)
    b("plateau préparé (setup des tests : variante redécoupée, usages proposés)", pid, lid)
    ops(api, pid, lid, [{"op": "add_constraint", "type": "WATER_SUPPLY", "existence": "EXISTING", "confirmation": "OBSERVED",
                         "geometry": {"type": "Point", "coordinates": [0.5, 0.5]}, "values": {"kind": "ARRIVEE_GENERALE_EF"}}])
    b("plateau : arrivée EF observée (à confirmer)", pid, lid)
    ops(api, pid, lid, [{"op": "add_constraint", "type": "WATER_SUPPLY", "existence": "EXISTING",
                         "geometry": {"type": "Point", "coordinates": [0.3, 0.3]}, "values": {"kind": "ARRIVEE_GENERALE_EF"}}])
    b("plateau : arrivée EF confirmée", pid, lid)

    # test_referentiel_bibliotheque_et_statut_observe
    pid, lid, _base, _props = setup(api)
    ops(api, pid, lid, [
        {"op": "add_constraint", "type": "SOIL_STACK", "existence": "EXISTING", "confirmation": "OBSERVED",
         "geometry": {"type": "Point", "coordinates": [13, 11]}, "values": {"kind": "EU"}},
        {"op": "add_constraint", "type": "RAINWATER_PIPE", "existence": "EXISTING",
         "geometry": {"type": "Point", "coordinates": [6.9, 6]}},
        {"op": "add_constraint", "type": "BLOCKED_OPENING", "geometry": {"type": "LineString", "coordinates": [[1, 11.65], [2, 11.65]]}},
        {"op": "add_constraint", "type": "ELECTRICAL", "existence": "EXISTING", "confirmation": "PROPOSED",
         "geometry": {"type": "Point", "coordinates": [1, 1]}, "values": {"kind": "TABLEAU"}},
        {"op": "add_constraint", "type": "VENTILATION", "existence": "PLANNED",
         "geometry": {"type": "Point", "coordinates": [2, 1]}}])
    b("plateau : chute observée, chute EP, ouverture condamnée, tableau supposé, ventilation projetée", pid, lid)

    # fiches renseignées + second niveau rattaché (test_rattachement, test_hauteur_du_niveau_et_fiche_de_releve)
    pid, lid, _base, _props = setup(api)
    bid = api.get(f"/api/projects/{pid}/buildings").json()[0]["id"]
    api.patch(f"/api/projects/{pid}/levels/{lid}", json={"ceiling_height_m": 2.2, "elevation_m": 0.0})
    api.put(f"/api/projects/{pid}/survey/BUILDING/{bid}", json={"base_version": 0, "data": {
        "building_type": {"value": "IMMEUBLE_COLLECTIF"}, "altimetric_reference": {"value": "NGF", "status": "TO_CONFIRM"},
        "heating": {"value": "COLLECTIF"}, "ownership": {"status": "TO_CONFIRM"}}})
    api.put(f"/api/projects/{pid}/survey/LEVEL/{lid}", json={"base_version": 0, "data": {
        "windows_survey_complete": {"value": True}, "target_units": {"value": 2}, "target_typologies": {"value": ["T2"]},
        "stacks_survey_complete": {"value": True, "status": "TO_CONFIRM"}, "bearing_walls_identified": {"value": False}}})
    l2 = api.post(f"/api/projects/{pid}/buildings/{bid}/levels", json={"label": "R+4", "elevation_m": 3.0}).json()["id"]
    api.put(f"/api/projects/{pid}/survey/LEVEL/{l2}", json={"base_version": 0, "alignment": {"reference_level_id": lid, "dx_m": -100}})
    b("plateau : fiches renseignées, second niveau rattaché non confirmé", pid, lid)
    b("second niveau sans plan, rattachement non confirmé", pid, l2)
    ctx.append({"nom": "fiches renseignées, rattachement non confirmé", **contexte(banc, pid, lid)})
    api.put(f"/api/projects/{pid}/survey/LEVEL/{l2}", json={"base_version": 1, "alignment": {"confirmed": True}})
    api.put(f"/api/projects/{pid}/survey/LEVEL/{lid}", json={"base_version": 1, "alignment": {"confirmed": True}})
    b("plateau : rattachement confirmé", pid, lid)
    b("second niveau : rattachement confirmé", pid, l2)
    ctx.append({"nom": "rattachement confirmé", **contexte(banc, pid, l2)})

    # test_rt2 : usages confirmés, porte déconfirmée (lot sans accès)
    pid, lid, _base, props = setup(api)
    plan = api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()
    door = next(c for c in plan["constraints"] if c["type"] == "INTERIOR_DOOR" and c["geometry"]["coordinates"][0][0] == 0.6)
    ops(api, pid, lid, [{"op": "update_constraint", "stable_id": door["stable_id"], "confirmation": "OBSERVED"}])
    b("plateau : porte intérieure repassée « observée » (test_rt2)", pid, lid)
    ent = next(c for c in plan["constraints"] if c["type"] == "ENTRANCE")
    ops(api, pid, lid, [{"op": "update_constraint", "stable_id": ent["stable_id"], "confirmation": "OBSERVED"}])
    b("plateau : entrée seulement observée", pid, lid)
    ops(api, pid, lid, [{"op": "delete_constraint", "stable_id": ent["stable_id"]}])
    b("plateau : aucune entrée", pid, lid)

    # plan importé, rien de confirmé, géométrie non validée
    pid, _bid, lid = nouveau_projet(api)
    importer(api, pid, lid, plateau_dxf())
    b("plateau importé brut (géométrie non validée)", pid, lid)
    plan = api.get(f"/api/projects/{pid}/levels/{lid}/plan").json()
    rooms = {o["layer"].removeprefix("Piece__"): o["stable_id"] for o in plan["objects"] if o["element_type"] == "ROOM"}
    ops(api, pid, lid, plateau_operations(rooms))
    valider(api, pid, lid)
    b("plateau validé, sans chute ni fenêtre, sans variante", pid, lid)

    # relevé de type iMapper (murs proposés) : aucun mur qualifié, puis un, puis tous
    pid, _bid, lid = nouveau_projet(api, ceiling=None)
    plan = importer(api, pid, lid, imapper_like_dxf(), "i.dxf")
    b("relevé de type iMapper importé brut (murs non qualifiés)", pid, lid)
    walls = sorted(o["stable_id"] for o in plan["objects"] if o["element_type"] == "WALL")
    rooms = sorted(o["stable_id"] for o in plan["objects"] if o["element_type"] == "ROOM" and o["kind"] == "POLYGON")
    ops(api, pid, lid, [{"op": "confirm_elements", "stable_ids": rooms + walls}])
    valider(api, pid, lid)
    ops(api, pid, lid, [{"op": "set_wall_structure", "wall_stable_id": walls[0], "status": "BEARING"},
                        {"op": "set_wall_structure", "wall_stable_id": walls[1], "status": "UNKNOWN"}])
    b("relevé de type iMapper : un mur qualifié, sans entrée", pid, lid)
    ops(api, pid, lid, [{"op": "set_wall_structure", "wall_stable_id": w, "status": "NON_BEARING"} for w in walls[1:]])
    b("relevé de type iMapper : tous les murs qualifiés", pid, lid)

    pid, _bid, lid = nouveau_projet(api)
    importer(api, pid, lid, architectural_dxf(), "a.dxf")
    b("appartement importé brut (pièces non reconnues)", pid, lid)
    return out, ctx


# ---------------------------------------------------------------------------------------------- comparaison

def comparaisons():
    from build_fixtures import imapper_like_dxf

    from app.importers.dxf import import_dxf
    from app.importers.survey_compare import Measured, compare, measure, verdict
    r6 = lambda x: round(x, 6)
    res = import_dxf(imapper_like_dxf())
    mesures, anneaux = [], []
    for e in res.elements:
        if e.element_type == "ROOM" and e.kind == "POLYGON":
            ring = [[r6(x), r6(y)] for x, y in e.geometry["coordinates"][0]]
            per, edges = measure(ring)
            anneaux.append({"anneau": ring, "attendu": {"perimetre_mm": per, "cotes_mm": edges}})
            mesures.append(Measured(e.layer, e.properties["plan_group"], r6(e.area_m2), r6(per), [r6(x) for x in edges]))

    def reference(ms, seed=3):
        ref = [{"plan": 10 + int(m.group[1]), "room": 0, "area_m2": round(m.area_m2, 2), "perimeter_mm": round(m.perimeter_mm),
                "walls_mm": [round(x) for x in m.edges_mm]} for m in ms]
        random.Random(seed).shuffle(ref)
        for i, r in enumerate(ref, start=1):
            r["room"] = i
        return ref

    def jumeaux():
        """Pièces identiques sur deux plans (coûts ex æquo) + pièces sans correspondant."""
        base = [("P1-a", "G1", 12.0, [4000, 3000, 4000, 3000]), ("P1-b", "G1", 12.0, [4000, 3000, 4000, 3000]),
                ("P2-a", "G2", 12.0, [4000, 3000, 4000, 3000]), ("P2-b", "G2", 9.5, [3800, 2500, 3800, 2500]),
                ("P2-c", "G2", 6.25, [2500, 2500, 2500, 2500])]
        ms = [Measured(n, g, a, float(sum(e)), [float(x) for x in e]) for n, g, a, e in base]
        ref = [{"plan": "Plan A", "room": i + 1, "area_m2": a, "perimeter_mm": sum(e), "walls_mm": list(e)}
               for i, (_n, _g, a, e) in enumerate(base[:3])]
        ref += [{"plan": "Plan B", "room": 4, "area_m2": 9.49, "perimeter_mm": 12603, "walls_mm": [3801, 2500, 3802, 2500]},
                {"plan": "Plan B", "room": 5, "area_m2": 7.0, "perimeter_mm": 10600, "walls_mm": [2650, 2650, 2650, 2650, 0]}]
        return ms, ref

    cas = []

    def c(nom, ms, ref, attendu_pieces, attendu_plans):
        r = compare(ms, ref)
        cas.append({"nom": nom, "mesures": [vars(m) for m in ms], "reference": ref, "attendu": r,
                    "verdict": {"pieces": attendu_pieces, "plans": attendu_plans, "attendu": list(verdict(r, attendu_pieces, attendu_plans))}})

    ref = reference(mesures)
    c("association par la géométrie, plans déduits", mesures, ref, 3, 2)
    ref = reference(mesures)
    ref[0]["area_m2"] += 0.05
    c("écart de surface détecté", mesures, ref, 3, 2)
    ref = reference(mesures)
    ref[1]["walls_mm"][0] += 8
    ref[1]["perimeter_mm"] += 8
    c("longueur hors tolérance", mesures, ref, 3, 2)
    c("pièce manquante dans la référence", mesures, reference(mesures)[:-1], 3, 2)
    extra = reference(mesures) + [{"plan": 13, "room": 99, "area_m2": 4.0, "perimeter_mm": 8000, "walls_mm": [2000] * 4}]
    c("pièce en trop dans la référence, plan non couvert", mesures, extra, 3, 2)
    c("pièce mesurée en double", mesures + [copy.deepcopy(mesures[0])], reference(mesures), 3, 2)
    ms, ref = jumeaux()
    c("pièces jumelles (coûts ex æquo), plans mélangés", ms, ref, 5, 2)
    c("pièces jumelles, référence inversée", ms, list(reversed(ref)), 5, 2)
    c("aucune pièce de référence", ms, [], 0, 0)
    c("aucune pièce mesurée", [], ref, 0, 2)
    return {"anneaux": anneaux, "cas": cas}


def affectations(nb=400):
    from ortools.graph.python import linear_sum_assignment
    rnd = random.Random(20261209)
    out = []
    for t in range(nb):
        n = rnd.randint(1, 9) if t < nb - 4 else [0, 12, 16, 20][t - (nb - 4)]
        hi = rnd.choice([0, 1, 2, 3, 5, 10, 1000, 10**12]) if n else 1
        m = [[rnd.randint(0, hi) for _ in range(n)] for _ in range(n)]
        if t % 7 == 3 and n > 1:  # nœuds fictifs à coût prohibitif (comme survey_compare)
            for i in range(n):
                m[i][n - 1] = 10**12
        s = linear_sum_assignment.SimpleLinearSumAssignment()
        for i in range(n):
            for j in range(n):
                s.add_arc_with_cost(i, j, m[i][j])
        st = s.solve()
        out.append({"couts": m, "statut": "OPTIMAL" if st == s.OPTIMAL else str(st),
                    "affectation": [s.right_mate(i) for i in range(n)], "cout_total": s.optimal_cost() if n else 0})
    return out


# ---------------------------------------------------------------------------------------------- main

def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    identifiants_deterministes()
    with tempfile.TemporaryDirectory() as d:
        banc = Banc(Path(d))
        fs = fiches(banc.api)
        bs, ctx = bilans(banc)
    from app.survey.catalog import catalog_dict
    doc = {
        "format": FORMAT,
        "nature": "exemple issu des tests, données fictives (scénarios des tests de Profero Plan)",
        "profero_plan": profero,
        "catalogue": catalog_dict(),
        "fiches": fs,
        "bilans": bs,
        "contextes": ctx,
        "comparaisons": comparaisons(),
        "affectations": affectations(),
    }
    n = ecrire(ICI / "cas-releve.json", doc)
    print(f"cas-releve.json : {n} octets ; fiches {sum(len(q['etapes']) for q in fs)} étapes, bilans {len(bs)}, "
          f"contextes {len(ctx)}, comparaisons {len(doc['comparaisons']['cas'])}, affectations {len(doc['affectations'])}")


if __name__ == "__main__":
    main()
