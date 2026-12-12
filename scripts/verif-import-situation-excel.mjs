// ─────────────────────────────────────────────────────────────────────────────
// verif-import-situation-excel — reprise des situations du classeur de
// l'intervenante, tâche 5a (docs/projets/tableau-avancement-situations.md).
//
//   1. Module pur importSituationExcel.mjs (ni Supabase, ni horloge, ni hasard) + façade.
//   2. Lecture d'une feuille : date, blocs, sous-totaux, TOTAL, litiges, mentions.
//   3. Rapprochement : affaire + montant, LOT n, arrondi, somme des devis,
//      affaire seule (montant différent signalé), montant unique, chantier,
//      ligne manuelle.
//   4. Valeurs reprises telles quelles ; case vide = inconnue (jamais 0).
//   5. Sous-totaux / TOTAL recalculés ; erreurs de formules et écarts signalés.
//   6. Bases « base intervenante », chaînage, contrôle de la colonne D.
//   7. Charge et SQL : simulation annulée par exception, mode appliquer.
//   8. Script d'import : simulation par défaut ; branché dans un workflow.
//
// Toutes les données ci-dessous sont fictives (exemple issu des tests,
// données fictives) : aucun chantier, devis ni montant réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  construireSituationImport, lireFeuilleSituation, basesIntervenante, chainerSituations, chargeImport, sqlImport,
  encoderCase, valeurCase, sourceCaseClasseur, lignesReferencees, caseDepuisExceljs, dateDepuisNomFeuille,
  REGLE_RAPPROCHEMENT, NATURE, BLOC, CODE_CASE, CODE_ANOMALIE, MOTIF_VIDE, VALIDE_PAR_IMPORT,
} from "../src/Renovation/importSituationExcel.mjs";
import { ETAT_VALEUR } from "../src/Renovation/situationAvancement.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }
const proche = (a, b, msg) => assert.ok(a != null && Math.abs(a - b) < 1e-9, `${msg} : attendu ${b}, obtenu ${a}`);
let compteur = 0;
const genererId = (t) => `00000000-0000-5000-8000-${String(++compteur).padStart(12, "0")}#${t.length}`.slice(0, 36);

