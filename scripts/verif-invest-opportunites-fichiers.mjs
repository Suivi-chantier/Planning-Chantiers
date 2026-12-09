#!/usr/bin/env node
// Vérifie la tâche 13b des Opportunités investisseurs : fichiers figés des supports
// diffusables. Partie règles : fichiersSupports.mjs (chemin, ordre upload → insertion,
// brouillon sans fichier, échec de dépôt) et ménage des photos (ne touche pas supports/).
// Partie base : migration 20261201100000 sur PostgreSQL en mémoire (PGlite) : avant /
// après de la configuration du bucket, aucune policy modifiée, garde-fou, retour arrière.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-fichiers.mjs
import assert from "node:assert/strict";
import { nouvelleBase, lanceur, lire } from "./lib/banc-invest.mjs";
import {
  cheminSupport, mimeSupport, estCheminSupport, doitConserverFichier, conserverSupport, AVERTISSEMENT_SANS_FICHIER, EXTENSIONS_SUPPORT, TAILLE_MAX_FICHIER,
} from "../src/Invest/opportunites/supports/fichiersSupports.mjs";
import { cheminsASupprimer, cheminValide } from "../src/Invest/opportunites/photosOpportunite.mjs";

const MIGRATION = "supabase/migrations/20261201100000_invest_opportunites_bucket_fichiers.sql";
const ROLLBACK = "sql/202611_invest_opportunites_bucket_fichiers_rollback.sql";
const OPP = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", SUP = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", PHO = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const opp = { id: OPP }, ver = { id: "dddddddd-dddd-dddd-dddd-dddddddddddd" };
const { test, lancer } = lanceur();
const blob = (n = 10) => new Blob([new Uint8Array(n).fill(1)]);

function actions({ depot = { ok: true }, fabrique = () => blob(), insertion = { ok: true, id: SUP } } = {}) {
  const journal = [];
  return {
    journal,
    a: {
      fabriquer: async () => { journal.push("fabriquer"); return fabrique(); },
      deposer: async (chemin, b, mime) => { journal.push(`deposer:${chemin}:${mime}`); return depot; },
      inserer: async (ligne) => { journal.push("inserer"); journal.ligne = ligne; return insertion; },
    },
  };
}
const p = (o = {}) => ({ opportunite: opp, version: ver, type: "memorandum", variante: "C", diffusable: true, auteurId: "u1", idSupport: SUP, ...o });

test("1. chemin : {opportunite}/supports/{support}.{pdf|png|txt}, types et identifiants contrôlés", () => {
  assert.equal(cheminSupport(OPP, SUP, "memorandum"), `${OPP}/supports/${SUP}.pdf`);
  assert.equal(cheminSupport(OPP, SUP, "fiche"), `${OPP}/supports/${SUP}.pdf`);
  assert.equal(cheminSupport(OPP, SUP, "image"), `${OPP}/supports/${SUP}.png`);
  assert.equal(cheminSupport(OPP, SUP, "texte"), `${OPP}/supports/${SUP}.txt`);
  assert.equal(cheminSupport(OPP, SUP, "video"), null);
  assert.equal(cheminSupport("pas-un-uuid", SUP, "image"), null);
  assert.equal(cheminSupport(OPP, "../x", "image"), null);
  assert.deepEqual([mimeSupport("fiche"), mimeSupport("image"), mimeSupport("texte")], ["application/pdf", "image/png", "text/plain"]);
  assert.deepEqual(Object.keys(EXTENSIONS_SUPPORT).sort(), ["fiche", "image", "memorandum", "texte"]);
});

test("2. ordre : fabriquer, déposer, PUIS insérer la ligne avec son chemin et l'identifiant choisi", async () => {
  const { a, journal } = actions();
  const r = await conserverSupport(p(), a);
  assert.equal(r.ok, true); assert.equal(r.chemin, `${OPP}/supports/${SUP}.pdf`); assert.equal(r.avertissement, undefined);
  assert.deepEqual(journal.map((j) => j.split(":")[0]), ["fabriquer", "deposer", "inserer"]);
  assert.equal(journal[1], `deposer:${OPP}/supports/${SUP}.pdf:application/pdf`);
  assert.equal(journal.ligne.chemin, `${OPP}/supports/${SUP}.pdf`); assert.equal(journal.ligne.id, SUP); assert.equal(journal.ligne.diffusable, true);
});

