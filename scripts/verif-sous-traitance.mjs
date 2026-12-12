// ─────────────────────────────────────────────────────────────────────────────
// verif-sous-traitance — chantiers sous-traités, tâche 1
// (docs/projets/chantiers-sous-traites.md).
//
//   1. Module pur sousTraitance.mjs (ni Supabase, ni horloge) et sa façade .js.
//   2. Règles : chantier sans réglage = interne, état de l'opération
//      (interne / partielle / totale), régimes de TVA.
//   3. chantiersTables.mjs lit et écrit les nouvelles colonnes comme celles du
//      lot 2 (écrites seulement si présentes, aucun recalcul parasite).
//   4. La migration ne fait que CRÉER (aucune suppression, réécriture,
//      policy, droit ni fonction).
//
// Toutes les données ci-dessous sont fictives (exemples issus des tests).
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MODES_EXECUTION, estSousTraite, normaliserModeExecution, normaliserMontantSousTraite,
  etatSousTraitanceOperation, libelleEtatOperation, REGIMES_TVA, LIBELLES_REGIME_TVA,
  normaliserRegimeTva, regimeSansTvaFacturee, LIBELLES_MODE_EXECUTION,
} from "../src/Renovation/sousTraitance.mjs";
import {
  calculerEcritures, depuisLigneChantier, versChampsChantier, trierLignes,
  COLONNES_LECTURE_CHANTIERS, COLONNES_CHANTIER_SOUS_TRAITANCE, COLONNES_CHANTIER,
} from "../src/Renovation/chantiersTables.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur (ni Supabase, ni horloge, ni accès base) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/sousTraitance.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(\s*\)/.test(s), "aucune horloge");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(|fetch\s*\(/.test(s), "aucun accès base ni réseau");
  assert.match(lire("src/Renovation/sousTraitance.js"), /export \* from "\.\/sousTraitance\.mjs"/);
});

// ─── 2. Règles ──────────────────────────────────────────────────────────────
test("2. chantier sans réglage, vide ou inconnu : interne", () => {
  assert.deepEqual([...MODES_EXECUTION], ["interne", "sous_traite"]);
  assert.equal(LIBELLES_MODE_EXECUTION.sous_traite, "Sous-traité");
  assert.equal(estSousTraite({ id: "a" }), false, "sans champ");
  assert.equal(estSousTraite({ id: "a", mode_execution: null }), false);
  assert.equal(estSousTraite({ id: "a", mode_execution: "" }), false);
  assert.equal(estSousTraite({ id: "a", mode_execution: "externe" }), false, "valeur inconnue");
  assert.equal(estSousTraite({ id: "a", mode_execution: "interne" }), false);
  assert.equal(estSousTraite({ id: "a", mode_execution: "sous_traite" }), true);
  assert.equal(estSousTraite({ id: "a", mode_execution: " sous_traite " }), true, "espaces ignorés");
  assert.equal(estSousTraite(null), false);
  assert.equal(estSousTraite("sous_traite"), false);
  assert.equal(normaliserModeExecution(undefined), "interne");
});

test("3. état de l'opération : interne, partielle, totale", () => {
  const st = (id, extra = {}) => ({ id, mode_execution: "sous_traite", ...extra });
  const int = (id, extra = {}) => ({ id, ...extra });
  assert.equal(etatSousTraitanceOperation([int("a"), int("b")]), "interne");
  assert.equal(etatSousTraitanceOperation([st("a"), int("b")]), "partielle", "opération mixte");
  assert.equal(etatSousTraitanceOperation([st("a"), st("b")]), "totale");
  assert.equal(etatSousTraitanceOperation([st("a")]), "totale");
  assert.equal(etatSousTraitanceOperation([]), "interne", "aucun chantier");
  assert.equal(etatSousTraitanceOperation(null), "interne");
  assert.equal(etatSousTraitanceOperation([st("a"), int("b", { archive_le: "2026-12-01T00:00:00Z" })]), "totale", "archivé ignoré");
  assert.equal(etatSousTraitanceOperation([st("a"), int("b", { statut: "perdu" })]), "totale", "perdu ignoré");
  assert.equal(etatSousTraitanceOperation([st("a"), int("b", { statut: "a_l_etude" })]), "totale", "à l'étude ignoré");
  assert.equal(etatSousTraitanceOperation([st("a"), int("b", { statut: "termine" })]), "partielle", "terminé compté");
  assert.equal(etatSousTraitanceOperation([st("a", { archive_le: "x" }), int("b")]), "interne", "seul sous-traité archivé");
  assert.equal(libelleEtatOperation("totale"), "Sous-traitée");
  assert.equal(libelleEtatOperation("partielle"), "Partiellement sous-traitée");
  assert.equal(libelleEtatOperation("interne"), null, "pas de badge");
});

