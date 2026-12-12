#!/usr/bin/env node
// Preuve d'isolement du compte sous-traitant (projet « Chantiers sous-traités »,
// tâche 10 ; migration 20261212140000_acces_sous_traitant.sql).
//
// Sur un VRAI PostgreSQL (PGlite, en mémoire) : réplique de la structure de
// production du 12/12/2026 (scripts/fixtures/acces-prod-20261212.json, extrait
// en LECTURE SEULE : les 209 tables de public avec leur RLS, les droits du rôle
// authenticated et la policy restrictive ; les 19 vues ; les 8 buckets ; les
// fonctions du circuit d'avancement), les migrations d'accès appliquées DEPUIS
// LEURS FICHIERS (hook, 3a, liaison du portail), puis la migration du
// sous-traitant. Faux jetons tels que le hook les pose.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//
// PIRE CAS VOLONTAIRE : chaque table (et chaque bucket) reçoit en plus une
// policy permissive « ouverte à tout compte connecté ». Si le sous-traitant
// ne lit rien malgré elle, c'est que la policy restrictive suffit seule.
//
// Parties :
//   1. réplique fidèle (corps des fonctions d'accès = production, md5)
//   2. hook : le sous-traitant reçoit l'étiquette client_invest ; une seule
//      population par identité ; compte désactivé / fiche non sous-traitante refusés
//   3. tables et vues de public : 0 ligne ou refus en lecture, refus en écriture
//   4. Storage : aucun bucket
//   5. collaborateurs : droits identiques avant / après la migration
//   6. fonctions de lecture : ses chantiers seulement, aucun prix, rien de B
//   7. écriture de l'avancement : même règle et même circuit que le conducteur
//   8. règle d'avancement SQL = module JS avancementSousTraite.mjs
//   9. désactivation : accès coupé immédiatement, sessions supprimées
//  10. audit des fonctions SECURITY DEFINER
//  11. retour arrière
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-isolement-sous-traitant.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const CAT = JSON.parse(lire("scripts/fixtures/acces-prod-20261212.json"));
const HOOK = lire("supabase/migrations/20260930170000_acces_profero_hook_sessions.sql");
const TROIS_A = lire("supabase/migrations/20261001150000_profero_collaborateurs_seulement.sql");
const LIAISON = lire("supabase/migrations/20261001190000_portail_client_invest_liaison.sql");
const MIGRATION = lire("supabase/migrations/20261212140000_acces_sous_traitant.sql");
const ROLLBACK = lire("sql/202612_acces_sous_traitant_rollback.sql");
const ST = await import(pathToFileURL(join(racine, "src/Renovation/avancementSousTraite.mjs")).href);
const { avancementOuvrage } = await import(pathToFileURL(join(racine, "src/chantierFinance.mjs")).href);
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

const m3a = TROIS_A.match(/create or replace function public\.est_collaborateur_actif\(\)[\s\S]*?grant execute on function public\.est_collaborateur_actif\(\) to authenticated;/);
assert.ok(m3a, "est_collaborateur_actif introuvable dans la migration 3a");

const qi = (s) => `"${s.replace(/"/g, '""')}"`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const md5 = (s) => createHash("md5").update(s).digest("hex");

// ── Personas (toutes fictives) ──────────────────────────────────────────────
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ID = {
  admin: U(1), conducteur: U(2), ouvrier: U(3),
  stA1: U(11), stA2: U(12), stB: U(13), stOff: U(14), stDouble: U(15), stCli: U(16),
  client: U(21), libre: U(22),
  FA: "aaaaaaaa-0000-4000-8000-00000000000a", FB: "bbbbbbbb-0000-4000-8000-00000000000b", FN: "cccccccc-0000-4000-8000-00000000000c",
  invClient: "dddddddd-0000-4000-8000-00000000000d",
};
const EMAIL = {
  admin: "admin@test.fr", conducteur: "conducteur@test.fr", ouvrier: "ouvrier@test.fr",
  stA1: "jean@artisan-a.test", stA2: "aide@artisan-a.test", stB: "contact@artisan-b.test", stOff: "ancien@artisan-a.test",
  stDouble: "double@artisan-a.test", stCli: "aussi-client@artisan-a.test", client: "client@exemple.test", libre: "libre@exemple.test",
};
const jeton = (k, population) => ({ sub: ID[k], email: EMAIL[k], role: "authenticated", ...(population ? { profero_population: population } : {}) });
const J = {
  admin: jeton("admin", "collaborateur"), conducteur: jeton("conducteur", "collaborateur"), ouvrier: jeton("ouvrier", "collaborateur"),
  stA1: jeton("stA1", "client_invest"), stA2: jeton("stA2", "client_invest"), stB: jeton("stB", "client_invest"),
  // Jetons encore valides au moment où le compte change d'état (pire cas : obtenus avant).
  stOff: jeton("stOff", "client_invest"), stDouble: jeton("stDouble", "client_invest"), stCli: jeton("stCli", "client_invest"),
  client: jeton("client", "client_invest"), libre: jeton("libre", null),
  stA1_sans_etiquette: jeton("stA1", null), stA1_etiquete_collab: jeton("stA1", "collaborateur"),
};
const EXTERNES = ["stA1", "stA2", "stB", "stOff", "stDouble", "stCli", "client", "libre", "stA1_sans_etiquette", "stA1_etiquete_collab"];

// Valeurs sentinelles : elles ne doivent JAMAIS apparaître dans une réponse au sous-traitant.
const SENTINELLES = ["987654.32", "123456.78", "4321", "77.77", "55555", "ARTISAN B", "Chantier B secret", "Opération B", "Rue de B"];

