#!/usr/bin/env node
// Vérification des ENVOIS du sous-traitant (projet « Chantiers sous-traités », tâche 13) :
// photos, compte rendu de journée, factures et documents.
// Migration : supabase/migrations/20261212092942_sous_traitant_envois.sql (arrêt : droits d'accès).
//
// Sur un VRAI PostgreSQL (PGlite, en mémoire) : les tables du circuit avec leurs colonnes de
// production (scripts/fixtures/acces-prod-20261212.json, extrait en LECTURE SEULE), les fonctions
// d'accès DEPUIS LEURS FICHIERS (hook, 3a, liaison du portail, accès sous-traitant), la liste
// « À attribuer » depuis ses migrations, puis la migration de la tâche 13. Faux jetons tels que le
// hook les pose. Données : exemple issu des tests, données fictives (aucune donnée réelle).
//
// PIRE CAS VOLONTAIRE : les deux nouvelles tables et factures_a_attribuer reçoivent en plus une
// policy permissive « ouverte à tout compte connecté ». Si le sous-traitant n'y lit rien malgré
// elle, c'est que la policy restrictive suffit seule.
//
// Parties :
//   A. base : droits des nouvelles tables, dépôt (préparer / confirmer), compte rendu, lecture de
//      ses envois sans montant, isolement entre sous-traitants, collaborateurs, audit des fonctions
//      SECURITY DEFINER, retour arrière
//   B. fonction serveur sous-traitant-depot : règles pures et ordre des contrôles
//   C. écrans : règles pures (espace sous-traitant, liste « À attribuer », fiche chantier) et appels
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-envois-sous-traitant.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const importer = (rel) => import(pathToFileURL(join(racine, rel)).href);
const CAT = JSON.parse(lire("scripts/fixtures/acces-prod-20261212.json"));
const HOOK = lire("supabase/migrations/20260930170000_acces_profero_hook_sessions.sql");
const TROIS_A = lire("supabase/migrations/20261001150000_profero_collaborateurs_seulement.sql");
const LIAISON = lire("supabase/migrations/20261001190000_portail_client_invest_liaison.sql");
const ACCES = lire("supabase/migrations/20261212065940_acces_sous_traitant.sql");
const FAA = lire("supabase/migrations/20261205120000_factures_a_attribuer.sql");
const FAA_ATTRIB = lire("supabase/migrations/20261205150000_factures_a_attribuer_attribution.sql");
const MIGRATION = lire("supabase/migrations/20261212092942_sous_traitant_envois.sql");
const SEM = await importer("src/SousTraitant/semaineCompteRendu.mjs");
const ROLLBACK = lire("sql/202612_sous_traitant_envois_rollback.sql");
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

const m3a = TROIS_A.match(/create or replace function public\.est_collaborateur_actif\(\)[\s\S]*?grant execute on function public\.est_collaborateur_actif\(\) to authenticated;/);
assert.ok(m3a, "est_collaborateur_actif introuvable dans la migration 3a");
const qi = (s) => `"${s.replace(/"/g, '""')}"`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sha = (s) => createHash("sha256").update(s).digest("hex");

// ── Personas (toutes fictives) ──────────────────────────────────────────────
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ID = {
  admin: U(1), conducteur: U(2), ouvrier: U(3), stA1: U(11), stA2: U(12), stB: U(13), client: U(21), libre: U(22),
  FA: "aaaaaaaa-0000-4000-8000-00000000000a", FB: "bbbbbbbb-0000-4000-8000-00000000000b",
  invClient: "dddddddd-0000-4000-8000-00000000000d",
};
const EMAIL = {
  admin: "admin@test.fr", conducteur: "conducteur@test.fr", ouvrier: "ouvrier@test.fr",
  stA1: "jean@artisan-a.test", stA2: "aide@artisan-a.test", stB: "contact@artisan-b.test",
  client: "client@exemple.test", libre: "libre@exemple.test",
};
const jeton = (k, population) => ({ sub: ID[k], email: EMAIL[k], role: "authenticated", ...(population ? { profero_population: population } : {}) });
const J = {
  admin: jeton("admin", "collaborateur"), conducteur: jeton("conducteur", "collaborateur"), ouvrier: jeton("ouvrier", "collaborateur"),
  stA1: jeton("stA1", "client_invest"), stA2: jeton("stA2", "client_invest"), stB: jeton("stB", "client_invest"),
  client: jeton("client", "client_invest"), libre: jeton("libre", null), stA1_etiquete_collab: jeton("stA1", "collaborateur"),
};

// mon_role / est_ouvrier : définitions de production (pg_get_functiondef, lecture seule, 12/12/2026).
const FONCTIONS_ROLE = `
  create or replace function public.mon_role() returns text language sql stable security definer set search_path to 'public' as $$
    select u.role from public.utilisateurs u where u.email = auth.email() and u.actif is true limit 1; $$;
  create or replace function public.est_ouvrier() returns boolean language sql stable security definer set search_path to 'public' as $$
    select public.mon_role() = 'ouvrier'; $$;
  grant execute on function public.mon_role(), public.est_ouvrier() to authenticated;`;

