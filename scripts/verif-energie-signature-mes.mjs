#!/usr/bin/env node
// Profero Énergie, tâche 5 — signature du client, verrouillage et PDF de la
// fiche de mise en service clim. docs/projets/profero-energie.md, étape 5.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-signature-mes.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// aucun nom de chantier, de client ni d'ouvrier réel) :
//   1. module pur : signature impossible tant que des champs manquent (ou
//      fiche non enregistrée, modifiée, client illisible) ; contenu figé ;
//      « Refaire » ; signature reçue ;
//   2. PDF (module pur) : seulement depuis une fiche signée ; « non renseigné »
//      jamais vide ni 0 ; attestation de capacité absente en évidence ; alerte
//      d'étanchéité ; empreinte ; charte (héros, pied de page) ;
//   3. migration, lecture du fichier : contrainte de statut remplacée,
//      colonnes et déclencheurs ordinaires seulement ; aucune policy, aucun
//      grant, aucune fonction SECURITY DEFINER, aucun bucket, aucune donnée
//      réécrite ;
//   4. base embarquée (PGlite) : tâche 4 puis tâche 5 appliquées ; signature
//      acceptée seulement si le contenu figé est celui de la ligne ; fiche
//      signée non modifiable ni supprimable (même par postgres) ; « Refaire »
//      crée une nouvelle fiche, l'ancienne intacte ; droits et règles
//      d'accès inchangés ; retour arrière ;
//   5. branchement de l'écran, module de données, access.js, journal.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  ficheVide, uniteVide, versLigne, champsManquants, etatSignature, contenuSigne, valeurSignature, ficheRefaite, estSignee,
  FORMAT_CONTENU_SIGNE, NON_RENSEIGNE, LIBELLE_STATUT,
} from "../src/Renovation/miseEnServiceClim.mjs";
import {
  modelePdfMiseEnService, htmlMiseEnServicePdf, nomFichierPdfMiseEnService, ALERTE_ETANCHEITE_PDF, SECTIONS_PDF_MES,
} from "../src/Renovation/miseEnServiceClimPdf.mjs";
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

// Données FICTIVES
const PNG_FICTIF = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
function ficheFictiveComplete() {
  const f = ficheVide({ attestationCapacite: "CAPACITE-FICTIVE-001" });
  f.date_intervention = "2026-12-17";
  f.unites = [
    { ...uniteVide("exterieure"), marque: "MARQUE-FICTIVE", modele: "EXT-1", numero_serie: "SN-EXT-FICTIF" },
    { ...uniteVide("interieure"), marque: "MARQUE-FICTIVE", modele: "INT-1", numero_serie: "SN-INT-FICTIF", piece: "Séjour fictif" },
  ];
  f.fluide = { type: "R32", precision: "", charge_usine_kg: "1,2", complement_kg: "0,3" };
  f.etancheite = { methode: "azote", pression_bar: "40", duree_min: "30", resultat: "ok" };
  f.tirage_vide = { valeur: "2", unite: "mbar", duree_min: "20" };
  f.mesures = { froid: { soufflage_c: "12", reprise_c: "24" }, chaud: { soufflage_c: "", reprise_c: "" }, observations: "RAS (fictif)" };
  f.technicien = { nom: "OUVRIER FICTIF", attestation_aptitude: "APT-FICTIF-9", attestation_capacite_entreprise: "CAPACITE-FICTIVE-001" };
  // 4 photos obligatoires (pôle Énergie, tâche 2.1) : références FICTIVES, aucun fichier.
  f.photos = ["unite_exterieure", "unites_interieures", "tirage_vide", "plaque_etiquette"]
    .map((emplacement) => ({ emplacement, path: `mises-en-service-clim/${ID_FICTIF}/${emplacement}-1.jpg`, nom: "photo-fictive.jpg", type: "image/jpeg", taille: 1000 }));
  return f;
}
const ID_FICTIF = "11111111-1111-4111-8111-111111111111";
const ligneFictive = (fiche, extra = {}) => ({ id: ID_FICTIF, chantier_id: "CH-CLIM-FICTIF", statut: "brouillon", updated_at: "2026-12-17T10:00:00Z", ...versLigne(fiche), ...extra });
const CHANTIER_FICTIF = { id: "CH-CLIM-FICTIF", nom: "Chantier clim fictif" };

