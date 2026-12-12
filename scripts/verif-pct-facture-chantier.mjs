// scripts/verif-pct-facture-chantier.mjs — tâche 6a du projet « Tableau
// d'avancement des situations » : le % facturé des autres pages (relevé
// journalier, Bilan semaine, diagramme financier) vient des situations
// ProGBat, par devis rattaché au chantier — même chiffre que la colonne O.
//
// Exemples issus des tests, données fictives.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  preparerSourcePctFacture, pctFactureChantier, entreesPctFacture, serieRecettesChantier, MOTIF_PCT_FACTURE_INCONNU,
} from "../src/Renovation/pctFactureChantier.mjs";
import { calculerSituationAvancement } from "../src/Renovation/situationAvancement.mjs";
import { computeChantierFinance } from "../src/chantierFinance.mjs";
import { entreesALaDate } from "../src/Renovation/releveJournalier.mjs";
import { seriesReellesChantier } from "../src/Renovation/diagrammeFinancier.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(racine, f), "utf8");
let n = 0;
const test = async (nom, fn) => { await fn(); n++; console.log(`ok ${n} — ${nom}`); };
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg} : ${a} ≠ ${b}`);

// ── Données fictives ────────────────────────────────────────────────────────
const chantiers = [
  { id: "chA", nom: "CHANTIER FICTIF A", operation_id: "op1", statut: "en_cours", progbat_yard_id: 900 },
  { id: "chB", nom: "CHANTIER FICTIF B SANS DEVIS", operation_id: null, statut: "en_cours" },
  { id: "chL1", nom: "LOTISSEMENT FICTIF APPT 1", operation_id: "op2", statut: "en_cours", progbat_yard_id: 910 },
  { id: "chC", nom: "CHANTIER FICTIF C SIGNE TARD", operation_id: null, statut: "en_cours", progbat_yard_id: 920 },
];
const devis = [
  { progbat_quote_id: 1, code: "D-TEST-1", objet: "Travaux principaux", progbat_yard_id: 900, progbat_business_id: 10, montant_ht: 10000, statut: 1, statut_le: "2026-09-01", nature: "principal" },
  { progbat_quote_id: 2, code: "D-TEST-2", objet: "Avenant cuisine", progbat_yard_id: 900, progbat_business_id: 10, montant_ht: 1000, statut: 1, statut_le: "2026-10-15", nature: "avenant" },
  { progbat_quote_id: 3, code: "D-TEST-3", objet: "LOT 1", progbat_yard_id: 910, progbat_business_id: 61, montant_ht: 20000, statut: 1, statut_le: "2026-06-01", nature: "principal" },
  { progbat_quote_id: 4, code: "D-TEST-4", objet: "Travaux", progbat_yard_id: 920, progbat_business_id: 12, montant_ht: 5000, statut: 1, statut_le: "2026-12-05", nature: "principal" },
  { progbat_quote_id: 5, code: "D-REFUSE", objet: "Refusé", progbat_yard_id: 900, progbat_business_id: 10, montant_ht: 99999, statut: 2, nature: "principal" },
];
let num = 5000;
const f = (o) => ({ source: "progbat", progbat_bill_id: ++num, ...o });
const factures = [
  f({ chantier_id: "chA", progbat_quote_id: 1, progbat_type: "advance", date_facture: "2026-09-10", montant_ttc: 3600, progbat_net_total: 3000, progbat_achievement: 0, progbat_situation_number: 0 }),
  f({ chantier_id: "chA", progbat_quote_id: 1, progbat_type: "bill", date_facture: "2026-10-20", montant_ttc: 6000, progbat_net_total: 5000, progbat_achievement: 5000, progbat_situation_number: 1 }),
  f({ chantier_id: "chA", progbat_quote_id: 1, progbat_type: "bill", date_facture: "2026-11-25", montant_ttc: 2400, progbat_net_total: 2000, progbat_achievement: 7000, progbat_situation_number: 2 }),
  f({ chantier_id: "chA", progbat_quote_id: 2, progbat_type: "bill", date_facture: "2026-11-05", montant_ttc: 1200, progbat_net_total: 1000, progbat_achievement: 1000, progbat_situation_number: 1 }),
  f({ chantier_id: "chL1", progbat_quote_id: 3, progbat_type: "bill", date_facture: "2026-12-05", montant_ttc: 2400, progbat_net_total: 2000, progbat_achievement: 15600, progbat_situation_number: 5 }),
];
const bases = [{ cle_ligne: "devis:3", progbat_quote_id: 3, chantier_id: "chL1", date_base: "2026-11-30", avancement: 0.7, pct_facture: 0.68, pct_acompte: 0.71, libelle: "Base intervenante" }];
const prep = preparerSourcePctFacture({ devis, chantiers, factures, bases });

await test("chantier à deux devis : Σ facturé ÷ Σ devis (pondéré par le montant)", () => {
  const r = pctFactureChantier(prep, "chA", "2026-11-30");
  assert.equal(r.etat, "connue");
  proche(r.facture, 8000, "facturé");
  proche(r.montantDevis, 11000, "devis");
  proche(r.valeur, 8000 / 11000, "% facturé");
  assert.equal(r.devis.length, 2, "le devis refusé n'est pas compté");
  assert.match(r.source, /pondérés par leur montant/);
  assert.match(r.source, /D-TEST-1/);
});

await test("même chiffre que la colonne O du tableau d'avancement, devis par devis", () => {
  const res = calculerSituationAvancement({
    dateSituation: "2026-11-30",
    chantiers: [{ id: "chA", nom: "CHANTIER FICTIF A", operation_id: null }],
    devis: [{ id: "1", chantier_id: "chA", code: "D-TEST-1", montant_ht: 10000, avenant: false }, { id: "2", chantier_id: "chA", code: "D-TEST-2", montant_ht: 1000, avenant: true }],
    facturesProgbat: factures,
  });
  const lignes = res.groupes.flatMap((g) => g.lignes);
  const r = pctFactureChantier(prep, "chA", "2026-11-30");
  lignes.forEach((l) => {
    const d = r.devis.find((x) => String(x.id) === String(l.devisId));
    proche(d.pct, l.cellules.O.valeur, `devis ${l.devisId}`);
    assert.equal(d.source, l.cellules.O.source, "même explication au survol");
  });
  proche(lignes[0].cellules.O.valeur, 0.7, "colonne O du devis principal");
});

await test("à une date passée : seules les factures émises jusque-là ; avenant pas encore signé exclu", () => {
  const r = pctFactureChantier(prep, "chA", "2026-10-10");
  proche(r.valeur, 0, "rien facturé au 10/10 (l'acompte n'est pas une situation)");
  assert.equal(r.devis.length, 1, "avenant signé le 15/10 non compté au 10/10");
  proche(pctFactureChantier(prep, "chA", "2026-10-31").valeur, 5000 / 11000, "au 31/10");
});

await test("chantier sans devis lié : « % facturé inconnu », jamais 0", () => {
  const r = pctFactureChantier(prep, "chB", "2026-11-30");
  assert.equal(r.etat, "inconnue");
  assert.equal(r.valeur, null);
  assert.ok(r.motif.startsWith(MOTIF_PCT_FACTURE_INCONNU));
  assert.match(r.source, /aucun devis ProGBat signé/);
  const e = entreesPctFacture(prep, "chB", "2026-11-30");
  assert.equal(e.pctFacture, null);
  assert.equal(pctFactureChantier(prep, "inexistant", "2026-11-30").valeur, null);
});

await test("devis signé après la date : inconnu à cette date", () => {
  const r = pctFactureChantier(prep, "chC", "2026-11-30");
  assert.equal(r.etat, "inconnue");
  assert.match(r.source, /signés après le 30\/11\/2026/);
  proche(pctFactureChantier(prep, "chC", "2026-12-10").valeur, 0, "signé, rien facturé : 0 % (vrai zéro)");
});

await test("base intervenante (affaire 61) : base + documents émis après ; avant la base : inconnu ; sans base : à reprendre", () => {
  const r = pctFactureChantier(prep, "chL1", "2026-12-10");
  proche(r.valeur, 0.68 + 2000 / 20000, "68 % + 2 000 € ÷ 20 000 €");
  assert.match(r.source, /Base intervenante/);
  proche(pctFactureChantier(prep, "chL1", "2026-11-30").valeur, 0.68, "à la date de base");
  assert.equal(pctFactureChantier(prep, "chL1", "2026-11-15").valeur, null, "avant la base : inconnu");
  const sansBase = preparerSourcePctFacture({ devis, chantiers, factures, bases: [] });
  const r2 = pctFactureChantier(sansBase, "chL1", "2026-12-10");
  assert.equal(r2.valeur, null);
  assert.match(r2.motif, /base intervenante à reprendre/);
});

await test("base recalée : la situation à facturer prend l'avancement du tableau (base + points gagnés, colonne E)", () => {
  const inputs = { phasage: { chantier_id: "chL1", ouvrages: [{ id: "oL", libelle: "Lot 1", prix_ht: 20000, heures_devis: 100,
    taches: [{ id: "tL", nom: "tL", heures_estimees: 100, avancement: 60 }] }] }, pointages: [], commandeLignes: [] };
  const journal = [
    { tache_id: "tL", date_realisation: "2026-11-20", avancement_avant: 0, avancement_apres: 40, created_at: "2026-11-20T18:00:00Z" },
    { tache_id: "tL", date_realisation: "2026-12-05", avancement_avant: 40, avancement_apres: 60, created_at: "2026-12-05T18:00:00Z" },
  ];
  const e = entreesPctFacture(prep, "chL1", "2026-12-10", { inputs, journal });
  proche(e.pctFacture, 0.78, "% facturé : base 68 % + 2 000 € ÷ 20 000 €");
  proche(e.avancementSituation.pct, 90, "avancement : base 70 % + 20 points gagnés (40 % → 60 %)");
  // Même chiffre et même explication que la colonne E du tableau.
  const tab = calculerSituationAvancement({ dateSituation: "2026-12-10",
    chantiers: [{ id: "chL1", nom: "LOTISSEMENT FICTIF APPT 1" }],
    devis: [{ id: "3", chantier_id: "chL1", code: "D-TEST-3", affaire: "61", montant_ht: 20000, avenant: false }],
    financeParChantier: { chL1: inputs }, journalParChantier: { chL1: journal }, facturesProgbat: factures,
    basesRecalees: [{ cle: "devis:3", date_base: "2026-11-30", avancement: 0.7, pct_facture: 0.68, pct_acompte: 0.71, libelle: "Base intervenante" }] });
  const E = tab.groupes[0].lignes[0].cellules.E;
  proche(e.avancementSituation.pct, E.valeur * 100, "colonne E");
  assert.ok(e.avancementSituation.source.includes(E.source), "même explication au survol");
  assert.match(e.avancementSituation.source, /gagnés dans l'appli/);
  const fin = computeChantierFinance({ ...inputs, ...e });
  assert.equal(fin.brut.avancementChantier, 60, "l'avancement du phasage, lui, ne change pas");
  proche(fin.brut.situationAFacturer, (90 - 78) / 100 * fin.brut.prixHTChantier, "situation à facturer sur 90 %, pas 60 %");
  assert.ok(JSON.stringify(fin).includes("gagnés dans l'appli"), "survol de la situation : base + points gagnés");
  // Sans les entrées du chantier : avancement inconnu → situation non calculée (jamais l'avancement brut).
  const sansEntrees = entreesPctFacture(prep, "chL1", "2026-12-10");
  assert.equal(sansEntrees.avancementSituation.pct, null);
  assert.equal(computeChantierFinance({ ...inputs, ...sansEntrees }).brut.situationAFacturer, null);
  // Chantier sans base : aucun changement d'avancement.
  assert.equal("avancementSituation" in entreesPctFacture(prep, "chA", "2026-11-30", { inputs, journal }), false);
});

await test("situation à facturer : (avancement − % facturé) × vendu, explication reprise au survol", () => {
  const phasage = { chantier_id: "chA", ouvrages: [{ id: "o1", prix_ht: 12000, heures_devis: 10, taches: [{ id: "t1", nom: "T", heures_vendues: 10, heures_estimees: 10, avancement: 90 }] }] };
  const e = entreesPctFacture(prep, "chA", "2026-11-30");
  const fin = computeChantierFinance({ phasage, pointages: [], commandeLignes: [], ...e });
  const attendu = (fin.brut.avancementChantier - (8000 / 11000) * 100) / 100 * fin.brut.prixHTChantier;
  proche(fin.brut.situationAFacturer, attendu, "situation à facturer");
  const kpi = JSON.stringify(fin);
  assert.ok(kpi.includes("pondérés par leur montant"), "l'explication du % facturé est dans le détail");
  const finB = computeChantierFinance({ phasage, pointages: [], commandeLignes: [], ...entreesPctFacture(prep, "chB", "2026-11-30") });
  assert.equal(finB.brut.situationAFacturer, null, "inconnu → situation à facturer non calculée");
  assert.ok(JSON.stringify(finB).includes("% facturé inconnu"));
});

await test("relevé journalier : % facturé pris à la date du relevé", () => {
  const inputs = { phasage: { chantier_id: "chA", ouvrages: [] }, pointages: [], commandeLignes: [],
    pctFactureALaDate: (d) => entreesPctFacture(prep, "chA", d) };
  proche(entreesALaDate(inputs, [], "2026-10-31").entrees.pctFacture, 5000 / 11000, "relevé du 31/10");
  proche(entreesALaDate(inputs, [], "2026-11-30").entrees.pctFacture, 8000 / 11000, "relevé du 30/11");
});

await test("diagramme : courbe des recettes mois par mois depuis les situations ProGBat", () => {
  const s = serieRecettesChantier(prep, "chA", { jusquau: "2026-12-12" });
  assert.equal(s.renseigne, true);
  assert.deepEqual(s.points.map((p) => p.mois), ["2026-09", "2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(s.points.map((p) => p.cumul), [0, 5000, 8000, 8000]);
  const sansDevis = serieRecettesChantier(prep, "chB", { jusquau: "2026-12-12" });
  assert.equal(sansDevis.renseigne, false);
  assert.match(sansDevis.raison, /% facturé inconnu/);
  const base = serieRecettesChantier(prep, "chL1", { jusquau: "2026-12-12" });
  assert.equal(base.points[0].mois, "2026-11", "avec une base, la courbe commence à la date de base");
  const finance = computeChantierFinance({ phasage: { chantier_id: "chA", ouvrages: [] }, pointages: [], commandeLignes: [] });
  const r = seriesReellesChantier({ finance, etatsFinanciers: null, chantierNom: "X", recettesProgbat: s });
  assert.equal(r.recettes, s, "la courbe ProGBat remplace celle de l'ancien bloc");
  const r2 = seriesReellesChantier({ finance, etatsFinanciers: null, chantierNom: "X", recettesProgbat: sansDevis });
  assert.ok(r2.warnings.some((w) => w.code === "pct_facture_inconnu"));
});

await test("chargeur serveur : % facturé par identifiant, assistant sans accès → inconnu (jamais 0)", async () => {
  const require = createRequire(import.meta.url);
  const { chargerDonneesFinance } = require("../api/_partage/donneesFinanceChantiers.js");
  const tables = {
    phasages: [{ id: "ph1", chantier_id: "chA", chantier_nom: "CHANTIER FICTIF A", ouvrages: [], updated_at: "2026-11-01" }],
    progbat_devis: devis, chantiers, chantier_factures_client: factures, situations_avancement_bases: bases,
  };
  class Req {
    constructor(nom, interdit) { this.nom = nom; this.f = []; this.mode = null; if (interdit.has(nom)) throw new Error(`Table hors périmètre : ${nom}`); }
    select() { return this; } eq(c, v) { this.f.push((r) => String(r[c]) === String(v)); return this; }
    in() { return this; } order() { return this; } range(a, b) { this.p = [a, b]; return this; }
    maybeSingle() { this.mode = "m"; return this; }
    then(res, rej) {
      let rows = (tables[this.nom] || []).filter((r) => this.f.every((x) => x(r)));
      if (this.p) rows = rows.slice(this.p[0], this.p[1] + 1);
      return Promise.resolve(this.mode === "m" ? { data: rows[0] || null, error: null } : { data: rows, error: null }).then(res, rej);
    }
  }
  const client = (interdit = new Set()) => ({ from: (nom) => new Req(nom, interdit) });
  const d = await chargerDonneesFinance(client());
  const ph = d.phasagesUniques[0];
  proche(d.inputsPour(ph, { aujourdhui: "2026-11-30" }).pctFacture, 8000 / 11000, "relevé au 30/11");
  proche(d.inputsPour(ph).pctFactureALaDate("2026-10-31").pctFacture, 5000 / 11000, "relevé au 31/10");
  const ia = await chargerDonneesFinance(client(new Set(["progbat_devis", "situations_avancement_bases", "chantiers"])));
  const e = ia.inputsPour(ia.phasagesUniques[0], { aujourdhui: "2026-11-30" });
  assert.equal(e.pctFacture, null);
  assert.match(e.pctFactureSource, /% facturé inconnu/);
});

await test("lecture des devis ProGBat triée sur une colonne qui existe (progbat_quote_id, pas id)", async () => {
  for (const f of ["src/Renovation/pctFactureChantierLecture.js", "src/Renovation/situationAvancementLecture.js"]) {
    assert.ok(/progbat_devis:\s*"progbat_quote_id"/.test(lire(f)), `${f} : la table progbat_devis n'a pas de colonne id`);
  }
});

