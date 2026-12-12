// ─────────────────────────────────────────────────────────────────────────────
// verif-situation-avancement — tableau d'avancement des situations, tâche 1a
// (docs/projets/tableau-avancement-situations.md).
//
//   1. Module pur situationAvancement.mjs (ni Supabase, ni horloge) + façade.
//   2. Colonnes A à R d'une ligne (devis principal, avenant), sources lisibles.
//   3. Cas inconnus : pas de devis lié, avancement inconnu à la date, pas de
//      situation précédente, ligne absente de la précédente — jamais un 0.
//   4. Sous-totaux par opération, TOTAL, total à provisionner (sommes
//      partielles signalées), bloc litiges hors total.
//   5. Base recalée + points gagnés (règles Briollay) : base à reprendre,
//      première valeur connue du journal, plafond 100 %, pas de baisse
//      automatique, factures émises après la date de base.
//   5g-5j. Tâche 5c : points gagnés sur la ligne (survol « base intervenante
//      30/11 + x points gagnés dans l'appli », Remarque de l'export), bases
//      enregistrées → entrées du calcul (base attendue = à reprendre),
//      contrôle « Briollay : points en baisse » qui peut se déclencher.
//   6. Branché dans un workflow GitHub.
//
// Toutes les données ci-dessous sont fictives (exemple issu des tests,
// données fictives) : aucun chantier, devis ni montant réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  calculerSituationAvancement, colonnesSituation, ETAT_VALEUR, CODE_MOTIF, MOTIF_BASE_A_REPRENDRE,
  CLES_COLONNES, cleLigneDevis, cleLigneChantier,
} from "../src/Renovation/situationAvancement.mjs";
import { basesPourCalcul } from "../src/Renovation/situationAvancementDonnees.mjs";
import { controlerSituation, TYPE_CONTROLE } from "../src/Renovation/controlesSituation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }
const proche = (a, b, msg) => assert.ok(a != null && Math.abs(a - b) < 1e-9, `${msg} : attendu ${b}, obtenu ${a}`);
const connue = (v, attendu, msg) => { assert.equal(v.etat, ETAT_VALEUR.CONNUE, `${msg} connue (${v.motif})`); proche(v.valeur, attendu, msg); assert.ok(v.source, `${msg} : source`); };
const inconnue = (v, code, msg) => {
  assert.equal(v.etat, ETAT_VALEUR.INCONNUE, `${msg} inconnue`);
  assert.equal(v.valeur, null, `${msg} : jamais un 0`);
  if (code) assert.equal(v.code, code, `${msg} : code`);
  assert.ok(v.motif, `${msg} : motif`);
};

