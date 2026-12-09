#!/usr/bin/env python3
"""Cas « exports de données » de Profero Plan (projet « Division de bâtiments », tâche 18).

L'espace « Exports » de Profero Plan (apps/web/src/spaces/ExportsSpace.tsx) télécharge trois fichiers JSON,
écrits par le navigateur avec `JSON.stringify(données, null, 2)` à partir des réponses de l'API :

- « Données du scénario affiché » : `scenario_<libellé>.json`, réponse ScenarioOut (route de génération) ;
- « Modèle paramétrique du niveau » : `parametrique_<niveau>.json`, réponse de la route `parametric_model` ;
- « Rapport d'import » : `rapport_import.json`, champ `import_record` de la route `read_plan`.

Les exports PDF et DXF y sont affichés « À venir » (non disponibles). Le module `app/exporters` est vide.

Ce script fait tourner le VRAI Profero Plan (couche base et routes) sur une base SQLite TEMPORAIRE créée par
ses migrations, comme ses tests, et enregistre les réponses de l'API telles que le navigateur les recevait
(aucun arrondi : sérialisation JSON de FastAPI). Les champs propres à la base (identifiants tirés au hasard,
dates) sont remplacés par « <base> » : ils ne peuvent pas être les mêmes dans l'application.

Plans :
- les 6 fixtures DXF synthétiques de Profero Plan (`tests/division/fixtures/`) : exemple issu des tests,
  données fictives ; pour enfilade et plateau, le parcours de l'application (opérations de
  `tests/fixtures/build_fixtures.py`, géométrie validée, générations 3A des réponses de référence) donne
  les scénarios exportés ;
- le relevé iMapper RÉEL du dépôt (`scripts/fixtures/releve-imapper-reference.dxf`), plan G2, avec la
  correspondance « A-AREA = pièce ».

Usage (même environnement Python que generer_references.py) :

    <venv>/bin/python tests/division/exports/generer_cas_exports.py /chemin/vers/Planning-chantier

Sortie : tests/division/exports/cas-exports.json (identique d'une exécution à l'autre). Le dépôt Profero Plan
n'est pas modifié. Le générateur 3A reçoit la règle de départage « garder le meilleur » (décision de François
du 09/12/2026, tests/division/departage_3a.py), comme les réponses de référence.
"""

import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
ICI = Path(__file__).resolve().parent
RACINE = ICI.parents[2]
sys.path.insert(0, str(ICI.parent))
sys.path.insert(0, str(ICI.parent / "etat"))

from generer_references import NIVEAU_ID, charger_profero  # noqa: E402
from generer_cas_etat import Banc, CompteurObjets, compteur_contraintes  # noqa: E402

