// Tampons (buffer) : élargissement / rétrécissement de surfaces, bandes autour de lignes,
// disques autour de points (module pur).
//
// Les courbes décalées sont une reprise fidèle de GEOS OffsetCurveBuilder /
// OffsetSegmentGenerator / BufferCurveSetBuilder (algorithme JTS, licence EDL-1.0) : mêmes
// sommets, mêmes arcs (16 segments par quart de cercle par défaut, comme Shapely), mêmes
// joints (arrondi, onglet limité à 5 × la distance, biseau) et mêmes extrémités.
// Assemblage : quand les courbes ne se recoupent pas (pièces rectangulaires, bandes, disques,
// polygones sans parties étroites), le résultat est identique à Shapely, ordre des sommets
// compris. Sinon, les faces de l'arrangement des courbes sont gardées selon leur profondeur
// puis fusionnées : même surface, mais l'ordre des sommets peut différer de Shapely (voir
// README).

import { intersectionSegments, intersectionDroites, distancePointSegment, orientation, memePoint } from "./robuste.mjs";
import { aireSigneeAnneau, polygonesDe, lignesDe, pointsDe, pointInterieur } from "./mesures.mjs";
import { triCpp } from "./index-spatial.mjs";
import { sinCos as sinCosArrondis } from "./trigo.mjs";
import { polygoniser } from "./decoupe.mjs";
import { unionMultiple, unionPolygones } from "./union.mjs";

export const JOINTURE = { round: 1, mitre: 2, bevel: 3 };
export const EXTREMITE = { round: 1, flat: 2, square: 3 };
const GAUCHE = 1, DROITE = 2;
const PI_2 = Math.PI / 2, DEUX_PI = 2 * Math.PI;
const dist = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
function sinCos(a) {
  let [s, c] = sinCosArrondis(a);
  if (Math.abs(s) < 5e-16) s = 0;
  if (Math.abs(c) < 5e-16) c = 0;
  return [s, c];
}
const normaliser = (a) => {
  while (a > Math.PI) a -= DEUX_PI;
  while (a <= -Math.PI) a += DEUX_PI;
  return a;
};
const sansDoublons = (pts) => pts.filter((p, i) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && (i === 0 || !memePoint(p, pts[i - 1])));

