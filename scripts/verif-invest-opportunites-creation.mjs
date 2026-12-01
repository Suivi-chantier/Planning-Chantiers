#!/usr/bin/env node
// Vérifie la création d'une opportunité investisseur (tâche 7) : pré-remplissage,
// natures, manquants, secteur public sans adresse, 0 saisi = vrai 0, format de
// `donnees` lu par la liste.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-creation.mjs
import assert from "node:assert/strict";
import {
  FORMAT_DONNEES, simulationsDuBien, simulationParDefaut, construireSource, saisiesVersEntrees,
  verifierSecteurPublic, preparerEnregistrement, postesASaisir, INVITE_REDACTION,
} from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { chiffreVersion, chiffresOpportunite } from "../src/Invest/opportunites/listeOpportunites.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

// ─── Données fictives ────────────────────────────────────────────────────────
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 180000, budgetTravaux: 50000, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0,
    taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
  descriptions: { description: "Immeuble de deux appartements à diviser.", atouts: "Proche de la gare\nBon état général", adresse: "12 rue des Tilleuls 11111 Villetest" },
  note_interne: "NOTE-SECRETE-INTERNE",
};
const bien = {
  id: "bien-test-1", adresse: "12 rue des Tilleuls", ville: "Villetest", code_postal: "11111",
  visite_data: {
    simulateur_active_id: "sim_b",
    simulateurs: [
      { id: "sim_a", nom: "Hypothèse prudente", donnees: { ...simDonnees, inputs: { ...simDonnees.inputs, prixNegocie: 190000 } } },
      { id: "sim_b", nom: "Hypothèse cible", donnees: simDonnees },
    ],
    dossier_presentation: { points_vigilance: "À vérifier : urbanisme, DPE, budget travaux.", synthese_executive: "Texte de synthèse fictif." },
  },
};
const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0",
  vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const sims = simulationsDuBien(bien);
const simB = sims.find((s) => s.id === "sim_b");

// ─── Simulations du bien ─────────────────────────────────────────────────────
test("liste des simulations : deux simulations, l'active est repérée et proposée par défaut", () => {
  assert.equal(sims.length, 2);
  assert.equal(simulationParDefaut(sims).id, "sim_b");
  assert.deepEqual(sims.map((s) => s.nom), ["Hypothèse prudente", "Hypothèse cible"]);
});
test("ancien format (une simulation seule) repris ; aucun simulateur = liste vide (rien d'inventé)", () => {
  const ancien = { visite_data: { simulateur: { ...simDonnees, simulation_id: "sim_x", projectName: "Ancienne" } } };
  assert.deepEqual(simulationsDuBien(ancien).map((s) => s.id), ["sim_x"]);
  assert.deepEqual(simulationsDuBien({ visite_data: {} }), []);
  assert.deepEqual(simulationsDuBien(null), []);
});

