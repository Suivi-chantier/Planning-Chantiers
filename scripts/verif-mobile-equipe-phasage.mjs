#!/usr/bin/env node
// Projet « appli mobile bureau » — tâche 13e : Équipe, Qualité des comptes
// rendus, Planning commandes, Phasage, Plans lisibles et utilisables sur
// téléphone.
//
//   node scripts/verif-mobile-equipe-phasage.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si une des
// adaptations téléphone de ces pages disparaît. Node pur, aucune dépendance,
// aucun accès réseau.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };
const compter = (texte, motif) => texte.split(motif).length - 1;

// ─── Feuille « lisibilité téléphone » commune à ces cinq pages ──────────────
const lm = lire("src/Renovation/lisibiliteMobile.js");
exiger(lm.includes('export const REQUETE_MOBILE = "(max-width: 767px)"'),
  "lisibiliteMobile.js : le seuil téléphone doit rester 767 px (même seuil que useIsMobile de src/hooks.js)");
exiger(/return `\s*@media \$\{REQUETE_MOBILE\} \{/.test(lm),
  "lisibiliteMobile.js : toute la feuille doit rester sous @media (sans effet sur ordinateur)");
for (const t of ["8", "9", "9.5", "10", "10.5", "11", "11.5"]) {
  exiger(lm.includes(`"${t}"`), `lisibiliteMobile.js : la taille ${t} px doit être relevée à 12 px sur téléphone`);
}
exiger(lm.includes("font-size: 12px !important"), "lisibiliteMobile.js : les petits textes doivent passer à 12 px");
exiger(lm.includes("min-height: 40px"), "lisibiliteMobile.js : boutons et listes ≥ 40 px de haut");
exiger(lm.includes("min-width: 40px"), "lisibiliteMobile.js : boutons ≥ 40 px de large");

// ─── Chaque page applique la feuille sur sa classe racine ───────────────────
const PAGES = [
  { fichier: "src/Renovation/Equipe.jsx", racine: "eq-page" },
  { fichier: "src/Renovation/PageQualiteComptesRendus.jsx", racine: "qcr-page" },
  { fichier: "src/Renovation/PagePlanningCommandes.jsx", racine: "pgc-page" },
  { fichier: "src/Renovation/PhasageV2.jsx", racine: "p2-root" },
  { fichier: "src/Renovation/Plans.jsx", racine: "plans-list" },
  { fichier: "src/Renovation/Plans.jsx", racine: "plans-editeur" },
];
const sources = {};
for (const { fichier, racine } of PAGES) {
  const src = sources[fichier] ??= lire(fichier);
  exiger(/import \{[^}]*cssLisibiliteMobile[^}]*\} from "\.\/lisibiliteMobile"/.test(src),
    `${fichier} : doit importer cssLisibiliteMobile`);
  exiger(src.includes(`cssLisibiliteMobile("${racine}")`), `${fichier} : la feuille téléphone doit s'appliquer à .${racine}`);
  exiger(new RegExp(`className="[^"]*\\b${racine}\\b`).test(src), `${fichier} : la racine doit porter la classe ${racine}`);
}

// ─── Fenêtres : classes du contrat commun (fenêtre qui monte du bas) ────────
const FENETRES = {
  "src/Renovation/Equipe.jsx": 2,
  "src/Renovation/PagePlanningCommandes.jsx": 2,
  "src/Renovation/PhasageV2.jsx": 12,
  "src/Renovation/Plans.jsx": 5,
  "src/Renovation/HorsDevisPhasage.jsx": 1,
  "src/Renovation/PiecesPhasage.jsx": 1,
  "src/Renovation/PreparationChantier.jsx": 1,
};
for (const [fichier, n] of Object.entries(FENETRES)) {
  const src = sources[fichier] ??= lire(fichier);
  // Le fond peut porter d'autres classes (ex. p2-fenetre-fond, Phasage tâche 5).
  const fonds = (src.match(/className="fenetre-mobile-fond[ "]/g) || []).length;
  const boites = (src.match(/className="fenetre-mobile[ "]/g) || []).length;
  exiger(fonds >= n, `${fichier} : ${n} fenêtre(s) attendue(s) avec le fond « fenetre-mobile-fond », ${fonds} trouvée(s)`);
  exiger(boites >= n, `${fichier} : ${n} fenêtre(s) attendue(s) avec la boîte « fenetre-mobile », ${boites} trouvée(s)`);
}

