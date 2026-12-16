// scripts/verif-invest-correctifs-t4.mjs — preuves des trois correctifs de la
// tâche 4 du projet « Opportunités investisseurs ».
//
// DONNÉES FICTIVES UNIQUEMENT : tous les biens, montants, noms, numéros et
// e-mails ci-dessous sont inventés pour le test. Aucun accès à la base.
//
//   1. Le formulaire du bien n'écrit plus le coût total (ni rendement brut,
//      ni cash-flow) ; l'analyse rapide ne les écrit que sans simulation.
//   2. La fiche client investisseur ne montre ni le prix négocié / prix
//      d'achat ni le budget travaux ; le Simulateur ne les transmet plus.
//   3. Normalisation du téléphone et de l'e-mail pour la détection de doublons.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");

const {
  bienASimulation, doitEcrireCoutTotal, champsChiffresAEcrire, coutTotalAncienFormulaire,
} = await import("../src/Invest/calcul/ecritureChiffresBien.mjs");
const { construireHtmlFicheClientInvestisseur, CHAMPS_MASQUES_FICHE_CLIENT } =
  await import("../src/Invest/ficheClientInvestisseur.mjs");
const { normaliserTelephone, normaliserEmail, memeContact, motifIlikeExact, trouverParTelephone } =
  await import("../src/Invest/crm/rapprochement.mjs");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

// ── 1. Coût total ────────────────────────────────────────────────────────────
console.log("1. Coût total du bien (données fictives)");

const bienSansSim = { id: "b1", prix_vente: 100000, prix_travaux: 20000, cout_total: 0, visite_data: {} };
const bienAvecSim = {
  id: "b2", prix_vente: 100000, prix_travaux: 20000, cout_total: 131000,
  visite_data: { simulateurs: [{ id: "sim_1", donnees: { inputs: { prixNegocie: 95000 } } }] },
};
const bienSimActiveSeule = {
  id: "b3", cout_total: 50000, visite_data: { simulateur: { inputs: { prixAffiche: 40000 }, lots: [] } },
};

ok("détection d'une simulation (nommée, active seule, aucune)", () => {
  assert.equal(bienASimulation(bienAvecSim), true);
  assert.equal(bienASimulation(bienSimActiveSeule), true);
  assert.equal(bienASimulation(bienSansSim), false);
  assert.equal(bienASimulation({ visite_data: { simulateur: {} } }), false);
  assert.equal(bienASimulation({ visite_data: { simulateurs: [] } }), false);
  assert.equal(bienASimulation(null), false);
  assert.equal(bienASimulation({}), false);
});

ok("formulaire : jamais d'écriture sans saisie manuelle, avec ou sans simulation", () => {
  assert.equal(doitEcrireCoutTotal({ source: "formulaire", aSimulation: true }), false);
  assert.equal(doitEcrireCoutTotal({ source: "formulaire", aSimulation: false }), false);
  assert.deepEqual(champsChiffresAEcrire({ source: "formulaire", bien: bienAvecSim, valeurs: { cout_total: 120000 } }), {});
  assert.deepEqual(champsChiffresAEcrire({ source: "formulaire", bien: bienSansSim, valeurs: { cout_total: 120000 } }), {});
});

ok("formulaire : une saisie manuelle n'est écrite que sans simulation", () => {
  assert.equal(doitEcrireCoutTotal({ source: "formulaire", aSimulation: false, saisieManuelle: true }), true);
  assert.equal(doitEcrireCoutTotal({ source: "formulaire", aSimulation: true, saisieManuelle: true }), false);
  assert.deepEqual(
    champsChiffresAEcrire({ source: "formulaire", bien: bienSansSim, valeurs: { cout_total: 118000 }, saisiesManuelles: { cout_total: true } }),
    { cout_total: 118000 },
  );
  assert.deepEqual(
    champsChiffresAEcrire({ source: "formulaire", bien: bienAvecSim, valeurs: { cout_total: 118000 }, saisiesManuelles: { cout_total: true } }),
    {},
  );
});

ok("analyse rapide : écrit les trois chiffres sans simulation, rien avec simulation", () => {
  const valeurs = { cout_total: 120000, rendement_brut: 9.5, cashflow_estime: 150 };
  assert.deepEqual(champsChiffresAEcrire({ source: "analyse_rapide", bien: bienSansSim, valeurs }), valeurs);
  assert.deepEqual(champsChiffresAEcrire({ source: "analyse_rapide", bien: bienAvecSim, valeurs }), {});
  assert.deepEqual(champsChiffresAEcrire({ source: "analyse_rapide", bien: bienSimActiveSeule, valeurs }), {});
});

ok("simulateur : seule source qui écrit toujours ; source inconnue : jamais", () => {
  assert.equal(doitEcrireCoutTotal({ source: "simulateur", aSimulation: true }), true);
  assert.equal(doitEcrireCoutTotal({ source: "autre", aSimulation: false }), false);
  assert.equal(doitEcrireCoutTotal(), false);
});

