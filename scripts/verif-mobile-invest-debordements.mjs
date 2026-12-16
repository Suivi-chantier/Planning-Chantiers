#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — tâche 2c :
// plus rien ne sort de l'écran sur le côté (Suivi financier, Urbanisme,
// Admin, Finance, fiche d'un bien).
//
//   node scripts/verif-mobile-invest-debordements.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si
//   • une règle « téléphone » de la tâche disparaît de la feuille commune
//     d'Invest, ou déborde sur l'affichage ordinateur ;
//   • la rangée d'onglets du Suivi financier redevient inatteignable, ou
//     perd un de ses quatre onglets ;
//   • une des pages corrigées perd la classe qui la fait tenir dans l'écran ;
//   • l'onglet Accès d'Admin cesse d'être le composant partagé (aucun droit
//     ni aucune logique d'accès n'est touché par cette tâche : affichage seul).
// Node pur, aucune dépendance, aucun accès réseau, aucune donnée.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };
const compter = (src, motif) => src.split(motif).length - 1;

// ─── _shared.jsx : les règles, dans le bloc téléphone seulement ─────────────
const shared = lire("src/Invest/_shared.jsx");
const debut = shared.indexOf("@media(max-width:767px){");
const fin = shared.indexOf("@media print{", debut);
exiger(debut > 0 && fin > debut, "_shared.jsx : bloc @media(max-width:767px) introuvable (seuil aligné sur useIsMobile)");
const mobile = shared.slice(debut, fin);
const horsMobile = shared.slice(0, debut) + shared.slice(fin);
exiger(/const requete = "\(max-width: 767px\)";/.test(lire("src/hooks.js")), "hooks.js : useIsMobile doit rester au seuil 767 px (même seuil que ces règles)");

const REGLES = [
  [".inv-tab-nav{flex-wrap:wrap; overflow-x:auto!important; overflow-y:hidden!important}",
    "rangées d'onglets : les onglets passent à la ligne, et le défilement de secours l'emporte sur un « overflow:hidden » posé en ligne"],
  [".inv-tel-1col{grid-template-columns:minmax(0,1fr)!important}", "grille à plusieurs colonnes ramenée à une colonne"],
  [".inv-tel-retour{flex-wrap:wrap!important}", "rangée dont les éléments passent à la ligne"],
  [".inv-tel-retour > *{min-width:0; max-width:100%}", "éléments d'une rangée jamais plus larges que l'écran"],
  [".inv-tel-large{flex:1 1 100%!important; min-width:0!important; flex-wrap:wrap!important}", "groupe de boutons sur sa propre ligne, boutons qui passent à la ligne"],
  [".inv-tel-btn-souple{white-space:normal!important;", "bouton au libellé long : le texte passe à la ligne"],
  [".inv-hd-souple{flex-wrap:wrap}", "bandeau de titre d'une carte : sous-titre et boutons passent sous le titre"],
  [".inv-hd-souple > :not(:first-child){flex-wrap:wrap; min-width:0; max-width:100%}", "partie droite d'un bandeau de carte jamais plus large que la carte"],
  [".inv-fin-barre{grid-template-columns:minmax(0,40%) minmax(0,1fr) auto!important}", "Finance : barre de progression qui tient dans l'écran"],
  [".inv-fin-offre{grid-template-columns:minmax(0,1fr) auto!important}", "Finance : ligne d'offre sur deux rangs"],
  [".inv-fin-offre > :first-child{grid-column:1 / -1}", "Finance : le nom de l'offre prend toute la largeur"],
  [".inv-fin-offre > :first-child > :first-child{white-space:normal!important}", "Finance : le nom de l'offre n'est plus tronqué"],
  [".inv-defile-x,.inv .admin-matrice{overflow-x:auto!important; max-width:100%;", "tableaux larges : ils défilent dans leur cadre, pas la page"],
  [".inv .admin-matrice th:first-child,.inv .admin-matrice td:first-child{min-width:130px!important}", "Admin, onglet Accès : colonne des pages réduite pour laisser voir les rôles"],
];
for (const [regle, role] of REGLES) {
  exiger(mobile.includes(regle), `_shared.jsx : règle téléphone absente — ${role} (« ${regle} »)`);
}
// Le défilement d'un tableau large doit se voir : ligne d'aide qui reste en
// place pendant le glissement (sur téléphone, la barre de défilement ne
// s'affiche pas d'elle-même).
exiger(/\.inv-defile-x::before,\.inv \.admin-matrice::before\{\s*content:"[^"]*glisser[^"]*";\s*display:block; position:sticky; left:0;/.test(mobile),
  "_shared.jsx : un tableau qui défile sur le côté doit porter une ligne d'aide visible (« faites-le glisser… »), fixe pendant le glissement");
// Aucun effet sur ordinateur : ces classes ne sont définies nulle part hors du bloc téléphone.
for (const classe of [".inv-tel-", ".inv-hd-souple{", ".inv-hd-souple >", ".inv-fin-barre", ".inv-fin-offre", ".inv-defile-x", ".admin-matrice"]) {
  exiger(!horsMobile.includes(classe), `_shared.jsx : « ${classe} » ne doit être défini que dans le bloc téléphone (l'ordinateur ne change pas)`);
}
{
  // La rangée d'onglets garde sa définition ordinateur d'origine (une seule ligne, sans retour).
  const m = horsMobile.match(/\n\.inv-tab-nav\{([^}]*)\}/);
  exiger(m && !/flex-wrap|overflow/.test(m[1]), "_shared.jsx : la rangée d'onglets sur ordinateur ne doit pas changer (ni retour à la ligne, ni défilement)");
}
// Bandeau de carte commun (Finance, Tableau de bord).
exiger(shared.includes('<div className="inv-card-hd inv-hd-souple blue" style={{ alignItems:"center" }}>'),
  "_shared.jsx : le bandeau de DashboardPanel doit porter inv-hd-souple (sous-titre sous le titre sur téléphone)");

