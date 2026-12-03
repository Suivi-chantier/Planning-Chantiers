// Prospection : étape unique « À relancer » + compteur de relances.
// Module pur (aucun accès base). Les valeurs stockées ne changent pas :
//   relance = 1re relance, relance_1 = 2e relance, relance_2 = 3e relance.
// Le regroupement se fait uniquement à l'affichage.

export const STATUTS_RELANCE = ["relance", "relance_1", "relance_2"];
export const ETAPE_A_RELANCER = "relance";

export function compteurRelance(statut) {
  const i = STATUTS_RELANCE.indexOf(statut);
  return i < 0 ? 0 : i + 1;
}

export function estEnRelance(statut) {
  return compteurRelance(statut) > 0;
}

// Étape affichée dans le pipeline : les trois valeurs tombent dans « À relancer ».
export function etapeAffichage(statut) {
  return estEnRelance(statut) ? ETAPE_A_RELANCER : statut;
}

export function libelleCompteur(statut) {
  const n = compteurRelance(statut);
  if (n === 0) return "";
  return n === 1 ? "1re relance" : `${n}e relance`;
}

// Valeur à enregistrer quand on choisit une étape d'affichage.
// Choisir « À relancer » pour un prospect déjà en relance garde son compteur.
export function statutCible(statutActuel, etapeChoisie) {
  if (etapeChoisie === ETAPE_A_RELANCER && estEnRelance(statutActuel)) return statutActuel;
  return etapeChoisie;
}

// Valeur stockée pour un compteur donné (1, 2 ou 3).
export function statutPourCompteur(n) {
  return STATUTS_RELANCE[n - 1] || null;
}

export function libelleStatut(statut, libelleEtape) {
  const c = libelleCompteur(statut);
  return c ? `${libelleEtape} (${c})` : libelleEtape;
}

// Rang de tri : étape d'affichage puis compteur.
export function rangTri(statut, ordreEtapes) {
  const i = ordreEtapes.indexOf(etapeAffichage(statut));
  return (i < 0 ? 0 : i) * 10 + compteurRelance(statut);
}

// Pénalité de score historique « Relance 2 sans RDV » : portée par le compteur.
export function troisiemeRelance(statut) {
  return compteurRelance(statut) === 3;
}
