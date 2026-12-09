#!/usr/bin/env python3
"""Cas du générateur d'affectations d'usages de Profero Plan (projet « Division de bâtiments », tâche 16).

Fait tourner le VRAI Profero Plan et enregistre :

- `scenarios_3a` : le générateur d'affectations (`app.usages.generator.generate_uses`) sur la copie de travail de
  CHAQUE scénario 3A des parcours de test (plans `enfilade_m.dxf` et `plateau_m.dxf`, mêmes opérations et mêmes
  lancements que tests/division/generer_references.py), paramètres par défaut et quelques variantes de
  paramètres (typologie imposée, T2 seul, gabarits relevés) ;
- `variantes_3b` : le même générateur sur CHAQUE variante produite par le générateur mode B des tests (plateau :
  depuis le scénario 1 et sans scénario ; cas « plateau avec lots A / B » de communs/redecoupage-3b.json) ;
- `parcours` : l'enchaînement en base (API FastAPI complète, base SQLite temporaire jetée à la fin) :
  copie de travail, redécoupage, demande de propositions (chacune enregistrée comme variante d'origine USAGES),
  paramètres refusés, aucune solution, saisie d'usages (proposé, projeté, existant, inconnu, verrou), confirmation,
  annuler, rétablir, sauvegarder, nouvelles propositions depuis une proposition. Pour chaque étape : la requête,
  la réponse, ce que Profero Plan a lu en base (environnement du niveau, base de calcul, réglages PRO, versions du
  plan) et les variantes telles qu'elles sont en base (toutes leurs révisions).

Exemple issu des tests, données fictives : plans synthétiques de Profero Plan, aucun chantier réel.

Aucun solveur dans le générateur d'affectations : énumération complète et tris à clés totales, donc aucune
égalité laissée au hasard. Le générateur 3A qui fournit les scénarios de départ est, lui, lancé avec la règle de
départage « garder le meilleur » (departage_3a.py, décision de François du 09/12/2026), comme pour les autres
références.

Usage (même environnement Python que generer_references.py) :

    <venv>/bin/python tests/division/usages/generer_cas_usages.py /chemin/vers/Planning-chantier

Sortie : tests/division/usages/cas-usages.json (identique d'une exécution à l'autre). Le dépôt Profero Plan n'est
pas modifié.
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
sys.path.insert(0, str(ICI.parent / "redecoupage"))

from generer_references import (  # noqa: E402
    NIVEAU_ID, Depot, charger_profero, ecrire, etat_depuis_import, etat_json, ids_contraintes_deterministes, niveau, norm,
    poids_par_defaut, statut_apres_validation, survey_vide,
)

FORMAT = "division-usages/1"


# ---------------------------------------------------------------------------------------------- moteur seul

def cas_moteur(depot: Depot, nom: str, source: str, st_plan, lv, status, gp, tier, state, ev, settings=None,
               prm=None) -> dict[str, Any]:
    from app.prorules.registry import effective
    from app.redistribution.context import build_env
    from app.usages.generator import UsageParams, generate_uses
    env = build_env(st_plan, lv, status, gp, tier)
    env.survey = survey_vide()
    prm = prm or UsageParams()
    res = generate_uses(state, ev, env, effective(settings or {}), prm)
    return {"nom": nom, "source": source, "entree": {
        "plan": depot(etat_json(st_plan)), "niveau": lv, "statut": status, "generation": gp, "gamme": tier,
        "survey": env.survey, "etat": depot(state), "evaluation_3b": depot(ev), "reglages": settings or {},
        "parametres_usages": prm}, "resultat": res}


def plans_de_test(repo: Path):
    """Plans enfilade et plateau après les opérations de saisie des tests (version 2), comme generer_references."""
    from app.domain.plan_state import apply_operations
    from app.importers.dxf import import_dxf
    fixtures = repo / "tests" / "fixtures"
    from build_fixtures import enfilade_operations, plateau_operations
    out = {}
    for nom in ("enfilade_m", "plateau_m"):
        res = import_dxf((fixtures / f"{nom}.dxf").read_bytes())
        st = etat_depuis_import(res)
        layers = {o["layer"]: k for k, o in sorted(st.objects.items()) if o["element_type"] == "ROOM"}
        ids_contraintes_deterministes()
        ops = enfilade_operations(layers) if nom == "enfilade_m" else plateau_operations(
            {k.removeprefix("Piece__"): v for k, v in layers.items()})
        st2, _ = apply_operations(st, ops, NIVEAU_ID)
        out[nom] = st2
    return out


def scenarios_3a(depot: Depot, plans) -> list[dict[str, Any]]:
    from app.domain.tiers import default_config
    from app.generator.engine import run
    from app.generator.model import GenerationParams
    from app.redistribution.context import build_env, initial_state
    from app.redistribution.evaluate import evaluate as ev3
    from app.usages.generator import UsageParams
    cfg, w = default_config(), poids_par_defaut()
    p3 = {"n_units": 3, "comfort": {"T1": 14}, "seed": 1}
    lancements = {
        "enfilade_m": [(f"{t} n=3", {**p3, "tier": t}) for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE")]
        + [("EQUILIBREE exploration automatique", {"comfort": {"T1": 14}, "seed": 1})],
        "plateau_m": [(t, {"seed": 1, "tier": t}) for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE")],
    }
    variantes_prm = [("T2 imposé au lot A", UsageParams(lot_typologies={"A": "T2"})),
                     ("T1 et T2 seulement, 3 propositions", UsageParams(typologies=["T1", "T2"], max_variants=3)),
                     ("gabarits relevés (pièce principale 9 m², largeur 2,5 m)",
                      UsageParams(min_principal_m2=9, min_principal_width_m=2.5, candidates_per_lot=3))]
    out = []
    for fichier, runs in lancements.items():
        st = plans[fichier]
        lv, status = niveau(2), statut_apres_validation(st, 2)
        for nom_run, p in runs:
            gp = GenerationParams(**p)
            tier = getattr(cfg, gp.tier)
            r = run(st, lv, status, gp, tier, w)
            for sc in r.scenarios:
                env = build_env(st, lv, status, gp, tier)
                units = [{"label": u.label, "rooms": [x.model_dump() for x in u.rooms]} for u in sc.units]
                base = initial_state(env, units, [c.model_dump() for c in sc.circulations])
                ev = ev3(base, env, w)
                nom = f"{fichier} / {nom_run} / scénario {sc.rank}"
                out.append(cas_moteur(depot, nom, "scénario 3A des tests (copie de travail)", st, lv, status, gp, tier, base, ev))
                if fichier == "enfilade_m" and nom_run == "EQUILIBREE n=3" and sc.rank == 1:
                    for lib, prm in variantes_prm:
                        out.append(cas_moteur(depot, f"{nom} / {lib}", "scénario 3A des tests, paramètres modifiés",
                                              st, lv, status, gp, tier, base, ev, prm=prm))
                    out.append(cas_moteur(depot, f"{nom} / relevé des fenêtres exhaustif (réglage PRO-003)",
                                          "scénario 3A des tests, réglage PRO", st, lv, status, gp, tier, base, ev,
                                          settings={"PRO-003": {"params": {"windows_survey_complete": 1}}}))
    return out


def variantes_3b(depot: Depot, plans) -> list[dict[str, Any]]:
    from app.domain.tiers import default_config
    from app.generator.engine import run
    from app.generator.model import GenerationParams
    from app.redistribution.context import build_env, initial_state
    from app.redistribution.generator import RedistributionParams, generate
    from tests.test_redistribution_engine import LEVEL, OK, W, plateau
    cfg, w = default_config(), poids_par_defaut()
    out = []
    st = plans["plateau_m"]
    lv, status = niveau(2), statut_apres_validation(st, 2)
    gp = GenerationParams(seed=1, tier="EQUILIBREE")
    tier = cfg.EQUILIBREE
    r = run(st, lv, status, gp, tier, w)
    sc = next(s for s in r.scenarios if s.rank == 1)
    for nom, depuis in (("depuis le scénario 1 (EQUILIBREE)", True), ("sans scénario (pièces non affectées)", False)):
        rp = RedistributionParams(generation=gp)
        env = build_env(st, lv, status, gp, tier)
        env.survey = survey_vide()
        units = circs = None
        if depuis:
            units = [{"label": u.label, "rooms": [x.model_dump() for x in u.rooms]} for u in sc.units]
            circs = [c.model_dump() for c in sc.circulations]
        base = initial_state(env, units, circs, rp.partition_thickness_m)
        res = generate(base, env, rp, w)
        for v in res["variants"]:
            out.append(cas_moteur(depot, f"plateau_m / {nom} / variante 3B {v['rank']}", "variante du générateur mode B des tests",
                                  st, lv, status, gp, tier, v["state"], v["evaluation"]))
    # cas « générateur B : plateau avec lots A / B » de communs/redecoupage-3b.json (plan construit en mémoire)
    b = plateau()
    gp0 = GenerationParams()
    env = build_env(b.st, LEVEL, OK, gp0, cfg.EQUILIBREE)
    base = initial_state(env)
    base["assignments"] = {"L1": "A", "L2": "B"}
    res = generate(base, env, RedistributionParams(), W)
    for v in res["variants"]:
        out.append(cas_moteur(depot, f"plateau en mémoire (lots A / B) / variante 3B {v['rank']}",
                              "variante du générateur mode B (tests/test_redistribution_engine.py)",
                              b.st, LEVEL, OK, gp0, cfg.EQUILIBREE, v["state"], v["evaluation"]))
    return out


# ---------------------------------------------------------------------------------------------- enchaînement en base

def parcours(banc, depot) -> list[dict[str, Any]]:
    from generer_cas_redecoupage import Scenario, instantane, nouveau_niveau, plateau_prepare
    from tests.test_assistant import setup
    api = banc.api
    out = []

    class ScenarioUsages(Scenario):
        def etape(self, action, methode, url, corps, variantes=None, note=None):
            rep = super().etape(action, methode, url, corps, variantes, note)
            e = self.doc["etapes"][-1]
            if action == "usages" and e["statut_http"] < 300:  # propositions enregistrées : nouvelles variantes en base
                for x in rep["variants"]:
                    e["variantes"].append(x["id"])
                    e["apres"][x["id"]] = instantane(self.banc, self.depot, x["id"])
            return rep
    Scenario = ScenarioUsages  # noqa: N806

    # --- test_api_propositions_confirmation_annulation_sauvegarde (test_usages.py) et compléments
    pid, lid = nouveau_niveau(api, "Usages")
    rooms, scs = plateau_prepare(api, pid, lid)
    sc = Scenario(banc, depot, "propositions, confirmation, annuler, rétablir, sauvegarder",
                  "test_usages.py (API : propositions, confirmation, annulation, sauvegarde)", pid, lid)
    sc.etape("catalogue", "GET", "/api/catalog/usages", None)
    v = sc.creer(scs[0]["id"], {"label": "Essai"})
    v = sc.op(v, {"op": "split_space", "space_id": rooms["L1"], "line": [[0, 6.6], [7, 6.6]]})
    v = sc.op(v, {"op": "add_door", "line": [[3.5, 6.4], [3.5, 6.8]]})
    v = sc.op(v, {"op": "split_space", "line": [[5, 2], [5, 6]]})
    v = sc.op(v, {"op": "add_door", "line": [[4.8, 4], [5.2, 4]]})
    url = f"/api/projects/{pid}/variants/{v['id']}/usage-proposals"
    sc.etape("usages_refus", "POST", url, {"typologies": ["T2"], "max_variants": 9}, [v["id"]],
             note="paramètre hors bornes : refusé, rien n'est écrit")
    sc.etape("usages_refus", "POST", url, {"inconnu": 1}, [v["id"]], note="paramètre inconnu : refusé")
    rep = sc.etape("usages", "POST", url, {"typologies": ["T2"]}, [v["id"]])
    p = rep["variants"][0]
    c = sc.op(p, {"op": "confirm_uses"})
    u = sc.annuler(c)
    rd = sc.retablir(u)
    sv = sc.sauver(rd, None)
    sc.lire(sv)
    # saisie manuelle sur la proposition : inconnu, existant, verrou, refus sur usage verrouillé, usage inconnu
    sids = sorted(sv["state"]["spaces"])
    w = sc.op(sv, {"op": "set_use", "space_id": sids[0], "use": None})
    w = sc.op(w, {"op": "set_use", "space_id": sids[1], "use": "storage", "status": "EXISTING_CONFIRMED"})
    w = sc.op(w, {"op": "lock_use", "space_id": sids[1], "locked": True})
    sc.op(w, {"op": "set_use", "space_id": sids[1], "use": "BEDROOM"})  # refus : usage verrouillé
    sc.op(w, {"op": "set_use", "space_id": sids[2], "use": "SAUNA"})  # refus : usage inconnu
    sc.op(w, {"op": "lock_use", "space_id": sids[0], "locked": True})  # refus : aucun usage à verrouiller
    w = sc.op(w, {"op": "set_use", "space_id": sids[2], "use": "WC", "status": "PROPOSED"})
    w = sc.op(w, {"op": "confirm_uses", "space_ids": [sids[2]]})
    # nouvelles propositions depuis une proposition modifiée : usages fixés conservés, nom de la découpe d'origine
    sc.etape("usages", "POST", f"/api/projects/{pid}/variants/{w['id']}/usage-proposals", {"typologies": ["T1", "T2", "T3"]}, [w["id"]])
    out.append(sc.doc)

    # --- aucune solution : copie de travail sans redécoupage (lots d'une seule grande pièce)
    sc = Scenario(banc, depot, "aucune affectation complète sans redécoupage", "test_usages.py (lot B : programme impossible)", pid, lid)
    v0 = sc.creer(scs[0]["id"], {})
    sc.etape("usages", "POST", f"/api/projects/{pid}/variants/{v0['id']}/usage-proposals", {}, [v0["id"]])
    sc.etape("usages", "POST", f"/api/projects/{pid}/variants/{v0['id']}/usage-proposals",
             {"lot_typologies": {"A": "T4+"}, "max_variants": 1}, [v0["id"]])
    out.append(sc.doc)

    # --- fixture des tests RT.2 (test_assistant.setup) : ses propositions sont l'ENTRÉE des parcours d'actualisation
    pid, lid, var, _props = setup(api)
    sc = Scenario(banc, depot, "plateau du test des usages (fenêtre au nord, chute au sud-est)",
                  "test_assistant.py (setup) : entrée des parcours d'actualisation de test_rt2.py", pid, lid)
    sc.depart(var["id"])
    sc.etape("usages", "POST", f"/api/projects/{pid}/variants/{var['id']}/usage-proposals", {}, [var["id"]])
    api.put(f"/api/projects/{pid}/pro-rules", json={"base_version": 0, "settings": {"PRO-003": {"params": {"windows_survey_complete": 1}},
                                                                                   "PRO-001": {"enabled": False}}})
    sc.contexte("réglages PRO : relevé des fenêtres exhaustif, PRO-001 désactivée")
    sc.etape("usages", "POST", f"/api/projects/{pid}/variants/{var['id']}/usage-proposals", {"quality_gap": 5}, [var["id"]])
    out.append(sc.doc)
    return out


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    import departage_3a  # modification locale du générateur 3A (décision de François du 09/12/2026)
    departage_3a.appliquer()
    from generer_cas_redecoupage import Banc, identifiants_deterministes
    identifiants_deterministes()
    depot = Depot()
    plans = plans_de_test(repo)
    a = scenarios_3a(depot, plans)
    b = variantes_3b(depot, plans)
    with tempfile.TemporaryDirectory() as d:
        banc = Banc(Path(d))
        pc = parcours(banc, depot)
    doc = {
        "format": FORMAT,
        "nature": "exemple issu des tests, données fictives (scénarios des tests de Profero Plan)",
        "profero_plan": {**profero, "modifications_locales_regle": "règle de départage du générateur 3A qui fournit les "
                         "scénarios de départ (décision de François du 09/12/2026) : tests/division/departage_3a.py ; le "
                         "générateur d'affectations lui-même n'est pas modifié"},
        "scenarios_3a": a,
        "variantes_3b": b,
        "parcours": pc,
        "entrees_partagees": depot.items,
    }
    n = ecrire(ICI / "cas-usages.json", norm(doc))
    etapes = sum(1 for s in pc for e in s["etapes"] if e["action"] != "contexte")
    print(f"cas-usages.json : {n} octets ; {len(a)} cas sur scénarios 3A, {len(b)} cas sur variantes 3B, "
          f"{len(pc)} parcours ({etapes} étapes), {len(depot.items)} entrées partagées")


if __name__ == "__main__":
    main()