const TABLES_CIRCUIT = ["chantiers", "operations", "fournisseurs", "phasages", "plans", "utilisateurs"];
async function construire({ migration = true } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role supabase_auth_admin nologin;
    create schema auth; create schema storage;
    grant usage on schema auth, storage, public to anon, authenticated, service_role, supabase_auth_admin;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.email() returns text language sql stable as $$ select auth.jwt() ->> 'email' $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
    grant execute on all functions in schema auth to anon, authenticated, service_role, supabase_auth_admin;
    create table auth.users (id uuid primary key, email varchar);
    create table auth.sessions (id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz default now());
  `);
  for (const nom of TABLES_CIRCUIT) {
    const cols = CAT.colonnes[nom].map(([c, t], i) => `${qi(c)} ${t}${i === 0 ? " primary key" : ""}`).join(", ");
    await db.exec(`create table public.${qi(nom)} (${cols}); alter table public.${qi(nom)} enable row level security;
      grant select, insert, update, delete on public.${qi(nom)} to authenticated; grant all on public.${qi(nom)} to service_role;`);
  }
  await db.exec(`
    create table public.invest_clients (id uuid primary key default gen_random_uuid(), valeur text);
    create table public.factures (id uuid primary key default gen_random_uuid(), fournisseur_id uuid, numero text);
    grant select, insert, update, delete on public.factures to authenticated;
  `);
  await db.exec(HOOK);
  await db.exec(m3a[0]);
  await db.exec(CAT.fonctions.is_admin);
  await db.exec(CAT.fonctions._avancement_valeur);
  await db.exec(FONCTIONS_ROLE);
  await db.exec(LIAISON);
  await db.exec(`grant execute on function public.is_admin() to authenticated;`);
  // Restrictive 3a sur les tables du circuit, comme en production.
  for (const nom of [...TABLES_CIRCUIT, "factures"]) {
    await db.exec(`alter table public.${qi(nom)} enable row level security;
      create policy profero_collaborateurs_seulement on public.${qi(nom)} as restrictive for all to authenticated
        using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
      create policy pire_cas_ouvert on public.${qi(nom)} for all to authenticated using (true) with check (true);`);
  }
  await db.exec(FAA);
  await db.exec(FAA_ATTRIB);
  await db.exec(ACCES);
  await donnees(db);
  if (migration) await appliquer(db);
  return db;
}

async function appliquer(db) {
  await db.exec(MIGRATION);
  // Pire cas : une permissive ouverte en plus sur les tables où passent les envois.
  for (const t of ["sous_traitant_depots", "sous_traitant_comptes_rendus", "factures_a_attribuer"]) {
    await db.exec(`create policy pire_cas_ouvert on public.${t} for all to authenticated using (true) with check (true);`);
  }
}

async function donnees(db) {
  const users = Object.keys(EMAIL).map((k) => `(${lit(ID[k])}, ${lit(EMAIL[k])})`).join(", ");
  await db.exec(`
    insert into auth.users (id, email) values ${users};
    insert into public.utilisateurs (email, nom, role, actif) values
      ('admin@test.fr','Admin','admin',true), ('conducteur@test.fr','Conducteur Test','conducteur',true), ('ouvrier@test.fr','Ouvrier','ouvrier',true);
    insert into public.invest_clients (id, valeur) values (${lit(ID.invClient)}, 'client fictif');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values (${lit(ID.invClient)}, ${lit(ID.client)});
    insert into public.fournisseurs (id, nom, est_sous_traitant, regime_tva) values
      (${lit(ID.FA)}, 'ARTISAN A', true, 'franchise'), (${lit(ID.FB)}, 'ARTISAN B', true, 'autoliquidation');
    insert into public.operations (id, nom, adresse) values ('op-a', 'Opération A', '12 rue des Essais'), ('op-b', 'Opération B', 'Rue de B');
    insert into public.chantiers (id, operation_id, nom, statut, mode_execution, sous_traitant_id, montant_sous_traite_ht, archive_le) values
      ('c-a1', 'op-a', 'Chantier A1', 'en_cours', 'sous_traite', ${lit(ID.FA)}, 9000, null),
      ('c-a2', 'op-a', 'Chantier A2', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null),
      ('c-arch', 'op-a', 'Chantier A archivé', 'termine', 'sous_traite', ${lit(ID.FA)}, 100, now()),
      ('c-int', 'op-a', 'Chantier interne', 'en_cours', 'interne', ${lit(ID.FA)}, 55555, null),
      ('c-b1', 'op-b', 'Chantier B secret', 'en_cours', 'sous_traite', ${lit(ID.FB)}, 55555, null);
    insert into public.sous_traitant_comptes (auth_user_id, fournisseur_id, nom, actif) values
      (${lit(ID.stA1)}, ${lit(ID.FA)}, 'Jean Testeur', true), (${lit(ID.stA2)}, ${lit(ID.FA)}, null, true),
      (${lit(ID.stB)}, ${lit(ID.FB)}, 'Béa', true);
    -- Une facture importée par Profero AVANT la migration (doit devenir origine « import »).
    insert into public.factures_a_attribuer (fichiers, nom_fichier, empreinte_sha256, etat_lecture, numero, montant_ht)
      values ('["a_attribuer/x.pdf"]', 'import.pdf', ${lit(sha("import"))}, 'lue', 'F-1', 987654.32);
  `);
}

// ── Outils ──────────────────────────────────────────────────────────────────
async function sous(db, role, claims, sql, params = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`select set_config('role', $1, true)`, [role]);
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? { role })]);
      const r = await tx.query(sql, params);
      return { rows: r.rows, n: r.affectedRows ?? 0, erreur: null };
    });
  } catch (e) { return { rows: [], n: 0, erreur: e }; }
}
const comme = (db, k, sql, params) => sous(db, "authenticated", J[k], sql, params);
const r1 = async (db, k, sql, params) => {
  const r = await comme(db, k, sql, params);
  if (r.erreur) throw r.erreur;
  return r.rows[0]?.r;
};
const serveur = async (db, sql, params) => {
  const r = await sous(db, "service_role", { role: "service_role" }, sql, params);
  if (r.erreur) throw r.erreur;
  return r.rows[0]?.r;
};
const PREP = `select public.sous_traitant_preparer_depot($1, $2, $3, $4, $5, $6) r`;
const prep = (db, k, chantier, nature, nom, mime, taille = 1000, type = null) => r1(db, k, PREP, [chantier, nature, type, nom, mime, taille]);
const CONF = `select public.sous_traitant_confirmer_depot($1, $2, $3, $4, $5, $6) r`;
const conf = (db, depot, user, empreinte, conforme = true, motif = null) => serveur(db, CONF, [depot, user, conforme, motif, 1000, empreinte]);
const CR = `select public.sous_traitant_envoyer_compte_rendu($1, $2::date, $3, $4::uuid[]) r`;
const aujourdhuiParis = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
const decaler = (iso, j) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + j); return d.toISOString().slice(0, 10); };
const recuPhoto = async (db, k, chantier = "c-a1", n = 1) => {
  const p = await prep(db, k, chantier, "photo", `IMG_${n}.jpg`, "image/jpeg");
  assert.equal(p.ok, true, JSON.stringify(p));
  const c = await conf(db, p.depot_id, ID[k], sha(`photo-${k}-${chantier}-${n}-${Math.random()}`));
  assert.equal(c.ok, true, JSON.stringify(c));
  return p.depot_id;
};

// Aucune clé ni valeur monétaire dans une réponse au sous-traitant.
const MOT_INTERDIT = /^(prix|couts?|marges?|taux|tva|ttc|ht|montants?|devis|ventes?|vendus?|budgets?|remises?)$/i;
const SENTINELLES = ["987654.32", "55555", "ARTISAN B", "Chantier B secret", "Opération B"];
function scannerPrix(valeur) {
  const fautes = [];
  const visiter = (v, c) => {
    if (Array.isArray(v)) v.forEach((x, i) => visiter(x, `${c}[${i}]`));
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (k.split(/[^a-zA-Z0-9]+/).some((m) => MOT_INTERDIT.test(m))) fautes.push(`${c}.${k}`);
        visiter(x, `${c}.${k}`);
      }
    }
  };
  visiter(valeur, "réponse");
  const t = JSON.stringify(valeur);
  for (const s of SENTINELLES) if (t.includes(s)) fautes.push(`valeur interdite « ${s} »`);
  return fautes;
}

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
let base = null;
const db = async () => (base ??= await construire());

// ════════════════════════════════════════════════════════════════════════════
// A. BASE
// ════════════════════════════════════════════════════════════════════════════
test("A1. nouvelles tables : RLS, policy restrictive profero_collaborateurs_seulement, aucun droit anon, aucune écriture directe", async () => {
  const d = await db();
  for (const t of ["sous_traitant_depots", "sous_traitant_comptes_rendus"]) {
    const rls = (await d.query(`select relrowsecurity r from pg_class where oid = $1::regclass`, [`public.${t}`])).rows[0].r;
    assert.equal(rls, true, `${t} sans RLS`);
    const pol = (await d.query(`select polname, polpermissive from pg_policy where polrelid = $1::regclass and polname = 'profero_collaborateurs_seulement'`, [`public.${t}`])).rows;
    assert.equal(pol.length, 1, `${t} sans profero_collaborateurs_seulement`);
    assert.equal(pol[0].polpermissive, false, `${t} : la policy doit être RESTRICTIVE`);
    const droits = (await d.query(`select grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = $1 and grantee in ('anon', 'authenticated') order by 1, 2`, [t])).rows;
    assert.deepEqual(droits, [{ grantee: "authenticated", privilege_type: "SELECT" }], `${t} : seul SELECT pour authenticated`);
  }
});

test("A2. factures_a_attribuer : colonnes additives seulement, les lignes existantes deviennent « import », policies inchangées", async () => {
  const avant = await construire({ migration: false });
  const colsAvant = (await avant.query(`select column_name from information_schema.columns where table_schema='public' and table_name='factures_a_attribuer' order by ordinal_position`)).rows.map((r) => r.column_name);
  const polAvant = (await avant.query(`select polname, polpermissive, pg_get_expr(polqual, polrelid) q from pg_policy where polrelid = 'public.factures_a_attribuer'::regclass order by 1`)).rows;
  const d = await db();
  const colsApres = (await d.query(`select column_name from information_schema.columns where table_schema='public' and table_name='factures_a_attribuer' order by ordinal_position`)).rows.map((r) => r.column_name);
  assert.deepEqual(colsApres, [...colsAvant, "origine", "chantier_propose_id", "sous_traitant_depot_id"]);
  const polApres = (await d.query(`select polname, polpermissive, pg_get_expr(polqual, polrelid) q from pg_policy where polrelid = 'public.factures_a_attribuer'::regclass and polname <> 'pire_cas_ouvert' order by 1`)).rows;
  assert.deepEqual(polApres, polAvant, "policies de factures_a_attribuer modifiées");
  const ligne = (await d.query(`select origine, chantier_propose_id, montant_ht from public.factures_a_attribuer where nom_fichier = 'import.pdf'`)).rows[0];
  assert.equal(ligne.origine, "import");
  assert.equal(ligne.chantier_propose_id, null);
  // Aucun bucket ni policy de stockage dans la migration.
  assert.ok(!/storage\.|create policy[^;]*storage|bucket_id/i.test(MIGRATION.replace(/--.*$/gm, "")), "la migration ne touche pas au stockage");
  assert.ok(!/invest_dossier_etapes/.test(MIGRATION.replace(/--.*$/gm, "")), "jamais invest_dossier_etapes");
});

test("A3. préparer : un sous-traitant actif, sur SES chantiers sous-traités ; chemin choisi par la base dans SON dossier", async () => {
  const d = await db();
  const p = await prep(d, "stA1", "c-a1", "photo", "Mur salon.JPG", "image/jpeg", 2_000_000);
  assert.equal(p.ok, true);
  assert.equal(p.bucket, "chantier-documents");
  assert.match(p.chemin, new RegExp(`^sous-traitants/${ID.FA}/c-a1/photos/${p.depot_id}\\.jpg$`));
  const f = await prep(d, "stA1", "c-a1", "facture", "Facture 12.pdf", "application/pdf");
  assert.equal(f.bucket, "factures-privees");
  assert.match(f.chemin, new RegExp(`^a_attribuer/sous-traitants/${ID.FA}/c-a1/${f.depot_id}\\.pdf$`));
  const doc = await prep(d, "stA1", null, "document", "kbis.pdf", "application/pdf", 1000, "kbis");
  assert.equal(doc.ok, true);
  assert.match(doc.chemin, new RegExp(`^sous-traitants/${ID.FA}/documents/${doc.depot_id}\\.pdf$`));
  // Un collègue de la même entreprise : même fiche, même dossier.
  assert.equal((await prep(d, "stA2", "c-a1", "facture", "f.pdf", "application/pdf")).ok, true);
  // Ligne enregistrée « en attente du fichier », auteur = son nom.
  const l = (await d.query(`select statut, auteur, fournisseur_id, auth_user_id from public.sous_traitant_depots where id = $1`, [p.depot_id])).rows[0];
  assert.deepEqual(l, { statut: "en_attente_fichier", auteur: "Jean Testeur (sous-traitant ARTISAN A)", fournisseur_id: ID.FA, auth_user_id: ID.stA1 });
});

test("A4. préparer : refus explicites (chantier d'un autre, interne, archivé, format, taille, type de document)", async () => {
  const d = await db();
  const code = async (...a) => (await prep(d, ...a)).code;
  assert.equal(await code("stA1", "c-b1", "photo", "a.jpg", "image/jpeg"), "chantier_introuvable");
  assert.equal(await code("stB", "c-a1", "facture", "a.pdf", "application/pdf"), "chantier_introuvable");
  assert.equal(await code("stA1", "c-int", "photo", "a.jpg", "image/jpeg"), "chantier_introuvable");
  assert.equal(await code("stA1", "inconnu", "photo", "a.jpg", "image/jpeg"), "chantier_introuvable");
  assert.equal(await code("stA1", null, "photo", "a.jpg", "image/jpeg"), "chantier_introuvable");
  assert.equal(await code("stA1", "c-b1", "document", "a.pdf", "application/pdf", 10, "kbis"), "chantier_introuvable");
  assert.equal(await code("stA1", "c-arch", "photo", "a.jpg", "image/jpeg"), "chantier_archive");
  assert.equal(await code("stA1", "c-arch", "facture", "a.pdf", "application/pdf"), "chantier_archive");
  assert.equal((await prep(d, "stA1", "c-arch", "document", "a.pdf", "application/pdf", 10, "urssaf")).ok, true, "document possible sur un chantier archivé");
  assert.equal(await code("stA1", "c-a1", "photo", "a.pdf", "application/pdf"), "format_refuse");
  assert.equal(await code("stA1", "c-a1", "photo", "a.gif", "image/gif"), "format_refuse");
  assert.equal(await code("stA1", "c-a1", "facture", "a.pdf", "image/jpeg"), "format_refuse");
  assert.equal(await code("stA1", "c-a1", "facture", "a.exe", "application/pdf"), "format_refuse");
  assert.equal(await code("stA1", "c-a1", "facture", "sans-extension", "application/pdf"), "format_refuse");
  assert.equal(await code("stA1", "c-a1", "photo", "a.jpg", "image/jpeg", 10 * 1024 * 1024 + 1), "fichier_trop_gros");
  assert.equal(await code("stA1", "c-a1", "facture", "a.pdf", "application/pdf", 20 * 1024 * 1024 + 1), "fichier_trop_gros");
  assert.equal(await code("stA1", "c-a1", "facture", "a.pdf", "application/pdf", 0), "fichier_vide");
  assert.equal(await code("stA1", "c-a1", "inconnu", "a.pdf", "application/pdf"), "nature_invalide");
  assert.equal(await code("stA1", null, "document", "a.pdf", "application/pdf", 10, null), "type_document_invalide");
  assert.equal(await code("stA1", null, "document", "a.pdf", "application/pdf", 10, "contrat"), "type_document_invalide");
  assert.equal(await code("stA1", "c-a1", "facture", "", "application/pdf"), "nom_fichier_invalide");
});

test("A5. toutes les fonctions refusent (42501) un compte qui n'est pas un sous-traitant actif ; anon n'a aucun droit", async () => {
  const d = await db();
  const appels = [
    [PREP, ["c-a1", "photo", null, "a.jpg", "image/jpeg", 10]],
    [CR, ["c-a1", aujourdhuiParis(), "texte", []]],
    [`select public.sous_traitant_mes_envois($1) r`, ["c-a1"]],
  ];
  for (const k of ["admin", "conducteur", "ouvrier", "client", "libre", "stA1_etiquete_collab"]) {
    for (const [sql, params] of appels) {
      const r = await comme(d, k, sql, params);
      assert.ok(r.erreur, `${k} : ${sql} aurait dû être refusé`);
      assert.equal(r.erreur.code, "42501", `${k} : ${r.erreur.message}`);
    }
  }
  for (const [sql, params] of appels) {
    const r = await sous(d, "anon", { role: "anon" }, sql, params);
    assert.match(String(r.erreur?.message), /permission denied/);
  }
  // Compte désactivé : refus immédiat.
  await d.exec(`update public.sous_traitant_comptes set actif = false where auth_user_id = ${lit(ID.stA2)}`);
  assert.equal((await comme(d, "stA2", PREP, ["c-a1", "photo", null, "a.jpg", "image/jpeg", 10])).erreur?.code, "42501");
  await d.exec(`update public.sous_traitant_comptes set actif = true where auth_user_id = ${lit(ID.stA2)}`);
});

test("A6. confirmer : réservée au serveur ; identité recontrôlée ; fichier non conforme → annulé et supprimé", async () => {
  const d = await db();
  const p = await prep(d, "stA1", "c-a1", "photo", "x.jpg", "image/jpeg");
  // Un compte connecté (même le sous-traitant) ne peut pas l'appeler : l'empreinte vient du serveur.
  for (const k of ["stA1", "admin"]) {
    const r = await comme(d, k, CONF, [p.depot_id, ID.stA1, true, null, 10, sha("x")]);
    assert.match(String(r.erreur?.message), /permission denied/, `${k} a pu confirmer`);
  }
  // Mauvaise identité (dépôt d'un autre) : introuvable, rien ne change.
  assert.equal((await conf(d, p.depot_id, ID.stB, sha("x"))).code, "depot_introuvable");
  // Non conforme : annulé avec son motif, fichier à supprimer.
  const nc = await conf(d, p.depot_id, ID.stA1, null, false, "Fichier non conforme au type annoncé");
  assert.deepEqual([nc.ok, nc.code, nc.supprimer_fichier], [false, "fichier_non_conforme", true]);
  const l = (await d.query(`select statut, motif from public.sous_traitant_depots where id = $1`, [p.depot_id])).rows[0];
  assert.deepEqual(l, { statut: "annule", motif: "Fichier non conforme au type annoncé" });
  // Déjà traité : plus confirmable.
  assert.equal((await conf(d, p.depot_id, ID.stA1, sha("x"))).code, "depot_introuvable");
  // Empreinte absente ou mal formée : refus.
  const p2 = await prep(d, "stA1", "c-a1", "photo", "y.jpg", "image/jpeg");
  assert.equal((await conf(d, p2.depot_id, ID.stA1, "pas-une-empreinte")).code, "fichier_non_conforme");
  // Accès fermé entre préparer et confirmer : annulé, fichier supprimé.
  const p3 = await prep(d, "stA2", "c-a1", "photo", "z.jpg", "image/jpeg");
  await d.exec(`update public.sous_traitant_comptes set actif = false where auth_user_id = ${lit(ID.stA2)}`);
  const af = await conf(d, p3.depot_id, ID.stA2, sha("z"));
  assert.deepEqual([af.code, af.supprimer_fichier], ["acces_ferme", true]);
  await d.exec(`update public.sous_traitant_comptes set actif = true where auth_user_id = ${lit(ID.stA2)}`);
});

test("A7. facture confirmée → liste « À attribuer » : origine sous-traitant, son fournisseur, son chantier, lecture en attente, aucun montant inventé", async () => {
  const d = await db();
  const p = await prep(d, "stA1", "c-a1", "facture", "Facture-2026-12.pdf", "application/pdf");
  const empreinte = sha("facture-A1-decembre");
  const c = await conf(d, p.depot_id, ID.stA1, empreinte);
  assert.deepEqual([c.ok, c.code, c.supprimer_fichier], [true, "recu", false]);
  const a = (await d.query(`select * from public.factures_a_attribuer where sous_traitant_depot_id = $1`, [p.depot_id])).rows[0];
  assert.ok(a, "facture absente de la liste « À attribuer »");
  assert.equal(a.origine, "sous_traitant");
  assert.equal(a.fournisseur_id, ID.FA);
  assert.equal(a.fournisseur_nom_lu, "ARTISAN A");
  assert.equal(a.chantier_propose_id, "c-a1");
  assert.equal(a.etat_lecture, "en_attente");
  assert.deepEqual(a.fichiers, [p.chemin]);
  assert.equal(a.empreinte_sha256, empreinte);
  assert.equal(a.saisi_par, "Jean Testeur (sous-traitant ARTISAN A)");
  for (const k of ["numero", "date_facture", "montant_ht", "montant_tva", "montant_ttc", "attribuee_le"]) assert.equal(a[k], null, `${k} inventé`);
  const dep = (await d.query(`select statut, facture_a_attribuer_id, empreinte_sha256 from public.sous_traitant_depots where id = $1`, [p.depot_id])).rows[0];
  assert.deepEqual(dep, { statut: "recu", facture_a_attribuer_id: a.id, empreinte_sha256: empreinte });
  // Un collaborateur du bureau la voit dans la liste (même lecture que l'écran).
  const vu = await comme(d, "admin", `select id, origine, chantier_propose_id from public.factures_a_attribuer where attribuee_le is null`);
  assert.ok(vu.rows.some((r) => r.id === a.id && r.origine === "sous_traitant" && r.chantier_propose_id === "c-a1"));
  // Même fichier redéposé : refusé, jamais deux fois dans la liste.
  const p2 = await prep(d, "stA2", "c-a1", "facture", "copie.pdf", "application/pdf");
  const c2 = await conf(d, p2.depot_id, ID.stA2, empreinte);
  assert.deepEqual([c2.ok, c2.code, c2.supprimer_fichier], [false, "facture_deja_recue", true]);
  assert.equal((await d.query(`select count(*)::int n from public.factures_a_attribuer where empreinte_sha256 = $1`, [empreinte])).rows[0].n, 1);
  // Chantier repassé en interne avant la confirmation : refusé.
  const p3 = await prep(d, "stA1", "c-a2", "facture", "f3.pdf", "application/pdf");
  await d.exec(`update public.chantiers set mode_execution = 'interne' where id = 'c-a2'`);
  assert.equal((await conf(d, p3.depot_id, ID.stA1, sha("f3"))).code, "chantier_introuvable");
  await d.exec(`update public.chantiers set mode_execution = 'sous_traite' where id = 'c-a2'`);
});

test("A8. compte rendu de journée : ses photos reçues de CE chantier seulement, contrôles de date et de contenu", async () => {
  const d = await db();
  const auj = aujourdhuiParis();
  const ph1 = await recuPhoto(d, "stA1", "c-a1", 1);
  const ph2 = await recuPhoto(d, "stA2", "c-a1", 2);           // collègue de la même entreprise
  const phA2 = await recuPhoto(d, "stA1", "c-a2", 3);          // autre chantier
  const phB = await recuPhoto(d, "stB", "c-b1", 4);            // autre sous-traitant
  const enAttente = (await prep(d, "stA1", "c-a1", "photo", "w.jpg", "image/jpeg")).depot_id; // pas encore reçue
  const code = async (ch, date, texte, photos, k = "stA1") => (await r1(d, k, CR, [ch, date, texte, photos])).code;
  assert.equal(await code("c-a1", auj, "x", [phB]), "photo_introuvable");
  assert.equal(await code("c-a1", auj, "x", [phA2]), "photo_introuvable");
  assert.equal(await code("c-a1", auj, "x", [enAttente]), "photo_introuvable");
  assert.equal(await code("c-b1", auj, "x", []), "chantier_introuvable");
  assert.equal(await code("c-int", auj, "x", []), "chantier_introuvable");
  assert.equal(await code("c-arch", auj, "x", []), "chantier_archive");
  assert.equal(await code("c-a1", decaler(auj, 1), "x", []), "date_future");
  assert.equal(await code("c-a1", decaler(auj, -32), "x", []), "date_trop_ancienne");
  assert.equal(await code("c-a1", auj, "   ", []), "compte_rendu_vide");
  assert.equal(await code("c-a1", auj, "x".repeat(4001), []), "texte_trop_long");
  const ok = await r1(d, "stA1", CR, ["c-a1", decaler(auj, -2), "  Enduit du salon terminé.  ", [ph1, ph2, ph1]]);
  assert.deepEqual([ok.ok, ok.code, ok.nb_photos], [true, "enregistre", 2]);
  const cr = (await d.query(`select * from public.sous_traitant_comptes_rendus where id = $1`, [ok.id])).rows[0];
  assert.equal(cr.texte, "Enduit du salon terminé.");
  assert.equal(cr.fournisseur_id, ID.FA);
  assert.equal(cr.auteur, "Jean Testeur (sous-traitant ARTISAN A)");
  const rattachees = (await d.query(`select count(*)::int n from public.sous_traitant_depots where compte_rendu_id = $1`, [ok.id])).rows[0].n;
  assert.equal(rattachees, 2);
  // Compte rendu de la semaine (espace sous-traitant, suite, tâche 2) : date = lundi de la semaine
  // en cours ou précédente, acceptée par la fonction INCHANGÉE quel que soit le jour d'exécution.
  for (const s of SEM.semainesProposees(auj)) {
    const hebdo = await r1(d, "stA1", CR, ["c-a1", s.lundi, `Semaine ${s.cle}`, []]);
    assert.deepEqual([hebdo.ok, hebdo.code], [true, "enregistre"], `lundi ${s.lundi} (${s.cle}) accepté`);
  }
  // Une photo déjà rattachée ne sert pas deux fois.
  assert.equal(await code("c-a1", auj, "encore", [ph1]), "photo_introuvable");
  // Photos seules, sans texte : accepté.
  const ph5 = await recuPhoto(d, "stA1", "c-a1", 5);
  assert.equal((await r1(d, "stA1", CR, ["c-a1", auj, null, [ph5]])).ok, true);
  // 21 photos : refusé avant toute écriture.
  const vingtEtUne = Array.from({ length: 21 }, (_, i) => U(900 + i));
  assert.equal(await code("c-a1", auj, "x", vingtEtUne), "trop_de_photos");
});

test("A9. ses envois : les siens seulement, aucun montant, état des factures (reçue, prise en compte, retirée)", async () => {
  const d = await db();
  await recuPhoto(d, "stB", "c-b1", 9);
  await r1(d, "stB", CR, ["c-b1", aujourdhuiParis(), "Chantier B secret : rien à voir", []]);
  const pb = await prep(d, "stB", "c-b1", "facture", "fb.pdf", "application/pdf");
  await conf(d, pb.depot_id, ID.stB, sha("fb"));
  const pd = await prep(d, "stB", null, "document", "decennale-b.pdf", "application/pdf", 10, "decennale");
  await conf(d, pd.depot_id, ID.stB, sha("db"));
  const pdA = await prep(d, "stA1", null, "document", "attestation.pdf", "application/pdf", 10, "urssaf");
  await conf(d, pdA.depot_id, ID.stA1, sha("da"));
  // Profero lit la facture de A (montants posés côté Profero) : jamais renvoyés au sous-traitant.
  await d.exec(`update public.factures_a_attribuer set etat_lecture = 'lue', numero = 'FA-12', montant_ht = 987654.32, montant_ttc = 987654.32 where origine = 'sous_traitant' and fournisseur_id = ${lit(ID.FA)}`);
  const e = await r1(d, "stA1", `select public.sous_traitant_mes_envois('c-a1') r`);
  assert.deepEqual(Object.keys(e).sort(), ["comptes_rendus", "documents", "factures"]);
  assert.deepEqual(scannerPrix(e), [], "montant ou donnée d'un autre dans ses envois");
  assert.ok(e.comptes_rendus.length >= 2);
  assert.ok(e.comptes_rendus.every((r) => Object.keys(r).sort().join() === "auteur,date_jour,id,nb_photos,texte"));
  assert.ok(e.factures.length >= 1 && e.factures.every((f) => f.etat === "recue"));
  assert.ok(e.factures.every((f) => Object.keys(f).sort().join() === "depose_le,etat,id,nom_fichier"));
  assert.ok(e.documents.some((x) => x.type_document === "urssaf") && !e.documents.some((x) => x.nom_fichier === "decennale-b.pdf"));
  assert.ok(!JSON.stringify(e).includes("fb.pdf"));
  // Chantier d'un autre, ou interne : n'existe pas pour lui.
  assert.equal(await r1(d, "stA1", `select public.sous_traitant_mes_envois('c-b1') r`), null);
  assert.equal(await r1(d, "stA1", `select public.sous_traitant_mes_envois('c-int') r`), null);
  // Profero attribue la facture → « prise en compte » ; la retire de la liste → « retirée ».
  const [fa] = (await d.query(`select id from public.factures_a_attribuer where origine = 'sous_traitant' and fournisseur_id = ${lit(ID.FA)} order by created_at limit 1`)).rows;
  await d.exec(`update public.factures_a_attribuer set attribuee_le = now() where id = ${lit(fa.id)}`);
  const e2 = await r1(d, "stA1", `select public.sous_traitant_mes_envois('c-a1') r`);
  assert.ok(e2.factures.some((f) => f.etat === "prise_en_compte"));
  await d.exec(`update public.factures_a_attribuer set attribuee_le = null where id = ${lit(fa.id)}; delete from public.factures_a_attribuer where id = ${lit(fa.id)}`);
  const e3 = await r1(d, "stA1", `select public.sous_traitant_mes_envois('c-a1') r`);
  assert.ok(e3.factures.some((f) => f.etat === "retiree"));
});

test("A10. isolement : le sous-traitant ne lit ni n'écrit AUCUNE de ces tables directement (pire cas : permissive ouverte)", async () => {
  const d = await db();
  for (const k of ["stA1", "stB", "client", "libre"]) {
    for (const t of ["sous_traitant_depots", "sous_traitant_comptes_rendus", "factures_a_attribuer", "sous_traitant_comptes", "chantiers", "fournisseurs"]) {
      const r = await comme(d, k, `select * from public.${t}`);
      assert.ok(r.erreur || r.rows.length === 0, `${k} lit ${t} (${r.rows.length} lignes)`);
    }
    const ins = await comme(d, k, `insert into public.sous_traitant_comptes_rendus (fournisseur_id, chantier_id, date_jour, texte) values ($1, 'c-a1', current_date, 'x')`, [ID.FA]);
    assert.ok(ins.erreur, `${k} écrit un compte rendu directement`);
    const insD = await comme(d, k, `update public.sous_traitant_depots set statut = 'recu'`);
    assert.ok(insD.erreur || insD.n === 0, `${k} modifie un dépôt directement`);
    const insF = await comme(d, k, `insert into public.factures_a_attribuer (nom_fichier, empreinte_sha256) values ('x.pdf', $1)`, [sha(k)]);
    assert.ok(insF.erreur, `${k} écrit dans la liste « À attribuer » directement`);
  }
});

test("A11. collaborateurs : bureau et conducteurs lisent les envois ; un ouvrier non ; personne n'y écrit directement", async () => {
  const d = await db();
  for (const k of ["admin", "conducteur"]) {
    const cr = await comme(d, k, `select id from public.sous_traitant_comptes_rendus`);
    const dep = await comme(d, k, `select id from public.sous_traitant_depots`);
    assert.ok(!cr.erreur && cr.rows.length > 0, `${k} ne lit pas les comptes rendus`);
    assert.ok(!dep.erreur && dep.rows.length > 0, `${k} ne lit pas les dépôts`);
    const w = await comme(d, k, `delete from public.sous_traitant_depots`);
    assert.ok(w.erreur, `${k} supprime des dépôts directement`);
  }
  // L'ouvrier : la policy « bureau » ne l'ouvre pas (on retire la permissive « pire cas » pour le mesurer).
  await d.exec(`drop policy pire_cas_ouvert on public.sous_traitant_depots; drop policy pire_cas_ouvert on public.sous_traitant_comptes_rendus;`);
  assert.equal((await comme(d, "ouvrier", `select id from public.sous_traitant_depots`)).rows.length, 0);
  assert.equal((await comme(d, "ouvrier", `select id from public.sous_traitant_comptes_rendus`)).rows.length, 0);
  assert.ok((await comme(d, "conducteur", `select id from public.sous_traitant_depots`)).rows.length > 0);
  await d.exec(`create policy pire_cas_ouvert on public.sous_traitant_depots for all to authenticated using (true) with check (true);
    create policy pire_cas_ouvert on public.sous_traitant_comptes_rendus for all to authenticated using (true) with check (true);`);
});

test("A12. audit des fonctions SECURITY DEFINER : search_path vide, identité en tête, écritures limitées, droits d'exécution", async () => {
  const d = await db();
  const F = {
    sous_traitant_preparer_depot: { ecrit: ["sous_traitant_depots"], execute: ["authenticated"] },
    sous_traitant_confirmer_depot: { ecrit: ["sous_traitant_depots", "factures_a_attribuer"], execute: ["service_role"] },
    sous_traitant_envoyer_compte_rendu: { ecrit: ["sous_traitant_comptes_rendus", "sous_traitant_depots"], execute: ["authenticated"] },
    sous_traitant_mes_envois: { ecrit: [], execute: ["authenticated"] },
  };
  for (const [f, attendu] of Object.entries(F)) {
    const p = (await d.query(`select p.oid, prosecdef, proconfig, prosrc, provolatile from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and proname = $1`, [f])).rows;
    assert.equal(p.length, 1, `${f} : une seule signature`);
    assert.equal(p[0].prosecdef, true, `${f} n'est pas SECURITY DEFINER`);
    assert.deepEqual(p[0].proconfig, ['search_path=""'], `${f} : search_path`);
    const corps = p[0].prosrc.replace(/--.*$/gm, "");
    if (f !== "sous_traitant_confirmer_depot") {
      assert.match(corps, /v_f uuid := public\.sous_traitant_fournisseur_id\(\);[\s\S]*?begin\s+if v_f is null then\s+raise exception 'Accès refusé' using errcode = '42501';/, `${f} : contrôle d'identité en tête`);
    } else {
      assert.match(corps, /where d\.id = p_depot_id and d\.auth_user_id = p_auth_user_id and d\.statut = 'en_attente_fichier'/);
      assert.match(corps, /c\.actif is true and f\.est_sous_traitant is true/);
    }
    const ecrites = [...corps.matchAll(/\b(?:insert\s+into|update|delete\s+from)\s+public\.([a-z_]+)/gi)].map((m) => m[1]);
    assert.deepEqual([...new Set(ecrites)].sort(), [...attendu.ecrit].sort(), `${f} : tables écrites`);
    assert.ok(!/invest_dossier_etapes|auth\.|storage\./.test(corps.replace(/auth\.uid\(\)/g, "")), `${f} : hors périmètre`);
    for (const role of ["anon", "authenticated", "service_role", "public"]) {
      const peut = (await d.query(`select has_function_privilege($1, $2::oid, 'execute') r`, [role === "public" ? "anon" : role, p[0].oid])).rows[0].r;
      const attenduPeut = attendu.execute.includes(role);
      if (role !== "public") assert.equal(peut, attenduPeut, `${f} : exécution par ${role}`);
    }
  }
  if (F.sous_traitant_mes_envois) {
    const v = (await d.query(`select provolatile from pg_proc where proname = 'sous_traitant_mes_envois'`)).rows[0].provolatile;
    assert.equal(v, "s", "mes_envois en lecture seule (stable)");
  }
});