await test("lecteurs : plus de % facturé lu par nom dans l'ancien bloc ; bloc conservé", () => {
  const serveur = lire("api/_partage/donneesFinanceChantiers.js");
  assert.ok(!/eq\("key", "etats_financiers"\)/.test(serveur), "relevé journalier : ancien bloc plus lu");
  assert.ok(!/pctFactureParNom/.test(serveur) && !/pctFactureParNom/.test(lire("src/Renovation/BilanSemaine.jsx")), "plus de rapprochement par nom");
  assert.match(lire("src/Renovation/BilanSemaine.jsx"), /pctFacturePourFinance\(sourcePct, ph\.chantier_id, aujourdhui, entreesPct\)/);
  ["src/Renovation/PageChantiers.jsx", "src/Renovation/PageOperations.jsx", "src/Renovation/DiagrammeFinancierConsolide.jsx"]
    .forEach((p) => assert.match(lire(p), /recettesProgbat: recettesPourDiagramme\(/, p));
  assert.match(lire("src/Renovation/EtatsFinanciers.jsx"), /const KEY = "etats_financiers"/, "ancien bloc toujours lisible");
  const mod = lire("src/Renovation/pctFactureChantier.mjs");
  assert.ok(!/supabase|new Date\s*\(\s*\)|Date\.now/.test(mod.replace(/^\/\/.*$/gm, "")), "module pur (aucun accès base, aucune horloge)");
  assert.match(lire("src/Renovation/pctFactureChantier.js"), /export \* from "\.\/pctFactureChantier\.mjs"/);
});

console.log(`verif-pct-facture-chantier : ${n} contrôles OK (exemples issus des tests, données fictives)`);