function ligneSigneeFictive(fiche, { technicien = true } = {}) {
  const ligne = ligneFictive(fiche);
  const contenu = contenuSigne({ ligne, chantier: CHANTIER_FICTIF, client: "CLIENT FICTIF", adresse: "1 rue fictive" });
  return {
    ...ligne, statut: "signee", contenu_signe: contenu, empreinte: sha256(serialisationCanonique(contenu)),
    signature_client: { nom: "CLIENT FICTIF", image: PNG_FICTIF },
    signature_technicien: technicien ? { nom: "OUVRIER FICTIF", image: PNG_FICTIF } : null,
    signee_le: "2026-12-17T14:05:00Z",
  };
}

// ─── 1. Module pur ──────────────────────────────────────────────────────────
await test("1. signature impossible tant que des champs manquent (liste affichée)", () => {
  const vide = ficheVide();
  const e = etatSignature({ ligne: ligneFictive(vide), fiche: vide });
  assert.equal(e.possible, false);
  assert.ok(e.manquants.length > 5 && e.manquants.includes("date d'intervention"));
  assert.ok(e.raisons.some((r) => r.startsWith("champs manquants : date d'intervention")));
  const sansCapacite = ficheFictiveComplete();
  sansCapacite.technicien.attestation_capacite_entreprise = "";
  const e2 = etatSignature({ ligne: ligneFictive(sansCapacite), fiche: sansCapacite });
  assert.equal(e2.possible, false, "attestation de capacité absente : pas de signature");
  assert.deepEqual(e2.manquants, ["n° d'attestation de capacité de l'entreprise"]);
});
await test("1. signature impossible : fiche jamais enregistrée, modifiée sans enregistrer, déjà signée, client illisible", () => {
  const f = ficheFictiveComplete();
  assert.equal(etatSignature({ ligne: null, fiche: f }).possible, false);
  assert.deepEqual(etatSignature({ ligne: null, fiche: f }).raisons, ["enregistrez d'abord la fiche"]);
  const modifiee = structuredClone(f); modifiee.mesures.observations = "changé (fictif)";
  const e = etatSignature({ ligne: ligneFictive(f), fiche: modifiee });
  assert.equal(e.possible, false);
  assert.match(e.raisons[0], /modifications non enregistrées/);
  assert.equal(etatSignature({ ligne: { ...ligneFictive(f), statut: "signee" }, fiche: f }).possible, false);
  assert.equal(etatSignature({ ligne: ligneFictive(f), fiche: f, clientErreur: "client introuvable" }).possible, false);
});
await test("1. fiche complète et enregistrée : signature possible, même avec un essai d'étanchéité non OK", () => {
  const f = ficheFictiveComplete();
  assert.deepEqual(etatSignature({ ligne: ligneFictive(f), fiche: f }), { possible: true, raisons: [], manquants: [] });
  const nonOk = ficheFictiveComplete(); nonOk.etancheite.resultat = "non_ok";
  assert.equal(etatSignature({ ligne: ligneFictive(nonOk), fiche: nonOk }).possible, true, "non OK n'empêche pas la signature");
});
await test("1. contenu figé : repris tel quel de la ligne, sans heure ni updated_at ; empreinte stable", () => {
  const ligne = ligneFictive(ficheFictiveComplete());
  const c = contenuSigne({ ligne, chantier: CHANTIER_FICTIF, client: "CLIENT FICTIF", adresse: "" });
  assert.equal(c.format, FORMAT_CONTENU_SIGNE);
  assert.equal(c.fiche_id, ID_FICTIF);
  assert.deepEqual(c.unites, ligne.unites);
  assert.deepEqual(c.fluide, ligne.fluide);
  assert.equal(c.adresse, null, "adresse vide → null (non renseignée), pas \"\"");
  assert.equal(c.chantier.id, "CH-CLIM-FICTIF");
  assert.ok(!("updated_at" in c) && !("signee_le" in c));
  const c2 = contenuSigne({ ligne: { ...ligne, updated_at: "2030-01-01T00:00:00Z" }, chantier: CHANTIER_FICTIF, client: "CLIENT FICTIF", adresse: "" });
  assert.equal(sha256(serialisationCanonique(c2)), sha256(serialisationCanonique(c)), "l'empreinte ne dépend pas de la date de mise à jour");
  assert.throws(() => contenuSigne({ ligne: null }));
});
await test("1. signature reçue : nom obligatoire, image PNG en data URL", () => {
  assert.deepEqual(valeurSignature({ nom: " CLIENT FICTIF ", image: PNG_FICTIF }), { nom: "CLIENT FICTIF", image: PNG_FICTIF });
  assert.throws(() => valeurSignature({ nom: "", image: PNG_FICTIF }), /Nom/);
  assert.throws(() => valeurSignature({ nom: "X", image: "https://exemple.invalid/x.png" }), /illisible/);
});
await test("1. « Refaire » : nouvelle fiche brouillon, matériel / fluide / technicien repris, essais et mesures à refaire", () => {
  const signee = ligneSigneeFictive(ficheFictiveComplete());
  assert.equal(estSignee(signee), true);
  assert.equal(LIBELLE_STATUT.signee, "Signée");
  const n = ficheRefaite(signee, { attestationCapacite: "" });
  assert.equal(n.refait_depuis, ID_FICTIF);
  assert.ok(!("statut" in n) && !("id" in n), "pas de statut ni d'id : brouillon neuf");
  assert.deepEqual(n.unites, signee.unites);
  assert.deepEqual(n.fluide, signee.fluide);
  assert.equal(n.technicien.nom, "OUVRIER FICTIF");
  assert.equal(n.date_intervention, null);
  assert.equal(n.etancheite.resultat, "");
  assert.equal(n.mesures.froid.soufflage_c, null);
  assert.throws(() => ficheRefaite(ligneFictive(ficheFictiveComplete())), /signée/);
});

