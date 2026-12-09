#!/usr/bin/env python3
"""Cas « état du plan et versions » de Profero Plan (projet « Division de bâtiments », tâche 9).

Les réponses de référence de la tâche 1 ne couvrent qu'une partie des opérations d'édition et ne couvrent
pas l'enchaînement des versions (annuler, rétablir, jalons, comparaison, conflits), que Profero Plan faisait
en base. Ce script fait tourner le VRAI Profero Plan :

- famille « operations » : la fonction pure `domain.plan_state.apply_operations` (et `diff_states`) sur
  chaque opération, avec ses cas d'erreur (verrou, cible, catalogue, doublon, atomicité…) ;
- famille « versions » : la couche base `persistence.editing` (apply / undo / redo / checkpoint / diff) et
  l'import `persistence.plans.import_source`, sur une base SQLite TEMPORAIRE créée par les migrations de
  Profero Plan (comme ses tests), en rejouant les scénarios de `tests/test_phase2.py` et
  `tests/test_persistence.py` (et quelques compléments).

Exemple issu des tests, données fictives : les plans sont les fixtures DXF synthétiques de Profero Plan
(`tests/division/fixtures/`).

Usage (même environnement Python que generer_references.py) :

    <venv>/bin/python tests/division/etat/generer_cas_etat.py /chemin/vers/Planning-chantier

Sortie : tests/division/etat/cas-etat-versions.json (identique d'une exécution à l'autre : identifiants
stables, aucune horloge). Le dépôt Profero Plan n'est pas modifié.

Identifiants (cf. tests/division/README.md) : objets importés « obj-0001 »… dans l'ordre de l'import
(compteur remis à zéro à chaque import), contraintes créées « ctr-0001 »… dans l'ordre de création
(compteur remis à zéro à chaque cas ou scénario). Les états des versions sont écrits en DIFFÉRENCE de
l'état importé de départ : contraintes complètes + objets dont le contenu a changé.
"""

import copy
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True
ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI.parent))

from generer_references import (  # noqa: E402
    NIVEAU_ID, CompteurIds, charger_profero, ecrire, erreur, etat_depuis_import, etat_json,
)

FIXTURES = ICI.parent / "fixtures"
BASES = {
    # nom -> (fichier DXF, groupe de plan) ; l'état de départ JS se relit dans references/<dxf>.json
    "imapper_G1": ("imapper_like_cm.dxf", "G1"),
    "appartement": ("appartement_12x9_mm.dxf", None),
}


def compteur_contraintes() -> CompteurIds:
    import app.domain.plan_state as ps
    c = CompteurIds()
    ps.uuid = c
    return c


class CompteurObjets:
    """Remplace new_id() de persistence.plans (identifiant stable des objets importés)."""

    def __init__(self) -> None:
        self.n = 0

    def __call__(self) -> str:
        self.n += 1
        return f"obj-{self.n:04d}"


def etat_base(nom: str):
    from app.importers.dxf import import_dxf
    fichier, groupe = BASES[nom]
    return etat_depuis_import(import_dxf((FIXTURES / fichier).read_bytes(), plan_group=groupe))


def delta(st, st0) -> dict[str, Any]:
    """État écrit en différence de l'état de départ (objets jamais ajoutés ni retirés par l'édition)."""
    assert set(st.objects) == set(st0.objects), "objets ajoutés / retirés : cas non prévu"
    return {"contraintes": st.constraints,
            "objets_modifies": {k: st.objects[k] for k in sorted(st.objects) if st.objects[k] != st0.objects[k]}}


# ------------------------------------------------------------------------------------------- opérations pures

def ids_base(st0):
    walls = sorted(k for k, o in st0.objects.items() if o["classification_source"] == "PARALLEL_LINES")
    rooms = sorted(k for k, o in st0.objects.items() if o["element_type"] == "ROOM" and o["kind"] == "POLYGON")
    autres = sorted(k for k, o in st0.objects.items() if o["element_type"] is None)
    return walls, rooms, autres