test("4. montant du contrat : nombre >= 0 ou non renseigné (jamais 0 par défaut)", () => {
  assert.equal(normaliserMontantSousTraite(null), null);
  assert.equal(normaliserMontantSousTraite(""), null);
  assert.equal(normaliserMontantSousTraite("abc"), null);
  assert.equal(normaliserMontantSousTraite(-5), null);
  assert.equal(normaliserMontantSousTraite(0), 0, "0 saisi reste 0");
  assert.equal(normaliserMontantSousTraite(13500), 13500);
  assert.equal(normaliserMontantSousTraite("13 500,50 €"), 13500.5);
  assert.equal(normaliserMontantSousTraite("13500"), 13500);
});

test("5. régimes de TVA : franchise et autoliquidation sans TVA facturée", () => {
  assert.deepEqual([...REGIMES_TVA], ["franchise", "autoliquidation", "normale"]);
  REGIMES_TVA.forEach((r) => assert.ok(LIBELLES_REGIME_TVA[r], `libellé ${r}`));
  assert.equal(regimeSansTvaFacturee("franchise"), true);
  assert.equal(regimeSansTvaFacturee("autoliquidation"), true);
  assert.equal(regimeSansTvaFacturee("normale"), false);
  assert.equal(regimeSansTvaFacturee(null), false, "non renseigné");
  assert.equal(regimeSansTvaFacturee("inconnu"), false);
  assert.equal(normaliserRegimeTva(" franchise "), "franchise");
  assert.equal(normaliserRegimeTva("x"), null);
});

// ─── 3. Lecture / écriture des colonnes ─────────────────────────────────────
const ligne = (id, extra = {}) => ({ id, operation_id: `op_${id}`, nom: id.toUpperCase(), couleur: "#111111", statut: null, ordre: 0, donnees: {}, created_at: "2026-12-12T00:00:00Z", mode_execution: "interne", ...extra });

test("6. colonnes lues et rangées hors de donnees", () => {
  for (const k of COLONNES_CHANTIER_SOUS_TRAITANCE) {
    assert.ok(COLONNES_LECTURE_CHANTIERS.split(",").map((s) => s.trim()).includes(k), `${k} lue`);
    assert.ok(COLONNES_CHANTIER.includes(k), `${k} hors de donnees`);
  }
  const o = depuisLigneChantier(ligne("a", { mode_execution: "sous_traite", sous_traitant_id: "f1", montant_sous_traite_ht: "13500.00", intervention_debut: "2026-12-15" }));
  assert.equal(o.mode_execution, "sous_traite");
  assert.equal(o.sous_traitant_id, "f1");
  assert.equal(o.montant_sous_traite_ht, 13500, "montant lu en nombre");
  assert.equal(o.intervention_debut, "2026-12-15");
  assert.equal("intervention_fin" in o, false, "colonne vide : clé absente");
  assert.deepEqual(versChampsChantier(o).donnees, {});
});

test("7. chantiers existants (interne, rien de rempli) : aucune écriture", () => {
  const connues = new Map([["a", ligne("a")], ["b", ligne("b", { ordre: 1 })]]);
  const liste = trierLignes([...connues.values()]).map(depuisLigneChantier);
  assert.deepEqual(calculerEcritures(connues, liste), { inserts: [], updates: [] });
  // Objet venu de la copie planning_config (ne connaît pas les colonnes) : rien d'effacé.
  const ancien = liste.map(({ mode_execution, ...reste }) => reste);
  assert.deepEqual(calculerEcritures(connues, ancien), { inserts: [], updates: [] });
});

