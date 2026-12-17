#!/usr/bin/env node
// Projet « Phasage utilisable sur téléphone » — tâche 5 : fenêtres du Phasage
// en plein écran sur téléphone, et espace en bas des listes pour la bulle
// « Mes tâches ».
//
//   node scripts/verif-phasage-mobile-fenetres.mjs
//
// Contrôles statiques (Node pur, aucune dépendance, aucun réseau, aucune base) :
// 1. Zone visible de l'écran (clavier compris) : useEcranVisible (src/hooks.js)
//    lit window.visualViewport, écrit --ecran-visible-hauteur / -haut, ne fait
//    rien hors téléphone, nettoie en sortant ; le Phasage l'appelle avec isMobile.
// 2. Feuille téléphone du Phasage : fond = zone visible (repli 100dvh) ; boîte
//    plein écran (largeur et hauteur 100 %, défilement interne) ; en-tête collé
//    en haut, barre d'actions collée en bas (zone de sécurité de l'iPhone) ;
//    boutons d'action et Fermer ≥ 44 px ; champs en 16 px.
// 3. Chaque fenêtre recensée porte la présentation téléphone (fond, boîte,
//    en-tête, barre d'actions quand la fenêtre en a une, bouton Fermer) ;
//    aucune fenêtre du Phasage n'est oubliée ; aucune largeur minimale fixe
//    plus grande que l'écran (390 px) dans ces fenêtres.
// 4. Bulle « Mes tâches » : espace en fin de chaque colonne au moins égal à la
//    place que la bulle occupe au-dessus de la barre du bas.
// 5. Ordinateur intact : ces règles n'existent que dans le bloc téléphone
//    (max-width: 767px) ; les styles des fenêtres sur ordinateur sont ceux
//    d'avant ; la répartition % garde son titre d'origine hors téléphone.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const sansCommentaires = (src) => src
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// ─── 1. Zone visible de l'écran ───────────────────────────────────────────
const HOOKS = sansCommentaires(lire("src/hooks.js"));
const i0 = HOOKS.indexOf("export function useEcranVisible(actif)");
exiger(i0 !== -1, "src/hooks.js : useEcranVisible(actif) introuvable");
const hook = i0 === -1 ? "" : HOOKS.slice(i0, HOOKS.indexOf("\nexport function", i0 + 10));
exiger(/if \(!actif \|\| typeof window === 'undefined' \|\| !window\.visualViewport\) return/.test(hook),
  "useEcranVisible : aucun effet hors téléphone ni sans visualViewport");
exiger(/setProperty\('--ecran-visible-hauteur', `\$\{Math\.round\(vv\.height\)\}px`\)/.test(hook)
  && /setProperty\('--ecran-visible-haut', `\$\{Math\.round\(vv\.offsetTop\)\}px`\)/.test(hook),
  "useEcranVisible : hauteur et décalage de la zone visible écrits en variables CSS");
exiger(/vv\.addEventListener\('resize', maj\)/.test(hook) && /vv\.addEventListener\('scroll', maj\)/.test(hook),
  "useEcranVisible : suit l'ouverture du clavier (resize) et le décalage (scroll)");
exiger(/removeEventListener\('resize', maj\)/.test(hook) && /removeProperty\('--ecran-visible-hauteur'\)/.test(hook),
  "useEcranVisible : écouteurs et variables retirés en quittant la page");
exiger(lire("src/hooks.js").includes('const requete = "(max-width: 767px)";'), "src/hooks.js : useIsMobile doit rester à 767 px");

const BRUT = lire("src/Renovation/PhasageV2.jsx");
const P = sansCommentaires(BRUT);
exiger(/import \{ useDirtyGuard, useIsMobile, useEcranVisible \} from "\.\.\/hooks";/.test(P), "PhasageV2.jsx : useEcranVisible importé de src/hooks.js");
exiger(/const isMobile = useIsMobile\(\);\s*useEcranVisible\(isMobile\);/.test(P), "PhasageV2.jsx : useEcranVisible(isMobile) — téléphone seulement");

