// Lecture des factures par la couche texte du PDF, sans IA (tâche 13).
// Exemples issus des tests, données fictives : factures inventées de même
// format que celles de Rexel, Partedis, Würth et Cromology (voir
// tests/fixtures/factures-texte/facturesFictives.mjs). Aucun texte de vraie
// facture n'est versé dans le dépôt.
import test from "node:test";
import assert from "node:assert/strict";
import {
  lireFacturePdf, lignesDepuisItems, texteDesLignes, controlerCoherence, comparerLectures,
  nombreFr, dateIso, tvasDuTexte, LECTURE_ACTIVE,
} from "../src/Renovation/lecturePdfTexte.mjs";
import * as F from "./fixtures/factures-texte/facturesFictives.mjs";

const blsDe = (r) => Object.fromEntries(r.resultat.bls.map(b => [b.bl_numero, b.montant_ht]));
const fraisDe = (r) => r.resultat.frais.map(f => [f.libelle, f.montant_ht]);

// ─── Rexel (données fictives) ──────────────────────────────────────────────

test("Rexel mensuelle : 5 BL sur 2 pages, P.F.A., total 1 467,98 € (données fictives)", () => {
  const r = lireFacturePdf(F.rexelMensuelle());
  assert.equal(r.cle, "REXEL");
  assert.equal(r.raison, null);
  const x = r.resultat;
  assert.equal(x.lu_sans_ia, true);
  assert.equal(x.tva_fournisseur, "FR26309304616");
  assert.equal(x.numero, "910000001");
  assert.equal(x.date_facture, "2026-10-31");
  assert.equal(x.periode, "2026-10");
  assert.equal(x.date_echeance, "2026-11-30");
  assert.equal(x.mode_reglement, "LCR");
  assert.equal(x.montant_ht, 1467.98);
  assert.equal(x.montant_tva, 293.6);
  assert.equal(x.montant_ttc, 1761.58);
  assert.deepEqual(fraisDe(r), [["P.F.A.", 9.9]]);
  assert.deepEqual(blsDe(r), {
    "000500101": 120.4, "000500102": 75.1, "CL-4900-700000001-01": 1234.5,
    "CL-4903-700000002-01": 18.09, "000150001": 9.99,
  });
  // « Notre Réf » = n° de commande ; « Votre commande » (+ « Chantier n° ») = référence client.
  const cl = x.bls.find(b => b.bl_numero === "CL-4900-700000001-01");
  assert.equal(cl.commande_numero, "4900000600003");
  assert.equal(cl.reference_client, "BRAVO Chantier n° TLV");
  assert.equal(cl.date_livraison, "2026-10-23");
  assert.equal(x.bls.find(b => b.bl_numero === "000500102").reference_client, "ALPHA");
  assert.equal(x.bls.find(b => b.bl_numero === "000150001").commande_numero, "4903000700002");
});

test("Rexel comptant à l'unité : 1 BL, pas de P.F.A., réglement comptant (données fictives)", () => {
  const r = lireFacturePdf(F.rexelComptant());
  assert.deepEqual(blsDe(r), { "000500200": 250 });
  assert.deepEqual(r.resultat.frais, []);
  assert.equal(r.resultat.montant_ht, 250);
  assert.equal(r.resultat.mode_reglement, "comptant");
  assert.equal(r.resultat.date_echeance, null);
});

// ─── Partedis (données fictives) ───────────────────────────────────────────

test("Partedis : BL = total HT − frais de facturation ; frais en frais (données fictives)", () => {
  const r = lireFacturePdf(F.partedisAvecFraisFacturation());
  assert.equal(r.cle, "PARTEDIS");
  assert.equal(r.resultat.numero, "9400001/500000");
  assert.equal(r.resultat.montant_ht, 44.7);
  assert.deepEqual(blsDe(r), { "12900001": 40.5 });
  assert.deepEqual(fraisDe(r), [["Frais facturation", 4.2]]);
  const b = r.resultat.bls[0];
  assert.equal(b.numero_livraison, "12900001");
  assert.equal(b.commande_numero, "18900001");
  assert.equal(b.date_livraison, "2026-10-01");
  assert.equal(b.reference_client, "Echo/RDC");
});

test("Partedis : le port reste dans le BL (données fictives)", () => {
  const r = lireFacturePdf(F.partedisAvecPort());
  assert.deepEqual(blsDe(r), { "12900002": 111.3 });
  assert.deepEqual(r.resultat.frais, []);
});

test("Partedis sur 2 pages, pied répété (données fictives)", () => {
  const r = lireFacturePdf(F.partedisDeuxPages());
  assert.equal(r.raison, null);
  assert.deepEqual(blsDe(r), { "12900003": 202.6 });
});

// ─── Würth (données fictives) ──────────────────────────────────────────────

