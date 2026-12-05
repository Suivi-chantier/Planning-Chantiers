// Vérifie la courbe « Production générée (relevés) » du diagramme financier.
// Aucun réseau, aucune base : exemples issus des tests, données fictives.
//   node scripts/verif-production-generee.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CLE_PRODUCTION, serieProductionGeneree, consoliderProductionGeneree,
  ajouterProductionAuGraphe, texteMoisIncomplets,
} from "../src/Renovation/productionGeneree.mjs";
import { fusionnerSeriesPourGraphe } from "../src/Renovation/diagrammeFinancier.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }
const sansNaN = (v) => JSON.stringify(v, (k, x) => {
  if (typeof x === "number") assert.ok(Number.isFinite(x), `nombre non fini sur « ${k} »`);
  return x;
});

test("1. module pur : ni Supabase, ni horloge ; façade .js présente", () => {
  const s = lire("src/Renovation/productionGeneree.mjs");
  assert.ok(!/(?:\bimport\b|\bfrom\b)[^\n]*supabase/i.test(s), "aucun import Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(/.test(s), "aucun accès base");
  assert.match(lire("src/Renovation/productionGeneree.js"), /export \* from "\.\/productionGeneree\.mjs"/);
});

test("2. dernier relevé du mois retenu (pas le plus haut, pas le premier)", () => {
  const s = serieProductionGeneree([
    { date_releve: "2026-09-03", production_cumulee: "900" },
    { date_releve: "2026-09-30", production_cumulee: "1500.5", avancement: 15 },
    { date_releve: "2026-09-15", production_cumulee: "2000" },
    { date_releve: "2026-10-31", production_cumulee: 4000, avancement: 40 },
  ]);
  assert.equal(s.renseigne, true);
  assert.deepEqual(s.points.map((p) => [p.mois, p.cumul, p.date]), [
    ["2026-09", 1500.5, "2026-09-30"], ["2026-10", 4000, "2026-10-31"],
  ]);
  sansNaN(s);
});

test("3. mois sans relevé = trou (null), jamais 0 ni report", () => {
  const s = serieProductionGeneree([
    { date_releve: "2026-07-31", production_cumulee: 100 },
    { date_releve: "2026-10-31", production_cumulee: 900 },
  ]);
  assert.deepEqual(s.points.map((p) => [p.mois, p.cumul]), [
    ["2026-07", 100], ["2026-08", null], ["2026-09", null], ["2026-10", 900],
  ]);
  assert.deepEqual(s.trous, ["2026-08", "2026-09"]);
  const rows = ajouterProductionAuGraphe([], s);
  assert.equal(rows.find((r) => r.mois === "2026-08")[CLE_PRODUCTION], null);
});

test("4. relevé à production vide (avancement inconnu) : ignoré ; aucun relevé → non renseigné", () => {
  const s = serieProductionGeneree([
    { date_releve: "2026-09-29", production_cumulee: 700 },
    { date_releve: "2026-09-30", production_cumulee: null },
  ]);
  assert.equal(s.points[0].cumul, 700);
  assert.equal(serieProductionGeneree([]).renseigne, false);
  assert.equal(serieProductionGeneree([{ date_releve: "2026-09-30", production_cumulee: null }]).renseigne, false);
  assert.equal(serieProductionGeneree(null).renseigne, false);
});

test("5. relevé reconstitué : lisible mais signalé", () => {
  const s = serieProductionGeneree([
    { date_releve: "2026-09-30", production_cumulee: 700, warnings: [{ code: "reconstitue" }] },
  ]);
  assert.equal(s.points[0].reconstitue, true);
  assert.equal(s.reconstitue, true);
});

test("6. opération : somme des logements les mois complets uniquement", () => {
  const a = serieProductionGeneree([
    { date_releve: "2026-07-31", production_cumulee: 10 },
    { date_releve: "2026-08-31", production_cumulee: 100 },
    { date_releve: "2026-09-30", production_cumulee: 300 },
  ]);
  const b = serieProductionGeneree([
    { date_releve: "2026-08-31", production_cumulee: 50 },
    { date_releve: "2026-09-30", production_cumulee: 80.25 },
  ]);
  const c = serieProductionGeneree([]);
  const op = consoliderProductionGeneree([
    { chantierId: "a", nom: "A", serie: a }, { chantierId: "b", nom: "B", serie: b }, { chantierId: "c", nom: "C", serie: c },
  ]);
  assert.equal(op.renseigne, true);
  assert.deepEqual(op.points.map((p) => [p.mois, p.cumul]), [["2026-07", null], ["2026-08", 150], ["2026-09", 380.25]]);
  assert.deepEqual(op.moisIncomplets.map((m) => [m.mois, m.manquants]), [["2026-07", ["B"]]]);
  assert.deepEqual(op.sansReleve.map((x) => x.nom), ["C"]);
  assert.match(texteMoisIncomplets(op.moisIncomplets), /juillet 2026 \(sans relevé : B\)/);
  sansNaN(op);
});

test("7. opération : trou d'un logement en cours = trou de l'opération ; logement terminé garde sa production finale", () => {
  const a = serieProductionGeneree([
    { date_releve: "2026-08-31", production_cumulee: 100, avancement: 100 },
  ]);
  const b = serieProductionGeneree([
    { date_releve: "2026-08-31", production_cumulee: 40, avancement: 40 },
    { date_releve: "2026-10-31", production_cumulee: 90, avancement: 90 },
  ]);
  const op = consoliderProductionGeneree([{ chantierId: "a", nom: "A", serie: a }, { chantierId: "b", nom: "B", serie: b }]);
  assert.deepEqual(op.points.map((p) => [p.mois, p.cumul]), [["2026-08", 140], ["2026-09", null], ["2026-10", 190]]);
  assert.deepEqual(op.moisIncomplets.map((m) => m.manquants), [["B"]]);
  assert.equal(consoliderProductionGeneree([]).renseigne, false);
});

test("8. ajout au graphe : les autres courbes ne changent pas", () => {
  const reelles = {
    depenses: { renseigne: true, points: [{ mois: "2026-08", cumul: 10 }, { mois: "2026-10", cumul: 30 }] },
    recettes: { renseigne: false, points: [] },
    valeurGeneree: { renseigne: false, points: [] },
  };
  const rows = fusionnerSeriesPourGraphe({ reelles, reference: null });
  const prod = serieProductionGeneree([
    { date_releve: "2026-07-31", production_cumulee: 5 },
    { date_releve: "2026-08-31", production_cumulee: 20 },
    { date_releve: "2026-11-30", production_cumulee: 60 },
  ]);
  const avec = ajouterProductionAuGraphe(rows, prod);
  // Mois existants : valeurs des 6 courbes strictement identiques.
  rows.forEach((r) => {
    const r2 = avec.find((x) => x.mois === r.mois);
    for (const k of Object.keys(r)) assert.deepEqual(r2[k], r[k], `${r.mois} / ${k}`);
  });
  // Mois ajoutés : null avant le premier point des dépenses, report ensuite
  // (même règle que fusionnerSeriesPourGraphe).
  assert.equal(avec.find((x) => x.mois === "2026-07").depReel, null);
  assert.equal(avec.find((x) => x.mois === "2026-11").depReel, 30);
  assert.deepEqual(avec.map((x) => [x.mois, x[CLE_PRODUCTION]]), [
    ["2026-07", 5], ["2026-08", 20], ["2026-09", null], ["2026-10", null], ["2026-11", 60],
  ]);
  // Sans production : mêmes lignes, courbe vide.
  const sans = ajouterProductionAuGraphe(rows, serieProductionGeneree([]));
  assert.equal(sans.length, rows.length);
  assert.ok(sans.every((x) => x[CLE_PRODUCTION] === null));
  sansNaN(avec);
});

test("9. le graphique et les deux pages branchent la courbe", () => {
  const chart = lire("src/Renovation/DiagrammeFinancierChart.jsx");
  assert.match(chart, /prodReel/);
  assert.match(chart, /connectNulls=\{false\}/);
  for (const f of ["src/Renovation/PageChantiers.jsx", "src/Renovation/PageOperations.jsx"]) {
    const s = lire(f);
    assert.match(s, /chantier_releves_journaliers/, `${f} : lit les relevés journaliers`);
    assert.match(s, /production_cumulee/, `${f} : lit la colonne déjà écrite`);
    assert.match(s, /ajouterProductionAuGraphe/, `${f} : courbe ajoutée au graphe`);
  }
});

console.log(`\n${n} vérifications « Production générée » OK`);
