#!/usr/bin/env node
// Projet « appli mobile bureau », tâche 7 : pages « Validation fin de journée »
// (id validation) et « Heures des salariés » (id heures-salaries) sur téléphone.
//
//   node scripts/verif-mobile-validation-heures.mjs
//
// Contrôles statiques (lecture des fichiers source, Node pur, aucun réseau) :
// échoue si une adaptation téléphone disparaît — page qui défile d'un bloc,
// grille salarié × jour remplacée par des cartes sur téléphone, détail d'un
// compte rendu en une colonne avec la barre « Valider » en bas, fenêtres qui
// tiennent dans l'écran, cibles tactiles d'au moins 40 px — ou si l'entrée du
// Journal des MAJ manque. Le seuil téléphone est celui du hook partagé
// useIsMobile (src/hooks.js), aucun autre.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (chemin) => readFileSync(join(RACINE, chemin), "utf8");

let echecs = 0;
const ok = (cond, msg) => {
  if (cond) console.log(`  ok  ${msg}`);
  else { console.error(`  ÉCHEC  ${msg}`); echecs++; }
};
const importeHook = (src) => /import \{ useIsMobile \} from "\.\.\/hooks";/.test(src) && /useIsMobile\(\)/.test(src);

// ── Heures des salariés ──────────────────────────────────────────────────────
console.log("Heures des salariés (HeuresSalaries.jsx, OngletRelevesHeures.jsx)");
const HS = lire("src/Renovation/HeuresSalaries.jsx");
ok(importeHook(HS), "seuil téléphone : le hook partagé useIsMobile");
ok(/data-heures-salaries-defilement[^>]*minHeight: 0/.test(HS) && /WebkitOverflowScrolling: "touch"/.test(HS),
  "la page porte son propre défilement (minHeight 0, défilement tactile)");
