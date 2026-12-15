// Vérifie le lot 4 du projet « Passerelles Invest ↔ Rénovation » (budget
// Invest, devis et coût réel) :
//   - le coût réel côté Invest = le coût total réel de la page Opération
//     (même chargement, mêmes entrées de computeChantierFinance, même somme
//     agregerOperation → moReel + mat + fg), et le même chiffre que la fiche
//     chantier (calcFinances.coutTotal) logement par logement ;
//   - le chargement partagé (financeOperationsDonnees.js) donne exactement ce
//     que donnait l'ancien code de la page Opérations, filtré ou non ;
//   - jamais de main-d'œuvre, matériaux, frais généraux séparés ni de marge
//     côté Invest ; « disponible à la fin des travaux » avant ;
//   - unités affichées (TTC, HT estimé avec le coefficient du Simulateur, HT) ;
//   - tout est conditionné à l'interrupteur ; aucun droit touché ;
//   - aucun fichier financier modifié (avec --base=<ref>, sur la demande de fusion du lot 4).
//
// Toutes les personnes, opérations, chantiers et montants ci-dessous sont des
// exemples issus des tests, données fictives. Aucun réseau, aucune base.
//   node scripts/verif-passerelles-lot4.mjs [--base=origin/main]
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import * as L4 from "../src/Passerelles/budgetDevisCout.mjs";
import * as FO from "../src/Renovation/financeOperations.mjs";
import { computeChantierFinance } from "../src/chantierFinance.mjs";
import { agregerOperation } from "../src/Renovation/operationExportModele.mjs";
import { estChantierActif } from "../src/Renovation/chantierActif.mjs";
import { lireToutParTranches } from "../src/Renovation/lectureParTranches.mjs";
import { chargerAchatsTerminesAvec, achatsTerminesParChantier } from "../src/Renovation/achatsLotsTerminesLecture.mjs";
import { COEF_TVA_TRAVAUX, calculerSimulation } from "../src/Invest/calcul/calculOperation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
let n = 0;
const test = async (nom, f) => { await f(); n++; console.log("ok -", nom); };
const eur = (x) => `${Math.round(parseFloat(x) || 0).toLocaleString("fr-FR").replace(/\s/g, " ")} €`;

// ─── Exemples issus des tests, données fictives ─────────────────────────────
const AUJ = "2026-12-10";
const OP = { id: "op-1", nom: "Opération Fictive", invest_bien_id: "b-1", invest_budget_transmis: 110000 };
const CH = (id, statut, o = {}) => ({ id, nom: `Logement ${id}`, operation_id: "op-1", statut, ...o });
const ouv = (id, prix, av) => ({ id, prix_ht: prix, heures_devis: 40, cout_materiaux: prix * 0.2, taches: [{ id: `t-${id}`, avancement: av, heures_estimees: 40 }] });
const PH = (chantierId, prix, av, updated = "2026-11-01T10:00:00Z", extra = {}) => ({ id: `ph-${chantierId}-${updated}`, chantier_id: chantierId, chantier_nom: chantierId, updated_at: updated, ouvrages: [ouv(`o-${chantierId}`, prix, av)], plan_travaux: { meta: {} }, ...extra });
const pt = (ch, date, heures, extra = {}) => ({ id: `pt-${ch}-${date}-${heures}`, chantier_id: ch, date, heures, taux_horaire: 30, ouvrier: "Ouvrier Fictif", tache_id: `t-o-${ch}`, type_pointage: "tache", ...extra });
const cl = (ch, montant, extra = {}) => ({ id: `cl-${ch}-${montant}`, chantier_id: ch, libelle: "Fourniture fictive", prix_total: montant, lot_id: null, nature: "materiaux", created_at: "2026-10-10T08:00:00Z", commande: { date_doc: "2026-10-10" }, ...extra });
const ROWS = {
  phasages: [
    PH("c1", 30000, 100), PH("c1", 99999, 0, "2026-01-01T00:00:00Z"), // doublon plus ancien : ignoré
    PH("c2", 20000, 100), PH("c3", 5000, 0), PH("c4", 8000, 0), PH("x1", 50000, 50),
  ],
  pointages: [pt("c1", "2026-10-05", 120), pt("c1", "2026-10-06", 8, { tache_id: null, type_pointage: "indirect", motif_indirect: "Trajet" }), pt("c2", "2026-10-07", 90), pt("x1", "2026-10-07", 500)],
  commande_lignes: [cl("c1", 6000), cl("c2", 3500), cl("x1", 9000)],
  planning_config: [
    { key: "taux_horaires", value: {} }, { key: "taux_mo_previsionnel", value: "32" },
    { key: "lots_travaux", value: { items: [] } }, { key: "fg_taux_horaires", value: [{ depuis: "2026-01-01", taux: 12 }] },
  ],
  achats_lots_termines: [],
};
// c1, c2 terminés ; c3 à l'étude ; c4 perdu ; x1 : autre opération.
const CHANTIERS_TERMINES = [CH("c1", "termine"), CH("c2", "termine"), CH("c4", "perdu")];
const CHANTIERS_EN_COURS = [CH("c1", "termine"), CH("c2", "en_cours")];
const TOUS = [CH("c1", "termine"), CH("c2", "termine"), CH("c3", "a_l_etude"), CH("c4", "perdu"), CH("x1", "en_cours", { operation_id: "op-2" })];

