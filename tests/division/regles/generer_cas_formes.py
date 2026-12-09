#!/usr/bin/env python3
"""Cas « formes libres » des règles de Profero Plan (projet « Division de bâtiments », tâche 8b).

Les réponses de référence de la tâche 1 ne contiennent presque que des pièces rectangulaires. Ce script
fait tourner le VRAI moteur de Profero Plan (validation des géométries, moteur de règles contextuel,
règles PRO-001 à PRO-010) sur un petit plan SYNTHÉTIQUE dont toutes les formes sont non convexes ou
obliques : pièce en L, pièce en U, pièce « en flèche », mur oblique de largeur variable, zones non
convexes, le tout tourné de 23° (aucun côté parallèle aux axes). Il enregistre les réponses ; le
script scripts/verif-division-regles.mjs vérifie que le moteur JavaScript les reproduit.

Exemple issu des tests, données fictives : le plan est inventé, il ne correspond à aucun chantier.

Usage (même environnement Python que generer_references.py : Python 3.12, Shapely 2.2.0 / GEOS 3.14.1) :

    <venv>/bin/python tests/division/regles/generer_cas_formes.py /chemin/vers/Planning-chantier

Sortie : tests/division/regles/cas-formes-libres.json (contenu identique d'une exécution à l'autre :
aucun hasard, aucune horloge). Le dépôt Profero Plan n'est pas modifié.
"""

import copy
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ICI = Path(__file__).resolve().parent
sys.path.insert(0, str(ICI.parent))

from generer_references import Depot, charger_profero, ecrire, etat_json, norm  # noqa: E402

FORMAT = "division-regles-formes-libres/1"
ANGLE = 23.0  # rotation de tout le plan (degrés, autour de l'origine)
NIVEAU = "L"


# ---------------------------------------------------------------------------------------------- formes

def tourne(p):
    """Rotation de ANGLE autour de l'origine, arrondie à 6 décimales (les JSON gardent 9 décimales)."""
    a = math.radians(ANGLE)
    x, y = p
    return [round(x * math.cos(a) - y * math.sin(a), 6), round(x * math.sin(a) + y * math.cos(a), 6)]


def anneau(pts, fermer=True):
    r = [tourne(p) for p in pts]
    return r + [r[0]] if fermer else r


def poly(pts, trous=()):
    return {"type": "Polygon", "coordinates": [anneau(pts), *[anneau(t) for t in trous]]}


def ligne(*pts):
    return {"type": "LineString", "coordinates": [tourne(p) for p in pts]}


def point(p):
    return {"type": "Point", "coordinates": tourne(p)}


# pièces (repère non tourné) : A en L, B concave à bord oblique, C en U, D « en flèche »
A = [(0, 0), (6, 0), (6, 2.5), (3, 2.5), (3, 5), (0, 5)]
B = [(3.1, 2.6), (6, 2.6), (6.8, 5.5), (4.5, 5.5), (4.5, 4.2), (3.1, 4.2)]
C = [(0, 5.6), (7, 5.6), (7, 9.6), (5, 9.6), (5, 7.6), (2, 7.6), (2, 9.6), (0, 9.6)]
D = [(6.1, 0), (11, 0), (11, 4), (9, 3), (7.4, 4.4), (6.1, 2.5)]
# murs : W1 et W2 rectangulaires (mais tournés), W3 oblique de largeur variable entre B et D
W1 = [(3, 2.5), (6, 2.5), (6, 2.6), (3, 2.6)]
W2 = [(6, 0), (6.1, 0), (6.1, 2.5), (6, 2.5)]
W3 = [(6, 2.6), (6.1, 2.5), (7.4, 4.4), (6.8, 5.5)]
W4 = [(11, 0), (11.8, 0), (11.8, 4), (11, 4)]  # mur ancien épais (0,8 m) : une fenêtre sur son axe est élargie
ENVELOPPE = [(-0.2, -0.2), (11.2, -0.2), (11.2, 4.2), (7.2, 9.8), (-0.2, 9.8)]


def piece(sid, pts):
    from shapely.geometry import shape
    g = poly(pts)
    lp = shape(g).representative_point()
    return {"kind": "POLYGON", "layer": f"Piece__{sid}", "geometry": g, "area_m2": round(shape(g).area, 6),
            "label_point": [round(lp.x, 6), round(lp.y, 6)],
            "element_type": "ROOM", "classification": "IDENTIFIED", "classification_source": "TEST",
            "properties": {"plan_group": "G1"}, "locked": False, "comment": None}