// ─── Planning commandes : seuil aligné sur useIsMobile (767 px) ─────────────
const pgc = sources["src/Renovation/PagePlanningCommandes.jsx"];
exiger(!/function useIsMobile\s*\(/.test(pgc), "PagePlanningCommandes.jsx : plus de copie locale de useIsMobile (seuil 860 px)");
exiger(/import \{ useIsMobile \} from "\.\.\/hooks"/.test(pgc), "PagePlanningCommandes.jsx : doit utiliser useIsMobile de src/hooks.js");
exiger(!pgc.includes("860px"), "PagePlanningCommandes.jsx : plus aucun seuil à 860 px");
exiger(pgc.includes("@media (max-width: 767px)"), "PagePlanningCommandes.jsx : le bloc téléphone doit être à 767 px");
exiger(pgc.includes("minmax(min(340px, 100%), 1fr)"), "PagePlanningCommandes.jsx : les cartes de demandes ne doivent pas dépasser l'écran");

// ─── Équipe ─────────────────────────────────────────────────────────────────
const eq = sources["src/Renovation/Equipe.jsx"];
exiger(eq.includes(".eq-page .eq-stats-grid{grid-template-columns:repeat(2,1fr)!important}"),
  "Equipe.jsx : les 5 compteurs passent sur 2 colonnes sur téléphone");
exiger(eq.includes(".eq-page .eq-crc-grille{grid-template-columns:1fr!important}") && compter(eq, 'className="eq-crc-grille"') >= 3,
  "Equipe.jsx : les champs du compte rendu client s'empilent sur téléphone");
exiger(eq.includes(".eq-page .eq-filters select{padding-left:32px!important}"),
  "Equipe.jsx : les filtres gardent la place de leur icône sur téléphone");

// ─── Qualité des comptes rendus ─────────────────────────────────────────────
const qcr = sources["src/Renovation/PageQualiteComptesRendus.jsx"];
exiger(compter(qcr, 'className="qcr-col-ind"') >= 3 && qcr.includes(".qcr-page .qcr-col-ind { min-width: 130px !important"),
  "PageQualiteComptesRendus.jsx : la colonne « Indicateur » doit être moins large sur téléphone");
exiger(/className="qcr-page" style=\{\{ flex: 1, minHeight: 0, overflowY: "auto"/.test(qcr),
  "PageQualiteComptesRendus.jsx : la page doit porter son propre défilement");

// ─── Phasage ────────────────────────────────────────────────────────────────
const p2 = sources["src/Renovation/PhasageV2.jsx"];
exiger(!/innerWidth\s*<\s*768/.test(p2), "PhasageV2.jsx : plus de window.innerWidth < 768 (seuil commun REQUETE_MOBILE)");
exiger(p2.includes("window.matchMedia(REQUETE_MOBILE).matches"), "PhasageV2.jsx : le repli des chiffres suit le seuil commun");
exiger(p2.includes(".p2-root .p2-cr-btn { opacity: 1; }"), "PhasageV2.jsx : bouton « comptes rendus » visible au doigt (pas de survol)");
exiger(p2.includes('className="p2-import-ligne"') && p2.includes(".p2-root .p2-import-ligne {"),
  "PhasageV2.jsx : les lignes de l'import de devis passent sur deux lignes");
exiger(p2.includes('className="p2-planif-grille"') && p2.includes(".p2-root .p2-planif-grille {"),
  "PhasageV2.jsx : la planification d'une tâche s'empile sur téléphone");
exiger(p2.includes('className="p2-hero-choix"') && p2.includes(".p2-root .p2-hero-choix {"),
  "PhasageV2.jsx : le choix du chantier passe sous le titre sur téléphone");
exiger(compter(p2, 'className="p2-avis-ordi"') >= 2 && p2.includes("plus confortable sur ordinateur"),
  "PhasageV2.jsx : avis « plus confortable sur ordinateur » au-dessus du Gantt et des rangs");

// ─── Plans ──────────────────────────────────────────────────────────────────
const pl = sources["src/Renovation/Plans.jsx"];
exiger(pl.includes('className="plans-editeur-avis"') && pl.includes("plus confortables sur ordinateur"),
  "Plans.jsx : avis « plus confortables sur ordinateur » au-dessus de l'éditeur");
exiger(pl.includes("width:580,maxWidth:'100%'") && pl.includes("width:500,maxWidth:'100%'"),
  "Plans.jsx : les fenêtres de l'éditeur ne dépassent pas l'écran");

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} adaptation(s) téléphone manquante(s) :`);
  for (const e of erreurs) console.error("  - " + e);
  process.exit(1);
}
console.log("OK — Équipe, Qualité des CR, Planning commandes, Phasage et Plans : adaptations téléphone en place.");
