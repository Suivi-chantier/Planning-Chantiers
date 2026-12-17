#!/usr/bin/env node
// Pôle Énergie, tâche 1.2 — les unités d'une fiche de mise en service signée
// entrent dans le parc d'équipements. docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-parc-alimentation.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests ; aucun nom de chantier, de client ni d'ouvrier réel) :
//   1. module pur parcEquipements.mjs : unité intérieure d'une fiche « non
//      calculable — charge portée par l'unité extérieure » ; plusieurs unités
//      extérieures d'une fiche sans charge « charge du circuit à répartir » ;
//      unité saisie à la main : message inchangé ;
//   2. migration, lecture du fichier : une fonction de déclencheur ordinaire
//      et un déclencheur, rien d'autre (ni table, ni policy, ni grant, ni
//      SECURITY DEFINER) ; retour arrière ;
//   3. base embarquée (PGlite) : tâches précédentes puis cette migration ;
//      signer crée les équipements (contenu figé, charge sur l'unité
//      extérieure) ; pas de doublon ; plusieurs unités extérieures ; fluide
//      « autre » ; fiche refaite → anciens équipements retirés ; un brouillon
//      n'alimente rien ; ouvrier refusé ; droits et règles d'accès
//      inchangés ; retour arrière ;
//   4. branchement de la page et journal des mises à jour.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  teqCo2, contexteCharge, equipementsChargeARepartir, syntheseEquipement, filtrerEquipements, NON_CALCULABLE, CONTEXTES_CHARGE,
} from "../src/Energie/parcEquipements.mjs";
import { ficheVide, uniteVide, versLigne, contenuSigne, ficheRefaite } from "../src/Renovation/miseEnServiceClim.mjs";
import { serialisationCanonique } from "../src/Renovation/securiteVersion.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── 1. Module pur ──────────────────────────────────────────────────────────
const FICHE_A = "00000000-0000-0000-0000-00000000fa01";
const FICHE_B = "00000000-0000-0000-0000-00000000fb02";
await test("1. unité intérieure d'une fiche : « non calculable — charge portée par l'unité extérieure », contrôle suivi sur l'extérieure", () => {
  const int = { id: 1, client_nom: "Client fictif", type_unite: "interieure", fluide: "R32", charge_kg: null, mise_en_service_id: FICHE_A, date_mise_en_service: "2020-01-01" };
  const ext = { id: 2, client_nom: "Client fictif", type_unite: "exterieure", fluide: "R32", charge_kg: 10, mise_en_service_id: FICHE_A, date_mise_en_service: "2020-01-01" };
  assert.equal(contexteCharge(int, [int, ext]), CONTEXTES_CHARGE.PORTEE_PAR_EXTERIEURE);
  const s = syntheseEquipement(int, "2026-12-17", [int, ext]);
  assert.equal(s.co2.texte, `${NON_CALCULABLE} — charge portée par l'unité extérieure`);
  assert.equal(s.co2.tonnes, null);
  assert.notEqual(s.controle.etat, "du", "jamais « contrôle dû » sur l'intérieure");
  assert.match(s.controle.texte, /unité extérieure/);
  assert.equal(contexteCharge(ext, [int, ext]), null, "extérieure chargée : pas de message");
  assert.equal(syntheseEquipement(ext, "2026-12-17", [int, ext]).co2.texte, "6,75 t éq. CO₂");
  assert.deepEqual(filtrerEquipements([int, ext], { controleDu: true }, "2026-12-17").map((e) => e.id), [2], "seule l'extérieure porte le contrôle dû");
  assert.equal(teqCo2({ fluide: "R999", chargeKg: null, typeUnite: "interieure", contexteCharge: "portee_par_exterieure" }).texte,
    `${NON_CALCULABLE} — charge portée par l'unité extérieure (fluide « R999 » inconnu)`, "une autre absence reste dite");
});
await test("1. plusieurs unités extérieures sans charge sur une fiche : « charge du circuit à répartir »", () => {
  const l = [
    { id: 1, type_unite: "exterieure", fluide: "R32", charge_kg: null, mise_en_service_id: FICHE_B },
    { id: 2, type_unite: "exterieure", fluide: "R32", charge_kg: null, mise_en_service_id: FICHE_B },
    { id: 3, type_unite: "interieure", fluide: "R32", charge_kg: null, mise_en_service_id: FICHE_B },
    { id: 4, type_unite: "exterieure", fluide: "R32", charge_kg: null, mise_en_service_id: FICHE_A },
    { id: 5, type_unite: "exterieure", fluide: "R32", charge_kg: null, mise_en_service_id: null, client_nom: "Saisi à la main (fictif)" },
  ];
  assert.equal(contexteCharge(l[0], l), CONTEXTES_CHARGE.A_REPARTIR);
  assert.equal(syntheseEquipement(l[0], "2026-12-17", l).co2.texte, `${NON_CALCULABLE} — charge du circuit à répartir`);
  assert.deepEqual(equipementsChargeARepartir(l).map((e) => e.id), [1, 2]);
  assert.equal(contexteCharge(l[3], l), null, "une seule extérieure sur sa fiche : message habituel");
  assert.equal(syntheseEquipement(l[4], "2026-12-17", l).co2.texte, `${NON_CALCULABLE} (charge non renseignée)`, "saisie à la main : inchangé");
  const reparti = l.map((e) => (e.id <= 2 ? { ...e, charge_kg: 1 } : e));
  assert.deepEqual(equipementsChargeARepartir(reparti), [], "charge saisie sur chacune : plus d'alerte");
  assert.deepEqual(equipementsChargeARepartir(l.map((e) => ({ ...e, retire_le: "2026-12-01", retrait_motif: "fictif" }))), [], "retirés : pas d'alerte");
  assert.equal(syntheseEquipement(l[0], "2026-12-17").co2.texte, `${NON_CALCULABLE} (charge non renseignée)`, "sans liste : comportement de la tâche 1.1");
});

