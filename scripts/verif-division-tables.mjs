#!/usr/bin/env node
// Vérifie la migration 20261209132742_division_batiments.sql (projet division
// de bâtiments, tâche 3) sur un VRAI PostgreSQL embarqué (PGlite, en mémoire),
// avec le minimum de schéma de production nécessaire, reconstruit ici :
// rôles Supabase, auth.jwt() / auth.uid(), public.chantiers (clé text),
// est_collaborateur_actif() et est_ouvrier() (simplifiées : lues dans le jeton
// fictif), set_updated_at() n'est pas utilisée.
//
// Contrôles :
//   1. lecture du fichier : purement additif (aucun drop / alter d'existant /
//      cascade / security definer / écriture hors division_*) ;
//   2. application : 20 tables division_*, RLS activée, policy RESTRICTIVE
//      profero_collaborateurs_seulement (texte exact) + bureau_all, rien pour
//      anon ; objets existants inchangés ;
//   3. clé étrangère vers chantiers (restrict, cascade de renommage),
//      clés composites (pas d'enfant rattaché au parent d'une autre étude) ;
//   4. ajout seul : UPDATE et DELETE refusés, même pour le propriétaire ;
//   5. droits : bureau oui, ouvrier / compte sans fiche / anon non ;
//   6. enregistrements groupés tout ou rien, verrous optimistes ;
//   7. retour arrière : plus rien de division_*, existant identique.
// Données : fictives, générées ici. Aucun réseau, aucune base Supabase.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-division-tables.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const MIGRATION = lire("supabase/migrations/20261209132742_division_batiments.sql");
const ROLLBACK = lire("sql/202612_division_batiments_rollback.sql");
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };
const sansCommentaires = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

const TABLES = [
  "division_etudes", "division_batiments", "division_niveaux", "division_fichiers_sources", "division_imports",
  "division_versions_plan", "division_validations_niveau", "division_reglages_gammes", "division_reglages_regles_pro",
  "division_fiches_releve", "division_generations", "division_scenarios", "division_lots",
  "division_selections_scenario", "division_variantes", "division_revisions", "division_assistant_conversations",
  "division_assistant_actions", "division_assistant_appels", "division_assistant_limites",
].sort();
const AJOUT_SEUL = [
  "division_fichiers_sources", "division_imports", "division_versions_plan", "division_validations_niveau",
  "division_reglages_gammes", "division_reglages_regles_pro", "division_fiches_releve", "division_generations",
  "division_scenarios", "division_lots", "division_selections_scenario", "division_revisions",
  "division_assistant_appels",
];
const FONCTIONS = ["division_ajout_seul", "division_assistant_action_figee", "division_maj_date",
  "division_enregistrer_generation", "division_creer_variante", "division_ajouter_revision"].sort();

