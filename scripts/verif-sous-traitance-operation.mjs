// ─────────────────────────────────────────────────────────────────────────────
// verif-sous-traitance-operation — chantiers sous-traités, tâche 3
// (docs/projets/chantiers-sous-traites.md, étape 1) : badge de l'opération et
// raccourci « Tout sous-traiter » / « Tout repasser en interne ».
//
//   1. Module pur sousTraitanceOperation.mjs (ni Supabase, ni horloge) + façade.
//   2. Badge : rien pour une opération interne, « Sous-traitée » /
//      « Partiellement sous-traitée » sinon (même règle que sousTraitance.mjs).
//   3. Raccourci : seuls les chantiers pris en compte de l'opération changent,
//      et seulement mode_execution ; les autres objets restent identiques ;
//      les écritures calculées par chantiersTables.mjs ne touchent que ce champ.
//   4. Page Opérations : badge dans l'en-tête et sur les cartes de la liste,
//      raccourci avec confirmation, écriture par saveConfig("chantiers", …).
//   5. Journal des mises à jour.
//
// Toutes les données ci-dessous sont fictives (exemples issus des tests).
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  badgeSousTraitanceOperation, raccourcisSousTraitance, planBasculeOperation,
  texteConfirmationBascule, messageResultatBascule, chantiersPrisEnCompte,
} from "../src/Renovation/sousTraitanceOperation.mjs";
import { etatSousTraitanceOperation } from "../src/Renovation/sousTraitance.mjs";
import { calculerEcritures, versChampsChantier } from "../src/Renovation/chantiersTables.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// Exemple issu des tests, données fictives.
const OP = "op-test";
const ch = (id, extra = {}) => ({ id, nom: `Logement ${id}`, couleur: "#123456", statut: "en_cours", operation_id: OP, ...extra });

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur (ni Supabase, ni horloge) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/sousTraitanceOperation.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/window\.|document\.|localStorage/.test(s), "aucun effet de bord");
  assert.match(lire("src/Renovation/sousTraitanceOperation.js"), /export \* from "\.\/sousTraitanceOperation\.mjs"/);
});

// ─── 2. Badge ───────────────────────────────────────────────────────────────
test("2. badge : rien pour une opération interne (chantiers existants sans réglage)", () => {
  assert.equal(badgeSousTraitanceOperation([ch("a"), ch("b", { mode_execution: "interne" })]), null);
  assert.equal(badgeSousTraitanceOperation([]), null);
  assert.equal(badgeSousTraitanceOperation(null), null);
  // Seul un chantier à l'étude / perdu est sous-traité → toujours interne.
  assert.equal(badgeSousTraitanceOperation([ch("a"), ch("p", { statut: "perdu", mode_execution: "sous_traite" })]), null);
});

test("2b. badge « Sous-traitée » et « Partiellement sous-traitée »", () => {
  const tot = badgeSousTraitanceOperation([ch("a", { mode_execution: "sous_traite" }), ch("b", { mode_execution: "sous_traite", statut: "termine" })]);
  assert.equal(tot.etat, "totale");
  assert.equal(tot.libelle, "Sous-traitée");
  assert.equal(tot.titre, "Les 2 chantiers sont sous-traités");
  const un = badgeSousTraitanceOperation([ch("a", { mode_execution: "sous_traite" })]);
  assert.equal(un.titre, "Le chantier est sous-traité");
  const part = badgeSousTraitanceOperation([ch("a", { mode_execution: "sous_traite" }), ch("b"), ch("c")]);
  assert.equal(part.etat, "partielle");
  assert.equal(part.libelle, "Partiellement sous-traitée");
  assert.equal(part.titre, "1 chantier sur 3 sous-traité");
  // Même état que le module de la tâche 1.
  const liste = [ch("a", { mode_execution: "sous_traite" }), ch("b"), ch("x", { statut: "a_l_etude" })];
  assert.equal(badgeSousTraitanceOperation(liste).etat, etatSousTraitanceOperation(liste));
});