// ── Réplique ────────────────────────────────────────────────────────────────
const TABLES_REELLES = new Set(Object.keys(CAT.colonnes));
async function construire({ migration }) {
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
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
  `);
  // Tables de public : colonnes réelles pour celles du circuit, sinon (id, valeur).
  for (const [nom, rls, droits] of CAT.tables) {
    if (nom === "invest_portail_comptes") continue;            // créée par la migration de liaison, depuis son fichier
    let cols;
    if (TABLES_REELLES.has(nom)) cols = CAT.colonnes[nom].map(([c, t], i) => `${qi(c)} ${t}${i === 0 ? " primary key" : ""}`).join(", ");
    else if (nom === "invest_clients") cols = "id uuid primary key default gen_random_uuid(), valeur text";
    else cols = "id text primary key default gen_random_uuid()::text, valeur text";
    await db.exec(`create table public.${qi(nom)} (${cols});`);
    if (rls) await db.exec(`alter table public.${qi(nom)} enable row level security;`);
    const privs = [...droits].map((l) => ({ r: "select", a: "insert", w: "update", d: "delete" })[l]);
    if (privs.length) await db.exec(`grant ${privs.join(", ")} on public.${qi(nom)} to authenticated;`);
    await db.exec(`grant all on public.${qi(nom)} to service_role;`);
  }
  // Fonctions d'accès, depuis les fichiers de migration (comme en production).
  await db.exec(HOOK);
  await db.exec(m3a[0]);
  await db.exec(CAT.fonctions.is_admin);
  await db.exec(LIAISON);
  for (const f of ["_uuid_sur", "_date_sure", "_avancement_valeur", "phasages_log_history",
    "phasages_incrementer_revision", "avancement_journal_enregistrer", "trg_avancement_journal", "conducteur_sauvegarder_phasage_v2"]) {
    await db.exec(CAT.fonctions[f]);
  }
  await db.exec(`
    revoke all on function public.conducteur_sauvegarder_phasage_v2(uuid, bigint, jsonb, jsonb, jsonb) from public, anon;
    grant execute on function public.conducteur_sauvegarder_phasage_v2(uuid, bigint, jsonb, jsonb, jsonb) to authenticated;
    grant execute on function public.is_admin() to authenticated;
    create trigger trg_avancement_journal after insert or update of ouvrages on public.phasages
      for each row execute function public.trg_avancement_journal();
    create trigger trg_phasages_log_history before update on public.phasages for each row
      when (old.ouvrages is distinct from new.ouvrages or old.plan_travaux is distinct from new.plan_travaux)
      execute function public.phasages_log_history();
    create trigger trg_phasages_revision before update on public.phasages
      for each row execute function public.phasages_incrementer_revision();
  `);
  // Policies : restrictive comme en production + permissive « pire cas » ouverte.
  const RESTR = `(( SELECT est_collaborateur_actif() AS est_collaborateur_actif))`;
  for (const [nom, , , restrictive] of CAT.tables) {
    if (nom === "invest_portail_comptes") continue;
    const sans = CAT.tables_sans_restrictive[nom];
    if (restrictive) {
      await db.exec(`create policy profero_collaborateurs_seulement on public.${qi(nom)} as restrictive for all to authenticated using ${RESTR} with check ${RESTR};`);
      await db.exec(`create policy pire_cas_ouvert on public.${qi(nom)} for all to authenticated using (true) with check (true);`);
    } else if (/est_collaborateur_actif/.test(sans || "")) {
      await db.exec(`create policy lecture on public.${qi(nom)} for select to authenticated using (public.est_collaborateur_actif());`);
    } else {
      assert.match(sans || "", /aucune policy/, `table sans restrictive non décrite : ${nom}`);
    }
  }
  await db.exec(`create policy pire_cas_ouvert on public.invest_portail_comptes for all to authenticated using (true) with check (true);`);
  // Vues : security_invoker (droits de l'appelant) ou portail (filtrées sur portail_client_id()).
  for (const [nom, options, droits, filtrePortail] of CAT.vues) {
    if (filtrePortail) {
      await db.exec(`create view public.${qi(nom)} with (security_barrier=true) as
        select c.id, c.client_id from public.invest_portail_comptes c where c.client_id = public.portail_client_id();`);
    } else {
      assert.equal(options, "security_invoker=true", `vue non filtrée sans security_invoker : ${nom}`);
      await db.exec(`create view public.${qi(nom)} with (security_invoker=true) as select * from public.chantiers;`);
    }
    if (droits.includes("r")) await db.exec(`grant select on public.${qi(nom)} to authenticated;`);
  }
  // Storage : restrictive de production + permissive pire cas sur ses buckets ;
  // les deux buckets fermés par leurs propres policies le restent.
  const liste = CAT.storage.restrictive_buckets.map(lit).join(", ");
  await db.exec(`
    create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
      using ((bucket_id <> all (array[${liste}])) or (select public.est_collaborateur_actif()))
      with check ((bucket_id <> all (array[${liste}])) or (select public.est_collaborateur_actif()));
    create policy pire_cas_ouvert on storage.objects for all to authenticated
      using (bucket_id = any (array[${liste}])) with check (bucket_id = any (array[${liste}]));
    create policy reserves_collaborateurs on storage.objects for all to authenticated
      using (bucket_id in ('notes-ouvriers', 'factures-privees') and public.est_collaborateur_actif())
      with check (bucket_id in ('notes-ouvriers', 'factures-privees') and public.est_collaborateur_actif());
  `);
  if (migration) await db.exec(MIGRATION);
  await donnees(db, { migration });
  return db;
}

// ── Données fictives ────────────────────────────────────────────────────────
const tachesManuelles = [
  { id: "t1", nom: "", avancement: 100, heures_estimees: 3, ratio: 0.5, prix_ht: 987654.32 },
  { id: "t2", nom: "", avancement: 100, heures_estimees: 1, ratio: 0.5 },
];
const ouvrage = (id, libelle, taches = [], extra = {}) => ({
  id, libelle, quantite: 12.5, unite: "m²", prix_ht: 987654.32, cout_materiaux: 123456.78, heures_devis: 4321,
  heures_estimees: 4321, lot_id: "lot-1", materiaux_liens: [{ prix: 987654.32 }], taches, ...extra,
});
const OUVRAGES_A = [
  ouvrage("o-peinture", "Peinture des murs"),
  ouvrage("o-sol", "Pose de sol", tachesManuelles),
  ouvrage("o-mixte", "Plafond", [{ id: "m1", avancement: 20, heures_estimees: 5 }, { id: "m2", avancement: 80, heures_estimees: 1 }]),
];
async function donnees(db, { migration }) {
  const users = Object.keys(EMAIL).map((k) => `(${lit(ID[k])}, ${lit(EMAIL[k])})`).join(", ");
  await db.exec(`
    insert into auth.users (id, email) values ${users};
    insert into auth.sessions (user_id) select id from auth.users;
    insert into public.utilisateurs (email, nom, role, actif) values
      ('admin@test.fr','Admin','admin',true), ('conducteur@test.fr','Conducteur Test','conducteur',true),
      ('ouvrier@test.fr','Ouvrier','ouvrier',true), ('double@artisan-a.test','Double','conducteur',true),
      ('jean@artisan-a.test','Ancienne fiche de Jean','conducteur',false);
    insert into public.invest_clients (id, valeur) values (${lit(ID.invClient)}, 'client fictif');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values
      (${lit(ID.invClient)}, ${lit(ID.client)}), (${lit(ID.invClient)}, ${lit(ID.stCli)});
    insert into public.fournisseurs (id, nom, est_sous_traitant, regime_tva, tolerance_ht, regles_numero) values
      (${lit(ID.FA)}, 'ARTISAN A', true, 'franchise', 0.05, '{"prix": 987654.32}'),
      (${lit(ID.FB)}, 'ARTISAN B', true, 'autoliquidation', 0.05, '{}'),
      (${lit(ID.FN)}, 'NEGOCE NORMAL', false, 'normale', 0.05, '{}');
    insert into public.operations (id, nom, adresse, invest_budget_transmis) values
      ('op-a', 'Opération A', '12 rue des Essais, 49000 Ville-Test', 987654.32),
      ('op-b', 'Opération B', 'Rue de B', 55555);
    insert into public.chantiers (id, operation_id, nom, statut, mode_execution, sous_traitant_id, montant_sous_traite_ht, intervention_debut, intervention_fin, donnees) values
      ('c-a1', 'op-a', 'Chantier A1', 'en_cours', 'sous_traite', ${lit(ID.FA)}, 9000, '2026-12-01', '2026-12-20', '{"prix": 987654.32}'),
      ('c-a2', 'op-a', 'Chantier A2', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null, null, '{}'),
      ('c-amb', 'op-a', 'Chantier A ambigu', 'en_cours', 'sous_traite', ${lit(ID.FA)}, 100, null, null, '{}'),
      ('c-int', 'op-a', 'Chantier interne', 'en_cours', 'interne', ${lit(ID.FA)}, 55555, null, null, '{}'),
      ('c-b1', 'op-b', 'Chantier B secret', 'en_cours', 'sous_traite', ${lit(ID.FB)}, 55555, null, null, '{}');
    insert into public.phasages (chantier_id, chantier_nom, ouvrages) values
      ('c-a1', 'Chantier A1', ${lit(JSON.stringify(OUVRAGES_A))}::jsonb),
      ('c-a2', 'Chantier A2', ${lit(JSON.stringify(OUVRAGES_A))}::jsonb),
      ('c-amb', 'Chantier A ambigu', '[]'::jsonb), ('c-amb', 'Chantier A ambigu (doublon)', '[]'::jsonb),
      ('c-int', 'Chantier interne', ${lit(JSON.stringify(OUVRAGES_A))}::jsonb),
      ('c-b1', 'Chantier B secret', ${lit(JSON.stringify([ouvrage("o-b", "Chantier B secret ouvrage")]))}::jsonb);
    insert into public.plans (name, chantier_id, data) values
      ('Plan RDC', 'c-a1', '{"segments": [], "cotes": [{"valeur": 2.5}]}'),
      ('Plan B', 'c-b1', '{"segments": [], "note": "Chantier B secret"}'),
      ('Plan interne', 'c-int', '{}');
    insert into public.pointages (chantier_id, tache_id, ouvrier, date, heures, taux_horaire) values ('c-a1', 't1', 'Paul', '2026-11-01', 7, 77.77);
    insert into storage.objects (bucket_id, name) select b, 'chantiers/fichier.jpg' from unnest(array[${CAT.storage.buckets.map(lit).join(", ")}]) b;
  `);
  if (migration) {
    await db.exec(`
      insert into public.sous_traitant_comptes (auth_user_id, fournisseur_id, nom, actif) values
        (${lit(ID.stA1)}, ${lit(ID.FA)}, 'Jean Testeur', true), (${lit(ID.stA2)}, ${lit(ID.FA)}, null, true),
        (${lit(ID.stB)}, ${lit(ID.FB)}, 'Béa', true), (${lit(ID.stOff)}, ${lit(ID.FA)}, 'Ancien', false),
        (${lit(ID.stDouble)}, ${lit(ID.FA)}, 'Double', true), (${lit(ID.stCli)}, ${lit(ID.FA)}, 'Aussi client', true);
    `);
  }
  // Une ligne dans chaque autre table : rien ne doit en sortir.
  for (const [nom] of CAT.tables) {
    if (TABLES_REELLES.has(nom) || ["invest_portail_comptes", "invest_clients", "fournisseurs", "chantiers", "operations"].includes(nom)) continue;
    await db.exec(`insert into public.${qi(nom)} (valeur) values ('donnée fictive 987654.32');`);
  }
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
const un = async (db, k, sql, params) => {
  const r = await comme(db, k, sql, params);
  if (r.erreur) throw r.erreur;
  return r.rows[0];
};
const hook = async (db, userId) => (await db.transaction(async (tx) => {
  await tx.query(`select set_config('role','supabase_auth_admin',true)`);
  const ev = { user_id: userId, claims: { sub: userId, role: "authenticated" }, authentication_method: "password" };
  return tx.query(`select public.acces_profero_hook($1::jsonb) as r`, [JSON.stringify(ev)]);
})).rows[0].r;
const corps = async (db, f) => (await db.query(`select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [f])).rows[0]?.prosrc;
// Lu en superutilisateur : une sous-requête exécutée sous le jeton du sous-traitant serait filtrée par la RLS.
const idPlan = async (d, nom) => (await d.query(`select id from public.plans where name = $1`, [nom])).rows[0]?.id;
const aujourdhuiParis = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

