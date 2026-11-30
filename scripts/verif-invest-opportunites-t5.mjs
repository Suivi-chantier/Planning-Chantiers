#!/usr/bin/env node
// Vérifie la migration 20261130150000_invest_opportunites.sql (tâche 5, Opportunités investisseurs)
// sur un VRAI PostgreSQL en mémoire (PGlite), via le banc commun scripts/lib/banc-invest.mjs.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-t5.mjs
import assert from "node:assert/strict";
import { nouvelleBase, sous, J, ID, lanceur, lire } from "./lib/banc-invest.mjs";

const MIGRATION = "supabase/migrations/20261130150000_invest_opportunites.sql";
const TABLES = ["invest_opportunites", "invest_opportunite_versions", "invest_opportunite_evenements"];
const BIEN = "33333333-3333-3333-3333-333333333333";
const { test, lancer } = lanceur();

async function base() {
  const db = await nouvelleBase([MIGRATION]);
  await db.query(`insert into public.invest_biens (id, adresse) values ($1, '1 rue Test')`, [BIEN]);
  return db;
}
const nouvelleOpp = async (db, strategie = "locatif") =>
  (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, $2) returning id, reference`, [BIEN, strategie])).rows[0];
const nouvelleVersion = async (db, oppId, numero, valide = false) =>
  (await db.query(`insert into public.invest_opportunite_versions (opportunite_id, numero, donnees, validee_le)
                   values ($1, $2, '{"a":1}', ${valide ? "now()" : "null"}) returning id`, [oppId, numero])).rows[0].id;
const refuse = (r, motif) => { assert.ok(r.erreur, `refus attendu : ${motif}`); };

test("1. les trois tables et la séquence existent ; RLS activée ; la migration est rejouable", async () => {
  const db = await base();
  for (const t of TABLES) {
    const r = await db.query(`select relrowsecurity from pg_class where oid = ('public.' || $1)::regclass`, [t]);
    assert.equal(r.rows[0]?.relrowsecurity, true, `${t} : RLS`);
  }
  assert.equal((await db.query(`select count(*)::int n from pg_class where relname = 'invest_opportunites_ref_seq' and relkind = 'S'`)).rows[0].n, 1);
  await db.exec(lire(MIGRATION)); // second passage : aucune erreur
});

test("2. policy RESTRICTIVE profero_collaborateurs_seulement + policy métier sur chaque table", async () => {
  const db = await base();
  for (const t of TABLES) {
    const r = await db.query(`select policyname, permissive, qual, with_check from pg_policies where schemaname = 'public' and tablename = $1`, [t]);
    const restr = r.rows.find((p) => p.policyname === "profero_collaborateurs_seulement");
    assert.ok(restr, `${t} : policy restrictive absente`);
    assert.equal(restr.permissive, "RESTRICTIVE");
    assert.match(restr.qual, /est_collaborateur_actif/); assert.match(restr.with_check, /est_collaborateur_actif/);
    const metier = r.rows.find((p) => p.policyname === `${t}_membres`);
    assert.ok(metier, `${t} : policy métier absente`);
    assert.equal(metier.permissive, "PERMISSIVE");
    assert.match(metier.qual, /invest_peut_voir/); assert.match(metier.qual, /opportunites/);
  }
});

test("3. un compte portail client (et un jeton falsifié, et un compte inconnu) ne lit ni n'écrit rien", async () => {
  const db = await base();
  const o = await nouvelleOpp(db); const v = await nouvelleVersion(db, o.id, 1);
  await db.query(`insert into public.invest_opportunite_evenements (opportunite_id, type) values ($1, 'creation')`, [o.id]);
  for (const t of TABLES) {
    const ok = await sous(db, "authenticated", J.commercial, `select id from public.${t}`);
    assert.equal(ok.erreur, null); assert.equal(ok.rows.length, 1, `${t} : le collaborateur lit`);
    for (const [nom, jeton] of [["client", J.client], ["jeton falsifié", J.commercialFalsifie], ["libre", J.libre]]) {
      const r = await sous(db, "authenticated", jeton, `select id from public.${t}`);
      assert.equal(r.rows.length, 0, `${t} : ${nom} ne doit rien lire`);
    }
    const anon = await sous(db, "anon", { role: "anon" }, `select id from public.${t}`);
    assert.equal(anon.rows.length, 0, `${t} : anon`);
  }
  const ins = await sous(db, "authenticated", J.client, `insert into public.invest_opportunites (bien_id, strategie) values ('${BIEN}', 'locatif')`);
  refuse(ins, "insertion par un client");
  const upd = await sous(db, "authenticated", J.client, `update public.invest_opportunite_versions set donnees = '{}' where id = '${v}' returning id`);
  assert.ok(upd.erreur || upd.rows.length === 0, "mise à jour par un client");
});

test("4. un collaborateur peut créer une opportunité (séquence utilisable sous le rôle authenticated)", async () => {
  const db = await base();
  const r = await sous(db, "authenticated", J.commercial, `insert into public.invest_opportunites (bien_id, strategie) values ('${BIEN}', 'division') returning reference`);
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.match(r.rows[0].reference, /^OPP-\d{4}-\d{4}$/);
});

test("5. version validée : UPDATE et DELETE refusés, remplacee_par accepté", async () => {
  const db = await base();
  const o = await nouvelleOpp(db);
  const v1 = await nouvelleVersion(db, o.id, 1, true); const v2 = await nouvelleVersion(db, o.id, 2, true);
  for (const sql of [
    `update public.invest_opportunite_versions set donnees = '{"a":2}' where id = '${v1}'`,
    `update public.invest_opportunite_versions set donnees_publiques = '{"x":1}' where id = '${v1}'`,
    `update public.invest_opportunite_versions set validee_le = null where id = '${v1}'`,
    `update public.invest_opportunite_versions set valide_jusquau = '2030-01-01', remplacee_par = '${v2}' where id = '${v1}'`,
    `delete from public.invest_opportunite_versions where id = '${v1}'`,
  ]) {
    refuse(await sous(db, "authenticated", J.commercial, sql), sql);
    refuse(await sous(db, "authenticated", J.admin, sql), `admin : ${sql}`);
    await assert.rejects(db.query(sql), /validée/, `même le propriétaire de la base : ${sql}`);
  }
  const ok = await sous(db, "authenticated", J.commercial, `update public.invest_opportunite_versions set remplacee_par = '${v2}' where id = '${v1}' returning remplacee_par`);
  assert.equal(ok.erreur, null, ok.erreur?.message); assert.equal(ok.rows[0].remplacee_par, v2);
  assert.equal((await db.query(`select donnees from public.invest_opportunite_versions where id = $1`, [v1])).rows[0].donnees.a, 1, "données intactes");
  // Supprimer l'opportunité (cascade) ne doit pas non plus emporter une version validée.
  await assert.rejects(db.query(`delete from public.invest_opportunites where id = $1`, [o.id]), /validée/);
});

test("6. version non validée : modifiable, supprimable ; une fois validée, elle se fige", async () => {
  const db = await base();
  const o = await nouvelleOpp(db); const v = await nouvelleVersion(db, o.id, 1, false);
  await db.query(`update public.invest_opportunite_versions set donnees = '{"b":1}' where id = $1`, [v]);
  await db.query(`update public.invest_opportunite_versions set validee_le = now() where id = $1`, [v]);
  await assert.rejects(db.query(`update public.invest_opportunite_versions set donnees = '{"b":2}' where id = $1`, [v]), /validée/);
  const v2 = await nouvelleVersion(db, o.id, 2, false);
  await db.query(`delete from public.invest_opportunite_versions where id = $1`, [v2]);
});

test("7. unicité (opportunite_id, numero)", async () => {
  const db = await base(); const o = await nouvelleOpp(db);
  await nouvelleVersion(db, o.id, 1);
  await assert.rejects(nouvelleVersion(db, o.id, 1), /unique|duplicate/i);
});

test("8. contraintes : stratégie, statut, statut avant suspension, défaut a_preparer", async () => {
  const db = await base();
  const o = await nouvelleOpp(db);
  assert.equal((await db.query(`select statut, a_actualiser, page_active from public.invest_opportunites where id = $1`, [o.id])).rows[0].statut, "a_preparer");
  for (const s of ["locatif", "achat_revente", "division", "patrimonial"]) await nouvelleOpp(db, s);
  await assert.rejects(nouvelleOpp(db, "autre"), /check/i);
  for (const s of ["a_preparer", "en_preparation", "en_attente_validation", "validee", "en_commercialisation", "reservee", "convertie", "suspendue", "archivee"]) {
    await db.query(`update public.invest_opportunites set statut = $2, statut_avant_suspension = $2 where id = $1`, [o.id, s]);
  }
  await assert.rejects(db.query(`update public.invest_opportunites set statut = 'inconnu' where id = $1`, [o.id]), /check/i);
  await assert.rejects(db.query(`update public.invest_opportunites set statut_avant_suspension = 'inconnu' where id = $1`, [o.id]), /check/i);
});

test("9. référence : format OPP-AAAA-NNNN, uniques, doublon refusé ; page_jeton unique", async () => {
  const db = await base();
  const a = await nouvelleOpp(db), b = await nouvelleOpp(db);
  assert.match(a.reference, /^OPP-\d{4}-\d{4}$/); assert.notEqual(a.reference, b.reference);
  assert.equal(a.reference.slice(4, 8), String(new Date().getFullYear()));
  await assert.rejects(db.query(`insert into public.invest_opportunites (reference, bien_id, strategie) values ($1, $2, 'locatif')`, [a.reference, BIEN]), /unique|duplicate/i);
  await db.query(`update public.invest_opportunites set page_jeton = 'jeton-test' where id = $1`, [a.id]);
  await assert.rejects(db.query(`update public.invest_opportunites set page_jeton = 'jeton-test' where id = $1`, [b.id]), /unique|duplicate/i);
});

test("10. le bien est protégé (ON DELETE RESTRICT) ; la suppression d'une opportunité emporte journal et versions non validées", async () => {
  const db = await base(); const o = await nouvelleOpp(db);
  await assert.rejects(db.query(`delete from public.invest_biens where id = $1`, [BIEN]), /foreign key|violates/i);
  await nouvelleVersion(db, o.id, 1, false);
  await db.query(`insert into public.invest_opportunite_evenements (opportunite_id, type) values ($1, 'creation')`, [o.id]);
  await db.query(`delete from public.invest_opportunites where id = $1`, [o.id]);
  assert.equal((await db.query(`select count(*)::int n from public.invest_opportunite_evenements`)).rows[0].n, 0);
});

test("11. aucune fonction SECURITY DEFINER créée ; updated_at suit les modifications", async () => {
  const db = await base();
  const r = await db.query(`select proname, prosecdef from pg_proc where proname in ('invest_opportunite_version_figee', 'invest_opportunites_touch_updated_at')`);
  assert.equal(r.rows.length, 2);
  for (const f of r.rows) assert.equal(f.prosecdef, false, `${f.proname} ne doit pas être SECURITY DEFINER`);
  const o = await nouvelleOpp(db);
  await db.query(`update public.invest_opportunites set updated_at = '2020-01-01' where id = $1`, [o.id]);
  await db.query(`update public.invest_opportunites set titre = 'x' where id = $1`, [o.id]);
  assert.ok(new Date((await db.query(`select updated_at from public.invest_opportunites where id = $1`, [o.id])).rows[0].updated_at).getFullYear() >= 2026);
});

test("12. fichier d'accès : ajoute opportunites à direction, commercial, conseiller (et admin) sans rien retirer, rejouable", async () => {
  const { PGlite } = await import(process.env.PGLITE_MODULE ? (await import("node:url")).pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`create table public.planning_config (key text primary key, value jsonb, updated_at timestamptz default now());
    insert into public.planning_config (key, value) values
      ('access_pages_invest', '{"admin":["crm","admin"],"Admin":["crm"],"direction":["crm","biens"],"commercial":["crm"],"conseiller":["crm"],"agent_edl":["etat_des_lieux"]}'),
      ('autre_cle', '{"commercial":["x"]}')`);
  const sql = lire("sql/2026xx_invest_opportunites_acces.sql");
  await db.exec(sql); await db.exec(sql);
  const v = (await db.query(`select value from public.planning_config where key = 'access_pages_invest'`)).rows[0].value;
  assert.deepEqual(v.direction, ["crm", "biens", "opportunites"]);
  assert.deepEqual(v.commercial, ["crm", "opportunites"]);
  assert.deepEqual(v.conseiller, ["crm", "opportunites"]);
  assert.deepEqual(v.admin, ["crm", "admin", "opportunites"]);
  assert.deepEqual(v.agent_edl, ["etat_des_lieux"], "agent_edl inchangé");
  assert.deepEqual((await db.query(`select value from public.planning_config where key = 'autre_cle'`)).rows[0].value, { commercial: ["x"] }, "autre clé intacte");
  const vide = new PGlite();
  await vide.exec(`create table public.planning_config (key text primary key, value jsonb, updated_at timestamptz default now())`);
  await assert.rejects(vide.exec(sql), /absente/, "matrice absente : refus");
});

await lancer();
