#!/usr/bin/env node
// Vérifie la conversion prospect → client : pas de signature inventée, reprise sans doublon.
// Données : exemple issu des tests, données fictives (aucun prospect ni client réel).
//   node scripts/verif-invest-conversion-prospect.mjs
import assert from "node:assert/strict";
import { decisionConversion, clientIssuDe, chargesUtilesClient, champsProspectConverti } from "../src/Invest/conversionProspect.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

const prospect = { id: "p-1", nom: "Test", prenom: "Alice", telephone: "0600000000", email: "alice@example.test", budget_global: 250000, responsable: "Conseiller Test", objectif: "Locatif", zone_recherche: "Villetest", commentaire: "RAS", honoraires_estimes_ht: 6000 };

test("conversion ≠ signature : aucune charge utile client n'écrit date_signature", () => {
  const niveaux = chargesUtilesClient(prospect, { prospectId: "p-1", auteur: "Conseiller Test" });
  assert.equal(niveaux.length, 4);
  for (const [i, n] of niveaux.entries()) assert.ok(!("date_signature" in n), `niveau ${i}`);
});
test("le client créé porte le lien vers son prospect (sert à la reprise)", () => {
  const [complet] = chargesUtilesClient(prospect, { prospectId: "p-1", auteur: "x" });
  assert.equal(complet.strategie_data.prospect_id, "p-1");
  assert.equal(complet.statut, "actif");
  assert.equal(complet.budget, 250000);
});
test("le prospect converti ne reçoit jamais une date de signature du jour", () => {
  const c = champsProspectConverti({ clientId: "c-1", convertedAt: "2026-12-01T10:00:00Z", auteur: "x", dateSignatureExistante: undefined });
  assert.equal(c.date_signature, null);
  assert.equal(c.statut, "converti");
  assert.equal(c.converted_client_id, "c-1");
  assert.equal(champsProspectConverti({ clientId: "c-1", convertedAt: "t", auteur: "x", dateSignatureExistante: "2026-10-05" }).date_signature, "2026-10-05");
});
test("déjà converti avec fiche client existante : aucune création", () => {
  assert.deepEqual(decisionConversion({ prospect: { id: "p-1", converted_client_id: "c-1" }, clientLie: { id: "c-1" }, clientIssuDuProspect: null }), { action: "deja_converti", clientId: "c-1" });
});
test("relance après échec entre les deux écritures : le client déjà créé est rattaché, pas dupliqué", () => {
  const d = decisionConversion({ prospect: { id: "p-1", converted_client_id: null }, clientLie: null, clientIssuDuProspect: { id: "c-9" } });
  assert.equal(d.action, "rattacher");
  assert.equal(d.clientId, "c-9");
});
test("converted_client_id orphelin (client supprimé) : la conversion peut repartir", () => {
  assert.deepEqual(decisionConversion({ prospect: { id: "p-1", converted_client_id: "c-disparu" }, clientLie: null, clientIssuDuProspect: null }), { action: "chercher_ou_creer" });
});
test("prospect neuf : recherche de doublon puis création", () => {
  assert.deepEqual(decisionConversion({ prospect: { id: "p-2" }, clientLie: null, clientIssuDuProspect: null }), { action: "chercher_ou_creer" });
});
test("clientIssuDe : reconnaît le lien, ignore les autres prospects et les valeurs vides", () => {
  assert.equal(clientIssuDe({ strategie_data: { prospect_id: "p-1" } }, "p-1"), true);
  assert.equal(clientIssuDe({ strategie_data: { prospect_id: "p-2" } }, "p-1"), false);
  assert.equal(clientIssuDe({ strategie_data: null }, "p-1"), false);
  assert.equal(clientIssuDe(null, "p-1"), false);
  assert.equal(clientIssuDe({ strategie_data: { prospect_id: "" } }, ""), false);
});

console.log(`\n${ok} vérifications passées.`);
