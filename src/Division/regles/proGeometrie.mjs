// GÉOMÉTRIE LOCALE PROVISOIRE des règles PRO (tâche 8) — à remplacer par le module partagé de
// géométrie (tâche 2) quand il existera.
//
// Reproduit les constructions de Shapely utilisées par les règles PRO-001, PRO-005 et PRO-006 :
// zones tampons à angles vifs (join_style=2, « mitre »), ouverture morphologique, découpe convexe,
// recherche de place d'un lit et d'une armoire. Seules les formes rencontrées dans les données de
// Profero Plan sont prises en charge (polygones convexes ou orthogonaux) ; toute autre forme lève une
// erreur explicite plutôt que de donner un résultat approché.

import { estConvexe, estOrthogonal, rectangleMinimal } from "./geomConstructions.mjs";
import { aireSigneeAnneau, distPoints, parties, positionPoly } from "./geomLocale.mjs";

const MITRE_LIMIT = 5.0;

function anneauSimple(g) {
  const q = parties(g).polys;
  if (q.length !== 1 || q[0].length !== 1) throw new Error("Géométrie non prise en charge (polygone avec trous ou multiple)");
  return q[0][0];
}

/** Anneau sans répétition finale, orienté dans le sens trigonométrique (aire signée GEOS > 0 = horaire). */
function ccw(ring) {
  const r = ring.slice(0, -1);
  return aireSigneeAnneau(ring) > 0 ? r.reverse() : r;
}

function interLignes(p1, d1, p2, d2) {
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  const t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den;
  return [p1[0] + t * d1[0], p1[1] + t * d1[1]];
}

/** Zone tampon à angles vifs d'un polygone convexe (d > 0 : agrandi). Anneau fermé. */
export function tamponConvexe(ring, d) {
  const r = ccw(ring);
  const n = r.length;
  const off = r.map((a, i) => {
    const b = r[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = (b[1] - a[1]) / L;
    const ny = -(b[0] - a[0]) / L; // normale extérieure (anneau trigonométrique)
    return { p: [a[0] + nx * d, a[1] + ny * d], dir: [b[0] - a[0], b[1] - a[1]] };
  });
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const prev = off[(i - 1 + n) % n];
    const cur = off[i];
    const q = interLignes(prev.p, prev.dir, cur.p, cur.dir);
    if (distPoints(q, r[i]) > MITRE_LIMIT * Math.abs(d) + 1e-12) {
      throw new Error("Géométrie non prise en charge (angle trop aigu : limite d'onglet atteinte)");
    }
    out.push(q);
  }
  return [...out, out[0]];
}

