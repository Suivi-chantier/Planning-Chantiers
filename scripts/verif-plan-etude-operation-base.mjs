#!/usr/bin/env node
// Vérifie la tâche 5a du projet visite-terrain-plan-decoupe : une étude de
// découpe est rattachée à un BIEN (Invest, avant l'achat) OU à une OPÉRATION
// (Réno), plus jamais à un chantier.
//
//   A. module pur src/Division/ecrans/rattachementEtude.mjs (liste en deux
//      groupes, lecture de la valeur choisie, étude qui suit bien ↔ opération) ;
//   B. migration 20261216141058_division_etudes_operation.sql sur un VRAI
//      PostgreSQL embarqué (PGlite, en mémoire) : même méthode que
//      scripts/verif-plan-etude-bien-base.mjs (minimum du schéma de production
//      reconstruit ici, migrations de Profero Plan appliquées telles qu'en
//      production, une étude existante sur un chantier, puis la migration) :
//      sauvegarde datée (1 ligne, RLS + profero_collaborateurs_seulement,
//      aucun droit), étude existante rattachée à l'opération de son chantier,
//      étude sur bien acceptée, sur opération acceptée, sans rattachement
//      refusée, avec les deux refusée, sur chantier seul refusée, policies et
//      droits des tables division_* inchangés, retour arrière ;
//   C. branchements : sélecteur « Bien ou opération », plus de création sur un
//      chantier, dossier de dépôt par étude, journal des mises à jour.
// Données : fictives, générées ici. Aucun réseau, aucune base Supabase.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-plan-etude-operation-base.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const DIVISION = lire("supabase/migrations/20261209132742_division_batiments.sql");
const BIEN = lire("supabase/migrations/20261216125301_division_etudes_bien_invest.sql");
const FICHIER_MIGRATION = "supabase/migrations/20261216141058_division_etudes_operation.sql";
const MIGRATION = lire(FICHIER_MIGRATION);
const ROLLBACK = lire("sql/202612_division_etudes_operation_rollback.sql");

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };
const sansCommentaires = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