// ─── Données fictives ───────────────────────────────────────────────────────
const tache = (id, h, avancement) => ({ id, nom: id, heures_estimees: h, avancement });
const operations = [{ id: "op1", nom: "OPÉRATION TEST", ordre: 1 }];
const chantiers = [
  { id: "ch1", nom: "LOGEMENT A", operation_id: "op1", ordre: 1 },
  { id: "ch2", nom: "LOGEMENT B", operation_id: "op1", ordre: 2 },
  { id: "ch5", nom: "JOURNAL TARDIF", operation_id: "op1", ordre: 3 },
  { id: "ch3", nom: "APPART BASE", operation_id: null, ordre: 4 },
  { id: "ch4", nom: "LITIGE X", operation_id: null, ordre: 5, litige: true },
];
const devis = [
  { id: 2, chantier_id: "ch1", code: "D-002", libelle: "Ajout prise", montant_ht: "1000.00", avenant: true },
  { id: 1, chantier_id: "ch1", code: "D-001", libelle: "Logement A", montant_ht: 10000, avenant: false },
  { id: 5, chantier_id: "ch5", code: "D-005", libelle: "Tardif", montant_ht: 3000, avenant: false },
  { id: 3, chantier_id: "ch3", code: "D-003", libelle: "Appart", montant_ht: 20000, avenant: false },
  { id: 4, chantier_id: "ch4", code: "D-004", libelle: "Litige", montant_ht: 5000, avenant: false },
];
const financeParChantier = {
  ch1: {
    phasage: { chantier_id: "ch1", ouvrages: [
      { id: "o1", libelle: "Ouvrage 1", prix_ht: 6000, heures_devis: 40, heures_devis_origine: 30, taches: [tache("t1", 20, 100), tache("t2", 20, 50)] },
      { id: "o2", libelle: "Ouvrage 2", prix_ht: 4000, heures_devis: 20, taches: [tache("t3", 20, 0)] },
    ] },
    pointages: [
      { id: "p1", chantier_id: "ch1", tache_id: "t1", heures: 10, date: "2026-11-05", type_pointage: "tache" },
      { id: "p2", chantier_id: "ch1", tache_id: null, heures: 4, date: "2026-11-25", type_pointage: "tache" },
      { id: "p3", chantier_id: "ch1", tache_id: "t2", heures: 8, date: "2026-12-03", type_pointage: "tache" },
    ],
  },
  ch2: { phasage: { chantier_id: "ch2", ouvrages: [{ id: "o4", prix_ht: 2000, heures_devis: 10, taches: [tache("t4", 10, 100)] }] }, pointages: [] },
  ch5: { phasage: { chantier_id: "ch5", ouvrages: [{ id: "o6", prix_ht: 3000, heures_devis: 15, taches: [tache("t6", 15, 30)] }] }, pointages: [] },
  ch3: { phasage: { chantier_id: "ch3", ouvrages: [{ id: "o5", prix_ht: 20000, heures_devis: 100, taches: [tache("t5", 100, 55)] }] }, pointages: [] },
};
const j = (tache_id, date, avant, apres, created) => ({ tache_id, date_realisation: date, avancement_avant: avant, avancement_apres: apres, created_at: created || `${date}T18:00:00Z` });
const journalParChantier = {
  ch1: [j("t1", "2026-11-10", 0, 60), j("t1", "2026-12-05", 60, 100), j("t2", "2026-11-20", 0, 50)],
  ch2: [j("t4", "2026-11-02", 0, 100)],
  ch5: [j("t6", "2026-12-07", null, 30)],
  ch3: [j("t5", "2026-12-07", null, 40), j("t5", "2026-12-10", 40, 55)],
};
let numeroDoc = 1000;
const f = (o) => ({ source: "progbat", progbat_bill_id: ++numeroDoc, ...o });
const facturesProgbat = [
  f({ chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "advance", date_facture: "2026-10-01", montant_ttc: 3600, progbat_net_total: 3000, progbat_achievement: 0, progbat_situation_number: 0 }),
  f({ chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "bill", date_facture: "2026-11-15", montant_ttc: 1200, progbat_net_total: 4000, progbat_achievement: 4000, progbat_situation_number: 1 }),
  // Document d'annulation (situationNumber négatif) : écarté de tout.
  f({ chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "bill-credit", date_facture: "2026-11-20", montant_ttc: -1200, progbat_net_total: -1000, progbat_achievement: -1000, progbat_situation_number: -999 }),
  // Avoir sur le devis : déduit du facturé.
  f({ chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "bill", date_facture: "2026-11-25", montant_ttc: -600, progbat_net_total: -500, progbat_achievement: -500, progbat_situation_number: 2 }),
  // Situation postérieure à la date : ignorée.
  f({ chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "bill", date_facture: "2026-12-02", montant_ttc: 2400, progbat_net_total: 2000, progbat_achievement: 6000, progbat_situation_number: 3 }),
  f({ chantier_id: "ch1", progbat_quote_id: 2, progbat_type: "bill", date_facture: "2026-11-18", montant_ttc: 1200, progbat_net_total: 1000, progbat_achievement: 1000, progbat_situation_number: 1 }),
  // Avoir sans devis : signalé, non compté.
  f({ chantier_id: "ch1", progbat_quote_id: null, progbat_type: "bill", date_facture: "2026-11-10", montant_ttc: -100, progbat_net_total: -80, progbat_achievement: -80, numero: "AV-TEST" }),
  // Devis 3 (base) : avant la base (ignorée), puis après la base.
  f({ chantier_id: "ch3", progbat_quote_id: 3, progbat_type: "bill", date_facture: "2026-11-01", montant_ttc: 6000, progbat_net_total: 5000, progbat_achievement: 5000, progbat_situation_number: 1 }),
  f({ chantier_id: "ch3", progbat_quote_id: 3, progbat_type: "advance", date_facture: "2026-12-01", montant_ttc: 1200, progbat_net_total: 1000, progbat_achievement: 0, progbat_situation_number: 0 }),
  f({ chantier_id: "ch3", progbat_quote_id: 3, progbat_type: "bill", date_facture: "2026-12-10", montant_ttc: 2400, progbat_net_total: 2000, progbat_achievement: 15000, progbat_situation_number: 2 }),
];
const situationPrecedente = { date: "2026-10-31", lignes: [
  { cle: cleLigneDevis(1), avancement: 0.20 }, { cle: cleLigneDevis(2), avancement: 0.20 }, { cle: cleLigneChantier("ch2"), avancement: 0.5 },
] };
const base = { devis_id: 3, date_base: "2026-11-30", avancement: 0.70, pct_facture: 0.68, pct_acompte: 0.71, libelle: "Base intervenante" };
const entree = (surcharge = {}) => ({
  dateSituation: "2026-11-30", operations, chantiers, devis, financeParChantier, journalParChantier, facturesProgbat,
  situationPrecedente, baseRequise: ["ch3"], ...surcharge,
});
const ligne = (s, cle) => [...s.groupes, ...s.litiges.groupes].flatMap((g) => g.lignes).find((l) => l.cle === cle);

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur (ni Supabase, ni horloge) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/situationAvancement.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(\s*\)/.test(s), "aucune horloge");
  assert.ok(!/\bfetch\s*\(/.test(s), "aucun réseau");
  assert.match(lire("src/Renovation/situationAvancement.js"), /export \* from "\.\/situationAvancement\.mjs"/);
  assert.throws(() => calculerSituationAvancement({}), /dateSituation/);
});

