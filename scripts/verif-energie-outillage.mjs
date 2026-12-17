#!/usr/bin/env node
// Pôle Énergie, tâche 3.2 — outillage fluides avec étalonnage, rattaché au
// module Matériel existant (table materiel, page « Inventaire des équipes »).
// docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-outillage.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests) :
//   1. module pur outillageFluides.mjs : pas d'horloge ; états d'étalonnage
//      (à jour, à refaire bientôt à 11 mois, expiré, date non renseignée —
//      jamais « à jour ») ; peutMettreEnService avec la raison en clair ;
//      saisie ↔ colonnes ; façade .js ;
//   2. migration, lecture du fichier : uniquement des colonnes ajoutées à
//      materiel, ni table, ni policy, ni droit, ni fonction ; retour arrière ;
//   3. migration appliquée sur PostgreSQL embarqué (PGlite), sur une copie
//      fictive de materiel avec ses règles d'accès : outils existants
//      inchangés, contraintes, règles d'accès inchangées (bureau oui, ouvrier
//      en lecture de son matériel seulement, anon non) ; retour arrière ;
//   4. branchement : page Matériel (section et panneau dans l'espace Énergie
//      seulement), aucune nouvelle page, access.js non touché ; journal.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  TYPES_OUTILLAGE_FLUIDES, DETECTEUR, estOutillageFluides, estDetecteur, periodiciteEtalonnage, etatEtalonnage,
  etalonnageValable, peutMettreEnService, etalonnagesARelancer, syntheseOutillage, saisieOutillageDepuisLigne,
  erreursSaisieOutillage, colonnesOutillage, libelleTypeOutillage, ETATS_ETALONNAGE,
} from "../src/Energie/outillageFluides.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// Données fictives (exemple issu des tests).
const JOUR = "2026-12-17";
const det = (date, x = {}) => ({ id: `id-${x.code || "D-FICTIF"}`, code: "D-FICTIF", nom: "Détecteur fictif", outillage_fluides: DETECTEUR, etat: "bon", manquant: false, date_dernier_etalonnage: date, ...x });