// Faux client Supabase (filtres .in/.eq, tri, tranches) : données fictives ci-dessus.
const requetes = [];
class Q {
  constructor(t) { this.t = t; this.f = []; this.o = null; this.r = null; this.filtres = []; }
  select() { return this; }
  in(c, v) { const s = new Set(v.map(String)); this.filtres.push(`${c} in`); this.f.push((l) => s.has(String(l[c]))); return this; }
  eq(c, v) { this.filtres.push(`${c}=`); this.f.push((l) => String(l[c]) === String(v)); return this; }
  order(c) { this.o = c; return this; }
  range(a, b) { this.r = [a, b]; return this; }
  then(res, rej) {
    let d = (ROWS[this.t] || []).filter((l) => this.f.every((f) => f(l)));
    if (this.o) d = [...d].sort((x, y) => String(x[this.o]).localeCompare(String(y[this.o])));
    if (this.r) d = d.slice(this.r[0], this.r[1] + 1);
    requetes.push({ table: this.t, filtres: this.filtres });
    return Promise.resolve({ data: JSON.parse(JSON.stringify(d)), error: null }).then(res, rej);
  }
}
const faux = { from: (t) => new Q(t) };
globalThis.__supabaseFictif = faux;
// Charge un module front (.js) avec « ../supabase » remplacé par le faux client.
const RE = /(?:from\s*|import\s*\(\s*|import\s+)(["'])((?:\.{1,2}\/)[^"']+)\1/g;
const STUB = `data:text/javascript;base64,${Buffer.from("export const supabase = globalThis.__supabaseFictif;").toString("base64")}`;
async function resoudre(u) { for (const s of ["", ".js", ".mjs"]) { try { if (statSync(fileURLToPath(u.href + s)).isFile()) return new URL(u.href + s); } catch { /* suivant */ } } throw new Error(`introuvable : ${u.href}`); }
async function dataUrl(u, cache = new Map()) {
  if (cache.has(u.href)) return cache.get(u.href);
  let src = await readFile(u, "utf8");
  for (const spec of [...new Set([...src.matchAll(RE)].map((m) => m[2]))]) {
    let rep;
    if (/\/supabase$/.test(spec)) rep = STUB;
    else { const c = await resoudre(new URL(spec, u)); rep = c.pathname.endsWith(".mjs") ? c.href : await dataUrl(c, cache); }
    src = src.split(`"${spec}"`).join(JSON.stringify(rep)).split(`'${spec}'`).join(JSON.stringify(rep));
  }
  const out = `data:text/javascript;base64,${Buffer.from(src).toString("base64")}`;
  cache.set(u.href, out); return out;
}
const DONNEES = await import(await dataUrl(new URL("../src/Renovation/financeOperationsDonnees.js", import.meta.url)));

/** L'ANCIEN code de PageOperations.jsx (avant le lot 4), recopié tel quel : chargement + useMemo « Finance par chantier ». */
async function ancienCodePageOperations(chantiers) {
  const supabase = faux;
  const fetchTout = (table, select) => lireToutParTranches((a, b) => supabase.from(table).select(select).order("id").range(a, b));
  const [phRes, ptsRes, clRes, cfgRes, achatsRes] = await Promise.all([
    lireToutParTranches((a, b) => supabase.from("phasages").select("*").order("id").range(a, b), 10),
    fetchTout("pointages", "*"),
    fetchTout("commande_lignes", "id, libelle, reference, quantite, prix_unitaire, prix_total, materiau_id, lot_id, nature, ouvrage_id, chantier_id, created_at, commande:commandes(date_doc, created_at, fournisseur_nom, doc_type)"),
    supabase.from("planning_config").select("key,value").in("key", ["taux_horaires", "taux_mo_previsionnel", "etats_financiers", "lots_travaux", "fg_taux_horaires"]),
    chargerAchatsTerminesAvec(supabase),
  ]);
  const parChantier = {};
  (phRes.data || []).forEach((ph) => { const cur = parChantier[ph.chantier_id]; if (!cur || String(ph.updated_at || "") > String(cur.updated_at || "")) parChantier[ph.chantier_id] = ph; });
  const phasages = Object.values(parChantier).filter((ph) => (ph.ouvrages || []).length > 0);
  const ptsByChantier = {}; (ptsRes.data || []).forEach((p) => { (ptsByChantier[p.chantier_id] ||= []).push(p); });
  const clByChantier = {}; (clRes.data || []).forEach((l) => { (clByChantier[l.chantier_id] ||= []).push(l); });
  const cfg = Object.fromEntries((cfgRes.data || []).map((r) => [r.key, r.value]));
  const achatsParChantier = achatsTerminesParChantier(achatsRes.data);
  const rattaches = new Set(chantiers.filter((c) => c.operation_id && estChantierActif(c, { inclureTermines: true })).map((c) => c.id));
  const out = {};
  phasages.forEach((ph) => {
    if (!rattaches.has(ph.chantier_id)) return;
    out[ph.chantier_id] = { finance: computeChantierFinance({ phasage: ph, pointages: ptsByChantier[ph.chantier_id] || [], commandeLignes: clByChantier[ph.chantier_id] || [],
      tauxHoraires: cfg.taux_horaires || {}, tauxMOPrev: parseFloat(cfg.taux_mo_previsionnel) || 0, lots: cfg.lots_travaux?.items || [],
      tauxFG: cfg.fg_taux_horaires, aujourdhui: AUJ, achatsTermines: achatsParChantier?.[ph.chantier_id] || [], seuilsMarges: undefined, derivesHistoriques: undefined }) };
  });
  return out;
}
async function nouveauChargement(chantiers, chantierIds = null) {
  const donnees = await DONNEES.chargerDonneesFinanceOperations({ chantierIds });
  assert.deepEqual(donnees.erreurs, []);
  return Object.fromEntries(Object.entries(FO.financeParChantier({ donnees, chantiers, aujourdhui: AUJ })).map(([k, f]) => [k, { finance: f }]));
}
/** Coût total de la fiche chantier (PageChantiers.jsx, calcFinances, branche V2). */
const coutTotalFicheChantier = (fin) => fin.brut.coutMOTotalChantier + fin.brut.coutMatChantier + fin.brut.fgChantier;

// ─── 1. Chargement partagé = ancien code de la page Opérations ──────────────
await test("1. chargement partagé : mêmes objets finance que l'ancien code de la page Opérations, non filtré ET filtré sur l'opération", async () => {
  const ancien = await ancienCodePageOperations(TOUS);
  const complet = await nouveauChargement(TOUS);
  const filtre = await nouveauChargement(TOUS.filter((c) => c.operation_id === "op-1"), ["c1", "c2", "c3", "c4"]);
  assert.deepEqual(Object.keys(ancien).sort(), ["c1", "c2", "x1"], "à l'étude et perdu exclus, autre opération présente sans filtre");
  assert.deepEqual(JSON.parse(JSON.stringify(complet)), JSON.parse(JSON.stringify(ancien)), "non filtré : identique à l'ancien code, champ par champ");
  for (const id of ["c1", "c2"]) assert.deepEqual(JSON.parse(JSON.stringify(filtre[id])), JSON.parse(JSON.stringify(ancien[id])), `filtré : ${id} identique`);
  assert.ok(!("x1" in filtre), "filtré : seulement les chantiers de l'opération");
  assert.equal(ancien.c1.finance.brut.prixHTChantier, 30000, "le phasage le plus récent du chantier est retenu (doublon ignoré)");
});
await test("2. filtre par chantiers : seules les lectures par chantier sont limitées ; réglages et lots « achats terminés » lus en entier", async () => {
  requetes.length = 0;
  await DONNEES.chargerDonneesFinanceOperations({ chantierIds: ["c1"] });
  const par = (t) => requetes.filter((r) => r.table === t);
  for (const t of ["phasages", "pointages", "commande_lignes"]) assert.ok(par(t).length && par(t).every((r) => r.filtres.includes("chantier_id in")), `${t} limité`);
  assert.ok(par("planning_config").every((r) => r.filtres.join() === "key in"), "réglages : mêmes clés, sans filtre de chantier");
  assert.ok(par("achats_lots_termines").every((r) => r.filtres.length === 0), "lots « achats terminés » : lecture complète, comme la page");
  requetes.length = 0;
  await DONNEES.chargerDonneesFinanceOperations({ chantierIds: [] });
  assert.deepEqual(requetes.map((r) => r.table).sort(), ["achats_lots_termines", "planning_config"], "liste vide : aucune lecture de chantier");
  requetes.length = 0;
  await DONNEES.chargerDonneesFinanceOperations();
  assert.ok(requetes.every((r) => !r.filtres.includes("chantier_id in")), "sans filtre (page Opérations) : comme avant");
});

// ─── 3. Coût réel = page Opération = fiche chantier ─────────────────────────
const FIN = await nouveauChargement(TOUS.filter((c) => c.operation_id === "op-1"), ["c1", "c2", "c3", "c4"]);
await test("3. coût réel = moReel + mat + fg de agregerOperation (page Opération) = somme des coûts totaux de la fiche chantier", () => {
  const r = L4.coutReelOperation({ chantiers: CHANTIERS_TERMINES, finParChantier: FIN, eur });
  const agg = agregerOperation(CHANTIERS_TERMINES, FIN, []);
  assert.equal(r.disponible, true);
  assert.equal(r.montant, agg.moReel + agg.mat + agg.fg, "même expression que PageOperations.jsx (coutTotal)");
  assert.ok(Math.abs(r.montant - (coutTotalFicheChantier(FIN.c1.finance) + coutTotalFicheChantier(FIN.c2.finance))) < 1e-6, "même chiffre que le coût total de chaque fiche chantier");
  assert.ok(r.montant > 0 && FIN.c1.finance.brut.fgChantier > 0 && FIN.c1.finance.brut.coutMatChantier > 0, "cas non trivial (MO, matériaux et frais généraux)");
  assert.equal(r.texte, `${eur(r.montant)} HT`, "unité affichée");
  const page = lire("src/Renovation/PageOperations.jsx");
  assert.match(page, /const coutTotal = agg\.moReel \+ agg\.mat \+ agg\.fg;/, "expression de référence de la page Opération inchangée");
  assert.match(lire("src/Renovation/PageChantiers.jsx"), /coutTotal: b\.coutMOTotalChantier \+ b\.coutMatChantier \+ b\.fgChantier,/, "expression de référence de la fiche chantier inchangée");
  assert.match(sansCommentaires(lire("src/Passerelles/budgetDevisCout.mjs")), /const montant = agg\.moReel \+ agg\.mat \+ agg\.fg;/);
});
await test("4. le coût total ne dépend ni des seuils ni des dérives historiques des marges", () => {
  const donnees = FO.assemblerDonneesFinance({ phRes: { data: ROWS.phasages }, ptsRes: { data: ROWS.pointages }, clRes: { data: ROWS.commande_lignes }, cfgRes: { data: ROWS.planning_config }, achatsRes: { data: [] } });
  const a = FO.financeParChantier({ donnees, chantiers: TOUS, aujourdhui: AUJ });
  const b = FO.financeParChantier({ donnees, chantiers: TOUS, aujourdhui: AUJ, reglagesMarges: { seuilsMarges: { vert: 30, orange: 10 }, derivesHistoriques: { sans_lot: 1.5 } } });
  for (const id of Object.keys(a)) assert.equal(coutTotalFicheChantier(a[id]), coutTotalFicheChantier(b[id]));
});
await test("5. « disponible à la fin des travaux » tant que tous les chantiers ne sont pas terminés (règle du lot 3) ; impossibilités visibles", () => {
  const r = L4.coutReelOperation({ chantiers: CHANTIERS_EN_COURS, finParChantier: FIN, eur });
  assert.deepEqual([r.disponible, r.montant, r.texte], [false, null, "disponible à la fin des travaux"]);
  assert.equal(L4.coutReelOperation({ chantiers: [CH("c1", "termine"), CH("c3", "a_l_etude")], finParChantier: FIN }).texte, "disponible à la fin des travaux", "un chantier à l'étude empêche");
  assert.equal(L4.coutReelOperation({ chantiers: [], finParChantier: FIN }).texte, "disponible à la fin des travaux", "aucun chantier");
  assert.equal(L4.coutReelOperation({ chantiers: CHANTIERS_TERMINES, finParChantier: null }).texte, "…", "lecture en cours : jamais 0 €");
  assert.match(L4.coutReelOperation({ chantiers: CHANTIERS_TERMINES, erreur: "réseau" }).texte, /coût réel illisible : réseau/);
  assert.equal(L4.coutReelOperation({ chantiers: [CH("z", "termine")], finParChantier: {} }).texte, "non calculable");
  const partiel = L4.coutReelOperation({ chantiers: [CH("c1", "termine"), CH("z9", "termine")], finParChantier: FIN });
  assert.match(partiel.detail, /1 logement sans phasage chiffré, non compté : Logement z9/);
  const ui = sansCommentaires(lire("src/Passerelles/BudgetDevisCoutInvest.jsx"));
  assert.match(ui, /const termine = actif && tousTermines\(chantiers\);\s*const fin = useFinanceChantiers\(chantiers, termine\);/, "Invest : le coût n'est lu que si tous les chantiers sont terminés");
});

// ─── 6. Jamais de détail ni de marge côté Invest ────────────────────────────
const INTERDITS = /moReel|coutMO|coutMat|\bmat\b|\bfg\b|fgChantier|marge|heures|pointage|achat|commande/i;
const cles = (o, out = []) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { out.push(k); cles(v, out); } return out; };
await test("6. côté Invest : seul le total ; jamais main-d'œuvre, matériaux, frais généraux séparés, heures ni marge", () => {
  const totaux = { pret: true, devis: { montant: 52000, texte: eur(52000), detail: "2 devis signés" } };
  const t = L4.tableauBudgetDevisCout({ budgetTransmis: 110000, totaux, cout: L4.coutReelOperation({ chantiers: CHANTIERS_TERMINES, finParChantier: FIN, eur }), eur });
  const e = L4.encartBudgetChiffrage({ budgetTransmis: 110000, venteHTChiffrage: 1000, autresChantiers: [CH("c1", "termine")], finAutres: FIN, eur });
  for (const o of [t, e]) assert.deepEqual(cles(o).filter((k) => INTERDITS.test(k)), [], "aucune clé de détail");
  assert.deepEqual(Object.keys(L4.coutReelOperation({ chantiers: CHANTIERS_TERMINES, finParChantier: FIN })).sort(), ["detail", "disponible", "montant", "texte"]);
  // Les réglages de marge sont passés au calcul (mêmes entrées que la page Opération), jamais affichés.
  const ui = (sansCommentaires(lire("src/Passerelles/BudgetDevisCoutInvest.jsx")) + sansCommentaires(lire("src/Passerelles/coutReelDonnees.js"))).replace(/\b(chargerReglagesMarges|reglagesMarges)\b/g, "");
  assert.ok(!/moReel|coutMO|coutMat|fgChantier|\.mat\b|\.fg\b|margeChantier|margeAvancement|Marge|heuresReelles|\.reduce\(/.test(ui), "aucun champ de détail ni addition dans l'écran");
  assert.ok(!/computeChantierFinance|from\(\s*["'`]/.test(ui), "aucun calcul ni lecture directe : chargement et calcul partagés");
  // Le lot 3 reste intact : sa carte ne montre toujours aucun coût.
  const lot3 = sansCommentaires(lire("src/Passerelles/TravauxRenovationInvest.jsx"));
  assert.ok(!/Coût réel|coutReel|useFinanceChantiers/.test(lot3));
});

// ─── 7. Unités, TTC / HT estimé, écarts en HT ───────────────────────────────
await test("7. budget en TTC et en HT estimé (coefficient du Simulateur) ; écarts en HT ; budget absent = « budget non renseigné », sans écart", () => {
  assert.equal(COEF_TVA_TRAVAUX, 1.1);
  const b = L4.budgetInvestHTTTC(110000, eur);
  assert.ok(Math.abs(b.ht - 100000) < 1e-6);
  assert.equal(b.texteTTC, "110 000 € TTC");
  assert.equal(b.texteHT, "100 000 € HT estimé");
  assert.equal(b.mention, "HT estimé, TVA 10 % du Simulateur");
  const pur = sansCommentaires(lire("src/Passerelles/budgetDevisCout.mjs"));
  assert.match(pur, /import \{ COEF_TVA_TRAVAUX \} from "\.\.\/Invest\/calcul\/calculOperation\.mjs";/);
  assert.ok(!/1[.,]1\b|1[.,]10\b/.test(pur), "aucun 1,10 recopié");
  const calc = sansCommentaires(lire("src/Invest/calcul/calculOperation.mjs"));
  assert.match(calc, /export const COEF_TVA_TRAVAUX = 1\.10;/);
  assert.match(calc, /const budgetTTC=budgetCoef\*COEF_TVA_TRAVAUX;/, "le Simulateur utilise la même constante");
  const s = calculerSimulation({ budgetQty: { x: 1 }, budgetPrice: { x: 0 } });
  assert.equal(s.budgetTTC, s.budgetCoef * 1.1, "calcul du Simulateur inchangé");
  const vide = L4.budgetInvestHTTTC(null);
  assert.equal(vide.texte, "budget non renseigné");
  const t0 = L4.tableauBudgetDevisCout({ budgetTransmis: null, totaux: { pret: true, devis: { montant: 1, texte: "1 €" } }, cout: { disponible: true, montant: 5, texte: "5 € HT" } });
  assert.deepEqual([t0.ecartDevis, t0.ecartCout], [null, null], "pas d'écart sans budget");
  const t = L4.tableauBudgetDevisCout({ budgetTransmis: 110000, totaux: { pret: true, devis: { montant: 105000, texte: eur(105000) } }, cout: { disponible: true, montant: 90000, texte: "90 000 € HT" }, eur });
  assert.equal(t.devis.texte, "105 000 € HT");
  assert.equal(t.ecartDevis.texte, "+5,0 %");
  assert.equal(t.ecartDevis.depasse, true);
  assert.equal(t.ecartCout.texte, "−10,0 %");
  assert.equal(L4.tableauBudgetDevisCout({ budgetTransmis: 110000, totaux: { pret: true, devis: { montant: null, texte: "devis non signé" } } }).devis.texte, "devis non signé", "devis non signé visible, sans écart");
});
await test("8. encart du chiffrage : devis = chiffrage ouvert + vendu HT des AUTRES chantiers (agregerOperation) ; orange au-delà du budget HT ; aucun blocage", () => {
  const autres = [CH("c1", "termine"), CH("c3", "a_l_etude")];
  const e = L4.encartBudgetChiffrage({ budgetTransmis: 33000, venteHTChiffrage: 1000, autresChantiers: autres, finAutres: FIN, eur });
  assert.equal(e.devis.montant, 1000 + agregerOperation(autres, FIN, []).vendu);
  assert.equal(e.devis.montant, 31000, "le chantier à l'étude n'est pas compté (pas de phasage chiffré exploité)");
  assert.match(e.devis.detail, /non compté \(à l'étude, perdu ou sans phasage chiffré\) : Logement c3/);
  assert.equal(e.orange, true, "31 000 € HT > 30 000 € HT estimé");
  assert.equal(L4.encartBudgetChiffrage({ budgetTransmis: 44000, venteHTChiffrage: 1000, autresChantiers: autres, finAutres: FIN }).orange, false);
  assert.equal(L4.encartBudgetChiffrage({ budgetTransmis: null, venteHTChiffrage: 1000, autresChantiers: [], finAutres: {} }).orange, false, "budget absent : pas d'orange");
  assert.equal(L4.encartBudgetChiffrage({ budgetTransmis: 1, venteHTChiffrage: 1000, autresChantiers: autres, finAutres: null }).devis.texte, "…");
  const ui = sansCommentaires(lire("src/Passerelles/BudgetDevisCoutInvest.jsx"));
  assert.match(ui, /c && String\(c\.operation_id \|\| ""\) === opId && c\.id !== chantierLie\.id/, "le chantier du chiffrage n'est pas compté deux fois");
  const pic = lire("src/Renovation/PageInfoClient.jsx");
  assert.match(pic, /<EncartBudgetInvestChiffrage T=\{T\} profil=\{profil\} chantierLie=\{chantierLie\} chantiers=\{chantiers\} venteHT=\{t\.venteHT\}\/>/, "venteHT = totauxDevis du chiffrage ouvert");
  assert.ok(!/disabled|bloque|return false/.test(ui.slice(ui.indexOf("export function EncartBudgetInvestChiffrage"), ui.indexOf("function LigneBienTransmis"))), "encart en lecture seule, aucun blocage");
});

// ─── 9. Interrupteur, montage, droits ───────────────────────────────────────
await test("9. tout dépend de l'interrupteur ; montage aux trois endroits + chiffrage ; aucun droit ni access.js touché", () => {
  const ui = sansCommentaires(lire("src/Passerelles/BudgetDevisCoutInvest.jsx"));
  assert.match(ui, /export function BudgetDevisCoutBien[\s\S]*?const suivi = useSuiviTravauxBien\(bien\?\.id \|\| null, profil\);[\s\S]*?if \(!suivi\.lie \|\| !suivi\.vue\) return null;/, "fiche du bien : hook du lot 3 (interrupteur), rien si non transmis");
  assert.match(ui, /const actif = usePasserellesActives\(profil\);[\s\S]*?const liens = useLiensInvestOperations\(actif && !!opId\);[\s\S]*?if \(!lie\) return null;/, "chiffrage : interrupteur, puis opération transmise");
  assert.match(ui, /export function BiensTransmisFinanceInvest[\s\S]*?const actif = usePasserellesActives\(profil\);\s*const liens = useLiensInvestOperations\(actif\);\s*if \(!actif\) return null;/, "Finance Invest");
  const don = sansCommentaires(lire("src/Passerelles/coutReelDonnees.js"));
  assert.match(don, /if \(!cle\) \{ setEtat\(\{ cle: "", finParChantier: null, erreur: null \}\); return undefined; \}/, "fermé : aucune requête");
  assert.match(sansCommentaires(lire("src/Invest/Biens.jsx")), /<TravauxRenovationBien T=\{T\} bienId=\{bien\.id\} profil=\{profil\} \/>\s*<BudgetDevisCoutBien T=\{T\} bien=\{bien\} profil=\{profil\} \/>/);
  assert.match(sansCommentaires(lire("src/Invest/Finance.jsx")), /<BiensTransmisFinanceInvest T=\{T\} profil=\{profil\} biens=\{raw\.biens\}\/>/);
  const prov = sansCommentaires(lire("src/Passerelles/ProvenanceInvestOperation.jsx"));
  assert.match(prov, /<BudgetDevisCoutOperation T=\{T\} profil=\{profil\} lien=\{lien\} chantiersOp=\{chantiersOp\} finParChantier=\{finParChantier\} \/>/);
  assert.ok(prov.indexOf("<BudgetDevisCoutOperation") > prov.indexOf("if (!bloc.lisible) return"), "seulement dans le bloc détaillé (équipe Invest)");
  const ops = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  assert.match(ops, /profil=\{profil\} finParChantier=\{etat\.charge \? finParChantier : null\}\/>/, "fiche Opération : la finance que la page vient de calculer");
  const lot4 = ["src/Passerelles/BudgetDevisCoutInvest.jsx", "src/Passerelles/coutReelDonnees.js", "src/Passerelles/budgetDevisCout.mjs", "src/Passerelles/budgetDevisCout.js", "src/Renovation/financeOperations.mjs", "src/Renovation/financeOperations.js", "src/Renovation/financeOperationsDonnees.js"];
  const tout = lot4.map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/\.(insert|update|upsert|delete)\(|\.rpc\(/.test(tout), "lecture seule");
  assert.ok(!/from\s+["'](\.\.\/)+access(\.js)?["']|invest_dossier_etapes|progbat/i.test(tout));
  assert.ok(!readdirSync(join(racine, "supabase/migrations")).some((f) => /passerelles_(budget|cout|lot4)/.test(f)), "aucune migration");
  assert.match(lire("src/access.js"), /\{ id: "finance",\s+label: "Finance" \}/, "page Finance inchangée");
});
await test("10. modules purs : ni base ni horloge ; façades .js ; la page Opérations passe par le chargement partagé", () => {
  for (const f of ["src/Passerelles/budgetDevisCout.mjs", "src/Renovation/financeOperations.mjs"]) {
    assert.ok(!/supabase|Date\.now|new Date\(|fetch\(/.test(sansCommentaires(lire(f))), f);
  }
  assert.match(lire("src/Passerelles/budgetDevisCout.js"), /export \* from "\.\/budgetDevisCout\.mjs";/);
  assert.match(lire("src/Renovation/financeOperations.js"), /export \* from "\.\/financeOperations\.mjs";/);
  const ops = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  assert.match(ops, /chargerDonneesFinanceOperations\(\),/, "page Opérations : chargement sans filtre");
  assert.match(ops, /financeParChantier\(\{ donnees: etat, chantiers, aujourdhui: new Date\(\)\.toISOString\(\)\.slice\(0, 10\), reglagesMarges \}\)/);
  assert.ok(!/computeChantierFinance\(/.test(ops), "plus aucun appel parallèle dans la page");
  const don = sansCommentaires(lire("src/Renovation/financeOperationsDonnees.js"));
  assert.ok(!/avoirs_fournisseurs_imputations|facture_couts_chantiers/.test(don), "avoirs : traitement inchangé (non lus, comme avant)");
});
await test("11. journal des MAJ : entrée du lot 4, interrupteur et libellé TTC mentionnés", async () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Passerelles Invest ↔ Rénovation : budget Invest, devis et coût réel d'un bien transmis \(désactivé par défaut\)"/);
  assert.match(j, /interrupteur « Passerelles Invest »/);
  assert.match(j, /« Travaux estimés TTC \(€\) »/);
  // Le champ « Travaux estimés TTC (€) » a quitté le formulaire « Modifier le
  // bien » le 15/12/2026 : le budget Invest vient du Simulateur, qui écrit prix_travaux.
  assert.match(lire("src/Invest/Simulateur.jsx"), /prix_travaux: parseFloat\(budgetTravaux\) \|\| 0/);
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-passerelles-lot4\.mjs/);
});

// ─── 12. Aucun fichier financier modifié (demande de fusion du lot 4) ───────
const base = (process.argv.find((a) => a.startsWith("--base=")) || "").slice(7);
const FICHIERS_FINANCIERS = [
  "src/chantierFinance.mjs", "src/Renovation/operationExportModele.mjs", "src/Renovation/facturationOperation.mjs",
  "src/Renovation/facturationClient.mjs", "src/Renovation/chiffragePricing.mjs", "src/Renovation/PageChantiers.jsx",
  "src/Renovation/diagrammeFinancier.mjs", "api/_partage/donneesFinanceChantiers.js", "src/Renovation/FacturationOperation.jsx",
];
if (base) {
  await test(`12. aucun fichier de calcul financier modifié par rapport à ${base}`, () => {
    const modifies = execFileSync("git", ["diff", "--name-only", base, "HEAD"], { cwd: racine, encoding: "utf8" }).split("\n").filter(Boolean);
    assert.deepEqual(modifies.filter((f) => FICHIERS_FINANCIERS.includes(f)), []);
  });
}

console.log(`\nverif-passerelles-lot4 : ${n} contrôles OK (exemples issus des tests, données fictives)`);
