// Validation de polygones (module pur) : mêmes verdicts et mêmes messages que Shapely
// (`is_valid`, `explain_validity`) et que Profero Plan (`build_polygon`, règle R01).
//
// Reprise de GEOS IsValidOp (algorithme JTS, licence EDL-1.0) : contrôle des coordonnées,
// fermeture des anneaux, nombre de sommets distincts, intersections entre segments (noeuds
// par chaînes monotones indexées dans un arbre STR, dans le même ordre que GEOS pour que le
// point cité dans le message soit le même), trous hors du contour, trous imbriqués,
// polygones imbriqués (multipolygone) et intérieur déconnecté.

import { ArbreSTR } from "./index-spatial.mjs";
import { aire, polygonesDe, localiserDansAnneau, estAntihoraire, INTERIEUR, EXTERIEUR } from "./mesures.mjs";
import { intersectionSegments, orientation, memePoint, dansEnveloppe, GAUCHE } from "./robuste.mjs";

export const MESSAGES = {
  coordonnee: "Invalid Coordinate",
  nonFerme: "Ring is not closed",
  tropPeu: "Too few points in geometry component",
  autoIntersection: "Self-intersection",
  anneauAutoIntersection: "Ring Self-intersection",
  trouHors: "Hole lies outside shell",
  trousImbriques: "Holes are nested",
  contoursImbriques: "Nested shells",
  deconnecte: "Interior is disconnected",
};