const s = calculerSituationAvancement(entree());

// ─── 2. Colonnes d'une ligne ────────────────────────────────────────────────
test("2a. intitulés A à R, dans l'ordre, datés", () => {
  const cols = colonnesSituation("2026-11-30", "2026-10-31");
  assert.deepEqual(cols.map((c) => c.cle), CLES_COLONNES);
  assert.equal(cols[3].intitule, "AVANCEMENT RÉEL au 31/10/2026");
  assert.equal(cols[4].intitule, "AVANCEMENT RÉEL au 30/11/2026");
  assert.deepEqual(s.colonnes, cols);
});

test("2b. devis principal : colonnes A à R (avancement du journal à la date, heures ≤ date, facturé avoirs déduits)", () => {
  const l = ligne(s, cleLigneDevis(1));
  const c = l.cellules;
  assert.equal(c.A.valeur, "D-001");
  assert.equal(c.B.valeur, "LOGEMENT A");
  connue(c.C, 10000, "C");
  connue(c.D, 0.20, "D");
  // Au 30/11 : t1 60 %, t2 50 % (journal), t3 0 % → ouvrage 1 à 55 % × 6000 = 3300 ; 3300 ÷ 10000.
  connue(c.E, 0.33, "E");
  assert.match(c.E.source, /journal d'avancement, 2 tâches/);
  connue(c.F, 3300, "F = C × E");
  assert.equal(c.G.etat, ETAT_VALEUR.NON_APPLICABLE, "G : sous-totaux seulement");
  connue(c.H, 0.13, "H = E − D");
  connue(c.I, 1300, "I = C × H");
  assert.equal(c.J.etat, ETAT_VALEUR.NON_APPLICABLE, "J : sous-totaux seulement");
  connue(c.K, 14, "K : pointages ≤ 30/11 (le 03/12 exclu)");
  connue(c.L, 60, "L : heures prévues du phasage");
  connue(c.M, 50, "M : heures du devis d'origine (30 + 20)");
  connue(c.N, 14 / 60, "N = K ÷ L");
  // Dernière situation au 30/11 : 4000 (la n°3 du 02/12 est ignorée, l'annulation écartée) − avoir 500.
  connue(c.O, 0.35, "O");
  assert.match(c.O.source, /avoir/);
  connue(c.P, -0.02, "P = E − O");
  assert.match(c.P.source, /facturé d'avance/);
  connue(c.Q, -200, "Q = C × P");
  connue(c.R, 0.30, "R : acomptes 3000 ÷ 10000");
});

test("2c. avenant : libellé « AVENANT – », avancement du chantier, heures sur la ligne principale, facturé de son devis", () => {
  const lignes = s.groupes[0].lignes;
  assert.equal(lignes[0].cle, cleLigneDevis(1), "principal avant l'avenant");
  assert.equal(lignes[1].cle, cleLigneDevis(2));
  const c = lignes[1].cellules;
  assert.equal(lignes[1].avenant, true);
  assert.equal(c.B.valeur, "AVENANT – Ajout prise");
  connue(c.E, 0.33, "E de l'avenant = E du chantier");
  assert.match(c.E.source, /Avenant/);
  connue(c.F, 330, "F avenant");
  ["K", "L", "M", "N"].forEach((k) => assert.equal(c[k].etat, ETAT_VALEUR.NON_APPLICABLE, `${k} non applicable sur l'avenant`));
  connue(c.O, 1, "O avenant");
  connue(c.R, 0, "R avenant (aucun acompte, valeur connue)");
  connue(c.Q, -670, "Q avenant");
});

// ─── 3. Cas inconnus ────────────────────────────────────────────────────────
test("3a. pas de devis lié : « devis inconnu », C/F/O/Q inconnus, avancement et heures connus", () => {
  const c = ligne(s, cleLigneChantier("ch2")).cellules;
  inconnue(c.A, CODE_MOTIF.DEVIS_INCONNU, "A");
  assert.equal(c.A.motif, "devis inconnu");
  inconnue(c.C, CODE_MOTIF.DEVIS_INCONNU, "C");
  assert.equal(c.C.motif, "pas de devis lié");
  connue(c.E, 1, "E");
  inconnue(c.F, CODE_MOTIF.DEVIS_INCONNU, "F");
  inconnue(c.O, CODE_MOTIF.DEVIS_INCONNU, "O");
  inconnue(c.Q, CODE_MOTIF.DEVIS_INCONNU, "Q");
  connue(c.K, 0, "K (aucun pointage : 0 connu)");
  connue(c.L, 10, "L");
});

test("3b. avancement inconnu à la date (journal commencé après) : « inconnu au 30/11 », jamais 0", () => {
  const c = ligne(s, cleLigneDevis(5)).cellules;
  inconnue(c.E, CODE_MOTIF.AVANCEMENT_INCONNU, "E");
  assert.equal(c.E.motif, "inconnu au 30/11");
  assert.match(c.E.source, /commence le 07\/12\/2026/);
  inconnue(c.F, CODE_MOTIF.AVANCEMENT_INCONNU, "F");
  inconnue(c.P, CODE_MOTIF.AVANCEMENT_INCONNU, "P");
  inconnue(c.Q, CODE_MOTIF.AVANCEMENT_INCONNU, "Q");
  connue(c.O, 0, "O : aucune situation, 0 connu");
  inconnue(c.D, CODE_MOTIF.ABSENTE_SITUATION_PRECEDENTE, "D : absente de la précédente");
  assert.equal(c.D.motif, "absente de la situation du 31/10");
});

test("3c. sans situation précédente validée : D et H inconnus, I inconnu", () => {
  const s2 = calculerSituationAvancement(entree({ situationPrecedente: null }));
  const c = ligne(s2, cleLigneDevis(1)).cellules;
  inconnue(c.D, CODE_MOTIF.PAS_DE_SITUATION_PRECEDENTE, "D");
  inconnue(c.H, CODE_MOTIF.PAS_DE_SITUATION_PRECEDENTE, "H");
  inconnue(c.I, CODE_MOTIF.PAS_DE_SITUATION_PRECEDENTE, "I");
  connue(c.F, 3300, "F reste connu");
  assert.equal(s2.colonnes[3].intitule, "AVANCEMENT RÉEL au [situation précédente]");
});

test("3d. pas de phasage : avancement et heures inconnus", () => {
  const c = ligne(s, cleLigneDevis(4)).cellules;
  inconnue(c.E, CODE_MOTIF.PAS_DE_PHASAGE, "E");
  inconnue(c.K, CODE_MOTIF.PAS_DE_PHASAGE, "K");
});

// ─── 4. Sous-totaux, TOTAL, litiges ─────────────────────────────────────────
test("4a. sous-total de l'opération : sommes, partielles quand une ligne est inconnue", () => {
  const g = s.groupes[0];
  assert.equal(g.nom, "OPÉRATION TEST");
  assert.equal(g.lignes.length, 4, "D-001, avenant, logement B, journal tardif");
  const st = g.sousTotal.cellules;
  assert.equal(st.C.etat, ETAT_VALEUR.PARTIELLE);
  proche(st.C.valeur, 14000, "C partiel (logement B sans devis)");
  assert.match(st.C.source, /LOGEMENT B \(pas de devis lié\)/);
  assert.equal(st.F.etat, ETAT_VALEUR.PARTIELLE);
  proche(st.F.valeur, 3630, "F partiel");
  assert.equal(st.G.etat, ETAT_VALEUR.PARTIELLE);
  proche(st.G.valeur, 3630 / 11000, "G sur les lignes où F et C sont connus");
  connue(st.K, 14, "K (avenant non compté, pas de double compte)");
  connue(st.L, 85, "L (60 + 10 + 15)");
  proche(st.Q.valeur, -870, "Q partiel");
  assert.equal(st.D.etat, ETAT_VALEUR.NON_APPLICABLE, "D : pas de sous-total");
});

test("4b. groupe complet : G = F ÷ C et J = I ÷ C connus", () => {
  const sc = calculerSituationAvancement(entree({ chantiers: [chantiers[0]] }));
  const st = sc.groupes[0].sousTotal.cellules;
  connue(st.C, 11000, "C");
  connue(st.F, 3630, "F");
  connue(st.G, 3630 / 11000, "G");
  connue(st.I, 1430, "I");
  connue(st.J, 1430 / 11000, "J");
  connue(sc.totalAProvisionner, -870, "total à provisionner");
});

test("4c. TOTAL général et total à provisionner : hors litiges ; bloc litiges à part", () => {
  assert.equal(s.groupes.length, 2, "opération + chantier sans opération");
  assert.equal(s.groupes[1].nom, "APPART BASE");
  assert.equal(s.litiges.groupes.length, 1);
  assert.equal(s.litiges.groupes[0].lignes[0].cle, cleLigneDevis(4));
  assert.equal(s.litiges.groupes[0].lignes[0].litige, true);
  assert.equal(s.total.nbLignes, 5, "litige non compté");
  proche(s.total.cellules.C.valeur, 34000, "C total (sans les 5000 du litige)");
  assert.equal(s.totalAProvisionner, s.total.cellules.Q);
  assert.equal(s.totalAProvisionner.etat, ETAT_VALEUR.PARTIELLE);
  proche(s.totalAProvisionner.valeur, -870, "litige et lignes inconnues hors total");
  connue(s.litiges.total.cellules.C, 5000, "C litiges");
});

test("4d. facture sans devis signalée, document d'annulation ignoré", () => {
  assert.ok(s.alertes.some((a) => a.code === "facture_sans_devis" && /AV-TEST/.test(a.message)));
  assert.ok(!s.alertes.some((a) => /999/.test(a.message)));
});

// ─── 5. Base recalée ────────────────────────────────────────────────────────
test("5a. base requise mais absente : « base intervenante à reprendre » (E, O, R), pas un chiffre", () => {
  const c = ligne(s, cleLigneDevis(3)).cellules;
  [c.E, c.O, c.R, c.F, c.P, c.Q].forEach((v, i) => {
    inconnue(v, CODE_MOTIF.BASE_A_REPRENDRE, `colonne ${["E", "O", "R", "F", "P", "Q"][i]}`);
    assert.equal(v.motif, MOTIF_BASE_A_REPRENDRE);
  });
  connue(c.C, 20000, "C reste connu");
});

test("5b. base + points gagnés depuis la première valeur connue du journal ; factures après la base", () => {
  const sb = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [base] }));
  const l = ligne(sb, cleLigneDevis(3));
  assert.equal(l.base.date, "2026-11-30");
  const c = l.cellules;
  // Appli inconnue au 30/11 → référence 07/12 (40 %) ; au 15/12 : 55 % → +15 points.
  connue(c.E, 0.85, "E = 70 % + 15 points");
  assert.match(c.E.source, /Base intervenante 30\/11\/2026/);
  assert.match(c.E.source, /première valeur connue du journal/);
  connue(c.O, 0.68 + 2000 / 20000, "O = base + situation du 10/12 (celle du 01/11 non comptée)");
  connue(c.R, 0.71 + 1000 / 20000, "R = base + acompte du 01/12");
  connue(c.Q, (0.85 - 0.78) * 20000, "Q");
});