test("A13. retour arrière : l'état d'avant est rétabli (tables, colonnes, fonctions)", async () => {
  const avant = await construire({ migration: false });
  const etat = async (x) => ({
    tables: (await x.query(`select table_name from information_schema.tables where table_schema='public' order by 1`)).rows.map((r) => r.table_name),
    colonnes: (await x.query(`select column_name from information_schema.columns where table_schema='public' and table_name='factures_a_attribuer' order by ordinal_position`)).rows.map((r) => r.column_name),
    fonctions: (await x.query(`select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public' order by 1`)).rows.map((r) => r.proname),
  });
  const ref = await etat(avant);
  const apres = await construire();
  await apres.exec(`drop policy pire_cas_ouvert on public.factures_a_attribuer;`);
  await apres.exec(ROLLBACK);
  assert.deepEqual(await etat(apres), ref);
});

// ════════════════════════════════════════════════════════════════════════════
// B. FONCTION SERVEUR sous-traitant-depot
// ════════════════════════════════════════════════════════════════════════════
const R = await importer("supabase/functions/sous-traitant-depot/regles.mjs");
const INDEX = lire("supabase/functions/sous-traitant-depot/index.ts");

test("B1. règles pures : premiers octets, taille, empreinte, demande", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 contenu fictif");
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  assert.deepEqual(R.controlerFichier({ octets: pdf, nomFichier: "f.pdf", nature: "facture" }), { conforme: true, motif: null });
  assert.equal(R.controlerFichier({ octets: jpg, nomFichier: "p.JPG", nature: "photo" }).conforme, true);
  assert.equal(R.controlerFichier({ octets: png, nomFichier: "p.png", nature: "photo" }).conforme, true);
  assert.equal(R.controlerFichier({ octets: pdf, nomFichier: "faux.jpg", nature: "photo" }).conforme, false, "un PDF renommé en .jpg est refusé");
  assert.equal(R.controlerFichier({ octets: new TextEncoder().encode("<html>"), nomFichier: "f.pdf", nature: "facture" }).conforme, false);
  assert.equal(R.controlerFichier({ octets: new Uint8Array(0), nomFichier: "f.pdf", nature: "facture" }).conforme, false);
  const gros = new Uint8Array(10 * 1024 * 1024 + 1); gros.set([0xff, 0xd8, 0xff]);
  assert.equal(R.controlerFichier({ octets: gros, nomFichier: "p.jpg", nature: "photo" }).motif, "Fichier trop volumineux");
  assert.equal(R.controlerFichier({ octets: gros, nomFichier: "p.jpg", nature: "document" }).conforme, true);
  assert.equal(await R.empreinteSha256(pdf), createHash("sha256").update(pdf).digest("hex"));
  // Mêmes tailles maximales que la base.
  assert.match(MIGRATION, new RegExp(`case when p_nature = 'photo' then ${R.TAILLE_MAX.photo} else ${R.TAILLE_MAX.facture} end`));
  assert.equal(R.TAILLE_MAX.document, R.TAILLE_MAX.facture);
  // Demande : jamais de chemin, de bucket ni de fournisseur repris du corps.
  const d = R.lireDemande({ nature: "document", typeDocument: "kbis", nomFichier: " kbis.pdf ", mime: "APPLICATION/PDF", taille: 12, chemin: "../autre", bucket: "photos", fournisseurId: "x" });
  assert.deepEqual(d, { ok: true, params: { p_chantier_id: null, p_nature: "document", p_type_document: "kbis", p_nom_fichier: "kbis.pdf", p_mime: "application/pdf", p_taille: 12 } });
  assert.equal(R.lireDemande({ nature: "photo", nomFichier: "a.jpg", taille: 0 }).ok, false);
  assert.equal(R.lireDemande({ nature: "virus", nomFichier: "a.jpg", taille: 1 }).ok, false);
  assert.equal(R.lireDemande({ nature: "document", nomFichier: "a.pdf", taille: 1, typeDocument: "contrat" }).ok, false);
  assert.deepEqual([...R.TYPES_DOCUMENT].sort(), ["attestation", "autre", "decennale", "kbis", "urssaf"]);
  assert.match(MIGRATION, /type_document in \('decennale', 'urssaf', 'kbis', 'attestation', 'autre'\)/);
});

