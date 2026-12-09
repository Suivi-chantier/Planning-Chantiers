// Rattachement spatial des niveaux du relevé technique — réécriture de Profero Plan :
// app/survey/service.py (rattachement d'une fiche de niveau, level_context) et interface
// (ConstraintsSpace.tsx : repère d'un niveau, projection des réseaux d'un autre niveau ; library.ts : reframe).
//
// Chaque niveau peut être rattaché à un niveau de référence par une translation (dx, dy) et une rotation
// autour de l'origine. Le rattachement n'est JAMAIS supposé confirmé : il faut une confirmation explicite,
// et toute modification de la transformation annule la confirmation.
// Module pur : aucune base, aucune horloge. Géométrie : src/Division/geometrie/.

import { tourner, translater } from "../geometrie/geometrie.mjs";

export const DEFAULT_ALIGNMENT = Object.freeze({ reference_level_id: null, dx_m: 0.0, dy_m: 0.0, rotation_deg: 0.0, confirmed: false });
export const rattachementParDefaut = () => ({ ...DEFAULT_ALIGNMENT });

const CLES = ["reference_level_id", "dx_m", "dy_m", "rotation_deg"];
const NOMBRES = ["dx_m", "dy_m", "rotation_deg"];
const a = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const nul = (v) => (v === undefined ? null : v);
/** Valeur « vraie » au sens de Python (None, {}, [], "", 0 et false sont faux). */
export const pyVrai = (v) => !(v === null || v === undefined || v === false || v === 0 || v === ""
  || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0));
const erreur = (code, message, statut_http = 422) => ({ erreur: { code, message, statut_http } });

/** Égalité « Python » de deux valeurs simples (1 == 1.0 ; None == None). */
const egal = (x, y) => nul(x) === nul(y);

/** float(x or 0.0) de Python. */
function enNombre(v) {
  if (!v) return 0.0;
  const n = Number(v); // float(True) = 1.0 ; une chaîne non numérique est refusée
  return Number.isFinite(n) ? n : null;
}

/**
 * Applique une demande de rattachement (champs fournis seulement) au rattachement courant d'un niveau.
 * `courant` : rattachement en vigueur (null = défaut). `niveauxEtude` : identifiants des niveaux de l'étude
 * (une référence hors de l'étude est refusée). → { rattachement } ou { erreur: { code, message, statut_http } }.
 */
export function appliquerRattachement(courant, demande, { cibleId, niveauxEtude = null } = {}) {
  const al = pyVrai(courant) ? courant : rattachementParDefaut();
  const ref = a(demande, "reference_level_id");
  if (ref) {
    if (ref === cibleId) return erreur("BAD_VALUE", "Un niveau ne peut être rattaché à lui-même.");
    if (niveauxEtude && !niveauxEtude.includes(ref)) return erreur("NOT_FOUND", "Niveau de référence introuvable.", 404);
  }
  const moved = CLES.some((k) => !egal(k in demande ? demande[k] : al[k], al[k]));
  const out = { reference_level_id: "reference_level_id" in demande ? nul(ref) : nul(al.reference_level_id) };
  for (const k of NOMBRES) {
    const v = enNombre(k in demande ? demande[k] : al[k]);
    if (v === null) return erreur("BAD_VALUE", "Rattachement : valeur numérique invalide.");
    out[k] = v;
  }
  // toute modification du rattachement annule la confirmation, sauf confirmation EXPLICITE dans la même demande
  out.confirmed = "confirmed" in demande ? Boolean(demande.confirmed) : Boolean(al.confirmed && !moved);
  return { rattachement: out };
}

