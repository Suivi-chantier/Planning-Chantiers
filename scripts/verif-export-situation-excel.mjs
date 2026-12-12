// ─────────────────────────────────────────────────────────────────────────────
// verif-export-situation-excel — export Excel d'une situation d'avancement,
// tâche 4a (docs/projets/tableau-avancement-situations.md).
//
//   1. Module pur exportSituationExcel.mjs (ni Supabase, ni horloge) + façade,
//      dépendance exceljs déclarée.
//   2. Classeur produit puis RELU (exceljs) : feuilles « CHANTIERS FINIS » et
//      « AVANCEMENT CHANTIER 301126 », nom PROFERO_AVANCEMENT_301126.xlsx.
//   3. Intitulés A à R identiques à la feuille 301126 de l'intervenante (dates
//      comprises), dans l'ordre, puis « Remarque » ; largeurs ; volets figés.
//   4. Vraies formules sur F, H, I, N, P, Q de chaque ligne, sur les
//      sous-totaux (C, F, G, I, J, K, L, M, Q) et le TOTAL ; valeurs lues
//      écrites en dur ; formats € / % / heures ; en-têtes mis en forme.
//   5. Formules RECALCULÉES par un mini-évaluateur (IF, ISNUMBER, SUM, COUNT,
//      SUMPRODUCT, + − × ÷, comparaisons) : chaque résultat égale la valeur du
//      calcul de l'appli ; aucune erreur (#VALEUR!) ; une valeur inconnue reste
//      un texte (son motif), jamais 0.
//   6. TOTAL A PROVISIONNER = total du calcul ; bloc litiges sous le TOTAL,
//      hors total à provisionner.
//   7. PROVISOIRE sur un brouillon (et seulement là).
//   8. Colonne Remarque : valeur forcée, saisie manuelle, base intervenante.
//   9. Feuille CHANTIERS FINIS (blocs, dates, inconnus en texte).
//  10. Construit pour le navigateur par Vite (exceljs version navigateur).
//  11. Branché dans un workflow GitHub.
//  12. Bouton « Exporter en Excel » (tâche 4b) : façade chargée par import
//      dynamique au clic (jamais en import statique), brouillon PROVISOIRE,
//      nom PROFERO_AVANCEMENT_JJMMAA.xlsx ; feuille CHANTIERS FINIS vide qui
//      le DIT (liste pas encore construite / aucun / non fournie).
//
// Toutes les données ci-dessous sont fictives (exemple issu des tests,
// données fictives) : aucun chantier, devis ni montant réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { calculerSituationAvancement, cleLigneDevis, cleLigneChantier } from "../src/Renovation/situationAvancement.mjs";
import {
  construireClasseurSituation, exporterSituationExcel, nomFichierExportSituation, nomFeuilleAvancement,
  NOM_FEUILLE_FINIS, INTITULE_TOTAL_A_PROVISIONNER, INTITULE_LITIGES, LARGEURS_COLONNES, remarqueLigne,
  TEXTE_FINIS_AUCUN, TEXTE_FINIS_NON_FOURNIS,
} from "../src/Renovation/exportSituationExcel.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }
const proche = (a, b, msg) => assert.ok(typeof a === "number" && Math.abs(a - b) < 1e-6, `${msg} : attendu ${b}, obtenu ${JSON.stringify(a)}`);

