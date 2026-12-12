// ─────────────────────────────────────────────────────────────────────────────
// verif-situation-avancement-donnees — tableau d'avancement des situations,
// tâche 1b (docs/projets/tableau-avancement-situations.md).
//
//   1. Module pur situationAvancementDonnees.mjs (ni Supabase, ni horloge) + façade.
//   2. Dates de situation : le 15 et le dernier jour du mois, la plus récente échue.
//   3. Rattachement devis → chantier : factures, chantier ProGBat, affaire,
//      même chantier ProGBat, affinage « LOT n » sans ambiguïté ; les cas
//      ambigus restent non rattachés.
//   4. Préparation du calcul : chantiers du tableau (règle estChantierActif),
//      devis hors tableau et non rattachés listés, base intervenante (affaire
//      61), devis signés après la date écartés ; bout en bout avec
//      calculerSituationAvancement (A = « #affaire », « base intervenante à
//      reprendre », « pas de situation précédente validée »).
//   5. Écran et lectures : onglet branché, lectures seules, policy de lecture
//      bureau sur progbat_devis (lecture seule), entrée du journal des MAJ.
//   6. Branché dans un workflow GitHub.
//
// Toutes les données ci-dessous sont fictives (exemple issu des tests,
// données fictives) : aucun chantier, devis ni montant réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  datesSituation, dateSituationParDefaut, estDateSituation, texteDevis, numeroLotDevis, numeroLogementChantier,
  rattacherDevis, preparerSituation, REGLE_RATTACHEMENT, estDevisSigne,
} from "../src/Renovation/situationAvancementDonnees.mjs";
import { calculerSituationAvancement, cleLigneDevis, MOTIF_BASE_A_REPRENDRE, CODE_MOTIF } from "../src/Renovation/situationAvancement.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur + façade", () => {
  const src = sansCommentaires(lire("src/Renovation/situationAvancementDonnees.mjs"));
  assert.ok(!/supabase/i.test(src), "aucun accès Supabase");
  assert.ok(!/new Date\(\s*\)|Date\.now\(/.test(src), "aucune horloge");
  assert.match(lire("src/Renovation/situationAvancementDonnees.js"), /export \* from "\.\/situationAvancementDonnees\.mjs"/);
});

// ─── 2. Dates ───────────────────────────────────────────────────────────────
test("2. dates de situation : 15 et fin de mois, la plus récente échue par défaut", () => {
  assert.deepEqual(datesSituation("2026-12-12", 4), ["2026-11-30", "2026-11-15", "2026-10-31", "2026-10-15"]);
  assert.equal(dateSituationParDefaut("2026-12-12"), "2026-11-30");
  assert.equal(dateSituationParDefaut("2026-12-15"), "2026-12-15");
  assert.equal(dateSituationParDefaut("2026-12-31"), "2026-12-31");
  assert.ok(datesSituation("2028-03-01", 3).includes("2028-02-29"), "année bissextile");
  assert.ok(estDateSituation("2026-02-28") && estDateSituation("2026-11-15") && !estDateSituation("2026-11-14"));
  assert.deepEqual(datesSituation("pas une date"), []);
});

// ─── 3. Rattachement ────────────────────────────────────────────────────────
test("3a. textes ProGBat : HTML retiré, numéros de lot et de logement", () => {
  assert.equal(texteDevis("<p>AVENANT /&nbsp;</p><p>Extension&nbsp;</p>"), "AVENANT / Extension");
  assert.equal(numeroLotDevis("LOT 3 - Rénovation maison test 7 lots"), 3);
  assert.equal(numeroLotDevis("Rénovation lot 102 studio"), 102);
  assert.equal(numeroLotDevis("Lot 1 et lot 2"), null, "deux lots : ambigu");
  assert.equal(numeroLotDevis("Studio 1"), null);
  assert.equal(numeroLogementChantier("MAISON TEST APPT 3"), 3);
  assert.equal(numeroLogementChantier("IMMEUBLE TEST APPT 001 (T2)"), 1);
  assert.equal(numeroLogementChantier("MAISON TEST"), null);
});

