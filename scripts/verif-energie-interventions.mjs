#!/usr/bin/env node
// Pôle Énergie, tâche 1.3a — interventions rattachées au parc d'équipements,
// validées par le bureau. docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-interventions.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests ; aucun nom de chantier, de client ni d'ouvrier réel) :
//   1. module pur interventions.mjs : historique, dernier contrôle validé,
//      prochain contrôle (dernier contrôle validé, sinon mise en service),
//      cumuls par fluide ; une intervention « saisie » ne compte pas et est
//      signalée « en attente de validation » ; saisie ↔ ligne ; sans horloge ;
//   2. migration, lecture du fichier : création seule (une table, deux
//      fonctions ordinaires, trois déclencheurs), aucune fonction existante
//      réécrite, deux règles d'accès sur la seule table nouvelle ;
//   3. base embarquée (PGlite) : tâches précédentes puis cette migration ;
//      signer une fiche crée l'intervention « mise en service » validée de
//      chaque équipement (complément de charge sur l'unité extérieure) ;
//      verrou (saisie → validée / rejetée, figée ensuite, aucune
//      suppression) ; ouvriers, comptes sans fiche et anonymes refusés ;
//      rattrapage identique au déclencheur ; retour arrière ;
//   4. branchement des pages et journal des mises à jour.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  historiqueEquipement, dernierControleEtancheite, datesDernierControleValide, prochainControleEquipement, cumulsParFluide,
  interventionVide, versLigne as versLigneIntervention, depuisLigne, erreursSaisie, filtrerInterventions, nombreAValider,
  libelleStatut, texteVersMesures, mesuresVersTexte, EN_ATTENTE, FLUIDE_NON_RENSEIGNE,
} from "../src/Energie/interventions.mjs";
import { syntheseEquipement, filtrerEquipements } from "../src/Energie/parcEquipements.mjs";
import { PAGE_INTERVENTIONS, PAGES_ENERGIE, peutOuvrirPageEnergie, rolePagesPourEspace } from "../src/Energie/pagesEnergie.mjs";
import { ficheVide, uniteVide, versLigne, contenuSigne } from "../src/Renovation/miseEnServiceClim.mjs";
import { serialisationCanonique } from "../src/Renovation/securiteVersion.mjs";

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
const EQ = { id: "eq-fictif-1", client_nom: "Client fictif", type_unite: "exterieure", fluide: "R410A", charge_kg: 2.4, date_mise_en_service: "2024-03-10", chantier_id: "CH-FICTIF" };
const I = (o) => ({ equipement_id: EQ.id, statut: "validee", validee_par: "BUREAU FICTIF", validee_le: "2025-01-01T10:00:00Z", created_at: "2025-01-01T09:00:00Z", ...o });
const INTERVENTIONS = [
  I({ id: "i1", type: "mise_en_service", date_intervention: "2024-03-10", fluide: "R410A", kg_charges: 0.3 }),
  I({ id: "i2", type: "controle_etancheite", date_intervention: "2025-02-15", resultat_etancheite: "ok", fluide: "R410A" }),
  I({ id: "i3", type: "controle_etancheite", date_intervention: "2026-02-20", resultat_etancheite: "fuite", localisation_fuite: "raccord flare fictif", fluide: "R410A", statut: "saisie", validee_par: null, validee_le: null }),
  I({ id: "i4", type: "depannage", date_intervention: "2025-06-01", fluide: "R410A", kg_charges: 0.5, kg_recuperes: 1.2 }),
  I({ id: "i5", type: "recuperation", date_intervention: "2025-07-01", fluide: "r-32", kg_recuperes: 2, statut: "saisie", validee_par: null, validee_le: null }),
  I({ id: "i6", type: "entretien", date_intervention: "2025-08-01", fluide: "R32", kg_charges: 1, statut: "rejetee", validee_par: null, validee_le: null, rejetee_par: "BUREAU FICTIF", rejetee_le: "2025-08-02T08:00:00Z", motif_rejet: "doublon fictif" }),
  I({ id: "i7", type: "depannage", date_intervention: "2025-09-01", fluide: "", kg_charges: 0.2 }),
  { id: "autre", equipement_id: "eq-fictif-2", type: "controle_etancheite", date_intervention: "2026-01-01", statut: "validee", resultat_etancheite: "ok" },
];

