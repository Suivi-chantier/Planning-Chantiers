// Prédicats spatiaux (module pur) : intersecte, contient, couvre, est dans, touche, chevauche,
// croise, et contenance avec tolérance, avec le même sens que Shapely.
//
// Les cas surfaciques s'appuient sur la superposition exacte (superposition.mjs) : A contient
// la surface B si B privée de A est vide, etc. La contenance avec tolérance reproduit
// l'idiome de Profero Plan `A.buffer(1e-6).contains(B)` (geometry_epsilon_m) en calculant
// réellement le tampon arrondi de A (tampon.mjs), comme Shapely.

import { polygonesDe, lignesDe, pointsDe, localiserPoint, estVide, INTERIEUR, BORD, EXTERIEUR } from "./mesures.mjs";
import { intersectionSegments } from "./robuste.mjs";
import { intersection, difference } from "./superposition.mjs";
import { tampon } from "./tampon.mjs";

export const EPSILON_GEOMETRIE_M = 1e-6;

const dimension = (g) => (polygonesDe(g).length ? 2 : lignesDe(g).length ? 1 : pointsDe(g).length ? 0 : -1);
const aDesSurfaces = (g) => polygonesDe(g).length > 0;
const segments = (g) => {
  const out = [];
  for (const l of [...lignesDe(g), ...polygonesDe(g).flat()]) for (let i = 0; i < l.length - 1; i++) out.push([l[i], l[i + 1]]);
  return out;
};
const milieu = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// localisation des morceaux d'une ligne par rapport à une surface : milieux des segments de
// la ligne découpée sur le contour de la surface
function localiserMorceaux(ligne, surface) {
  const locs = new Set();
  const decoupee = [...lignesDe(intersection(ligne, surface)), ...lignesDe(difference(ligne, surface))];
  for (const l of decoupee) for (let i = 0; i < l.length - 1; i++) locs.add(localiserPoint(milieu(l[i], l[i + 1]), surface));
  return locs;
}

/** Les deux géométries ont-elles au moins un point commun ? */
export function intersecte(a, b) {
  if (estVide(a) || estVide(b)) return false;
  const sa = segments(a), sb = segments(b);
  for (const [p, q] of sa) for (const [r, s] of sb) if (intersectionSegments(p, q, r, s).type > 0) return true;
  const premiers = (g) => [...pointsDe(g), ...lignesDe(g).map((l) => l[0]), ...polygonesDe(g).map((p) => p[0][0])];
  if (aDesSurfaces(b) && premiers(a).some((p) => localiserPoint(p, b) !== EXTERIEUR)) return true;
  if (aDesSurfaces(a) && premiers(b).some((p) => localiserPoint(p, a) !== EXTERIEUR)) return true;
  const pa = pointsDe(a), pb = pointsDe(b);
  if (pa.some((p) => pb.some((q) => p[0] === q[0] && p[1] === q[1]))) return true;
  const surSegment = (p, segs) => segs.some(([r, s]) => intersectionSegments(p, p, r, s).type > 0);
  return pa.some((p) => surSegment(p, sb)) || pb.some((p) => surSegment(p, sa));
}

/** a couvre b : aucun point de b hors de a (a surfacique). */
export function couvre(a, b) {
  if (estVide(a) || estVide(b) || !aDesSurfaces(a)) return false;
  if (pointsDe(b).some((p) => localiserPoint(p, a) === EXTERIEUR)) return false;
  if (lignesDe(b).length && lignesDe(difference({ type: "MultiLineString", coordinates: lignesDe(b) }, a)).length) return false;
  if (aDesSurfaces(b) && polygonesDe(difference({ type: "MultiPolygon", coordinates: polygonesDe(b) }, a)).length) return false;
  return true;
}

/** a contient b : b couvert par a et au moins un point de b à l'intérieur de a. */
export function contient(a, b) {
  if (!couvre(a, b)) return false;
  if (aDesSurfaces(b)) return true;
  if (pointsDe(b).some((p) => localiserPoint(p, a) === INTERIEUR)) return true;
  const lignes = lignesDe(b);
  return lignes.length > 0 && localiserMorceaux({ type: "MultiLineString", coordinates: lignes }, a).has(INTERIEUR);
}

