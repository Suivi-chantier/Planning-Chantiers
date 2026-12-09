#!/usr/bin/env python3
"""Cas « écran Contraintes » de Profero Plan (projet « Division de bâtiments », tâche 10).

Fait tourner le VRAI Profero Plan sur le relevé iMapper RÉEL du dépôt
(scripts/fixtures/releve-imapper-reference.dxf, plan G2, correspondance A-AREA = pièce), dans une base
SQLite TEMPORAIRE créée par les migrations de Profero Plan (comme ses tests) :

- les opérations produites par les outils de l'écran Contraintes (Point, Ligne, Zone, nature des murs,
  contraintes rattachées dont les hauteurs, valeurs, confirmation, existence, verrou, commentaire,
  déplacement, suppression, confirmation des éléments proposés), au format de l'interface de Profero
  Plan (apps/web : PlanStage, PropertiesPanel, ConstraintsSpace), appliquées par persistence.editing ;
- annuler, rétablir, jalon ;
- après chaque étape : revue (persistence.validation.review + geometry_blockers), statut du niveau,
  rapport de préparation 3A (paramètres par défaut, comme l'écran d'origine), verdicts du moteur de
  règles sur quelques murs et une pièce (gamme équilibrée), données lues par les règles PRO
  (redistribution.context.build_env) ;
- validations de la géométrie et technique (persistence.validation), refusées puis acceptées.

Les contraintes posées sont un EXEMPLE (exemple issu des tests, données fictives) sur un plan réel.

Usage :  <venv>/bin/python tests/division/contraintes/generer_cas_contraintes.py /chemin/Planning-chantier
Sortie : tests/division/contraintes/cas-contraintes.json (identique d'une exécution à l'autre).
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

from generer_references import charger_profero, ecrire, norm  # noqa: E402

DXF = RACINE / "scripts" / "fixtures" / "releve-imapper-reference.dxf"
CORRESPONDANCE = {"A-AREA": "ROOM"}
GROUPE = "G2"
NIVEAU_ID = "niveau-1"
MURS = ["obj-0092", "obj-0093"]  # axe entre pièces 0121/0122, axe entre pièces 0121/0123
PIECE = "obj-0123"


def pt(x, y):
    return {"type": "Point", "coordinates": [x, y]}


def etapes() -> list[dict[str, Any]]:
    """Chaque étape : l'outil de l'écran (entrées de l'utilisateur) et l'opération d'origine attendue."""
    zone = [[6.0, 9.8], [7.2, 9.8], [7.2, 11.4], [6.0, 11.4]]
    E = []

    def op(nom, outil, operations):
        E.append({"nom": nom, "action": "operations", "outil": outil, "operations": operations})

    # Outils de dessin (PlanStage.onGeometry : { op: add_constraint, type, geometry })
    op("point-chute", {"outil": "point", "type": "SOIL_STACK", "clics": [[8.4, 12.5]]},
       [{"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(8.4, 12.5)}])
    op("ligne-porte", {"outil": "line", "type": "INTERIOR_DOOR", "clics": [[4.0, 9.3], [4.0, 10.0]], "fin": "entree"},
       [{"op": "add_constraint", "type": "INTERIOR_DOOR", "geometry": {"type": "LineString", "coordinates": [[4.0, 9.3], [4.0, 10.0]]}}])
    op("zone-circulation", {"outil": "polygon", "type": "MANDATORY_CIRCULATION_ZONE", "clics": zone, "fin": "double-clic"},
       [{"op": "add_constraint", "type": "MANDATORY_CIRCULATION_ZONE",
         "geometry": {"type": "Polygon", "coordinates": [zone + [zone[0]]]}}])
    op("point-entree", {"outil": "point", "type": "ENTRANCE", "clics": [[9.0, 6.4]]},
       [{"op": "add_constraint", "type": "ENTRANCE", "geometry": pt(9.0, 6.4)}])
    op("ligne-fenetre", {"outil": "line", "type": "WINDOW", "clics": [[10.3, 8.0], [10.3, 9.0]], "fin": "terminer"},
       [{"op": "add_constraint", "type": "WINDOW", "geometry": {"type": "LineString", "coordinates": [[10.3, 8.0], [10.3, 9.0]]}}])
    op("ligne-passage-projete", {"outil": "line", "type": "INTERIOR_DOOR", "clics": [[5.4, 8.0], [6.1, 8.0]], "fin": "entree"},
       [{"op": "add_constraint", "type": "INTERIOR_DOOR", "geometry": {"type": "LineString", "coordinates": [[5.4, 8.0], [6.1, 8.0]]}}])
    # Nature des murs (PropertiesPanel, fieldset « Nature structurelle »)
    op("mur-porteur", {"outil": "nature_mur", "mur": MURS[0], "statut": "BEARING"},
       [{"op": "set_wall_structure", "wall_stable_id": MURS[0], "status": "BEARING"}])
    op("cloison-modifiable", {"outil": "cloison_modifiable", "mur": MURS[1], "valeur": "true", "statut_actuel": "UNKNOWN"},
       [{"op": "set_wall_structure", "wall_stable_id": MURS[1], "status": "NON_BEARING", "modifiable": True}])
    # Hauteurs : contrainte rattachée à la pièce (« Ajouter… » puis valeurs)
    op("hauteur-rattachee", {"outil": "rattacher", "cible": PIECE, "type": "CEILING_HEIGHT"},
       [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": PIECE}])
    op("hauteur-valeur", {"outil": "valeurs", "contrainte": "ctr-0007", "type": "CEILING_HEIGHT", "saisie": {"height_m": "2,55"}},
       [{"op": "update_constraint", "stable_id": "ctr-0007", "values": {"height_m": 2.55}}])
    # Valeurs, existence, confirmation (ConstraintPanel)
    op("chute-valeurs", {"outil": "valeurs", "contrainte": "ctr-0001", "type": "SOIL_STACK",
                         "saisie": {"kind": "EU_EV", "diameter_mm": "100", "z_m": "", "served_levels": "", "linked_to": ""}},
       [{"op": "update_constraint", "stable_id": "ctr-0001",
         "values": {"kind": "EU_EV", "diameter_mm": 100, "z_m": None, "served_levels": None, "linked_to": None}}])
    op("chute-existante", {"outil": "existence", "contrainte": "ctr-0001", "valeur": "EXISTING"},
       [{"op": "update_constraint", "stable_id": "ctr-0001", "existence": "EXISTING"}])
    op("porte-existante", {"outil": "existence", "contrainte": "ctr-0002", "valeur": "EXISTING"},
       [{"op": "update_constraint", "stable_id": "ctr-0002", "existence": "EXISTING"}])
    op("fenetre-existante", {"outil": "existence", "contrainte": "ctr-0005", "valeur": "EXISTING"},
       [{"op": "update_constraint", "stable_id": "ctr-0005", "existence": "EXISTING"}])
    op("passage-projete", {"outil": "existence", "contrainte": "ctr-0006", "valeur": "PLANNED"},
       [{"op": "update_constraint", "stable_id": "ctr-0006", "existence": "PLANNED"}])
    op("zone-observee", {"outil": "confirmation", "contrainte": "ctr-0003", "valeur": "OBSERVED"},
       [{"op": "update_constraint", "stable_id": "ctr-0003", "confirmation": "OBSERVED"}])
    # Verrou et commentaire (LockAndComment)
    op("verrou", {"outil": "verrou", "element": "ctr-0001", "verrouille": False},
       [{"op": "set_locked", "stable_id": "ctr-0001", "locked": True}])
    op("refus-deplacer-verrouillee", {"outil": "deplacer", "contrainte": "ctr-0001", "x": "8,5", "y": "12.6"},
       [{"op": "update_constraint", "stable_id": "ctr-0001", "geometry": pt(8.5, 12.6)}])
    op("deverrou", {"outil": "verrou", "element": "ctr-0001", "verrouille": True},
       [{"op": "set_locked", "stable_id": "ctr-0001", "locked": False}])
    op("deplacer", {"outil": "deplacer", "contrainte": "ctr-0001", "x": "8,5", "y": "12.6"},
       [{"op": "update_constraint", "stable_id": "ctr-0001", "geometry": pt(8.5, 12.6)}])
    op("commentaire", {"outil": "commentaire", "element": MURS[0], "texte": "Mur de refend repéré sur place (exemple)"},
       [{"op": "set_comment", "stable_id": MURS[0], "comment": "Mur de refend repéré sur place (exemple)"}])
    op("verrou-mur", {"outil": "verrou", "element": MURS[0], "verrouille": False},
       [{"op": "set_locked", "stable_id": MURS[0], "locked": True}])
    op("refus-mur-verrouille", {"outil": "nature_mur", "mur": MURS[0], "statut": "NON_BEARING"},
       [{"op": "set_wall_structure", "wall_stable_id": MURS[0], "status": "NON_BEARING"}])
    # Refus : doublon, mauvaise cible, mauvaise géométrie
    op("refus-doublon-hauteur", {"outil": "rattacher", "cible": PIECE, "type": "CEILING_HEIGHT"},
       [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": PIECE}])
    op("refus-mauvaise-cible", {"outil": "rattacher", "cible": PIECE, "type": "EXTERIOR_WALL"},
       [{"op": "add_constraint", "type": "EXTERIOR_WALL", "target_stable_id": PIECE}])
    op("refus-geometrie", {"outil": "line", "type": "SOIL_STACK", "clics": [[1, 1], [2, 2]], "fin": "entree"},
       [{"op": "add_constraint", "type": "SOIL_STACK", "geometry": {"type": "LineString", "coordinates": [[1, 1], [2, 2]]}}])
    op("refus-valeur", {"outil": "valeurs", "contrainte": "ctr-0007", "type": "CEILING_HEIGHT", "saisie": {"height_m": "-1"}},
       [{"op": "update_constraint", "stable_id": "ctr-0007", "values": {"height_m": -1}}])
    # Suppression
    op("supprimer-zone", {"outil": "supprimer", "contrainte": "ctr-0003"},
       [{"op": "delete_constraint", "stable_id": "ctr-0003"}])
    E.append({"nom": "annuler", "action": "undo"})
    E.append({"nom": "retablir", "action": "redo"})
    E.append({"nom": "jalon", "action": "checkpoint", "label": "Contraintes saisies (exemple)"})
    E.append({"nom": "validation-technique-sans-geometrie", "action": "validate_technical", "note": None})
    E.append({"nom": "validation-geometrie", "action": "validate_geometry", "scale_confirmed": True})
    E.append({"nom": "validation-technique-elements-proposes", "action": "validate_technical", "note": "Revue faite (exemple)"})
    E.append({"nom": "refus-confirmer-elements-verrou", "action": "operations", "outil": {"outil": "confirmer_elements"}, "operations": "CONFIRMER_TOUT"})
    op("deverrou-mur", {"outil": "verrou", "element": MURS[0], "verrouille": True},
       [{"op": "set_locked", "stable_id": MURS[0], "locked": False}])
    E.append({"nom": "confirmer-elements", "action": "operations", "outil": {"outil": "confirmer_elements"}, "operations": "CONFIRMER_TOUT"})
    E.append({"nom": "validation-technique-geometrie-refusee", "action": "validate_technical", "note": None})
    return E


def etapes_validation() -> list[dict[str, Any]]:
    """Plan de test synthétique (géométrie validable) : parcours complet des validations."""
    E = [
        {"nom": "technique-sans-geometrie", "action": "validate_technical", "note": None},
        {"nom": "geometrie-echelle-non-confirmee", "action": "validate_geometry", "scale_confirmed": False},
        {"nom": "geometrie", "action": "validate_geometry", "scale_confirmed": True},
        {"nom": "technique-elements-proposes", "action": "validate_technical", "note": None},
        {"nom": "confirmer-elements", "action": "operations", "outil": {"outil": "confirmer_elements"}, "operations": "CONFIRMER_TOUT"},
        {"nom": "technique-geometrie-perimee", "action": "validate_technical", "note": None},
        {"nom": "geometrie-2", "action": "validate_geometry", "scale_confirmed": True},
        {"nom": "technique-reserves", "action": "validate_technical", "note": "Revue faite (exemple)"},
        {"nom": "contrainte-non-confirmee", "action": "operations", "outil": {"outil": "point", "type": "TECH_SHAFT", "clics": [[3.0, 3.0]]},
         "operations": [{"op": "add_constraint", "type": "TECH_SHAFT", "geometry": pt(3.0, 3.0)}]},
        {"nom": "observee", "action": "operations", "outil": {"outil": "confirmation", "contrainte": "ctr-0001", "valeur": "OBSERVED"},
         "operations": [{"op": "update_constraint", "stable_id": "ctr-0001", "confirmation": "OBSERVED"}]},
        {"nom": "geometrie-3", "action": "validate_geometry", "scale_confirmed": True},
        {"nom": "technique-contrainte-non-confirmee", "action": "validate_technical", "note": None},
    ]
    return E


SCENARIOS = [
    # nom, fichier, correspondance, groupe, étapes, nature
    ("releve-reel-g2", DXF, CORRESPONDANCE, GROUPE, etapes,
     "relevé iMapper RÉEL du dépôt (plan G2, A-AREA = pièce) ; contraintes posées : exemple issu des tests, données fictives"),
    ("appartement-validations", RACINE / "tests" / "division" / "fixtures" / "appartement_12x9_mm.dxf", None, None, etapes_validation,
     "exemple issu des tests, données fictives (fixture DXF synthétique de Profero Plan)"),
]


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    with tempfile.TemporaryDirectory(prefix="division-contraintes-") as tmp:
        os.chdir(tmp)  # aucun fichier écrit dans le dépôt Profero Plan
        scenarios = []
        for i, (nom, fichier, corr, groupe, fabrique, nature) in enumerate(SCENARIOS):
            sous = Path(tmp) / f"s{i}"
            sous.mkdir()
            scenarios.append(jouer(sous, nom, fichier, corr, groupe, fabrique(), nature))
    contenu = {
        "format": "division-contraintes/1",
        "profero_plan": profero, "niveau_id": NIVEAU_ID, "gamme": "EQUILIBREE", "murs": MURS, "piece": PIECE,
        "scenarios": scenarios,
    }
    taille = ecrire(ICI / "cas-contraintes.json", norm(contenu))
    for sc in scenarios:
        refus = sum(1 for e in sc["etapes"] if "erreur" in e)
        print(f"  {sc['nom']} : {len(sc['etapes'])} étapes ({refus} refus)")
    print(f"  -> cas-contraintes.json ({taille / 1024:.1f} Ko)")


def jouer(tmp: Path, nom: str, fichier: Path, corr, groupe, liste, nature) -> dict[str, Any]:
    from generer_cas_etat import Banc, CompteurObjets, compteur_contraintes, delta, meta  # noqa: E402
    from sqlalchemy.orm import Session

    import app.persistence.plans as plans
    from app.constraints import rules
    from app.domain.errors import DomainError
    from app.domain.tiers import default_config
    from app.generator.model import BuildingLevel, GenerationParams
    from app.generator.preparation import prepare
    from app.persistence import editing, validation
    from app.redistribution.context import build_env

    data = fichier.read_bytes()
    tier = default_config().EQUILIBREE
    params = GenerationParams()
    banc = Banc(tmp)
    compteur_contraintes()
    with Session(banc.engine, expire_on_commit=False) as s:
        pid, lid = banc.niveau(s)
        plans.new_id = CompteurObjets()
        _src, _rec, pv, _ = plans.import_source(s, pid, lid, "releve.dxf", data, None, corr, groupe)
        st0 = editing.load_state(s, pv)

        def lecture(pv) -> dict[str, Any]:
            st = editing.load_state(s, pv)
            status = validation.level_status(s, pid, lid)
            level = BuildingLevel(level_id=lid, label="RDC", elevation_m=None, ceiling_height_m=None,
                                  plan_version=pv.version, state_version=pv.state_version or pv.version)
            prep = prepare(st, level, status, params, tier).report
            env = build_env(st, level, status, params, tier)
            verdicts = {}
            for w in MURS:
                if w in st.objects:
                    for a in ("OPEN_WALL", "REMOVE_WALL"):
                        verdicts[f"{w}:{a}"] = rules.evaluate(st, rules.Action(action=a, target_stable_id=w), tier)
            if PIECE in st.objects:
                verdicts[f"{PIECE}:USE_AS_HABITABLE"] = rules.evaluate(
                    st, rules.Action(action="USE_AS_HABITABLE", target_stable_id=PIECE), tier)
            return {
                "revue": {**validation.review(st), "geometry_blockers": validation.geometry_blockers(st)[0]},
                "statut": status,
                "preparation": {"level": level.model_dump(), "status": status, **prep},
                "regles": verdicts,
                "contexte_pro": {
                    "links": [{"id": l["id"], "kind": l["kind"], "verdict": l["verdict"], "wall": l["wall"]} for l in env.links],
                    "entrances": [e["id"] for e in env.entrances], "windows": len(env.windows),
                    "stacks": [k for k, _ in env.stacks], "room_status": env.room_status,
                    "locked_sources": sorted(env.locked_sources),
                },
            }

        def val(v) -> dict[str, Any]:
            return {"kind": v.kind, "status": v.status, "plan_version": v.plan_version, "state_version": v.state_version,
                    "blockers": v.blockers, "reserves": v.reserves, "details": v.details, "note": v.note}

        sortie = []
        depart = {"version": meta(pv), **lecture(pv)}
        for e in liste:
            cur = plans.get_version(s, pid, lid, None)
            r: dict[str, Any] = dict(e)
            r["version_base"] = cur.version
            try:
                if e["action"] == "operations":
                    ops = e["operations"]
                    if ops == "CONFIRMER_TOUT":  # ConstraintsSpace : « Confirmer les N éléments proposés »
                        rv = validation.review(editing.load_state(s, cur))
                        ops = [{"op": "confirm_elements", "stable_ids": [k for ids in rv["unconfirmed_elements"].values() for k in ids]}]
                        r["operations"] = ops
                    npv, created = editing.apply(s, pid, lid, cur.version, ops)
                    r["creees"] = created
                elif e["action"] == "undo":
                    npv = editing.undo(s, pid, lid, cur.version)
                elif e["action"] == "redo":
                    npv = editing.redo(s, pid, lid, cur.version)
                elif e["action"] == "checkpoint":
                    npv = editing.checkpoint(s, pid, lid, cur.version, e["label"])
                elif e["action"] == "validate_geometry":
                    r["validation"] = val(validation.validate_geometry(s, pid, lid, cur.version, e["scale_confirmed"], None, None))
                    npv = cur
                elif e["action"] == "validate_technical":
                    r["validation"] = val(validation.validate_technical(s, pid, lid, cur.version, e["note"]))
                    npv = cur
            except DomainError as ex:
                s.rollback()
                r["erreur"] = ex.error.model_dump()
                sortie.append(r)
                continue
            r["version"] = meta(npv)
            r["peut_annuler"] = editing.can_undo(s, npv)
            r["peut_retablir"] = bool(npv.redo_stack)
            r["etat"] = delta(editing.load_state(s, npv), st0)
            r.update(lecture(npv))
            sortie.append(r)
    rel = fichier.resolve().relative_to(RACINE).as_posix()
    return {"nom": nom, "nature": nature, "source": {"fichier": rel, "groupe_plan": groupe, "correspondance": corr},
            "depart": depart, "etapes": sortie}


if __name__ == "__main__":
    main()