const ch = (id, nom, operation_id, extra = {}) => ({ id, nom, operation_id, statut: "en_cours", ...extra });
const chantiers = [
  ch("mt", "MAISON TEST", "op1"),
  ch("mt1", "MAISON TEST APPT 1", "op1"),
  ch("mt2", "MAISON TEST APPT 2", "op1"),
  ch("mt2b", "MAISON TEST APPT 2 BIS", "op1"),
  ch("lg", "LOGEMENT GAMMA", "op2", { progbat_yard_id: 500 }),
  ch("ld", "LOGEMENT DELTA", "op2", { progbat_business_id: 77 }),
  ch("fini", "CHANTIER FINI", "op3", { statut: "termine" }),
  ch("etude", "CHANTIER À L'ÉTUDE", "op3", { statut: "a_l_etude", progbat_yard_id: 900 }),
  ch("arch", "CHANTIER ARCHIVÉ", "op3", { archive_le: "2026-01-01T00:00:00Z", progbat_yard_id: 950 }),
  ch("x", "AUTRE X", "op4"), ch("y", "AUTRE Y", "op4"),
];
const dv = (id, extra = {}) => ({ progbat_quote_id: id, code: `D-${id}`, statut: 1, present_dans_progbat: true, montant_ht: "1000", nature: "principal", nature_motif: "Principal : test.", statut_le: "2026-06-01", ...extra });
const devis = [
  dv(1, { objet: "LOT 1 - Maison test", progbat_business_id: 61, progbat_yard_id: 64 }),
  dv(2, { objet: "LOT 2 - Maison test", progbat_business_id: 61, progbat_yard_id: 64 }), // deux chantiers « 2 » : reste sur MAISON TEST
  dv(3, { objet: "Volets maison test" }),
  dv(4, { objet: "Gamma", progbat_yard_id: 500 }),
  dv(5, { objet: "Delta", progbat_business_id: 77, progbat_yard_id: 700 }),
  dv(6, { objet: "Delta complément", progbat_yard_id: 700, nature: "avenant", nature_motif: "Avenant : test." }),
  dv(7, { objet: "Sans lien" }),
  dv(8, { objet: "Partagé" }),
  dv(9, { objet: "Fini" }),
  dv(10, { objet: "Étude", progbat_yard_id: 900 }),
  dv(11, { objet: "Refusé", statut: 2 }),
  dv(12, { objet: "Disparu", present_dans_progbat: false }),
  dv(13, { objet: "Signé après", statut_le: "2026-12-05" }),
  dv(14, { objet: "Archivé", progbat_yard_id: 950 }),
];
const factures = [
  { chantier_id: "mt", progbat_quote_id: 1 }, { chantier_id: "mt", progbat_quote_id: 1 },
  { chantier_id: "mt", progbat_quote_id: 2 }, { chantier_id: "mt", progbat_quote_id: 3 },
  { chantier_id: "x", progbat_quote_id: 8 }, { chantier_id: "y", progbat_quote_id: 8 },
  { chantier_id: "fini", progbat_quote_id: 9 }, { chantier_id: "mt", progbat_quote_id: 13 },
];
const r = rattacherDevis({ devis, chantiers, factures });
const de = (id) => r.find((x) => String(x.devis.progbat_quote_id) === String(id));

test("3b. seuls les devis acceptés encore présents dans ProGBat", () => {
  assert.ok(!estDevisSigne(devis.find((d) => d.progbat_quote_id === 11)));
  assert.ok(!estDevisSigne(devis.find((d) => d.progbat_quote_id === 12)));
  assert.equal(de(11), undefined); assert.equal(de(12), undefined);
});

