// src/Renovation/accueilPlanning.mjs — présentation de la page « Planning
// semaine » (Planning.jsx), demande de François du 05/12/2026 : même
// présentation que Banque / Rapprochement factures / Bilan de semaine /
// Validation fin de journée.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// reprend à l'identique les petits résumés que la page calculait en ligne
// (chantiers actifs, heures de l'équipe, ouvriers en surcharge, couleur des
// heures d'un ouvrier) pour les afficher dans le bandeau.

/** Seuils indicatifs d'une semaine d'ouvrier (BTP à 35 h). */
export const SEUIL_HEURES_OK = 35;
export const SEUIL_HEURES_SURCHARGE = 40;

/**
 * Résumé de la semaine affichée.
 * @param {object} p
 * @param {Object<string, number>} p.heuresParOuvrier  heures planifiées par ouvrier
 * @param {number} p.capSemaine                        capacité d'un ouvrier sur la semaine (rythme)
 * @param {number} p.nbChantiersActifs                 chantiers ayant au moins une case planifiée
 */
export function resumeSemainePlanning({ heuresParOuvrier = {}, capSemaine = 0, nbChantiersActifs = 0 }) {
  const heures = Object.values(heuresParOuvrier || {});
  const totalH = heures.reduce((s, h) => s + h, 0);
  const surcharge = heures.filter(h => h > capSemaine).length;
  return { nbChantiersActifs, totalH, surcharge, nbOuvriers: heures.filter(h => h > 0).length };
}

/** Niveau des heures d'un ouvrier sur la semaine : "surcharge" (> 40 h), "ok" (35-40 h), "sous" (< 35 h). */
export function niveauHeuresOuvrier(h) {
  return h > SEUIL_HEURES_SURCHARGE ? "surcharge" : h >= SEUIL_HEURES_OK ? "ok" : "sous";
}

/** Pastille du bloc replié « Heures planifiées ». */
export function resumeHeuresOuvriers(heuresParOuvrier = {}) {
  const heures = Object.values(heuresParOuvrier || {}).filter(h => h > 0);
  const total = heures.reduce((s, h) => s + h, 0);
  const n = heures.length;
  const enSurcharge = heures.filter(h => niveauHeuresOuvrier(h) === "surcharge").length;
  const base = `${n} ouvrier${n > 1 ? "s" : ""} · ${total}h`;
  return enSurcharge ? `${base} · ${enSurcharge} au-delà de ${SEUIL_HEURES_SURCHARGE}h` : base;
}
