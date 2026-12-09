// Découpage des contours en arêtes aux points d'intersection (« noding »), module pur.
//
// Reprise de la chaîne de GEOS OverlayNG (EdgeNodingBuilder, RingClipper, MCIndexNoder +
// IntersectionAdder, SegmentNodeList, EdgeMerger) : mêmes arêtes, dans le même ordre, que
// celles dont Shapely part pour une union / intersection / différence. L'ordre compte : il
// détermine le premier sommet et le sens des polygones résultats, donc leur WKT et les
// identifiants calculés dessus.

import { intersectionSegments, memePoint, distancePoints, distancePointSegment } from "./robuste.mjs";
import { estAntihoraire } from "./mesures.mjs";

// ── chaînes de segments et liste de nœuds ───────────────────────────────────────────────
function octant(dx, dy) {
  const adx = Math.abs(dx), ady = Math.abs(dy);
  if (dx >= 0) {
    if (dy >= 0) return adx >= ady ? 0 : 1;
    return adx >= ady ? 7 : 6;
  }
  if (dy >= 0) return adx >= ady ? 3 : 2;
  return adx >= ady ? 4 : 5;
}
const signe = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const comparerValeurs = (a, b) => (a < 0 ? -1 : a > 0 ? 1 : b < 0 ? -1 : b > 0 ? 1 : 0);
function comparerSurSegment(oct, p0, p1) {
  if (memePoint(p0, p1)) return 0;
  const xs = signe(p0[0], p1[0]), ys = signe(p0[1], p1[1]);
  switch (oct) {
    case 0: return comparerValeurs(xs, ys);
    case 1: return comparerValeurs(ys, xs);
    case 2: return comparerValeurs(ys, -xs);
    case 3: return comparerValeurs(-xs, ys);
    case 4: return comparerValeurs(-xs, -ys);
    case 5: return comparerValeurs(-ys, -xs);
    case 6: return comparerValeurs(-ys, xs);
    default: return comparerValeurs(xs, -ys);
  }
}

class Chaine {
  constructor(pts, info) {
    this.pts = pts;
    this.info = info;
    this.noeuds = [];
  }
  get ferme() { return memePoint(this.pts[0], this.pts[this.pts.length - 1]); }
  octantSegment(i) {
    const p = this.pts[i], q = this.pts[i + 1];
    if (!q || memePoint(p, q)) return 0;
    return octant(q[0] - p[0], q[1] - p[1]);
  }
  comparer(a, b) {
    if (a.seg !== b.seg) return a.seg < b.seg ? -1 : 1;
    if (memePoint(a.c, b.c)) return 0;
    if (!a.interieur) return -1;
    if (!b.interieur) return 1;
    return comparerSurSegment(this.octantSegment(a.seg), a.c, b.c);
  }
  ajouterNoeud(c, seg) {
    const n = { c, seg, interieur: !memePoint(c, this.pts[seg]) };
    // insertion triée, sans doublon (SegmentNodeList est un ensemble ordonné)
    let lo = 0, hi = this.noeuds.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const k = this.comparer(this.noeuds[mid], n);
      if (k === 0) return;
      if (k < 0) lo = mid + 1;
      else hi = mid;
    }
    this.noeuds.splice(lo, 0, n);
  }
  ajouterIntersection(c, seg) {
    let s = seg;
    if (s + 1 < this.pts.length && memePoint(c, this.pts[s + 1])) s += 1;
    this.ajouterNoeud(c, s);
  }
  sousChaines(sortie) {
    const der = this.pts.length - 1;
    this.ajouterNoeud(this.pts[0], 0);
    this.ajouterNoeud(this.pts[der], der);
    // sommets « effondrés » A-B-A
    const eff = [];
    for (let i = 0; i < this.pts.length - 2; i++) if (memePoint(this.pts[i], this.pts[i + 2])) eff.push(i + 1);
    for (let k = 1; k < this.noeuds.length; k++) {
      const a = this.noeuds[k - 1], b = this.noeuds[k];
      if (!memePoint(a.c, b.c)) continue;
      let entre = b.seg - a.seg;
      if (!b.interieur) entre--;
      if (entre === 1) eff.push(a.seg + 1);
    }
    for (const i of eff) this.ajouterNoeud(this.pts[i], i);
    for (let k = 1; k < this.noeuds.length; k++) sortie.push({ pts: this.decouper(this.noeuds[k - 1], this.noeuds[k]), info: this.info });
  }
  decouper(a, b) {
    let n = b.seg - a.seg + 2;
    if (n === 2) return [[a.c[0], a.c[1]], [b.c[0], b.c[1]]];
    const debutDernier = this.pts[b.seg];
    const avecB = b.interieur || !memePoint(b.c, debutDernier);
    if (!avecB) n--;
    const pts = [[a.c[0], a.c[1]]];
    for (let i = a.seg + 1; i <= b.seg; i++) pts.push(this.pts[i]);
    if (avecB) pts.push([b.c[0], b.c[1]]);
    return pts;
  }
}

