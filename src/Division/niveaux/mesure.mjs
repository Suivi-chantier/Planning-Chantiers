// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — outil « Mesure » du plan (module pur).
// Repris de Profero Plan (features/editor/drawing.ts : snapPoint,
// collectVertices ; PlanCanvas.tsx : mesure en deux clics). Coordonnées en
// mètres (repère du plan). La distance est celle de math.dist (Python), utilisée
// aussi par la cote de contrôle de la validation : même chiffre, même calcul.
// ─────────────────────────────────────────────────────────────────────────────
import { dist } from "../import/python.mjs";

/** Tolérance d'accrochage aux sommets, en pixels écran (SNAP_TOLERANCE_PX). */
export const TOLERANCE_ACCROCHAGE_PX = 10;

/** Distance entre deux points (m). */
export const distance = (a, b) => dist(a, b);

/**
 * Accrochage d'un point : sommet le plus proche à moins de `tolMonde`, sinon
 * grille (pas `pasGrille`, null = pas de grille), sinon le point tel quel.
 * → { point: [x, y], accroche: "vertex" | "grid" | null }.
 */
export function accrocher(p, sommets, tolMonde, pasGrille = null) {
  let meilleur = null;
  let d = tolMonde;
  for (const v of sommets) {
    const e = Math.hypot(v[0] - p[0], v[1] - p[1]);
    if (e <= d) { meilleur = v; d = e; }
  }
  if (meilleur) return { point: [meilleur[0], meilleur[1]], accroche: "vertex" };
  if (pasGrille) return { point: [Math.round(p[0] / pasGrille) * pasGrille, Math.round(p[1] / pasGrille) * pasGrille], accroche: "grid" };
  return { point: [p[0], p[1]], accroche: null };
}

/** Sommets accrochables (hors nuages de points) des géométries affichées, au plus `limite`. */
export function sommetsAccrochables(geometries, limite = 20000) {
  const out = [];
  const parcourir = (c) => {
    if (out.length >= limite) return;
    if (Array.isArray(c) && c.length === 2 && typeof c[0] === "number" && typeof c[1] === "number") out.push([c[0], c[1]]);
    else if (Array.isArray(c)) c.forEach(parcourir);
  };
  for (const g of geometries) if (g && g.type !== "MultiPoint") parcourir(g.coordinates);
  return out;
}

/**
 * Clic de mesure : `brouillon` = points déjà posés. Deux points → mesure terminée.
 * → { brouillon, mesure: { a, b, distance_m } | null }.
 */
export function cliquerMesure(brouillon, p) {
  const suite = brouillon.length ? [...brouillon, p] : [p];
  if (suite.length === 2) return { brouillon: [], mesure: { a: suite[0], b: suite[1], distance_m: distance(suite[0], suite[1]) } };
  return { brouillon: suite, mesure: null };
}

/** Texte affiché : 3 décimales, virgule (« 3,374 m »). */
export const texteMesure = (m) => `${m.toFixed(3).replace(".", ",")} m`;
