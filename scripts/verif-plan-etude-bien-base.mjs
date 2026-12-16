#!/usr/bin/env node
// Vérifie la migration 20261216120000_division_etudes_bien_invest.sql (projet
// visite-terrain-plan-decoupe, tâche 5 : étude de découpe d'un bien AVANT
// l'achat) sur un VRAI PostgreSQL embarqué (PGlite, en mémoire).
//
// Même méthode que scripts/verif-division-tables.mjs : le minimum du schéma de
// production est reconstruit ici (rôles Supabase, auth.jwt() / auth.uid(),
// public.chantiers, public.invest_biens réduite à sa clé, fonctions
// est_collaborateur_actif() / est_ouvrier() simplifiées), puis on applique la
// migration de Profero Plan (20261209132742_division_batiments.sql) telle
// qu'elle est en production, une étude existante, et enfin la nouvelle
// migration.
//
// Contrôles :
//   1. lecture du fichier : ne touche que division_etudes ; ni drop de table,
//      ni policy, ni grant / revoke, ni fonction, ni security definer, ni
//      écriture de données, ni stockage ; aucune cascade ;
//   2. l'étude existante est inchangée (mêmes valeurs, invest_bien_id vide) ;
//   3. étude avec le seul bien : acceptée ; ni chantier ni bien : refusée ;
//      les deux : acceptée ; bien inconnu : refusé ; bien qui a une étude :
//      non supprimable ;
//   4. droits : policies de toutes les tables division_* identiques avant /
//      après (profero_collaborateurs_seulement RESTRICTIVE toujours là) ;
//      ouvrier et compte sans fiche refusés pour une étude de bien ;
//   5. retour arrière : refusé tant qu'une étude n'a que le bien ; ensuite
//      structure identique à celle d'avant la migration.
// Données : fictives, générées ici. Aucun réseau, aucune base Supabase.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-plan-etude-bien-base.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const DIVISION = lire("supabase/migrations/20261209132742_division_batiments.sql");
const MIGRATION = lire("supabase/migrations/20261216120000_division_etudes_bien_invest.sql");
const ROLLBACK = lire("sql/202612_division_etudes_bien_invest_rollback.sql");
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };
const sansCommentaires = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

// ── 1. Lecture du fichier ───────────────────────────────────────────────────
{
  const t = sansCommentaires(MIGRATION).toLowerCase();
  ok(!/\bdrop\s+(table|policy|function|trigger|view|index|schema)\b/.test(t), "migration : aucun drop de table, policy, fonction, déclencheur, vue ou index");
  ok(!/\bpolicy\b/.test(t) && !/\bgrant\b/.test(t) && !/\brevoke\b/.test(t), "migration : aucune policy, aucun grant / revoke (droits inchangés)");
  ok(!t.includes("security definer") && !/create\s+(or\s+replace\s+)?function/.test(t) && !/\btrigger\b/.test(t), "migration : aucune fonction, aucun déclencheur, aucun security definer");
  ok(!/\binsert\s+into\b/.test(t) && !/\bupdate\s+public\./.test(t) && !/\bdelete\s+from\b/.test(t) && !/\btruncate\b/.test(t), "migration : aucune écriture de données");
  ok(!t.includes("storage.") && !/\bcascade\b/.test(t), "migration : aucun stockage, aucune cascade");
  const alters = [...t.matchAll(/alter\s+table\s+([a-z_.]+)/g)].map((m) => m[1]);
  ok(alters.length > 0 && alters.every((a) => a === "public.division_etudes"), `migration : seule division_etudes est modifiée (${alters.length} alter)`);
  ok(/add column invest_bien_id uuid references public\.invest_biens\(id\) on delete restrict/.test(t), "migration : invest_bien_id uuid → invest_biens(id), on delete restrict");
  ok(/alter column chantier_id drop not null/.test(t), "migration : chantier_id devient facultatif");
  ok(/check \(chantier_id is not null or invest_bien_id is not null\)/.test(t), "migration : au moins un rattachement (chantier ou bien)");
  ok(/retour arri[eè]re/i.test(MIGRATION) && /16\/12\/2026/.test(MIGRATION) && /select count\(\*\) from public\.division_etudes;\s+-- 1/.test(MIGRATION),
    "en-tête : décision datée, retour arrière, comptes attendus avant (1 étude)");
}