// ─── Suivi financier : onglets atteignables, tableaux dans leur cadre ───────
{
  const src = lire("src/Invest/SuiviFinancier.jsx");
  exiger(compter(src, 'className="inv-tab-nav"') === 1, "SuiviFinancier.jsx : la rangée d'onglets doit rester une rangée commune (inv-tab-nav)");
  exiger(src.includes('[["synthese","Synthèse"],["commercial","Commercial & encaissements"],["decaissements","Décaissements"],["params","Paramètres"]]'),
    "SuiviFinancier.jsx : les quatre onglets (Synthèse, Commercial & encaissements, Décaissements, Paramètres) doivent tous rester proposés");
  for (const k of ["synthese", "commercial", "decaissements", "params"]) {
    exiger(src.includes(`{tab === "${k}" && `), `SuiviFinancier.jsx : le contenu de l'onglet « ${k} » doit rester affiché sur téléphone comme sur ordinateur`);
  }
  const cadres = compter(src, 'overflowX:"auto"');
  exiger(cadres === 3 && compter(src, 'className="inv-card-bd inv-defile-x" style={{ padding:0, overflowX:"auto" }}') === cadres,
    `SuiviFinancier.jsx : chaque tableau large (${cadres} trouvé(s), 3 attendus) doit défiler dans son cadre avec la ligne d'aide (inv-defile-x)`);
}

// ─── L'autre rangée d'onglets commune d'Invest passe par la même règle ──────
exiger(compter(lire("src/Invest/Simulateur.jsx"), '<div className="inv-tab-nav">') === 1,
  "Simulateur.jsx : la rangée d'onglets du simulateur doit rester une rangée commune (inv-tab-nav), sans style propre");

// ─── Urbanisme : en-tête de la liste ────────────────────────────────────────
{
  const src = lire("src/Invest/Urbanisme.jsx");
  exiger(src.includes('<div className={"inv-card-hd inv-hd-souple " + ton} style={{ alignItems:"center" }}>'),
    "Urbanisme.jsx : le bandeau des cartes doit porter inv-hd-souple (compteur et boutons sous le titre sur téléphone)");
  exiger(src.includes('<span className="inv-tel-retour" style={{ display:"inline-flex", gap:7 }}>'),
    "Urbanisme.jsx : « Actualiser » et « Nouvelle FDU » doivent pouvoir passer à la ligne");
  exiger(src.includes('className="inv-btn inv-btn-accent inv-tel-btn-souple" disabled={!txt(form.reference) || creation} onClick={creer}'),
    "Urbanisme.jsx : le bouton « Créer la FDU et commencer la saisie » ne doit plus être coupé au bord de la carte");
}