test("3. brouillon : jamais de fichier (ni fabriqué, ni déposé), chemin nul", async () => {
  for (const diffusable of [false, undefined, "oui"]) {
    const { a, journal } = actions();
    const r = await conserverSupport(p({ diffusable }), a);
    assert.equal(r.ok, true); assert.equal(r.chemin, null);
    assert.deepEqual([...journal], ["inserer"]); assert.equal(journal.ligne.chemin, null); assert.equal(journal.ligne.diffusable, false);
  }
  assert.equal(doitConserverFichier(false), false); assert.equal(doitConserverFichier(true), true);
});

test("4. dépôt refusé : la ligne est quand même enregistrée, chemin nul, avertissement visible", async () => {
  const { a, journal } = actions({ depot: { ok: false, erreur: "type refusé" } });
  const r = await conserverSupport(p({ type: "image" }), a);
  assert.equal(r.ok, true); assert.equal(r.chemin, null); assert.ok(r.avertissement.startsWith(AVERTISSEMENT_SANS_FICHIER)); assert.match(r.avertissement, /type refusé/);
  assert.deepEqual(journal.map((j) => j.split(":")[0]), ["fabriquer", "deposer", "inserer"]); assert.equal(journal.ligne.chemin, null);
});

test("5. fabrication en échec, fichier vide ou trop gros : ligne enregistrée sans chemin, rien déposé", async () => {
  const cas = [
    ["échec", { fabrique: () => { throw new Error("rendu impossible"); } }, /rendu impossible/],
    ["vide", { fabrique: () => blob(0) }, /vide/],
    ["trop gros", { fabrique: () => ({ size: TAILLE_MAX_FICHIER + 1 }) }, /15 Mo/],
  ];
  for (const [nom, o, motif] of cas) {
    const { a, journal } = actions(o);
    const r = await conserverSupport(p(), a);
    assert.equal(r.ok, true, nom); assert.equal(r.chemin, null, nom); assert.match(r.avertissement, motif, nom);
    assert.ok(!journal.some((j) => j.startsWith("deposer")), `${nom} : rien déposé`); assert.equal(journal.at(-1), "inserer");
  }
});

test("6. insertion refusée : échec rendu, jamais présenté comme un succès", async () => {
  const { a } = actions({ insertion: { ok: false, erreur: "refus base" } });
  const r = await conserverSupport(p(), a);
  assert.equal(r.ok, false); assert.equal(r.erreur, "refus base"); assert.ok(r.avertissement);
  const { a: b } = actions();
  assert.equal((await conserverSupport(p({ type: "pdf" }), b)).ok, false, "type inconnu refusé avant tout dépôt");
});

test("7. le ménage des photos ne touche jamais supports/ (même retiré d'une sélection par erreur)", () => {
  const photo = { chemin: `${OPP}/${PHO}.jpg` }, fige = { chemin: `${OPP}/supports/${SUP}.pdf` };
  assert.deepEqual(cheminsASupprimer({ photos: [photo, fige] }, { photos: [] }, []), [photo.chemin], "photo retirée supprimée, fichier de supports conservé");
  assert.deepEqual(cheminsASupprimer({ photos: [fige] }, { photos: [] }, []), []);
  assert.equal(cheminValide(OPP, fige.chemin), false, "un chemin de supports/ n'est pas une photo valide");
  assert.equal(estCheminSupport(fige.chemin), true); assert.equal(estCheminSupport(photo.chemin), false);
});

