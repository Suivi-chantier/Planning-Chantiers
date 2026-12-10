#!/usr/bin/env node
// Vérifie le réglage « Responsable d'équipe » (tâche 11a du projet portail-client-invest) :
//   - la migration 20261210200000 : purement additive, deux tables avec profero_collaborateurs_seulement,
//     aucune écriture directe, trois fonctions SECURITY DEFINER à search_path vide, aucune vue portail,
//     jamais invest_dossier_etapes ;
//   - sur un VRAI PostgreSQL (PGlite) : admin et direction peuvent désigner ; commercial, comptable non
//     Invest, client du portail et visiteur sont refusés ; personne inactive, non Invest, inconnue ou vide
//     refusée ; l'historique est écrit (ancien, nouveau, par qui) ; même personne = rien d'écrit ;
//     écriture directe refusée ; lecture réservée aux collaborateurs Invest ; retour arrière avec sauvegarde ;
//   - le module pur : états distincts (non désigné, erreur, base pas encore à jour, désigné, plus actif) ;
//   - l'affichage : sélecteur seulement si la base dit « peut_modifier », lecture seule sinon, erreur
//     jamais présentée comme « non désigné », double clic = un seul envoi ;
//   - le branchement : Réglages Invest → Utilisateurs, workflow, journal des mises à jour.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-responsable-equipe.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  FONCTIONS_RESPONSABLE, TEXTES_RESPONSABLE as TX, baseSansReglage, etatResponsable, etatCandidats, choixValide,
  resultatDesignation, unSeulEnvoi, dateFr,
} from "../src/Invest/responsableEquipe.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261210200000_invest_responsable_equipe.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire("sql/202612_invest_responsable_equipe_rollback.sql");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const FONCTIONS = ["public.invest_designer_responsable_equipe", "public.invest_responsable_equipe_lire", "public.invest_responsable_equipe_candidats"];

