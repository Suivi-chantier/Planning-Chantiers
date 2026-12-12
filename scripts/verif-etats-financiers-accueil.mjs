#!/usr/bin/env node
// Vérifie la nouvelle présentation des « États financiers »
// (EtatsFinanciers.jsx), demande de François du 05/12/2026 :
//  - écran : bandeau MobileHero (titre, état de la sauvegarde, PDF,
//    Sauvegarder) et onglets en pastilles MobileTabs ;
//  - RIEN NE CHANGE fonctionnellement : mêmes onglets, même sauvegarde, même
//    synthèse PDF, mêmes calculs des frais généraux.
// Lecture des fichiers source uniquement : aucun réseau, aucune base.
//   node scripts/verif-etats-financiers-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
const EF = sansCommentaires(lire("src/Renovation/EtatsFinanciers.jsx"));

test("1. Bandeau et onglets en pastilles", () => {
  assert.match(EF, /<MobileHero /);
  assert.match(EF, /title="États financiers"/);
  assert.match(EF, /<MobileTabs /);
  assert.match(EF, /value=\{activeTab\} onChange=\{setActiveTab\}/);
});

// Tableau d'avancement des situations : tâche 1b (12/12/2026) nouvel onglet
// « Avancement de chantier » (tableau calculé) ; tâche 6b (12/12/2026) retrait
// de l'ancien onglet saisi à la main « Avancement (ancien) ».
test("2. Onglets : tableau d'avancement calculé, ancien onglet retiré", () => {
  for (const [id, label] of [["frais_generaux", "Frais généraux"], ["avancement_situation", "Avancement de chantier"], ["achat", "Achat"], ["situation", "Situation"], ["analyse_financiere", "Analyse financière"]]) {
    assert.ok(EF.includes(`{ id: "${id}", label: "${label}"`), label);
    assert.ok(EF.includes(`activeTab === "${id}"`), id);
  }
  assert.ok(!EF.includes("avancement_chantier"), "onglet « Avancement (ancien) » retiré");
  assert.ok(!EF.includes("Avancement (ancien)"));
  for (const mort of ["AvancementChantierTab", "normalizeAvancement", "DEFAULT_AVANCEMENT", "addAvancementPeriod", "removeAvancementPeriod", "setAvancement", "avancementDonneesLiees"]) {
    assert.ok(!EF.includes(mort), `code de l'ancien onglet retiré : ${mort}`);
  }
  assert.match(EF, /Historique 31\/12\/25 → 31\/05\/26 conservé en base \(ancien tableau saisi à la main\)/);
});

test("2b. Le bloc etats_financiers garde son historique : la sauvegarde ne remplace que months et achat", () => {
  const debut = EF.indexOf("const save = async () => {");
  assert.ok(debut > 0);
  const corps = EF.slice(debut, EF.indexOf("const updateField", debut));
  // Relecture du bloc en base juste avant d'écrire, abandon si elle échoue.
  assert.match(corps, /\.from\("planning_config"\)\s*\.select\("value"\)\s*\.eq\("key", KEY\)/);
  assert.match(corps, /if \(erreurLecture\) \{[\s\S]{0,300}return;/);
  // Toutes les clés en base sont conservées ; seules months et achat sont remplacées.
  assert.match(corps, /value: \{ \.\.\.\(blocEnBase\?\.value \|\| \{\}\), months, achat \}/);
  assert.ok(!/avancement/.test(corps), "la sauvegarde ne touche pas à l'historique « avancement »");
  // Une seule écriture dans toute la page.
  assert.equal((EF.match(/\.(upsert|insert|update|delete)\(/g) || []).length, 1, "une seule écriture");
  // Le PDF de synthèse ne reprend plus l'ancien tableau.
  assert.ok(!/section-title">Avancement de chantier/.test(EF));
});

test("3. Mêmes actions : PDF, Sauvegarder, état de la sauvegarde", () => {
  assert.match(EF, /onClick=\{imprimerSynthese\}/);
  assert.match(EF, /onClick=\{save\}\s*disabled=\{saving \|\| !dirty\}/);
  assert.match(EF, /Modifications non sauvegardées/);
  assert.match(EF, /Enregistré à/);
  assert.equal((EF.match(/onClick=\{save\}/g) || []).length, 1, "un seul bouton Sauvegarder");
});

test("4. Calculs des frais généraux inchangés", () => {
  assert.match(EF, /const totalFG = parsed\.reduce\(\(s, p\) => s \+ p\.fg, 0\);/);
  assert.match(EF, /const tauxHoraire = moyH > 0 \? moyFG \/ moyH : 0;/);
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} cas réussis`);
if (echecs) process.exit(1);
