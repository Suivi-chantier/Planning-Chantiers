#!/usr/bin/env node
// Vérifie sql/202611_invest_schema_origine_description.sql (description fidèle des tables Invest
// d'origine, relevée en production le 30/11/2026) sur un VRAI PostgreSQL en mémoire (PGlite).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-schema-origine.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const FICHIER = readFileSync(join(racine, "sql/202611_invest_schema_origine_description.sql"), "utf8");
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

/** Base vide, avec une table sourcing_annonces minimale si demandé. */
async function base({ sourcing = true } = {}) {
  const db = new PGlite();
  if (sourcing) await db.exec(`create table public.sourcing_annonces (id uuid primary key default gen_random_uuid())`);
  await db.exec(FICHIER);
  return db;
}
async function colonnes(db, table) {
  const r = await db.query(
    `select column_name, data_type, is_nullable, column_default from information_schema.columns
      where table_schema = 'public' and table_name = $1`, [table]);
  return Object.fromEntries(r.rows.map((c) => [c.column_name, c]));
}
function verifierColonne(cols, nom, type, nullable) {
  assert.ok(cols[nom], `colonne ${nom} absente`);
  assert.equal(cols[nom].data_type, type, `type de ${nom}`);
  if (nullable !== undefined) assert.equal(cols[nom].is_nullable, nullable ? "YES" : "NO", `nullabilité de ${nom}`);
}
async function fk(db, nom) {
  const r = await db.query(
    `select pg_get_constraintdef(oid) def from pg_constraint where conname = $1 and contype = 'f'`, [nom]);
  return r.rows[0]?.def ?? null;
}

