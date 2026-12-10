#!/usr/bin/env node
// Vérifie les photos et le mémorandum des propositions de l'espace client (tâche 9b du projet portail-client-invest) :
//   - la migration 20261210170000 : une table de mémorandums figés (policy profero_collaborateurs_seulement, AUCUNE
//     policy d'écriture, figée une fois écrite), une fonction de figeage SECURITY DEFINER qui vérifie chaque ligne
//     contre la version validée, une vue client listant ses colonnes, un contrôle d'accès aux photos qui ne rend
//     qu'un nombre, des chemins réservés à la clé de service, l'aperçu redéfini ; jamais invest_dossier_etapes ;
//   - sur un VRAI PostgreSQL (PGlite) : contenu préparé par le module du bureau (memorandum.mjs) accepté pour les
//     trois stratégies ; contenus piégés (honoraires, chiffre modifié, texte, clé en plus…) REFUSÉS ; anon, compte
//     sans rôle, collaborateur sans droits, client → refusés ; un client ne voit que SES mémorandums et photos ;
//     envoi retiré → plus rien ; aperçu identique ; format des chiffres identique JS / base ; retour arrière ;
//   - l'affichage : chargement, erreur, aucune photo, photos non disponibles, mémorandum non disponible ; aucun
//     mot interne dans le mémorandum du client ; adresse seulement si la base la fournit ;
//   - la fonction Edge : contrôle par la base AVANT la clé de service, jamais de chemin renvoyé.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-photos-memorandum.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import { construireSource, simulationsDuBien } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { figerPresentation } from "../src/Invest/opportunites/supports/presentation.mjs";
import { donneesPubliquesAFiger } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";
import { texteValeur } from "../src/Invest/opportunites/supports/indicateursPublics.mjs";
import { construireHtmlMemorandum } from "../src/Invest/opportunites/supports/memorandum.mjs";
import { memorandumAFiger, contenuMemorandumClient, memorandumBaseNonAJour, CLES_CONTENU, CLES_MEMO } from "../src/Invest/opportunites/memorandumClient.mjs";
import { sectionMemorandums, etatMemorandum, etatPhotos, donneesMemorandumClient, adresseMemorandum, COLONNES_MEMORANDUMS, TEXTES_MEMORANDUM, TEXTES_PHOTOS } from "../src/Portail/memorandumVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION_9A = "supabase/migrations/20261210150000_portail_client_invest_propositions.sql";
const MIGRATION = "supabase/migrations/20261210170000_portail_client_invest_photos_memorandum.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_photos_memorandum_rollback.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire(ROLLBACK_F);
const EDGE = lire("supabase/functions/portail-proposition-photos/index.ts");
const fonction = (nom) => (CODE.match(new RegExp(`create function public\\.${nom}\\([\\s\\S]*?\\$\\$;`)) || [])[0] || "";

