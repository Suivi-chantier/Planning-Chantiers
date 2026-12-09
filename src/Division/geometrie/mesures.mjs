// Mesures et localisation (module pur) : surface, longueur, centre de gravité, enveloppe,
// orientation d'un anneau, point dans un polygone, point intérieur (representative_point),
// enveloppe convexe, rectangle minimal orienté. Mêmes algorithmes que GEOS/Shapely, pour
// obtenir les mêmes nombres au dernier chiffre près (formules et ordre des opérations repris).
//
// Géométries au format GeoJSON (celui que Profero Plan enregistre) : anneaux fermés
// (premier point = dernier point), coordonnées en mètres.

import { orientation, memePoint, distancePoints, intersectionDroites } from "./robuste.mjs";

export const INTERIEUR = 0;
export const BORD = 1;
export const EXTERIEUR = 2;

// ── accès aux composantes ───────────────────────────────────────────────────────────────
/** Liste des polygones (tableaux d'anneaux) d'une géométrie surfacique. */
export function polygonesDe(g) {
  if (!g) return [];
  if (g.type === "Polygon") return g.coordinates.length && g.coordinates[0].length ? [g.coordinates] : [];
  if (g.type === "MultiPolygon") return g.coordinates.filter((p) => p.length && p[0].length);
  if (g.type === "GeometryCollection") return g.geometries.flatMap(polygonesDe);
  return [];
}
/** Liste des lignes (tableaux de points) : lignes, contours de polygones exclus. */
export function lignesDe(g) {
  if (!g) return [];
  if (g.type === "LineString" || g.type === "LinearRing") return g.coordinates.length ? [g.coordinates] : [];
  if (g.type === "MultiLineString") return g.coordinates.filter((l) => l.length);
  if (g.type === "GeometryCollection") return g.geometries.flatMap(lignesDe);
  return [];
}
export function pointsDe(g) {
  if (!g) return [];
  if (g.type === "Point") return g.coordinates && g.coordinates.length ? [g.coordinates] : [];
  if (g.type === "MultiPoint") return g.coordinates;
  if (g.type === "GeometryCollection") return g.geometries.flatMap(pointsDe);
  return [];
}
/** Toutes les coordonnées, dans l'ordre d'écriture de la géométrie. */
export function coordonnees(g) {
  switch (g.type) {
    case "Point": return g.coordinates && g.coordinates.length ? [g.coordinates] : [];
    case "MultiPoint": case "LineString": case "LinearRing": return g.coordinates;
    case "MultiLineString": case "Polygon": return g.coordinates.flat();
    case "MultiPolygon": return g.coordinates.flat(2);
    case "GeometryCollection": return g.geometries.flatMap(coordonnees);
    default: throw new Error(`Type de géométrie inconnu : ${g.type}`);
  }
}
export function estVide(g) {
  return coordonnees(g).length === 0;
}
/** Type au sens Shapely (`geom_type`). */
export const typeGeometrie = (g) => g.type;

// ── surface, longueur ───────────────────────────────────────────────────────────────────
/** Surface signée d'un anneau (GEOS Area::ofRingSigned) : positive si sens horaire. */
export function aireSigneeAnneau(r) {
  const n = r.length;
  if (n < 3) return 0;
  const x0 = r[0][0];
  let p0y, p1x = r[0][0], p1y = r[0][1];
  let p2x = r[1][0] - x0, p2y = r[1][1];
  let somme = 0;
  for (let i = 1; i < n - 1; i++) {
    p0y = p1y;
    p1x = p2x;
    p1y = p2y;
    p2x = r[i + 1][0] - x0;
    p2y = r[i + 1][1];
    somme += p1x * (p0y - p2y);
  }
  return somme / 2;
}
export const aireAnneau = (r) => Math.abs(aireSigneeAnneau(r));

/** Surface (m²) d'une géométrie : trous déduits ; 0 pour points et lignes. */
export function aire(g) {
  let a = 0;
  for (const p of polygonesDe(g)) {
    let ap = aireAnneau(p[0]);
    for (let i = 1; i < p.length; i++) ap -= aireAnneau(p[i]);
    a += ap;
  }
  return a;
}