def mur(axe, emprise, epaisseur, longueur=True):
    props = {"footprint_m": anneau(emprise, fermer=False), "thickness_m": epaisseur, "plan_group": "G1"}
    g = ligne(*axe)
    if longueur:
        props["length_m"] = round(math.dist(*g["coordinates"]), 6)
    return {"kind": "LINE", "layer": "Walls", "geometry": g, "area_m2": None, "label_point": None, "element_type": "WALL",
            "classification": "IDENTIFIED", "classification_source": "TEST", "properties": props, "locked": False,
            "comment": None}


def contrainte(ctype, geometry, values=None, existence="EXISTING", confirmation="CONFIRMED", target=None,
               category="CIRCULATION", locked=False):
    return {"category": category, "type": ctype, "geometry": geometry, "target_stable_id": target,
            "values": values or {}, "existence": existence, "confirmation": confirmation, "origin": "USER",
            "locked": locked, "comment": None, "level_id": NIVEAU}


def plan_oblique():
    from app.domain.plan_state import PlanState
    st = PlanState()
    st.objects.update({"A": piece("A", A), "B": piece("B", B), "C": piece("C", C), "D": piece("D", D),
                       "W1": mur([(3, 2.55), (6, 2.55)], W1, 0.1),
                       "W2": mur([(6.05, 0), (6.05, 2.5)], W2, 0.1),
                       "W3": mur([(6.05, 2.55), (7.1, 4.95)], W3, 0.2, longueur=False),
                       "W4": mur([(11.4, 0), (11.4, 4)], W4, 0.8)})
    struct = lambda w, s: contrainte("WALL_STRUCTURE", None, {"status": s, "modifiable": None, "height_m": None},  # noqa: E731
                                     target=w, category="STRUCTURE")
    st.constraints.update({
        "ws-W1": struct("W1", "NON_BEARING"), "ws-W3": struct("W3", "BEARING"),
        "d1": contrainte("INTERIOR_DOOR", ligne((4, 2.4), (4, 2.7)), {"width_m": 0.8, "height_m": None}),
        "d2": contrainte("INTERIOR_DOOR", ligne((5.9, 1), (6.2, 1)), {"width_m": 0.9, "height_m": None}),
        "d3": contrainte("INTERIOR_DOOR", ligne((5.5, 5.45), (5.5, 5.65)), {"width_m": 0.8, "height_m": None}),
        "e": contrainte("ENTRANCE", point((-0.1, 1))),
        "eu": contrainte("SOIL_STACK", point((9, 3.9)), {"z_m": None}, category="NETWORK"),
        "fen": contrainte("WINDOW", ligne((0.5, 9.6), (1.5, 9.6)), {"width_m": 1.0, "height_m": 1.2},
                          category="ENVELOPE"),
        "fen2": contrainte("WINDOW", ligne((11.4, 1), (11.4, 2.2)), {"width_m": 1.2, "height_m": None},
                           category="ENVELOPE"),
        "pt": contrainte("COLUMN", point((3.5, 6.2)), {"section_m": 0.3}, category="STRUCTURE"),
    })
    return st


# ---------------------------------------------------------------------------------------------- cas

def validation_geometries():
    from app.domain.catalog import TYPES, CatalogError, validate_geometry
    par_type = {t.type: t for t in TYPES}
    l_ouvert = poly(A)
    l_ouvert["coordinates"][0] = l_ouvert["coordinates"][0][:-1]
    cas = [
        ("zone interdite en L tournée", "FORBIDDEN_ZONE", poly(A)),
        ("zone interdite en U", "FORBIDDEN_ZONE", poly(C)),
        ("zone interdite en L, contour non refermé", "FORBIDDEN_ZONE", l_ouvert),
        ("zone interdite avec un trou", "FORBIDDEN_ZONE", poly(D, [[(8, 0.5), (10, 0.5), (10, 2), (8, 2)]])),
        ("zone interdite en nœud papillon", "FORBIDDEN_ZONE", poly([(0, 0), (4, 3), (4, 0), (0, 3)])),
        ("zone interdite dont le contour se touche", "FORBIDDEN_ZONE",
         poly([(0, 0), (6, 0), (6, 6), (3, 6), (3, 3), (3, 6), (0, 6)])),
        ("zone interdite à trou débordant", "FORBIDDEN_ZONE", poly(A, [[(1, 1), (7, 1), (7, 2), (1, 2)]])),
        ("accès à préserver oblique en trois segments", "PRESERVED_ACCESS", ligne((0, 0), (2, 1), (3, 4))),
        ("accès à préserver de longueur nulle", "PRESERVED_ACCESS", ligne((2, 2), (2, 2))),
    ]
    out = []
    for nom, t, g in cas:
        try:
            validate_geometry(par_type[t], g, False)
            r = {"ok": True}
        except CatalogError as e:
            r = {"erreur": {"code": e.code, "message": str(e), "field": e.field}}
        out.append({"nom": nom, "type": t, "geometrie": g, "resultat": r})
    return out


