#!/usr/bin/env node
// Vérifie la tâche 12b : parcours guidé (six étapes, ordre, manquants), choix du
// bouton « Commercialiser ce bien », fiche client depuis la simulation active, et
// retrait des anciens boutons de fiches dans la fiche bien.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-parcours.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulationsDuBien, construireSource } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { evaluerChecklist, majCaseManuelle } from "../src/Invest/opportunites/checklist.mjs";
import { evaluerParcours, peutMarquerFaite, ETAPES } from "../src/Invest/opportunites/parcours.mjs";
import { actionCommercialiser } from "../src/Invest/opportunites/commercialiserBien.mjs";
import { ficheClientDepuisSimulation, MESSAGE_SIMULATION_INSUFFISANTE } from "../src/Invest/donneesFicheClient.mjs";
import { construireHtmlFicheClientInvestisseur } from "../src/Invest/ficheClientInvestisseur.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

const inputs = { prixAffiche: 200000, prixNegocie: 180000, budgetTravaux: 50000, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0,
  taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 };
const bienAvec = (lots) => ({
  id: "bien-test", ville: "Villetest", code_postal: "11111", adresse: "12 rue des Tests",
  visite_data: { simulateur_active_id: "s1", simulateurs: [{ id: "s1", nom: "Hypothèse", donnees: { inputs, selects: { gestionActive: true }, lots,
    descriptions: { adresse: "12 rue des Tests, 11111, Villetest", description: "Immeuble de test", travaux: "Rafraîchissement", atouts: "" } } }] },
});
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0",
  vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const bienLots = bienAvec([{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }]);
const bienVide = bienAvec([{ type: "Sélectionner", loyer: 0 }]);
const donneesDe = (b, saisies = COMPLET) => construireSource({ bien: b, simulation: simulationsDuBien(b)[0], strategie: "locatif", saisies }).donnees;

const PHOTOS_OK = { photos: [{ chemin: "a/1.jpg", ordre: 1, principale: true, droits_verifies: true, origine: "propre" }] };
const oppComplete = (extra = {}) => ({ id: "o1", bien_id: "bien-test", simulation_id: "s1", statut: "en_preparation", titre: "Titre", accroche: "Accroche", description: "Description rédigée pour l'investisseur (test).",
  points_forts: ["Point fort"], risques: ["Risque travaux"], selection: PHOTOS_OK, secteur_public: "Villetest", ...extra });
const JOUR = "2026-12-01";
const manuelOk = majCaseManuelle(majCaseManuelle([], "disponibilite_verifiee", true, JOUR), "photos_sans_adresse", true, JOUR, PHOTOS_OK);
const parcours = (opp, donnees, manuel = manuelOk, bien = bienLots) =>
  evaluerParcours({ opportunite: opp, donnees, checklist: donnees ? evaluerChecklist({ donnees, opportunite: opp, bien, manuel, aujourdhui: JOUR }) : null });
const etats = (p) => p.etapes.map((e) => e.etat);

test("six étapes, dans l'ordre", () => {
  assert.deepEqual(ETAPES.map((e) => e.libelle), ["Source", "Chiffres", "Photos", "Textes et checklist", "Validation", "Supports et diffusion"]);
  assert.deepEqual(ETAPES.map((e) => e.numero), [1, 2, 3, 4, 5, 6]);
});

test("source sans logement ni loyer : étape 1 en cours, lots manquants expliqués, suite à faire", () => {
  const p = parcours(oppComplete(), donneesDe(bienVide), manuelOk, bienVide);
  assert.deepEqual(etats(p).slice(0, 2), ["en_cours", "a_faire"]);
  assert.match(p.etapes[0].manquants.join(" "), /Logements ou loyers manquants/);
  assert.equal(p.suivante.numero, 1);
});

test("postes manquants : étape 2 en cours, postes nommés", () => {
  const p = parcours(oppComplete(), donneesDe(bienLots, {}));
  assert.equal(p.etapes[0].etat, "faite");
  assert.equal(p.etapes[1].etat, "en_cours");
  assert.ok(p.etapes[1].manquants.length > 0);
  assert.equal(p.suivante.numero, 2);
});

test("photos absentes : étape 3 en cours avec le motif", () => {
  const p = parcours(oppComplete({ selection: {} }), donneesDe(bienLots));
  assert.deepEqual(etats(p).slice(0, 3), ["faite", "faite", "en_cours"]);
  assert.match(p.etapes[2].manquants.join(" "), /Photos à sélectionner/);
});

