// src/Invest/charteFiche.mjs — couleurs de la charte bleu nuit et or du Groupe Profero.
//
// Module PUR, sans aucun import : seule source des codes couleur de la fiche client
// investisseur, des supports Opportunités et de l'espace client (/espace-client).
// L'espace client l'importe sans charger aucun autre module du bureau.
// Valeurs identiques à `MARQUE` (`src/constants.js`, qui charge Supabase et ne peut
// pas être lu par un module pur) : `verif-invest-fiche-client` vérifie qu'elles sont égales.
export const CHARTE_FICHE = Object.freeze({
  marine900: "#071426", bleu700: "#133477", or500: "#d6a84c", or600: "#b8872c",
  creme: "#f7f1e5", encre: "#111827", discret: "#667085",
});