test("3c. règle 1 factures + affinage « LOT n » sans ambiguïté", () => {
  assert.equal(de(1).chantierId, "mt1");
  assert.equal(de(1).regle, REGLE_RATTACHEMENT.LOT);
  assert.match(de(1).motif, /LOT 1/);
  assert.equal(de(2).chantierId, "mt", "LOT 2 : deux chantiers portent le n°2 → reste sur le chantier des factures");
  assert.match(de(2).motif, /plusieurs/);
  assert.equal(de(3).chantierId, "mt"); assert.equal(de(3).regle, REGLE_RATTACHEMENT.FACTURES);
});

test("3d. règles 2, 3, 4 : chantier ProGBat, affaire, même chantier ProGBat", () => {
  assert.equal(de(4).chantierId, "lg"); assert.equal(de(4).regle, REGLE_RATTACHEMENT.CHANTIER_PROGBAT);
  assert.equal(de(5).chantierId, "ld"); assert.equal(de(5).regle, REGLE_RATTACHEMENT.AFFAIRE_PROGBAT);
  assert.equal(de(6).chantierId, "ld"); assert.equal(de(6).regle, REGLE_RATTACHEMENT.MEME_CHANTIER_PROGBAT);
});

test("3e. ambigu ou sans lien : non rattaché, avec le motif", () => {
  assert.equal(de(7).chantierId, null); assert.match(de(7).motif, /Non rattaché/);
  assert.equal(de(8).chantierId, null); assert.equal(de(8).ambigu, true); assert.match(de(8).motif, /plusieurs chantiers/);
  assert.equal(de(14).chantierId, null, "un chantier archivé ne reçoit pas de devis par son chantier ProGBat");
});

// ─── 4. Préparation + calcul ────────────────────────────────────────────────
const operations = [{ id: "op1", nom: "OPÉRATION MAISON" }, { id: "op2", nom: "OPÉRATION LOGEMENTS" }, { id: "op3", nom: "AUTRES" }, { id: "op4", nom: "OP4" }];
const p = preparerSituation({ devis, chantiers, operations, factures, dateSituation: "2026-11-30" });

test("4a. chantiers du tableau : règle estChantierActif (ni terminé, ni à l'étude, ni archivé)", () => {
  const ids = p.chantiers.map((c) => c.id);
  assert.ok(ids.includes("mt") && ids.includes("lg") && ids.includes("x"));
  assert.ok(!ids.includes("fini") && !ids.includes("etude") && !ids.includes("arch"));
});

