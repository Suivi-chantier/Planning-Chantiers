#!/usr/bin/env python3
"""Cas de géométrie calculés par Shapely (projet « Division de bâtiments », tâche 2).

Complète les réponses de référence de la tâche 1 (tests/division/references/) pour le module
JavaScript de géométrie (src/Division/geometrie/) : chaque opération Shapely utilisée par le moteur
de Profero Plan est appliquée à des polygones RÉELS des références (pièces des plans DXF, espaces et
cloisons des variantes 3B) et à des cas difficiles (pièce en L, polygone tourné, oblique, trous, points
dupliqués…). Les résultats sont écrits en pleine précision (WKT de Shapely, nombres exacts).

Usage (même environnement Python que generer_references.py : Shapely 2.2.0 / GEOS 3.14.1) :

    <venv>/bin/python tests/division/geometrie/generer_cas_shapely.py /chemin/vers/Planning-chantier

Sortie : tests/division/geometrie/cas-shapely.json (contenu identique d'une exécution à l'autre).
Exemple issu des tests, données fictives : aucun plan de ce fichier ne correspond à un chantier.
"""

import json
import math
import sys
from pathlib import Path

import shapely
from shapely import STRtree
from shapely.affinity import rotate, scale, translate
from shapely.geometry import LineString, MultiLineString, MultiPolygon, Point, Polygon, box, mapping, shape
from shapely.ops import nearest_points, polygonize, split, unary_union
from shapely.prepared import prep
from shapely.validation import explain_validity

ICI = Path(__file__).resolve().parent
REF = ICI.parent / "references"
SORTIE = ICI / "cas-shapely.json"


def gj(g):
    return json.loads(json.dumps(mapping(g)))


def mesures(p):
    rp = p.representative_point()
    c = p.centroid
    return {
        "aire": p.area, "longueur": p.length, "centroide": [c.x, c.y], "point_interieur": [rp.x, rp.y],
        "bornes": list(p.bounds), "antihoraire": p.exterior.is_ccw, "valide": p.is_valid,
        "explication": explain_validity(p), "wkt": p.wkt, "enveloppe_convexe": p.convex_hull.wkt,
        "rectangle_minimal": p.minimum_rotated_rectangle.wkt,
    }


def charger_polygones():
    """Polygones réels des références : pièces et contours des DXF, espaces / cloisons 3B (dédoublonnés)."""
    vus, out = set(), []

    def ajouter(nom, rings):
        cle = json.dumps(rings)
        if cle in vus or not rings or len(rings[0]) < 4:
            return
        vus.add(cle)
        out.append({"nom": nom, "anneaux": rings})

    for f in sorted(REF.glob("*.json")):
        d = json.loads(f.read_text())
        for el in d["import"]["elements"]:
            if el["kind"] == "POLYGON" and el["geometry"]["type"] == "Polygon":
                ajouter(f"{f.stem}/{el['id']}", el["geometry"]["coordinates"])

    def parcourir(x, nom):
        if isinstance(x, dict):
            if "spaces" in x and "partitions" in x and "doors" in x:
                for k, s in sorted(x["spaces"].items()):
                    ajouter(f"{nom}/{k}", s["polygon"]["coordinates"])
                for k, s in sorted(x["circulations"].items()):
                    ajouter(f"{nom}/{k}", s["polygon"]["coordinates"])
                for k, p in sorted(x["partitions"].items()):
                    if p["footprint"]["type"] == "Polygon":
                        ajouter(f"{nom}/{k}", p["footprint"]["coordinates"])
            for v in x.values():
                parcourir(v, nom)
        elif isinstance(x, list):
            for v in x:
                parcourir(v, nom)

    parcourir(json.loads((REF / "communs" / "redecoupage-3b.json").read_text()), "3b")
    for f in sorted(REF.glob("*.json")):
        parcourir(json.loads(f.read_text()).get("parcours_application", {}), f.stem)
    return out