// ─── Données fictives ───────────────────────────────────────────────────────
const f = (valeur, formule) => ({ valeur, formule });
const ligneVide = () => [];
// Ligne A..R ; indices : A=0 … R=17.
const L = (o) => { const r = []; Object.entries(o).forEach(([col, v]) => { r[col.charCodeAt(0) - 65] = v; }); return r; };
const FEUILLE = "AVANCEMENT CHANTIER 301199";
const lignes = [
  L({ A: "DEVIS", B: "NOM DU CHANTIER", C: "MONTANT", D: "AVANCEMENT \nREEL au 31/10/99\n", E: "AVANCEMENT \nREEL au 30/11/99\n" }),
  ligneVide(),
  // Bloc 1 (ligne 3-5) : affaire #10, deux devis au même montant départagés par LOT, une ligne héritée.
  L({ A: "#10", B: "OPERATION TEST - LOT 1", C: 1000, D: 0.1, E: 0.5, F: f(500, "=+C3*E3"), H: f(0.4, "=+E3-D3"), I: f(400, "=+C3*H3"), K: 10, L: 20, O: 0.2, P: f(0.3, "=+E3-O3"), Q: f(300, "=+C3*P3"), R: 0.3 }),
  L({ B: "OPERATION TEST - LOT 2", C: 1000, D: 0.2, E: 0.6, F: f(600, "=+C4*E4"), H: f(0.4, "=+E4-D4"), I: f(240, "=+F4*H4"), K: "Pas de détail", O: 0.2, P: f(0.4, "=+E4-O4"), Q: f(400, "=+C4*P4"), R: 0.3 }),
  L({ B: "OPERATION TEST - LOT 3", C: 2000.4, D: 0.5, E: 0.5, F: f(1000.2, "=+C5*E5"), H: f(0, "=+E5-D5"), I: f(0, "=+C5*H5"), O: 0.5, P: f(0, "=+E5-O5"), Q: f(0, "=+C5*P5") }),
  // Sous-total : I oublie la ligne 5, F faux (valeur saisie).
  L({ C: f(4000.4, "=SUM(C3:C5)"), F: f(2000, "=SUM(F3:F5)"), I: f(640, "=SUM(I3:I4)"), K: f(10, "=+K3"), R: 0.3 }),
  ligneVide(),
  // Ligne 8 : sans affaire, montant unique.
  L({ B: "SANS AFFAIRE", C: 3333.33, E: 0.1, Q: 333.33 }),
  ligneVide(),
  // Ligne 10 : affaire #20, somme principal + avenant.
  L({ A: "#20", B: "DEUX DEVIS SUR UNE LIGNE", C: 1500, E: 0.2, Q: 300 }),
  ligneVide(),
  // Ligne 12 : affaire #30 seule, montant différent.
  L({ A: "#30", B: "MONTANT DIFFERENT", C: 9999, Q: 0 }),
  ligneVide(),
  // Ligne 14 : chantier sans devis, même nom ; ligne 15 : inconnue → manuelle.
  L({ B: "Chantier Sans Devis", C: 100, Q: 10 }),
  ligneVide(),
  L({ A: "#99", B: "INCONNU AU BATAILLON", C: 777, E: 1.5, Q: 7 }),
  ligneVide(),
  // TOTAL : oublie la ligne 16 ; « TOTAL A PROVISIONNER » juste.
  L({ B: "TOTAL", C: f(9933.73, "=+C6+C8+C10+C12+C14"), P: "TOTAL A PROVISIONNER", Q: f(1050.33, "=SUM(Q2:Q17)") }),
  ligneVide(),
  L({ H: "Taux MO", I: 65 }),
  L({ A: "#40", B: "LITIGE TEST", C: 5000, D: 1 }),
  L({ B: "Tribunal" }),
];
const devis = [
  { progbat_quote_id: 1, code: "D-001", progbat_business_id: 10, montant_ht: 1000, statut: 1, nature: "principal", objet: "LOT 1 - test" },
  { progbat_quote_id: 2, code: "D-002", progbat_business_id: 10, montant_ht: 1000, statut: 1, nature: "principal", objet: "LOT 2 - test" },
  { progbat_quote_id: 3, code: "D-003", progbat_business_id: 10, montant_ht: 2000, statut: 1, nature: "principal", objet: "LOT 3 - test" },
  { progbat_quote_id: 4, code: "D-004", progbat_business_id: 10, montant_ht: 2000.4, statut: 0, nature: "avenant", objet: "non signé" },
  { progbat_quote_id: 5, code: "D-005", progbat_business_id: 50, montant_ht: 3333.33, statut: 1, nature: "principal", objet: "x" },
  { progbat_quote_id: 6, code: "D-006", progbat_business_id: 20, montant_ht: 1200, statut: 1, nature: "principal", objet: "x" },
  { progbat_quote_id: 7, code: "D-007", progbat_business_id: 20, montant_ht: 300, statut: 1, nature: "avenant", objet: "x" },
  { progbat_quote_id: 8, code: "D-008", progbat_business_id: 30, montant_ht: 1234, statut: 1, nature: "principal", objet: "x" },
  { progbat_quote_id: 9, code: "D-009", progbat_business_id: 40, montant_ht: 5000, statut: 1, nature: "principal", objet: "x" },
];
const chantiers = [
  { id: "ch-lot1", nom: "TEST APPT 1", operation_id: "op-test" },
  { id: "ch-lot2", nom: "TEST APPT 2", operation_id: "op-test" },
  { id: "ch-lot3", nom: "TEST APPT 3", operation_id: "op-test" },
  { id: "ch-sans", nom: "CHANTIER SANS DEVIS", operation_id: null },
];
const operations = [{ id: "op-test", nom: "Opération test" }];
const rattachements = [
  { devis: devis[0], chantierId: "ch-lot1" }, { devis: devis[1], chantierId: "ch-lot2" }, { devis: devis[2], chantierId: "ch-lot3" },
];
const imp = construireSituationImport({ lignes, feuille: FEUILLE, classeur: "fictif.xlsx", devis, rattachements, chantiers, operations, genererId });
const parLigne = (x) => imp.lignes.find((l) => l.ligneExcel === x && [NATURE.DEVIS, NATURE.CHANTIER, NATURE.MANUELLE].includes(l.nature));
const anomalie = (code, cas) => imp.anomalies.find((a) => a.code === code && (!cas || a.case === cas));

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur + façade", () => {
  const src = sansCommentaires(lire("src/Renovation/importSituationExcel.mjs"));
  for (const interdit of [/supabase/i, /Date\.now|new Date\(\s*\)/, /Math\.random/, /randomUUID/, /from ["']node:/, /process\./, /fetch\(/]) {
    assert.ok(!interdit.test(src), `interdit dans le module : ${interdit}`);
  }
  assert.match(lire("src/Renovation/importSituationExcel.js"), /export \* from "\.\/importSituationExcel\.mjs"/);
});