// ── générateur de segments décalés (OffsetSegmentGenerator) ──────────────────────────────
class Generateur {
  constructor(p, distance) {
    this.p = p;
    this.distance = distance;
    this.quantum = PI_2 / Math.max(1, p.quad);
    this.facteurFermeture = p.quad >= 8 && p.jointure === JOINTURE.round ? 80 : 1;
    this.pts = [];
    this.distMin = distance * 1e-4;
  }
  ajouter(pt) {
    const d = this.pts[this.pts.length - 1];
    if (d && dist(pt, d) < this.distMin) return;
    this.pts.push([pt[0], pt[1]]);
  }
  fermer() {
    if (this.pts.length && !memePoint(this.pts[0], this.pts[this.pts.length - 1])) this.pts.push([...this.pts[0]]);
  }
  coordonnees() { this.fermer(); return this.pts; }
  decaler(a, b, cote) {
    const signe = cote === GAUCHE ? 1 : -1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    const ux = signe * this.distance * dx / len, uy = signe * this.distance * dy / len;
    return [[a[0] - uy, a[1] + ux], [b[0] - uy, b[1] + ux]];
  }
  initCotes(s1, s2, cote) {
    this.s1 = s1; this.s2 = s2; this.cote = cote;
    this.o1 = this.decaler(s1, s2, cote);
  }
  premier() { this.ajouter(this.o1[0]); }
  dernier() { this.ajouter(this.o1[1]); }
  suivant(p, ajouterDebut) {
    if (memePoint(this.s2, p)) return;
    this.s0 = this.s1; this.s1 = this.s2; this.s2 = p;
    this.o0 = this.decaler(this.s0, this.s1, this.cote);
    this.o1 = this.decaler(this.s1, this.s2, this.cote);
    const o = orientation(this.s0, this.s1, this.s2);
    const exterieur = (o === -1 && this.cote === GAUCHE) || (o === 1 && this.cote === DROITE);
    if (o === 0) this.colineaire(ajouterDebut);
    else if (exterieur) this.virageExterieur(o, ajouterDebut);
    else this.virageInterieur();
  }
  arc(c, debut, fin, sens, r) {
    const facteur = sens === -1 ? -1 : 1;
    const total = Math.abs(debut - fin);
    const n = Math.trunc(total / this.quantum + 0.5);
    if (n < 1) return;
    const pas = total / n;
    for (let i = 0; i < n; i++) {
      const [s, co] = sinCos(debut + facteur * i * pas);
      this.ajouter([c[0] + r * co, c[1] + r * s]);
    }
  }
  arcEntre(c, p0, p1, sens, r) {
    let debut = Math.atan2(p0[1] - c[1], p0[0] - c[0]);
    const fin = Math.atan2(p1[1] - c[1], p1[0] - c[0]);
    if (sens === -1) { if (debut <= fin) debut += DEUX_PI; } else if (debut >= fin) debut -= DEUX_PI;
    this.ajouter(p0);
    this.arc(c, debut, fin, sens, r);
    this.ajouter(p1);
  }
  colineaire(ajouterDebut) {
    const li = intersectionSegments(this.s0, this.s1, this.s1, this.s2);
    if (li.type < 2) return;
    if (this.p.jointure === JOINTURE.bevel || this.p.jointure === JOINTURE.mitre) {
      if (ajouterDebut) this.ajouter(this.o0[1]);
      this.ajouter(this.o1[0]);
    } else this.arcEntre(this.s1, this.o0[1], this.o1[0], -1, this.distance);
  }
  virageExterieur(o, ajouterDebut) {
    if (dist(this.o0[1], this.o1[0]) < this.distance * 1e-3) { this.ajouter(this.o0[1]); return; }
    if (this.p.jointure === JOINTURE.mitre) this.onglet();
    else if (this.p.jointure === JOINTURE.bevel) { this.ajouter(this.o0[1]); this.ajouter(this.o1[0]); }
    else {
      if (ajouterDebut) this.ajouter(this.o0[1]);
      this.arcEntre(this.s1, this.o0[1], this.o1[0], o, this.distance);
      this.ajouter(this.o1[0]);
    }
  }
  virageInterieur() {
    const li = intersectionSegments(this.o0[0], this.o0[1], this.o1[0], this.o1[1]);
    if (li.type > 0) { this.ajouter(li.points[0]); return; }
    this.ajouter(this.o0[1]);
    if (dist(this.o0[1], this.o1[0]) >= this.distance * 1e-3) {
      const f = this.facteurFermeture, s1 = this.s1;
      if (f > 0) {
        this.ajouter([(f * this.o0[1][0] + s1[0]) / (f + 1), (f * this.o0[1][1] + s1[1]) / (f + 1)]);
        this.ajouter([(f * this.o1[0][0] + s1[0]) / (f + 1), (f * this.o1[0][1] + s1[1]) / (f + 1)]);
      } else this.ajouter(s1);
      this.ajouter(this.o1[0]);
    }
  }
  onglet() {
    const limite = this.p.limiteOnglet * this.distance;
    const ip = intersectionDroites(this.o0[0], this.o0[1], this.o1[0], this.o1[1]);
    if (ip && dist(ip, this.s1) <= limite) { this.ajouter(ip); return; }
    if (distancePointSegment(this.s1, this.o0[1], this.o1[0]) >= limite) {
      this.ajouter(this.o0[1]); this.ajouter(this.o1[0]); return;
    }
    // onglet tronqué (addLimitedMitreJoin)
    const c = this.s1;
    const a1 = Math.atan2(this.s0[1] - c[1], this.s0[0] - c[0]);
    let del = Math.atan2(this.s2[1] - c[1], this.s2[0] - c[0]) - a1;
    if (del <= -Math.PI) del += DEUX_PI; else if (del > Math.PI) del -= DEUX_PI;
    const bissExt = normaliser(normaliser(a1 + del / 2) + Math.PI);
    const proj = (p, d, dir) => { const [s, co] = sinCos(dir); return [p[0] + d * co, p[1] + d * s]; };
    const milieu = proj(c, limite, bissExt);
    const dirB = normaliser(bissExt + PI_2);
    const b0 = proj(milieu, this.distance, dirB), b1 = proj(milieu, this.distance, dirB + Math.PI);
    const i0 = intersectionDroites(this.o0[0], this.o0[1], b0, b1), i1 = intersectionDroites(this.o1[0], this.o1[1], b0, b1);
    if (i0 && i1) { this.ajouter(i0); this.ajouter(i1); return; }
    this.ajouter(this.o0[1]); this.ajouter(this.o1[0]);
  }
  extremite(p0, p1) {
    const [, l1] = this.decaler(p0, p1, GAUCHE);
    const [, r1] = this.decaler(p0, p1, DROITE);
    const angle = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    if (this.p.extremite === EXTREMITE.round) {
      this.ajouter(l1);
      this.arc(p1, angle + PI_2, angle - PI_2, -1, this.distance);
      this.ajouter(r1);
    } else if (this.p.extremite === EXTREMITE.flat) {
      this.ajouter(l1); this.ajouter(r1);
    } else {
      const [s, co] = sinCos(angle);
      const d = Math.abs(this.distance);
      this.ajouter([l1[0] + d * co, l1[1] + d * s]);
      this.ajouter([r1[0] + d * co, r1[1] + d * s]);
    }
  }
  cercle(p) {
    this.ajouter([p[0] + this.distance, p[1]]);
    this.arc(p, 0, DEUX_PI, -1, this.distance);
    this.fermer();
  }
  carre(p) {
    const d = this.distance;
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) this.ajouter([p[0] + sx * d, p[1] + sy * d]);
    this.fermer();
  }
}

