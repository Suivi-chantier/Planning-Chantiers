// Ouvriers attribués à une tâche ajoutée depuis le phasage (module pur).
//
// - La tâche du phasage a déjà ses ouvriers (parmi les ouvriers connus) : on
//   les garde.
// - Sinon, si la journée du chantier compte 1 ou 2 ouvriers, on les attribue
//   d'office à la tâche (petit effectif : ils la font forcément ensemble).
// - Au-delà de 2 ouvriers (ou aucun), la tâche reste sans assigné
//   (« visible par tous ») : c'est au conducteur de répartir.
export const MAX_OUVRIERS_AUTO = 2;

export function ouvriersPourTacheAjoutee({ ouvriersTache = [], ouvriersConnus = [], ouvriersJour = [] } = {}) {
  const propres = (Array.isArray(ouvriersTache) ? ouvriersTache : []).filter(o => ouvriersConnus.includes(o));
  if (propres.length) return propres;
  const jour = [...new Set((Array.isArray(ouvriersJour) ? ouvriersJour : []).filter(Boolean))];
  if (jour.length >= 1 && jour.length <= MAX_OUVRIERS_AUTO) return jour;
  return [];
}