// ─── 2. Lecture ─────────────────────────────────────────────────────────────
test("2. lecture de la feuille", () => {
  assert.equal(dateDepuisNomFeuille(FEUILLE), "2099-11-30");
  assert.equal(imp.dateSituation, "2099-11-30");
  assert.equal(imp.datePrecedente, "2099-10-31");
  const lec = lireFeuilleSituation(lignes, { feuille: FEUILLE });
  assert.equal(lec.blocs.length, 6);
  assert.equal(lec.blocs[0].lignes.length, 3);
  assert.equal(lec.blocs[0].sousTotal.ligne, 6);
  assert.equal(lec.blocs[0].lignes[1].affaire, "10", "affaire reprise de la ligne au-dessus");
  assert.equal(lec.blocs[0].lignes[1].affaireEcrite, false);
  assert.equal(lec.total.ligne, 18);
  assert.equal(lec.litiges.length, 1);
  assert.deepEqual(lec.litiges[0].mentions, ["Tribunal"]);
  assert.ok(anomalie(CODE_ANOMALIE.HORS_TABLEAU), "calculs annexes sous le TOTAL signalés");
  assert.throws(() => lireFeuilleSituation([[], []], { feuille: FEUILLE }), /TOTAL introuvable/);
});

// ─── 3. Rapprochement ───────────────────────────────────────────────────────
test("3. rapprochement des lignes", () => {
  const r = (x) => parLigne(x).rapprochement.regle;
  assert.equal(parLigne(3).cle, "devis:1"); assert.equal(r(3), REGLE_RAPPROCHEMENT.AFFAIRE_MONTANT_LOT);
  assert.equal(parLigne(4).cle, "devis:2"); assert.equal(r(4), REGLE_RAPPROCHEMENT.AFFAIRE_MONTANT, "LOT 1 déjà pris : un seul devis libre");
  assert.equal(parLigne(5).cle, "devis:3"); assert.equal(r(5), REGLE_RAPPROCHEMENT.AFFAIRE_MONTANT_ARRONDI, "devis non signé ignoré, arrondi à l'euro");
  assert.equal(parLigne(3).chantierId, "ch-lot1"); assert.equal(parLigne(3).groupeNom, "Opération test");
  assert.equal(parLigne(8).cle, "devis:5"); assert.equal(r(8), REGLE_RAPPROCHEMENT.MONTANT_UNIQUE);
  assert.equal(parLigne(10).cle, "devis:6"); assert.equal(r(10), REGLE_RAPPROCHEMENT.AFFAIRE_SOMME);
  assert.deepEqual(parLigne(10).rapprochement.devisInclus, ["D-007"]);
  assert.equal(parLigne(12).cle, "devis:8"); assert.equal(r(12), REGLE_RAPPROCHEMENT.AFFAIRE_SEULE);
  assert.ok(anomalie(CODE_ANOMALIE.MONTANT_DIFFERENT, "C12"), "montant différent signalé");
  assert.equal(parLigne(14).cle, "chantier:ch-sans"); assert.equal(parLigne(14).nature, NATURE.CHANTIER);
  const m = parLigne(16);
  assert.equal(m.nature, NATURE.MANUELLE); assert.match(m.cle, /^manuelle:/); assert.equal(r(16), REGLE_RAPPROCHEMENT.MANUELLE);
  const lit = imp.lignes.find((l) => l.bloc === BLOC.LITIGES && l.nature === NATURE.DEVIS);
  assert.equal(lit.cle, "devis:9"); assert.match(lit.cellules.B.source, /Tribunal/);
  const cles = imp.lignes.filter((l) => l.nature === NATURE.DEVIS).map((l) => l.cle);
  assert.equal(new Set(cles).size, cles.length, "un devis sert au plus une fois");
});

