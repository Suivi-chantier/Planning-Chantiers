#!/usr/bin/env node
// Pôle Énergie, tâche 2.1 — 4 photos et champs obligatoires avant la signature
// de la fiche de mise en service clim. docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-photos-mes.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// aucun nom de chantier, de client ni d'ouvrier réel, aucun fichier réel) :
//   1. module pur : tirage au vide (valeur et durée), pression azote, kg
//      chargés (0 accepté s'il est saisi) et 4 photos exigés avant signature ;
//      références de photos propres ; chemin sous le dossier de la fiche ;
//      photos dans le contenu figé et l'empreinte ; « Refaire » remet les
//      photos à faire ;
//   2. PDF : section « Photos » (vignette, « vignette indisponible », « photo
//      non jointe », fiche v1 « photos non exigées ») ;
//   3. migration, lecture du fichier : colonne, fonction ordinaire et
//      déclencheur créés, rien d'autre ; aucune policy, aucun grant, aucun
//      bucket, aucune règle Storage, aucune fonction SECURITY DEFINER ;
//   4. base embarquée (PGlite) : tâches 4 et 5 puis 2.1 ; signature refusée
//      sans les 4 photos, avec des photos différentes du contenu figé ou
//      rangées hors de la fiche ; acceptée avec les 4 ; photos d'une fiche
//      signée non modifiables ; droits et règles inchangés ; retour arrière ;
//   5. branchement : écran, stockage par le bucket existant (aucune
//      suppression), colonnes lues, journal, vérifications.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  ficheVide, uniteVide, versLigne, depuisLigne, champsManquants, etatSignature, contenuSigne, ficheRefaite,
  PHOTOS_MISE_EN_SERVICE, FORMAT_CONTENU_SIGNE, photosNormalisees, photosManquantes, cheminPhotoMiseEnService, photosHorsFiche,
} from "../src/Renovation/miseEnServiceClim.mjs";
import { modelePdfMiseEnService, htmlMiseEnServicePdf, SECTIONS_PDF_MES, PHOTOS_NON_EXIGEES } from "../src/Renovation/miseEnServiceClimPdf.mjs";
import { serialisationCanonique } from "../src/Renovation/securiteVersion.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const sha256 = (t) => createHash("sha256").update(t, "utf8").digest("hex");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── Données FICTIVES ───────────────────────────────────────────────────────
const ID_FICTIF = "22222222-2222-4222-8222-222222222222";
const EMPLACEMENTS = ["unite_exterieure", "unites_interieures", "tirage_vide", "plaque_etiquette"];
const PNG_FICTIF = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const JPEG_FICTIF = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
const photoFictive = (emplacement, id = ID_FICTIF, n = 1) => ({
  emplacement, path: `mises-en-service-clim/${id}/${emplacement}-${n}.jpg`, nom: `photo-fictive-${emplacement}.jpg`,
  type: "image/jpeg", taille: 1000, prise_le: "2026-12-17T09:30:00.000Z", deposee_le: "2026-12-17T09:31:00.000Z",
});
function ficheFictiveComplete(id = ID_FICTIF) {
  const f = ficheVide({ attestationCapacite: "CAPACITE-FICTIVE-001" });
  f.date_intervention = "2026-12-17";
  f.unites = [
    { ...uniteVide("exterieure"), marque: "MARQUE-FICTIVE", modele: "EXT-1", numero_serie: "SN-EXT-FICTIF" },
    { ...uniteVide("interieure"), marque: "MARQUE-FICTIVE", modele: "INT-1", numero_serie: "SN-INT-FICTIF", piece: "Séjour fictif" },
  ];
  f.fluide = { type: "R32", precision: "", charge_usine_kg: "1,2", complement_kg: "0" };
  f.etancheite = { methode: "azote", pression_bar: "40", duree_min: "30", resultat: "ok" };
  f.tirage_vide = { valeur: "2", unite: "mbar", duree_min: "20" };
  f.mesures = { froid: { soufflage_c: "12", reprise_c: "24" }, chaud: { soufflage_c: "", reprise_c: "" }, observations: "RAS (fictif)" };
  f.technicien = { nom: "OUVRIER FICTIF", attestation_aptitude: "APT-FICTIF-9", attestation_capacite_entreprise: "CAPACITE-FICTIVE-001" };
  f.photos = EMPLACEMENTS.map((e) => photoFictive(e, id));
  return f;
}
const ligneFictive = (fiche, extra = {}) => ({ id: ID_FICTIF, chantier_id: "CH-CLIM-FICTIF", statut: "brouillon", updated_at: "2026-12-17T10:00:00Z", ...versLigne(fiche), ...extra });
const CHANTIER_FICTIF = { id: "CH-CLIM-FICTIF", nom: "Chantier clim fictif" };
function ligneSigneeFictive(fiche) {
  const ligne = ligneFictive(fiche);
  const contenu = contenuSigne({ ligne, chantier: CHANTIER_FICTIF, client: "CLIENT FICTIF", adresse: "1 rue fictive" });
  return { ...ligne, statut: "signee", contenu_signe: contenu, empreinte: sha256(serialisationCanonique(contenu)),
    signature_client: { nom: "CLIENT FICTIF", image: PNG_FICTIF }, signature_technicien: null, signee_le: "2026-12-17T14:05:00Z" };
}