test("5c. à la date de base, et avant toute valeur connue de l'appli : la base, sans point", () => {
  const s30 = calculerSituationAvancement(entree({ basesRecalees: [base] }));
  connue(ligne(s30, cleLigneDevis(3)).cellules.E, 0.70, "E au 30/11");
  connue(ligne(s30, cleLigneDevis(3)).cellules.O, 0.68, "O au 30/11");
  const s05 = calculerSituationAvancement(entree({ dateSituation: "2026-12-05", basesRecalees: [base] }));
  const e = ligne(s05, cleLigneDevis(3)).cellules.E;
  connue(e, 0.70, "E au 05/12 (journal commencé le 07/12)");
  assert.match(e.source, /aucun point gagné/);
});

test("5d. plafond à 100 % (alerte)", () => {
  const sp = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [{ ...base, avancement: 0.95 }] }));
  connue(ligne(sp, cleLigneDevis(3)).cellules.E, 1, "E plafonné");
  assert.ok(sp.alertes.some((a) => a.code === "base_plafonnee" && a.cle === cleLigneDevis(3)));
});

test("5e. points de l'appli en baisse : pas de baisse automatique, alerte", () => {
  const jBaisse = { ...journalParChantier, ch3: [...journalParChantier.ch3, j("t5", "2026-12-12", 55, 30)] };
  const sbz = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [base], journalParChantier: jBaisse }));
  const e = ligne(sbz, cleLigneDevis(3)).cellules.E;
  connue(e, 0.70, "E maintenu à la base");
  assert.match(e.source, /en baisse/);
  assert.ok(sbz.alertes.some((a) => a.code === "base_points_en_baisse"));
});

