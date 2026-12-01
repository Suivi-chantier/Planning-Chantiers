#!/usr/bin/env node
// Vérifie la logique pure du lot « fiabilité du travail quotidien » d'Invest.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-fiabilite.mjs
import assert from "node:assert/strict";
import { messageEchecEcriture, verifierEcriture } from "../src/Invest/ecritureConfirmee.mjs";
import { statutApresVisite } from "../src/Invest/statutVisite.mjs";
import { fusionnerSaisies, saisieModifiee } from "../src/Invest/opportunites/fusionSaisies.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

// ── Écriture confirmée (tableau de bord, Biens) ─────────────────────────────
test("écriture : une ligne modifiée = succès", () => {
  assert.equal(messageEchecEcriture({ data: [{ id: 1 }], error: null }, "Prospect X"), null);
  assert.deepEqual(verifierEcriture({ data: [{ id: 1 }], error: null }, "Prospect X"), [{ id: 1 }]);
});
test("écriture : erreur Supabase = échec visible", () => {
  assert.match(messageEchecEcriture({ data: null, error: { message: "boom" } }, "Prospect X"), /Prospect X non enregistré : boom/);
  assert.throws(() => verifierEcriture({ data: null, error: { message: "boom" } }, "Prospect X"), /boom/);
});
test("écriture : aucune ligne modifiée (droits, fiche disparue) = échec, pas un succès", () => {
  for (const res of [{ data: [], error: null }, { data: null, error: null }, undefined]) {
    assert.match(messageEchecEcriture(res, "Bien Y"), /aucune ligne modifiée/);
    assert.throws(() => verifierEcriture(res, "Bien Y"));
  }
});

// ── Statut du bien après sauvegarde de la visite ────────────────────────────
test("visite : un statut d'offre, d'acquisition ou d'abandon n'est jamais modifié", () => {
  for (const s of ["Offre envoyée", "Offre refusée", "Offre acceptée", "Abandonné", "Proposé à un client", "En cours d'acquisition"]) {
    for (const c of ["À creuser", "Contre-visite", "Offre possible", "Abandonner", ""]) {
      assert.equal(statutApresVisite(s, c), s, `${s} / ${c}`);
    }
  }
});
test("visite : en prospection, le statut avance mais ne recule jamais", () => {
  assert.equal(statutApresVisite("Agent contacté", "À creuser"), "Visité");
  assert.equal(statutApresVisite("Visité", "Offre possible"), "Offre à faire");
  assert.equal(statutApresVisite("Offre à faire", "À creuser"), "Offre à faire");
  assert.equal(statutApresVisite("Offre à faire", "Contre-visite"), "Offre à faire");
  assert.equal(statutApresVisite("À relancer", "À creuser"), "À relancer");
});
test("visite : abandon explicite depuis la prospection, statut inconnu ou vide", () => {
  assert.equal(statutApresVisite("Visité", "Abandonner"), "Abandonné");
  assert.equal(statutApresVisite("Statut bizarre", "À creuser"), "Statut bizarre");
  assert.equal(statutApresVisite("", "À creuser"), "Visité");
  assert.equal(statutApresVisite(null, ""), "Visité");
  assert.equal(statutApresVisite("Visité", ""), "Visité");
});

// ── Saisie en cours conservée après rechargement ────────────────────────────
test("saisie : un champ modifié survit au rechargement, un champ intact suit le serveur", () => {
  const avant = { titre: "Ancien", accroche: "A" };
  const courant = { titre: "Titre en cours de frappe", accroche: "A" };
  const nouveau = { titre: "Ancien", accroche: "A (maj serveur)" };
  assert.deepEqual(fusionnerSaisies(courant, avant, nouveau), { titre: "Titre en cours de frappe", accroche: "A (maj serveur)" });
});
test("saisie : premier chargement, et indicateur « non enregistré »", () => {
  assert.deepEqual(fusionnerSaisies(null, null, { titre: "T" }), { titre: "T" });
  assert.equal(saisieModifiee({ titre: "T2" }, { titre: "T" }), true);
  assert.equal(saisieModifiee({ titre: "T" }, { titre: "T" }), false);
  assert.equal(saisieModifiee(null, { titre: "T" }), false);
});

console.log(`\n${ok} vérifications passées.`);
