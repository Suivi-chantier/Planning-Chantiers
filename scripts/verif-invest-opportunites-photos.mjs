#!/usr/bin/env node
// Vérifie la tâche 9 (Opportunités investisseurs) : photos retenues copiées dans le
// bucket privé « invest-opportunites ».
//  - règles pures (sélection, ordre, principale, droits, chemins, dimensions) ;
//  - checklist (photos sélectionnées / droits vérifiés lus dans la sélection) ;
//  - liste : photo principale de la sélection en priorité ;
//  - migration 20261130190000 sur un VRAI PostgreSQL en mémoire (PGlite) : bucket privé, policy
//    restrictive, policies limitées au bucket, aucun accès anonyme ni client, retour arrière.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-photos.mjs
import assert from "node:assert/strict";
import { nouvelleBase, sous, J, lanceur, lire } from "./lib/banc-invest.mjs";
import {
  photosCandidates, normaliser, ajouterPhoto, retirerPhoto, deplacerPhoto, designerPrincipale, majPhoto, photoPrincipale, evaluerPhotos,
  cheminCopie, cheminValide, dimensionsCopie, selectionAvecPhotos, cheminsRetires, MAX_PHOTOS, BUCKET_OPPORTUNITES,
} from "../src/Invest/opportunites/photosOpportunite.mjs";
import { evaluerChecklist } from "../src/Invest/opportunites/checklist.mjs";
import { ligneOpportunite } from "../src/Invest/opportunites/listeOpportunites.mjs";

const MIGRATION = "supabase/migrations/20261130190000_invest_opportunites_bucket.sql";
const ROLLBACK = "sql/202611_invest_opportunites_bucket_rollback.sql";
const OPP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const U1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const U2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const { test, lancer } = lanceur();
const sel = (...p) => p.map((c, i) => ({ chemin: c, ordre: i + 1, principale: i === 0, droits_verifies: false, origine: null }));
const chemins = (l) => l.map((p) => p.chemin);

// ─── Règles pures ────────────────────────────────────────────────────────────
test("1. photos du bien proposées : base64 du dossier, plans, principale, fichiers ; sans doublon ni non-image", () => {
  const bien = { visite_data: { photo_principale_url: "data:image/jpeg;base64,AAA", dossier_presentation: {
    photo_url: "data:image/jpeg;base64,BBB",
    photos: [{ id: "p1", url: "data:image/jpeg;base64,C", titre: "Salon" }, { id: "p1", url: "data:image/jpeg;base64,C2" }, { id: "p2", url: "pas une image" }, { url: "https://exemple.test/x.jpg" }],
    plans: [{ id: "pl1", url: "data:image/png;base64,D" }],
  } } };
  const c = photosCandidates({ bien, fichiers: ["photos/facade_1700000000000.jpg", "devis/devis.pdf", { name: "plans/rdc.PNG" }, "photos/facade_1700000000000.jpg"] });
  assert.deepEqual(c.map((x) => x.cle), ["dossier:principale", "dossier:photo:p1", "dossier:photo:n4", "dossier:plan:pl1", "fichier:photos/facade_1700000000000.jpg", "fichier:plans/rdc.PNG"]);
  assert.equal(c[1].libelle, "Salon"); assert.equal(c[3].type, "plan");
  assert.equal(c[4].libelle, "facade.jpg", "suffixe d'horodatage retiré du libellé");
  assert.deepEqual(photosCandidates({ bien: {} }), [], "bien sans photo : liste vide, rien d'inventé");
  assert.equal(photosCandidates({ bien: { visite_data: { photo_principale_url: "data:image/jpeg;base64,Z" } } })[0].cle, "dossier:principale");
});

