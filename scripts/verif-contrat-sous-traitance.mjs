#!/usr/bin/env node
// Vérification du CONTRAT DE SOUS-TRAITANCE (projet « Espace sous-traitant, suite », tâche 4) :
// déposé par le bureau dans le bloc Exécution, ouvert par le sous-traitant dans son espace.
// Migration : supabase/migrations/20261217180000_sous_traitant_contrat.sql (arrêt : droits d'accès).
//
// Sur un VRAI PostgreSQL (PGlite, en mémoire) : les tables du circuit avec leurs colonnes de
// production (scripts/fixtures/acces-prod-20261212.json, extrait en LECTURE SEULE), les fonctions
// d'accès DEPUIS LEURS FICHIERS (hook, 3a, liaison du portail, accès sous-traitant), puis la
// migration de la tâche 4. Faux jetons tels que le hook les pose.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//
// PIRE CAS VOLONTAIRE : les tables du circuit reçoivent en plus une policy permissive « ouverte à
// tout compte connecté » ; seule la restrictive profero_collaborateurs_seulement protège.
//
// Parties :
//   A. base : le sous-traitant obtient le chemin de SON contrat seulement ; refus 42501 pour tout
//      autre compte ; chantier d'un autre ; jamais le devis du sous-traitant ni un autre fichier ;
//      audit de la fonction SECURITY DEFINER ; retour arrière
//   B. fonction serveur sous-traitant-depot, action « contrat_url » : règles pures, ordre des contrôles
//   C. écrans : bureau (bloc Exécution) et espace sous-traitant (carte « Votre contrat »)
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-contrat-sous-traitance.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const FICHIER_MIGRATION = "supabase/migrations/20261217180000_sous_traitant_contrat.sql";
const MIGRATION = lire(FICHIER_MIGRATION);
const ROLLBACK = lire("sql/202612_sous_traitant_contrat_rollback.sql");
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

const m3a = TROIS_A.match(/create or replace function public\.est_collaborateur_actif\(\)[\s\S]*?grant execute on function public\.est_collaborateur_actif\(\) to authenticated;/);
assert.ok(m3a, "est_collaborateur_actif introuvable dans la migration 3a");
const qi = (s) => `"${s.replace(/"/g, '""')}"`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sansCom = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const sansComSql = (s) => s.replace(/--.*$/gm, "");

// ── Personas (toutes fictives) ──────────────────────────────────────────────
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ID = {
  admin: U(1), conducteur: U(2), ouvrier: U(3), stA1: U(11), stA2: U(12), stB: U(13), stOff: U(14), client: U(21), libre: U(22),
  FA: "aaaaaaaa-0000-4000-8000-00000000000a", FB: "bbbbbbbb-0000-4000-8000-00000000000b",
  invClient: "dddddddd-0000-4000-8000-00000000000d",
};
const EMAIL = {
  admin: "admin@test.fr", conducteur: "conducteur@test.fr", ouvrier: "ouvrier@test.fr",
  stA1: "jean@artisan-a.test", stA2: "aide@artisan-a.test", stB: "contact@artisan-b.test", stOff: "ancien@artisan-a.test",
  client: "client@exemple.test", libre: "libre@exemple.test",
};
const jeton = (k, population) => ({ sub: ID[k], email: EMAIL[k], role: "authenticated", ...(population ? { profero_population: population } : {}) });
const J = {
  admin: jeton("admin", "collaborateur"), conducteur: jeton("conducteur", "collaborateur"), ouvrier: jeton("ouvrier", "collaborateur"),
  stA1: jeton("stA1", "client_invest"), stA2: jeton("stA2", "client_invest"), stB: jeton("stB", "client_invest"), stOff: jeton("stOff", "client_invest"),
  client: jeton("client", "client_invest"), libre: jeton("libre", null), stA1_etiquete_collab: jeton("stA1", "collaborateur"),
};

// mon_role / est_ouvrier : définitions de production (pg_get_functiondef, lecture seule, 12/12/2026).
const FONCTIONS_ROLE = `
  create or replace function public.mon_role() returns text language sql stable security definer set search_path to 'public' as $$
    select u.role from public.utilisateurs u where u.email = auth.email() and u.actif is true limit 1; $$;
  create or replace function public.est_ouvrier() returns boolean language sql stable security definer set search_path to 'public' as $$
    select public.mon_role() = 'ouvrier'; $$;
  grant execute on function public.mon_role(), public.est_ouvrier() to authenticated;`;

