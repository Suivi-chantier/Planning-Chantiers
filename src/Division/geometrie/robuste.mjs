// Prédicats robustes et intersection de segments (module pur).
//
// Reprise des algorithmes de GEOS (bibliothèque C++ utilisée par Shapely, elle-même portage
// de JTS) pour obtenir les MÊMES décisions que Profero Plan : orientation de trois points
// (filtre rapide puis calcul exact), intersection de deux segments (LineIntersector).
// Le calcul exact remplace l'arithmétique « double-double » de GEOS par des entiers BigInt :
// le signe obtenu est toujours exact (GEOS l'est en pratique sur ces données).

export const GAUCHE = 1; // sens antihoraire (counter-clockwise)
export const DROITE = -1; // sens horaire
export const ALIGNES = 0;

const SAFE_EPSILON = 1e-15;

// x = m · 2^e avec m entier (BigInt) : décomposition exacte d'un nombre flottant.
const tampon = new DataView(new ArrayBuffer(8));
function decomposer(x) {
  if (x === 0) return [0n, 0];
  tampon.setFloat64(0, x);
  const haut = tampon.getUint32(0);
  const bas = tampon.getUint32(4);
  const signe = haut >>> 31 ? -1n : 1n;
  const exp = (haut >>> 20) & 0x7ff;
  let m = (BigInt(haut & 0xfffff) << 32n) | BigInt(bas);
  let e;
  if (exp === 0) e = -1074;
  else {
    m |= 1n << 52n;
    e = exp - 1075;
  }
  return [signe * m, e];
}

/** Signe exact de (bx-ax)(cy-ay) - (by-ay)(cx-ax). */
function orientationExacte(ax, ay, bx, by, cx, cy) {
  const d = [ax, ay, bx, by, cx, cy].map(decomposer);
  let emin = Infinity;
  for (const [m, e] of d) if (m !== 0n && e < emin) emin = e;
  if (emin === Infinity) return 0;
  const v = d.map(([m, e]) => (m === 0n ? 0n : m << BigInt(e - emin)));
  const [AX, AY, BX, BY, CX, CY] = v;
  const det = (BX - AX) * (CY - AY) - (BY - AY) * (CX - AX);
  return det > 0n ? 1 : det < 0n ? -1 : 0;
}

/**
 * Orientation du point q par rapport au segment orienté p1→p2 :
 * 1 = à gauche (antihoraire), -1 = à droite (horaire), 0 = alignés.
 * Même filtre que GEOS (CGAlgorithmsDD::orientationIndex), puis calcul exact.
 */
export function orientation(p1, p2, q) {
  const pax = p1[0], pay = p1[1], pbx = p2[0], pby = p2[1], pcx = q[0], pcy = q[1];
  const gauche = (pax - pcx) * (pby - pcy);
  const droite = (pay - pcy) * (pbx - pcx);
  const det = gauche - droite;
  let somme;
  if (gauche > 0) {
    if (droite <= 0) return Math.sign(det);
    somme = gauche + droite;
  } else if (gauche < 0) {
    if (droite >= 0) return Math.sign(det);
    somme = -gauche - droite;
  } else return Math.sign(det);
  const borne = SAFE_EPSILON * somme;
  if (det >= borne || -det >= borne) return Math.sign(det);
  return orientationExacte(pax, pay, pbx, pby, pcx, pcy);
}

export const memePoint = (a, b) => a[0] === b[0] && a[1] === b[1];

/** Le point q est-il dans le rectangle englobant de p1, p2 (bords compris) ? */
export function dansEnveloppe(p1, p2, q) {
  return q[0] >= Math.min(p1[0], p2[0]) && q[0] <= Math.max(p1[0], p2[0])
    && q[1] >= Math.min(p1[1], p2[1]) && q[1] <= Math.max(p1[1], p2[1]);
}

