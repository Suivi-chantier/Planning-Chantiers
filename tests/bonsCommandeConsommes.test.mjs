// Exemples issus des tests, données fictives. Les montants du cas CHALONNE
// (bon de commande 4900-000915728 : 478,45 € ; BL 383448 : 423,67 € ; reliquat
// CL-4900-619391060-01 : 54,78 €) reprennent ceux du cahier du 28/11/2026,
// §6 cas 5 ; aucun appel à la base.
import test from "node:test";
import assert from "node:assert/strict";
import {
  resteALivrer, resteApresBl, chercherBonsPourBl, proposerReliquat, ajouterReliquats,
  estBonOuvert, numeroBon, libelleBon, texteReste,
} from "../src/Renovation/bonsCommandeConsommes.mjs";
import { rapprocherFacture } from "../src/Renovation/rapprochementFactures.mjs";

const REXEL = "f-rexel";
const regles = { retirerAgence: true };

// Bon de commande saisi au comptoir avec ses 7 lignes (quantités commandées).
const bon = { id: "bon-915728", doc_type: "bon_commande", doc_numero: "4900-000915728", numero_commande_fournisseur: null,
  fournisseur_id: REXEL, montant_ht: 478.45, date_doc: "2026-09-14", statut_facturation: "en_attente_facture", remplace_par_id: null };
const lignesBon = [
  { reference: "BIZ301612", libelle: "BORN BIZ'WING4 2ENT X100", quantite: 3, prix_unitaire: 33.45, prix_total: 100.35 },
  { reference: "BIZ301613", libelle: "BORN BIZ'WING4 3ENT X50", quantite: 3, prix_unitaire: 21.33, prix_total: 63.99 },
  { reference: "BIZ301615", libelle: "BORN BIZ'WING4 5ENT X25", quantite: 2, prix_unitaire: 16.96, prix_total: 33.92 },
  { reference: "IBOB00877", libelle: "LAN 120X60", quantite: 3, prix_unitaire: 8.169, prix_total: 24.51 },
  { reference: "IBOB01714", libelle: "NEAV 120X60", quantite: 4, prix_unitaire: 24.0114, prix_total: 96.05 },
  { reference: "IBOB01730", libelle: "NIAV 120X60", quantite: 3, prix_unitaire: 23.898, prix_total: 71.69 },
  { reference: "IBOB01746", libelle: "NPAN 120X60", quantite: 3, prix_unitaire: 29.3118, prix_total: 87.94 },
];
// BL comptoir 383448 : 2 livrés sur 3 pour BIZ301612 et BIZ301613.
const bl383448 = { id: "bl-383448", doc_type: "bl", doc_numero: "383448 / 4900", numero_commande_fournisseur: "000915728 / 4900",
  fournisseur_id: REXEL, montant_ht: 423.67, lignes: lignesBon.map(l =>
    ["BIZ301612", "BIZ301613"].includes(l.reference) ? { ...l, quantite: 2, prix_total: Math.round(l.prix_unitaire * 200) / 100 } : l) };

test("reste à livrer par lignes : 478,45 − BL 383448 = 54,78 € (1 × 33,45 + 1 × 21,33)", () => {
  const r = resteALivrer({ bon, lignesBon, bls: [bl383448] });
  assert.equal(r.methode, "lignes");
  assert.equal(r.resteCentimes, 5478);
  assert.equal(r.solde, false);
  const restants = r.articles.filter(a => a.reste > 0).map(a => `${a.reference}:${a.reste}`);
  assert.deepEqual(restants, ["BIZ301612:1", "BIZ301613:1"]);
});

test("rien encore livré : le reste est le montant du bon, même si ses lignes en diffèrent", () => {
  const r = resteALivrer({ bon: { ...bon, montant_ht: 332.32 }, lignesBon: [{ reference: "A", quantite: 1, prix_total: 327.44 }], bls: [] });
  assert.equal(r.resteCentimes, 33232);
});