export function longueurLigne(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
    l += Math.sqrt(dx * dx + dy * dy);
  }
  return l;
}
/** Longueur (Shapely `length`) : longueur des lignes, périmètre des polygones (trous compris). */
export function longueur(g) {
  if (g.type === "GeometryCollection") return g.geometries.reduce((s, x) => s + longueur(x), 0);
  let l = 0;
  for (const p of polygonesDe(g)) for (const r of p) l += longueurLigne(r);
  for (const ln of lignesDe(g)) l += longueurLigne(ln);
  return l;
}
export const perimetre = longueur;

/** Enveloppe [xmin, ymin, xmax, ymax] (Shapely `bounds`) ; null si vide. */
export function enveloppe(g) {
  const pts = Array.isArray(g) ? g : coordonnees(g);
  if (!pts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

// ── orientation d'un anneau (GEOS Orientation::isCCW) ──────────────────────────────────
export function estAntihoraire(r) {
  const n = r.length - 1;
  if (n < 3) return false;
  let hautHaut = r[0], prevY = r[0][1], hautBas = null, iHaut = 0;
  for (let i = 1; i <= n; i++) {
    const py = r[i][1];
    if (py > prevY && py >= hautHaut[1]) {
      hautHaut = r[i];
      iHaut = i;
      hautBas = r[i - 1];
    }
    prevY = py;
  }
  if (iHaut === 0) return false;
  let iBas = iHaut;
  do iBas = (iBas + 1) % n;
  while (iBas !== iHaut && r[iBas][1] === hautHaut[1]);
  const basBas = r[iBas];
  const basHaut = r[iBas > 0 ? iBas - 1 : n - 1];
  if (memePoint(hautHaut, basHaut)) {
    if (memePoint(hautBas, hautHaut) || memePoint(basBas, hautHaut) || memePoint(hautBas, basBas)) return false;
    return orientation(hautBas, hautHaut, basBas) === 1;
  }
  return basHaut[0] - hautHaut[0] < 0;
}

// ── centre de gravité (GEOS Centroid) ──────────────────────────────────────────────────
export function centroide(g) {
  let base = null, cx = 0, cy = 0, aire2 = 0;
  let lx = 0, ly = 0, ltot = 0, px = 0, py = 0, np = 0;
  const triangle = (p0, p1, p2, positif) => {
    const s = positif ? 1 : -1;
    const tx = p0[0] + p1[0] + p2[0], ty = p0[1] + p1[1] + p2[1];
    const a2 = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
    cx += s * a2 * tx;
    cy += s * a2 * ty;
    aire2 += s * a2;
  };
  const segments = (pts) => {
    let l = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const sl = distancePoints(pts[i], pts[i + 1]);
      if (sl === 0) continue;
      l += sl;
      lx += sl * (pts[i][0] + pts[i + 1][0]) / 2;
      ly += sl * (pts[i][1] + pts[i + 1][1]) / 2;
    }
    ltot += l;
    if (l === 0 && pts.length > 0) { px += pts[0][0]; py += pts[0][1]; np++; }
  };
  const ajouter = (x) => {
    if (x.type === "Polygon") {
      if (!x.coordinates.length) return;
      const [sh, ...trous] = x.coordinates;
      if (sh.length && base === null) base = sh[0];
      const pos = !estAntihoraire(sh);
      for (let i = 0; i < sh.length - 1; i++) triangle(base, sh[i], sh[i + 1], pos);
      segments(sh);
      for (const t of trous) {
        const ph = estAntihoraire(t);
        for (let i = 0; i < t.length - 1; i++) triangle(base, t[i], t[i + 1], ph);
        segments(t);
      }
    } else if (x.type === "MultiPolygon") x.coordinates.forEach((c) => ajouter({ type: "Polygon", coordinates: c }));
    else if (x.type === "LineString" || x.type === "LinearRing") segments(x.coordinates);
    else if (x.type === "MultiLineString") x.coordinates.forEach(segments);
    else if (x.type === "Point") { if (x.coordinates?.length) { px += x.coordinates[0]; py += x.coordinates[1]; np++; } }
    else if (x.type === "MultiPoint") x.coordinates.forEach((c) => { px += c[0]; py += c[1]; np++; });
    else if (x.type === "GeometryCollection") x.geometries.forEach(ajouter);
  };
  ajouter(g);
  if (Math.abs(aire2) > 0) return [cx / 3 / aire2, cy / 3 / aire2];
  if (ltot > 0) return [lx / ltot, ly / ltot];
  if (np > 0) return [px / np, py / np];
  return null;
}

// ── point dans un anneau / un polygone (GEOS RayCrossingCounter) ───────────────────────
export function localiserDansAnneau(p, r) {
  let croisements = 0;
  for (let i = 1; i < r.length; i++) {
    const p1 = r[i - 1], p2 = r[i];
    if (p1[0] < p[0] && p2[0] < p[0]) continue;
    if (p[0] === p2[0] && p[1] === p2[1]) return BORD;
    if (p1[1] === p[1] && p2[1] === p[1]) {
      const mn = Math.min(p1[0], p2[0]), mx = Math.max(p1[0], p2[0]);
      if (p[0] >= mn && p[0] <= mx) return BORD;
      continue;
    }
    if ((p1[1] > p[1] && p2[1] <= p[1]) || (p2[1] > p[1] && p1[1] <= p[1])) {
      let o = orientation(p1, p2, p);
      if (o === 0) return BORD;
      if (p2[1] < p1[1]) o = -o;
      if (o === 1) croisements++;
    }
  }
  return croisements % 2 === 1 ? INTERIEUR : EXTERIEUR;
}

/** Localisation d'un point dans une géométrie surfacique : INTERIEUR, BORD ou EXTERIEUR. */
export function localiserPoint(p, g) {
  for (const poly of polygonesDe(g)) {
    const l = localiserDansAnneau(p, poly[0]);
    if (l === EXTERIEUR) continue;
    if (l === BORD) return BORD;
    let dansTrou = false;
    for (let i = 1; i < poly.length; i++) {
      const lt = localiserDansAnneau(p, poly[i]);
      if (lt === BORD) return BORD;
      if (lt === INTERIEUR) { dansTrou = true; break; }
    }
    if (!dansTrou) return INTERIEUR;
  }
  return EXTERIEUR;
}

// ── point intérieur (GEOS InteriorPointArea, Shapely representative_point) ─────────────
export function pointInterieur(g) {
  const polys = polygonesDe(g);
  if (!polys.length) {
    const c = coordonnees(g);
    return c.length ? [c[0][0], c[0][1]] : null; // lignes / points : cas non utilisé par le moteur
  }
  let largeurMax = -1, meilleur = null;
  for (const poly of polys) {
    const env = enveloppe(poly[0]);
    let hi = env[3], lo = env[1];
    const centre = (lo + hi) / 2;
    for (const r of poly) for (const [, y] of r) {
      if (y <= centre) { if (y > lo) lo = y; }
      else if (y < hi) hi = y;
    }
    const Y = (hi + lo) / 2;
    let pt = [poly[0][0][0], poly[0][0][1]], largeur = 0;
    const xs = [];
    for (const r of poly) {
      const e = enveloppe(r);
      if (Y < e[1] || Y > e[3]) continue;
      for (let i = 1; i < r.length; i++) {
        const a = r[i - 1], b = r[i];
        if ((a[1] > Y && b[1] > Y) || (a[1] < Y && b[1] < Y)) continue;
        if (a[1] === b[1]) continue;
        if (a[1] === Y && b[1] < Y) continue;
        if (b[1] === Y && a[1] < Y) continue;
        if (a[0] === b[0]) xs.push(a[0]);
        else xs.push(a[0] + (Y - a[1]) / ((b[1] - a[1]) / (b[0] - a[0])));
      }
    }
    if (xs.length) {
      xs.sort((u, v) => u - v);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const w = xs[i + 1] - xs[i];
        if (w > largeur) { largeur = w; pt = [(xs[i] + xs[i + 1]) / 2, Y]; }
      }
    }
    if (largeur > largeurMax) { largeurMax = largeur; meilleur = pt; }
  }
  return meilleur;
}