function enveloppesSeCoupent(p1, p2, q1, q2) {
  const minq = Math.min(q1[0], q2[0]), maxq = Math.max(q1[0], q2[0]);
  const minp = Math.min(p1[0], p2[0]), maxp = Math.max(p1[0], p2[0]);
  if (minp > maxq || maxp < minq) return false;
  const minqy = Math.min(q1[1], q2[1]), maxqy = Math.max(q1[1], q2[1]);
  const minpy = Math.min(p1[1], p2[1]), maxpy = Math.max(p1[1], p2[1]);
  return !(minpy > maxqy || maxpy < minqy);
}

// ── arithmétique « double-double » (GEOS math::DD), pour reproduire les points d'intersection
// au dernier bit près.
const SPLIT = 134217729.0;
export function ddAdd(a, b) {
  const [hi, lo] = a, [yhi, ylo] = b;
  let S = hi + yhi, T = lo + ylo, e = S - hi, f = T - lo;
  let s = S - e, t = T - f;
  s = (yhi - e) + (hi - s);
  t = (ylo - f) + (lo - t);
  e = s + T;
  const H = S + e;
  const h = e + (S - H);
  e = t + h;
  const zhi = H + e;
  return [zhi, e + (H - zhi)];
}
export const ddSub = (a, b) => ddAdd(a, [-1 * b[0], -1 * b[1]]);
export function ddMul(a, b) {
  const [hi, lo] = a, [yhi, ylo] = b;
  let C = SPLIT * hi, hx = C - hi, c = SPLIT * yhi;
  hx = C - hx;
  const tx = hi - hx;
  let hy = c - yhi;
  C = hi * yhi;
  hy = c - hy;
  const ty = yhi - hy;
  c = ((((hx * hy - C) + hx * ty) + tx * hy) + tx * ty) + (hi * ylo + lo * yhi);
  const zhi = C + c;
  hx = C - zhi;
  return [zhi, c + hx];
}
export function ddDiv(a, b) {
  const [hi, lo] = a, [yhi, ylo] = b;
  let C = hi / yhi, c = SPLIT * C, hc = c - C, u = SPLIT * yhi;
  hc = c - hc;
  const tc = C - hc;
  let hy = u - yhi;
  const U = C * yhi;
  hy = u - hy;
  const ty = yhi - hy;
  u = (((hc * hy - U) + hc * ty) + tc * hy) + tc * ty;
  c = ((((hi - U) - u) + lo) - C * ylo) / yhi;
  u = C + c;
  return [u, (C - u) + c];
}

/** Point d'intersection de deux droites (GEOS CGAlgorithmsDD::intersection), ou null. */
export function intersectionDroites(p1, p2, q1, q2) {
  const D = (x) => [x, 0];
  const [p1x, p1y, p2x, p2y] = [D(p1[0]), D(p1[1]), D(p2[0]), D(p2[1])];
  const [q1x, q1y, q2x, q2y] = [D(q1[0]), D(q1[1]), D(q2[0]), D(q2[1])];
  const px = ddSub(p1y, p2y), py = ddSub(p2x, p1x);
  const pw = ddSub(ddMul(p1x, p2y), ddMul(p2x, p1y));
  const qx = ddSub(q1y, q2y), qy = ddSub(q2x, q1x);
  const qw = ddSub(ddMul(q1x, q2y), ddMul(q2x, q1y));
  const x = ddSub(ddMul(py, qw), ddMul(qy, pw));
  const y = ddSub(ddMul(qx, pw), ddMul(px, qw));
  const w = ddSub(ddMul(px, qy), ddMul(qx, py));
  const xd = ddDiv(x, w), yd = ddDiv(y, w);
  const xi = xd[0] + xd[1], yi = yd[0] + yd[1];
  if (!Number.isFinite(xi) || !Number.isFinite(yi)) return null;
  return [xi, yi];
}

/** Distance euclidienne (même formule que JTS : racine de la somme des carrés). */
export const distancePoints = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));