test("4b. devis hors tableau et non rattachés listés, jamais omis ; signés après la date écartés", () => {
  const hors = Object.fromEntries(p.horsTableau.map((d) => [d.id, d.raison]));
  assert.match(hors["9"], /terminé/);
  assert.match(hors["10"], /à l'étude/);
  assert.deepEqual(p.nonRattaches.map((d) => d.id).sort(), ["14", "7", "8"].sort());
  assert.ok(![...p.devis, ...p.nonRattaches, ...p.horsTableau].some((d) => String(d.id) === "13"), "devis signé après le 30/11 : absent à cette date");
  const pDec = preparerSituation({ devis, chantiers, operations, factures, dateSituation: "2026-12-15" });
  assert.ok(pDec.devis.some((d) => d.id === "13"), "présent au 15/12");
});

test("4c. base intervenante : chantiers des devis de l'affaire 61", () => {
  assert.deepEqual(p.baseRequise.sort(), ["mt", "mt1"].sort());
});

test("4d. bout en bout : A = « #affaire », base à reprendre, pas de situation précédente", () => {
  const s = calculerSituationAvancement({ dateSituation: "2026-11-30", operations: p.operations, chantiers: p.chantiers, devis: p.devis,
    financeParChantier: {}, journalParChantier: {}, facturesProgbat: [], situationPrecedente: null, basesRecalees: [], baseRequise: p.baseRequise });
  const lignes = s.groupes.flatMap((g) => g.lignes);
  const l1 = lignes.find((l) => l.cle === cleLigneDevis("1"));
  assert.equal(l1.chantierId, "mt1");
  assert.equal(l1.cellules.A.valeur, "#61");
  assert.match(l1.cellules.A.source, /devis D-1 \(principal\)/);
  assert.equal(l1.cellules.E.motif, MOTIF_BASE_A_REPRENDRE);
  assert.equal(l1.cellules.D.code, CODE_MOTIF.PAS_DE_SITUATION_PRECEDENTE);
  const l6 = lignes.find((l) => l.cle === cleLigneDevis("6"));
  assert.equal(l6.avenant, true);
  assert.equal(l6.cellules.A.valeur, "D-6", "sans affaire : code du devis");
  const sansDevis = lignes.find((l) => l.chantierId === "mt2");
  assert.equal(sansDevis.cellules.C.motif, "pas de devis lié");
});

// ─── 5. Écran, lectures, droits, journal ────────────────────────────────────
test("5a. onglet « Avancement de chantier » branché, ancien onglet retiré (tâche 6b)", () => {
  const ef = lire("src/Renovation/EtatsFinanciers.jsx");
  assert.match(ef, /import TableauAvancementSituation from "\.\/TableauAvancementSituation\.jsx"/);
  assert.match(ef, /\{ id: "avancement_situation", label: "Avancement de chantier"/);
  assert.ok(!/id: "avancement_chantier"/.test(ef), "ancien onglet saisi à la main retiré");
  assert.match(ef, /<TableauAvancementSituation T=\{T\} acc=\{acc\} \/>/);
  assert.ok(!/<AvancementChantierTab/.test(ef));
  assert.match(ef, /conservé en base \(ancien tableau saisi à la main\)/);
});

test("5b. écran : aucun calcul propre, aucune situation précédente inventée, lectures seules", () => {
  const ecran = sansCommentaires(lire("src/Renovation/TableauAvancementSituation.jsx"));
  assert.match(ecran, /calculerSituationAvancement\(/);
  assert.match(ecran, /preparerSituation\(/);
  // Tâche 3b : colonne D lue dans la dernière version validée (validationSituation.mjs), jamais inventée.
  assert.match(ecran, /situationPrecedente, basesRecalees: bases\.basesRecalees, baseRequise: bases\.baseRequise/);
  assert.match(ecran, /situationPrecedentePourCalcul\(/);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(ecran));
  const lecture = sansCommentaires(lire("src/Renovation/situationAvancementLecture.js"));
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(lecture), "lectures seules");
  assert.match(lecture, /chargerDonneesFinanceOperations\(/, "finance : le chargement existant");
  assert.match(lecture, /"progbat_devis"/);
});

test("5c. policy de lecture bureau sur progbat_devis : lecture seule, rien d'autre", () => {
  const nom = readdirSync(join(racine, "supabase/migrations")).find((f) => /_progbat_devis_lecture_bureau\.sql$/.test(f));
  assert.ok(nom, "migration versionnée");
  const sql = lire(`supabase/migrations/${nom}`).replace(/--[^\n]*/g, "").toLowerCase();
  assert.match(sql, /create policy "devis progbat lecture bureau" on public\.progbat_devis\s+as permissive for select to authenticated\s+using \(\(select not public\.est_ouvrier\(\)\)\)/);
  assert.equal((sql.match(/create policy/g) || []).length, 1, "une seule policy");
  assert.ok(!/\b(insert|update|delete|drop|alter|grant|revoke|security definer|truncate)\b/.test(sql), "rien d'autre");
});

test("5d. entrée du journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "États financiers : le tableau d'avancement des chantiers se remplit tout seul/);
});

// ─── 6. Workflow ────────────────────────────────────────────────────────────
test("6. branché dans un workflow GitHub", () => {
  const wf = ".github/workflows/verify-situation-avancement.yml";
  assert.ok(existsSync(join(racine, wf)), wf);
  assert.match(lire(wf), /node scripts\/verif-situation-avancement-donnees\.mjs/);
});

console.log(`\n${n} vérifications passées.`);
