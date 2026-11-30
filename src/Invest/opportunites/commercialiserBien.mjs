// src/Invest/opportunites/commercialiserBien.mjs — bouton « Commercialiser ce
// bien » de la fiche bien (tâche 12b). Décide quoi faire selon les opportunités
// déjà liées au bien. Module PUR. Façade : `commercialiserBien.js`.

export const LIBELLE_COMMERCIALISER = "Commercialiser ce bien";

/**
 * `opportunites` : lignes liées au bien ({ id, statut, ... }).
 * Les archivées ne comptent pas. Renvoie :
 *  - { action: "creer" }                       aucune opportunité en cours ;
 *  - { action: "ouvrir", id }                  une seule ;
 *  - { action: "choisir", choix: [...] }       plusieurs : proposer la liste.
 */
export function actionCommercialiser(opportunites) {
  const vivantes = (Array.isArray(opportunites) ? opportunites : []).filter((o) => o && o.statut !== "archivee");
  if (vivantes.length === 0) return { action: "creer" };
  if (vivantes.length === 1) return { action: "ouvrir", id: vivantes[0].id };
  return { action: "choisir", choix: vivantes };
}