test("droits des photos non vérifiés : étape 3 en cours", () => {
  const sel = { photos: [{ chemin: "a/1.jpg", ordre: 1, principale: true, droits_verifies: false, origine: null }] };
  const p = parcours(oppComplete({ selection: sel }), donneesDe(bienLots));
  assert.equal(p.etapes[2].etat, "en_cours");
  assert.match(p.etapes[2].manquants.join(" "), /Droits/);
});

test("textes : titre, accroche, points forts, risques, disponibilité signalés", () => {
  // Seule la case « photos sans adresse » est cochée (étape 3 faite) ; la disponibilité ne l'est pas.
  const p = parcours(oppComplete({ titre: "", accroche: " ", points_forts: [], risques: [] }), donneesDe(bienLots), majCaseManuelle([], "photos_sans_adresse", true, JOUR, PHOTOS_OK));
  const m = p.etapes[3].manquants.join(" | ");
  for (const t of ["Titre manquant", "Accroche manquante", "Points forts manquants", "Risques à saisir", "Disponibilité à vérifier"]) assert.match(m, new RegExp(t));
  assert.equal(p.etapes[3].etat, "en_cours");
});

test("confidentialité : une adresse dans l'accroche bloque l'étape 4", () => {
  const p = parcours(oppComplete({ accroche: "Au 12 rue des Tests" }), donneesDe(bienLots));
  assert.equal(p.etapes[3].etat, "en_cours");
  assert.match(p.etapes[3].manquants.join(" "), /Confidentialité/);
});

test("tout prêt, non envoyé : étapes 1 à 4 faites, 5 en cours", () => {
  const p = parcours(oppComplete(), donneesDe(bienLots));
  assert.deepEqual(etats(p), ["faite", "faite", "faite", "faite", "en_cours", "a_faire"]);
  assert.equal(p.suivante.cible, "validation");
});

test("en attente de validation : l'étape 5 reste en cours, avec explication", () => {
  const p = parcours(oppComplete({ statut: "en_attente_validation" }), donneesDe(bienLots));
  assert.equal(p.etapes[4].etat, "en_cours");
  assert.match(p.etapes[4].manquants.join(" "), /attente de validation/);
});

test("validée : étape 5 faite, étape 6 en cours (supports)", () => {
  const p = parcours(oppComplete({ statut: "validee" }), donneesDe(bienLots));
  assert.deepEqual(etats(p), ["faite", "faite", "faite", "faite", "faite", "en_cours"]);
  assert.equal(p.suivante.cible, "supports");
  assert.equal(p.terminee, false);
});

test("en commercialisation : parcours terminé, plus d'étape suivante", () => {
  const p = parcours(oppComplete({ statut: "en_commercialisation" }), donneesDe(bienLots));
  assert.deepEqual(etats(p), Array(6).fill("faite"));
  assert.equal(p.suivante, null);
  assert.equal(p.terminee, true);
});

test("à actualiser : validation et diffusion de nouveau bloquées", () => {
  const p = parcours(oppComplete({ statut: "en_commercialisation", a_actualiser: true }), donneesDe(bienLots));
  assert.equal(p.etapes[4].etat, "en_cours");
  assert.match(p.etapes[4].manquants.join(" "), /actualiser/);
  assert.equal(p.terminee, false);
});

test("ordre : une étape ne peut être faite si la précédente ne l'est pas", () => {
  // Statut validé mais photos absentes : les étapes 5 et 6 ne passent pas « faites ».
  const p = parcours(oppComplete({ statut: "validee", selection: {} }), donneesDe(bienLots));
  assert.deepEqual(etats(p), ["faite", "faite", "en_cours", "a_faire", "a_faire", "a_faire"]);
  assert.equal(peutMarquerFaite(p, 5), false);
  assert.equal(peutMarquerFaite(p, 3), false, "l'étape 3 manque encore de photos");
  assert.equal(peutMarquerFaite(p, 2), true);
  const pOk = parcours(oppComplete(), donneesDe(bienLots));
  assert.equal(peutMarquerFaite(pOk, 5), false, "statut non validé : pas de marquage");
  for (let i = 1; i < 6; i++) {
    if (p.etapes[i].etat !== "faite") assert.notEqual(p.etapes[i - 1].etat, "a_faire_inexistant");
    if (p.etapes[i].etat === "faite") assert.equal(p.etapes[i - 1].etat, "faite");
  }
});