test("Würth : BL = n° de livraison, montant = base TVA (données fictives)", () => {
  const r = lireFacturePdf(F.wurthSimple());
  assert.equal(r.cle, "WURTH");
  const x = r.resultat;
  assert.equal(x.numero, "4400000001");
  assert.equal(x.montant_ht, 50);
  assert.deepEqual(blsDe(r), { "8100000001": 50 });
  assert.deepEqual(x.frais, []);
  assert.equal(x.bls[0].commande_numero, "2290000001");
  assert.equal(x.bls[0].reference_client, "STOCK");
  assert.equal(x.mode_reglement, "traite");
});

test("Würth : éco-contribution comprise, sans référence client, TTC sur la même ligne (données fictives)", () => {
  const r = lireFacturePdf(F.wurthEcoContribution());
  assert.deepEqual(blsDe(r), { "8100000002": 121.5 });
  assert.equal(r.resultat.bls[0].reference_client, null);
});

test("Würth : totaux en page 2 (données fictives)", () => {
  const r = lireFacturePdf(F.wurthDeuxPages());
  assert.deepEqual(blsDe(r), { "8100000003": 33 });
  assert.equal(r.resultat.bls[0].reference_client, "ALPHA");
});

// ─── Cromology (données fictives) ──────────────────────────────────────────

test("Cromology : 2 BL = somme des lignes, F.F. en frais (données fictives)", () => {
  const r = lireFacturePdf(F.cromologyDeuxBl());
  assert.equal(r.cle, "CROMOLOGY");
  assert.equal(r.resultat.numero, "29000001");
  assert.equal(r.resultat.montant_ht, 169.09);
  assert.equal(r.resultat.date_echeance, "2026-11-30");
  assert.deepEqual(blsDe(r), { "15900001": 112.5, "15900002": 55.25 });
  assert.deepEqual(fraisDe(r), [["F.F. FRAIS DE FACTURATION", 1.34]]);
  assert.equal(r.resultat.bls[0].commande_numero, "19900001");
  assert.equal(r.resultat.bls[0].reference_client, "HOTEL");
  assert.equal(r.resultat.bls[1].reference_client, null);
});

test("forme du résultat identique à celle de l'IA (données fictives)", () => {
  const cles = ["fournisseur", "tva_fournisseur", "numero", "date_facture", "periode", "date_echeance", "mode_reglement", "montant_ht", "montant_tva", "montant_ttc", "bls", "frais", "incertitudes"];
  const clesBl = ["bl_numero", "numero_livraison", "commande_numero", "date_livraison", "reference_client", "montant_ht"];
  for (const f of [F.rexelMensuelle, F.partedisAvecFraisFacturation, F.wurthSimple, F.cromologyDeuxBl]) {
    const x = lireFacturePdf(f()).resultat;
    for (const c of cles) assert.ok(c in x, `${f.name} : ${c}`);
    for (const b of x.bls) assert.deepEqual(Object.keys(b).sort(), [...clesBl].sort());
  }
  assert.deepEqual(LECTURE_ACTIVE, { REXEL: true, PARTEDIS: true, WURTH: true, CROMOLOGY: true });
});

// ─── Refus : l'IA reprend la main (données fictives faussées à dessein) ────

test("Rexel : un sous-total de BL mal lu → Σ BL ≠ Total H.T. imprimé → pas de lecture", () => {
  const r = lireFacturePdf(F.remplacer(F.rexelMensuelle(), "120,40", "120,04"));
  assert.equal(r.resultat, null);
  assert.equal(r.tva, "FR26309304616"); // le fournisseur reste reconnu (consignes de l'IA)
  assert.equal(r.cle, "REXEL");
});

test("Rexel : P.F.A. mal lue → Total H.T. + P.F.A. ≠ NET H.T. → pas de lecture", () => {
  assert.equal(lireFacturePdf(F.remplacer(F.rexelMensuelle(), "9,90", "9,09")).resultat, null);
});

test("Rexel : BL jamais refermé par son sous-total → pas de lecture", () => {
  const pages = F.rexelMensuelle().map(p => p.filter(it => it.str !== "Sous total HT BL 000500102"));
  assert.equal(lireFacturePdf(pages).resultat, null);
});

test("Partedis : total HT incohérent avec sous-total + cases → pas de lecture", () => {
  assert.equal(lireFacturePdf(F.remplacer(F.partedisAvecFraisFacturation(), "4.20", "4.02")).resultat, null);
});

test("Partedis : escompte présent (jamais vu) → pas de lecture", () => {
  assert.equal(lireFacturePdf(F.partedisDeuxPages({ escompte: "1.00" })).resultat, null);
});