// ── 1. Lecture du fichier ───────────────────────────────────────────────────
{
  const t = sansCommentaires(MIGRATION).toLowerCase();
  ok(!/\bdrop\s/.test(t), "migration : aucun drop");
  ok(!t.includes("security definer"), "migration : aucune fonction security definer");
  ok(!/on\s+delete\s+cascade/.test(t), "migration : aucune clé en on delete cascade");
  ok(!/\btruncate\b/.test(t) && !/\bdelete\s+from\b/.test(t), "migration : aucune suppression de données");
  ok(!t.includes("storage."), "migration : aucun bucket ni policy de stockage touché");
  const alters = [...t.matchAll(/alter\s+(table|policy|function)[^;']*/g)].map((m) => m[0]);
  ok(alters.every((a) => /alter table public\.%i$/.test(a.trim()) || /alter table public\.%i enable row level security/.test(a)),
    `migration : seul alter = activer la RLS des nouvelles tables (${alters.length})`);
  const creations = [...t.matchAll(/create\s+(?:or\s+replace\s+)?(table|function|index|unique index)\s+(?:if not exists\s+)?(?:public\.)?([a-z_]+)/g)];
  ok(creations.every((m) => m[2].startsWith("division_")), "migration : tout objet créé commence par division_");
  const ecritures = [...t.matchAll(/\b(insert\s+into|update)\s+public\.([a-z_]+)/g)].map((m) => m[2]);
  ok(ecritures.every((n) => n.startsWith("division_")), "migration : écritures (dans les fonctions) limitées aux tables division_*");
  ok(!/(using|check)\s*\(\s*not\s+(public\.)?est_ouvrier\s*\(\s*\)\s*\)/.test(t), "migration : (select not public.est_ouvrier()), évalué une fois");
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
  -- Simplifications de test : la production lit public.utilisateurs (voir
  -- 20261001150000_profero_collaborateurs_seulement.sql) ; ici le jeton fictif dit qui est qui.
  create function public.est_collaborateur_actif() returns boolean language sql stable as $$
    select coalesce((auth.jwt() ->> 'collaborateur')::boolean, false) $$;
  create function public.est_ouvrier() returns boolean language sql stable as $$
    select coalesce(auth.jwt() ->> 'role_metier', '') = 'ouvrier' $$;
  grant execute on function public.est_collaborateur_actif(), public.est_ouvrier() to authenticated;
  create table public.chantiers (id text primary key, nom text);
  alter table public.chantiers enable row level security;
  create policy lecture on public.chantiers for select to authenticated using (true);
  grant select on public.chantiers to authenticated;
  insert into public.chantiers values ('CH-1', 'Chantier fictif 1'), ('CH-2', 'Chantier fictif 2'), ('CH-3', 'Sans étude');
`);

const empreinteExistant = async () => JSON.stringify((await db.query(`
  select 'table' k, c.relname n, c.relrowsecurity::text d from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname in ('public','auth') and c.relkind = 'r'
  union all select 'policy', tablename || '.' || policyname, permissive || cmd || coalesce(qual,'') || coalesce(with_check,'') from pg_policies
  union all select 'fonction', p.proname, md5(p.prosrc) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname in ('public','auth')
  union all select 'acl', c.relname, coalesce(c.relacl::text, '') from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and c.relkind = 'r'
  union all select 'ligne', id, nom from public.chantiers
  order by 1, 2`)).rows.filter((r) => !r.n.startsWith("division_") && !r.n.includes(".division_")
    && !r.n.startsWith("division_")));
const avant = await empreinteExistant();

await db.exec(MIGRATION);
ok(true, "migration appliquée sans erreur");

// ── 2. Structure et droits ──────────────────────────────────────────────────
{
  const tables = (await db.query(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind = 'r' and c.relname like 'division%' order by 1`)).rows;
  ok(JSON.stringify(tables.map((r) => r.relname)) === JSON.stringify(TABLES), `20 tables division_* (trouvé ${tables.length})`);
  ok(tables.every((r) => r.relrowsecurity), "RLS activée sur toutes les tables division_*");
  const pol = (await db.query(`select tablename, policyname, permissive, cmd, roles::text roles, qual, with_check from pg_policies
    where tablename like 'division%'`)).rows;
  for (const t of TABLES) {
    const r = pol.find((p) => p.tablename === t && p.policyname === "profero_collaborateurs_seulement");
    ok(r && r.permissive === "RESTRICTIVE" && r.cmd === "ALL" && r.roles === "{authenticated}"
      && /\(\s*select\s+(public\.)?est_collaborateur_actif\(\)/i.test(r.qual)
      && /\(\s*select\s+(public\.)?est_collaborateur_actif\(\)/i.test(r.with_check),
      `${t} : policy RESTRICTIVE profero_collaborateurs_seulement (for all to authenticated, using + with check)`);
    const b = pol.filter((p) => p.tablename === t && p.permissive === "PERMISSIVE");
    ok(b.length === 1 && b[0].policyname === "bureau_all" && /not\s+(public\.)?est_ouvrier\(\)/i.test(b[0].qual),
      `${t} : une seule policy permissive, bureau_all (pas les ouvriers)`);
  }
  const acl = (await db.query(`select relname, relacl::text acl from pg_class where relname like 'division%' and relkind = 'r'`)).rows;
  ok(acl.every((r) => !/(^|[{,])anon=/.test(r.acl)), "aucun droit pour anon");
  for (const t of AJOUT_SEUL) {
    const a = acl.find((r) => r.relname === t).acl.match(/authenticated=([a-zA-Z]*)\//)[1];
    ok(a === "ar", `${t} : authenticated ne reçoit que lecture + ajout (${a})`);
  }
  const fn = (await db.query(`select proname, prosecdef from pg_proc where proname like 'division%' order by 1`)).rows;
  ok(JSON.stringify(fn.map((r) => r.proname)) === JSON.stringify(FONCTIONS), "6 fonctions division_*");
  ok(fn.every((r) => !r.prosecdef), "aucune fonction security definer");
  const fk = (await db.query(`select confdeltype, confupdtype from pg_constraint where conrelid = 'public.division_etudes'::regclass
    and confrelid = 'public.chantiers'::regclass`)).rows;
  ok(fk.length === 1 && fk[0].confdeltype === "r" && fk[0].confupdtype === "c", "division_etudes.chantier_id → chantiers(id) : on delete restrict, on update cascade");
  const cascades = (await db.query(`select count(*)::int n from pg_constraint where contype = 'f' and conrelid::regclass::text like '%division%' and confdeltype = 'c'`)).rows[0].n;
  ok(cascades === 0, "aucune clé division_* en on delete cascade");
  const apres = await empreinteExistant();
  ok(apres === avant, "objets existants (tables, policies, fonctions, droits, chantiers) inchangés");
}

// ── Sessions fictives ───────────────────────────────────────────────────────
const U = { bureau: "00000000-0000-0000-0000-0000000000a1", ouvrier: "00000000-0000-0000-0000-0000000000b1", inconnu: "00000000-0000-0000-0000-0000000000c1" };
const JETONS = {
  bureau: { sub: U.bureau, collaborateur: true, role_metier: "conducteur" },
  ouvrier: { sub: U.ouvrier, collaborateur: true, role_metier: "ouvrier" },
  sans_fiche: { sub: U.inconnu, collaborateur: false, role_metier: "conducteur" },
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

// ── 3. Données fictives, clés ───────────────────────────────────────────────
const e1 = (await un("bureau", `insert into public.division_etudes (chantier_id, nom) values ('CH-1', 'Étude fictive A') returning id, cree_par`));
ok(e1.cree_par === U.bureau, "auteur renseigné par auth.uid()");
const e2 = (await un("bureau", `insert into public.division_etudes (chantier_id, nom) values ('CH-2', 'Étude fictive B') returning id`)).id;
await refuse("bureau", `insert into public.division_etudes (chantier_id, nom) values ('INCONNU', 'x')`, [], /foreign key/);
ok(true, "étude refusée sur un chantier inexistant");
const b1 = (await un("bureau", `insert into public.division_batiments (etude_id, libelle) values ($1, 'Bâtiment A') returning id`, [e1.id])).id;
const b2 = (await un("bureau", `insert into public.division_batiments (etude_id, libelle) values ($1, 'Bâtiment B') returning id`, [e2])).id;
const n1 = (await un("bureau", `insert into public.division_niveaux (etude_id, batiment_id, libelle, altitude_m, hsp_m) values ($1, $2, 'RDC', 0, 2.5) returning id`, [e1.id, b1])).id;
await refuse("bureau", `insert into public.division_niveaux (etude_id, batiment_id, libelle) values ($1, $2, 'Croisé')`, [e1.id, b2], /foreign key/);
ok(true, "clé composite : un niveau ne peut pas pointer le bâtiment d'une autre étude");
await refuse("postgres", `delete from public.chantiers where id = 'CH-1'`, [], /foreign key/);
ok(true, "chantier avec étude : suppression refusée (restrict)");
await en("postgres", `update public.chantiers set id = 'CH-1b' where id = 'CH-1'`);
ok((await un("bureau", `select chantier_id from public.division_etudes where id = $1`, [e1.id])).chantier_id === "CH-1b", "renommage du chantier suivi par l'étude (on update cascade)");
await en("postgres", `delete from public.chantiers where id = 'CH-3'`);
ok(true, "chantier sans étude : suppression inchangée");

const sha = "a".repeat(64);
const f1 = (await un("bureau", `insert into public.division_fichiers_sources (etude_id, niveau_id, nom_origine, sha256, taille_octets, chemin)
  values ($1, $2, 'releve.dxf', $3, 1234, 'division/CH-1/x/releve.dxf') returning id`, [e1.id, n1, sha])).id;
await refuse("bureau", `insert into public.division_fichiers_sources (etude_id, niveau_id, nom_origine, sha256, taille_octets, chemin)
  values ($1, $2, 'copie.dxf', $3, 1234, 'autre')`, [e1.id, n1, sha], /unique|duplicate/);
ok(true, "même DXF sur le même niveau : refusé (idempotence)");
const i1 = (await un("bureau", `insert into public.division_imports (etude_id, fichier_source_id, cle_options, statut, rapport)
  values ($1, $2, 'opt', 'SUCCEEDED', '{}') returning id`, [e1.id, f1])).id;
await refuse("bureau", `insert into public.division_imports (etude_id, fichier_source_id, cle_options, statut) values ($1, $2, 'opt2', 'FAILED')`, [e1.id, f1], /check/);
ok(true, "import en échec sans erreur décrite : refusé");
const etat = JSON.stringify({ objets: {}, contraintes: {} });
const v1 = (await un("bureau", `insert into public.division_versions_plan (etude_id, niveau_id, version, origine, import_id, version_etat, etat)
  values ($1, $2, 1, 'IMPORT', $3, 1, $4) returning id`, [e1.id, n1, i1, etat])).id;
await refuse("bureau", `insert into public.division_versions_plan (etude_id, niveau_id, version, version_parent, origine, etat)
  values ($1, $2, 1, null, 'USER_EDIT', $3)`, [e1.id, n1, etat], /unique|duplicate/);
ok(true, "verrou optimiste : deux versions n°1 du même niveau refusées");
await refuse("bureau", `insert into public.division_versions_plan (etude_id, niveau_id, version, origine, etat) values ($1, $2, 2, 'IMPORT', $3)`, [e1.id, n1, etat], /check/);
ok(true, "version IMPORT sans import : refusée");
await en("bureau", `insert into public.division_versions_plan (etude_id, niveau_id, version, version_parent, origine, etat) values ($1, $2, 2, 1, 'USER_EDIT', $3)`, [e1.id, n1, etat]);
await en("bureau", `insert into public.division_validations_niveau (etude_id, niveau_id, type, version_plan, version_etat, statut) values ($1, $2, 'GEOMETRY', 2, 2, 'VALIDATED')`, [e1.id, n1]);
await en("bureau", `insert into public.division_reglages_gammes (etude_id, version, config) values ($1, 1, '{}')`, [e1.id]);
await en("bureau", `insert into public.division_reglages_regles_pro (etude_id, version, version_regles, reglages) values ($1, 1, '1.0', '{}')`, [e1.id]);
await en("bureau", `insert into public.division_fiches_releve (etude_id, portee, niveau_id, version, origine, donnees, rattachement) values ($1, 'LEVEL', $2, 1, 'SAVE', '{}', '{"confirmed": false}')`, [e1.id, n1]);
await refuse("bureau", `insert into public.division_fiches_releve (etude_id, portee, niveau_id, version, origine) values ($1, 'LEVEL', $2, 1, 'SAVE')`, [e1.id, n1], /unique|duplicate/);
ok(true, "fiche de relevé : deux versions n°1 refusées");
await refuse("bureau", `insert into public.division_fiches_releve (etude_id, portee, batiment_id, version, origine, rattachement) values ($1, 'BUILDING', $2, 1, 'SAVE', '{}')`, [e1.id, b1], /check/);
ok(true, "rattachement spatial réservé aux fiches de niveau");

// ── 6. Enregistrements groupés ──────────────────────────────────────────────
const gen = { etude_id: e1.id, niveau_id: n1, version_plan: 2, version_etat: 2, version_generateur: "3a-1", parametres: {},
  statut: "COMPLETED", exhaustive: true, preparation: {}, diagnostics: {}, duree_ms: 12 };
const scen = (lotSurface) => [{ rang: 1, libelle: "Scénario 1", empreinte: "e1", statut: "PREFAISABLE", provisoire: true,
  nb_logements: 1, surfaces: {}, score: {}, lots: [{ stable_id: "lot-1", libelle: "Lot 1", typologie: "T2", geometrie: {},
    surface_m2: lotSurface, etat_validation: "PROPOSED" }] }];
const compte = async (t) => (await un("postgres", `select count(*)::int n from public.${t}`)).n;
await refuse("bureau", `select public.division_enregistrer_generation($1, $2)`, [JSON.stringify(gen), JSON.stringify(scen(null))], /null/);
ok((await compte("division_generations")) === 0 && (await compte("division_scenarios")) === 0, "génération : un lot invalide → rien d'écrit (tout ou rien)");
const g1 = (await un("bureau", `select public.division_enregistrer_generation($1, $2) id`, [JSON.stringify(gen), JSON.stringify(scen(41.5))])).id;
ok((await compte("division_lots")) === 1 && (await compte("division_scenarios")) === 1, "génération + scénario + lot écrits ensemble");
const s1 = (await un("bureau", `select id from public.division_scenarios where generation_id = $1`, [g1])).id;
await en("bureau", `insert into public.division_selections_scenario (etude_id, niveau_id, scenario_id) values ($1, $2, $3)`, [e1.id, n1, s1]);
await refuse("bureau", `select public.division_enregistrer_generation($1, '[]')`, [JSON.stringify({ ...gen, etude_id: e2 })], /foreign key/);
ok(true, "génération rattachée au niveau d'une autre étude : refusée");

const varRow = { etude_id: e1.id, niveau_id: n1, scenario_source_id: s1, version_plan: 2, version_etat: 2, libelle: "Variante 1", origine: "MANUAL", parametres: {} };
const va = (await un("bureau", `select public.division_creer_variante($1, $2) id`, [JSON.stringify(varRow), JSON.stringify({ etat: {}, evaluation: {} })])).id;
ok((await compte("division_revisions")) === 1, "variante créée avec sa révision 1");
const r2 = (await un("bureau", `select public.division_ajouter_revision($1, 1, $2) n`, [va, JSON.stringify({ operation: { op: "x" }, etat: {}, evaluation: {} })])).n;
const vlu = await un("bureau", `select version, revision_courante from public.division_variantes where id = $1`, [va]);
ok(r2 === 2 && vlu.version === 2 && vlu.revision_courante === 2, "révision 2 ajoutée, pointeur et version avancés");
await refuse("bureau", `select public.division_ajouter_revision($1, 1, $2)`, [va, JSON.stringify({ etat: {}, evaluation: {} })], /VERSION_CONFLICT/);
ok((await compte("division_revisions")) === 2, "révision sur une version périmée : refusée, rien d'écrit");
await refuse("bureau", `select public.division_creer_variante($1, $2)`, [JSON.stringify(varRow), JSON.stringify({ etat: {} })], /null/);
ok((await compte("division_variantes")) === 1, "variante sans évaluation : rien d'écrit (tout ou rien)");

const c1 = (await un("bureau", `insert into public.division_assistant_conversations (etude_id, fournisseur, modele) values ($1, 'anthropic', 'm') returning id`, [e1.id])).id;
await en("bureau", `insert into public.division_assistant_appels (etude_id, conversation_id, fournisseur, modele, version_systeme, statut) values ($1, $2, 'anthropic', 'm', 's1', 'ok')`, [e1.id, c1]);
const a1 = (await un("bureau", `insert into public.division_assistant_actions (etude_id, conversation_id, type, contenu, apercu) values ($1, $2, 'op', '{}', '{}') returning id`, [e1.id, c1])).id;
await refuse("bureau", `update public.division_assistant_actions set contenu = '{"autre":1}' where id = $1`, [a1], /figée/);
ok(true, "action proposée : contenu figé");
await en("bureau", `update public.division_assistant_actions set statut = 'CONFIRMED', decide_le = now() where id = $1`, [a1]);
await refuse("bureau", `update public.division_assistant_actions set statut = 'REJECTED' where id = $1`, [a1], /déjà décidée/);
ok(true, "action : une seule décision, puis figée");
await refuse("bureau", `delete from public.division_assistant_actions where id = $1`, [a1], /supprime/);
ok(true, "action : jamais supprimée");
await en("bureau", `insert into public.division_assistant_limites (etude_id, cout_par_jour) values ($1, 2)`, [e1.id]);

// ── 4. Ajout seul ───────────────────────────────────────────────────────────
for (const t of AJOUT_SEUL) {
  ok((await compte(t)) > 0, `${t} : au moins une ligne fictive pour l'essai`);
  await refuse("postgres", `update public.${t} set created_at = created_at`, [], /ajout seul/);
  await refuse("postgres", `delete from public.${t}`, [], /ajout seul/);
  await refuse("bureau", `update public.${t} set created_at = created_at`, [], /permission denied|ajout seul/);
  await refuse("bureau", `delete from public.${t}`, [], /permission denied|ajout seul/);
  ok(true, `${t} : modification et suppression refusées (même propriétaire de la base)`);
}
const avantMaj = (await un("bureau", `select updated_at from public.division_etudes where id = $1`, [e1.id])).updated_at;
await en("bureau", `update public.division_etudes set notes = 'note' where id = $1`, [e1.id]);
ok((await un("bureau", `select updated_at from public.division_etudes where id = $1`, [e1.id])).updated_at >= avantMaj, "étude modifiable, date de modification tenue par la base");
await refuse("bureau", `delete from public.division_etudes where id = $1`, [e1.id], /foreign key/);
ok(true, "étude avec contenu : suppression refusée (aucune cascade)");

// ── 5. Droits par personne ──────────────────────────────────────────────────
for (const t of TABLES) {
  ok((await en("ouvrier", `select count(*)::int n from public.${t}`)).rows[0].n === 0, `${t} : ouvrier ne voit rien`);
  ok((await en("sans_fiche", `select count(*)::int n from public.${t}`)).rows[0].n === 0, `${t} : compte sans fiche ne voit rien`);
  await refuse("anon", `select 1 from public.${t}`, [], /permission denied/);
}
ok((await en("bureau", `select count(*)::int n from public.division_etudes`)).rows[0].n === 2, "bureau voit ses 2 études fictives");
await refuse("ouvrier", `insert into public.division_etudes (chantier_id, nom) values ('CH-2', 'x')`, [], /row-level security/);
await refuse("sans_fiche", `insert into public.division_etudes (chantier_id, nom) values ('CH-2', 'x')`, [], /row-level security/);
await refuse("anon", `select public.division_enregistrer_generation('{}', '[]')`, [], /permission denied/);
ok(true, "ouvrier, compte sans fiche, anon : aucune écriture, fonctions fermées à anon");

// ── 7. Retour arrière ───────────────────────────────────────────────────────
await db.exec(ROLLBACK);
const reste = (await db.query(`select relname from pg_class where relname like 'division%'
  union all select proname from pg_proc where proname like 'division%'
  union all select policyname from pg_policies where tablename like 'division%'`)).rows;
ok(reste.length === 0, `retour arrière : plus aucun objet division_* (reste ${reste.length})`);
await db.exec(`insert into public.chantiers values ('CH-3', 'Sans étude')`);
await db.exec(`update public.chantiers set id = 'CH-1' where id = 'CH-1b'`);
ok((await empreinteExistant()) === avant, "retour arrière : existant identique à l'état d'avant");

// ── 8. Couche de données src/Division/donnees ───────────────────────────────
{
  const { readdirSync } = await import("node:fs");
  const dossier = "src/Division/donnees";
  const fichiers = readdirSync(join(racine, dossier)).filter((f) => f.endsWith(".js"));
  for (const f of fichiers) {
    const src = lire(`${dossier}/${f}`);
    const tables = [...src.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
    ok(tables.every((t) => TABLES.includes(t)), `${f} : ne lit et n'écrit que des tables division_* (${[...new Set(tables)].length})`);
    const rpcs = [...src.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]);
    ok(rpcs.every((r) => FONCTIONS.includes(r)), `${f} : n'appelle que les fonctions de la migration`);
    ok(!/\.delete\(/.test(src), `${f} : aucune suppression`);
    await import(pathToFileURL(join(racine, dossier, f)).href);
  }
  ok(true, "les modules se chargent hors navigateur");
  // Client factice : la base répond « doublon » (code 23505) → conflit signalé, pas une erreur muette.
  const plan = await import(pathToFileURL(join(racine, dossier, "planDonnees.js")).href);
  const reponse = (r) => { const q = { insert: () => q, select: () => q, single: () => Promise.resolve(r) }; return q; };
  const conflit = await plan.enregistrerVersionPlan({ from: () => reponse({ data: null, error: { code: "23505", message: "duplicate key" } }) },
    { etudeId: "e", niveauId: "n", versionBase: 3, origine: "USER_EDIT", etat: {} });
  ok(conflit.conflit === true && conflit.version === null && /rechargez/i.test(conflit.erreur), "version concurrente : conflit signalé, rien d'écrasé");
  let envoye;
  const normal = await plan.enregistrerVersionPlan({ from: () => { const q = reponse({ data: { version: 4 }, error: null }); q.insert = (l) => { envoye = l; return q; }; return q; } },
    { etudeId: "e", niveauId: "n", versionBase: 3, origine: "USER_EDIT", etat: { objets: {} } });
  ok(normal.erreur === null && envoye.version === 4 && envoye.version_parent === 3 && envoye.version_etat === 4, "nouvelle version = base + 1, parent = base");
  const sha = await import(pathToFileURL(join(racine, dossier, "commun.js")).href);
  ok((await sha.sha256Hex(new TextEncoder().encode("abc").buffer)) === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "empreinte sha256 exacte");
}

console.log(`verif-division-tables : OK (${nb} contrôles)`);
