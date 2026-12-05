#!/usr/bin/env node
// Vérifie l'organisation des cartes de chiffres de la page Phasage
// (src/Renovation/phasageKpi.mjs, tâche 9 du projet « Refonte de la page
// Opération et de la fiche chantier »). Aucun réseau, aucune base : les
// montants testés sont des DONNÉES FICTIVES.
//   node scripts/verif-phasage-kpi.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CARTES_PHASAGE, CARTES_PRINCIPALES, FAMILLES_DETAIL, CLE_DETAIL_OUVERT,
  lireDetailOuvert, cartesManquantes, ecartMarges, santeEcartMarges,
} from "../src/Renovation/phasageKpi.mjs";

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

test("les 16 cartes d'origine sont recensées", () => {
  assert.equal(Object.keys(CARTES_PHASAGE).length, 16);
});

test("aucune carte d'origine perdue : toutes figurent dans le détail", () => {
  assert.deepEqual(cartesManquantes(), []);
});

test("aucune carte en double dans le détail, aucune clé inconnue", () => {
  const toutes = FAMILLES_DETAIL.flatMap(f => f.cartes);
  assert.equal(new Set(toutes).size, toutes.length);
  for (const c of toutes) assert.ok(c in CARTES_PHASAGE, `clé inconnue : ${c}`);
});

test("rangée principale : exactement 4 cartes, reprenant des cartes existantes", () => {
  assert.equal(CARTES_PRINCIPALES.length, 4);
  for (const p of CARTES_PRINCIPALES) for (const c of p.reprend) assert.ok(c in CARTES_PHASAGE, c);
});

test("familles du détail : Prévu au devis, Dépensé, Marges, Heures", () => {
  assert.deepEqual(FAMILLES_DETAIL.map(f => f.titre), ["Prévu au devis", "Dépensé", "Marges", "Heures"]);
  const fam = Object.fromEntries(FAMILLES_DETAIL.map(f => [f.cle, f.cartes]));
  for (const c of ["moPrev", "matPrev", "margePrev"]) assert.ok(fam.prevu.includes(c), c);
  for (const c of ["moReel", "trajets", "indirect", "matReel", "fg", "materiauxEnAvance", "budgetRestant"]) assert.ok(fam.depense.includes(c), c);
  for (const c of ["margeAvancement", "margeATerminaison", "margeProbable"]) assert.ok(fam.marges.includes(c), c);
});

test("dépliant fermé par défaut", () => {
  assert.equal(lireDetailOuvert(null), false);
  assert.equal(lireDetailOuvert(undefined), false);
  assert.equal(lireDetailOuvert("0"), false);
  assert.equal(lireDetailOuvert("1"), true);
  assert.equal(CLE_DETAIL_OUVERT, "p2_kpi_detail_ouvert");
});

test("écart des marges = probable − prévue (données fictives)", () => {
  assert.equal(ecartMarges({ margePrev: 12000, margeProbable: 9500 }), -2500);
  assert.equal(ecartMarges({ margePrev: 8000, margeProbable: 8000 }), 0);
});

test("écart inconnu quand une marge manque : jamais 0", () => {
  assert.equal(ecartMarges({ margePrev: 12000, margeProbable: 9500, margeProbableRenseigne: false }), null);
  assert.equal(ecartMarges({ margePrev: 12000, margePrevRenseigne: false, margeProbable: 9500 }), null);
  assert.equal(ecartMarges({ margePrev: null, margeProbable: 9500 }), null);
  assert.equal(ecartMarges({ margePrev: 100, margeProbable: NaN }), null);
  assert.equal(ecartMarges(), null);
  assert.equal(santeEcartMarges(null, 1000), "inconnu");
});

test("santé de l'écart : vert / orange / rouge", () => {
  assert.equal(santeEcartMarges(500, 9000), "bon");
  assert.equal(santeEcartMarges(0, 9000), "bon");
  assert.equal(santeEcartMarges(-2500, 9500), "attention");
  assert.equal(santeEcartMarges(-15000, -3000), "alerte");
});

test("PhasageV2.jsx affiche chaque carte d'origine et lit les familles du module", () => {
  const src = readFileSync(new URL("../src/Renovation/PhasageV2.jsx", import.meta.url), "utf8");
  const debut = src.indexOf("const cartesKpi = {");
  assert.ok(debut > 0, "objet cartesKpi introuvable");
  const bloc = src.slice(debut, src.indexOf("const carteCibleEtPrime", debut));
  for (const c of Object.keys(CARTES_PHASAGE)) {
    assert.ok(new RegExp(`\\n\\s+${c}: `).test(bloc), `carte ${c} absente de cartesKpi`);
  }
  assert.ok(src.includes("FAMILLES_DETAIL_KPI.map("), "le détail doit parcourir FAMILLES_DETAIL");
  // Chaque carte garde son clic d'origine (KpiDetailModal ou modale dédiée).
  for (const clic of ['setKpiDetail("vendu")', 'setKpiDetail("mo_prev")', 'setKpiDetail("commandes_prev")',
    'setKpiDetail("marge_prev")', 'setKpiDetail("heures")', "setMoisModal(true)", 'setKpiDetail("mo")',
    'setKpiDetail("trajet")', 'setKpiDetail("indirect")', "setMatKpiModal(true)", 'setKpiDetail("fg")',
    'setKpiDetail("marge_avancement")', 'setKpiDetail("marge_terminaison")', "setMargesLotsOuvert(true)",
    'setKpiDetail("mat_avance")', 'setKpiDetail("budget")']) {
    assert.ok(bloc.includes(clic), `clic manquant : ${clic}`);
  }
});

let ok = 0, ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); ok++; console.log(`  ok  ${nom}`); }
  catch (e) { ko++; console.error(`  KO  ${nom}\n      ${e.message}`); }
}
console.log(`\n${ok} ok, ${ko} KO`);
if (ko > 0) process.exit(1);
