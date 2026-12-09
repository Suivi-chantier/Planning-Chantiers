// Murs et ouvertures dessinés en double trait (module pur) : réécriture de
// `detect_parallel_walls` (importers/reconstruct.py de Profero Plan).
//
// Deux lignes parallèles d'un calque de murs, proches et en vis-à-vis, forment un MUR proposé
// (épaisseur = distance) ; deux RETOURS courts parallèles séparés d'un écart supérieur à leur
// longueur commune forment une OUVERTURE proposée (largeur = écart). La bande entre les deux
// traits doit être vide et ne pas recouvrir une pièce. Ce ne sont que des propositions : le
// caractère porteur n'est jamais déduit.
//
// L'ordre des propositions dépend de l'ordre des réponses de l'index spatial (STRtree de
// Shapely) : ArbreSTR.requete le reproduit.

import { ArbreSTR, tampon, estValide, aire, estVide, intersecte, intersection, distance, cosinus } from "../geometrie/geometrie.mjs";
import { hypot } from "./python.mjs";
import { pySum } from "../regles/pyCompat.mjs";
import { SNAP_TOLERANCE_M } from "./reconstruction.mjs";

export const WALL_MIN_THICKNESS_M = 0.04;
export const WALL_MAX_THICKNESS_M = 0.9;
export const WALL_MAX_THICKNESS_NO_ROOMS_M = 0.5;
export const WALL_MIN_OVERLAP_M = 0.2;
export const WALL_MIN_SEGMENT_M = 0.2;
export const WALL_MAX_ANGLE_DEG = 2.0;
export const OPENING_MIN_WIDTH_M = 0.4;
export const OPENING_MAX_WIDTH_M = 2.5;
export const OPENING_MAX_RETURN_M = 0.8;
export const OPENING_MIN_RETURN_M = 0.05;

const ligne = (c) => ({ type: "LineString", coordinates: c });
const polygone = (pts) => ({ type: "Polygon", coordinates: [[...pts, pts[0]].map((p) => [p[0], p[1]])] });

function direction(c) {
  const [x1, y1] = c[0], [x2, y2] = c[c.length - 1];
  const d = hypot(x2 - x1, y2 - y1);
  return [(x2 - x1) / d, (y2 - y1) / d, d];
}

function quadrilatere(ci, cj, ux, uy, lo, hi) {
  const a = (c, s) => {
    const [x1, y1] = c[0], [x2, y2] = c[c.length - 1];
    const s1 = x1 * ux + y1 * uy, s2 = x2 * ux + y2 * uy;
    const k = (s - s1) / (s2 - s1);
    return [x1 + k * (x2 - x1), y1 + k * (y2 - y1)];
  };
  return polygone([a(ci, lo), a(ci, hi), a(cj, hi), a(cj, lo)]);
}