// ─── 3. Raccourci ───────────────────────────────────────────────────────────
test("3. raccourcis proposés selon l'état", () => {
  assert.deepEqual(raccourcisSousTraitance([ch("a"), ch("b")]), { toutSousTraiter: true, toutInterne: false });
  assert.deepEqual(raccourcisSousTraitance([ch("a", { mode_execution: "sous_traite" })]), { toutSousTraiter: false, toutInterne: true });
  assert.deepEqual(raccourcisSousTraitance([ch("a", { mode_execution: "sous_traite" }), ch("b")]), { toutSousTraiter: true, toutInterne: true });
  assert.deepEqual(raccourcisSousTraitance([]), { toutSousTraiter: false, toutInterne: false });
  assert.deepEqual(raccourcisSousTraitance([ch("x", { statut: "a_l_etude" })]), { toutSousTraiter: false, toutInterne: false });
  assert.equal(chantiersPrisEnCompte([ch("a"), ch("x", { archive_le: "2026-01-01" })]).length, 1);
});

test("3b. « Tout sous-traiter » : seuls les chantiers pris en compte de l'opération changent, et seulement mode_execution", () => {
  const autre = { id: "z", nom: "Autre opération", operation_id: "op-autre", statut: "en_cours" };
  const deja = ch("d", { mode_execution: "sous_traite", sous_traitant_id: "f1", montant_sous_traite_ht: 1000 });
  const etude = ch("e", { statut: "a_l_etude" });
  const a = ch("a", { phases: [{ id: 1 }] });
  const t = ch("t", { statut: "termine" });
  const tous = [autre, a, deja, etude, t];
  const plan = planBasculeOperation(tous, OP, "sous_traite");
  assert.equal(plan.mode, "sous_traite");
  assert.deepEqual(plan.modifies.map((m) => m.id), ["a", "t"]);
  assert.equal(plan.dejaDansLeMode, 1);
  assert.equal(plan.ecartes, 1);
  assert.equal(plan.liste.length, tous.length);
  assert.equal(plan.liste[0], autre, "autre opération : même objet");
  assert.equal(plan.liste[2], deja, "déjà sous-traité : même objet");
  assert.equal(plan.liste[3], etude, "à l'étude : même objet");
  assert.deepEqual(plan.liste[1], { ...a, mode_execution: "sous_traite" });
  assert.equal(a.mode_execution, undefined, "objet d'origine non modifié");
  assert.equal(etatSousTraitanceOperation(plan.liste.filter((c) => c.operation_id === OP)), "totale",
    "après le raccourci, l'opération est « Sous-traitée »");

  // Écritures calculées par le circuit existant : seul mode_execution part.
  const connues = new Map(tous.map((c, i) => [c.id, { ...versChampsChantier(c), ordre: i }]));
  const { inserts, updates } = calculerEcritures(connues, plan.liste);
  assert.equal(inserts.length, 0);
  assert.deepEqual(updates, [
    { id: "a", patch: { mode_execution: "sous_traite" } },
    { id: "t", patch: { mode_execution: "sous_traite" } },
  ]);
});

test("3c. « Tout repasser en interne » conserve sous-traitant, montant et dates", () => {
  const d = ch("d", { mode_execution: "sous_traite", sous_traitant_id: "f1", montant_sous_traite_ht: 1000, intervention_debut: "2026-12-01" });
  const plan = planBasculeOperation([d, ch("b")], OP, "interne");
  assert.deepEqual(plan.modifies.map((m) => m.id), ["d"]);
  assert.deepEqual(plan.liste[0], { ...d, mode_execution: "interne" });
  assert.equal(plan.liste[0].sous_traitant_id, "f1");
  assert.equal(plan.liste[0].montant_sous_traite_ht, 1000);
  const connues = new Map([d, ch("b")].map((c, i) => [c.id, { ...versChampsChantier(c), ordre: i }]));
  assert.deepEqual(calculerEcritures(connues, plan.liste).updates, [{ id: "d", patch: { mode_execution: "interne" } }]);
});

