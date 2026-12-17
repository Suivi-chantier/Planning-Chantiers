#!/usr/bin/env node
// Projet « Issue d'un projet client », tâche 1 : retour d'une étape de mission
// à « À venir », uniquement avec un motif.
//
//   node scripts/verif-invest-retour-a-venir.mjs
//
// Vérifie, sans base (Node pur) :
//   1. la matrice de la migration 20261217120000 (lue dans le SQL) = TRANSITIONS
//      du module pur src/Invest/dossiers/transitions.mjs ;
//   2. par rapport à la migration précédente (20260930210000, Tranche 2a), seuls
//      les passages « → a_venir » ont été ajoutés ; aucun autre n'a changé ;
//   3. le motif est exigé vers « a_venir » dans le SQL (même contrôle que
//      « Non applicable ») et dans le module (preparerRetourAVenir, exigeMotif) ;
//      les dates sont remises à vide ;
//   4. la migration ne crée ni table, ni policy, ni fonction security definer,
//      garde security invoker, le search_path et les revoke d'origine, et ne
//      touche aucune donnée ;
//   5. ni gestesDisponibles, ni « Faire le point » (statutsPoint) ne proposent
//      « à venir » (le bouton viendra avec la tâche 2).
// La règle est aussi rejouée sur un vrai PostgreSQL (PGlite) par le cas 32 bis
// de scripts/verif-invest-dossiers-t1.mjs. Exemples : données fictives.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as TR from "../src/Invest/dossiers/transitions.mjs";
import { STATUTS_ETAPE } from "../src/Invest/dossiers/parcours.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const NOUVELLE = sansCommentaires(lire("supabase/migrations/20261217120000_invest_etapes_remise_a_venir.sql"));
const PRECEDENTE = sansCommentaires(lire("supabase/migrations/20260930210000_invest_dossiers_tranche2a.sql"));

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

/** Matrice lue dans le corps de invest_transition_etape_autorisee. */
function matrice(sql) {
  const debut = sql.indexOf("function public.invest_transition_etape_autorisee");
  assert.ok(debut >= 0, "fonction de matrice trouvée");
  const corps = sql.slice(debut).match(/\$\$([\s\S]*?)\$\$/)[1];
  const m = {};
  for (const [, de, liste] of corps.matchAll(/when '(\w+)'\s+then p_vers in \(([^)]*)\)/g)) {
    m[de] = [...liste.matchAll(/'(\w+)'/g)].map((x) => x[1]);
  }
  return m;
}
const corpsRegles = (sql) => {
  const debut = sql.indexOf("function public.invest_etapes_regles_pilotage");
  return sql.slice(debut).match(/\$\$([\s\S]*?)\$\$/)[1];
};
const STATUTS = Object.keys(STATUTS_ETAPE);
const ensemble = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v].sort()]));

test("1. matrice de la migration = TRANSITIONS du module", () => {
  assert.deepEqual(ensemble(matrice(NOUVELLE)), ensemble(TR.TRANSITIONS));
  assert.deepEqual(Object.keys(TR.TRANSITIONS).sort(), [...STATUTS].sort());
});

test("2. seuls les passages « → à venir » sont ajoutés par rapport à la Tranche 2a", () => {
  const avant = matrice(PRECEDENTE); const apres = matrice(NOUVELLE);
  const ajouts = []; const retraits = [];
  for (const de of STATUTS) {
    for (const v of apres[de] ?? []) if (!(avant[de] ?? []).includes(v)) ajouts.push(`${de}>${v}`);
    for (const v of avant[de] ?? []) if (!(apres[de] ?? []).includes(v)) retraits.push(`${de}>${v}`);
  }
  assert.deepEqual(retraits, [], "aucun passage retiré");
  assert.deepEqual(ajouts.sort(), ["bloquee>a_venir", "en_attente>a_venir", "en_cours>a_venir", "non_applicable>a_venir", "terminee>a_venir"]);
  assert.deepEqual(apres.a_venir, avant.a_venir, "depuis « à venir », rien ne change");
  assert.equal(TR.transitionAutorisee("a_venir", "terminee"), false, "on ne saute toujours pas d'« à venir » à « terminée »");
  assert.equal(TR.transitionAutorisee("bloquee", "terminee"), false);
  assert.equal(TR.transitionAutorisee("terminee", "non_applicable"), false);
});

test("3. motif exigé vers « à venir » dans le SQL (même contrôle que « Non applicable »), dates remises à vide", () => {
  const avant = corpsRegles(PRECEDENTE); const apres = corpsRegles(NOUVELLE);
  assert.match(apres, /v_motif_nouveau := btrim\(coalesce\(new\.commentaire, ''\)\) <> ''\s+and new\.commentaire is distinct from old\.commentaire;/);
  assert.match(apres, /if new\.statut = 'a_venir' then\s+if not v_motif_nouveau then\s+raise exception 'Remettre une étape « À venir » exige un motif \(commentaire\)\.' using errcode = '23514';\s+end if;\s+new\.date_debut := null;\s+new\.date_fin := null;\s+end if;/);
  // Tout le reste du déclencheur est identique, mot pour mot.
  const bloc = apres.match(/\n\s*if new\.statut = 'a_venir' then[\s\S]*?new\.date_fin := null;\s+end if;/)[0];
  const norm = (t) => t.replace(/\s+/g, " ").trim();
  assert.equal(norm(apres.replace(bloc, "")), norm(avant), "aucun autre contrôle n'est modifié (balle, reprise, non applicable, rouvrir…)");
  assert.match(apres, /if current_user in \('postgres', 'supabase_admin'\) then\s+return new;/, "dérogation de maintenance inchangée");
});