def cas_difficiles():
    L = [[0, 0], [6, 0], [6, 2.5], [2.5, 2.5], [2.5, 7], [0, 7], [0, 0]]
    cas = {
        "pièce en L": [L],
        "pièce en L tournée de 30°": [list(map(list, rotate(Polygon(L), 30, origin=(0, 0)).exterior.coords))],
        "pièce en L décalée loin de l'origine": [[[x + 652341.27, y + 6862210.5] for x, y in L]],
        "pièce en U (sens horaire)": [[[0, 0], [0, 5], [1.2, 5], [1.2, 1.1], [3.8, 1.1], [3.8, 5], [5, 5], [5, 0], [0, 0]]],
        "parallélogramme oblique": [[[0, 0], [5, 0.3], [6.4, 3.9], [1.4, 3.6], [0, 0]]],
        "trapèze à côtés obliques": [[[0.13, 0.07], [7.91, 0.02], [6.4, 4.44], [1.27, 4.71], [0.13, 0.07]]],
        "triangle": [[[0, 0], [4.2, 0], [1.3, 3.3], [0, 0]]],
        "étoile concave": [[[math.cos(t * math.pi / 5) * (3 if t % 2 == 0 else 1.2), math.sin(t * math.pi / 5) * (3 if t % 2 == 0 else 1.2)] for t in range(10)]
                           + [[3.0, 0.0]]],
        "carré avec trou": [[[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]], [[4, 3], [6, 3], [6, 5], [4, 5], [4, 3]]],
        "deux trous": [[[0, 0], [12, 0], [12, 6], [0, 6], [0, 0]], [[1, 1], [3, 1], [3, 2], [1, 2], [1, 1]],
                       [[6, 2], [9, 2], [9, 5], [6, 5], [6, 2]]],
        "points dupliqués": [[[0, 0], [0, 0], [4, 0], [4, 0], [4, 3], [0, 3], [0, 3], [0, 0]]],
        "points alignés sur un côté": [[[0, 0], [2, 0], [4, 0], [4, 3], [2, 3], [0, 3], [0, 0]]],
        "pièce très étroite": [[[0, 0], [8, 0], [8, 0.05], [0, 0.05], [0, 0]]],
        "centimètres décimaux": [[[0.127, 0.033], [3.517, 0.033], [3.5175, 2.6665], [0.127, 2.6665], [0.127, 0.033]]],
        "nœud papillon": [[[0, 0], [10, 8], [10, 0], [0, 8], [0, 0]]],
        "anneau qui se touche": [[[0, 0], [6, 0], [6, 6], [3, 6], [3, 3], [3, 6], [0, 6], [0, 0]]],
        "trou hors contour": [[[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]], [[20, 20], [21, 20], [21, 21], [20, 21], [20, 20]]],
        "trou qui touche le contour": [[[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]], [[0, 3], [4, 3], [4, 5], [0, 5], [0, 3]]],
        "trous imbriqués": [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[1, 1], [9, 1], [9, 9], [1, 9], [1, 1]],
                            [[3, 3], [5, 3], [5, 5], [3, 5], [3, 3]]],
        "intérieur déconnecté": [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[5, 0], [8, 5], [5, 10], [2, 5], [5, 0]]],
        "trop peu de points": [[[0, 0], [1, 0], [1, 0], [0, 0]]],
        "anneau qui se recoupe sur un côté": [[[0, 0], [5, 0], [10, 0], [0, 0]]],
    }
    return [{"nom": k, "anneaux": v} for k, v in cas.items()]


def validation_profero(api, rings):
    """Validation par la vraie fonction de Profero Plan (app.geometry.polygons.build_polygon)."""
    from app.domain.errors import DomainError
    from app.geometry.polygons import build_polygon, floor_area_m2
    try:
        p = build_polygon([tuple(c) for c in rings[0]], [[tuple(c) for c in h] for h in rings[1:]])
        return {"valide": True, "surface_m2": floor_area_m2(p)}
    except DomainError as e:
        return {"valide": False, "code": e.error.code, "message": e.error.message, "champ": e.error.field}