// ── simplification préalable (BufferInputLineSimplifier) ───────────────────────────────
function simplifier(pts, tolSignee) {
  const tol = Math.abs(tolSignee);
  const sens = tolSignee < 0 ? -1 : 1;
  const supprime = new Array(pts.length).fill(false);
  const suivant = (i) => { let k = i + 1; while (k < pts.length && supprime[k]) k++; return k; };
  const peuProfond = (a, b, c) => distancePointSegment(b, a, c) < tol;
  const echantillon = (p0, p2, i0, i2) => {
    let pas = Math.trunc((i2 - i0) / 10);
    if (pas <= 0) pas = 1;
    for (let i = i0; i < i2; i += pas) if (!peuProfond(p0, p2, pts[i])) return false;
    return true;
  };
  let change;
  do {
    change = false;
    let i = 1, m = suivant(i), d = suivant(m);
    while (d < pts.length) {
      let suppr = false;
      const p0 = pts[i], p1 = pts[m], p2 = pts[d];
      if (orientation(p0, p1, p2) === sens && peuProfond(p0, p1, p2) && echantillon(p0, p1, i, d)) {
        supprime[m] = true; suppr = true; change = true;
      }
      i = suppr ? d : m;
      m = suivant(i); d = suivant(m);
    }
  } while (change);
  return sansDoublons(pts.filter((_, k) => !supprime[k]));
}

// ── courbes brutes (OffsetCurveBuilder + BufferCurveSetBuilder) ─────────────────────────
function courbeLigne(pts, d, p) {
  const g = new Generateur(p, Math.abs(d));
  if (pts.length <= 1) {
    if (p.extremite === EXTREMITE.round) g.cercle(pts[0]);
    else if (p.extremite === EXTREMITE.square) g.carre(pts[0]);
    return g.pts.length ? g.coordonnees() : null;
  }
  const tol = Math.abs(d) / 100;
  const s1 = simplifier(pts, tol), n1 = s1.length - 1;
  g.initCotes(s1[0], s1[1], GAUCHE);
  for (let i = 2; i <= n1; i++) g.suivant(s1[i], true);
  g.dernier();
  g.extremite(s1[n1 - 1], s1[n1]);
  const s2 = simplifier(pts, -tol), n2 = s2.length - 1;
  g.initCotes(s2[n2], s2[n2 - 1], GAUCHE);
  for (let i = n2 - 1; i > 0; i--) g.suivant(s2[i - 1], true);
  g.dernier();
  g.extremite(s2[1], s2[0]);
  return g.coordonnees();
}
function courbeAnneau(pts, cote, d, p) {
  if (pts.length <= 2) return courbeLigne(pts, d, p);
  if (d === 0) return pts.map((q) => [q[0], q[1]]);
  const g = new Generateur(p, d);
  const s = simplifier(pts, cote === DROITE ? -d / 100 : d / 100), n = s.length - 1;
  g.initCotes(s[n - 1], s[0], cote);
  for (let i = 1; i <= n; i++) g.suivant(s[i], i !== 1);
  g.fermer();
  return g.pts;
}
const distAuContour = (v, r) => {
  let m = Infinity;
  for (let i = 0; i < r.length - 1; i++) m = Math.min(m, distancePointSegment(v, r[i], r[i + 1]));
  return m;
};
function courbeInversee(anneau, d, courbe) {
  if (d === 0 || anneau.length <= 3 || anneau.length >= 9 || courbe.length > 4 * anneau.length) return false;
  const tol = 0.99 * Math.abs(d);
  for (let i = 0; i < courbe.length; i++) {
    const v = courbe[i], w = courbe[i < courbe.length - 1 ? i + 1 : 0];
    if (distAuContour(v, anneau) > tol) return false;
    if (distAuContour([(v[0] + w[0]) / 2, (v[1] + w[1]) / 2], anneau) > tol) return false;
  }
  return true;
}
function erode(anneau, trou, d) {
  if (anneau.length < 4) return true;
  if (anneau.length === 4) {
    const [p0, p1, p2] = anneau;
    const l0 = dist(p1, p2), l1 = dist(p0, p2), l2 = dist(p0, p1), c = l0 + l1 + l2;
    const centre = [(l0 * p0[0] + l1 * p1[0] + l2 * p2[0]) / c, (l0 * p0[1] + l1 * p1[1] + l2 * p2[1]) / c];
    return distancePointSegment(centre, p0, p1) < Math.abs(d);
  }
  if ((trou && d > 0) || (!trou && d < 0)) {
    const xs = anneau.map((q) => q[0]), ys = anneau.map((q) => q[1]);
    if (2 * Math.abs(d) > Math.min(Math.max(...ys) - Math.min(...ys), Math.max(...xs) - Math.min(...xs))) return true;
  }
  return false;
}