test("Würth : deux livraisons sur la facture → pas de lecture (montants non séparables)", () => {
  const [p] = F.wurthSimple();
  const copie = p.filter(it => /^Livraison\/Date|^8100000001\//.test(it.str))
    .map(it => ({ ...it, str: it.str.replace("8100000001", "8100000009"), y: it.y - 100 }));
  assert.equal(lireFacturePdf([[...p, ...copie]]).resultat, null);
});

test("Würth : TVA incohérente avec la base → pas de lecture", () => {
  assert.equal(lireFacturePdf(F.remplacer(F.wurthSimple(), "60,00", "61,00")).resultat, null);
});

test("Cromology : une ligne d'article perdue → Σ lignes ≠ Montant HT → pas de lecture", () => {
  const pages = F.cromologyDeuxBl().map(p => p.filter(it => it.str !== "22.50"));
  assert.equal(lireFacturePdf(pages).resultat, null);
});

test("Cromology : F.F. mal lu → pied + F.F. ≠ HT de la ligne machine → pas de lecture", () => {
  assert.equal(lireFacturePdf(F.remplacer(F.cromologyDeuxBl(), "1.34", "1.43")).resultat, null);
});

test("PDF sans texte (photo, scan) → pas de lecture, pas de fournisseur", () => {
  const r = lireFacturePdf([[], []]);
  assert.equal(r.resultat, null);
  assert.equal(r.tva, null);
  assert.match(r.raison, /pas de couche texte/);
});

test("fournisseur sans lecteur : TVA rendue, pas de lecture (données fictives)", () => {
  const pages = [[
    { str: "FACTURE N° 123456 du 01/10/2026 — fournisseur quelconque, texte assez long pour être lu", x: 10, y: 700, w: 300, h: 8 },
    { str: "N° TVA : FR12345678901 — client FR52921024584", x: 10, y: 680, w: 200, h: 8 },
  ]];
  const r = lireFacturePdf(pages);
  assert.equal(r.resultat, null);
  assert.equal(r.cle, null);
  assert.equal(r.tva, "FR12345678901");
});

test("lecteur en observation : résultat calculé mais marqué non actif (données fictives)", () => {
  const r = lireFacturePdf(F.wurthSimple(), { actifs: { WURTH: false } });
  assert.equal(r.active, false);
  assert.ok(r.resultat);
});

test("tolérance du fournisseur appliquée au contrôle commun (données fictives)", () => {
  const x = { numero: "1", montant_ht: 100, bls: [{ bl_numero: "a", montant_ht: 99.9 }], frais: [] };
  assert.equal(controlerCoherence(x, { tolerance: 0.05 }).ok, false);
  assert.equal(controlerCoherence(x, { tolerance: 0.1 }).ok, true);
  assert.equal(controlerCoherence({ ...x, bls: [] }).ok, false);
  assert.equal(controlerCoherence({ ...x, bls: [{ bl_numero: "a", montant_ht: null }] }).ok, false);
});

// ─── Outils ────────────────────────────────────────────────────────────────

test("nombres, dates et TVA", () => {
  assert.equal(nombreFr("6 619,44"), 6619.44);
  assert.equal(nombreFr("1.234,56"), 1234.56);
  assert.equal(nombreFr("200.29"), 200.29);
  assert.equal(nombreFr(".09"), 0.09);
  assert.equal(nombreFr("abc"), null);
  assert.equal(dateIso("16.10.26"), "2026-10-16");
  assert.equal(dateIso("31/10/2026"), "2026-10-31");
  assert.equal(dateIso("31-10-2026"), "2026-10-31");
  assert.deepEqual(tvasDuTexte("N° TVA FR 57 668 502 966 ; client FR52921024584"), ["FR57668502966"]);
});

test("lignes reconstituées : cellules d'une même hauteur, de gauche à droite", () => {
  const l = lignesDepuisItems([[
    { str: "9,90", x: 237, y: 205, w: 13, h: 6 }, { str: "2", x: 59, y: 205.5, w: 4, h: 6 },
    { str: "P.F.A", x: 230, y: 225, w: 16, h: 6 },
  ]]);
  assert.equal(texteDesLignes(l), "P.F.A\n2 9,90");
  assert.equal(l[1].cellules.length, 2);
});

test("mode observation : écarts lisibles entre lecteur et IA (données fictives)", () => {
  const lecteur = { numero: "9400001/500000", montant_ht: 44.7, date_facture: "2026-10-31", bls: [{ bl_numero: "12900001", montant_ht: 40.5 }], frais: [{ montant_ht: 4.2 }] };
  assert.deepEqual(comparerLectures(lecteur, { ...lecteur, bls: [{ bl_numero: "12900001", montant_ht: "40,50" }] }), []);
  const ecarts = comparerLectures(lecteur, { ...lecteur, montant_ht: 40, bls: [{ bl_numero: "999", montant_ht: 1 }], frais: [] });
  assert.equal(ecarts.length, 4);
});
