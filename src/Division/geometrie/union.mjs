// Union d'une liste de géométries (module pur) : `unary_union` de Shapely.
//
// Reprise de GEOS UnaryUnionOp + CascadedPolygonUnion : les polygones sont rangés dans un arbre
// STR (capacité 10), pris dans l'ordre des feuilles, puis unis deux à deux par moitiés
// successives. Cet ordre détermine le premier sommet des contours résultats : il est reproduit.
// Un seul polygone est rendu tel quel (copie), sans réorientation — comme GEOS.

import { ArbreSTR } from "./index-spatial.mjs";
import { superposer, assembler } from "./superposition.mjs";
import { polygonesDe, lignesDe, pointsDe } from "./mesures.mjs";

const poly = (c) => ({ type: "Polygon", coordinates: c });

function restreindreAuxPolygones(g) {
  if (g.type === "Polygon" || g.type === "MultiPolygon") return g;
  if (g.type === "GeometryCollection") {
    return { type: "MultiPolygon", coordinates: g.geometries.filter((x) => x.type === "Polygon").map((x) => x.coordinates) };
  }
  return { type: "Polygon", coordinates: [] };
}

function unionBinaire(geoms, deb, fin) {
  if (fin - deb === 0) return null;
  if (fin - deb === 1) return structuredClone(geoms[deb]);
  if (fin - deb === 2) return restreindreAuxPolygones(superposer(geoms[deb], geoms[deb + 1], "union", { direct: true }));
  const mil = Math.floor((fin + deb) / 2);
  const g0 = unionBinaire(geoms, deb, mil);
  const g1 = unionBinaire(geoms, mil, fin);
  if (g0 === null) return g1;
  if (g1 === null) return g0;
  return restreindreAuxPolygones(superposer(g0, g1, "union", { direct: true }));
}

/** Union en cascade de polygones (GEOS CascadedPolygonUnion). */
export function unionPolygones(polygones) {
  if (!polygones.length) return null;
  const arbre = new ArbreSTR(polygones);
  const ordre = arbre.elementsOrdonnes().map((i) => polygones[i]);
  return unionBinaire(ordre, 0, ordre.length);
}

/** `unary_union` / `union_all` de Shapely sur une liste de géométries GeoJSON. */
export function unionMultiple(geoms) {
  const polys = [], lignes = [], points = [];
  for (const g of geoms) {
    if (!g) continue;
    polys.push(...polygonesDe(g).map(poly));
    lignes.push(...lignesDe(g));
    points.push(...pointsDe(g));
  }
  if (points.length) throw new Error("Union de points : non prise en charge");
  const uPolys = polys.length ? unionPolygones(polys) : null;
  let uLignes = null;
  if (lignes.length) {
    const combine = assembler([], lignes, [], 1);
    uLignes = superposer(combine, { type: "Point", coordinates: [] }, "union", { direct: true });
  }
  if (uLignes && uPolys) return superposer(uLignes, uPolys, "union");
  return uLignes ?? uPolys ?? { type: "GeometryCollection", geometries: [] };
}