// Parcours récursif d'une réponse : aucune clé monétaire, aucune valeur sentinelle.
// Une clé est découpée en mots (« montant_contrat_ht » → montant, contrat, ht) : un mot monétaire l'interdit.
const MOT_INTERDIT = /^(prix|couts?|coûts?|marges?|tarifs?|taux|tva|factur\w*|devis|ventes?|vendus?|achats?|heures?|ratios?|montants?|budgets?|r[eè]gles?|r[eè]glements?|honoraires?|tolerance|ht|ttc|materiaux|materiau\w*|remises?|coef\w*|pu)$/i;
const CLE_INTERDITE = { test: (k) => k.split(/[^a-zA-Zàâçéèêëîïôûùüÿœæ0-9]+|(?=[A-Z])/).some((m) => MOT_INTERDIT.test(m)) };
const CLES_PERMISES = new Set(["montant_contrat_ht"]);
function scannerPrix(valeur, chemin = "réponse") {
  const fautes = [];
  const visiter = (v, c) => {
    if (Array.isArray(v)) v.forEach((x, i) => visiter(x, `${c}[${i}]`));
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (CLE_INTERDITE.test(k) && !CLES_PERMISES.has(k)) fautes.push(`${c}.${k}`);
        visiter(x, `${c}.${k}`);
      }
    }
  };
  visiter(valeur, chemin);
  const texte = JSON.stringify(valeur);
  for (const s of SENTINELLES) if (texte.includes(s)) fautes.push(`valeur interdite « ${s} »`);
  return fautes;
}

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
const base = { avant: null, apres: null };
const db = async () => (base.apres ??= await construire({ migration: true }));
const dbAvant = async () => (base.avant ??= await construire({ migration: false }));
const TABLES = CAT.tables.map(([n]) => n);
const FONCTIONS_ST = [
  ["sous_traitant_moi", "select public.sous_traitant_moi() r"],
  ["sous_traitant_mes_chantiers", "select public.sous_traitant_mes_chantiers() r"],
  ["sous_traitant_chantier", "select public.sous_traitant_chantier('c-a1') r"],
  ["sous_traitant_plan", "select public.sous_traitant_plan('00000000-0000-4000-8000-0000000000ff') r"],
  ["sous_traitant_saisir_avancement", "select public.sous_traitant_saisir_avancement('c-a1', 'o-peinture', 10) r"],
];

