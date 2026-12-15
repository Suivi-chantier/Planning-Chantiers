#!/usr/bin/env node
// scripts/verif-invest-consultations-urgence-base.mjs — Migration
// 20261215170000_invest_consultations_urgence.sql sur un VRAI PostgreSQL
// (PGlite, en mémoire) : droits réellement ouverts par le journal des
// consultations d'urgence (projet docs/projets/crm-rigueur-commerciaux.md,
// tâche 3b).
//
// Banc : rôles anon / authenticated / service_role, auth.email() lue dans le
// JWT comme Supabase, invest_role_courant() et est_collaborateur_actif()
// reproduites (mêmes règles : rôle Invest d'un utilisateur actif ; population
// client_invest exclue), planning_config (clé unique).
//
// Contrôles : le commercial inscrit SES consultations (et pas celles d'un
// autre), ne relit pas le journal, ne modifie ni n'efface rien ; admin et
// direction lisent ; conseiller, comptable, client et anon : rien ; motif
// obligatoire ; date de bascule initiale insérée sans écraser un réglage
// existant. Données fictives.
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-consultations-urgence-base.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION = readFileSync(join(racine, "supabase/migrations/20261215170000_invest_consultations_urgence.sql"), "utf8");

const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

const BANC = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.email() returns text language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')::text
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

create table public.utilisateurs (id uuid primary key default gen_random_uuid(), email text, nom text, role text, actif boolean, branches jsonb);
insert into public.utilisateurs (email, nom, role, actif, branches) values
  ('tom@test.fr', 'Tom (fictif)', 'commercial', true, '["invest"]'),
  ('ben@test.fr', 'Ben (fictif)', 'commercial', true, '["invest"]'),
  ('admin@test.fr', 'Admin (fictif)', 'admin', true, '["renovation","invest"]'),
  ('dir@test.fr', 'Direction (fictif)', 'direction', true, '["invest"]'),
  ('cons@test.fr', 'Conseiller (fictif)', 'conseiller', true, '["invest"]'),
  ('compta@test.fr', 'Comptable (fictif)', 'comptable', true, '["invest"]'),
  ('ancien@test.fr', 'Ancien (fictif)', 'commercial', false, '["invest"]');

create function public.invest_role_courant() returns text language sql stable security definer set search_path to 'public' as $$
  select u.role from public.utilisateurs u
  where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'
  limit 1;
$$;
create function public.est_collaborateur_actif() returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(auth.jwt() ->> 'profero_population', '') is distinct from 'client_invest'
     and exists (select 1 from public.utilisateurs u where lower(u.email) = lower(auth.email()) and u.actif is true);
$$;
grant execute on function public.invest_role_courant() to authenticated;
grant execute on function public.est_collaborateur_actif() to authenticated;