test("5f. mécanisme générique : une base sur un chantier non requis s'applique aussi", () => {
  const sg = calculerSituationAvancement(entree({ basesRecalees: [{ devis_id: 1, date_base: "2026-10-31", avancement: 0.5, pct_facture: 0.1, pct_acompte: 0.2 }] }));
  const c = ligne(sg, cleLigneDevis(1)).cellules;
  // Appli au 31/10 : t1 avant 0, t2 avant 0, t3 0 → 0 ; au 30/11 : 33 % → +33 points.
  connue(c.E, 0.83, "E = 50 % + 33 points");
  // Après le 31/10 : situation 4000 + avoir −500 → +3500 HT.
  connue(c.O, 0.1 + 3500 / 10000, "O = base + documents après la base");
});

// ─── 5g-5j. Tâche 5c (exemple issu des tests, données fictives) ─────────────
test("5g. points gagnés sur la ligne : survol « base intervenante 30/11 + x points gagnés dans l'appli », marqueur de l'export", () => {
  const sb = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [{ ...base, libelle: "base intervenante 30/11/26" }] }));
  const l = ligne(sb, cleLigneDevis(3));
  proche(l.base.pointsGagnes, 0.15, "points gagnés = 15 points");
  assert.match(l.cellules.E.source, /^base intervenante 30\/11 \+ 15 points gagnés dans l'appli = 85 %/);
  assert.equal(l.base.libelle, "base intervenante 30/11/2026", "date de la base sans doublon");
  assert.match(l.cellules.O.source, /^base intervenante 30\/11 \+ 10 points facturés dans ProGBat après le 30\/11 = 78 %/);
  // Plafond : les points retenus s'arrêtent à 100 %.
  const sp = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [{ ...base, avancement: 0.95 }] }));
  proche(ligne(sp, cleLigneDevis(3)).base.pointsGagnes, 0.05, "points retenus jusqu'au plafond");
  // Aucun point comptable (journal pas commencé) : null, jamais un 0 inventé.
  const s05 = calculerSituationAvancement(entree({ dateSituation: "2026-12-05", basesRecalees: [base] }));
  assert.equal(ligne(s05, cleLigneDevis(3)).base.pointsGagnes, null);
  // Points en baisse : base maintenue, 0 point retenu, la baisse gardée à part.
  const jBaisse = { ...journalParChantier, ch3: [...journalParChantier.ch3, j("t5", "2026-12-12", 55, 30)] };
  const lb = ligne(calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [base], journalParChantier: jBaisse })), cleLigneDevis(3));
  assert.equal(lb.base.pointsGagnes, 0);
  proche(lb.base.pointsEnBaisse, -0.10, "baisse de 10 points");
});