/** Bornes de l'API de Profero Plan (AlignmentIn) : dx, dy dans [-10 000, 10 000] m, rotation dans [-360, 360]°. */
export function controlerDemandeRattachement(demande) {
  const bornes = { dx_m: 10000, dy_m: 10000, rotation_deg: 360 };
  for (const [k, max] of Object.entries(bornes)) {
    const v = demande[k];
    if (v === null || v === undefined) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < -max || v > max) {
      return { code: "BAD_VALUE", message: `Rattachement : ${k} hors des limites (± ${max}).` };
    }
  }
  const inconnus = Object.keys(demande).filter((k) => ![...CLES, "confirmed"].includes(k));
  return inconnus.length ? { code: "BAD_VALUE", message: `Rattachement : champ inconnu (${inconnus.join(", ")}).` } : null;
}

/**
 * Repère d'un niveau (ConstraintsSpace de Profero Plan) : sans référence, le niveau est son propre repère ;
 * avec une référence, seulement si le rattachement est confirmé (sinon null : aucun alignement supposé).
 */
export function repereNiveau(levelId, rattachement) {
  const al = rattachement;
  if (!pyVrai(al) || !al.reference_level_id) return { ref: levelId, dx_m: 0, dy_m: 0, rotation_deg: 0 };
  return al.confirmed ? { ref: al.reference_level_id, dx_m: al.dx_m, dy_m: al.dy_m, rotation_deg: al.rotation_deg } : null;
}

/** Point d'un niveau source vers un niveau cible, via le repère commun (rotation autour de l'origine puis translation). */
export function reframe(p, de, vers) {
  return projeterGeometrie({ type: "Point", coordinates: p }, de, vers).coordinates;
}

/** Géométrie d'un niveau source exprimée dans le repère d'un niveau cible. */
export function projeterGeometrie(g, de, vers) {
  const commun = translater(tourner(g, de.rotation_deg, [0, 0]), de.dx_m, de.dy_m);
  return tourner(translater(commun, -vers.dx_m, -vers.dy_m), -vers.rotation_deg, [0, 0]);
}

export const MSG_PROJECTION_INDISPONIBLE = "Projection indisponible : alignement des niveaux non confirmé (aucun alignement supposé).";

/**
 * Réseaux d'un autre niveau projetés dans le repère du niveau affiché — seulement si les deux niveaux sont
 * confirmés sur une même référence. `contraintes` : contraintes du plan de l'autre niveau.
 * → { elements: [{ stable_id, type, geometry }], message }.
 */
export function projectionReseaux({ niveauAffiche, rattachementAffiche, autreNiveau, rattachementAutre, contraintes }) {
  const fo = repereNiveau(autreNiveau, rattachementAutre);
  const fm = repereNiveau(niveauAffiche, rattachementAffiche);
  if (!fo || !fm || fo.ref !== fm.ref) return { elements: [], message: MSG_PROJECTION_INDISPONIBLE };
  const liste = Array.isArray(contraintes) ? contraintes : Object.entries(contraintes || {}).map(([k, c]) => ({ stable_id: k, ...c }));
  const elements = liste.filter((c) => c.category === "NETWORK" && c.geometry)
    .map((c) => ({ stable_id: c.stable_id, type: c.type, geometry: projeterGeometrie(c.geometry, fo, fm) }));
  return { elements, message: null };
}

/**
 * Données du relevé utiles aux moteurs (level_context de Profero Plan, lecture seule) : fiche du niveau,
 * fiche du bâtiment, rattachements de tous les niveaux de l'étude (avec leur altitude).
 * `niveaux` : [{ id, elevation_m, alignment }] (alignment = rattachement de la fiche en vigueur, ou null).
 */
export function contexteNiveau({ levelId, ficheNiveau = null, ficheBatiment = null, niveaux = [] }) {
  const alignments = {};
  for (const n of niveaux) alignments[n.id] = { ...(pyVrai(n.alignment) ? n.alignment : DEFAULT_ALIGNMENT), elevation_m: nul(n.elevation_m) };
  return { level_id: levelId, level: (ficheNiveau && ficheNiveau.data) || {}, building: (ficheBatiment && ficheBatiment.data) || {}, alignments };
}
