// Factures comptant à l'unité d'un fournisseur récapitulatif (tâche 14).
// Exemples issus des tests, données fictives : numéros, montants et références
// inventés. Aucun texte ni chiffre de vraie facture n'est versé dans le dépôt.
import test from "node:test";
import assert from "node:assert/strict";
import {
  regleFacturesUnitaires, estFactureUnitaire, typeFacturationFacture, libelleFactureUnitaire,
} from "../src/Renovation/factureUnitaire.mjs";
import { rapprocherFacture } from "../src/Renovation/rapprochementFactures.mjs";
import { lireFacturePdf } from "../src/Renovation/lecturePdfTexte.mjs";
import { listerAchats } from "../src/Renovation/achatsParMois.mjs";
import * as F from "./fixtures/factures-texte/facturesFictives.mjs";

// Règle telle qu'enregistrée pour le fournisseur récapitulatif (données fictives).
const REGLES = {
  retirerAgence: true, prefixes: ["CL-4900-", "CL-4903-"],
  factures_unitaires: { numero: "^4900\\d{5}$", comptant: true },
};
const FOURN = { id: "f-rx", nom: "GROSSISTE", type_facturation: "recapitulative", regles_numero: REGLES };

test("règle absente, vide ou illisible : aucune facture à l'unité (comportement inchangé)", () => {
  assert.equal(regleFacturesUnitaires({}), null);
  assert.equal(regleFacturesUnitaires({ factures_unitaires: {} }), null);
  assert.deepEqual(estFactureUnitaire({ numero: "490000001", mode_reglement: "comptant", bls: [{}] }, {}), { unitaire: false, raison: null });
  // Expression illisible ignorée, sans erreur ; « comptant » reste utilisable.
  const r = regleFacturesUnitaires({ factures_unitaires: { numero: "([", comptant: true } });
  assert.equal(r.motif, null);
  assert.equal(r.comptant, true);
});

test("reconnue par le n° de facture (données fictives)", () => {
  assert.deepEqual(estFactureUnitaire({ numero: "490000001" }, REGLES), { unitaire: true, raison: "numero" });
  assert.deepEqual(estFactureUnitaire({ numero: " 4900 00002 " }, REGLES), { unitaire: true, raison: "numero" });
  // Facture mensuelle (série 96…) : non.
  assert.equal(estFactureUnitaire({ numero: "960000001", mode_reglement: "LCR", bls: [{}, {}] }, REGLES).unitaire, false);
});

test("reconnue par « Paiement au comptant » avec un seul BL, jamais avec plusieurs (données fictives)", () => {
  const regles = { factures_unitaires: { comptant: true } };
  assert.deepEqual(estFactureUnitaire({ numero: "123", mode_reglement: "comptant", bls: [{}] }, regles), { unitaire: true, raison: "comptant" });
  assert.deepEqual(estFactureUnitaire({ numero: "123", tient_lieu_de_bl: true, bls: [{}] }, regles), { unitaire: true, raison: "comptant" });
  assert.equal(estFactureUnitaire({ numero: "123", mode_reglement: "comptant", bls: [{}, {}] }, regles).unitaire, false);
  assert.equal(estFactureUnitaire({ numero: "123", mode_reglement: "LCR", bls: [{}] }, regles).unitaire, false);
  // Sans « comptant: true », la mention seule ne suffit pas.
  assert.equal(estFactureUnitaire({ numero: "123", mode_reglement: "comptant", bls: [{}] }, { factures_unitaires: { numero: "^4900\\d{5}$" } }).unitaire, false);
});

test("marque enregistrée avec la facture (vue Achats par mois)", () => {
  assert.deepEqual(estFactureUnitaire({ numero: "X1", facture_unitaire: true }, REGLES), { unitaire: true, raison: "marque" });
});

test("type de facturation de la facture : par_livraison seulement pour une facture à l'unité d'un récapitulatif", () => {
  assert.equal(typeFacturationFacture(FOURN, { numero: "490000001" }), "par_livraison");
  assert.equal(typeFacturationFacture(FOURN, { numero: "960000001" }), "recapitulative");
  assert.equal(typeFacturationFacture({ type_facturation: "par_livraison", regles_numero: REGLES }, { numero: "960000001" }), "par_livraison");
  assert.equal(typeFacturationFacture({ type_facturation: "recapitulative", regles_numero: {} }, { numero: "490000001" }), "recapitulative");
  assert.equal(typeFacturationFacture(null, { numero: "490000001" }), null);
});

test("libellé affiché", () => {
  assert.equal(libelleFactureUnitaire(null), null);
  assert.match(libelleFactureUnitaire("numero"), /1 facture = 1 BL/);
});