// ── A. Module pur ───────────────────────────────────────────────────────────
const R = await import(pathToFileURL(join(racine, "src/Division/ecrans/rattachementEtude.mjs")).href);
{
  const SRC = lire("src/Division/ecrans/rattachementEtude.mjs");
  ok(!/supabase|\.from\(|fetch\(|Date\.now|new Date|Math\.random|window\.|localStorage|sessionStorage/.test(SRC), "rattachementEtude.mjs : module pur");
  ok(/export \* from "\.\/rattachementEtude\.mjs";/.test(lire("src/Division/ecrans/rattachementEtude.js")), "façade rattachementEtude.js");
  // exemple issu des tests, données fictives
  const biens = [
    { id: "b2", reference_interne: "REF-B", adresse: "2 rue Fictive", code_postal: "91000", ville: "Évry" },
    { id: "b1", reference_interne: "REF-A", adresse: "", ville: "" },
    { id: "b3", reference_interne: "REF-ARCHIVE", archive_le: "2026-12-01" },
  ];
  const operations = [
    { id: "op2", nom: "Opération Zeta", adresse: "9 avenue Fictive" },
    { id: "op1", nom: "Opération Alpha", adresse: "" },
    { id: "op3", nom: "Archivée", archive_le: "2026-12-01" },
  ];
  const g = R.groupesRattachement({ biens, operations });
  ok(g.length === 2 && g[0].groupe === "Biens Invest" && g[1].groupe === "Opérations Réno", "deux groupes : « Biens Invest » puis « Opérations Réno »");
  ok(JSON.stringify(g[0].options) === JSON.stringify([
    { valeur: "bien:b1", libelle: "REF-A" }, { valeur: "bien:b2", libelle: "REF-B — 2 rue Fictive, 91000 Évry" }]),
  "biens : non archivés, triés, libellé « référence — adresse »");
  ok(JSON.stringify(g[1].options) === JSON.stringify([
    { valeur: "operation:op1", libelle: "Opération Alpha" }, { valeur: "operation:op2", libelle: "Opération Zeta — 9 avenue Fictive" }]),
  "opérations : non archivées, triées, libellé « nom — adresse »");
  const vide = R.groupesRattachement({});
  ok(vide.length === 2 && vide.every((x) => x.options.length === 0), "listes absentes : deux groupes vides (l'écran dit pourquoi)");
  ok(JSON.stringify(R.lireRattachement("operation:op_auto_dépot-1")) === JSON.stringify({ type: "operation", id: "op_auto_dépot-1" })
    && JSON.stringify(R.lireRattachement("bien:b1")) === JSON.stringify({ type: "bien", id: "b1" }),
  "valeur lue : type et identifiant (accents et tirets conservés)");
  ok(R.lireRattachement("") === null && R.lireRattachement("chantier:CH-1") === null && R.lireRattachement("bien:") === null,
    "valeur vide, chantier ou incomplète : aucun rattachement");
  ok(R.valeurRattachement("chantier", "CH-1") === "" && R.valeurRattachement("bien", "b1") === "bien:b1", "plus de valeur « chantier »");
  ok(JSON.stringify(R.champsRattachement({ type: "bien", id: "b1" })) === JSON.stringify({ invest_bien_id: "b1" })
    && JSON.stringify(R.champsRattachement({ type: "operation", id: "op1" })) === JSON.stringify({ operation_id: "op1" })
    && R.champsRattachement({ type: "chantier", id: "CH-1" }) === null && R.champsRattachement(null) === null,
  "création : exactement une colonne écrite (bien ou opération), jamais un chantier");
  ok(JSON.stringify(R.rattachementDeLEtude({ invest_bien_id: "b1", operation_id: null, chantier_id: "CH-1" })) === JSON.stringify({ type: "bien", id: "b1" })
    && JSON.stringify(R.rattachementDeLEtude({ operation_id: "op1", chantier_id: "CH-1" })) === JSON.stringify({ type: "operation", id: "op1" })
    && R.rattachementDeLEtude({ chantier_id: "CH-1" }) === null,
  "rattachement d'une étude lu depuis invest_bien_id / operation_id (chantier_id ignoré)");
  ok(R.libelleRattachement({ type: "bien", id: "b2" }, { biens, operations }) === "bien « REF-B » (avant achat)"
    && R.libelleRattachement({ type: "operation", id: "op1" }, { biens, operations }) === "opération « Opération Alpha »"
    && R.libelleRattachement({ type: "operation", id: "inconnue" }, { biens, operations }) === "opération archivée ou non visible"
    && R.libelleRattachement(null) === "sans bien ni opération",
  "libellés : bien, opération, introuvable dit comme tel (pas un nom inventé)");
  ok(JSON.stringify(R.ciblesEtudes({ type: "operation", id: "op1" }, { bienDeLOperation: "b1" })) === JSON.stringify({ bienIds: ["b1"], operationIds: ["op1"] }),
    "opération issue d'un bien : ses études + celles du bien");
  ok(JSON.stringify(R.ciblesEtudes({ type: "bien", id: "b1" }, { operationsDuBien: ["op1", "op1", ""] })) === JSON.stringify({ bienIds: ["b1"], operationIds: ["op1"] }),
    "bien devenu opération : ses études + celles de l'opération, sans doublon");
  ok(JSON.stringify(R.ciblesEtudes({ type: "operation", id: "op2" }, {})) === JSON.stringify({ bienIds: [], operationIds: ["op2"] }),
    "opération sans bien : ses seules études");
  ok(R.memeRattachement({ type: "bien", id: "b1" }, { type: "bien", id: "b1" }) && !R.memeRattachement({ type: "bien", id: "b1" }, { type: "operation", id: "b1" }),
    "comparaison de rattachements");
}

// ── B. Migration sur base embarquée ─────────────────────────────────────────
{
  const t = sansCommentaires(MIGRATION).toLowerCase();
  ok(!/security definer/.test(t) && !/create\s+(or\s+replace\s+)?function/.test(t) && !/\btrigger\b/.test(t) && !t.includes("storage."),
    "migration : aucune fonction, aucun déclencheur, aucun security definer, aucun stockage");
  const policies = [...t.matchAll(/create policy\s+([a-z0-9_]+)\s+on\s+([a-z0-9_.]+)/g)].map((m) => `${m[1]} ${m[2]}`);
  ok(policies.length === 1 && policies[0] === "profero_collaborateurs_seulement public.division_etudes_sauvegarde_20261216",
    "migration : une seule policy, profero_collaborateurs_seulement sur la table de sauvegarde");
  ok(!/\bgrant\b/.test(t) && /revoke all on public\.division_etudes_sauvegarde_20261216 from public, anon, authenticated/.test(t), "migration : aucun grant, sauvegarde fermée à anon / authenticated");
  ok(!/\bdrop\s+(table|policy|function|column|index)\b/.test(t) && !/\bdelete\s+from\b/.test(t) && !/\btruncate\b/.test(t), "migration : aucune suppression (table, colonne, policy, ligne)");
  ok(/add column operation_id text references public\.operations\(id\) on update cascade on delete restrict/.test(t), "migration : operation_id → operations(id), on delete restrict");
  ok(/check \(num_nonnulls\(invest_bien_id, operation_id\) = 1\)/.test(t), "migration : exactement un rattachement (bien ou opération)");
  ok(t.indexOf("create table public.division_etudes_sauvegarde_20261216") < t.indexOf("update public.division_etudes"), "migration : sauvegarde créée avant la réécriture");
  ok(/16\/12\/2026/.test(MIGRATION) && /retour arri[eè]re/i.test(MIGRATION) && /where invest_bien_id is null;\s+-- 1 \(lignes réécrites\)/.test(MIGRATION),
    "en-tête : décision datée, retour arrière, lignes réécrites attendues (1)");
}

const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);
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
  -- invest_biens : clé uuid comme en production.
  create table public.invest_biens (id uuid primary key default gen_random_uuid(), reference_interne text);
  alter table public.invest_biens enable row level security;
  create policy lecture on public.invest_biens for select to authenticated using (true);
  grant select on public.invest_biens to authenticated;
  -- operations / chantiers : clés text comme en production (chantiers.operation_id obligatoire).
  create table public.operations (id text primary key, nom text, invest_bien_id uuid references public.invest_biens(id), archive_le timestamptz);
  alter table public.operations enable row level security;
  create policy lecture on public.operations for select to authenticated using (true);
  grant select on public.operations to authenticated;
  create table public.chantiers (id text primary key, nom text, operation_id text not null references public.operations(id) on update cascade);
  alter table public.chantiers enable row level security;
  create policy lecture on public.chantiers for select to authenticated using (true);
  grant select on public.chantiers to authenticated;
  insert into public.invest_biens values ('11111111-1111-4111-8111-111111111111', 'BIEN-FICTIF-1'),
                                         ('22222222-2222-4222-8222-222222222222', 'BIEN-FICTIF-2');
  insert into public.operations values ('op_auto_dépôt-fictif', 'OPÉRATION FICTIVE', null, null),
                                       ('OP-ISSUE-DU-BIEN', 'Opération issue du bien fictif 1', '11111111-1111-4111-8111-111111111111', null);
  insert into public.chantiers values ('dépôt-fictif', 'CHANTIER FICTIF', 'op_auto_dépôt-fictif'),
                                      ('CH-2', 'Logement fictif 2', 'op_auto_dépôt-fictif');
`);
await db.exec(DIVISION);
await db.exec(BIEN);
ok(true, "migrations Profero Plan (20261209132742, 20261216125301) appliquées telles qu'en production");
// L'étude existante en production (1 ligne, rattachée à un chantier) : reproduite fictivement.
const ID_TEST = "aaaaaaaa-0000-4000-8000-000000000001";
await db.exec(`insert into public.division_etudes (id, chantier_id, nom, adresse, notes) values
  ('${ID_TEST}', 'dépôt-fictif', 'Étude fictive existante', '1 rue fictive', 'note fictive')`);
const ligne = async () => (await db.query(`select id, chantier_id, invest_bien_id, nom, adresse, notes, juridiction, archivee_le, cree_par, created_at
  from public.division_etudes where id = $1`, [ID_TEST])).rows[0];

const policies = async () => JSON.stringify((await db.query(`select tablename, policyname, permissive, cmd, roles::text, qual, with_check
  from pg_policies where tablename like 'division%' and tablename not like '%sauvegarde%' order by 1, 2`)).rows);
const droits = async () => JSON.stringify((await db.query(`select relname, relacl::text, relrowsecurity from pg_class
  where relname like 'division%' and relname not like '%sauvegarde%' and relkind = 'r' order by 1`)).rows);
const fonctions = async () => JSON.stringify((await db.query(`select proname, md5(prosrc), prosecdef from pg_proc order by 1, 2`)).rows);
const declencheurs = async () => JSON.stringify((await db.query(`select tgname, tgrelid::regclass::text from pg_trigger where not tgisinternal order by 1`)).rows);
const structure = async () => JSON.stringify((await db.query(`
  select 'col' k, column_name n, data_type || ':' || is_nullable d from information_schema.columns
   where table_schema = 'public' and table_name = 'division_etudes'
  union all select 'contrainte', conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.division_etudes'::regclass
  union all select 'index', indexname, indexdef from pg_indexes where tablename = 'division_etudes'
  order by 1, 2`)).rows);
const avant = { ligne: await ligne(), policies: await policies(), droits: await droits(), fonctions: await fonctions(),
  declencheurs: await declencheurs(), structure: await structure() };
ok((await db.query(`select count(*)::int n from public.division_etudes where invest_bien_id is null`)).rows[0].n === 1, "avant : 1 étude à réécrire (sur un chantier, sans bien)");

await db.exec(MIGRATION);
ok(true, "migration 20261216141058 appliquée sans erreur");

// Sauvegarde
{
  const s = (await db.query(`select * from public.division_etudes_sauvegarde_20261216`)).rows;
  ok(s.length === 1 && s[0].id === ID_TEST && s[0].chantier_id === "dépôt-fictif" && s[0].nom === avant.ligne.nom && s[0].notes === "note fictive" && s[0].sauvegarde_le,
    "sauvegarde datée : 1 ligne, copie complète de l'étude avant réécriture");
  const p = (await db.query(`select policyname, permissive, cmd, roles::text roles, qual, with_check from pg_policies
    where tablename = 'division_etudes_sauvegarde_20261216'`)).rows;
  ok(p.length === 1 && p[0].policyname === "profero_collaborateurs_seulement" && p[0].permissive === "RESTRICTIVE" && p[0].cmd === "ALL"
    && p[0].roles === "{authenticated}" && /est_collaborateur_actif\(\)/.test(p[0].qual) && /est_collaborateur_actif\(\)/.test(p[0].with_check),
  "sauvegarde : seule policy profero_collaborateurs_seulement (RESTRICTIVE, même modèle)");
  const rls = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = 'division_etudes_sauvegarde_20261216'`)).rows[0];
  ok(rls.relrowsecurity && !/anon=|authenticated=/.test(rls.acl || ""), "sauvegarde : RLS activée, aucun droit pour anon / authenticated");
}