test("8. passage en sous-traité : seuls les champs changés partent", () => {
  const connues = new Map([["a", ligne("a", { montant_sous_traite_ht: 13500 })]]);
  const [o] = [...connues.values()].map(depuisLigneChantier);
  const voulu = { ...o, mode_execution: "sous_traite", sous_traitant_id: "f1", montant_sous_traite_ht: "13500", intervention_fin: "" };
  assert.deepEqual(calculerEcritures(connues, [voulu]).updates,
    [{ id: "a", patch: { mode_execution: "sous_traite", sous_traitant_id: "f1" } }], "montant identique non réécrit, date vide non envoyée");
  const retour = { ...o, mode_execution: "", montant_sous_traite_ht: "" };
  assert.deepEqual(calculerEcritures(connues, [retour]).updates,
    [{ id: "a", patch: { montant_sous_traite_ht: null } }], "mode vide = interne (jamais null), montant vidé");
});

test("9. nouveau chantier : mode absent non envoyé (la base met 'interne')", () => {
  const { inserts } = calculerEcritures(new Map(), [{ id: "n", nom: "N" }]);
  assert.equal("mode_execution" in inserts[0], false);
  const { inserts: i2 } = calculerEcritures(new Map(), [{ id: "n", nom: "N", mode_execution: "bidon" }]);
  assert.equal(i2[0].mode_execution, "interne");
});

// ─── 4. Migration : uniquement des créations ────────────────────────────────
test("10. migration purement additive", () => {
  const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_chantiers_sous_traitance\.sql$/.test(f));
  assert.equal(fichiers.length, 1, "une seule migration chantiers_sous_traitance");
  const brut = lire(`supabase/migrations/${fichiers[0]}`);
  const sql = brut.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase()
    .replace(/on\s+delete\s+set\s+null/g, "");   // clé étrangère : pas une suppression de données
  const interdits = [
    [/\bdrop\b/, "drop"], [/\bdelete\b/, "delete"], [/\bupdate\b/, "update"], [/\btruncate\b/, "truncate"],
    [/\binsert\b/, "insert"], [/\brename\b/, "rename"], [/\balter\s+column\b/, "alter column"], [/\btype\b/, "changement de type"],
    [/\bpolicy\b/, "policy"], [/\bgrant\b/, "grant"], [/\brevoke\b/, "revoke"], [/\bfunction\b/, "fonction"],
    [/security\s+definer/, "security definer"], [/\btrigger\b/, "trigger"], [/\bcreate\s+table\b/, "nouvelle table (policy requise)"],
    [/\brow\s+level\s+security\b/, "RLS"], [/\bdo\s+\$\$/, "bloc procédural"],
  ];
  for (const [re, nom] of interdits) assert.ok(!re.test(sql), `migration : « ${nom} » interdit`);
  // Chaque instruction est un ajout de colonne / contrainte, ou une création d'index.
  const instructions = sql.split(";").map((s) => s.trim()).filter(Boolean);
  assert.ok(instructions.length >= 3);
  for (const i of instructions) {
    if (/^create index if not exists \w+ on public\.\w+ \(\w+\)$/.test(i.replace(/\s+/g, " "))) continue;
    assert.match(i, /^alter table public\.(chantiers|fournisseurs)\s/, `instruction inattendue : ${i.slice(0, 60)}`);
    const clauses = i.replace(/^alter table public\.\w+\s+/, "").split(/,\s*(?=add\s)/);
    clauses.forEach((c) => assert.match(c.trim(), /^add (column if not exists|constraint) /, `clause : ${c.trim().slice(0, 60)}`));
  }
  for (const col of [...COLONNES_CHANTIER_SOUS_TRAITANCE, "est_sous_traitant", "regime_tva", "siret", "contact", "telephone"]) {
    assert.match(sql, new RegExp(`add column if not exists ${col}\\s`), `colonne ${col} créée`);
  }
  assert.match(sql, /mode_execution\s+text\s+not null default 'interne'/, "défaut interne");
  assert.ok(!/add column if not exists email\b/.test(sql), "e-mail existant réutilisé");
});

console.log(`\n${n} vérifications OK (sous-traitance, tâche 1)`);