// ── Base embarquée ──────────────────────────────────────────────────────────
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  grant usage on schema auth, public to anon, authenticated, service_role;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  create function public.est_collaborateur_actif() returns boolean language sql stable as $$
    select coalesce((auth.jwt() ->> 'collaborateur')::boolean, false) $$;
  create function public.est_ouvrier() returns boolean language sql stable as $$
    select coalesce(auth.jwt() ->> 'role_metier', '') = 'ouvrier' $$;
  grant execute on function public.est_collaborateur_actif(), public.est_ouvrier() to authenticated;
  create table public.chantiers (id text primary key, nom text);
  alter table public.chantiers enable row level security;
  create policy lecture on public.chantiers for select to authenticated using (true);
  grant select on public.chantiers to authenticated;
  -- invest_biens : clé uuid comme en production (sql/202611_invest_schema_origine_description.sql).
  create table public.invest_biens (id uuid primary key default gen_random_uuid(), reference_interne text);
  alter table public.invest_biens enable row level security;
  create policy lecture on public.invest_biens for select to authenticated using (true);
  grant select on public.invest_biens to authenticated;
  insert into public.chantiers values ('CH-1', 'Chantier fictif 1');
  insert into public.invest_biens values ('11111111-1111-4111-8111-111111111111', 'BIEN-FICTIF-1'),
                                         ('22222222-2222-4222-8222-222222222222', 'BIEN-FICTIF-2');
