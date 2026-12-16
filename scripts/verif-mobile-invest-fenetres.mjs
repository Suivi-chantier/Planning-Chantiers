#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — tâche 2b (+ 2d) :
// fenêtres plein écran sur téléphone et ordre de la barre du bas.
//
//   node scripts/verif-mobile-invest-fenetres.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si
//   • la règle unique des fenêtres disparaît de la feuille téléphone d'Invest,
//     ou déborde sur l'affichage ordinateur ;
//   • une fenêtre d'Invest perd ses deux classes, ou si une NOUVELLE fenêtre
//     (élément en position fixe) apparaît sans les porter ni être rangée dans
//     les exceptions ci-dessous ;
//   • l'ordre de la barre du bas ou le libellé « Accueil » changent.
// Node pur, aucune dépendance, aucun accès réseau, aucune donnée.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// ─── _shared.jsx : la règle unique, dans le bloc téléphone seulement ────────
const shared = lire("src/Invest/_shared.jsx");
const debut = shared.indexOf("@media(max-width:767px){");
const fin = shared.indexOf("@media print{", debut);
exiger(debut > 0 && fin > debut, "_shared.jsx : bloc @media(max-width:767px) introuvable (seuil aligné sur useIsMobile)");
const mobile = shared.slice(debut, fin);
const horsMobile = shared.slice(0, debut) + shared.slice(fin);
exiger(/const requete = "\(max-width: 767px\)";/.test(lire("src/hooks.js")), "hooks.js : useIsMobile doit rester au seuil 767 px (même seuil que la règle des fenêtres)");

const regle = (selecteur) => {
  const i = mobile.indexOf(`\n  ${selecteur}{`);
  return i < 0 ? null : mobile.slice(i, mobile.indexOf("}", i));
};
{
  const fond = regle(".inv-fenetre-fond.inv-fenetre-fond");
  exiger(!!fond, "_shared.jsx : règle du voile de fenêtre (inv-fenetre-fond) absente du bloc téléphone");
  for (const d of ["display:flex!important", "align-items:stretch!important", "padding:0!important", "overflow:hidden!important"]) {
    exiger(fond?.includes(d), `_shared.jsx : inv-fenetre-fond doit contenir « ${d} » (la fenêtre occupe tout l'écran)`);
  }
  const boite = regle(".inv-fenetre");
  exiger(!!boite, "_shared.jsx : règle de la boîte de fenêtre (inv-fenetre) absente du bloc téléphone");
  for (const d of ["width:100%!important", "max-width:100%!important", "max-height:none!important", "align-self:stretch!important",
    "margin:0!important", "border-radius:0!important", "box-sizing:border-box!important", "overflow-y:auto!important"]) {
    exiger(boite?.includes(d), `_shared.jsx : inv-fenetre doit contenir « ${d} » (plein écran, contenu qui défile)`);
  }
  exiger(/\.inv-fenetre::after\{[^}]*height:env\(safe-area-inset-bottom\)\}/.test(mobile),
    "_shared.jsx : la fin d'une fenêtre doit réserver la zone basse de l'iPhone");
  exiger(/\.inv-fenetre > \.inv-card-hd\{position:sticky; top:0;/.test(mobile),
    "_shared.jsx : le bandeau de titre d'une fenêtre (et sa croix) reste en haut pendant le défilement");
  // Barre du bas : jamais par-dessus les boutons d'une fenêtre.
  const m = mobile.match(/\.inv-fenetre-fond\.inv-fenetre-sur-barre\{z-index:(\d+)!important\}/);
  const barre = mobile.match(/\.inv-bottom-nav\{[^}]*z-index:(\d+);/);
  exiger(m && barre && Number(m[1]) > Number(barre[1]) && Number(m[1]) < 300,
    "_shared.jsx : un tiroir rangé sous la barre du bas doit passer au-dessus d'elle sur téléphone, en restant sous les fenêtres (300)");
  exiger(/\.inv:has\(\.inv-fenetre-fond\) \.inv-bottom-nav\{display:none!important\}/.test(mobile),
    "_shared.jsx : la barre du bas ne doit pas rester affichée par-dessus une fenêtre ouverte");
  exiger(/\.inv:has\(\.inv-fenetre-fond\) \.inv-saisie-rapide\{display:none!important\}/.test(mobile),
    "_shared.jsx : le bouton « + » de saisie rapide ne doit pas rester affiché par-dessus une fenêtre ouverte");
}
// Aucun effet sur ordinateur : les classes ne sont citées nulle part hors du bloc téléphone.
exiger(!/inv-fenetre/.test(horsMobile), "_shared.jsx : les classes inv-fenetre* ne doivent apparaître que dans le bloc téléphone (l'ordinateur ne change pas)");