test("lecture sans IA d'une facture comptant (exemple issu des tests, données fictives) → facture à l'unité", () => {
  const r = lireFacturePdf(F.rexelComptant());
  assert.equal(r.resultat.tient_lieu_de_bl, true);
  assert.equal(r.resultat.mode_reglement, "comptant");
  assert.equal(r.resultat.bls.length, 1);
  assert.equal(typeFacturationFacture(FOURN, r.resultat), "par_livraison");
  // Même résultat par la seule mention, sans le motif de n°.
  assert.equal(estFactureUnitaire(r.resultat, { factures_unitaires: { comptant: true } }).raison, "comptant");
  // Facture mensuelle fictive : ni mention, ni n° de la série.
  const m = lireFacturePdf(F.rexelMensuelle());
  assert.equal(m.resultat.tient_lieu_de_bl, false);
  assert.equal(typeFacturationFacture(FOURN, m.resultat), "recapitulative");
});

// Achats en attente de facture chez le fournisseur (données fictives).
const docs = [
  { id: "d1", fournisseur_id: "f-rx", doc_type: "bl", doc_numero: "000500200 / 4900", montant_ht: 250, date_doc: "2026-11-17", statut_facturation: "en_attente_facture" },
  { id: "d2", fournisseur_id: "f-rx", doc_type: "bl", doc_numero: "000500300 / 4900", montant_ht: 80, date_doc: "2026-11-05", statut_facturation: "en_attente_facture" },
  { id: "d3", fournisseur_id: "f-rx", doc_type: "bl", doc_numero: "000500301 / 4900", montant_ht: 42, date_doc: "2026-11-10", statut_facturation: "en_attente_facture" },
];
const comptant = { bl_numero: "000500200", commande_numero: "4900000600009", montant_ht: 250, date_livraison: "2026-11-17", facture_numero: "490000001" };

test("BL déjà saisi : la facture comptant se rapproche par le n° du BL (exemple issu des tests, données fictives)", () => {
  const r = rapprocherFacture({ livraisons: [comptant], documents: docs, fournisseurId: "f-rx", regles: REGLES, dateFacture: "2026-11-18" });
  const [x] = r.rapprochements;
  assert.equal(x.document.id, "d1");
  assert.equal(x.mode, "numero");
  assert.equal(x.conforme, true);
  // Le moteur liste les autres achats du mois, mais pour une facture à l'unité
  // l'écran ne les affiche pas comme « absents de la facture » (par_livraison).
  assert.deepEqual(r.absentsFacture.map(d => d.id).sort(), ["d2", "d3"]);
  assert.equal(typeFacturationFacture(FOURN, { numero: "490000001" }), "par_livraison");
});

test("BL saisi sous son n° de commande : appariement via « Notre Réf » à montant égal (données fictives)", () => {
  const sousCommande = [{ id: "c1", fournisseur_id: "f-rx", doc_type: "bl", doc_numero: null, numero_commande_fournisseur: "000600009 / 4900", montant_ht: 250, date_doc: "2026-11-17", statut_facturation: "en_attente_facture" }];
  const [x] = rapprocherFacture({ livraisons: [comptant], documents: sousCommande, fournisseurId: "f-rx", regles: REGLES, dateFacture: "2026-11-18" }).rapprochements;
  assert.equal(x.document?.id, "c1");
  assert.equal(x.mode, "commande");
});

test("aucun BL saisi : « BL manquant », à saisir depuis la facture (données fictives)", () => {
  const [x] = rapprocherFacture({ livraisons: [comptant], documents: docs.slice(1), fournisseurId: "f-rx", regles: REGLES, dateFacture: "2026-11-18" }).rapprochements;
  assert.equal(x.document, null);
  assert.deepEqual(x.propositions, []); // aucun achat du même montant à ±3 jours
});

test("Achats par mois : une facture comptant du mois ne déclenche pas « absent de la facture » (données fictives)", () => {
  const commandes = docs.slice(1).map(d => ({ ...d, fournisseur_nom: "GROSSISTE", created_at: d.date_doc }));
  const base = { commandes, fournisseurs: [FOURN], moisCourant: "2026-12" };
  const facture = (id, numero, extra = {}) => ({ id, numero, fournisseur_id: "f-rx", fournisseur_nom: "GROSSISTE", montant_ht: 250, date_facture: "2026-11-18", periode: "2026-11", statut: "a_rapprocher", ...extra });
  // Seulement la facture comptant (reconnue par son n°, ou par la marque).
  for (const f of [facture("u1", "490000001"), facture("u2", "123456", { facture_unitaire: true })]) {
    const achats = listerAchats({ ...base, factures: [f] });
    assert.ok(achats.every(a => !a.absentFacture), f.numero);
  }
  // La facture mensuelle de novembre arrive : les BL non facturés sont signalés.
  const achats = listerAchats({ ...base, factures: [facture("u1", "490000001"), facture("m1", "960000001", { montant_ht: 2000 })] });
  assert.ok(achats.filter(a => a.kind === "cmd").every(a => a.absentFacture));
});
