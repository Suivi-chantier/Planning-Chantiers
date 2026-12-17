#!/usr/bin/env node
// Pôle Énergie, tâche 3.1 — fiche compétences par collaborateur (table
// energie_habilitations, bucket privé energie-habilitations, module pur,
// page « Habilitations » de l'espace Énergie). docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-habilitations.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests) :
//   1. module pur habilitations.mjs : seul import le module pur du parc, pas
//      d'horloge ; états (valide, échéance dans 6 mois, expirée, date de
//      validité non renseignée — jamais « valide » —, remplacée, retirée) ;
//      fin ramenée au 12/03/2029 ; peutIntervenirFluides et
//      peutValiderMiseEnService (A1 / A1 HC seulement, raisons en clair) ;
//      saisie ↔ ligne ; façade .js ;
//   2. pagesEnergie.mjs : page « Habilitations » seulement dans Énergie, admin ;
//   3. migration, lecture du fichier : une table, un bucket, policies et
//      droits attendus, aucune fonction ni SECURITY DEFINER, garde-fou de la
//      policy restrictive de Storage ; retour arrière ;
//   4. migration appliquée sur PostgreSQL embarqué (PGlite) : table (bureau oui,
//      ouvrier / sans fiche / anon non, aucune suppression, contraintes) ;
//      bucket (administrateur : dépôt et lecture ; conducteur, ouvrier : rien ;
//      personne ne modifie ni n'efface) ; policy restrictive étendue sans rien
//      perdre ; garde-fou si un autre bucket a été ajouté entre-temps ;
//      retour arrière ;
//   5. branchement : App.jsx, Navigation.jsx, access.js non touché, page et
//      module de données ; entrée du journal.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  TYPE_FLUIDES, TYPE_ELECTRIQUE, TYPE_AUTRE, CATEGORIES_FLUIDES, CATEGORIES_FLUIDES_ACCEPTEES, CATEGORIES_ELECTRIQUES,
  FIN_AU_PLUS_TARD, DATE_NON_RENSEIGNEE, finValidite, etatHabilitation, peutIntervenirFluides, peutValiderMiseEnService,
  etatElectrique, habilitationsDe, syntheseTechnicien, techniciensAffiches, habilitationVide, depuisLigne, versLigne, erreursSaisie,
  libelleHabilitation,
} from "../src/Energie/habilitations.mjs";
import { PAGE_PARC, PAGE_HABILITATIONS, PAGES_ENERGIE, estPageEnergie, peutOuvrirPageEnergie, rolePagesPourEspace } from "../src/Energie/pagesEnergie.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// Attestations FICTIVES (exemple issu des tests, données fictives).
const A1 = (patch = {}) => ({ id: "h-a1", resource_id: "r1", type: TYPE_FLUIDES, categorie: "A1", numero_attestation: "FICTIF-001", organisme: "ORGANISME FICTIF",
  date_delivrance: "2027-02-15", date_fin_validite: "2029-03-12", statut: "active", ...patch });