/** Calcule les nœuds de toutes les chaînes (toutes les paires de segments, comme MCIndexNoder). */
function noeuder(chaines, accrochage = null) {
  const tol = accrochage ? 2 * accrochage.tolerance : 0;
  const segs = listeSegments(chaines);
  const ordre = segs.map((_, k) => k).sort((a, b) => segs[a].x0 - segs[b].x0);
  for (let u = 0; u < ordre.length; u++) {
    const A = segs[ordre[u]];
    for (let v = u + 1; v < ordre.length; v++) {
      const B = segs[ordre[v]];
      if (B.x0 > A.x1 + tol) break;
      if (B.y0 > A.y1 + tol || B.y1 < A.y0 - tol) continue;
      if (accrochage) {
        if (A.ic !== B.ic || A.mc !== B.mc) traiterPaireAccrochee(chaines, A, B, accrochage);
      } else traiterPaire(chaines, A, B);
    }
  }
}
function listeSegments(chaines) {
  const segs = [];
  chaines.forEach((ch, ic) => {
    const mc = chainesMonotones(ch.pts);
    for (let i = 0; i < ch.pts.length - 1; i++) {
      const p = ch.pts[i], q = ch.pts[i + 1];
      segs.push({ ic, i, mc: mc[i], x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) });
    }
  });
  return segs;
}
/** Numéro de chaîne monotone de chaque segment (GEOS MonotoneChainBuilder). */
function chainesMonotones(pts) {
  const quadrant = (p, q) => {
    const dx = q[0] - p[0], dy = q[1] - p[1];
    return dx >= 0 ? (dy >= 0 ? 0 : 3) : dy >= 0 ? 1 : 2;
  };
  const n = pts.length;
  const fin = (debut) => {
    let sur = debut;
    while (sur < n - 1 && memePoint(pts[sur], pts[sur + 1])) sur++;
    if (sur >= n - 1) return n - 1;
    const q0 = quadrant(pts[sur], pts[sur + 1]);
    let der = debut + 1;
    while (der < n) {
      if (!memePoint(pts[der - 1], pts[der]) && quadrant(pts[der - 1], pts[der]) !== q0) break;
      der++;
    }
    return der - 1;
  };
  const ids = new Array(Math.max(n - 1, 0));
  let debut = 0, k = 0;
  while (debut < n - 1) {
    const f = fin(debut);
    for (let i = debut; i < f; i++) ids[i] = k;
    k++;
    debut = f;
  }
  return ids;
}
function traiterPaire(chaines, A, B) {
  const e0 = chaines[A.ic], e1 = chaines[B.ic];
  if (A.ic === B.ic && A.i === B.i) return;
  const r = intersectionSegments(e0.pts[A.i], e0.pts[A.i + 1], e1.pts[B.i], e1.pts[B.i + 1]);
  if (r.type === 0) return;
  if (A.ic === B.ic && r.type === 1) {
    if (Math.abs(A.i - B.i) === 1) return; // segments voisins : intersection triviale
    const max = e0.pts.length - 1; // (reprise fidèle de JTS : jamais atteint, voir README)
    if (e0.ferme && ((A.i === 0 && B.i === max) || (B.i === 0 && A.i === max))) return;
  }
  for (const c of r.points) {
    e0.ajouterIntersection(c, A.i);
    e1.ajouterIntersection(c, B.i);
  }
}