test("5h. bases enregistrées → entrées du calcul ; base attendue (avancement vide) = « à reprendre »", () => {
  const lignesBase = [
    { cle_ligne: "devis:3", date_base: "2026-11-30", avancement: "0.70", pct_facture: "0.68", pct_acompte: "0.71", libelle: "base intervenante 30/11/26" },
    { progbat_quote_id: 5, date_base: "2026-11-30", avancement: null },
  ];
  const b = basesPourCalcul(lignesBase, ["ch3"]);
  assert.equal(b.nbBases, 1); assert.equal(b.nbAttendues, 1);
  assert.deepEqual(b.baseRequise, ["devis:5"], "des bases existent : la liste par défaut n'est plus utilisée");
  assert.deepEqual(b.basesRecalees[0], { cle: "devis:3", date_base: "2026-11-30", avancement: 0.7, pct_facture: 0.68, pct_acompte: 0.71, libelle: "base intervenante 30/11/26" });
  const sb = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: b.basesRecalees, baseRequise: b.baseRequise }));
  connue(ligne(sb, cleLigneDevis(3)).cellules.E, 0.85, "E depuis la base enregistrée");
  inconnue(ligne(sb, cleLigneDevis(5)).cellules.E, CODE_MOTIF.BASE_A_REPRENDRE, "base attendue");
  // Base attendue posée sur un chantier : toutes ses lignes.
  assert.deepEqual(basesPourCalcul([{ chantier_id: "ch5", date_base: "2026-11-30" }], []).baseRequise, ["ch5"]);
  // Aucune base enregistrée : la liste par défaut (Briollay) reste.
  assert.deepEqual(basesPourCalcul([], ["ch3"]).baseRequise, ["ch3"]);
  const s0 = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", ...basesPourCalcul([], ["ch3"]) }));
  inconnue(ligne(s0, cleLigneDevis(3)).cellules.E, CODE_MOTIF.BASE_A_REPRENDRE, "sans base : à reprendre");
});

