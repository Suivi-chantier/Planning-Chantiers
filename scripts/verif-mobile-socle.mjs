#!/usr/bin/env node
// Projet « appli mobile bureau » — tâche 2 : base commune (socle mobile).
//
//   node scripts/verif-mobile-socle.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si une des
// adaptations téléphone communes à toutes les pages bureau disparaît.
// Node pur, aucune dépendance, aucun accès réseau.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// ─── App.jsx : feuille de style mobile commune ───────────────────────────────
const app = lire("src/App.jsx");
const debutMobile = app.indexOf("@media (max-width: 767px) {");
const finMobile = app.indexOf("@media (max-width: 380px)");
exiger(debutMobile > 0 && finMobile > debutMobile, "App.jsx : bloc @media (max-width: 767px) introuvable");
const mobile = app.slice(debutMobile, finMobile);
exiger(/\.page-content-area\{padding-bottom:calc\(70px \+ env\(safe-area-inset-bottom\)\)!important\}/.test(mobile),
  "App.jsx : la zone de page doit réserver la barre du bas + la zone de sécurité de l'iPhone");
exiger(/\.onglet-contenu>\*\{min-width:0;min-height:0\}/.test(mobile),
  "App.jsx : les enfants du cadre d'onglet doivent pouvoir rétrécir (min-width:0) sur téléphone");
exiger(/\.onglet-contenu>\[style\*="overflow-y: auto"\]:not\(\[style\*="display: flex"\]\):not\(\[style\*="display: grid"\]\)::after\{content:"";display:block;height:60px\}/.test(mobile),
  "App.jsx : espace libre en fin de page (au-dessus de la bulle « Mes tâches ») absent");
