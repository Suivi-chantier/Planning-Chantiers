// GÉOMÉTRIE LOCALE PROVISOIRE (suite de geomLocale.mjs) — tâche 8 du projet « Division de bâtiments ».
//
// À REMPLACER par le module partagé de géométrie (tâche 2, src/Division/geometrie/) dès qu'il existe.
// Enveloppe convexe, rectangle englobant minimal, cercle et zone tampon approchés comme GEOS, rotation
// comme Shapely, tests de forme (convexe, orthogonale) et aires d'unions de polygones orthogonaux.
// Module pur, sans dépendance.

import { distPoints, orient, parties, positionPoly } from "./geomLocale.mjs";

// ------------------------------------------------------------------ enveloppes

/** Enveloppe convexe (chaîne monotone d'Andrew), anneau fermé dans le sens trigonométrique. */
export function enveloppeConvexe(points) {
  const pts = [...new Map(points.map((p) => [`${p[0]},${p[1]}`, p])).values()]
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const croix = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const bas = [];
  for (const p of pts) {
    while (bas.length >= 2 && croix(bas[bas.length - 2], bas[bas.length - 1], p) <= 0) bas.pop();
    bas.push(p);
  }
  const haut = [];
  for (const p of [...pts].reverse()) {
    while (haut.length >= 2 && croix(haut[haut.length - 2], haut[haut.length - 1], p) <= 0) haut.pop();
    haut.push(p);
  }
  const h = [...bas.slice(0, -1), ...haut.slice(0, -1)];
  return [...h, h[0]];
}

export function tousLesPoints(g) {
  const q = parties(g);
  return [...q.pts, ...q.lignes.flat(), ...q.polys.flatMap((p) => p[0])];
}

/** Rectangle englobant d'aire minimale (calipers tournants) : anneau fermé de 5 points. */
export function rectangleMinimal(g) {
  const h = enveloppeConvexe(tousLesPoints(g));
  if (h.length < 4) {
    const [a, b] = [h[0], h[h.length - 1]];
    return [a, b, b, a, a];
  }
  let best = null;
  for (let i = 0; i < h.length - 1; i += 1) {
    const a = h[i];
    const b = h[i + 1];
    const L = distPoints(a, b);
    if (L === 0) continue;
    const ux = (b[0] - a[0]) / L;
    const uy = (b[1] - a[1]) / L;
    let mn = Infinity, mx = -Infinity, pmx = -Infinity, pmn = Infinity;
    for (const p of h) {
      const s = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
      const t = -(p[0] - a[0]) * uy + (p[1] - a[1]) * ux;
      mn = Math.min(mn, s);
      mx = Math.max(mx, s);
      pmn = Math.min(pmn, t);
      pmx = Math.max(pmx, t);
    }
    const ar = (mx - mn) * (pmx - pmn);
    if (best === null || ar < best.ar - 1e-12) best = { ar, a, ux, uy, mn, mx, pmn, pmx };
  }
  const { a, ux, uy, mn, mx, pmn, pmx } = best;
  const pt = (s, t) => [a[0] + s * ux - t * uy, a[1] + s * uy + t * ux];
  const r = [pt(mn, pmn), pt(mx, pmn), pt(mx, pmx), pt(mn, pmx)];
  return [...r, r[0]];
}

/** Plus grand côté du rectangle englobant minimal (_long_side de Profero Plan). */
export function grandCote(g) {
  const c = rectangleMinimal(g);
  return Math.max(...[0, 1].map((i) => distPoints(c[i], c[i + 1])));
}

// ------------------------------------------------------------------ constructions simples

/** Cercle approché de GEOS (buffer d'un point : 4 × 8 segments). */
export function cercle(c, r) {
  const pts = [];
  for (let k = 0; k < 32; k += 1) {
    const a = -k * (Math.PI / 16);
    pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return { type: "Polygon", coordinates: [[...pts, pts[0]]] };
}

/** Zone tampon à bouts ronds d'un segment (buffer par défaut de Shapely, 8 segments par quart). */
export function tamponSegment(ligne, r) {
  const [a, b] = ligne.coordinates;
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const pts = [];
  for (let k = 0; k <= 16; k += 1) {
    const t = ang - Math.PI / 2 + k * (Math.PI / 16);
    pts.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]);
  }
  for (let k = 0; k <= 16; k += 1) {
    const t = ang + Math.PI / 2 + k * (Math.PI / 16);
    pts.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]);
  }
  return { type: "Polygon", coordinates: [[...pts, pts[0]]] };
}

/** rotate(g, angle en degrés, origin=(0, 0)) de Shapely (cos / sin quasi nuls ramenés à 0). */
export function tourner(g, angleDeg) {
  const ang = angleDeg * Math.PI / 180.0;
  let c = Math.cos(ang);
  let s = Math.sin(ang);
  if (Math.abs(c) < 2.5e-16) c = 0.0;
  if (Math.abs(s) < 2.5e-16) s = 0.0;
  const f = (p) => [c * p[0] + -s * p[1] + 0.0, s * p[0] + c * p[1] + 0.0];
  const map = (x, prof) => (prof === 0 ? f(x) : x.map((y) => map(y, prof - 1)));
  const prof = { Point: 0, MultiPoint: 1, LineString: 1, Polygon: 2, MultiPolygon: 3 }[g.type];
  return { type: g.type, coordinates: map(g.coordinates, prof) };
}

export function estConvexe(ring) {
  let signe = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring[i];
    const b = ring[i + 1];
    const c = ring[(i + 2) % (ring.length - 1)];
    const o = orient(a, b, c);
    if (o === 0) continue;
    if (signe === 0) signe = o;
    else if (o !== signe) return false;
  }
  return true;
}

export function estOrthogonal(ring) {
  for (let i = 0; i < ring.length - 1; i += 1) {
    if (ring[i][0] !== ring[i + 1][0] && ring[i][1] !== ring[i + 1][1]) return false;
  }
  return true;
}

/**
 * Aire de l'intersection des unions de deux ensembles de polygones orthogonaux (axes x / y), et aire
 * de la première union : grille comprimée sur les coordonnées. Polygones non orthogonaux refusés.
 */
export function airesUnionsOrthogonales(A, B) {
  const tous = [...A, ...B].flatMap((g) => parties(g).polys);
  for (const P of tous) {
    if (!P.every(estOrthogonal)) throw new Error("Géométrie non prise en charge (polygone non orthogonal)");
  }
  const xs = [...new Set(tous.flatMap((P) => P.flat().map((p) => p[0])))].sort((a, b) => a - b);
  const ys = [...new Set(tous.flatMap((P) => P.flat().map((p) => p[1])))].sort((a, b) => a - b);
  const PA = A.flatMap((g) => parties(g).polys);
  const PB = B.flatMap((g) => parties(g).polys);
  let aireA = 0.0;
  let aireAB = 0.0;
  for (let i = 0; i < xs.length - 1; i += 1) {
    for (let j = 0; j < ys.length - 1; j += 1) {
      const m = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
      if (!PA.some((P) => positionPoly(m, P) === 1)) continue;
      const a = (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
      aireA += a;
      if (PB.some((P) => positionPoly(m, P) === 1)) aireAB += a;
    }
  }
  return { aireA, aireAB };
}
