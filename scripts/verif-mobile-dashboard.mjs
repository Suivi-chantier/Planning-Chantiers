#!/usr/bin/env node
// Vérification : le Tableau de bord (id « dashboard ») reste utilisable sur
// téléphone (projet docs/projets/appli-mobile-bureau.md, tâche 9).
//
//   node scripts/verif-mobile-dashboard.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si une des
// adaptations téléphone disparaît — conteneur défilant, agendas empilés,
// boutons de 40 px, bouton « Changer de ville » sur téléphone, liens des blocs
// du jour assez grands — ou si l'entrée du Journal des MAJ manque.
//
// Node pur, aucune dépendance, aucun accès réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(RACINE, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

let ok = 0;
const erreurs = [];
function test(nom, fn) {
  try { fn(); ok++; console.log(`  ok  ${nom}`); }
  catch (e) { erreurs.push(`${nom} : ${e.message}`); console.error(`  ÉCHEC  ${nom}\n        ${e.message}`); }
}

const dash = sansCommentaires(lire("src/Renovation/Dashboard.jsx"));
const debutMobile = dash.indexOf("if (isMobile) {");
const debutBureau = dash.indexOf('padding:"28px 32px"');
const mobile = dash.slice(debutMobile, debutBureau);
const bureau = dash.slice(debutBureau);

test("Dashboard : une branche téléphone (useIsMobile) existe", () => {
  assert.match(dash, /const isMobile = useIsMobile\(\);/);
  assert.ok(debutMobile > 0 && debutBureau > debutMobile, "branche « if (isMobile) » avant le rendu bureau");
});

test("Téléphone : la page porte son propre défilement vertical", () => {
  const m = mobile.match(/<div className="page-padding dashboard-page" data-dashboard-mobile style=\{\{([^}]*)\}\}>/);
  assert.ok(m, "conteneur data-dashboard-mobile présent");
  for (const attendu of ["flex:1", "minHeight:0", 'overflowY:"auto"', 'WebkitOverflowScrolling:"touch"', 'overflowX:"hidden"']) {
    assert.ok(m[1].includes(attendu), `conteneur : ${attendu}`);
  }
});

test("Téléphone : les chantiers du jour sont dépliés dès l'ouverture", () => {
  assert.match(mobile, /title="Chantiers du jour" defaultOpen/);
});

