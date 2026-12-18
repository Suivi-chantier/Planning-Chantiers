#!/usr/bin/env node
// Pôle Énergie, tâche 4.2 — attestation d'entretien envoyée par e-mail sous
// 15 jours. docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-attestation-entretien.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests ; aucun nom de chantier ni de client réel) :
//   1. module pur attestationEntretien.mjs : échéance = intervention + 15 jours,
//      états « à envoyer au plus tard le », « en retard », « envoyée le … à … »,
//      « hors délai », entretien non validé, date du jour inconnue ; adresse
//      lue sur la fiche client (équipement, sinon chantier), absente →
//      « adresse e-mail non renseignée » ; mentions réelles seulement
//      (« non renseigné ») ; raison sociale de l'étiquette ; e-mail et mailto ;
//      relance « À faire » ; sans horloge ;
//   2. migration, lecture du fichier : une table nouvelle + son verrou
//      ordinaire, droits lecture + création seulement, règles d'accès du
//      modèle « bureau », aucune SECURITY DEFINER, rien d'existant modifié ;
//   3. base embarquée (PGlite) : migrations du pôle puis celle-ci ; envoi sur
//      un entretien validé seulement ; date d'un e-mail posée par la base ;
//      date future ou antérieure refusée ; ni modification ni suppression ;
//      ouvriers / comptes sans fiche / anonymes refusés ; retour arrière ;
//   4. branchement : page Interventions, relais e-mail EXISTANT (aucune
//      fonction serveur, clé ou règle d'accès nouvelle côté application),
//      journal des mises à jour.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  DELAI_ATTESTATION_JOURS, ADRESSE_NON_RENSEIGNEE, ajouterJours, echeanceAttestation, etatAttestation, envoisIntervention, texteEnvoi,
  adresseClient, modeleAttestation, htmlAttestation, courrielAttestation, lienMailto, erreursEnvoiManuel, nomFichierAttestation, attestationDisponible,
} from "../src/Energie/attestationEntretien.mjs";
import { relancesEnergie, PAGE_INTERVENTIONS } from "../src/Energie/relancesEnergie.mjs";
import { ENTREPRISE_ETIQUETTE } from "../src/Renovation/miseEnServiceClimEtiquette.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:"'])\/\/.*$/, "$1")).join("\n");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── 1. Module pur (données fictives) ───────────────────────────────────────
const I = (o = {}) => ({ id: "int-fictive-1", equipement_id: "eq-fictif-1", type: "entretien", statut: "validee", date_intervention: "2026-12-01",
  validee_par: "BUREAU FICTIF", validee_le: "2026-12-02T09:30:00Z", technicien_nom: "TECHNICIEN FICTIF", technicien_attestation: "APT-FICTIF-1",
  fluide: "R32", kg_charges: null, kg_recuperes: null, resultat_etancheite: "ok", mesures: { "pression HP bar": 18 }, observations: "Filtres nettoyés (fictif)", ...o });
const EQ = { id: "eq-fictif-1", client_id: "cl-fictif-1", client_nom: "Client FICTIF", adresse: "1 rue Fictive, 00000 Testville", chantier_id: "CH-FICTIF",
  type_unite: "exterieure", marque: "MARQUE FICTIVE", modele: "M-1", numero_serie: "SN-FICTIF", puissance_kw: null, fluide: "R32", charge_kg: 1 };
const ENVOI = (o = {}) => ({ id: "env-1", intervention_id: "int-fictive-1", canal: "email", envoyee_le: "2026-12-10", created_at: "2026-12-10T13:05:00Z", destinataire: "client.fictif@exemple.test", ...o });