test("1. invest_biens : colonnes clés, types et visite_data jsonb NOT NULL", async () => {
  const db = await base(); const c = await colonnes(db, "invest_biens");
  assert.equal(Object.keys(c).length, 30, "30 colonnes, comme en production");
  verifierColonne(c, "visite_data", "jsonb", false);
  for (const n of ["prix_vente", "prix_travaux", "cout_total"]) verifierColonne(c, n, "numeric", true);
  for (const n of ["adresse", "agence", "lien_annonce"]) verifierColonne(c, n, "text", true);
  verifierColonne(c, "annonce_id", "uuid", true);
  for (const absente of ["surface", "surface_totale", "photo_url"]) assert.equal(c[absente], undefined, `${absente} n'existe pas en production`);
});
test("2. invest_biens : clé étrangère vers sourcing_annonces (ON DELETE SET NULL) si la table existe", async () => {
  const db = await base();
  assert.match(await fk(db, "invest_biens_annonce_fk"), /REFERENCES sourcing_annonces\(id\) ON DELETE SET NULL/);
  const sans = await base({ sourcing: false });
  assert.equal(await fk(sans, "invest_biens_annonce_fk"), null, "sans sourcing_annonces : pas de clé, pas d'erreur");
});
test("3. invest_propositions : bien_id / client_id et clés étrangères en cascade", async () => {
  const db = await base(); const c = await colonnes(db, "invest_propositions");
  verifierColonne(c, "bien_id", "uuid", true); verifierColonne(c, "client_id", "uuid", true);
  assert.match(await fk(db, "invest_propositions_bien_id_fkey"), /REFERENCES invest_biens\(id\) ON DELETE CASCADE/);
  assert.match(await fk(db, "invest_propositions_client_id_fkey"), /REFERENCES invest_clients\(id\) ON DELETE CASCADE/);
  // La cascade fonctionne réellement.
  await db.exec(`insert into public.invest_clients (id, nom) values ('11111111-1111-1111-1111-111111111111','Client test');
    insert into public.invest_biens (id, adresse) values ('22222222-2222-2222-2222-222222222222','1 rue Test');
    insert into public.invest_propositions (client_id, bien_id) values ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222');
    delete from public.invest_biens;`);
  assert.equal((await db.query(`select count(*)::int n from public.invest_propositions`)).rows[0].n, 0);
});
test("4. invest_prospects : coordonnées et capacité financière déjà présentes", async () => {
  const db = await base(); const c = await colonnes(db, "invest_prospects");
  assert.equal(Object.keys(c).length, 62, "62 colonnes, comme en production");
  for (const n of ["email", "telephone", "zone_recherche", "strategie", "type_bien"]) verifierColonne(c, n, "text", true);
  for (const n of ["apport", "capacite_emprunt", "budget_global", "budget_travaux"]) verifierColonne(c, n, "numeric", true);
  verifierColonne(c, "converted_client_id", "uuid", true);
  assert.equal((await db.query(`select count(*)::int n from pg_constraint where conrelid = 'public.invest_prospects'::regclass and contype = 'f'`)).rows[0].n, 0,
    "converted_client_id sans clé étrangère, comme en production");
});
test("5. invest_clients : email, téléphone, nom NOT NULL ; pas de conseiller_id", async () => {
  const db = await base(); const c = await colonnes(db, "invest_clients");
  assert.equal(Object.keys(c).length, 24, "24 colonnes, comme en production");
  verifierColonne(c, "email", "text", true); verifierColonne(c, "telephone", "text", true);
  verifierColonne(c, "nom", "text", false); verifierColonne(c, "strategie_data", "jsonb", false);
  assert.equal(c.conseiller_id, undefined);
});
test("6. invest_prospect_actions : prospect_id NOT NULL, clé étrangère en cascade", async () => {
  const db = await base(); const c = await colonnes(db, "invest_prospect_actions");
  verifierColonne(c, "prospect_id", "uuid", false);
  assert.match(await fk(db, "invest_prospect_actions_prospect_id_fkey"), /REFERENCES invest_prospects\(id\) ON DELETE CASCADE/);
});
test("7. index reproduits avec leurs noms (dont les deux GIN identiques sur visite_data)", async () => {
  const db = await base();
  const noms = (await db.query(`select indexname from pg_indexes where schemaname = 'public' and indexname like 'idx_invest_%'`)).rows.map((r) => r.indexname);
  for (const n of ["idx_invest_biens_visite_data", "idx_invest_biens_visite_data_gin", "idx_invest_biens_annonce", "idx_invest_clients_strategie_data",
    "idx_invest_prospects_email", "idx_invest_prospect_actions_prospect_id", "idx_invest_prospect_actions_date_action"]) assert.ok(noms.includes(n), `index ${n}`);
  assert.equal(noms.length, 17, "17 index, comme en production");
});
test("8. idempotence : une 2e application ne fait rien et n'échoue pas", async () => {
  const db = await base();
  const avant = (await db.query(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name like 'invest_%'`)).rows[0].n;
  await db.exec(FICHIER);
  const apres = (await db.query(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name like 'invest_%'`)).rows[0].n;
  assert.equal(apres, avant);
  assert.equal((await db.query(`select count(*)::int n from pg_constraint where conname = 'invest_biens_annonce_fk'`)).rows[0].n, 1);
});
test("9. complète les tables réduites du banc de test sans perdre les lignes existantes", async () => {
  const db = new PGlite();
  await db.exec(`create table public.invest_clients (id uuid primary key, prenom text, nom text);
    create table public.invest_biens (id uuid primary key, adresse text, ville text);
    insert into public.invest_clients values ('11111111-1111-1111-1111-111111111111','Alice',null);
    insert into public.invest_biens values ('22222222-2222-2222-2222-222222222222','1 rue Test','Lille');`);
  await db.exec(FICHIER);
  const b = (await db.query(`select visite_data, prix_vente, statut from public.invest_biens`)).rows[0];
  assert.deepEqual(b.visite_data, {}); assert.equal(Number(b.prix_vente), 0); assert.equal(b.statut, "À analyser");
  const cl = await colonnes(db, "invest_clients");
  verifierColonne(cl, "email", "text"); verifierColonne(cl, "sujet_structuration", "boolean", false);
  assert.equal((await db.query(`select count(*)::int n from public.invest_clients`)).rows[0].n, 1);
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`  ✔ ${nom}`); } catch (e) { echecs++; console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes`);
process.exit(echecs ? 1 : 0);