exiger(/input:not\(\[type\]\)[^{]*\{font-size:16px!important\}/.test(mobile),
  "App.jsx : les champs sans type doivent passer à 16 px (pas de zoom iOS)");
exiger(/font-size:16px!important;/.test(mobile), "App.jsx : champs texte à 16 px sur téléphone");
exiger(/button\[aria-label="Fermer"\],button\[title="Fermer"\]\{min-width:40px;min-height:40px/.test(mobile),
  "App.jsx : boutons « Fermer » ≥ 40 px");
exiger(/\.app-topbar \.topbar-actions button\{min-height:40px!important;min-width:40px\}/.test(mobile),
  "App.jsx : boutons de la barre du haut ≥ 40 px");
exiger(/\.btn-p,\.btn-g,\.btn-d\{min-height:40px/.test(mobile), "App.jsx : boutons communs ≥ 40 px");
exiger(/\.modal-backdrop\{align-items:flex-end!important/.test(mobile) || /\.modal-backdrop\{align-items:flex-end/.test(mobile),
  "App.jsx : fenêtres partagées en feuille par le bas");
exiger(/\.suggestions-mat-defil\{overflow-y:auto!important/.test(mobile), "App.jsx : Suggestions de matériaux doit défiler sur téléphone");
exiger(/\.guide-ouvrages-page\{height:auto!important;flex:1;min-height:0\}/.test(mobile), "App.jsx : Guide ouvrages à la hauteur visible");
exiger(/\.mui-stat-libelle,\.mui-stat-sous,\.mui-onglet-compteur\{font-size:12px!important\}/.test(mobile), "App.jsx : kit mobile ≥ 12 px");
exiger(/\.mui-section-titre\{[^}]*overflow-wrap:anywhere/.test(mobile), "App.jsx : titre de section qui passe à la ligne");
exiger(/\.mui-onglet\{min-height:40px\}/.test(mobile), "App.jsx : onglets du kit mobile ≥ 40 px");
exiger(/\.mui-hero-surtitre a,\.mui-hero-surtitre button\{[^}]*min-height:40px\}/.test(mobile), "App.jsx : liens du surtitre du bandeau ≥ 40 px");
exiger(/\.moh-onglet\{min-height:40px\}/.test(mobile), "App.jsx : pastilles d'onglet (MenuOngletsHorizontal) ≥ 40 px");
exiger(/key=\{o\.id\} className="onglet-contenu"/.test(app), "App.jsx : le cadre d'onglet doit porter la classe onglet-contenu");
exiger(/<div className="suggestions-mat-defil"[^>]*><PageSuggestionsMateriaux /.test(app), "App.jsx : cadre défilant de Suggestions de matériaux");

// ─── Navigation : barre du bas et feuille « Plus » ──────────────────────────
const nav = lire("src/Renovation/Navigation.jsx");
const bottom = nav.slice(nav.indexOf("function BottomNav("), nav.indexOf("// ─── SIDEBAR"));
exiger(bottom.length > 0, "Navigation.jsx : BottomNav introuvable");
exiger(!/fontSize:9\b/.test(bottom), "Navigation.jsx : libellés de la barre du bas à 9 px (doit être ≥ 12 px)");
exiger((bottom.match(/className="bottom-nav-libelle" style=\{\{\s*fontSize:12/g) || []).length === 2, "Navigation.jsx : libellés de la barre du bas à 12 px");
exiger((bottom.match(/minHeight:56/g) || []).length === 2, "Navigation.jsx : boutons de la barre du bas ≥ 56 px");
exiger(/useEffect\(\(\) => \{ setSheetOpen\(false\); \}, \[page\]\)/.test(bottom), "Navigation.jsx : la feuille « Plus » doit se fermer au changement de page");
exiger(/const handleSelect = \(id\) => \{\s*setPage\(id\);\s*setSheetOpen\(false\);/.test(bottom), "Navigation.jsx : choisir une page ferme la feuille");
exiger(/minWidth:44, minHeight:44/.test(bottom), "Navigation.jsx : bouton de fermeture de la feuille ≥ 44 px");

// ─── Bulle « Mes tâches » ───────────────────────────────────────────────────
const bulle = lire("src/Renovation/BulleTodo.jsx");
exiger(/useIsMobile/.test(bulle), "BulleTodo.jsx : doit utiliser useIsMobile (src/hooks.js)");
exiger(/export const BULLE_MOBILE = \{ taille: 48, basMin: 82, droite: 12, zIndex: 190 \}/.test(bulle),
  "BulleTodo.jsx : réglages téléphone (rond 48 px, au-dessus de la barre du bas, sous les fenêtres)");
exiger(/positionBulleMobile\(pos, window\.innerWidth, window\.innerHeight\)/.test(bulle), "BulleTodo.jsx : position ramenée dans l'écran sur téléphone");
exiger(/zIndex: isMobile \? BULLE_MOBILE\.zIndex : 900/.test(bulle), "BulleTodo.jsx : bulle sous les fenêtres sur téléphone");
exiger(/\{!isMobile && <span style=\{\{ pointerEvents: "none" \}\}>Mes tâches<\/span>\}/.test(bulle), "BulleTodo.jsx : libellé masqué sur téléphone seulement");

// Contrôle fonctionnel de la position (fonction pure exportée).
{
  const src = bulle.slice(bulle.indexOf("export const BULLE_MOBILE"), bulle.indexOf("export default function BulleTodo"));
  const code = src.replace(/export /g, "") + "\nreturn { BULLE_MOBILE, positionBulleMobile };";
  const { BULLE_MOBILE, positionBulleMobile } = new Function(code)();
  const p1 = positionBulleMobile({ right: 1400, bottom: 900 }, 390, 844);
  exiger(p1.right <= 390 - BULLE_MOBILE.taille - 8 && p1.bottom <= 844 - BULLE_MOBILE.taille - 8, "BulleTodo : une position d'ordinateur doit être ramenée dans l'écran du téléphone");
  const p2 = positionBulleMobile({ right: 24, bottom: 10 }, 390, 844);
  exiger(p2.bottom >= BULLE_MOBILE.basMin, "BulleTodo : la bulle ne doit pas descendre sur la barre du bas");
  const p3 = positionBulleMobile(null, 360, 640);
  exiger(p3.right === BULLE_MOBILE.droite && p3.bottom === BULLE_MOBILE.basMin, "BulleTodo : position par défaut téléphone");
}

// ─── Composants partagés ────────────────────────────────────────────────────
const aide = lire("src/Renovation/PageAide.jsx");
exiger(/className="modal-backdrop"/.test(aide) && /className="modal-box"/.test(aide), "PageAide.jsx : fenêtre d'aide en feuille par le bas");
const creation = lire("src/Renovation/CreationDepuisOperations.jsx");
exiger(/className="modal-backdrop"/.test(creation) && /className="modal-box"/.test(creation), "CreationDepuisOperations.jsx : fenêtres de création en feuille par le bas");
const guide = lire("src/Renovation/PageGuideOuvrages.jsx");
exiger(/className="guide-ouvrages-page"/.test(guide), "PageGuideOuvrages.jsx : classe guide-ouvrages-page");
const kit = lire("src/mobileUI.jsx");
for (const c of ["mui-hero-surtitre", "mui-stat-libelle", "mui-stat-sous", "mui-section-titre", "mui-section-resume", "mui-onglet", "mui-onglet-compteur"]) {
  exiger(kit.includes(`className="${c}"`), `mobileUI.jsx : classe ${c} absente`);
}

// ─── Journal des MAJ (cherchée par son titre, jamais par sa position) ───────
const journal = lire("src/Renovation/journalMaj.js");
exiger(journal.includes('titre: "Bureau sur téléphone : menu du bas plus lisible, bouton « Mes tâches » qui ne cache plus les boutons, fenêtres et champs adaptés au doigt"'),
  "journalMaj.js : entrée « Bureau sur téléphone : menu du bas plus lisible… » absente");

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-socle — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK verif-mobile-socle — socle mobile du bureau en place.");
