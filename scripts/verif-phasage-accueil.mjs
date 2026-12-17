#!/usr/bin/env node
// Vérifie la nouvelle présentation du haut de page du « Phasage »
// (PhasageV2.jsx), demande de François du 05/12/2026 :
//  - écran : bandeau MobileHero (titre, chantier, état de la sauvegarde,
//    sélecteur de chantier) et vues en pastilles MobileTabs ;
//  - RIEN NE CHANGE fonctionnellement : mêmes cinq vues, mêmes boutons
//    (PDF, Préparer le chantier, Hors devis, Suivi direction, Importer un
//    devis), même sélecteur, cartes de chiffres inchangées.
// Lecture des fichiers source uniquement : aucun réseau, aucune base.
//   node scripts/verif-phasage-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
const P = sansCommentaires(lire("src/Renovation/PhasageV2.jsx"));
const haut = P.slice(P.indexOf("<MobileHero "), P.indexOf("</MobileHero>"));

test("1. Bandeau : titre, état de la sauvegarde, sélecteur de chantier", () => {
  assert.ok(haut.length > 0, "bandeau présent");
  assert.match(haut, /title="Phasage"/);
  assert.match(haut, /\{statusLbl\}/);
  assert.match(haut, /onChange=\{e => setChantierId\(e\.target\.value\)\}/);
  // Liste des chantiers partagée avec l'en-tête téléphone (tâche 1 du projet
  // « Phasage utilisable sur téléphone », 17/12/2026).
  assert.match(haut, /\{optionsChantiers\}/);
  assert.match(P, /const optionsChantiers = \([\s\S]*?— Sélectionner un chantier —/);
});

test("2. Vues en pastilles : les cinq mêmes vues", () => {
  assert.match(haut, /<MobileTabs /);
  assert.match(haut, /value=\{viewMode\} onChange=\{setViewMode\}/);
  // Liste des vues partagée avec le menu « ⋯ » du téléphone (17/12/2026).
  assert.match(haut, /tabs=\{VUES_PHASAGE\}/);
  const vues = P.slice(P.indexOf("const VUES_PHASAGE = ["), P.indexOf("];", P.indexOf("const VUES_PHASAGE = [")));
  for (const [id, label] of [["list", "Liste"], ["chrono", "Chronologique"], ["rang", "Rang"], ["gantt", "Gantt"], ["previsionnel", "Prévisionnel"]]) {
    assert.ok(new RegExp(`id: "${id}",\\s+icon: \\w+,\\s+label: "${label}"`).test(vues), label);
  }
});

test("3. Mêmes boutons d'action, une seule fois chacun", () => {
  for (const [motif, nom] of [
    [/onClick=\{exporterPdfVue\}/g, "PDF"],
    [/onClick=\{\(\) => setPreparationOuverte\(true\)\}/g, "Préparer le chantier"],
    [/onClick=\{\(\) => setHorsDevisOuvert\(true\)\}/g, "Hors devis"],
    [/onClick=\{\(\) => setShowSuiviDirection\(true\)\}/g, "Suivi direction"],
    [/onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}/g, "Importer un devis"],
  ]) assert.equal((haut.match(motif) || []).length, 1, nom);
  assert.match(haut, /<input ref=\{fileInputRef\} type="file" accept="\.xlsx,\.xls,\.csv" onChange=\{onFilePicked\}/);
  // Export PDF de la vue : même choix qu'avant, désormais partagé avec le
  // menu « ⋯ » du téléphone (17/12/2026).
  assert.match(P, /const exporterPdfVue = viewMode === "gantt" \? exportGanttPDF : viewMode === "previsionnel" \? exportPrevisionnelPDF : viewMode === "chrono" \? exportChronoPDF : viewMode === "rang" \? exportRangPDF : exportRapportPDF;/);
});

test("4. Cartes de chiffres inchangées (même source)", () => {
  assert.match(P, /FAMILLES_DETAIL_KPI\.map\(/);
  assert.match(P, /\{cartesKpi\.venduHT\}/);
  assert.match(P, /\{cartesKpi\.budgetRestant\}/);
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} cas réussis`);
if (echecs) process.exit(1);