// ── 1. Migration ─────────────────────────────────────────────────────────────────────────────────
test("1. migration purement additive : 2 tables, 4 policies, 3 fonctions ; aucune suppression, aucune écriture de données, aucune vue", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(table|view|function|policy|trigger)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, [
    "table public.invest_responsable_equipe", "table public.invest_responsable_equipe_historique",
    "policy invest_responsable_equipe_lecture", "policy profero_collaborateurs_seulement",
    "policy invest_responsable_equipe_historique_lecture", "policy profero_collaborateurs_seulement",
    ...FONCTIONS.map((f) => `function ${f}`)]);
  assert.ok(!/\b(drop|truncate|delete\s+from)\b/i.test(CODE), "ni suppression ni effacement");
  assert.ok(!/\bcreate\s+(or\s+replace\s+)?view\b/i.test(CODE) && !/portail_/i.test(CODE), "aucune vue, rien pour le portail client");
  assert.deepEqual([...new Set([...CODE.matchAll(/\balter\s+table\s+([\w.]+)/gi)].map((m) => m[1]))], ["public.invest_responsable_equipe", "public.invest_responsable_equipe_historique"]);
  assert.deepEqual([...new Set([...CODE.matchAll(/create policy \w+ on ([\w.]+)/g)].map((m) => m[1]))], ["public.invest_responsable_equipe", "public.invest_responsable_equipe_historique"]);
  const ecritures = [...CODE.matchAll(/\b(insert\s+into|update)\s+(public\.\w+)/gi)].map((m) => m[2]);
  assert.deepEqual([...new Set(ecritures)].sort(), ["public.invest_responsable_equipe", "public.invest_responsable_equipe_historique"], "n'écrit que dans ses deux tables");
  assert.ok(!/invest_dossier_etapes/.test(CODE), "jamais invest_dossier_etapes");
});
test("2. tables : RLS, profero_collaborateurs_seulement RESTRICTIVE, lecture collaborateurs Invest, AUCUN droit d'écriture direct", () => {
  for (const t of ["invest_responsable_equipe", "invest_responsable_equipe_historique"]) {
    assert.match(CODE, new RegExp(`alter table public\\.${t} enable row level security;`));
    assert.match(CODE, new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t}\\s+as restrictive for all to authenticated\\s+using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`));
    assert.match(CODE, new RegExp(`create policy ${t}_lecture on public\\.${t}\\s+for select to authenticated using \\(\\(select public\\.invest_est_membre\\(\\)\\)\\);`));
    assert.match(CODE, new RegExp(`revoke all on public\\.${t} from public, anon, authenticated;`));
    assert.match(CODE, new RegExp(`grant select on public\\.${t} to authenticated;`));
    assert.ok(!new RegExp(`grant (insert|update|delete|all)[^;]*on public\\.${t}\\b`, "i").test(CODE), `${t} : aucun droit d'écriture`);
  }
  assert.ok(!/for (insert|update|delete|all) to authenticated using \(\(select public\.invest_est_membre/i.test(CODE), "aucune policy d'écriture");
});
test("3. fonctions : SECURITY DEFINER, search_path vide, interdites au visiteur ; règle admin / super admin / direction identique à la validation des opportunités", () => {
  for (const f of FONCTIONS) {
    const corps = CODE.match(new RegExp(`create or replace function ${f.replace(".", "\\.")}\\([^)]*\\)[\\s\\S]*?\\$\\$;`));
    assert.ok(corps, `${f} présente`);
    assert.match(corps[0], /security definer\s+set search_path = ''/);
    assert.match(CODE, new RegExp(`revoke all on function ${f.replace(".", "\\.")}\\([^)]*\\) from public, anon;`));
    assert.match(CODE, new RegExp(`grant execute on function ${f.replace(".", "\\.")}\\([^)]*\\) to authenticated;`));
  }
  const regle = "v_role := lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'));";
  assert.equal(CODE.split(regle).length - 1, 3, "même lecture du rôle dans les trois fonctions");
  assert.equal((CODE.match(/v_role not in \('admin', 'super_admin', 'direction'\)/g) || []).length, 2, "écriture et candidats");
  assert.match(CODE, /'peut_modifier', v_role in \('admin', 'super_admin', 'direction'\)/, "lecture : même règle, dite à l'écran");
  const valid = lire("supabase/migrations/20261130170000_invest_opportunites_validation.sql");
  assert.ok(valid.includes("lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'))") && valid.includes("('admin', 'super_admin', 'direction')"), "règle reprise de la validation des opportunités");
  const designer = CODE.match(/function public\.invest_designer_responsable_equipe[\s\S]*?\$\$;/)[0];
  assert.ok(designer.indexOf("raise exception 'Seuls un administrateur") < designer.indexOf("from public.invest_responsable_equipe"), "contrôle avant toute lecture du réglage");
  const lireF = CODE.match(/function public\.invest_responsable_equipe_lire[\s\S]*?\$\$;/)[0];
  assert.ok(!/'email'|'role'/.test(lireF), "lecture : ni e-mail ni rôle renvoyés");
});

// ── 2. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
// Exemple issu des tests, données fictives.
const U = {
  direction: "00000000-0000-0000-0000-0000000000f1", conseiller: "00000000-0000-0000-0000-0000000000f2",
  inactif: "00000000-0000-0000-0000-0000000000f3", comptable: "00000000-0000-0000-0000-0000000000f4",
  superAdmin: "00000000-0000-0000-0000-0000000000f5",
};
const JD = jeton(U.direction, "direction@test.fr"), JCPT = jeton(U.comptable, "comptable@test.fr"), JSA = jeton(U.superAdmin, "superadmin@test.fr");
// Fonctions de production (définitions lues sur la base le 10/12/2026) dont dépend la migration.
const DEPENDANCES = `
create or replace function public.invest_role_courant() returns text language sql stable security definer set search_path to 'public' as $$
  select u.role from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%' limit 1; $$;
create or replace function public.invest_est_membre() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'); $$;
grant execute on function public.invest_role_courant() to authenticated; grant execute on function public.invest_est_membre() to authenticated;
`;
let db, ADMIN_ID, COMMERCIAL_ID;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(DEPENDANCES);
  await d.exec(`
    update public.utilisateurs set branches = '["renovation","invest"]'::jsonb where email in ('admin@test.fr','commercial@test.fr');
    insert into auth.users (id, email) values ('${U.direction}','direction@test.fr'), ('${U.comptable}','comptable@test.fr'), ('${U.superAdmin}','superadmin@test.fr');
    insert into public.utilisateurs (id, email, nom, role, actif, branches) values
      ('${U.direction}','direction@test.fr','Diane Exemple','direction',true,'["invest"]'),
      ('${U.conseiller}','conseiller@test.fr','Camille Exemple','commercial',true,'["invest"]'),
      ('${U.inactif}','parti@test.fr','Xavier Parti','commercial',false,'["invest"]'),
      ('${U.comptable}','comptable@test.fr','Paul Compte','comptable',true,'["renovation"]'),
      ('${U.superAdmin}','superadmin@test.fr','Sam Exemple','Super Admin',true,'["invest"]');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}');`);
  await d.exec(SQL);
  ADMIN_ID = (await d.query(`select id from public.utilisateurs where email = 'admin@test.fr'`)).rows[0].id;
  COMMERCIAL_ID = (await d.query(`select id from public.utilisateurs where email = 'commercial@test.fr'`)).rows[0].id;
  return d;
}
const designer = (jt, id, role = "authenticated") => sous(db, role, jt, `select public.invest_designer_responsable_equipe($1) as v`, [id]);
const lireR = (jt, role = "authenticated") => sous(db, role, jt, `select public.invest_responsable_equipe_lire() as v`);
const refuse = (r, code) => { assert.ok(r.erreur, "accepté au lieu d'être refusé"); assert.equal(r.erreur.code, code, r.erreur.message); };
const empreinte = async () => (await db.query(`select
  (select count(*) || ':' || md5(string_agg(id::text || coalesce(role,'') || coalesce(actif::text,'') || coalesce(branches::text,''), ',' order by id)) from public.utilisateurs) as u,
  (select count(*) from public.invest_clients) as c, (select count(*) from public.invest_dossiers) as d, (select count(*) from public.invest_portail_comptes) as p`)).rows[0];
let avant;

test("4. banc : un administrateur désigne ; l'historique note ancien (aucun), nouveau, par qui", async () => {
  db = await base();
  avant = await empreinte();
  const r = await designer(J.admin, U.conseiller);
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.deepEqual(r.rows[0].v, { modifie: true, utilisateur_id: U.conseiller });
  const h = (await db.query(`select ancien_utilisateur_id, nouveau_utilisateur_id, modifie_par_id from public.invest_responsable_equipe_historique order by id`)).rows;
  assert.deepEqual(h, [{ ancien_utilisateur_id: null, nouveau_utilisateur_id: U.conseiller, modifie_par_id: ADMIN_ID }]);
});
test("5. banc : la direction désigne (rôle « direction ») ; « Super Admin » aussi ; l'historique note l'ancien", async () => {
  const r = await designer(JD, COMMERCIAL_ID);
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.equal(r.rows[0].v.modifie, true);
  const s = await designer(JSA, U.conseiller);
  assert.equal(s.erreur, null, s.erreur?.message);
  const h = (await db.query(`select ancien_utilisateur_id, nouveau_utilisateur_id, modifie_par_id from public.invest_responsable_equipe_historique order by id`)).rows;
  assert.deepEqual(h.slice(1), [
    { ancien_utilisateur_id: U.conseiller, nouveau_utilisateur_id: COMMERCIAL_ID, modifie_par_id: U.direction },
    { ancien_utilisateur_id: COMMERCIAL_ID, nouveau_utilisateur_id: U.conseiller, modifie_par_id: U.superAdmin }]);
  const reg = (await db.query(`select utilisateur_id, modifie_par_id from public.invest_responsable_equipe`)).rows;
  assert.deepEqual(reg, [{ utilisateur_id: U.conseiller, modifie_par_id: U.superAdmin }], "une seule ligne : la dernière désignation");
});
test("6. banc : collaborateur simple, comptable non Invest, client du portail, jeton falsifié, sans population et visiteur REFUSÉS", async () => {
  const n = (await db.query(`select count(*)::int as n from public.invest_responsable_equipe_historique`)).rows[0].n;
  refuse(await designer(J.commercial, COMMERCIAL_ID), "42501");
  refuse(await designer(JCPT, COMMERCIAL_ID), "42501");
  refuse(await designer(J.client, COMMERCIAL_ID), "42501");
  refuse(await designer(J.commercialFalsifie, COMMERCIAL_ID), "42501");
  refuse(await designer(J.libre, COMMERCIAL_ID), "42501");
  refuse(await designer({ role: "anon" }, COMMERCIAL_ID, "anon"), "42501");
  assert.equal((await db.query(`select count(*)::int as n from public.invest_responsable_equipe_historique`)).rows[0].n, n, "rien écrit");
});
test("7. banc : personne inactive, non Invest, inconnue ou vide REFUSÉE ; même personne = rien d'écrit", async () => {
  const n = (await db.query(`select count(*)::int as n from public.invest_responsable_equipe_historique`)).rows[0].n;
  refuse(await designer(J.admin, U.inactif), "22023");
  refuse(await designer(J.admin, U.comptable), "22023");
  refuse(await designer(J.admin, "99999999-9999-9999-9999-999999999999"), "22023");
  refuse(await designer(J.admin, null), "22023");
  const meme = await designer(J.admin, U.conseiller);
  assert.equal(meme.erreur, null);
  assert.equal(meme.rows[0].v.modifie, false);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_responsable_equipe_historique`)).rows[0].n, n, "rien écrit");
});
test("8. banc : écriture directe dans les deux tables refusée, même pour un administrateur", async () => {
  for (const sql of [
    `update public.invest_responsable_equipe set utilisateur_id = '${U.inactif}'`, `delete from public.invest_responsable_equipe`,
    `insert into public.invest_responsable_equipe (id, utilisateur_id, modifie_par_id) values (true, '${U.inactif}', '${U.inactif}')`,
    `insert into public.invest_responsable_equipe_historique (nouveau_utilisateur_id, modifie_par_id) values ('${U.inactif}', '${U.inactif}')`,
    `update public.invest_responsable_equipe_historique set modifie_par_id = '${U.inactif}'`, `delete from public.invest_responsable_equipe_historique`]) {
    for (const jt of [J.admin, JD]) refuse(await sous(db, "authenticated", jt, sql), "42501");
  }
});
test("9. banc : lecture — collaborateurs Invest (peut_modifier selon le rôle), jamais client, comptable ni visiteur ; ni e-mail ni rôle", async () => {
  const a = await lireR(J.admin), c = await lireR(J.commercial), d = await lireR(JD);
  for (const r of [a, c, d]) assert.equal(r.erreur, null, r.erreur?.message);
  assert.equal(a.rows[0].v.peut_modifier, true);
  assert.equal(d.rows[0].v.peut_modifier, true);
  assert.equal(c.rows[0].v.peut_modifier, false);
  assert.deepEqual(Object.keys(c.rows[0].v.responsable).sort(), ["actif", "modifie_le", "modifie_par_nom", "nom", "utilisateur_id"]);
  assert.equal(c.rows[0].v.responsable.nom, "Camille Exemple");
  assert.equal(c.rows[0].v.historique.length, 3);
  assert.equal(c.rows[0].v.historique[0].modifie_par_nom, "Sam Exemple", "plus récent d'abord");
  assert.ok(!/@test\.fr|"role"|commercial|direction/.test(JSON.stringify(c.rows[0].v)), "ni e-mail ni rôle");
  for (const jt of [J.client, JCPT, J.commercialFalsifie, J.libre]) refuse(await lireR(jt), "42501");
  refuse(await lireR({ role: "anon" }, "anon"), "42501");
  for (const t of ["invest_responsable_equipe", "invest_responsable_equipe_historique"]) {
    const cl = await sous(db, "authenticated", J.client, `select count(*)::int as n from public.${t}`);
    assert.equal(cl.erreur ? 0 : cl.rows[0].n, 0, `client : aucune ligne de ${t}`);
    const cpt = await sous(db, "authenticated", JCPT, `select count(*)::int as n from public.${t}`);
    assert.equal(cpt.erreur ? 0 : cpt.rows[0].n, 0, `comptable non Invest : aucune ligne de ${t}`);
    refuse(await sous(db, "anon", { role: "anon" }, `select count(*) from public.${t}`), "42501");
  }
});
test("10. banc : candidats — collaborateurs Invest actifs seulement, pour admin et direction ; refusé aux autres", async () => {
  const a = await sous(db, "authenticated", J.admin, `select id, nom from public.invest_responsable_equipe_candidats()`);
  assert.equal(a.erreur, null, a.erreur?.message);
  const ids = a.rows.map((r) => r.id);
  for (const id of [U.conseiller, U.direction, ADMIN_ID, COMMERCIAL_ID]) assert.ok(ids.includes(id));
  for (const id of [U.inactif, U.comptable]) assert.ok(!ids.includes(id), "ni inactif ni non Invest");
  assert.deepEqual(Object.keys(a.rows[0]).sort(), ["id", "nom"]);
  assert.equal((await sous(db, "authenticated", JD, `select count(*) from public.invest_responsable_equipe_candidats()`)).erreur, null);
  for (const jt of [J.commercial, J.client, JCPT]) refuse(await sous(db, "authenticated", jt, `select * from public.invest_responsable_equipe_candidats()`), "42501");
});
test("11. banc : personne désignée puis désactivée → lecture « plus actif » ; aucune autre table modifiée", async () => {
  await db.exec(`update public.utilisateurs set actif = false where id = '${U.conseiller}'`);
  const r = await lireR(J.admin);
  assert.equal(r.rows[0].v.responsable.actif, false);
  assert.equal(etatResponsable({ data: r.rows[0].v, error: null }).etat, "designe_inactif");
  await db.exec(`update public.utilisateurs set actif = true where id = '${U.conseiller}'`);
  assert.deepEqual(await empreinte(), avant, "utilisateurs, clients, dossiers, comptes portail : identiques");
});
test("12. retour arrière : sauvegarde datée (avec profero_collaborateurs_seulement) puis suppression ; rien d'autre", async () => {
  assert.ok(!/\b(alter|drop)\s+(table|function|policy)\s+(if exists\s+)?public\.(?!invest_(designer_)?responsable_equipe|%I)/i.test(ROLLBACK.replace(/--.*$/gm, "")), "ne touche qu'aux objets de la tâche");
  await db.exec(ROLLBACK);
  const t = (await db.query(`select tablename from pg_tables where schemaname = 'public' and tablename like 'invest_responsable_equipe%' order by 1`)).rows.map((r) => r.tablename);
  assert.deepEqual(t, ["invest_responsable_equipe_historique_sauvegarde_20261210", "invest_responsable_equipe_sauvegarde_20261210"]);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_responsable_equipe_historique_sauvegarde_20261210`)).rows[0].n, 3);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_responsable_equipe_sauvegarde_20261210`)).rows[0].n, 1);
  const pol = (await db.query(`select tablename from pg_policies where policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE' and tablename like '%sauvegarde_20261210'`)).rows;
  assert.equal(pol.length, 2);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname like '%responsable_equipe%'`)).rows[0].n, 0);
  const lu = await sous(db, "authenticated", J.commercial, `select count(*)::int as n from public.invest_responsable_equipe_sauvegarde_20261210`);
  assert.equal(lu.erreur ? 0 : lu.rows[0].n, 0, "sauvegarde : administrateurs seulement");
  assert.deepEqual(await empreinte(), avant);
});

// ── 3. Module pur ───────────────────────────────────────────────────────────────────────────────
// Exemple issu des tests, données fictives.
const DESIGNE = { peut_modifier: true, responsable: { utilisateur_id: "u1", nom: "Camille Exemple", actif: true, modifie_le: "2026-12-10T14:05:00Z", modifie_par_nom: "Alex Admin" },
  historique: [{ modifie_le: "2026-12-10T14:05:00Z", ancien_nom: null, nouveau_nom: "Camille Exemple", modifie_par_nom: "Alex Admin" }] };
test("13. module pur : six états distincts ; erreur et base pas à jour jamais présentées comme « non désigné »", () => {
  assert.equal(etatResponsable(null).etat, "chargement");
  assert.equal(etatResponsable({ data: null, error: { code: "PGRST202", message: "Could not find the function public.invest_responsable_equipe_lire" } }).etat, "base_ancienne");
  assert.equal(etatResponsable({ data: null, error: { code: "42883", message: "function does not exist" } }).etat, "base_ancienne");
  assert.equal(etatResponsable({ data: null, error: { code: "42501", message: "Accès refusé" } }).etat, "erreur");
  assert.equal(etatResponsable({ data: null, error: { message: "Failed to fetch" } }).etat, "erreur");
  assert.equal(etatResponsable({ data: [], error: null }).etat, "erreur", "réponse mal formée = erreur");
  assert.equal(etatResponsable({ data: null, error: null }).etat, "erreur");
  const nd = etatResponsable({ data: { peut_modifier: false, responsable: null, historique: [] }, error: null });
  assert.equal(nd.etat, "non_designe"); assert.equal(nd.message, TX.nonDesigne);
  assert.equal(etatResponsable({ data: { peut_modifier: true, responsable: null, historique: [] }, error: null }).message, TX.nonDesigneModifiable);
  const d = etatResponsable({ data: DESIGNE, error: null });
  assert.equal(d.etat, "designe"); assert.equal(d.responsable.nom, "Camille Exemple"); assert.equal(d.responsable.le, "10/12/2026");
  assert.equal(d.historique[0].nouveau, "Camille Exemple");
  const ina = etatResponsable({ data: { ...DESIGNE, responsable: { ...DESIGNE.responsable, actif: false } }, error: null });
  assert.equal(ina.etat, "designe_inactif"); assert.ok(ina.message.startsWith("Camille Exemple n'est plus"));
  const messages = new Set([TX.nonDesigne, TX.nonDesigneModifiable, TX.erreur, TX.baseAncienne, TX.chargement]);
  assert.equal(messages.size, 5, "cinq textes différents");
  assert.equal(baseSansReglage(null), false);
  assert.equal(dateFr(""), ""); assert.equal(dateFr("2026-12-10T23:30:00+00:00"), "10/12/2026");
});
test("14. module pur : candidats, choix valide, messages après désignation, un seul envoi à la fois", async () => {
  assert.deepEqual(etatCandidats({ data: null, error: { message: "x" } }), { etat: "erreur", options: [] });
  assert.deepEqual(etatCandidats({ data: [], error: null }), { etat: "vide", options: [] });
  const c = etatCandidats({ data: [{ id: "u1", nom: "Camille Exemple" }, { id: "u2", nom: "" }, { nom: "sans id" }], error: null });
  assert.deepEqual(c.options, [{ id: "u1", nom: "Camille Exemple" }, { id: "u2", nom: "Sans nom" }]);
  assert.equal(choixValide({ choix: "u2", actuelId: "u1", options: c.options, occupe: false }), true);
  assert.equal(choixValide({ choix: "u1", actuelId: "u1", options: c.options, occupe: false }), false, "même personne");
  assert.equal(choixValide({ choix: "u2", actuelId: "u1", options: c.options, occupe: true }), false, "envoi en cours");
  assert.equal(choixValide({ choix: "u9", actuelId: null, options: c.options, occupe: false }), false, "hors liste");
  assert.equal(choixValide({ choix: "", actuelId: null, options: c.options, occupe: false }), false);
  assert.deepEqual(resultatDesignation({ data: null, error: { code: "42501", message: "…" } }), { ok: false, texte: TX.refus });
  assert.deepEqual(resultatDesignation({ data: null, error: { code: "22023", message: "…" } }), { ok: false, texte: TX.personneInvalide });
  assert.deepEqual(resultatDesignation({ data: null, error: { code: "PGRST202", message: "…" } }), { ok: false, texte: TX.baseAncienne });
  assert.deepEqual(resultatDesignation({ data: { modifie: false }, error: null }, "X"), { ok: true, texte: TX.inchange });
  assert.deepEqual(resultatDesignation({ data: { modifie: true }, error: null }, "Camille Exemple"), { ok: true, texte: "Camille Exemple est désormais responsable d'équipe." });
  const garde = unSeulEnvoi(); let appels = 0; let liberer;
  const p1 = garde(() => new Promise((ok) => { appels++; liberer = ok; }));
  const p2 = await garde(async () => { appels++; });
  assert.equal(p2, null); liberer(); await p1; assert.equal(appels, 1, "double clic = un seul appel");
});

// ── 4. Affichage (rendu réel, sans base) ─────────────────────────────────────────────────────────
const cache = join(racine, "node_modules", ".cache", "verif-portail-responsable-equipe");
let Ecran = null;
const T = { card: "#fff", border: "#ddd", text: "#111", textSub: "#555", input: "#fff" };
const html = (props) => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return renderToStaticMarkup(React.createElement(Ecran, { T, candidats: null, choix: "", onChoix: () => {}, confirmation: false, onDemander: () => {}, onConfirmer: () => {}, onAnnuler: () => {}, occupe: false, message: null, ...props }))
    .replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
};
const visible = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const OPTIONS = etatCandidats({ data: [{ id: "u1", nom: "Camille Exemple" }, { id: "u2", nom: "Bruno Exemple" }], error: null });
test("15. l'affichage se construit sans aucun accès à la base (bundle esbuild)", async () => {
  const esbuild = require("esbuild");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, `ecran-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/ResponsableEquipeEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", loader: { ".js": "jsx" }, packages: "external", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], logLevel: "silent",
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit dans l'affichage : ${a.path}` }] })); } }] });
  Ecran = (await import(`file://${sortie.replace(/\\/g, "/")}`)).default;
  assert.equal(typeof Ecran, "function");
});
test("16. vue admin / direction : sélecteur, bouton « Désigner », confirmation ; vue collaborateur : lecture seule, aucun champ ni bouton", () => {
  const admin = html({ etat: etatResponsable({ data: DESIGNE, error: null }), candidats: OPTIONS, choix: "u2" });
  assert.match(admin, /<select id="choix-responsable-equipe"/);
  assert.match(admin, /<option value="u1">Camille Exemple \(actuel\)<\/option>/);
  assert.match(admin, /<button type="button" class="inv-btn inv-btn-accent inv-btn-sm">Désigner<\/button>/);
  const conf = html({ etat: etatResponsable({ data: DESIGNE, error: null }), candidats: OPTIONS, choix: "u2", confirmation: true });
  assert.ok(conf.includes("Désigner Bruno Exemple comme responsable d'équipe ?") && conf.includes(">Confirmer</button>") && !/<select/.test(conf));
  const occ = html({ etat: etatResponsable({ data: DESIGNE, error: null }), candidats: OPTIONS, choix: "u2", confirmation: true, occupe: true });
  assert.match(occ, /disabled="">Enregistrement…<\/button>/, "double clic : bouton désactivé pendant l'envoi");
  const collab = html({ etat: etatResponsable({ data: { ...DESIGNE, peut_modifier: false }, error: null }), candidats: OPTIONS });
  assert.ok(!/<select|<button|<input/.test(collab), "lecture seule : rien de modifiable");
  assert.ok(collab.includes(TX.lectureSeule) && collab.includes("Camille Exemple"));
  const memeChoix = html({ etat: etatResponsable({ data: DESIGNE, error: null }), candidats: OPTIONS, choix: "u1" });
  assert.match(memeChoix, /disabled="">Désigner<\/button>/, "même personne : bouton grisé");
});
test("17. états distincts à l'écran : non désigné, erreur de lecture, base pas encore à jour, plus actif, liste indisponible", () => {
  const nd = html({ etat: etatResponsable({ data: { peut_modifier: false, responsable: null, historique: [] }, error: null }) });
  assert.match(nd, /data-responsable="non_designe"/); assert.ok(nd.includes(TX.nonDesigne));
  const err = html({ etat: etatResponsable({ data: null, error: { message: "Failed to fetch" } }), onReessayer: () => {} });
  assert.match(err, /data-responsable="erreur"/); assert.match(err, /role="alert"/); assert.ok(err.includes(TX.erreur) && err.includes("Réessayer"));
  assert.ok(!err.includes(TX.nonDesigne) && !err.includes(TX.nonDesigneModifiable), "une erreur n'est jamais « aucun responsable »");
  const vieille = html({ etat: etatResponsable({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }) });
  assert.match(vieille, /data-responsable="base_ancienne"/); assert.ok(vieille.includes(TX.baseAncienne) && !/<select|<button/.test(vieille));
  assert.ok(!vieille.includes(TX.nonDesigne) && !vieille.includes(TX.erreur));
  const ina = html({ etat: etatResponsable({ data: { ...DESIGNE, responsable: { ...DESIGNE.responsable, actif: false } }, error: null }), candidats: OPTIONS });
  assert.match(ina, /data-responsable="designe_inactif"/); assert.ok(visible(ina).includes("Camille Exemple n'est plus un collaborateur Invest actif"));
  const sansListe = html({ etat: etatResponsable({ data: DESIGNE, error: null }), candidats: etatCandidats({ data: null, error: { message: "x" } }) });
  assert.ok(sansListe.includes(TX.candidatsErreur) && !/<select/.test(sansListe));
  const hist = html({ etat: etatResponsable({ data: DESIGNE, error: null }), candidats: OPTIONS });
  assert.ok(hist.includes(TX.historique) && visible(hist).includes("Camille Exemple (par Alex Admin)"));
});

