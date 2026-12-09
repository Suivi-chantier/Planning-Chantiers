// Constructions géométriques propres aux règles PRO (tâche 8, branchées sur le module partagé à la
// tâche 8b) : réécriture des outils _long_side, _shared, _fit de app/prorules/evaluate.py et de
// _cut_axis de app/redistribution/ops.py (Profero Plan).
//
// Tous les calculs passent par le module géométrique partagé (src/Division/geometrie/, mêmes
// résultats que Shapely / GEOS) : toute forme valide est traitée, convexe ou non, oblique ou non.
// Module pur.

import {
  aire, boite, coordonnees, contient, difference, enveloppe, EXTERIEUR, intersection, localiserPoint,
  polygonesDe, rectangleMinimal, tampon,
} from "../geometrie/geometrie.mjs";

const ONGLET = { jointure: "mitre" }; // join_style=2

/** Plus grand côté du rectangle englobant minimal (_long_side). */
export function grandCote(p) {
  const c = rectangleMinimal(p).coordinates[0];
  return Math.max(...[0, 1].map((i) => ((c[i + 1][0] - c[i][0]) ** 2 + (c[i + 1][1] - c[i][1]) ** 2) ** 0.5));
}

/**
 * Longueur de paroi commune (_shared de PRO-001) : bande de b située à moins de `gap` de a ; un contact
 * par un angle (aucun côté de la bande ne dépasse gap) est exclu.
 */
export function longueurParoiCommune(a, b, gap) {
  const band = intersection(tampon(a, gap + 1e-6, ONGLET), b);
  const lengths = polygonesDe(band).map((p) => ({ type: "Polygon", coordinates: p }))
    .filter((x) => aire(x) > 1e-9).map(grandCote);
  return lengths.filter((x) => x > gap + 1e-3).reduce((s, x) => s + x, 0);
}

/** Axe de découpe « auto » (_cut_axis) : grand côté du rectangle englobant minimal, sens déterministe. */
export function axeDecoupe(p) {
  const c = rectangleMinimal(p).coordinates[0];
  const e1 = [c[1][0] - c[0][0], c[1][1] - c[0][1]];
  const e2 = [c[2][0] - c[1][0], c[2][1] - c[1][1]];
  const e = e1[0] ** 2 + e1[1] ** 2 >= e2[0] ** 2 + e2[1] ** 2 ? e1 : e2;
  const n = (e[0] ** 2 + e[1] ** 2) ** 0.5;
  let ux = e[0] / n;
  let uy = e[1] / n;
  if (ux < -1e-12 || (Math.abs(ux) <= 1e-12 && uy < 0)) {
    ux = -ux;
    uy = -uy;
  }
  return [ux, uy];
}

// contains() exact du module partagé, précédé de deux rejets sûrs et rapides (enveloppe, sommet dehors)
function contientRect(region, env, r) {
  const [x0, y0, x1, y1] = enveloppe(r);
  if (x0 < env[0] || y0 < env[1] || x1 > env[2] || y1 > env[3]) return false;
  if (coordonnees(r).some((p) => localiserPoint(p, region) === EXTERIEUR)) return false;
  return contient(region, r);
}

/**
 * _fit (PRO-005) : place successivement des rectangles (w, h) disjoints dans `free` (pièce privée des
 * obstacles, déjà tournée), contre une paroi, au pas de 10 cm, dans les deux orientations.
 */
export function placerRectangles(free, rects) {
  const placer = (region, todo) => {
    if (!todo.length) return true;
    const [w0, h0] = todo[0];
    const env = enveloppe(region);
    if (!env) throw new Error("Aménagement de la chambre : région vide (bornes indéfinies)");
    const [x0, y0, x1, y1] = env;
    for (const [w, h] of [[w0, h0], [h0, w0]]) {
      const nx = Math.trunc((x1 - x0 - w) / 0.1) + 1;
      const ny = Math.trunc((y1 - y0 - h) / 0.1) + 1;
      for (let i = 0; i < Math.max(nx, 0); i += 1) {
        for (let j = 0; j < Math.max(ny, 0); j += 1) {
          const r = boite(x0 + i * 0.1, y0 + j * 0.1, x0 + i * 0.1 + w, y0 + j * 0.1 + h);
          const contreParoi = contientRect(region, env, r) && !contientRect(region, env, tampon(r, 0.05, ONGLET));
          if (contreParoi && placer(difference(region, r), todo.slice(1))) return true;
        }
      }
    }
    return false;
  };
  return placer(tampon(free, 1e-6, ONGLET), [...rects]);
}