/** Découpe d'un polygone par un demi-plan { p : orient(a, b, p) >= 0 } (Sutherland–Hodgman). */
function couperDemiPlan(pts, a, b) {
  const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const out = [];
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

/** Intersection d'un polygone convexe (sujet) par un polygone convexe (fenêtre). Liste de points ou []. */
export function intersectionConvexe(sujet, fenetre) {
  let pts = ccw(sujet);
  const f = ccw(fenetre);
  for (let i = 0; i < f.length && pts.length; i += 1) pts = couperDemiPlan(pts, f[i], f[(i + 1) % f.length]);
  return pts;
}

/** Érosion à angles vifs d'un polygone convexe : intersection des demi-plans décalés vers l'intérieur. */
export function erosionConvexe(ring, d) {
  const r = ccw(ring);
  let pts = r;
  for (let i = 0; i < r.length && pts.length; i += 1) {
    const a = r[i];
    const b = r[(i + 1) % r.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / L * d;
    const ny = (b[0] - a[0]) / L * d; // normale intérieure
    pts = couperDemiPlan(pts, [a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]);
  }
  return pts;
}

const fermerPts = (pts) => (pts.length ? [...pts, pts[0]] : []);
const aireAnneau = (pts) => (pts.length >= 3 ? Math.abs(aireSigneeAnneau(fermerPts(pts))) : 0);

/**
 * Longueur de paroi commune (_shared de PRO-001) : bande de b située à moins de `gap` de a ; un contact
 * par un angle (aucun côté de la bande ne dépasse gap) est exclu. Polygones convexes uniquement.
 */
export function longueurParoiCommune(a, b, gap) {
  const ra = anneauSimple(a);
  const rb = anneauSimple(b);
  if (!estConvexe(ra) || !estConvexe(rb)) throw new Error("Géométrie non prise en charge (pièce humide non convexe)");
  const band = intersectionConvexe(rb, tamponConvexe(ra, gap + 1e-6));
  if (aireAnneau(band) <= 1e-9) return 0.0;
  const c = rectangleMinimal({ type: "Polygon", coordinates: [fermerPts(band)] });
  const L = Math.max(distPoints(c[0], c[1]), distPoints(c[1], c[2]));
  return L > gap + 1e-3 ? L : 0.0;
}

// ------------------------------------------------------------------ ouverture morphologique (PRO-006)

function carreDansOrthogonal(ring, cx, cy, r) {
  if (positionPoly([cx, cy], [ring]) !== 1) return false;
  const x0 = cx - r, x1 = cx + r, y0 = cy - r, y1 = cy + r;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [a, b] = [ring[i], ring[i + 1]];
    if (a[0] === b[0]) {
      if (x0 < a[0] && a[0] < x1 && Math.max(Math.min(a[1], b[1]), y0) < Math.min(Math.max(a[1], b[1]), y1)) return false;
    } else if (y0 < a[1] && a[1] < y1 && Math.max(Math.min(a[0], b[0]), x0) < Math.min(Math.max(a[0], b[0]), x1)) return false;
  }
  return true;
}

const uniques = (v) => [...new Set(v)].sort((a, b) => a - b);

/**
 * Aire de p.buffer(-r, mitre).buffer(r, mitre) ∩ p. Polygone orthogonal : érosion puis dilatation par
 * un carré (exact pour des angles droits) ; polygone convexe : demi-plans puis tampon à angles vifs.
 */
export function aireOuverture(g, r) {
  const ring = anneauSimple(g);
  if (estOrthogonal(ring)) {
    const xs = uniques(ring.flatMap((p) => [p[0] - r, p[0] + r]));
    const ys = uniques(ring.flatMap((p) => [p[1] - r, p[1] + r]));
    const cellules = [];
    for (let i = 0; i < xs.length - 1; i += 1) {
      for (let j = 0; j < ys.length - 1; j += 1) {
        const cx = (xs[i] + xs[i + 1]) / 2;
        const cy = (ys[j] + ys[j + 1]) / 2;
        if (carreDansOrthogonal(ring, cx, cy, r)) cellules.push([xs[i] - r, ys[j] - r, xs[i + 1] + r, ys[j + 1] + r]);
      }
    }
    if (!cellules.length) return 0.0;
    const X = uniques(cellules.flatMap((c) => [c[0], c[2]]));
    const Y = uniques(cellules.flatMap((c) => [c[1], c[3]]));
    let s = 0.0;
    for (let i = 0; i < X.length - 1; i += 1) {
      for (let j = 0; j < Y.length - 1; j += 1) {
        const mx = (X[i] + X[i + 1]) / 2;
        const my = (Y[j] + Y[j + 1]) / 2;
        if (cellules.some((c) => c[0] < mx && mx < c[2] && c[1] < my && my < c[3])
          && positionPoly([mx, my], [ring]) >= 0) s += (X[i + 1] - X[i]) * (Y[j + 1] - Y[j]);
      }
    }
    return s;
  }
  if (estConvexe(ring)) {
    const er = erosionConvexe(ring, r);
    if (aireAnneau(er) <= 0) return 0.0;
    const dil = tamponConvexe(fermerPts(er), r);
    return aireAnneau(intersectionConvexe(dil, ring));
  }
  throw new Error("Géométrie non prise en charge (forme ni convexe ni orthogonale)");
}

// ------------------------------------------------------------------ aménagement d'une chambre (PRO-005)

function decalerOrthoOuConvexe(ring, d) {
  if (!estOrthogonal(ring)) {
    if (estConvexe(ring)) return tamponConvexe(ring, d);
    throw new Error("Géométrie non prise en charge (chambre ni convexe ni orthogonale)");
  }
  // polygone orthogonal : chaque sommet se déplace de ±d sur chaque axe (angles vifs, comme GEOS)
  const r = ccw(ring);
  const n = r.length;
  const out = r.map((v, i) => {
    const a = r[(i - 1 + n) % n];
    const b = r[(i + 1) % n];
    const nIn = [Math.sign(v[1] - a[1]), -Math.sign(v[0] - a[0])]; // normale extérieure de l'arête entrante
    const nOut = [Math.sign(b[1] - v[1]), -Math.sign(b[0] - v[0])];
    const dx = nIn[0] || nOut[0];
    const dy = nIn[1] || nOut[1];
    return [dx > 0 ? v[0] + d : dx < 0 ? v[0] - d : v[0], dy > 0 ? v[1] + d : dy < 0 ? v[1] - d : v[1]];
  });
  return [...out, out[0]];
}

function rectDansAnneau(R, ring, convexe) {
  const [x0, y0, x1, y1] = R;
  for (const c of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) if (positionPoly(c, [ring]) < 0) return false;
  if (convexe) return true;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [a, b] = [ring[i], ring[i + 1]];
    if (a[0] === b[0]) {
      if (x0 < a[0] && a[0] < x1 && Math.max(Math.min(a[1], b[1]), y0) < Math.min(Math.max(a[1], b[1]), y1)) return false;
    } else if (y0 < a[1] && a[1] < y1 && Math.max(Math.min(a[0], b[0]), x0) < Math.min(Math.max(a[0], b[0]), x1)) return false;
  }
  return true;
}

