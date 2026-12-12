// Pages « Achats et finance » sur téléphone (projet appli mobile bureau,
// tâche 13d) : Commandes, Rapprochement factures, Encours fournisseurs,
// BL en attente de facture, Banque, États financiers.
//
// Feuille de style commune, posée par chaque page sous sa classe racine.
// Elle ne s'applique QUE sous 767 px (même seuil que useIsMobile de
// src/hooks.js) : l'affichage ordinateur est inchangé.
//   - textes écrits en dur sous 12 px → 12 px (lisibilité sur chantier) ;
//   - boutons et listes déroulantes ≥ 40 px (cible au doigt) ;
//   - cases à cocher / boutons radio agrandis à 22 px ;
//   (les tableaux larges défilent déjà dans leur propre cadre, ou passent en
//   cartes sur téléphone : rien à changer ici).
// Aucun chiffre ni calcul : uniquement de la mise en forme.

export const SEUIL_MOBILE_ACHATS_FINANCE = 767;

const TAILLES_PETITES = ["8px", "9px", "9.5px", "10px", "10.5px", "11px", "11.5px"];

export function cssMobileAchatsFinance(racine) {
  const r = `.${racine}`;
  const petits = TAILLES_PETITES.map((t) => `${r} [style*="font-size: ${t}"]`).join(",\n    ");
  return `
  @media (max-width: ${SEUIL_MOBILE_ACHATS_FINANCE}px) {
    ${petits}{font-size:12px!important}
    ${r} button,${r} select,${r} [role="button"]{min-height:40px!important}
    ${r} button{min-width:40px!important}
    ${r} input[type="checkbox"],${r} input[type="radio"]{width:22px;height:22px;min-width:22px;flex-shrink:0}
    ${r} label:has(> input[type="checkbox"]),${r} label:has(> input[type="radio"]){min-height:40px}
  }`;
}