// ─── 2. Feuille téléphone ─────────────────────────────────────────────────
const debutCss = BRUT.indexOf("@media(max-width:767px) {\n          .p2-root { overflow-y: auto");
exiger(debutCss !== -1, "PhasageV2.jsx : bloc téléphone principal introuvable");
const finCss = BRUT.indexOf("${cssLisibiliteMobile(\"p2-root\")}", debutCss);
const mobile = debutCss === -1 || finCss === -1 ? "" : BRUT.slice(debutCss, finCss);
const regle = (sel) => {
  const i = mobile.indexOf(sel + " {");
  return i === -1 ? "" : mobile.slice(i, mobile.indexOf("}", i) + 1);
};
const fond = regle(".p2-fenetre-fond, .p2-ecran-visible");
exiger(/top: var\(--ecran-visible-haut, 0px\) !important/.test(fond) && /bottom: auto !important/.test(fond)
  && /height: var\(--ecran-visible-hauteur, 100dvh\) !important/.test(fond),
  "fond : occupe la zone visible de l'écran (clavier compris), repli 100dvh");
exiger(/align-items: stretch !important/.test(regle(".p2-fenetre-fond")) && /padding: 0 !important/.test(regle(".p2-fenetre-fond")),
  "fond : la boîte remplit l'écran (pas de marge, pas centrée)");
const boite = regle(".p2-fenetre");
for (const decl of ["width: 100% !important", "max-width: 100% !important", "height: 100% !important", "max-height: 100% !important",
  "border-radius: 0 !important", "flex-direction: column !important", "overflow-y: auto !important", "overflow-x: hidden !important"]) {
  exiger(boite.includes(decl), `boîte plein écran : « ${decl} » attendu`);
}
exiger(/position: sticky !important; top: 0 !important/.test(regle(".p2-fenetre-entete")) && /background: inherit/.test(regle(".p2-fenetre-entete")),
  "en-tête (titre + Fermer) collé en haut, fond opaque");
const actions = regle(".p2-fenetre-actions");
exiger(/position: sticky !important; bottom: 0 !important/.test(actions) && /background: inherit/.test(actions)
  && /env\(safe-area-inset-bottom/.test(actions) && /margin-top: auto !important/.test(actions),
  "barre d'actions collée en bas, au-dessus de la zone de sécurité, toujours en bas de l'écran");
exiger(/\.p2-fenetre-actions button \{ min-height: 44px !important; \}/.test(mobile), "boutons d'action ≥ 44 px");
exiger(/min-width: 44px !important; min-height: 44px !important/.test(regle(".p2-fenetre-fermer")), "bouton Fermer 44 × 44 px");
exiger(/\.p2-fenetre input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\), \.p2-fenetre select, \.p2-fenetre textarea \{ font-size: 16px !important; min-width: 0; \}/.test(mobile),
  "champs en 16 px (pas de zoom iOS) et rétrécissables (aucun champ ne pousse la fenêtre hors de l'écran)");
exiger(/\.p2-ecran-visible > \.fenetre-mobile \{ max-height: min\(88dvh, var\(--ecran-visible-hauteur, 100dvh\)\) !important; \}/.test(mobile),
  "feuille « mise à jour rapide » : jamais plus haute que la zone visible");
exiger(/\.p2-fenetre\.p2-fenetre-padde \{ padding: 0 !important; \}/.test(mobile) && /\.p2-fenetre-padde > \* \{ padding-left: 16px !important; padding-right: 16px !important; \}/.test(mobile),
  "fenêtres à marge intérieure : en-tête et actions collés au bord de l'écran");

