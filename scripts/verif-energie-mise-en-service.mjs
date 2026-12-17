#!/usr/bin/env node
// Profero Énergie, tâche 4 — fiche de mise en service clim (saisie, sans
// signature). docs/projets/profero-energie.md, étape 4.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-mise-en-service.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici) :
//   1. module pur miseEnServiceClim.mjs : pas d'import, pas d'horloge ; fiche
//      vide ; charge totale (non renseigné ≠ 0) ; champs manquants ;
//      conversion saisie ↔ ligne ; liste des techniciens ; façade .js ;
//   2. migration, lecture du fichier : une seule table créée, rien supprimé
//      ni modifié d'existant, aucune fonction créée ni SECURITY DEFINER,
//      clé chantier en restrict, policy profero_collaborateurs_seulement ;
//   3. migration appliquée sur PostgreSQL embarqué (PGlite) : RLS, policy
//      RESTRICTIVE, policy bureau, droits (rien pour anon, pas de DELETE),
//      accès bureau oui / ouvrier, compte sans fiche, anon non ; objets
//      existants inchangés ; retour arrière ;
//   4. branchement : bloc affiché dans la fiche chantier seulement pour un
//      chantier clim ; module de données séparé ; access.js non touché ;
//   5. entrée du journal des mises à jour.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  ficheVide, uniteVide, lireNombre, chargeTotale, champsManquants, texteAComplete, versLigne, depuisLigne,
  listeTechniciens, attestationCapaciteDepuisConfig, alerteEtancheite, resumeFiche, CLE_ATTESTATION_CAPACITE,
} from "../src/Renovation/miseEnServiceClim.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// Fiche complète FICTIVE (aucune donnée réelle).
function ficheFictiveComplete() {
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
  return f;
}

// Les 4 photos obligatoires (pôle Énergie, tâche 2.1) : références FICTIVES,
// aucun fichier réel. La base de la tâche 4 n'a pas la colonne photos : on ne
// les ajoute que pour les contrôles de champs manquants.
const ID_FICHE_FICTIVE = "11111111-1111-4111-8111-111111111111";
const avecPhotos = (f) => ({ ...f, photos: ["unite_exterieure", "unites_interieures", "tirage_vide", "plaque_etiquette"]
  .map((emplacement) => ({ emplacement, path: `mises-en-service-clim/${ID_FICHE_FICTIVE}/${emplacement}-1.jpg`, nom: "photo-fictive.jpg" })) });

