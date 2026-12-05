#!/usr/bin/env node
// Vérifie la synchronisation automatique des ressources planning avec la liste
// des ouvriers et les comptes (correctif du 04/12/2026, cas Tonyo) :
// module pur ressourcesOuvriersManquantes.mjs, migration (triggers, fonctions,
// droits, rattrapage), renommage dans Admin → Ouvriers, avertissement dans
// Admin → Ressources planning. Aucun réseau, aucune base.
// Exemples issus des tests, données fictives (prénoms inventés).
//   node scripts/verif-synchro-ressources-planning.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ouvriersSansRessourceActive, cleNomPlanning } from "../src/Renovation/ressourcesOuvriersManquantes.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentairesSql = (src) => src.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
const migration = (suffixe) => {
  const f = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((x) => x.endsWith(`_${suffixe}.sql`));
  assert.equal(f.length, 1, suffixe);
  return sansCommentairesSql(lire(`supabase/migrations/${f[0]}`)).toLowerCase();
};
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── MODULE PUR (données fictives) ───────────────────────────────────────────
test("1. clé de comparaison : sans casse, sans espaces en trop", () => {
  assert.equal(cleNomPlanning("  Zoé "), "zoé");
  assert.equal(cleNomPlanning(null), "");
});

test("2. prénom sans ressource, ressource inactive, ressource active", () => {
  const r = ouvriersSansRessourceActive(
    ["Alpha", " beta ", "Gamma", "Delta", "Alpha", 42, ""],
    [
      { nom_planning: "ALPHA", actif: true },
      { nom_planning: "Beta", actif: false },
      { nom_planning: "Delta", actif: false },
      { nom_planning: "delta", actif: true },
    ],
  );
  assert.deepEqual(r, [
    { prenom: "beta", etat: "ressource_inactive" },
    { prenom: "Gamma", etat: "sans_ressource" },
  ]);
});

test("3. entrées vides ou invalides : aucun avertissement inventé", () => {
  assert.deepEqual(ouvriersSansRessourceActive(null, null), []);
  assert.deepEqual(ouvriersSansRessourceActive([], [{ nom_planning: "X", actif: true }]), []);
});

// ─── MIGRATION ───────────────────────────────────────────────────────────────
const sql = migration("planning_resources_synchro_ouvriers");

test("4. trigger sur planning_config limité à la clé ouvriers", () => {
  assert.match(sql, /create trigger planning_config_sync_resources\s+after insert or update on public\.planning_config\s+for each row\s+when \(new\.key = 'ouvriers'\)/);
});

test("5. trigger sur utilisateurs : prenom_planning et email", () => {
  assert.match(sql, /create trigger utilisateurs_sync_planning_resource\s+after insert or update of prenom_planning, email on public\.utilisateurs/);
});

test("6. jamais de suppression de ressource ; retrait = actif false", () => {
  assert.doesNotMatch(sql, /delete\s+from\s+public\.planning_resources/);
  assert.doesNotMatch(sql, /drop\s+(table|policy)/);
  assert.match(sql, /set actif = false/);
});

test("7. comparaison identique à l'index unique : lower(btrim(nom_planning))", () => {
  assert.match(sql, /lower\(btrim\(nom_planning\)\) = lower\(v_nom\)/);
});

test("8. valeurs créées : personne 1.00, Externe prestataire 0.00, source sync_planning_config", () => {
  assert.match(sql, /'externe'/);
  assert.match(sql, /case when v_prest then 'prestataire' else 'personne' end/);
  assert.match(sql, /case when v_prest then 0\.00 else 1\.00 end/);
  assert.match(sql, /'source', 'sync_planning_config'/);
});

test("9. une seule fonction SECURITY DEFINER, fermée aux clients, search_path fixé", () => {
  const definers = sql.match(/security definer/g) || [];
  assert.equal(definers.length, 1);
  assert.match(sql, /revoke all on function public\.sync_planning_resource_from_utilisateur\(\) from public, anon, authenticated/);
  assert.doesNotMatch(sql, /invest_dossier_etapes/);
  const fonctions = sql.match(/create or replace function/g) || [];
  const searchPaths = sql.match(/set search_path = public, pg_temp/g) || [];
  assert.equal(searchPaths.length, fonctions.length);
});

test("10. aucune policy ni table créée ; anon n'exécute rien", () => {
  assert.doesNotMatch(sql, /create (table|policy)/);
  assert.doesNotMatch(sql, /grant execute[^;]*\banon\b/);
});

test("11. rattrapage : liste des ouvriers puis comptes reliés", () => {
  assert.match(sql, /select public\.planning_resource_assurer\(e #>> '\{\}', true\)\s+from public\.planning_config c/);
  assert.match(sql, /update public\.planning_resources r\s+set utilisateur_id = u\.id/);
});

// ─── FRONT ───────────────────────────────────────────────────────────────────
test("12. Admin → Ouvriers : renommage de la ressource avant l'enregistrement de la liste", () => {
  const admin = lire("src/Renovation/Admin.jsx");
  const i = admin.indexOf("const renameOuvrier");
  assert.ok(i > 0);
  const corps = admin.slice(i, admin.indexOf("const moveOuvrier", i));
  const rpc = corps.indexOf('supabase.rpc("renommer_ressource_planning"');
  const save = corps.indexOf('saveConfig("ouvriers"');
  assert.ok(rpc > 0 && save > rpc, "l'appel RPC doit précéder l'enregistrement de la liste");
});

test("13. Admin → Ressources planning : avertissement, et rien conclu si la liste n'est pas lue", () => {
  const page = lire("src/Renovation/PlanningResourcesAdmin.jsx");
  assert.match(page, /ouvriersSansRessourceActive/);
  assert.match(page, /\.eq\("key", "ouvriers"\)/);
  assert.match(page, /setOuvriersListe\(oRes\.error \|\| rRes\.error \? null/);
  assert.match(page, /n'a pas de ressource planning active/);
});

test("14. façade front du module pur", () => {
  assert.match(lire("src/Renovation/ressourcesOuvriersManquantes.js"), /export \* from "\.\/ressourcesOuvriersManquantes\.mjs"/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`✓ ${nom}`); }
  catch (e) { ko++; console.error(`✗ ${nom}\n  ${e.message}`); }
}
if (ko) { console.error(`\n${ko} échec(s) sur ${cas.length}`); process.exit(1); }
console.log(`\n${cas.length} vérifications OK`);
