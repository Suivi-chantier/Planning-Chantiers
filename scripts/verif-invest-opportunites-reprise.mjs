#!/usr/bin/env node
// Vérifie la tâche 8c : reprise des chiffres de la simulation (postes complétés
// à la main conservés, aucune perte) et message « lots / loyers manquants ».
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-reprise.mjs
import assert from "node:assert/strict";
import { simulationsDuBien, construireSource, completerDonnees, lotsActifsDeVersion } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { lotsOuLoyersManquants, peutReprendreSource, reprendreDepuisSource, avertissementsNouvelleVersion, AVERTISSEMENT_TEXTE_SIMULATEUR, MESSAGE_LOTS_MANQUANTS, MESSAGE_SIMULATION_CHANGEE } from "../src/Invest/opportunites/repriseSource.mjs";
import { verifierTransition, gestesDisponibles, transitionAutorisee, evenementTransition } from "../src/Invest/opportunites/transitions.mjs";
import { sourceChangeDepuisBrouillon } from "../src/Invest/opportunites/empreinte.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

const inputs = { prixAffiche: 200000, prixNegocie: 180000, budgetTravaux: 50000, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0,
  taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 };
const bienAvec = (lots, travaux = 50000) => ({
  id: "bien-test", ville: "Villetest", code_postal: "11111",
  visite_data: { simulateur_active_id: "s1", simulateurs: [{ id: "s1", nom: "Hypothèse", donnees: { inputs: { ...inputs, budgetTravaux: travaux }, selects: { gestionActive: true }, lots } }] },
});
const simDe = (b) => simulationsDuBien(b)[0];
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0",
  vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };

const bienVide = bienAvec([{ type: "Sélectionner", loyer: 0 }]);
const bienLots = bienAvec([{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }]);

test("simulation sans lot : lots manquants détectés, message explicite", () => {
  const s = construireSource({ bien: bienVide, simulation: simDe(bienVide), strategie: "locatif", saisies: COMPLET });
  assert.equal(lotsOuLoyersManquants(s.donnees), true);
  assert.match(MESSAGE_LOTS_MANQUANTS, /se saisissent dans le Simulateur du bien/);
});
test("simulation avec lots et loyers : rien de manquant", () => {
  const s = construireSource({ bien: bienLots, simulation: simDe(bienLots), strategie: "locatif", saisies: COMPLET });
  assert.equal(lotsOuLoyersManquants(s.donnees), false);
});
test("loyer d'un lot à 0 : signalé", () => {
  const b = bienAvec([{ type: "T2", loyer: 0 }]);
  const s = construireSource({ bien: b, simulation: simDe(b), strategie: "locatif", saisies: COMPLET });
  assert.equal(lotsOuLoyersManquants(s.donnees), true);
});

test("reprise : lots ajoutés dans la simulation, postes manuels conservés, aucune perte", () => {
  const v0 = construireSource({ bien: bienVide, simulation: simDe(bienVide), strategie: "locatif", saisies: COMPLET }).donnees;
  const r = reprendreDepuisSource({ donnees: v0, bien: bienLots, simulation: simDe(bienLots), strategie: "locatif" });
  assert.equal(lotsOuLoyersManquants(r.donnees), false);
  assert.equal(lotsActifsDeVersion(r.donnees).length, 2);
  for (const [cle, c] of Object.entries(v0.saisies)) {
    assert.deepEqual(r.donnees.saisies[cle], c, `saisie perdue ou modifiée : ${cle}`);
    assert.deepEqual(r.donnees.entrees[cle].valeur, c.valeur);
  }
  assert.equal(r.conserves.length, Object.keys(v0.saisies).length);
  assert.equal(r.donnees.entrees.fraisAgence.valeur, 6000);
  assert.equal(r.donnees.entrees.raccordements.valeur, 0, "un 0 saisi reste un vrai 0");
});

test("reprise : un chiffre de la simulation modifié est repris (travaux), pas les saisies", () => {
  const v0 = construireSource({ bien: bienLots, simulation: simDe(bienLots), strategie: "locatif", saisies: COMPLET }).donnees;
  const b2 = bienAvec([{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }], 70000);
  const r = reprendreDepuisSource({ donnees: v0, bien: b2, simulation: simDe(b2), strategie: "locatif" });
  assert.equal(r.donnees.entrees.travaux.valeur, 70000);
  assert.notEqual(v0.entrees.travaux.valeur, 70000);
  assert.equal(r.donnees.entrees.honoraires.valeur, 5000);
});