def moteur_regles(depot):
    from app.constraints.rules import Action, evaluate
    from app.domain.tiers import default_config
    cfg = default_config()
    st = plan_oblique()
    st.objects["ENV"] = {"kind": "POLYGON", "layer": "Enveloppe", "geometry": poly(ENVELOPPE), "area_m2": None,
                         "label_point": None, "element_type": "ROOM", "classification": "IDENTIFIED",
                         "classification_source": "TEST", "properties": {"plan_group": "G1", "role": "ENVELOPE"},
                         "locked": False, "comment": None}
    st.objects["WF"] = mur([(11.2, 4.2), (7.2, 9.8)], [(11.15, 4.15), (11.25, 4.25), (7.25, 9.85), (7.15, 9.75)], 0.14,
                           longueur=False)
    zone_u = [(7.5, 5), (10, 5), (10, 7.5), (9, 7.5), (9, 6), (8.5, 6), (8.5, 7.5), (7.5, 7.5)]
    st.constraints.update({
        "acc": contrainte("PRESERVED_ACCESS", ligne((1, 0.5), (2.5, 1.5), (2.5, 3))),
        "zi": contrainte("FORBIDDEN_ZONE", poly(zone_u), category="GEOMETRY"),
        "zn": contrainte("INACCESSIBLE_ZONE", poly([(0.5, 6), (1.5, 6), (1.5, 9), (1, 7), (0.5, 9)]), category="GEOMETRY",
                         locked=True),
        "rmp": contrainte("SLOPED_CEILING", poly([(4, 8), (8, 8), (8, 10), (6, 9), (4, 10)]), {}, category="GEOMETRY"),
        "eu2": contrainte("SOIL_STACK", point((1, 4.5)), {"z_m": 0.4}, category="NETWORK"),
    })
    e = st.constraints["e"]["geometry"]["coordinates"]
    acc = st.constraints["acc"]["geometry"]["coordinates"]
    zu = st.constraints["zi"]["geometry"]["coordinates"][0]
    part = lambda *pts: {"action": "ADD_PARTITION", "geometry": {"type": "LineString", "coordinates": [list(p) for p in pts]}}  # noqa: E731
    cas = [
        ("cloisons : enveloppe non convexe et oblique", [
            part(tourne((1, 1)), tourne((2, 4))),           # dans l'enveloppe
            part(tourne((10, 6)), tourne((11, 8))),         # dans le pan coupé, hors de l'enveloppe
            part(tourne((8.5, 9)), tourne((9.5, 8))),       # à cheval sur le pan coupé
        ]),
        ("cloisons : contact et traversée (accès linéaire, entrée ponctuelle)", [
            part(tourne((4, 1)), acc[1]),                   # s'arrête sur un sommet intérieur de l'accès : traverse
            part(tourne((4, 1)), acc[2]),                   # s'arrête sur l'extrémité de l'accès : contact
            part(tourne((0.5, 3)), tourne((2, 2)), tourne((3, 2.2))),  # croise l'accès
            part(tourne((1, 3)), e),                        # s'arrête sur l'entrée : contact
            part(tourne((1, 3)), e, tourne((-1, -1))),      # passe par l'entrée : obstruction
        ]),
        ("cloisons : zone interdite en U", [
            part(zu[4], zu[5]),                             # le long du fond du U : contact seulement
            part(tourne((8.7, 6.5)), tourne((8.7, 8))),     # dans l'échancrure du U
            part(tourne((8, 6.5)), tourne((9.5, 6.5))),     # traverse les deux branches
            part(tourne((1, 6.5)), tourne((1.2, 8))),       # zone verrouillée non convexe
        ]),
        ("pièce d'eau et évacuation (pièce concave)", [
            {"action": "RELOCATE_WET_ROOM", "geometry": poly(B)},
            {"action": "RELOCATE_WET_ROOM", "geometry": poly(C)},
            {"action": "NEW_DRAIN", "geometry": point((8, 1))},
        ]),
        ("murs obliques : façade, ouverture, démolition", [
            {"action": "NEW_FACADE_OPENING", "target_stable_id": "WF"},
            {"action": "NEW_FACADE_OPENING", "target_stable_id": "W3"},
            {"action": "OPEN_WALL", "target_stable_id": "W3"},
            {"action": "REMOVE_WALL", "target_stable_id": "W1"},
            {"action": "KEEP_WALL", "target_stable_id": "W2"},
        ]),
        ("usage habitable sous rampant non convexe", [
            {"action": "USE_AS_HABITABLE", "target_stable_id": "C"},
            {"action": "USE_AS_HABITABLE", "target_stable_id": "D"},
        ]),
    ]
    out = []
    for nom, actions in cas:
        res = {}
        for tier in (None, "ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE"):
            tp = getattr(cfg, tier) if tier else None
            res[tier or "SANS_GAMME"] = [evaluate(st, Action(action=a["action"], target_stable_id=a.get("target_stable_id"),
                                                             geometry=a.get("geometry")), tp) for a in actions]
        out.append({"nom": nom, "actions": actions, "resultats_par_gamme": res})
    return {"plan": depot(etat_json(st)), "cas": out}


