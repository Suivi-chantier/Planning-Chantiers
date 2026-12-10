// src/Invest/opportunites/supports/diffusabilite.mjs — un support (fiche,
// mémorandum) peut-il être diffusé ? (tâche 11)
//
// Module PUR : aucun accès Supabase ; la date du jour arrive en paramètre.
// Façade front : `diffusabilite.js`.
//
// Règles (cahier des charges du 30/11/2026) : version VALIDÉE, NON EXPIRÉE,
// opportunité SANS écart avec le bien (`a_actualiser` faux), 3 à 6 points
// forts, 4 à 6 indicateurs. S'ajoute une règle de confidentialité : aucune
// donnée interdite détectée dans les textes. Sinon l'aperçu reste possible,
// avec un filigrane « BROUILLON — non diffusable » sur chaque page.

import { versionValidee, versionExpiree } from "../transitions.mjs";
import { POINTS_FORTS_MIN, POINTS_FORTS_MAX, INDICATEURS_MIN, INDICATEURS_MAX } from "./presentation.mjs";

export const FILIGRANE_BROUILLON = "BROUILLON — non diffusable";

/**
 * @param {object} p
 * @param {object} p.opportunite  ligne invest_opportunites (a_actualiser, ecarts)
 * @param {object|null} p.version version utilisée (validee_le, valide_jusquau)
 * @param {object} p.pub          données publiques (points_forts, indicateurs, alertes)
 * @param {string} p.aujourdhui   date du jour (ISO)
 * @returns {{ diffusable: boolean, raisons: string[] }}
 */
export function controlerDiffusabilite({ opportunite = null, version = null, pub = null, aujourdhui } = {}) {
  const raisons = [];
  if (!versionValidee(version)) raisons.push("La version n'est pas validée.");
  else if (versionExpiree(version, aujourdhui)) raisons.push("La version validée a expiré : validez une nouvelle version.");
  if (opportunite?.a_actualiser === true || (opportunite?.ecarts || []).length > 0) raisons.push("L'opportunité est à actualiser : le bien a changé depuis la validation.");
  const nf = (pub?.points_forts || []).length;
  // Points forts retirés des informations publiées (tâche 3l réseaux) : leur nombre n'est plus contrôlé.
  if (pub?.informations?.points_forts !== false && (nf < POINTS_FORTS_MIN || nf > POINTS_FORTS_MAX)) raisons.push(`Il faut ${POINTS_FORTS_MIN} à ${POINTS_FORTS_MAX} points forts (actuellement ${nf}).`);
  const ni = (pub?.indicateurs || []).length;
  if (ni < INDICATEURS_MIN || ni > INDICATEURS_MAX) raisons.push(`Il faut ${INDICATEURS_MIN} à ${INDICATEURS_MAX} indicateurs (actuellement ${ni}).`);
  if ((pub?.alertes || []).length > 0) raisons.push("Une donnée confidentielle a été détectée dans les textes.");
  return { diffusable: raisons.length === 0, raisons };
}

/** Texte du filigrane à poser sur le support : null si diffusable. */
export const filigraneDe = (controle) => (controle?.diffusable ? null : FILIGRANE_BROUILLON);