test("reprise : une saisie manuelle l'emporte sur la simulation", () => {
  const v0 = construireSource({ bien: bienLots, simulation: simDe(bienLots), strategie: "locatif", saisies: { ...COMPLET, honoraires: "7777" } }).donnees;
  const r = reprendreDepuisSource({ donnees: v0, bien: bienLots, simulation: simDe(bienLots), strategie: "locatif" });
  assert.equal(r.donnees.entrees.honoraires.valeur, 7777);
});

test("reprise : valeurs de revente par lot (division) conservées", () => {
  let v0 = construireSource({ bien: bienLots, simulation: simDe(bienLots), strategie: "division", saisies: COMPLET }).donnees;
  v0 = completerDonnees(v0, { valeursLots: ["150000", "160000"] });
  const r = reprendreDepuisSource({ donnees: v0, bien: bienLots, simulation: simDe(bienLots), strategie: "division" });
  assert.deepEqual(lotsActifsDeVersion(r.donnees).map((l) => l.valeur), [150000, 160000]);
  assert.deepEqual(r.avertissements, []);
});

test("reprise : changement du nombre de lots signalé", () => {
  let v0 = construireSource({ bien: bienLots, simulation: simDe(bienLots), strategie: "division", saisies: COMPLET }).donnees;
  v0 = completerDonnees(v0, { valeursLots: ["150000", "160000"] });
  const b3 = bienAvec([{ type: "T2", loyer: 600 }]);
  const r = reprendreDepuisSource({ donnees: v0, bien: b3, simulation: simDe(b3), strategie: "division" });
  assert.equal(r.avertissements.length, 1);
});

test("reprise interdite sur une version validée, ou sans simulation", () => {
  const sim = simDe(bienLots);
  assert.equal(peutReprendreSource({ version: { validee_le: "2026-11-30T10:00:00Z" }, simulation: sim, statut: "validee" }).ok, false);
  assert.equal(peutReprendreSource({ version: { validee_le: null }, simulation: null, statut: "en_preparation" }).ok, false);
  assert.equal(peutReprendreSource({ version: { validee_le: null }, simulation: sim, statut: "en_commercialisation" }).ok, false);
  assert.equal(peutReprendreSource({ version: { validee_le: null }, simulation: sim, statut: "en_preparation" }).ok, true);
});

// ─── Tâche 8d : garde-fous (exemple issu des tests, données fictives) ───────────
test("8d : envoi en validation refusé si la checklist est incomplète, avec la liste des points", () => {
  const opp = { statut: "en_preparation" };
  const incomplete = { complete: false, manquants: ["Données financières cohérentes", "Disponibilité du bien vérifiée"] };
  const r = verifierTransition({ opportunite: opp, checklist: incomplete }, "en_attente_validation");
  assert.equal(r.ok, false);
  assert.match(r.raisons.join(" "), /Checklist incomplète : Données financières cohérentes ; Disponibilité/);
  assert.equal(verifierTransition({ opportunite: opp }, "en_attente_validation").ok, false, "checklist non évaluée : refus");
  assert.equal(verifierTransition({ opportunite: opp, checklist: { complete: true, manquants: [] } }, "en_attente_validation").ok, true);
  const g = gestesDisponibles({ opportunite: opp, checklist: incomplete, utilisateur: { id: "u", role: "admin" } }).find((x) => x.vers === "en_attente_validation");
  assert.equal(g.possible, false);
  assert.ok(g.raisons.length > 0);
});

test("8d : la simulation modifiée après la création est détectée (empreinte enregistrée)", () => {
  const sim0 = simDe(bienVide);
  const d0 = construireSource({ bien: bienVide, simulation: sim0, strategie: "locatif", saisies: COMPLET }).donnees;
  assert.match(d0.source_empreinte, /^e1-/);
  assert.equal(sourceChangeDepuisBrouillon(d0, bienVide, sim0).change, false);
  const r = sourceChangeDepuisBrouillon(d0, bienLots, simDe(bienLots));
  assert.equal(r.change, true, "logements ajoutés dans le Simulateur");
  assert.ok(r.ecarts.some((e) => e.champ === "lots"));
  assert.match(MESSAGE_SIMULATION_CHANGEE, /La simulation a changé depuis ce brouillon : reprenez les chiffres/);
});