// ── format des nombres du message (flux C++ en précision 15, équivalent de %.15g) ─────────
export function nombreG15(x) {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0" : "0";
  const [mant, e] = x.toExponential(14).split("e");
  const exp = Number(e);
  const sansZeros = (s) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
  if (exp < -4 || exp >= 15) {
    return `${sansZeros(mant)}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  return sansZeros(x.toFixed(14 - exp));
}

const erreur = (message, pt) => ({ valide: false, message, point: pt ? [pt[0], pt[1]] : null });

// ── géométrie élémentaire ──────────────────────────────────────────────────────────────
const quadrant = (o, p) => {
  const dx = p[0] - o[0], dy = p[1] - o[1];
  return dx >= 0 ? (dy >= 0 ? 0 : 3) : dy >= 0 ? 1 : 2;
};
function angleSuperieur(o, p, q) {
  const qp = quadrant(o, p), qq = quadrant(o, q);
  if (qp > qq) return true;
  if (qp < qq) return false;
  return orientation(o, q, p) === GAUCHE;
}
function comparerAngle(o, p, q) {
  const qp = quadrant(o, p), qq = quadrant(o, q);
  if (qp > qq) return 1;
  if (qp < qq) return -1;
  return orientation(o, q, p);
}
function comparerEntre(o, p, e0, e1) {
  const c0 = comparerAngle(o, p, e0);
  if (c0 === 0) return 0;
  const c1 = comparerAngle(o, p, e1);
  if (c1 === 0) return 0;
  return c0 > 0 && c1 < 0 ? 1 : -1;
}
function seCroisent(n, a0, a1, b0, b1) {
  let lo = a0, hi = a1;
  if (angleSuperieur(n, lo, hi)) { lo = a1; hi = a0; }
  const c0 = comparerEntre(n, b0, lo, hi);
  if (c0 === 0) return false;
  const c1 = comparerEntre(n, b1, lo, hi);
  if (c1 === 0) return false;
  return c0 !== c1;
}
function segmentInterieur(n, a0, a1, b) {
  let lo = a0, hi = a1, interieurEntre = true;
  if (angleSuperieur(n, lo, hi)) { lo = a1; hi = a0; interieurEntre = false; }
  const entre = angleSuperieur(n, b, lo) && !angleSuperieur(n, b, hi);
  return entre === interieurEntre;
}
const enveloppeAnneau = (r) => {
  const e = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of r) {
    e[0] = Math.min(e[0], p[0]); e[1] = Math.min(e[1], p[1]);
    e[2] = Math.max(e[2], p[0]); e[3] = Math.max(e[3], p[1]);
  }
  return e;
};
const couvre = (e, f) => f[0] >= e[0] && f[2] <= e[2] && f[1] >= e[1] && f[3] <= e[3];
const sansDoublons = (r) => r.filter((p, i) => i === 0 || !memePoint(p, r[i - 1]));

// ── anneau imbriqué (PolygonTopologyAnalyzer::isRingNested) ───────────────────────────
function anneauImbrique(test, cible) {
  const p0 = test[0];
  const loc = localiserDansAnneau(p0, cible);
  if (loc === EXTERIEUR) return false;
  if (loc === INTERIEUR) return true;
  let i = 1;
  while (memePoint(test[i], p0) && i < test.length - 1) i++;
  const p1 = test[i];
  let index = -1;
  for (let k = 0; k < cible.length - 1; k++) {
    const a = cible[k], b = cible[k + 1];
    if (dansEnveloppe(a, b, p0) && (memePoint(p0, a) || orientation(a, b, p0) === 0)) {
      index = memePoint(p0, b) ? k + 1 : k;
      break;
    }
  }
  if (index < 0) throw new Error("Segment vertex does not intersect ring");
  const n = cible.length;
  let ip = index;
  while (memePoint(cible[ip], p0)) ip = ip === 0 ? n - 2 : ip - 1;
  let iN = index + 1;
  while (memePoint(cible[iN], p0)) iN = iN >= n - 2 ? 0 : iN + 1;
  let prec = cible[ip], suiv = cible[iN];
  if (estAntihoraire(cible)) [prec, suiv] = [suiv, prec];
  return segmentInterieur(p0, prec, suiv, p1);
}

// ── intersections entre anneaux (PolygonTopologyAnalyzer + PolygonIntersectionAnalyzer) ──
function chainesMonotones(pts, chaine) {
  const out = [];
  let debut = 0, quad = -1;
  for (let i = 1; i < pts.length; i++) {
    if (memePoint(pts[i], pts[i - 1])) continue;
    const q = quadrant(pts[i - 1], pts[i]);
    if (quad < 0) quad = q;
    if (q !== quad) {
      out.push({ chaine, debut, fin: i - 1 });
      debut = i - 1;
      quad = q;
    }
  }
  if (pts.length) out.push({ chaine, debut, fin: pts.length - 1 });
  return out;
}

function analyserIntersections(polys) {
  const chaines = [];
  const anneaux = [];
  for (const poly of polys) {
    const coque = poly.length > 1 ? { id: -1, contacts: new Map(), racine: null } : null;
    if (coque) coque.coque = coque;
    poly.forEach((r, j) => {
      const anneau = j === 0 ? coque : { id: j - 1, coque, contacts: new Map(), racine: null };
      if (anneau) anneaux.push(anneau);
      chaines.push({ pts: sansDoublons(r), anneau });
    });
  }
  const etat = { code: null, point: null, doubleContact: null };
  const traiter = (s0, i0, s1, i1) => {
    if (s0 === s1 && i0 === i1) return;
    const p00 = s0.pts[i0], p01 = s0.pts[i0 + 1], p10 = s1.pts[i1], p11 = s1.pts[i1 + 1];
    const li = intersectionSegments(p00, p01, p10, p11);
    let code = null;
    if (li.type === 0) return;
    const ip = li.points[0];
    const meme = s0 === s1;
    const fini = () => { if (code) { etat.code = code; etat.point = ip; } };
    if (li.propre || li.type === 2) { code = MESSAGES.autoIntersection; return fini(); }
    if (meme) {
      const d = Math.abs(i0 - i1);
      if (d <= 1 || d >= s0.pts.length - 2) return;
      code = MESSAGES.anneauAutoIntersection;
      return fini();
    }
    if (memePoint(ip, p01) || memePoint(ip, p11)) return;
    const prec = (s, i) => s.pts[i === 0 ? s.pts.length - 2 : i - 1];
    const e00 = memePoint(ip, p00) ? prec(s0, i0) : p00;
    const e10 = memePoint(ip, p10) ? prec(s1, i1) : p10;
    if (seCroisent(ip, e00, p01, e10, p11)) { code = MESSAGES.autoIntersection; return fini(); }
    if (ajouterContact(s0.anneau, s1.anneau, ip)) etat.doubleContact = ip;
  };
  const mcs = [];
  chaines.forEach((c) => mcs.push(...chainesMonotones(c.pts, c)));
  const boite = (m) => {
    const a = m.chaine.pts[m.debut], b = m.chaine.pts[m.fin];
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };
  const seRecouvrent = (pa, pb, qa, qb) =>
    !(Math.min(qa[0], qb[0]) > Math.max(pa[0], pb[0]) || Math.max(qa[0], qb[0]) < Math.min(pa[0], pb[0]) ||
      Math.min(qa[1], qb[1]) > Math.max(pa[1], pb[1]) || Math.max(qa[1], qb[1]) < Math.min(pa[1], pb[1]));
  const recouvrements = (m0, d0, f0, m1, d1, f1) => {
    const a = m0.chaine.pts, b = m1.chaine.pts;
    if (f0 - d0 === 1 && f1 - d1 === 1) return traiter(m0.chaine, d0, m1.chaine, d1);
    if (!seRecouvrent(a[d0], a[f0], b[d1], b[f1])) return;
    const x0 = Math.floor((d0 + f0) / 2), x1 = Math.floor((d1 + f1) / 2);
    if (d0 < x0) {
      if (d1 < x1) recouvrements(m0, d0, x0, m1, d1, x1);
      if (x1 < f1) recouvrements(m0, d0, x0, m1, x1, f1);
    }
    if (x0 < f0) {
      if (d1 < x1) recouvrements(m0, x0, f0, m1, d1, x1);
      if (x1 < f1) recouvrements(m0, x0, f0, m1, x1, f1);
    }
  };
  const arbre = new ArbreSTR(mcs.map(boite));
  arbre.paires((i, j) => {
    recouvrements(mcs[i], mcs[i].debut, mcs[i].fin, mcs[j], mcs[j].debut, mcs[j].fin);
    return !(etat.code || etat.doubleContact);
  });
  return { ...etat, anneaux };
}

// PolygonRing::addTouch : renvoie true si deux anneaux se touchent en deux points distincts.
function ajouterContact(a, b, pt) {
  if (!a || !b || a.coque !== b.coque) return false;
  const seul = (x, y) => !x.contacts.has(y.id) || memePoint(x.contacts.get(y.id).pt, pt);
  if (!seul(a, b) || !seul(b, a)) return true;
  if (!a.contacts.has(b.id)) a.contacts.set(b.id, { anneau: b, pt });
  if (!b.contacts.has(a.id)) b.contacts.set(a.id, { anneau: a, pt });
  return false;
}
const contactsTries = (r) => [...r.contacts.keys()].sort((x, y) => x - y).map((k) => r.contacts.get(k));

// PolygonRing::findHoleCycleLocation : un cycle de contacts entre anneaux déconnecte l'intérieur.
function cycleDeTrous(anneaux) {
  for (const racine of anneaux) {
    if (racine.racine) continue;
    racine.racine = racine;
    if (!racine.contacts.size) continue;
    const pile = [];
    for (const t of contactsTries(racine)) { t.anneau.racine = racine; pile.push(t); }
    while (pile.length) {
      const courant = pile.pop();
      for (const t of contactsTries(courant.anneau)) {
        if (memePoint(courant.pt, t.pt)) continue;
        if (t.anneau.racine === racine) return t.pt;
        t.anneau.racine = racine;
        pile.push(t);
      }
    }
  }
  return null;
}

function polygonesImbriques(polys) {
  const envs = polys.map((p) => enveloppeAnneau(p[0]));
  const arbre = new ArbreSTR(envs);
  for (let i = 0; i < polys.length; i++) {
    const coque = polys[i][0];
    for (const j of arbre.requete(envs[i])) {
      if (i === j || !couvre(envs[j], envs[i])) continue;
      const loc = (p) => {
        const l = localiserDansAnneau(p, polys[j][0]);
        if (l !== INTERIEUR) return l;
        for (const h of polys[j].slice(1)) {
          const lh = localiserDansAnneau(p, h);
          if (lh !== EXTERIEUR) return lh === INTERIEUR ? EXTERIEUR : lh;
        }
        return INTERIEUR;
      };
      const l0 = loc(coque[0]);
      if (l0 === EXTERIEUR) continue;
      if (l0 === INTERIEUR) return coque[0];
      const l1 = loc(coque[1]);
      if (l1 === EXTERIEUR) continue;
      if (l1 === INTERIEUR) return coque[1];
      if (!anneauImbrique(coque, polys[j][0])) continue;
      const dansTrou = polys[j].slice(1).some((h) => couvre(enveloppeAnneau(h), enveloppeAnneau(coque)) && anneauImbrique(coque, h));
      if (!dansTrou) return coque[0];
    }
  }
  return null;
}

/**
 * Validité d'une géométrie surfacique (Polygon / MultiPolygon GeoJSON), comme GEOS IsValidOp.
 * Renvoie { valide: true } ou { valide: false, message, point }.
 */
export function validerSurface(g) {
  const polys = polygonesDe(g).filter((p) => p.length && p[0].length);
  for (const poly of polys) {
    for (const r of poly) if (r.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return erreur(MESSAGES.coordonnee, r.find((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1])));
    for (const r of poly) if (r.length && !memePoint(r[0], r[r.length - 1])) return erreur(MESSAGES.nonFerme, r[0]);
    for (const r of poly) if (r.length && sansDoublons(r).length < 4) return erreur(MESSAGES.tropPeu, r[0]);
  }
  if (!polys.length) return { valide: true };
  const analyse = analyserIntersections(polys);
  if (analyse.code) return erreur(analyse.code, analyse.point);
  for (const poly of polys) {
    for (const trou of poly.slice(1)) {
      if (!couvre(enveloppeAnneau(poly[0]), enveloppeAnneau(trou)) || !anneauImbrique(trou, poly[0])) return erreur(MESSAGES.trouHors, trou[0]);
    }
  }
  for (const poly of polys) {
    const trous = poly.slice(1);
    if (!trous.length) continue;
    const envs = trous.map(enveloppeAnneau);
    const arbre = new ArbreSTR(envs);
    for (let i = 0; i < trous.length; i++) {
      for (const j of arbre.requete(envs[i])) {
        if (i !== j && couvre(envs[j], envs[i]) && anneauImbrique(trous[i], trous[j])) return erreur(MESSAGES.trousImbriques, trous[i][0]);
      }
    }
  }
  if (polys.length > 1) {
    const pt = polygonesImbriques(polys);
    if (pt) return erreur(MESSAGES.contoursImbriques, pt);
  }
  const deconnexion = analyse.doubleContact || cycleDeTrous(analyse.anneaux);
  if (deconnexion) return erreur(MESSAGES.deconnecte, deconnexion);
  return { valide: true };
}

/** Équivalent de Shapely `is_valid` pour une surface. */
export const estValide = (g) => validerSurface(g).valide;

/** Équivalent de Shapely `explain_validity` : « Valid Geometry » ou « message[x y] ». */
export function expliquerValidite(g) {
  const v = validerSurface(g);
  if (v.valide) return "Valid Geometry";
  return `${v.message}[${v.point ? `${nombreG15(v.point[0])} ${nombreG15(v.point[1])}` : "0 0"}]`;
}

/**
 * Construction validée d'un polygone (Profero Plan `build_polygon`, règle R01, bloquante).
 * `exterieur` et `trous` : listes de points [x, y] en mètres, anneaux fermés.
 * Renvoie { ok: true, polygone, surface_m2 } ou { ok: false, code, message, champ }.
 */
export function construirePolygone(exterieur, trous = []) {
  const anneaux = [["exterior", exterieur], ...(trous || []).map((h, i) => [`holes[${i}]`, h])];
  for (const [champ, r] of anneaux) {
    if (r.length < 4 || r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) {
      return { ok: false, code: "R01_OPEN_CONTOUR", message: "Contour ouvert ou trop court : il doit être fermé.", champ };
    }
  }
  const polygone = { type: "Polygon", coordinates: [exterieur, ...(trous || [])].map((r) => r.map((p) => [Number(p[0]), Number(p[1])])) };
  const v = expliquerValidite(polygone);
  if (v !== "Valid Geometry") return { ok: false, code: "R01_INVALID_POLYGON", message: `Polygone invalide : ${v}`, champ: "exterior" };
  const surface = aire(polygone);
  if (!(surface > 0)) return { ok: false, code: "R01_ZERO_AREA", message: "Surface nulle.", champ: "exterior" };
  return { ok: true, polygone, surface_m2: surface };
}
