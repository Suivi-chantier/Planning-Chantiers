#!/usr/bin/env node
// Vérifie la nouvelle présentation de « Commandes à passer »
// (PagePlanningCommandes.jsx) et « Heures des salariés » (HeuresSalaries.jsx),
// demande de François du 05/12/2026 :
//  - module pur accueilHeuresSalaries.mjs : cases du bandeau = mêmes chiffres
//    qu'avant (total des pointages de la période, effectif pointé, CR non
//    validés) ; « … » pendant le chargement, jamais 0 ;
//  - écrans : bandeau MobileHero + pastilles MobileTabs ;
//  - RIEN NE CHANGE fonctionnellement : mêmes calculs, mêmes boutons, page
//    Heures toujours en lecture seule.
// Module pur et fichiers source (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-commandes-heures-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const H = await import("../src/Renovation/accueilHeuresSalaries.mjs");

// fmtH de HeuresSalaries.jsx (avant le 05/12/2026), recopié tel quel.
function fmtHAncien(h) {
  const v = Math.round((parseFloat(h) || 0) * 100) / 100;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

// Exemples issus des tests, données fictives.
const CR = [{ id: 1, ouvrier: "OUVRIER FICTIF A", date: "2026-11-03" }, { id: 2, ouvrier: "OUVRIER FICTIF B", date: "2026-11-03" }, { id: 3, ouvrier: "OUVRIER FICTIF A", date: "2026-11-05" }];

test("1. Heures : même format qu'avant (« Heures du mois » = fmtH(total) h)", () => {
  for (const v of [0, 8, 7.5, 151.67, 12.345, "39", null, 0.1 + 0.2]) assert.equal(H.fmtHSalaries(v), fmtHAncien(v));
  const t = H.tuilesHeuresSalaries({ vue: "mois", totalHeures: 151.67, effectif: 4, crNonValides: [] });
  const c = Object.fromEntries(t.map(x => [x.cle, x]));
  assert.equal(c.heures.libelle, "Heures du mois");
  assert.equal(c.heures.valeur, `${fmtHAncien(151.67)} h`);
  assert.equal(c.effectif.libelle, "Effectif pointé");
  assert.equal(c.effectif.valeur, "4");
  assert.equal(H.libelleHeuresPeriode("semaine"), "Heures de la semaine");
  assert.equal(H.libelleHeuresPeriode("jour"), "Heures du jour");
});

test("2. CR à valider : même comptage que le bandeau mensuel (CR et jours distincts)", () => {
  const c = Object.fromEntries(H.tuilesHeuresSalaries({ vue: "mois", totalHeures: 10, effectif: 2, crNonValides: CR }).map(x => [x.cle, x]));
  assert.equal(c.cr_a_valider.valeur, "3");
  assert.match(c.cr_a_valider.sous, /^2 jours concernés/);
  assert.equal(c.cr_a_valider.ton, H.TONS_HEURES.ATTENTION);
  const ok = Object.fromEntries(H.tuilesHeuresSalaries({ vue: "mois", crNonValides: [] }).map(x => [x.cle, x]));
  assert.equal(ok.cr_a_valider.valeur, "0");
  assert.equal(ok.cr_a_valider.ton, H.TONS_HEURES.OK);
});

test("3. Chargement : « … » partout, jamais 0", () => {
  for (const t of H.tuilesHeuresSalaries({ vue: "mois", chargement: true, totalHeures: 0, effectif: 0, crNonValides: [] })) {
    assert.equal(t.valeur, "…", t.cle);
    assert.equal(t.ton, H.TONS_HEURES.NEUTRE, t.cle);
  }
});

test("4. Module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = sansCommentaires(lire("src/Renovation/accueilHeuresSalaries.mjs"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(/.test(src));
  assert.match(lire("src/Renovation/accueilHeuresSalaries.js"), /export \* from "\.\/accueilHeuresSalaries\.mjs";/);
});

const HS = sansCommentaires(lire("src/Renovation/HeuresSalaries.jsx"));
test("5. Heures des salariés : bandeau, pastilles, encart replié", () => {
  assert.match(HS, /<MobileHero/);
  assert.match(HS, /<MobileTabs/);
  assert.match(HS, /tuilesHeuresSalaries\(\{ vue, chargement: loading, totalHeures: totalMois, effectif: effectifActif, crNonValides \}\)/);
  assert.match(HS, /const totalMois\s+= useMemo\(\(\) => sumHeures\(pointages\), \[pointages\]\);/, "même total qu'avant");
  assert.match(HS, /<MobileSection [^>]*title="Comment lire cette page"/);
  assert.ok(!/<MobileSection [^>]*defaultOpen/.test(HS), "encart replié par défaut");
  assert.ok(!/<Kpi /.test(HS), "les chiffres ne sont plus affichés deux fois");
});

test("6. Heures des salariés : rien ne change (lecture seule, mêmes actions)", () => {
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(HS), "aucune écriture en base");
  for (const v of ['"jour"', '"semaine"', '"mois"']) assert.ok(HS.includes(`id: ${v}`), v);
  assert.match(HS, /onClick=\{\(\) => pasPeriode\(-1\)\}/);
  assert.match(HS, /onClick=\{\(\) => pasPeriode\(1\)\}/);
  assert.match(HS, /onClick=\{aujourdhui\}/);
  assert.match(HS, /onClick=\{\(\) => setDetail\(d => !d\)\}/);
  assert.match(HS, /onClick=\{onExport\}/);
  assert.match(HS, /Exporter le mois \(CSV\)/);
  assert.match(HS, /onGoToValidation\(crNonValides\[0\]\?\.date\)/);
});

const PC = sansCommentaires(lire("src/Renovation/PagePlanningCommandes.jsx"));
test("7. Commandes à passer : bandeau, chiffres et onglets en pastilles", () => {
  assert.match(PC, /<MobileHero /);
  assert.match(PC, /title="Commandes à passer"/);
  assert.match(PC, /<MobileTabs /);
  assert.match(PC, /\{ id: "ouvrage", label: "Par ouvrage"/);
  assert.match(PC, /\{ id: "demandes", label: "Demandes ouvriers"/);
  assert.ok(PC.includes('{ label: "Reste à commander HT (enveloppes des lots)", val: eur(stats.totalHt)'), "même chiffre, même libellé");
});

test("8. Commandes à passer : rien ne change (mêmes calculs, même bouton)", () => {
  assert.match(PC, /statsCommandesAPasser\(/);
  assert.match(PC, /modeleCommandesAPasser\(/);
  assert.match(PC, /onClick=\{\(\) => setVendrediOpen\(true\)\}/);
  assert.match(PC, /Commandes de la semaine/);
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} cas réussis`);
if (echecs) process.exit(1);