// Étude existante
{
  const apres = await ligne();
  const op = (await db.query(`select operation_id from public.division_etudes where id = $1`, [ID_TEST])).rows[0].operation_id;
  ok(op === "op_auto_dépôt-fictif", "étude existante rattachée à l'opération de son chantier");
  ok(JSON.stringify({ ...apres }) === JSON.stringify({ ...avant.ligne }), "étude existante : chantier (historique), nom, adresse, notes, auteur, date de création inchangés");
  ok((await db.query(`select count(*)::int n from public.division_etudes`)).rows[0].n === 1, "après : toujours 1 étude, aucune supprimée");
  ok((await db.query(`select count(*)::int n from public.division_etudes where num_nonnulls(invest_bien_id, operation_id) <> 1`)).rows[0].n === 0,
    "après : toutes les études ont exactement un rattachement");
  const fk = (await db.query(`select confrelid::regclass::text cible, confdeltype, confupdtype from pg_constraint
    where conrelid = 'public.division_etudes'::regclass and contype = 'f' and conkey = array[(select attnum from pg_attribute
      where attrelid = 'public.division_etudes'::regclass and attname = 'operation_id')]::int2[]`)).rows;
  ok(fk.length === 1 && fk[0].cible === "operations" && fk[0].confdeltype === "r" && fk[0].confupdtype === "c", "operation_id → operations(id) : on delete restrict, on update cascade");
  ok((await db.query(`select 1 from pg_indexes where indexname = 'division_etudes_operation_idx'`)).rows.length === 1, "index division_etudes_operation_idx présent");
}

