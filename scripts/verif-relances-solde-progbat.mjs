// Vérifie la tâche 6 du projet « relances-cycle-vie-responsables » : l'étape
// « Facture de solde » du cycle de vie voit aussi les factures ProGBat
// RATTACHÉES à l'échéance « solde » (décision de François du 17/12/2026).
//   - une seule fonction fabrique les échéances vues par les étapes
//     (facturationEtapesCycleVie, cycleVie.mjs) : fiche chantier, relances et
//     tâche planifiée l'utilisent ;
//   - aucune devinette : une facture ProGBat non rattachée ne compte pas ;
//     avoir, document d'annulation, facture annulée non plus ;
//   - les montants du bloc Facturation (calcul manuel, en HT) ne bougent pas ;
//   - factures non lues → « non lue », jamais « pas émise » ;
//   - les autres échéances (situations) gardent leur comportement.
// Aucun réseau, aucune base : exemples issus des tests, données fictives.
//   node scripts/verif-relances-solde-progbat.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getEtape, evaluerEtape, etatSoldeChantier, facturationEtapesCycleVie, LIGNES_ETAPE_AVEC_PROGBAT,
} from "../src/Renovation/cycleVie.mjs";
import { referencesRelances, construireDossiersRelances } from "../src/Renovation/relancesCycleVie.mjs";
import { etatFacturation, ECHEANCIER_DEFAUT } from "../src/Renovation/facturationClient.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*(\/\/|--)/.test(l)).join("\n");

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// Exemple issu des tests, données fictives.
const ETAPE = getEtape("facture_solde");
const pg = (extra = {}) => ({
  id: "p1", chantier_id: "c1", ligne_id: "solde", source: "progbat", progbat_type: "bill", statut: "emise",
  numero: "FAC-FICTIVE-1", montant_ttc: 1200, montant_ht: null, date_facture: "2026-11-10", progbat_bill_id: 42, ...extra,
});
const manuelle = (extra = {}) => ({ id: "m1", chantier_id: "c1", ligne_id: "solde", source: "manuel", statut: "emise", numero: "M-1", date_facture: "2026-11-05", montant_ht: 100, ...extra });
const etat = (factures = []) => etatFacturation({ echeancier: ECHEANCIER_DEFAUT, factures: factures.filter((f) => f.source === "manuel"), montantReference: 2000 });
const carte = (factures) => facturationEtapesCycleVie({ etat: etat(factures), factures });