// ─── 1. Module pur ──────────────────────────────────────────────────────────
const MODULE = lire("src/Renovation/miseEnServiceClim.mjs");
await test("1. module pur : aucun import, aucune horloge, aucun accès Supabase ; façade .js", () => {
  const code = sansCommentairesJs(MODULE);
  assert.doesNotMatch(code, /^\s*import\s/m, "aucun import");
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|performance\.now|supabase|fetch\(|localStorage|Math\.random/, "ni horloge, ni réseau, ni hasard");
  assert.match(lire("src/Renovation/miseEnServiceClim.js"), /export \* from "\.\/miseEnServiceClim\.mjs";/);
});
await test("1. fiche vide : brouillon, une unité extérieure et une intérieure, rien d'inventé", () => {
  const f = ficheVide();
  assert.equal(f.statut, "brouillon");
  assert.deepEqual(f.unites.map((u) => u.type), ["exterieure", "interieure"]);
  assert.equal(f.fluide.charge_usine_kg, "");
  assert.equal(f.etancheite.methode, "azote");
  assert.equal(f.tirage_vide.unite, "mbar");
  assert.equal(f.technicien.attestation_capacite_entreprise, "", "sans configuration : vide (à renseigner)");
  assert.equal(ficheVide({ attestationCapacite: " CAP-FICTIVE " }).technicien.attestation_capacite_entreprise, "CAP-FICTIVE", "préremplie depuis la configuration");
  assert.equal(attestationCapaciteDepuisConfig({ nom: "Société fictive" }), "", "clé absente : rien");
  assert.equal(attestationCapaciteDepuisConfig({ [CLE_ATTESTATION_CAPACITE]: "CAP-FICTIVE" }), "CAP-FICTIVE");
  assert.equal(attestationCapaciteDepuisConfig(null), "");
});
await test("1. nombres : vide ou illisible = non renseigné (null), jamais 0", () => {
  assert.equal(lireNombre(""), null);
  assert.equal(lireNombre(null), null);
  assert.equal(lireNombre("abc"), null);
  assert.equal(lireNombre("0"), 0);
  assert.equal(lireNombre("1,25"), 1.25);
  assert.equal(lireNombre(" 2.5 "), 2.5);
});
await test("1. charge totale : calculée seulement si charge usine ET complément sont saisis", () => {
  assert.deepEqual(chargeTotale({ charge_usine_kg: "1,2", complement_kg: "0,35" }).kg, 1.55);
  assert.equal(chargeTotale({ charge_usine_kg: "1,2", complement_kg: "0,35" }).texte, "1,55 kg");
  assert.equal(chargeTotale({ charge_usine_kg: "1.2", complement_kg: "0" }).kg, 1.2, "complément 0 saisi : total calculé");
  const sansComplement = chargeTotale({ charge_usine_kg: "1.2", complement_kg: "" });
  assert.equal(sansComplement.kg, null, "complément non saisi : total non renseigné, pas 1,2");
  assert.match(sansComplement.texte, /^non renseignée \(complément de charge à saisir\)$/);
  const rien = chargeTotale({});
  assert.equal(rien.kg, null);
  assert.match(rien.texte, /charge usine et complément de charge/);
  assert.notEqual(rien.texte, "0 kg");
});
await test("1. champs manquants : fiche vide → tout est listé ; fiche fictive complète → rien", () => {
  const vide = champsManquants(ficheVide());
  for (const attendu of ["date d'intervention", "unité extérieure 1 : marque, modèle, numéro de série", "unité intérieure 1 : marque, modèle, numéro de série, pièce desservie",
    "type de fluide", "charge usine (kg)", "pression de l'essai d'étanchéité (bar)", "résultat de l'essai d'étanchéité", "vide atteint (mbar)",
    "durée du tirage au vide (min)", "technicien", "n° d'attestation d'aptitude du technicien", "n° d'attestation de capacité de l'entreprise"]) {
    assert.ok(vide.includes(attendu), `manque listé : ${attendu}`);
  }
  assert.ok(vide.some((m) => m.startsWith("complément de charge")));
  assert.ok(vide.some((m) => m.startsWith("mesures de fonctionnement")));
  assert.match(texteAComplete(ficheVide()), /^À compléter avant signature : date d'intervention ; /);
  const complete = avecPhotos(ficheFictiveComplete());
  assert.deepEqual(champsManquants(complete), []);
  assert.match(texteAComplete(complete), /^Fiche complète/);
});
await test("1. champs manquants : cas particuliers (fluide « autre », unités, mesures entamées, pièce extérieure)", () => {
  const f = avecPhotos(ficheFictiveComplete());
  f.fluide.type = "autre";
  assert.ok(champsManquants(f).includes("précision du fluide (« autre »)"));
  f.fluide.precision = "R454B fictif";
  assert.deepEqual(champsManquants(f), []);
  f.unites = f.unites.filter((u) => u.type === "exterieure");
  assert.ok(champsManquants(f).includes("au moins une unité intérieure"), "sans unité intérieure");
  const g = ficheFictiveComplete();
  g.mesures.chaud.soufflage_c = "35";
  assert.ok(champsManquants(g).includes("mesure en chaud : température de reprise"), "mesure en chaud entamée");
  const h = avecPhotos(ficheFictiveComplete());
  h.mesures.froid = { soufflage_c: "", reprise_c: "" };
  assert.ok(champsManquants(h).some((m) => m.startsWith("mesures de fonctionnement")), "aucune mesure");
  h.mesures.chaud = { soufflage_c: "35", reprise_c: "20" };
  assert.deepEqual(champsManquants(h), [], "mesures en chaud seulement : suffit");
  const k = ficheFictiveComplete();
  k.tirage_vide = { valeur: "", unite: "Pa", duree_min: "20" };
  assert.ok(champsManquants(k).includes("vide atteint (Pa)"), "unité affichée");
  assert.equal(alerteEtancheite(ficheFictiveComplete()), null);
  const n = ficheFictiveComplete(); n.etancheite.resultat = "non_ok";
  assert.match(alerteEtancheite(n), /non OK/);
});
await test("1. conversion saisie → ligne → saisie : nombres en nombre ou null, aucun 0 inventé", () => {
  const ligne = versLigne(ficheFictiveComplete());
  assert.equal(ligne.date_intervention, "2026-12-17");
  assert.equal(ligne.fluide.charge_usine_kg, 1.2);
  assert.equal(ligne.fluide.complement_kg, 0);
  assert.equal(ligne.etancheite.methode, "azote");
  assert.equal(ligne.unites[0].piece, "", "pas de pièce pour une unité extérieure");
  const videLigne = versLigne(ficheVide());
  assert.equal(videLigne.date_intervention, null);
  assert.equal(videLigne.fluide.charge_usine_kg, null, "non saisi → null, pas 0");
  assert.equal(videLigne.mesures.froid.soufflage_c, null);
  assert.deepEqual(depuisLigne(ligne).fluide, { type: "R32", precision: "", charge_usine_kg: "1.2", complement_kg: "0" });
  assert.equal(depuisLigne(videLigne).fluide.charge_usine_kg, "", "null relu → champ vide");
  assert.deepEqual(versLigne(depuisLigne(ligne)), ligne, "aller-retour stable");
  assert.equal(depuisLigne({ statut: "inconnu" }).statut, "brouillon");
  assert.equal(resumeFiche({ date_intervention: "2026-12-17", unites: [{}, {}], statut: "brouillon" }), "Intervention du 17/12/2026 — 2 unités — Brouillon");
  assert.equal(resumeFiche({ unites: [] , statut: "brouillon" }), "Date d'intervention non renseignée — 0 unité — Brouillon");
});
await test("1. techniciens : liste des ouvriers (même liste que Rénovation), triée, ancien nom conservé", () => {
  assert.deepEqual(listeTechniciens(["OUVRIER B", "OUVRIER A", "", "OUVRIER A"]), ["OUVRIER A", "OUVRIER B"]);
  assert.deepEqual(listeTechniciens(["OUVRIER A"], "ANCIEN FICTIF"), ["ANCIEN FICTIF", "OUVRIER A"]);
  assert.deepEqual(listeTechniciens(null), []);
});

// ─── 2. Migration : lecture du fichier ──────────────────────────────────────
const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /^\d{14}_energie_mise_en_service_clim\.sql$/.test(f));
const MIGRATION = fichiers.length === 1 ? lire(`supabase/migrations/${fichiers[0]}`) : "";
const ROLLBACK = lire("sql/202612_energie_mise_en_service_clim_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
await test("2. une seule migration <horodatage>_energie_mise_en_service_clim.sql", () => {
  assert.equal(fichiers.length, 1);
});
await test("2. création seule : une table, rien de supprimé ni de modifié d'existant", () => {
  const creees = [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(creees, ["chantier_mises_en_service_clim"]);
  for (const interdit of [/\bdrop\b/, /\bdelete from\b/, /\btruncate\b/, /\brename\b/, /\bupdate public\./, /\binsert into\b/, /security definer/, /create (or replace )?function/, /alter policy/, /storage\./, /on delete cascade/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  const alters = [...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]);
  assert.ok(alters.every((t) => t === "public.chantier_mises_en_service_clim"), "seul alter : la nouvelle table (RLS)");
  const grants = [...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]);
  assert.ok(grants.every((g) => g.includes("public.chantier_mises_en_service_clim")), "droits : seulement sur la nouvelle table");
  assert.match(sql, /references public\.chantiers\(id\) on delete restrict/);
  assert.match(sql, /statut text not null default 'brouillon' check \(statut in \('brouillon'\)\)/);
  assert.match(sql, /execute function public\.set_updated_at\(\)/, "fonction de date existante, pas de nouvelle fonction");
});
await test("2. policy RESTRICTIVE profero_collaborateurs_seulement + policy bureau, évaluées une fois par requête", () => {
  assert.match(sql, /alter table public\.chantier_mises_en_service_clim enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.chantier_mises_en_service_clim as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(sql, /create policy "mise en service clim bureau" on public\.chantier_mises_en_service_clim for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.equal([...sql.matchAll(/create policy/g)].length, 2, "deux policies, pas d'autre");
  assert.match(sql, /revoke all on public\.chantier_mises_en_service_clim from anon, authenticated;/);
  assert.match(sql, /grant select, insert, update on public\.chantier_mises_en_service_clim to authenticated;/);
  assert.doesNotMatch(sql, /grant [^;]*\b(delete|truncate|all)\b[^;]*;/, "pas de DELETE, TRUNCATE ni ALL accordé");
  assert.doesNotMatch(sql, /to anon\b/, "rien pour anon");
});
await test("2. retour arrière : supprime la seule table créée", () => {
  assert.deepEqual(sansCommentairesSql(ROLLBACK).trim().toLowerCase().split(";").map((s) => s.trim()).filter(Boolean),
    ["drop table if exists public.chantier_mises_en_service_clim"]);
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
  await db.exec(`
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
      begin new.updated_at = now(); return new; end; $$;
    grant execute on function public.est_collaborateur_actif(), public.est_ouvrier() to authenticated;
    create table public.chantiers (id text primary key, nom text, est_clim boolean not null default false);
    alter table public.chantiers enable row level security;
    create policy lecture on public.chantiers for select to authenticated using (true);
    grant select on public.chantiers to authenticated;
    insert into public.chantiers values ('CH-CLIM-FICTIF', 'Chantier clim fictif', true), ('CH-SANS-FICHE', 'Chantier fictif', false);
  `);
  const empreinte = async () => JSON.stringify((await db.query(`
    select 'table' k, c.relname n, c.relrowsecurity::text || coalesce(c.relacl::text, '') d from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname in ('public','auth') and c.relkind = 'r' and c.relname <> 'chantier_mises_en_service_clim'
    union all select 'policy', tablename || '.' || policyname, permissive || cmd || coalesce(qual,'') || coalesce(with_check,'') from pg_policies
     where tablename <> 'chantier_mises_en_service_clim'
    union all select 'fonction', p.proname, md5(p.prosrc) || p.prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname in ('public','auth')
    union all select 'ligne', id, nom from public.chantiers
    order by 1, 2`)).rows);
  const avant = await empreinte();
  await db.exec(MIGRATION);

  const JETONS = {
    bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "admin" },
    ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
    sans_fiche: { sub: "00000000-0000-0000-0000-0000000000c1", collaborateur: false, role_metier: "admin" },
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

  await test("3. table créée, RLS, policies et droits conformes", async () => {
    const t = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = 'chantier_mises_en_service_clim'`)).rows[0];
    assert.ok(t && t.relrowsecurity, "RLS activée");
    assert.doesNotMatch(t.acl, /(^|[{,])anon=/, "rien pour anon");
    assert.equal(t.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "arw", "authenticated : lecture, ajout, modification seulement");
    const pol = (await db.query(`select policyname, permissive, cmd, roles::text roles, qual, with_check from pg_policies where tablename = 'chantier_mises_en_service_clim' order by 1`)).rows;
    assert.equal(pol.length, 2);
    const r = pol.find((p) => p.policyname === "profero_collaborateurs_seulement");
    assert.ok(r && r.permissive === "RESTRICTIVE" && r.cmd === "ALL" && r.roles === "{authenticated}"
      && /est_collaborateur_actif\(\)/.test(r.qual) && /est_collaborateur_actif\(\)/.test(r.with_check), "policy RESTRICTIVE");
    const b = pol.find((p) => p.policyname === "mise en service clim bureau");
    assert.ok(b && b.permissive === "PERMISSIVE" && b.cmd === "ALL" && /not\s+(public\.)?est_ouvrier\(\)/i.test(b.qual), "policy bureau");
    const fk = (await db.query(`select confdeltype from pg_constraint where conrelid = 'public.chantier_mises_en_service_clim'::regclass and confrelid = 'public.chantiers'::regclass`)).rows;
    assert.ok(fk.length === 1 && fk[0].confdeltype === "r", "clé chantier : on delete restrict");
  });
  await test("3. objets existants (tables, droits, policies, fonctions, chantiers) inchangés", async () => {
    assert.equal(await empreinte(), avant);
  });
  await test("3. bureau : crée, relit, enregistre plusieurs fiches (données fictives)", async () => {
    const contenu = versLigne(ficheFictiveComplete());
    const ins = await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, created_by)
      values ('CH-CLIM-FICTIF', $1, $2, $3, $4, $5, $6, $7, 'BUREAU FICTIF') returning id, statut, updated_at`,
      [contenu.date_intervention, JSON.stringify(contenu.unites), JSON.stringify(contenu.fluide), JSON.stringify(contenu.etancheite),
        JSON.stringify(contenu.tirage_vide), JSON.stringify(contenu.mesures), JSON.stringify(contenu.technicien)]);
    const id = ins.rows[0].id;
    assert.equal(ins.rows[0].statut, "brouillon", "statut par défaut");
    await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id) values ('CH-CLIM-FICTIF')`);
    // date relue en texte, comme la renvoie l'API Supabase
    const lues = (await en("bureau", `select id, statut, date_intervention::text date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien from public.chantier_mises_en_service_clim where chantier_id = 'CH-CLIM-FICTIF'`)).rows;
    assert.equal(lues.length, 2, "deux fiches pour le même chantier");
    const relue = lues.find((l) => l.id === id);
    assert.deepEqual(versLigne(depuisLigne(relue)), contenu, "relue à l'identique");
    await en("bureau", `update public.chantier_mises_en_service_clim set mesures = jsonb_set(mesures, '{observations}', '"modifié (fictif)"') where id = $1`, [id]);
    const apres = (await en("bureau", `select mesures->>'observations' o, updated_at from public.chantier_mises_en_service_clim where id = $1`, [id])).rows[0];
    assert.equal(apres.o, "modifié (fictif)");
  });
  await test("3. contraintes : statut, chantier inexistant, suppression du chantier, suppression de fiche", async () => {
    await refuse("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, statut) values ('CH-CLIM-FICTIF', 'signee')`);
    await refuse("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id) values ('INCONNU')`);
    await refuse("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, unites) values ('CH-CLIM-FICTIF', '{}')`);
    await refuse("postgres", `delete from public.chantiers where id = 'CH-CLIM-FICTIF'`);
    await en("postgres", `delete from public.chantiers where id = 'CH-SANS-FICHE'`);
    await refuse("bureau", `delete from public.chantier_mises_en_service_clim`);
  });
  await test("3. ouvrier, compte sans fiche collaborateur, anon : aucun accès", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      const vus = (await en(qui, `select id from public.chantier_mises_en_service_clim`)).rows;
      assert.equal(vus.length, 0, `${qui} : ne voit rien`);
      await refuse(qui, `insert into public.chantier_mises_en_service_clim (chantier_id) values ('CH-CLIM-FICTIF')`);
      const maj = await en(qui, `update public.chantier_mises_en_service_clim set technicien = '{}' returning id`);
      assert.equal(maj.rows.length, 0, `${qui} : ne modifie rien`);
    }
    await refuse("anon", `select id from public.chantier_mises_en_service_clim`);
  });
  await test("3. retour arrière : plus de table, existant identique", async () => {
    await db.exec(ROLLBACK);
    const reste = (await db.query(`select count(*)::int n from pg_class where relname like 'chantier_mises_en_service_clim%'`)).rows[0].n;
    assert.equal(reste, 0);
    // Le chantier CH-SANS-FICHE a été supprimé par le test de contrainte : on compare sans les lignes.
    const sansLignes = (s) => JSON.parse(s).filter((r) => r.k !== "ligne");
    assert.deepEqual(sansLignes(await empreinte()), sansLignes(avant));
  });
}

// ─── 4. Branchement ─────────────────────────────────────────────────────────
await test("4. bloc « Mise en service clim » dans la fiche chantier, seulement pour un chantier clim", () => {
  const page = lire("src/Renovation/PageChantiers.jsx");
  assert.match(page, /import BlocMiseEnServiceClim from "\.\/BlocMiseEnServiceClim\.jsx";/);
  const usages = [...page.matchAll(/<BlocMiseEnServiceClim\b/g)];
  assert.equal(usages.length, 1, "un seul emplacement");
  assert.match(page, /\{selectedChantier && selectedChantier\.est_clim === true && \(\s*<BlocMiseEnServiceClim key=\{`mes-clim-\$\{selectedChantier\.id\}`\} chantier=\{selectedChantier\}/);
  const iClim = page.indexOf("<BlocClimChantier key=");
  const iMes = page.indexOf("<BlocMiseEnServiceClim key=");
  assert.ok(iClim > 0 && iMes > iClim, "juste après la case « Chantier clim »");
  const bloc = lire("src/Renovation/BlocMiseEnServiceClim.jsx");
  assert.match(bloc, /TITRE_BLOC_MISE_EN_SERVICE = "Mise en service clim"/);
  assert.match(bloc, /texteAComplete\(f\)/, "« À compléter avant signature » affiché");
  assert.match(MODULE, /À compléter avant signature : /);
  assert.match(bloc, /Charge totale : \{charge\.texte\}/);
  assert.match(bloc, /A_RENSEIGNER/, "attestation de capacité signalée « à renseigner »");
  assert.doesNotMatch(sansCommentairesJs(bloc), /supabase/, "le bloc passe par le module de données");
  // Signature, verrouillage et PDF (tâche 5) : contrôlés par verif-energie-signature-mes.mjs.
});
await test("4. module de données séparé, sans suppression ; access.js non touché", () => {
  const donnees = sansCommentairesJs(lire("src/Renovation/miseEnServiceClimDonnees.js"));
  assert.match(donnees, /from\(TABLE_MISE_EN_SERVICE\)/);
  assert.match(donnees, /TABLE_MISE_EN_SERVICE = "chantier_mises_en_service_clim"/);
  assert.doesNotMatch(donnees, /\.delete\(/, "aucune suppression");
  assert.match(donnees, /\.eq\("statut", "brouillon"\)/, "écriture limitée aux brouillons");
  assert.match(donnees, /\.in\("key", \["ouvriers", "societe"\]\)/, "même liste d'ouvriers que Rénovation, lecture seule");
  assert.doesNotMatch(donnees, /from\("planning_config"\)\s*\.(upsert|update|insert)/, "configuration en lecture seule");
  assert.doesNotMatch(lire("src/access.js"), /mise[_ -]?en[_ -]?service|BlocMiseEnServiceClim/i);
});

// ─── 5. Journal ─────────────────────────────────────────────────────────────
await test("5. entrée du journal des mises à jour", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Profero Énergie : fiche de mise en service clim \(saisie\)"/);
});

if (process.exitCode) console.error(`verif-energie-mise-en-service : ÉCHEC`);
else console.log(`verif-energie-mise-en-service : OK (${nb} contrôles, données fictives)`);