await test("1. module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const code = sansCommentairesJs(lire("src/Energie/attestationEntretien.mjs"));
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|supabase|fetch\(|localStorage|performance\.now|window\.|document\./);
  assert.match(lire("src/Energie/attestationEntretien.js"), /^export \* from "\.\/attestationEntretien\.mjs";\s*$/);
});
await test("1. échéance : date de l'intervention + 15 jours (changement de mois, d'année, février bissextile)", () => {
  assert.equal(DELAI_ATTESTATION_JOURS, 15);
  assert.equal(echeanceAttestation(I()), "2026-12-16");
  assert.equal(echeanceAttestation(I({ date_intervention: "2026-12-20" })), "2027-01-04");
  assert.equal(ajouterJours("2024-02-20", 15), "2024-03-06");
  assert.equal(ajouterJours("2026-03-01", -1), "2026-02-28");
  assert.equal(echeanceAttestation(I({ date_intervention: "" })), null);
});
await test("1. états : à envoyer, dernier jour, en retard, envoyée le … à …, hors délai, plusieurs envois", () => {
  assert.equal(etatAttestation(I(), [], "2026-12-10").texte, "Attestation à envoyer au plus tard le 16/12/2026");
  assert.equal(etatAttestation(I(), [], "2026-12-16").code, "a_envoyer", "le 15e jour est encore dans le délai");
  const r = etatAttestation(I(), [], "2026-12-18");
  assert.equal(r.code, "en_retard"); assert.equal(r.retardJours, 2);
  assert.equal(r.texte, "Attestation en retard : à envoyer au plus tard le 16/12/2026 (2 jours de retard)");
  const e = etatAttestation(I(), [ENVOI()], "2026-12-18");
  assert.equal(e.code, "envoyee");
  assert.equal(e.texte, "Envoyée par e-mail le 10/12/2026 à 14:05 à client.fictif@exemple.test", "heure de Paris");
  const h = etatAttestation(I(), [ENVOI({ envoyee_le: "2026-12-17", created_at: "2026-12-17T08:00:00Z" })], "2026-12-18");
  assert.equal(h.code, "envoyee_hors_delai");
  assert.match(h.texte, /— hors délai de 15 jours \(à envoyer au plus tard le 16\/12\/2026\)$/);
  const m = etatAttestation(I(), [ENVOI({ id: "env-2", envoyee_le: "2026-12-12", created_at: "2026-12-12T08:00:00Z" }), ENVOI({ id: "env-3", canal: "manuel", envoyee_le: "2026-12-05", destinataire: null, created_by: "BUREAU FICTIF" })], "2026-12-18");
  assert.equal(m.envoi.id, "env-3", "le premier envoi fait foi");
  assert.equal(m.texte, "Envoyée le 05/12/2026 (envoi hors de l'application, saisi par BUREAU FICTIF) (2 envois)");
  assert.deepEqual(envoisIntervention([ENVOI({ intervention_id: "autre" })], "int-fictive-1"), []);
});
await test("1. impossibilités visibles : entretien non validé, rejeté, autre type, date du jour inconnue (jamais « à jour »)", () => {
  assert.equal(etatAttestation(I({ statut: "saisie" }), [], "2026-12-10").texte, "Attestation d'entretien à envoyer après la validation par le bureau, au plus tard le 16/12/2026");
  assert.equal(etatAttestation(I({ statut: "saisie" }), [], "2026-12-20").niveau, "en_retard");
  assert.equal(etatAttestation(I({ statut: "rejetee" }), [], "2026-12-10").code, "sans_objet");
  assert.equal(etatAttestation(I({ type: "depannage" }), [], "2026-12-10").code, "sans_objet");
  const x = etatAttestation(I(), [], "");
  assert.equal(x.code, "non_calculable");
  assert.match(x.texte, /date du jour inconnue : retard non calculable/);
  assert.equal(attestationDisponible(I()), true);
  assert.equal(attestationDisponible(I({ statut: "saisie" })), false);
});
await test("1. adresse : fiche client de l'équipement, sinon du chantier ; absente → « adresse e-mail non renseignée » ; invalide signalée", () => {
  const clients = [{ id: "cl-fictif-1", type: "particulier", prenom: "Camille", nom: "FICTIF", email: "" }, { id: "cl-fictif-2", type: "societe", raison_sociale: "SCI FICTIVE", email: "contact@sci-fictive.test" }];
  const chantiers = [{ id: "CH-FICTIF", client_id: "cl-fictif-2" }];
  assert.deepEqual(adresseClient(EQ, { clients, chantiers }).email, "contact@sci-fictive.test", "repli sur le client du chantier");
  assert.equal(adresseClient(EQ, { clients: [{ ...clients[0], email: "camille@exemple.test" }], chantiers }).source, "equipement");
  const sans = adresseClient(EQ, { clients: [clients[0]], chantiers: [] });
  assert.equal(sans.email, null); assert.equal(sans.texte, ADRESSE_NON_RENSEIGNEE);
  assert.equal(adresseClient({ ...EQ, client_id: null, chantier_id: null }, {}).texte, "adresse e-mail non renseignée");
  assert.match(adresseClient(EQ, { clients: [{ ...clients[0], email: "pas-une-adresse" }] }).texte, /adresse e-mail invalide/);
});
await test("1. attestation : données réelles seulement, « non renseigné » sinon, raison sociale de l'étiquette, capacité lue au coffre", () => {
  assert.equal(modeleAttestation({ intervention: I({ statut: "saisie" }) }).ok, false);
  assert.equal(modeleAttestation({ intervention: I({ type: "depannage" }) }).ok, false);
  const m = modeleAttestation({ intervention: I(), equipement: EQ, documentsCoffre: [] });
  assert.ok(m.ok);
  const v = Object.fromEntries(m.modele.sections.flatMap((s) => s.lignes).map((l) => [l.libelle, l.valeur]));
  assert.equal(v["Client"], "Client FICTIF");
  assert.equal(v["Puissance"], "non renseigné");
  assert.equal(v["Équivalent CO₂"], "0,675 t éq. CO₂");
  assert.equal(v["Entreprise"], ENTREPRISE_ETIQUETTE);
  assert.equal(ENTREPRISE_ETIQUETTE, "Profero", "raison sociale reprise de l'étiquette 2.2, pas inventée");
  assert.match(v["Attestation de capacité (fluides)"], /^non renseigné \(aucune attestation de capacité valide/);
  assert.equal(v["Validation"], "Validée par BUREAU FICTIF le 02/12/2026");
  const sansEq = modeleAttestation({ intervention: I({ technicien_nom: null, technicien_attestation: "" }), equipement: null, documentsCoffre: null });
  const w = Object.fromEntries(sansEq.modele.sections.flatMap((s) => s.lignes).map((l) => [l.libelle, l.valeur]));
  for (const k of ["Client", "Adresse de l'installation", "N° de série", "Technicien", "N° d'attestation d'aptitude"]) assert.equal(w[k], "non renseigné", k);
  assert.equal(w["Attestation de capacité (fluides)"], "non renseigné (coffre administratif non lu)");
  const coffre = [{ id: "d1", type_document: "attestation_capacite", numero: "CAP-FICTIVE-1", categorie: "I", date_delivrance: "2026-01-01", date_fin_validite: "2027-12-31" }];
  const c = modeleAttestation({ intervention: I(), equipement: EQ, documentsCoffre: coffre });
  assert.equal(c.modele.sections.flatMap((s) => s.lignes).find((l) => l.libelle.startsWith("Attestation de capacité")).valeur, "n° CAP-FICTIVE-1, catégorie I");
  const html = htmlAttestation(m.modele, { logoUrl: "/logo.png" });
  assert.match(html, /Attestation d'entretien — climatisation \/ pompe à chaleur/);
  assert.match(html, /Profero — Rénovation &amp; réhabilitation|Profero — Rénovation & réhabilitation/);
  assert.match(html, /<span class="nr">non renseigné<\/span>/);
  assert.match(html, /data-mesures/);
  assert.equal(nomFichierAttestation({ clientNom: "Client FICTIF", dateIntervention: "2026-12-01" }), "Attestation_entretien_Client_FICTIF_2026-12-01.pdf");
});
await test("1. e-mail et lien « ouvrir dans ma messagerie » ; pas de lien sans adresse", () => {
  const m = modeleAttestation({ intervention: I(), equipement: EQ, documentsCoffre: [] }).modele;
  const c = courrielAttestation(m);
  assert.equal(c.sujet, "Attestation d'entretien de votre climatisation — 01/12/2026");
  assert.match(c.texte, /ci-joint l'attestation d'entretien/);
  assert.doesNotMatch(c.html, /<script/i);
  const l = lienMailto("client.fictif@exemple.test", c);
  assert.match(l, /^mailto:client\.fictif%40exemple\.test\?subject=Attestation/);
  assert.match(decodeURIComponent(l), /Pièce jointe à ajouter/);
  assert.equal(lienMailto("", c), null);
  assert.equal(lienMailto("invalide", c), null);
});
await test("1. envoi saisi à la main : date obligatoire, ni future, ni antérieure à l'intervention", () => {
  assert.deepEqual(erreursEnvoiManuel({ envoyee_le: "" }, I(), "2026-12-18"), ["date d'envoi"]);
  assert.deepEqual(erreursEnvoiManuel({ envoyee_le: "2026-12-19" }, I(), "2026-12-18"), ["date d'envoi dans le futur"]);
  assert.deepEqual(erreursEnvoiManuel({ envoyee_le: "2026-11-30" }, I(), "2026-12-18"), ["date d'envoi antérieure à l'intervention"]);
  assert.deepEqual(erreursEnvoiManuel({ envoyee_le: "2026-12-05" }, I(), "2026-12-18"), []);
});
await test("1. tableau « À faire » : attestation à envoyer / en retard (même texte que la page), envoyée → plus de relance ; registre illisible → « lecture impossible »", () => {
  const pages = { [PAGE_INTERVENTIONS]: true };
  const base = { parc: [EQ], interventions: [I(), I({ id: "int-2", date_intervention: "2026-12-10" }), I({ id: "int-3", statut: "saisie" })] };
  const r = relancesEnergie({ aujourdhui: "2026-12-18", pages, sources: { ...base, attestations: [ENVOI({ intervention_id: "int-2" })] } }).filter((x) => x.categorie === "attestation_entretien");
  assert.deepEqual(r.map((x) => [x.id, x.niveau, x.echeance]), [["attestation-int-fictive-1", "en_retard", "2026-12-16"]]);
  assert.equal(r[0].texte, "Entretien du 01/12/2026 : Attestation en retard : à envoyer au plus tard le 16/12/2026 (2 jours de retard).");
  assert.equal(r[0].page, PAGE_INTERVENTIONS);
  const a = relancesEnergie({ aujourdhui: "2026-12-12", pages, sources: { ...base, attestations: [] } }).filter((x) => x.categorie === "attestation_entretien");
  assert.deepEqual(a.map((x) => x.niveau), ["a_faire", "a_faire"]);
  const ill = relancesEnergie({ aujourdhui: "2026-12-18", pages, sources: { ...base, attestations: null }, erreurs: { attestations: "panne fictive" } }).filter((x) => x.categorie === "attestation_entretien");
  assert.deepEqual(ill.map((x) => x.niveau), ["lecture_impossible"]);
  assert.equal(relancesEnergie({ aujourdhui: "2026-12-18", pages: {}, sources: { ...base, attestations: [] } }).filter((x) => x.categorie === "attestation_entretien").length, 0, "page Interventions non autorisée : rubrique absente");
});

// ─── 2. Migration : lecture du fichier ──────────────────────────────────────
const dirMig = join(racine, "supabase/migrations");
const fichiers = readdirSync(dirMig);
const trouve = (re) => fichiers.filter((f) => re.test(f));
const fMes = trouve(/^\d{14}_energie_mise_en_service_clim\.sql$/);
const fSig = trouve(/^\d{14}_energie_mise_en_service_signature\.sql$/);
const fParc = trouve(/^\d{14}_energie_parc_equipements\.sql$/);
const fAli = trouve(/^\d{14}_energie_parc_alimentation\.sql$/);
const fInt = trouve(/^\d{14}_energie_interventions\.sql$/);
const fAtt = trouve(/^\d{14}_energie_attestations_entretien\.sql$/);
const charger = (f) => (f.length === 1 ? lire(`supabase/migrations/${f[0]}`) : "");
const MIGRATION = charger(fAtt);
const ROLLBACK = lire("sql/202612_energie_attestations_entretien_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
await test("2. une seule migration <horodatage>_energie_attestations_entretien.sql, horodatage unique, après les interventions", () => {
  assert.equal(fAtt.length, 1);
  assert.equal(fichiers.filter((f) => f.slice(0, 14) === fAtt[0].slice(0, 14)).length, 1);
  assert.ok(fAtt[0] > fInt[0]);
});
await test("2. création seule : une table, une fonction ordinaire de verrou ; aucun SECURITY DEFINER, bucket, ni objet existant modifié", () => {
  for (const interdit of [/create or replace/, /\bdrop\b/, /security definer/, /alter policy/, /storage\./, /bucket/, /\bdelete from\b/, /\brename\b/,
    /disable row level security/, /set role/, /on delete cascade/, /on delete set null/, /update public\./, /insert into/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  assert.deepEqual([...sql.matchAll(/create table (?:public\.)?(\w+)/g)].map((m) => m[1]), ["energie_attestations_entretien"]);
  assert.deepEqual([...sql.matchAll(/create function ([\w.]+)/g)].map((m) => m[1]), ["public.energie_attestation_entretien_verrou"]);
  assert.match(sql, /returns trigger language plpgsql set search_path = '' as/);
  assert.deepEqual([...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]), ["public.energie_attestations_entretien"]);
  assert.match(sql, /references public\.energie_interventions\(id\) on delete restrict/);
});
await test("2. droits et règles d'accès : lecture + création seulement, rien pour anon, modèle « bureau » (RESTRICTIVE + bureau)", () => {
  const grants = [...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]);
  assert.deepEqual(grants, [
    "revoke all on public.energie_attestations_entretien from anon, authenticated;",
    "grant select, insert on public.energie_attestations_entretien to authenticated;",
  ]);
  assert.match(sql, /alter table public\.energie_attestations_entretien enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.energie_attestations_entretien as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(sql, /create policy "attestations entretien bureau" on public\.energie_attestations_entretien for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.equal([...sql.matchAll(/create policy/g)].length, 2);
});
await test("2. retour arrière : la table et sa fonction seulement", () => {
  assert.deepEqual(sansCommentairesSql(ROLLBACK).trim().toLowerCase().split(";").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean), [
    "drop table if exists public.energie_attestations_entretien",
    "drop function if exists public.energie_attestation_entretien_verrou()",
  ]);
});

// ─── 3. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch {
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
`;
const JETONS = {
  bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "admin" },
  ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
  sans_fiche: { sub: "00000000-0000-0000-0000-0000000000c1", collaborateur: false, role_metier: "admin" },
};

if (PGlite) {
  const db = new PGlite();
  await db.exec(SOCLE);
  for (const [nom, f] of [["fiche de mise en service", fMes], ["signature", fSig], ["parc", fParc], ["alimentation", fAli], ["interventions", fInt], ["attestations", fAtt]]) {
    assert.equal(f.length, 1, `migration ${nom} introuvable`);
    await db.exec(charger(f));
  }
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
  const auj = (await db.query(`select ((now() at time zone 'Europe/Paris')::date)::text d`)).rows[0].d;
  const intervention = async (type, date, valider) => {
    const extra = type === "controle_etancheite" ? ", resultat_etancheite" : "";
    const id = (await en("bureau", `insert into public.energie_interventions (equipement_id, type, date_intervention${extra}) values ($1, $2, $3${extra ? ", 'ok'" : ""}) returning id`, [eq, type, date])).rows[0].id;
    if (valider) await en("bureau", `update public.energie_interventions set statut = 'validee', validee_par = 'BUREAU FICTIF' where id = $1`, [id]);
    return id;
  };
  let eq = null; let iVal = null;
  const avant = ajouterJours(auj, -10);

  await test("3. table créée : RLS, deux règles (RESTRICTIVE + bureau), droits lecture + création (ar) pour authenticated, rien pour anon ; fonction non SECURITY DEFINER", async () => {
    const r = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = 'energie_attestations_entretien'`)).rows[0];
    assert.ok(r.relrowsecurity);
    assert.doesNotMatch(r.acl, /(^|[{,])anon=/);
    assert.equal(r.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "ar");
    assert.deepEqual((await db.query(`select policyname, permissive from pg_policies where tablename = 'energie_attestations_entretien' order by 1`)).rows,
      [{ policyname: "attestations entretien bureau", permissive: "PERMISSIVE" }, { policyname: "profero_collaborateurs_seulement", permissive: "RESTRICTIVE" }]);
    assert.equal((await db.query(`select prosecdef from pg_proc where proname = 'energie_attestation_entretien_verrou'`)).rows[0].prosecdef, false);
  });
  await test("3. envoi enregistré sur un entretien validé ; date d'un e-mail posée par la base (jour de Paris) ; envoi manuel daté", async () => {
    eq = (await en("bureau", `insert into public.energie_equipements (client_id, client_nom, type_unite, fluide, charge_kg) values ($1, 'Camille FICTIF', 'exterieure', 'R32', 1) returning id`, [CLIENT_FICTIF])).rows[0].id;
    iVal = await intervention("entretien", avant, true);
    const e = (await en("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le, destinataire, created_by) values ($1, 'email', '2000-01-01', 'client.fictif@exemple.test', 'BUREAU FICTIF') returning envoyee_le::text d`, [iVal])).rows[0];
    assert.equal(e.d, auj, "la date saisie par l'écran est remplacée par le jour réel");
    const m = (await en("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'manuel', $2) returning envoyee_le::text d`, [iVal, ajouterJours(avant, 2)])).rows[0];
    assert.equal(m.d, ajouterJours(avant, 2));
    const lignes = (await en("bureau", `select intervention_id::text, canal, envoyee_le::text, destinataire, created_at::text, created_by from public.energie_attestations_entretien`)).rows;
    const etat = etatAttestation({ id: iVal, type: "entretien", statut: "validee", date_intervention: avant }, lignes, auj);
    assert.equal(etat.code, "envoyee");
    assert.equal(etat.envoi.canal, "manuel", "le premier envoi (par date) fait foi");
  });
  await test("3. refus : entretien non validé, autre type d'intervention, e-mail sans destinataire, date future, date antérieure à l'intervention", async () => {
    const iSaisie = await intervention("entretien", avant, false);
    assert.match(await refuse("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'manuel', $2)`, [iSaisie, auj]), /après la validation/);
    const iDep = await intervention("depannage", avant, true);
    assert.match(await refuse("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'manuel', $2)`, [iDep, auj]), /intervention d'entretien/);
    assert.match(await refuse("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'email', $2)`, [iVal, auj]), /email_destinataire/);
    assert.match(await refuse("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'manuel', $2)`, [iVal, ajouterJours(auj, 1)]), /futur/);
    assert.match(await refuse("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'manuel', $2)`, [iVal, ajouterJours(avant, -1)]), /antérieure/);
    assert.match(await refuse("bureau", `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'fax', $2)`, [iVal, auj]), /canal/);
  });
  await test("3. registre : ni modification ni suppression (même par le propriétaire de la base), intervention protégée", async () => {
    assert.match(await refuse("bureau", `update public.energie_attestations_entretien set destinataire = 'x@exemple.test'`), /permission denied/);
    assert.match(await refuse("bureau", `delete from public.energie_attestations_entretien`), /permission denied/);
    assert.match(await refuse("postgres", `update public.energie_attestations_entretien set destinataire = 'x@exemple.test'`), /ne se modifie pas/);
    assert.match(await refuse("postgres", `delete from public.energie_attestations_entretien`), /ne se supprime pas/);
    assert.match(await refuse("postgres", `truncate public.energie_attestations_entretien`), /effacé en bloc/);
    assert.match(await refuse("postgres", `delete from public.energie_interventions where id = $1`, [iVal]), /ne se supprime pas|foreign key/);
  });
  await test("3. ouvrier, compte sans fiche collaborateur, anonyme : ni lecture ni écriture", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      assert.equal((await en(qui, `select count(*)::int n from public.energie_attestations_entretien`)).rows[0].n, 0, qui);
      await refuse(qui, `insert into public.energie_attestations_entretien (intervention_id, canal, envoyee_le) values ($1, 'manuel', $2)`, [iVal, auj]);
    }
    await refuse("anon", `select count(*) from public.energie_attestations_entretien`);
  });
  await test("3. retour arrière : table et fonction retirées, interventions intactes ; la migration se rejoue", async () => {
    const n = (await db.query(`select count(*)::int n from public.energie_interventions`)).rows[0].n;
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select to_regclass('public.energie_attestations_entretien') t`)).rows[0].t, null);
    assert.equal((await db.query(`select count(*)::int n from pg_proc where proname = 'energie_attestation_entretien_verrou'`)).rows[0].n, 0);
    assert.equal((await db.query(`select count(*)::int n from public.energie_interventions`)).rows[0].n, n);
    await db.exec(MIGRATION);
    assert.equal((await db.query(`select count(*)::int n from pg_policies where tablename = 'energie_attestations_entretien'`)).rows[0].n, 2);
  });
}

// ─── 4. Branchement ─────────────────────────────────────────────────────────
await test("4. page Interventions : bloc attestation sous chaque intervention, registre et adresses lus, date du jour en paramètre", () => {
  const page = lire("src/Energie/PageInterventions.jsx");
  assert.match(page, /import BlocAttestationEntretien from "\.\/BlocAttestationEntretien\.jsx";/);
  assert.match(page, /<BlocAttestationEntretien T=\{T\} intervention=\{i\}/);
  assert.match(page, /const aujourdhui = dateDuJour\(\);/);
  assert.match(page, /chargerContactsClients\(e\.liste \|\| \[\]\)/);
  const bloc = lire("src/Energie/BlocAttestationEntretien.jsx");
  assert.match(bloc, /etatAttestation\(intervention, envois, aujourdhui\)/);
  assert.match(bloc, /registre des envois illisible/);
  assert.match(bloc, /Ouvrir dans ma messagerie/);
  assert.match(bloc, /Envoyée autrement…/);
});
await test("4. envoi : relais e-mail EXISTANT (src/emailApi.js → /api/send-email), aucune fonction serveur ni clé nouvelle ; registre jamais modifié ni supprimé", () => {
  const d = lire("src/Energie/attestationEntretienDonnees.js");
  assert.match(d, /import \{ envoyerEmailApi \} from "\.\.\/emailApi";/);
  assert.match(d, /source: "energie-attestation-entretien"/);
  assert.doesNotMatch(d, /\.update\(|\.delete\(|\.upsert\(|RESEND|fetch\(/);
  assert.doesNotMatch(d, /from\("clients"\)\.(insert|update)/);
  for (const p of ["api/send-attestation.js", "api/attestation-entretien.js", "supabase/functions/attestation-entretien"]) assert.ok(!existsSync(join(racine, p)), p);
  assert.doesNotMatch(lire("src/access.js"), /attestation/i, "access.js non touché");
  assert.doesNotMatch(lire("api/_lib/autorisationEmail.js"), /attestation/i, "règles d'envoi inchangées");
});
await test("4. entrée du journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Profero Énergie : attestation d'entretien en PDF, envoyée au client par e-mail, avec le suivi du délai de 15 jours",\s*pages: \[\{ id: "energie-interventions", label: "Interventions" \}\]/);
});

if (process.exitCode) console.error("verif-energie-attestation-entretien : ÉCHEC");
else console.log(`verif-energie-attestation-entretien : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