// ─── Pré-remplissage et natures ──────────────────────────────────────────────
const sans = construireSource({ bien, simulation: simB, strategie: "locatif" });
const nature = (src, cle) => src.recapitulatif.find((l) => l.cle === cle);
test("pré-remplissage : ville, code postal, lots, prix, travaux repris avec leur nature", () => {
  const d = sans.donnees;
  assert.deepEqual(d.bien.ville, { valeur: "Villetest", nature: "reel" });
  assert.deepEqual(d.bien.code_postal, { valeur: "11111", nature: "reel" });
  assert.deepEqual(d.bien.nb_lots, { valeur: 2, nature: "estime" });
  assert.deepEqual(d.bien.lots, [{ type: "T2" }, { type: "T2" }]);
  assert.equal(nature(sans, "prixAffiche").nature, "reel");
  assert.equal(nature(sans, "prixAcquisition").nature, "estime");
  assert.equal(nature(sans, "travaux").valeur, 50000);
});
test("textes du Simulateur (description, atouts, travaux, note interne) et du dossier : jamais repris, invite « À rédiger »", () => {
  const vide = { valeur: null, nature: "a_confirmer" };
  const avecTout = { ...simB, donnees: { ...simB.donnees, descriptions: { ...simB.donnees.descriptions, travaux: "Gros travaux de test", note_interne: "Pas intéressant / Catastrophe" } } };
  const b2 = { ...bien, visite_data: { ...bien.visite_data, dossier_presentation: { synthese_executive: "Synthèse de test", projet_global: "Projet de test", points_forts: "Atout du dossier", points_vigilance: "Vigilance de test" } } };
  const s2 = construireSource({ bien: b2, simulation: avecTout, strategie: "locatif", saisies: {} });
  assert.deepEqual(s2.donnees.textes, { description: vide, points_forts: vide, risques: vide });
  const json = JSON.stringify(s2.donnees);
  for (const t of ["Immeuble de deux", "Proche de la gare", "Gros travaux de test", "Catastrophe", "Synthèse de test", "Atout du dossier", "Vigilance de test"]) assert.ok(!json.includes(t), `texte repris : ${t}`);
  assert.equal(INVITE_REDACTION, "À rédiger pour l'investisseur");
  const p = preparerEnregistrement({ bien: b2, simulation: avecTout, strategie: "locatif", titre: "Titre test", secteurPublic: "Villetest", consultantId: "u1" });
  assert.equal(p.ok, true);
  assert.equal(p.opportunite.description, null);
  assert.deepEqual(p.opportunite.points_forts, []);
  assert.deepEqual(p.opportunite.risques, []);
});
test("risques : jamais repris, à compléter", () => {
  assert.deepEqual(sans.donnees.textes.risques, { valeur: null, nature: "a_confirmer" });
});
test("résultat calculé par le moteur, sans honoraires : investissement non évaluable, à compléter", () => {
  assert.equal(sans.donnees.resultat.investissement.investissementGlobal.valeur, null);
  assert.equal(sans.donnees.resultat.investissement.investissementGlobal.nature, "a_confirmer");
});

// ─── Manquants ───────────────────────────────────────────────────────────────
test("manquants : honoraires (0 de simulation = à confirmer), raccordements, prix FAI/net, postes complémentaires", () => {
  const cles = sans.manquants.map((m) => m.cle);
  for (const c of ["honoraires", "raccordements", "prixFAI", "fraisAgence", "mobilier", "vacancePct", "assuranceEmprunteurPct"]) assert.ok(cles.includes(c), `manque ${c}`);
  assert.ok(sans.manquants.every((m) => m.libelle && m.libelle !== ""));
  assert.equal(nature(sans, "honoraires").nature, "a_confirmer");
  assert.equal(nature(sans, "honoraires").valeur, null);
});
test("tous les postes complétés : plus aucun manquant, nature des saisies = estimé / réel", () => {
  const s = construireSource({ bien, simulation: simB, strategie: "locatif", saisies: COMPLET });
  assert.deepEqual(s.manquants, [], JSON.stringify(s.manquants));
  assert.equal(nature(s, "honoraires").nature, "estime");
  assert.equal(nature(s, "prixFAI").nature, "reel");
  assert.equal(nature(s, "investissementGlobal").nature, "calcule");
  assert.equal(s.donnees.resultat.investissement.investissementGlobal.valeur, 180000 + 6000 + 14400 + 50000 + 5000 + 0 + 3000 + 0);
});
test("la stratégie change les postes à saisir et les manquants (achat-revente)", () => {
  const a = construireSource({ bien, simulation: simB, strategie: "achat_revente", saisies: COMPLET });
  assert.ok(a.manquants.map((m) => m.cle).includes("prixRevente"));
  assert.ok(postesASaisir("achat_revente").some((p) => p.cle === "prixRevente"));
  assert.ok(!postesASaisir("locatif").some((p) => p.cle === "prixRevente"));
  const b = construireSource({ bien, simulation: simB, strategie: "achat_revente", saisies: { ...COMPLET, prixRevente: "300000", dureeMois: "12" } });
  assert.deepEqual(b.manquants, []);
  assert.equal(b.donnees.resultat.achatRevente.margePrevisionnelle.valeur, 300000 - 258400);
});
test("la simulation choisie compte : une autre simulation donne un autre prix d'acquisition", () => {
  const a = construireSource({ bien, simulation: sims[0], strategie: "locatif", saisies: COMPLET });
  assert.equal(a.donnees.resultat.investissement.investissementGlobal.valeur, 190000 + 6000 + 15200 + 50000 + 5000 + 3000);
  assert.equal(a.donnees.source.simulation_id, "sim_a");
});
test("stratégie inconnue ou simulation absente : erreur explicite", () => {
  assert.throws(() => construireSource({ bien, simulation: simB, strategie: "inconnue" }));
  assert.throws(() => construireSource({ bien, simulation: null, strategie: "locatif" }));
});