// Chemins fictifs, au format produit par uploadDocumentChantier (dossier/horodatage_nom).
const CONTRAT_A1 = "sous-traitance-contrat/c-a1/1797500000000_Contrat_ST_A1.pdf";
const DEVIS_A1 = "sous-traitance-devis/c-a1/1797400000000_Devis_artisan.pdf";
const CONTRAT_B1 = "sous-traitance-contrat/c-b1/1797500000001_Contrat_B.pdf";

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
  await db.exec(`create table public.invest_clients (id uuid primary key default gen_random_uuid(), valeur text);`);
  await db.exec(HOOK);
  await db.exec(m3a[0]);
  await db.exec(CAT.fonctions.is_admin);
  await db.exec(CAT.fonctions._avancement_valeur);
  await db.exec(FONCTIONS_ROLE);
  await db.exec(LIAISON);
  await db.exec(`grant execute on function public.is_admin() to authenticated;`);
  for (const nom of TABLES_CIRCUIT) {
    await db.exec(`create policy profero_collaborateurs_seulement on public.${qi(nom)} as restrictive for all to authenticated
        using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
      create policy pire_cas_ouvert on public.${qi(nom)} for all to authenticated using (true) with check (true);`);
  }
  await db.exec(ACCES);
  await donnees(db);
  if (migration) await db.exec(MIGRATION);
  return db;
}

async function donnees(db) {
  const users = Object.keys(EMAIL).map((k) => `(${lit(ID[k])}, ${lit(EMAIL[k])})`).join(", ");
  const fiche = (chemin, nom) => lit(JSON.stringify({ chemin, nom, depose_le: "2026-12-17T09:00:00.000Z", depose_par: "Conducteur Test", taille: 1000, type: "application/pdf" }));
  const devis = lit(JSON.stringify({ devis_sous_traitant: { chemin: DEVIS_A1, nom: "Devis_artisan.pdf", montant_lu: 55555 } }));
  await db.exec(`
    insert into auth.users (id, email) values ${users};
    insert into public.utilisateurs (email, nom, role, actif) values
      ('admin@test.fr','Admin','admin',true), ('conducteur@test.fr','Conducteur Test','conducteur',true), ('ouvrier@test.fr','Ouvrier','ouvrier',true);
    insert into public.invest_clients (id, valeur) values (${lit(ID.invClient)}, 'client fictif');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values (${lit(ID.invClient)}, ${lit(ID.client)});
    insert into public.fournisseurs (id, nom, est_sous_traitant, regime_tva) values
      (${lit(ID.FA)}, 'ARTISAN A', true, 'franchise'), (${lit(ID.FB)}, 'ARTISAN B', true, 'autoliquidation');
    insert into public.operations (id, nom, adresse) values ('op-a', 'Opération A', '12 rue des Essais'), ('op-b', 'Opération B', 'Rue de B');
    insert into public.chantiers (id, operation_id, nom, statut, mode_execution, sous_traitant_id, montant_sous_traite_ht, archive_le, donnees) values
      ('c-a1', 'op-a', 'Chantier A1', 'en_cours', 'sous_traite', ${lit(ID.FA)}, 9000, null,
        (${devis}::jsonb || jsonb_build_object('contrat_sous_traitance', ${fiche(CONTRAT_A1, "Contrat ST A1.pdf")}::jsonb))),
      ('c-a2', 'op-a', 'Chantier A2 sans contrat', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null, ${devis}::jsonb),
      ('c-arch', 'op-a', 'Chantier A archivé', 'termine', 'sous_traite', ${lit(ID.FA)}, 100, now(),
        jsonb_build_object('contrat_sous_traitance', ${fiche("sous-traitance-contrat/c-arch/1797500000002_Contrat_arch.pdf", "Contrat archivé.pdf")}::jsonb)),
      ('c-int', 'op-a', 'Chantier interne', 'en_cours', 'interne', ${lit(ID.FA)}, 55555, null,
        jsonb_build_object('contrat_sous_traitance', ${fiche("sous-traitance-contrat/c-int/1797500000003_Contrat_int.pdf", "Contrat interne.pdf")}::jsonb)),
      ('c-b1', 'op-b', 'Chantier B secret', 'en_cours', 'sous_traite', ${lit(ID.FB)}, 55555, null,
        jsonb_build_object('contrat_sous_traitance', ${fiche(CONTRAT_B1, "Contrat B.pdf")}::jsonb)),
      ('c-piege-devis', 'op-a', 'Contrat qui pointe vers le devis', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null,
        jsonb_build_object('contrat_sous_traitance', ${fiche(DEVIS_A1, "faux.pdf")}::jsonb)),
      ('c-piege-autre', 'op-a', 'Contrat d''un autre chantier', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null,
        jsonb_build_object('contrat_sous_traitance', ${fiche(CONTRAT_B1, "faux.pdf")}::jsonb)),
      ('c-piege-remonte', 'op-a', 'Chemin qui remonte', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null,
        jsonb_build_object('contrat_sous_traitance', ${fiche("sous-traitance-contrat/c-piege-remonte/../../sous-traitance-devis/c-a1/x.pdf", "faux.pdf")}::jsonb)),
      ('c-piege-sousdossier', 'op-a', 'Sous-dossier', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null,
        jsonb_build_object('contrat_sous_traitance', ${fiche("sous-traitance-contrat/c-piege-sousdossier/a/b.pdf", "faux.pdf")}::jsonb)),
      ('c-piege-points', 'op-a', 'Nom « .. »', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null,
        jsonb_build_object('contrat_sous_traitance', ${fiche("sous-traitance-contrat/c-piege-points/..", "faux.pdf")}::jsonb)),
      ('c-piege-type', 'op-a', 'Fiche qui n''est pas un objet', 'en_cours', 'sous_traite', ${lit(ID.FA)}, null, null,
        jsonb_build_object('contrat_sous_traitance', ${lit(CONTRAT_A1)}::text));
    insert into public.sous_traitant_comptes (auth_user_id, fournisseur_id, nom, actif) values
      (${lit(ID.stA1)}, ${lit(ID.FA)}, 'Jean Testeur', true), (${lit(ID.stA2)}, ${lit(ID.FA)}, null, true),
      (${lit(ID.stB)}, ${lit(ID.FB)}, 'Béa', true), (${lit(ID.stOff)}, ${lit(ID.FA)}, 'Ancien', false);
  `);
}