// ─── Données fictives (exemple issu des tests, données fictives) ────────────
const tache = (id, h, avancement) => ({ id, nom: id, heures_estimees: h, avancement });
const operations = [{ id: "op1", nom: "OPÉRATION TEST", ordre: 1 }, { id: "op2", nom: "OPÉRATION COMPLÈTE", ordre: 2 }];
const chantiers = [
  { id: "ch1", nom: "LOGEMENT A", operation_id: "op1", ordre: 1 },
  { id: "ch2", nom: "LOGEMENT B", operation_id: "op1", ordre: 2 },
  { id: "ch5", nom: "JOURNAL TARDIF", operation_id: "op1", ordre: 3 },
  { id: "ch6", nom: "COMPLET 1", operation_id: "op2", ordre: 4 },
  { id: "ch7", nom: "COMPLET 2", operation_id: "op2", ordre: 5 },
  { id: "ch3", nom: "APPART BASE", operation_id: null, ordre: 6 },
  { id: "ch4", nom: "LITIGE X", operation_id: null, ordre: 7, litige: true },
  { id: "ch8", nom: "LITIGE Y", operation_id: null, ordre: 8, litige: true },
];
const devis = [
  { id: 2, chantier_id: "ch1", code: "D-002", libelle: "Ajout prise", montant_ht: "1000.00", avenant: true },
  { id: 1, chantier_id: "ch1", code: "D-001", libelle: "Logement A", montant_ht: 10000, avenant: false },
  { id: 5, chantier_id: "ch5", code: "D-005", libelle: "Tardif", montant_ht: 3000, avenant: false },
  { id: 6, chantier_id: "ch6", code: "D-006", libelle: "Complet 1", montant_ht: 8000, avenant: false },
  { id: 7, chantier_id: "ch7", code: "D-007", libelle: "Complet 2", montant_ht: 4000, avenant: false },
  { id: 3, chantier_id: "ch3", code: "D-003", libelle: "Appart", montant_ht: 20000, avenant: false },
  { id: 4, chantier_id: "ch4", code: "D-004", libelle: "Litige", montant_ht: 5000, avenant: false },
  { id: 8, chantier_id: "ch8", code: "D-008", libelle: "Litige Y", montant_ht: 7000, avenant: false },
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
    ],
  },
  ch2: { phasage: { chantier_id: "ch2", ouvrages: [{ id: "o4", prix_ht: 2000, heures_devis: 10, taches: [tache("t4", 10, 100)] }] }, pointages: [] },
  ch5: { phasage: { chantier_id: "ch5", ouvrages: [{ id: "o6", prix_ht: 3000, heures_devis: 15, taches: [tache("t6", 15, 30)] }] }, pointages: [] },
  ch6: { phasage: { chantier_id: "ch6", ouvrages: [{ id: "o7", prix_ht: 8000, heures_devis: 50, taches: [tache("t7", 50, 60)] }] },
    pointages: [{ id: "p6", chantier_id: "ch6", tache_id: "t7", heures: 30, date: "2026-11-12", type_pointage: "tache" }] },
  ch7: { phasage: { chantier_id: "ch7", ouvrages: [{ id: "o8", prix_ht: 4000, heures_devis: 20, taches: [tache("t8", 20, 25)] }] },
    pointages: [{ id: "p7", chantier_id: "ch7", tache_id: "t8", heures: 6, date: "2026-11-14", type_pointage: "tache" }] },
  ch3: { phasage: { chantier_id: "ch3", ouvrages: [{ id: "o5", prix_ht: 20000, heures_devis: 100, taches: [tache("t5", 100, 55)] }] }, pointages: [] },
  ch8: { phasage: { chantier_id: "ch8", ouvrages: [{ id: "o9", prix_ht: 7000, heures_devis: 40, taches: [tache("t9", 40, 90)] }] }, pointages: [] },
};
const j = (tache_id, date, avant, apres) => ({ tache_id, date_realisation: date, avancement_avant: avant, avancement_apres: apres, created_at: `${date}T18:00:00Z` });
const journalParChantier = {
  ch1: [j("t1", "2026-11-10", 0, 60), j("t2", "2026-11-20", 0, 50)],
  ch2: [j("t4", "2026-11-02", 0, 100)],
  ch5: [j("t6", "2026-12-07", null, 30)],
  ch6: [j("t7", "2026-10-20", 0, 40), j("t7", "2026-11-18", 40, 60)],
  ch7: [j("t8", "2026-10-25", 0, 10), j("t8", "2026-11-21", 10, 25)],
  ch3: [j("t5", "2026-12-07", null, 40)],
  ch8: [j("t9", "2026-09-01", 0, 90)],
};
let numeroDoc = 5000;
const f = (o) => ({ source: "progbat", progbat_bill_id: ++numeroDoc, ...o });
const facturesProgbat = [
  f({ chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "advance", date_facture: "2026-10-01", progbat_net_total: 3000, progbat_achievement: 0, progbat_situation_number: 0 }),
  f({ chantier_id: "ch1", progbat_quote_id: 1, progbat_type: "bill", date_facture: "2026-11-15", progbat_net_total: 4000, progbat_achievement: 4000, progbat_situation_number: 1 }),
  f({ chantier_id: "ch6", progbat_quote_id: 6, progbat_type: "bill", date_facture: "2026-11-16", progbat_net_total: 5600, progbat_achievement: 5600, progbat_situation_number: 1 }),
  f({ chantier_id: "ch7", progbat_quote_id: 7, progbat_type: "bill", date_facture: "2026-11-16", progbat_net_total: 400, progbat_achievement: 400, progbat_situation_number: 1 }),
  f({ chantier_id: "ch8", progbat_quote_id: 8, progbat_type: "bill", date_facture: "2026-10-16", progbat_net_total: 3500, progbat_achievement: 3500, progbat_situation_number: 1 }),
];
const situationPrecedente = { date: "2026-10-31", lignes: [
  { cle: cleLigneDevis(1), avancement: 0.20 }, { cle: cleLigneDevis(2), avancement: 0.20 }, { cle: cleLigneChantier("ch2"), avancement: 0.5 },
  { cle: cleLigneDevis(6), avancement: 0.40 }, { cle: cleLigneDevis(7), avancement: 0.10 }, { cle: cleLigneDevis(8), avancement: 0.90 },
] };
const base = { devis_id: 3, date_base: "2026-11-30", avancement: 0.70, pct_facture: 0.68, pct_acompte: 0.71, libelle: "Base intervenante" };
const situation = calculerSituationAvancement({
  dateSituation: "2026-11-30", operations, chantiers, devis, financeParChantier, journalParChantier, facturesProgbat,
  situationPrecedente, basesRecalees: [base], baseRequise: ["ch3"],
});
// Marqueurs de remarque (posés par les tâches 3b / 3c ; ici à la main).
const lignes = [...situation.groupes, ...situation.litiges.groupes].flatMap((g) => g.lignes);
const ligneDe = (cle) => lignes.find((l) => l.cle === cle);
ligneDe(cleLigneDevis(7)).forcees = [{ colonne: "O", motif: "facture papier non saisie" }];
ligneDe(cleLigneChantier("ch2")).saisieManuelle = true;
ligneDe(cleLigneDevis(3)).base.pointsGagnes = 0.03;
ligneDe(cleLigneDevis(4)).noteLitige = "Tribunal";
const chantiersFinis = [
  { groupe: "g1", devis: "D-901", nom: "FINI UN", montant: 12000, dateFin: "2026-11-12" },
  { groupe: "g1", devis: null, nom: "FINI UN – avenant", montant: null, dateFin: "2026-11-12" },
  { groupe: "g2", devis: "D-902", nom: "FINI DEUX", montant: "2500.50", dateFin: null },
];

