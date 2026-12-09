// Distances (module pur) : distance entre géométries, points les plus proches, distance de
// Hausdorff discrète, comme Shapely (`distance`, `nearest_points`, `hausdorff_distance`).
//
// Reprise de GEOS DistanceOp et DiscreteHausdorffDistance (algorithmes JTS, licence
// EDL-1.0) : mêmes formules et même ordre de parcours, donc mêmes valeurs au dernier bit et
// mêmes points retenus en cas d'égalité.

import { polygonesDe, lignesDe, pointsDe, localiserPoint, estVide, EXTERIEUR } from "./mesures.mjs";
import { distancePoints, distancePointSegment, intersectionSegments, memePoint } from "./robuste.mjs";

/** Point du segment [a, b] le plus proche de p (GEOS LineSegment::closestPoint). */
export function pointLePlusProche(p, a, b) {
  if (memePoint(p, a) || memePoint(a, b)) return [a[0], a[1]];
  if (memePoint(p, b)) return [b[0], b[1]];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const r = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  if (r > 0 && r < 1) return [a[0] + r * (b[0] - a[0]), a[1] + r * (b[1] - a[1])];
  return distancePoints(a, p) < distancePoints(b, p) ? [a[0], a[1]] : [b[0], b[1]];
}

/** Distance entre deux segments (GEOS Distance::segmentToSegment). */
export function distanceSegments(A, B, C, D) {
  if (memePoint(A, B)) return distancePointSegment(A, C, D);
  if (memePoint(C, D)) return distancePointSegment(D, A, B);
  let disjoints = false;
  const envOk = !(Math.min(C[0], D[0]) > Math.max(A[0], B[0]) || Math.max(C[0], D[0]) < Math.min(A[0], B[0]) ||
    Math.min(C[1], D[1]) > Math.max(A[1], B[1]) || Math.max(C[1], D[1]) < Math.min(A[1], B[1]));
  if (!envOk) disjoints = true;
  else {
    const den = (B[0] - A[0]) * (D[1] - C[1]) - (B[1] - A[1]) * (D[0] - C[0]);
    if (den === 0) disjoints = true;
    else {
      const rn = (A[1] - C[1]) * (D[0] - C[0]) - (A[0] - C[0]) * (D[1] - C[1]);
      const sn = (A[1] - C[1]) * (B[0] - A[0]) - (A[0] - C[0]) * (B[1] - A[1]);
      const s = sn / den, r = rn / den;
      if (r < 0 || r > 1 || s < 0 || s > 1) disjoints = true;
    }
  }
  if (disjoints) {
    return Math.min(distancePointSegment(A, C, D), distancePointSegment(B, C, D),
      distancePointSegment(C, A, B), distancePointSegment(D, A, B));
  }
  return 0;
}

// GEOS LineSegment::closestPoints
function pointsLesPlusProches(a0, a1, b0, b1) {
  const li = intersectionSegments(a0, a1, b0, b1);
  if (li.type > 0) return [li.points[0], li.points[0]];
  let best = [pointLePlusProche(b0, a0, a1), b0];
  let min = distancePoints(best[0], b0);
  const c01 = pointLePlusProche(b1, a0, a1);
  let d = distancePoints(c01, b1);
  if (d < min) { min = d; best = [c01, b1]; }
  const c10 = pointLePlusProche(a0, b0, b1);
  d = distancePoints(c10, a0);
  if (d < min) { min = d; best = [a0, c10]; }
  const c11 = pointLePlusProche(a1, b0, b1);
  d = distancePoints(c11, a1);
  if (d < min) { min = d; best = [a1, c11]; }
  return best.map((p) => [p[0], p[1]]);
}

/** Lignes d'une géométrie : lignes puis contours des polygones (LinearComponentExtracter). */
function composantesLineaires(g) {
  if (!g) return [];
  if (g.type === "Polygon" || g.type === "MultiPolygon") return polygonesDe(g).flat();
  if (g.type === "GeometryCollection") return g.geometries.flatMap(composantesLineaires);
  return lignesDe(g);
}
function premiersPoints(g) {
  if (!g) return [];
  switch (g.type) {
    case "Point": return g.coordinates && g.coordinates.length ? [g.coordinates] : [];
    case "MultiPoint": return g.coordinates;
    case "LineString": case "LinearRing": return g.coordinates.length ? [g.coordinates[0]] : [];
    case "MultiLineString": return g.coordinates.filter((l) => l.length).map((l) => l[0]);
    case "Polygon": case "MultiPolygon": return polygonesDe(g).map((p) => p[0][0]);
    case "GeometryCollection": return g.geometries.flatMap(premiersPoints);
    default: return [];
  }
}