// ── 5. Branchement ────────────────────────────────────────────────────────────────────────────────
test("18. chargement : seulement les trois fonctions de la base (aucune table lue ou écrite en direct), garde un seul envoi", () => {
  const jsx = sansCommentaires(lire("src/Invest/ReglageResponsableEquipe.jsx"));
  assert.ok(!/\.from\(/.test(jsx), "aucune lecture ni écriture directe de table");
  assert.deepEqual([...jsx.matchAll(/\.rpc\(F\.(\w+)/g)].map((m) => m[1]), ["lire", "candidats", "designer"]);
  assert.deepEqual(FONCTIONS_RESPONSABLE, { lire: "invest_responsable_equipe_lire", candidats: "invest_responsable_equipe_candidats", designer: "invest_designer_responsable_equipe" });
  assert.match(jsx, /if \(!r\.error && r\.data\?\.peut_modifier === true\)/, "liste demandée seulement si la base l'autorise");
  assert.match(jsx, /const confirmer = \(\) => garde\.current\(async \(\) => \{/);
  assert.match(jsx, /supabase\.rpc\(F\.designer, \{ p_utilisateur_id: choix \}\)/);
  assert.match(lire("src/Invest/responsableEquipe.js"), /^export \* from "\.\/responsableEquipe\.mjs";/);
  const pur = lire("src/Invest/responsableEquipe.mjs");
  assert.ok(!/supabase|Date\.now|new Date|fetch\(/.test(sansCommentaires(pur)), "module pur : ni base ni horloge");
});
test("19. Réglages Invest → Utilisateurs ; src/access.js non concerné ; workflow et journal (juste au-dessus de la tâche 11)", () => {
  const admin = sansCommentaires(lire("src/Invest/Admin.jsx"));
  assert.match(admin, /import ReglageResponsableEquipe from "\.\/ReglageResponsableEquipe";/);
  assert.match(admin, /\{onglet === "utilisateurs" && <ReglageResponsableEquipe T=\{T\} \/>\}/);
  assert.ok(!lire("src/access.js").includes("responsable"), "aucune page ni droit ajouté dans access.js");
  const wf = lire(".github/workflows/verify-portail-client-invest.yml");
  assert.match(wf, /run: node scripts\/verif-portail-responsable-equipe\.mjs/);
  for (const f of [MIGRATION, "sql/202612_invest_responsable_equipe_rollback.sql", "scripts/verif-portail-responsable-equipe.mjs", "src/Invest/ReglageResponsableEquipe.jsx", "src/Invest/ResponsableEquipeEcran.jsx", "src/Invest/responsableEquipe.*"])
    assert.ok(wf.includes(`'${f}'`), `déclencheur ${f}`);
  const j = lire("src/Renovation/journalMaj.js");
  const i11a = j.indexOf("Profero Invest : réglage « Responsable d'équipe »"), i11 = j.indexOf("Portail client Invest : après « Intéressé », le client réserve lui-même");
  assert.ok(i11a > 0 && i11 > i11a, "entrée au-dessus de la tâche 11");
  assert.equal(j.slice(i11a, i11).split("titre:").length, 2, "juste au-dessus : aucune autre entrée entre les deux");
});

await lancer();