test("8. le code n'a aucun appel de suppression ni d'écrasement sur supports/", () => {
  for (const f of ["src/Invest/opportunites/fichiersSupabase.js", "src/Invest/opportunites/supports/fichiersSupports.mjs", "src/Invest/opportunites/supports/EditeurSupports.jsx", "src/Invest/opportunites/DiffusionsOpportunite.jsx"]) {
    const t = lire(f);
    assert.ok(!/\.remove\(|upsert:\s*true/.test(t), `${f} : ni suppression ni écrasement`);
  }
  assert.match(lire("src/Invest/opportunites/fichiersSupabase.js"), /upsert:\s*false/);
  assert.match(lire("src/Invest/opportunites/DiffusionsOpportunite.jsx"), /Ouvrir le fichier figé/);
  assert.match(lire("src/Invest/opportunites/supports/pdfSupport.js"), /scale:\s*2/);
  assert.match(lire("src/Invest/opportunites/supports/pdfSupport.js"), /format:\s*"a4"/);
  assert.match(lire("src/Invest/opportunites/supports/pdfSupport.js"), /document\.fonts\.ready/);
  assert.match(lire("src/Renovation/journalMaj.js"), /Invest : les supports diffusables sont conservés en fichier/);
});

// ─── Migration sur PostgreSQL en mémoire ─────────────────────────────────────
async function baseBucket({ limite = 5242880, types = "array['image/jpeg']", public_ = false } = {}) {
  const db = await nouvelleBase([]);
  await db.exec(`
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text);
    alter table storage.objects enable row level security;
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('invest-opportunites', 'invest-opportunites', ${public_}, ${limite}, ${types}), ('photos', 'photos', true, null, null);
    create policy p_test on storage.objects for select to authenticated using (bucket_id = 'invest-opportunites');`);
  return db;
}
const bucket = async (db) => (await db.query(`select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'invest-opportunites'`)).rows[0];
const policies = async (db) => JSON.stringify((await db.query(`select policyname, permissive, cmd, qual, with_check from pg_policies where schemaname = 'storage' order by policyname`)).rows);

test("9. migration : avant 5 Mo / JPEG, après 15 Mo / JPEG + PNG + PDF + texte ; bucket toujours privé ; autres buckets inchangés", async () => {
  const db = await baseBucket();
  const avant = await bucket(db); assert.equal(Number(avant.file_size_limit), 5242880); assert.deepEqual(avant.allowed_mime_types, ["image/jpeg"]);
  const autres = JSON.stringify((await db.query(`select * from storage.buckets where id <> 'invest-opportunites'`)).rows);
  await db.exec(lire(MIGRATION));
  const apres = await bucket(db);
  assert.equal(Number(apres.file_size_limit), 15728640); assert.deepEqual(apres.allowed_mime_types, ["image/jpeg", "image/png", "application/pdf", "text/plain"]); assert.equal(apres.public, false);
  assert.equal(JSON.stringify((await db.query(`select * from storage.buckets where id <> 'invest-opportunites'`)).rows), autres);
});

test("10. aucune policy créée, modifiée ni supprimée ; aucune table, aucune fonction", async () => {
  const db = await baseBucket(); const avant = await policies(db);
  await db.exec(lire(MIGRATION));
  assert.equal(await policies(db), avant);
  const sql = lire(MIGRATION).replace(/--[^\n]*/g, "");
  assert.ok(!/create\s+policy|drop\s+policy|alter\s+policy|create\s+(table|function)|drop\s+(table|function)|security\s+definer|delete\s+from|insert\s+into/i.test(sql), "le SQL ne contient qu'un update de storage.buckets");
  assert.equal((sql.match(/update\s+storage\.buckets/gi) || []).length, 1);
});

test("11. garde-fou : configuration inattendue (déjà modifiée, public, bucket absent) → arrêt sans rien changer", async () => {
  for (const o of [{ limite: 10485760 }, { types: "array['image/jpeg','image/png']" }, { public_: true }]) {
    const db = await baseBucket(o); const avant = JSON.stringify(await bucket(db));
    await assert.rejects(() => db.exec(lire(MIGRATION)), /migration arrêtée/);
    assert.equal(JSON.stringify(await bucket(db)), avant);
  }
  const vide = await nouvelleBase([]);
  await vide.exec(`create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  await assert.rejects(() => vide.exec(lire(MIGRATION)), /absent/);
});

test("12. retour arrière : remet 5 Mo et JPEG seul, rejouable ; la migration rejouée est refusée par le garde-fou", async () => {
  const db = await baseBucket(); await db.exec(lire(MIGRATION));
  await assert.rejects(() => db.exec(lire(MIGRATION)), /migration arrêtée/, "déjà appliquée : rien à refaire");
  await db.exec(lire(ROLLBACK)); await db.exec(lire(ROLLBACK));
  const b = await bucket(db); assert.equal(Number(b.file_size_limit), 5242880); assert.deepEqual(b.allowed_mime_types, ["image/jpeg"]);
});

await lancer();