test("2. ajout : la première photo devient principale, droits non vérifiés et origine vide par défaut", () => {
  let p = ajouterPhoto([], { chemin: "o/1.jpg", source: "dossier:photo:p1" });
  p = ajouterPhoto(p, { chemin: "o/2.jpg" });
  assert.deepEqual(p.map((x) => [x.chemin, x.ordre, x.principale]), [["o/1.jpg", 1, true], ["o/2.jpg", 2, false]]);
  assert.equal(p[0].droits_verifies, false); assert.equal(p[0].origine, null);
  assert.equal(p[0].source, "dossier:photo:p1");
  assert.equal(ajouterPhoto(p, { chemin: "o/2.jpg" }).length, 2, "pas de doublon");
  let plein = []; for (let i = 0; i < MAX_PHOTOS + 3; i++) plein = ajouterPhoto(plein, { chemin: `o/${i}.jpg` });
  assert.equal(plein.length, MAX_PHOTOS, "plafond");
});

test("3. ordre : monter, descendre, bords sans effet ; ordre toujours 1..n", () => {
  const p = normaliser(sel("a", "b", "c"));
  assert.deepEqual(chemins(deplacerPhoto(p, "c", -1)), ["a", "c", "b"]);
  assert.deepEqual(chemins(deplacerPhoto(p, "a", 1)), ["b", "a", "c"]);
  assert.deepEqual(chemins(deplacerPhoto(p, "a", -1)), ["a", "b", "c"]);
  assert.deepEqual(chemins(deplacerPhoto(p, "c", 1)), ["a", "b", "c"]);
  assert.deepEqual(deplacerPhoto(p, "c", -1).map((x) => x.ordre), [1, 2, 3]);
  assert.equal(deplacerPhoto(p, "b", -1).find((x) => x.chemin === "b").principale, false, "la principale suit sa photo, pas sa position");
  assert.equal(deplacerPhoto(p, "a", 1).find((x) => x.chemin === "a").principale, true);
});

test("4. une seule principale ; retirer la principale en désigne une autre ; sélection vide sans principale", () => {
  const p = normaliser(sel("a", "b", "c"));
  const q = designerPrincipale(p, "c");
  assert.deepEqual(q.map((x) => x.principale), [false, false, true]);
  assert.deepEqual(designerPrincipale(p, "inconnue"), p);
  const r = retirerPhoto(q, "c");
  assert.deepEqual(chemins(r), ["a", "b"]); assert.deepEqual(r.map((x) => x.principale), [true, false]);
  assert.deepEqual(retirerPhoto(retirerPhoto(r, "a"), "b"), []);
  // données abîmées : deux principales, aucune, ordre en double
  assert.equal(normaliser([{ chemin: "x", ordre: 1, principale: true }, { chemin: "y", ordre: 1, principale: true }]).filter((x) => x.principale).length, 1);
  assert.equal(normaliser([{ chemin: "x" }, { chemin: "y" }]).filter((x) => x.principale).length, 1);
  assert.equal(photoPrincipale({ photos: q }).chemin, "c"); assert.equal(photoPrincipale({}), null); assert.equal(photoPrincipale(null), null);
});

test("5. droits et origine : par photo ; origine hors liste refusée ; les droits ne se déduisent jamais", () => {
  let p = normaliser(sel("a", "b"));
  p = majPhoto(p, "a", { droits_verifies: true, origine: "agence" });
  assert.equal(p[0].droits_verifies, true); assert.equal(p[0].origine, "agence"); assert.equal(p[1].droits_verifies, false);
  assert.equal(majPhoto(p, "a", { origine: "inventée" })[0].origine, "agence");
  assert.equal(majPhoto(p, "a", { origine: null })[0].origine, null);
  assert.equal(normaliser([{ chemin: "z", droits_verifies: "oui", origine: "x" }])[0].droits_verifies, false);
});