test("4. motif exigé dans le module pur (exemples : données fictives)", () => {
  const e = (statut, extra = {}) => ({ id: "e1", etape: "financement", statut, commentaire: "Ancienne note", reprise_a_confirmer: false, ...extra });
  for (const de of ["en_cours", "en_attente", "bloquee", "terminee", "non_applicable"]) {
    assert.equal(TR.exigeMotif(de, "a_venir"), true, `${de} → à venir exige un motif`);
    assert.deepEqual(TR.preparerRetourAVenir(e(de), "", "2026-12-17"), { patch: null, erreurs: ["Un motif est obligatoire."] });
    assert.deepEqual(TR.preparerRetourAVenir(e(de), "   ", "2026-12-17").erreurs, ["Un motif est obligatoire."]);
    const r = TR.preparerRetourAVenir(e(de), "Financement refusé", "2026-12-17");
    assert.deepEqual(r, { erreurs: [], patch: {
      statut: "a_venir", commentaire: "Ancienne note\n17/12/2026 · Remise à venir : Financement refusé", date_debut: null, date_fin: null } });
  }
  assert.match(TR.preparerRetourAVenir(e("a_venir"), "x", "2026-12-17").erreurs[0], /déjà/);
  assert.match(TR.preparerRetourAVenir(e("en_cours", { operation_id: "op" }), "x", "2026-12-17").erreurs[0], /opération/);
  assert.match(TR.preparerRetourAVenir(null, "x", "2026-12-17").erreurs[0], /introuvable/);
  // exigeMotif reflète exactement les contrôles existants de la base.
  assert.equal(TR.exigeMotif("en_cours", "non_applicable"), true);
  assert.equal(TR.exigeMotif("terminee", "en_cours"), true);
  assert.equal(TR.exigeMotif("non_applicable", "en_cours"), true);
  assert.equal(TR.exigeMotif("en_cours", "terminee"), false);
  assert.equal(TR.exigeMotif("a_venir", "en_cours"), false);
});

test("5. migration : ni table, ni policy, ni security definer, ni donnée ; invoker, search_path et revoke conservés", () => {
  assert.ok(!/security\s+definer/i.test(NOUVELLE), "aucune fonction security definer");
  assert.ok(!/\bcreate\s+(table|policy|trigger|view|index)\b|\balter\s+table\b|\bdrop\b|\bpolicy\b|\bgrant\b/i.test(NOUVELLE));
  const horsCorps = NOUVELLE.replace(/\$\$[\s\S]*?\$\$/g, "$$…$$");
  assert.ok(!/\bupdate\b|\bdelete\b|\binsert\b|\btruncate\b/i.test(horsCorps), "aucune donnée touchée");
  const fonctions = [...NOUVELLE.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)\s*\n?returns (\w+) language (\w+)([^$]*)\$\$/g)]
    .map((m) => ({ nom: m[1], args: m[2], ret: m[3], lang: m[4], opts: m[5].replace(/\s+/g, " ").trim() }));
  assert.deepEqual(fonctions, [
    { nom: "invest_transition_etape_autorisee", args: "p_de text, p_vers text", ret: "boolean", lang: "sql", opts: "immutable set search_path = '' as" },
    { nom: "invest_etapes_regles_pilotage", args: "", ret: "trigger", lang: "plpgsql", opts: "security invoker set search_path = '' as" },
  ]);
  // Mêmes en-têtes que la Tranche 2a.
  for (const f of fonctions) {
    const re = new RegExp(`create or replace function public\\.${f.nom}\\(${f.args}\\)\\s*\\n?returns ${f.ret} language ${f.lang} ${f.opts.replace(/[()$]/g, "\\$&")}`);
    assert.match(PRECEDENTE, re, `${f.nom} : en-tête identique à la Tranche 2a`);
  }
  const revokes = (sql) => [...sql.matchAll(/revoke execute on function public\.(invest_transition_etape_autorisee|invest_etapes_regles_pilotage)\([^)]*\) from [^;]+;/g)].map((m) => m[0]);
  assert.deepEqual(revokes(NOUVELLE), revokes(PRECEDENTE), "revoke identiques");
  assert.equal(revokes(NOUVELLE).length, 2);
});

test("6. aucun geste ni « Faire le point » ne propose « à venir »", () => {
  const e = (statut, extra = {}) => ({ id: "e1", etape: "collecte", statut, commentaire: null, reprise_a_confirmer: false, ...extra });
  assert.ok(!TR.GESTES.some((g) => g.vers === "a_venir"), "aucun geste du catalogue vers « à venir »");
  for (const s of STATUTS) for (const reprise of [false, true]) {
    const ligne = e(s, { balle: ["en_cours", "en_attente", "bloquee"].includes(s) ? "client" : null, reprise_a_confirmer: reprise });
    assert.ok(!TR.gestesDisponibles(ligne).some((g) => g.vers === "a_venir"));
    assert.ok(!TR.statutsPoint(ligne).some((c) => c.statut === "a_venir" && s !== "a_venir"), `« Faire le point » depuis ${s}`);
    assert.equal(TR.gesteDuPoint(s, "a_venir"), null);
    const r = TR.preparerPoint(ligne, { statut: "a_venir", note: "x" }, "2026-12-17");
    if (s !== "a_venir") assert.equal(r.patch, null, `preparerPoint refuse « à venir » depuis ${s}`);
  }
  assert.equal(TR.ouvertureDepuisGeste(e("en_cours", { balle: "client" }), "retour_a_venir"), null);
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`  ✓ ${nom}`); }
  catch (e) { echecs++; console.log(`  ✗ ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
process.exit(echecs ? 1 : 0);