test("B2. index.ts : jeton vérifié d'abord ; la base décide avec le jeton de l'appelant ; service_role seulement après", () => {
  const code = INDEX.replace(/\/\/.*$/gm, "");
  const iGetUser = code.indexOf("auth.getUser(");
  const iPrep = code.indexOf(`sbUtilisateur.rpc("sous_traitant_preparer_depot", d.params)`);
  const iService = code.indexOf("createClient(url, cleService");
  assert.ok(iGetUser > 0 && iPrep > iGetUser && iService > iGetUser, "ordre des contrôles");
  assert.ok(code.indexOf("createSignedUploadUrl(") > iPrep, "adresse de dépôt seulement après l'accord de la base");
  assert.match(code, /createSignedUploadUrl\(String\(prep\.chemin\)\)/, "chemin fourni par la base");
  assert.ok(!/corps\.(chemin|bucket|fournisseur|auth_user_id)/.test(code), "rien de sensible n'est lu dans le corps");
  assert.match(code, /\.eq\("id", depotId\)\.eq\("auth_user_id", u\.user\.id\)\.eq\("statut", "en_attente_fichier"\)/);
  assert.match(code, /p_auth_user_id: u\.user\.id/);
  assert.match(code, /if \(conf\?\.supprimer_fichier\) await sbService\.storage\.from\(depot\.bucket\)\.remove\(\[depot\.chemin\]\)/);
  assert.ok(!/\.from\("(factures_a_attribuer|sous_traitant_comptes_rendus|chantiers|fournisseurs)"\)/.test(code), "aucune autre table touchée par la fonction serveur");
  assert.match(lire("supabase/config.toml"), /\[functions\.sous-traitant-depot\]\s*\nverify_jwt = true/);
});