// ─── 2. PDF ─────────────────────────────────────────────────────────────────
const MODULE_PDF = lire("src/Renovation/miseEnServiceClimPdf.mjs");
await test("2. module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const code = sansCommentairesJs(MODULE_PDF);
  const imports = [...code.matchAll(/^\s*import[\s\S]*?from\s+"([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ["./charteDocProfero.mjs", "./miseEnServiceClim.mjs", "./securitePdf.mjs"]);
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|supabase|fetch\(|localStorage|Math\.random|document\.|window\./);
  assert.match(lire("src/Renovation/miseEnServiceClimPdf.js"), /export \* from "\.\/miseEnServiceClimPdf\.mjs";/);
});
await test("2. PDF seulement depuis une fiche signée au contenu lisible", () => {
  assert.equal(modelePdfMiseEnService({ ligne: ligneFictive(ficheFictiveComplete()) }).ok, false);
  const s = ligneSigneeFictive(ficheFictiveComplete());
  assert.equal(modelePdfMiseEnService({ ligne: { ...s, empreinte: "abc" } }).ok, false);
  assert.equal(modelePdfMiseEnService({ ligne: { ...s, contenu_signe: { format: "autre" } } }).ok, false);
  assert.equal(modelePdfMiseEnService({ ligne: s }).ok, true);
});
await test("2. contenu : toutes les sections, empreinte complète, charte Profero", () => {
  const s = ligneSigneeFictive(ficheFictiveComplete());
  const m = modelePdfMiseEnService({ ligne: s }).modele;
  assert.deepEqual(m.sections.map((x) => x.id), [...SECTIONS_PDF_MES]);
  const html = htmlMiseEnServicePdf(m, { logoUrl: "https://exemple.invalid/logo.png" });
  for (const attendu of ["Chantier clim fictif", "CLIENT FICTIF", "1 rue fictive", "17/12/2026", "SN-EXT-FICTIF", "Séjour fictif", "R32",
    "1,5 kg", "40 bar", "2 mbar", "12 °C", "OUVRIER FICTIF", "APT-FICTIF-9", "CAPACITE-FICTIVE-001", s.empreinte, "Fiche de mise en service climatisation",
    "Profero", 'class="hero"', 'class="image-signature"']) {
    assert.ok(html.includes(attendu), `présent dans le PDF : ${attendu}`);
  }
  assert.match(html, /Signée le 17\/12\/2026 à 15:05/, "date et heure de signature (heure de Paris)");
  assert.doesNotMatch(html, /undefined|>null<|NaN/);
  assert.doesNotMatch(html, new RegExp(ALERTE_ETANCHEITE_PDF.slice(0, 20)), "pas d'alerte quand l'essai est OK");
  assert.equal(nomFichierPdfMiseEnService({ chantierNom: "Chantier clim fictif", dateIntervention: "2026-12-17" }), "Mise_en_service_clim_Chantier_clim_fictif_2026-12-17.pdf");
});
await test("2. « non renseigné » jamais vide ni 0 ; attestation de capacité absente en évidence", () => {
  const f = ficheFictiveComplete();
  const s = ligneSigneeFictive(f, { technicien: false });
  // Contenu figé FICTIF incomplet (forme admise par le PDF, même si l'écran ne
  // laisse pas signer ainsi) : capacité vide, client et adresse absents.
  s.contenu_signe = { ...s.contenu_signe, client: null, adresse: null,
    technicien: { ...s.contenu_signe.technicien, attestation_capacite_entreprise: "" },
    fluide: { ...s.contenu_signe.fluide, complement_kg: null } };
  const m = modelePdfMiseEnService({ ligne: s }).modele;
  const html = htmlMiseEnServicePdf(m);
  assert.match(html, /data-capacite-manquante>N° d'attestation de capacité de l'entreprise \(fluides frigorigènes\) : non renseigné</);
  assert.match(html, /Chaud — soufflage<\/td><td><span class="nr">non renseigné<\/span>/, "mesure absente : non renseigné, pas 0");
  assert.match(html, /Complément de charge<\/td><td><span class="nr">non renseigné/);
  assert.match(html, /Charge totale<\/td><td><span class="nr">non renseigné/, "charge totale non calculée quand un terme manque");
  assert.ok(!/Charge totale<\/td><td>1,2 kg/.test(html));
  assert.match(html, /Client<\/td><td><span class="nr">non renseigné/);
  assert.match(html, /non signée par le technicien/);
  assert.equal(m.entete.charge, NON_RENSEIGNE);
});
await test("2. essai d'étanchéité non OK : alerte en clair dans le PDF (en tête et dans la section)", () => {
  const f = ficheFictiveComplete(); f.etancheite.resultat = "non_ok";
  const html = htmlMiseEnServicePdf(modelePdfMiseEnService({ ligne: ligneSigneeFictive(f) }).modele);
  assert.ok(html.includes(`data-alerte-etancheite>${ALERTE_ETANCHEITE_PDF.replace(/'/g, "'")}`));
  assert.match(html, /pill rouge">Essai d'étanchéité non OK/);
  assert.match(html, /Résultat<\/td><td>Non OK/);
});

// ─── 3. Migration : lecture du fichier ──────────────────────────────────────
const dirMig = join(racine, "supabase/migrations");
const f4 = readdirSync(dirMig).filter((f) => /^\d{14}_energie_mise_en_service_clim\.sql$/.test(f));
const f5 = readdirSync(dirMig).filter((f) => /^\d{14}_energie_mise_en_service_signature\.sql$/.test(f));
const MIGRATION4 = f4.length === 1 ? lire(`supabase/migrations/${f4[0]}`) : "";
const MIGRATION5 = f5.length === 1 ? lire(`supabase/migrations/${f5[0]}`) : "";
const ROLLBACK4 = lire("sql/202612_energie_mise_en_service_clim_rollback.sql");
const ROLLBACK5 = lire("sql/202612_energie_mise_en_service_signature_rollback.sql");
const sql5 = sansCommentairesSql(MIGRATION5).toLowerCase().replace(/\s+/g, " ");
await test("3. une seule migration <horodatage>_energie_mise_en_service_signature.sql, après celle de la tâche 4", () => {
  assert.equal(f4.length, 1);
  assert.equal(f5.length, 1);
  assert.ok(f5[0] > f4[0]);
});
await test("3. contrainte de statut remplacée, colonnes et déclencheurs ordinaires ; aucune règle d'accès ni donnée touchée", () => {
  const alters = [...sql5.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]);
  assert.ok(alters.length >= 2 && alters.every((t) => t === "public.chantier_mises_en_service_clim"), "seule la table de la tâche 4");
  assert.deepEqual([...sql5.matchAll(/drop constraint (\w+)/g)].map((m) => m[1]), ["chantier_mises_en_service_clim_statut_check"], "seul le contrôle de statut est retiré");
  assert.match(sql5, /add constraint chantier_mises_en_service_clim_statut_check check \(statut in \('brouillon', 'signee'\)\)/);
  for (const interdit of [/create policy/, /alter policy/, /drop policy/, /\bgrant\b/, /\brevoke\b/, /security definer/, /storage\./, /bucket/,
    /\bupdate public\./, /\bdelete from\b/, /\binsert into\b/, /drop table/, /drop column/, /drop function/, /create table/, /\brename\b/, /on delete cascade/, /disable row level security/]) {
    assert.doesNotMatch(sql5, interdit, `interdit : ${interdit}`);
  }
  const fonctions = [...sql5.matchAll(/create (?:or replace )?function ([\w.]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(fonctions, ["public.mise_en_service_clim_verrou"]);
  assert.match(sql5, /returns trigger language plpgsql set search_path = '' as/);
  assert.match(sql5, /create trigger chantier_mises_en_service_clim_verrou before insert or update or delete on public\.chantier_mises_en_service_clim for each row/);
  assert.match(sql5, /create trigger chantier_mises_en_service_clim_sans_truncate before truncate/);
});

// ─── 4. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch (e) {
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
  const acces = async () => JSON.stringify((await db.query(`
    select 'policy' k, tablename || '.' || policyname n, permissive || cmd || roles::text || coalesce(qual,'') || coalesce(with_check,'') d from pg_policies
    union all select 'acl', c.relname, coalesce(c.relacl::text, '') from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
    union all select 'rls', c.relname, c.relrowsecurity::text || c.relforcerowsecurity::text from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
    union all select 'definer', p.proname, p.prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','auth')
    order by 1, 2`)).rows.filter((r) => !(r.k === "definer" && r.n === "mise_en_service_clim_verrou")));
  const accesAvant = await acces();
  const lignesAvant = (await db.query(`select count(*)::int n from public.chantier_mises_en_service_clim`)).rows[0].n;
  await db.exec(MIGRATION5);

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
  const COLS_LECTURE = `id, chantier_id, statut, date_intervention::text date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, updated_at, refait_depuis`;
  const creer = async (fiche, extra = "") => {
    const c = versLigne(fiche);
    const r = await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien${extra ? ", refait_depuis" : ""})
      values ('CH-CLIM-FICTIF', $1, $2, $3, $4, $5, $6, $7${extra ? ", $8" : ""}) returning id`,
      [c.date_intervention, JSON.stringify(c.unites), JSON.stringify(c.fluide), JSON.stringify(c.etancheite), JSON.stringify(c.tirage_vide),
        JSON.stringify(c.mesures), JSON.stringify(c.technicien), ...(extra ? [extra] : [])]);
    return r.rows[0].id;
  };
  const relire = async (id) => (await en("bureau", `select ${COLS_LECTURE} from public.chantier_mises_en_service_clim where id = $1`, [id])).rows[0];
  // Même écriture que signerMiseEnService (miseEnServiceClimDonnees.js) : contenu figé repris de la ligne relue.
  const signer = (ligne, { contenu = null, technicien = true } = {}) => {
    const c = contenu || contenuSigne({ ligne, chantier: CHANTIER_FICTIF, client: "CLIENT FICTIF", adresse: "1 rue fictive" });
    return en("bureau", `update public.chantier_mises_en_service_clim set statut = 'signee', contenu_signe = $2, empreinte = $3,
        signature_client = $4, signature_technicien = $5, signee_par = 'BUREAU FICTIF'
      where id = $1 and statut = 'brouillon' returning statut, signee_le, empreinte`,
      [ligne.id, JSON.stringify(c), sha256(serialisationCanonique(c)), JSON.stringify({ nom: "CLIENT FICTIF", image: PNG_FICTIF }),
        technicien ? JSON.stringify({ nom: "OUVRIER FICTIF", image: PNG_FICTIF }) : null]);
  };

  let idSignee = null;
  await test("4. table vide avant la migration (comme la base réelle : 0 ligne) ; droits et règles d'accès inchangés", async () => {
    assert.equal(lignesAvant, 0);
    assert.equal(await acces(), accesAvant, "policies, droits, RLS, SECURITY DEFINER : identiques");
    const fn = (await db.query(`select prosecdef from pg_proc where proname = 'mise_en_service_clim_verrou'`)).rows;
    assert.deepEqual(fn, [{ prosecdef: false }], "déclencheur ordinaire, pas SECURITY DEFINER");
    const cons = (await db.query(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'chantier_mises_en_service_clim_statut_check'`)).rows;
    assert.equal(cons.length, 1);
    assert.match(cons[0].d, /brouillon.*signee/);
  });
  await test("4. une fiche se crée toujours en brouillon, sans signature", async () => {
    await refuse("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, statut) values ('CH-CLIM-FICTIF', 'signee')`, [], /brouillon/);
    await refuse("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, signature_client) values ('CH-CLIM-FICTIF', $1)`, [JSON.stringify({ nom: "X", image: PNG_FICTIF })]);
    await refuse("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, statut) values ('CH-CLIM-FICTIF', 'validee')`);
  });
  await test("4. un brouillon ne porte pas de signature ; une signature incomplète est refusée", async () => {
    const id = await creer(ficheFictiveComplete());
    await refuse("bureau", `update public.chantier_mises_en_service_clim set empreinte = $2 where id = $1`, [id, "a".repeat(64)], /brouillon/);
    await refuse("bureau", `update public.chantier_mises_en_service_clim set statut = 'signee' where id = $1`, [id]);
    const ligne = await relire(id);
    const c = contenuSigne({ ligne, chantier: CHANTIER_FICTIF });
    await refuse("bureau", `update public.chantier_mises_en_service_clim set statut = 'signee', contenu_signe = $2, empreinte = $3 where id = $1`,
      [id, JSON.stringify(c), sha256(serialisationCanonique(c))], /signee_complete|check/i);
  });
  await test("4. signature refusée si le contenu figé n'est pas celui de la ligne, ou si la fiche change en même temps", async () => {
    const id = await creer(ficheFictiveComplete());
    const ligne = await relire(id);
    const faux = contenuSigne({ ligne: { ...ligne, fluide: { ...ligne.fluide, complement_kg: 9 } }, chantier: CHANTIER_FICTIF });
    try { await signer(ligne, { contenu: faux }); assert.fail("aurait dû être refusé"); } catch (e) { assert.match(e.message, /ne correspond pas/); }
    await refuse("bureau", `update public.chantier_mises_en_service_clim set statut = 'signee', contenu_signe = $2, empreinte = $3, signature_client = $4, mesures = '{}'::jsonb where id = $1`,
      [id, JSON.stringify(contenuSigne({ ligne, chantier: CHANTIER_FICTIF })), "b".repeat(64), JSON.stringify({ nom: "CLIENT FICTIF", image: PNG_FICTIF })], /a changé/);
    assert.equal((await relire(id)).statut, "brouillon");
  });
  await test("4. signature acceptée (données fictives) : statut signée, heure posée par la base, empreinte enregistrée", async () => {
    const f = ficheFictiveComplete(); f.etancheite.resultat = "non_ok";   // non OK : la signature reste possible
    idSignee = await creer(f);
    const ligne = await relire(idSignee);
    const r = (await signer(ligne)).rows;
    assert.equal(r.length, 1);
    assert.equal(r[0].statut, "signee");
    assert.ok(r[0].signee_le, "heure de signature posée par la base");
    assert.match(r[0].empreinte, /^[0-9a-f]{64}$/);
    const lu = (await en("bureau", `select contenu_signe, empreinte from public.chantier_mises_en_service_clim where id = $1`, [idSignee])).rows[0];
    assert.equal(sha256(serialisationCanonique(lu.contenu_signe)), lu.empreinte, "l'empreinte relue correspond au contenu relu");
  });
  await test("4. fiche signée : aucune modification ni suppression, même par postgres ; TRUNCATE refusé", async () => {
    await refuse("bureau", `update public.chantier_mises_en_service_clim set mesures = '{}'::jsonb where id = $1`, [idSignee], /ne peut plus être modifiée/);
    await refuse("bureau", `update public.chantier_mises_en_service_clim set statut = 'brouillon' where id = $1`, [idSignee], /ne peut plus être modifiée/);
    await refuse("postgres", `update public.chantier_mises_en_service_clim set signature_client = jsonb_set(signature_client, '{nom}', '"AUTRE"') where id = $1`, [idSignee], /ne peut plus être modifiée/);
    await refuse("postgres", `delete from public.chantier_mises_en_service_clim where id = $1`, [idSignee], /ne peut pas être supprimée/);
    await refuse("postgres", `truncate public.chantier_mises_en_service_clim`, [], /effacées en bloc/);
    await refuse("bureau", `delete from public.chantier_mises_en_service_clim where id = $1`, [idSignee]);
    assert.equal((await relire(idSignee)).statut, "signee");
  });
  await test("4. « Refaire une mise en service » crée une nouvelle fiche ; l'ancienne reste consultable et intacte", async () => {
    const avant = (await en("bureau", `select to_jsonb(t) j from public.chantier_mises_en_service_clim t where id = $1`, [idSignee])).rows[0].j;
    const ancienne = { ...(await relire(idSignee)), statut: "signee" };
    const contenu = ficheRefaite(ancienne);
    const r = await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, unites, fluide, technicien, refait_depuis) values ('CH-CLIM-FICTIF', $1, $2, $3, $4) returning id, statut, refait_depuis`,
      [JSON.stringify(contenu.unites), JSON.stringify(contenu.fluide), JSON.stringify(contenu.technicien), contenu.refait_depuis]);
    assert.equal(r.rows[0].statut, "brouillon");
    assert.equal(r.rows[0].refait_depuis, idSignee);
    assert.notEqual(r.rows[0].id, idSignee);
    const apres = (await en("bureau", `select to_jsonb(t) j from public.chantier_mises_en_service_clim t where id = $1`, [idSignee])).rows[0].j;
    assert.deepEqual(apres, avant, "l'ancienne fiche n'a pas bougé");
    const nouvelle = await relire(r.rows[0].id);
    assert.ok(champsManquants({ ...nouvelle, date_intervention: "" }).includes("date d'intervention"), "essais et date à refaire");
    await en("bureau", `update public.chantier_mises_en_service_clim set mesures = jsonb_set(mesures, '{observations}', '"nouvelle (fictif)"') where id = $1`, [r.rows[0].id]);
  });
  await test("4. ouvrier : ne voit ni ne modifie aucune fiche (règle de la tâche 4 inchangée)", async () => {
    assert.equal((await en("ouvrier", `select id from public.chantier_mises_en_service_clim`)).rows.length, 0);
    await refuse("anon", `select id from public.chantier_mises_en_service_clim`);
  });
  await test("4. retour arrière : refusé tant qu'une fiche signée existe (rien ne s'efface en silence)", async () => {
    await assert.rejects(db.transaction(async (tx) => { await tx.exec(ROLLBACK5); }));
    assert.equal((await relire(idSignee)).statut, "signee");
  });
  await test("4. retour arrière sur une base sans fiche signée : retour à l'état de la tâche 4", async () => {
    const db2 = new PGlite();
    await db2.exec(SOCLE);
    await db2.exec(MIGRATION4);
    const etat = async () => JSON.stringify((await db2.query(`
      select 'col' k, column_name n from information_schema.columns where table_name = 'chantier_mises_en_service_clim'
      union all select 'con', conname || pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.chantier_mises_en_service_clim'::regclass
      union all select 'trg', tgname from pg_trigger where tgrelid = 'public.chantier_mises_en_service_clim'::regclass and not tgisinternal
      union all select 'fn', proname from pg_proc where proname like 'mise_en_service%'
      order by 1, 2`)).rows);
    const t4 = await etat();
    await db2.exec(MIGRATION5);
    assert.notEqual(await etat(), t4);
    await db2.exec(ROLLBACK5);
    assert.equal(await etat(), t4);
    await db2.exec(ROLLBACK4);
    await db2.close();
  });
  await db.close();
}

// ─── 5. Branchement ─────────────────────────────────────────────────────────
await test("5. écran : bouton actif seulement si la fiche est signable, champs manquants affichés, fenêtre de signature réutilisée", () => {
  const bloc = sansCommentairesJs(lire("src/Renovation/BlocMiseEnServiceClim.jsx"));
  assert.match(bloc, /etatSignature\(\{ ligne: edition\.ligne, fiche: f, clientErreur \}\)/);
  assert.match(bloc, /disabled=\{!etatSig\.possible \|\| saving\}/);
  assert.match(bloc, /Faire signer le client/);
  assert.match(bloc, /etatSig\.raisons\.map/, "raisons (dont champs manquants) listées sous le bouton");
  assert.match(bloc, /\{texteAComplete\(f\)\}/, "« À compléter avant signature » toujours affiché sur un brouillon");
  assert.match(bloc, /import SignatureFicheSecurite from "\.\/SignatureFicheSecurite\.jsx";/);
  assert.match(bloc, /<SignatureFicheSecurite /);
  assert.match(bloc, /Le technicien signe aussi/);
  assert.match(bloc, /const ro = lectureSeule \|\| signee;/, "fiche signée en lecture seule");
  assert.match(bloc, /Télécharger le PDF/);
  assert.match(bloc, /Refaire une mise en service/);
  assert.match(bloc, /refaireMiseEnService\(/);
  assert.match(bloc, /la signature reste possible, l'alerte sera imprimée sur le PDF/);
  assert.doesNotMatch(bloc, /supabase|storage\.from/, "le bloc passe par le module de données");
  const sig = lire("src/Renovation/SignatureFicheSecurite.jsx");
  assert.match(sig, /\{TEXTE_ENGAGEMENT\}/, "la fiche sécurité garde son texte d'engagement");
});
await test("5. données : signature stockée dans la ligne (aucun bucket), empreinte par le service de la fiche sécurité ; access.js non touché", () => {
  const donnees = sansCommentairesJs(lire("src/Renovation/miseEnServiceClimDonnees.js"));
  assert.doesNotMatch(donnees, /storage|\.delete\(|deposerPreuve/, "ni stockage de fichier ni suppression");
  assert.match(donnees, /import \{ sha256Hex \} from "\.\/securiteDonnees\.js";/);
  assert.match(donnees, /import \{ serialisationCanonique \} from "\.\/securiteVersion\.js";/);
  assert.match(donnees, /\.eq\("id", id\)\.eq\("statut", "brouillon"\)\.eq\("updated_at", ligne\.updated_at\)/, "signature seulement sur le brouillon relu");
  assert.match(donnees, /statut: "signee"/);
  const rendu = sansCommentairesJs(lire("src/Renovation/miseEnServiceClimPdfRendu.js"));
  assert.match(rendu, /import \{ rendrePdfBlob \} from "\.\/securitePdfRendu\.js";/, "même rendu que la fiche sécurité");
  assert.doesNotMatch(rendu, /storage|supabase/);
  assert.doesNotMatch(lire("src/access.js"), /mise[_ -]?en[_ -]?service|signature/i);
  const page = lire("src/Renovation/PageChantiers.jsx");
  assert.match(page, /<BlocMiseEnServiceClim [\s\S]{0,300}operation=\{operationSel\}/);
});
await test("5. entrée du journal des mises à jour ; branchement dans les vérifications", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Profero Énergie : signature du client et PDF de la fiche de mise en service clim"/);
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-energie-signature-mes\.mjs/);
});

if (process.exitCode) console.error(`verif-energie-signature-mes : ÉCHEC`);
else console.log(`verif-energie-signature-mes : OK (${nb} contrôles, données fictives)`);
