#!/usr/bin/env node
// Projet « Phasage utilisable sur téléphone » — tâche 1 : en-tête compact sur
// téléphone et menu « ⋯ » en feuille du bas (src/Renovation/PhasageV2.jsx).
//
//   node scripts/verif-phasage-mobile-entete.mjs
//
// Contrôles statiques (lecture du fichier source) :
//   1. le bouton « Plus d'actions » existe, ≥ 44 px, et n'est affiché que sur
//      téléphone (useIsMobile, même seuil 767 px que la feuille d'App.jsx) ;
//   2. l'en-tête téléphone garde le retour, le choix du chantier (même liste,
//      même gestionnaire) et l'état de la sauvegarde (statusLbl : erreurs et
//      conflit compris) ;
//   3. chaque action de l'ancien en-tête est atteignable dans le menu, avec
//      LE MÊME gestionnaire et les mêmes conditions d'affichage, et referme
//      la feuille ;
//   4. l'ordinateur garde son bandeau et tous ses boutons (rendu inchangé),
//      affiché seulement hors téléphone.
// Node pur, aucune dépendance, aucun accès réseau, aucune base.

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
const compter = (texte, motif) => (texte.match(motif) || []).length;

const P = sansCommentaires(lire("src/Renovation/PhasageV2.jsx"));
const tranche = (debut, fin) => {
  const i = P.indexOf(debut);
  if (i === -1) return "";
  const j = P.indexOf(fin, i + debut.length);
  return j === -1 ? "" : P.slice(i, j);
};

// ─── Seuil téléphone : le hook commun ─────────────────────────────────────
exiger(/import \{[^}]*\buseIsMobile\b[^}]*\} from "\.\.\/hooks"/.test(P),
  "PhasageV2.jsx : doit importer useIsMobile de src/hooks.js (seuil 767 px commun)");
exiger(/const isMobile = useIsMobile\(\);/.test(P), "PhasageV2.jsx : const isMobile = useIsMobile();");
const hooks = lire("src/hooks.js");
exiger(hooks.includes('const requete = "(max-width: 767px)";'), "src/hooks.js : useIsMobile doit rester à 767 px");