test("6. règles « photos sélectionnées » et « droits vérifiés »", () => {
  assert.deepEqual(evaluerPhotos({}).selectionnees, { ok: false, detail: "aucune photo sélectionnée" });
  assert.equal(evaluerPhotos(undefined).droits.ok, false, "aucune photo : droits non vérifiés");
  let p = normaliser(sel("a", "b"));
  assert.equal(evaluerPhotos({ photos: p }).selectionnees.ok, true);
  assert.equal(evaluerPhotos({ photos: p }).droits.ok, false);
  assert.match(evaluerPhotos({ photos: p }).droits.detail, /2 photo\(s\) sans droits vérifiés/);
  p = majPhoto(majPhoto(p, "a", { droits_verifies: true, origine: "propre" }), "b", { droits_verifies: true });
  assert.match(evaluerPhotos({ photos: p }).droits.detail, /1 photo\(s\) sans origine/);
  p = majPhoto(p, "b", { origine: "autre" });
  assert.deepEqual(evaluerPhotos({ photos: p }).droits, { ok: true, detail: null });
});

test("7. chemins et dimensions : {opportunite}/{uuid}.jpg, 2000 px max, jamais d'agrandissement", () => {
  assert.equal(cheminCopie(OPP, U1), `${OPP}/${U1}.jpg`);
  assert.equal(cheminCopie("pas-un-uuid", U1), null); assert.equal(cheminCopie(OPP, undefined), null);
  assert.ok(cheminValide(OPP, `${OPP}/${U1}.jpg`));
  for (const mauvais of [`${U1}/${U1}.jpg`, `${OPP}/../${U1}.jpg`, `${OPP}/${U1}.png`, `${OPP}/x.jpg`]) assert.equal(cheminValide(OPP, mauvais), false, mauvais);
  assert.deepEqual(dimensionsCopie(4000, 3000), { largeur: 2000, hauteur: 1500 });
  assert.deepEqual(dimensionsCopie(3000, 6000), { largeur: 1000, hauteur: 2000 });
  assert.deepEqual(dimensionsCopie(800, 600), { largeur: 800, hauteur: 600 });
  assert.equal(dimensionsCopie(0, 10), null); assert.equal(dimensionsCopie("x", 10), null);
  assert.equal(BUCKET_OPPORTUNITES, "invest-opportunites");
});

test("8. sélection écrite : autres clés conservées ; chemins retirés = copies à supprimer", () => {
  const avant = { divers: 1, photos: sel("a", "b", "c") };
  const apres = selectionAvecPhotos(avant, retirerPhoto(avant.photos, "b"));
  assert.equal(apres.divers, 1); assert.deepEqual(chemins(apres.photos), ["a", "c"]);
  assert.deepEqual(cheminsRetires(avant, apres), ["b"]);
  assert.deepEqual(selectionAvecPhotos(null, []), { photos: [] });
  assert.deepEqual(cheminsRetires({}, {}), []);
});

// ─── Checklist et liste ──────────────────────────────────────────────────────
const opp = (selection) => ({ id: "o", statut: "en_preparation", strategie: "locatif", titre: "T", risques: ["Vacance"], selection });
const item = (o, cle) => evaluerChecklist({ donnees: { strategie: "locatif" }, opportunite: o, bien: {}, manuel: [], aujourdhui: "2026-12-01" }).items.find((i) => i.cle === cle);

test("9. checklist : photos et droits lus dans la sélection (plus de cases à cocher à la main)", () => {
  const ev = evaluerChecklist({ donnees: { strategie: "locatif" }, opportunite: opp({}), bien: {}, manuel: [{ cle: "photos_selectionnees", coche: true }, { cle: "droits_photos", coche: true }], aujourdhui: "2026-12-01" });
  assert.equal(ev.items.length, 11); // 11e point « au moins une photo réelle » (tâche P2 réseaux)
  for (const cle of ["photos_selectionnees", "droits_photos"]) {
    const i = ev.items.find((x) => x.cle === cle);
    assert.equal(i.mode, "auto"); assert.equal(i.ok, false, `${cle} : une case cochée ne remplace plus la sélection`);
  }
  assert.equal(item(opp({ photos: sel("a") }), "photos_selectionnees").ok, true);
  assert.equal(item(opp({ photos: sel("a") }), "droits_photos").ok, false);
  const complet = majPhoto(normaliser(sel("a", "b")).map((p) => p), "a", { droits_verifies: true, origine: "propre" });
  assert.equal(item(opp({ photos: majPhoto(complet, "b", { droits_verifies: true, origine: "agence" }) }), "droits_photos").ok, true);
  assert.equal(item(opp(undefined), "photos_selectionnees").ok, false, "sélection absente");
});

