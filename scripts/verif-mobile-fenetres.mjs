#!/usr/bin/env node
// Projet « appli mobile bureau » — tâche 2b : fenêtres et seuils communs.
//
//   node scripts/verif-mobile-fenetres.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si la règle
// commune des fenêtres sur téléphone disparaît de App.jsx, si elle fuit hors
// du bloc téléphone (elle ne doit rien changer sur ordinateur), ou si une
// fenêtre d'un composant partagé perd ses deux classes.
// Node pur, aucune dépendance, aucun accès réseau.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// ─── App.jsx : définition des deux classes, dans le bloc téléphone ───────────
const app = lire("src/App.jsx");
const debutMobile = app.indexOf("@media (max-width: 767px) {");
const finMobile = app.indexOf("@media (max-width: 380px)");
exiger(debutMobile > 0 && finMobile > debutMobile, "App.jsx : bloc @media (max-width: 767px) introuvable");
const mobile = app.slice(debutMobile, finMobile);
exiger(/\.fenetre-mobile-fond\{align-items:flex-end!important;padding:0!important\}/.test(mobile),
  "App.jsx : classe fenetre-mobile-fond (fond de fenêtre, boîte collée en bas) absente du bloc téléphone");
const regleBoite = mobile.match(/\.fenetre-mobile\{([^}]*)\}/);
exiger(!!regleBoite, "App.jsx : classe fenetre-mobile absente du bloc téléphone");
if (regleBoite) {
  for (const decl of ["width:100%!important", "max-width:100%!important", "max-height:92dvh!important",
    "overflow-y:auto!important", "border-radius:16px 16px 0 0!important", "margin:0!important"]) {
    exiger(regleBoite[1].includes(decl), `App.jsx : fenetre-mobile doit contenir « ${decl} »`);
  }
}
// Aucun effet sur ordinateur : les classes ne sont définies nulle part ailleurs.
const horsMobile = app.slice(0, debutMobile) + app.slice(finMobile);
exiger(!/\.fenetre-mobile(-fond)?\s*\{/.test(horsMobile),
  "App.jsx : fenetre-mobile / fenetre-mobile-fond ne doivent être définies que dans le bloc téléphone");

// ─── Champs et listes : le retrait gauche n'est plus imposé ──────────────────
// La règle tactile des formulaires imposait « padding:10px 12px!important » à
// tous les champs et listes déroulantes : le texte passait sous l'icône posée à
// gauche dans le champ. Seul le retrait vertical est imposé.
{
  const i = mobile.indexOf("FORMULAIRES TACTILES");
  const regle = i >= 0 ? mobile.slice(i, mobile.indexOf("}", i)) : "";
  exiger(regle.includes("select") && regle.includes("font-size:16px!important"),
    "App.jsx : règle tactile des champs (select, 16 px) introuvable");
  exiger(/padding-top:10px!important;\s*padding-bottom:10px!important;/.test(regle),
    "App.jsx : champs tactiles — retrait vertical 10 px attendu");
  exiger(!/(^|[^-])padding\s*:/.test(regle) && !/padding-(left|right|inline)[^;]*!important/.test(regle),
    "App.jsx : la règle tactile des champs ne doit pas imposer le retrait gauche/droit (texte sous l'icône)");
}

// ─── Seuil téléphone unique : celui de useIsMobile ──────────────────────────
const hooks = lire("src/hooks.js");
exiger(/max-width: 767px/.test(hooks), "hooks.js : useIsMobile doit rester sur le seuil 767 px (même seuil que la feuille CSS)");

// ─── Fenêtres des composants partagés ───────────────────────────────────────
// (CreationDepuisOperations.jsx et PageAide.jsx portent déjà modal-backdrop /
// modal-box, règle équivalente contrôlée par verif-mobile-socle.mjs.)
const FENETRES = [
  ["src/Renovation/chantierFinanceUI.jsx", 1, "détail d'un indicateur financier (Opérations, fiche chantier, Phasage, Bilan)"],
  ["src/Renovation/ComposantsCommerciaux.jsx", 1, "fenêtres commerciales (Opérations, fiche chantier, Chiffrage)"],
  ["src/Renovation/ClientsProgbat.jsx", 1, "choix d'un client ProGBat"],
  ["src/Renovation/ConfirmationLignesBl.jsx", 1, "confirmation des lignes de BL"],
  ["src/Renovation/OngletFacturesFraisGeneraux.jsx", 1, "détail d'une facture de frais généraux"],
  ["src/Renovation/PropositionPaiementScan.jsx", 1, "paiement trouvé au scan"],
  ["src/Renovation/ProfilNotifications.jsx", 1, "Mon profil"],
  ["src/Renovation/ClocheNotifications.jsx", 1, "Notifications"],
  ["src/Renovation/SignatureFicheSecurite.jsx", 1, "signature de la fiche sécurité"],
];
const compter = (src, re) => (src.match(re) || []).length;
for (const [fichier, n, libelle] of FENETRES) {
  const src = lire(fichier);
  const fonds = compter(src, /className="[^"]*\bfenetre-mobile-fond\b[^"]*"/g);
  const boites = compter(src, /className="[^"]*\bfenetre-mobile\b(?!-)[^"]*"/g);
  exiger(fonds >= n, `${fichier} : fenêtre « ${libelle} » — classe fenetre-mobile-fond absente (${fonds}/${n})`);
  exiger(boites >= n, `${fichier} : fenêtre « ${libelle} » — classe fenetre-mobile absente (${boites}/${n})`);
}

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-fenetres — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`OK verif-mobile-fenetres — règle commune des fenêtres en place, ${FENETRES.length} composants partagés adaptés.`);