await test("1. facture ProGBat rattachée au solde : l'étape « Facture de solde » est validée, raison claire", () => {
  assert.deepEqual([...LIGNES_ETAPE_AVEC_PROGBAT], ["solde"]);
  const ev = evaluerEtape(ETAPE, { facturation: carte([pg()]) });
  assert.equal(ev.fait, true);
  assert.match(ev.raison, /Facture ProGBat FAC-FICTIVE-1 émise le 10\/11\/2026, rattachée à l'échéance « Facture de solde »/);
  // Avant la tâche 6 (factures manuelles seules) : non émise.
  const avant = evaluerEtape(ETAPE, { facturation: Object.fromEntries(etat([pg()]).lignes.map((l) => [l.id, l])) });
  assert.equal(avant.fait, false);
});

await test("2. aucune devinette : non rattachée, avoir, annulation, annulée → l'étape reste « non émise »", () => {
  for (const [nom, f] of [
    ["non rattachée", pg({ ligne_id: null })],
    ["rattachée à une autre échéance", pg({ ligne_id: "situation_1" })],
    ["avoir", pg({ progbat_type: "bill-credit", montant_ttc: -1200 })],
    ["document d'annulation", pg({ progbat_situation_number: -42 })],
    ["annulée", pg({ statut: "annulee" })],
  ]) {
    assert.equal(evaluerEtape(ETAPE, { facturation: carte([f]) }).fait, false, nom);
  }
});

await test("3. facture manuelle déjà émise : rien ne change ; montants du bloc Facturation intacts", () => {
  const avecManuelle = carte([manuelle(), pg()]);
  const ref = etat([manuelle(), pg()]).lignes.find((l) => l.id === "solde");
  assert.deepEqual(avecManuelle.solde, ref, "ligne manuelle émise : objet identique");
  const seulePg = carte([pg()]).solde;
  const refPg = etat([pg()]).lignes.find((l) => l.id === "solde");
  for (const k of ["montantAttendu", "montantEmis", "montantEncaisse", "ecart", "pct", "nom"]) assert.deepEqual(seulePg[k], refPg[k], k);
});

await test("4. autres échéances (situations) : comportement inchangé, même avec une facture ProGBat rattachée", () => {
  const f = pg({ ligne_id: "situation_1" });
  const c = carte([f]);
  assert.deepEqual(c.situation_1, etat([f]).lignes.find((l) => l.id === "situation_1"));
  assert.notEqual(c.situation_1.statut, "emise");
});

await test("5. factures non lues → « non lue », jamais « pas émise » ; relance solde impossible, pas envoyée", () => {
  const c = facturationEtapesCycleVie({ etat: etat([]), factures: null });
  const ev = evaluerEtape(ETAPE, { facturation: c });
  assert.equal(ev.fait, false);
  assert.match(ev.raison, /non lues/);
  const s = etatSoldeChantier({ facturation: c });
  assert.equal(s.charge, false);
  const refs = referencesRelances({ etats: { reception_pv: { fait: true, donnees: { date: "2026-11-02" } } }, solde: s });
  assert.match(refs.solde_non_emis.impossible, /non lue/);
  assert.equal(facturationEtapesCycleVie({ etat: null, factures: [] }), null);
  // Facture manuelle émise : connue même sans les factures ProGBat.
  assert.equal(evaluerEtape(ETAPE, { facturation: facturationEtapesCycleVie({ etat: etat([manuelle()]), factures: null }) }).fait, true);
});

await test("6. règlement du solde ProGBat : règlements ProGBat (règle de l'acompte) ; date d'émission = date de la facture", () => {
  const c = carte([pg()]);
  const nonRegle = etatSoldeChantier({ facturation: c, reglements: [] });
  assert.equal(nonRegle.emise, true);
  assert.equal(nonRegle.emiseLe, "2026-11-10");
  assert.equal(nonRegle.regle, false);
  assert.equal(nonRegle.billId, 42);
  const regle = etatSoldeChantier({ facturation: c, reglements: [{ id: "r1", facture_id: "p1", montant: 1200, annule: false }] });
  assert.equal(regle.regle, true);
});

await test("7. relance et tâche planifiée : même verdict que l'étape (construireDossiersRelances)", () => {
  const dossiers = construireDossiersRelances({
    chantiers: [{ id: "c1", nom: "Chantier fictif" }],
    lignesCycleVie: [{ chantier_id: "c1", etape_id: "reception_pv", etat: { fait: true, donnees: { date: "2026-11-02" } } }],
    factures: [pg()],
  });
  assert.equal(dossiers[0].solde_non_emis.termine, true, "solde émis dans ProGBat : plus de relance « pas émis »");
  assert.equal(dossiers[0].solde_non_regle.reference, "2026-11-10");
  assert.equal(dossiers[0].solde_non_regle.termine, false);
  assert.equal(dossiers[0].solde_non_regle.billId, 42);
});

await test("8. branchements : une seule fonction, utilisée par la fiche et les relances ; journal des MAJ", () => {
  const page = sansCommentaires(lire("src/Renovation/PageChantiers.jsx"));
  assert.match(page, /facturationEtapesCycleVie\(\{ etat: etatFact, factures: /);
  assert.match(page, /facturation: facturationCV, \/\/ signal/);
  assert.doesNotMatch(page, /facturationParLigne\(etatFact\)/, "plus de carte manuelle seule pour les étapes");
  const rel = sansCommentaires(lire("src/Renovation/relancesCycleVie.mjs"));
  assert.match(rel, /facturationEtapesCycleVie\(\{/);
  assert.doesNotMatch(rel, /facturationParLigne\(/);
  const cron = sansCommentaires(lire("api/_cron/cron-relances-cycle-vie.js"));
  assert.match(cron, /chantier_factures_client", "[^"]*ligne_id[^"]*source[^"]*progbat_situation_number/);
  assert.match(lire("src/Renovation/journalMaj.js"), /factures ProGBat/);
});

console.log(`\n${n} vérifications de l'étape « Facture de solde » avec ProGBat passées (exemples issus des tests, données fictives).`);