test("8d : après la reprise, plus d'écart ; un ancien brouillon sans empreinte est comparé sur ses entrées", () => {
  const d0 = construireSource({ bien: bienVide, simulation: simDe(bienVide), strategie: "locatif", saisies: COMPLET }).donnees;
  const r = reprendreDepuisSource({ donnees: d0, bien: bienLots, simulation: simDe(bienLots), strategie: "locatif" });
  assert.match(r.donnees.source_empreinte, /^e1-/);
  assert.equal(sourceChangeDepuisBrouillon(r.donnees, bienLots, simDe(bienLots)).change, false);
  const ancien = { ...d0 }; delete ancien.source_empreinte; delete ancien.source_champs;
  assert.equal(sourceChangeDepuisBrouillon(ancien, bienVide, simDe(bienVide)).change, false);
  assert.equal(sourceChangeDepuisBrouillon(ancien, bienLots, simDe(bienLots)).change, true);
  assert.equal(sourceChangeDepuisBrouillon(d0, bienLots, null).change, false, "simulation introuvable : rien à comparer");
});

test("8d : reprise permise en attente de validation, toujours interdite sur version validée", () => {
  const sim = simDe(bienLots);
  assert.equal(peutReprendreSource({ version: { validee_le: null }, simulation: sim, statut: "en_attente_validation" }).ok, true);
  assert.equal(peutReprendreSource({ version: { validee_le: "2026-11-30T10:00:00Z" }, simulation: sim, statut: "en_attente_validation" }).ok, false);
  assert.equal(transitionAutorisee("en_attente_validation", "en_preparation"), true, "retour automatique en préparation");
  assert.deepEqual(evenementTransition({ id: "o", statut: "en_attente_validation" }, "en_preparation", "u").detail, { de: "en_attente_validation", vers: "en_preparation" });
});

// ─── Textes du Simulateur : jamais repris (correctif du 01/12/2026) ──────────
const bienNotes = (lots) => {
  const b = bienAvec(lots);
  b.visite_data.simulateurs[0].donnees.descriptions = { description: "Note interne de test : pas intéressant", atouts: "Atout interne de test", travaux: "Travaux internes de test" };
  b.visite_data.simulateurs[0].donnees.note_interne = "Note secrète de test";
  return b;
};
test("reprise : les textes du Simulateur ne reviennent jamais dans les textes publics", () => {
  const b = bienNotes([{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }]);
  const v0 = construireSource({ bien: b, simulation: simDe(b), strategie: "locatif", saisies: COMPLET }).donnees;
  const r = reprendreDepuisSource({ donnees: v0, bien: b, simulation: simDe(b), strategie: "locatif" });
  for (const d of [v0, r.donnees]) {
    for (const k of ["description", "points_forts", "risques"]) assert.deepEqual(d.textes[k], { valeur: null, nature: "a_confirmer" });
    assert.ok(!JSON.stringify(d).includes("de test"), "aucun texte du Simulateur dans les données");
  }
});
test("nouvelle version : avertissement si la description est identique au texte de la simulation (casse et espaces ignorés)", () => {
  const b = bienNotes([{ type: "T2", loyer: 600 }]);
  const sim = simDe(b);
  const avert = (description) => avertissementsNouvelleVersion({ opportunite: { description }, bien: b, simulation: sim });
  assert.deepEqual(avert("Note interne de test : pas intéressant"), [AVERTISSEMENT_TEXTE_SIMULATEUR]);
  assert.deepEqual(avert("  NOTE interne de test :   pas   intéressant "), [AVERTISSEMENT_TEXTE_SIMULATEUR]);
  assert.deepEqual(avert("Note secrète de test"), [AVERTISSEMENT_TEXTE_SIMULATEUR]);
  assert.match(AVERTISSEMENT_TEXTE_SIMULATEUR, /Ce texte vient du Simulateur : relisez-le avant diffusion/);
  assert.deepEqual(avert("Deux appartements loués, rédigés pour l'investisseur."), []);
  assert.deepEqual(avert(null), []);
  assert.deepEqual(avertissementsNouvelleVersion({ opportunite: { description: "x" }, bien: b, simulation: null }), []);
});

console.log(`\n${ok} contrôles réussis (données fictives).`);