// ─── 1. Module pur ──────────────────────────────────────────────────────────
const MODULE = lire("src/Energie/habilitations.mjs");
await test("1. module pur : seul import parcEquipements.mjs, ni horloge ni Supabase ; façade .js", () => {
  const code = sansCommentairesJs(MODULE);
  const imports = [...code.matchAll(/^\s*import\s[^;]*from\s+"([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["./parcEquipements.mjs"]);
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|Date\.UTC|performance\.now|supabase|fetch\(|localStorage|Math\.random/);
  assert.match(lire("src/Energie/habilitations.js"), /^export \* from "\.\/habilitations\.mjs";\s*$/);
});
await test("1. catégories du plan : A1, A1 HC, A2, B, C, D, E, V ; acceptées A1 et A1 HC ; électriques BR, B1V, B2V", () => {
  assert.deepEqual([...CATEGORIES_FLUIDES], ["A1", "A1 HC", "A2", "B", "C", "D", "E", "V"]);
  assert.deepEqual([...CATEGORIES_FLUIDES_ACCEPTEES], ["A1", "A1 HC"]);
  for (const c of ["BR", "B1V", "B2V"]) assert.ok(CATEGORIES_ELECTRIQUES.includes(c));
  assert.equal(libelleHabilitation(A1()), "Aptitude fluides A1");
  assert.equal(libelleHabilitation({ type: TYPE_AUTRE, categorie: "CACES fictif" }), "CACES fictif");
});
await test("1. états : valide, échéance dans 6 mois (relance), expirée le lendemain de la fin, remplacée, retirée", () => {
  const h = A1();
  assert.equal(etatHabilitation(h, "2028-09-11").code, "valide");
  assert.equal(etatHabilitation(h, "2028-09-11").texte, "Valide jusqu'au 12/03/2029");
  assert.equal(etatHabilitation(h, "2028-09-12").code, "echeance", "6 mois avant l'échéance");
  assert.equal(etatHabilitation(h, "2028-09-12").relanceLe, "2028-09-12");
  assert.equal(etatHabilitation(h, "2029-03-12").code, "echeance", "valide le dernier jour");
  assert.equal(etatHabilitation(h, "2029-03-13").code, "expiree");
  assert.match(etatHabilitation(h, "2029-03-13").texte, /^Expirée : fin de validité le 12\/03\/2029/);
  assert.equal(etatHabilitation(A1({ statut: "remplacee" }), "2027-06-01").code, "remplacee");
  assert.equal(etatHabilitation(A1({ statut: "retiree", statut_motif: "Départ fictif" }), "2027-06-01").texte, "Retirée : Départ fictif");
});
await test("1. date de fin non renseignée : « date de validité non renseignée », jamais « valide » ; date du jour inconnue : non calculable", () => {
  const e = etatHabilitation(A1({ date_fin_validite: null }), "2027-06-01");
  assert.equal(e.code, "date_inconnue");
  assert.equal(e.texte.toLowerCase(), DATE_NON_RENSEIGNEE);
  assert.doesNotMatch(e.texte, /valide jusqu/i);
  assert.equal(etatHabilitation(A1(), "").code, "inconnu");
  assert.equal(etatHabilitation(A1(), null).code, "inconnu");
});
await test("1. délivrée à partir du 12/03/2024 (ou date inconnue) : fin ramenée au 12/03/2029 ; plus ancienne : inchangée ; électrique : jamais", () => {
  assert.deepEqual(finValidite(A1({ date_fin_validite: "2032-02-15" })), { date: FIN_AU_PLUS_TARD, plafonnee: true });
  assert.deepEqual(finValidite(A1({ date_delivrance: null, date_fin_validite: "2032-02-15" })), { date: FIN_AU_PLUS_TARD, plafonnee: true });
  assert.deepEqual(finValidite(A1({ date_delivrance: "2024-03-11", date_fin_validite: "2029-03-11" })), { date: "2029-03-11", plafonnee: false });
  assert.deepEqual(finValidite({ type: TYPE_ELECTRIQUE, categorie: "BR", date_delivrance: "2027-01-10", date_fin_validite: "2030-01-10" }), { date: "2030-01-10", plafonnee: false });
  const e = etatHabilitation(A1({ date_fin_validite: "2032-02-15" }), "2029-03-13");
  assert.equal(e.code, "expiree");
  assert.match(e.texte, /fin ramenée au 12\/03\/2029/);
});
await test("1. peutIntervenirFluides : A1 valide oui ; échéance oui avec avertissement ; sinon non avec la raison en clair", () => {
  assert.deepEqual(peutIntervenirFluides([A1()], "2027-06-01").ok, true);
  assert.equal(peutIntervenirFluides([A1({ categorie: "A1 HC" })], "2027-06-01").ok, true);
  const ech = peutIntervenirFluides([A1()], "2029-01-01");
  assert.ok(ech.ok && /échéance le 12\/03\/2029/.test(ech.avertissement));
  const cas = [
    [[], "Intervention fluides impossible : aucune attestation d'aptitude fluides enregistrée."],
    [[{ type: TYPE_ELECTRIQUE, categorie: "BR", statut: "active", date_fin_validite: "2030-01-01" }], "Intervention fluides impossible : aucune attestation d'aptitude fluides enregistrée."],
    [[A1({ categorie: "A2" })], "Intervention fluides impossible : attestation d'aptitude de catégorie A2 ; il faut la catégorie A1 (ou A1 HC)."],
    [[A1({ date_fin_validite: null })], "Intervention fluides impossible : attestation d'aptitude A1 n° FICTIF-001 : date de validité non renseignée."],
    [[A1({ date_fin_validite: "2027-05-31" })], "Intervention fluides impossible : attestation d'aptitude A1 n° FICTIF-001 expirée (fin de validité le 31/05/2027)."],
    [[A1({ statut: "remplacee" })], "Intervention fluides impossible : aucune attestation d'aptitude fluides enregistrée."],
    [[A1({ statut: "retiree", statut_motif: "x" })], "Intervention fluides impossible : aucune attestation d'aptitude fluides enregistrée."],
  ];
  for (const [habs, raison] of cas) {
    const r = peutIntervenirFluides(habs, "2027-06-01");
    assert.equal(r.ok, false);
    assert.equal(r.raison, raison);
  }
  assert.equal(peutIntervenirFluides([A1()], "").raison, "Intervention fluides impossible : date de l'intervention inconnue.");
  assert.equal(peutIntervenirFluides(null, "2027-06-01").ok, false);
});
await test("1. peutIntervenirFluides : la meilleure attestation compte (une expirée + une valide = oui)", () => {
  const habs = [A1({ id: "old", date_delivrance: "2024-01-01", date_fin_validite: "2027-01-01" }), A1({ id: "new" })];
  const r = peutIntervenirFluides(habs, "2027-06-01");
  assert.ok(r.ok);
  assert.equal(r.habilitation.id, "new");
  assert.ok(peutIntervenirFluides([A1({ categorie: "A2" }), A1()], "2027-06-01").ok);
});
await test("1. peutValiderMiseEnService : même règle, libellé de la mise en service", () => {
  assert.ok(peutValiderMiseEnService([A1()], "2027-06-01").ok);
  assert.equal(peutValiderMiseEnService([A1({ date_fin_validite: "2027-05-31" })], "2027-06-01").raison,
    "Validation de la mise en service impossible : attestation d'aptitude A1 n° FICTIF-001 expirée (fin de validité le 31/05/2027).");
  assert.equal(peutValiderMiseEnService([], "2027-06-01").raison, "Validation de la mise en service impossible : aucune attestation d'aptitude fluides enregistrée.");
});
await test("1. habilitation électrique : BR / B1V / B2V préférées ; absente dite comme telle ; synthèse", () => {
  const habs = [{ type: TYPE_ELECTRIQUE, categorie: "B0", statut: "active", date_fin_validite: "2030-01-01" },
    { type: TYPE_ELECTRIQUE, categorie: "BR", statut: "active", date_fin_validite: null }];
  const e = etatElectrique(habs, "2027-06-01");
  assert.equal(e.h.categorie, "BR");
  assert.equal(e.etat.code, "date_inconnue");
  assert.equal(etatElectrique([], "2027-06-01"), null);
  const syn = syntheseTechnicien([A1()], "2027-06-01");
  assert.ok(syn.fluides.ok);
  assert.equal(syn.electrique.code, "absente");
});
await test("1. listes : attestations d'un collaborateur (actives d'abord) ; techniciens = personnes actives + toute ressource qui a une attestation", () => {
  const liste = [A1({ id: "a", statut: "remplacee" }), A1({ id: "b", resource_id: "r2" }), A1({ id: "c" })];
  assert.deepEqual(habilitationsDe(liste, "r1").map((h) => h.id), ["c", "a"]);
  const res = [ // ressources FICTIVES
    { id: "r1", nom_planning: "Zoé fictive", kind: "personne", actif: true },
    { id: "r2", nom_planning: "Ancien fictif", kind: "personne", actif: false },
    { id: "r3", nom_planning: "Inactif fictif", kind: "personne", actif: false },
    { id: "r4", nom_planning: "Externe", kind: "prestataire", actif: true },
  ];
  assert.deepEqual(techniciensAffiches(res, liste).map((r) => r.id), ["r2", "r1"]);
  assert.deepEqual(techniciensAffiches(null, null), []);
});
await test("1. saisie ↔ ligne, erreurs de saisie (catégorie, dates, 12/03/2029, motif du retrait)", () => {
  const ligne = versLigne({ ...habilitationVide("r1"), numero_attestation: " FICTIF-9 ", date_delivrance: "2027-02-01", date_fin_validite: "2029-03-12" });
  assert.equal(ligne.categorie, "A1");
  assert.equal(ligne.numero_attestation, "FICTIF-9");
  assert.equal(ligne.organisme, null, "vide = null");
  assert.equal(ligne.statut, "active");
  assert.equal(ligne.remplacee_par, null);
  assert.deepEqual(versLigne(depuisLigne(ligne)), ligne, "aller-retour stable");
  assert.deepEqual(erreursSaisie(habilitationVide("r1")), []);
  assert.deepEqual(erreursSaisie(habilitationVide("")), ["collaborateur"]);
  assert.ok(erreursSaisie({ ...habilitationVide("r1"), categorie: "I" })[0].startsWith("catégorie d'aptitude"));
  assert.deepEqual(erreursSaisie({ ...habilitationVide("r1", TYPE_AUTRE) }), ["intitulé de l'habilitation"]);
  assert.deepEqual(erreursSaisie({ ...habilitationVide("r1"), date_delivrance: "2027-02-01", date_fin_validite: "2027-01-01" }), ["fin de validité antérieure à la délivrance"]);
  assert.deepEqual(erreursSaisie({ ...habilitationVide("r1"), date_delivrance: "2027-02-01", date_fin_validite: "2032-02-01" }),
    ["fin de validité au plus tard le 12/03/2029 (attestation délivrée après le 12/03/2024)"]);
  assert.deepEqual(erreursSaisie({ ...habilitationVide("r1", TYPE_ELECTRIQUE), date_delivrance: "2027-02-01", date_fin_validite: "2032-02-01" }), []);
  assert.deepEqual(erreursSaisie({ ...habilitationVide("r1"), statut: "retiree" }), ["motif du retrait"]);
  const retiree = versLigne({ ...habilitationVide("r1"), statut: "active", statut_motif: "oublié", remplacee_par: "x" });
  assert.equal(retiree.statut_motif, null);
  assert.equal(retiree.remplacee_par, null);
});

// ─── 2. Page propre à Énergie ───────────────────────────────────────────────
await test("2. page « Habilitations » : admin dans Énergie seulement ; jamais dans Rénovation ; ajoutée au menu de l'espace", () => {
  assert.equal(PAGE_HABILITATIONS, "energie-habilitations");
  assert.ok(PAGES_ENERGIE.some((p) => p.id === PAGE_HABILITATIONS && p.label === "Habilitations"));
  assert.equal(PAGES_ENERGIE[0].id, PAGE_PARC);
  assert.ok(estPageEnergie(PAGE_HABILITATIONS));
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_HABILITATIONS, "energie"), true);
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_HABILITATIONS, "renovation"), false);
  for (const r of ["conducteur", "commercial", "comptable", "charge_affaires", "ouvrier", "super_admin", "", null]) {
    assert.equal(peutOuvrirPageEnergie(r, PAGE_HABILITATIONS, "energie"), false, `rôle ${r}`);
  }
  const enBase = { admin: ["dashboard"], conducteur: ["dashboard", PAGE_HABILITATIONS] }; // configuration fictive
  assert.ok(rolePagesPourEspace(enBase, "energie").admin.includes(PAGE_HABILITATIONS));
  assert.ok(!rolePagesPourEspace(enBase, "energie").conducteur.includes(PAGE_HABILITATIONS));
  assert.ok(!rolePagesPourEspace(enBase, "renovation").conducteur.includes(PAGE_HABILITATIONS));
  assert.ok(!rolePagesPourEspace(enBase, "renovation").admin.includes(PAGE_HABILITATIONS));
});

