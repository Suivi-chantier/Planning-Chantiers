// Opérations booléennes : union, intersection, différence, différence symétrique (module pur).
//
// Reprise de GEOS OverlayNG (moteur de Shapely 2 pour `union`, `intersection`, `difference`…) :
// graphe de demi-arêtes, étiquetage intérieur / extérieur de chaque côté, choix des arêtes du
// résultat, puis construction des anneaux (MaximalEdgeRing → OverlayEdgeRing). Les polygones
// produits ont donc la même forme ET le même ordre de sommets que ceux de Profero Plan
// (contour extérieur en sens horaire, trous en sens antihoraire, même premier sommet).
// Limite connue : GEOS se replie sur un « snapping » quand le calcul flottant échoue ; ce repli
// n'est pas repris (jamais rencontré sur les plans de test) — une erreur est alors levée.

import { orientation, memePoint } from "./robuste.mjs";
import { construireAretes, enveloppeDecoupe } from "./noeuds.mjs";
import {
  polygonesDe, lignesDe, pointsDe, enveloppe, estAntihoraire, localiserPoint, localiserDansAnneau,
  EXTERIEUR, INTERIEUR, BORD,
} from "./mesures.mjs";

const INT = 0, EXT = 2, INCONNU = -1;

// ── demi-arêtes (HalfEdge / OverlayEdge) ───────────────────────────────────────────────
class DemiArete {
  constructor(pts, etiquette, avant) {
    this.pts = pts;
    this.etiquette = etiquette;
    this.avant = avant;
    this.orig = avant ? pts[0] : pts[pts.length - 1];
    this.dir = avant ? pts[1] : pts[pts.length - 2];
    this.sym = null;
    this.next = null;
    this.resultatSurface = false;
    this.resultatLigne = false;
    this.suivMax = null;
    this.suiv = null;
    this.anneauMax = null;
    this.anneau = null;
    this.visite = false;
  }
  get dest() { return this.sym.orig; }
  oNext() { return this.sym.next; }
  quadrant() {
    const dx = this.dir[0] - this.orig[0], dy = this.dir[1] - this.orig[1];
    return dx >= 0 ? (dy >= 0 ? 0 : 3) : dy >= 0 ? 1 : 2;
  }
  comparer(e) {
    const dx = this.dir[0] - this.orig[0], dy = this.dir[1] - this.orig[1];
    const dx2 = e.dir[0] - e.orig[0], dy2 = e.dir[1] - e.orig[1];
    if (dx === dx2 && dy === dy2) return 0;
    const q1 = this.quadrant(), q2 = e.quadrant();
    if (q1 > q2) return 1;
    if (q1 < q2) return -1;
    return orientation(e.orig, e.dir, this.dir);
  }
  insererApres(e) {
    const save = this.oNext();
    this.sym.next = e;
    e.sym.next = save;
  }
  inserer(eAj) {
    if (this.oNext() === this) {
      this.insererApres(eAj);
      return;
    }
    let ePrec = this;
    do {
      const eSuiv = ePrec.oNext();
      if (eSuiv.comparer(ePrec) > 0 && eAj.comparer(ePrec) >= 0 && eAj.comparer(eSuiv) <= 0) break;
      if (eSuiv.comparer(ePrec) <= 0 && (eAj.comparer(eSuiv) <= 0 || eAj.comparer(ePrec) >= 0)) break;
      ePrec = eSuiv;
      if (ePrec === this) throw new Error("Insertion impossible dans l'étoile du nœud");
    } while (true);
    ePrec.insererApres(eAj);
  }
  /** Localisation (côté droit) pour la géométrie i : bord ou ligne. */
  droite(i) {
    const l = this.etiquette[i];
    if (l.dim === "bord") return this.avant ? l.droite : l.gauche;
    return l.ligne;
  }
  ajouterCoordonnees(liste) {
    const premier = liste.length > 0; // (nom repris de JTS : vrai si la liste n'est PAS vide)
    const ajout = (p) => { if (!liste.length || !memePoint(liste[liste.length - 1], p)) liste.push(p); };
    const n = this.pts.length;
    if (this.avant) for (let i = premier ? 0 : 1; i < n; i++) ajout(this.pts[i]);
    else for (let i = premier ? n - 1 : n - 2; i >= 0; i--) ajout(this.pts[i]);
  }
}