// ─── 1 + 2. En-tête téléphone ─────────────────────────────────────────────
const entete = tranche('<div className="p2-bandeau p2-entete-mobile"', "{isMobile && menuMobileOuvert");
exiger(entete.length > 0, "en-tête téléphone (.p2-entete-mobile) introuvable");
exiger(/\{isMobile && \(\s*<div className="p2-bandeau p2-entete-mobile"/.test(P),
  "l'en-tête compact ne doit s'afficher que sur téléphone ({isMobile && (…)})");
exiger(/minHeight: 56,/.test(entete), "en-tête téléphone : une ligne d'au moins 56 px");

// Bouton « Plus d'actions »
exiger(entete.includes('aria-label="Plus d\'actions"'), "bouton « ⋯ » : libellé accessible « Plus d'actions » absent");
exiger(/data-entete-mobile="plus"[\s\S]*?onClick=\{\(\) => setMenuMobileOuvert\(true\)\}/.test(entete),
  "bouton « ⋯ » : doit ouvrir le menu (setMenuMobileOuvert(true))");
exiger(/data-entete-mobile="plus"[\s\S]*?width: 44, height: 44/.test(entete), "bouton « ⋯ » : cible tactile ≥ 44 px");
exiger(compter(P, /aria-label="Plus d'actions"/g) === 2,
  "« Plus d'actions » : attendu une fois pour le bouton et une fois pour la feuille, rien côté ordinateur");

// Retour : même destination que le fil d'Ariane
exiger(/data-entete-mobile="retour"[\s\S]*?onClick=\{peutOuvrirFicheChantier \? allerFicheChantier : allerOperation\}/.test(entete),
  "retour téléphone : doit appeler allerFicheChantier / allerOperation (mêmes destinations que le fil d'Ariane)");
exiger(/data-entete-mobile="retour"[\s\S]*?width: 44, height: 44/.test(entete), "retour téléphone : cible ≥ 44 px");

// Choix du chantier : même liste, même gestionnaire
exiger(/data-entete-mobile="chantier"[\s\S]*?<select[\s\S]*?onChange=\{e => setChantierId\(e\.target\.value\)\}[\s\S]*?\{optionsChantiers\}/.test(entete),
  "nom du chantier : doit ouvrir le même sélecteur (setChantierId, optionsChantiers)");
exiger(entete.includes('aria-label="Choisir le chantier"'), "sélecteur téléphone : libellé accessible absent");

// État de la sauvegarde : tous les états, erreurs comprises
exiger(/data-entete-mobile="sauvegarde"[\s\S]*?\{statusLbl\}/.test(entete),
  "pastille de sauvegarde : doit afficher statusLbl (tous les états, erreurs et conflit compris)");
exiger(/autoSaveStatus === "error" \|\| autoSaveStatus === "conflit"\) \? statusColor/.test(entete),
  "pastille de sauvegarde : erreur / conflit écrits dans la couleur d'alerte");
for (const etat of ['"Erreur"', '"Sauvegarde suspendue"', '"Sauvegardé"', '"Sauvegarde…"', '"Modif en cours"']) {
  exiger(P.includes(`? ${etat}`) || P.includes(`: ${etat}`), `statusLbl : l'état ${etat} doit rester`);
}
exiger(/<input ref=\{fileInputRef\} type="file" accept="\.xlsx,\.xls,\.csv" onChange=\{onFilePicked\}/.test(entete),
  "en-tête téléphone : le champ fichier de l'import de devis doit être présent (sinon « Importer un devis » ne fait rien)");

// ─── 3. Menu « ⋯ » en feuille du bas ──────────────────────────────────────
const menu = tranche("{isMobile && menuMobileOuvert && chantierId && (() => {", "{!isMobile && (");
exiger(menu.length > 0, "menu « ⋯ » introuvable (isMobile && menuMobileOuvert)");
exiger(menu.includes('className="fenetre-mobile-fond p2-menu-mobile-fond"') && menu.includes('className="fenetre-mobile p2-menu-mobile"'),
  "menu « ⋯ » : doit suivre la règle commune des fenêtres téléphone (fenetre-mobile-fond / fenetre-mobile)");
exiger(/alignItems: "flex-end"/.test(menu), "menu « ⋯ » : feuille posée en bas de l'écran");
exiger(/return createPortal\(\s*<div className="fenetre-mobile-fond p2-menu-mobile-fond"[\s\S]*?document\.body\s*\);/.test(menu),
  "menu « ⋯ » : rendu dans document.body (sinon la barre du bas et la bulle « Mes tâches » le recouvrent)");
exiger(/zIndex: 1000,/.test(menu), "menu « ⋯ » : au-dessus de la barre du bas (z-index 200) et de la bulle (190)");
exiger(menu.includes('role="dialog"') && menu.includes('aria-modal="true"'), "menu « ⋯ » : rôle dialog / aria-modal");
exiger(/const agir = \(fn\) => \(\) => \{ setMenuMobileOuvert\(false\); fn\(\); \};/.test(menu),
  "menu « ⋯ » : chaque action referme la feuille puis appelle le gestionnaire");
exiger(/minHeight: 48,/.test(menu) && /fontSize: 16,/.test(menu), "menu « ⋯ » : entrées ≥ 44 px de haut, texte ≥ 15 px");
exiger(menu.includes('aria-label="Fermer le menu"'), "menu « ⋯ » : bouton de fermeture");
exiger(/onClick=\{\(\) => setMenuMobileOuvert\(false\)\}/.test(menu), "menu « ⋯ » : toucher le fond referme la feuille");

const ACTIONS = [
  { nom: "Vues (Liste, Chronologique, Rang, Gantt, Prévisionnel)",
    menu: /\{!sousTraite && VUES_PHASAGE\.map\(v => \([\s\S]*?onClick=\{agir\(\(\) => setViewMode\(v\.id\)\)\}/,
    ordi: /\{!sousTraite && <MobileTabs [\s\S]*?value=\{viewMode\} onChange=\{setViewMode\}\s+tabs=\{VUES_PHASAGE\}/ },
  { nom: "PDF de la vue",
    menu: /onClick=\{agir\(exporterPdfVue\)\}/,
    ordi: /<button onClick=\{exporterPdfVue\}/ },
  { nom: "Préparer le chantier",
    menu: /\{!sousTraite && \(\s*<button[^>]*?data-menu-mobile="preparer"\s+onClick=\{agir\(\(\) => setPreparationOuverte\(true\)\)\}/,
    ordi: /\{!sousTraite && <button onClick=\{\(\) => setPreparationOuverte\(true\)\}/ },
  { nom: "Hors devis (avec compteur)",
    menu: /\{resumeHorsDevis\.taches\.length > 0 && \(\s*<button[^>]*?data-menu-mobile="hors-devis"\s+onClick=\{agir\(\(\) => setHorsDevisOuvert\(true\)\)\}[\s\S]*?Hors devis · \{resumeHorsDevis\.taches\.length\}/,
    ordi: /\{resumeHorsDevis\.taches\.length > 0 && \(\s*<button onClick=\{\(\) => setHorsDevisOuvert\(true\)\}/ },
  { nom: "Réglages direction",
    menu: /onClick=\{agir\(\(\) => setShowSuiviDirection\(true\)\)\}/,
    ordi: /<button onClick=\{\(\) => setShowSuiviDirection\(true\)\}/ },
  { nom: "Importer un devis",
    menu: /onClick=\{agir\(\(\) => fileInputRef\.current\?\.click\(\)\)\}[\s\S]*?Importer un devis/,
    ordi: /<button onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}/ },
  { nom: "Fiche chantier",
    menu: /\{peutOuvrirFicheChantier && \(\s*<button[^>]*?onClick=\{agir\(allerFicheChantier\)\}/,
    ordi: /\{peutOuvrirFicheChantier && \(\s*<button type="button"\s+onClick=\{allerFicheChantier\}/ },
  { nom: "Retour à l'opération",
    menu: /\{operationIdEntete && \(\s*<button[^>]*?onClick=\{agir\(allerOperation\)\}/,
    ordi: /\{operationIdEntete && \(\s*<button type="button"\s+onClick=\{allerOperation\}/ },
];

// ─── 4. Ordinateur : bandeau inchangé, seulement hors téléphone ───────────
const ordi = tranche("{!isMobile && (", "</MobileHero>");
exiger(ordi.length > 0, "bandeau ordinateur introuvable ({!isMobile && ( … <MobileHero …)");
exiger(/\{!isMobile && \(\s*<div className="p2-bandeau" style=\{\{ flexShrink: 0, padding: "12px 16px 10px", background: T\.bg \}\}>\s*<MobileHero /.test(P),
  "le bandeau ordinateur doit rester le même (p2-bandeau + MobileHero), affiché seulement hors téléphone");
exiger(/title="Phasage"/.test(ordi) && /\{statusLbl\}/.test(ordi), "bandeau ordinateur : titre et état de sauvegarde");
exiger(/<Icon as=\{ArrowLeft\} size=\{13\}\/> Fiche chantier/.test(ordi), "bandeau ordinateur : fil d'Ariane « Fiche chantier »");
exiger(/<Icon as=\{ArrowLeft\} size=\{13\}\/> Retour à l'opération/.test(ordi), "bandeau ordinateur : fil d'Ariane « Retour à l'opération »");
exiger(/className="p2-hero-choix"[\s\S]*?onChange=\{e => setChantierId\(e\.target\.value\)\}[\s\S]*?\{optionsChantiers\}/.test(ordi),
  "bandeau ordinateur : sélecteur de chantier");

for (const a of ACTIONS) {
  exiger(a.menu.test(menu), `menu « ⋯ » : action « ${a.nom} » absente ou avec un autre gestionnaire / une autre condition`);
  exiger(a.ordi.test(ordi), `bandeau ordinateur : bouton « ${a.nom} » absent ou modifié`);
}
// Vue active marquée dans le menu
exiger(/aria-current=\{viewMode === v\.id \? "true" : undefined\}/.test(menu) && /\{viewMode === v\.id && <Icon as=\{Check\}/.test(menu),
  "menu « ⋯ » : la vue affichée doit être marquée");
// Chantier sous-traité : même message qu'à l'ordinateur
exiger(menu.includes("Chantier sous-traité — avancement saisi par ouvrage"), "menu « ⋯ » : message du chantier sous-traité");

// ─── Une seule logique : gestionnaires partagés définis une fois ──────────
for (const [def, nom] of [
  [/const allerFicheChantier = \(\) => \{\s*if \(!quitterPhasageConfirme\(\)\) return;\s*onOuvrirChantier\(chantierId\);/, "allerFicheChantier"],
  [/const allerOperation = \(\) => \{\s*if \(!quitterPhasageConfirme\(\)\) return;\s*onOuvrirOperation\(operationIdEntete\);/, "allerOperation"],
  [/const quitterPhasageConfirme = \(\) =>\s*!nonEnregistre \|\| window\.confirm\("Une modification du phasage n'est pas encore enregistrée\. Quitter quand même \?"\);/, "confirmation avant de quitter"],
  [/const exporterPdfVue = viewMode === "gantt" \? exportGanttPDF : viewMode === "previsionnel" \? exportPrevisionnelPDF : viewMode === "chrono" \? exportChronoPDF : viewMode === "rang" \? exportRangPDF : exportRapportPDF;/, "exporterPdfVue"],
]) exiger(def.test(P), `gestionnaire partagé « ${nom} » absent ou modifié`);
exiger(compter(P, /Quitter quand même \?/g) === 1, "la confirmation « Quitter quand même ? » ne doit être écrite qu'une fois (gestionnaire partagé)");
exiger(compter(P, /const VUES_PHASAGE = \[/g) === 1, "la liste des vues ne doit être définie qu'une fois");

// ─── Résultat ─────────────────────────────────────────────────────────────
if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur l'en-tête téléphone du Phasage :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — en-tête téléphone du Phasage : bouton « Plus d'actions », menu complet (mêmes gestionnaires), bandeau ordinateur inchangé.");