function courbes(g, d, p) {
  const out = [];
  const ajouter = (pts, interieurADroite) => { if (pts && pts.length >= 2) out.push({ pts, interieurADroite }); };
  const coteAnneau = (r, dd, cote, interieurADroiteSiHoraire) => {
    if (dd === 0 && r.length < 4) return;
    let iad = interieurADroiteSiHoraire;
    if (r.length >= 4 && aireSigneeAnneau(r) < 0) { iad = !iad; cote = cote === GAUCHE ? DROITE : GAUCHE; }
    const c = courbeAnneau(r, cote, dd, p);
    if (c && c.length && courbeInversee(r, dd, c)) return;
    ajouter(c, iad);
  };
  for (const poly of polygonesDe(g)) {
    const dd = Math.abs(d), cote = d < 0 ? DROITE : GAUCHE;
    if (d < 0 && erode(poly[0], false, d)) continue;
    const contour = sansDoublons(poly[0]);
    if (d <= 0 && contour.length < 3) continue;
    coteAnneau(contour, dd, cote, true);
    for (const trou of poly.slice(1)) {
      if (d > 0 && erode(trou, true, d)) continue;
      coteAnneau(sansDoublons(trou), dd, cote === GAUCHE ? DROITE : GAUCHE, false);
    }
  }
  if (d > 0) {
    for (const l of lignesDe(g)) {
      const pts = sansDoublons(l);
      if (pts.length >= 4 && memePoint(pts[0], pts[pts.length - 1])) {
        const trouCalcule = !erode(pts, true, d);
        const ccw = aireSigneeAnneau(pts) < 0;
        if (!ccw || trouCalcule) ajouter(courbeAnneau(pts, GAUCHE, d, p), true);
        if (ccw || trouCalcule) ajouter(courbeAnneau(pts, DROITE, d, p), false);
      } else ajouter(courbeLigne(pts, d, p), true);
    }
    for (const pt of pointsDe(g)) if (Number.isFinite(pt[0]) && Number.isFinite(pt[1])) ajouter(courbeLigne([pt], d, p), true);
  }
  return out;
}

// ── assemblage ──────────────────────────────────────────────────────────────────────────
function enroulement(p, r) {
  let w = 0;
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i], b = r[i + 1];
    if (a[1] <= p[1]) { if (b[1] > p[1] && orientation(a, b, p) > 0) w++; } else if (b[1] <= p[1] && orientation(a, b, p) < 0) w--;
  }
  return w;
}
const profondeur = (p, cs) => cs.reduce((s, c) => s + (c.interieurADroite ? -1 : 1) * enroulement(p, c.pts), 0);