ok("ancien formulaire : réécrivait prix affiché + travaux (référence du tableau avant / après)", () => {
  assert.equal(coutTotalAncienFormulaire(bienAvecSim), 120000); // écrasait 131 000
  assert.equal(coutTotalAncienFormulaire({ prix_vente: 0, prix_travaux: 0, cout_total: 7000 }), 7000);
});

ok("Biens.jsx : le formulaire n'envoie plus ni ne recalcule le coût total", () => {
  const src = lire("src/Invest/Biens.jsx");
  const debut = src.indexOf("function FormulaireBien(");
  const fin = src.indexOf("\n  return (", debut);
  assert.ok(debut > 0 && fin > debut, "FormulaireBien introuvable");
  // L'enregistrement du formulaire vit dans bienEnregistrement.js (projet
  // invest-mobile, lot 3) : les interdits ci-dessous le couvrent aussi.
  const corps = src.slice(debut, fin) + lire("src/Invest/bienEnregistrement.js");
  assert.doesNotMatch(corps, /cout_total\s*:\s*parseFloat/);
  assert.doesNotMatch(corps, /rendement_brut\s*:\s*parseFloat/);
  assert.doesNotMatch(corps, /cashflow_estime\s*:\s*parseFloat/);
  assert.doesNotMatch(corps, /p\.cout_total\s*=/);
  assert.doesNotMatch(corps, /cout_total\s*:\s*ct\b/);
  assert.doesNotMatch(src, /Auto-calcul coût total/);
  // Analyse rapide : passe par la règle.
  const ar = src.slice(src.indexOf("function AnalyseRapideBienCard("), src.indexOf("function AnalyseRapideBienCard(") + 1500);
  assert.match(ar, /champsChiffresAEcrire\(\{\s*source:\s*"analyse_rapide"/);
  assert.doesNotMatch(ar, /payload\.cout_total\s*=/);
});

// ── 2. Fiche client ──────────────────────────────────────────────────────────
console.log("2. Fiche client investisseur (données fictives)");

const fr = (v) => Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 0 });
const donneesFiche = {
  title: "Projet fictif", subtitle: "Analyse de Rentabilité", client: "Client Fictif",
  address: "1 rue de l'Exemple, 00000 Villefictive", dateEdition: "01/01/2000",
  lots: [{ type: "T2", niveau: "RDC", m2: 40, loyer: 610, gestion: 0 }],
  surface: 40, logements: 1,
  prixAchat: 187653, prixNegocie: 187653, budgetTravaux: 43219,
  coutTotal: 251987, totLoyer: 610, totLoyerAn: 7320, chargesAnnuelles: 1500,
  annuiteS1: 9000, mensualiteS1: 750, cashflowS1: -120,
  rendementBrutPct: 2.9, rendementNetPct: 2.3, pointEquilibreMois: 14, margeSecuritePct: -20,
  apportS1: 20000, tauxS1: 3.5, dureeS1: 25,
  description: "Description fictive.", travaux: "Rafraîchissement fictif.", atouts: "Atouts fictifs.",
};
const html = construireHtmlFicheClientInvestisseur(donneesFiche);