// Intitulés de la feuille « AVANCEMENT CHANTIER 301126 » de l'intervenante
// (R : daté de la situation, voir module).
const INTITULES_301126 = [
  "DEVIS", "NOM DU CHANTIER", "MONTANT TOTAL HT DU CHANTIER \n(A)", "AVANCEMENT \nREEL au 31/10/26\n",
  "AVANCEMENT \nREEL au 30/11/26\n", "TOTAL HT SELON AVANCEMENT REEL", "% D'AVANC. REEL", "% AVANC. MENSUEL",
  "TOTAL HT SELON AVANCEMENT MENSUEL", "% D'AVANC. REEL MENSUEL", "Heures réelles", "Heures prévues",
  "Heures prévues avant modif.", "Ratio des heures", "% facturé", "% à provisionner\n(B)",
  "CA HT à provisionner\n(A) X (B)", "% Acompte facturé au 30/11/26",
];
const COLS = "ABCDEFGHIJKLMNOPQR".split("");

// ─── Mini-évaluateur de formules ────────────────────────────────────────────
// Évalue les formules écrites par le module, à partir des seules valeurs lues
// (les résultats mémorisés sont ignorés) : c'est un RECALCUL.
function evaluateur(ws) {
  const cache = new Map();
  const brut = (ref) => ws.getCell(ref).value;
  const colNum = (c) => c.split("").reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0);
  const colLettre = (num) => { let s = ""; while (num > 0) { const r = (num - 1) % 26; s = String.fromCharCode(65 + r) + s; num = Math.floor((num - 1) / 26); } return s; };
  function valeur(ref) {
    if (cache.has(ref)) return cache.get(ref);
    const v = brut(ref);
    let r;
    if (v && typeof v === "object" && "formula" in v) r = evaluer(v.formula);
    else if (v instanceof Date) r = v;
    else if (v && typeof v === "object" && "richText" in v) r = v.richText.map((t) => t.text).join("");
    else r = v ?? null;
    cache.set(ref, r);
    return r;
  }
  function plage(a, b) {
    const [, ca, ra] = a.match(/^([A-Z]+)(\d+)$/); const [, cb, rb] = b.match(/^([A-Z]+)(\d+)$/);
    const out = [];
    for (let r = +ra; r <= +rb; r++) for (let c = colNum(ca); c <= colNum(cb); c++) out.push(valeur(`${colLettre(c)}${r}`));
    return out;
  }
  // IF n'évalue que la branche retenue (comme Excel) : l'autre est lue « en
  // muet », sans calcul ni erreur.
  let muet = 0;
  const num = (x) => {
    if (muet > 0 || x === null) return 0;
    if (typeof x === "boolean") return x ? 1 : 0;
    if (typeof x === "number") return x;
    throw new Error(`#VALEUR! (opération sur le texte ${JSON.stringify(x)})`);
  };
  function evaluer(formule) {
    const toks = formule.match(/"[^"]*"|[A-Z]+\d+:[A-Z]+\d+|[A-Z]+\d+(?![\w(])|[A-Z]+(?=\()|\d+(\.\d+)?|<>|<=|>=|[-+*/(),=<>]/g);
    assert.equal(toks.join(""), formule, `formule non reconnue : ${formule}`);
    let i = 0;
    const voir = () => toks[i]; const prendre = (t) => { if (t && toks[i] !== t) throw new Error(`attendu ${t} dans ${formule}`); return toks[i++]; };
    function expr() {
      let a = additif();
      while (["=", "<>", "<", ">", "<=", ">="].includes(voir())) {
        const op = prendre(); const b = additif();
        a = { "=": a === b || (a == null && b === 0), "<>": a !== b, "<": num(a) < num(b), ">": num(a) > num(b), "<=": num(a) <= num(b), ">=": num(a) >= num(b) }[op];
      }
      return a;
    }
    function additif() { let a = terme(); while (["+", "-"].includes(voir())) { const op = prendre(); const b = terme(); a = op === "+" ? num(a) + num(b) : num(a) - num(b); } return a; }
    function terme() {
      let a = unaire();
      while (["*", "/"].includes(voir())) {
        const op = prendre(); const b = unaire();
        if (op === "/" && muet === 0 && num(b) === 0) throw new Error(`#DIV/0! dans ${formule}`);
        a = muet > 0 ? 0 : op === "*" ? num(a) * num(b) : num(a) / num(b);
      }
      return a;
    }
    function unaire() {
      if (voir() === "-") { prendre(); const a = unaire(); return Array.isArray(a) ? a.map((x) => -num(x)) : -num(a); }
      if (voir() === "+") { prendre(); return unaire(); }
      return primaire();
    }
    function primaire() {
      const t = prendre();
      if (t === "(") { const v = expr(); prendre(")"); return v; }
      if (t.startsWith("\"")) return t.slice(1, -1);
      if (/^\d/.test(t)) return Number(t);
      if (/^[A-Z]+\d+:[A-Z]+\d+$/.test(t)) { const [a, b] = t.split(":"); return muet > 0 ? [] : plage(a, b); }
      if (/^[A-Z]+\d+$/.test(t)) return muet > 0 ? null : valeur(t);
      if (t === "IF") {
        prendre("(");
        const cond = expr(); prendre(",");
        const branche = () => { muet++; try { expr(); } finally { muet--; } };
        let v;
        if (cond) { v = expr(); prendre(","); branche(); } else { branche(); prendre(","); v = expr(); }
        prendre(")");
        return v;
      }
      prendre("(");
      const args = [];
      if (voir() !== ")") { args.push(expr()); while (voir() === ",") { prendre(","); args.push(expr()); } }
      prendre(")");
      const plat = args.flatMap((a) => (Array.isArray(a) ? a : [a]));
      switch (t) {
        case "ISNUMBER": return Array.isArray(args[0]) ? args[0].map((x) => typeof x === "number") : typeof args[0] === "number";
        case "SUM": return plat.filter((x) => typeof x === "number").reduce((s, x) => s + x, 0);
        case "COUNT": return plat.filter((x) => typeof x === "number").length;
        case "SUMPRODUCT": {
          const [a, b] = args; assert.equal(a.length, b.length, "SUMPRODUCT : plages de même taille");
          return a.reduce((s, x, k) => s + (typeof x === "number" ? x : 0) * (typeof b[k] === "number" ? b[k] : 0), 0);
        }
        default: throw new Error(`fonction non prise en charge : ${t}`);
      }
    }
    const v = expr();
    if (i !== toks.length) throw new Error(`formule mal lue : ${formule}`);
    return v;
  }
  return { valeur };
}

