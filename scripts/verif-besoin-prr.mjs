#!/usr/bin/env node
// Vérifie l'onglet « Analyse financière » des États financiers (Besoin PRR),
// demande de Matthieu du 14/12/2026 :
//  - avec les valeurs du classeur « Analyse financière PRR – version
//    éditable », le calcul retombe exactement sur les montants affichés par
//    le classeur (valeurs relevées dans le fichier Excel, pas des fixtures) ;
//  - une hypothèse modifiée se répercute (productivité, salarié retiré) ;
//  - une division impossible s'affiche « — », jamais 0 ;
//  - l'écran lit le module de calcul, enregistre sous la clé besoin_prr et
//    ne touche pas au bloc etats_financiers.
// Aucun réseau, aucune base.   node scripts/verif-besoin-prr.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculerBesoinPrr, HYPOTHESES_CLASSEUR, normaliserHypotheses } from "../src/Renovation/besoinPrr.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.01, `${msg} : ${a} ≠ ${b}`);
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

test("1. Valeurs du classeur : masse salariale, charges, seuil", () => {
  const r = calculerBesoinPrr(null);
  proche(r.masse.masseProd, 26962.252664393778, "Équipe prod (Masse Salariale F17)");
  proche(r.masse.masseNonProd, 10522.231594500001, "Équipe non prod (F18)");
  proche(r.charges.fraisVariables.mois, 53968.68425889377, "Frais variables (PRR B13)");
  proche(r.charges.fraisGeneraux.mois, 8245.78, "Frais généraux (PRR B14)");
  proche(r.charges.totalFrais.mois, 62214.46425889377, "Total frais (B15)");
  proche(r.charges.horsCollaborateurs.mois, 9733.979999999996, "Hors collaborateurs (B16)");
  proche(r.charges.totalSansMateriaux.mois, 47218.46425889377, "Sans matériaux (B17)");
  proche(r.charges.totalSansMateriaux.jour, 2179.313735025866, "Sans matériaux / jour (C17)");
  proche(r.charges.totalSansMateriaux.heure, 349.24899599773494, "Sans matériaux / heure (D17)");
  proche(r.charges.totalFrais.semaine, 14357.184059744717, "Total frais / semaine (Besoin D7)");
  proche(r.seuilHoraire, 43.65612449971687, "Seuil €/h (E17)");
  proche(r.unites.heuresProductivesTotales, 1081.6, "Heures productives totales (Besoin L2)");
});

test("2. Valeurs du classeur : CA à produire (onglet Besoin PRR)", () => {
  const r = calculerBesoinPrr(HYPOTHESES_CLASSEUR);
  proche(r.ca.caMainOeuvre.mois, 66105.84996245128, "CA C13");
  proche(r.ca.caMainOeuvre.semaine, 15255.196145181066, "CA D13");
  proche(r.ca.caMainOeuvre.jour, 3051.0392290362124, "CA E13");
  proche(r.ca.caMainOeuvre.heure, 488.9485943968289, "CA F13");
  proche(r.ca.caMainOeuvre.annee, 793270.1995494154, "CA G13");
  proche(r.ca.margeHorsMateriaux.mois, 18887.385703557506, "Marge C14");
  proche(r.ca.margeMateriaux.mois, 4948.68, "Marge matériaux C15");
  proche(r.ca.caHorsRefacturation.mois, 71054.52996245128, "Total CA C16");
  proche(r.ca.caAvecMateriaux.mois, 86050.52996245128, "CA avec matériaux C17");
  proche(r.ca.caAvecMateriaux.jour, 3971.5629213439047, "CA avec matériaux E17");
  proche(r.ca.caAvecMateriaux.annee, 1032606.3595494154, "CA avec matériaux G17");
  proche(r.prixVenteHoraire, 61.118574299603615, "Prix de vente / h (F19)");
  proche(r.parCollaborateur.caAvecMateriaux.mois, 10756.31624530641, "CA / collab C23");
  proche(r.equipes.caEquipe2, 21512.63249061282, "Équipe de 2 (G26)");
  proche(r.equipes.ca3Equipes, 64537.89747183846, "3 équipes (G25)");
});

test("3. Valeurs du classeur : chantiers types (Hypothèses section E)", () => {
  const r = calculerBesoinPrr(null);
  const attendu = {
    dupre1: [79.93485342019544, 11137.569778586922, 5776.597690021688],
    dupre2: [116.74700145723574, 13040.874266760518, 9925.223973464723],
    ritzenthaler: [73.83458646616542, 8027.470883075313, 3382.459236305438],
    ferreux: [123.95663956639567, 14815.445029802238, 11593.623041723133],
    loire_auction: [44.76377952755905, 281.344377071915, -4154.1178720993175],
  };
  for (const c of r.chantiersTypes) {
    const [h, s, e] = attendu[c.id];
    proche(c.prixNetHeure, h, `${c.nom} prix net / h`);
    proche(c.margeVsSeuil, s, `${c.nom} marge vs seuil`);
    proche(c.ecartVsCible, e, `${c.nom} écart vs cible`);
  }
});

test("4. Une hypothèse modifiée se répercute", () => {
  const h = normaliserHypotheses(null);
  h.parametres.tauxProductivite = 0.75;
  const r = calculerBesoinPrr(h);
  // Le tarif horaire reste calé sur la productivité de référence (80 %).
  proche(r.prixVenteHoraire, 61.118574299603615, "tarif inchangé");
  assert.ok(r.seuilHoraire > 43.66, "le seuil monte quand la productivité baisse");
  const h2 = normaliserHypotheses(null);
  h2.salaries = h2.salaries.filter((s) => s.id !== "w");
  const r2 = calculerBesoinPrr(h2);
  assert.equal(r2.unites.nbProductifs, 7);
  assert.ok(r2.masse.masseSalariale < 37484.48);
});

test("5. Une impossibilité reste visible (null, jamais 0)", () => {
  const h = normaliserHypotheses(null);
  h.salaries = h.salaries.filter((s) => !s.productif);
  const r = calculerBesoinPrr(h);
  assert.equal(r.seuilHoraire, null, "aucun productif : seuil non calculable");
  assert.equal(r.prixVenteHoraire, null);
  const h2 = normaliserHypotheses(null);
  h2.parametres.productiviteReference = 0;
  assert.equal(calculerBesoinPrr(h2).ca.caAvecMateriaux.mois, null);
});

test("6. Écran : module de calcul unique, clé besoin_prr, bloc etats_financiers intouché", () => {
  const O = lire("src/Renovation/OngletAnalyseFinancierePrr.jsx");
  assert.match(O, /from "\.\/besoinPrr\.js"/);
  assert.match(O, /const CLE = "besoin_prr";/);
  assert.ok(!O.includes("etats_financiers"), "n'écrit pas dans le bloc des autres onglets");
  assert.match(O, /Valeurs du classeur Excel, pas encore enregistrées/);
  const EF = lire("src/Renovation/EtatsFinanciers.jsx");
  assert.match(EF, /activeTab === "analyse_financiere" && \(\s*<OngletAnalyseFinancierePrr T=\{T\} acc=\{acc\} \/>/);
  assert.equal(lire("src/Renovation/besoinPrr.js").trim(), 'export * from "./besoinPrr.mjs";');
  const M = lire("src/Renovation/besoinPrr.mjs");
  assert.ok(!/supabase|Date\.now|new Date/.test(M), "module pur");
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log("✓", nom); } catch (e) { ko++; console.error("✗", nom, "\n ", e.message); }
}
if (ko) { console.error(`${ko} échec(s)`); process.exit(1); }
console.log("Besoin PRR : tout est conforme.");