// ── enveloppe convexe (GEOS ConvexHull, balayage de Graham) ────────────────────────────
export function enveloppeConvexe(g) {
  const vus = new Set();
  const pts = [];
  for (const c of coordonnees(g)) {
    const k = `${c[0]},${c[1]}`;
    if (!vus.has(k)) { vus.add(k); pts.push([c[0], c[1]]); }
  }
  if (pts.length === 0) return { type: "GeometryCollection", geometries: [] };
  if (pts.length === 1) return { type: "Point", coordinates: pts[0] };
  if (pts.length === 2) return { type: "LineString", coordinates: pts };
  // tri radial autour du point le plus bas (puis le plus à gauche)
  let i0 = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][1] < pts[i0][1] || (pts[i][1] === pts[i0][1] && pts[i][0] < pts[i0][0])) i0 = i;
  }
  [pts[0], pts[i0]] = [pts[i0], pts[0]];
  const o = pts[0];
  const reste = pts.slice(1).sort((p, q) => {
    const or = orientation(o, p, q);
    if (or === 1) return 1;
    if (or === -1) return -1;
    if (p[1] !== q[1]) return p[1] > q[1] ? 1 : -1;
    if (p[0] !== q[0]) return p[0] > q[0] ? 1 : -1;
    return 0;
  });
  const c = [o, ...reste];
  const pile = [c[0], c[1], c[2]];
  for (let i = 3; i < c.length; i++) {
    let p = pile.pop();
    while (pile.length && orientation(pile[pile.length - 1], p, c[i]) > 0) p = pile.pop();
    pile.push(p, c[i]);
  }
  pile.push(c[0]);
  const propre = nettoyerAnneau(pile);
  if (propre.length === 3) return { type: "LineString", coordinates: [propre[0], propre[1]] };
  return { type: "Polygon", coordinates: [propre] };
}