export const estDans = (a, b) => contient(b, a);
export const estCouvertPar = (a, b) => couvre(b, a);

/** a et b se touchent sans que leurs intérieurs se rencontrent. */
export function touche(a, b) {
  if (!intersecte(a, b)) return false;
  const da = dimension(a), db = dimension(b);
  if (da === 2 && db === 2) return polygonesDe(intersection(a, b)).length === 0;
  if (da === 2 || db === 2) {
    const [s, x] = da === 2 ? [a, b] : [b, a];
    if (pointsDe(x).some((p) => localiserPoint(p, s) === INTERIEUR)) return false;
    if (lignesDe(x).length && localiserMorceaux({ type: "MultiLineString", coordinates: lignesDe(x) }, s).has(INTERIEUR)) return false;
    return true;
  }
<<<<<<< HEAD
  throw new Error("touche : cas sans surface non pris en charge");
=======
  return toucheSansSurface(a, b);
}

// Bord des composantes linéaires (règle « mod 2 » de GEOS) : extrémités présentes un nombre
// impair de fois ; une ligne fermée n'a pas de bord.
function bordLineaire(g) {
  const n = new Map();
  for (const l of lignesDe(g)) {
    if (l.length < 2) continue;
    for (const p of [l[0], l[l.length - 1]]) {
      const k = `${p[0]},${p[1]}`;
      n.set(k, (n.get(k) || 0) + 1);
    }
  }
  return new Set([...n].filter(([, c]) => c % 2 === 1).map(([k]) => k));
}

// `touches` entre points et lignes (Profero Plan, règles des zones : contrainte ponctuelle ou
// linéaire contre une action linéaire) : aucun point commun intérieur aux deux géométries.
function toucheSansSurface(a, b) {
  const cle = (p) => `${p[0]},${p[1]}`;
  const da = dimension(a), db = dimension(b);
  if (da === 0 && db === 0) return false; // des points communs sont intérieurs aux deux
  if (da === 0 || db === 0) {
    const [pts, l] = da === 0 ? [pointsDe(a), b] : [pointsDe(b), a];
    const bord = bordLineaire(l);
    const segs = segments(l);
    return pts.every((p) => bord.has(cle(p)) || !segs.some(([r, s]) => intersectionSegments(p, p, r, s).type > 0));
  }
  const bordA = bordLineaire(a), bordB = bordLineaire(b);
  for (const [p, q] of segments(a)) {
    for (const [r, s] of segments(b)) {
      const x = intersectionSegments(p, q, r, s);
      if (x.type === 2) return false; // recouvrement : intérieurs communs
      if (x.type === 1 && !bordA.has(cle(x.points[0])) && !bordB.has(cle(x.points[0]))) return false;
    }
  }
  return true;
>>>>>>> origin/main
}

/** Deux surfaces dont l'intersection est une surface, sans que l'une contienne l'autre. */
export function chevauche(a, b) {
  if (dimension(a) !== 2 || dimension(b) !== 2) throw new Error("chevauche : surfaces attendues");
  return polygonesDe(intersection(a, b)).length > 0 && polygonesDe(difference(a, b)).length > 0 && polygonesDe(difference(b, a)).length > 0;
}

/** Une ligne qui traverse une surface (une partie dedans, une partie dehors). */
export function croise(a, b) {
  const [l, s] = dimension(a) === 1 ? [a, b] : [b, a];
  if (dimension(l) !== 1 || dimension(s) !== 2) throw new Error("croise : une ligne et une surface attendues");
  const locs = localiserMorceaux(l, s);
  return locs.has(INTERIEUR) && locs.has(EXTERIEUR);
}

/**
 * Contenance avec tolérance : `a.buffer(eps).contains(b)` de Profero Plan
 * (eps = geometry_epsilon_m = 1e-6 m par défaut).
 */
export function contientAvecTolerance(a, b, eps = EPSILON_GEOMETRIE_M) {
  return contient(tampon(a, eps), b);
}

export { INTERIEUR, BORD, EXTERIEUR };