// ── Outils ──────────────────────────────────────────────────────────────────
async function sous(db, role, claims, sql, params = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`select set_config('role', $1, true)`, [role]);
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? { role })]);
      const r = await tx.query(sql, params);
      return { rows: r.rows, erreur: null };
    });
  } catch (e) { return { rows: [], erreur: e }; }
}
const comme = (db, k, sql, params) => sous(db, "authenticated", J[k], sql, params);
const CONTRAT = `select public.sous_traitant_contrat_chantier($1) r`;
const contrat = async (db, k, chantier) => {
  const r = await comme(db, k, CONTRAT, [chantier]);
  if (r.erreur) throw r.erreur;
  return r.rows[0]?.r ?? null;
};

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
let base = null;
const db = async () => (base ??= await construire());

// ════════════════════════════════════════════════════════════════════════════
// A. BASE
// ════════════════════════════════════════════════════════════════════════════
test("A1. le sous-traitant obtient le chemin de SON contrat (et un collègue de la même entreprise aussi)", async () => {
  const d = await db();
  const r = await contrat(d, "stA1", "c-a1");
  assert.deepEqual(r, { disponible: true, etat: "ok", chemin: CONTRAT_A1, nom: "Contrat ST A1.pdf", depose_le: "2026-12-17T09:00:00.000Z" });
  assert.deepEqual(Object.keys(r).sort(), ["chemin", "depose_le", "disponible", "etat", "nom"], "liste blanche des champs renvoyés");
  assert.deepEqual(await contrat(d, "stA2", "c-a1"), r, "même fiche fournisseur, même contrat");
  // Chantier archivé : le contrat reste consultable (comme la fiche du chantier).
  assert.equal((await contrat(d, "stA1", "c-arch")).etat, "ok");
  // Le devis du sous-traitant, le montant, l'auteur côté Profero ne sortent jamais.
  const t = JSON.stringify(r);
  for (const interdit of ["devis", "55555", "9000", "Conducteur Test", "montant"]) assert.ok(!t.includes(interdit), `réponse : ${interdit}`);
});

test("A2. aucun contrat déposé → « absent », jamais le devis à la place", async () => {
  const d = await db();
  assert.deepEqual(await contrat(d, "stA1", "c-a2"), { disponible: false, etat: "absent" });
  // Fiche qui n'est pas un objet : traitée comme absente.
  assert.deepEqual(await contrat(d, "stA1", "c-piege-type"), { disponible: false, etat: "absent" });
});

test("A3. chantier d'un autre sous-traitant, chantier interne, chantier inconnu → rien (null)", async () => {
  const d = await db();
  assert.equal(await contrat(d, "stA1", "c-b1"), null, "A ne voit pas le contrat de B");
  assert.equal(await contrat(d, "stB", "c-a1"), null, "B ne voit pas le contrat de A");
  assert.equal(await contrat(d, "stA1", "c-int"), null, "chantier interne (même fournisseur) : rien");
  assert.equal(await contrat(d, "stA1", "inconnu"), null);
  assert.equal(await contrat(d, "stA1", null), null);
  // B obtient bien le sien (le refus de A n'est pas un refus général).
  assert.equal((await contrat(d, "stB", "c-b1")).chemin, CONTRAT_B1);
});