// ── 1. Migration (lecture du SQL) ─────────────────────────────────────────────────────────────────
test("1. migration : une table, sa policy restrictive, des fonctions, une vue, l'aperçu redéfini ; aucune suppression", () => {
  assert.ok(!/\b(drop|truncate|delete\s+from|update\s+public\.(?!invest_opportunite_memorandums))/i.test(CODE), "aucune suppression ni réécriture");
  assert.ok(!/invest_dossier_etapes/.test(CODE), "jamais invest_dossier_etapes");
  assert.match(CODE, /create table public\.invest_opportunite_memorandums \(/);
  assert.match(CODE, /alter table public\.invest_opportunite_memorandums enable row level security;/);
  assert.match(CODE, /create policy profero_collaborateurs_seulement on public\.invest_opportunite_memorandums as restrictive for all to authenticated/);
  const policies = [...CODE.matchAll(/create policy (\w+) on public\.invest_opportunite_memorandums[^;]*?for (\w+)/g)].map((m) => `${m[1]}:${m[2]}`);
  assert.deepEqual(policies, ["profero_collaborateurs_seulement:all", "invest_opportunite_memorandums_lecture:select"], "aucune policy d'écriture");
  assert.match(CODE, /revoke all on public\.invest_opportunite_memorandums from public, anon, authenticated;\s+grant select on public\.invest_opportunite_memorandums to authenticated;/);
  for (const f of ["invest_figer_memorandum", "portail_photos_proposition"]) {
    assert.match(fonction(f), /security definer\s+set search_path = ''/, `${f} : SECURITY DEFINER à search_path vide`);
  }
  assert.match(CODE, /create or replace function public\.portail_apercu_client\(p_client_id uuid\)[\s\S]*?security definer\s+set search_path = ''/);
  for (const f of ["invest_envoi_photos_chemins", "invest_memorandum_controle"]) assert.ok(!/security definer/.test(fonction(f)), `${f} : sans SECURITY DEFINER`);
  assert.match(CODE, /revoke all on function public\.invest_envoi_photos_chemins\(uuid\) from public, anon, authenticated;\s+grant execute on function public\.invest_envoi_photos_chemins\(uuid\) to service_role;/);
  assert.match(CODE, /grant execute on function public\.portail_photos_proposition\(uuid\) to authenticated;/);
  assert.match(CODE, /grant execute on function public\.invest_figer_memorandum\(uuid, jsonb\) to authenticated;/);
  const vue = (CODE.match(/create view public\.portail_memorandums with \(security_barrier = true\) as([\s\S]*?);\s*\n/) || [])[1] || "";
  assert.ok(vue && !/\bselect \*|\.\*/.test(vue), "vue : colonnes listées une par une");
  assert.match(vue, /e\.client_id = \(select public\.portail_client_id\(\)\)/, "vue filtrée sur le client connecté");
  assert.match(vue, /e\.statut = 'envoyee'/, "vue : envois actifs seulement");
  assert.ok(!/chemin|photos|adresse|reference|coordonnees/.test(vue), "vue : aucun chemin, adresse, référence ni coordonnées");
  assert.match(vue, /!~\* 'honoraire'/, "vue : ligne d'honoraires écartée");
});
test("2. retour arrière : sauvegarde datée protégée AVANT suppression ; aperçu de la tâche 9a restauré", () => {
  const code = ROLLBACK.replace(/--.*$/gm, "");
  const ordre = ["create table if not exists public.invest_opportunite_memorandums_sauvegarde_20261210 as", "drop view if exists public.portail_memorandums;",
    "drop table if exists public.invest_opportunite_memorandums;", "create or replace function public.portail_apercu_client(p_client_id uuid)"].map((t) => code.indexOf(t));
  assert.ok(ordre.every((i) => i >= 0), `instructions : ${ordre}`);
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "sauvegarde, puis suppressions, puis aperçu");
  assert.match(code, /create policy profero_collaborateurs_seulement on public\.invest_opportunite_memorandums_sauvegarde_20261210 as restrictive/);
  assert.ok(!/memorandums/.test(code.slice(code.indexOf("create or replace function public.portail_apercu_client"))), "aperçu restauré sans « memorandums »");
});
test("3. fonction Edge : droit demandé à la base AVANT la clé de service ; jamais de chemin renvoyé ; liens de 30 minutes", () => {
  const iDroit = EDGE.indexOf('sbUtilisateur.rpc("portail_photos_proposition"');
  const iService = EDGE.indexOf("createClient(url, cleService");
  assert.ok(iDroit > 0 && iService > iDroit, "contrôle par la base avant le service_role");
  assert.match(EDGE, /auth\.getUser\(/);
  assert.match(EDGE, /rpc\("invest_envoi_photos_chemins"/);
  assert.match(EDGE, /const TTL_SECONDES = 1800;/);
  assert.match(EDGE, /from\("invest-opportunites"\)\.createSignedUrls\(/);
  const reponses = [...EDGE.matchAll(/return json\(\{([^}]*)\}/g)].map((m) => m[1]).join(" ");
  assert.ok(!/chemin/.test(reponses), "aucune réponse ne contient de chemin");
  assert.match(EDGE, /\.map\(\(s, i\) => \(\{ url: s\?\.signedUrl \|\| "", principale: i === 0 \}\)\)/);
});

// ── 2. Fixtures (exemple issu des tests, données fictives) ────────────────────────────────────────
const OPP = { division: "b9b90000-0000-4000-8000-0000000000a1", locatif: "b9b90000-0000-4000-8000-0000000000a2", achat_revente: "b9b90000-0000-4000-8000-0000000000a3" };
const VER = { division: "b9b90000-0000-4000-8000-0000000000c1", locatif: "b9b90000-0000-4000-8000-0000000000c2", achat_revente: "b9b90000-0000-4000-8000-0000000000c3" };
const BIEN_ID = "b9b90000-0000-4000-8000-0000000000b1";
// Opportunité dont le plan de financement et les logements sont retirés des informations publiées (tâche 3l réseaux).
const OPP_MASQUE = "b9b90000-0000-4000-8000-0000000000a4", VER_MASQUE = "b9b90000-0000-4000-8000-0000000000c4";
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0, taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }, { type: "Studio", loyer: 0 }],
};
const bien = { id: BIEN_ID, adresse: "13 allee PIEGE-ADRESSE", ville: "Villefictive", code_postal: "99000", agence: "AGENCE-PIEGE", reference_interne: "PFI-PIEGE-9B",
  visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] } };
const SAISIES = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
const REGLAGES = { variante_fiche: "C", mentions_defaut: ["Document non contractuel."], coordonnees: { nom: "SUPPORT-PIEGE", telephone: "01 23 45 67 89", email: "support@piege.invalid" },
  duree_validite_jours: 30, accompagnement_texte: "Accompagnement fictif\n  sur deux lignes." };
function cas(strategie, { id = OPP[strategie], vid = VER[strategie], informations = null } = {}) {
  const photos = [1, 2, 3].map((i) => ({ chemin: `${id}/b9b90000-0000-4000-8000-00000000000${i}.jpg`, ordre: i, principale: i === 1, droits_verifies: true, origine: "propre", source: null }));
  const simulation = simulationsDuBien(bien)[0];
  const donnees0 = construireSource({ bien, simulation, strategie, saisies: SAISIES }).donnees;
  const opportunite = { id, reference: "OPP-PIEGE-9B", statut: "en_commercialisation", strategie, titre: "Immeuble fictif", accroche: "Deux T2 fictifs",
    description: "Description fictive suffisante.", points_forts: ["Point fort fictif"], risques: ["Risque fictif"], secteur_public: "Centre fictif",
    selection: { photos, presentation: { environnement: "Environnement fictif.", programme: "Programme fictif.", hypotheses: "Hypothèses fictives.", ...(informations ? { informations } : {}) } } };
  const donnees = { ...donnees0, photos, presentation: figerPresentation({ opportunite, donnees: donnees0, photos, reglages: REGLAGES, bien }) };
  const version = { id: vid, numero: 1, donnees, validee_le: "2026-12-10T09:00:00+00:00", valide_jusquau: "2099-01-09" };
  version.donnees_publiques = donneesPubliquesAFiger({ opportunite, version, bien, reglages: REGLAGES });
  return { opportunite, version, prep: memorandumAFiger({ opportunite, version, bien }) };
}
const CAS = Object.fromEntries(Object.keys(OPP).map((s) => [s, cas(s)]));
const MASQUE = cas("locatif", { id: OPP_MASQUE, vid: VER_MASQUE, informations: { financement: false, logements: false } });
const INFOS_TOUT = { financement: true, logements: true, carte_ville: true, points_forts: true, projet: true };

