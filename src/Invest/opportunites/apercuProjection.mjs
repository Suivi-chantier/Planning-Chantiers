// src/Invest/opportunites/apercuProjection.mjs — description de l'aperçu de
// lien (WhatsApp, LinkedIn, Facebook, X) quand l'image d'aperçu est un visuel
// de projection (projet « Opportunités — réseaux sociaux », tâche P2c,
// décision de Matthieu du 10/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade : `apercuProjection.js`.
//
// Pourquoi : dans la vignette d'un partage, le bandeau « Visuel de projection,
// non contractuel » incrusté dans l'image est illisible (ou rogné). La mention
// est donc AUSSI écrite en tête de la description du lien :
//   « Visuel de projection non contractuel · » + accroche.
// Règles :
//  - préfixe seulement quand l'image d'aperçu montre un rendu : photo
//    principale `projection: true`, ou image paysage générée depuis la version
//    (son fond est la photo principale de la même version, `construireImageReseau`) ;
//  - la description garde sa longueur maximale (200 caractères) : on tronque
//    l'accroche, JAMAIS la mention ;
//  - l'échappement HTML reste celui des balises (`balisesOpenGraph`).

import { MENTION_PROJECTION } from "./natureVisuel.mjs";

/** Longueur maximale de la description de l'aperçu (inchangée depuis la tâche 17). */
export const LONGUEUR_DESCRIPTION_APERCU = 200;

/**
 * Préfixe écrit de la description : la mention incrustée (une seule source,
 * `MENTION_PROJECTION`), sans sa virgule, formulation demandée par Matthieu :
 * « Visuel de projection non contractuel · ».
 */
export const PREFIXE_APERCU_PROJECTION = `${MENTION_PROJECTION.replace(/,/g, "")} · `;

/** Photo principale de la réponse publique (celle de l'aperçu sans image paysage). */
const principale = (rep) => (Array.isArray(rep?.photos) ? rep.photos : []).find((p) => p && p.principale === true) || null;

/**
 * L'image servie en aperçu est-elle un visuel de projection ?
 * - image paysage (`paysage: true`) : son fond est la photo principale de la version ;
 * - sinon : la photo principale elle-même (s'il n'y en a pas, aucune image : non).
 */
export function apercuMontreProjection(rep, { paysage = false } = {}) {
  const p = principale(rep);
  if (!p) return false;
  if (!paysage && !(typeof p.url === "string" && p.url)) return false; // aucune image dans l'aperçu
  return p.projection === true;
}

/**
 * Description de l'aperçu : la description d'origine, précédée de la mention
 * quand l'image est un rendu. Longueur totale ≤ `max` ; seule la partie
 * d'origine est raccourcie.
 */
export function descriptionApercu(description, { projection = false, max = LONGUEUR_DESCRIPTION_APERCU } = {}) {
  const d = String(description ?? "");
  if (!projection) return d.slice(0, max);
  const reste = Math.max(0, max - PREFIXE_APERCU_PROJECTION.length);
  return `${PREFIXE_APERCU_PROJECTION}${d.slice(0, reste)}`.trimEnd();
}