function courbesSimples(cs) {
  const segs = [];
  cs.forEach((c, k) => {
    if (c.pts.length < 4 || !memePoint(c.pts[0], c.pts[c.pts.length - 1])) segs.push(null);
    for (let i = 0; i < c.pts.length - 1; i++) segs.push({ k, i, a: c.pts[i], b: c.pts[i + 1], n: c.pts.length - 1 });
  });
  if (segs.includes(null)) return false;
  const box = (s) => [Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])];
  const boites = segs.map(box);
  const ordre = segs.map((_, i) => i).sort((x, y) => boites[x][0] - boites[y][0]);
  for (let u = 0; u < ordre.length; u++) {
    const s = segs[ordre[u]], bs = boites[ordre[u]];
    for (let v = u + 1; v < ordre.length; v++) {
      const t = segs[ordre[v]], bt = boites[ordre[v]];
      if (bt[0] > bs[2]) break;
      if (bt[1] > bs[3] || bt[3] < bs[1]) continue;
      const li = intersectionSegments(s.a, s.b, t.a, t.b);
      if (li.type === 0) continue;
      if (li.type === 2 || s.k !== t.k) return false;
      const d = Math.abs(s.i - t.i);
      const adj = d === 1 || d === s.n - 1;
      if (!adj) return false;
      const commun = d === 1 ? (s.i < t.i ? s.b : t.b) : (s.i === 0 ? s.a : t.a);
      if (!memePoint(li.points[0], commun)) return false;
    }
  }
  return true;
}

function assemblerSimple(cs) {
  const anneaux = [];
  cs.forEach((c, k) => {
    const ccw = aireSigneeAnneau(c.pts) < 0;
    const contrib = (c.interieurADroite ? -1 : 1) * (ccw ? 1 : -1);
    let dIn = contrib;
    cs.forEach((o, j) => { if (j !== k) dIn += (o.interieurADroite ? -1 : 1) * enroulement(c.pts[0], o.pts); });
    const dOut = dIn - contrib;
    if (dIn > 0 === dOut > 0) return;
    const contour = dIn > 0;
    const pts = contour === ccw ? [...c.pts].reverse() : c.pts;
    anneaux.push({ pts, contour, droite: Math.max(...c.pts.map((q) => q[0])), depart: c.pts[0], trous: [] });
  });
  const tries = [...anneaux].sort((a, b) => a.depart[0] - b.depart[0] || a.depart[1] - b.depart[1]);
  triCpp(tries, (a, b) => a.droite > b.droite);
  const contours = tries.filter((a) => a.contour);
  const env = (r) => [Math.min(...r.map((q) => q[0])), Math.min(...r.map((q) => q[1])), Math.max(...r.map((q) => q[0])), Math.max(...r.map((q) => q[1]))];
  for (const t of tries.filter((a) => !a.contour)) {
    let min = null, minEnv = null;
    const et = env(t.pts);
    for (const c of contours) {
      const ec = env(c.pts);
      if (!(et[0] >= ec[0] && et[2] <= ec[2] && et[1] >= ec[1] && et[3] <= ec[3])) continue;
      if (enroulement(t.pts[0], c.pts) === 0) continue;
      if (!min || (ec[0] >= minEnv[0] && ec[2] <= minEnv[2] && ec[1] >= minEnv[1] && ec[3] <= minEnv[3])) { min = c; minEnv = ec; }
    }
    if (min) min.trous.push(t.pts);
  }
  return contours.map((c) => [c.pts, ...c.trous]);
}

function assemblerGeneral(cs) {
  const reseau = unionMultiple(cs.map((c) => ({ type: "LineString", coordinates: c.pts })));
  const faces = polygoniser(lignesDe(reseau)).filter((f) => profondeur(pointInterieur(f), cs) > 0);
  return polygonesDe(unionPolygones(faces));
}

/**
 * Tampon d'une géométrie GeoJSON (Shapely `buffer`). Options : quad (segments par quart de
 * cercle, 16 par défaut), jointure ("round" | "mitre" | "bevel"), extremite ("round" |
 * "flat" | "square"), limiteOnglet (5 par défaut).
 */
export function tampon(g, distance, options = {}) {
  const p = {
    quad: options.quad ?? 16,
    jointure: typeof options.jointure === "string" ? JOINTURE[options.jointure] : options.jointure ?? JOINTURE.round,
    extremite: typeof options.extremite === "string" ? EXTREMITE[options.extremite] : options.extremite ?? EXTREMITE.round,
    limiteOnglet: options.limiteOnglet ?? 5,
  };
  const cs = courbes(g, distance, p);
  const polys = !cs.length ? [] : courbesSimples(cs) ? assemblerSimple(cs) : assemblerGeneral(cs);
  if (!polys.length) return { type: "Polygon", coordinates: [] };
  return polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys };
}