test("accusé de réception sans lignes : montant de l'en-tête − BL rattachés", () => {
  const accuse = { ...bon, id: "ar-1", doc_type: "accuse_reception", doc_numero: null, numero_commande_fournisseur: "4900-000915728" };
  const r = resteALivrer({ bon: accuse, lignesBon: [], bls: [{ montant_ht: 423.67 }] });
  assert.equal(r.methode, "montant");
  assert.equal(r.resteCentimes, 5478);
  const solde = resteALivrer({ bon: accuse, bls: [{ montant_ht: 423.67 }, { montant_ht: 54.78 }] });
  assert.equal(solde.resteCentimes, 0);
  assert.equal(solde.solde, true);
});

test("montant du bon inconnu : reste INCONNU, jamais 0 ni soldé", () => {
  const r = resteALivrer({ bon: { ...bon, montant_ht: null }, lignesBon: [], bls: [] });
  assert.equal(r.methode, "inconnu");
  assert.equal(r.resteCentimes, null);
  assert.equal(r.solde, false);
  assert.match(texteReste(r), /inconnu/);
});

test("BL sans lignes rattaché à un bon avec lignes : repli sur les montants", () => {
  const r = resteALivrer({ bon, lignesBon, bls: [{ montant_ht: 423.67 }] });
  assert.equal(r.methode, "montant");
  assert.equal(r.resteCentimes, 5478);
});

test("livraison complète : soldé (le reliquat termine la commande)", () => {
  const reliquat = { montant_ht: 54.78, lignes: [
    { reference: "BIZ301612", libelle: "BORN", quantite: 1, prix_total: 33.45 },
    { reference: "BIZ301613", libelle: "BORN", quantite: 1, prix_total: 21.33 }] };
  const r = resteApresBl({ bon, lignesBon, bls: [bl383448], bl: reliquat });
  assert.equal(r.resteCentimes, 0);
  assert.equal(r.solde, true);
});

test("au scan du BL : « Ce BL livre la commande 4900-000915728 » par le n° de commande (formes Rexel différentes)", () => {
  const nouveauBl = { fournisseur_id: REXEL, numero_commande_fournisseur: "000915728 / 4900", montant_ht: 423.67, lignes: bl383448.lignes };
  const c = chercherBonsPourBl({ bl: nouveauBl, bons: [bon], lignesParBon: { [bon.id]: lignesBon }, regles });
  assert.equal(c.length, 1);
  assert.equal(c[0].bon.id, bon.id);
  assert.equal(c[0].raison, "numero");
  assert.equal(c[0].avant.resteCentimes, 47845);
  assert.equal(c[0].apres.resteCentimes, 5478);
  assert.equal(c[0].apres.solde, false);
  assert.equal(c[0].depasse, false);
});

test("au scan du BL : à défaut de n°, par les mêmes articles", () => {
  const sansNumero = { fournisseur_id: REXEL, montant_ht: 54.78, lignes: [
    { reference: "BIZ301612", quantite: 1, prix_total: 33.45 }, { reference: "biz 301613", quantite: 1, prix_total: 21.33 }] };
  const c = chercherBonsPourBl({ bl: sansNumero, bons: [bon], lignesParBon: { [bon.id]: lignesBon }, regles });
  assert.equal(c.length, 1);
  assert.equal(c[0].raison, "articles");
  assert.equal(c[0].articlesCommuns, 2);
  // Un article absent du bon : pas « les mêmes articles ».
  const autre = { ...sansNumero, lignes: [...sansNumero.lignes, { reference: "XYZ999", quantite: 1, prix_total: 5 }] };
  assert.equal(chercherBonsPourBl({ bl: autre, bons: [bon], lignesParBon: { [bon.id]: lignesBon }, regles }).length, 0);
});

test("au scan du BL : ni autre fournisseur, ni bon remplacé / facturé / soldé, ni autre n°", () => {
  const bl = { fournisseur_id: REXEL, numero_commande_fournisseur: "4900-000915728", montant_ht: 10, lignes: [] };
  const bons = [
    { ...bon, id: "a", fournisseur_id: "f-autre" },
    { ...bon, id: "b", remplace_par_id: "x" },
    { ...bon, id: "c", statut_facturation: "facture" },
    { ...bon, id: "d", doc_numero: "4900-000999999" },
    { ...bon, id: "e", doc_type: "bl" },
  ];
  assert.equal(chercherBonsPourBl({ bl, bons, regles }).length, 0);
  // Bon soldé par ses BL rattachés : plus proposé.
  const solde = chercherBonsPourBl({ bl, bons: [{ ...bon, id: "s" }], blsParBon: { s: [{ montant_ht: 478.45 }] }, regles });
  assert.equal(solde.length, 0);
});