/**
 * Distance minimale et points les plus proches (GEOS DistanceOp).
 * Renvoie { distance, points: [point sur a, point sur b] } (points null si une géométrie est vide).
 */
export function plusProches(a, b) {
  if (estVide(a) || estVide(b)) return { distance: 0, points: null };
  // 1. un point d'une composante dans un polygone de l'autre : distance nulle
  for (const [geomPoly, geomLoc] of [[b, a], [a, b]]) {
    const polys = polygonesDe(geomPoly);
    if (!polys.length) continue;
    for (const pt of premiersPoints(geomLoc)) {
      for (const poly of polys) {
        if (localiserPoint(pt, { type: "Polygon", coordinates: poly }) !== EXTERIEUR) {
          return { distance: 0, points: [[pt[0], pt[1]], [pt[0], pt[1]]] };
        }
      }
    }
  }
  // 2. facettes : segments / segments, segments / points, points / points
  let min = Infinity, res = null;
  const lignesA = composantesLineaires(a), lignesB = composantesLineaires(b);
  for (const la of lignesA) {
    for (const lb of lignesB) {
      for (let i = 0; i < la.length - 1; i++) {
        for (let j = 0; j < lb.length - 1; j++) {
          const d = distanceSegments(la[i], la[i + 1], lb[j], lb[j + 1]);
          if (d < min) {
            min = d;
            res = pointsLesPlusProches(la[i], la[i + 1], lb[j], lb[j + 1]);
            if (min <= 0) return { distance: min, points: res };
          }
        }
      }
    }
  }
  const lignesPoints = (lignes, pts, inverse) => {
    for (const l of lignes) {
      for (const p of pts) {
        for (let i = 0; i < l.length - 1; i++) {
          const d = distancePointSegment(p, l[i], l[i + 1]);
          if (d < min) {
            min = d;
            const c = pointLePlusProche(p, l[i], l[i + 1]);
            res = inverse ? [[p[0], p[1]], c] : [c, [p[0], p[1]]];
            if (min <= 0) return true;
          }
        }
      }
    }
    return false;
  };
  const ptsA = pointsDe(a), ptsB = pointsDe(b);
  if (lignesPoints(lignesA, ptsB, false)) return { distance: min, points: res };
  if (lignesPoints(lignesB, ptsA, true)) return { distance: min, points: res };
  for (const p of ptsA) {
    for (const q of ptsB) {
      const d = distancePoints(p, q);
      if (d < min) {
        min = d;
        res = [[p[0], p[1]], [q[0], q[1]]];
        if (min <= 0) return { distance: min, points: res };
      }
    }
  }
  return { distance: min, points: res };
}

/** Distance minimale entre deux géométries (0 si elles se touchent ou se recouvrent). */
export const distance = (a, b) => plusProches(a, b).distance;

/** Distance d'un point à une géométrie. */
export const distancePoint = (p, g) => distance({ type: "Point", coordinates: p }, g);

// DistanceToPoint : distance d'un point aux segments (contours compris) et points de g
function distanceAuxComposantes(p, g) {
  let min = Infinity;
  for (const l of composantesLineaires(g)) {
    for (let i = 0; i < l.length - 1; i++) min = Math.min(min, distancePoints(pointLePlusProche(p, l[i], l[i + 1]), p));
  }
  for (const q of pointsDe(g)) min = Math.min(min, distancePoints(q, p));
  return min;
}
const sommets = (g) => [...composantesLineaires(g).flat(), ...pointsDe(g)];

/** Distance de Hausdorff discrète, sur les sommets (Shapely `hausdorff_distance`). */
export function distanceHausdorff(a, b) {
  if (estVide(a) || estVide(b)) return 0;
  let max = 0;
  for (const p of sommets(a)) max = Math.max(max, distanceAuxComposantes(p, b));
  for (const p of sommets(b)) max = Math.max(max, distanceAuxComposantes(p, a));
  return max;
}
