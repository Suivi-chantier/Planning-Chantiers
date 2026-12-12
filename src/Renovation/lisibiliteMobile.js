// Lisibilité sur téléphone des pages de bureau (projet « appli mobile bureau »,
// tâche 13e : Équipe, Qualité des comptes rendus, Planning commandes, Phasage,
// Plans).
//
// Ces pages écrivent leurs tailles de texte et de boutons « en dur » dans le
// style de chaque élément (plusieurs centaines d'occurrences). Plutôt que de
// toucher chaque ligne — et de risquer de changer l'affichage ordinateur —, on
// ajoute sous le seuil téléphone (767 px, le même que `useIsMobile` de
// `src/hooks.js` et que la feuille mobile de `src/App.jsx`) une petite feuille
// limitée à la classe racine de la page :
//   - tout texte écrit à moins de 12 px passe à 12 px ;
//   - boutons et listes déroulantes font au moins 40 px (cible du doigt) ;
//   - cases à cocher agrandies.
// Sur ordinateur, cette feuille n'a aucun effet. Aucune donnée, aucun calcul.
//
// Une zone qui doit garder sa taille (dessin, grille très dense) porte la
// classe `lm-libre` : ses boutons ne sont pas agrandis.

export const REQUETE_MOBILE = "(max-width: 767px)";

// Tailles « en dur » repérées dans ces pages (React écrit `font-size: 9px`,
// `font-size: 10.5px`…). Toutes passent à 12 px sur téléphone.
const PETITES_TAILLES = ["6", "6.5", "7", "7.5", "8", "8.5", "9", "9.5", "10", "10.5", "11", "11.5"];

export function cssLisibiliteMobile(racine) {
  const r = `.${racine}`;
  const textes = PETITES_TAILLES.map(t => `${r} [style*="font-size: ${t}px"]`).join(",\n    ");
  return `
@media ${REQUETE_MOBILE} {
  ${textes} { font-size: 12px !important; }
  ${r} button:not(.lm-libre):not(.lm-libre *),
  ${r} select:not(.lm-libre *) { min-height: 40px; }
  ${r} button:not(.lm-libre):not(.lm-libre *) { min-width: 40px; }
  ${r} input[type="checkbox"]:not(.lm-libre *),
  ${r} input[type="radio"]:not(.lm-libre *) { width: 20px; height: 20px; }
}`;
}
