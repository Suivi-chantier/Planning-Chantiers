// Profero Plan — demandes de la barre d'avancement (« Placer l'entrée », « Voir les pièces
// qui se recouvrent ») : chaque demande porte un numéro `n` et n'est exécutée qu'une fois,
// par le premier écran qui la prend (revenir plus tard sur l'onglet ne la rejoue pas).
const prises = new Set();

/** Vrai la première fois qu'une demande est prise, faux ensuite. */
export function prendreDemande(demande) {
  if (!demande || demande.n === undefined || demande.n === null || prises.has(demande.n)) return false;
  prises.add(demande.n);
  return true;
}