test("aucune version : tout est à faire sauf la première en cours", () => {
  const p = evaluerParcours({ opportunite: oppComplete(), donnees: null, checklist: null });
  assert.equal(p.etapes[0].etat, "en_cours");
  assert.ok(p.etapes.slice(1).every((e) => e.etat === "a_faire"));
});

test("la checklist existante n'est pas modifiée par le parcours", () => {
  const opp = oppComplete(); const d = donneesDe(bienLots);
  const avant = JSON.stringify(evaluerChecklist({ donnees: d, opportunite: opp, bien: bienLots, manuel: manuelOk, aujourdhui: JOUR }));
  parcours(opp, d);
  const apres = JSON.stringify(evaluerChecklist({ donnees: d, opportunite: opp, bien: bienLots, manuel: manuelOk, aujourdhui: JOUR }));
  assert.equal(avant, apres);
});

test("Commercialiser ce bien : créer / ouvrir / choisir, archivées ignorées", () => {
  assert.deepEqual(actionCommercialiser([]), { action: "creer" });
  assert.deepEqual(actionCommercialiser([{ id: "a", statut: "archivee" }]), { action: "creer" });
  assert.deepEqual(actionCommercialiser([{ id: "a", statut: "archivee" }, { id: "b", statut: "validee" }]), { action: "ouvrir", id: "b" });
  const r = actionCommercialiser([{ id: "b", statut: "validee" }, { id: "c", statut: "en_preparation" }, { id: "d", statut: "archivee" }]);
  assert.equal(r.action, "choisir");
  assert.deepEqual(r.choix.map((o) => o.id), ["b", "c"]);
});

test("Fiche client depuis la simulation active : chiffres présents, prix négocié et travaux absents", () => {
  const sim = simulationsDuBien(bienLots)[0];
  const r = ficheClientDepuisSimulation({ ...sim.donnees, projectName: "Hypothèse" }, { dateEdition: "01/12/2026" });
  assert.equal(r.ok, true);
  assert.equal(r.data.logements, 2);
  assert.equal(r.data.totLoyer, 1250);
  assert.ok(r.data.coutTotal > 0);
  const html = construireHtmlFicheClientInvestisseur({ ...r.data, logoUrl: "/x.png" });
  assert.ok(!/180\s?000/u.test(html.replace(/[\u00a0\u202f]/g, " ")), "prix négocié absent de la fiche");
  assert.ok(!/50\s?000/u.test(html.replace(/[\u00a0\u202f]/g, " ")), "budget travaux absent de la fiche");
});

test("Fiche client : simulation sans logement ou sans prix → message clair", () => {
  const vide = simulationsDuBien(bienVide)[0];
  const r = ficheClientDepuisSimulation(vide.donnees, {});
  assert.equal(r.ok, false);
  assert.equal(r.message, MESSAGE_SIMULATION_INSUFFISANTE);
  assert.equal(ficheClientDepuisSimulation(undefined, {}).ok, false);
  assert.equal(ficheClientDepuisSimulation({ inputs: {}, lots: [{ type: "T2", loyer: 500 }] }, {}).ok, false);
});

// ─── Anciens boutons retirés de la fiche bien ────────────────────────────────
const biens = readFileSync(new URL("../src/Invest/Biens.jsx", import.meta.url), "utf8");
test("fiche bien : les anciens libellés de boutons n'existent plus", () => {
  for (const lib of ["Fiche 1 page avec adresse", "Fiche communauté", "Dossier complet PDF", "Fiche client Profero", "Version communauté", "Fiche investisseur 1 page", "Fiche communauté sans adresse"]) {
    assert.ok(!biens.includes(lib), `libellé encore présent : ${lib}`);
  }
});
test("fiche bien : code mort supprimé, nouveaux boutons présents", () => {
  for (const nom of ["openFicheInvestisseurUnePage", "openDossierPresentationInvestisseurPDF", "openFicheClientInvestisseurPDFAvecMap", "genererPresentationClientPDF"]) {
    assert.ok(!biens.includes(nom), `fonction encore présente : ${nom}`);
  }
  assert.ok(biens.includes("CommercialiserBien") && biens.includes("Fiche client"));
  assert.ok(biens.includes("Ces textes sont repris dans les supports de l'opportunité"));
});
test("Simulateur : un bouton « Fiche d'analyse » et un bouton « Fiche client »", () => {
  const sim = readFileSync(new URL("../src/Invest/Simulateur.jsx", import.meta.url), "utf8");
  assert.ok(sim.includes("Fiche d'analyse") && sim.includes("genererFicheAnalyse") && sim.includes("Fiche client"));
});

console.log(`\n${ok} contrôles réussis (données fictives).`);