test("10. liste : la photo principale de la sélection passe avant celle du bien ; repli sur celle du bien", () => {
  const o = { id: "o1", reference: "OPP-1", strategie: "locatif", statut: "en_preparation", selection: { photos: sel("x/1.jpg", "x/2.jpg") } };
  const bien = { photo: "data:image/jpeg;base64,BIEN" };
  assert.equal(ligneOpportunite(o, { bien, urlsSelection: { "x/1.jpg": "https://signe.test/1" } }).photo, "https://signe.test/1");
  assert.equal(ligneOpportunite(o, { bien, urlsSelection: {} }).photo, bien.photo, "lien non signé : photo du bien");
  assert.equal(ligneOpportunite({ ...o, selection: {} }, { bien, urlsSelection: { "x/1.jpg": "u" } }).photo, bien.photo);
  assert.equal(ligneOpportunite({ ...o, selection: {} }, { bien: null }).photo, null);
  assert.equal(ligneOpportunite(o, { bien }).photoChemin, "x/1.jpg");
});

// ─── Migration sur PostgreSQL en mémoire ─────────────────────────────────────
const CINQ = ["chantier-documents", "invest-documents", "photos", "securite-confidentiel", "securite-preuves"];
const m25 = lire("supabase/migrations/20261125121322_securite_fiches_chantier.sql");
const POLICY_EXISTANTE = m25.match(/create policy profero_collaborateurs_seulement on storage\.objects[\s\S]*?;\n/)[0];

async function baseStorage({ avecPolicy = true } = {}) {
  const db = await nouvelleBase([]);
  await db.exec(`
    create schema storage;
    grant usage on schema storage to anon, authenticated, service_role;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text);
    alter table storage.objects enable row level security;
    grant all on storage.objects to anon, authenticated, service_role;
    insert into storage.buckets (id, name, public) values ${CINQ.map((b) => `('${b}', '${b}', ${b === "photos"})`).join(", ")};
    create policy test_permissive_invest_documents on storage.objects for all to authenticated using (bucket_id = 'invest-documents') with check (bucket_id = 'invest-documents');
  `);
  if (avecPolicy) await db.exec(POLICY_EXISTANTE);
  return db;
}
const base = async () => { const db = await baseStorage(); await db.exec(lire(MIGRATION)); return db; };
const policies = async (db) => (await db.query(`select policyname, permissive, cmd, roles::text roles, qual, with_check from pg_policies where schemaname = 'storage' and tablename = 'objects' order by policyname`)).rows;
const photo = (nom = "o/1.jpg") => `insert into storage.objects (bucket_id, name) values ('invest-opportunites', '${nom}')`;

test("11. le bucket est créé PRIVÉ, limité à 5 Mo et au JPEG", async () => {
  const db = await base();
  const r = (await db.query(`select id, name, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'invest-opportunites'`)).rows;
  assert.equal(r.length, 1); assert.equal(r[0].public, false); assert.equal(Number(r[0].file_size_limit), 5242880); assert.deepEqual(r[0].allowed_mime_types, ["image/jpeg"]);
  assert.equal((await db.query(`select count(*)::int n from storage.buckets where public`)).rows[0].n, 1, "seul « photos » reste public (inchangé)");
});

