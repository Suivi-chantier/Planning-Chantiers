#!/usr/bin/env node
// Vérifie le tableau « Frais généraux réels enregistrés » des États financiers
// (projet banque-et-factures, tâche 12) : module pur
// src/Renovation/fraisGenerauxFactures.mjs (fraisGenerauxReelsParMois), et son
// affichage dans src/Renovation/EtatsFinanciers.jsx.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// fournisseurs, numéros, montants et dates inventés.
//   node scripts/verif-frais-generaux-reels.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  fraisGenerauxParMois, fraisGenerauxReelsParMois, messageLectureFg,
  CATEGORIE_FRAIS_FACTURE, libelleCategorieReelle,
} from "../src/Renovation/fraisGenerauxFactures.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── FIXTURES (données fictives) ─────────────────────────────────────────────
const frais = (ht, numero, date, statut = "rapprochee", libelle = "Frais fictifs") =>
  ({ montant_ht: ht, libelle, facture: { numero, date_facture: date, statut, fournisseur_nom: "NEGOCE FICTIF" } });
const fg = (id, ht, date, categorie, extra = {}) => ({
  id, nature: "frais_generaux", type_document: "facture", categorie_fg: categorie, numero: `FG-${id}`,
  fournisseur_nom: "BAILLEUR FICTIF", date_facture: date, montant_ht: ht, statut: "rapprochee", ...extra,
});
const FRAIS = [
  frais(9.9, "A1", "2026-08-31"),
  frais(9.9, "A2", "2026-09-30"),
  frais(4.2, "A3", "2026-10-31"),
  frais(1.34, "A4", "2026-10-31"),
  frais(9.9, "A5", "2026-10-31"),
  frais(7, "A6", "2026-11-03", "a_rapprocher"),
  frais(5, "A7", "2025-10-03"),
];
const mois = (r, m) => r.mois.find((x) => x.mois === m);

// ─── Frais de factures : mêmes chiffres que le bloc existant ──────────────────
test("frais de factures seuls : chaque mois égal à fraisGenerauxParMois (bloc existant), total identique", () => {
  const ancien = fraisGenerauxParMois(FRAIS, 2026);
  const r = fraisGenerauxReelsParMois({ fraisFactures: FRAIS, annee: 2026 });
  for (const g of r.mois) {
    if (ancien.parMois[g.mois] == null) assert.equal(g.totalHt, null, `mois ${g.mois} sans frais → pas 0`);
    else assert.equal(g.totalHt, ancien.parMois[g.mois], `mois ${g.mois}`);
  }
  assert.equal(r.totalHt, ancien.total);
  assert.equal(r.totalHt, 35.24);
  assert.deepEqual(mois(r, "10").parCategorie.map((c) => [c.categorie, c.totalHt, c.nombre]), [[CATEGORIE_FRAIS_FACTURE, 15.44, 3]]);
  assert.equal(r.categories[0].libelle, libelleCategorieReelle(CATEGORIE_FRAIS_FACTURE));
});

test("frais d'une facture encore à valider : non comptés mais signalés sous leur mois", () => {
  const r = fraisGenerauxReelsParMois({ fraisFactures: FRAIS, annee: 2026 });
  const nov = mois(r, "11");
  assert.equal(nov.totalHt, null);
  assert.equal(nov.aucunePiece, true);
  assert.equal(nov.nonValidees, 1);
  assert.equal(r.nonValidees, 1);
});

// ─── Factures et tickets de frais généraux ────────────────────────────────────
test("factures et tickets FG : rangés par mois et catégorie, en HT, avec les frais de factures", () => {
  const factures = [
    fg("1", 1000, "2026-10-05", "loyer"),
    fg("2", 60.5, "2026-10-12", "carburant", { type_document: "ticket", montant_ttc: 72.6 }),
    fg("3", 40, "2026-10-20", "carburant", { type_document: "ticket" }),
    fg("4", 999, "2026-10-21", "loyer", { nature: "chantier" }), // pas une pièce de frais généraux
  ];
  const r = fraisGenerauxReelsParMois({ factures, fraisFactures: FRAIS, annee: 2026 });
  const oct = mois(r, "10");
  assert.equal(oct.totalHt, 1115.94);
  assert.equal(oct.nombre, 6);
  assert.deepEqual(oct.parCategorie.map((c) => [c.categorie, c.totalHt]), [["loyer", 1000], ["carburant", 100.5], [CATEGORIE_FRAIS_FACTURE, 15.44]]);
  assert.equal(oct.parCategorie.find((c) => c.categorie === "carburant").libelle, "Carburant");
  assert.deepEqual(oct.pieces.filter((p) => p.source === "ticket").map((p) => p.montantHt), [60.5, 40]);
  assert.equal(r.totalHt, 1135.74);
});

test("pièce validée sans montant HT : jamais comptée 0, signalée (mois et catégorie)", () => {
  const r = fraisGenerauxReelsParMois({ factures: [fg("1", null, "2026-03-04", "assurance"), fg("2", "", "2026-04-04", "loyer"), fg("3", 200, "2026-04-09", "loyer")], annee: 2026 });
  const mars = mois(r, "03");
  assert.equal(mars.aucunePiece, false, "une pièce existe");
  assert.equal(mars.totalHt, null, "total inconnu, pas 0");
  assert.equal(mars.sansHt, 1);
  assert.equal(mars.parCategorie[0].totalHt, null);
  const avril = mois(r, "04");
  assert.equal(avril.totalHt, 200);
  assert.equal(avril.sansHt, 1);
  assert.equal(avril.parCategorie[0].sansHt, 1);
  assert.equal(r.sansHt, 2);
});