def regles_pro(depot):
    from app.domain.tiers import default_config
    from app.generator.model import BuildingLevel, GenerationParams, ScoreWeightsIn
    from app.prorules.evaluate import RuleContext, combine, evaluate
    from app.prorules.registry import effective
    from app.redistribution.context import build_env, initial_state
    from app.redistribution.evaluate import evaluate as evaluate3b
    from app.redistribution.state import add_space, empty_state
    from app.usages.generator import arch_note
    from shapely.geometry import Polygon, shape

    level = BuildingLevel(level_id=NIVEAU, label="N1", elevation_m=0, ceiling_height_m=2.6, plan_version=1, state_version=1)
    ok = {"available_for_generator": True, "technically_validated": True}
    weights = ScoreWeightsIn()
    cfg = default_config()
    out = []

    def env_de(survey=None, tier="EQUILIBREE"):
        env = build_env(plan_oblique(), level, ok, GenerationParams(), getattr(cfg, tier))
        env.survey = survey or {}
        return env

    def cas(nom, st, env, settings=None, others=(), ev=None):
        ev = ev if ev is not None else evaluate3b(st, env, weights)
        res = evaluate(RuleContext(st, ev, env, list(others)), effective(settings or {}))
        out.append({"nom": nom, "entree": {
            "plan": depot(etat_json(env.plan)), "niveau": env.level, "statut": env.status, "parametres": env.params,
            "gamme": env.tier.label, "survey": env.survey, "etat": depot(st), "reglages": settings or {},
            "autres_niveaux": [{"elevation_m": o["elevation_m"], "level_id": o.get("level_id"), "etat": depot(o["state"])}
                               for o in others],
            "evaluation_3b": depot(ev)},
            "resultats": res, "synthese": {**combine(ev["status"], res), "architecture": arch_note(res)}})

    env = env_de()
    base = initial_state(env)
    base["assignments"] = {k: "A" for k in "ABCD"}
    st1 = copy.deepcopy(base)
    st1["uses"] = {"A": "LIVING", "B": "BATHROOM", "C": "BEDROOM", "D": "KITCHEN"}
    cas("plan oblique : bains concave et cuisine en flèche, chambre en U", st1, env)
    st2 = copy.deepcopy(base)
    st2["uses"] = {"A": "KITCHEN", "B": "BATHROOM", "C": "BEDROOM", "D": "LIVING"}
    cas("plan oblique : cuisine en L adossée aux bains", st2, env)
    petits = {"double_bed_w_m": 1.2, "double_bed_l_m": 1.8, "single_bed_w_m": 0.8, "single_bed_l_m": 1.8,
              "clearance_m": 0.5, "wardrobe_length_m": 1.0, "wardrobe_depth_m": 0.5}
    cas("plan oblique : gabarits réduits (chambre en U)", st2, env, {"PRO-005": {"params": petits}})
    grands = {"double_bed_w_m": 3, "double_bed_l_m": 3, "single_bed_w_m": 2, "single_bed_l_m": 3, "clearance_m": 1.2}
    cas("plan oblique : lits très grands (chambre en U)", st1, env, {"PRO-005": {"params": grands}})
    moyens = {"double_bed_w_m": 2.4, "double_bed_l_m": 2.6, "single_bed_w_m": 0.9, "single_bed_l_m": 1.9, "clearance_m": 0.6}
    cas("plan oblique : lit simple seulement (chambre en U)", st1, env, {"PRO-005": {"params": moyens}})
    st3 = copy.deepcopy(base)
    st3["uses"] = {"A": "LIVING", "B": "WC", "C": "KITCHEN", "D": "BEDROOM"}
    st3["removed_walls"] = ["W1"]
    cas("plan oblique : chambre en flèche, cuisine en U, mur supprimé", st3, env, {"PRO-005": {"params": petits}})

    # PRO-008 : niveau supérieur (pièces humides décalées), repère commun confirmé avec rotation
    autre = copy.deepcopy(base)
    autre["uses"] = {"A": "BATHROOM", "C": "WC", "D": "KITCHEN"}
    sans_repere = {"elevation_m": 3.0, "state": autre}
    cas("PRO-008 superposition de formes obliques", st1, env, {"PRO-008": {"params": {"alignment_confirmed": 1}}},
        [sans_repere])
    survey = {"level_id": NIVEAU, "alignments": {
        NIVEAU: {"reference_level_id": None},
        "L2": {"reference_level_id": NIVEAU, "confirmed": True, "dx_m": 0.35, "dy_m": -0.2, "rotation_deg": 7.5}}}
    cas("PRO-008 repère commun confirmé (rotation 7,5°)", st1, env_de(survey), None,
        [{"elevation_m": 3.0, "level_id": "L2", "state": autre}])

    # PRO-006 seul, sur des formes non convexes ou obliques
    seul6 = {f"PRO-{n:03d}": {"enabled": n == 6} for n in range(1, 11)}
    formes = {
        "U": Polygon(anneau(C)), "flèche": Polygon(anneau(D)), "concave à bord oblique": Polygon(anneau(B)),
        "haltère (étranglement de 0,6 m)": Polygon(anneau([(0, 0), (3, 0), (3, 1.2), (4, 1.2), (4, 0), (7, 0), (7, 3),
                                                            (4, 3), (4, 1.8), (3, 1.8), (3, 3), (0, 3)])),
        "étoile": Polygon(anneau([(0, 0), (2, 1.5), (4, 0), (3.2, 2.4), (5, 4), (2.6, 3.6), (2, 6), (1.4, 3.6),
                                  (-1, 4), (0.8, 2.4)])),
        "avec gaine (trou)": shape(poly(A, [[(1, 1), (1.6, 1), (1.6, 1.6), (1, 1.6)]])),
    }
    env6 = env_de()
    for nom, g in formes.items():
        s6 = empty_state(0.07)
        k = add_space(s6, g, "T", ["R"], True)
        s6["assignments"] = {k: "A"}
        cas(f"PRO-006 forme {nom}", s6, env6, seul6,
            ev={"surfaces": {}, "units": [], "links": [], "status": "CONDITIONNEL"})
    return out


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    repo = Path(sys.argv[1]).resolve()
    profero = charger_profero(repo)
    depot = Depot()
    resultat = {
        "format": FORMAT, "profero_plan": profero, "angle_rotation_deg": ANGLE,
        "note": "Exemple issu des tests, données fictives : plan synthétique inventé, aucun chantier.",
        "validation_geometrie": validation_geometries(),
        "moteur_regles": moteur_regles(depot),
        "regles_pro": regles_pro(depot),
    }
    resultat["entrees_partagees"] = depot.items
    n = ecrire(ICI / "cas-formes-libres.json", norm(resultat))
    print(f"cas-formes-libres.json : {n} octets")


if __name__ == "__main__":
    main()