function entre(c1, c2, c3) {
  if (orientation(c1, c2, c3) !== 0) return false;
  if (c1[0] !== c3[0]) {
    if (c1[0] <= c2[0] && c2[0] <= c3[0]) return true;
    if (c3[0] <= c2[0] && c2[0] <= c1[0]) return true;
  }
  if (c1[1] !== c3[1]) {
    if (c1[1] <= c2[1] && c2[1] <= c3[1]) return true;
    if (c3[1] <= c2[1] && c2[1] <= c1[1]) return true;
  }
  return false;
}
function nettoyerAnneau(orig) {
  const out = [];
  let prec = null;
  for (let i = 0; i <= orig.length - 2; i++) {
    const cur = orig[i], next = orig[i + 1];
    if (memePoint(cur, next)) continue;
    if (prec !== null && entre(prec, cur, next)) continue;
    out.push(cur);
    prec = cur;
  }
  out.push(orig[orig.length - 1]);
  return out;
}

// ── rectangle minimal orienté (GEOS MinimumAreaRectangle, Shapely minimum_rotated_rectangle) ─
function distPerpOrientee(a, b, p) {
  if (memePoint(a, b)) return distancePoints(a, p);
  const len2 = (b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]);
  const s = ((a[1] - p[1]) * (b[0] - a[0]) - (a[0] - p[0]) * (b[1] - a[1])) / len2;
  const d = Math.abs(s) * Math.sqrt(len2);
  return orientation(a, b, p) < 0 ? -d : d;
}
function projeter(a, b, p) {
  if (memePoint(p, a) || memePoint(p, b)) return [p[0], p[1]];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const r = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  return [a[0] + r * dx, a[1] + r * dy];
}
function sommetLePlusLoin(pts, a, b, debut, sens) {
  const dist = (p) => { const d = distPerpOrientee(a, b, p); return sens === 0 ? Math.abs(d) : d; };
  const plusLoin = (d1, d2) => (sens === 0 ? Math.abs(d1) >= Math.abs(d2) : sens === 1 ? d1 >= d2 : d1 <= d2);
  let max = dist(pts[debut]), suiv = max, iMax = debut, iSuiv = debut;
  while (plusLoin(suiv, max)) {
    max = suiv;
    iMax = iSuiv;
    iSuiv = iMax + 1 >= pts.length - 1 ? 0 : iMax + 1;
    if (iSuiv === debut) break;
    suiv = dist(pts[iSuiv]);
  }
  return iMax;
}
function droiteEquation(a, b, c) {
  if (Math.abs(b) > Math.abs(a)) return [[0, c / b], [1, c / b - a / b]];
  return [[c / a, 0], [c / a - b / a, 1]];
}
const intersectionLignes = (l1, l2) => intersectionDroites(l1[0], l1[1], l2[0], l2[1]);
function rectangleDepuisCotes(baseD, baseG, oppose, coteG, coteD) {
  const dx = baseG[0] - baseD[0], dy = baseG[1] - baseD[1];
  const C = (a, b, p) => a * p[1] - b * p[0];
  const baseC = C(dx, dy, baseD), oppC = C(dx, dy, oppose);
  const gC = C(-dy, dx, coteG), dC = C(-dy, dx, coteD);
  const base = droiteEquation(-dy, dx, baseC), opp = droiteEquation(-dy, dx, oppC);
  const gauche = droiteEquation(-dx, -dy, gC), droite = droiteEquation(-dx, -dy, dC);
  const p0 = memePoint(coteD, baseD) ? [baseD[0], baseD[1]] : intersectionLignes(base, droite);
  const p1 = memePoint(coteG, baseG) ? [baseG[0], baseG[1]] : intersectionLignes(base, gauche);
  const p2 = memePoint(coteG, oppose) ? [oppose[0], oppose[1]] : intersectionLignes(opp, gauche);
  const p3 = memePoint(coteD, oppose) ? [oppose[0], oppose[1]] : intersectionLignes(opp, droite);
  return { type: "Polygon", coordinates: [[p0, p1, p2, p3, [p0[0], p0[1]]]] };
}