test("4. module du bureau : contenu présentable seulement (clés fixes, aucune ligne d'honoraires, aucune référence, aucune coordonnée)", () => {
  for (const [s, c] of Object.entries(CAS)) {
    assert.ok(c.prep.ok, `${s} : ${c.prep.raison}`);
    assert.deepEqual(Object.keys(c.prep.contenu).sort(), [...CLES_CONTENU], s);
    assert.deepEqual(Object.keys(c.prep.contenu.memo).sort(), [...CLES_MEMO].sort(), s);
    const t = JSON.stringify(c.prep.contenu);
    for (const p of ["honoraire", "PIEGE", "OPP-", "PFI-", "support@", ".jpg", "chemin", "187 654", "Villefictive", "99000"]) assert.ok(!t.includes(p), `${s} : « ${p} »`);
  }
  assert.equal(memorandumAFiger({ opportunite: CAS.locatif.opportunite, version: { ...CAS.locatif.version, validee_le: null }, bien }).ok, false, "version non validée");
  assert.ok(memorandumBaseNonAJour({ code: "PGRST202" }) && memorandumBaseNonAJour({ code: "42P01" }) && !memorandumBaseNonAJour({ code: "23514" }));
  assert.deepEqual(contenuMemorandumClient({}).financement, []);
});

// ── 3. Banc réel (PGlite) ─────────────────────────────────────────────────────────────────────────
const CB = "11111111-1111-1111-1111-1111111111b9", UB = "00000000-0000-0000-0000-0000000000b9";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const OPPS = jeton("00000000-0000-0000-0000-0000000000a9", "opps@test.fr");
const SERVICE = { role: "service_role" };
const CHECK_OK = [{ cle: "photos_sans_adresse", libelle: "x", mode: "manuel", ok: true, coche: true }];
const q = (v) => `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
let db;
const E = {};
// Migrations portail chargées avant 9a/9b, dans l'ordre (comme verif-portail-apercu) : l'aperçu lit toutes les vues portail_*.
const PORTAIL = ["20261001200000_portail_client_invest_lecture", "20261001210000_portail_client_invest_documents", "20261001220000_portail_client_invest_ecran",
  "20261002180000_portail_client_invest_reponses", "20261002200000_portail_client_invest_depots", "20261209160000_portail_client_invest_apercu",
  "20261209210000_portail_client_invest_conseiller", "20261209220000_portail_client_invest_client_doit_agir", "20261210090000_portail_client_invest_recherche",
  "20261210120000_portail_client_invest_biens"].map((n) => `supabase/migrations/${n}.sql`);
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  // Tables du dossier que lisent les vues portail (structure minimale, comme verif-portail-apercu).
  await d.exec(`
    alter table public.invest_clients add column if not exists telephone text;
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text,
      balle text, balle_utilisateur_id uuid, balle_tiers_libelle text);
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid, dossier_id uuid, step_label text, action_title text, status text, due_date date, completed_at timestamptz, commentaire text);
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (true) with check (true)', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;`);
  for (const f of PORTAIL) await d.exec(lire(f));
  await d.exec(lire("supabase/migrations/20261130150000_invest_opportunites.sql"));
  await d.exec(`
    create or replace function public.invest_peut_voir(p text) returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from utilisateurs where email = auth.email() and actif and (role in ('admin','commercial') or (role = 'opps_seul' and p = 'opportunites'))) $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr'), ('00000000-0000-0000-0000-0000000000a9','opps@test.fr');
    insert into public.utilisateurs (email, nom, role, actif) values ('opps@test.fr','Opportunités seules','opps_seul',true);
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');
    insert into public.invest_dossiers (id, client_id, reference, statut, lettre_mission_statut) values ('22222222-2222-2222-2222-2222222222f3','${CB}','INV-B','actif','signee');
    insert into public.invest_dossier_etapes (etape, statut) values ('recherche','en_cours');
    insert into public.invest_biens (id, adresse, ville, code_postal, agence, reference_interne) values ('${BIEN_ID}','13 allee PIEGE-ADRESSE','Villefictive','99000','AGENCE-PIEGE','PFI-PIEGE-9B');`);
  for (const [s, c] of [...Object.entries(CAS), ["masque", MASQUE]]) {
    const o = c.opportunite, v = c.version;
    await d.exec(`insert into public.invest_opportunites (id, bien_id, reference, strategie, statut, titre, accroche, description, points_forts, risques, secteur_public)
      values ('${o.id}','${BIEN_ID}','OPP-PIEGE-${s}','${o.strategie}','en_commercialisation','${o.titre}','${o.accroche}','${o.description}',${q(o.points_forts)},${q(o.risques)},'${o.secteur_public}');
      insert into public.invest_opportunite_versions (id, opportunite_id, numero, donnees, donnees_publiques, checklist, validee_le, valide_jusquau)
      values ('${v.id}','${o.id}',1,${q(v.donnees)},${q({ ...v.donnees_publiques, photos: s === "division" ? [...v.donnees_publiques.photos, { chemin: `${OPP.locatif}/b9b90000-0000-4000-8000-000000000009.jpg` }, { chemin: "piege.jpg" }] : v.donnees_publiques.photos })},
        ${s === "locatif" ? "'[]'::jsonb" : q(CHECK_OK)}, '${v.validee_le}', '${v.valide_jusquau}');
      update public.invest_opportunites set version_courante_id = '${v.id}' where id = '${o.id}';`);
  }
  await d.exec(lire(MIGRATION_9A));
  return d;
}
const empreinte = async () => (await db.query(`select (select md5(string_agg(to_jsonb(e)::text, '|' order by id)) from public.invest_dossier_etapes e) as etapes,
  (select md5(string_agg(to_jsonb(v)::text, '|' order by id)) from public.invest_opportunite_versions v) as versions,
  (select md5(string_agg(to_jsonb(o)::text, '|' order by id)) from public.invest_opportunites o) as opps,
  (select md5(string_agg(to_jsonb(b)::text, '|' order by id)) from public.invest_biens b) as biens`)).rows[0];