// ─── Finance : blocs sur une colonne, lignes qui tiennent dans l'écran ──────
{
  const src = lire("src/Invest/Finance.jsx");
  const deuxColonnes = src.split("\n").filter((l) => /gridTemplateColumns:"minmax\(0,[.\d]*fr\) minmax\(0,[.\d]*fr\)"/.test(l));
  exiger(deuxColonnes.length === 3 && deuxColonnes.every((l) => l.includes('className="inv-tel-1col"')),
    `Finance.jsx : les blocs côte à côte (${deuxColonnes.length} trouvé(s), 3 attendus) doivent passer sur une colonne sur téléphone (inv-tel-1col)`);
  exiger(src.includes('<div className="inv-fin-barre" style={{display:"grid",gridTemplateColumns:"170px 1fr 110px"'),
    "Finance.jsx : la barre de progression doit porter inv-fin-barre (ordinateur inchangé : 170 px, barre, 110 px)");
  exiger(src.includes('className="inv-fin-offre" style={{display:"grid",gridTemplateColumns:"1fr 120px 105px"'),
    "Finance.jsx : la ligne d'une offre doit porter inv-fin-offre (ordinateur inchangé)");
}

// ─── Admin : ligne d'un collaborateur, formulaires, onglet Accès ────────────
{
  const src = lire("src/Invest/Admin.jsx");
  exiger(src.includes('<div className="inv-tel-large" style={{ display:"flex", gap:6, flexShrink:0, flexWrap:"wrap" }}>'),
    "Admin.jsx : les boutons d'un collaborateur (Modifier, Carte espace client, Réinit., Désactiver) doivent passer à la ligne sur téléphone");
  exiger(compter(src, 'className="inv-tel-1col" style={{ display:"grid", gridTemplateColumns:"1fr 1fr"') === 2
    && compter(src, 'gridTemplateColumns:"1fr 1fr"') === 2,
    "Admin.jsx : les formulaires « Nouveau collaborateur » et « Modifier » doivent passer sur une colonne sur téléphone");
  exiger(src.includes('<div className="inv-tel-retour" style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16 }}>'),
    "Admin.jsx : l'en-tête « Collaborateurs » et son bouton doivent pouvoir passer à la ligne");
  // Affichage seulement : l'onglet Accès reste le composant partagé, tel quel.
  exiger(/\{onglet === "acces" && \(\s*<OngletAcces T=\{T\} acc=\{\{ accent: T\.accent, onAccent: "#fff", bg10: T\.accentBg \}\}\/>\s*\)\}/.test(src),
    "Admin.jsx : l'onglet Accès doit rester le composant partagé OngletAcces, sans logique propre (aucun droit modifié par la tâche 2c)");
  const reno = lire("src/Renovation/Admin.jsx");
  exiger(reno.includes('<div className="admin-matrice" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, overflow: "auto" }}>'),
    "Renovation/Admin.jsx : le tableau des accès doit garder sa classe admin-matrice (c'est par elle qu'il devient lisible dans Invest sur téléphone)");
}

// ─── Fiche d'un bien : plus de colonne fixe de 360 px sur téléphone ─────────
{
  const src = lire("src/Invest/Biens.jsx");
  exiger(src.includes('<div className="inv-tel-1col" style={{ display:"grid", gridTemplateColumns:"minmax(0,1fr) 360px", gap:16, alignItems:"start" }}>')
    && compter(src, 'gridTemplateColumns:"minmax(0,1fr) 360px"') === 1,
    "Biens.jsx : la fiche d'un bien (contenu + colonne de 360 px) doit passer sur une colonne sur téléphone");
  exiger(src.includes('<div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>'),
    "Biens.jsx : « Identification » et « Budget rapide » doivent passer l'un sous l'autre sur téléphone (les montants étaient coupés)");
  exiger(/<div style=\{\{ display:"flex", alignItems:"center", gap:12, marginBottom:24, flexWrap:"wrap" \}\}>\s*<button className="inv-btn inv-btn-out inv-btn-sm" onClick=\{quitterFicheBien\}>/.test(src),
    "Biens.jsx : la rangée de boutons en tête de fiche doit passer à la ligne");
}

// ─── Journal des MAJ (cherchée par son titre, jamais par sa position) ───────
exiger(lire("src/Renovation/journalMaj.js").includes('titre: "Profero Invest sur téléphone : plus rien ne sort de l\'écran dans Suivi financier, Finance, Urbanisme, Admin et la fiche d\'un bien"'),
  "journalMaj.js : entrée « Profero Invest sur téléphone : plus rien ne sort de l'écran… » absente");

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-invest-debordements — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`OK verif-mobile-invest-debordements — ${REGLES.length} règles téléphone en place, onglets du Suivi financier atteignables, Urbanisme, Finance, Admin et fiche d'un bien dans la largeur de l'écran ; ordinateur inchangé.`);