FIXTURES = ICI.parent / "fixtures"
BASE = "<base>"
BASES = [
    # (nom, fichier, groupe de plan, correspondance)
    ("rectangle", FIXTURES / "rectangle_10x8_m.dxf", None, None),
    ("appartement", FIXTURES / "appartement_12x9_mm.dxf", None, None),
    ("enfilade", FIXTURES / "enfilade_m.dxf", None, None),
    ("plateau", FIXTURES / "plateau_m.dxf", None, None),
    ("annotations", FIXTURES / "annotations_mm.dxf", None, None),
    ("imapper_tous_plans", FIXTURES / "imapper_like_cm.dxf", None, None),
    ("imapper_G1", FIXTURES / "imapper_like_cm.dxf", "G1", None),
    ("releve_reel_G2_A-AREA", RACINE / "scripts" / "fixtures" / "releve-imapper-reference.dxf", "G2", {"A-AREA": "ROOM"}),
]
# Générations 3A (mêmes paramètres que les réponses de référence, tests/division/generer_references.py).
P3 = {"n_units": 3, "comfort": {"T1": 14}, "seed": 1}
GENERATIONS = {
    "enfilade": [(f"{t} n=3", {**P3, "tier": t}) for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE")]
    + [("EQUILIBREE exploration automatique", {"comfort": {"T1": 14}, "seed": 1}),
       ("EQUILIBREE n=4 (impossible)", {"n_units": 4, "comfort": {"T1": 14}, "seed": 1})],
    "plateau": [(t, {"seed": 1, "tier": t}) for t in ("ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE")],
}


def reponse_api(modele) -> Any:
    """Corps JSON tel que FastAPI l'envoie (mode json, sans NaN), relu : ce que le navigateur recevait."""
    return json.loads(json.dumps(modele.model_dump(mode="json"), ensure_ascii=False, allow_nan=False))


def sans_base(d: dict[str, Any], champs: tuple[str, ...]) -> dict[str, Any]:
    return {k: (BASE if k in champs else v) for k, v in d.items()}


def operations(nom: str, st) -> list[dict[str, Any]]:
    from build_fixtures import enfilade_operations, plateau_operations
    rooms = {o["layer"]: k for k, o in sorted(st.objects.items()) if o["element_type"] == "ROOM"}
    if nom == "enfilade":
        return enfilade_operations(rooms)
    return plateau_operations({k.removeprefix("Piece__"): v for k, v in rooms.items()})


def cas_plan(banc, nom, fichier, groupe, corr) -> dict[str, Any]:
    from sqlalchemy.orm import Session

    import app.api.editing as route_edition
    import app.api.generation as route_generation
    import app.api.projects as route_projets
    import app.persistence.plans as plans
    from app.generator.model import GenerationParams
    from app.persistence import editing, generation, validation
    from app.persistence.models import Level

    data = fichier.read_bytes()
    compteur_contraintes()
    out: dict[str, Any] = {"nom": nom, "fichier": str(fichier.relative_to(RACINE)), "groupe_plan": groupe,
                           "correspondance": corr, "niveau": "RDC"}
    with Session(banc.engine, expire_on_commit=False) as s:
        pid, lid = banc.niveau(s)
        plans.new_id = CompteurObjets()
        plans.import_source(s, pid, lid, "p.dxf", data, None, corr, groupe)
        plan = route_projets.read_plan(pid, lid, None, s)
        out["rapport_import"] = {
            "fichier": "rapport_import.json",
            "donnees": sans_base(reponse_api(plan.import_record), ("id", "source_file_id", "created_at")),
        }
        out["parametrique"] = [{"titre": "niveau sans altitude ni hauteur", "niveau_ligne": {},
                                "fichier": "parametrique_RDC.json",
                                "donnees": route_edition.parametric_model(pid, lid, None, s)}]
        lv = s.get(Level, lid)
        lv.elevation_m, lv.floor_thickness_m, lv.ceiling_height_m = 3.05, None, 2.5
        s.commit()
        out["parametrique"].append({"titre": "altitude et hauteur saisies, plancher inconnu",
                                    "niveau_ligne": {"altitude_m": 3.05, "epaisseur_plancher_m": None, "hsp_m": 2.5},
                                    "fichier": "parametrique_RDC.json",
                                    "donnees": route_edition.parametric_model(pid, lid, None, s)})
        lv.elevation_m = lv.floor_thickness_m = lv.ceiling_height_m = None
        s.commit()
        out["parametrique"] = [{**p, "donnees": json.loads(json.dumps(p["donnees"], allow_nan=False))}
                               for p in out["parametrique"]]
        if nom == "appartement":
            # Contraintes posées pour l'exemple (données fictives) : leur ordre fixe celui des ouvertures,
            # escaliers, rampants et dimensions inconnues de la sortie paramétrique.
            sq = lambda x, y: {"type": "Polygon", "coordinates": [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]]}
            ln = lambda x: {"type": "LineString", "coordinates": [[x, 0.0], [x + 1.2, 0.0]]}
            ops = [{"op": "add_constraint", "type": "WINDOW", "geometry": ln(2.0), "values": {"width_m": 1.2}},
                   {"op": "add_constraint", "type": "SLOPED_CEILING", "geometry": sq(1.0, 1.0), "values": {"low_height_m": 1.2}},
                   {"op": "add_constraint", "type": "STAIR", "geometry": sq(5.0, 5.0)},
                   {"op": "add_constraint", "type": "EXTERIOR_DOOR", "geometry": ln(6.0), "values": {"width_m": 0.9}},
                   {"op": "add_constraint", "type": "WINDOW", "geometry": ln(9.0), "values": {"sill_height_m": 0.9}}]
            editing.apply(s, pid, lid, 1, ops)
            out["operations"] = ops
            out["parametrique"].append({"titre": "contraintes d'ouvertures, escalier et rampant posées", "niveau_ligne": {},
                                        "version": 2, "fichier": "parametrique_RDC.json",
                                        "donnees": json.loads(json.dumps(route_edition.parametric_model(pid, lid, None, s),
                                                                         allow_nan=False))})
        if nom in GENERATIONS:
            st = editing.load_state(s, plans.get_version(s, pid, lid, None))
            ops = operations(nom, st)
            editing.apply(s, pid, lid, 1, ops)
            v = validation.validate_geometry(s, pid, lid, 2, True, None, None)
            out["operations"] = ops
            out["validation"] = v.status
            out["parametrique"].append({"titre": "après les opérations du parcours (contraintes créées)", "niveau_ligne": {},
                                        "version": 2, "fichier": "parametrique_RDC.json",
                                        "donnees": json.loads(json.dumps(route_edition.parametric_model(pid, lid, None, s),
                                                                         allow_nan=False))})
            out["generations"] = []
            for titre, p in GENERATIONS[nom]:
                row = generation.run(s, pid, lid, GenerationParams(**p))
                run = route_generation._run_out(s, pid, row)
                scs = reponse_api(run)["scenarios"]
                out["generations"].append({
                    "nom": titre, "parametres": p, "statut": run.status,
                    # nom du fichier : scenario_<libellé> nettoyé par le navigateur (ExportsSpace.tsx)
                    "scenarios": [{"donnees": sans_base(sc, ("id", "run_id", "level_id"))} for sc in scs],
                })
    return out


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    import departage_3a  # même départage que les réponses de référence (décision de François du 09/12/2026)
    departage_3a.appliquer()
    with tempfile.TemporaryDirectory(prefix="division-exports-") as tmp:
        os.chdir(tmp)  # aucun fichier écrit dans le dépôt Profero Plan
        cas = []
        for i, (nom, fichier, groupe, corr) in enumerate(BASES):
            sous = Path(tmp) / f"cas-{i}"
            sous.mkdir()
            cas.append(cas_plan(Banc(sous), nom, fichier, groupe, corr))
    contenu = {
        "format": "division-exports/1",
        "nature": ("fixtures DXF synthétiques de Profero Plan (exemple issu des tests, données fictives) "
                   "et relevé iMapper réel du dépôt (plan G2, A-AREA = pièce)"),
        "profero_plan": {**profero, "modifications_locales": departage_3a.MENTION},
        "niveau_id": NIVEAU_ID,
        "champs_base": "identifiants tirés au hasard et dates de la base remplacés par « <base> »",
        "cas": cas,
    }
    texte = json.dumps(contenu, ensure_ascii=False, indent=1, allow_nan=False) + "\n"
    (ICI / "cas-exports.json").write_text(texte, encoding="utf-8", newline="\n")
    n_sc = sum(len(g["scenarios"]) for c in cas for g in c.get("generations", []))
    print(f"  {len(cas)} plans, {n_sc} scénarios -> cas-exports.json ({len(texte.encode()) / 1024:.1f} Ko)")


if __name__ == "__main__":
    main()