const figer = (jt, v, contenu, role = "authenticated") => sous(db, role, jt, `select public.invest_figer_memorandum($1, $2::jsonb)::text as r`, [v, JSON.stringify(contenu)]);
const memos = async (jt) => { const r = await sous(db, "authenticated", jt, `select ${COLONNES_MEMORANDUMS.join(", ")} from public.portail_memorandums order by envoi_id`); return r.erreur ? { erreur: r.erreur } : r.rows; };
const photos = (jt, envoi, role = "authenticated") => sous(db, role, jt, `select public.portail_photos_proposition($1) as n`, [envoi]);
let avant;

test("5. banc : migration appliquée sans modifier les données ; envois fictifs ; mémorandum figé seulement après un envoi", async () => {
  db = await base();
  avant = await empreinte();
  await db.exec(SQL);
  assert.deepEqual(await empreinte(), avant);
  const r0 = await figer(J.admin, VER.division, CAS.division.prep.contenu);
  assert.equal(r0.erreur?.code, "23514", "version jamais envoyée : refus");
  for (const [cle, v, c] of [["a1", VER.division, ID.cA], ["b1", VER.division, CB], ["a2", VER.locatif, ID.cA], ["b2", VER.achat_revente, CB]]) {
    const r = await sous(db, "authenticated", J.admin, `select public.invest_envoyer_opportunite($1, $2) as id`, [v, c]);
    assert.ok(!r.erreur, r.erreur?.message); E[cle] = r.rows[0].id;
  }
});
test("6. banc : figer — anon, compte sans rôle, collaborateur sans accès, Opportunités sans CRM, clients → 42501", async () => {
  for (const [nom, role, jt] of [["anon", "anon", { role: "anon" }], ["sans rôle", "authenticated", J.libre], ["ouvrier", "authenticated", J.ouvrier], ["Opportunités sans CRM", "authenticated", OPPS],
    ["client A", "authenticated", J.client], ["client B", "authenticated", JB], ["commercial étiqueté client", "authenticated", J.commercialFalsifie]]) {
    const r = await figer(jt, VER.division, CAS.division.prep.contenu, role);
    assert.equal(r.erreur?.code, "42501", `${nom} : ${r.erreur?.message || "accepté"}`);
  }
  assert.equal((await db.query(`select count(*)::int n from public.invest_opportunite_memorandums`)).rows[0].n, 0);
});
test("7. banc : la base REFUSE un contenu piégé (honoraires, chiffre, libellé, nature, texte, risque, clé en plus, « à confirmer » remplacé, autre stratégie)", async () => {
  const c = CAS.division.prep.contenu;
  const modif = (f) => { const x = structuredClone(c); f(x); return x; };
  const iNat = c.memo.patrimoine.findIndex((l) => l.nature && l.nature !== "réel");
  const pieges = {
    reference: modif((x) => { x.reference = "OPP-PIEGE"; }),
    honoraires: modif((x) => { x.financement.splice(1, 0, { libelle: "dont honoraires Profero Invest", texte: "9 999 €", nature: "calculé", aConfirmer: false }); }),
    chiffre: modif((x) => { x.financement[0].texte = x.financement[0].texte.replace(/^\d/, (d) => String((Number(d) % 9) + 1)); }),
    libelle: modif((x) => { x.memo.patrimoine[0].libelle += " (modifié)"; }),
    nature: modif((x) => { x.memo.patrimoine[iNat].nature = "réel"; }),
    texte: modif((x) => { x.memo.environnement = "Texte injecté."; }),
    accompagnement: modif((x) => { x.memo.accompagnement = "Appelez le 06 00 00 00 00."; }),
    coordonnees: modif((x) => { x.memo.coordonnees = { email: "support@piege.invalid" }; }),
    risque: modif((x) => { x.risques.push("Risque inventé"); }),
    ligne: modif((x) => { x.memo.division.push({ libelle: "Prix négocié", texte: "187 654 €", nature: "réel", aConfirmer: false }); }),
    aConfirmer: modif((x) => { const l = x.logements.find((y) => y.aConfirmer); Object.assign(l, { loyer: "900 €/mois", aConfirmer: false, nature: "estimé" }); }),
  };
  assert.ok(iNat >= 0);
  for (const [nom, p] of Object.entries(pieges)) {
    const r = await figer(J.admin, VER.division, p);
    assert.equal(r.erreur?.code, "23514", `${nom} : ${r.erreur?.message || "accepté"}`);
  }
  assert.equal((await figer(J.admin, VER.locatif, c)).erreur?.code, "23514", "contenu division sur une version locative");
  assert.equal((await db.query(`select count(*)::int n from public.invest_opportunite_memorandums`)).rows[0].n, 0);
});
test("8. banc : contenu du module du bureau ACCEPTÉ pour les trois stratégies ; une seule fois par version ; table non modifiable", async () => {
  for (const s of Object.keys(CAS)) {
    const r = await figer(J.admin, VER[s], CAS[s].prep.contenu);
    assert.ok(!r.erreur, `${s} : ${r.erreur?.message}`);
  }
  assert.ok(!(await figer(J.commercial, VER.division, CAS.division.prep.contenu)).erreur, "second figeage identique : sans effet");
  assert.equal((await figer(J.admin, VER.division, CAS.locatif.prep.contenu)).erreur?.code, "23505", "second figeage différent");
  const ecrit = await sous(db, "authenticated", J.admin, `insert into public.invest_opportunite_memorandums (version_id, contenu) values ($1, '{}') returning 1`, [VER.locatif]);
  assert.ok(ecrit.erreur, "écriture directe refusée");
  await assert.rejects(db.query(`update public.invest_opportunite_memorandums set contenu = contenu`), /ne se modifie pas/);
  assert.equal((await db.query(`select count(*)::int n from public.invest_opportunite_evenements where type = 'memorandum_fige'`)).rows[0].n, 3);
  assert.deepEqual(await empreinte(), avant, "versions, opportunités, biens, étapes intacts");
});
test("9. banc : chaque client ne lit QUE ses mémorandums ; bureau, anon, compte sans rôle : rien ; aucune valeur interne", async () => {
  assert.deepEqual((await memos(J.client)).map((m) => m.envoi_id), [E.a1, E.a2].sort());
  assert.deepEqual((await memos(JB)).map((m) => m.envoi_id), [E.b1, E.b2].sort());
  for (const jt of [J.admin, J.libre, J.ouvrier]) assert.deepEqual(await memos(jt), []);
  assert.equal((await sous(db, "anon", { role: "anon" }, `select * from public.portail_memorandums`)).erreur?.code, "42501");
  assert.deepEqual((await sous(db, "authenticated", J.client, `select * from public.invest_opportunite_memorandums`)).rows, [], "client : table illisible");
  const servi = (await memos(J.client)).find((m) => m.envoi_id === E.a1).contenu;
  const { informations, ...fige } = servi;
  assert.deepEqual(fige, CAS.division.prep.contenu, "contenu servi = contenu figé");
  assert.deepEqual(informations, INFOS_TOUT, "aucun bloc retiré");
  const t = JSON.stringify([await memos(J.client), await memos(JB)]);
  for (const p of ["PIEGE", "OPP-", "PFI-", "honoraire", "support@", ".jpg", "chemin", "99000", BIEN_ID, VER.division, "reference", "coordonnees"]) assert.ok(!t.includes(p), `« ${p} »`);
});
test("10. banc : photos — un nombre, jamais un chemin ; seulement le client propriétaire (ou l'admin de l'aperçu) ; point « photos sans adresse » exigé", async () => {
  for (const [nom, role, jt, envoi, attendu] of [
    ["client A, son envoi (3 photos valides, 2 chemins piégés écartés)", "authenticated", J.client, E.a1, 3],
    ["client B, envoi du client A", "authenticated", JB, E.a1, "P0002"],
    ["client A, envoi du client B", "authenticated", J.client, E.b1, "P0002"],
    ["client A, version sans le point « photos sans adresse »", "authenticated", J.client, E.a2, 0],
    ["admin (aperçu)", "authenticated", J.admin, E.a1, 3],
    ["commercial (pas admin)", "authenticated", J.commercial, E.a1, "42501"],
    ["compte sans rôle", "authenticated", J.libre, E.a1, "42501"],
    ["anon", "anon", { role: "anon" }, E.a1, "42501"]]) {
    const r = await photos(jt, envoi, role);
    assert.equal(r.erreur ? r.erreur.code : r.rows[0].n, attendu, nom);
  }
  for (const jt of [J.client, J.admin]) assert.equal((await sous(db, "authenticated", jt, `select public.invest_envoi_photos_chemins($1) c`, [E.a1])).erreur?.code, "42501", "chemins : clé de service seulement");
  const c = (await sous(db, "service_role", SERVICE, `select public.invest_envoi_photos_chemins($1) c`, [E.a1])).rows[0].c;
  assert.deepEqual(c, [1, 2, 3].map((i) => `${OPP.division}/b9b90000-0000-4000-8000-00000000000${i}.jpg`));
  const cols = (await db.query(`select table_name, column_name from information_schema.columns where table_name like 'portail%' and column_name ~* 'chemin|path'`)).rows;
  assert.deepEqual(cols, [], "aucune vue portail n'a de colonne chemin");
});
test("11. banc : aperçu admin = écran du client (mémorandums compris) ; refusé aux autres", async () => {
  const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) v`, [ID.cA]);
  assert.ok(!ap.erreur, ap.erreur?.message);
  // Même lecture que l'écran du client (sa vue, ses colonnes), mise au même format JSON que l'aperçu.
  const ecran = await sous(db, "authenticated", J.client, `select coalesce(jsonb_agg(to_jsonb(x) order by x.envoi_id), '[]'::jsonb) v from (select ${COLONNES_MEMORANDUMS.join(", ")} from public.portail_memorandums) x`);
  assert.ok(!ecran.erreur, ecran.erreur?.message);
  assert.ok(ap.rows[0].v.memorandums.length > 0);
  assert.deepEqual(ap.rows[0].v.memorandums, ecran.rows[0].v);
  const vue = propsApercu({ data: ap.rows[0].v, error: null });
  assert.equal(vue.etat, "pret");
  assert.equal(etatMemorandum(sectionMemorandums(vue.espace.memorandums), E.a1).etat, "disponible");
  for (const [role, jt] of [["authenticated", J.commercial], ["authenticated", J.client], ["anon", { role: "anon" }]])
    assert.ok((await sous(db, role, jt, `select public.portail_apercu_client($1) v`, [ID.cA])).erreur, "refusé");
});
test("12. banc : envoi retiré → plus de mémorandum ni de photo, même pour la clé de service ; l'autre client garde le sien", async () => {
  assert.ok(!(await sous(db, "authenticated", J.admin, `select public.invest_retirer_envoi_opportunite($1)::text`, [E.a1])).erreur);
  assert.equal((await photos(J.client, E.a1)).erreur?.code, "P0002");
  assert.equal((await photos(J.admin, E.a1)).erreur?.code, "P0002");
  assert.deepEqual((await sous(db, "service_role", SERVICE, `select public.invest_envoi_photos_chemins($1) c`, [E.a1])).rows[0].c, []);
  assert.deepEqual((await memos(J.client)).map((m) => m.envoi_id), [E.a2]);
  assert.equal((await memos(JB)).length, 2);
});
test("12b. informations publiées : plan de financement et logements retirés → la base exige des listes vides ; le client les lit comme retirés", async () => {
  assert.ok(MASQUE.prep.ok, MASQUE.prep.raison);
  assert.deepEqual([MASQUE.prep.contenu.financement, MASQUE.prep.contenu.logements], [[], []]);
  assert.ok(CAS.locatif.prep.contenu.financement.length > 0 && CAS.locatif.prep.contenu.logements.length > 0);
  const r = await sous(db, "authenticated", J.admin, `select public.invest_envoyer_opportunite($1, $2) as id`, [VER_MASQUE, CB]);
  assert.ok(!r.erreur, r.erreur?.message);
  const reintroduit = { ...MASQUE.prep.contenu, financement: CAS.locatif.prep.contenu.financement, logements: CAS.locatif.prep.contenu.logements };
  assert.equal((await figer(J.admin, VER_MASQUE, reintroduit)).erreur?.code, "23514", "blocs retirés réintroduits : refus");
  const ok = await figer(J.admin, VER_MASQUE, MASQUE.prep.contenu);
  assert.ok(!ok.erreur, ok.erreur?.message);
  const servi = (await memos(JB)).find((m) => m.envoi_id === r.rows[0].id).contenu;
  assert.deepEqual(servi.informations, { ...INFOS_TOUT, financement: false, logements: false });
  const html = construireHtmlMemorandum(donneesMemorandumClient({ proposition: { titre: "Immeuble fictif", strategie: "Location" }, ligne: { contenu: servi } }), { client: true });
  assert.ok(!html.includes("Plan de financement"), "bloc retiré : absent, jamais « à confirmer »");
  assert.ok(!html.includes("Les logements prévus"));
});
test("13. format des chiffres : le contrôle de la base accepte exactement les textes du module du bureau", async () => {
  const valeurs = [0, 0.3, -0.3, 1, 2.5, 7.25, 12.345, 999.5, 1000, 1234.5, -1234.5, 99999.49, 269883.2, 1000000.5, 0.0725, 0.0649999, -0.012, 0.1, 18, 240];
  const cas = [];
  for (const u of ["euros", "pct", "euros_mois", "montant_mois", "euros_m2", "m2", "nombre", "mois"]) for (const v of valeurs) cas.push([texteValeur(u, v), u, v, true]);
  cas.push(["270 883 €", "euros", 269883.2, false], ["7,4 %", "pct", 0.0725, false], ["+120 €/mois", "montant_mois", 120, false], ["-1 234 €", "euros", 1234, false], ["1 234 $", "euros", 1234, false]);
  const ecarts = [];
  for (const [t, u, v, attendu] of cas) {
    const r = (await db.query(`select public.invest_memo_texte_conforme($1, $2, $3::numeric) ok`, [t, u, String(v)])).rows[0].ok;
    if (r !== attendu) ecarts.push(`${u} ${v} « ${t} »`);
  }
  assert.deepEqual(ecarts, []);
});
test("14. retour arrière : objets retirés, mémorandums sauvegardés dans une table datée protégée, aperçu sans « memorandums »", async () => {
  await db.exec(ROLLBACK);
  assert.equal((await db.query(`select count(*)::int n from public.invest_opportunite_memorandums_sauvegarde_20261210`)).rows[0].n, 4);
  assert.equal((await db.query(`select count(*)::int n from pg_policies where tablename = 'invest_opportunite_memorandums_sauvegarde_20261210' and policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE'`)).rows[0].n, 1);
  assert.equal((await db.query(`select count(*)::int n from pg_class where relname in ('invest_opportunite_memorandums', 'portail_memorandums')`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int n from pg_proc where proname in ('invest_figer_memorandum', 'portail_photos_proposition', 'invest_envoi_photos_chemins') or proname like 'invest_memo%'`)).rows[0].n, 0);
  const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) v`, [CB]);
  assert.ok(!ap.erreur && !("memorandums" in ap.rows[0].v));
  assert.deepEqual(await empreinte(), avant);
});

// ── 4. Affichage (modules purs) ───────────────────────────────────────────────────────────────────
test("15. états distincts : mémorandum (chargement, erreur, non disponible, disponible) ; base pas à jour = non disponible", () => {
  assert.equal(etatMemorandum(sectionMemorandums({ etat: "chargement" }), "x").etat, "chargement");
  assert.equal(etatMemorandum(sectionMemorandums({ data: null, error: { code: "57014", message: "panne" } }), "x").etat, "erreur");
  assert.equal(etatMemorandum(sectionMemorandums({ data: null, error: { code: "PGRST205", message: "absente" } }), "x").etat, "indisponible");
  assert.equal(etatMemorandum(sectionMemorandums(undefined), "x").etat, "indisponible");
  assert.equal(etatMemorandum(sectionMemorandums([]), "x").texte, TEXTES_MEMORANDUM.indisponible);
  assert.equal(etatMemorandum(sectionMemorandums([{ envoi_id: "x", contenu: {} }]), "x").etat, "indisponible", "contenu vide : jamais un mémorandum vide");
  assert.equal(etatMemorandum(sectionMemorandums([{ envoi_id: "x", contenu: CAS.locatif.prep.contenu }]), "x").etat, "disponible");
  assert.equal(propsApercu({ data: { compte_portail: true }, error: null }).espace.memorandums, null, "aperçu d'une base pas à jour : non disponible");
});
test("16. états distincts : photos (chargement, erreur, aucune, non disponibles, prêtes) ; jamais un lien non https", () => {
  assert.equal(etatPhotos(undefined).etat, "chargement");
  assert.equal(etatPhotos({ indisponible: true }).etat, "indisponible");
  assert.equal(etatPhotos({ data: null, error: { context: { status: 404 } } }).etat, "indisponible");
  assert.equal(etatPhotos({ data: null, error: { context: { status: 500 } } }).etat, "erreur");
  assert.equal(etatPhotos({ data: { ok: true, photos: [] }, error: null }).texte, TEXTES_PHOTOS.vide);
  const p = etatPhotos({ data: { ok: true, photos: [{ url: "https://x/1" }, { url: "javascript:alert(1)" }, { url: "https://x/2" }] }, error: null });
  assert.deepEqual(p.photos, [{ url: "https://x/1", principale: true }, { url: "https://x/2", principale: false }]);
});
test("17. mémorandum du client : mêmes lignes que le figé, aucune mention interne ; adresse seulement si la base la fournit", () => {
  const ligne = { envoi_id: "e", version_numero: 2, date_version: "2026-12-10", contenu: CAS.division.prep.contenu };
  const prop = { titre: "Immeuble fictif", strategie: "Division", ville: "Villetest", secteur: "Centre", points_forts: ["Point fort fictif"], indicateurs: [], mentions: ["Estimations prévisionnelles, non garanties"], valide_jusquau: "2099-01-09" };
  const m = donneesMemorandumClient({ proposition: prop, ligne, photos: [{ url: "https://x/1" }] });
  const html = construireHtmlMemorandum(m, { client: true, adresse: adresseMemorandum(prop) });
  for (const l of CAS.division.prep.contenu.financement) assert.ok(html.includes(l.texte.replace(/</g, "&lt;")) || l.aConfirmer, `ligne ${l.libelle}`);
  for (const p of ["Réf.", "sur une ligne distincte", "PIEGE", "support@", "réglages", "Adresse :"]) assert.ok(!html.includes(p), `« ${p} »`);
  assert.match(html, /version 2, validée le 10\/12\/2026/);
  const avec = construireHtmlMemorandum(donneesMemorandumClient({ proposition: { ...prop, adresse: "1 rue Fictive, 99000 Villetest" }, ligne }), { client: true, adresse: "1 rue Fictive, 99000 Villetest" });
  assert.match(avec, /Adresse :<\/b> 1 rue Fictive/);
  // Décision de Matthieu (10/12) : montrés au client — total « honoraires inclus » (sans le détail), typologie,
  // lots avant / après (dès qu'une valeur est connue, comme au bureau) et texte libre du conseiller.
  for (const s of Object.keys(CAS)) {
    const contenu = structuredClone(CAS[s].prep.contenu);
    const h = construireHtmlMemorandum(donneesMemorandumClient({ proposition: { ...prop, strategie: CAS[s].opportunite.strategie }, ligne: { ...ligne, contenu } }), { client: true });
    for (const x of ["Investissement global (honoraires inclus)", "Typologie", "accompagnement Profero Invest", "Accompagnement fictif"])
      assert.ok(h.includes(x), `${s} : « ${x} » montré au client`);
    assert.ok(!/dont honoraires/i.test(h), `${s} : jamais le détail des honoraires`);
    contenu.memo.avant_apres = [{ libelle: "Nombre de logements", avant: { libelle: "", texte: "1", nature: "constaté", aConfirmer: false }, apres: { libelle: "", texte: "3", nature: "estimé", aConfirmer: false } }];
    const aa = construireHtmlMemorandum(donneesMemorandumClient({ proposition: prop, ligne: { ...ligne, contenu } }), { client: true });
    assert.match(aa, /Les lots avant \/ après/, `${s} : avant / après montré`);
  }
  const bureau = construireHtmlMemorandum(m);
  assert.match(bureau, /sur une ligne distincte/, "mémorandum du bureau inchangé");
});

// ── 5. Écran (bundle esbuild, sans supabase) ──────────────────────────────────────────────────────
test("18. écran : galerie et bouton « Voir le mémorandum » dans le détail ; états lisibles ; lecture partagée avec l'aperçu", async () => {
  const require = createRequire(import.meta.url);
  const esbuild = require("esbuild");
  const dossier = join(racine, "node_modules/.cache/verif-portail-photos-memorandum"); mkdirSync(dossier, { recursive: true });
  const sortie = join(dossier, `ecran-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", loader: { ".js": "jsx" }, packages: "external", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], logLevel: "silent" }); // comme verif-portail-ecran
  const M = await import(sortie);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const rendu = (C, p) => renderToStaticMarkup(React.createElement(C, p));
  assert.match(rendu(M.PhotosProposition, { envoiId: "e", initial: { indisponible: true } }), new RegExp(TEXTES_PHOTOS.indisponible));
  assert.match(rendu(M.PhotosProposition, { envoiId: "e", initial: { data: { ok: true, photos: [] }, error: null } }), new RegExp(TEXTES_PHOTOS.vide));
  assert.match(rendu(M.PhotosProposition, { envoiId: "e", initial: { data: null, error: { context: { status: 500 } } } }), /role="alert"/);
  const g = rendu(M.PhotosProposition, { envoiId: "e", initial: { data: { ok: true, photos: [{ url: "https://x/1" }, { url: "https://x/2" }] }, error: null } });
  assert.equal((g.match(/<img /g) || []).length, 2);
  const lecture = { photos: async () => ({ data: { ok: true, photos: [] } }), memorandum: async () => "<html></html>" };
  const dispo = rendu(M.MemorandumProposition, { envoiId: "e", section: sectionMemorandums([{ envoi_id: "e", contenu: CAS.locatif.prep.contenu }]), proposition: {}, lecture });
  assert.match(dispo, new RegExp(`<button[^>]*>${TEXTES_MEMORANDUM.bouton}</button>`));
  const absent = rendu(M.MemorandumProposition, { envoiId: "e", section: sectionMemorandums([]), proposition: {}, lecture });
  assert.ok(absent.includes(TEXTES_MEMORANDUM.indisponible) && !/<button/.test(absent));
  assert.match(rendu(M.MemorandumProposition, { envoiId: "e", section: sectionMemorandums({ error: { code: "XX000" } }), proposition: {}, lecture }), /role="alert"/);
  const ecran = lire("src/Portail/PortailEcran.jsx");
  assert.ok(!/supabase/.test(ecran.replace(/\/\/.*$/gm, "")), "affichage sans supabase");
  const client = lire("src/Portail/PortailClient.jsx"), apercu = lire("src/Invest/crm/ApercuClient.jsx"), lect = lire("src/Portail/lecturePortail.js");
  assert.match(client, /lire\("portail_memorandums", "envoi_id,version_numero,date_version,contenu"\)/);
  assert.match(client, /lecture=\{LECTURE_PORTAIL\}/);
  assert.match(apercu, /lecture=\{LECTURE_PORTAIL\} lectureSeule=\{true\} actions=\{\{\}\}/);
  assert.match(lect, /functions\.invoke\("portail-proposition-photos", \{ body: \{ envoiId \} \}\)/);
  assert.match(lect, /construireHtmlMemorandum\(donnees, \{ client: true, adresse \}\)/);
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(lect), "lecture seule");
});
test("19. bureau : le mémorandum est figé après l'envoi (fonction de la base), base pas à jour = message clair ; journal des mises à jour", () => {
  const section = lire("src/Invest/opportunites/EnvoiClientOpportunite.jsx"), acces = lire("src/Invest/opportunites/envoiClientSupabase.js");
  assert.match(acces, /rpc\("invest_figer_memorandum", \{ p_version_id: versionId, p_contenu: contenu \}\)/);
  assert.match(section, /memorandumAFiger\(\{ opportunite: opp, version: courante, bien \}\)/);
  assert.match(lire("src/Invest/opportunites/DetailOpportunite.jsx"), /<EnvoiClientOpportunite T=\{T\} opp=\{opp\} courante=\{courante\} bien=\{bien\}/);
  assert.match(lire("src/Renovation/journalMaj.js"), /mémorandum/i);
  assert.match(lire(".github/workflows/verify-portail-client-invest.yml"), /node scripts\/verif-portail-photos-memorandum\.mjs/);
});

await lancer();
