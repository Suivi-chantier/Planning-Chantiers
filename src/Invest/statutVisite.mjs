// Statut d'un bien après une sauvegarde de la visite terrain — module pur.
//
// La sauvegarde automatique (à chaque frappe) proposait un statut d'après la
// conclusion de la visite et l'écrivait sans condition : un bien « Offre envoyée »
// repassait à « Visité » dès qu'on retouchait un champ de la visite.
//
// Règle : la visite ne fait qu'AVANCER un bien en phase de prospection, et ne
// touche jamais un statut d'offre, d'acquisition, de proposition ou d'abandon.

// Statuts de prospection, du moins avancé au plus avancé.
export const STATUTS_PROSPECTION = ["À analyser", "Agent contacté", "Visite programmée", "Visité", "À relancer", "Offre à faire"];

// Statuts que la visite terrain ne modifie jamais.
export const STATUTS_PROTEGES = ["Offre envoyée", "Offre refusée", "Offre acceptée", "Abandonné", "Proposé à un client", "En cours d'acquisition"];

export function statutSuggereParConclusion(conclusion) {
  if (conclusion === "Offre possible") return "Offre à faire";
  if (conclusion === "Abandonner") return "Abandonné";
  if (conclusion === "Contre-visite") return "À relancer";
  if (conclusion === "À creuser") return "Visité";
  return null;
}

/** Statut à enregistrer : le statut actuel est conservé sauf avancement en prospection. */
export function statutApresVisite(statutActuel, conclusion) {
  const suggere = statutSuggereParConclusion(conclusion);
  if (!suggere) return statutActuel || "Visité";
  if (!statutActuel) return suggere;
  if (STATUTS_PROTEGES.includes(statutActuel)) return statutActuel;
  const rangActuel = STATUTS_PROSPECTION.indexOf(statutActuel);
  if (rangActuel === -1) return statutActuel; // statut inconnu : on n'y touche pas
  if (suggere === "Abandonné") return suggere; // abandon explicite depuis la prospection
  return STATUTS_PROSPECTION.indexOf(suggere) > rangActuel ? suggere : statutActuel;
}