// Sessions fictives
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

// Rattachements
const eb = await un("bureau", `insert into public.division_etudes (invest_bien_id, nom) values ($1, 'Découpe — BIEN-FICTIF-1') returning id, chantier_id, operation_id, cree_par`, [B1]);
ok(eb.id && eb.chantier_id === null && eb.operation_id === null && eb.cree_par === JETONS.bureau.sub, "étude sur un bien : acceptée (sans chantier)");
const eo = await un("bureau", `insert into public.division_etudes (operation_id, nom) values ('OP-ISSUE-DU-BIEN', 'Découpe opération') returning id, chantier_id, invest_bien_id`);
ok(eo.id && eo.chantier_id === null && eo.invest_bien_id === null, "étude sur une opération : acceptée (sans chantier)");
await refuse("bureau", `insert into public.division_etudes (nom) values ('Sans rattachement')`, [], /division_etudes_rattachement/);
ok(true, "étude sans bien ni opération : refusée");
await refuse("bureau", `insert into public.division_etudes (invest_bien_id, operation_id, nom) values ($1, 'OP-ISSUE-DU-BIEN', 'Les deux')`, [B2], /division_etudes_rattachement/);
ok(true, "étude sur un bien ET une opération : refusée");
await refuse("bureau", `insert into public.division_etudes (chantier_id, nom) values ('CH-2', 'Chantier seul')`, [], /division_etudes_rattachement/);
ok(true, "étude sur un chantier seul : refusée (plus jamais de nouvelle étude sur un chantier)");
await refuse("bureau", `insert into public.division_etudes (operation_id, nom) values ('OP-INCONNUE', 'x')`, [], /foreign key/);
ok(true, "opération inconnue : refusée (clé étrangère)");
await refuse("bureau", `update public.division_etudes set operation_id = null where id = $1`, [eo.id], /division_etudes_rattachement/);
ok(true, "retirer l'opération d'une étude : refusé");
await refuse("postgres", `delete from public.operations where id = 'OP-ISSUE-DU-BIEN'`, [], /division_etudes/);
ok(true, "opération qui a une étude : suppression refusée (on delete restrict)");
await en("postgres", `update public.operations set id = 'OP-RENOMMEE' where id = 'OP-ISSUE-DU-BIEN'`);
ok((await un("bureau", `select operation_id from public.division_etudes where id = $1`, [eo.id])).operation_id === "OP-RENOMMEE", "renommage de l'opération suivi par l'étude (on update cascade)");
// L'étude suit bien ↔ opération : lectures faites par l'écran (bien de l'opération, opérations du bien).
{
  const bien = (await un("bureau", `select invest_bien_id from public.operations where id = 'OP-RENOMMEE'`)).invest_bien_id;
  const depuisOp = (await en("bureau", `select id from public.division_etudes where operation_id = 'OP-RENOMMEE' or invest_bien_id = $1 order by created_at`, [bien])).rows.map((r) => r.id);
  ok(bien === B1 && depuisOp.includes(eb.id) && depuisOp.includes(eo.id), "depuis l'opération issue du bien : l'étude du bien et celle de l'opération");
  const ops = (await en("bureau", `select id from public.operations where invest_bien_id = $1`, [B1])).rows.map((r) => r.id);
  const depuisBien = (await en("bureau", `select id from public.division_etudes where invest_bien_id = $1 or operation_id = any($2::text[])`, [B1, ops])).rows.map((r) => r.id);
  ok(depuisBien.length === 2 && depuisBien.includes(eb.id) && depuisBien.includes(eo.id), "depuis le bien : son étude et celle de l'opération qui en est issue (rien recopié)");
  ok((await db.query(`select count(*)::int n from public.division_etudes where invest_bien_id = $1`, [B1])).rows[0].n === 1, "l'étude du bien n'est pas dupliquée");
}