test("12. policies : restrictive couvrant les six buckets + quatre permissives limitées au bucket et à invest_peut_voir", async () => {
  const db = await base();
  const l = await policies(db);
  const restr = l.find((p) => p.policyname === "profero_collaborateurs_seulement");
  assert.equal(restr.permissive, "RESTRICTIVE"); assert.match(restr.qual, /est_collaborateur_actif/); assert.match(restr.with_check, /est_collaborateur_actif/);
  for (const b of [...CINQ, "invest-opportunites"]) { assert.ok(restr.qual.includes(b), `${b} couvert`); assert.ok(restr.with_check.includes(b)); }
  const miennes = l.filter((p) => p.policyname.startsWith("invest_opportunites_photos_"));
  assert.deepEqual(miennes.map((p) => p.cmd).sort(), ["DELETE", "INSERT", "SELECT", "UPDATE"]);
  for (const p of miennes) {
    assert.equal(p.permissive, "PERMISSIVE"); assert.equal(p.roles, "{authenticated}", `${p.policyname} : authenticated seulement, aucun anon`);
    const txt = `${p.qual || ""} ${p.with_check || ""}`;
    assert.match(txt, /bucket_id = 'invest-opportunites'/); assert.match(txt, /invest_peut_voir/); assert.match(txt, /opportunites/);
  }
  assert.equal(l.filter((p) => p.roles.includes("anon") && /invest-opportunites/.test(`${p.qual}${p.with_check}`)).length, 0, "aucune lecture anonyme");
  assert.equal(l.length, 6, "restrictive + test + 4 nouvelles : rien d'autre");
});

test("13. un collaborateur autorisé écrit, lit, modifie et supprime dans le bucket", async () => {
  const db = await base();
  for (const jeton of [J.commercial, J.admin]) {
    const ins = await sous(db, "authenticated", jeton, `${photo(`o/${jeton.email}.jpg`)} returning id`);
    assert.equal(ins.erreur, null, ins.erreur?.message);
    assert.equal((await sous(db, "authenticated", jeton, `select id from storage.objects where bucket_id = 'invest-opportunites' and name = 'o/${jeton.email}.jpg'`)).rows.length, 1);
    assert.equal((await sous(db, "authenticated", jeton, `update storage.objects set name = name || '.bak' where bucket_id = 'invest-opportunites' and name = 'o/${jeton.email}.jpg' returning id`)).rows.length, 1);
    assert.equal((await sous(db, "authenticated", jeton, `delete from storage.objects where bucket_id = 'invest-opportunites' and name = 'o/${jeton.email}.jpg.bak' returning id`)).rows.length, 1);
  }
});

test("14. compte client du portail, jeton falsifié, compte inconnu, sans droit « opportunités » et anonyme : aucun accès", async () => {
  const db = await base();
  await db.query(photo("o/secret.jpg"));
  for (const [nom, jeton] of [["client", J.client], ["jeton falsifié", J.commercialFalsifie], ["libre", J.libre], ["ouvrier (sans droit opportunités)", J.ouvrier]]) {
    assert.equal((await sous(db, "authenticated", jeton, `select id from storage.objects where bucket_id = 'invest-opportunites'`)).rows.length, 0, `${nom} : lecture`);
    assert.ok((await sous(db, "authenticated", jeton, photo("o/pirate.jpg"))).erreur, `${nom} : écriture refusée`);
    assert.equal((await sous(db, "authenticated", jeton, `update storage.objects set name = 'o/x' where bucket_id = 'invest-opportunites' returning id`)).rows.length, 0, `${nom} : modification`);
    assert.equal((await sous(db, "authenticated", jeton, `delete from storage.objects where bucket_id = 'invest-opportunites' returning id`)).rows.length, 0, `${nom} : suppression`);
  }
  assert.equal((await sous(db, "anon", { role: "anon" }, `select id from storage.objects where bucket_id = 'invest-opportunites'`)).rows.length, 0, "anonyme : lecture");
  assert.ok((await sous(db, "anon", { role: "anon" }, photo("o/anon.jpg"))).erreur, "anonyme : écriture");
  assert.equal((await db.query(`select count(*)::int n from storage.objects where bucket_id = 'invest-opportunites'`)).rows[0].n, 1, "rien n'a été ajouté ni retiré");
});