// ─── 0 saisi = vrai 0 ────────────────────────────────────────────────────────
test("0 saisi = vrai 0 ; champ vide = manquant ; virgule décimale acceptée", () => {
  const e = saisiesVersEntrees({ honoraires: "0", mobilier: 0, vacancePct: "", fraisAgence: "  ", assuranceEmprunteurPct: "0,3", prixFAI: "fai", raccordements: undefined });
  assert.deepEqual(e.honoraires, { valeur: 0, nature: "estime" });
  assert.deepEqual(e.mobilier, { valeur: 0, nature: "estime" });
  assert.equal(e.vacancePct, undefined);
  assert.equal(e.fraisAgence, undefined);
  assert.equal(e.raccordements, undefined);
  assert.equal(e.assuranceEmprunteurPct.valeur, 0.3);
  assert.deepEqual(e.prixFAI, { valeur: true, nature: "reel" });
});
test("honoraires saisis à 0 sortent des manquants et comptent pour 0 dans l'investissement", () => {
  const s = construireSource({ bien, simulation: simB, strategie: "locatif", saisies: { ...COMPLET, honoraires: "0" } });
  assert.ok(!s.manquants.some((m) => m.cle === "honoraires"));
  assert.equal(s.donnees.resultat.investissement.investissementGlobal.valeur, 180000 + 6000 + 14400 + 50000 + 0 + 3000);
  assert.deepEqual(s.donnees.saisies.honoraires, { valeur: 0, nature: "estime" });
});

// ─── Aucune adresse ──────────────────────────────────────────────────────────
test("secteur public : ville et quartier acceptés, adresse refusée", () => {
  for (const ok_ of ["Villetest", "Centre-ville de Villetest", "Quartier de la Gare", "Villetest 11111"]) assert.equal(verifierSecteurPublic(ok_, bien).ok, true, ok_);
  for (const ko of ["12 rue des Tilleuls", "rue des Tilleuls", "Tilleuls", "Villetest, 12", "avenue Haute", "", "   "]) assert.equal(verifierSecteurPublic(ko, bien).ok, false, ko);
});
test("aucune adresse ni note interne dans les données enregistrées", () => {
  const s = construireSource({ bien, simulation: simB, strategie: "locatif", saisies: COMPLET });
  const texte = JSON.stringify(s) ;
  assert.ok(!/Tilleuls/i.test(texte));
  assert.ok(!/12 rue/i.test(texte));
  assert.ok(!texte.includes("NOTE-SECRETE-INTERNE"));
  assert.ok(!("adresse" in s.donnees.bien));
});