// ── 1. Réplique fidèle ──────────────────────────────────────────────────────
test("1.1 réplique : 209 tables, 19 vues, 8 buckets ; fonctions d'accès identiques à la production (md5)", async () => {
  const d = await dbAvant();
  assert.equal(CAT.tables.length, 209);
  assert.equal(CAT.vues.length, 19);
  assert.equal(CAT.storage.buckets.length, 8);
  for (const [f, attendu] of Object.entries(CAT.acces_actuels)) {
    if (f.startsWith("_")) continue;
    assert.equal(md5(await corps(d, f)), attendu, `corps de ${f} différent de la production`);
  }
  const n = (await d.query(`select count(*)::int n from pg_tables where schemaname = 'public'`)).rows[0].n;
  assert.equal(n, 209);
});

// ── 2. Hook ─────────────────────────────────────────────────────────────────
test("2.1 hook : sous-traitant actif → étiquette client_invest (externe), jamais collaborateur", async () => {
  const d = await db();
  for (const k of ["stA1", "stA2", "stB"]) assert.equal((await hook(d, ID[k])).claims?.profero_population, "client_invest", k);
});
test("2.2 hook : une identité = une population ; désactivé, collaborateur aussi, client aussi, sans compte → refus 403", async () => {
  const d = await db();
  for (const k of ["stOff", "stDouble", "stCli", "libre"]) assert.equal((await hook(d, ID[k])).error?.http_code, 403, k);
});
test("2.3 hook : collaborateurs et clients Invest inchangés", async () => {
  const d = await db();
  assert.equal((await hook(d, ID.admin)).claims.profero_population, "collaborateur");
  assert.equal((await hook(d, ID.ouvrier)).claims.profero_population, "collaborateur");
  assert.equal((await hook(d, ID.client)).claims.profero_population, "client_invest");
});
test("2.4 un compte ne peut être rattaché qu'à une fiche marquée sous-traitant", async () => {
  const d = await db();
  await assert.rejects(() => d.query(`insert into public.sous_traitant_comptes (auth_user_id, fournisseur_id) values ($1, $2)`, [ID.libre, ID.FN]), /sous-traitant/);
  await assert.rejects(() => d.query(`insert into public.sous_traitant_comptes (auth_user_id, fournisseur_id) values ($1, $2)`, [ID.stA1, ID.FB]), "un compte = une seule fiche");
});
test("2.5 est_collaborateur_actif() est faux pour tout compte sous-traitant, vrai pour les collaborateurs", async () => {
  const d = await db();
  for (const k of EXTERNES.filter((k) => k !== "stA1_etiquete_collab")) {
    assert.equal((await un(d, k, `select public.est_collaborateur_actif() v`)).v, false, k);
  }
  assert.equal((await un(d, "admin", `select public.est_collaborateur_actif() v`)).v, true);
  assert.equal((await un(d, "stDouble", `select public.est_collaborateur_actif() v`)).v, false, "fiche collaborateur active mais jeton externe");
});

// ── 3. Tables et vues ───────────────────────────────────────────────────────
let compteurTables = 0;
test("3.1 aucune table de public lisible : 0 ligne ou refus, pour chaque compte externe", async () => {
  const d = await db();
  const toutes = [...TABLES, "sous_traitant_comptes"];
  for (const k of EXTERNES) {
    for (const t of toutes) {
      const r = await comme(d, k, `select count(*)::int n from public.${qi(t)}`);
      assert.ok(r.erreur || r.rows[0].n === 0, `${k} lit ${r.rows[0]?.n} ligne(s) de ${t}`);
      compteurTables++;
    }
  }
});
test("3.2 aucune écriture : création refusée, modification et suppression sans effet, sur chaque table", async () => {
  const d = await db();
  const toutes = [...TABLES, "sous_traitant_comptes"];
  // Une ligne valide par table (copie d'une ligne existante avec un nouvel id) : seule la RLS peut refuser.
  const modeles = {};
  for (const t of toutes) {
    const r = await d.query(`select to_jsonb(x) - 'id' as j from public.${qi(t)} x limit 1`);
    modeles[t] = r.rows[0]?.j ?? {};
  }
  for (const k of ["stA1", "stB", "stOff", "libre"]) {
    for (const t of toutes) {
      const ins = await comme(d, k, `insert into public.${qi(t)} select * from jsonb_populate_record(null::public.${qi(t)}, $1::jsonb)`,
        [JSON.stringify({ ...modeles[t], id: "eeeeeeee-0000-4000-8000-00000000000e" })]);
      // 42501 = refus des droits (RLS ou absence de droit). Seule exception : sur sous_traitant_comptes,
      // le contrôle de la fiche (23514) refuse avant même la RLS, faute de pouvoir lire la fiche.
      const attendu = t === "sous_traitant_comptes" ? ["42501", "23514"] : ["42501"];
      assert.ok(attendu.includes(ins.erreur?.code), `${k} : création dans ${t} non refusée (${ins.erreur?.code} ${ins.erreur?.message ?? "acceptée"})`);
      const upd = await comme(d, k, `update public.${qi(t)} set id = id`);
      assert.ok(upd.erreur || upd.n === 0, `${k} modifie ${upd.n} ligne(s) de ${t}`);
      const del = await comme(d, k, `delete from public.${qi(t)}`);
      assert.ok(del.erreur || del.n === 0, `${k} supprime ${del.n} ligne(s) de ${t}`);
    }
  }
  assert.equal((await d.query(`select count(*)::int n from public.sous_traitant_comptes`)).rows[0].n, 6, "aucune ligne perdue");
});
test("3.3 aucune vue lisible (19 vues, dont les 14 du portail client)", async () => {
  const d = await db();
  for (const k of EXTERNES) {
    for (const [v] of CAT.vues) {
      const r = await comme(d, k, `select count(*)::int n from public.${qi(v)}`);
      // « client » et « stCli » portent un vrai lien de portail client : leurs vues portail_* sont les leurs.
      assert.ok(r.erreur || r.rows[0].n === 0 || (["client", "stCli"].includes(k) && v.startsWith("portail_")), `${k} lit la vue ${v}`);
    }
  }
  // Témoin : le client Invest voit toujours SON portail.
  assert.ok((await un(d, "client", `select count(*)::int n from public.portail_client`)).n > 0);
  assert.ok((await un(d, "stCli", `select count(*)::int n from public.portail_client`)).n > 0, "témoin : jeton client valide");
});