test("3d. rien à faire → aucune question, aucune écriture ; entrées invalides sans effet", () => {
  const plan = planBasculeOperation([ch("a", { mode_execution: "sous_traite" })], OP, "sous_traite");
  assert.equal(plan.modifies.length, 0);
  assert.equal(texteConfirmationBascule(plan, "Op"), null);
  assert.equal(planBasculeOperation(null, OP, "sous_traite").liste.length, 0);
  assert.equal(planBasculeOperation([ch("a")], "", "sous_traite").modifies.length, 0, "opération vide : rien");
  assert.equal(planBasculeOperation([ch("a")], OP, "n'importe quoi").mode, "interne", "mode inconnu → interne");
});

test("3e. confirmation et message de résultat en langage métier", () => {
  const plan = planBasculeOperation([ch("a"), ch("b"), ch("e", { statut: "perdu" })], OP, "sous_traite");
  const q = texteConfirmationBascule(plan, "OPÉRATION TEST");
  assert.match(q, /^Passer 2 chantiers de l'opération « OPÉRATION TEST » en « Sous-traité » \?/);
  assert.match(q, /Logement a/);
  assert.match(q, /se règlent ensuite sur la fiche de chaque chantier/);
  assert.match(q, /Non modifié : 1 chantier à l'étude ou perdu\./);
  assert.equal(messageResultatBascule(plan, { erreurs: [] }).ton, "ok");
  assert.match(messageResultatBascule(plan, { erreurs: [] }).texte, /^2 chantiers passés en « Sous-traité »/);
  const err = messageResultatBascule(plan, { erreurs: ["refus"] });
  assert.equal(err.ton, "erreur");
  assert.match(err.texte, /refus/);
  const retour = planBasculeOperation([ch("a", { mode_execution: "sous_traite" })], OP, "interne");
  assert.match(texteConfirmationBascule(retour), /^Repasser 1 chantier en « Interne » \?/);
  assert.match(messageResultatBascule(retour, {}).texte, /^1 chantier repassé en « Interne »/);
});

// ─── 4. Page Opérations ─────────────────────────────────────────────────────
test("4. page Opérations : badge en-tête et liste, raccourci confirmé, circuit d'écriture existant", () => {
  const page = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  assert.match(page, /from "\.\/sousTraitanceOperation\.js"/);
  assert.match(page, /<BadgeSousTraitance badge=\{badgeSousTraitanceOperation\(chantiersOp\)\}\/>/, "badge sur les cartes de la liste");
  assert.match(page, /<BadgeSousTraitance badge=\{badgeST\} surFondSombre\/>/, "badge dans l'en-tête");
  assert.match(page, /if \(!badge\) return null;/, "rien pour une opération interne");
  assert.match(page, /data-operation-tout-sous-traiter/);
  assert.match(page, /data-operation-tout-interne/);
  assert.match(page, /window\.confirm\(question\)/, "confirmation avant écriture");
  assert.match(page, /saveConfig\("chantiers", plan\.liste\)/, "écriture par le circuit habituel des chantiers");
  const fn = page.slice(page.indexOf("const basculerSousTraitance"), page.indexOf("const exportFichePDF"));
  assert.ok(fn.length > 0);
  assert.ok(!/supabase|\.update\(|\.upsert\(|planning_config/.test(fn), "aucune écriture parallèle");
  assert.ok(fn.indexOf("window.confirm") < fn.indexOf("saveConfig("), "confirmation AVANT l'écriture");
});

// ─── 5. Journal ─────────────────────────────────────────────────────────────
test("5. journal des mises à jour", () => {
  assert.ok(lire("src/Renovation/journalMaj.js").includes("Tout sous-traiter"));
});

console.log(`\n${n} vérifications « sous-traitance de l'opération » réussies.`);
