// État de travail d'une distribution redécoupée (mode B, « Phase 3B » de Profero Plan) — réécriture de
// app/redistribution/state.py : espaces, cloisons créées, circulations, portes projetées, murs supprimés,
// affectations. Coordonnées en mètres ; sérialisable en JSON. Module pur.
//
// Identifiants STABLES et déterministes : dérivés de la géométrie arrondie (même géométrie = même
// identifiant, sha1 du WKT à 3 décimales). Le plan source n'est jamais modifié : l'état est une copie.

import { aire, identifiantStable, longueur, rectangleMinimal, tampon } from "../geometrie/geometrie.mjs";
import { forme, polygone } from "../regles/formes.mjs";
import { pySum } from "../regles/pyCompat.mjs";

export const DEFAULT_PARTITION_M = 0.07; // cloison de distribution (hypothèse affichée, modifiable)
export const MIN_SPACE_M2 = 0.5; // en deçà : espace résiduel refusé
export const NARROW_M = 0.8; // en deçà : espace étroit signalé
export const AREA_EPS = 1e-6;

/** Identifiant stable « préfixe-sha1[:10] » d'une géométrie (rid). */
export const rid = (prefixe, g) => identifiantStable(prefixe, g);

/** `shape(d)` : géométrie GeoJSON (anneaux refermés). */
export const poly = (d) => forme(d);

/** `Polygon(anneau)` de Shapely. */
export const polygoneDe = (anneau) => polygone(anneau);

/** Géométrie -> GeoJSON en listes pures (gj : mapping de Shapely, sérialisable). */
export function gj(g) {
  return structuredClone(g);
}

/** Bande de cloison : axe élargi de t/2 de chaque côté, extrémités plates, angles en onglet. */
export function bande(axe, epaisseur) {
  return tampon({ type: "LineString", coordinates: axe }, epaisseur / 2, { extremite: "flat", jointure: "mitre" });
}

export function etatVide(epaisseur = DEFAULT_PARTITION_M) {
  return { spaces: {}, circulations: {}, partitions: {}, doors: {}, removed_walls: [], assignments: {}, uses: {},
    params: { partition_thickness_m: epaisseur } };
}

export const cloner = (st) => structuredClone(st);

/** Largeur minimale : petit côté du rectangle minimal orienté (min_width). */
export function largeurMin(p) {
  const c = rectangleMinimal(p).coordinates[0];
  const a = longueur({ type: "LineString", coordinates: c.slice(0, 2) });
  const b = longueur({ type: "LineString", coordinates: c.slice(1, 3) });
  return Math.min(a, b);
}

export function ajouterEspace(st, p, origine, sources, confirme) {
  const sid = rid("sp", p);
  st.spaces[sid] = { polygon: gj(p), origin: origine, source_ids: sources, confirmed: confirme };
  return sid;
}

export function ajouterCirculation(st, p, origine, sources) {
  const cid = rid("ci", p);
  st.circulations[cid] = { polygon: gj(p), origin: origine, source_ids: sources, width_m: largeurMin(p) };
  return cid;
}

/** Bilan des surfaces : espaces, circulations, cloisons (areas). */
export function surfaces(st) {
  const sp = pySum(Object.values(st.spaces).map((s) => aire(poly(s.polygon))));
  const ci = pySum(Object.values(st.circulations).map((c) => aire(poly(c.polygon))));
  const pa = pySum(Object.values(st.partitions).map((p) => p.area_m2));
  return { spaces_m2: sp, circulations_m2: ci, partitions_m2: pa, total_m2: sp + ci + pa };
}

/** Espaces puis circulations : identifiant -> géométrie (all_areas_by_id). */
export function geometriesParId(st) {
  const out = {};
  for (const [k, v] of Object.entries(st.spaces)) out[k] = poly(v.polygon);
  for (const [k, v] of Object.entries(st.circulations)) out[k] = poly(v.polygon);
  return out;
}