// Droits inchangés
ok((await policies()) === avant.policies, "policies de toutes les tables division_* identiques avant / après");
ok((await droits()) === avant.droits, "droits (grant) et RLS des tables division_* identiques avant / après");
ok((await fonctions()) === avant.fonctions, "fonctions identiques (aucune nouvelle, aucune security definer)");
ok((await declencheurs()) === avant.declencheurs, "déclencheurs identiques");
await refuse("ouvrier", `insert into public.division_etudes (operation_id, nom) values ('OP-RENOMMEE', 'x')`, [], /row-level security/);
ok(true, "ouvrier : création d'une étude d'opération refusée");
await refuse("sans_fiche", `insert into public.division_etudes (operation_id, nom) values ('OP-RENOMMEE', 'x')`, [], /row-level security/);
ok(true, "compte sans fiche collaborateur : création refusée");
await refuse("bureau", `select * from public.division_etudes_sauvegarde_20261216`, [], /permission denied/);
ok(true, "sauvegarde : illisible depuis l'application (même pour le bureau)");

// Retour arrière
let refuseRetour = false;
try { await db.transaction(async (tx) => { await tx.exec(ROLLBACK); }); } catch (e) { refuseRetour = /division_etudes_rattachement|violated|violates/i.test(e.message); }
ok(refuseRetour, "retour arrière refusé tant qu'une étude n'a que l'opération (rien n'est changé)");
await db.exec(`delete from public.division_etudes where id = '${eo.id}'`);
await db.exec(ROLLBACK);
ok((await structure()) === avant.structure, "retour arrière : structure de division_etudes identique à celle d'avant");
ok((await policies()) === avant.policies && (await droits()) === avant.droits, "retour arrière : policies et droits identiques");
ok(JSON.stringify(await ligne()) === JSON.stringify(avant.ligne), "retour arrière : étude existante intacte (chantier conservé)");