test("frais de facture sans montant HT : signalé, jamais 0", () => {
  const r = fraisGenerauxReelsParMois({ fraisFactures: [frais(null, "Z", "2026-05-31")], annee: 2026 });
  assert.equal(mois(r, "05").totalHt, null);
  assert.equal(mois(r, "05").sansHt, 1);
  assert.equal(r.totalHt, null);
});

test("pièce à valider signalée, archivée ignorée, sans date comptée à part, autre année exclue", () => {
  const r = fraisGenerauxReelsParMois({
    factures: [
      fg("1", 50, "2026-06-02", "banque", { statut: "a_rapprocher" }),
      fg("2", 50, "2026-06-03", "banque", { statut: "archivee" }),
      fg("3", 50, null, "banque"),
      fg("4", 50, "2025-06-03", "banque"),
    ],
    annee: 2026,
  });
  const juin = mois(r, "06");
  assert.equal(juin.totalHt, null);
  assert.equal(juin.aucunePiece, true);
  assert.equal(juin.nonValidees, 1);
  assert.equal(r.sansDate, 1);
  assert.equal(r.nombre, 0);
  assert.equal(r.totalHt, null);
});

test("catégorie vide ou inconnue : restée visible", () => {
  const r = fraisGenerauxReelsParMois({ factures: [fg("1", 10, "2026-02-02", null), fg("2", 5, "2026-02-03", "zzz")], annee: 2026 });
  const libelles = mois(r, "02").parCategorie.map((c) => c.libelle).sort();
  assert.deepEqual(libelles, ["Catégorie inconnue (zzz)", "Sans catégorie"]);
});

test("aucune pièce : 12 mois « aucune pièce », aucun total à 0", () => {
  const r = fraisGenerauxReelsParMois({ annee: 2026 });
  assert.equal(r.mois.length, 12);
  assert.ok(r.mois.every((g) => g.aucunePiece && g.totalHt === null));
  assert.equal(r.totalHt, null);
  assert.deepEqual(r.categories, []);
});

test("refus de droits → « Données indisponibles pour votre profil », autre erreur affichée telle quelle", () => {
  assert.equal(messageLectureFg({ code: "42501", message: "permission denied for table factures" }), "Données indisponibles pour votre profil.");
  assert.equal(messageLectureFg({ message: "new row violates row-level security policy" }), "Données indisponibles pour votre profil.");
  assert.equal(messageLectureFg({ message: "Failed to fetch" }), "Lecture impossible : Failed to fetch");
  assert.equal(messageLectureFg(null), null);
});

// ─── Module pur, façade, affichage ─────────────────────────────────────────────
test("module pur (aucun Supabase, aucune horloge) et façade .js", () => {
  const src = sansCommentaires(lire("src/Renovation/fraisGenerauxFactures.mjs"));
  assert.ok(!/supabase/i.test(src), "aucun accès Supabase");
  assert.ok(!/new Date|Date\.now/.test(src), "aucune horloge");
  assert.match(lire("src/Renovation/fraisGenerauxFactures.js"), /export \* from "\.\/fraisGenerauxFactures\.mjs"/);
});

test("États financiers : une seule source, explication à l'écran, total saisi à la main inchangé", () => {
  const ef = lire("src/Renovation/EtatsFinanciers.jsx");
  const code = sansCommentaires(ef);
  assert.match(code, /fraisGenerauxReelsParMois\(/);
  assert.ok(!/fraisGenerauxParMois\(/.test(code), "l'ancien bloc séparé est fusionné dans le nouveau tableau");
  assert.ok(!/Frais de factures fournisseurs mis en frais généraux/.test(code), "plus de bloc parallèle");
  assert.match(code, /from\("factures"\)[\s\S]{0,200}\.eq\("nature", "frais_generaux"\)/);
  assert.match(code, /from\("facture_frais"\)[\s\S]{0,200}\.eq\("imputation", "frais_generaux"\)/);
  for (const texte of [
    "Frais généraux réels enregistrés", "aucune pièce enregistrée", "hors taxes", "Saisi à la main",
    "Ils ne remplacent pas le total saisi à la main", "Un mois peut être incomplet", "montant HT inconnu",
    "encore à valider", "sans calcul d'écart",
  ]) assert.ok(ef.includes(texte), `texte attendu à l'écran : ${texte}`);
  // Le total saisi à la main, les moyennes et le taux horaire FG ne lisent que la saisie.
  assert.match(code, /const totalFG = parsed\.reduce\(\(s, p\) => s \+ p\.fg, 0\);/);
  assert.match(code, /const tauxHoraire = moyH > 0 \? moyFG \/ moyH : 0;/);
  const bloc = code.slice(code.indexOf("function FraisGenerauxReels("), code.indexOf("const libelleCourtCat"));
  assert.ok(bloc.length > 100);
  assert.ok(!/setMonths|updateField|\.(insert|update|upsert|delete|rpc)\(/.test(bloc), "affichage seul");
  assert.ok(!/totalFG|tauxHoraire|moyFG/.test(bloc), "aucun calcul avec le total saisi");
});

test("journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /frais généraux réels enregistrés, par mois et par catégorie/i);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`✓ ${nom}`); } catch (e) { ko++; console.error(`✗ ${nom}\n  ${e.stack || e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications passées.`);
if (ko) process.exit(1);