// ─── 4. Valeurs telles quelles ──────────────────────────────────────────────
test("4. valeurs reprises telles quelles, vide = inconnue", () => {
  const c = parLigne(3).cellules;
  proche(c.E.valeur, 0.5, "E3"); proche(c.Q.valeur, 300, "Q3");
  assert.equal(c.F.source, sourceCaseClasseur(FEUILLE, "F", 3, "=+C3*E3"));
  assert.match(c.F.source, /Classeur de l'intervenante, feuille « AVANCEMENT CHANTIER 301199 », case F3 \(formule =\+C3\*E3\)/);
  assert.equal(c.M.etat, ETAT_VALEUR.INCONNUE); assert.equal(c.M.valeur, null, "jamais un 0"); assert.equal(c.M.motif, MOTIF_VIDE);
  assert.equal(c.A.valeur, "#10");
  assert.equal(parLigne(4).cellules.A.etat, ETAT_VALEUR.INCONNUE, "A vide reste inconnue");
  assert.equal(parLigne(4).cellules.K.etat, ETAT_VALEUR.NON_APPLICABLE, "« Pas de détail »");
  proche(parLigne(4).cellules.I.valeur, 240, "I4 = valeur du classeur, même si sa formule est fausse");
  const t = valeurCase({ valeur: "Sous-traitance" }, "K", { feuille: FEUILLE, ligne: 9 });
  assert.equal(t.etat, ETAT_VALEUR.INCONNUE); assert.equal(t.code, CODE_CASE.TEXTE); assert.equal(t.motif, "Sous-traitance");
  const e = valeurCase({ valeur: "#DIV/0!" }, "N", { feuille: FEUILLE, ligne: 9 });
  assert.equal(e.code, CODE_CASE.ERREUR); assert.equal(e.valeur, null);
  assert.ok(anomalie(CODE_ANOMALIE.VALEUR_ABERRANTE, "E16"), "avancement 150 % signalé");
  assert.deepEqual(caseDepuisExceljs({ formula: "C3*E3", result: 12 }, "C3*E3"), { valeur: 12, formule: "=C3*E3" });
  assert.deepEqual(caseDepuisExceljs({ error: "#DIV/0!" }), { valeur: "#DIV/0!", formule: null });
  assert.deepEqual(caseDepuisExceljs({ richText: [{ text: "a" }, { text: "b" }] }), { valeur: "ab", formule: null });
});

// ─── 5. Sous-totaux, TOTAL, formules ────────────────────────────────────────
test("5. sous-totaux et TOTAL recalculés, erreurs du classeur signalées", () => {
  assert.deepEqual(lignesReferencees("=SUM(C3:C5)").map((r) => r.ligne), [3, 4, 5]);
  assert.deepEqual(lignesReferencees("=+C6+C8").map((r) => r.ligne), [6, 8]);
  assert.equal(lignesReferencees("=MAX(C3:C5)"), null);
  const st = imp.lignes.find((l) => l.nature === NATURE.SOUS_TOTAL);
  proche(st.cellules.C.valeur, 4000.4, "sous-total C");
  proche(st.cellules.F.valeur, 2100.2, "sous-total F recalculé");
  assert.ok(anomalie(CODE_ANOMALIE.ECART_SOUS_TOTAL, "F6"), "écart F6 signalé");
  assert.match(st.cellules.F.source, /ÉCART avec le classeur/);
  assert.ok(anomalie(CODE_ANOMALIE.FORMULE_SOUS_TOTAL, "I6"), "I6 oublie la ligne 5");
  assert.ok(!anomalie(CODE_ANOMALIE.FORMULE_SOUS_TOTAL, "K6"), "K6 = +K3 couvre toutes les cases chiffrées");
  assert.ok(anomalie(CODE_ANOMALIE.FORMULE_LIGNE, "I4"), "I4 = F × H signalé");
  assert.ok(anomalie(CODE_ANOMALIE.VALEUR_NON_REPRISE, "R6"));
  const tot = imp.lignes.find((l) => l.nature === NATURE.TOTAL && l.bloc === BLOC.EN_COURS);
  proche(tot.cellules.C.valeur, 4000.4 + 3333.33 + 1500 + 9999 + 100 + 777, "TOTAL C recalculé");
  assert.ok(anomalie(CODE_ANOMALIE.FORMULE_TOTAL, "C18"), "TOTAL oublie la ligne 16");
  assert.match(anomalie(CODE_ANOMALIE.FORMULE_TOTAL, "C18").message, /oublie la ligne 16/);
  proche(imp.totaux.aProvisionner.simule, 300 + 400 + 0 + 333.33 + 300 + 0 + 10 + 7, "total à provisionner");
  proche(imp.totaux.aProvisionner.classeur, 1050.33, "Q du classeur lu sur « TOTAL A PROVISIONNER »");
  assert.equal(imp.situation.statut, "validee");
  assert.equal(imp.situation.valide_par, VALIDE_PAR_IMPORT);
  assert.equal(imp.situation.total_a_provisionner_etat, ETAT_VALEUR.CONNUE);
  const litTot = imp.lignes.find((l) => l.nature === NATURE.TOTAL && l.bloc === BLOC.LITIGES);
  proche(litTot.cellules.C.valeur, 5000, "total litiges, hors total à provisionner");
});

// ─── 6. Bases et chaînage ───────────────────────────────────────────────────
test("6. bases « base intervenante » et chaînage", () => {
  const { bases } = basesIntervenante(imp, { affaires: [10] });
  assert.equal(bases.length, 3);
  assert.deepEqual(bases.map((b) => b.cle_ligne), ["devis:1", "devis:2", "devis:3"]);
  assert.equal(bases[0].libelle, "base intervenante 30/11/99");
  assert.equal(bases[0].date_base, "2099-11-30");
  proche(bases[0].avancement, 0.5, "avancement"); proche(bases[0].pct_facture, 0.2, "% facturé"); proche(bases[0].pct_acompte, 0.3, "% acompte");
  // Situation précédente fictive au 31/10/99 : E de LOT 1 = 0,1 (cohérent), LOT 2 = 0,25 (incohérent avec D4 = 0,2).
  const prec = lignes.map((r) => [...r]);
  prec[0] = L({ B: "x", D: "au 30/09/99", E: "au 31/10/99" });
  prec[2][4] = 0.1; prec[3][4] = 0.25;
  const imp2 = construireSituationImport({ lignes: prec, feuille: "AVANCEMENT CHANTIER 311099", devis, rattachements, chantiers, operations, genererId });
  const ch = chainerSituations([imp, imp2]);
  assert.deepEqual(ch.situations.map((s) => s.dateSituation), ["2099-10-31", "2099-11-30"]);
  assert.equal(ch.situations[1].precedente, "2099-10-31");
  assert.equal(ch.anomalies.length, 1, "seul LOT 2 est incohérent");
  assert.match(ch.anomalies[0].message, /D4/);
});

// ─── 7. Charge et SQL ───────────────────────────────────────────────────────
test("7. charge compacte et SQL (simulation annulée)", () => {
  assert.equal(encoderCase({ valeur: null, etat: "inconnue", code: CODE_CASE.VIDE, motif: MOTIF_VIDE, source: sourceCaseClasseur("F", "C", 3, null) }, "C", "F", 3), null);
  assert.equal(encoderCase({ valeur: 17461.392000000001, etat: "connue", source: sourceCaseClasseur("F", "F", 3, null) }, "F", "F", 3), 17461.392);
  assert.deepEqual(encoderCase({ valeur: 5, etat: "connue", formule: "=+C3*E3", source: sourceCaseClasseur("F", "F", 3, "=+C3*E3") }, "F", "F", 3), [5, "=+C3*E3"]);
  const { bases } = basesIntervenante(imp, { affaires: [10] });
  const charge = chargeImport({ situations: [{ ...imp, precedente: null }], bases }, { genererId });
  assert.equal(charge.situations.length, 1);
  assert.equal(charge.situations[0].lignes.length, imp.lignes.length);
  assert.ok(charge.situations[0].lignes.every((l) => l.v.length === 18), "18 cases par ligne");
  assert.equal(charge.manuelles.length, 1);
  assert.equal(charge.bases.length, 3);
  const sim = sqlImport(charge);
  assert.match(sim, /do \$simulation\$/);
  assert.match(sim, /raise exception 'SIMULATION ANNULEE/);
  assert.ok(!/\bcommit\b/i.test(sim), "aucun commit en simulation");
  assert.match(sim, /situations_avancement_valeurs/);
  const app = sqlImport(charge, { mode: "appliquer" });
  assert.match(app, /^begin;$/m); assert.match(app, /^commit;$/m);
  assert.ok(!/raise exception/.test(app));
  assert.throws(() => sqlImport(charge, { mode: "autre" }), /mode inconnu/);
  // La source par défaut recomposée par le SQL suit le texte de sourceCaseClasseur().
  assert.match(sim, /'Classeur de l''intervenante, feuille « ' \|\| \(s->>'feuille'\) \|\| ' », case '/);
  assert.equal(sourceCaseClasseur("X", "C", 3, null), "Classeur de l'intervenante, feuille « X », case C3.");
});

// ─── 8. Script et workflow ──────────────────────────────────────────────────
test("8. script d'import (simulation par défaut) et workflow", () => {
  const s = lire("scripts/import-situations-intervenante.mjs");
  assert.match(s, /args\.includes\("--appliquer"\) \? "appliquer" : "simulation"/, "simulation par défaut");
  assert.ok(!/supabase-js|createClient|DATABASE_URL/.test(sansCommentaires(s)), "le script ne se connecte à aucune base");
  const wf = ".github/workflows/verify-import-situation-excel.yml";
  assert.ok(existsSync(join(racine, wf)), wf);
  assert.match(lire(wf), /node scripts\/verif-import-situation-excel\.mjs/);
});

console.log(`\n${n} vérifications passées.`);