// ─── Relecture ──────────────────────────────────────────────────────────────
async function relire(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}
// exceljs retire à la relecture l'échappement « \\ » des formats (le fichier, lui, le porte).
const sansEchappement = (fmt) => String(fmt ?? "").replace(/\\/g, "");
const estFormule = (v) => v && typeof v === "object" && typeof v.formula === "string";
// Attendu d'une case : nombre si le calcul la connaît, sinon le motif (texte).
const attendu = (c) => (c.etat === "connue" || c.etat === "partielle" ? c.valeur : c.motif);

const { buffer, nomFichier } = await exporterSituationExcel({ situation, chantiersFinis, provisoire: true });
const wb = await relire(buffer);
const ws = wb.getWorksheet(nomFeuilleAvancement("2026-11-30"));
// Classeur en mémoire (avant écriture) : positions des totaux, et résultats
// mémorisés des formules (cell.result : la propriété value d'exceljs omet un
// résultat 0, alors que le fichier porte bien <v>0</v>).
const { positions, feuille: wsMemoire } = construireClasseurSituation({ situation, chantiersFinis, provisoire: true });
const ev = evaluateur(ws);

// Lignes du classeur ↔ lignes du calcul, dans l'ordre d'écriture.
function lignesExcel() {
  const out = [];
  let r = 3;
  situation.groupes.forEach((g) => { g.lignes.forEach((l) => { out.push({ r, l }); r++; }); r += 2; });
  return out;
}