// ─── 3. Fenêtres recensées ────────────────────────────────────────────────
// { nom, fichier, ancre, actions (barre collée en bas attendue), fermer, padde }
const FENETRES = [
  { nom: "Édition de tâche / d'ouvrage / suivi direction (ItemEditModal)", fichier: "PhasageV2", ancre: "function ItemEditModal(", actions: true, fermer: true },
  { nom: "Répartition en %", fichier: "PhasageV2", ancre: "function RepartitionPourcentages(", actions: true, fermer: true },
  { nom: "Comptes rendus d'une tâche", fichier: "PhasageV2", ancre: "{rapportsModal && (() => {", actions: false, fermer: true },
  { nom: "Matériaux & commandes (lot / ouvrage)", fichier: "PhasageV2", ancre: "const close = () => { setMatPanel(null);", actions: false, fermer: true },
  { nom: "Commandes du chantier (indicateur)", fichier: "PhasageV2", ancre: "{matKpiModal && (() => {", actions: true, fermer: true },
  { nom: "Heures par mois", fichier: "PhasageV2", ancre: "{moisModal && (", actions: true, fermer: true },
  { nom: "Marge probable par lot", fichier: "PhasageV2", ancre: "function MargesLotsModal(", actions: false, fermer: true },
  { nom: "Import de devis", fichier: "PhasageV2", ancre: "function ImportDevisModal(", actions: true, fermer: true },
  { nom: "Sauvegarde suspendue (conflit)", fichier: "PhasageV2", ancre: "{conflitInfo && !bandeauReduit && (", actions: true, fermer: false, padde: true },
  { nom: "Réordonner selon les rangs (vue Rang)", fichier: "PhasageV2", ancre: "{apercu && (", actions: true, fermer: false, padde: true },
  { nom: "Initialiser depuis les groupes types (vue Chrono)", fichier: "PhasageV2", ancre: "{initConfirm && (", actions: true, fermer: false, padde: true },
  { nom: "Affecter une équipe (vue Chrono)", fichier: "PhasageV2", ancre: "{affectConfirm && (() => {", actions: true, fermer: false, padde: true },
  { nom: "Tâches hors devis", fichier: "HorsDevisPhasage", ancre: "export default function HorsDevisPhasage(", actions: false, fermer: true },
  { nom: "Pièces du chantier / duplication par pièce (Fenetre)", fichier: "PiecesPhasage", ancre: "function Fenetre(", actions: false, fermer: true, padde: true },
];
const SOURCES = {
  PhasageV2: P,
  HorsDevisPhasage: sansCommentaires(lire("src/Renovation/HorsDevisPhasage.jsx")),
  PiecesPhasage: sansCommentaires(lire("src/Renovation/PiecesPhasage.jsx")),
};
const LARGEUR_ECRAN = 390;
for (const f of FENETRES) {
  const src = SOURCES[f.fichier];
  const i = src.indexOf(f.ancre);
  if (i === -1) { erreurs.push(`${f.nom} : ancre « ${f.ancre} » introuvable`); continue; }
  const iFond = src.indexOf("fenetre-mobile-fond", i);
  const fondCls = src.slice(src.lastIndexOf('className="', iFond), src.indexOf('"', iFond));
  exiger(/\bp2-fenetre-fond\b/.test(fondCls), `${f.nom} : fond sans « p2-fenetre-fond » (zone visible de l'écran)`);
  const iBoite = src.indexOf('className="fenetre-mobile ', iFond);
  const boiteCls = iBoite === -1 ? "" : src.slice(iBoite, src.indexOf('"', iBoite + 11) + 1);
  exiger(/\bp2-fenetre\b/.test(boiteCls), `${f.nom} : boîte sans « p2-fenetre » (plein écran)`);
  exiger(!!f.padde === /\bp2-fenetre-padde\b/.test(boiteCls), `${f.nom} : p2-fenetre-padde ${f.padde ? "attendu" : "inattendu"}`);
  // Corps de la fenêtre : jusqu'à la fenêtre suivante ou la fonction suivante.
  const suiv = [src.indexOf("fenetre-mobile-fond", iFond + 20), src.indexOf("\nfunction ", i + 10), src.indexOf("\nexport function ", i + 10)]
    .filter(x => x > 0);
  const corps = src.slice(iBoite, suiv.length ? Math.min(...suiv) : src.length);
  exiger(corps.includes('className="p2-fenetre-entete"'), `${f.nom} : en-tête collé en haut (p2-fenetre-entete) absent`);
  if (f.actions) exiger(corps.includes('className="p2-fenetre-actions"'), `${f.nom} : barre d'actions collée en bas (p2-fenetre-actions) absente`);
  if (f.fermer) exiger(/className="p2-fenetre-fermer"/.test(corps), `${f.nom} : bouton Fermer 44 px (p2-fenetre-fermer) absent`);
  const larges = [...corps.matchAll(/\bminWidth: (\d+)/g)].map(m => Number(m[1])).filter(n => n > LARGEUR_ECRAN);
  exiger(larges.length === 0, `${f.nom} : largeur minimale fixe plus grande que l'écran (${larges.join(", ")} px)`);
}
// Fenêtres des pièces : les deux barres d'actions.
const PIECES = SOURCES.PiecesPhasage;
exiger((PIECES.match(/className="p2-fenetre-actions"/g) || []).length === 2, "Pièces / duplication : ligne « Ajouter » et ligne « Dupliquer » collées en bas");
// La fenêtre d'édition commune sert bien aux trois usages.
for (const t of ['title="Modifier la tâche"', 'title="Modifier l\'ouvrage"', 'title="Suivi direction"']) {
  exiger(new RegExp(`<ItemEditModal\\s+${t.replace(/[()]/g, "\\$&")}`).test(P), `${t} : ouvert dans ItemEditModal (présentation téléphone commune)`);
}
// Répartition % : Fermer ajouté sur téléphone seulement, titre d'origine ailleurs.
const rep = P.slice(P.indexOf("function RepartitionPourcentages("), P.indexOf("\nfunction ", P.indexOf("function RepartitionPourcentages(") + 10));
exiger(/const isMobile = useIsMobile\(\);/.test(rep) && /\{isMobile \? \(/.test(rep)
  && /\) : \(\s*<div style=\{\{ fontSize: FONT\.md\.size, fontWeight: 800, color: T\.text \}\}>Répartition en % — \{nomOuvrage\}<\/div>\s*\)\}/.test(rep),
  "répartition % : bouton Fermer sur téléphone seulement, titre d'ordinateur inchangé");