function distPointSegment(p, a, b) {
  if (memePoint(a, b)) return distancePoints(p, a);
  const len2 = (b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]);
  const r = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len2;
  if (r <= 0) return distancePoints(p, a);
  if (r >= 1) return distancePoints(p, b);
  const s = ((a[1] - p[1]) * (b[0] - a[0]) - (a[0] - p[0]) * (b[1] - a[1])) / len2;
  return Math.abs(s) * Math.sqrt(len2);
}

function extremiteLaPlusProche(p1, p2, q1, q2) {
  let best = p1, d = distPointSegment(p1, q1, q2);
  for (const [pt, a, b] of [[p2, q1, q2], [q1, p1, p2], [q2, p1, p2]]) {
    const x = distPointSegment(pt, a, b);
    if (x < d) { d = x; best = pt; }
  }
  return best;
}

/**
 * Intersection de deux segments (GEOS LineIntersector::computeIntersect).
 * Renvoie { type: 0 (aucune) | 1 (un point) | 2 (recouvrement), points, propre }.
 */
export function intersectionSegments(p1, p2, q1, q2) {
  if (!enveloppesSeCoupent(p1, p2, q1, q2)) return { type: 0, points: [], propre: false };
  const Pq1 = orientation(p1, p2, q1);
  const Pq2 = orientation(p1, p2, q2);
  if ((Pq1 > 0 && Pq2 > 0) || (Pq1 < 0 && Pq2 < 0)) return { type: 0, points: [], propre: false };
  const Qp1 = orientation(q1, q2, p1);
  const Qp2 = orientation(q1, q2, p2);
  if ((Qp1 > 0 && Qp2 > 0) || (Qp1 < 0 && Qp2 < 0)) return { type: 0, points: [], propre: false };
  if (Pq1 === 0 && Pq2 === 0 && Qp1 === 0 && Qp2 === 0) return intersectionColineaire(p1, p2, q1, q2);
  if (Pq1 === 0 || Pq2 === 0 || Qp1 === 0 || Qp2 === 0) {
    let pt;
    if (memePoint(p1, q1) || memePoint(p1, q2)) pt = p1;
    else if (memePoint(p2, q1) || memePoint(p2, q2)) pt = p2;
    else if (Pq1 === 0) pt = q1;
    else if (Pq2 === 0) pt = q2;
    else if (Qp1 === 0) pt = p1;
    else pt = p2;
    return { type: 1, points: [[pt[0], pt[1]]], propre: false };
  }
  let pt = intersectionDroites(p1, p2, q1, q2);
  if (pt === null || !(dansEnveloppe(p1, p2, pt) && dansEnveloppe(q1, q2, pt))) {
    const e = extremiteLaPlusProche(p1, p2, q1, q2);
    pt = [e[0], e[1]];
  }
  return { type: 1, points: [pt], propre: true };
}

function intersectionColineaire(p1, p2, q1, q2) {
  const q1inP = dansEnveloppe(p1, p2, q1), q2inP = dansEnveloppe(p1, p2, q2);
  const p1inQ = dansEnveloppe(q1, q2, p1), p2inQ = dansEnveloppe(q1, q2, p2);
  const res = (a, b, unPoint) => (unPoint
    ? { type: 1, points: [[a[0], a[1]]], propre: false }
    : { type: 2, points: [[a[0], a[1]], [b[0], b[1]]], propre: false });
  if (q1inP && q2inP) return res(q1, q2, false);
  if (p1inQ && p2inQ) return res(p1, p2, false);
  if (q1inP && p1inQ) return res(q1, p1, memePoint(q1, p1) && !q2inP && !p2inQ);
  if (q1inP && p2inQ) return res(q1, p2, memePoint(q1, p2) && !q2inP && !p1inQ);
  if (q2inP && p1inQ) return res(q2, p1, memePoint(q2, p1) && !q1inP && !p2inQ);
  if (q2inP && p2inQ) return res(q2, p2, memePoint(q2, p2) && !q1inP && !p1inQ);
  return { type: 0, points: [], propre: false };
}

/** Distance d'un point à un segment (JTS Distance.pointToSegment). */
export const distancePointSegment = distPointSegment;