// ── étiquettes ──────────────────────────────────────────────────────────────────────────
function etiquetteDepuis(a) {
  return a.etiquette.map((l) => {
    if (l.dim === -1) return { dim: "aucune", ligne: INCONNU, trou: l.trou };
<<<<<<< HEAD
    if (l.dim === 1) return { dim: "ligne", ligne: INT, trou: false };
=======
    // ligne : localisation « ligne » inconnue (GEOS OverlayLabel::initLine), donc jamais intérieure
    // pour le choix des arêtes surfaciques ; une ligne posée sur un bord ne crée pas de surface
    if (l.dim === 1) return { dim: "ligne", ligne: INCONNU, trou: false };
>>>>>>> origin/main
    if (l.delta === 0) return { dim: "effondree", ligne: INCONNU, trou: l.trou };
    const s = Math.sign(l.delta);
    return { dim: "bord", gauche: s > 0 ? EXT : INT, droite: s > 0 ? INT : EXT, ligne: INT, trou: l.trou };
  });
}

/** Point intérieur à une arête (milieu du premier segment non nul), pour la localiser. */
function pointDArete(pts) {
  return [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
}

function localiserDans(entree, p) {
  if (!entree.polys.length) return EXT;
  const l = localiserPoint(p, { type: "MultiPolygon", coordinates: entree.polys });
  return l === EXTERIEUR ? EXT : INT;
}

function resultatOp(op, l0, l1) {
  const a = l0 === INT, b = l1 === INT;
  switch (op) {
    case "intersection": return a && b;
    case "union": return a || b;
    case "difference": return a && !b;
    default: return a !== b;
  }
}

// ── graphe ─────────────────────────────────────────────────────────────────────────────
function construireGraphe(aretes, entrees) {
  const demi = [];
  const noeuds = new Map();
  const inserer = (e) => {
    demi.push(e);
    const k = `${e.orig[0]},${e.orig[1]}`;
    const n = noeuds.get(k);
    if (n) n.inserer(e);
    else noeuds.set(k, e);
  };
  for (const a of aretes) {
    const et = etiquetteDepuis(a);
    // localisation des arêtes qui ne bordent pas une géométrie (au lieu de la propagation de GEOS)
    et.forEach((l, i) => {
      if (l.dim === "aucune") l.ligne = localiserDans(entrees[i], pointDArete(a.pts));
      else if (l.dim === "effondree") l.ligne = l.trou ? INT : EXT;
    });
    const e0 = new DemiArete(a.pts, et, true), e1 = new DemiArete(a.pts, et, false);
    e0.sym = e1; e1.sym = e0; e0.next = e1; e1.next = e0;
    inserer(e0);
    inserer(e1);
  }
  return { demi, noeuds };
}

function marquerResultat(graphe, op) {
  for (const e of graphe.demi) {
    const et = e.etiquette;
    if (!(et[0].dim === "bord" || et[1].dim === "bord")) continue;
    if (resultatOp(op, e.droite(0), e.droite(1))) e.resultatSurface = true;
  }
  for (const e of graphe.demi) {
    if (e.resultatSurface && e.sym.resultatSurface) {
      e.resultatSurface = false;
      e.sym.resultatSurface = false;
    }
  }
}

// ── anneaux (MaximalEdgeRing, OverlayEdgeRing, PolygonBuilder) ─────────────────────────
function lierAuNoeudMax(nodeEdge) {
  const fin = nodeEdge.oNext();
  let cur = fin, etat = 1, entrant = null;
  do {
    if (entrant !== null && entrant.suivMax !== null) return;
    if (etat === 1) {
      const ci = cur.sym;
      if (ci.resultatSurface) { entrant = ci; etat = 2; }
    } else if (cur.resultatSurface) {
      entrant.suivMax = cur;
      etat = 1;
    }
    cur = cur.oNext();
  } while (cur !== fin);
  if (etat === 2) throw new Error("Superposition : aucune arête sortante au nœud");
}

class AnneauMax {
  constructor(e) {
    this.debut = e;
    let a = e;
    do {
      if (a === null || a.suivMax === null) throw new Error("Superposition : anneau ouvert");
      if (a.anneauMax === this) throw new Error("Superposition : arête parcourue deux fois");
      a.anneauMax = this;
      a = a.suivMax;
    } while (a !== e);
  }
  lierMinimaux() {
    let e = this.debut;
    do {
      const fin = e;
      let sortant = fin;
      let cur = fin.oNext();
      let fini = false;
      do {
        if (cur.sym.anneauMax === this && cur.sym.suiv !== null) { fini = true; break; }
        if (sortant === null) sortant = cur.anneauMax === this ? cur : null;
        else if (cur.sym.anneauMax === this) { cur.sym.suiv = sortant; sortant = null; }
        cur = cur.oNext();
      } while (cur !== fin);
      if (!fini && sortant !== null) throw new Error("Superposition : arête non appariée");
      e = e.suivMax;
    } while (e !== this.debut);
  }
  anneauxMinimaux() {
    this.lierMinimaux();
    const out = [];
    let e = this.debut;
    do {
      if (e.anneau === null) out.push(new AnneauMin(e));
      e = e.suivMax;
    } while (e !== this.debut);
    return out;
  }
}

class AnneauMin {
  constructor(debut) {
    const pts = [];
    let e = debut;
    do {
      if (e.anneau === this) throw new Error("Superposition : anneau minimal incohérent");
      e.ajouterCoordonnees(pts);
      e.anneau = this;
      if (e.suiv === null) throw new Error("Superposition : arête manquante dans un anneau");
      e = e.suiv;
    } while (e !== debut);
    if (!memePoint(pts[0], pts[pts.length - 1])) pts.push(pts[0]);
    this.pts = pts;
    this.trou = estAntihoraire(pts);
    this.env = enveloppe(pts);
    this.coquille = null;
    this.trous = [];
  }
  contenant(liste) {
    let min = null, minEnv = null;
    const env = this.env;
    for (const t of liste) {
      const te = t.env;
      if (te[0] === env[0] && te[1] === env[1] && te[2] === env[2] && te[3] === env[3]) continue;
      if (!(te[0] <= env[0] && te[2] >= env[2] && te[1] <= env[1] && te[3] >= env[3])) continue;
      const cles = new Set(t.pts.map((p) => `${p[0]},${p[1]}`));
      const test = this.pts.find((p) => !cles.has(`${p[0]},${p[1]}`)) ?? null;
      const dedans = test !== null && localiserDansAnneau(test, t.pts) !== EXTERIEUR;
      if (dedans && (min === null || (minEnv[0] <= te[0] && minEnv[2] >= te[2] && minEnv[1] <= te[1] && minEnv[3] >= te[3]))) {
        min = t;
        minEnv = te;
      }
    }
    return min;
  }
}

function construirePolygones(resultat) {
  for (const e of resultat) lierAuNoeudMax(e);
  const maxi = [];
  for (const e of resultat) {
    const et = e.etiquette;
    if (e.resultatSurface && (et[0].dim === "bord" || et[1].dim === "bord") && e.anneauMax === null) maxi.push(new AnneauMax(e));
  }
  const coquilles = [], libres = [];
  for (const m of maxi) {
    const mins = m.anneauxMinimaux();
    const c = mins.filter((r) => !r.trou);
    if (c.length > 1) throw new Error("Superposition : deux contours dans un même anneau maximal");
    if (c.length === 1) {
      for (const r of mins) if (r.trou) { r.coquille = c[0]; c[0].trous.push(r); }
      coquilles.push(c[0]);
    } else libres.push(...mins);
  }
  for (const t of libres) {
    if (t.coquille !== null) continue;
    const c = t.contenant(coquilles);
    if (c === null) throw new Error("Superposition : trou sans contour");
    t.coquille = c;
    c.trous.push(t);
  }
  return coquilles.map((c) => [c.pts, ...c.trous.map((t) => t.pts)]);
}

// ── lignes et points d'une intersection (résultat « mixte » de GEOS, mode non strict) ────
function estLigneResultat(e, op, aSurface, iSurface) {
  const [a, b] = e.etiquette;
  const NP = (l) => l.dim === "aucune", BD = (l) => l.dim === "bord";
  const CO = (l) => l.dim === "effondree", LI = (l) => l.dim === "ligne";
  if ((BD(a) && NP(b)) || (BD(b) && NP(a))) return false;
  if ((CO(a) && a.ligne === INT) || (CO(b) && b.ligne === INT)) return false;
  if (op !== "intersection") {
    if ((CO(a) && NP(b) && b.ligne === INT) || (CO(b) && NP(a) && a.ligne === INT)) return false;
    if (aSurface && iSurface >= 0 && e.etiquette[iSurface].ligne === INT) return false;
  }
  if (op === "intersection" && BD(a) && BD(b) && a.droite !== b.droite) return true;
  const eff = (l) => (CO(l) || LI(l) ? INT : l.ligne);
  return resultatOp(op, eff(a), eff(b));
}

function lignesResultat(graphe, op, aSurface, iSurface) {
  for (const e of graphe.demi) {
    if (e.resultatSurface || e.resultatLigne || e.sym.resultatSurface || e.sym.resultatLigne) continue;
    if (estLigneResultat(e, op, aSurface, iSurface)) e.resultatLigne = e.sym.resultatLigne = true;
  }
  const lignes = [];
  for (const e of graphe.demi) {
    if (!e.resultatLigne || e.visite) continue;
    const pts = [e.orig];
    e.ajouterCoordonnees(pts);
    if (!e.avant) pts.reverse();
    lignes.push(pts);
    e.visite = e.sym.visite = true;
  }
  return lignes;
}

function pointsResultat(graphe) {
  const pts = [];
  const noeuds = [...graphe.noeuds.values()].sort((u, v) => u.orig[0] - v.orig[0] || u.orig[1] - v.orig[1]);
  for (const n of noeuds) {
    let e = n, a = false, b = false, dedans = false;
    do {
      if (e.resultatSurface || e.resultatLigne) { dedans = true; break; }
      const [la, lb] = e.etiquette;
      a ||= la.dim === "bord" || la.dim === "ligne";
      b ||= lb.dim === "bord" || lb.dim === "ligne";
      e = e.oNext();
    } while (e !== n);
    if (!dedans && a && b) pts.push([n.orig[0], n.orig[1]]);
  }
  return pts;
}

// ── assemblage ─────────────────────────────────────────────────────────────────────────
export function assembler(polys, lignes = [], points = [], dimVide = 2) {
  const parts = [
    ...polys.map((p) => ({ type: "Polygon", coordinates: p })),
    ...lignes.map((l) => ({ type: "LineString", coordinates: l })),
    ...points.map((p) => ({ type: "Point", coordinates: p })),
  ];
  if (!parts.length) return vide(dimVide);
  if (parts.length === 1) return parts[0];
  const types = new Set(parts.map((p) => p.type));
  if (types.size === 1) {
    const t = parts[0].type;
    return { type: `Multi${t}`, coordinates: parts.map((p) => p.coordinates) };
  }
  return { type: "GeometryCollection", geometries: parts };
}
export function vide(dim) {
  if (dim === 0) return { type: "Point", coordinates: [] };
  if (dim === 1) return { type: "LineString", coordinates: [] };
  return { type: "Polygon", coordinates: [] };
}

function dimension(g) {
  if (polygonesDe(g).length || ["Polygon", "MultiPolygon"].includes(g.type)) return 2;
  if (lignesDe(g).length || ["LineString", "MultiLineString", "LinearRing"].includes(g.type)) return 1;
  return 0;
}
const versEntree = (g) => ({ polys: polygonesDe(g), lignes: lignesDe(g), points: pointsDe(g) });
const estVideG = (e) => !e.polys.length && !e.lignes.length && !e.points.length;

/**
 * Superposition générique (GEOS HeuristicOverlay puis OverlayNG).
 * op : "union" | "intersection" | "difference" | "symdifference".
 */
export function superposer(a, b, op, { direct = false, repli = false } = {}) {
  const A = versEntree(a), B = versEntree(b);
  const dA = dimension(a), dB = dimension(b);
  const dimVide = op === "intersection" ? Math.min(dA, dB) : op === "difference" ? dA : Math.max(dA, dB);
  // raccourcis de GEOS (HeuristicOverlay, OverlayUtil::isEmptyResult)
  const videA = estVideG(A), videB = estVideG(B);
  const envA = videA ? null : enveloppe(a), envB = videB ? null : enveloppe(b);
  const disjoints = !envA || !envB
    || envB[0] > envA[2] || envB[2] < envA[0] || envB[1] > envA[3] || envB[3] < envA[1];
  // (CascadedPolygonUnion appelle OverlayNG directement, sans ce regroupement : option `direct`)
  if (!direct && (op === "union" || op === "symdifference") && disjoints && !videA && !videB) return combiner(a, b);
  if (op === "intersection" && disjoints) return vide(dimVide);
  if (op === "difference" && videA) return vide(dimVide);
  if ((op === "union" || op === "symdifference") && videA && videB) return vide(dimVide);
  if (A.points.length || B.points.length) throw new Error("Superposition avec des points : non prise en charge");
  try {
    return calculer(a, b, A, B, envA, envB, op, dA, dB, dimVide);
  } catch (e) {
    // Repli (à la manière d'OverlayNGRobust de GEOS, qui passe alors à l'arrondi sur grille) :
    // nouvel essai avec les coordonnées arrondies au nanomètre. Résultat topologiquement sûr,
    // mais sommets éventuellement décalés de 1e-9 m par rapport à Shapely.
    if (repli || !/^Superposition/.test(e.message)) throw e;
    return superposer(surGrille(a), surGrille(b), op, { direct, repli: true });
  }
}

const GRILLE = 1e9;
function surGrille(g) {
  const pt = (p) => [Math.round(p[0] * GRILLE) / GRILLE, Math.round(p[1] * GRILLE) / GRILLE];
  const ligne = (l) => l.map(pt).filter((p, i, t) => i === 0 || p[0] !== t[i - 1][0] || p[1] !== t[i - 1][1]);
  const anneaux = (poly) => poly.map(ligne).filter((r) => r.length >= 4);
  switch (g.type) {
    case "Point": return g.coordinates.length ? { type: g.type, coordinates: pt(g.coordinates) } : g;
    case "MultiPoint": return { type: g.type, coordinates: g.coordinates.map(pt) };
    case "LineString": case "LinearRing": return { type: g.type, coordinates: ligne(g.coordinates) };
    case "MultiLineString": return { type: g.type, coordinates: g.coordinates.map(ligne) };
    case "Polygon": { const r = anneaux(g.coordinates); return { type: g.type, coordinates: r.length && r[0] === r[0] ? r : [] }; }
    case "MultiPolygon": return { type: g.type, coordinates: g.coordinates.map(anneaux).filter((p) => p.length) };
    case "GeometryCollection": return { type: g.type, geometries: g.geometries.map(surGrille) };
    default: return g;
  }
}

function calculer(a, b, A, B, envA, envB, op, dA, dB, dimVide) {
  const envD = envA && envB ? enveloppeDecoupe(op, envA, envB, A.polys, B.polys) : op === "difference" ? enveloppeDecoupe(op, envA, envA, A.polys, B.polys) : null;
  const aretes = construireAretes([A, B], envD);
  const graphe = construireGraphe(aretes, [A, B]);
  marquerResultat(graphe, op);
  const resultat = graphe.demi.filter((e) => e.resultatSurface);
  const polys = construirePolygones(resultat);
  const aSurface = polys.length > 0;
  const iSurface = dA === 2 ? 0 : dB === 2 ? 1 : -1;
  const lignes = lignesResultat(graphe, op, aSurface, iSurface);
  const points = op === "intersection" ? pointsResultat(graphe) : [];
  return assembler(polys, lignes, points, dimVide);
}

/** Union de deux géométries d'enveloppes disjointes : simple regroupement (GEOS). */
function combiner(a, b) {
  const parts = [];
  const eclater = (g) => {
    if (g.type.startsWith("Multi")) for (const c of g.coordinates) parts.push({ type: g.type.slice(5), coordinates: c });
    else if (g.type === "GeometryCollection") g.geometries.forEach(eclater);
    else parts.push(g);
  };
  eclater(structuredClone(a));
  eclater(structuredClone(b));
  const types = new Set(parts.map((p) => p.type));
  if (types.size === 1) return { type: `Multi${parts[0].type}`, coordinates: parts.map((p) => p.coordinates) };
  return { type: "GeometryCollection", geometries: parts };
}

export const union = (a, b) => superposer(a, b, "union");
export const intersection = (a, b) => superposer(a, b, "intersection");
export const difference = (a, b) => superposer(a, b, "difference");
export const differenceSymetrique = (a, b) => superposer(a, b, "symdifference");

export { INTERIEUR, BORD };