function cotesBordes(quad, i, j, geoms, arbre) {
  const c = quad.coordinates[0];
  let n = 0;
  for (const [a, b] of [[c[1], c[2]], [c[3], c[0]]]) {
    const mid = { type: "Point", coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    if (arbre.requete(tampon(mid, 0.01)).some((k) => k !== i && k !== j && distance(geoms[k], mid) <= 0.01)) n += 1;
  }
  return n;
}

function bandeLibre(quad, i, j, geoms, arbre, pieces, arbrePieces) {
  if (!estValide(quad) || aire(quad) <= 0) return false;
  const interieur = tampon(quad, -SNAP_TOLERANCE_M);
  if (estVide(interieur)) return false;
  for (const k of arbre.requete(interieur)) {
    if (k !== i && k !== j && intersecte(geoms[k], interieur)) return false;
  }
  if (arbrePieces !== null) {
    for (const r of arbrePieces.requete(quad)) {
      if (aire(intersection(pieces[r], quad)) > 0.05 * aire(quad)) return false;
    }
  }
  return true;
}

/**
 * segments : [{ id, coords: [[x, y], [x, y]], layer }] (lignes de calques de murs) ;
 * pieces : polygones GeoJSON des pièces connues. Renvoie les propositions de murs (kind WALL :
 * axe, épaisseur) et d'ouvertures (kind OPENING : largeur = écart).
 */
export function detecterMursParalleles(segments, pieces) {
  const maxT = pieces.length ? WALL_MAX_THICKNESS_M : WALL_MAX_THICKNESS_NO_ROOMS_M;
  const geoms = segments.map((s) => ligne(s.coords));
  const arbre = new ArbreSTR(geoms);
  const arbrePieces = pieces.length ? new ArbreSTR(pieces) : null;
  const murs = [];
  const paires = new Set();
  const cleP = (i, j) => `${Math.min(i, j)},${Math.max(i, j)}`;
  const cosMax = cosinus(WALL_MAX_ANGLE_DEG * (Math.PI / 180));
  geoms.forEach((gi, i) => {
    const ci = gi.coordinates;
    const [ux, uy, li] = direction(ci);
    if (li < OPENING_MIN_RETURN_M) return;
    const rayon = li <= OPENING_MAX_RETURN_M ? OPENING_MAX_WIDTH_M : maxT;
    const cands = [];
    for (const j of arbre.requete(tampon(gi, rayon))) {
      if (j === i || paires.has(cleP(i, j))) continue;
      const cj = geoms[j].coordinates;
      const [vx, vy, lj] = direction(cj);
      if (lj < OPENING_MIN_RETURN_M || Math.abs(ux * vx + uy * vy) < cosMax) continue;
      const [ax, ay] = ci[0];
      const mx = (cj[0][0] + cj[cj.length - 1][0]) / 2, my = (cj[0][1] + cj[cj.length - 1][1]) / 2;
      const t = Math.abs((mx - ax) * -uy + (my - ay) * ux);
      const pi = ci.map(([x, y]) => x * ux + y * uy).sort((a, b) => a - b);
      const pj = cj.map(([x, y]) => x * ux + y * uy).sort((a, b) => a - b);
      const lo = Math.max(pi[0], pj[0]), hi = Math.min(pi[1], pj[1]);
      const ov = hi - lo;
      const plusLargeQueLong = t > 1.2 * ov && t >= OPENING_MIN_WIDTH_M;
      let kind;
      if (plusLargeQueLong && t <= OPENING_MAX_WIDTH_M && Math.min(li, lj) <= OPENING_MAX_RETURN_M && ov >= 0.7 * Math.min(li, lj)) kind = "OPENING";
      else if (!plusLargeQueLong && WALL_MIN_THICKNESS_M <= t && t <= maxT && ov >= WALL_MIN_OVERLAP_M && Math.min(li, lj) >= WALL_MIN_SEGMENT_M) kind = "WALL";
      else continue;
      const quad = quadrilatere(ci, cj, ux, uy, lo, hi);
      if (!bandeLibre(quad, i, j, geoms, arbre, pieces, arbrePieces)) continue;
      if (kind === "OPENING" && cotesBordes(quad, i, j, geoms, arbre) >= 2) continue;
      cands.push({ j, t, quad, lo, hi, kind });
    }
    if (!cands.length) return;
    // le vis-à-vis le plus proche, et tous ceux à la même distance (±1 cm)
    const tmin = Math.min(...cands.map((c) => c.t));
    for (const best of cands.filter((c) => c.t <= tmin + 0.01)) {
      const j = best.j;
      if (paires.has(cleP(i, j))) continue;
      paires.add(cleP(i, j));
      const c = best.quad.coordinates[0];
      const axe = [[(c[0][0] + c[3][0]) / 2, (c[0][1] + c[3][1]) / 2], [(c[1][0] + c[2][0]) / 2, (c[1][1] + c[2][1]) / 2]];
      const travers = [[(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], [(c[2][0] + c[3][0]) / 2, (c[2][1] + c[3][1]) / 2]];
      murs.push({
        kind: best.kind,
        axis: best.kind === "WALL" ? axe : travers,
        thickness_m: best.t,
        length_m: best.hi - best.lo,
        footprint: c.map(([x, y]) => [x, y]),
        face_ids: [segments[i].id, segments[j].id],
        layer: segments[i].layer,
      });
    }
  });
  // Cohérence : une baie ne peut pas occuper un corps de mur déjà reconnu.
  const corps = murs.filter((w) => w.kind === "WALL").map((w) => ({ type: "Polygon", coordinates: [w.footprint] }));
  const arbreCorps = corps.length ? new ArbreSTR(corps) : null;
  return murs.filter((w) => {
    if (w.kind !== "OPENING" || arbreCorps === null) return true;
    const fp = { type: "Polygon", coordinates: [w.footprint] };
    const couvert = pySum(arbreCorps.requete(fp).map((k) => aire(intersection(corps[k], fp))));
    return !(couvert > 0.2 * aire(fp));
  });
}