await test("1. module pur : aucun accès Supabase ni horloge ; façade .js", () => {
  const code = sansCommentairesJs(lire("src/Energie/interventions.mjs"));
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|supabase|fetch\(|localStorage|performance\.now/);
  assert.deepEqual([...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]), ["./parcEquipements.mjs"]);
  assert.match(lire("src/Energie/interventions.js"), /^export \* from "\.\/interventions\.mjs";\s*$/);
});
await test("1. historique d'un équipement : le plus récent d'abord, statut lisible, « en attente » signalé", () => {
  const h = historiqueEquipement(INTERVENTIONS, EQ.id);
  assert.deepEqual(h.map((i) => i.id), ["i3", "i7", "i6", "i5", "i4", "i2", "i1"]);
  assert.equal(h[0].enAttente, true);
  assert.equal(h[0].statutTexte, EN_ATTENTE);
  assert.equal(h.find((i) => i.id === "i6").statutTexte, "Rejetée par BUREAU FICTIF le 02/08/2025 : doublon fictif");
  assert.equal(h.find((i) => i.id === "i2").statutTexte, "Validée par BUREAU FICTIF le 01/01/2025");
  assert.deepEqual(historiqueEquipement(INTERVENTIONS, ""), []);
});
await test("1. dernier contrôle : seul un contrôle VALIDÉ compte ; le contrôle saisi est signalé à part", () => {
  const d = dernierControleEtancheite(INTERVENTIONS, EQ.id);
  assert.equal(d.valide.id, "i2");
  assert.deepEqual(d.enAttente.map((i) => i.id), ["i3"]);
  assert.equal(d.texte, "Dernier contrôle le 15/02/2025 : aucune fuite — contrôle du 20/02/2026 en attente de validation par le bureau");
  assert.equal(dernierControleEtancheite([], EQ.id).texte, "Aucun contrôle d'étanchéité validé");
  assert.deepEqual(datesDernierControleValide(INTERVENTIONS), { [EQ.id]: "2025-02-15", "eq-fictif-2": "2026-01-01" });
});
await test("1. prochain contrôle : dernier contrôle validé + 12 mois (2,4 kg de R410A = 5,01 t, annuel), sinon mise en service", () => {
  const p = prochainControleEquipement(EQ, INTERVENTIONS, "2026-12-17");
  assert.equal(p.base, "dernier_controle");
  assert.equal(p.date, "2026-02-15");
  assert.equal(p.etat, "du");
  assert.equal(p.texte, "Contrôle dû depuis le 15/02/2026");
  assert.equal(p.attente, true, "le contrôle saisi du 20/02/2026 n'est pas pris en compte tant qu'il n'est pas validé");
  const valideAussi = INTERVENTIONS.map((i) => (i.id === "i3" ? { ...i, statut: "validee", validee_par: "BUREAU FICTIF", validee_le: "2026-02-21T08:00:00Z" } : i));
  assert.equal(prochainControleEquipement(EQ, valideAussi, "2026-12-17").date, "2027-02-20", "validé : il devient la base");
  const sans = prochainControleEquipement(EQ, [], "2026-12-17");
  assert.equal(sans.base, "mise_en_service");
  assert.equal(sans.date, "2025-03-10");
  // même chiffre que la page Parc (syntheseEquipement / filtrerEquipements)
  const dates = datesDernierControleValide(INTERVENTIONS);
  assert.equal(syntheseEquipement(EQ, "2026-12-17", [], { datesDernierControle: dates }).controle.texte, p.texte);
  assert.deepEqual(filtrerEquipements([EQ], { controleDu: true }, "2026-02-01", { datesDernierControle: dates }), [], "pas encore dû au 01/02/2026 (base : contrôle du 15/02/2025)");
  assert.equal(filtrerEquipements([EQ], { controleDu: true }, "2026-02-01").length, 1, "sans interventions : base mise en service, dû");
  assert.equal(syntheseEquipement(EQ, "2026-12-17").controle.date, "2025-03-10", "appel de la tâche 1.1 inchangé");
});
await test("1. cumuls par fluide : interventions validées seulement ; saisies comptées « en attente » ; rejetées ignorées ; fluide vide nommé", () => {
  const c = cumulsParFluide(INTERVENTIONS.filter((i) => i.equipement_id === EQ.id));
  assert.deepEqual(c.fluides, [
    { fluide: "R410A", kgCharges: 0.8, kgRecuperes: 1.2, nbInterventions: 2, sansPoids: 0 },
    { fluide: FLUIDE_NON_RENSEIGNE, kgCharges: 0.2, kgRecuperes: 0, nbInterventions: 1, sansPoids: 0 },
  ].sort((a, b) => a.fluide.localeCompare(b.fluide, "fr")));
  assert.equal(c.enAttente, 2, "i3 et i5 en attente, non comptées (les 2 kg de R32 récupérés n'entrent pas)");
  assert.ok(!c.fluides.some((f) => f.fluide === "R32"), "i5 saisie et i6 rejetée : R32 absent");
  const periode = cumulsParFluide(INTERVENTIONS, { du: "2025-01-01", au: "2025-12-31" });
  assert.deepEqual(periode.fluides.map((f) => [f.fluide, f.kgCharges, f.kgRecuperes]), [[FLUIDE_NON_RENSEIGNE, 0.2, 0], ["R410A", 0.5, 1.2]].sort((a, b) => a[0].localeCompare(b[0], "fr")));
  const sansPoids = cumulsParFluide([I({ id: "x", type: "recuperation", date_intervention: "2025-01-01", fluide: "R32", kg_recuperes: null })]);
  assert.deepEqual(sansPoids.fluides, [{ fluide: "R32", kgCharges: 0, kgRecuperes: 0, nbInterventions: 0, sansPoids: 1 }], "récupération sans poids : signalée, jamais 0 kg silencieux");
});
await test("1. liste : filtre « à valider », type ; compte des interventions en attente", () => {
  assert.deepEqual(filtrerInterventions(INTERVENTIONS, { aValider: true }).map((i) => i.id), ["i3", "i5"]);
  assert.deepEqual(filtrerInterventions(INTERVENTIONS, { type: "depannage" }).map((i) => i.id), ["i7", "i4"]);
  assert.equal(nombreAValider(INTERVENTIONS), 2);
  assert.equal(libelleStatut({ statut: "saisie" }), EN_ATTENTE);
});
await test("1. saisie ↔ ligne : vide → null (jamais 0), mesures « nom : valeur », photos une par ligne ; erreurs de saisie", () => {
  const v = interventionVide(EQ, "2026-12-17");
  assert.equal(v.fluide, "R410A"); assert.equal(v.chantier_id, "CH-FICTIF"); assert.equal(v.date_intervention, "2026-12-17");
  const l = versLigneIntervention({ ...v, type: "controle_etancheite", resultat_etancheite: "fuite", localisation_fuite: "vanne fictive", kg_charges: "", kg_recuperes: "0,5",
    mesures: "pression HP bar : 18,5\nsoufflage : 12\nnote libre fictive", photos: "photo-a.jpg\n\nphoto-b.jpg" });
  assert.equal(l.kg_charges, null); assert.equal(l.kg_recuperes, 0.5);
  assert.deepEqual(l.mesures, { "pression HP bar": 18.5, soufflage: 12, notes: "note libre fictive" });
  assert.deepEqual(l.photos, ["photo-a.jpg", "photo-b.jpg"]);
  assert.equal(l.localisation_fuite, "vanne fictive");
  assert.equal("statut" in l, false, "le statut n'est jamais écrit par le formulaire");
  assert.equal(versLigneIntervention({ ...v, resultat_etancheite: "ok", localisation_fuite: "ignorée" }).localisation_fuite, null);
  assert.deepEqual(texteVersMesures(mesuresVersTexte({ a: 1, b: { c: "x" } })), { a: 1, "b.c": "x" });
  assert.equal(depuisLigne({ ...l, photos: ["p1", "p2"], mesures: { a: 1 }, date_intervention: "2026-12-17" }).photos, "p1\np2");
  assert.deepEqual(erreursSaisie({}), ["équipement", "type d'intervention", "date de l'intervention"]);
  assert.deepEqual(erreursSaisie({ ...v, type: "controle_etancheite" }), ["résultat du contrôle d'étanchéité"]);
  assert.deepEqual(erreursSaisie({ ...v, type: "controle_etancheite", resultat_etancheite: "fuite" }), ["localisation de la fuite"]);
  assert.deepEqual(erreursSaisie({ ...v, type: "recuperation" }), ["kg récupérés (une récupération se pèse)"]);
  assert.deepEqual(erreursSaisie({ ...v, kg_charges: "-1" }), ["kg chargés (nombre de kg, 0 ou plus)"]);
  assert.deepEqual(erreursSaisie(v), []);
});