// ── repli par accrochage (GEOS SnappingNoder, SnappingIntersectionAdder, KdTree) ───────
/** Index de points d'accrochage : un point est remplacé par le plus proche déjà vu, à la tolérance près. */
export class IndexAccrochage {
  constructor(tolerance) {
    this.tolerance = tolerance;
    this.points = [];
  }
  accrocher(p) {
    let best = null, bestD = 0;
    for (const q of this.points) {
      const d = distancePoints(p, q);
      if (!(d <= this.tolerance)) continue;
      const moindre = q[0] < best?.[0] || (q[0] === best?.[0] && q[1] <= best[1]);
      if (best === null || d < bestD || (d === bestD && moindre)) { best = q; bestD = d; }
    }
    if (best) return best;
    const n = [p[0], p[1]];
    this.points.push(n);
    return n;
  }
}
function traiterPaireAccrochee(chaines, A, B, accrochage) {
  const e0 = chaines[A.ic], e1 = chaines[B.ic];
  if (A.ic === B.ic && A.i === B.i) return;
  const p00 = e0.pts[A.i], p01 = e0.pts[A.i + 1], p10 = e1.pts[B.i], p11 = e1.pts[B.i + 1];
  const voisins = A.ic === B.ic && Math.abs(A.i - B.i) === 1;
  if (!voisins) {
    const r = intersectionSegments(p00, p01, p10, p11);
    if (r.type === 1) {
      const c = accrochage.accrocher(r.points[0]);
      e0.ajouterIntersection(c, A.i);
      e1.ajouterIntersection(c, B.i);
    }
  }
  const proche = (src, iSrc, p, ss, iSeg, q0, q1) => {
    const t = accrochage.tolerance;
    if (distancePoints(p, q0) < t || distancePoints(p, q1) < t) return;
    if (distancePointSegment(p, q0, q1) < t) {
      ss.ajouterIntersection(p, iSeg);
      src.ajouterIntersection(p, iSrc);
    }
  };
  proche(e0, A.i, p00, e1, B.i, p10, p11);
  proche(e0, A.i, p01, e1, B.i, p10, p11);
  proche(e1, B.i, p10, e0, A.i, p00, p01);
  proche(e1, B.i, p11, e0, A.i, p00, p01);
}

/** Contrôle du découpage (GEOS FastNodingValidator) : aucune intersection intérieure restante. */
function controlerDecoupage(brutes) {
  const chaines = brutes.map((b) => ({ pts: b.pts }));
  const segs = listeSegments(chaines);
  const ordre = segs.map((_, k) => k).sort((a, b) => segs[a].x0 - segs[b].x0);
  const sommetInterieur = (p, q, finP, finQ) => !(finP && finQ) && memePoint(p, q);
  for (let u = 0; u < ordre.length; u++) {
    const A = segs[ordre[u]];
    for (let v = u + 1; v < ordre.length; v++) {
      const B = segs[ordre[v]];
      if (B.x0 > A.x1) break;
      if (B.y0 > A.y1 || B.y1 < A.y0) continue;
      if (A.ic === B.ic && A.mc === B.mc) continue;
      const P = chaines[A.ic].pts, Q = chaines[B.ic].pts;
      const p00 = P[A.i], p01 = P[A.i + 1], p10 = Q[B.i], p11 = Q[B.i + 1];
      const r = intersectionSegments(p00, p01, p10, p11);
      const interieur = r.type > 0 && r.points.some((c) => !(memePoint(c, p00) || memePoint(c, p01)) || !(memePoint(c, p10) || memePoint(c, p11)));
      const e00 = A.i === 0, e01 = A.i + 2 === P.length, e10 = B.i === 0, e11 = B.i + 2 === Q.length;
      const voisin = A.ic === B.ic && Math.abs(A.i - B.i) <= 1;
      const sommet = !voisin && (sommetInterieur(p00, p10, e00, e10) || sommetInterieur(p00, p11, e00, e11)
        || sommetInterieur(p01, p10, e01, e10) || sommetInterieur(p01, p11, e01, e11));
      if (interieur || sommet) throw new Error("Superposition : découpage invalide (intersection non noeudée)");
    }
  }
}