// ─── 1. Module pur ──────────────────────────────────────────────────────────
const MODULE = lire("src/Energie/outillageFluides.mjs");
await test("1. module pur : aucune horloge, aucun accès Supabase ; seul import le module pur du parc ; façade .js", () => {
  const code = sansCommentairesJs(MODULE);
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|Date\.UTC|performance\.now|supabase|fetch\(|localStorage|Math\.random/);
  const imports = [...code.matchAll(/^\s*import\s[^;]*from\s+"([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["./parcEquipements.mjs"]);
  assert.match(lire("src/Energie/outillageFluides.js"), /^export \* from "\.\/outillageFluides\.mjs";\s*$/);
});
await test("1. six types d'outillage fluides ; 12 mois par défaut pour le détecteur seulement", () => {
  assert.deepEqual(TYPES_OUTILLAGE_FLUIDES.map((t) => t.id),
    ["detecteur_fuites", "station_recuperation", "pompe_vide", "vacuometre", "balance_charge", "manifold"]);
  assert.equal(libelleTypeOutillage("detecteur_fuites"), "Détecteur de fuites");
  assert.deepEqual(periodiciteEtalonnage(det(null)), { mois: 12, parDefaut: true });
  assert.deepEqual(periodiciteEtalonnage(det(null, { periodicite_etalonnage_mois: 6 })), { mois: 6, parDefaut: false });
  assert.equal(periodiciteEtalonnage({ outillage_fluides: "balance_charge" }), null);
  assert.ok(estOutillageFluides(det(null)) && estDetecteur(det(null)));
  assert.ok(!estOutillageFluides({ code: "P-1", categorie: "Electroportatif" }));
});
await test("1. états : à jour, à refaire bientôt dès 11 mois, expiré le jour de l'échéance, date non renseignée (jamais à jour)", () => {
  const a = etatEtalonnage(det("2026-06-01"), JOUR);
  assert.equal(a.etat, "a_jour"); assert.equal(a.echeance, "2027-06-01"); assert.equal(a.relance, "2027-05-01");
  assert.equal(a.libelle, "étalonnage à jour, prochain avant le 01/06/2027");
  assert.equal(etatEtalonnage(det("2026-01-18"), JOUR).etat, "a_jour", "11 mois moins un jour : encore à jour");
  const b = etatEtalonnage(det("2026-01-17"), JOUR);
  assert.equal(b.etat, "bientot", "11 mois pile : relance"); assert.equal(b.libelle, "étalonnage à refaire avant le 17/01/2027");
  assert.equal(etatEtalonnage(det("2025-12-18"), JOUR).etat, "bientot", "veille de l'échéance : encore valable");
  const c = etatEtalonnage(det("2025-12-17"), JOUR);
  assert.equal(c.etat, "expire"); assert.equal(c.libelle, "étalonnage expiré depuis le 17/12/2026");
  for (const vide of [null, "", "n'importe quoi", "2026-02-30"]) {
    const d = etatEtalonnage(det(vide), JOUR);
    assert.equal(d.etat, "date_inconnue"); assert.equal(d.libelle, "date d'étalonnage non renseignée");
    assert.ok(!etalonnageValable(det(vide), JOUR));
  }
  assert.equal(etatEtalonnage(det("2027-01-05"), JOUR).etat, "date_a_verifier", "date future : à vérifier, pas à jour");
  assert.equal(etatEtalonnage(det("2026-06-01"), "").etat, "date_a_verifier", "date du jour absente : non calculable");
  const p = etatEtalonnage({ outillage_fluides: "balance_charge", date_dernier_etalonnage: "2026-06-01" }, JOUR);
  assert.equal(p.etat, "periodicite_inconnue"); assert.equal(p.echeance, null);
  assert.equal(etatEtalonnage(det("2026-06-01", { periodicite_etalonnage_mois: 6 }), JOUR).etat, "expire", "périodicité saisie respectée");
  for (const e of ["a_jour", "bientot", "expire", "date_inconnue", "periodicite_inconnue", "date_a_verifier"]) assert.ok(ETATS_ETALONNAGE[e]);
});
await test("1. peutMettreEnService : faux sans détecteur à jour, avec la raison en clair ; hors service et manquant ne comptent pas", () => {
  const vide = peutMettreEnService([], JOUR);
  assert.equal(vide.possible, false);
  assert.equal(vide.raison, "Mise en service bloquée : aucun détecteur de fuites n'est enregistré dans l'outillage fluides (module Matériel).");
  assert.equal(peutMettreEnService(null, JOUR).possible, false);
  assert.equal(peutMettreEnService([{ code: "B-1", outillage_fluides: "balance_charge", date_dernier_etalonnage: "2026-06-01", periodicite_etalonnage_mois: 12 }], JOUR).possible, false, "une balance ne remplace pas le détecteur");
  const bloque = peutMettreEnService([
    det(null, { code: "D-1" }), det("2025-01-01", { code: "D-2" }), det("2026-06-01", { code: "D-3", etat: "hs" }), det("2026-06-01", { code: "D-4", manquant: true }),
  ], JOUR);
  assert.equal(bloque.possible, false);
  assert.equal(bloque.raison, "Mise en service bloquée : aucun détecteur de fuites étalonné à jour — D-1 Détecteur fictif (date d'étalonnage non renseignée), "
    + "D-2 Détecteur fictif (étalonnage expiré depuis le 01/01/2026), D-3 Détecteur fictif (hors service), D-4 Détecteur fictif (manquant au dernier audit).");
  const ok = peutMettreEnService([det(null, { code: "D-1" }), det("2026-01-17", { code: "D-2" })], JOUR);
  assert.equal(ok.possible, true, "à refaire bientôt : encore valable");
  assert.equal(ok.raison, "");
  assert.deepEqual(ok.detecteursValables.map((o) => o.code), ["D-2"]);
});
await test("1. relances (à refaire bientôt, expiré, date non renseignée) et liste triée, les plus urgents d'abord", () => {
  const outils = [
    det("2026-06-01", { code: "D-OK" }), det("2026-01-17", { code: "D-BIENTOT" }), det(null, { code: "D-INCONNU" }),
    { id: "x", code: "M-1", nom: "Manifold fictif", outillage_fluides: "manifold", date_dernier_etalonnage: "2024-01-01", periodicite_etalonnage_mois: 12 },
    { id: "y", code: "P-1", nom: "Perceuse fictive" },
  ];
  assert.deepEqual(etalonnagesARelancer(outils, JOUR).map((x) => x.outil.code).sort(), ["D-BIENTOT", "D-INCONNU", "M-1"]);
  assert.deepEqual(syntheseOutillage(outils, JOUR).map((x) => x.outil.code), ["M-1", "D-INCONNU", "D-BIENTOT", "D-OK"]);
});
await test("1. saisie ↔ colonnes : vides → null ; outil ordinaire → étalonnage vidé ; erreurs en clair", () => {
  const s = saisieOutillageDepuisLigne({ outillage_fluides: DETECTEUR, numero_serie: " SN-FICTIF ", date_dernier_etalonnage: "2026-06-01", periodicite_etalonnage_mois: 12, certificat_etalonnage: "CERT-FICTIF" });
  assert.deepEqual(s, { outillage_fluides: DETECTEUR, numero_serie: "SN-FICTIF", date_dernier_etalonnage: "2026-06-01", periodicite_etalonnage_mois: "12", certificat_etalonnage: "CERT-FICTIF" });
  assert.deepEqual(colonnesOutillage(s), { outillage_fluides: DETECTEUR, numero_serie: "SN-FICTIF", date_dernier_etalonnage: "2026-06-01", periodicite_etalonnage_mois: 12, certificat_etalonnage: "CERT-FICTIF" });
  assert.deepEqual(colonnesOutillage({ ...s, periodicite_etalonnage_mois: "" , date_dernier_etalonnage: "" }).periodicite_etalonnage_mois, null);
  assert.deepEqual(colonnesOutillage({ ...s, outillage_fluides: "" }),
    { outillage_fluides: null, numero_serie: "SN-FICTIF", date_dernier_etalonnage: null, periodicite_etalonnage_mois: null, certificat_etalonnage: null });
  assert.deepEqual(saisieOutillageDepuisLigne({}), { outillage_fluides: "", numero_serie: "", date_dernier_etalonnage: "", periodicite_etalonnage_mois: "", certificat_etalonnage: "" });
  assert.deepEqual(erreursSaisieOutillage(s, JOUR), []);
  assert.deepEqual(erreursSaisieOutillage({ ...s, date_dernier_etalonnage: "2027-01-01" }, JOUR), ["La date du dernier étalonnage ne peut pas être dans le futur."]);
  assert.equal(erreursSaisieOutillage({ ...s, periodicite_etalonnage_mois: "0" }, JOUR).length, 1);
  assert.equal(erreursSaisieOutillage({ ...s, periodicite_etalonnage_mois: "12,5" }, JOUR).length, 1);
  assert.equal(erreursSaisieOutillage({ ...s, outillage_fluides: "tournevis" }, JOUR).length, 1);
});

// ─── 2. Migration (lecture du fichier) ──────────────────────────────────────
const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_materiel_outillage_fluides_etalonnage\.sql$/.test(f));
const BRUT = fichiers.length === 1 ? lire(`supabase/migrations/${fichiers[0]}`) : "";
const MIGRATION = sansCommentairesSql(BRUT);
const sql = MIGRATION.toLowerCase().replace(/\s+/g, " ");
const ROLLBACK = (BRUT.match(/-- Retour arrière :\n((?:--.*\n)+)/) || ["", ""])[1].split("\n").map((l) => l.replace(/^--\s?/, "")).join("\n");
const COLONNES = ["outillage_fluides", "numero_serie", "date_dernier_etalonnage", "periodicite_etalonnage_mois", "certificat_etalonnage"];

await test("2. une seule migration ; uniquement cinq colonnes ajoutées à materiel, sans valeur par défaut", () => {
  assert.equal(fichiers.length, 1);
  assert.deepEqual([...sql.matchAll(/add column (\w+)/g)].map((m) => m[1]), COLONNES);
  assert.deepEqual([...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]), ["public.materiel"]);
  assert.doesNotMatch(sql, /\bdefault\b/, "aucune valeur par défaut : les outils existants restent à null");
  assert.doesNotMatch(sql, /not null/);
  for (const interdit of [/\bdrop\b/, /\bdelete\b/, /\btruncate\b/, /\brename\b/, /\bupdate\b/, /\binsert\b/, /create table/, /create (or replace )?function/,
    /security definer/, /\bpolicy\b/, /\bgrant\b/, /\brevoke\b/, /storage\./, /\btrigger\b/, /alter column/, /row level security/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
});
await test("2. retour arrière : supprime exactement les cinq colonnes", () => {
  const r = ROLLBACK.toLowerCase().replace(/\s+/g, " ");
  assert.deepEqual([...r.matchAll(/drop column (\w+)/g)].map((m) => m[1]), COLONNES);
});

// ─── 3. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch (e) {
  console.error("ÉCHEC PGlite introuvable : npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8");
  process.exitCode = 1;
}
if (PGlite) {
  const db = new PGlite();
  // Copie fictive de public.materiel et de ses règles d'accès de production
  // (sql/202609_inventaire_equipes.sql, profero_collaborateurs_seulement).
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    grant usage on schema auth, public to anon, authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant execute on all functions in schema auth to anon, authenticated;
    -- Simplifications de test : le jeton fictif dit qui est qui.
    create function public.est_collaborateur_actif() returns boolean language sql stable as $$
      select coalesce((auth.jwt() ->> 'collaborateur')::boolean, false) $$;
    create function public.est_ouvrier() returns boolean language sql stable as $$
      select coalesce(auth.jwt() ->> 'role_metier', '') = 'ouvrier' $$;
    create function public.mon_prenom_planning() returns text language sql stable as $$
      select auth.jwt() ->> 'prenom' $$;
    grant execute on function public.est_collaborateur_actif(), public.est_ouvrier(), public.mon_prenom_planning() to authenticated;
    create table public.materiel (
      id uuid primary key default gen_random_uuid(), code text not null, nom text not null, categorie text,
      ouvrier_prenom text, date_remise date, etat text not null default 'bon', notes text, saisi_par text,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      manquant boolean not null default false);
    alter table public.materiel enable row level security;
    revoke all on table public.materiel from anon;
    grant select, insert, update, delete on public.materiel to authenticated;
    create policy materiel_bureau_all on public.materiel for all to authenticated
      using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
    create policy materiel_ouvrier_sel on public.materiel for select to authenticated
      using (public.est_ouvrier() and ouvrier_prenom = public.mon_prenom_planning());
    create policy profero_collaborateurs_seulement on public.materiel as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
    insert into public.materiel (code, nom, categorie, ouvrier_prenom) values
      ('P-FICTIF-1', 'Perceuse fictive', 'Electroportatif', 'PRENOM-FICTIF'),
      ('P-FICTIF-2', 'Visseuse fictive', null, null);
  `);
  const empreinteAcces = async () => JSON.stringify((await db.query(`
    select 'policy' k, policyname n, permissive || cmd || roles::text || coalesce(qual,'') || coalesce(with_check,'') d from pg_policies where tablename = 'materiel'
    union all select 'table', relname, relrowsecurity::text || coalesce(relacl::text,'') from pg_class where relname = 'materiel'
    union all select 'fonction', proname, md5(prosrc) || prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','auth')
    order by 1, 2`)).rows);
  const existants = async () => JSON.stringify((await db.query(`select id, code, nom, categorie, ouvrier_prenom, etat, updated_at from public.materiel order by code`)).rows);
  const accesAvant = await empreinteAcces();
  const lignesAvant = await existants();
  await db.exec(MIGRATION);

  const JETONS = {
    bureau: { collaborateur: true, role_metier: "admin" },
    ouvrier: { collaborateur: true, role_metier: "ouvrier", prenom: "PRENOM-FICTIF" },
    sans_fiche: { collaborateur: false, role_metier: "admin" },
  };
  const en = (qui, q, params = []) => db.transaction(async (tx) => {
    if (qui === "postgres") return tx.query(q, params);
    await tx.exec(`set local role ${qui === "anon" ? "anon" : "authenticated"};`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(JETONS[qui] || {})]);
    return tx.query(q, params);
  });
  const refuse = async (qui, q, params = []) => {
    try { await en(qui, q, params); } catch (e) { return e.message; }
    throw new Error(`aurait dû être refusé pour ${qui} : ${q}`);
  };

  await test("3. colonnes ajoutées, facultatives ; outils existants inchangés (nouvelles colonnes à null)", async () => {
    const cols = (await db.query(`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name = 'materiel' and column_name = any($1) order by ordinal_position`, [COLONNES])).rows;
    assert.deepEqual(cols.map((c) => [c.column_name, c.data_type, c.is_nullable, c.column_default]), [
      ["outillage_fluides", "text", "YES", null], ["numero_serie", "text", "YES", null], ["date_dernier_etalonnage", "date", "YES", null],
      ["periodicite_etalonnage_mois", "integer", "YES", null], ["certificat_etalonnage", "text", "YES", null]]);
    assert.equal(await existants(), lignesAvant);
    const n = (await db.query(`select count(*)::int n from public.materiel where outillage_fluides is not null or numero_serie is not null or date_dernier_etalonnage is not null or periodicite_etalonnage_mois is not null or certificat_etalonnage is not null`)).rows[0].n;
    assert.equal(n, 0);
  });
  await test("3. règles d'accès de materiel inchangées (policies, droits, fonctions)", async () => {
    assert.equal(await empreinteAcces(), accesAvant);
  });
  await test("3. bureau : enregistre un détecteur fictif et le relit ; le module donne son état", async () => {
    const c = colonnesOutillage({ outillage_fluides: DETECTEUR, numero_serie: "SN-FICTIF", date_dernier_etalonnage: "2026-01-17", periodicite_etalonnage_mois: "", certificat_etalonnage: "CERT-FICTIF" });
    const ins = await en("bureau", `insert into public.materiel (code, nom, ouvrier_prenom, outillage_fluides, numero_serie, date_dernier_etalonnage, periodicite_etalonnage_mois, certificat_etalonnage)
      values ('D-FICTIF', 'Détecteur fictif', 'PRENOM-FICTIF', $1, $2, $3, $4, $5) returning *`,
      [c.outillage_fluides, c.numero_serie, c.date_dernier_etalonnage, c.periodicite_etalonnage_mois, c.certificat_etalonnage]);
    const l = ins.rows[0];
    const ligne = { ...l, date_dernier_etalonnage: "2026-01-17" };
    assert.equal(etatEtalonnage(ligne, JOUR).libelle, "étalonnage à refaire avant le 17/01/2027");
    assert.equal(peutMettreEnService([ligne], JOUR).possible, true);
    const maj = await en("bureau", `update public.materiel set date_dernier_etalonnage = null where code = 'D-FICTIF' returning date_dernier_etalonnage`);
    assert.equal(maj.rows[0].date_dernier_etalonnage, null);
    assert.equal(peutMettreEnService([{ ...l, date_dernier_etalonnage: null }], JOUR).possible, false);
  });
  await test("3. contraintes : type inconnu et périodicité hors 1–120 refusés", async () => {
    await refuse("bureau", `insert into public.materiel (code, nom, outillage_fluides) values ('X-1', 'X fictif', 'tournevis')`);
    await refuse("bureau", `insert into public.materiel (code, nom, periodicite_etalonnage_mois) values ('X-2', 'X fictif', 0)`);
    await refuse("bureau", `insert into public.materiel (code, nom, periodicite_etalonnage_mois) values ('X-3', 'X fictif', 121)`);
    for (const t of TYPES_OUTILLAGE_FLUIDES) {
      await en("bureau", `insert into public.materiel (code, nom, outillage_fluides) values ($1, 'Outil fictif', $2)`, [`T-${t.id}`, t.id]);
    }
  });
  await test("3. ouvrier : lit son matériel seulement, n'écrit rien ; sans fiche et anon : rien", async () => {
    const vus = (await en("ouvrier", `select code, outillage_fluides from public.materiel order by code`)).rows.map((r) => r.code);
    assert.deepEqual(vus, ["D-FICTIF", "P-FICTIF-1"]);
    assert.equal((await en("ouvrier", `update public.materiel set date_dernier_etalonnage = '2026-12-01' returning id`)).rows.length, 0);
    await refuse("ouvrier", `insert into public.materiel (code, nom) values ('O-1', 'O fictif')`);
    assert.equal((await en("sans_fiche", `select id from public.materiel`)).rows.length, 0);
    await refuse("anon", `select id from public.materiel`);
  });
  await test("3. retour arrière : colonnes retirées, accès identiques", async () => {
    await db.exec(ROLLBACK);
    const n = (await db.query(`select count(*)::int n from information_schema.columns where table_name = 'materiel' and column_name = any($1)`, [COLONNES])).rows[0].n;
    assert.equal(n, 0);
    assert.equal(await empreinteAcces(), accesAvant);
  });
}

// ─── 4. Branchement ─────────────────────────────────────────────────────────
const PAGE = lire("src/Renovation/PageInventaireEquipes.jsx");
await test("4. page Matériel : panneau et section « Outillage fluides » dans l'espace Énergie (ou outil déjà classé)", () => {
  assert.match(PAGE, /from "\.\.\/Energie\/outillageFluides";/);
  assert.match(PAGE, /const espaceEnergie = branch === BRANCHE_ENERGIE;/);
  assert.match(PAGE, /\{espaceEnergie && !chargement && !erreur && \(\s*<PanneauOutillageFluides/);
  assert.match(PAGE, /avecOutillage=\{espaceEnergie \|\| estOutillageFluides\(modal\.item\)\}/);
  assert.match(PAGE, /\.\.\.\(form\.outillage \? colonnesOutillage\(form\.outillage\) : \{\}\)/, "colonnes écrites seulement si la section est affichée");
  assert.match(PAGE, /const verdict = peutMettreEnService\(items, aujourdhui\);/, "même fonction que le futur contrôle bloquant");
  assert.match(PAGE, /etatEtalonnage\(item, aujourdhui\)/);
});
await test("4. aucune nouvelle page : pagesEnergie.mjs et access.js non touchés par l'outillage", () => {
  assert.doesNotMatch(lire("src/Energie/pagesEnergie.mjs"), /outillage/i);
  assert.doesNotMatch(lire("src/access.js"), /outillage/i);
});
await test("4. entrée du journal des mises à jour", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Profero Énergie : outillage fluides et étalonnage dans le Matériel"/);
});

if (process.exitCode) console.error(`verif-energie-outillage : ÉCHEC`);
else console.log(`verif-energie-outillage : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