exiger(/<button type="button" onClick=\{onClose\} aria-label="Fermer" className="p2-fenetre-fermer"/.test(rep), "répartition % : Fermer = même action qu'« Annuler » (onClose)");
// Feuille « mise à jour rapide » (tâche 3) et contrôle de groupe : zone visible.
exiger(P.includes('className="fenetre-mobile-fond p2-saisie-mobile-fond p2-ecran-visible"'), "feuille « mise à jour rapide » : suit la zone visible (clavier)");
exiger(/<div className="p2-ecran-visible" style=\{\{\s*position: "fixed", inset: 0, zIndex: 1100/.test(sansCommentaires(lire("src/Renovation/ControleGroupe.jsx"))),
  "contrôle de groupe (déjà plein écran) : suit la zone visible (clavier)");
// Aucune fenêtre oubliée : chaque fond du Phasage est recensé.
const fonds = [...P.matchAll(/className="(fenetre-mobile-fond[^"]*)"/g)].map(m => m[1]);
// Projet v2, tâche 2 : feuille « ⋯ » d'un lot ou d'un ouvrage de la liste du
// chantier (p2-actions-chantier-mobile-fond) — feuille du bas comme le menu
// « ⋯ », sans champ de saisie (rien à protéger du clavier).
const nonTraites = fonds.filter(c => !/\bp2-fenetre-fond\b/.test(c) && !/\bp2-menu-mobile-fond\b/.test(c) && !/\bp2-saisie-mobile-fond\b/.test(c)
  && !/\bp2-actions-chantier-mobile-fond\b/.test(c));
exiger(nonTraites.length === 0, `PhasageV2.jsx : fenêtre non recensée (${nonTraites.join(" | ")})`);
exiger(fonds.filter(c => /\bp2-fenetre-fond\b/.test(c)).length === 12, `PhasageV2.jsx : 12 fenêtres plein écran attendues (trouvé ${fonds.filter(c => /\bp2-fenetre-fond\b/.test(c)).length})`);
const overlays = (P.match(/position: "fixed", inset: 0/g) || []).length;
// Projet v2, tâche 3 : feuille des actions groupées (ouvrier, date, pièce),
// même présentation que la mise à jour rapide (p2-saisie-mobile-fond).
exiger(overlays === 16, `PhasageV2.jsx : 16 fonds de fenêtre attendus (12 + menu « ⋯ » + mise à jour rapide + feuille « ⋯ » de la liste du chantier + feuille des actions groupées), trouvé ${overlays} — nouvelle fenêtre à recenser ?`);
exiger(/<div className="fenetre-mobile p2-saisie-mobile" data-selection-mobile="feuille"/.test(P), "feuille des actions groupées : présentation commune des feuilles du bas, suit la zone visible");
exiger(/className="fenetre-mobile-fond p2-actions-chantier-mobile-fond"/.test(P) && /className="fenetre-mobile p2-actions-chantier-mobile"/.test(P),
  "feuille « ⋯ » de la liste du chantier : présentation commune des feuilles du bas (fenetre-mobile)");

// ─── 4. Bulle « Mes tâches » ──────────────────────────────────────────────
const bulle = lire("src/Renovation/BulleTodo.jsx").match(/export const BULLE_MOBILE = \{ taille: (\d+), basMin: (\d+),/);
exiger(!!bulle, "BulleTodo.jsx : BULLE_MOBILE (taille, basMin) introuvable");
const barre = lire("src/App.jsx").match(/\.page-content-area\{padding-bottom:calc\((\d+)px \+ env\(safe-area-inset-bottom\)\)!important\}/);
exiger(!!barre, "App.jsx : réserve de la barre du bas (.page-content-area) introuvable");
const espace = mobile.match(/\.p2-root \.p2-col-corps::after \{ content: ""; display: block; height: (\d+)px; \}/);
exiger(!!espace, "colonnes : espace en fin de liste (.p2-col-corps::after) absent du bloc téléphone");
if (bulle && barre && espace) {
  const besoin = Number(bulle[1]) + Number(bulle[2]) - Number(barre[1]) + 8;   // bulle au-dessus de la barre + 8 px d'air
  exiger(Number(espace[1]) >= besoin, `espace en fin de liste ${espace[1]} px < ${besoin} px occupés par la bulle`);
}
exiger((P.match(/<div className="p2-col-corps" style=\{colBody\}>/g) || []).length === 3, "Lots, Ouvrages et Tâches : les trois colonnes ont l'espace bas");
exiger(/<div className="p2-col-corps" data-recherche-mobile="resultats"/.test(P), "résultats de recherche (tâche 4) : même espace bas");
exiger(/positionBulleMobile\(pos, window\.innerWidth, window\.innerHeight\)/.test(lire("src/Renovation/BulleTodo.jsx")), "bulle : position inchangée (non déplacée)");

// ─── 5. Ordinateur intact ─────────────────────────────────────────────────
const horsMobile = BRUT.replace(mobile, "");
exiger(!/\.p2-fenetre(-fond|-entete|-actions|-fermer|-corps|-padde)?\s*[{,>]|\.p2-ecran-visible\s*[{,>]|\.p2-col-corps::after/.test(horsMobile),
  "règles p2-fenetre / p2-ecran-visible / p2-col-corps : seulement dans le bloc téléphone (ordinateur intact)");
for (const f of ["src/Renovation/HorsDevisPhasage.jsx", "src/Renovation/PiecesPhasage.jsx", "src/Renovation/ControleGroupe.jsx", "src/App.jsx"]) {
  exiger(!/\.p2-fenetre|\.p2-ecran-visible/.test(lire(f).replace(/className="[^"]*"/g, "")), `${f} : aucune règle p2-fenetre ajoutée hors du Phasage`);
}
// Styles d'ordinateur d'origine conservés (quelques repères).
const item = P.slice(P.indexOf("function ItemEditModal("), P.indexOf("function ImportDevisModal("));
exiger(/width: "100%", maxWidth: 560,/.test(item) && /display: "flex", flexDirection: "column", maxHeight: "90vh",/.test(item)
  && /alignItems: "center", justifyContent: "center", padding: 16,/.test(item), "ItemEditModal : boîte centrée 560 px / 90vh sur ordinateur (inchangée)");
exiger(/OK\s*<\/button>/.test(item), "ItemEditModal : bouton « OK » inchangé (les modifications s'enregistrent à la saisie)");
exiger(/width: "min\(600px, 100%\)", maxHeight: "85vh", overflow: "auto",/.test(P), "comptes rendus : boîte 600 px / 85vh sur ordinateur (inchangée)");
exiger(/width: "100%", maxWidth: 560, boxShadow: "0 24px 60px rgba\(0,0,0,0\.5\)",\s*display: "flex", flexDirection: "column", maxHeight: "90vh"/.test(rep),
  "répartition % : boîte 560 px / 90vh sur ordinateur (inchangée)");
const app = lire("src/App.jsx");
exiger(/\.fenetre-mobile\{width:100%!important;max-width:100%!important;max-height:92dvh!important;overflow-y:auto!important;border-radius:16px 16px 0 0!important;margin:0!important\}/.test(app),
  "App.jsx : règle commune fenetre-mobile inchangée (les autres pages ne bougent pas)");

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur les fenêtres du Phasage sur téléphone :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`OK — fenêtres du Phasage sur téléphone : ${FENETRES.length} fenêtres recensées en plein écran (zone visible, clavier compris), en-tête et barre d'actions collés, Fermer et actions ≥ 44 px, champs 16 px, aucune largeur fixe > ${LARGEUR_ECRAN} px, espace bas pour la bulle, ordinateur inchangé.`);