// ── découpe d'un anneau par une boîte (GEOS RingClipper) ───────────────────────────────
function decouperParBoite(pts, env) {
  const [xmin, ymin, xmax, ymax] = env;
  const dedans = [(p) => p[1] > ymin, (p) => p[0] < xmax, (p) => p[1] < ymax, (p) => p[0] > xmin];
  const inter = [
    (a, b) => [a[0] + (ymin - a[1]) * (b[0] - a[0]) / (b[1] - a[1]), ymin],
    (a, b) => [xmax, a[1] + (xmax - a[0]) * (b[1] - a[1]) / (b[0] - a[0])],
    (a, b) => [a[0] + (ymax - a[1]) * (b[0] - a[0]) / (b[1] - a[1]), ymax],
    (a, b) => [xmin, a[1] + (xmin - a[0]) * (b[1] - a[1]) / (b[0] - a[0])],
  ];
  let cur = pts;
  for (let k = 0; k < 4; k++) {
    const out = [];
    const ajout = (p) => { if (!out.length || !memePoint(out[out.length - 1], p)) out.push(p); };
    let p0 = cur[cur.length - 1];
    for (const p1 of cur) {
      if (dedans[k](p1)) {
        if (!dedans[k](p0)) ajout(inter[k](p0, p1));
        ajout(p1);
      } else if (dedans[k](p0)) ajout(inter[k](p0, p1));
      p0 = p1;
    }
    if (k === 3 && out.length && !memePoint(out[0], out[out.length - 1])) out.push(out[0]);
    cur = out;
    if (!cur.length) return cur;
  }
  return cur;
}

const sansRepetition = (pts) => pts.filter((p, i) => i === 0 || !memePoint(p, pts[i - 1]));
const envDe = (pts) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
};
const envDisjoints = (e, f) => f[0] > e[2] || f[2] < e[0] || f[1] > e[3] || f[3] < e[1];
const envCouvre = (e, f) => f[0] >= e[0] && f[2] <= e[2] && f[1] >= e[1] && f[3] <= e[3];

/** Enveloppe de découpe d'OverlayNG (intersection, différence), ou null. */
export function enveloppeDecoupe(op, envA, envB, polysA, polysB) {
  const sure = (e) => {
    let m = Math.min(e[3] - e[1], e[2] - e[0]);
    if (m <= 0) m = Math.max(e[3] - e[1], e[2] - e[0]);
    const d = 0.1 * m;
    return [e[0] - d, e[1] - d, e[2] + d, e[3] + d];
  };
  let cible;
  if (op === "intersection") {
    const a = sure(envA), b = sure(envB);
    cible = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
    if (cible[0] > cible[2] || cible[1] > cible[3]) return null; // enveloppes disjointes
  } else if (op === "difference") cible = sure(envA);
  else return null;
  const env = [...cible];
  for (const polys of [polysA, polysB]) {
    for (const poly of polys) for (const r of poly) {
      for (let i = 1; i < r.length; i++) {
        const p = r[i - 1], q = r[i];
        const s = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
        if (!envDisjoints(cible, s)) {
          for (const c of [p, q]) {
            if (c[0] < env[0]) env[0] = c[0];
            if (c[1] < env[1]) env[1] = c[1];
            if (c[0] > env[2]) env[2] = c[0];
            if (c[1] > env[3]) env[3] = c[1];
          }
        }
      }
    }
  }
  return env;
}

/**
 * Arêtes noeudées et fusionnées d'une superposition.
 * `entrees` : [{ polys: [[anneaux]], lignes: [[points]] }, …] (indices 0 et 1).
 * Renvoie une liste d'arêtes { pts, etiquette: [{ dim, delta, trou }, { … }] }.
 */
