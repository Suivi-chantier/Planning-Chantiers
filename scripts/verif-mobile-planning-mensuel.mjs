#!/usr/bin/env node
// Vérification statique — Planning mensuel sur téléphone
// (projet appli-mobile-bureau, tâche 12).
//
//   node scripts/verif-mobile-planning-mensuel.mjs
//
// Relit src/Renovation/PlanningMensuel.jsx et src/Renovation/journalMaj.js et
// échoue si une adaptation mobile disparaît : détection mobile partagée,
// page qui défile d'un bloc, vue « liste des jours » avec bouton d'ajout par
// jour, grille qui renvoie vers la liste, fenêtre d'ajout qui tient dans
// l'écran, cibles tactiles de 40 px, entrée du Journal des MAJ.
// Node pur, aucune dépendance, aucun accès réseau.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(RACINE, rel), "utf8");

const page = lire("src/Renovation/PlanningMensuel.jsx");
const journal = lire("src/Renovation/journalMaj.js");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// 1. Détection mobile : le hook partagé (même seuil que le Planning semaine).
exiger(/import\s*\{\s*useIsMobile\s*\}\s*from\s*"\.\.\/hooks"/.test(page),
  "useIsMobile n'est plus importé depuis ../hooks.");
exiger(/const isMobile = useIsMobile\(\)/.test(page), "isMobile n'est plus calculé dans la page.");

// 2. La page défile d'un bloc sur mobile, sans second cadre sous l'en-tête.
exiger(/data-pm-page[^>]*\.\.\.\(isMobile \? \{[^}]*overflowY: "auto"[^}]*WebkitOverflowScrolling: "touch"/s.test(page),
  "Le conteneur de la page ne défile plus (overflowY auto + WebkitOverflowScrolling) sur mobile.");
exiger(/className="pm-body"[^>]*\.\.\.\(isMobile \? \{ flex: "0 0 auto", overflow: "visible" \}/s.test(page),
  "Le corps de la page redevient un cadre défilant séparé sur mobile.");

// 3. Vue liste des jours sur mobile, avec ajout par jour et événements cliquables.
exiger(/isMobile && vueMobile === "liste" && \(/.test(page), "La vue « liste des jours » mobile a disparu.");
exiger(page.includes("data-pm-liste-jours") && page.includes("data-pm-carte-jour"),
  "Les cartes jour de la vue liste ont disparu.");
exiger(/id=\{`pm-jour-\$\{day\}`\}/.test(page), "Les cartes jour n'ont plus d'ancre pm-jour-<jour> (retour depuis la grille).");
exiger(/aria-label=\{`Ajouter un événement le \$\{libelleJour\}`\}/.test(page),
  "Le bouton « + » d'ajout par jour a disparu de la vue liste.");
exiger(/onClick=\{\(\) => setModal\(\{ day, existing: ev \}\)\}/.test(page),
  "Toucher un événement de la liste n'ouvre plus sa modification.");
exiger(/Intervention du \{fmtJour\(b\.debut\)\} au \{fmtJour\(b\.fin\)\}/.test(page),
  "Les dates d'intervention des sous-traitants ne sont plus écrites dans la vue liste.");

exiger(/data-planning-barre-sous-traitant\s+onClick=\{e => e\.stopPropagation\(\)\}/.test(page),
  "Grille : la barre sous-traitant n'est plus en lecture seule (un toucher ne doit rien ouvrir).");

// 4. Choix de vue et grille qui renvoie vers la liste.
exiger(page.includes("data-pm-choix-vue") && page.includes('"Liste des jours"') && page.includes('"Calendrier"'),
  "Le choix « Liste des jours / Calendrier » a disparu.");
exiger(/\(!isMobile \|\| vueMobile === "grille"\)/.test(page), "La grille n'est plus conditionnée à la vue choisie sur mobile.");
exiger(/isMobile \? allerAuJour\(day\) : setModal\(\{ day, existing: null \}\)/.test(page),
  "Toucher un jour de la grille sur mobile n'ouvre plus sa carte dans la liste.");

// 5. Cibles tactiles et en-tête qui passe à la ligne.
exiger(/\.pm-page \.pm-nav button\{width:40px!important;height:40px!important/.test(page),
  "Les boutons de changement de mois ne font plus 40 px sur mobile.");
exiger(/\.pm-page \.pm-filters\{[^}]*flex-wrap:wrap!important/.test(page),
  "Les filtres ne passent plus à la ligne sur mobile.");
exiger(/\.pm-page \.pm-filters button\{[^}]*min-height:40px/.test(page),
  "Les filtres ne font plus 40 px de haut sur mobile.");

// 6. Fenêtre d'ajout / modification qui tient dans l'écran.
exiger(/isMobile \? \{ maxHeight: "calc\(100dvh - 16px\)", overflowY: "auto"/.test(page),
  "La fenêtre d'événement ne tient plus dans l'écran du téléphone.");
exiger(/isMobile=\{isMobile\}/.test(page), "La fenêtre d'événement ne reçoit plus isMobile.");

// 7. Journal des MAJ (cherché par son titre, jamais par sa position).
const titre = "Planning mensuel sur téléphone : une liste des jours lisible au doigt";
const idx = journal.indexOf(titre);
exiger(idx >= 0, `Entrée du Journal des MAJ introuvable (« ${titre} »).`);
if (idx >= 0) {
  const bloc = journal.slice(Math.max(0, journal.lastIndexOf("{", idx)), journal.indexOf("},", idx));
  exiger(/id: "planning-mensuel"/.test(bloc), "L'entrée du Journal des MAJ ne cite plus la page planning-mensuel.");
  exiger(/type: "amelioration"/.test(bloc), "L'entrée du Journal des MAJ n'est plus de type amelioration.");
}

if (erreurs.length) {
  console.error("ÉCHEC — Planning mensuel sur téléphone :");
  for (const e of erreurs) console.error(" - " + e);
  process.exit(1);
}
console.log("OK — Planning mensuel sur téléphone : adaptations mobiles présentes.");