test("15. un compte client reste bloqué sur les cinq buckets existants (policy restrictive conservée)", async () => {
  const db = await base();
  await db.query(`insert into storage.objects (bucket_id, name) values ('invest-documents', 'biens/x/f.pdf')`);
  assert.equal((await sous(db, "authenticated", J.commercial, `select id from storage.objects where bucket_id = 'invest-documents'`)).rows.length, 1);
  assert.equal((await sous(db, "authenticated", J.client, `select id from storage.objects where bucket_id = 'invest-documents'`)).rows.length, 0);
  assert.equal((await sous(db, "authenticated", J.commercialFalsifie, `select id from storage.objects where bucket_id = 'invest-documents'`)).rows.length, 0);
});

test("16. migration rejouable ; garde-fou : policy absente ou incomplète → arrêt sans rien modifier", async () => {
  const db = await base();
  await db.exec(lire(MIGRATION));
  assert.equal((await policies(db)).length, 6);
  assert.equal((await db.query(`select count(*)::int n from storage.buckets where id = 'invest-opportunites'`)).rows[0].n, 1);
  const sans = await baseStorage({ avecPolicy: false });
  await assert.rejects(sans.exec(lire(MIGRATION)), /absente/);
  assert.equal((await sans.query(`select count(*)::int n from storage.buckets where id = 'invest-opportunites'`)).rows[0].n, 0, "aucun bucket créé");
  const incomplete = await baseStorage({ avecPolicy: false });
  await incomplete.exec(`create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
    using (bucket_id not in ('chantier-documents', 'photos') or (select public.est_collaborateur_actif()))`);
  await assert.rejects(incomplete.exec(lire(MIGRATION)), /cinq buckets/);
  assert.equal((await incomplete.query(`select count(*)::int n from storage.buckets where id = 'invest-opportunites'`)).rows[0].n, 0);
  assert.equal((await policies(incomplete)).filter((p) => p.policyname.startsWith("invest_opportunites_photos_")).length, 0);
});

test("17. texte du SQL : bucket privé, aucun anon, aucun SECURITY DEFINER, aucune suppression de donnée", () => {
  const sql = lire(MIGRATION).split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.match(sql, /'invest-opportunites', 'invest-opportunites', false/);
  assert.doesNotMatch(sql, /\banon\b/i); assert.doesNotMatch(sql, /security definer/i); assert.doesNotMatch(sql, /public\s*=\s*true/i);
  assert.doesNotMatch(sql, /delete\s+from|\btruncate\b|drop table|drop function/i);
  assert.match(sql, /as restrictive for all to authenticated/);
  assert.equal((sql.match(/create policy invest_opportunites_photos_/g) || []).length, 4);
});

test("18. retour arrière : policies retirées, restrictive d'avant remise, bucket supprimé seulement s'il est vide", async () => {
  const db = await base();
  await db.exec(lire(ROLLBACK));
  const l = await policies(db);
  assert.equal(l.filter((p) => p.policyname.startsWith("invest_opportunites_photos_")).length, 0);
  const restr = l.find((p) => p.policyname === "profero_collaborateurs_seulement");
  assert.equal(restr.permissive, "RESTRICTIVE"); assert.ok(!restr.qual.includes("invest-opportunites"));
  for (const b of CINQ) assert.ok(restr.qual.includes(b));
  assert.equal((await db.query(`select count(*)::int n from storage.buckets where id = 'invest-opportunites'`)).rows[0].n, 0, "bucket vide supprimé");
  const plein = await base();
  await plein.query(photo());
  await plein.exec(lire(ROLLBACK));
  assert.equal((await plein.query(`select count(*)::int n from storage.buckets where id = 'invest-opportunites'`)).rows[0].n, 1, "bucket non vide conservé : aucune photo effacée");
  assert.equal((await plein.query(`select count(*)::int n from storage.objects`)).rows[0].n, 1);
});

lancer();