test("A4. refus 42501 pour un collaborateur, un client Invest, un compte sans rôle, un sous-traitant désactivé ; anon sans droit", async () => {
  const d = await db();
  for (const k of ["admin", "conducteur", "ouvrier", "client", "libre", "stA1_etiquete_collab", "stOff"]) {
    const r = await comme(d, k, CONTRAT, ["c-a1"]);
    assert.ok(r.erreur, `${k} : aurait dû être refusé`);
    assert.equal(r.erreur.code, "42501", `${k} : ${r.erreur.message}`);
  }
  const anon = await sous(d, "anon", { role: "anon" }, CONTRAT, ["c-a1"]);
  assert.match(String(anon.erreur?.message), /permission denied/);
  // Désactivation pendant l'usage : coupé à l'instant même.
  await d.exec(`update public.sous_traitant_comptes set actif = false where auth_user_id = ${lit(ID.stA2)}`);
  assert.equal((await comme(d, "stA2", CONTRAT, ["c-a1"])).erreur?.code, "42501");
  await d.exec(`update public.sous_traitant_comptes set actif = true where auth_user_id = ${lit(ID.stA2)}`);
  assert.equal((await contrat(d, "stA2", "c-a1")).etat, "ok", "réactivé : de nouveau ouvert");
  // Fiche fournisseur qui n'est plus marquée sous-traitant : refus.
  await d.exec(`update public.fournisseurs set est_sous_traitant = false where id = ${lit(ID.FB)}`);
  assert.equal((await comme(d, "stB", CONTRAT, ["c-b1"])).erreur?.code, "42501");
  await d.exec(`update public.fournisseurs set est_sous_traitant = true where id = ${lit(ID.FB)}`);
});

test("A5. jamais le devis du sous-traitant ni un autre fichier : chemin hors du dossier du contrat de CE chantier → « à vérifier par Profero », sans chemin", async () => {
  const d = await db();
  for (const c of ["c-piege-devis", "c-piege-autre", "c-piege-remonte", "c-piege-sousdossier", "c-piege-points"]) {
    const r = await contrat(d, "stA1", c);
    assert.deepEqual(r, { disponible: false, etat: "a_verifier_par_profero" }, c);
  }
  // Aucune voie vers le devis : sur aucun chantier, la réponse ne cite le dossier des devis.
  for (const c of ["c-a1", "c-a2", "c-arch", "c-piege-devis", "c-piege-autre", "c-piege-remonte"]) {
    assert.ok(!JSON.stringify(await contrat(d, "stA1", c)).includes("sous-traitance-devis"), c);
  }
  // Même règle de dossier que le bureau et la fonction serveur (identifiants à caractères spéciaux).
  const B = await importer("src/Renovation/contratSousTraitance.mjs");
  const R = await importer("supabase/functions/sous-traitant-depot/regles.mjs");
  for (const id of ["c-a1", "a/../b", "ch é 1", "x.y", "__", "AbC-12_z", "1797500000000"]) {
    const sql = (await d.query(`select 'sous-traitance-contrat/' || regexp_replace($1, '[^A-Za-z0-9_-]+', '_', 'g') || '/' r`, [id])).rows[0].r;
    assert.equal(`${B.dossierContratSousTraitance(id)}/`, sql, `bureau / base : ${id}`);
    assert.equal(R.dossierContrat(id), sql, `serveur / base : ${id}`);
  }
  assert.ok(MIGRATION.includes(`'sous-traitance-contrat/' || regexp_replace(c.id, '[^A-Za-z0-9_-]+', '_', 'g') || '/'`), "même expression dans la migration");
});

test("A6. isolement : le sous-traitant ne lit toujours pas la table des chantiers (pire cas : permissive ouverte)", async () => {
  const d = await db();
  for (const k of ["stA1", "stB"]) {
    const r = await comme(d, k, `select id, donnees from public.chantiers`);
    assert.equal(r.erreur, null);
    assert.equal(r.rows.length, 0, `${k} lit des chantiers directement`);
  }
  const r = await comme(d, "conducteur", `select count(*)::int n from public.chantiers`);
  assert.equal(r.rows[0].n, 11, "le bureau lit toujours tout");
});