/** Les intérieurs d'un rectangle et d'un polygone convexe se chevauchent-ils (axes séparateurs) ? */
function chevaucheConvexe(R, pts) {
  const [x0, y0, x1, y1] = R;
  const rp = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const axes = [[1, 0], [0, 1]];
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    axes.push([-(b[1] - a[1]), b[0] - a[0]]);
  }
  for (const ax of axes) {
    const pr = (p) => p[0] * ax[0] + p[1] * ax[1];
    const A = rp.map(pr);
    const B = pts.map(pr);
    if (Math.max(...A) <= Math.min(...B) || Math.max(...B) <= Math.min(...A)) return false;
  }
  return true;
}

const chevaucheRect = (R, S) => R[0] < S[2] && S[0] < R[2] && R[1] < S[3] && S[1] < R[3];

/**
 * Recherche de _fit (Profero Plan) : place successivement des rectangles (w, h) disjoints dans la pièce
 * privée des obstacles, contre une paroi, au pas de 10 cm, dans les deux orientations.
 * piece : polygone (déjà tourné) ; obstacles : polygones convexes (déjà tournés).
 */
export function placerRectangles(piece, obstacles, rects) {
  const EPS = 1e-6; // free.buffer(1e-6, join_style=2) de l'original
  const ring0 = anneauSimple(piece);
  const convexe = estConvexe(ring0);
  const base = decalerOrthoOuConvexe(ring0, EPS);
  const obs = obstacles.map((o) => erosionConvexe(anneauSimple(o), EPS)).filter((p) => aireAnneau(p) > 0);
  const xs = base.map((p) => p[0]);
  const ys = base.map((p) => p[1]);
  const X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys);
  const contient = (R, poses) => rectDansAnneau(R, base, convexe) && !obs.some((o) => chevaucheConvexe(R, o))
    && !poses.some((S) => chevaucheRect(R, S));
  const placer = (poses, todo) => {
    if (!todo.length) return true;
    const [w0, h0] = todo[0];
    for (const [w, h] of [[w0, h0], [h0, w0]]) {
      const nx = Math.trunc((X1 - X0 - w) / 0.1) + 1;
      const ny = Math.trunc((Y1 - Y0 - h) / 0.1) + 1;
      for (let i = 0; i < Math.max(nx, 0); i += 1) {
        for (let j = 0; j < Math.max(ny, 0); j += 1) {
          const R = [X0 + i * 0.1, Y0 + j * 0.1, X0 + i * 0.1 + w, Y0 + j * 0.1 + h];
          const B = [R[0] - 0.05, R[1] - 0.05, R[2] + 0.05, R[3] + 0.05];
          if (contient(R, poses) && !contient(B, poses) && placer([...poses, R], todo.slice(1))) return true;
        }
      }
    }
    return false;
  };
  return placer([], rects);
}

/** Axe de découpe « auto » (_cut_axis) : grand côté du rectangle englobant minimal, sens déterministe. */
export function axeDecoupe(g) {
  const c = rectangleMinimal(g);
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