ok("le HTML est un document complet et garde le coût total de l'opération", () => {
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /Coût total de l(&#39;|')opération/); // libellé de la présentation 4c
  assert.ok(html.includes(fr(251987)), "coût total absent");
  assert.ok(html.includes("01/01/2000"));
});

ok("aucun prix négocié / prix d'achat ni budget travaux dans le HTML", () => {
  assert.ok(!html.includes(fr(187653)), "prix négocié imprimé");
  assert.ok(!html.includes(fr(43219)), "budget travaux imprimé");
  assert.doesNotMatch(html, /Prix d'achat|Prix achat|Budget travaux|Prix négocié/i);
  assert.deepEqual([...CHAMPS_MASQUES_FICHE_CLIENT].sort(), ["budgetTravaux", "prixAchat", "prixNegocie"]);
});

ok("le Simulateur ne transmet plus ces montants à la fiche client", () => {
  const src = lire("src/Invest/Simulateur.jsx");
  const debut = src.indexOf("const genererFicheClient = () => {");
  // Tâche 12b : le Simulateur passe par le constructeur commun donneesFicheClient.
  const fin = src.indexOf("openFicheClientInvestisseurPDF(donneesFicheClient({", debut);
  const finAppel = src.indexOf("}));", fin);
  assert.ok(debut > 0 && fin > debut && finAppel > fin);
  const appel = src.slice(fin, finAppel);
  assert.doesNotMatch(appel, /prixAchat|prixNegocie|budgetTravaux/);
});

ok("_shared.jsx délègue la construction du HTML au module vérifié", () => {
  const src = lire("src/Invest/_shared.jsx");
  const debut = src.indexOf("function openFicheClientInvestisseurPDF(");
  const corps = src.slice(debut, src.indexOf("\n}\n", debut));
  assert.match(corps, /construireHtmlFicheClientInvestisseur\(/);
  assert.doesNotMatch(corps, /prixAchat|budgetTravaux/);
});

// ── 3. Rapprochement téléphone / e-mail ─────────────────────────────────────
console.log("3. Normalisation du téléphone et de l'e-mail (numéros fictifs)");

ok("téléphone : formats français ramenés à 10 chiffres", () => {
  const attendu = "0612345678";
  for (const saisie of [
    "06 12 34 56 78",
    "06.12.34.56.78",
    "06-12-34-56-78",
    "0612345678",
    "+33 6 12 34 56 78",
    "+33612345678",
    "0033612345678",
    "0033 6 12 34 56 78",
    "+33 (0)6 12 34 56 78",
    "+33(0)612345678",
    "  06 12 34 56 78  ",
    "Tél : 06 12 34 56 78",
  ]) {
    assert.equal(normaliserTelephone(saisie), attendu, `format « ${saisie} »`);
  }
  assert.equal(normaliserTelephone("01 23 45 67 89"), "0123456789");
  assert.equal(normaliserTelephone(612345678), "612345678"); // nombre sans 0 : rien n'est deviné
});

ok("téléphone : vide, null, sans chiffre → null", () => {
  for (const v of [null, undefined, "", "   ", "—", "pas de tel"]) assert.equal(normaliserTelephone(v), null);
});

ok("téléphone : numéros étrangers ou incomplets → chiffres bruts", () => {
  assert.equal(normaliserTelephone("+44 20 7946 0958"), "442079460958");
  assert.equal(normaliserTelephone("0044 20 7946 0958"), "442079460958");
  assert.equal(normaliserTelephone("+32 470 12 34 56"), "32470123456");
  assert.equal(normaliserTelephone("06 12 34"), "061234");
  assert.equal(normaliserTelephone("+33 6 12"), "33612");
});

ok("e-mail : espaces et casse", () => {
  assert.equal(normaliserEmail("  Jean.Fictif@Exemple.FR "), "jean.fictif@exemple.fr");
  assert.equal(normaliserEmail("a@b.fr"), "a@b.fr");
  assert.equal(normaliserEmail(""), null);
  assert.equal(normaliserEmail("   "), null);
  assert.equal(normaliserEmail(null), null);
  assert.equal(normaliserEmail(undefined), null);
});

ok("memeContact : même e-mail (casse) ou même numéro (format) ; jamais sur deux vides", () => {
  assert.equal(memeContact({ email: "JEAN@EXEMPLE.FR" }, { email: " jean@exemple.fr" }), true);
  assert.equal(memeContact({ telephone: "+33 6 12 34 56 78" }, { telephone: "06.12.34.56.78" }), true);
  assert.equal(memeContact({ email: "a@exemple.fr", telephone: "0612345678" }, { email: "b@exemple.fr", telephone: "0698765432" }), false);
  assert.equal(memeContact({ email: "", telephone: "" }, { email: "", telephone: "" }), false);
  assert.equal(memeContact({ email: null }, { telephone: null }), false);
  assert.equal(memeContact(null, { email: "a@exemple.fr" }), false);
});

ok("ilike exact : % et _ échappés", () => {
  assert.equal(motifIlikeExact("jean_fictif@exemple.fr"), "jean\\_fictif@exemple.fr");
  assert.equal(motifIlikeExact("100%@exemple.fr"), "100\\%@exemple.fr");
  assert.equal(motifIlikeExact("a\\b"), "a\\\\b");
});

ok("trouverParTelephone : retrouve le client quel que soit le format", () => {
  const clients = [
    { id: "c1", telephone: "07 00 00 00 01" },
    { id: "c2", telephone: "+33 6 12 34 56 78" },
    { id: "c3", telephone: null },
  ];
  assert.equal(trouverParTelephone(clients, "06.12.34.56.78")?.id, "c2");
  assert.equal(trouverParTelephone(clients, "0033700000001")?.id, "c1");
  assert.equal(trouverParTelephone(clients, "0699999999"), null);
  assert.equal(trouverParTelephone(clients, ""), null);
  assert.equal(trouverParTelephone(null, "0612345678"), null);
});

ok("Prospection.jsx : findExistingClient utilise la normalisation", () => {
  const src = lire("src/Invest/Prospection.jsx");
  const debut = src.indexOf("const findExistingClient = async");
  const corps = src.slice(debut, src.indexOf("const markProspectAsConverted", debut));
  assert.doesNotMatch(corps, /\\\\D/, "ancienne expression sans effet");
  assert.doesNotMatch(corps, /\.eq\("telephone"/);
  assert.doesNotMatch(corps, /\.eq\("email"/);
  assert.match(corps, /\.ilike\("email", motifIlikeExact\(email\)\)/);
  assert.match(corps, /trouverParTelephone\(/);
});

console.log(`\n${n} contrôles verts (données fictives).`);
