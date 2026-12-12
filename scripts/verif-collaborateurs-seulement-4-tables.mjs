#!/usr/bin/env node
// Vérifie la migration 20261212100711_collaborateurs_seulement_4_tables sur une
// base fictive (PGlite, données fictives) : les 4 tables reçoivent la policy
// restrictive profero_collaborateurs_seulement ; un collaborateur actif lit
// toujours les 2 tables de coûts ; un compte connecté non collaborateur n'y
// lit plus rien ; anon n'a plus aucun droit sur les 2 tables de travail ; le
// retour arrière rend l'état d'avant.
//   npm install --no-save @electric-sql/pglite
//   node scripts/verif-collaborateurs-seulement-4-tables.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const MIGRATION = lire("supabase/migrations/20261212100711_collaborateurs_seulement_4_tables.sql");
const ROLLBACK = lire("sql/202612_collaborateurs_seulement_4_tables_rollback.sql");
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

const TABLES = ["facture_couts_chantiers", "avoirs_fournisseurs_imputations", "_tmp_import_combree", "planning_cells_sauvegarde_w51_20261211"];
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create table public.collab (actif boolean);
  insert into public.collab values (true);
  create function public.est_collaborateur_actif() returns boolean language sql stable
    as $$ select coalesce((select actif from public.collab limit 1), false) $$;
  grant execute on function public.est_collaborateur_actif() to anon, authenticated;
  grant select on public.collab to anon, authenticated;
`);
for (const t of TABLES) {
  await db.exec(`create table public.${t} (id int); insert into public.${t} values (1);
                 alter table public.${t} enable row level security;`);
}
// État de production du 12/12/2026.
for (const t of TABLES.slice(0, 2)) {
  await db.exec(`create policy lecture on public.${t} for select to authenticated using (true);
                 grant select on public.${t} to authenticated;`);
}
for (const t of TABLES.slice(2)) await db.exec(`grant all on public.${t} to anon, authenticated;`);

async function etat() {
  const r = await db.query(`select tablename, policyname, permissive from pg_policies where schemaname='public' order by 1,2`);
  const g = await db.query(`select table_name, grantee, privilege_type from information_schema.role_table_grants
    where table_schema='public' and grantee in ('anon','authenticated') order by 1,2,3`);
  return JSON.stringify([r.rows, g.rows]);
}
async function lignesVues(role, table) {
  await db.exec(`set role ${role}`);
  try { return (await db.query(`select count(*)::int n from public.${table}`)).rows[0].n; }
  catch { return "refusé"; }
  finally { await db.exec(`reset role`); }
}

const avant = await etat();
await db.exec(MIGRATION);

// 1. Policy restrictive sur les 4 tables.
const pols = (await db.query(`select tablename from pg_policies where policyname='profero_collaborateurs_seulement' and permissive='RESTRICTIVE'`)).rows.map((r) => r.tablename).sort();
assert.deepEqual(pols, [...TABLES].sort());
// 2. Collaborateur actif : lit toujours les tables de coûts.
for (const t of TABLES.slice(0, 2)) assert.equal(await lignesVues("authenticated", t), 1, t);
// 3. Compte connecté non collaborateur : ne lit plus rien.
await db.exec(`update public.collab set actif = false`);
for (const t of TABLES.slice(0, 2)) assert.equal(await lignesVues("authenticated", t), 0, t);
await db.exec(`update public.collab set actif = true`);
// 4. Tables de travail : aucun droit pour anon ni authenticated.
for (const t of TABLES.slice(2)) {
  assert.equal(await lignesVues("anon", t), "refusé", t);
  assert.equal(await lignesVues("authenticated", t), "refusé", t);
}
// 5. La migration ne supprime ni ne réécrit rien.
assert.doesNotMatch(MIGRATION.replace(/--.*$/gm, ""), /\b(drop|delete|update|truncate|alter\s+policy)\b/i);
// 6. Retour arrière : état d'avant.
await db.exec(ROLLBACK);
assert.equal(await etat(), avant);

console.log("OK — 4 tables réservées aux collaborateurs, lecture des collaborateurs inchangée, retour arrière fidèle.");
