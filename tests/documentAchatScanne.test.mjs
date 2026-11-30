// Exemples issus des tests, données fictives (formes inspirées des documents
// Rexel / Partedis décrits dans le cahier du 28/11/2026 ; aucun appel à la base).
import test from "node:test";
import assert from "node:assert/strict";
import {
  classerDocumentScanne, lireFichierAccuse, numeroCommandeAccuse, ressembleFacture,
  memeNumeroCommande, compteCommeAchat, estAccuseReception, noteAccuse,
  ACCUSE_RECEPTION, LIBELLES_TYPE_DOCUMENT,
} from "../src/Renovation/documentAchatScanne.mjs";
import { listerAchats } from "../src/Renovation/achatsParMois.mjs";
import { itemsEncoursFournisseurs } from "../src/Renovation/encoursFournisseursPageV1.mjs";
import { cleCommande } from "../src/Renovation/rapprochementFactures.mjs";

test("accusé Rexel 000925398 : rangé en commande « BL à venir », n° → n° de commande", () => {
  const r = classerDocumentScanne({
    lecture: { fournisseur: "REXEL", doc_type: "accuse_reception", doc_numero: null, commande_numero: "000925398",
      indice_type: "ACCUSE DE RECEPTION N° 000925398", montant_ht: 120.5, lignes: [{ designation: "Câble", prix_total: 120.5 }] },
    nomsFichiers: ["EMP_000925398_4900.PDF"],
  });
  assert.equal(r.doc_type, ACCUSE_RECEPTION);
  assert.equal(r.accuse, true);
  assert.equal(r.doc_numero, "");
  assert.equal(r.numero_en_attente, true);
  assert.equal(r.type_evenement, "commande");
  assert.equal(r.numero_commande_fournisseur, "4900-000925398");
  assert.equal(r.alertes[0].code, "accuse_reception");
  assert.match(r.alertes[0].message, /BL à venir/);
  assert.match(r.alertes[0].message, /aucun coût/);
  // Le n° rangé est comparable à « Notre Réf » de la facture Rexel.
  assert.equal(cleCommande(r.numero_commande_fournisseur, { retirerAgence: true }), cleCommande("4900000925398", { retirerAgence: true }));
});

test("accusé reconnu même si l'IA a répondu « bl » : texte lu ou nom de fichier EMP_", () => {
  const parTexte = classerDocumentScanne({ lecture: { doc_type: "bl", doc_numero: "000925398", indice_type: "Nous accusons réception de votre commande" } });
  assert.equal(parTexte.doc_type, ACCUSE_RECEPTION);
  assert.equal(parTexte.doc_numero, "");
  assert.equal(parTexte.numero_commande_fournisseur, "000925398");
  const parFichier = classerDocumentScanne({ lecture: { doc_type: "bl", doc_numero: "000925398" }, nomsFichiers: ["scan.jpg", "EMP_000925398_4900.PDF"] });
  assert.equal(parFichier.doc_type, ACCUSE_RECEPTION);
  assert.equal(parFichier.numero_commande_fournisseur, "4900-000925398");
  // Sans rien lu : le n° vient du nom de fichier.
  assert.equal(numeroCommandeAccuse({}, lireFichierAccuse(["EMP_000925398_4900.PDF"])), "4900-000925398");
});

test("bon d'emporte Partedis EMPORTE_… : reste un BL", () => {
  assert.equal(lireFichierAccuse(["EMPORTE_12353857_571678.PDF"]), null);
  const r = classerDocumentScanne({ lecture: { doc_type: "bl", doc_numero: "12353857 / 571678" }, nomsFichiers: ["EMPORTE_12353857_571678.PDF"] });
  assert.equal(r.doc_type, "bl");
  assert.equal(r.doc_numero, "12353857 / 571678");
  assert.deepEqual(r.alertes, []);
});

test("BL ordinaire : n° de commande gardé, référence client jamais prise pour un n°", () => {
  const r = classerDocumentScanne({ lecture: { doc_type: "bl", doc_numero: "000383912", commande_numero: "4900000917429" } });
  assert.equal(r.doc_type, "bl");
  assert.equal(r.numero_commande_fournisseur, "4900000917429");
  assert.equal(r.numero_en_attente, false);
  assert.equal(classerDocumentScanne({ lecture: { doc_type: "bl", commande_numero: "TOUR BOUTON" } }).numero_commande_fournisseur, "");
  assert.equal(classerDocumentScanne({ lecture: { doc_type: "inconnu" } }).doc_type, "bl");
});

test("alerte « ressemble à une facture » : signal de l'IA ou n° de facture Partedis", () => {
  const ia = classerDocumentScanne({ lecture: { doc_type: "bl", ressemble_facture: true, indice_type: "FACTURE N° 961106792" } });
  assert.equal(ia.alertes.length, 1);
  assert.equal(ia.alertes[0].code, "ressemble_facture");
  assert.match(ia.alertes[0].message, /FACTURE N° 961106792/);
  assert.equal(ressembleFacture({ doc_numero: "9302110 / 571678" }).oui, true);
  assert.equal(ressembleFacture({ doc_numero: "12196097/ 571678" }).oui, false);
  assert.equal(ressembleFacture({ doc_type: "facture" }).oui, true);
  assert.equal(ressembleFacture({ doc_type: "bl", doc_numero: "000383912" }).oui, false);
  // Le document reste enregistrable : le type n'est pas forcé.
  assert.equal(ia.doc_type, "bl");
});

test("doublon d'accusé : même commande sous ses différentes écritures", () => {
  assert.equal(memeNumeroCommande("4900-000925398", "000925398 / 4900"), true);
  assert.equal(memeNumeroCommande("4900000925398", "925398"), true);
  assert.equal(memeNumeroCommande("4900-000925398", "4903-000925398"), false);
  assert.equal(memeNumeroCommande("4900-000925398", "4900-000925399"), false);
  assert.equal(memeNumeroCommande("", "925398"), false);
});

test("un accusé n'ajoute rien aux achats ni à l'encours fournisseurs", () => {
  const accuse = { id: "a1", doc_type: ACCUSE_RECEPTION, fournisseur_id: "rx", fournisseur_nom: "REXEL", doc_numero: null,
    numero_commande_fournisseur: "4900-000925398", montant_ht: 120.5, date_doc: "2026-11-02", statut_facturation: "en_attente_facture", source: "mobile" };
  const bl = { ...accuse, id: "b1", doc_type: "bl", doc_numero: "000390001", montant_ht: 80 };
  assert.equal(estAccuseReception(accuse), true);
  assert.equal(compteCommeAchat(accuse), false);
  assert.equal(compteCommeAchat(bl), true);
  const enc = itemsEncoursFournisseurs({ commandes: [accuse, bl] });
  assert.equal(enc.length, 1);
  assert.equal(enc[0].montant, 80);
  const ids = listerAchats({ commandes: [accuse, bl], moisCourant: "2026-11" }).map(a => a.id);
  assert.ok(!ids.includes("a1"), "l'accusé n'apparaît pas dans les achats par mois");
  assert.ok(ids.includes("b1"));
});

test("libellés et note", () => {
  assert.equal(LIBELLES_TYPE_DOCUMENT[ACCUSE_RECEPTION], "Accusé de réception");
  assert.match(noteAccuse("CHANTIER TEST"), /chantier prévu : CHANTIER TEST/);
  assert.match(noteAccuse(""), /^Accusé de réception de commande\. Aucun coût/);
});