// ════════════════════════════════════════════════════════════════════════════
// C. ÉCRANS
// ════════════════════════════════════════════════════════════════════════════
const V = await importer("src/SousTraitant/envoisSousTraitantVue.mjs");
const IFG = await importer("src/Renovation/importFacturesGroupe.mjs");
const FST = await importer("src/Renovation/facturesSousTraitant.mjs");
const ESC = await importer("src/Renovation/envoisSousTraitantChantier.mjs");

test("C1. espace sous-traitant : contrôle des fichiers, « bientôt disponible » tant que la base ou le serveur ne sont pas prêts", () => {
  assert.equal(V.verifierFichier("photo", { name: "a.jpg", size: 10 }), null);
  assert.match(V.verifierFichier("photo", { name: "a.pdf", size: 10 }), /JPG ou PNG/);
  assert.equal(V.verifierFichier("facture", { name: "f.PDF", size: 10 }), null);
  assert.match(V.verifierFichier("facture", { name: "f.pdf", size: 21 * 1024 * 1024 }), /20 Mo/);
  assert.match(V.verifierFichier("document", { name: "f.pdf", size: 0 }), /vide/);
  assert.equal(V.mimeAttendu("facture", "x.jpeg"), "image/jpeg");
  assert.deepEqual(V.TAILLE_MAX, R.TAILLE_MAX);
  assert.deepEqual(Object.keys(V.TYPES_DOCUMENT).sort(), [...R.TYPES_DOCUMENT].sort());
  // Base pas à jour : bientôt disponible, jamais « aucun envoi ».
  assert.deepEqual(V.lectureEnvois({ data: null, error: { code: "PGRST202", message: "Could not find the function public.sous_traitant_mes_envois" } }), { etat: "indisponible" });
  assert.deepEqual(V.lectureEnvois({ data: null, error: { code: "08006", message: "réseau" } }), { etat: "erreur" });
  assert.deepEqual(V.lectureEnvois({ data: null, error: null }), { etat: "introuvable" });
  assert.equal(V.resultatCompteRendu({ data: null, error: { code: "42883", message: "function does not exist" } }).indisponible, true);
  // Fonction serveur pas déployée (404 NOT_FOUND) ≠ refus métier.
  const nonDeployee = V.resultatFonctionDepot({ data: null, error: { name: "FunctionsHttpError", context: { status: 404 } } }, { code: "NOT_FOUND", message: "Requested function was not found" });
  assert.deepEqual([nonDeployee.ok, nonDeployee.indisponible, nonDeployee.message], [false, true, V.MESSAGE_BIENTOT]);
  const refus = V.resultatFonctionDepot({ data: null, error: { name: "FunctionsHttpError", context: { status: 400 } } }, { ok: false, code: "chantier_archive" });
  assert.deepEqual([refus.indisponible, refus.message], [false, "Ce chantier est archivé : les envois y sont fermés."]);
  const absent = V.resultatFonctionDepot({ data: null, error: { name: "FunctionsHttpError", context: { status: 404 } } }, { ok: false, code: "depot_introuvable" });
  assert.equal(absent.indisponible, false);
  assert.equal(V.resultatFonctionDepot({ data: { ok: true, depotId: "x" }, error: null }).ok, true);
  // Tous les codes de la base ont un message (aucun code technique à l'écran).
  const codes = [...new Set([...MIGRATION.matchAll(/'code', '([a-z_]+)'/g)].map((m) => m[1]))].filter((c) => !["prepare", "recu", "enregistre"].includes(c));
  for (const c of codes) {
    const viaDepot = V.resultatFonctionDepot({ data: { ok: false, code: c }, error: null }).message;
    const viaCr = V.resultatCompteRendu({ data: { ok: false, code: c }, error: null }).message;
    assert.ok(!viaDepot.includes(c) || !viaCr.includes(c), `code sans message : ${c}`);
  }
});