create table public.planning_config (key text primary key, value jsonb not null, updated_at timestamptz default now());
`;

async function nouvelleBase({ reglageExistant = null } = {}) {
  const db = new PGlite();
  await db.exec(BANC);
  if (reglageExistant) await db.query(`insert into public.planning_config (key, value) values ('invest_blocage_commerciaux', $1::jsonb)`, [JSON.stringify(reglageExistant)]);
  await db.exec(MIGRATION);
  return db;
}

async function sous(db, role, claims, sql, params = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`select set_config('role', $1, true)`, [role]);
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role, ...(claims || {}) })]);
      const r = await tx.query(sql, params);
      return { rows: r.rows, n: r.affectedRows ?? r.rows.length, erreur: null };
    });
  } catch (e) {
    return { rows: [], n: 0, erreur: e };
  }
}
const en = (db, email, sql, p) => sous(db, "authenticated", { email }, sql, p);
const refuse = (r) => { assert.ok(r.erreur, "devait être refusé"); assert.match(`${r.erreur.code} ${r.erreur.message}`, /42501|row-level security|permission denied/i); };

const INSERT = `insert into public.invest_consultations_urgence (fiche_type, fiche_id, fiche_nom, motif, auteur_nom)
  values ('prospect', '00000000-0000-0000-0000-0000000000aa', 'Prospect fictif', 'Client au téléphone', 'Tom (fictif)')`;
const compte = async (db) => Number((await db.query(`select count(*)::int as n from public.invest_consultations_urgence`)).rows[0].n);

let n = 0;
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

test("le commercial inscrit sa consultation ; l'auteur est son e-mail de connexion", async () => {
  const db = await nouvelleBase();
  const r = await en(db, "tom@test.fr", INSERT);
  assert.equal(r.erreur, null, r.erreur?.message);
  const l = (await db.query(`select auteur_email, fiche_type, motif from public.invest_consultations_urgence`)).rows;
  assert.deepEqual(l, [{ auteur_email: "tom@test.fr", fiche_type: "prospect", motif: "Client au téléphone" }]);
});
test("le commercial ne peut pas inscrire au nom d'un autre", async () => {
  const db = await nouvelleBase();
  refuse(await en(db, "tom@test.fr", `insert into public.invest_consultations_urgence (auteur_email, fiche_type, fiche_id, motif) values ('ben@test.fr', 'client', gen_random_uuid(), 'Pour voir')`));
  assert.equal(await compte(db), 0);
});
test("le commercial ne relit pas le journal, ne le modifie pas, ne l'efface pas", async () => {
  const db = await nouvelleBase();
  await en(db, "tom@test.fr", INSERT);
  assert.equal((await en(db, "tom@test.fr", `select * from public.invest_consultations_urgence`)).rows.length, 0);
  refuse(await en(db, "tom@test.fr", `update public.invest_consultations_urgence set motif = 'Autre motif'`));
  refuse(await en(db, "tom@test.fr", `delete from public.invest_consultations_urgence`));
  assert.equal(await compte(db), 1);
});
test("admin et direction lisent ; ils ne modifient ni n'effacent", async () => {
  const db = await nouvelleBase();
  await en(db, "tom@test.fr", INSERT);
  for (const email of ["admin@test.fr", "dir@test.fr"]) {
    assert.equal((await en(db, email, `select * from public.invest_consultations_urgence`)).rows.length, 1, email);
    refuse(await en(db, email, `update public.invest_consultations_urgence set motif = 'Autre motif'`));
    refuse(await en(db, email, `delete from public.invest_consultations_urgence`));
  }
  assert.equal(await compte(db), 1);
});
test("seul un commercial actif inscrit (admin, conseiller, ancien commercial : refusé)", async () => {
  const db = await nouvelleBase();
  for (const email of ["admin@test.fr", "cons@test.fr", "ancien@test.fr", "inconnu@test.fr"]) refuse(await en(db, email, INSERT));
  assert.equal(await compte(db), 0);
});
test("conseiller, comptable : ne lisent rien ; anon : refusé ; population client : refusée", async () => {
  const db = await nouvelleBase();
  await en(db, "tom@test.fr", INSERT);
  for (const email of ["cons@test.fr", "compta@test.fr"]) assert.equal((await en(db, email, `select * from public.invest_consultations_urgence`)).rows.length, 0, email);
  refuse(await sous(db, "anon", {}, `select * from public.invest_consultations_urgence`));
  refuse(await sous(db, "anon", {}, INSERT));
  refuse(await sous(db, "authenticated", { email: "tom@test.fr", profero_population: "client_invest" }, INSERT));
  assert.equal((await sous(db, "authenticated", { email: "admin@test.fr", profero_population: "client_invest" }, `select * from public.invest_consultations_urgence`)).rows.length, 0);
});
test("motif obligatoire (5 caractères utiles minimum) et type de fiche contrôlé", async () => {
  const db = await nouvelleBase();
  const court = await en(db, "tom@test.fr", `insert into public.invest_consultations_urgence (fiche_type, fiche_id, motif) values ('prospect', gen_random_uuid(), '  ab ')`);
  assert.ok(court.erreur); assert.match(court.erreur.message, /invest_consultations_urgence_motif/);
  const type = await en(db, "tom@test.fr", `insert into public.invest_consultations_urgence (fiche_type, fiche_id, motif) values ('bien', gen_random_uuid(), 'Client au téléphone')`);
  assert.ok(type.erreur); assert.match(type.erreur.message, /invest_consultations_urgence_type/);
});
test("date de bascule initiale : 04/01/2027 insérée ; un réglage existant n'est pas écrasé", async () => {
  const db = await nouvelleBase();
  assert.deepEqual((await db.query(`select value from public.planning_config where key = 'invest_blocage_commerciaux'`)).rows[0].value, { date_bascule: "2027-01-04" });
  const db2 = await nouvelleBase({ reglageExistant: { date_bascule: "2027-02-01" } });
  assert.deepEqual((await db2.query(`select value from public.planning_config where key = 'invest_blocage_commerciaux'`)).rows[0].value, { date_bascule: "2027-02-01" });
});
test("policies posées : 1 RESTRICTIVE + 2 permissives, aucune pour UPDATE / DELETE", async () => {
  const db = await nouvelleBase();
  const p = (await db.query(`select polname, polpermissive, polcmd from pg_policy where polrelid = 'public.invest_consultations_urgence'::regclass order by polname`)).rows;
  assert.deepEqual(p.map((x) => [x.polname, x.polpermissive, x.polcmd]), [
    ["invest_consultations_urgence_inscription", true, "a"],
    ["invest_consultations_urgence_lecture_direction", true, "r"],
    ["profero_collaborateurs_seulement", false, "*"],
  ]);
});

for (const [nom, fn] of cas) {
  await fn();
  n++;
  console.log(`  ✓ ${nom}`);
}
console.log(`\n${n} vérifications OK`);
