// ongletsMobileStyles.js — règles « téléphone » des onglets de la fiche
// chantier et de la page Opération (projet appli-mobile-bureau, tâche 4b,
// 12/12/2026).
//
// Onglets concernés : Financier et Facturation de la fiche chantier, blocs
// Exécution / sous-traitance, Avenant, Envois du sous-traitant, Check-list,
// fiche sécurité ; Facturation, Chemin de fer, Planifier, Client et
// Localisation / notes de l'opération.
//
// Tout est dans un bloc @media (max-width:767px) — même seuil que
// useIsMobile (src/hooks.js) : sur ordinateur, ces règles n'ont AUCUN effet.
//
// Portée : le contenu des onglets (`[role="tabpanel"]` de la fiche chantier
// `.pchan-detail` et de la fiche opération `.pops-detail`) et les fenêtres
// marquées `fo-fenetre` (elles peuvent être affichées hors de ces cadres).
//
// Affichage seulement : aucune donnée, aucun calcul, aucun chiffre modifié.

export const SEUIL_TELEPHONE_ONGLETS = 767;

export const PORTEES_ONGLETS_MOBILE = [
  '.pchan-detail [role="tabpanel"]',
  '.pops-detail [role="tabpanel"]',
  ".fo-fenetre",
];

// Petites tailles écrites en dur dans ces onglets (9,5 à 11,5 px, et les
// rares 8-9 px) : portées à 12 px sur téléphone. Le navigateur écrit les
// styles en ligne « font-size: 10px; » : on les reconnaît à ce texte exact.
// Exception : `fo-taille-fixe` (repères d'axe d'une frise, où un texte plus
// grand chevaucherait la colonne voisine).
export const PETITES_TAILLES = ["8px", "8.5px", "9px", "9.5px", "10px", "10.5px", "11px", "11.5px"];

const pour = (suffixe) => PORTEES_ONGLETS_MOBILE.map((p) => `${p} ${suffixe}`).join(",\n  ");

export const CSS_ONGLETS_MOBILE = `
@media (max-width:${SEUIL_TELEPHONE_ONGLETS}px) {
  /* Texte lisible : jamais sous 12 px */
  ${PORTEES_ONGLETS_MOBILE.flatMap((p) => PETITES_TAILLES.map((t) => `${p} [style*="font-size: ${t}"]:not(.fo-taille-fixe)`)).join(",\n  ")} {
    font-size: 12px !important;
  }
  /* Cibles tactiles : 40 px de haut minimum (pas de largeur minimale
     imposée : elle faisait déborder la page de quelques pixels) */
  ${pour("button")},
  ${pour("select")} {
    min-height: 40px;
  }
  /* Liste déroulante suivie de boutons sur une même ligne (choix du client) :
     la liste prend toute la largeur, les boutons passent dessous */
  ${pour('div:has(> select + button)')} {
    flex-wrap: wrap;
  }
  ${pour('div:has(> select + button) > select')} {
    flex: 1 1 100%;
  }
  ${pour('input[type="checkbox"]')},
  ${pour('input[type="radio"]')} {
    width: 20px;
    height: 20px;
  }
  /* Tableau large → une carte par ligne (chaque cellule porte son libellé) */
  .fo-table-cartes, .fo-table-cartes tbody, .fo-table-cartes tr, .fo-table-cartes td { display: block; width: 100%; box-sizing: border-box; }
  .fo-table-cartes thead { display: none; }
  .fo-table-cartes tr { border: 1px solid rgba(128,128,128,0.28) !important; border-radius: 12px; padding: 6px 4px; margin-bottom: 10px; }
  .fo-table-cartes td { padding: 6px 8px !important; white-space: normal !important; }
  .fo-table-cartes td[data-libelle]::before { content: attr(data-libelle); display: block; font-size: 12px; font-weight: 800; letter-spacing: .5px; text-transform: uppercase; opacity: .65; margin-bottom: 4px; }
  .fo-table-cartes td:empty { display: none; }
  /* Tableau gardé en colonnes : il défile de côté dans son propre cadre */
  .fo-defile-x { overflow-x: auto !important; -webkit-overflow-scrolling: touch; max-width: 100%; }
  /* Colonne collée d'une frise : plus étroite, pour laisser voir les jours */
  .fo-col-collante { min-width: 150px !important; max-width: 150px !important; }
  /* Fenêtre centrée par décalage (top/left 50 %) : montée du bas de l'écran */
  .fo-fenetre-bas { top: auto !important; bottom: 0 !important; left: 0 !important; right: 0 !important; transform: none !important; }
  /* Ligne « heures par ouvrage » : le nom passe au-dessus des chiffres */
  .fo-ligne-ouvrage { flex-wrap: wrap; }
  .fo-ligne-ouvrage .fo-nom-ouvrage { flex: 1 1 calc(100% - 24px) !important; white-space: normal !important; }
  /* Fiche sécurité plein écran : défilement au doigt, bas dégagé */
  .fo-fenetre .fo-defile-y { -webkit-overflow-scrolling: touch; }
}
`;