// ─── 3. Migration : lecture du fichier ──────────────────────────────────────
const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /^\d{14}_energie_habilitations\.sql$/.test(f));
const MIGRATION = fichiers.length === 1 ? lire(`supabase/migrations/${fichiers[0]}`) : "";
const ROLLBACK = lire("sql/202612_energie_habilitations_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
const BUCKETS_AVANT = ["chantier-documents", "invest-documents", "photos", "securite-confidentiel", "securite-preuves", "invest-opportunites"];
await test("3. une seule migration <horodatage>_energie_habilitations.sql, postérieure au parc d'équipements", () => {
  assert.equal(fichiers.length, 1);
  const parc = readdirSync(join(racine, "supabase/migrations")).find((f) => /_energie_parc_equipements\.sql$/.test(f));
  assert.ok(parc && fichiers[0] > parc);
});
await test("3. créations : une table, un bucket, deux index, un déclencheur ; aucune fonction ; rien supprimé hors policy restrictive recréée", () => {
  assert.deepEqual([...sql.matchAll(/create table ([\w.]+)/g)].map((m) => m[1]), ["public.energie_habilitations"]);
  assert.doesNotMatch(sql, /create (or replace )?function|security definer|create (or replace )?view/);
  assert.doesNotMatch(sql, /drop table|drop function|truncate|alter table (?!public\.energie_habilitations enable row level security)/);
  assert.doesNotMatch(sql, /\bdelete from\b|\bupdate (public|storage)\./);
  assert.deepEqual([...sql.matchAll(/drop policy if exists ([\w"]+) on ([\w.]+)/g)].map((m) => `${m[1]} ${m[2]}`), ["profero_collaborateurs_seulement storage.objects"]);
  assert.equal([...sql.matchAll(/insert into storage\.buckets/g)].length, 1);
  assert.match(sql, /values \('energie-habilitations', 'energie-habilitations', false, 10485760, array\['application\/pdf', 'image\/jpeg', 'image\/png'\]\)/);
  assert.doesNotMatch(sql, /on conflict/, "bucket existant : la migration s'arrête (garde-fou), pas d'insertion silencieuse");
  assert.match(sql, /references public\.planning_resources\(id\) on delete restrict/);
  assert.match(sql, /execute function public\.set_updated_at\(\)/);
});
await test("3. table : RLS, RESTRICTIVE profero_collaborateurs_seulement, policy bureau ; droits sans DELETE ; rien pour anon", () => {
  assert.match(sql, /alter table public\.energie_habilitations enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.energie_habilitations as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(sql, /create policy "habilitations bureau" on public\.energie_habilitations for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  const grants = [...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]);
  assert.deepEqual(grants, ["revoke all on public.energie_habilitations from anon, authenticated;", "grant select, insert, update on public.energie_habilitations to authenticated;"]);
  assert.doesNotMatch(sql, /to anon\b/);
});
await test("3. bucket : lecture et dépôt administrateurs (is_admin) seulement ; ni modification ni suppression ; restrictive = avant + energie-habilitations", () => {
  const surObjets = [...sql.matchAll(/create policy ("[^"]+"|\w+) on storage\.objects (as restrictive )?for (\w+)/g)].map((m) => `${m[1]} ${m[3]}`);
  assert.deepEqual(surObjets, ['"energie habilitations admin lecture" select', '"energie habilitations admin ajout" insert', "profero_collaborateurs_seulement all"]);
  assert.match(sql, /for select to authenticated using \(bucket_id = 'energie-habilitations' and \(select public\.is_admin\(\)\)\);/);
  assert.match(sql, /for insert to authenticated with check \(bucket_id = 'energie-habilitations' and \(select public\.is_admin\(\)\)\);/);
  const liste = `(${[...BUCKETS_AVANT, "energie-habilitations"].map((b) => `'${b}'`).join(", ")})`;
  assert.ok(sql.includes(`using (bucket_id not in ${liste} or (select public.est_collaborateur_actif()))`));
  assert.ok(sql.includes(`with check (bucket_id not in ${liste} or (select public.est_collaborateur_actif()))`));
  assert.match(sql, /array\['chantier-documents', 'invest-documents', 'invest-opportunites', 'photos', 'securite-confidentiel', 'securite-preuves'\]::text\[\]/, "garde-fou : liste exacte attendue");
});
await test("3. retour arrière : policy restrictive remise à l'état précédent, bucket et table retirés", () => {
  const r = sansCommentairesSql(ROLLBACK).toLowerCase().replace(/\s+/g, " ");
  const liste = `(${BUCKETS_AVANT.map((b) => `'${b}'`).join(", ")})`;
  assert.ok(r.includes(`using (bucket_id not in ${liste} or (select public.est_collaborateur_actif()))`));
  assert.match(r, /delete from storage\.buckets where id = 'energie-habilitations'/);
  assert.match(r, /drop table if exists public\.energie_habilitations/);
});

// ─── 4. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch (e) {
  console.error("ÉCHEC PGlite introuvable : npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8");
  process.exitCode = 1;
}
const listeSql = (l) => l.map((b) => `'${b}'`).join(", ");
const PREPARATION = (bucketsRestrictive) => `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema storage;
  grant usage on schema auth, public, storage to anon, authenticated, service_role;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  -- Simplifications de test : la production lit public.utilisateurs ; ici le jeton fictif dit qui est qui.
  create function public.est_collaborateur_actif() returns boolean language sql stable as $$
    select coalesce((auth.jwt() ->> 'collaborateur')::boolean, false) $$;
  create function public.est_ouvrier() returns boolean language sql stable as $$
    select coalesce(auth.jwt() ->> 'role_metier', '') = 'ouvrier' $$;
  create function public.is_admin() returns boolean language sql stable as $$
    select coalesce(auth.jwt() ->> 'role_metier', '') = 'admin' $$;
  create function public.set_updated_at() returns trigger language plpgsql as $$
    begin new.updated_at = now(); return new; end; $$;
  grant execute on function public.est_collaborateur_actif(), public.est_ouvrier(), public.is_admin() to authenticated;
  create table public.planning_resources (id uuid primary key default gen_random_uuid(), nom text not null, nom_planning text not null, kind text not null, actif boolean not null default true);
  alter table public.planning_resources enable row level security;
  create policy lecture on public.planning_resources for select to authenticated using (true);
  grant select on public.planning_resources to authenticated;
  insert into public.planning_resources (id, nom, nom_planning, kind) values
    ('00000000-0000-0000-0000-0000000000e1', 'Technicien fictif', 'Tech fictif', 'personne'),
    ('00000000-0000-0000-0000-0000000000e2', 'Autre fictif', 'Autre fictif', 'personne');
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text);
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated, anon;
  insert into storage.buckets (id, name, public) select b, b, b = 'photos' from unnest(array[${listeSql(BUCKETS_AVANT)}, 'notes-ouvriers']) b;
  create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
    using (bucket_id not in (${listeSql(bucketsRestrictive)}) or (select public.est_collaborateur_actif()))
    with check (bucket_id not in (${listeSql(bucketsRestrictive)}) or (select public.est_collaborateur_actif()));
  create policy "photos tous" on storage.objects for all to authenticated using (bucket_id = 'photos') with check (bucket_id = 'photos');
`;
if (PGlite) {
  const db = new PGlite();
  await db.exec(PREPARATION(BUCKETS_AVANT));
  const empreinte = async () => JSON.stringify((await db.query(`
    select 'table' k, s.nspname || '.' || c.relname n, c.relrowsecurity::text || coalesce(c.relacl::text, '') d from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname in ('public','auth','storage') and c.relkind = 'r' and c.relname <> 'energie_habilitations'
    union all select 'policy', schemaname || '.' || tablename || '.' || policyname, permissive || cmd || coalesce(qual,'') || coalesce(with_check,'') from pg_policies
     where tablename <> 'energie_habilitations' and not (tablename = 'objects' and (policyname = 'profero_collaborateurs_seulement' or policyname like 'energie habilitations%'))
    union all select 'fonction', p.proname, md5(p.prosrc) || p.prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname in ('public','auth')
    union all select 'bucket', id, coalesce(public::text, '') from storage.buckets where id <> 'energie-habilitations'
    order by 1, 2`)).rows);
  const avant = await empreinte();
  await db.exec(MIGRATION);

  const JETONS = {
    admin: { collaborateur: true, role_metier: "admin" },
    conducteur: { collaborateur: true, role_metier: "conducteur" },
    ouvrier: { collaborateur: true, role_metier: "ouvrier" },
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
  const TECH = "00000000-0000-0000-0000-0000000000e1";
  const COLS_INSERT = Object.keys(versLigne(habilitationVide(TECH)));
  const inserer = (qui, saisie) => {
    const l = versLigne(saisie);
    return en(qui, `insert into public.energie_habilitations (${COLS_INSERT.join(", ")}) values (${COLS_INSERT.map((_, i) => `$${i + 1}`).join(", ")}) returning *`,
      COLS_INSERT.map((k) => l[k]));
  };

  await test("4. table créée, RLS, policies et droits conformes ; aucune fonction SECURITY DEFINER", async () => {
    const t = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = 'energie_habilitations'`)).rows[0];
    assert.ok(t && t.relrowsecurity);
    assert.doesNotMatch(t.acl, /(^|[{,])anon=/);
    assert.equal(t.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "arw");
    const pol = (await db.query(`select policyname, permissive, cmd from pg_policies where tablename = 'energie_habilitations' order by 1`)).rows;
    assert.deepEqual(pol, [{ policyname: "habilitations bureau", permissive: "PERMISSIVE", cmd: "ALL" }, { policyname: "profero_collaborateurs_seulement", permissive: "RESTRICTIVE", cmd: "ALL" }]);
    assert.equal((await db.query(`select count(*)::int n from pg_proc where prosecdef`)).rows[0].n, 0);
  });
  await test("4. objets existants (tables, droits, policies, fonctions, buckets) inchangés", async () => {
    assert.equal(await empreinte(), avant);
  });
  await test("4. policy restrictive de Storage : les six buckets d'avant + energie-habilitations", async () => {
    const r = (await db.query(`select qual, with_check from pg_policies where tablename = 'objects' and policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE'`)).rows[0];
    for (const b of [...BUCKETS_AVANT, "energie-habilitations"]) {
      assert.ok(r.qual.includes(`'${b}'`) && r.with_check.includes(`'${b}'`), `bucket ${b} couvert`);
    }
    const b = (await db.query(`select public, file_size_limit::int l, allowed_mime_types::text m from storage.buckets where id = 'energie-habilitations'`)).rows[0];
    assert.deepEqual(b, { public: false, l: 10485760, m: "{application/pdf,image/jpeg,image/png}" });
  });
  await test("4. bureau (admin, conducteur) : ajoute, relit, modifie, remplace, retire (données fictives)", async () => {
    const a = (await inserer("admin", { ...habilitationVide(TECH), numero_attestation: "FICTIF-001", organisme: "ORGANISME FICTIF",
      date_delivrance: "2027-02-15", date_fin_validite: "2029-03-12", justificatif_chemin: `${TECH}/2027-02-15_fictif.pdf`, justificatif_nom: "fictif.pdf" })).rows[0];
    assert.equal(a.statut, "active");
    const lues = (await en("conducteur", `select * from public.energie_habilitations`)).rows;
    assert.equal(lues.length, 1);
    assert.ok(peutIntervenirFluides(lues.map((l) => ({ ...l, date_delivrance: "2027-02-15", date_fin_validite: "2029-03-12" })), "2027-06-01").ok, "ligne relue → peut intervenir");
    const b = (await inserer("conducteur", { ...habilitationVide(TECH), numero_attestation: "FICTIF-002", date_delivrance: "2028-01-10", date_fin_validite: "2029-03-12" })).rows[0];
    await en("admin", `update public.energie_habilitations set statut = 'remplacee', remplacee_par = $1, statut_le = '2028-01-10' where id = $2`, [b.id, a.id]);
    await en("admin", `update public.energie_habilitations set statut = 'retiree', statut_motif = 'Départ fictif', statut_le = '2028-06-01' where id = $1`, [b.id]);
    await inserer("admin", { ...habilitationVide(TECH, TYPE_ELECTRIQUE), date_delivrance: "2027-01-10", date_fin_validite: "2030-01-10" });
  });
  await test("4. contraintes : collaborateur, catégories par type, dates, 12/03/2029, motif, remplacement, rangement du justificatif", async () => {
    const ins = (cols, vals) => `insert into public.energie_habilitations (${cols}) values (${vals})`;
    await refuse("admin", ins("type, categorie", "'aptitude_fluides', 'A1'"));
    await refuse("admin", ins("resource_id, type, categorie", `'00000000-0000-0000-0000-00000000dead', 'aptitude_fluides', 'A1'`));
    await refuse("admin", ins("resource_id, type, categorie", `'${TECH}', 'aptitude_fluides', 'I'`));
    await refuse("admin", ins("resource_id, type, categorie", `'${TECH}', 'aptitude_fluides', null`));
    await refuse("admin", ins("resource_id, type, categorie", `'${TECH}', 'habilitation_electrique', 'A1'`));
    await refuse("admin", ins("resource_id, type, categorie", `'${TECH}', 'autre', '  '`));
    await refuse("admin", ins("resource_id, type, categorie", `'${TECH}', 'medical', 'x'`));
    await refuse("admin", ins("resource_id, type, categorie, date_delivrance, date_fin_validite", `'${TECH}', 'aptitude_fluides', 'A1', '2027-02-01', '2027-01-01'`));
    await refuse("admin", ins("resource_id, type, categorie, date_delivrance, date_fin_validite", `'${TECH}', 'aptitude_fluides', 'A1', '2027-02-01', '2032-02-01'`));
    await refuse("admin", ins("resource_id, type, categorie, date_fin_validite", `'${TECH}', 'aptitude_fluides', 'A1', '2032-02-01'`));
    await en("admin", ins("resource_id, type, categorie, date_delivrance, date_fin_validite", `'${TECH}', 'aptitude_fluides', 'A2', '2023-05-01', '2029-05-01'`));
    await en("admin", ins("resource_id, type, categorie, date_delivrance, date_fin_validite", `'${TECH}', 'habilitation_electrique', 'B2V', '2027-02-01', '2032-02-01'`));
    await refuse("admin", ins("resource_id, type, categorie, statut", `'${TECH}', 'aptitude_fluides', 'A1', 'retiree'`));
    await refuse("admin", ins("resource_id, type, categorie, statut", `'${TECH}', 'aptitude_fluides', 'A1', 'supprimee'`));
    const autre = (await en("admin", `select id from public.energie_habilitations limit 1`)).rows[0].id;
    await refuse("admin", ins("resource_id, type, categorie, remplacee_par", `'${TECH}', 'aptitude_fluides', 'A1', '${autre}'`));
    await refuse("admin", ins("resource_id, type, categorie, justificatif_chemin", `'${TECH}', 'aptitude_fluides', 'A1', '00000000-0000-0000-0000-0000000000e2/x.pdf'`));
    await refuse("postgres", `delete from public.planning_resources where id = '${TECH}'`);
  });
  await test("4. aucune suppression, même pour le bureau", async () => {
    await refuse("admin", `delete from public.energie_habilitations`);
    await refuse("admin", `truncate public.energie_habilitations`);
  });
  await test("4. ouvrier, compte sans fiche collaborateur, anon : aucun accès à la table", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      assert.equal((await en(qui, `select id from public.energie_habilitations`)).rows.length, 0, `${qui} : ne voit rien`);
      await refuse(qui, `insert into public.energie_habilitations (resource_id, type, categorie) values ('${TECH}', 'aptitude_fluides', 'A1')`);
      assert.equal((await en(qui, `update public.energie_habilitations set organisme = 'piraté' returning id`)).rows.length, 0);
    }
    await refuse("anon", `select id from public.energie_habilitations`);
  });
  await test("4. justificatifs : l'administrateur dépose et lit ; conducteur, ouvrier, sans fiche, anon : rien ; personne ne modifie ni n'efface", async () => {
    const chemin = `${TECH}/2027-02-15_fictif.pdf`;
    await en("admin", `insert into storage.objects (bucket_id, name) values ('energie-habilitations', $1)`, [chemin]);
    assert.equal((await en("admin", `select name from storage.objects where bucket_id = 'energie-habilitations'`)).rows.length, 1);
    for (const qui of ["conducteur", "ouvrier", "sans_fiche", "anon"]) {
      assert.equal((await en(qui, `select name from storage.objects where bucket_id = 'energie-habilitations'`)).rows.length, 0, `${qui} : ne lit rien`);
      await refuse(qui, `insert into storage.objects (bucket_id, name) values ('energie-habilitations', $1)`, [`${TECH}/autre.pdf`]);
    }
    assert.equal((await en("admin", `update storage.objects set name = 'ecrase.pdf' where bucket_id = 'energie-habilitations' returning id`)).rows.length, 0, "aucune modification");
    assert.equal((await en("admin", `delete from storage.objects where bucket_id = 'energie-habilitations' returning id`)).rows.length, 0, "aucune suppression");
    assert.equal((await en("postgres", `select count(*)::int n from storage.objects where bucket_id = 'energie-habilitations'`)).rows[0].n, 1);
  });
  await test("4. buckets existants : photos toujours ouvert aux collaborateurs, fermé aux comptes sans fiche (règle commune conservée)", async () => {
    await en("conducteur", `insert into storage.objects (bucket_id, name) values ('photos', 'chantiers/fictif.jpg')`);
    await refuse("sans_fiche", `insert into storage.objects (bucket_id, name) values ('photos', 'chantiers/fictif2.jpg')`);
  });
  await test("4. retour arrière : table, bucket et policies retirés ; existant identique", async () => {
    await db.exec(`delete from storage.objects where bucket_id = 'energie-habilitations'; delete from storage.objects where bucket_id = 'photos';`);
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select count(*)::int n from pg_class where relname like 'energie_habilitations%'`)).rows[0].n, 0);
    assert.equal((await db.query(`select count(*)::int n from storage.buckets where id = 'energie-habilitations'`)).rows[0].n, 0);
    assert.equal(await empreinte(), avant);
    const r = (await db.query(`select qual from pg_policies where tablename = 'objects' and policyname = 'profero_collaborateurs_seulement'`)).rows[0];
    assert.ok(!r.qual.includes("energie-habilitations") && BUCKETS_AVANT.every((b) => r.qual.includes(`'${b}'`)));
  });

  await test("4. garde-fou : si un autre bucket a été ajouté à la règle commune entre-temps, la migration s'arrête sans rien changer", async () => {
    const db2 = new PGlite();
    await db2.exec(PREPARATION([...BUCKETS_AVANT, "energie-photos-fictif"]));
    await db2.exec(`insert into storage.buckets (id, name, public) values ('energie-photos-fictif', 'energie-photos-fictif', false)`);
    await assert.rejects(db2.exec(MIGRATION), /ne couvre pas exactement les six buckets attendus/);
    assert.equal((await db2.query(`select count(*)::int n from pg_class where relname = 'energie_habilitations'`)).rows[0].n, 0);
    assert.equal((await db2.query(`select count(*)::int n from storage.buckets where id = 'energie-habilitations'`)).rows[0].n, 0);
    const r = (await db2.query(`select qual from pg_policies where tablename = 'objects' and policyname = 'profero_collaborateurs_seulement'`)).rows[0];
    assert.ok(r.qual.includes("energie-photos-fictif"), "le bucket ajouté entre-temps reste couvert");
    await db2.close();
  });
}

// ─── 5. Branchement ─────────────────────────────────────────────────────────
await test("5. App.jsx : page rendue seulement si canAccess (règle des pages propres à Énergie)", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /import \{[^}]*\bPAGE_HABILITATIONS\b[^}]*\} from "\.\/Energie\/pagesEnergie\.js";/);
  assert.match(app, /const PageHabilitations\s*= lazy\(\(\) => import\("\.\/Energie\/PageHabilitations"\)\);/);
  assert.match(app, /\{p===PAGE_HABILITATIONS\s*&& \(canAccess\(role,PAGE_HABILITATIONS\)\s*\? <PageHabilitations T=\{T\} profil=\{profil\}\/> : <AccesRefuse T=\{T\} page=\{PAGE_HABILITATIONS\}\/>\)\}/);
  assert.equal([...app.matchAll(/<PageHabilitations\b/g)].length, 1);
  assert.match(app, /const canAccess = \(r, p\) => estPageEnergie\(p\)\s*\? peutOuvrirPageEnergie\(r, p, espace\)/);
});
await test("5. Navigation.jsx : entrée « Habilitations » dans les deux menus (filtrés par rolePages, donc absente de Rénovation)", () => {
  const nav = lire("src/Renovation/Navigation.jsx");
  assert.match(nav, /\{ id:"energie-habilitations", icon:ShieldCheck, label:"Habilit\.", longLabel:"Habilitations"\s*\}/);
  assert.match(nav, /\{ id:"energie-habilitations", icon:ShieldCheck, label:"Habilitations" \}/);
});
await test("5. access.js non touché ; page sans accès direct à la base ; module de données sans suppression ni écrasement", () => {
  assert.doesNotMatch(lire("src/access.js"), /energie|habilitation/i);
  const page = lire("src/Energie/PageHabilitations.jsx");
  assert.match(page, /TITRE_PAGE_HABILITATIONS = "Habilitations"/);
  assert.doesNotMatch(sansCommentairesJs(page), /supabase/);
  assert.match(page, /syntheseTechnicien\(siennes, aujourdhui\)/);
  assert.match(page, /dateDuJour\(\)/);
  const donnees = sansCommentairesJs(lire("src/Energie/habilitationsDonnees.js"));
  assert.match(donnees, /TABLE_HABILITATIONS = "energie_habilitations"/);
  assert.match(donnees, /BUCKET_HABILITATIONS = "energie-habilitations"/);
  assert.doesNotMatch(donnees, /\.delete\(|\.upsert\(|\.remove\(|upsert: true/);
  assert.match(donnees, /upsert: false/);
  assert.match(donnees, /if \(updatedAt\) q = q\.eq\("updated_at", updatedAt\);/);
  assert.match(donnees, /from\("planning_resources"\)/);
});
await test("5. entrée du journal des mises à jour", async () => {
  const { JOURNAL_MAJ } = await import(pathToFileURL(join(racine, "src/Renovation/journalMaj.js")).href);
  const e = JOURNAL_MAJ.find((x) => x.titre === "Profero Énergie : fiche compétences des techniciens (habilitations)");
  assert.ok(e && e.type === "nouveaute" && e.date === "2026-12-17" && e.quoi && e.comment);
  assert.deepEqual(e.pages, [{ id: "energie-habilitations", label: "Habilitations" }]);
});

if (process.exitCode) console.error(`verif-energie-habilitations : ÉCHEC`);
else console.log(`verif-energie-habilitations : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