// ─── 1. Module pur ──────────────────────────────────────────────────────────
await test("1. les 4 photos proposées : extérieure, intérieure(s), manomètre / vacuomètre, plaque ou étiquette", () => {
  assert.deepEqual(PHOTOS_MISE_EN_SERVICE.map((p) => p.id), EMPLACEMENTS);
  assert.match(PHOTOS_MISE_EN_SERVICE[2].label, /vacuomètre/);
  assert.match(PHOTOS_MISE_EN_SERVICE[3].label, /étiquette fluide/);
  assert.equal(FORMAT_CONTENU_SIGNE, "mise-en-service-clim-v2");
});
await test("1. contrôle bloquant du plan : tirage au vide (valeur, durée), pression azote, kg chargés, 4 photos", () => {
  const complete = ficheFictiveComplete();
  assert.deepEqual(champsManquants(complete), []);
  const cas = [
    [(f) => { f.tirage_vide.valeur = ""; }, "vide atteint (mbar)"],
    [(f) => { f.tirage_vide.duree_min = ""; }, "durée du tirage au vide (min)"],
    [(f) => { f.etancheite.pression_bar = ""; }, "pression de l'essai d'étanchéité (bar)"],
    [(f) => { f.fluide.complement_kg = ""; }, "complément de charge (kg, « 0 » s'il n'y en a pas)"],
  ];
  for (const [modif, attendu] of cas) {
    const f = ficheFictiveComplete(); modif(f);
    assert.deepEqual(champsManquants(f), [attendu]);
  }
  const zero = ficheFictiveComplete(); zero.fluide.complement_kg = "0";
  assert.deepEqual(champsManquants(zero), [], "0 kg saisi explicitement : accepté");
  const sansPhotos = ficheFictiveComplete(); sansPhotos.photos = [];
  assert.deepEqual(champsManquants(sansPhotos), PHOTOS_MISE_EN_SERVICE.map((p) => `photo « ${p.label} »`));
  const trois = ficheFictiveComplete(); trois.photos = trois.photos.slice(0, 3);
  assert.deepEqual(champsManquants(trois), ["photo « Plaque signalétique ou étiquette fluide posée »"]);
  const e = etatSignature({ ligne: ligneFictive(trois), fiche: trois });
  assert.equal(e.possible, false, "signature impossible sans la 4e photo");
});
await test("1. références de photos : emplacements connus, une par emplacement (la dernière), sans chemin vide", () => {
  const brut = [
    photoFictive("tirage_vide"), { emplacement: "inconnu", path: "x" }, { emplacement: "unite_exterieure", path: "" },
    photoFictive("unite_exterieure", ID_FICTIF, 1), photoFictive("unite_exterieure", ID_FICTIF, 2), null,
  ];
  const n = photosNormalisees(brut);
  assert.deepEqual(n.map((p) => p.emplacement), ["unite_exterieure", "tirage_vide"], "ordre des emplacements");
  assert.match(n[0].path, /unite_exterieure-2\.jpg$/, "la dernière déposée l'emporte");
  assert.equal(photosNormalisees({ pas: "une liste" }).length, 0);
  assert.equal(photosManquantes(brut).length, 2);
  assert.equal(photosNormalisees([{ ...photoFictive("tirage_vide"), prise_le: "pas une date" }])[0].prise_le, null, "date illisible → inconnue, pas inventée");
  const ligne = versLigne(ficheFictiveComplete());
  assert.deepEqual(versLigne(depuisLigne(ligne)), ligne, "aller-retour stable, photos comprises");
});
await test("1. chemin d'une photo : sous le dossier de la fiche, nouveau à chaque dépôt ; fiche non enregistrée refusée", () => {
  assert.equal(cheminPhotoMiseEnService({ ficheId: ID_FICTIF, emplacement: "tirage_vide", horodatage: "1766000000000", type: "image/jpeg" }),
    `mises-en-service-clim/${ID_FICTIF}/tirage_vide-1766000000000.jpg`);
  assert.match(cheminPhotoMiseEnService({ ficheId: ID_FICTIF, emplacement: "tirage_vide", horodatage: "1", type: "image/png" }), /\.png$/);
  assert.throws(() => cheminPhotoMiseEnService({ ficheId: null, emplacement: "tirage_vide", horodatage: "1" }), /Enregistrez d'abord/);
  assert.throws(() => cheminPhotoMiseEnService({ ficheId: ID_FICTIF, emplacement: "autre", horodatage: "1" }), /inconnu/);
});
await test("1. photo rangée sous une autre fiche : signature impossible (à déposer à nouveau)", () => {
  const f = ficheFictiveComplete();
  f.photos[1] = photoFictive("unites_interieures", "33333333-3333-4333-8333-333333333333");
  assert.deepEqual(photosHorsFiche(f.photos, ID_FICTIF), ["Unité(s) intérieure(s) installée(s)"]);
  const e = etatSignature({ ligne: ligneFictive(f), fiche: f });
  assert.equal(e.possible, false);
  assert.ok(e.raisons.some((r) => r.startsWith("photo rangée hors de cette fiche")));
  const ok = ficheFictiveComplete();
  assert.deepEqual(etatSignature({ ligne: ligneFictive(ok), fiche: ok }), { possible: true, raisons: [], manquants: [] });
});
await test("1. photo déposée mais pas enregistrée : signature impossible (modifications non enregistrées)", () => {
  const enBase = ficheFictiveComplete(); enBase.photos = enBase.photos.slice(0, 3);
  const ecran = ficheFictiveComplete();
  const e = etatSignature({ ligne: ligneFictive(enBase), fiche: ecran });
  assert.equal(e.possible, false);
  assert.match(e.raisons[0], /modifications non enregistrées/);
});
await test("1. contenu figé : photos reprises telles quelles de la ligne, dans l'empreinte", () => {
  const ligne = ligneFictive(ficheFictiveComplete());
  const c = contenuSigne({ ligne, chantier: CHANTIER_FICTIF });
  assert.deepEqual(c.photos, ligne.photos);
  const autre = { ...ligne, photos: ligne.photos.map((p, i) => (i === 0 ? { ...p, path: p.path.replace("-1.jpg", "-2.jpg") } : p)) };
  assert.notEqual(sha256(serialisationCanonique(contenuSigne({ ligne: autre, chantier: CHANTIER_FICTIF }))), sha256(serialisationCanonique(c)),
    "changer une photo change l'empreinte");
});
await test("1. « Refaire » : les 4 photos sont à refaire", () => {
  const n = ficheRefaite(ligneSigneeFictive(ficheFictiveComplete()));
  assert.deepEqual(n.photos, []);
});

// ─── 2. PDF ─────────────────────────────────────────────────────────────────
await test("2. PDF : section « Photos » avec vignette, date du fichier et de dépôt", () => {
  const s = ligneSigneeFictive(ficheFictiveComplete());
  assert.ok(SECTIONS_PDF_MES.includes("photos"));
  const vignettes = { [s.photos[0].path]: JPEG_FICTIF, [s.photos[1].path]: "https://exemple.invalid/x.jpg" };
  const m = modelePdfMiseEnService({ ligne: s, vignettes });
  assert.equal(m.ok, true);
  const html = htmlMiseEnServicePdf(m.modele);
  for (const p of PHOTOS_MISE_EN_SERVICE) assert.ok(html.includes(p.label.replace(/'/g, "&#39;")) || html.includes(p.label), `photo nommée : ${p.label}`);
  assert.equal((html.match(/class="vignette-photo"/g) || []).length, 1, "une seule vignette lisible (l'URL externe est refusée)");
  assert.equal((html.match(/vignette indisponible/g) || []).length, 3);
  assert.match(html, /Prise le 17\/12\/2026 à 10:30 \(date du fichier\) — déposée le 17\/12\/2026 à 10:31/);
  assert.doesNotMatch(html, /undefined|>null<|NaN/);
  assert.equal(modelePdfMiseEnService({ ligne: s }).ok, true, "sans vignettes : le PDF se fait quand même");
});
await test("2. PDF : photo absente du contenu figé → « photo non jointe » ; fiche v1 → « photos non exigées »", () => {
  const s = ligneSigneeFictive(ficheFictiveComplete());
  s.contenu_signe = { ...s.contenu_signe, photos: s.contenu_signe.photos.slice(0, 3) };
  assert.equal((htmlMiseEnServicePdf(modelePdfMiseEnService({ ligne: s }).modele).match(/data-photo-manquante/g) || []).length, 1);
  const v1 = ligneSigneeFictive(ficheFictiveComplete());
  const { photos, ...sansPhotos } = v1.contenu_signe;
  v1.contenu_signe = { ...sansPhotos, format: "mise-en-service-clim-v1" };
  const html = htmlMiseEnServicePdf(modelePdfMiseEnService({ ligne: v1 }).modele);
  assert.ok(html.includes(PHOTOS_NON_EXIGEES.replace(/'/g, "&#39;")) || html.includes(PHOTOS_NON_EXIGEES));
  assert.equal(modelePdfMiseEnService({ ligne: { ...v1, contenu_signe: { ...v1.contenu_signe, format: "mise-en-service-clim-v9" } } }).ok, false);
});

// ─── 3. Migration : lecture du fichier ──────────────────────────────────────
const dirMig = join(racine, "supabase/migrations");
const trouver = (re) => readdirSync(dirMig).filter((f) => re.test(f));
const f4 = trouver(/^\d{14}_energie_mise_en_service_clim\.sql$/);
const f5 = trouver(/^\d{14}_energie_mise_en_service_signature\.sql$/);
const f21 = trouver(/^\d{14}_energie_mise_en_service_photos\.sql$/);
const MIGRATION4 = lire(`supabase/migrations/${f4[0]}`);
const MIGRATION5 = lire(`supabase/migrations/${f5[0]}`);
const MIGRATION21 = f21.length === 1 ? lire(`supabase/migrations/${f21[0]}`) : "";
const ROLLBACK21 = lire("sql/202612_energie_mise_en_service_photos_rollback.sql");
const sql21 = sansCommentairesSql(MIGRATION21).toLowerCase().replace(/\s+/g, " ");
await test("3. une seule migration <horodatage>_energie_mise_en_service_photos.sql, après la signature", () => {
  assert.equal(f21.length, 1);
  assert.ok(f21[0] > f5[0]);
});
await test("3. purement additive : colonne, fonction ordinaire, déclencheur ; aucune règle d'accès, aucun bucket", () => {
  const alters = [...sql21.matchAll(/alter table ([\w.]+) (\w+ \w+)/g)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(alters, ["public.chantier_mises_en_service_clim add column"]);
  assert.deepEqual([...sql21.matchAll(/create (?:or replace )?function ([\w.]+)\(/g)].map((m) => m[1]), ["public.mise_en_service_clim_photos_signature"]);
  assert.deepEqual([...sql21.matchAll(/create trigger (\w+)/g)].map((m) => m[1]), ["chantier_mises_en_service_clim_photos_signature"]);
  assert.match(sql21, /returns trigger language plpgsql set search_path = '' as/);
  for (const interdit of [/create policy/, /alter policy/, /drop /, /\bgrant\b/, /\brevoke\b/, /security definer/, /storage\./, /bucket/, /or replace/,
    /\bupdate public\./, /\bdelete from\b/, /\binsert into\b/, /create table/, /\brename\b/, /drop constraint/, /disable row level security/]) {
    assert.doesNotMatch(sql21, interdit, `interdit : ${interdit}`);
  }
});

// ─── 4. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch {
  console.error("ÉCHEC PGlite introuvable : npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8");
  process.exitCode = 1;
}

const SOCLE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  grant usage on schema auth, public to anon, authenticated, service_role;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  -- Simplifications de test : la production lit public.utilisateurs ; ici le jeton fictif dit qui est qui.
  create function public.est_collaborateur_actif() returns boolean language sql stable as $$
    select coalesce((auth.jwt() ->> 'collaborateur')::boolean, false) $$;
  create function public.est_ouvrier() returns boolean language sql stable as $$
    select coalesce(auth.jwt() ->> 'role_metier', '') = 'ouvrier' $$;
  create function public.set_updated_at() returns trigger language plpgsql as $$
    begin new.updated_at = clock_timestamp(); return new; end; $$;
  grant execute on function public.est_collaborateur_actif(), public.est_ouvrier() to authenticated;
  create table public.chantiers (id text primary key, nom text, est_clim boolean not null default false);
  alter table public.chantiers enable row level security;
  create policy lecture on public.chantiers for select to authenticated using (true);
  grant select on public.chantiers to authenticated;
  insert into public.chantiers values ('CH-CLIM-FICTIF', 'Chantier clim fictif', true);
`;

if (PGlite) {
  const db = new PGlite();
  await db.exec(SOCLE);
  await db.exec(MIGRATION4);
  await db.exec(MIGRATION5);
  const acces = async () => JSON.stringify((await db.query(`
    select 'policy' k, tablename || '.' || policyname n, permissive || cmd || roles::text || coalesce(qual,'') || coalesce(with_check,'') d from pg_policies
    union all select 'acl', c.relname, coalesce(c.relacl::text, '') from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
    union all select 'rls', c.relname, c.relrowsecurity::text || c.relforcerowsecurity::text from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
    union all select 'definer', p.proname, p.prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','auth')
    union all select 'trg', tgname, pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
    union all select 'con', conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
    order by 1, 2`)).rows.filter((r) => !/photos/.test(r.n)));
  const accesAvant = await acces();
  await db.exec(MIGRATION21);

  const JETONS = {
    bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "admin" },
    ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
  };
  const en = (qui, q, params = []) => db.transaction(async (tx) => {
    if (qui === "postgres") return tx.query(q, params);
    await tx.exec(`set local role ${qui === "anon" ? "anon" : "authenticated"};`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(JETONS[qui] || {})]);
    return tx.query(q, params);
  });
  const refuse = async (qui, q, params = [], motif = null) => {
    try { await en(qui, q, params); } catch (e) {
      if (motif) assert.match(e.message, motif);
      return e.message;
    }
    throw new Error(`aurait dû être refusé pour ${qui} : ${q}`);
  };
  const COLS = `id, chantier_id, statut, date_intervention::text date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, photos, updated_at, refait_depuis`;
  // Crée la fiche, puis enregistre ses photos (rangées sous son identifiant), comme l'écran.
  const creer = async (nbPhotos = 4, { idPhotos = null } = {}) => {
    const c = versLigne(ficheFictiveComplete());
    const id = (await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien)
      values ('CH-CLIM-FICTIF', $1, $2, $3, $4, $5, $6, $7) returning id`,
    [c.date_intervention, JSON.stringify(c.unites), JSON.stringify(c.fluide), JSON.stringify(c.etancheite), JSON.stringify(c.tirage_vide),
      JSON.stringify(c.mesures), JSON.stringify(c.technicien)])).rows[0].id;
    const photos = EMPLACEMENTS.slice(0, nbPhotos).map((e) => photoFictive(e, idPhotos || id));
    await en("bureau", `update public.chantier_mises_en_service_clim set photos = $2 where id = $1`, [id, JSON.stringify(photos)]);
    return id;
  };
  const relire = async (id) => (await en("bureau", `select ${COLS} from public.chantier_mises_en_service_clim where id = $1`, [id])).rows[0];
  // Même écriture que signerMiseEnService (miseEnServiceClimDonnees.js).
  const signer = (ligne, contenu = null) => {
    const c = contenu || contenuSigne({ ligne, chantier: CHANTIER_FICTIF, client: "CLIENT FICTIF", adresse: "1 rue fictive" });
    return en("bureau", `update public.chantier_mises_en_service_clim set statut = 'signee', contenu_signe = $2, empreinte = $3, signature_client = $4, signee_par = 'BUREAU FICTIF'
      where id = $1 and statut = 'brouillon' returning statut, empreinte`,
    [ligne.id, JSON.stringify(c), sha256(serialisationCanonique(c)), JSON.stringify({ nom: "CLIENT FICTIF", image: PNG_FICTIF })]);
  };

  await test("4. table vide, colonne photos '[]' par défaut ; droits, règles, déclencheurs et contraintes existants inchangés", async () => {
    assert.equal((await db.query(`select count(*)::int n from public.chantier_mises_en_service_clim`)).rows[0].n, 0);
    assert.equal(await acces(), accesAvant);
    assert.deepEqual((await db.query(`select prosecdef from pg_proc where proname = 'mise_en_service_clim_photos_signature'`)).rows, [{ prosecdef: false }],
      "fonction ordinaire, pas SECURITY DEFINER");
    const id = (await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id) values ('CH-CLIM-FICTIF') returning photos`)).rows[0];
    assert.deepEqual(id.photos, []);
    await refuse("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, photos) values ('CH-CLIM-FICTIF', '{}')`, [], /photos_forme/);
  });
  await test("4. signature refusée par la base sans les 4 photos (même si l'écran était contourné)", async () => {
    const id = await creer(3);
    await assert.rejects(signer(await relire(id)), /photo obligatoire manquante \(plaque_etiquette\)/);
    assert.equal((await relire(id)).statut, "brouillon");
  });
  await test("4. signature refusée : photos du contenu figé différentes de la ligne, ou rangées sous une autre fiche", async () => {
    const id = await creer(4);
    const ligne = await relire(id);
    const faux = contenuSigne({ ligne: { ...ligne, photos: ligne.photos.slice(0, 3) }, chantier: CHANTIER_FICTIF });
    await assert.rejects(signer(ligne, faux), /photos du contenu signé ne correspondent pas/);
    const id2 = await creer(4, { idPhotos: ID_FICTIF });
    await assert.rejects(signer(await relire(id2)), /photo obligatoire manquante/);
  });
  let idSignee = null;
  await test("4. signature acceptée avec les 4 photos (données fictives) ; empreinte = contenu relu, photos comprises", async () => {
    idSignee = await creer(4);
    const r = (await signer(await relire(idSignee))).rows;
    assert.equal(r[0].statut, "signee");
    const lu = (await en("bureau", `select contenu_signe, empreinte, photos from public.chantier_mises_en_service_clim where id = $1`, [idSignee])).rows[0];
    assert.deepEqual(lu.contenu_signe.photos, lu.photos);
    assert.equal(lu.contenu_signe.photos.length, 4);
    assert.equal(sha256(serialisationCanonique(lu.contenu_signe)), lu.empreinte);
  });
  await test("4. fiche signée : photos non modifiables, même par postgres (verrou existant)", async () => {
    await refuse("bureau", `update public.chantier_mises_en_service_clim set photos = '[]'::jsonb where id = $1`, [idSignee], /ne peut plus être modifiée/);
    await refuse("postgres", `update public.chantier_mises_en_service_clim set photos = '[]'::jsonb where id = $1`, [idSignee], /ne peut plus être modifiée/);
  });
  await test("4. ouvrier et anonyme : aucune fiche (règle inchangée)", async () => {
    assert.equal((await en("ouvrier", `select id from public.chantier_mises_en_service_clim`)).rows.length, 0);
    await refuse("anon", `select id from public.chantier_mises_en_service_clim`);
  });
  await test("4. retour arrière refusé tant qu'une fiche signée porte des photos", async () => {
    await assert.rejects(db.transaction(async (tx) => { await tx.exec(ROLLBACK21); }), /Retour arrière refusé/);
  });
  await test("4. retour arrière sur une base sans fiche signée : retour à l'état d'avant", async () => {
    const db2 = new PGlite();
    await db2.exec(SOCLE); await db2.exec(MIGRATION4); await db2.exec(MIGRATION5);
    const etat = async () => JSON.stringify((await db2.query(`
      select 'col' k, column_name n from information_schema.columns where table_name = 'chantier_mises_en_service_clim'
      union all select 'con', conname || pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.chantier_mises_en_service_clim'::regclass
      union all select 'trg', tgname from pg_trigger where tgrelid = 'public.chantier_mises_en_service_clim'::regclass and not tgisinternal
      union all select 'fn', proname from pg_proc where proname like 'mise_en_service%' order by 1, 2`)).rows);
    const avant = await etat();
    await db2.exec(MIGRATION21);
    assert.notEqual(await etat(), avant);
    await db2.exec(ROLLBACK21);
    assert.equal(await etat(), avant);
    await db2.close();
  });
  await db.close();
}

// ─── 5. Branchement ─────────────────────────────────────────────────────────
await test("5. écran : section des 4 photos dans la fiche, dépôt seulement sur une fiche enregistrée, aucun accès direct au stockage", () => {
  const bloc = sansCommentairesJs(lire("src/Renovation/BlocMiseEnServiceClim.jsx"));
  assert.match(bloc, /import PhotosMiseEnServiceClim from "\.\/PhotosMiseEnServiceClim\.jsx";/);
  assert.match(bloc, /<PhotosMiseEnServiceClim ficheId=\{edition\.id\} photos=\{f\.photos\} onChange=\{\(liste\) => maj\(\["photos"\], liste\)\} ro=\{ro\}/);
  const comp = sansCommentairesJs(lire("src/Renovation/PhotosMiseEnServiceClim.jsx"));
  assert.match(comp, /PHOTOS_MISE_EN_SERVICE\.map/);
  assert.match(comp, /!ro && ficheId &&/, "pas de dépôt sur une fiche signée, en lecture seule ou non enregistrée");
  assert.match(comp, /capture="environment"/, "appareil photo du téléphone");
  assert.match(comp, /enregistrez le brouillon/);
  assert.doesNotMatch(comp, /supabase|storage\.from/);
});
await test("5. stockage : bucket existant securite-preuves par les fonctions en place, aucune suppression ; colonne photos lue", () => {
  const photos = sansCommentairesJs(lire("src/Renovation/miseEnServiceClimPhotos.js"));
  assert.match(photos, /import \{ deposerPreuveSecurite, urlPreuveSecurite, lirePreuveSecurite, derniereErreurDocument \} from "\.\/storageChantier\.js";/);
  assert.doesNotMatch(photos, /supabase|storage\.from|\.remove\(|upsert/);
  assert.match(lire("src/Renovation/storageChantier.js"), /export const BUCKET_PREUVES_SECURITE = "securite-preuves";/);
  assert.match(lire("src/Renovation/miseEnServiceClimDonnees.js"), /const COLS = "[^"]*\bphotos\b[^"]*";/);
  const rendu = sansCommentairesJs(lire("src/Renovation/miseEnServiceClimPdfRendu.js"));
  assert.match(rendu, /vignettesPhotosMiseEnService\(ligne\?\.contenu_signe\?\.photos\)/, "vignettes du contenu figé");
  assert.doesNotMatch(lire("src/access.js"), /photo[s]?[_-]?mise|mises-en-service-clim/i);
});
await test("5. journal des mises à jour ; branchement dans les vérifications", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Profero Énergie : 4 photos obligatoires avant la signature de la fiche de mise en service"/);
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-energie-photos-mes\.mjs/);
});

if (process.exitCode) console.error(`verif-energie-photos-mes : ÉCHEC`);
else console.log(`verif-energie-photos-mes : OK (${nb} contrôles, données fictives)`);