ok(/isMobile \? \{ overflowX: "hidden" \}/.test(HS), "pas de défilement horizontal de la page entière sur téléphone");
ok(/\) : isMobile \? \(\s*<CartesSalaries/.test(HS) && /function CartesSalaries\(/.test(HS) && /data-heures-salaries-cartes/.test(HS),
  "sur téléphone la grille salarié × jour devient des cartes par salarié");
ok(/<Grille\s/.test(HS) && /function Grille\(/.test(HS), "la grille reste l'affichage ordinateur");
{
  const cartes = HS.slice(HS.indexOf("function CartesSalaries("), HS.indexOf("// ─── Une cellule"));
  ok(/onOpenCell\(nom, dISO\)/.test(cartes), "cartes : toucher un jour ouvre le détail (même fenêtre que la grille)");
  ok(/à valider/.test(cartes) && /absenceJour\(nom, dISO\)/.test(cartes) && /attendu/.test(cartes) && /totalSemaine\(nom, lundi\)/.test(cartes),
    "cartes : jours à valider, absences, attendu et totaux de semaine toujours affichés");
  ok(/minHeight: 52/.test(cartes), "cartes : jours touchables d'au moins 40 px");
  ok(!/fontSize: (8|9|10|11)(\.5)?[,} ]/.test(cartes), "cartes : aucun texte sous 12 px");
}
ok(/isMobile \? \{ alignItems: "flex-end", padding: 0 \}/.test(HS) && /maxHeight: "88dvh"/.test(HS),
  "détail d'un jour : fenêtre ancrée en bas et qui tient dans l'écran");
ok(/width: isMobile \? 40 : 34, height: isMobile \? 40 : 34/.test(HS), "flèches de période d'au moins 40 px");
const RH = lire("src/Renovation/OngletRelevesHeures.jsx");
ok(importeHook(RH), "Relevés : hook useIsMobile");
ok(/isMobile \? \{ minHeight: 42/.test(RH) && /data-releves-apercu-cadre[^>]*overflowX: "auto"/.test(RH),
  "Relevés : boutons et champs d'au moins 40 px, aperçu large défilant dans son propre cadre");

// ── Validation fin de journée ───────────────────────────────────────────────
console.log("Validation fin de journée (Validation.jsx, ValidationDetail.jsx, ValidationJournee.jsx, RepartirTache.jsx, ChoixCasHorsDevis.jsx)");
const V = lire("src/Renovation/Validation.jsx");
ok(importeHook(V), "seuil téléphone : le hook partagé useIsMobile");
ok(/data-validation-defilement[^>]*minHeight: 0/.test(V) && /WebkitOverflowScrolling: "touch"/.test(V),
  "la page porte son propre défilement");
ok(/data-validation-detail-grille[^>]*gridTemplateColumns: isMobile \? "minmax\(0, 1fr\)" : "minmax\(0, 1fr\) 340px"/.test(V),
  "détail d'un compte rendu : une seule colonne sur téléphone, deux sur ordinateur");
ok(/padding: isMobile \? "10px 8px 120px"/.test(V), "détail : marge basse pour la barre « Valider »");
ok(/<EnteteDetail\s+isMobile=\{isMobile\}/.test(V) && /<ColonneLaterale\s+isMobile=\{isMobile\}/.test(V),
  "détail : en-tête et colonne latérale reçoivent le mode téléphone");
ok(/gridTemplateColumns: isMobile \? "minmax\(0, 1fr\) minmax\(0, 1fr\)" : "1fr 80px 110px 60px"/.test(V),
  "ligne de tâche : tâche pleine largeur, heures et avancement côte à côte sur téléphone");
ok(/width: mobile \? 40 : 26, height: mobile \? 40 : 26/.test(V), "boutons Découper / Basculer / Supprimer de 40 px sur téléphone");
ok(/const inputStyle = \(T, mobile = false\)/.test(V) && /mobile \? \{ minHeight: 40, fontSize: 16 \}/.test(V),
  "champs de saisie de 40 px (16 px : pas de zoom automatique)");
ok((V.match(/maxHeight: "calc\(100dvh - 20px\)", overflowY: "auto"/g) || []).length >= 3,
  "fenêtres (créer une tâche, basculer, rouvrir la journée) qui tiennent dans l'écran");
const VD = lire("src/Renovation/ValidationDetail.jsx");
ok(/data-validation-barre-bas/.test(VD) && /position: "fixed", left: 0, right: 0, bottom: 0/.test(VD) && /\{!isMobile && actions\}/.test(VD),
  "« Valider » / « Valider et passer au suivant » fixés en bas de l'écran sur téléphone");
ok(/data-validation-detail-defilement style=\{\{ position: "fixed", inset: 0, zIndex: 210/.test(V)
  && /\.bottom-nav-mobile\{[^}]*z-index:200/.test(lire("src/App.jsx")),
  "détail d'un compte rendu au-dessus du menu du bas (sinon « Valider » est caché derrière)");
ok(/Valider et passer au suivant · \$\{suivant\.ouvrier\}/.test(VD), "le bouton « Valider et passer au suivant » existe toujours");
const VJ = lire("src/Renovation/ValidationJournee.jsx");
ok(/minHeight: isMobile \? 44 : 38/.test(VJ) && /minHeight: isMobile \? 40 : 32/.test(VJ),
  "journée : boutons Valider / Ouvrir et jours en retard d'au moins 40 px");
const RT = lire("src/Renovation/RepartirTache.jsx");
ok(importeHook(RT) && /gridTemplateColumns: isMobile \? "10px minmax\(0,1fr\) 40px"/.test(RT) && /maxHeight: isMobile \? "calc\(100dvh - 16px\)"/.test(RT),
  "Répartir : une ligne par tâche sur téléphone, fenêtre qui tient dans l'écran");
const CH = lire("src/Renovation/ChoixCasHorsDevis.jsx");
ok(importeHook(CH) && /gridTemplateColumns: isMobile \? "minmax\(0, 1fr\)" : "1fr 140px"/.test(CH), "Choix du cas hors devis : une colonne sur téléphone");

// ── Journal des MAJ ──────────────────────────────────────────────────────────
console.log("Journal des MAJ");
const { JOURNAL_MAJ } = await import(new URL("../src/Renovation/journalMaj.js", import.meta.url));
const entree = JOURNAL_MAJ.find((e) => e.titre === "Validation fin de journée et Heures des salariés : utilisables au doigt sur téléphone");
ok(!!entree, "entrée présente (cherchée par son titre)");
ok(!!entree && entree.type === "amelioration" && entree.pages.some((p) => p.id === "validation") && entree.pages.some((p) => p.id === "heures-salaries"),
  "entrée : type amélioration, pages validation et heures-salaries");

if (echecs) {
  console.error(`\n${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("\nTous les contrôles passent.");