// ── 4. Storage ──────────────────────────────────────────────────────────────
test("4.1 aucun bucket : ni lecture, ni dépôt, ni suppression", async () => {
  const d = await db();
  for (const k of ["stA1", "stB", "stOff"]) {
    assert.equal((await un(d, k, `select count(*)::int n from storage.objects`)).n, 0, k);
    for (const b of CAT.storage.buckets) {
      const r = await comme(d, k, `insert into storage.objects (bucket_id, name) values ($1, 'chantiers/depot.jpg')`, [b]);
      assert.equal(r.erreur?.code, "42501", `${k} dépose dans ${b}`);
    }
    const del = await comme(d, k, `delete from storage.objects`);
    assert.ok(del.erreur || del.n === 0);
  }
  assert.equal((await un(d, "admin", `select count(*)::int n from storage.objects`)).n, 8, "témoin : un collaborateur voit les 8 fichiers");
});

// ── 5. Collaborateurs inchangés ─────────────────────────────────────────────
test("5.1 collaborateurs : lecture et écriture identiques avant / après la migration, table par table", async () => {
  const avant = await dbAvant(), apres = await db();
  for (const k of ["admin", "conducteur", "ouvrier"]) {
    for (const t of TABLES) {
      const a = await comme(avant, k, `select count(*)::int n from public.${qi(t)}`);
      const b = await comme(apres, k, `select count(*)::int n from public.${qi(t)}`);
      assert.equal(b.erreur?.code ?? b.rows[0].n, a.erreur?.code ?? a.rows[0].n, `${k} / ${t}`);
      const ua = await comme(avant, k, `update public.${qi(t)} set id = id`);
      const ub = await comme(apres, k, `update public.${qi(t)} set id = id`);
      assert.equal(ub.erreur?.code ?? ub.n, ua.erreur?.code ?? ua.n, `${k} / modification ${t}`);
    }
  }
  assert.equal((await un(apres, "admin", `select count(*)::int n from public.sous_traitant_comptes`)).n, 6, "l'administrateur gère les comptes");
  assert.equal((await un(apres, "conducteur", `select count(*)::int n from public.sous_traitant_comptes`)).n, 0, "un conducteur ne voit pas les comptes");
});

// ── 6. Lecture ──────────────────────────────────────────────────────────────
test("6.1 « mes chantiers » : uniquement ses chantiers sous-traités (pas l'interne à sa fiche, rien de B)", async () => {
  const d = await db();
  const a = (await un(d, "stA1", `select public.sous_traitant_mes_chantiers() r`)).r;
  assert.deepEqual(a.map((c) => c.id).sort(), ["c-a1", "c-a2", "c-amb"]);
  const a2 = (await un(d, "stA2", `select public.sous_traitant_mes_chantiers() r`)).r;
  assert.deepEqual(a2.map((c) => c.id).sort(), ["c-a1", "c-a2", "c-amb"], "deux comptes d'une même fiche voient la même chose");
  const b = (await un(d, "stB", `select public.sous_traitant_mes_chantiers() r`)).r;
  assert.deepEqual(b.map((c) => c.id), ["c-b1"]);
  const c1 = a.find((c) => c.id === "c-a1");
  assert.deepEqual(Object.keys(c1).sort(), ["adresse", "archive", "id", "intervention_debut", "intervention_fin", "montant_contrat_ht", "nom", "operation", "statut"]);
  assert.equal(c1.adresse, "12 rue des Essais, 49000 Ville-Test");
  assert.equal(Number(c1.montant_contrat_ht), 9000, "il voit le montant de SON contrat");
  assert.equal(a.find((c) => c.id === "c-a2").montant_contrat_ht, null, "montant non renseigné : null, jamais 0");
  assert.deepEqual(scannerPrix(a), []);
  assert.deepEqual(scannerPrix(b).filter((f) => !/ARTISAN B|Chantier B|Opération B|Rue de B|55555/.test(f)), []);
});
test("6.2 fiche chantier : ouvrages = libellé, quantité, unité, avancement ; aucun prix nulle part", async () => {
  const d = await db();
  const r = (await un(d, "stA1", `select public.sous_traitant_chantier('c-a1') r`)).r;
  assert.equal(r.ouvrages_etat, "ok");
  assert.deepEqual(r.ouvrages.map((o) => Object.keys(o).sort().join(",")), Array(3).fill("avancement,avancement_connu,id,libelle,quantite,unite"));
  assert.deepEqual(r.ouvrages.map((o) => [o.id, o.libelle, Number(o.quantite), o.unite]), [
    ["o-peinture", "Peinture des murs", 12.5, "m²"], ["o-sol", "Pose de sol", 12.5, "m²"], ["o-mixte", "Plafond", 12.5, "m²"]]);
  assert.deepEqual(r.ouvrages.map((o) => [o.avancement === null ? null : Number(o.avancement), o.avancement_connu]),
    [[0, true], [100, true], [null, false]], "tâches à des % différents : « à confirmer », jamais un chiffre inventé");
  assert.deepEqual(r.plans.map((p) => p.nom), ["Plan RDC"]);
  assert.deepEqual(scannerPrix(r), []);
  const plan = (await un(d, "stA1", `select public.sous_traitant_plan($1) r`, [await idPlan(d, "Plan RDC")])).r;
  assert.equal(plan.nom, "Plan RDC");
  assert.deepEqual(scannerPrix(plan), []);
});
test("6.3 rien de B, rien d'interne : le chantier ou le plan d'un autre « n'existe pas » (null)", async () => {
  const d = await db();
  for (const c of ["c-b1", "c-int", "inexistant"]) assert.equal((await un(d, "stA1", `select public.sous_traitant_chantier($1) r`, [c])).r, null, c);
  for (const p of ["Plan B", "Plan interne"]) {
    const id = await idPlan(d, p);
    assert.ok(id, `plan ${p} présent`);
    assert.equal((await un(d, "stA1", `select public.sous_traitant_plan($1) r`, [id])).r, null, p);
  }
  assert.equal((await un(d, "stB", `select public.sous_traitant_chantier('c-a1') r`)).r, null);
});
test("6.4 deux phasages pour un chantier : « à vérifier par Profero », pas de choix à sa place", async () => {
  const d = await db();
  const r = (await un(d, "stA1", `select public.sous_traitant_chantier('c-amb') r`)).r;
  assert.equal(r.ouvrages_etat, "a_verifier_par_profero");
  assert.equal(r.ouvrages, null);
});
test("6.5 tout compte qui n'est pas un sous-traitant actif est REFUSÉ (erreur, jamais une liste vide)", async () => {
  const d = await db();
  for (const k of ["stOff", "stDouble", "stCli", "client", "libre", "stA1_sans_etiquette", "stA1_etiquete_collab", "admin", "conducteur"]) {
    for (const [f, sql] of FONCTIONS_ST) {
      const r = await comme(d, k, sql);
      assert.equal(r.erreur?.code, "42501", `${k} / ${f} : ${r.erreur?.message ?? JSON.stringify(r.rows)}`);
    }
  }
  for (const [f, sql] of FONCTIONS_ST) {
    const r = await sous(d, "anon", { role: "anon" }, sql);
    assert.ok(r.erreur, `anon / ${f}`);
  }
});