export function construireAretes(entrees, envDecoupe = null, { accrochage = 0, controle = false } = {}) {
  const index = accrochage > 0 ? new IndexAccrochage(accrochage) : null;
  const chaines = [];
  entrees.forEach((g, index) => {
    for (const poly of g.polys || []) {
      poly.forEach((r, k) => {
        if (!r.length) return;
        const env = envDe(r);
        if (envDecoupe && envDisjoints(envDecoupe, env)) return;
        const pts = !envDecoupe || envCouvre(envDecoupe, env) ? sansRepetition(r) : decouperParBoite(r, envDecoupe);
        if (pts.length < 2) return;
        const trou = k > 0;
        const ccw = estAntihoraire(r);
        const oriente = trou ? ccw : !ccw;
        chaines.push(new Chaine(pts, { index, dim: 2, delta: oriente ? 1 : -1, trou }));
      });
    }
    for (const l of g.lignes || []) {
      const pts = sansRepetition(l);
      if (pts.length < 2) continue;
      chaines.push(new Chaine(pts, { index, dim: 1, delta: 0, trou: false }));
    }
  });
  let aNoeuder = chaines;
  if (index) {
    // accrochage des sommets (GEOS SnappingNoder.snapVertices, après amorçage de l'index)
    const PHI_INV = (Math.sqrt(5) - 1) / 2;
    for (const ch of chaines) {
      const n = ch.pts.length;
      let alea = 0;
      for (let i = 0; i < Math.floor(n / 100); i++) {
        alea += PHI_INV;
        if (alea > 1) alea -= Math.floor(alea);
        index.accrocher(ch.pts[Math.floor(n * alea)]);
      }
    }
    aNoeuder = [];
    for (const ch of chaines) {
      const pts = [];
      for (const p of ch.pts) {
        const q = index.accrocher(p);
        if (!pts.length || !memePoint(pts[pts.length - 1], q)) pts.push(q);
      }
      if (pts.length >= 2) aNoeuder.push(new Chaine(pts, ch.info));
    }
  }
  noeuder(aNoeuder, index);
  const brutes = [];
  for (const ch of aNoeuder) ch.sousChaines(brutes);
  if (controle) controlerDecoupage(brutes);
  return fusionner(brutes.filter((e) => !aretEffondree(e.pts)));
}

function aretEffondree(pts) {
  if (pts.length < 2) return true;
  if (memePoint(pts[0], pts[1])) return true;
  if (pts.length > 2 && memePoint(pts[pts.length - 1], pts[pts.length - 2])) return true;
  return false;
}

const cmpCoord = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
function sensArete(pts) {
  let c = cmpCoord(pts[0], pts[pts.length - 1]);
  if (c === 0) c = cmpCoord(pts[1], pts[pts.length - 2]);
  if (c === 0) throw new Error("Arête de sens indéterminé (extrémités confondues)");
  return c === -1;
}

/** Fusion des arêtes identiques (GEOS EdgeMerger) : ordre de première apparition conservé. */
function fusionner(brutes) {
  const parCle = new Map();
  const out = [];
  for (const b of brutes) {
    const pts = b.pts;
    const sens = sensArete(pts);
    const n = pts.length;
    const [p, q] = sens ? [pts[0], pts[1]] : [pts[n - 1], pts[n - 2]];
    const cle = `${p[0]},${p[1]},${q[0]},${q[1]}`;
    const e = { pts, etiquette: [{ dim: -1, delta: 0, trou: false }, { dim: -1, delta: 0, trou: false }] };
    const lab = e.etiquette[b.info.index];
    lab.dim = b.info.dim;
    lab.delta = b.info.delta;
    lab.trou = b.info.trou;
    const base = parCle.get(cle);
    if (!base) {
      parCle.set(cle, e);
      out.push(e);
      continue;
    }
    if (base.pts.length !== pts.length) throw new Error("Fusion d'arêtes de tailles différentes (découpage incohérent)");
    const memeSens = memePoint(base.pts[0], pts[0]) && memePoint(base.pts[1], pts[1]) ? 1 : -1;
    for (let i = 0; i < 2; i++) {
      const L = base.etiquette[i], M = e.etiquette[i];
      L.trou = fusionTrou(L, M);
      if (M.dim > L.dim) L.dim = M.dim;
      L.delta += memeSens * M.delta;
    }
  }
  return out;
}
function fusionTrou(L, M) {
  // JTS Edge.isHoleMerged : « trou » seulement si aucune des deux n'est un contour extérieur
  return !((L.dim === 2 && !L.trou) || (M.dim === 2 && !M.trou));
}