// ── C. Branchements ─────────────────────────────────────────────────────────
{
  const P = lire("src/Division/ecrans/PagePlanV2.jsx");
  // Depuis le 17/12/2026 (premiers retours, tâche 3) : écran de recherche à la place de la liste en deux groupes (verif-plan-recherche).
  ok(/>Bien ou opération</.test(P) && /<EcranRecherche /.test(P) && /GROUPE_BIENS/.test(P) && /GROUPE_OPERATIONS/.test(P), "choix « Bien ou opération » : biens Invest et opérations Réno (écran de recherche)");
  ok(!/chantiers|Choisir un chantier/.test(P.replace(/^\/\/.*$/gm, "")), "la page ne propose plus de chantier");
  ok(/ciblesEtudes\(cible, lien\)/.test(P) && /bienDeOperation\(supabase, cible\.id\)/.test(P) && /operationsDuBien\(supabase, cible\.id\)/.test(P),
    "études qui suivent le bien ↔ l'opération (lectures du lien, rien recopié)");
  ok(/notes\.push\(`Lien avec le bien Invest illisible/.test(P), "lien illisible : dit à l'écran, pas présenté comme « aucune étude »");
  const E = lire("src/Division/donnees/etudesDonnees.js");
  ok(/export async function creerEtudeOperation/.test(E) && /export async function listerEtudesOperation/.test(E) && !/export async function creerEtude\(/.test(E),
    "données : création sur opération ou bien, plus sur chantier");
  const C = lire("src/Division/EspaceProferoPlan.jsx");
  ok(/chargerOperations\(\)/.test(C) && !/chargerChantiers/.test(C), "coquille : opérations chargées par la fonction existante de Rénovation");
  const L = lire("src/Division/visite/lectureVisiteBien.js");
  ok(/export async function operationsDuBien/.test(L) && !/\.(insert|update|upsert|delete|remove|upload|rpc)\(/.test(L), "operationsDuBien : lecture seule");
  const BR = lire("src/Division/ecrans/BlocRepriseVisite.jsx");
  ok(/bienDeOperation\(supabase, etude\.operation_id\)/.test(BR) && !/chantier/.test(BR), "visite terrain reprise aussi depuis une étude d'opération issue d'un bien");
  const PD = lire("src/Division/donnees/planDonnees.js");
  ok(/export const dossierEtude = \(etudeId\) => `division\/etudes\/\$\{etudeId\}`;/.test(PD) && !/chantierId/.test(PD), "DXF : un dossier par étude dans le bucket existant");
  for (const f of ["src/access.js", "src/espacesPortail.mjs"]) ok(!/operation_id|rattachementEtude/.test(lire(f)), `${f} : non modifié par cette tâche (droits inchangés)`);
  const { JOURNAL_MAJ } = await import(pathToFileURL(join(racine, "src/Renovation/journalMaj.js")).href);
  const e = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /bien ou (à )?une opération/i.test(x.titre));
  ok(e && e.quoi && e.comment && e.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : entrée du 16/12/2026");
}

console.log(`verif-plan-etude-operation-base : OK (${nb} contrôles)`);