def cas_operations() -> list[dict[str, Any]]:
    from app.domain.plan_state import apply_operations, diff_states
    st_imp = etat_base("imapper_G1")
    st_app = etat_base("appartement")
    W, R, X = ids_base(st_imp)
    porteur = next(k for k, o in sorted(st_app.objects.items()) if o["layer"] == "PORTEUR")
    mur_app = next(k for k, o in sorted(st_app.objects.items()) if o["element_type"] == "WALL")
    ouv = next((k for k, o in sorted(st_imp.objects.items()) if o["element_type"] in ("DOOR", "WINDOW", "OPENING")), None)
    pt = lambda x, y: {"type": "Point", "coordinates": [x, y]}  # noqa: E731
    zone = {"type": "Polygon", "coordinates": [[[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]]}
    zone2 = {"type": "Polygon", "coordinates": [[[1, 1], [2, 1], [2, 4], [1, 4], [1, 1]]]}
    ligne = {"type": "LineString", "coordinates": [[2, 0], [3.2, 0]]}
    lock_w0 = [{"op": "set_locked", "stable_id": W[0], "locked": True}]
    ws_w0 = [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "BEARING"}]
    stack = [{"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(1, 1)}]
    I = "imapper_G1"  # noqa: E741
    cas: list[tuple[str, str, list, list]] = [
        # classify
        ("classify : mur (propriétés inconnues ajoutées)", "appartement", [],
         [{"op": "classify", "stable_id": porteur, "element_type": "WALL"}]),
        ("classify : sans type", "appartement", [], [{"op": "classify", "stable_id": porteur, "element_type": None}]),
        ("classify : pièce", I, [], [{"op": "classify", "stable_id": X[0], "element_type": "ROOM"}] if X else []),
        ("classify : élément introuvable", I, [], [{"op": "classify", "stable_id": "inexistant", "element_type": "WALL"}]),
        ("classify : une contrainte n'est pas un objet", I, stack,
         [{"op": "classify", "stable_id": "ctr-0001", "element_type": "WALL"}]),
        ("classify : objet verrouillé", I, lock_w0, [{"op": "classify", "stable_id": W[0], "element_type": None}]),
        # confirm_elements
        ("confirm_elements : murs proposés", I, [], [{"op": "confirm_elements", "stable_ids": W[:3]}]),
        ("confirm_elements : objet sans type proposé", "appartement", [],
         [{"op": "confirm_elements", "stable_ids": [porteur]}]),
        ("confirm_elements : un verrouillé dans la liste", I, lock_w0,
         [{"op": "confirm_elements", "stable_ids": [W[1], W[0]]}]),
        ("confirm_elements : introuvable", I, [], [{"op": "confirm_elements", "stable_ids": ["nope"]}]),
        # set_wall_structure
        ("set_wall_structure : porteur confirmé", I, [], ws_w0),
        ("set_wall_structure : avec commentaire, hauteur et modifiable", I, [],
         [{"op": "set_wall_structure", "wall_stable_id": W[1], "status": "NON_BEARING", "modifiable": True,
           "height_m": 2.7, "comment": "sondage"}]),
        ("set_wall_structure : statut absent = inconnu", I, [], [{"op": "set_wall_structure", "wall_stable_id": W[1]}]),
        ("set_wall_structure : mise à jour puis retour à inconnu", I, ws_w0,
         [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "UNKNOWN"}]),
        ("set_wall_structure : mise à jour partielle (garde le statut)", I, ws_w0,
         [{"op": "set_wall_structure", "wall_stable_id": W[0], "modifiable": False}]),
        ("set_wall_structure : statut invalide", I, [],
         [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "PORTEUR"}]),
        ("set_wall_structure : hauteur négative", I, [],
         [{"op": "set_wall_structure", "wall_stable_id": W[0], "height_m": -1}]),
        ("set_wall_structure : cible pièce refusée", I, [],
         [{"op": "set_wall_structure", "wall_stable_id": R[0], "status": "BEARING"}]),
        ("set_wall_structure : cible non classée", "appartement", [],
         [{"op": "set_wall_structure", "wall_stable_id": porteur, "status": "BEARING"}]),
        ("set_wall_structure : cible introuvable", I, [],
         [{"op": "set_wall_structure", "wall_stable_id": "inexistant", "status": "BEARING"}]),
        ("set_wall_structure : mur verrouillé", I, lock_w0, ws_w0),
        ("set_wall_structure : contrainte verrouillée", I,
         ws_w0 + [{"op": "set_locked", "stable_id": "ctr-0001", "locked": True}],
         [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "NON_BEARING"}]),
        ("set_wall_structure : mur de l'appartement", "appartement", [],
         [{"op": "set_wall_structure", "wall_stable_id": mur_app, "status": "BEARING", "height_m": 3}]),
        # add_constraint (catalogue : test_catalogue_et_controles_de_saisie)
        ("add_constraint : géométrie refusée (polygone pour une chute)", I, [],
         [{"op": "add_constraint", "type": "SOIL_STACK",
           "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}}]),
        ("add_constraint : champ inconnu", I, [],
         [{"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(0, 0), "values": {"pente": 2}}]),
        ("add_constraint : cible de mauvais type", I, [],
         [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": W[0], "values": {"height_m": 2.5}}]),
        ("add_constraint : valeur hors bornes", I, [],
         [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": R[0], "values": {"height_m": -1}}]),
        ("add_constraint : type inconnu", I, [], [{"op": "add_constraint", "type": "NOPE", "geometry": None}]),
        ("add_constraint : géométrie manquante", I, [], [{"op": "add_constraint", "type": "FORBIDDEN_ZONE"}]),
        ("add_constraint : cible requise", I, [], [{"op": "add_constraint", "type": "CEILING_HEIGHT"}]),
        ("add_constraint : cible introuvable", I, [],
         [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": "inexistant"}]),
        ("add_constraint : cible verrouillée", I, lock_w0,
         [{"op": "add_constraint", "type": "EXTERIOR_WALL", "target_stable_id": W[0]}]),
        ("add_constraint : valeur texte attendue nombre", I, [],
         [{"op": "add_constraint", "type": "WINDOW", "geometry": ligne, "values": {"width_m": "large"}}]),
        ("add_constraint : booléen attendu", I, [],
         [{"op": "add_constraint", "type": "WALL_STRUCTURE", "target_stable_id": W[0], "values": {"modifiable": "oui"}}]),
        ("add_constraint : valeur d'énumération inconnue", I, [],
         [{"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(0, 0), "values": {"kind": "ZZZ"}}]),
        ("add_constraint : géométrie auto-intersectante", I, [],
         [{"op": "add_constraint", "type": "FORBIDDEN_ZONE",
           "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]]]}}]),
        ("add_constraint : chute et fenêtre, valeurs inconnues (test_09)", I, [],
         [{"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(1, 1)},
          {"op": "add_constraint", "type": "WINDOW", "geometry": ligne, "values": {"width_m": 1.2}}]),
        ("add_constraint : hauteur sous plafond, existence et confirmation données", I, [],
         [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": R[0], "values": {"height_m": 2.62},
           "existence": "EXISTING", "confirmation": "OBSERVED", "comment": "mesure laser"}]),
        ("add_constraint : doublon sur la même cible", I,
         [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": R[0], "values": {"height_m": 2.5}}],
         [{"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": R[0], "values": {"height_m": 2.6}}]),
        ("add_constraint : zone interdite et zone de circulation", I, [],
         [{"op": "add_constraint", "type": "FORBIDDEN_ZONE", "geometry": zone},
          {"op": "add_constraint", "type": "MANDATORY_CIRCULATION_ZONE", "geometry": zone2}]),
        ("add_constraint : gaine, existence planifiée", I, [],
         [{"op": "add_constraint", "type": "TECH_SHAFT", "geometry": pt(2, 2), "values": {"usage": "VMC"},
           "existence": "PLANNED"}]),
        # update_constraint
        ("update_constraint : géométrie de zone (test catalogue)", I,
         [{"op": "add_constraint", "type": "MANDATORY_CIRCULATION_ZONE", "geometry": zone2}],
         [{"op": "update_constraint", "stable_id": "ctr-0001",
           "geometry": {"type": "Polygon", "coordinates": [[[1, 1], [3, 1], [3, 4], [1, 4], [1, 1]]]}}]),
        ("update_constraint : valeurs fusionnées, existence, confirmation", I, stack,
         [{"op": "update_constraint", "stable_id": "ctr-0001", "values": {"diameter_mm": 100},
           "existence": "EXISTING", "confirmation": "OBSERVED"}]),
        ("update_constraint : valeurs nulles = inconnues", I,
         [{"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(1, 1), "values": {"diameter_mm": 100}}],
         [{"op": "update_constraint", "stable_id": "ctr-0001", "values": {"diameter_mm": None}}]),
        ("update_constraint : valeurs absentes (None) sans effet", I, stack,
         [{"op": "update_constraint", "stable_id": "ctr-0001", "values": None}]),
        ("update_constraint : géométrie retirée d'une contrainte sans cible", I, stack,
         [{"op": "update_constraint", "stable_id": "ctr-0001", "geometry": None}]),
        ("update_constraint : géométrie de mauvais type", I, stack,
         [{"op": "update_constraint", "stable_id": "ctr-0001", "geometry": ligne}]),
        ("update_constraint : champ inconnu", I, stack,
         [{"op": "update_constraint", "stable_id": "ctr-0001", "values": {"pente": 1}}]),
        ("update_constraint : introuvable", I, [], [{"op": "update_constraint", "stable_id": "ctr-9999"}]),
        ("update_constraint : un objet n'est pas une contrainte", I, [],
         [{"op": "update_constraint", "stable_id": W[0], "values": {}}]),
        ("update_constraint : verrouillée", I, stack + [{"op": "set_locked", "stable_id": "ctr-0001", "locked": True}],
         [{"op": "update_constraint", "stable_id": "ctr-0001", "confirmation": "OBSERVED"}]),
        ("update_constraint : confirmation vide ignorée", I, stack,
         [{"op": "update_constraint", "stable_id": "ctr-0001", "confirmation": None, "existence": ""}]),
        # delete_constraint
        ("delete_constraint", I, stack + [{"op": "add_constraint", "type": "FORBIDDEN_ZONE", "geometry": zone}],
         [{"op": "delete_constraint", "stable_id": "ctr-0001"}]),
        ("delete_constraint : introuvable", I, [], [{"op": "delete_constraint", "stable_id": "ctr-0001"}]),
        ("delete_constraint : un objet n'est pas une contrainte", I, [], [{"op": "delete_constraint", "stable_id": W[0]}]),
        ("delete_constraint : verrouillée", I, ws_w0 + [{"op": "set_locked", "stable_id": "ctr-0001", "locked": True}],
         [{"op": "delete_constraint", "stable_id": "ctr-0001"}]),
        # set_locked
        ("set_locked : objet", I, [], lock_w0),
        ("set_locked : déverrouiller", I, lock_w0, [{"op": "set_locked", "stable_id": W[0], "locked": False}]),
        ("set_locked : contrainte", I, stack, [{"op": "set_locked", "stable_id": "ctr-0001", "locked": True}]),
        ("set_locked : introuvable", I, [], [{"op": "set_locked", "stable_id": "nope", "locked": True}]),
        ("set_locked : déverrouiller puis modifier dans le même lot", I, lock_w0,
         [{"op": "set_locked", "stable_id": W[0], "locked": False}] + ws_w0),
        # set_comment
        ("set_comment : objet", I, [], [{"op": "set_comment", "stable_id": W[1], "comment": "fissure"}]),
        ("set_comment : vide = effacé", I, [{"op": "set_comment", "stable_id": W[1], "comment": "x"}],
         [{"op": "set_comment", "stable_id": W[1], "comment": ""}]),
        ("set_comment : None = effacé", I, [{"op": "set_comment", "stable_id": W[1], "comment": "x"}],
         [{"op": "set_comment", "stable_id": W[1], "comment": None}]),
        ("set_comment : tronqué à 2000 caractères", I, [],
         [{"op": "set_comment", "stable_id": W[1], "comment": "é" * 1990 + "0123456789ABCDEF"}]),
        ("set_comment : contrainte", I, stack, [{"op": "set_comment", "stable_id": "ctr-0001", "comment": "à vérifier"}]),
        ("set_comment : objet verrouillé", I, lock_w0, [{"op": "set_comment", "stable_id": W[0], "comment": "x"}]),
        ("set_comment : introuvable", I, [], [{"op": "set_comment", "stable_id": "nope", "comment": "x"}]),
        # lots et atomicité
        ("opération inconnue", I, [], [{"op": "explode", "stable_id": W[0]}]),
        ("lot atomique : la 2e opération refusée n'applique rien (test_05)", I, lock_w0,
         [{"op": "set_comment", "stable_id": W[1], "comment": "ok"}] + ws_w0),
        ("lot atomique : 3e opération en erreur de catalogue", I, [],
         [{"op": "set_comment", "stable_id": W[1], "comment": "ok"}, ws_w0[0],
          {"op": "add_constraint", "type": "NOPE"}]),
        ("lot : créer puis modifier la contrainte créée", I, [],
         stack + [{"op": "update_constraint", "stable_id": "ctr-0001", "values": {"kind": "EU"}},
                  {"op": "set_comment", "stable_id": "ctr-0001", "comment": "créée et modifiée"}]),
        ("lot : verrouiller puis tenter de commenter", I, [],
         lock_w0 + [{"op": "set_comment", "stable_id": W[0], "comment": "x"}]),
        ("lot vide", I, [], []),
    ]
    if ouv:
        cas.append(("set_comment : ouverture", I, [], [{"op": "set_comment", "stable_id": ouv, "comment": "allège basse"}]))
    out = []
    bases = {"imapper_G1": st_imp, "appartement": st_app}
    for nom, base, prep, ops in cas:
        compteur_contraintes()
        st0 = bases[base]
        st1, prep_creees = apply_operations(st0, prep, NIVEAU_ID) if prep else (st0.clone(), [])
        entree = {"nom": nom, "base": base, "preparation": prep, "operations": ops,
                  "preparation_creees": prep_creees}
        before = copy.deepcopy(etat_json(st1))
        try:
            st2, created = apply_operations(st1, ops, NIVEAU_ID)
        except Exception as e:  # noqa: BLE001
            entree["erreur"] = erreur(e)
        else:
            entree["resultat"] = {"contraintes_creees": created, "difference": diff_states(st1, st2),
                                  "etat": delta(st2, st0)}
        assert etat_json(st1) == before, "apply_operations a modifié l'état d'entrée"
        out.append(entree)
    return out


def cas_differences() -> list[dict[str, Any]]:
    """diff_states sur des états construits à la main (ajouts, retraits, champs ignorés dans before/after)."""
    from app.domain.plan_state import PlanState, diff_states
    st0 = etat_base("imapper_G1")
    W, R, _ = ids_base(st0)
    a = st0.clone()
    b = st0.clone()
    b.objects[W[0]]["geometry"] = {"type": "LineString", "coordinates": [[0, 0], [1, 1]]}
    b.objects[W[0]]["properties"] = {**b.objects[W[0]]["properties"], "thickness_m": 0.3}
    b.objects[W[1]]["locked"] = True
    b.objects[W[1]]["comment"] = "x"
    b.objects[R[0]]["area_m2"] = 1  # 1 == 1.0 en Python
    b.objects["obj-9999"] = copy.deepcopy(b.objects[R[0]])
    del b.objects[R[1]]
    c1 = {"category": "NETWORK", "type": "SOIL_STACK", "geometry": {"type": "Point", "coordinates": [1, 1]},
          "target_stable_id": None, "values": {"kind": None}, "existence": "UNKNOWN", "confirmation": "CONFIRMED",
          "origin": "USER", "locked": False, "comment": None, "level_id": NIVEAU_ID}
    a.constraints["ctr-0001"] = copy.deepcopy(c1)
    a.constraints["ctr-0002"] = copy.deepcopy(c1)
    b.constraints["ctr-0001"] = {**copy.deepcopy(c1), "values": {"kind": "EU"}, "geometry": None, "level_id": "autre"}
    b.constraints["ctr-0003"] = copy.deepcopy(c1)
    c = st0.clone()
    c.objects[W[2]]["area_m2"] = 0.0
    d = st0.clone()
    d.objects[W[2]]["area_m2"] = None
    return [
        {"nom": "ajouts, retraits, champs modifiés", "base": "imapper_G1", "a": delta(a, st0) | {"objets_ajoutes": {}, "objets_retires": []},
         "b": {"contraintes": b.constraints, "objets_modifies": {k: b.objects[k] for k in sorted(b.objects)
                                                                 if k in st0.objects and b.objects[k] != st0.objects[k]},
               "objets_ajoutes": {"obj-9999": b.objects["obj-9999"]}, "objets_retires": [R[1]]},
         "difference": diff_states(a, b), "difference_inverse": diff_states(b, a)},
        {"nom": "états identiques", "base": "imapper_G1", "a": {"contraintes": {}, "objets_modifies": {}, "objets_ajoutes": {}, "objets_retires": []},
         "b": {"contraintes": {}, "objets_modifies": {}, "objets_ajoutes": {}, "objets_retires": []},
         "difference": diff_states(st0, st0.clone()), "difference_inverse": diff_states(st0, st0)},
        {"nom": "0.0 contre None", "base": "imapper_G1", "a": delta(c, st0) | {"objets_ajoutes": {}, "objets_retires": []},
         "b": delta(d, st0) | {"objets_ajoutes": {}, "objets_retires": []},
         "difference": diff_states(c, d), "difference_inverse": diff_states(d, c)},
        {"nom": "état vide", "base": None, "a": None, "b": None,
         "difference": diff_states(PlanState(), PlanState()), "difference_inverse": diff_states(PlanState(), PlanState())},
    ]


# ------------------------------------------------------------------------------------------- versions (base)

class Banc:
    """Base SQLite temporaire migrée (une par scénario), un projet, un bâtiment et un niveau « niveau-1 »."""

    def __init__(self, dossier: Path) -> None:
        from alembic.config import Config
        from app.config import settings
        from app.persistence import db as dbmod

        from alembic import command
        api = Path(sys.modules["app"].__file__).resolve().parents[1]
        settings.storage_dir = str(dossier / "storage")
        url = f"sqlite:///{dossier / 'cas.db'}"
        cfg = Config(str(api / "alembic.ini"))
        cfg.set_main_option("script_location", str(api / "alembic"))
        cfg.set_main_option("sqlalchemy.url", url)
        import logging
        logging.disable(logging.CRITICAL)
        command.upgrade(cfg, "head")
        logging.disable(logging.NOTSET)
        self.engine = dbmod.make_engine(url)

    def niveau(self, s):
        from app.persistence.models import Building, Level, Project
        p = Project(name="Projet test")
        s.add(p)
        s.flush()
        b = Building(project_id=p.id, label="Bât. A")
        s.add(b)
        s.flush()
        lv = Level(id=NIVEAU_ID, project_id=p.id, building_id=b.id, label="RDC")  # même identifiant que le JS
        s.add(lv)
        s.commit()
        return p.id, lv.id


def meta(pv) -> dict[str, Any]:
    return {"version": pv.version, "version_parent": pv.parent_version, "origine": pv.origin,
            "version_etat": pv.state_version, "etat_parent": pv.parent_state, "pile_retablir": pv.redo_stack,
            "libelle": pv.label, "resume_changements": pv.change_summary, "operations": pv.operations}


def scenarios_versions() -> list[tuple[str, str, Any]]:
    """(nom, base, fonction(W, R, porteur) -> étapes). Étapes : (action, base_version|None=courante, arguments)."""
    pt = lambda x, y: {"type": "Point", "coordinates": [x, y]}  # noqa: E731
    zone = {"type": "Polygon", "coordinates": [[[1, 1], [2, 1], [2, 4], [1, 4], [1, 1]]]}

    def s06(W, R, _):  # test_06_annuler_retablir_exact
        return [
            ("undo", 1, {}),
            ("operations", 1, {"operations": [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "NON_BEARING",
                                               "modifiable": True}]}),
            ("operations", 2, {"operations": [{"op": "add_constraint", "type": "TECH_SHAFT", "geometry": pt(2, 2),
                                               "values": {"usage": "VMC"}},
                                              {"op": "set_comment", "stable_id": W[1], "comment": "fissure"}]}),
            ("undo", 3, {}), ("undo", 4, {}), ("undo", 5, {}), ("redo", 5, {}), ("redo", 6, {}), ("redo", 7, {}),
            ("undo", 7, {}),
            ("operations", 8, {"operations": [{"op": "set_comment", "stable_id": W[2], "comment": "autre"}]}),
            ("redo", 9, {}), ("undo", 9, {}), ("undo", 10, {}), ("redo", 11, {}), ("redo", 12, {}),
            ("diff", None, {"a": 1, "b": 3}), ("diff", None, {"a": 3, "b": 5}), ("diff", None, {"a": 9, "b": 7}),
        ]

    def s06b(W, R, _):  # test_06b_conflit_de_version_sans_ecrasement
        return [
            ("operations", 1, {"operations": [{"op": "set_comment", "stable_id": W[0], "comment": "A"}]}),
            ("operations", 1, {"operations": [{"op": "set_comment", "stable_id": W[0], "comment": "B"}]}),
            ("undo", 1, {}), ("redo", 1, {}), ("checkpoint", 1, {"label": "trop tard"}),
            ("operations", 3, {"operations": [{"op": "set_comment", "stable_id": W[0], "comment": "C"}]}),
            ("undo", 2, {}),
            ("redo", 3, {}),
            ("operations", 3, {"operations": [{"op": "set_comment", "stable_id": W[0], "comment": "D"}]}),
            ("redo", 3, {}),
        ]

    def s10(W, R, _):  # test_10_version_archivee_jamais_modifiee + jalons
        return [
            ("operations", 1, {"operations": [{"op": "set_locked", "stable_id": W[0], "locked": True}]}),
            ("operations", 2, {"operations": [{"op": "set_wall_structure", "wall_stable_id": W[1], "status": "BEARING"}]}),
            ("undo", 3, {}), ("redo", 4, {}), ("undo", 5, {}),
            ("checkpoint", 6, {"label": "Jalon"}),
            ("diff", None, {"a": 1, "b": 7}), ("diff", None, {"a": 7, "b": 1}), ("diff", None, {"a": 3, "b": 7}),
            ("diff", None, {"a": 0, "b": 1}), ("diff", None, {"a": 1, "b": 99}),
            ("redo", 7, {}),
            ("checkpoint", 8, {"label": "Après rétablissement " + "x" * 250}),
            ("undo", 9, {}), ("undo", 10, {}), ("undo", 11, {}),
            ("redo", 11, {}),
            ("checkpoint", 12, {"label": "J3"}),
            ("operations", 13, {"operations": [{"op": "set_comment", "stable_id": W[2], "comment": "après jalon"}]}),
            ("undo", 14, {}), ("undo", 15, {}),
            ("diff", None, {"a": 13, "b": 14}),
        ]

    def s05(W, R, _):  # test_05_verrouillage
        return [
            ("operations", 1, {"operations": [{"op": "set_locked", "stable_id": W[0], "locked": True}]}),
            ("operations", 2, {"operations": [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "BEARING"}]}),
            ("operations", 2, {"operations": [{"op": "classify", "stable_id": W[0], "element_type": None}]}),
            ("operations", 2, {"operations": [{"op": "add_constraint", "type": "EXTERIOR_WALL", "target_stable_id": W[0]}]}),
            ("operations", 2, {"operations": [{"op": "set_comment", "stable_id": W[0], "comment": "x"}]}),
            ("operations", 2, {"operations": [{"op": "set_comment", "stable_id": W[1], "comment": "ok"},
                                              {"op": "set_wall_structure", "wall_stable_id": W[0], "status": "BEARING"}]}),
            ("operations", 2, {"operations": [{"op": "set_locked", "stable_id": W[0], "locked": False},
                                              {"op": "set_wall_structure", "wall_stable_id": W[0], "status": "BEARING"}]}),
            ("operations", 3, {"operations": [{"op": "set_locked", "stable_id": "ctr-0001", "locked": True}]}),
            ("operations", 4, {"operations": [{"op": "delete_constraint", "stable_id": "ctr-0001"}]}),
            ("undo", 4, {}), ("undo", 5, {}),
            ("operations", 6, {"operations": [{"op": "set_comment", "stable_id": W[0], "comment": "x"}]}),
            ("undo", 6, {}),
            ("operations", 7, {"operations": [{"op": "set_comment", "stable_id": W[0], "comment": "x"}]}),
        ]

    def s02(W, R, _):  # test_02 + test_07 + test_09
        return [
            ("operations", 1, {"operations": [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "BEARING"}]}),
            ("operations", 2, {"operations": [{"op": "set_wall_structure", "wall_stable_id": W[0], "status": "UNKNOWN"}]}),
            ("operations", 3, {"operations": [
                {"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": R[0], "values": {"height_m": 2.62}},
                {"op": "set_wall_structure", "wall_stable_id": W[1], "status": "BEARING"}]}),
            ("operations", 4, {"operations": [
                {"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(1, 1)},
                {"op": "add_constraint", "type": "WINDOW",
                 "geometry": {"type": "LineString", "coordinates": [[2, 0], [3.2, 0]]}, "values": {"width_m": 1.2}}]}),
            ("undo", 5, {}), ("undo", 6, {}), ("undo", 7, {}), ("undo", 8, {}), ("undo", 9, {}),
            ("redo", 9, {}), ("redo", 10, {}), ("redo", 11, {}), ("redo", 12, {}), ("redo", 13, {}),
            ("diff", None, {"a": 1, "b": 13}), ("diff", None, {"a": 13, "b": 1}),
        ]

    def scat(W, R, _):  # test_catalogue_et_controles_de_saisie
        err = [
            {"op": "add_constraint", "type": "SOIL_STACK",
             "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}},
            {"op": "add_constraint", "type": "SOIL_STACK", "geometry": pt(0, 0), "values": {"pente": 2}},
            {"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": W[0], "values": {"height_m": 2.5}},
            {"op": "add_constraint", "type": "CEILING_HEIGHT", "target_stable_id": R[0], "values": {"height_m": -1}},
            {"op": "add_constraint", "type": "NOPE", "geometry": None},
            {"op": "add_constraint", "type": "FORBIDDEN_ZONE"},
        ]
        return [("operations", 1, {"operations": [o]}) for o in err] + [
            ("operations", 1, {"operations": [{"op": "add_constraint", "type": "MANDATORY_CIRCULATION_ZONE", "geometry": zone}]}),
            ("operations", 2, {"operations": [{"op": "update_constraint", "stable_id": "ctr-0001",
                                               "geometry": {"type": "Polygon",
                                                            "coordinates": [[[1, 1], [3, 1], [3, 4], [1, 4], [1, 1]]]}}]}),
            ("operations", 3, {"operations": [{"op": "delete_constraint", "stable_id": "ctr-0001"}]}),
            ("undo", 4, {}),
            ("diff", None, {"a": 3, "b": 4}), ("diff", None, {"a": 4, "b": 5}),
        ]

    def sapp(W, R, porteur):  # test_persistence : confirmation, conflit, réimport
        return [
            ("operations", 1, {"operations": [{"op": "classify", "stable_id": porteur, "element_type": "WALL"}]}),
            ("operations", 1, {"operations": [{"op": "classify", "stable_id": porteur, "element_type": None}]}),
            ("operations", 2, {"operations": [{"op": "classify", "stable_id": porteur, "element_type": None}]}),
            ("import", None, {"mapping": {"PORTEUR": "WALL"}}),
            ("undo", 4, {}), ("redo", 5, {}), ("undo", 6, {}), ("undo", 7, {}), ("undo", 8, {}), ("undo", 9, {}),
            ("redo", 9, {}),
            ("diff", None, {"a": 1, "b": 4}), ("diff", None, {"a": 3, "b": 4}),
        ]

    return [("06 annuler / rétablir exact", "imapper_G1", s06),
            ("06b conflits de version sans écrasement", "imapper_G1", s06b),
            ("10 version archivée jamais modifiée, jalons", "imapper_G1", s10),
            ("05 verrouillage", "imapper_G1", s05),
            ("02 nature des murs, hauteurs, valeurs inconnues", "imapper_G1", s02),
            ("catalogue et contrôles de saisie", "imapper_G1", scat),
            ("appartement : confirmation, conflit, réimport", "appartement", sapp)]


def cas_versions(dossier: Path) -> list[dict[str, Any]]:
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    import app.persistence.plans as plans
    from app.domain.errors import DomainError
    from app.persistence import editing
    from app.persistence.models import PlanVersion

    out = []
    for i, (nom, base, fabrique) in enumerate(scenarios_versions()):
        sous = dossier / f"scenario-{i}"
        sous.mkdir()
        banc = Banc(sous)
        fichier, groupe = BASES[base]
        data = (FIXTURES / fichier).read_bytes()
        compteur_contraintes()
        with Session(banc.engine, expire_on_commit=False) as s:
            pid, lid = banc.niveau(s)
            plans.new_id = CompteurObjets()
            _src, _rec, pv1, _ = plans.import_source(s, pid, lid, "p.dxf", data, None, None, groupe)
            st0 = editing.load_state(s, pv1)
            W, R, _ = ids_base(st0)
            porteur = next((k for k, o in sorted(st0.objects.items()) if o["layer"] == "PORTEUR"), None)
            etapes = []
            for action, bv, args in fabrique(W, R, porteur):
                e: dict[str, Any] = {"action": action, "version_base": bv, **args}
                try:
                    if action == "operations":
                        pv, created = editing.apply(s, pid, lid, bv, args["operations"])
                        e["creees"] = created
                    elif action == "undo":
                        pv = editing.undo(s, pid, lid, bv)
                    elif action == "redo":
                        pv = editing.redo(s, pid, lid, bv)
                    elif action == "checkpoint":
                        pv = editing.checkpoint(s, pid, lid, bv, args["label"])
                    elif action == "import":
                        plans.new_id = CompteurObjets()
                        _src, _rec, pv, _ = plans.import_source(s, pid, lid, "p.dxf", data, None, args["mapping"], groupe)
                    elif action == "diff":
                        e["resultat"] = editing.diff(s, pid, lid, args["a"], args["b"])
                        etapes.append(e)
                        continue
                except DomainError as ex:
                    s.rollback()
                    e["erreur"] = ex.error.model_dump()
                    etapes.append(e)
                    continue
                e["version"] = meta(pv)
                e["peut_annuler"] = editing.can_undo(s, pv)
                e["peut_retablir"] = bool(pv.redo_stack)
                e["etat"] = delta(editing.load_state(s, pv), st0)
                etapes.append(e)
            historique = []
            for pv in s.scalars(select(PlanVersion).where(PlanVersion.level_id == lid).order_by(PlanVersion.version)):
                historique.append({**meta(pv), "etat": delta(editing.load_state(s, pv), st0)})
        out.append({"nom": nom, "base": base, "etapes": etapes, "historique": historique})
    return out


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    with tempfile.TemporaryDirectory(prefix="division-etat-") as tmp:
        os.chdir(tmp)  # aucun fichier écrit dans le dépôt Profero Plan
        contenu = {
            "format": "division-etat/1",
            "nature": "exemple issu des tests, données fictives (fixtures DXF synthétiques de Profero Plan)",
            "profero_plan": profero,
            "niveau_id": NIVEAU_ID,
            "bases": {k: {"fichier": f, "groupe_plan": g} for k, (f, g) in BASES.items()},
            "operations": cas_operations(),
            "differences": cas_differences(),
            "versions": cas_versions(Path(tmp)),
        }
    taille = ecrire(ICI / "cas-etat-versions.json", contenu)
    n_ver = sum(len(c["etapes"]) for c in contenu["versions"])
    print(f"  {len(contenu['operations'])} cas d'opérations, {len(contenu['differences'])} différences, "
          f"{len(contenu['versions'])} scénarios de versions ({n_ver} étapes) -> cas-etat-versions.json "
          f"({taille / 1024:.1f} Ko)")


if __name__ == "__main__":
    main()