test("C2. espace sous-traitant : lecture de ses envois en liste blanche, compte rendu contrôlé avant envoi", () => {
  const lu = V.lectureEnvois({ error: null, data: {
    comptes_rendus: [{ id: "r1", date_jour: "2026-12-10", texte: " Fait ", auteur: "Jean", nb_photos: 2, montant_ht: 987654.32 }],
    factures: [{ id: "f1", nom_fichier: "f.pdf", depose_le: "2026-12-11T10:00:00Z", etat: "prise_en_compte", montant_ttc: 987654.32 }],
    documents: [{ id: "d1", type_document: "kbis", nom_fichier: "k.pdf", depose_le: "2026-12-11T10:00:00Z" }],
  } });
  assert.deepEqual(lu, {
    etat: "ok",
    // 10/12/2026 = jeudi : ancien compte rendu à la journée, jamais présenté comme hebdomadaire.
    comptesRendus: [{ id: "r1", date: "10/12/2026", dateJour: "2026-12-10", libelle: "Journée du 10/12/2026", hebdo: false, texte: "Fait", auteur: "Jean", nbPhotos: 2 }],
    factures: [{ id: "f1", nom: "f.pdf", date: "11/12/2026", etat: "Prise en compte par Profero" }],
    documents: [{ id: "d1", type: "Extrait Kbis", nom: "k.pdf", date: "11/12/2026" }],
  });
  assert.ok(!JSON.stringify(lu).includes("987654"));
  const auj = "2026-12-12";
  assert.equal(V.verifierCompteRendu({ date: auj, texte: "ok", nbPhotos: 0, aujourdhui: auj }), null);
  assert.equal(V.verifierCompteRendu({ date: auj, texte: "", nbPhotos: 1, aujourdhui: auj }), null);
  assert.match(V.verifierCompteRendu({ date: auj, texte: " ", nbPhotos: 0, aujourdhui: auj }), /quelques mots/);
  assert.match(V.verifierCompteRendu({ date: "2026-12-13", texte: "x", aujourdhui: auj }), /futur/);
  assert.match(V.verifierCompteRendu({ date: "2026-11-10", texte: "x", aujourdhui: auj }), /31 derniers jours/);
  assert.equal(V.verifierCompteRendu({ date: "2026-11-11", texte: "x", aujourdhui: auj }), null);
  assert.match(V.verifierCompteRendu({ date: auj, texte: "x", nbPhotos: 21, aujourdhui: auj }), /20 photos/);
  assert.equal(V.decalerDate("2026-03-01", -1), "2026-02-28");
});