def main():
    api = Path(sys.argv[1]) / "services" / "api"
    sys.path.insert(0, str(api))
    sys.dont_write_bytecode = True

    reels = charger_polygones()
    difficiles = cas_difficiles()
    polys = reels + difficiles
    geoms = [Polygon(p["anneaux"][0], p["anneaux"][1:]) for p in polys]
    for p, g in zip(polys, geoms):
        p.update(mesures(g))
        p["profero"] = validation_profero(api, p["anneaux"])
        if g.is_valid:
            p["orientation_anneaux"] = [shapely.is_ccw(r) for r in [g.exterior, *g.interiors]]
    valides = [i for i, g in enumerate(geoms) if g.is_valid]

    # Paires : voisins réels (même plan / même variante) et cas construits
    paires = []
    groupes = {}
    for i in valides:
        groupes.setdefault(polys[i]["nom"].rsplit("/", 1)[0], []).append(i)
    for nom, ids in sorted(groupes.items()):
        ids = ids[:9]
        for a in range(len(ids)):
            for b in range(a + 1, len(ids)):
                paires.append((ids[a], ids[b]))
    idx = {p["nom"]: i for i, p in enumerate(polys)}
    ajout = [("pièce en L", "carré avec trou"), ("pièce en L tournée de 30°", "parallélogramme oblique"),
             ("carré avec trou", "deux trous"), ("étoile concave", "triangle"), ("pièce en U (sens horaire)", "pièce en L"),
             ("trapèze à côtés obliques", "pièce en L tournée de 30°"), ("points dupliqués", "points alignés sur un côté"),
             ("pièce très étroite", "triangle"), ("pièce en L", "pièce en L")]
    paires += [(idx[a], idx[b]) for a, b in ajout]
    out_paires = []
    for a, b in paires:
        ga, gb = geoms[a], geoms[b]
        out_paires.append({
            "a": a, "b": b,
            "union": ga.union(gb).wkt, "intersection": ga.intersection(gb).wkt,
            "difference": ga.difference(gb).wkt, "difference_inverse": gb.difference(ga).wkt,
            "difference_symetrique": ga.symmetric_difference(gb).wkt,
            "intersects": ga.intersects(gb), "touches": ga.touches(gb), "contains": ga.contains(gb),
            "within": ga.within(gb), "covers": ga.covers(gb), "overlaps": ga.overlaps(gb),
            "distance": ga.distance(gb), "hausdorff": ga.hausdorff_distance(gb),
        })

    # Unions de listes (unary_union : ordre de l'arbre STR de GEOS)
    unions = []
    for nom, ids in sorted(groupes.items()):
        if len(ids) >= 2:
            unions.append({"indices": ids, "wkt": unary_union([geoms[i] for i in ids]).wkt})
            unions.append({"indices": ids[::-1], "wkt": unary_union([geoms[i] for i in ids[::-1]]).wkt})
        unions.append({"indices": ids[:1], "wkt": unary_union([geoms[i] for i in ids[:1]]).wkt})

    # Tampons (buffer) : bandes de cloison, polygones (onglet / rond), points
    tampons = []
    for i in valides[:: max(1, len(valides) // 40)]:
        for d, js in [(0.05, 2), (0.35, 2), (-0.1, 2), (-0.45, 2), (1e-6, 2), (0.0, 1), (1e-6, 1), (0.05, 1)]:
            t = geoms[i].buffer(d, join_style=js)
            tampons.append({"geom": gj(geoms[i]), "distance": d, "jointure": js, "extremite": 1, "wkt": t.wkt, "aire": t.area})
    for ln in ([[0, 0], [4, 0]], [[1.2, 3.4], [5.6, 7.8]], [[0, 0], [3, 0], [3, 2]], [[2.592488716, 9.579677826], [8.624355653, 13.062177826]]):
        for d, cap, js in [(0.035, 2, 2), (0.1, 2, 2), (0.35, 1, 1), (0.05, 1, 1)]:
            t = LineString(ln).buffer(d, cap_style=cap, join_style=js)
            tampons.append({"geom": gj(LineString(ln)), "distance": d, "jointure": js, "extremite": cap, "wkt": t.wkt, "aire": t.area})
    for pt, d in [((1.5, 2.5), 0.9), ((0, 0), 1.0), ((3.217, 4.1), 0.45), ((2, 2), 0.15)]:
        t = Point(pt).buffer(d)
        tampons.append({"geom": gj(Point(pt)), "distance": d, "jointure": 1, "extremite": 1, "wkt": t.wkt, "aire": t.area})
    # Cas où les courbes décalées se recoupent (assemblage général : surface comparée)
    u_forme = Polygon([(0, 0), (6, 0), (6, 4), (3.2, 4), (3.2, 1), (2.8, 1), (2.8, 4), (0, 4)])
    deux_carres = MultiPolygon([box(0, 0, 2, 2), box(2.3, 0, 4.3, 2)])
    troue = Polygon([(0, 0), (8, 0), (8, 6), (0, 6)], [[(1, 1), (7, 1), (7, 5), (1, 5)]])
    zigzag = LineString([(0, 0), (2, 0.3), (0.1, 0.6), (2.2, 0.9)])
    for g, d, js, cap in [(u_forme, -0.3, 2, 1), (u_forme, -0.3, 1, 1), (u_forme, 0.5, 1, 1), (u_forme, 0.5, 2, 1),
                          (deux_carres, 0.2, 2, 1), (deux_carres, 0.2, 1, 1), (troue, 0.6, 1, 1), (troue, -0.2, 2, 1),
                          (troue, 0.0, 1, 1), (zigzag, 0.4, 1, 1), (zigzag, 0.2, 2, 2)]:
        t = g.buffer(d, join_style=js, cap_style=cap)
        tampons.append({"geom": gj(g), "distance": d, "jointure": js, "extremite": cap, "wkt": t.wkt, "aire": t.area})

    # Découpes par une ligne (shapely.ops.split)
    decoupes = []
    for i in valides[:: max(1, len(valides) // 25)]:
        g = geoms[i]
        x0, y0, x1, y1 = g.bounds
        for ln in ([[(x0 + x1) / 2, y0 - 1], [(x0 + x1) / 2, y1 + 1]], [[x0 - 1, (y0 + y1) / 2], [x1 + 1, (y0 + y1) / 2]],
                   [[x0 - 1, y0 + (y1 - y0) * 0.3], [x1 + 1, y0 + (y1 - y0) * 0.6]]):
            decoupes.append({"poly": i, "ligne": ln, "wkt": split(g, LineString(ln)).wkt,
                             "corde": g.intersection(LineString(ln)).wkt})

    # Distances, points les plus proches, contenance avec tolérance
    distances = []
    for i in valides[:: max(1, len(valides) // 30)]:
        g = geoms[i]
        x0, y0, x1, y1 = g.bounds
        for pt in [((x0 + x1) / 2, (y0 + y1) / 2), (x1 + 0.35, y0), (x0, y0), (x0 - 1.1, y1 + 0.7), (x1, (y0 + y1) / 2)]:
            P = Point(pt)
            n = nearest_points(P, g)
            distances.append({"poly": i, "point": list(pt), "distance": P.distance(g), "contient": g.contains(P),
                              "couvre": g.covers(P), "contient_tolerance": g.buffer(1e-6).contains(P),
                              "plus_proches": [[n[0].x, n[0].y], [n[1].x, n[1].y]]})
        seg = LineString([(x0 - 0.5, y0 - 0.5), (x1 + 0.2, y0 - 2)])
        n = nearest_points(g, seg)
        distances.append({"poly": i, "ligne": [list(c) for c in seg.coords], "distance": seg.distance(g),
                          "intersects": seg.intersects(g), "crosses": seg.crosses(g),
                          "plus_proches": [[n[0].x, n[0].y], [n[1].x, n[1].y]]})

    # Transformations affines
    affines = []
    for i in valides[:: max(1, len(valides) // 15)]:
        g = geoms[i]
        affines.append({"poly": i, "rotation": [-37.5, [0, 0]], "wkt": rotate(g, -37.5, origin=(0, 0)).wkt})
        affines.append({"poly": i, "rotation": [90, [1.5, 2]], "wkt": rotate(g, 90, origin=(1.5, 2)).wkt})
        affines.append({"poly": i, "translation": [0.35, -1.2], "wkt": translate(g, 0.35, -1.2).wkt})
        affines.append({"poly": i, "echelle": [0.01, 0.01, [0, 0]], "wkt": scale(g, 0.01, 0.01, origin=(0, 0)).wkt})

    # Index spatial (STRtree de Shapely : ordre des réponses = ordre de l'arbre)
    index = []
    for graine, n in [(1, 12), (2, 40), (3, 150)]:
        k = graine * 7919
        boites = []
        for j in range(n):
            k = (k * 1103515245 + 12345) % 2147483648
            x = (k % 1000) / 10
            k = (k * 1103515245 + 12345) % 2147483648
            y = (k % 1000) / 10
            boites.append([x, y, x + 1 + (j % 5), y + 1 + (j % 3)])
        boites += [[10, 0, 11, 1], [10, 2, 11, 3], [10, 4, 11, 5], [10, 6, 11, 7]]  # centres x égaux
        t = STRtree([box(*b) for b in boites])
        reqs = [[0, 0, 50, 50], [20, 20, 60, 80], [9, 0, 12, 8], [-5, -5, 200, 200]]
        index.append({"boites": boites, "requetes": reqs, "reponses": [[int(r) for r in t.query(box(*q))] for q in reqs]})

    # Polygonisation (contour extérieur des relevés)
    polygonisations = []
    for lignes in ([[[0, 0], [4, 0]], [[4, 0], [4, 3]], [[4, 3], [0, 3]], [[0, 3], [0, 0]], [[2, 0], [2, 3]]],
                   [[[0, 0], [6, 0], [6, 4], [0, 4], [0, 0]], [[3, -1], [3, 5]], [[-1, 2], [7, 2]]]):
        polygonisations.append({"lignes": lignes, "wkt": [p.wkt for p in polygonize(unary_union([LineString(c) for c in lignes]))]})

    doc = {
        "format": "division-geometrie-shapely/1",
        "nature": "Exemple issu des tests, données fictives : polygones des réponses de référence et cas construits.",
        "environnement": {"shapely": shapely.__version__, "geos": shapely.geos_version_string},
        "polygones": polys, "paires": out_paires, "unions": unions, "tampons": tampons, "decoupes": decoupes,
        "distances": distances, "affines": affines, "index": index, "polygonisations": polygonisations,
    }
    SORTIE.write_text(json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(",", ":"), default=lambda o: o.item()) + "\n", encoding="utf-8")
    print(f"{SORTIE} : {len(polys)} polygones, {len(out_paires)} paires, {len(unions)} unions, {len(tampons)} tampons, "
          f"{len(decoupes)} découpes, {len(distances)} distances, {len(affines)} affines, {len(index)} index")


if __name__ == "__main__":
    main()