// ── 7. Écriture de l'avancement ─────────────────────────────────────────────
const journal = (d, chantier) => d.query(`select tache_id, avancement_avant::float av, avancement_apres::float ap, source, auteur, date_realisation::text d
  from public.avancement_journal where chantier_id = $1 order by created_at, tache_id`, [chantier]).then((r) => r.rows);
const phasage = (d, chantier) => d.query(`select id, ouvrages, revision::int rev from public.phasages where chantier_id = $1`, [chantier]).then((r) => r.rows[0]);
test("7.1 saisie 50 % : tâche gérée créée, journal « phasage » à son nom daté du jour, historique, révision", async () => {
  const d = await db();
  const av = await phasage(d, "c-a1");
  const nbHist = (await d.query(`select count(*)::int n from public.phasages_history`)).rows[0].n;
  const nbJournal = (await journal(d, "c-a1")).length;
  const r = (await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-a1', 'o-peinture', 50) r`)).r;
  assert.deepEqual(r, { ok: true, code: "enregistre", avancement: 50 });
  const ap = await phasage(d, "c-a1");
  assert.equal(ap.rev, av.rev + 1, "révision avancée : l'écran du conducteur verra le changement");
  assert.deepEqual(ap.ouvrages[0].taches, [ST.nouvelleTacheSousTraitance({ id: "o-peinture" }, 50)]);
  assert.deepEqual(ap.ouvrages.slice(1), av.ouvrages.slice(1), "les autres ouvrages ne bougent pas");
  const j = await journal(d, "c-a1");
  assert.equal(j.length, nbJournal + 1, "une seule ligne de journal ajoutée");
  assert.deepEqual(j.filter((l) => l.tache_id === "st_o-peinture"), [{ tache_id: "st_o-peinture", av: 0, ap: 50, source: "phasage", auteur: "Jean Testeur (sous-traitant ARTISAN A)", d: aujourdhuiParis() }]);
  assert.equal((await d.query(`select count(*)::int n from public.phasages_history`)).rows[0].n, nbHist + 1);
  assert.equal(avancementOuvrage(ap.ouvrages[0]), 50, "le module de calcul existant lit bien 50 %");
});
test("7.2 même résultat que l'écran du conducteur (module JS + conducteur_sauvegarder_phasage_v2)", async () => {
  const d = await db();
  // Conducteur sur c-a2 (mêmes ouvrages) : exactement le chemin de PhasageV2.jsx.
  const p = await phasage(d, "c-a2");
  const { ouvrages } = ST.appliquerAvancementSaisiDansListe(p.ouvrages, "o-peinture", 50);
  const rc = (await un(d, "conducteur", `select public.conducteur_sauvegarder_phasage_v2($1, $2, $3::jsonb, null, $4::jsonb) r`,
    [p.id, p.rev, JSON.stringify(ouvrages), JSON.stringify({ source: "phasage", dates: {}, auteur: "Conducteur Test" })])).r;
  assert.equal(rc.ok, true);
  assert.deepEqual((await phasage(d, "c-a2")).ouvrages, (await phasage(d, "c-a1")).ouvrages, "mêmes ouvrages écrits");
  const ja = (await journal(d, "c-a1")).map(({ auteur, ...x }) => x), jc = (await journal(d, "c-a2")).map(({ auteur, ...x }) => x);
  assert.deepEqual(jc, ja, "mêmes lignes de journal (hors auteur)");
});
test("7.3 tâches déjà présentes mises au même % ; même % = rien écrit ; bornes 0-100 ; % illisible refusé", async () => {
  const d = await db();
  let r = (await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-a1', 'o-sol', 60) r`)).r;
  assert.equal(r.code, "enregistre");
  const o = (await phasage(d, "c-a1")).ouvrages[1];
  assert.deepEqual(o.taches.map((t) => [t.id, t.avancement]), [["t1", 60], ["t2", 60]]);
  assert.equal(o.taches[0].prix_ht, 987654.32, "les autres champs des tâches ne sont pas touchés");
  const n = (await journal(d, "c-a1")).length;
  r = (await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-a1', 'o-sol', 60.2) r`)).r;
  assert.deepEqual(r, { ok: true, code: "inchange", avancement: 60 });
  assert.equal((await journal(d, "c-a1")).length, n, "aucune ligne de journal pour un % identique");
  assert.equal((await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-a1', 'o-mixte', 150) r`)).r.avancement, 100);
  assert.equal((await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-a1', 'o-mixte', -4) r`)).r.avancement, 0);
  assert.equal((await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-a1', 'o-mixte', null) r`)).r.code, "pourcentage_invalide");
  assert.equal((await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-a1', 'inconnu', 10) r`)).r.code, "ouvrage_introuvable");
});
test("7.4 aucune écriture chez B, sur un chantier interne ou ambigu ; B n'écrit pas chez A", async () => {
  const d = await db();
  const avB = await phasage(d, "c-b1"), avI = await phasage(d, "c-int"), avA = await phasage(d, "c-a1");
  for (const c of ["c-b1", "c-int"]) {
    assert.equal((await un(d, "stA1", `select public.sous_traitant_saisir_avancement($1, 'o-b', 50) r`, [c])).r.code, "chantier_introuvable", c);
    assert.equal((await un(d, "stA1", `select public.sous_traitant_saisir_avancement($1, 'o-peinture', 50) r`, [c])).r.code, "chantier_introuvable", c);
  }
  assert.equal((await un(d, "stA1", `select public.sous_traitant_saisir_avancement('c-amb', 'x', 50) r`)).r.code, "phasage_ambigu");
  assert.equal((await un(d, "stB", `select public.sous_traitant_saisir_avancement('c-a1', 'o-peinture', 0) r`)).r.code, "chantier_introuvable");
  assert.deepEqual(await phasage(d, "c-b1"), avB);
  assert.deepEqual(await phasage(d, "c-int"), avI);
  assert.deepEqual(await phasage(d, "c-a1"), avA);
});
test("7.5 le conducteur peut corriger ensuite, avec son propre nom au journal", async () => {
  const d = await db();
  const p = await phasage(d, "c-a1");
  const { ouvrages } = ST.appliquerAvancementSaisiDansListe(p.ouvrages, "o-peinture", 30);
  const rc = (await un(d, "conducteur", `select public.conducteur_sauvegarder_phasage_v2($1, $2, $3::jsonb, null, $4::jsonb) r`,
    [p.id, p.rev, JSON.stringify(ouvrages), JSON.stringify({ source: "phasage", dates: {}, auteur: "Conducteur Test" })])).r;
  assert.equal(rc.ok, true);
  const j = (await journal(d, "c-a1")).filter((l) => l.tache_id === "st_o-peinture");
  assert.deepEqual(j.map((l) => [l.av, l.ap, l.auteur]), [[0, 50, "Jean Testeur (sous-traitant ARTISAN A)"], [50, 30, "Conducteur Test"]]);
  assert.equal(Number((await un(d, "stA1", `select public.sous_traitant_chantier('c-a1') r`)).r.ouvrages[0].avancement), 30, "il voit la correction");
});
test("7.6 compte sans nom : l'auteur du journal est la fiche fournisseur", async () => {
  const d = await db();
  await un(d, "stA2", `select public.sous_traitant_saisir_avancement('c-a1', 'o-peinture', 35) r`);
  const j = (await journal(d, "c-a1")).filter((l) => l.tache_id === "st_o-peinture").at(-1);
  assert.equal(j.auteur, "ARTISAN A (sous-traitant)");
});

// ── 8. Règle SQL = module JS ────────────────────────────────────────────────
test("8.1 la règle d'avancement de la base donne exactement le résultat du module avancementSousTraite.mjs", async () => {
  const d = await db();
  const OUV = [
    { id: "a", taches: [] }, { id: "b" }, { id: "c", taches: [{ id: "x", avancement: 0 }] },
    { id: "d", taches: [{ id: "x", avancement: 100 }, { id: "y", avancement: 100, heures_estimees: 4 }] },
    { id: "e", taches: [{ id: "x", avancement: 10, hors_devis: true }, { id: "y", avancement: 20 }] },
    { id: "f", taches: [{ id: "x", avancement: 10, hors_devis: true }, { id: "y", avancement: 30, hors_devis: true }] },
    { id: "g", taches: [{ id: "x", avancement: 10, nature: "reprise" }, { id: "y", avancement: 40 }] },
    { id: "h", taches: [{ id: "x", avancement: 10, nature: "reprise" }] },
    { id: "i", taches: [{ id: "x", avancement: "50" }, { id: "y" }, { id: "z", avancement: null }] },
    { id: "j", taches: [{ id: "x", avancement: "50,5" }, { id: "y", avancement: " 50 " }, { id: "z", avancement: "" }] },
    { id: "k", taches: [{ id: "st_k", geree_par: "sous_traitance", avancement: 50, heures_estimees: 0 }] },
    { id: "l", taches: [{ id: "x", avancement: 50, hors_devis: false }, { id: "y", avancement: 50, nature: "normale" }] },
    { id: 12, taches: [] },
  ];
  let n = 0;
  for (const o of OUV) {
    for (const v of [0, 1, 10, 30, 40, 49.5, 50, 50.4, 99.5, 100, 120, -3]) {
      const pJs = ST.normaliserPourcentageSaisi(v);
      const pSql = (await d.query(`select greatest(0, least(100, round($1::numeric)))::int p`, [v])).rows[0].p;
      assert.equal(pSql, pJs, `arrondi de ${v}`);
      const js = ST.appliquerAvancementSaisi(o, v);
      const sql = (await d.query(`select public._st_appliquer_avancement($1::jsonb, $2) r`, [JSON.stringify(o), pSql])).rows[0].r;
      assert.equal(sql !== null, js.modifie, `ouvrage ${o.id}, ${v} % : modifié ?`);
      if (js.modifie) assert.deepEqual(sql, JSON.parse(JSON.stringify(js.ouvrage)), `ouvrage ${o.id}, ${v} %`);
      n++;
    }
    const aff = (await d.query(`select public._st_avancement_affiche($1::jsonb)::float a`, [JSON.stringify(o)])).rows[0].a;
    if (aff !== null) assert.equal(aff, avancementOuvrage(o), `% affiché ouvrage ${o.id}`);
  }
  assert.ok(n >= 130);
});

// ── 9. Désactivation ────────────────────────────────────────────────────────
test("9.1 désactivation : accès aux données coupé à l'instant, sessions supprimées, plus de jeton", async () => {
  const d = await construire({ migration: true });
  const sessions = async (k) => (await d.query(`select count(*)::int n from auth.sessions where user_id = $1`, [ID[k]])).rows[0].n;
  assert.equal(await sessions("stA1"), 1);
  assert.ok((await un(d, "stA1", `select public.sous_traitant_mes_chantiers() r`)).r.length > 0);
  await d.query(`update public.sous_traitant_comptes set actif = false, desactive_le = now() where auth_user_id = $1`, [ID.stA1]);
  assert.equal(await sessions("stA1"), 0, "sessions supprimées");
  for (const [f, sql] of FONCTIONS_ST) assert.equal((await comme(d, "stA1", sql)).erreur?.code, "42501", `${f} avec l'ancien jeton`);
  assert.equal((await hook(d, ID.stA1)).error?.http_code, 403);
  assert.equal(await sessions("stA2"), 1, "l'autre compte de la même fiche n'est pas touché");
  await d.query(`delete from public.sous_traitant_comptes where auth_user_id = $1`, [ID.stA2]);
  assert.equal(await sessions("stA2"), 0, "suppression de la ligne : sessions supprimées");
  await d.query(`update public.fournisseurs set est_sous_traitant = false where id = $1`, [ID.FB]);
  assert.equal((await comme(d, "stB", `select public.sous_traitant_mes_chantiers() r`)).erreur?.code, "42501", "fiche plus sous-traitante : coupé à l'instant");
  assert.equal((await hook(d, ID.stB)).error?.http_code, 403);
});

// ── 10. Audit des fonctions SECURITY DEFINER ────────────────────────────────
const FONCTIONS_DEFINER = {
  acces_profero_hook: { ecrit: [] },
  sous_traitant_fournisseur_id: { ecrit: [] },
  sous_traitant_moi: { ecrit: [] },
  sous_traitant_mes_chantiers: { ecrit: [] },
  sous_traitant_chantier: { ecrit: [] },
  sous_traitant_plan: { ecrit: [] },
  sous_traitant_saisir_avancement: { ecrit: ["update public.phasages"] },
  sous_traitant_comptes_revoquer_sessions: { ecrit: ["delete from auth.sessions"] },
};
test("10.1 chaque fonction SECURITY DEFINER : search_path vide, contrôle d'identité en tête, écritures limitées, jamais invest_dossier_etapes", async () => {
  assert.ok(!/invest_dossier_etapes/.test(MIGRATION.replace(/^--.*$/gm, "")), "la migration ne touche jamais invest_dossier_etapes");
  const blocs = [...MIGRATION.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)\nas \$\$([\s\S]*?)\$\$;/g)];
  const definer = blocs.filter((b) => /security definer/.test(b[3]));
  assert.deepEqual(definer.map((b) => b[1]).sort(), Object.keys(FONCTIONS_DEFINER).sort());
  for (const [, nom, , entete, corpsF] of blocs) {
    assert.match(entete, /set search_path = ''/, `${nom} : search_path`);
    const ecritures = [...corpsF.matchAll(/\b(insert\s+into\s+[\w.]+|update\s+[\w.]+\s|delete\s+from\s+[\w.]+)/gi)].map((m) => m[1].trim().replace(/\s+/g, " "));
    const permis = FONCTIONS_DEFINER[nom]?.ecrit ?? [];
    assert.deepEqual(ecritures, permis, `${nom} : écritures ${JSON.stringify(ecritures)}`);
    if (/^sous_traitant_(moi|mes_chantiers|chantier|plan|saisir_avancement)$/.test(nom)) {
      assert.match(corpsF, /^\s*declare\s+v_f uuid := public\.sous_traitant_fournisseur_id\(\);[\s\S]*?begin\s+if v_f is null then\s+raise exception 'Accès refusé' using errcode = '42501';/,
        `${nom} : contrôle d'identité en tête`);
    }
  }
});
test("10.2 droits d'exécution : 6 fonctions pour les comptes connectés, rien pour anon, règles internes fermées", async () => {
  const d = await db();
  const r = await d.query(`select p.proname, has_function_privilege('authenticated', p.oid, 'execute') auth, has_function_privilege('anon', p.oid, 'execute') anon,
      p.prosecdef def, array_to_string(p.proconfig, ',') conf
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'sous_traitant%' or left(p.proname, 4) = '_st_' or p.proname = 'acces_sous_traitant_autorise' or p.proname = 'acces_profero_hook')
    order by 1`);
  const ouvertes = r.rows.filter((x) => x.auth).map((x) => x.proname);
  assert.deepEqual(ouvertes, ["sous_traitant_chantier", "sous_traitant_fournisseur_id", "sous_traitant_mes_chantiers", "sous_traitant_moi", "sous_traitant_plan", "sous_traitant_saisir_avancement"]);
  assert.deepEqual(r.rows.filter((x) => x.anon).map((x) => x.proname), []);
  for (const x of r.rows) assert.match(x.conf ?? "", /search_path=""/, `${x.proname} : search_path`);
  // Les fonctions d'accès existantes ne bougent pas (corps identiques à la production).
  for (const f of ["est_collaborateur_actif", "acces_client_invest_autorise", "acces_collaborateur_autorise", "portail_client_id"]) {
    assert.equal(md5(await corps(d, f)), CAT.acces_actuels[f], `${f} modifiée`);
  }
});

// ── 11. Retour arrière ──────────────────────────────────────────────────────
test("11.1 retour arrière : hook identique à la production, table et fonctions retirées, sous-traitant refusé", async () => {
  const d = await construire({ migration: true });
  await d.exec(ROLLBACK);
  assert.equal(md5(await corps(d, "acces_profero_hook")), CAT.acces_actuels.acces_profero_hook);
  const reste = await d.query(`select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (proname like 'sous_traitant%' or left(proname, 4) = '_st_' or proname = 'acces_sous_traitant_autorise')`);
  assert.deepEqual(reste.rows, []);
  assert.equal((await d.query(`select to_regclass('public.sous_traitant_comptes') r`)).rows[0].r, null);
  assert.equal((await hook(d, ID.stA1)).error?.http_code, 403);
  assert.equal((await hook(d, ID.admin)).claims.profero_population, "collaborateur");
  assert.equal((await hook(d, ID.client)).claims.profero_population, "client_invest");
  await d.exec(MIGRATION);                                     // réapplicable après retour arrière
});

// ── Exécution ───────────────────────────────────────────────────────────────
let ok = 0;
const echecs = [];
for (const [nom, fn] of cas) {
  try { await fn(); ok++; console.log(`  ok   ${nom}`); }
  catch (e) { echecs.push(nom); console.log(`  ÉCHEC ${nom}\n       ${e.message.split("\n").join("\n       ")}`); }
}
console.log(`\n${ok}/${cas.length} contrôles verts (dont ${compteurTables} lectures de table par des comptes externes). Données : exemple issu des tests, données fictives.`);
if (echecs.length) process.exit(1);