test("C3. rapprochement : facture déposée par le sous-traitant proposée sur SON chantier, fournisseur gardé à la lecture", () => {
  const ligne = { id: "l1", origine: "sous_traitant", etat_lecture: "en_attente", fournisseur_id: "FA", chantier_propose_id: "c-a1",
    fichiers: ["a_attribuer/sous-traitants/FA/c-a1/x.pdf"], nom_fichier: "f.pdf", empreinte_sha256: sha("x"), saisi_par: "Jean (sous-traitant ARTISAN A)" };
  assert.equal(IFG.estDepotSousTraitant(ligne), true);
  assert.equal(IFG.lectureDepotAFaire(ligne), true);
  assert.equal(IFG.attributionPossible(ligne), false, "pas d'attribution avant lecture");
  assert.match(IFG.propositionAttribution(ligne).texte, /Lire la facture/);
  assert.equal(IFG.texteDepotSousTraitant(ligne, "Chantier A1"), "Déposée depuis son espace par Jean (sous-traitant ARTISAN A) · chantier « Chantier A1 »");
  assert.match(IFG.texteDepotSousTraitant(ligne, null), /chantier introuvable/);
  assert.equal(IFG.texteDepotSousTraitant({ origine: "import" }), null);
  // Lecture réussie : lue, fournisseur inchangé (aucune colonne fournisseur_id dans la mise à jour).
  const maj = IFG.majLectureDepot({ ligne, lecture: { fournisseur: "Autre nom", numero: "FA-12", date_facture: "2026-12-10", montant_ht: 1200, montant_ttc: 1200, montant_tva: 0 }, tvaLue: "" });
  assert.equal(maj.etat_lecture, "lue");
  assert.ok(!("fournisseur_id" in maj));
  assert.deepEqual([maj.numero, maj.montant_ht, maj.date_facture], ["FA-12", 1200, "2026-12-10"]);
  const lue = { ...ligne, ...maj };
  assert.equal(IFG.attributionPossible(lue), true);
  const prop = IFG.propositionAttribution(lue, { factures: [] });
  assert.equal(prop.type, IFG.PROPOSITION_CHANTIER);
  assert.equal(IFG.eligibiliteGroupeFg(lue, { proposition: prop }).eligible, false, "jamais en frais généraux groupés");
  // Lecture impossible : illisible avec sa raison, aucun montant inventé.
  const ill = IFG.majLectureDepot({ ligne, erreurLecture: new Error("IA indisponible") });
  assert.deepEqual([ill.etat_lecture, ill.raison_illisible, ill.numero, ill.montant_ht], ["illisible", "IA indisponible", null, null]);
  // Import groupé : rien ne change.
  assert.equal(IFG.estDepotSousTraitant({ origine: "import" }), false);
  assert.equal(IFG.lectureDepotAFaire({ etat_lecture: "en_attente" }), false);
  // Base pas à jour : colonnes reconnues comme absentes, liste relue sans elles.
  assert.equal(IFG.colonneSousTraitantAbsente({ code: "42703", message: 'column factures_a_attribuer.origine does not exist' }), true);
  assert.equal(IFG.colonneSousTraitantAbsente({ code: "42703", message: 'column factures_a_attribuer.attribuee_le does not exist' }), false);
  assert.equal(IFG.mimeFichierArchive("a/b/c.JPG"), "image/jpeg");
  assert.equal(IFG.mimeFichierArchive("a/b/c.pdf"), "application/pdf");
  // Chantier proposé à l'imputation : celui qu'il a choisi, s'il est bien à lui.
  const fournisseur = { id: "FA", est_sous_traitant: true };
  const chantiers = [
    { id: "c-a1", sous_traitant_id: "FA", mode_execution: "sous_traite", statut: "en_cours" },
    { id: "c-a2", sous_traitant_id: "FA", mode_execution: "sous_traite", statut: "en_cours" },
    { id: "c-b1", sous_traitant_id: "FB", mode_execution: "sous_traite", statut: "en_cours" },
  ];
  const p1 = FST.propositionChantierFacture({ fournisseur, chantiers, chantierDepose: "c-a2" });
  assert.deepEqual([p1.propose, p1.motif], ["c-a2", "depot_sous_traitant"]);
  assert.match(FST.texteMotifProposition(p1, "Chantier A2"), /choisi par le sous-traitant/);
  const p2 = FST.propositionChantierFacture({ fournisseur, chantiers, chantierDepose: "c-b1" });
  assert.notEqual(p2.propose, "c-b1", "jamais le chantier d'un autre");
  const p3 = FST.propositionChantierFacture({ fournisseur, chantiers: chantiers.slice(0, 1) });
  assert.deepEqual([p3.propose, p3.motif], ["c-a1", "sous_traitant"], "règle de la tâche 8 inchangée");
});

test("C4. fiche chantier côté Profero : comptes rendus avec leurs photos, documents, base pas à jour dite", () => {
  const v = ESC.regrouperEnvois({
    comptesRendus: [{ id: "r1", date_jour: "2026-12-10", texte: "Fait", auteur: "Jean" }],
    photos: [{ id: "p1", chemin: "s/1.jpg", compte_rendu_id: "r1" }, { id: "p2", chemin: "s/2.jpg", compte_rendu_id: null }],
    documents: [{ id: "d1", type_document: "decennale", nom_fichier: "d.pdf", chemin: "s/d.pdf", recu_le: "2026-12-11T00:00:00Z" }],
  });
  assert.equal(v.comptesRendus[0].photos.length, 1);
  assert.equal(v.photosSansCompteRendu.length, 1);
  assert.equal(v.documents[0].type, "Assurance décennale");
  assert.equal(v.vide, false);
  assert.equal(ESC.regrouperEnvois({}).vide, true);
  assert.equal(ESC.tablesEnvoisAbsentes({ code: "42P01", message: 'relation "public.sous_traitant_depots" does not exist' }), true);
  assert.equal(ESC.tablesEnvoisAbsentes({ code: "PGRST116", message: "autre" }), false);
});