`);
await db.exec(DIVISION);
ok(true, "migration Profero Plan (20261209132742) appliquée telle qu'en production");
// L'étude existante en production (1 ligne, rattachée à un chantier) : reproduite fictivement.
await db.exec(`insert into public.division_etudes (id, chantier_id, nom, adresse) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'CH-1', 'Étude fictive existante', '1 rue fictive')`);

const structure = async () => JSON.stringify((await db.query(`
  select 'col' k, column_name n, data_type || ':' || is_nullable d from information_schema.columns
   where table_schema = 'public' and table_name = 'division_etudes'
  union all select 'contrainte', conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.division_etudes'::regclass
  union all select 'index', indexname, indexdef from pg_indexes where tablename = 'division_etudes'
  order by 1, 2`)).rows);
const policies = async () => JSON.stringify((await db.query(`select tablename, policyname, permissive, cmd, roles::text, qual, with_check
  from pg_policies where tablename like 'division%' order by 1, 2`)).rows);
const droits = async () => JSON.stringify((await db.query(`select relname, relacl::text, relrowsecurity from pg_class
  where relname like 'division%' and relkind = 'r' order by 1`)).rows);
const fonctions = async () => JSON.stringify((await db.query(`select proname, md5(prosrc), prosecdef from pg_proc
  where proname like 'division%' order by 1`)).rows);
const declencheurs = async () => JSON.stringify((await db.query(`select tgname, tgrelid::regclass::text from pg_trigger
  where not tgisinternal order by 1`)).rows);
const ligneExistante = async () => (await db.query(`select id, chantier_id, nom, adresse, created_at, updated_at, cree_par
  from public.division_etudes where id = 'aaaaaaaa-0000-4000-8000-000000000001'`)).rows[0];

const avant = { structure: await structure(), policies: await policies(), droits: await droits(), fonctions: await fonctions(),
  declencheurs: await declencheurs(), ligne: JSON.stringify(await ligneExistante()) };
ok((await db.query(`select count(*)::int n from public.division_etudes`)).rows[0].n === 1, "avant : 1 étude, rattachée à un chantier");

await db.exec(MIGRATION);
ok(true, "nouvelle migration appliquée sans erreur");

// ── 2. Existant inchangé ────────────────────────────────────────────────────
ok(JSON.stringify(await ligneExistante()) === avant.ligne, "étude existante : chantier, nom, adresse, dates, auteur inchangés");
ok((await db.query(`select invest_bien_id from public.division_etudes where id = 'aaaaaaaa-0000-4000-8000-000000000001'`)).rows[0].invest_bien_id === null,
  "étude existante : invest_bien_id vide");
ok((await db.query(`select count(*)::int n from public.division_etudes`)).rows[0].n === 1, "après : toujours 1 étude");
{
  const cols = (await db.query(`select column_name, data_type, is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'division_etudes' and column_name in ('chantier_id', 'invest_bien_id') order by 1`)).rows;
  ok(cols[0].column_name === "chantier_id" && cols[0].is_nullable === "YES" && cols[1].data_type === "uuid" && cols[1].is_nullable === "YES",
    "colonnes : chantier_id facultatif, invest_bien_id uuid facultatif");
  const fk = (await db.query(`select confrelid::regclass::text cible, confdeltype from pg_constraint
    where conrelid = 'public.division_etudes'::regclass and contype = 'f' and conkey = array[(select attnum from pg_attribute
      where attrelid = 'public.division_etudes'::regclass and attname = 'invest_bien_id')]::int2[]`)).rows;
  ok(fk.length === 1 && fk[0].cible === "invest_biens" && fk[0].confdeltype === "r", "invest_bien_id → invest_biens(id), on delete restrict");
  ok((await db.query(`select 1 from pg_indexes where indexname = 'division_etudes_invest_bien_idx'`)).rows.length === 1, "index division_etudes_invest_bien_idx présent");
}

// ── Sessions fictives ───────────────────────────────────────────────────────
const JETONS = {
  bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "commercial" },
  ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
  sans_fiche: { sub: "00000000-0000-0000-0000-0000000000c1", collaborateur: false, role_metier: "conducteur" },
};
async function en(qui, sql, params = []) {
  return db.transaction(async (tx) => {
    if (qui === "postgres") return tx.query(sql, params);
    await tx.exec(`set local role ${qui === "anon" ? "anon" : "authenticated"};`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(JETONS[qui] || {})]);
    return tx.query(sql, params);
  });
}
async function refuse(qui, sql, params, motif) {
  try { await en(qui, sql, params); } catch (e) { if (!motif || motif.test(e.message)) return e.message; throw e; }
  throw new Error(`aurait dû être refusé : ${sql}`);
}
const un = async (qui, sql, params) => (await en(qui, sql, params)).rows[0];
const B1 = "11111111-1111-4111-8111-111111111111", B2 = "22222222-2222-4222-8222-222222222222";

// ── 3. Rattachements ────────────────────────────────────────────────────────
const eb = await un("bureau", `insert into public.division_etudes (invest_bien_id, nom) values ($1, 'Découpe — BIEN-FICTIF-1') returning id, chantier_id, invest_bien_id, cree_par`, [B1]);
ok(eb.id && eb.chantier_id === null && eb.invest_bien_id === B1 && eb.cree_par === JETONS.bureau.sub, "étude avec le seul bien (avant achat) : acceptée, auteur = utilisateur connecté");
await refuse("bureau", `insert into public.division_etudes (nom) values ('Ni chantier ni bien')`, [], /division_etudes_rattachement/);
ok(true, "étude sans chantier ni bien : refusée (division_etudes_rattachement)");
const e2 = await un("bureau", `insert into public.division_etudes (chantier_id, invest_bien_id, nom) values ('CH-1', $1, 'Les deux') returning id`, [B2]);
ok(!!e2.id, "étude avec chantier ET bien : acceptée");
await refuse("bureau", `insert into public.division_etudes (invest_bien_id, nom) values ('33333333-3333-4333-8333-333333333333', 'x')`, [], /foreign key/);
ok(true, "bien inconnu : refusé (clé étrangère)");
await refuse("bureau", `update public.division_etudes set invest_bien_id = null where id = $1`, [eb.id], /division_etudes_rattachement/);
ok(true, "retirer le bien d'une étude qui n'a pas de chantier : refusé");
await en("bureau", `update public.division_etudes set chantier_id = 'CH-1' where id = $1`, [eb.id]);
ok((await un("bureau", `select chantier_id, invest_bien_id from public.division_etudes where id = $1`, [eb.id])).chantier_id === "CH-1",
  "le bien devient une opération : l'étude reçoit son chantier et garde le lien avec le bien");
await en("bureau", `update public.division_etudes set chantier_id = null where id = $1`, [eb.id]);
await refuse("postgres", `delete from public.invest_biens where id = $1`, [B1], /foreign key/);
ok(true, "bien qui a une étude : suppression refusée (on delete restrict)");
const lus = (await en("bureau", `select id from public.division_etudes where invest_bien_id = $1`, [B1])).rows;
ok(lus.length === 1 && lus[0].id === eb.id, "lecture des études d'un bien (filtre invest_bien_id) par le bureau");

// ── 4. Droits ───────────────────────────────────────────────────────────────
ok((await policies()) === avant.policies, "policies de toutes les tables division_* identiques avant / après");
ok((await droits()) === avant.droits, "droits (grant) et RLS des tables division_* identiques avant / après");
ok((await fonctions()) === avant.fonctions, "fonctions division_* identiques (aucune nouvelle, aucune security definer)");
ok((await declencheurs()) === avant.declencheurs, "déclencheurs identiques");
{
  const p = (await db.query(`select permissive, cmd, roles::text roles, qual from pg_policies
    where tablename = 'division_etudes' and policyname = 'profero_collaborateurs_seulement'`)).rows[0];
  ok(p && p.permissive === "RESTRICTIVE" && p.cmd === "ALL" && p.roles === "{authenticated}" && /est_collaborateur_actif\(\)/.test(p.qual),
    "division_etudes : policy RESTRICTIVE profero_collaborateurs_seulement toujours présente");
  const toutes = (await db.query(`select c.relname from pg_class c where c.relname like 'division%' and c.relkind = 'r'
    and not exists (select 1 from pg_policies p where p.tablename = c.relname and p.policyname = 'profero_collaborateurs_seulement' and p.permissive = 'RESTRICTIVE')`)).rows;
  ok(toutes.length === 0, "les 20 tables division_* portent profero_collaborateurs_seulement (RESTRICTIVE)");
}
await refuse("ouvrier", `insert into public.division_etudes (invest_bien_id, nom) values ($1, 'x')`, [B2], /row-level security/);
ok(true, "ouvrier : création d'une étude de bien refusée");
await refuse("sans_fiche", `insert into public.division_etudes (invest_bien_id, nom) values ($1, 'x')`, [B2], /row-level security/);
ok(true, "compte sans fiche collaborateur : création refusée");
ok((await en("ouvrier", `select id from public.division_etudes where invest_bien_id is not null`)).rows.length === 0, "ouvrier : aucune étude de bien visible");

// ── 5. Retour arrière ───────────────────────────────────────────────────────
let refuseRetour = false;
try { await db.transaction(async (tx) => { await tx.exec(ROLLBACK); }); } catch (e) { refuseRetour = /null/i.test(e.message); }
ok(refuseRetour, "retour arrière refusé tant qu'une étude n'a que le bien (rien n'est changé)");
ok((await db.query(`select count(*)::int n from public.division_etudes where chantier_id is null`)).rows[0].n === 1, "… et l'étude du bien est toujours là");
await db.exec(`delete from public.division_etudes where chantier_id is null; delete from public.division_etudes where nom = 'Les deux';`);
await db.exec(ROLLBACK);
ok((await structure()) === avant.structure, "retour arrière : structure de division_etudes identique à celle d'avant");
ok((await policies()) === avant.policies && (await droits()) === avant.droits, "retour arrière : policies et droits identiques");
ok(JSON.stringify(await ligneExistante()) === avant.ligne, "retour arrière : étude existante intacte");

console.log(`verif-plan-etude-bien-base : OK (${nb} contrôles)`);