test("au scan du BL : un BL qui dépasse le reste est signalé (sans être interdit)", () => {
  const bl = { fournisseur_id: REXEL, numero_commande_fournisseur: "4900-000915728", montant_ht: 500 };
  const c = chercherBonsPourBl({ bl, bons: [bon], regles });
  assert.equal(c.length, 1);
  assert.equal(c[0].depasse, true);
});

test("critère de la tâche : facture → BL CL-4900-619391060-01 (54,78 €) = reliquat de la commande 4900-000915728", () => {
  const reste = resteALivrer({ bon, lignesBon, bls: [bl383448] });
  const livraison = { bl_numero: "CL-4900-619391060-01", commande_numero: "4900000915728", montant_ht: 54.78 };
  const p = proposerReliquat({ livraison, bons: [{ bon, reste }], regles });
  assert.equal(p.length, 1);
  assert.equal(p[0].bon.id, bon.id);
  assert.equal(p[0].resteCentimes, 5478);
  // Montant différent du reste (au-delà de la tolérance) : pas de reliquat.
  assert.equal(proposerReliquat({ livraison: { ...livraison, montant_ht: 54.70 }, bons: [{ bon, reste }], regles }).length, 0);
  // Dans la tolérance : oui.
  assert.equal(proposerReliquat({ livraison: { ...livraison, montant_ht: 54.80 }, bons: [{ bon, reste }], regles }).length, 1);
  // Autre n° de commande : non.
  assert.equal(proposerReliquat({ livraison: { ...livraison, commande_numero: "4900000915729" }, bons: [{ bon, reste }], regles }).length, 0);
  // « Votre commande » (nom de chantier) n'est pas un n° de commande : non.
  assert.equal(proposerReliquat({ livraison: { ...livraison, commande_numero: "CHALONNE" }, bons: [{ bon, reste }], regles }).length, 0);
});

test("critère de la tâche, de bout en bout avec le moteur : proposition « reliquat », bon retiré des correspondances directes", () => {
  const livraison = { bl_numero: "CL-4900-619391060-01", commande_numero: "4900000915728", montant_ht: 54.78, date_livraison: "2026-09-14" };
  const { rapprochements } = rapprocherFacture({
    livraisons: [livraison], documents: [{ ...bon, commande_numero: null }],
    fournisseurId: REXEL, regles, dateFacture: "2026-09-30",
  });
  // Tâche 11b : le moteur ne propose plus jamais le bon lui-même (engagement,
  // pas un coût) ; seule la règle du reliquat ci-dessous le fait apparaître.
  assert.equal(rapprochements[0].document, null);
  assert.equal(rapprochements[0].propositions.some(p => p.document.id === bon.id), false);
  const reste = resteALivrer({ bon, lignesBon, bls: [bl383448] });
  const [r] = ajouterReliquats({ rapprochements, bons: [{ bon, reste }], regles });
  assert.equal(r.reliquats.length, 1);
  assert.equal(r.reliquats[0].resteCentimes, 5478);
  assert.equal(r.propositions.some(p => p.document.id === bon.id), false);
  assert.equal(r.document, null); // proposition seulement, jamais d'appariement automatique
});

test("BL rattaché manquant en base : sans lien, le reste vaut le bon entier et aucun reliquat n'est proposé", () => {
  const reste = resteALivrer({ bon, lignesBon, bls: [] });
  assert.equal(reste.resteCentimes, 47845);
  const livraison = { commande_numero: "4900000915728", montant_ht: 54.78 };
  assert.equal(proposerReliquat({ livraison, bons: [{ bon, reste }], regles }).length, 0);
});

test("libellés", () => {
  assert.equal(estBonOuvert(bon), true);
  assert.equal(numeroBon({ doc_numero: "X", numero_commande_fournisseur: "Y" }), "Y");
  assert.equal(libelleBon(bon), "bon de commande 4900-000915728");
  assert.equal(libelleBon({ doc_type: "accuse_reception", numero_commande_fournisseur: "4900-000925398" }), "accusé de réception 4900-000925398");
  assert.equal(texteReste({ resteCentimes: 5478 }).replace(/\s/g, " "), "54,78 €");
});