test("5i. contrôle « Briollay : points en baisse » : se déclenche sur la vraie sortie du calcul, n'est plus « impossible »", () => {
  const jBaisse = { ...journalParChantier, ch3: [...journalParChantier.ch3, j("t5", "2026-12-12", 55, 30)] };
  const sbz = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [base], journalParChantier: jBaisse }));
  const r = controlerSituation({ situation: sbz, etatsParChantier: {} });
  const c = r.controles.find((x) => x.type === TYPE_CONTROLE.BASE_POINTS_EN_BAISSE);
  assert.equal(c.statut, "fait");
  assert.ok(r.alertes.some((a) => a.type === TYPE_CONTROLE.BASE_POINTS_EN_BAISSE && a.cle === cleLigneDevis(3)));
  const sok = calculerSituationAvancement(entree({ dateSituation: "2026-12-15", basesRecalees: [base] }));
  const rok = controlerSituation({ situation: sok, etatsParChantier: {} });
  assert.equal(rok.controles.find((x) => x.type === TYPE_CONTROLE.BASE_POINTS_EN_BAISSE).statut, "fait");
  assert.ok(!rok.alertes.some((a) => a.type === TYPE_CONTROLE.BASE_POINTS_EN_BAISSE));
});

test("5j. écran : lit situations_avancement_bases et les passe au calcul", () => {
  const ecran = sansCommentaires(lire("src/Renovation/TableauAvancementSituation.jsx"));
  assert.match(ecran, /basesPourCalcul\(donnees\.bases \|\| \[\], preparation\.baseRequise\)/);
  assert.match(ecran, /basesRecalees: bases\.basesRecalees, baseRequise: bases\.baseRequise/);
  const lecture = sansCommentaires(lire("src/Renovation/situationAvancementLecture.js"));
  assert.match(lecture, /"situations_avancement_bases"/);
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(lecture), "lecture seule");
  assert.match(lire("src/Renovation/journalMaj.js"), /Briollay : le tableau part des chiffres de l'intervenante au 30\/11 et ajoute les points gagnés dans l'appli/);
});

test("2g. tâche 1b : colonne A = « #n° d'affaire » ProGBat, code du devis et rattachement au survol", () => {
  const avecAffaire = devis.map((d) => (d.id === 1 ? { ...d, affaire: "61", motifNature: "Principal : test.", motifRattachement: "Rattaché par test." } : d));
  const sa = calculerSituationAvancement(entree({ devis: avecAffaire }));
  const a = ligne(sa, cleLigneDevis(1)).cellules.A;
  assert.equal(a.valeur, "#61");
  assert.match(a.source, /devis D-001 \(principal\)/);
  assert.match(a.source, /Rattaché par test\./);
  assert.equal(ligne(sa, cleLigneDevis(2)).cellules.A.valeur, "D-002", "sans affaire : le code du devis");
});

// ─── 6. Workflow ────────────────────────────────────────────────────────────
test("6. branché dans un workflow GitHub", () => {
  const wf = ".github/workflows/verify-situation-avancement.yml";
  assert.ok(existsSync(join(racine, wf)), wf);
  assert.match(lire(wf), /node scripts\/verif-situation-avancement\.mjs/);
});

console.log(`\n${n} vérifications passées.`);