// ─── Les fenêtres d'Invest, une par une ─────────────────────────────────────
// [fichier, nombre de fenêtres, dont rangées sous la barre du bas, libellé]
const FENETRES = [
  ["src/Invest/Dashboard.jsx", 1, 1, "tiroir « Traiter » du Tableau de bord"],
  ["src/Invest/Prospection.jsx", 4, 0, "fenêtre de suivi (appel, relance, mise à jour…), fiche prospect, aide à l'import, import en nombre"],
  ["src/Invest/ConsultationUrgence.jsx", 1, 0, "consultation d'urgence d'une fiche"],
  ["src/Invest/CRM.jsx", 3, 0, "fiche client (ancienne), nouveau contact, proposer un bien"],
  ["src/Invest/crm/ui.jsx", 1, 1, "panneau latéral de la fiche client (Patrimoine, Documents)"],
  ["src/Invest/dossiers/DossierInvestCard.jsx", 1, 1, "panneau d'étape du dossier Invest"],
  ["src/Invest/Biens.jsx", 2, 0, "nouveau bien / modifier le bien, proposer le bien à un client"],
  ["src/Invest/opportunites/CreerOpportunite.jsx", 1, 0, "créer une opportunité"],
  ["src/Invest/opportunites/DetailOpportunite.jsx", 2, 0, "détail d'une opportunité, retour d'un geste"],
  ["src/Invest/opportunites/CommercialiserBien.jsx", 1, 0, "choix de l'opportunité à ouvrir"],
  ["src/Invest/Urbanisme.jsx", 1, 0, "relancer le conseiller"],
  ["src/Invest/Structuration.jsx", 1, 0, "création d'un client depuis la structuration"],
  ["src/Invest/Simulateur.jsx", 2, 2, "lier à un bien, remise à zéro"],
  ["src/Invest/Admin.jsx", 1, 0, "réinitialisation du mot de passe"],
  ["src/Invest/NotificationsInvest.jsx", 1, 0, "notifications sur ce téléphone"],
  ["src/Invest/SaisieRapide.jsx", 1, 0, "fenêtre de la saisie rapide du bouton « + » (nouveau prospect, choix du prospect, relance, confirmation)"],
];
// Éléments en position fixe qui ne sont PAS des fenêtres à convertir (nombre
// attendu par fichier, avec la raison).
const EXCEPTIONS = {
  "src/Invest/PageInvest.jsx": [5, "cadre de l'application (4) et feuille « Plus », déjà pensée pour le téléphone"],
  "src/Invest/Simulateur.jsx": [2, "page du simulateur elle-même (liste et projet ouvert), pas une fenêtre"],
  "src/Invest/AI/PanneauAI.jsx": [1, "volet Profero AI, déjà plein écran sur téléphone"],
  "src/Invest/AI/BoutonAIFlottant.jsx": [1, "bouton rond Profero AI, réservé à l'ordinateur"],
  "src/Invest/opportunites/supports/EditeurSupports.jsx": [1, "éditeur de supports, déjà plein écran"],
  "src/Invest/SaisieRapide.jsx": [1, "bouton rond « + » de saisie rapide et le voile de son menu (téléphone seulement, caché dès qu'une fenêtre est ouverte)"],
};
const compter = (src, re) => (src.match(re) || []).length;
const parFichier = new Map(FENETRES.map(([f, n, bas, libelle]) => [f, { n, bas, libelle }]));
let total = 0;
for (const [fichier, { n, bas, libelle }] of parFichier) {
  const src = lire(fichier);
  const fonds = compter(src, /className="[^"]*\binv-fenetre-fond\b[^"]*"/g);
  const boites = compter(src, /className="[^"]*\binv-fenetre\b(?!-)[^"]*"/g);
  const surBarre = compter(src, /className="inv-fenetre-fond inv-fenetre-sur-barre"/g);
  exiger(fonds === n, `${fichier} : ${libelle} — ${fonds} voile(s) inv-fenetre-fond pour ${n} fenêtre(s) attendue(s)`);
  exiger(boites === n, `${fichier} : ${libelle} — ${boites} boîte(s) inv-fenetre pour ${n} fenêtre(s) attendue(s)`);
  exiger(surBarre === bas, `${fichier} : ${libelle} — ${surBarre} fenêtre(s) relevée(s) au-dessus de la barre du bas, ${bas} attendue(s)`);
  total += n;
}
// Toute la partie Invest : un élément en position fixe est une fenêtre connue
// ou une exception déclarée. Une nouvelle fenêtre sans les deux classes fait
// échouer ce contrôle.
const lister = (dossier) => readdirSync(dossier, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? lister(join(dossier, e.name)) : e.name.endsWith(".jsx") ? [join(dossier, e.name)] : []);
for (const chemin of lister(join(RACINE, "src/Invest"))) {
  const fichier = relative(RACINE, chemin).split("\\").join("/");
  const fixes = compter(readFileSync(chemin, "utf8"), /position:\s*["']fixed["']/g);
  const attendu = (parFichier.get(fichier)?.n || 0) + (EXCEPTIONS[fichier]?.[0] || 0);
  exiger(fixes === attendu,
    `${fichier} : ${fixes} élément(s) en position fixe pour ${attendu} attendu(s) — une nouvelle fenêtre doit porter inv-fenetre-fond + inv-fenetre (plein écran sur téléphone) et être ajoutée à ce script, ou être rangée dans ses exceptions avec la raison`);
}

// ─── PageInvest.jsx : ordre de la barre du bas et libellé « Accueil » ───────
const page = lire("src/Invest/PageInvest.jsx");
exiger(/const INVEST_PRIORITE_MOBILE = \["dashboard", "prospection", "crm", "biens"\];/.test(page),
  "PageInvest.jsx : ordre de la barre du bas = Accueil, Prospection, CRM, Biens (décision de Matthieu du 16/12/2026) ; État des lieux passe dans « Plus »");
exiger(/const INVEST_MOBILE_MAX = 4;/.test(page), "PageInvest.jsx : barre du bas = 4 entrées + « Plus »");
exiger(/const INVEST_LIBELLE_BARRE_BAS = \{ dashboard: "Accueil" \};/.test(page),
  "PageInvest.jsx : seul le Tableau de bord change de nom dans la barre du bas (« Accueil »)");
exiger(compter(page, /INVEST_LIBELLE_BARRE_BAS/g) === 2 && /n\.id, INVEST_LIBELLE_BARRE_BAS\[n\.id\] \|\| n\.label\n/.test(page),
  "PageInvest.jsx : le libellé « Accueil » ne sert que dans la barre du bas (ni menu de l'ordinateur, ni feuille « Plus »)");
exiger(/\{ id: "dashboard", label: "Tableau de bord" \}/.test(page), "PageInvest.jsx : la page garde son nom « Tableau de bord » partout ailleurs");
// Les droits ne changent pas : la barre reçoit la liste déjà filtrée, et la
// répartition ne fait que piocher dedans.
exiger(/<BarreBasInvest nav=\{navItems\}/.test(page), "PageInvest.jsx : la barre du bas reçoit la liste déjà filtrée par les droits");
{
  const f = page.slice(page.indexOf("function repartirPourMobile(nav)"), page.indexOf("function getInvestPagesList()"));
  exiger(/const parId = new Map\(nav\.map\(n => \[n\.id, n\]\)\);/.test(f) && /const item = parId\.get\(id\);/.test(f) && /reste: nav\.filter\(n => parId\.has\(n\.id\)\)/.test(f),
    "PageInvest.jsx : la répartition barre / « Plus » ne pioche que dans les pages autorisées");
}

// ─── Journal des MAJ (cherchée par son titre, jamais par sa position) ───────
exiger(lire("src/Renovation/journalMaj.js").includes('titre: "Profero Invest sur téléphone : les fenêtres s\'ouvrent en plein écran, Prospection dans le menu du bas"'),
  "journalMaj.js : entrée « Profero Invest sur téléphone : les fenêtres s'ouvrent en plein écran… » absente");

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-invest-fenetres — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`OK verif-mobile-invest-fenetres — règle unique en place, ${total} fenêtres d'Invest en plein écran sur téléphone, barre du bas : Accueil, Prospection, CRM, Biens.`);