test("Téléphone : la ville de la météo se change aussi (même action qu'au bureau)", () => {
  assert.match(dash, /const changerVilleMeteo = \(\) => \{/);
  assert.match(mobile, /data-meteo-changer-ville onClick=\{changerVilleMeteo\}/);
  assert.match(mobile, /minHeight:40/, "bouton de 40 px");
  assert.match(bureau, /<button onClick=\{changerVilleMeteo\}/, "bureau : même action");
  assert.match(mobile, /Météo indisponible — \{weather\.error\}/, "téléphone : raison de l'erreur visible");
});

test("Téléphone : agendas de l'équipe empilés jour par jour, boutons de 40 px", () => {
  assert.match(mobile, /<AgendaWidget T=\{T\} accent=\{acc\.accent\} branch=\{branch\} isMobile\/>/);
  assert.match(dash, /function AgendaWidget\(\{ T, accent, branch = "renovation", isMobile = false \}\)/);
  assert.match(dash, /const tailleNav = isMobile \? 40 : 28;/);
  assert.match(dash, /gridTemplateColumns: isMobile \? "1fr" : "repeat\(7, 1fr\)"/);
  assert.match(dash, /data-agenda-navigation style=\{\{ [^}]*flexWrap: "wrap"/);
  // Personnes (filtres), « Auj. » et rendez-vous : au moins 40 px sur téléphone.
  const cibles = dash.match(/isMobile \? \{ [^}]*minHeight: 40/g) || [];
  assert.ok(cibles.length >= 3, `cibles tactiles de 40 px dans l'agenda (trouvées : ${cibles.length})`);
  assert.match(dash, /\{isMobile \? ` · \$\{nomFor\(ev\.calendarEmail\)\}` : ""\}/, "téléphone : la personne s'affiche (pas d'infobulle au doigt)");
});

test("Téléphone : en-tête des widgets qui passe à la ligne", () => {
  assert.match(dash, /flexWrap: isMobile \? "wrap" : "nowrap"/);
});

test("Bureau inchangé : grille 7 jours, boutons 28 px, conteneur d'origine", () => {
  assert.match(dash, /className="page-padding dashboard-page" style=\{\{ flex:1, overflowY:"auto", padding:"28px 32px" \}\}/);
  assert.match(bureau, /<AgendaWidget T=\{T\} accent=\{acc\.accent\} branch=\{branch\} \/>/);
});

test("Blocs du jour : liens et bouton « ordre habituel » de 40 px sur téléphone", () => {
  const cadre = sansCommentaires(lire("src/Renovation/blocsDuJour/CadreBloc.jsx"));
  assert.match(cadre, /function LiensBloc\(\{ liens, onOuvrirPage, T, accent, isMobile = false \}\)/);
  assert.match(cadre, /\.\.\.\(isMobile \? \{ minHeight: 40,/);
  assert.match(cadre, /<LiensBloc [^>]*isMobile\/>\s*<\/MobileSection>/);
  const bandeau = sansCommentaires(lire("src/Renovation/blocsDuJour/BandeauDuJour.jsx"));
  assert.match(bandeau, /\.\.\.\(isMobile \? \{ minHeight: 40,/);
  const tournee = sansCommentaires(lire("src/Renovation/blocsDuJour/BlocTourneeChantiers.jsx"));
  assert.match(tournee, /\.\.\.\(isMobile \? \{ padding: "8px 0", minHeight: 40,/, "lignes cliquables de la tournée");
  assert.equal((tournee.match(/<Ligne isMobile=\{isMobile\} /g) || []).length, 3);
  const aVenir = sansCommentaires(lire("src/Renovation/blocsDuJour/BlocChantiersAVenir.jsx"));
  assert.match(aVenir, /\.\.\.\(isMobile \? \{ padding: "10px 12px", minHeight: 44,/, "lignes cliquables des chantiers à venir");
});

test("Blocs du jour : plus de texte de 10,5 px sur téléphone", () => {
  for (const f of ["BlocAdministratifFournisseurs", "BlocBilanSemainePassee", "BlocCommandesASaisir",
    "BlocMateriauxACommander", "BlocPlanningSemaineSuivante", "BlocTourneeChantiers"]) {
    const src = sansCommentaires(lire(`src/Renovation/blocsDuJour/${f}.jsx`));
    assert.ok(!/fontSize: 10\.5/.test(src), `${f} : 10,5 px seulement au bureau (isMobile ? 12 : 10.5)`);
  }
  const planning = sansCommentaires(lire("src/Renovation/blocsDuJour/BlocPlanningSemaineSuivante.jsx"));
  assert.match(planning, /flexWrap: isMobile \? "wrap" : "nowrap"/, "lignes du planning qui passent à la ligne");
});

test("Journal des MAJ : entrée de la tâche présente", () => {
  const journal = lire("src/Renovation/journalMaj.js");
  const i = journal.indexOf('titre: "Tableau de bord sur téléphone : tout se lit et se touche au doigt, jusqu\'en bas de la page"');
  assert.ok(i > 0, "entrée trouvée par son titre");
  const bloc = journal.slice(journal.lastIndexOf("{", i), journal.indexOf("},", i));
  assert.match(bloc, /type: "amelioration"/);
  assert.match(bloc, /\{ id: "dashboard", label: "Tableau de bord" \}/);
});

console.log(`\n${ok} contrôle(s) réussi(s), ${erreurs.length} échec(s).`);
if (erreurs.length) process.exit(1);