// ─── 2. Migration : lecture du fichier ──────────────────────────────────────
const dirMig = join(racine, "supabase/migrations");
const trouve = (re) => readdirSync(dirMig).filter((f) => re.test(f));
const fMes = trouve(/^\d{14}_energie_mise_en_service_clim\.sql$/);
const fSig = trouve(/^\d{14}_energie_mise_en_service_signature\.sql$/);
const fParc = trouve(/^\d{14}_energie_parc_equipements\.sql$/);
const fAli = trouve(/^\d{14}_energie_parc_alimentation\.sql$/);
const charger = (f) => (f.length === 1 ? lire(`supabase/migrations/${f[0]}`) : "");
const MIGRATION = charger(fAli);
const ROLLBACK = lire("sql/202612_energie_parc_alimentation_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
await test("2. une seule migration <horodatage>_energie_parc_alimentation.sql, après celle du parc", () => {
  assert.equal(fAli.length, 1);
  assert.equal(fParc.length, 1);
  assert.ok(fAli[0] > fParc[0]);
});
await test("2. une fonction de déclencheur ordinaire et un déclencheur, rien d'autre", () => {
  for (const interdit of [/create policy/, /alter policy/, /drop policy/, /\bgrant\b/, /\brevoke\b/, /security definer/, /storage\./, /bucket/,
    /create table/, /alter table/, /drop /, /\btruncate\b/, /\bdelete\b/, /\brename\b/, /disable row level security/, /create or replace/, /set role/, /set_config/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  assert.deepEqual([...sql.matchAll(/create function ([\w.]+)\(/g)].map((m) => m[1]), ["public.energie_parc_depuis_mise_en_service"]);
  assert.match(sql, /returns trigger language plpgsql set search_path = '' as/);
  assert.deepEqual([...sql.matchAll(/create trigger (\w+)/g)].map((m) => m[1]), ["chantier_mises_en_service_clim_vers_parc"]);
  assert.match(sql, /after update of statut on public\.chantier_mises_en_service_clim for each row when \(old\.statut = 'brouillon' and new\.statut = 'signee'\)/);
  assert.match(sql, /on conflict \(mise_en_service_id, mise_en_service_unite\) where mise_en_service_id is not null do nothing/, "une unité n'entre qu'une fois");
  assert.match(sql, /c->'unites'/, "source : contenu figé");
  assert.doesNotMatch(sql, /new\.unites|new\.fluide/, "jamais le brouillon");
  const ecritures = [...sql.matchAll(/\b(insert into|update) (public\.\w+)/g)].map((m) => m[2]);
  assert.ok(ecritures.length >= 2 && ecritures.every((t) => t === "public.energie_equipements"), "n'écrit que dans le parc");
  assert.match(ROLLBACK, /drop trigger if exists chantier_mises_en_service_clim_vers_parc on public\.chantier_mises_en_service_clim;/);
  assert.match(ROLLBACK, /drop function if exists public\.energie_parc_depuis_mise_en_service\(\);/);
});

// ─── 3. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch (e) {
  console.error("ÉCHEC PGlite introuvable : npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8");
  process.exitCode = 1;
}

const CLIENT_FICTIF = "00000000-0000-0000-0000-00000000c11e";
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
  create table public.clients (id uuid primary key default gen_random_uuid(), type text, raison_sociale text, prenom text, nom text);
  create table public.operations (id text primary key, adresse text, client_id uuid);
  create table public.chantiers (id text primary key, nom text, est_clim boolean not null default false, client_id uuid, operation_id text);
  grant select on public.clients, public.operations, public.chantiers to authenticated;
  insert into public.clients (id, type, prenom, nom) values ('${CLIENT_FICTIF}', 'particulier', 'Camille', 'FICTIF');
  insert into public.operations values ('OP-FICTIVE', '9 avenue Fictive, 00000 Testville', null);
  insert into public.chantiers values ('CH-CLIM-FICTIF', 'Chantier clim fictif', true, '${CLIENT_FICTIF}', 'OP-FICTIVE');
  insert into public.chantiers values ('CH-SANS-CLIENT-FICTIF', 'Chantier fictif sans client', true, null, null);
`;
const PNG_FICTIF = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const sha256 = (t) => createHash("sha256").update(t, "utf8").digest("hex");

/** Fiche fictive complète : unités demandées, R32, charge usine 1,2 kg + complément 0,3 kg. */
function ficheFictive(unites = [["exterieure", "EXT-FICTIF-1"], ["interieure", "INT-FICTIF-1"], ["interieure", "INT-FICTIF-2"]], fluide = {}) {
  const f = ficheVide({ attestationCapacite: "CAPACITE-FICTIVE-000" });
  f.date_intervention = "2026-12-10";
  f.unites = unites.map(([type, serie], i) => ({ ...uniteVide(type), marque: "MARQUE FICTIVE", modele: `MODELE-${i}`, numero_serie: serie, piece: type === "interieure" ? `Pièce fictive ${i}` : "" }));
  f.fluide = { type: "R32", precision: "", charge_usine_kg: "1,2", complement_kg: "0,3", ...fluide };
  f.etancheite = { methode: "azote", pression_bar: "40", duree_min: "15", resultat: "ok" };
  f.tirage_vide = { valeur: "0,5", unite: "mbar", duree_min: "30" };
  f.mesures.froid = { soufflage_c: "12", reprise_c: "24" };
  f.technicien = { nom: "OUVRIER FICTIF", attestation_aptitude: "APT-FICTIVE", attestation_capacite_entreprise: "CAPACITE-FICTIVE-000" };
  return f;
}

if (PGlite) {
  const db = new PGlite();
  await db.exec(SOCLE);
  for (const [nom, f] of [["fiche de mise en service", fMes], ["signature", fSig], ["parc", fParc]]) {
    assert.equal(f.length, 1, `migration ${nom} introuvable`);
    await db.exec(charger(f));
  }
  const acces = async () => JSON.stringify((await db.query(`
    select 'policy' k, tablename || '.' || policyname n, permissive || cmd || roles::text || coalesce(qual,'') || coalesce(with_check,'') d from pg_policies
    union all select 'acl', c.relname, coalesce(c.relacl::text, '') from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
    union all select 'rls', c.relname, c.relrowsecurity::text || c.relforcerowsecurity::text from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
    union all select 'definer', p.proname, p.prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','auth') and p.proname <> 'energie_parc_depuis_mise_en_service'
    order by 1, 2`)).rows);
  const accesAvant = await acces();
  await db.exec(MIGRATION);

  const JETONS = {
    bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "admin" },
    ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
  };
  const en = (qui, q, params = []) => db.transaction(async (tx) => {
    if (qui === "postgres") return tx.query(q, params);
    await tx.exec(`set local role authenticated;`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(JETONS[qui] || {})]);
    return tx.query(q, params);
  });
  const COLS_LECTURE = `id, chantier_id, statut, date_intervention::text date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, updated_at, refait_depuis`;
  const creer = async (contenu, chantier = "CH-CLIM-FICTIF") => {
    const r = await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, refait_depuis)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [chantier, contenu.date_intervention, JSON.stringify(contenu.unites), JSON.stringify(contenu.fluide), JSON.stringify(contenu.etancheite), JSON.stringify(contenu.tirage_vide),
        JSON.stringify(contenu.mesures), JSON.stringify(contenu.technicien), contenu.refait_depuis || null]);
    return r.rows[0].id;
  };
  const relire = async (id) => (await en("postgres", `select ${COLS_LECTURE} from public.chantier_mises_en_service_clim where id = $1`, [id])).rows[0];
  // Même écriture que signerMiseEnService (miseEnServiceClimDonnees.js) : contenu figé repris de la ligne relue.
  const signer = async (id, { qui = "bureau", client = "CLIENT FICTIF", adresse = "1 rue Fictive, 00000 Testville", chantierNom = "Chantier clim fictif" } = {}) => {
    const ligne = await relire(id);
    const c = contenuSigne({ ligne, chantier: { id: ligne.chantier_id, nom: chantierNom }, client, adresse });
    return en(qui, `update public.chantier_mises_en_service_clim set statut = 'signee', contenu_signe = $2, empreinte = $3,
        signature_client = $4, signee_par = 'BUREAU FICTIF'
      where id = $1 and statut = 'brouillon' returning statut, signee_le`,
      [id, JSON.stringify(c), sha256(serialisationCanonique(c)), JSON.stringify({ nom: "CLIENT FICTIF", image: PNG_FICTIF })]);
  };
  const parc = async (ficheId) => (await en("postgres", `select client_id::text, client_nom, adresse, chantier_id, mise_en_service_unite, type_unite, marque, modele, numero_serie,
      puissance_kw, fluide, charge_kg::float8 charge_kg, date_mise_en_service::text date_mise_en_service, fin_garantie, retire_le::text retire_le, retrait_motif, created_by, mise_en_service_id::text
      from public.energie_equipements where mise_en_service_id = $1 order by mise_en_service_unite`, [ficheId])).rows;
  const total = async () => (await db.query(`select count(*)::int n from public.energie_equipements`)).rows[0].n;

  await test("3. migration appliquée : fonction ordinaire (pas SECURITY DEFINER), règles d'accès, droits et RLS inchangés", async () => {
    assert.equal(await acces(), accesAvant);
    assert.deepEqual((await db.query(`select prosecdef from pg_proc where proname = 'energie_parc_depuis_mise_en_service'`)).rows, [{ prosecdef: false }]);
    assert.equal((await db.query(`select count(*)::int n from pg_trigger where tgname = 'chantier_mises_en_service_clim_vers_parc'`)).rows[0].n, 1);
  });

  let ficheA = null;
  await test("3. un brouillon n'alimente rien (création, enregistrement)", async () => {
    ficheA = await creer(versLigne(ficheFictive()));
    await en("bureau", `update public.chantier_mises_en_service_clim set mesures = mesures || '{"observations":"brouillon modifié (fictif)"}'::jsonb where id = $1`, [ficheA]);
    assert.equal(await total(), 0);
  });
  await test("3. signer crée un équipement par unité, depuis le contenu signé ; charge du circuit sur l'unité extérieure", async () => {
    const r = await signer(ficheA);
    assert.equal(r.rows[0].statut, "signee");
    const p = await parc(ficheA);
    assert.equal(p.length, 3);
    assert.deepEqual(p.map((e) => [e.mise_en_service_unite, e.type_unite, e.numero_serie]), [[0, "exterieure", "EXT-FICTIF-1"], [1, "interieure", "INT-FICTIF-1"], [2, "interieure", "INT-FICTIF-2"]]);
    assert.deepEqual(p.map((e) => e.charge_kg), [1.5, null, null], "1,2 + 0,3 kg sur l'extérieure ; intérieures sans charge");
    for (const e of p) {
      assert.equal(e.client_nom, "CLIENT FICTIF");
      assert.equal(e.client_id, CLIENT_FICTIF, "client du chantier");
      assert.equal(e.adresse, "1 rue Fictive, 00000 Testville");
      assert.equal(e.chantier_id, "CH-CLIM-FICTIF");
      assert.equal(e.marque, "MARQUE FICTIVE");
      assert.equal(e.fluide, "R32");
      assert.equal(e.puissance_kw, null, "puissance absente de la fiche : vide");
      assert.equal(e.date_mise_en_service, "2026-12-10", "date d'intervention");
      assert.equal(e.fin_garantie, null, "fin de garantie vide (« non renseignée »)");
      assert.equal(e.retire_le, null);
      assert.equal(e.created_by, "BUREAU FICTIF");
    }
    const s = syntheseEquipement(p[1], "2026-12-17", p);
    assert.equal(s.co2.texte, `${NON_CALCULABLE} — charge portée par l'unité extérieure`);
    assert.ok(Math.abs(syntheseEquipement(p[0], "2026-12-17", p).co2.tonnes - 1.0125) < 1e-9, "1,5 kg de R32 = 1,0125 t (exemple issu des tests, données fictives)");
    assert.equal(syntheseEquipement(p[0], "2026-12-17", p).garantie.texte, "Fin de garantie non renseignée");
  });
  await test("3. pas de doublon : re-signer est refusé, une unité déjà au parc n'est pas recréée", async () => {
    assert.equal((await signer(ficheA)).rows.length, 0, "re-signature : plus en brouillon, rien d'écrit");
    await assert.rejects(en("bureau", `update public.chantier_mises_en_service_clim set statut = 'signee' where id = $1`, [ficheA]));
    assert.equal(await total(), 3);
    // unité 0 déjà saisie (par exemple une coupure, puis une saisie à la main rattachée) : la signature passe, sans doublon
    const id = await creer(versLigne(ficheFictive([["exterieure", "EXT-FICTIF-9"], ["interieure", "INT-FICTIF-9"]])));
    await en("bureau", `insert into public.energie_equipements (client_nom, type_unite, mise_en_service_id, mise_en_service_unite, numero_serie) values ('Déjà au parc (fictif)', 'exterieure', $1, 0, 'EXT-FICTIF-9')`, [id]);
    await signer(id);
    const p = await parc(id);
    assert.deepEqual(p.map((e) => [e.mise_en_service_unite, e.client_nom]), [[0, "Déjà au parc (fictif)"], [1, "CLIENT FICTIF"]]);
  });
  await test("3. plusieurs unités extérieures pour une seule charge : aucune ne la reçoit, « charge du circuit à répartir »", async () => {
    const id = await creer(versLigne(ficheFictive([["exterieure", "EXT-A"], ["exterieure", "EXT-B"], ["interieure", "INT-A"]])));
    await signer(id);
    const p = await parc(id);
    assert.deepEqual(p.map((e) => e.charge_kg), [null, null, null]);
    assert.equal(equipementsChargeARepartir(p).length, 2);
    assert.equal(syntheseEquipement(p[0], "2026-12-17", p).co2.texte, `${NON_CALCULABLE} — charge du circuit à répartir`);
    assert.equal(syntheseEquipement(p[2], "2026-12-17", p).co2.texte, `${NON_CALCULABLE} — charge portée par l'unité extérieure`);
  });
  await test("3. fluide « autre » : la précision saisie ; client et adresse repris du chantier ou nommés comme absents ; date de signature à défaut", async () => {
    const id = await creer(versLigne(ficheFictive(undefined, { type: "autre", precision: "R454B" })));
    await signer(id, { client: null, adresse: null });
    const p = await parc(id);
    assert.equal(p[0].fluide, "R454B");
    assert.equal(p[0].client_nom, "Camille FICTIF", "nom de la fiche client du chantier");
    assert.equal(p[0].adresse, "9 avenue Fictive, 00000 Testville", "adresse de l'opération");
    const sansClient = { ...versLigne(ficheFictive()), date_intervention: null };
    const id2 = await creer(sansClient, "CH-SANS-CLIENT-FICTIF");
    const r = await signer(id2, { client: null, adresse: null, chantierNom: "Chantier fictif sans client" });
    const p2 = await parc(id2);
    assert.equal(p2[0].client_nom, "Client non renseigné (chantier « Chantier fictif sans client »)", "une absence reste visible");
    assert.equal(p2[0].client_id, null);
    assert.equal(p2[0].adresse, null);
    const paris = (await db.query(`select ($1::timestamptz at time zone 'Europe/Paris')::date::text d`, [r.rows[0].signee_le])).rows[0].d;
    assert.equal(p2[0].date_mise_en_service, paris, "date de signature quand la date d'intervention manque");
  });
  await test("3. fiche refaite : à la signature de la nouvelle, les équipements de l'ancienne sont retirés du parc (date, motif)", async () => {
    const ancienne = await relire(ficheA);
    const nouvelle = ficheRefaite({ ...ancienne, statut: "signee" }, {});
    const f = ficheFictive();
    const contenu = { ...nouvelle, date_intervention: "2026-12-16", etancheite: versLigne(f).etancheite, tirage_vide: versLigne(f).tirage_vide, mesures: versLigne(f).mesures };
    const idN = await creer(contenu);
    assert.equal((await parc(ficheA)).filter((e) => e.retire_le).length, 0, "tant que la nouvelle n'est pas signée, rien ne change");
    await signer(idN);
    const vieux = await parc(ficheA);
    assert.deepEqual(vieux.map((e) => [e.retire_le, e.retrait_motif]), Array(3).fill(["2026-12-16", "Remplacé par la mise en service du 16/12/2026"]));
    const neufs = await parc(idN);
    assert.equal(neufs.length, 3);
    assert.ok(neufs.every((e) => e.retire_le === null));
    const actifs = [...vieux, ...neufs].filter((e) => !e.retire_le && e.numero_serie === "EXT-FICTIF-1");
    assert.equal(actifs.length, 1, "l'unité n'est comptée qu'une fois au parc");
    assert.equal(syntheseEquipement(vieux[0], "2026-12-17").retrait, "Retiré du parc le 16/12/2026 — Remplacé par la mise en service du 16/12/2026");
  });
  await test("3. ouvrier : ne peut pas signer, rien n'entre au parc", async () => {
    const id = await creer(versLigne(ficheFictive()));
    const avant = await total();
    const r = await en("ouvrier", `update public.chantier_mises_en_service_clim set statut = 'signee' where id = $1 returning id`, [id]);
    assert.equal(r.rows.length, 0);
    assert.equal(await total(), avant);
    assert.equal((await relire(id)).statut, "brouillon");
  });
  await test("3. retour arrière : déclencheur et fonction retirés, les équipements restent, règles d'accès identiques", async () => {
    const avant = await total();
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select count(*)::int n from pg_proc where proname = 'energie_parc_depuis_mise_en_service'`)).rows[0].n, 0);
    assert.equal(await total(), avant);
    const id = await creer(versLigne(ficheFictive()));
    await signer(id);
    assert.equal(await total(), avant, "plus d'alimentation après retour arrière");
    assert.equal(await acces(), accesAvant);
  });
}

// ─── 4. Branchement ─────────────────────────────────────────────────────────
await test("4. page Parc : synthèse avec la liste, alerte « charge du circuit à répartir », origine fiche", () => {
  const page = lire("src/Energie/PageParcEquipements.jsx");
  assert.match(page, /syntheseEquipement\(e, aujourdhui, liste \|\| \[\](, \{ datesDernierControle \})?\)/, "avec la liste (tâche 1.3a : et les dates du dernier contrôle validé)");
  assert.match(page, /equipementsChargeARepartir\(liste \|\| \[\]\)/);
  assert.match(page, /data-alerte="charge-a-repartir"/);
  assert.match(page, /Charge du circuit à répartir/);
  assert.match(page, /Issu d'une fiche de mise en service signée/);
  assert.doesNotMatch(page, /prochaine version/);
  assert.doesNotMatch(lire("src/access.js"), /energie|parc/i, "access.js non touché");
});
await test("4. aucun ajout au parc côté application (la base s'en charge, dans la transaction de la signature)", () => {
  assert.doesNotMatch(lire("src/Renovation/miseEnServiceClimDonnees.js"), /energie_equipements/);
});
await test("4. entrée du journal des mises à jour", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Profero Énergie : les unités d'une fiche de mise en service signée entrent dans le parc"/);
});

if (process.exitCode) console.error(`verif-energie-parc-alimentation : ÉCHEC`);
else console.log(`verif-energie-parc-alimentation : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