export function rectangleMinimal(g) {
  const h = enveloppeConvexe(g);
  if (h.type !== "Polygon") return h; // dégénéré : point ou segment
  const r = h.coordinates[0];
  let aireMin = Infinity, rect = null;
  let iDiam = 1, iG = 1, iD = -1;
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i], b = r[i + 1];
    iDiam = sommetLePlusLoin(r, a, b, iDiam, 0);
    const diamPt = r[iDiam];
    const pied = projeter(a, b, diamPt);
    iG = sommetLePlusLoin(r, pied, diamPt, iG, 1);
    if (i === 0) iD = iDiam;
    iD = sommetLePlusLoin(r, pied, diamPt, iD, -1);
    const largeur = Math.abs(distPerpOrientee(pied, diamPt, r[iG])) + Math.abs(distPerpOrientee(pied, diamPt, r[iD]));
    const ar = distancePoints(pied, diamPt) * largeur;
    if (ar < aireMin) {
      aireMin = ar;
      rect = [a, b, diamPt, r[iG], r[iD]];
    }
  }
  return rectangleDepuisCotes(...rect);
}

/** Rectangle aligné sur les axes, dans l'ordre de Shapely `box` (antihoraire par défaut). */
export function boite(xmin, ymin, xmax, ymax, antihoraire = true) {
  const r = antihoraire
    ? [[xmax, ymin], [xmax, ymax], [xmin, ymax], [xmin, ymin], [xmax, ymin]]
    : [[xmin, ymin], [xmin, ymax], [xmax, ymax], [xmax, ymin], [xmin, ymin]];
  return { type: "Polygon", coordinates: [r] };
}