await test("1. module pur (ni Supabase, ni horloge), façade .js, dépendance exceljs", () => {
  const s = sansCommentaires(lire("src/Renovation/exportSituationExcel.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(\s*\)/.test(s), "aucune horloge");
  assert.ok(!/\bfetch\s*\(/.test(s), "aucun réseau");
  assert.ok(/import ExcelJS from "exceljs"/.test(s));
  assert.match(lire("src/Renovation/exportSituationExcel.js"), /export \* from "\.\/exportSituationExcel\.mjs"/);
  const pkg = JSON.parse(lire("package.json"));
  assert.ok(pkg.dependencies?.exceljs, "exceljs dans les dépendances");
  assert.ok(JSON.parse(lire("package-lock.json")).packages?.["node_modules/exceljs"], "exceljs dans package-lock.json");
  assert.throws(() => construireClasseurSituation({}), /situation/);
  // Classeur daté de la situation, pas de l'horloge.
  const { classeur } = construireClasseurSituation({ situation });
  assert.equal(classeur.created.toISOString().slice(0, 10), "2026-11-30");
});

await test("2. classeur relu : feuilles et nom de fichier", () => {
  assert.equal(nomFichier, "PROFERO_AVANCEMENT_301126.xlsx");
  assert.equal(nomFichierExportSituation("2026-12-15"), "PROFERO_AVANCEMENT_151226.xlsx");
  assert.ok(buffer instanceof Uint8Array && buffer.length > 1000);
  assert.deepEqual(wb.worksheets.map((w) => w.name), [NOM_FEUILLE_FINIS, "AVANCEMENT CHANTIER 301126"]);
});

await test("3. intitulés A à R identiques à la feuille 301126, dans l'ordre, puis Remarque ; largeurs ; volets figés", () => {
  COLS.forEach((c, k) => assert.equal(ws.getCell(`${c}1`).value, INTITULES_301126[k], `intitulé ${c}`));
  assert.equal(ws.getCell("S1").value, "Remarque");
  Object.entries(LARGEURS_COLONNES).forEach(([c, w]) => assert.equal(ws.getColumn(c).width, w, `largeur ${c}`));
  assert.equal(ws.getColumn("B").width, 57.88);
  const vue = ws.views[0];
  assert.equal(vue.state, "frozen"); assert.equal(vue.xSplit, 3); assert.equal(vue.ySplit, 2);
  // En-tête mis en forme : gras, fond bleu, retour à la ligne.
  COLS.forEach((c) => {
    const cell = ws.getCell(`${c}1`);
    assert.equal(cell.font?.bold, true, `en-tête ${c} gras`);
    assert.equal(cell.fill?.fgColor?.argb, "FF4D93D9", `en-tête ${c} bleu`);
  });
  // Sans situation précédente : la case le dit.
  const sansPrec = construireClasseurSituation({ situation: { ...situation, datePrecedente: null } });
  assert.match(sansPrec.feuille.getCell("D1").value, /pas de situation précédente/);
});

await test("4a. lignes : vraies formules F, H, I, N, P, Q ; valeurs lues en dur ; G et J vides ; formats", () => {
  const formats = { C: "#,##0.00\\ [$€-1]", D: "0%", E: "0%", F: "#,##0.00\\ [$€-1]", H: "0%", I: "#,##0.00\\ [$€-1]", K: "#,##0.00", N: "0.00%", O: "0%", P: "0%", Q: "#,##0.00\\ [$€-1]", R: "0%" };
  lignesExcel().forEach(({ r, l }) => {
    const forcees = new Set((l.forcees || []).map((x) => x.colonne));
    ["F", "H", "I", "P", "Q"].forEach((c) => assert.ok(estFormule(ws.getCell(`${c}${r}`).value), `${c}${r} formule (${l.libelle})`));
    if (l.cellules.N.etat !== "non_applicable") assert.ok(estFormule(ws.getCell(`N${r}`).value), `N${r} formule`);
    else assert.equal(ws.getCell(`N${r}`).value, "pas de détail", `N${r} « pas de détail »`);
    assert.match(ws.getCell(`F${r}`).value.formula, new RegExp(`C${r}\\*E${r}`));
    assert.match(ws.getCell(`H${r}`).value.formula, new RegExp(`E${r}-D${r}`));
    assert.match(ws.getCell(`I${r}`).value.formula, new RegExp(`C${r}\\*H${r}`), "I = C × H (pas F × H)");
    assert.match(ws.getCell(`P${r}`).value.formula, new RegExp(`E${r}-O${r}`));
    assert.match(ws.getCell(`Q${r}`).value.formula, new RegExp(`C${r}\\*P${r}`));
    ["C", "D", "E", "K", "L", "M", "O", "R"].forEach((c) => {
      assert.ok(!estFormule(ws.getCell(`${c}${r}`).value), `${c}${r} valeur lue, pas une formule`);
      if (!forcees.has(c)) assert.deepEqual(ws.getCell(`${c}${r}`).value, attendu(l.cellules[c]), `${c}${r} = calcul (${l.libelle})`);
    });
    ["G", "J"].forEach((c) => assert.equal(ws.getCell(`${c}${r}`).value, null, `${c}${r} vide (sous-totaux seulement)`));
    Object.entries(formats).forEach(([c, fmt]) => assert.equal(sansEchappement(ws.getCell(`${c}${r}`).numFmt), sansEchappement(fmt), `format ${c}${r}`));
  });
});

await test("4b. sous-totaux et TOTAL : vraies formules, mise en forme", () => {
  assert.equal(positions.sousTotaux.length, situation.groupes.length);
  [...positions.sousTotaux.map((x) => x.sousTotal), positions.total].forEach((r) => {
    ["C", "F", "G", "I", "J", "K", "L", "M", "Q"].forEach((c) => assert.ok(estFormule(ws.getCell(`${c}${r}`).value), `${c}${r} formule`));
    ["C", "F", "G", "Q"].forEach((c) => assert.equal(ws.getCell(`${c}${r}`).font?.bold, true, `${c}${r} gras`));
  });
  positions.sousTotaux.forEach(({ debut, fin, sousTotal }) => {
    assert.match(ws.getCell(`C${sousTotal}`).value.formula, new RegExp(`SUM\\(C${debut}:C${fin}\\)`));
    assert.ok(ws.getCell(`C${sousTotal}`).fill?.fgColor?.argb, "sous-total coloré comme son bloc");
    assert.equal(ws.getCell(`C${sousTotal}`).fill.fgColor.argb, ws.getCell(`C${debut}`).fill.fgColor.argb);
    assert.equal(ws.getCell(`C${fin + 2}`).value, null, "ligne vide après le sous-total");
  });
  const t = positions.total;
  assert.equal(ws.getCell(`B${t}`).value, "TOTAL");
  assert.equal(ws.getCell(`P${t}`).value, INTITULE_TOTAL_A_PROVISIONNER);
  assert.equal(ws.getCell(`Q${t}`).value.formula, `SUM(${positions.sousTotaux.map((x) => `Q${x.sousTotal}`).join(",")})`);
  assert.equal(ws.getCell(`C${t}`).border?.top?.style, "medium");
  // Groupe complet : G = F ÷ C tel quel, comme l'intervenante.
  const k = situation.groupes.findIndex((g) => g.nom === "OPÉRATION COMPLÈTE");
  const st = positions.sousTotaux[k].sousTotal;
  assert.equal(situation.groupes[k].sousTotal.cellules.G.etat, "connue");
  assert.equal(ws.getCell(`G${st}`).value.formula, `F${st}/C${st}`);
  assert.equal(ws.getCell(`J${st}`).value.formula, `I${st}/C${st}`);
});

await test("5. formules recalculées (mini-évaluateur) = calcul de l'appli ; inconnus en texte, jamais 0 ; aucune erreur", () => {
  let nbFormules = 0;
  ws.eachRow((row) => row.eachCell((cell) => { if (estFormule(cell.value)) { ev.valeur(cell.address); nbFormules++; } }));
  assert.ok(nbFormules > 60, `formules évaluées : ${nbFormules}`);
  let nbInconnues = 0;
  lignesExcel().forEach(({ r, l }) => {
    ["F", "H", "I", "N", "P", "Q"].forEach((c) => {
      const cell = l.cellules[c];
      const v = ev.valeur(`${c}${r}`);
      if (cell.etat === "connue") proche(v, cell.valeur, `${c}${r} (${l.libelle})`);
      else { nbInconnues++; assert.equal(typeof v, "string", `${c}${r} reste un texte`); assert.equal(v, cell.motif, `${c}${r} motif`); }
      // Résultat mémorisé = valeur du calcul (lecteurs qui ne recalculent pas).
      const c0 = wsMemoire.getCell(`${c}${r}`);
      const res = estFormule(c0.value) ? c0.result : c0.value; // N « pas de détail » : texte, pas de formule
      if (cell.etat === "connue") proche(res, cell.valeur, `${c}${r} résultat mémorisé`);
      else assert.equal(res, cell.motif, `${c}${r} résultat mémorisé (motif)`);
    });
  });
  assert.ok(nbInconnues >= 8, "des cas inconnus sont couverts");
  // Une case inconnue n'est jamais 0 : texte orange, source en commentaire.
  const tardif = lignesExcel().find(({ l }) => l.libelle === "JOURNAL TARDIF");
  assert.equal(ws.getCell(`E${tardif.r}`).value, "inconnu au 30/11");
  assert.equal(ev.valeur(`F${tardif.r}`), "inconnu au 30/11");
  assert.equal(ws.getCell(`E${tardif.r}`).font?.italic, true);
  assert.ok(String(ws.getCell(`E${tardif.r}`).note?.texts?.map((t) => t.text).join("") ?? ws.getCell(`E${tardif.r}`).note).includes("journal"));
  const sansDevis = lignesExcel().find(({ l }) => l.libelle === "LOGEMENT B");
  assert.equal(ws.getCell(`A${sansDevis.r}`).value, "devis inconnu");
  assert.equal(ws.getCell(`C${sansDevis.r}`).value, "pas de devis lié");
  // Sous-totaux et TOTAL recalculés = calcul (sommes partielles comprises).
  const verifTotal = (r, tot, msg) => ["C", "F", "G", "I", "J", "K", "L", "M", "Q"].forEach((c) => {
    const cell = tot.cellules[c]; const v = ev.valeur(`${c}${r}`);
    if (cell.valeur != null) proche(v, cell.valeur, `${msg} ${c}${r}`); else assert.equal(typeof v, "string", `${msg} ${c}${r} texte`);
  });
  situation.groupes.forEach((g, k) => verifTotal(positions.sousTotaux[k].sousTotal, g.sousTotal, `sous-total ${g.nom}`));
  assert.ok(situation.groupes[0].sousTotal.cellules.C.etat === "partielle", "un sous-total partiel est couvert");
  assert.match(String(ws.getCell(`S${positions.sousTotaux[0].sousTotal}`).value), /partiel/);
  // Somme sans aucune ligne connue (base à reprendre) : formule qui rend un texte, pas 0.
  const sansBase = calculerSituationAvancement({
    dateSituation: "2026-11-30", operations, chantiers, devis, financeParChantier, journalParChantier, facturesProgbat,
    situationPrecedente, baseRequise: ["ch3"],
  });
  const kBase = sansBase.groupes.findIndex((g) => g.nom === "APPART BASE");
  assert.equal(sansBase.groupes[kBase].sousTotal.cellules.F.etat, "inconnue");
  const cb = construireClasseurSituation({ situation: sansBase });
  const evB = evaluateur(cb.feuille);
  const stB = cb.positions.sousTotaux[kBase].sousTotal;
  assert.ok(estFormule(cb.feuille.getCell(`F${stB}`).value), "sous-total F : formule");
  assert.equal(evB.valeur(`F${stB}`), "aucune ligne connue");
  assert.equal(evB.valeur(`G${stB}`), "incalculable : aucune ligne connue");
  assert.equal(evB.valeur(`E${cb.positions.sousTotaux[kBase].debut}`), "base intervenante à reprendre");
});

await test("6. TOTAL A PROVISIONNER = calcul ; bloc litiges sous le TOTAL, hors total à provisionner", () => {
  const t = positions.total;
  proche(ev.valeur(`Q${t}`), situation.totalAProvisionner.valeur, "TOTAL A PROVISIONNER");
  proche(ev.valeur(`C${t}`), situation.total.cellules.C.valeur, "TOTAL C");
  proche(ev.valeur(`F${t}`), situation.total.cellules.F.valeur, "TOTAL F");
  proche(ev.valeur(`G${t}`), situation.total.cellules.G.valeur, "TOTAL G");
  proche(ev.valeur(`I${t}`), situation.total.cellules.I.valeur, "TOTAL I");
  assert.ok(positions.litiges > t, "litiges sous le TOTAL");
  assert.equal(ws.getCell(`B${positions.litiges}`).value, INTITULE_LITIGES);
  // Les litiges ont un Q connu, non nul… et absent du total à provisionner.
  const qLitiges = situation.litiges.total.cellules.Q;
  assert.ok(qLitiges.valeur && Math.abs(qLitiges.valeur) > 1, "Q des litiges non nul");
  proche(ev.valeur(`Q${positions.totalLitiges}`), qLitiges.valeur, "total litiges Q");
  const refsTotal = ws.getCell(`Q${t}`).value.formula.match(/[A-Z]+\d+/g).map((x) => +x.slice(1));
  assert.ok(refsTotal.every((r) => r < t), "le total à provisionner ne lit aucune ligne de litige");
  assert.match(String(ws.getCell(`B${positions.totalLitiges}`).value), /non compté dans le total à provisionner/);
  // Note sous une ligne de litige (« Tribunal »).
  let note = false; ws.eachRow((row, r) => { if (r > positions.litiges && row.getCell("B").value === "Tribunal") note = true; });
  assert.ok(note, "note de litige sous sa ligne");
});

await test("7. PROVISOIRE sur un brouillon, et seulement là", async () => {
  assert.match(String(ws.getCell("A2").value), /^PROVISOIRE/);
  assert.equal(ws.getCell("A2").font?.bold, true);
  assert.match(String(wb.getWorksheet(NOM_FEUILLE_FINIS).getCell("A2").value), /^PROVISOIRE/);
  const valide = await relire((await exporterSituationExcel({ situation, chantiersFinis, provisoire: false })).buffer);
  valide.worksheets.forEach((w) => w.eachRow((row) => row.eachCell((c) => assert.ok(!/PROVISOIRE/.test(String(c.value)), `pas de PROVISOIRE (${w.name} ${c.address})`))));
});

await test("8. colonne Remarque : valeur forcée, saisie manuelle, base intervenante + points", () => {
  const r = (cle) => lignesExcel().find(({ l }) => l.cle === cle).r;
  assert.equal(ws.getCell(`S${r(cleLigneDevis(7))}`).value, "valeur forcée (O) : facture papier non saisie");
  assert.equal(ws.getCell(`S${r(cleLigneChantier("ch2"))}`).value, "saisie manuelle");
  assert.equal(ws.getCell(`S${r(cleLigneDevis(3))}`).value, "base intervenante 30/11 + 3 points");
  assert.equal(remarqueLigne({ base: { date: "2026-11-30" } }), "base intervenante 30/11");
  // Tâche 5c : les points gagnés viennent maintenant du calcul lui-même
  // (exemple issu des tests, données fictives : journal ch3 commencé le 07/12
  // à 40 %, situation au 15/12 avec une tâche à 55 % → + 15 points).
  const s15 = calculerSituationAvancement({
    dateSituation: "2026-12-15", operations, chantiers, devis, financeParChantier,
    journalParChantier: { ...journalParChantier, ch3: [...journalParChantier.ch3, j("t5", "2026-12-10", 40, 55)] }, facturesProgbat,
    situationPrecedente, basesRecalees: [{ ...base, libelle: "base intervenante 30/11/26" }], baseRequise: [],
  });
  const l15 = [...s15.groupes, ...s15.litiges.groupes].flatMap((g) => g.lignes).find((l) => l.cle === cleLigneDevis(3));
  assert.equal(remarqueLigne(l15), "base intervenante 30/11 + 15 points");
  assert.equal(remarqueLigne(calculerSituationAvancement({ dateSituation: "2026-11-30", operations, chantiers, devis, financeParChantier, journalParChantier,
    facturesProgbat, situationPrecedente, basesRecalees: [base] }).groupes.flatMap((g) => g.lignes).find((l) => l.cle === cleLigneDevis(3))), "base intervenante 30/11",
  "à la date de base : aucun point compté, pas de « + 0 »");
  assert.equal(remarqueLigne({ forcees: { E: { motif: "relevé" } }, saisieManuelle: true }), "saisie manuelle ; valeur forcée (E) : relevé");
  assert.equal(remarqueLigne({}), "");
  // La valeur forcée est marquée dans la case (gras, commentaire).
  const c = ws.getCell(`O${r(cleLigneDevis(7))}`);
  assert.equal(c.font?.bold, true);
  assert.match(JSON.stringify(c.note), /facture papier non saisie/);
});

await test("9. feuille CHANTIERS FINIS : intitulés, blocs, dates, inconnus en texte", () => {
  const f9 = wb.getWorksheet(NOM_FEUILLE_FINIS);
  assert.deepEqual(["A1", "B1", "C1", "D1"].map((a) => f9.getCell(a).value), ["DEVIS", "NOM DU CHANTIER", "MONTANT TOTAL HT DU CHANTIER \n(A)", "DATE DE FIN"]);
  assert.equal(f9.getCell("A3").value, "D-901");
  assert.equal(f9.getCell("C3").value, 12000);
  assert.equal(sansEchappement(f9.getCell("C3").numFmt), "#,##0.00 [$€-1]");
  assert.ok(f9.getCell("D3").value instanceof Date);
  assert.equal(f9.getCell("D3").value.toISOString().slice(0, 10), "2026-11-12");
  assert.equal(f9.getCell("A4").value, "devis inconnu");
  assert.equal(f9.getCell("C4").value, "montant inconnu");
  assert.equal(f9.getCell("B5").value, null, "ligne vide entre deux blocs");
  assert.equal(f9.getCell("C6").value, 2500.5);
  assert.equal(f9.getCell("D6").value, "date de fin inconnue");
  assert.equal(f9.getCell("A3").fill.fgColor.argb, f9.getCell("A4").fill.fgColor.argb, "même bloc, même couleur");
  assert.notEqual(f9.getCell("A3").fill.fgColor.argb, f9.getCell("A6").fill.fgColor.argb, "blocs différents");
});

await test("10. construit pour le navigateur par Vite (exceljs version navigateur, aucun module Node)", async () => {
  const { build } = await import("vite");
  const sortie = await build({
    configFile: false, logLevel: "silent", root: racine,
    build: { write: false, minify: false, lib: { entry: join(racine, "src/Renovation/exportSituationExcel.js"), formats: ["es"], fileName: "export" } },
  });
  const morceaux = (Array.isArray(sortie) ? sortie : [sortie]).flatMap((s) => s.output).filter((o) => o.type === "chunk");
  const code = morceaux.map((o) => o.code).join("\n");
  assert.ok(code.length > 200000, "exceljs embarqué dans le paquet navigateur");
  assert.ok(!/from\s+["'](node:)?(fs|stream|path|crypto|zlib|os)["']/.test(code), "aucun module Node importé");
  assert.ok(/exporterSituationExcel/.test(code), "fonction d'export présente");
  // vite.config : exceljs dans son propre morceau, chargé seulement à l'export.
  assert.match(lire("vite.config.js"), /exceljs/);
});

await test("11. branché dans un workflow GitHub", () => {
  const wf = ".github/workflows/verify-export-situation-excel.yml";
  assert.ok(existsSync(join(racine, wf)), wf);
  assert.match(lire(wf), /node scripts\/verif-export-situation-excel\.mjs/);
  assert.match(lire(wf), /npm ci/);
});

await test("12. bouton Exporter en Excel : import dynamique, PROVISOIRE, nom du fichier, chantiers finis vides expliqués", async () => {
  const ecran = sansCommentaires(lire("src/Renovation/TableauAvancementSituation.jsx"));
  assert.ok(!/^\s*import\s[^;]*exportSituationExcel/m.test(ecran), "aucun import statique de l'export (exceljs hors du morceau de la page)");
  assert.match(ecran, /await import\(\s*["']\.\/exportSituationExcel\.js["']\s*\)/, "façade chargée par import dynamique au clic");
  assert.match(ecran, /Exporter en Excel/);
  // Tâche 3b : PROVISOIRE pour un brouillon seulement, plus pour une situation validée.
  assert.match(ecran, /telechargerSituationExcel\(affichee, !figee\)/, "PROVISOIRE seulement pour un brouillon");
  assert.match(ecran, /provisoire: provisoire !== false/);
  // Tâche 3c : la liste des chantiers finis de la situation (chantiersFinisPourExport), plus « à venir ».
  assert.match(ecran, /chantiersFinisPourExport\(situation\)/);
  assert.match(ecran, /exporterSituationExcel\(\{ situation, chantiersFinis, motifChantiersFinis, provisoire: provisoire !== false \}\)/);
  assert.match(ecran, /a\.download = nomFichier/, "nom du fichier donné par le module");
  assert.match(ecran, /Export Excel impossible/, "message d'erreur lisible");
  assert.equal(nomFichierExportSituation("2026-11-30"), "PROFERO_AVANCEMENT_301126.xlsx");
  assert.equal(nomFichierExportSituation("2027-01-15"), "PROFERO_AVANCEMENT_150127.xlsx");
  // Feuille CHANTIERS FINIS vide : jamais muette.
  const motif = "Liste des chantiers finis pas encore construite (exemple issu des tests, données fictives)";
  const avecMotif = await relire((await exporterSituationExcel({ situation, chantiersFinis: [], motifChantiersFinis: motif, provisoire: true })).buffer);
  assert.equal(avecMotif.getWorksheet(NOM_FEUILLE_FINIS).getCell("A3").value, motif);
  assert.match(String(avecMotif.getWorksheet(NOM_FEUILLE_FINIS).getCell("A2").value), /PROVISOIRE/);
  const vide = await relire((await exporterSituationExcel({ situation, chantiersFinis: [], provisoire: false })).buffer);
  assert.equal(vide.getWorksheet(NOM_FEUILLE_FINIS).getCell("A3").value, TEXTE_FINIS_AUCUN);
  const absente = await relire((await exporterSituationExcel({ situation, chantiersFinis: null, provisoire: false })).buffer);
  assert.equal(absente.getWorksheet(NOM_FEUILLE_FINIS).getCell("A3").value, TEXTE_FINIS_NON_FOURNIS);
});

console.log(`\n${n} vérifications OK (exemple issu des tests, données fictives)`);