test("A7. audit : SECURITY DEFINER, search_path vide, lecture seule, identité en tête, aucune écriture, droits d'exécution", async () => {
  const d = await db();
  const p = (await d.query(`select p.oid, prosecdef, proconfig, prosrc, provolatile, pg_get_userbyid(proowner) proprio
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and proname = 'sous_traitant_contrat_chantier'`)).rows;
  assert.equal(p.length, 1, "une seule signature");
  assert.equal(p[0].prosecdef, true, "SECURITY DEFINER");
  assert.deepEqual(p[0].proconfig, ['search_path=""'], "search_path vide");
  assert.equal(p[0].provolatile, "s", "stable : lecture seule");
  const corps = sansComSql(p[0].prosrc);
  assert.match(corps, /v_f uuid := public\.sous_traitant_fournisseur_id\(\);[\s\S]*?begin\s+if v_f is null then\s+raise exception 'Accès refusé' using errcode = '42501';/, "contrôle d'identité en tête");
  assert.match(corps, /where c\.id = p_chantier_id\s+and c\.sous_traitant_id = v_f\s+and c\.mode_execution = 'sous_traite';/, "son chantier, mode sous-traité");
  assert.ok(!/\b(insert\s+into|update|delete\s+from|truncate)\b/i.test(corps), "aucune écriture");
  assert.ok(!/invest_dossier_etapes|storage\.|auth\.|devis_sous_traitant|montant/i.test(corps), "hors périmètre");
  assert.deepEqual([...new Set([...corps.matchAll(/public\.([a-z_]+)/g)].map((m) => m[1]))].sort(), ["chantiers", "sous_traitant_fournisseur_id"], "seuls objets lus");
  assert.deepEqual([...new Set([...corps.matchAll(/donnees -> '([a-z_]+)'/g)].map((m) => m[1]))], ["contrat_sous_traitance"], "une seule clé de donnees");
  const droits = {};
  for (const role of ["anon", "authenticated", "service_role"]) droits[role] = (await d.query(`select has_function_privilege($1, $2::oid, 'execute') r`, [role, p[0].oid])).rows[0].r;
  // service_role : aucun droit donné ici (la fonction serveur appelle avec le jeton du sous-traitant).
  assert.deepEqual(droits, { anon: false, authenticated: true, service_role: false });
  // La migration ne fait QUE créer cette fonction, ses droits et son commentaire.
  const instructions = sansComSql(MIGRATION).replace(/\$\$[\s\S]*?\$\$/g, () => "$$CORPS$$").split(";").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  assert.equal(instructions.length, 4, instructions.join("\n"));
  assert.match(instructions[0], /^create or replace function public\.sous_traitant_contrat_chantier\(p_chantier_id text\) returns jsonb language plpgsql stable security definer set search_path = '' as \$\$CORPS\$\$$/);
  assert.equal(instructions[1], "revoke all on function public.sous_traitant_contrat_chantier(text) from public, anon");
  assert.equal(instructions[2], "grant execute on function public.sous_traitant_contrat_chantier(text) to authenticated");
  assert.match(instructions[3], /^comment on function public\.sous_traitant_contrat_chantier\(text\) is /);
  assert.ok(!/create (table|policy|view)|alter (table|policy)|storage\.|bucket|invest_dossier_etapes|function public\.sous_traitant_chantier\(/i.test(sansComSql(MIGRATION)), "aucune table, policy, bucket ; sous_traitant_chantier non redéfinie");
});

test("A8. retour arrière : l'état d'avant est rétabli", async () => {
  const etat = async (x) => ({
    fonctions: (await x.query(`select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public' order by 1`)).rows.map((r) => r.proname),
    policies: (await x.query(`select polname, polrelid::regclass::text t from pg_policy order by 2, 1`)).rows,
    tables: (await x.query(`select table_name from information_schema.tables where table_schema='public' order by 1`)).rows.map((r) => r.table_name),
  });
  const avant = await construire({ migration: false });
  const ref = await etat(avant);
  assert.ok(!ref.fonctions.includes("sous_traitant_contrat_chantier"));
  const apres = await construire();
  assert.ok((await etat(apres)).fonctions.includes("sous_traitant_contrat_chantier"));
  await apres.exec(ROLLBACK);
  assert.deepEqual(await etat(apres), ref);
  const r = await comme(apres, "stA1", CONTRAT, ["c-a1"]);
  assert.match(String(r.erreur?.message), /does not exist/, "fonction retirée");
  // Rejouer la migration après le retour arrière : possible (create or replace).
  await apres.exec(MIGRATION);
  assert.equal((await contrat(apres, "stA1", "c-a1")).etat, "ok");
});

// ════════════════════════════════════════════════════════════════════════════
// B. FONCTION SERVEUR sous-traitant-depot, action « contrat_url »
// ════════════════════════════════════════════════════════════════════════════
const R = await importer("supabase/functions/sous-traitant-depot/regles.mjs");
const INDEX = lire("supabase/functions/sous-traitant-depot/index.ts");

test("B1. règles pures : dossier du contrat, chemin revérifié, chantier lu dans le corps", () => {
  assert.equal(R.BUCKET_CONTRAT, "chantier-documents");
  assert.equal(R.DUREE_URL_CONTRAT, 300, "adresse valable 5 minutes");
  assert.equal(R.dossierContrat("c-a1"), "sous-traitance-contrat/c-a1/");
  assert.equal(R.dossierContrat(""), null);
  assert.equal(R.dossierContrat(null), null);
  assert.equal(R.cheminContratValide("c-a1", CONTRAT_A1), true);
  for (const [id, chemin] of [
    ["c-a1", DEVIS_A1], ["c-a1", CONTRAT_B1], ["c-a1", "sous-traitance-contrat/c-a1/"], ["c-a1", "sous-traitance-contrat/c-a1/a/b.pdf"],
    ["c-a1", "sous-traitance-contrat/c-a1/../x.pdf"], ["c-a1", "sous-traitance-contrat/c-a1/.."], ["c-a1", "sous-traitance-contrat/c-a10/x.pdf"],
    ["c-a1", `sous-traitance-contrat/c-a1/${"x".repeat(300)}.pdf`], ["c-a1", null], ["", CONTRAT_A1], ["c-a1", "sous-traitance-contrat/c-a1/x y.pdf"],
  ]) assert.equal(R.cheminContratValide(id, chemin), false, `${id} / ${chemin}`);
  assert.equal(R.lireChantierContrat({ chantierId: " c-a1 ", chemin: DEVIS_A1, bucket: "factures-privees" }), "c-a1");
  assert.equal(R.lireChantierContrat({}), null);
  assert.equal(R.lireChantierContrat({ chantierId: "x".repeat(201) }), null);
});

test("B2. index.ts : jeton vérifié d'abord ; la base décide avec le jeton de l'appelant ; adresse signée seulement après, vers ce seul chemin", () => {
  const code = sansCom(INDEX);
  const debut = code.indexOf(`if (action === "contrat_url") {`);
  assert.ok(debut > 0, "action contrat_url");
  const bloc = code.slice(debut, code.indexOf("\n  }\n", debut));
  const iGetUser = code.indexOf("auth.getUser(");
  const iRpc = bloc.indexOf(`sbUtilisateur.rpc("sous_traitant_contrat_chantier", { p_chantier_id: chantierId })`);
  const i42501 = bloc.indexOf(`if (eContrat.code === "42501") return json({ ok: false, code: "acces_refuse"`);
  const iVerif = bloc.indexOf("if (!cheminContratValide(chantierId, chemin))");
  const iSigne = bloc.indexOf("sbService.storage.from(BUCKET_CONTRAT).createSignedUrl(chemin, DUREE_URL_CONTRAT)");
  assert.ok(iGetUser > 0 && iGetUser < debut, "jeton vérifié avant toute action");
  assert.ok(iRpc > 0 && i42501 > iRpc && iVerif > i42501 && iSigne > iVerif, "ordre : base (jeton de l'appelant) → refus → chemin revérifié → adresse signée");
  assert.match(bloc, /const chantierId = lireChantierContrat\(corps\);/);
  assert.match(bloc, /if \(!contrat\) return json/);
  assert.match(bloc, /if \(!contrat\.disponible\) return json/);
  assert.match(bloc, /const chemin = String\(contrat\.chemin \|\| ""\);/, "chemin rendu par la base, jamais lu dans le corps");
  assert.ok(!/corps\.(chemin|bucket|path|url)/.test(code), "rien de sensible lu dans le corps");
  assert.equal((code.match(/createSignedUrl\(/g) || []).length, 1, "une seule adresse de lecture signée dans toute la fonction");
  assert.ok(!/\.from\("[a-z_]+"\)/.test(bloc), "aucune table lue par l'action");
  assert.ok(!/\.(upload|remove|download|list|move|copy)\(/.test(bloc), "aucun autre geste sur le stockage");
  assert.match(lire("supabase/config.toml"), /\[functions\.sous-traitant-depot\]\s*\nverify_jwt = true/);
});

// ════════════════════════════════════════════════════════════════════════════
// C. ÉCRANS
// ════════════════════════════════════════════════════════════════════════════
const V = await importer("src/SousTraitant/contratSousTraitantVue.mjs");
const B = await importer("src/Renovation/contratSousTraitance.mjs");

test("C1. espace sous-traitant : états de la carte, « bientôt disponible » tant que la base ou le serveur ne sont pas prêts", () => {
  const ok = V.lectureContrat({ data: { disponible: true, etat: "ok", chemin: CONTRAT_A1, nom: "Contrat ST A1.pdf", depose_le: "2026-12-17T09:00:00Z", montant: 9000 }, error: null });
  assert.deepEqual(ok, { etat: "ok", nom: "Contrat ST A1.pdf", date: "17/12/2026" }, "liste blanche : ni chemin ni autre champ");
  assert.deepEqual(V.lectureContrat({ data: { disponible: false, etat: "absent" }, error: null }), { etat: "absent" });
  assert.equal(V.messageContrat("absent"), "Le contrat n'a pas encore été déposé par Profero.");
  assert.deepEqual(V.lectureContrat({ data: { disponible: false, etat: "a_verifier_par_profero" }, error: null }), { etat: "a_verifier" });
  assert.deepEqual(V.lectureContrat({ data: null, error: null }), { etat: "introuvable" });
  // Base pas encore à jour : jamais « pas de contrat ».
  const absente = V.lectureContrat({ data: null, error: { code: "PGRST202", message: "Could not find the function public.sous_traitant_contrat_chantier" } });
  assert.deepEqual(absente, { etat: "indisponible" });
  assert.match(V.messageContrat("indisponible"), /^Bientôt disponible/);
  assert.deepEqual(V.lectureContrat({ data: null, error: { code: "08006", message: "réseau" } }), { etat: "erreur" });
  assert.deepEqual(V.lectureContrat(null), { etat: "erreur" });
  for (const e of ["absent", "a_verifier", "indisponible", "introuvable", "erreur"]) assert.ok(V.messageContrat(e) && !V.messageContrat(e).includes("_"), e);
  // Ouverture.
  assert.deepEqual(V.resultatOuvertureContrat({ data: { ok: true, url: "https://x.supabase.co/storage/v1/object/sign/chantier-documents/a?token=t" }, error: null }),
    { ok: true, url: "https://x.supabase.co/storage/v1/object/sign/chantier-documents/a?token=t" });
  assert.equal(V.resultatOuvertureContrat({ data: { ok: true, url: "javascript:alert(1)" }, error: null }).ok, false, "seule une adresse https est ouverte");
  const err = (status, corps) => V.resultatOuvertureContrat({ data: null, error: { name: "FunctionsHttpError", context: { status } } }, corps);
  assert.equal(err(404, { code: "NOT_FOUND", message: "Requested function was not found" }).indisponible, true, "fonction serveur non déployée");
  assert.equal(err(400, { ok: false, error: "Action inconnue." }).indisponible, true, "fonction serveur pas encore à jour");
  assert.equal(err(503, { ok: false, code: "indisponible" }).indisponible, true, "base pas encore à jour");
  const refus = err(403, { ok: false, code: "acces_refuse" });
  assert.deepEqual([refus.indisponible, refus.message], [false, "Votre accès n'est plus ouvert. Contactez Profero."]);
  assert.equal(err(404, { ok: false, code: "absent" }).message, "Le contrat n'a pas encore été déposé par Profero.");
  assert.equal(err(404, { ok: false, code: "a_verifier_par_profero" }).indisponible, false);
  assert.equal(V.resultatOuvertureContrat(null).ok, false);
  // Tous les codes de la fonction serveur ont un message (aucun code technique à l'écran).
  for (const c of [...new Set([...sansCom(INDEX).slice(sansCom(INDEX).indexOf(`action === "contrat_url"`)).matchAll(/code: "([a-z_]+)"/g)].map((m) => m[1]))]) {
    assert.ok(!err(400, { ok: false, code: c }).message.includes(c), `code sans message : ${c}`);
  }
  for (const c of ["absent", "a_verifier_par_profero"]) assert.ok(!err(404, { ok: false, code: c }).message.includes(c));
});

test("C2. espace sous-traitant : ne passe que par la fonction de la base et la fonction serveur ; carte branchée sur la fiche", () => {
  const donnees = sansCom(lire("src/SousTraitant/contratSousTraitantDonnees.js"));
  assert.deepEqual([...new Set([...donnees.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]))], ["sous_traitant_contrat_chantier"]);
  assert.match(donnees, /supabase\.functions\.invoke\(FONCTION, \{ body: \{ action: "contrat_url", chantierId \} \}\)/);
  assert.match(donnees, /const FONCTION = "sous-traitant-depot";/);
  assert.ok(!/\.from\(|\.storage\b|createSignedUrl|service_role/.test(donnees), "aucune table, aucun fichier lu directement");
  const carte = sansCom(lire("src/SousTraitant/ContratSousTraitant.jsx"));
  assert.ok(!/supabase|\.rpc\(|\.from\(|fetch\(/.test(carte), "l'affichage ne touche jamais la base");
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(carte), "aucune couleur en dur (classes du cadre)");
  for (const t of ["Votre contrat de sous-traitance", "Ouvrir le contrat"]) assert.ok(carte.includes(t), t);
  assert.ok(!/chemin/.test(carte), "le chemin n'est jamais affiché");
  const vue = sansCom(lire("src/SousTraitant/contratSousTraitantVue.mjs"));
  assert.ok(!/supabase|new Date\(\)|Date\.now|fetch\(/.test(vue), "module pur");
  assert.match(lire("src/SousTraitant/contratSousTraitantVue.js"), /export \* from "\.\/contratSousTraitantVue\.mjs"/);
  const espace = sansCom(lire("src/SousTraitant/EspaceSousTraitant.jsx"));
  assert.match(espace, /const ACTIONS_CONTRAT = Object\.freeze\(\{ lireContrat, adresseContrat \}\);/);
  assert.match(espace, /chantierId && fiche\?\.etat === "ok" && <ContratSousTraitant key=\{`contrat-\$\{fiche\.fiche\.id\}`\} chantierId=\{fiche\.fiche\.id\} actions=\{ACTIONS_CONTRAT\} \/>/, "chargée à part, après la fiche");
  assert.ok(!/ContratSousTraitan|contrat_sous_traitance|espace-sous-traitant|SousTraitant\//.test(lire("src/access.js")), "access.js non modifié");
});

test("C3. bureau : bloc Exécution, même mécanique que le devis (factorisée), PDF seulement, aucune lecture de montant", () => {
  assert.equal(B.dossierContratSousTraitance("c-a1"), "sous-traitance-contrat/c-a1");
  assert.equal(B.dossierContratSousTraitance(""), null);
  assert.equal(B.fichierContratAccepte({ name: "Contrat.PDF", type: "" }), true);
  assert.equal(B.fichierContratAccepte({ name: "c.pdf", type: "application/pdf" }), true);
  assert.equal(B.fichierContratAccepte({ name: "photo.jpg", type: "image/jpeg" }), false, "PDF seulement");
  assert.equal(B.fichierContratAccepte(null), false);
  const champs = B.champsDepotContrat({ depot: { path: CONTRAT_A1, nom: "Contrat ST A1.pdf", taille: 1000, type: "application/pdf" }, deposeLe: "2026-12-17T09:00:00.000Z", deposePar: "Conducteur Test" });
  assert.deepEqual(Object.keys(champs), ["contrat_sous_traitance"], "seule la fiche du contrat est écrite");
  assert.ok(!/montant/.test(JSON.stringify(champs)), "aucun montant");
  assert.equal(B.champsDepotContrat({ depot: null }), null);
  const fiche = B.contratDuChantier({ ...champs, devis_sous_traitant: { chemin: DEVIS_A1 } });
  assert.equal(fiche.chemin, CONTRAT_A1, "le contrat n'est jamais confondu avec le devis");
  assert.equal(B.contratDuChantier({ devis_sous_traitant: { chemin: DEVIS_A1 } }), null);
  assert.equal(B.libelleDepotContrat(fiche), "déposé le 17/12/2026 par Conducteur Test");
  // Le chemin produit par le dépôt du bureau est accepté par la base et le serveur.
  assert.equal(R.cheminContratValide("c-a1", `${B.dossierContratSousTraitance("c-a1")}/1797500000000_Contrat_ST_A1.pdf`), true);
  const pur = sansCom(lire("src/Renovation/contratSousTraitance.mjs"));
  assert.ok(!/supabase|new Date\(\)|Date\.now|fetch\(/.test(pur), "module pur");
  assert.match(lire("src/Renovation/contratSousTraitance.js"), /export \* from "\.\/contratSousTraitance\.mjs"/);
  const bloc = sansCom(lire("src/Renovation/BlocExecutionChantier.jsx"));
  assert.equal((bloc.match(/uploadDocumentChantier\(/g) || []).length, 1, "un seul dépôt (devis et contrat partagent deposerDocument)");
  assert.equal((bloc.match(/urlDocumentChantier\(/g) || []).length, 1, "une seule ouverture (ouvrirDocumentDepose)");
  const partie = bloc.slice(bloc.indexOf("function ContratSousTraitance"), bloc.indexOf("export default function BlocExecutionChantier"));
  assert.match(partie, /deposerDocument\(fichier, dossierContratSousTraitance\(chantier\?\.id\), "Contrat"\)/);
  assert.match(partie, /ouvrirDocumentDepose\(contrat\.chemin\)/);
  assert.match(partie, /<LigneFichierDepose /);
  assert.match(partie, /<BoutonDepot accept=\{ACCEPT_CONTRAT\}/);
  for (const t of ["Contrat de sous-traitance", "Déposer le contrat (PDF)", "Remplacer le contrat"]) assert.ok(partie.includes(t), t);
  assert.ok(!/montant|analyserFacture/i.test(partie), "aucune lecture ni écriture de montant");
  assert.match(bloc, /initial\.mode === MODE_SOUS_TRAITE && sousTraite && \(\s*<ContratSousTraitance /, "chantier sous-traité seulement");
});

test("C4. journal des mises à jour et branchement de la vérification", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Contrat de sous-traitance : déposé sur la fiche chantier, consultable par le sous-traitant/);
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-contrat-sous-traitance\.mjs/);
  assert.match(lire("supabase/migrations/README.md"), /_sous_traitant_contrat\.sql`/);
});

// ── Exécution ───────────────────────────────────────────────────────────────
let reussis = 0;
for (const [nom, fn] of cas) {
  try { await fn(); reussis++; console.log(`✓ ${nom}`); }
  catch (e) { console.error(`✗ ${nom}\n  ${e?.stack || e}`); }
}
console.log(`\n${reussis} / ${cas.length} contrôles verts (exemple issu des tests, données fictives).`);
if (reussis !== cas.length) process.exit(1);