// ─── Enregistrement ──────────────────────────────────────────────────────────
const base = { bien, simulation: simB, strategie: "locatif", saisies: COMPLET, titre: "Immeuble de rapport à Villetest", accroche: "Un projet clé en main", secteurPublic: "Villetest", consultantId: "user-1" };
test("préparation : opportunité en préparation, version brouillon n°1, événement « creation »", () => {
  const p = preparerEnregistrement(base);
  assert.equal(p.ok, true);
  assert.equal(p.opportunite.statut, "en_preparation");
  assert.equal(p.opportunite.consultant_id, "user-1");
  assert.equal(p.opportunite.bien_id, "bien-test-1");
  assert.equal(p.opportunite.simulation_id, "sim_b");
  assert.equal(p.opportunite.strategie, "locatif");
  assert.equal(p.opportunite.secteur_public, "Villetest");
  assert.equal(p.opportunite.description, null, "description du Simulateur non reprise");
  assert.deepEqual(p.opportunite.points_forts, [], "atouts du Simulateur non repris");
  assert.deepEqual(p.opportunite.risques, []);
  const v = p.version("opp-1");
  assert.equal(v.numero, 1);
  assert.equal(v.validee_le, null);
  assert.equal(v.opportunite_id, "opp-1");
  assert.equal(v.donnees.format, FORMAT_DONNEES);
  const ev = p.evenement("opp-1");
  assert.equal(ev.type, "creation");
  assert.equal(ev.auteur, "user-1");
});
test("refus : titre vide, secteur avec adresse, consultant inconnu", () => {
  assert.equal(preparerEnregistrement({ ...base, titre: " " }).ok, false);
  const r = preparerEnregistrement({ ...base, secteurPublic: "12 rue des Tilleuls" });
  assert.equal(r.ok, false);
  assert.ok(r.erreurs.length >= 1);
  assert.equal(preparerEnregistrement({ ...base, consultantId: null }).ok, false);
});

// ─── Lecture par la liste (chiffreVersion) ───────────────────────────────────
test("format 1 lu par chiffreVersion : investissement, rentabilité en %, cash-flow", () => {
  const s = construireSource({ bien, simulation: simB, strategie: "locatif", saisies: COMPLET });
  const d = s.donnees, r = d.resultat;
  assert.equal(chiffreVersion(d, "investissementGlobal"), 258400);
  assert.equal(chiffreVersion(d, "rentabiliteNette"), r.exploitation.rentabiliteNette.valeur * 100);
  assert.equal(chiffreVersion(d, "cashflowMensuel"), r.financement.cashflowMensuel.valeur);
  assert.ok(chiffreVersion(d, "rentabiliteNette") > 0 && chiffreVersion(d, "rentabiliteNette") < 30);
});
test("achat-revente : la marge est lue en %", () => {
  const s = construireSource({ bien, simulation: simB, strategie: "achat_revente", saisies: { ...COMPLET, prixRevente: "300000", dureeMois: "12" } });
  assert.equal(chiffreVersion(s.donnees, "margePct"), s.donnees.resultat.achatRevente.margePct.valeur * 100);
  assert.ok(Math.abs(chiffreVersion(s.donnees, "margePct") - (41600 / 258400) * 100) < 1e-9);
});
test("format 1 : un chiffre dont des postes restent à confirmer n'est pas affiché", () => {
  assert.equal(chiffreVersion(sans.donnees, "investissementGlobal"), null);
  const sansVacance = construireSource({ bien, simulation: simB, strategie: "locatif", saisies: { ...COMPLET, vacancePct: "" } });
  assert.equal(chiffreVersion(sansVacance.donnees, "investissementGlobal"), 258400);
  assert.equal(chiffreVersion(sansVacance.donnees, "rentabiliteNette"), null);
});
test("liste : brouillon (non validé) sans chiffre, version validée avec chiffres", () => {
  const s = construireSource({ bien, simulation: simB, strategie: "locatif", saisies: COMPLET });
  const opp = { strategie: "locatif" };
  const brouillon = chiffresOpportunite(opp, { validee_le: null, donnees: s.donnees });
  assert.equal(brouillon.investissement, null);
  const validee = chiffresOpportunite(opp, { validee_le: "2026-12-01T10:00:00Z", donnees: s.donnees });
  assert.equal(validee.investissement, 258400);
  assert.equal(validee.rentabiliteLibelle, "Rentabilité nette");
});
test("anciennes formes toujours lues (compatibilité avec la tâche 6)", () => {
  assert.equal(chiffreVersion({ indicateurs: { investissementGlobal: 123, margePct: 18.5 } }, "margePct"), 18.5);
  assert.equal(chiffreVersion({ resultat: { investissement: { investissementGlobal: { valeur: 200000, nature: "calcule" } } } }, "investissementGlobal"), 200000);
});

console.log(`\n${ok} vérifications réussies (exemple issu des tests, données fictives).`);