// ─── 2. Migration : lecture du fichier ──────────────────────────────────────
const dirMig = join(racine, "supabase/migrations");
const trouve = (re) => readdirSync(dirMig).filter((f) => re.test(f));
const fMes = trouve(/^\d{14}_energie_mise_en_service_clim\.sql$/);
const fSig = trouve(/^\d{14}_energie_mise_en_service_signature\.sql$/);
const fParc = trouve(/^\d{14}_energie_parc_equipements\.sql$/);
const fAli = trouve(/^\d{14}_energie_parc_alimentation\.sql$/);
const fInt = trouve(/^\d{14}_energie_interventions\.sql$/);
const charger = (f) => (f.length === 1 ? lire(`supabase/migrations/${f[0]}`) : "");
const MIGRATION = charger(fInt);
const ROLLBACK = lire("sql/202612_energie_interventions_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
await test("2. une seule migration <horodatage>_energie_interventions.sql, après l'alimentation du parc", () => {
  assert.equal(fInt.length, 1);
  assert.equal(fAli.length, 1);
  assert.ok(fInt[0] > fAli[0]);
});
await test("2. création seule : une table, deux fonctions ordinaires, trois déclencheurs ; aucune fonction existante réécrite", () => {
  for (const interdit of [/create or replace/, /\bdrop\b/, /security definer/, /alter policy/, /storage\./, /bucket/, /\btruncate public/, /\bdelete from\b/, /\brename\b/,
    /disable row level security/, /set role/, /on delete cascade/, /on delete set null/, /update public\./, /energie_parc_depuis_mise_en_service/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  assert.deepEqual([...sql.matchAll(/create table (?:public\.)?(\w+)/g)].map((m) => m[1]), ["energie_interventions"]);
  assert.deepEqual([...sql.matchAll(/create function ([\w.]+)\(/g)].map((m) => m[1]), ["public.energie_intervention_verrou", "public.energie_intervention_depuis_parc"]);
  assert.equal([...sql.matchAll(/returns trigger language plpgsql set search_path = '' as/g)].length, 2);
  assert.deepEqual([...sql.matchAll(/create trigger (\w+)/g)].map((m) => m[1]),
    ["energie_interventions_updated_at", "energie_interventions_verrou", "energie_interventions_sans_truncate", "energie_equipements_vers_interventions"]);
  assert.match(sql, /after insert on public\.energie_equipements for each row when \(new\.mise_en_service_id is not null\) execute function public\.energie_intervention_depuis_parc\(\)/);
  const alters = [...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]);
  assert.deepEqual(alters, ["public.energie_interventions"], "seul alter : la nouvelle table (RLS)");
  const ecritures = [...sql.matchAll(/\binsert into (public\.\w+)/g)].map((m) => m[1]);
  assert.ok(ecritures.length === 2 && ecritures.every((t) => t === "public.energie_interventions"), "n'écrit que dans la nouvelle table (déclencheur + rattrapage)");
  assert.match(sql, /references public\.energie_equipements\(id\) on delete restrict/);
  assert.match(sql, /references public\.chantiers\(id\) on delete restrict/);
  assert.match(sql, /references public\.chantier_mises_en_service_clim\(id\) on delete restrict/);
  assert.match(sql, /type text not null check \(type in \('mise_en_service', 'entretien', 'controle_etancheite', 'depannage', 'recuperation'\)\)/);
  assert.match(sql, /statut text not null default 'saisie' check \(statut in \('saisie', 'validee', 'rejetee'\)\)/);
  assert.doesNotMatch(sql, /kg_(charges|recuperes) numeric[^,]*default/, "poids : pas de valeur par défaut (non renseigné = null)");
  assert.match(sql, /execute function public\.set_updated_at\(\)/, "fonction de date existante");
});
await test("2. droits et règles d'accès : seulement sur la nouvelle table, modèle « bureau » (RESTRICTIVE + bureau), rien pour anon, pas de DELETE", () => {
  assert.match(sql, /alter table public\.energie_interventions enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.energie_interventions as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(sql, /create policy "interventions bureau" on public\.energie_interventions for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.equal([...sql.matchAll(/create policy/g)].length, 2);
  const grants = [...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]);
  assert.deepEqual(grants, ["revoke all on public.energie_interventions from anon, authenticated;", "grant select, insert, update on public.energie_interventions to authenticated;"]);
});
await test("2. retour arrière : déclencheur, fonctions et table nouvelles seulement", () => {
  assert.deepEqual(sansCommentairesSql(ROLLBACK).trim().toLowerCase().split(";").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean), [
    "drop trigger if exists energie_equipements_vers_interventions on public.energie_equipements",
    "drop function if exists public.energie_intervention_depuis_parc()",
    "drop table if exists public.energie_interventions",
    "drop function if exists public.energie_intervention_verrou()",
  ]);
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
`;
const PNG_FICTIF = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const sha256 = (t) => createHash("sha256").update(t, "utf8").digest("hex");

/** Fiche fictive complète : R32, charge usine 1,2 kg + complément 0,3 kg. */
function ficheFictive(unites = [["exterieure", "EXT-FICTIF-1"], ["interieure", "INT-FICTIF-1"]]) {
  const f = ficheVide({ attestationCapacite: "CAPACITE-FICTIVE-000" });
  f.date_intervention = "2026-12-10";
  f.unites = unites.map(([type, serie], i) => ({ ...uniteVide(type), marque: "MARQUE FICTIVE", modele: `MODELE-${i}`, numero_serie: serie }));
  f.fluide = { type: "R32", precision: "", charge_usine_kg: "1,2", complement_kg: "0,3" };
  f.etancheite = { methode: "azote", pression_bar: "40", duree_min: "15", resultat: "ok" };
  f.tirage_vide = { valeur: "0,5", unite: "mbar", duree_min: "30" };
  f.mesures.froid = { soufflage_c: "12", reprise_c: "24" };
  f.mesures.observations = "Observation fictive";
  f.technicien = { nom: "OUVRIER FICTIF", attestation_aptitude: "APT-FICTIVE", attestation_capacite_entreprise: "CAPACITE-FICTIVE-000" };
  return f;
}

const JETONS = {
  bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "admin" },
  conducteur: { sub: "00000000-0000-0000-0000-0000000000a2", collaborateur: true, role_metier: "conducteur" },
  ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
  sans_fiche: { sub: "00000000-0000-0000-0000-0000000000c1", collaborateur: false, role_metier: "admin" },
};

async function base({ avecInterventions = true } = {}) {
  const db = new PGlite();
  await db.exec(SOCLE);
  for (const [nom, f] of [["fiche de mise en service", fMes], ["signature", fSig], ["parc", fParc], ["alimentation", fAli]]) {
    assert.equal(f.length, 1, `migration ${nom} introuvable`);
    await db.exec(charger(f));
  }
  if (avecInterventions) await db.exec(MIGRATION);
  const en = (qui, q, params = []) => db.transaction(async (tx) => {
    if (qui === "postgres") return tx.query(q, params);
    await tx.exec(`set local role ${qui === "anon" ? "anon" : "authenticated"};`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(JETONS[qui] || {})]);
    return tx.query(q, params);
  });
  const creer = async (contenu) => (await en("bureau", `insert into public.chantier_mises_en_service_clim (chantier_id, date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien)
      values ('CH-CLIM-FICTIF', $1, $2, $3, $4, $5, $6, $7) returning id`,
    [contenu.date_intervention, JSON.stringify(contenu.unites), JSON.stringify(contenu.fluide), JSON.stringify(contenu.etancheite), JSON.stringify(contenu.tirage_vide),
      JSON.stringify(contenu.mesures), JSON.stringify(contenu.technicien)])).rows[0].id;
  const signer = async (id) => {
    const ligne = (await en("postgres", `select id, chantier_id, statut, date_intervention::text date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, refait_depuis
      from public.chantier_mises_en_service_clim where id = $1`, [id])).rows[0];
    const c = contenuSigne({ ligne, chantier: { id: ligne.chantier_id, nom: "Chantier clim fictif" }, client: "CLIENT FICTIF", adresse: "1 rue Fictive, 00000 Testville" });
    return en("bureau", `update public.chantier_mises_en_service_clim set statut = 'signee', contenu_signe = $2, empreinte = $3, signature_client = $4, signee_par = 'BUREAU FICTIF'
      where id = $1 and statut = 'brouillon' returning statut`,
    [id, JSON.stringify(c), sha256(serialisationCanonique(c)), JSON.stringify({ nom: "CLIENT FICTIF", image: PNG_FICTIF })]);
  };
  return { db, en, creer, signer };
}

const COLS_COMPARAISON = `e.numero_serie, i.type, i.date_intervention::text d, i.chantier_id, i.technicien_nom, i.technicien_attestation, i.fluide, i.kg_charges::float8 kg_charges,
  i.kg_recuperes, i.resultat_etancheite, i.mesures, i.observations, i.statut, i.validee_par, i.created_by, (i.mise_en_service_id = e.mise_en_service_id) meme_fiche`;

if (PGlite) {
  const { db, en, creer, signer } = await base();
  const refuse = async (qui, q, params = []) => {
    try { await en(qui, q, params); } catch (e) { return e.message; }
    throw new Error(`aurait dû être refusé pour ${qui} : ${q}`);
  };
  const interventionsDe = async (ficheId) => (await en("postgres", `select ${COLS_COMPARAISON} from public.energie_interventions i join public.energie_equipements e on e.id = i.equipement_id
    where e.mise_en_service_id = $1 and i.type = 'mise_en_service' order by e.mise_en_service_unite`, [ficheId])).rows;
  const COLS_INS = ["equipement_id", "chantier_id", "type", "date_intervention", "technicien_nom", "technicien_attestation", "fluide", "kg_charges", "kg_recuperes",
    "resultat_etancheite", "localisation_fuite", "mesures", "observations", "numero_bsff", "photos"];
  const inserer = (qui, saisie, extra = "") => {
    const l = versLigneIntervention(saisie);
    return en(qui, `insert into public.energie_interventions (${COLS_INS.join(", ")}) values (${COLS_INS.map((_, i) => `$${i + 1}`).join(", ")}) ${extra} returning *`,
      COLS_INS.map((k) => (k === "mesures" || k === "photos" ? JSON.stringify(l[k]) : l[k])));
  };

  await test("3. table créée : RLS, deux règles (RESTRICTIVE + bureau), droits arw pour authenticated, rien pour anon ; fonctions ordinaires", async () => {
    const t = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = 'energie_interventions'`)).rows[0];
    assert.ok(t.relrowsecurity);
    assert.doesNotMatch(t.acl, /(^|[{,])anon=/);
    assert.equal(t.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "arw");
    const pol = (await db.query(`select policyname, permissive from pg_policies where tablename = 'energie_interventions' order by 1`)).rows;
    assert.deepEqual(pol, [{ policyname: "interventions bureau", permissive: "PERMISSIVE" }, { policyname: "profero_collaborateurs_seulement", permissive: "RESTRICTIVE" }]);
    assert.deepEqual((await db.query(`select proname, prosecdef from pg_proc where proname like 'energie_intervention%' order by 1`)).rows,
      [{ proname: "energie_intervention_depuis_parc", prosecdef: false }, { proname: "energie_intervention_verrou", prosecdef: false }]);
  });

  let ficheA = null;
  let eqExt = null;
  let eqInt = null;
  await test("3. signer une fiche : chaque équipement reçoit son intervention « mise en service » validée, complément de charge sur l'unité extérieure", async () => {
    ficheA = await creer(versLigne(ficheFictive()));
    assert.equal((await db.query(`select count(*)::int n from public.energie_interventions`)).rows[0].n, 0, "brouillon : rien");
    await signer(ficheA);
    const r = await interventionsDe(ficheA);
    assert.equal(r.length, 2);
    for (const i of r) {
      assert.equal(i.type, "mise_en_service");
      assert.equal(i.statut, "validee");
      assert.equal(i.validee_par, "BUREAU FICTIF");
      assert.equal(i.created_by, "BUREAU FICTIF");
      assert.equal(i.d, "2026-12-10");
      assert.equal(i.chantier_id, "CH-CLIM-FICTIF");
      assert.equal(i.technicien_nom, "OUVRIER FICTIF");
      assert.equal(i.technicien_attestation, "APT-FICTIVE");
      assert.equal(i.fluide, "R32");
      assert.equal(i.observations, "Observation fictive");
      assert.equal(i.meme_fiche, true);
      assert.equal(i.mesures.tirage_vide.duree_min, 30);
      assert.equal(i.mesures.essai_etancheite_azote.pression_bar, 40);
      assert.equal(i.mesures.fonctionnement.froid.soufflage_c, 12);
    }
    assert.equal(r[0].numero_serie, "EXT-FICTIF-1");
    assert.equal(r[0].kg_charges, 0.3, "complément ajouté sur place (exemple issu des tests, données fictives)");
    assert.deepEqual([r[0].mesures.charge_circuit_kg, r[0].mesures.charge_usine_kg, r[0].mesures.complement_kg], [1.5, 1.2, 0.3]);
    assert.equal(r[1].kg_charges, null, "unité intérieure : pas de charge");
    assert.equal(r[1].mesures.charge_circuit_kg, undefined);
    const eqs = (await en("postgres", `select id, type_unite from public.energie_equipements where mise_en_service_id = $1 order by mise_en_service_unite`, [ficheA])).rows;
    eqExt = eqs[0].id; eqInt = eqs[1].id;
  });
  await test("3. une seule intervention de mise en service par équipement ; impossible d'en fabriquer une à la main", async () => {
    const m = await refuse("bureau", `insert into public.energie_interventions (equipement_id, mise_en_service_id, type, date_intervention, statut, validee_par, validee_le)
      values ($1, $2, 'mise_en_service', '2026-12-10', 'validee', 'X', now())`, [eqExt, ficheA]);
    assert.match(m, /duplicate key|unique/i);
    const autre = await creer(versLigne(ficheFictive([["exterieure", "EXT-FICTIF-2"]])));
    const m2 = await refuse("bureau", `insert into public.energie_interventions (equipement_id, mise_en_service_id, type, date_intervention, statut, validee_par, validee_le)
      values ($1, $2, 'mise_en_service', '2026-12-10', 'validee', 'X', now())`, [eqExt, autre]);
    assert.match(m2, /vient de la signature/);
    // unité rattachée à la main à une fiche encore en brouillon : pas d'intervention
    await en("bureau", `insert into public.energie_equipements (client_nom, type_unite, mise_en_service_id, mise_en_service_unite) values ('Fictif', 'exterieure', $1, 0)`, [autre]);
    assert.equal((await interventionsDe(autre)).length, 0);
    await signer(autre);
    assert.equal((await interventionsDe(autre)).length, 0, "unité déjà au parc : la signature ne la recrée pas, pas d'intervention en double");
  });

  let idSaisie = null;
  await test("3. le bureau saisit une intervention : « saisie » ; il ne peut pas la créer déjà validée ; elle se modifie tant qu'elle est saisie", async () => {
    const s = { ...interventionVide({ id: eqExt, chantier_id: "CH-CLIM-FICTIF", fluide: "R32" }, "2026-12-15"), type: "controle_etancheite", resultat_etancheite: "ok", technicien_nom: "OUVRIER FICTIF" };
    const r = await inserer("bureau", s);
    idSaisie = r.rows[0].id;
    assert.equal(r.rows[0].statut, "saisie");
    assert.match(await refuse("bureau", `insert into public.energie_interventions (equipement_id, type, date_intervention, statut, validee_par, validee_le) values ($1, 'entretien', '2026-12-15', 'validee', 'X', now())`, [eqExt]),
      /se crée « saisie »/);
    await en("bureau", `update public.energie_interventions set observations = 'corrigé (fictif)' where id = $1`, [idSaisie]);
    await refuse("bureau", `update public.energie_interventions set validee_par = 'X' where id = $1`, [idSaisie]);
    assert.match(await refuse("bureau", `insert into public.energie_interventions (equipement_id, type, date_intervention) values ($1, 'controle_etancheite', '2026-12-15')`, [eqExt]), /controle_avec_resultat/);
    assert.match(await refuse("bureau", `insert into public.energie_interventions (equipement_id, type, date_intervention, resultat_etancheite) values ($1, 'controle_etancheite', '2026-12-15', 'fuite')`, [eqExt]), /fuite_localisee/);
  });
  await test("3. validation : heure posée par la base ; le contenu ne peut pas changer en même temps ; validée = figée, aucune suppression", async () => {
    await refuse("bureau", `update public.energie_interventions set statut = 'validee', validee_par = 'BUREAU FICTIF', kg_charges = 9 where id = $1`, [idSaisie]);
    await refuse("bureau", `update public.energie_interventions set statut = 'validee' where id = $1`, [idSaisie]);
    const r = await en("bureau", `update public.energie_interventions set statut = 'validee', validee_par = 'BUREAU FICTIF', validee_le = '2000-01-01' where id = $1 returning validee_le::text`, [idSaisie]);
    assert.ok(!r.rows[0].validee_le.startsWith("2000"), "heure de la base, pas celle envoyée");
    assert.match(await refuse("bureau", `update public.energie_interventions set observations = 'x' where id = $1`, [idSaisie]), /validée/);
    assert.match(await refuse("bureau", `update public.energie_interventions set statut = 'saisie', validee_par = null, validee_le = null where id = $1`, [idSaisie]), /validée/);
    await refuse("bureau", `delete from public.energie_interventions where id = $1`, [idSaisie]);
    assert.match(await refuse("postgres", `delete from public.energie_interventions where id = $1`, [idSaisie]), /ne se supprime pas/);
    assert.match(await refuse("postgres", `truncate public.energie_interventions`), /effacées en bloc/);
    const miseEnService = (await en("postgres", `select id from public.energie_interventions where equipement_id = $1 and type = 'mise_en_service'`, [eqExt])).rows[0].id;
    await refuse("bureau", `update public.energie_interventions set kg_charges = 5 where id = $1`, [miseEnService]);
  });
  await test("3. rejet : motif obligatoire ; rejetée = figée", async () => {
    const r = await inserer("bureau", { ...interventionVide({ id: eqInt }, "2026-12-16"), type: "depannage" });
    const id = r.rows[0].id;
    assert.match(await refuse("bureau", `update public.energie_interventions set statut = 'rejetee', rejetee_par = 'BUREAU FICTIF' where id = $1`, [id]), /rejetee_motivee/);
    const ok = await en("bureau", `update public.energie_interventions set statut = 'rejetee', rejetee_par = 'BUREAU FICTIF', motif_rejet = 'doublon fictif' where id = $1 returning rejetee_le`, [id]);
    assert.ok(ok.rows[0].rejetee_le);
    assert.match(await refuse("bureau", `update public.energie_interventions set observations = 'x' where id = $1`, [id]), /rejetée/);
  });
  await test("3. ouvrier, compte sans fiche collaborateur, anonyme : ni lecture ni écriture (l'accès des ouvriers viendra en 1.3b)", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      assert.equal((await en(qui, `select count(*)::int n from public.energie_interventions`)).rows[0].n, 0, qui);
      await refuse(qui, `insert into public.energie_interventions (equipement_id, type, date_intervention) values ($1, 'entretien', '2026-12-15')`, [eqExt]);
    }
    await refuse("anon", `select count(*) from public.energie_interventions`);
    assert.ok((await en("conducteur", `select count(*)::int n from public.energie_interventions`)).rows[0].n > 0, "conducteur = bureau");
  });
  await test("3. calculs sur les lignes de la base : le contrôle validé devient la base du prochain contrôle ; le saisi est « en attente »", async () => {
    const eq = (await en("postgres", `select id::text, type_unite, fluide, charge_kg::float8, date_mise_en_service::text, mise_en_service_id::text, retire_le from public.energie_equipements where id = $1`, [eqExt])).rows[0];
    eq.charge_kg = 10; // fictif : 10 kg de R32 = 6,75 t, contrôle annuel
    await inserer("bureau", { ...interventionVide({ id: eqExt }, "2027-01-05"), type: "controle_etancheite", resultat_etancheite: "fuite", localisation_fuite: "vanne fictive" });
    const lignes = (await en("bureau", `select equipement_id::text, type, date_intervention::text, statut, resultat_etancheite, localisation_fuite, kg_charges::float8, kg_recuperes::float8, fluide, created_at::text from public.energie_interventions`)).rows;
    const p = prochainControleEquipement(eq, lignes, "2027-02-01");
    assert.equal(p.base, "dernier_controle");
    assert.equal(p.date, "2027-12-15", "contrôle validé du 15/12/2026 + 12 mois");
    assert.equal(p.attente, true, "contrôle du 05/01/2027 en attente de validation");
    const c = cumulsParFluide(lignes);
    assert.deepEqual(c.fluides.map((f) => [f.fluide, f.kgCharges]), [["R32", 0.3]], "seul le complément de la mise en service validée compte");
  });
  await test("3. rattrapage : une base où des fiches ont été signées AVANT la migration reçoit exactement les mêmes interventions", async () => {
    const b = await base({ avecInterventions: false });
    const f1 = await b.creer(versLigne(ficheFictive()));
    await b.signer(f1);
    const f2 = await b.creer(versLigne(ficheFictive([["exterieure", "EXT-A"], ["exterieure", "EXT-B"]])));
    await b.signer(f2);
    await b.db.exec(MIGRATION);
    const lire2 = async (db2, fid) => (await db2.query(`select ${COLS_COMPARAISON} from public.energie_interventions i join public.energie_equipements e on e.id = i.equipement_id
      where e.mise_en_service_id = $1 and i.type = 'mise_en_service' order by e.mise_en_service_unite`, [fid])).rows;
    assert.deepEqual(await lire2(b.db, f1), await interventionsDe(ficheA), "même correspondance que le déclencheur");
    const r2 = await lire2(b.db, f2);
    assert.equal(r2.length, 2);
    assert.deepEqual(r2.map((i) => i.kg_charges), [null, null], "plusieurs unités extérieures : charge à répartir, aucun poids inventé");
    await b.db.exec(MIGRATION.replace(/^[\s\S]*?-- 4\. Rattrapage/m, "-- 4. Rattrapage").replace(/-- 5\. Droits[\s\S]*$/m, ""));
    assert.equal((await b.db.query(`select count(*)::int n from public.energie_interventions`)).rows[0].n, 4, "rattrapage rejoué : aucun doublon");
  });
  await test("3. retour arrière : table, fonctions et déclencheur retirés ; parc et alimentation intacts", async () => {
    const avant = (await db.query(`select count(*)::int n from public.energie_equipements`)).rows[0].n;
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select to_regclass('public.energie_interventions') t`)).rows[0].t, null);
    assert.equal((await db.query(`select count(*)::int n from pg_proc where proname like 'energie_intervention%'`)).rows[0].n, 0);
    assert.equal((await db.query(`select count(*)::int n from public.energie_equipements`)).rows[0].n, avant);
    const f = await creer(versLigne(ficheFictive([["exterieure", "EXT-APRES-RETOUR"]])));
    await signer(f);
    assert.equal((await db.query(`select count(*)::int n from public.energie_equipements`)).rows[0].n, avant + 1, "l'alimentation du parc (tâche 1.2) fonctionne toujours");
  });
}

// ─── 4. Branchement ─────────────────────────────────────────────────────────
await test("4. page « Interventions » déclarée dans pagesEnergie.mjs : Énergie seulement, rôles de l'espace (admin aujourd'hui), jamais Rénovation", () => {
  assert.equal(PAGE_INTERVENTIONS, "energie-interventions");
  assert.ok(PAGES_ENERGIE.some((p) => p.id === PAGE_INTERVENTIONS && p.label === "Interventions"));
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_INTERVENTIONS, "energie"), true);
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_INTERVENTIONS, "renovation"), false);
  assert.equal(peutOuvrirPageEnergie("ouvrier", PAGE_INTERVENTIONS, "energie"), false);
  assert.ok(!rolePagesPourEspace({ admin: ["dashboard", PAGE_INTERVENTIONS] }, "renovation").admin.includes(PAGE_INTERVENTIONS));
  assert.doesNotMatch(lire("src/access.js"), /energie-interventions|interventions/i, "access.js non touché");
});
await test("4. App.jsx et menu : page rendue seulement si canAccess ; entrées de menu", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /const PageInterventions\s*= lazy\(\(\) => import\("\.\/Energie\/PageInterventions"\)\);/);
  assert.match(app, /\{p===PAGE_INTERVENTIONS\s*&& \(canAccess\(role,PAGE_INTERVENTIONS\)\s*\? <PageInterventions T=\{T\} profil=\{profil\} chantiers=\{chantiersExploitation\}\/> : <AccesRefuse/);
  const nav = lire("src/Renovation/Navigation.jsx");
  assert.equal([...nav.matchAll(/id:"energie-interventions"/g)].length, 2);
});
await test("4. pages : historique et « Nouvelle intervention » sur le Parc ; « À valider », Valider / Rejeter réservés au bureau", () => {
  const parc = lire("src/Energie/PageParcEquipements.jsx");
  assert.match(parc, /datesDernierControleValide\(interventions\.liste \|\| \[\]\)/);
  assert.match(parc, /syntheseEquipement\(e, aujourdhui, liste \|\| \[\], \{ datesDernierControle \}\)/, "même calcul que la page Interventions");
  assert.match(parc, /filtrerEquipements\(liste \|\| \[\], filtres, aujourdhui, \{ datesDernierControle \}\)/);
  assert.match(parc, /Nouvelle intervention/);
  assert.match(parc, /<HistoriqueInterventions historique=\{historiqueEquipement\(interventions\.liste, e\.id\)\}/);
  const page = lire("src/Energie/PageInterventions.jsx");
  assert.match(page, /TITRE_PAGE_INTERVENTIONS = "Interventions"/);
  assert.match(page, /data-filtre="a-valider"/);
  assert.match(page, /cumulsParFluide\(liste \|\| \[\]\)/);
  const bloc = lire("src/Energie/BlocInterventions.jsx");
  assert.match(bloc, /if \(!peutValider \|\| !estEnAttente\(intervention\)\) return null;/);
  assert.match(bloc, /motifRejetValide\(rejet\)/);
  for (const f of [parc, page]) assert.match(f, /String\(profil\.role \|\| ""\)\.toLowerCase\(\) !== "ouvrier"/);
  const donnees = lire("src/Energie/interventionsDonnees.js");
  assert.doesNotMatch(donnees, /\.delete\(/, "aucune suppression");
  assert.match(donnees, /\.eq\("statut", "saisie"\)/);
  assert.doesNotMatch(lire("src/Renovation/miseEnServiceClimDonnees.js"), /energie_interventions/, "la mise en service → intervention se fait en base, pas dans l'application");
});
await test("4. entrée du journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Profero Énergie : interventions sur le parc, validées par le bureau"/);
});

if (process.exitCode) console.error(`verif-energie-interventions : ÉCHEC`);
else console.log(`verif-energie-interventions : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