test("C6. compte rendu de la semaine : semaines proposées, bornes de la fonction (lundi, dimanche, toute l'année), libellés ancien / nouveau", () => {
  // Jeudi 17/12/2026 : semaine en cours du lundi 14/12, précédente du lundi 07/12.
  assert.deepEqual(SEM.semainesProposees("2026-12-17"), [
    { cle: "courante", lundi: "2026-12-14", titre: "Cette semaine", libelle: "Semaine du lun. 14/12 au ven. 18/12/2026" },
    { cle: "precedente", lundi: "2026-12-07", titre: "Semaine dernière", libelle: "Semaine du lun. 07/12 au ven. 11/12/2026" },
  ]);
  // Un lundi : la semaine en cours commence le jour même.
  assert.deepEqual(SEM.semainesProposees("2026-12-14").map((s) => s.lundi), ["2026-12-14", "2026-12-07"]);
  // Un dimanche : il appartient à la semaine commencée le lundi précédent.
  assert.deepEqual(SEM.semainesProposees("2026-12-20").map((s) => s.lundi), ["2026-12-14", "2026-12-07"]);
  // Changement d'année.
  assert.deepEqual(SEM.semainesProposees("2027-01-03").map((s) => s.lundi), ["2026-12-28", "2026-12-21"]);
  assert.equal(SEM.libelleSemaine("2026-12-28"), "Semaine du lun. 28/12 au ven. 01/01/2027");
  assert.deepEqual(SEM.semainesProposees("pas une date"), []);
  // Bornes de la fonction de la base (inchangée) : date ≤ aujourd'hui et ≥ aujourd'hui − 31 jours.
  assert.match(MIGRATION, /if v_date > v_aujourdhui then\s*return jsonb_build_object\('ok', false, 'code', 'date_future'\)/);
  assert.match(MIGRATION, /if v_date < v_aujourdhui - 31 then\s*return jsonb_build_object\('ok', false, 'code', 'date_trop_ancienne'\)/);
  // Chaque jour de 2026 à 2028 : les deux lundis proposés respectent ces bornes et le contrôle de l'écran.
  for (let j = 0; j < 365 * 3; j++) {
    const auj = V.decalerDate("2026-01-01", j);
    for (const s of SEM.semainesProposees(auj)) {
      assert.equal(SEM.jourSemaine(s.lundi), 1, `${auj} : ${s.lundi} est un lundi`);
      assert.ok(s.lundi <= auj && s.lundi >= V.decalerDate(auj, -31), `${auj} : ${s.lundi} dans les bornes`);
      assert.equal(V.verifierCompteRendu({ date: s.lundi, texte: "x", aujourdhui: auj }), null);
    }
  }
  // Ancien / nouveau : « Semaine du … » seulement pour un lundi ≥ 07/12/2026.
  assert.equal(SEM.DEBUT_HEBDO, "2026-12-07");
  assert.equal(SEM.libelleCompteRendu("2026-12-14"), "Semaine du lun. 14/12 au ven. 18/12/2026");
  assert.equal(SEM.libelleCompteRendu("2026-12-07"), "Semaine du lun. 07/12 au ven. 11/12/2026");
  assert.equal(SEM.libelleCompteRendu("2026-11-30"), "Journée du 30/11/2026", "lundi antérieur : ancien compte rendu journalier");
  assert.equal(SEM.libelleCompteRendu("2026-12-16"), "Journée du 16/12/2026", "pas un lundi : journalier");
  assert.equal(SEM.libelleCompteRendu(null), "Date inconnue");
  assert.equal(SEM.libelleCompteRendu("2026-02-30"), "Date inconnue");
  // Même libellé côté bureau (fiche chantier).
  const bureau = ESC.regrouperEnvois({ comptesRendus: [
    { id: "a", date_jour: "2026-12-14", texte: "x", auteur: "J" }, { id: "b", date_jour: "2026-12-10", texte: "y", auteur: "J" }] });
  assert.deepEqual(bureau.comptesRendus.map((r) => [r.libelle, r.hebdo]),
    [["Semaine du lun. 14/12 au ven. 18/12/2026", true], ["Journée du 10/12/2026", false]]);
  // Déjà envoyé pour cette semaine : dit, sans bloquer.
  assert.equal(SEM.nbDejaEnvoyes(["2026-12-14", "2026-12-14", "2026-12-07", "2026-12-16"], "2026-12-14"), 2);
  assert.equal(SEM.nbDejaEnvoyes([], "2026-12-14"), 0);
  assert.equal(SEM.messageDejaEnvoye(0), null);
  assert.match(SEM.messageDejaEnvoye(1), /déjà envoyé un compte rendu pour cette semaine.*complément/);
  assert.match(SEM.messageDejaEnvoye(2), /déjà envoyé 2 comptes rendus/);
  // Écrans.
  const ecran = lire("src/SousTraitant/EnvoisSousTraitant.jsx");
  assert.match(ecran, /Compte rendu de la semaine/);
  assert.ok(!/Compte rendu de la journée/.test(ecran), "plus de compte rendu de la journée");
  assert.match(ecran, /Ce qui a été fait cette semaine, ce qui bloque/);
  assert.match(ecran, /semainesProposees\(aujourdhui\)/);
  assert.match(ecran, /\{r\.libelle\}/, "historique : libellé semaine / journée");
  assert.match(lire("src/Renovation/EnvoisSousTraitantChantier.jsx"), /\{r\.libelle\} · \{r\.auteur\}/);
  assert.match(lire("src/SousTraitant/semaineCompteRendu.js"), /export \* from "\.\/semaineCompteRendu\.mjs"/);
  const sansCom = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/supabase|new Date\(\)|Date\.now|fetch\(/.test(sansCom(lire("src/SousTraitant/semaineCompteRendu.mjs"))), "module pur");
  assert.match(lire("src/Renovation/journalMaj.js"), /Espace sous-traitant : un compte rendu par semaine au lieu d'un par jour/);
});

test("C5. appels : l'espace sous-traitant ne passe que par ses fonctions et la fonction serveur ; façades .js ; journal", () => {
  const sansCom = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const donnees = sansCom(lire("src/SousTraitant/envoisSousTraitantDonnees.js"));
  assert.deepEqual([...new Set([...donnees.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]))].sort(), ["sous_traitant_envoyer_compte_rendu", "sous_traitant_mes_envois"]);
  assert.ok(!/\.from\("/.test(donnees.replace(/storage\.from\(bucket\)/g, "")), "aucune table lue directement");
  assert.deepEqual([...donnees.matchAll(/storage\.from\(([^)]*)\)\.(\w+)/g)].map((m) => `${m[1]}.${m[2]}`), ["bucket.uploadToSignedUrl"], "seul envoi vers l'adresse à usage unique");
  assert.match(donnees, /const FONCTION = "sous-traitant-depot";/);
  const ecran = sansCom(lire("src/SousTraitant/EnvoisSousTraitant.jsx"));
  assert.ok(!/supabase|\.rpc\(|(?<!Array)\.from\(|fetch\(/.test(ecran), "l'affichage ne touche jamais la base");
  assert.match(lire("src/SousTraitant/envoisSousTraitantVue.js"), /export \* from "\.\/envoisSousTraitantVue\.mjs"/);
  assert.match(lire("src/Renovation/envoisSousTraitantChantier.js"), /export \* from "\.\/envoisSousTraitantChantier\.mjs"/);
  for (const f of ["src/SousTraitant/envoisSousTraitantVue.mjs", "src/Renovation/envoisSousTraitantChantier.mjs"]) {
    const c = sansCom(lire(f));
    assert.ok(!/supabase|new Date\(\)|Date\.now|fetch\(/.test(c), `${f} n'est pas pur`);
  }
  const espace = lire("src/SousTraitant/EspaceSousTraitant.jsx");
  assert.match(espace, /chantierId && fiche\?\.etat === "ok" && <EnvoisSousTraitant/, "envois chargés à part, après la fiche");
  assert.match(lire("src/Renovation/PageChantiers.jsx"), /<EnvoisSousTraitantChantier /);
  assert.match(lire("src/Renovation/RapprochementFactures.jsx"), /chantierDepose: attribution\?\.ligne\?\.chantier_propose_id \?\? null/);
  assert.match(lire("src/Renovation/journalMaj.js"), /Espace sous-traitant : photos, compte rendu de journée, dépôt des factures et des documents/);
  assert.ok(!/sous-traitant|SousTraitant/i.test(lire("src/access.js").split("\n").filter((l) => /EnvoisSousTraitant|envois/i.test(l)).join("\n")), "access.js non modifié pour les envois");
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-envois-sous-traitant\.mjs/, "workflow branché");
});

// ── Exécution ───────────────────────────────────────────────────────────────
let ok = 0;
for (const [nom, fn] of cas) {
  try { await fn(); ok++; console.log(`✓ ${nom}`); }
  catch (e) { console.error(`✗ ${nom}\n  ${e?.stack || e}`); }
}
console.log(`\n${ok} / ${cas.length} contrôles verts (exemple issu des tests, données fictives).`);
if (ok !== cas.length) process.exit(1);
