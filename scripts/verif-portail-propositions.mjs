#!/usr/bin/env node
// Vérifie l'envoi d'une opportunité VALIDÉE au client et la carte « Vos propositions d'investissement » de
// l'espace client (tâche 9 du projet portail-client-invest) :
//   - la migration 20261210150000 : une table d'envoi (policy profero_collaborateurs_seulement, lecture bureau,
//     AUCUNE policy d'écriture), deux fonctions SECURITY DEFINER à search_path vide, une vue client listant ses
//     colonnes une par une, la fonction d'aperçu redéfinie ; jamais invest_dossier_etapes ;
//   - sur un VRAI PostgreSQL (PGlite) : version non validée, remplacée, expirée, opportunité à actualiser, contenu
//     avec alerte, client sans accès → REFUSÉS par la base ; anon, compte sans rôle, collaborateur sans les pages
//     Opportunités + CRM, compte client → refusés ; une proposition n'est visible que de SON client ; adresse exacte
//     seulement sous mission signée ; aucune valeur interne (honoraires, référence, vendeur, agence, annonce,
//     prix, photos, coordonnées) ; chiffres identiques à la version figée ; retrait ; retour arrière avec sauvegarde ;
//     invest_dossier_etapes jamais touchée ;
//   - l'affichage : vide, erreur, chargement, échue ; mention « estimations prévisionnelles, non garanties » sur
//     chaque bloc de chiffres ; aucun mot interdit ; aucun bouton ; lecture seule identique ;
//   - le bureau : contrôle avant envoi (mêmes règles que la base), messages clairs, base pas encore à jour =
//     bouton désactivé avec message ; aucun e-mail ;
//   - le code : l'écran ne lit que les colonnes présentables ; modules purs ; branché.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-propositions.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import { propositionsRecues, lieuProposition, COLONNES_PROPOSITIONS, MENTION_ESTIMATIONS, TEXTES_PROPOSITIONS } from "../src/Portail/propositionsVue.mjs";
import { COLONNES_REPONSE } from "../src/Portail/reponsePropositionVue.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";
import { controlerEnvoi, messageErreurEnvoi, baseNonAJour, confirmationEnvoi, envoisAffiches, clientsDisponibles, nomClient, TEXTES_ENVOI, STATUTS_ENVOI } from "../src/Invest/opportunites/envoiClient.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION = "supabase/migrations/20261210150000_portail_client_invest_propositions.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_propositions_rollback.sql";
const OPPORTUNITES = "supabase/migrations/20261130150000_invest_opportunites.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire(ROLLBACK_F);
const PORTAIL = lire("src/Portail/PortailClient.jsx");
const ECRAN = lire("src/Portail/PortailEcran.jsx");
const DETAIL = lire("src/Invest/opportunites/DetailOpportunite.jsx");
const SECTION = lire("src/Invest/opportunites/EnvoiClientOpportunite.jsx");
const ACCES = lire("src/Invest/opportunites/envoiClientSupabase.js");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const S = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });
const fonction = (nom) => (CODE.match(new RegExp(`create function public\\.${nom}\\([\\s\\S]*?\\$\\$;`)) || [])[0] || "";
const ENVOYER = fonction("invest_envoyer_opportunite");
const RETIRER = fonction("invest_retirer_envoi_opportunite");
const VUE = (CODE.match(/create view public\.portail_propositions with \(security_barrier = true\) as([\s\S]*?);\s*\ncomment on view/) || [])[1] || "";

// ── 1. Migration (lecture du SQL) ───────────────────────────────────────────────────────────────
test("1. migration : une table, deux fonctions, une vue, l'aperçu redéfini ; aucune suppression, aucune modification d'objet existant", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["table public.invest_opportunite_envois", "index invest_opportunite_envois_un_actif", "index invest_opportunite_envois_opportunite_idx",
    "policy profero_collaborateurs_seulement", "policy invest_opportunite_envois_lecture", "function public.invest_envoyer_opportunite",
    "function public.invest_retirer_envoi_opportunite", "view public.portail_propositions", "function public.portail_apercu_client"]);
  assert.ok(!/\b(drop|truncate)\b/i.test(CODE), "aucune suppression");
  assert.deepEqual([...CODE.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]), ["public.invest_opportunite_envois"], "seule table modifiée : la nouvelle (RLS)");
  assert.ok(!/invest_dossier_etapes/.test(CODE), "invest_dossier_etapes jamais citée (règle SECURITY DEFINER du projet)");
});
test("2. table d'envoi : RLS, policy RESTRICTIVE profero_collaborateurs_seulement, lecture bureau seulement, aucune policy d'écriture, délai de 72 h vérifié par la base", () => {
  assert.match(CODE, /alter table public\.invest_opportunite_envois enable row level security;/);
  assert.match(CODE, /create policy profero_collaborateurs_seulement on public\.invest_opportunite_envois as restrictive for all to authenticated\s+using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(CODE, /create policy invest_opportunite_envois_lecture on public\.invest_opportunite_envois for select to authenticated\s+using \(\(select public\.invest_peut_voir\('opportunites'\)\) or \(select public\.invest_peut_voir\('crm'\)\)\);/);
  assert.equal((CODE.match(/create policy/g) || []).length, 2, "aucune policy d'écriture");
  assert.match(CODE, /revoke all on public\.invest_opportunite_envois from public, anon, authenticated;\s+grant select on public\.invest_opportunite_envois to authenticated;/);
  assert.match(CODE, /constraint invest_opportunite_envois_delai_72h check \(repondre_avant = envoye_le \+ interval '72 hours'\)/);
  assert.match(CODE, /constraint invest_opportunite_envois_statut_valeur check \(statut in \('envoyee', 'retiree'\)\)/);
  assert.match(CODE, /create unique index invest_opportunite_envois_un_actif\s+on public\.invest_opportunite_envois \(client_id, opportunite_id\) where statut = 'envoyee';/);
});
test("3. fonctions : SECURITY DEFINER, search_path vide, droits contrôlés AVANT toute lecture et toute écriture, version validée exigée, aucun SQL dynamique, exécution par authenticated seulement", () => {
  for (const [nom, f] of [["invest_envoyer_opportunite", ENVOYER], ["invest_retirer_envoi_opportunite", RETIRER]]) {
    assert.ok(f.length > 300, `${nom} trouvée`);
    assert.match(f, /language plpgsql\s+volatile\s+security definer\s+set search_path = ''/, `${nom} : search_path vide`);
    const droits = f.indexOf("raise exception 'Accès refusé' using errcode = '42501'");
    assert.ok(droits > 0, `${nom} : refus 42501`);
    assert.match(f, /if not \(coalesce\(public\.est_collaborateur_actif\(\), false\)\s+and coalesce\(public\.invest_peut_voir\('opportunites'\), false\)\s+and coalesce\(public\.invest_peut_voir\('crm'\), false\)\) then/, `${nom} : collaborateur + Opportunités + CRM`);
    for (const apres of ["from public.invest_opportunite", "insert into", "update public"]) { const i = f.indexOf(apres); if (i >= 0) assert.ok(i > droits, `${nom} : ${apres} après le contrôle des droits`); }
    assert.ok(!/\bexecute\s/i.test(f), `${nom} : aucun SQL dynamique`);
    assert.ok(!/invest_dossier_etapes|invest_dossiers\b/.test(f), `${nom} : aucune table du dossier`);
    const sig = nom === "invest_envoyer_opportunite" ? "\\(uuid, uuid\\)" : "\\(uuid\\)";
    assert.match(CODE, new RegExp(`revoke all on function public\\.${nom}${sig} from public, anon, authenticated;\\s+grant execute on function public\\.${nom}${sig} to authenticated;`));
  }
  const ecritures = [...ENVOYER.matchAll(/insert into public\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(ecritures, ["invest_opportunite_envois", "invest_opportunite_evenements"], "seules écritures : l'envoi et le journal de l'opportunité");
  assert.ok(ENVOYER.indexOf("v_version.validee_le is null") < ENVOYER.indexOf("insert into"), "version validée vérifiée avant l'écriture");
  assert.match(ENVOYER, /v_maintenant \+ interval '72 hours'/);
  assert.deepEqual([...RETIRER.matchAll(/(insert into|update) public\.(\w+)/g)].map((m) => m[2]), ["invest_opportunite_envois", "invest_opportunite_evenements"]);
});
test("4. vue client : security_barrier, filtrée sur le client connecté, colonnes listées une par une, seules clés présentables du contenu figé, ligne d'honoraires retirée, adresse sous mission signée", () => {
  assert.ok(VUE, "vue trouvée");
  const select = VUE.slice(0, VUE.indexOf("\n  from public.invest_opportunite_envois e"));
  const alias = [...select.matchAll(/\bas (\w+),?\s*$/gm)].map((m) => m[1]);
  assert.deepEqual(["id", "envoye_le", ...alias, "valide_jusquau"], [...COLONNES_PROPOSITIONS], "colonnes = celles que lit l'écran du client, même ordre");
  assert.match(select, /^\s+select\s+e\.id,\s+e\.envoye_le,/);
  const cles = [...new Set([...VUE.matchAll(/donnees_publiques (?:->>?) '(\w+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(cles, ["accroche", "description", "financement", "indicateurs", "logements", "mentions", "points_forts", "risques", "secteur", "strategie", "titre", "ville"], "seules clés lues dans le contenu figé");
  const sousCles = [...new Set([...VUE.matchAll(/t\.x (?:->>?) '(\w+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(sousCles, ["aConfirmer", "libelle", "loyer", "nature", "texte", "type"], "seuls champs repris dans les listes (jamais « cle », « valeur » brute, chemins…)");
  assert.deepEqual([...new Set([...VUE.matchAll(/\bb\.(\w+)/g)].map((m) => m[1]))].sort(), ["adresse", "code_postal", "id", "ville"], "bien : adresse, code postal, ville seulement");
  assert.deepEqual([...new Set([...VUE.matchAll(/\bo\.(\w+)/g)].map((m) => m[1]))].sort(), ["bien_id", "id"], "opportunité : aucun champ interne");
  assert.deepEqual([...new Set([...VUE.matchAll(/\bv\.(\w+)/g)].map((m) => m[1]))].sort(), ["donnees_publiques", "id", "valide_jusquau", "validee_le"], "version : contenu figé seulement");
  assert.match(VUE, /coalesce\(t\.x ->> 'libelle', ''\) !~\* 'honoraire'/, "ligne d'honoraires retirée");
  assert.match(VUE, /d\.client_id = e\.client_id\s+and d\.lettre_mission_statut = 'signee'\s+and coalesce\(d\.statut, ''\) not in \('clos', 'abandonne'\)/, "adresse : mission signée en cours");
  assert.match(VUE, /where e\.statut = 'envoyee'\s+and v\.validee_le is not null\s+and e\.client_id = \(select public\.portail_client_id\(\)\)$/, "filtre : client connecté, proposition active, version validée");
  assert.match(CODE, /revoke all on public\.portail_propositions from public, anon, authenticated;\s+grant select on public\.portail_propositions to authenticated;/);
});
test("5. retour arrière : aperçu de la tâche 8 restauré, vue et fonctions retirées, envois SAUVEGARDÉS (table datée protégée) avant suppression", () => {
  const code = ROLLBACK.replace(/--.*$/gm, "");
  assert.match(code, /create or replace function public\.portail_apercu_client\(p_client_id uuid\)/);
  assert.ok(!/portail_propositions v\)/.test(code), "aperçu sans la clé « propositions »");
  const ordre = ["drop view public.portail_propositions;", "drop function public.invest_retirer_envoi_opportunite(uuid);", "drop function public.invest_envoyer_opportunite(uuid, uuid);",
    "create table public.invest_opportunite_envois_sauvegarde_20261210 as", "drop table public.invest_opportunite_envois;"].map((t) => code.indexOf(t));
  assert.ok(ordre.every((i) => i >= 0), `instructions du retour arrière : ${ordre}`);
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "sauvegarde avant suppression de la table");
  assert.match(code, /alter table public\.invest_opportunite_envois_sauvegarde_20261210 enable row level security;/);
  assert.match(code, /create policy profero_collaborateurs_seulement on public\.invest_opportunite_envois_sauvegarde_20261210\s+as restrictive/);
});

// ── 2. Banc réel (PGlite) ────────────────────────────────────────────────────────────────────────
const CB = "11111111-1111-1111-1111-1111111111b9", UB = "00000000-0000-0000-0000-0000000000b9", CSANS = "11111111-1111-1111-1111-1111111111c9";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const OPPS = jeton("00000000-0000-0000-0000-0000000000a9", "opps@test.fr"); // collaborateur avec la page Opportunités, sans le CRM
const DA = "22222222-2222-2222-2222-2222222222f1", DB = "22222222-2222-2222-2222-2222222222f3";
const BIEN = "33333333-3333-3333-3333-3333333333e1";
const O = { ok: "44444444-4444-4444-4444-4444444444e1", prep: "44444444-4444-4444-4444-4444444444e2", act: "44444444-4444-4444-4444-4444444444e3", vide: "44444444-4444-4444-4444-4444444444e4", alerte: "44444444-4444-4444-4444-4444444444e5", expiree: "44444444-4444-4444-4444-4444444444e6" };
const V = { ok: "55555555-5555-5555-5555-5555555555e1", ancienne: "55555555-5555-5555-5555-5555555555e0", nonValidee: "55555555-5555-5555-5555-5555555555f1", prep: "55555555-5555-5555-5555-5555555555e2",
  act: "55555555-5555-5555-5555-5555555555e3", vide: "55555555-5555-5555-5555-5555555555e4", alerte: "55555555-5555-5555-5555-5555555555e5", expiree: "55555555-5555-5555-5555-5555555555e6" };
// Contenu figé d'une version validée (exemple issu des tests, données fictives), avec des valeurs internes pièges.
const PUBLIQUES = { format: "fiche", variante: "A", titre: "  Immeuble fictif de rapport  ", accroche: "Quatre lots loués", description: "Description fictive.\nDeuxième ligne.",
  strategie: "Locatif", ville: "Villetest", secteur: "Centre", reference_bien: "PFI-PIEGE-0001",
  points_forts: ["Point fort fictif 1", " ", 12, "Point fort fictif 2"], risques: ["Risque fictif"],
  mentions: ["Les rentabilités présentées sont des estimations prévisionnelles, non garanties.", "Mention fictive"], alertes: [],
  indicateurs: [{ cle: "rendement_brut", libelle: "Rendement brut", texte: "6,2 %", nature: "estime" }, { cle: "cashflow", libelle: "Cash-flow mensuel", texte: "120 €", nature: "calcule" }],
  financement: [{ libelle: "Coût total", texte: "210 000 €", nature: "estime", aConfirmer: false }, { libelle: "dont honoraires Profero Invest", texte: "9 999 €", nature: "calcule" },
    { libelle: "Apport", texte: "", nature: "a_confirmer", aConfirmer: true }],
  logements: [{ libelle: "Lot 1", type: "T2", loyer: "620 €", nature: "estime", aConfirmer: false }, { libelle: "Lot 2", type: "T1", loyer: "", nature: "a_confirmer", aConfirmer: true }],
  blocs: { interne: "BLOC-PIEGE" }, localisation: { lat: 1 }, coordonnees: { nom: "SUPPORT-PIEGE", email: "support@piege.invalid" },
  photos: [{ chemin: "opportunites/piege/photo.jpg", principale: true }], validite: "VALIDITE-PIEGE", version: 1 };
const INTERNES = ["PFI-PIEGE", "honoraire", "9 999", "BLOC-PIEGE", "SUPPORT-PIEGE", "piege.invalid", "photo.jpg", "VALIDITE-PIEGE", "PRIX-PIEGE", "NOTE-PIEGE", "AGENCE-PIEGE",
  "VENDEUR-PIEGE", "annonce.invalid", "OPP-", BIEN, O.ok, V.ok, "repondre_avant", "envoye_par", "alertes", "coordonnees", "reference"];

let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql", OPPORTUNITES]);
  await d.exec(`
    alter table public.invest_dossiers add column if not exists lettre_mission_statut text;
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, etape text, statut text);
    create or replace function public.invest_peut_voir(p text) returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from utilisateurs where email = auth.email() and actif and (role in ('admin','commercial') or (role = 'opps_seul' and p = 'opportunites'))) $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr'), ('00000000-0000-0000-0000-0000000000a9','opps@test.fr');
    insert into public.utilisateurs (email, nom, role, actif) values ('opps@test.fr','Opportunités seules','opps_seul',true);
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CSANS}','Sans','Compte');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');
    insert into public.invest_dossiers (id, client_id, reference, statut, lettre_mission_statut) values ('${DA}','${ID.cA}','INV-A','actif','a_emettre'), ('${DB}','${CB}','INV-B','actif','signee');
    insert into public.invest_dossier_etapes (dossier_id, etape, statut) values ('${DA}','recherche','en_cours'), ('${DB}','collecte','terminee');
    insert into public.invest_biens (id, adresse, ville, code_postal, agence, interlocuteur, lien_annonce, commentaire, prix_vente, montant_offre, reference_interne) values
      ('${BIEN}','12 rue Fictive','Villetest','99000','AGENCE-PIEGE','VENDEUR-PIEGE','https://annonce.invalid/x','NOTE-PIEGE', 999999, 888888, 'PFI-PIEGE-0001');`);
  const P = JSON.stringify(PUBLIQUES).replace(/'/g, "''");
  const opp = async (id, statut, extra = "") => d.exec(`insert into public.invest_opportunites (id, bien_id, strategie, statut${extra ? ", a_actualiser, ecarts" : ""}) values ('${id}','${BIEN}','locatif','${statut}'${extra})`);
  const version = (id, o, numero, { publiques = P, valide = true, jusquau = "current_date + 30", remplacee = null } = {}) => d.exec(`
    insert into public.invest_opportunite_versions (id, opportunite_id, numero, donnees, donnees_publiques, validee_le, valide_jusquau, remplacee_par)
    values ('${id}','${o}',${numero},'{"resultat":{"prix":"PRIX-PIEGE"}}','${publiques}'::jsonb, ${valide ? "now()" : "null"}, ${valide ? jusquau : "null"}, ${remplacee ? `'${remplacee}'` : "null"})`);
  await opp(O.ok, "en_commercialisation");
  await version(V.ok, O.ok, 2);
  await version(V.ancienne, O.ok, 1, { remplacee: V.ok });
  await version(V.nonValidee, O.ok, 3, { valide: false });
  await opp(O.prep, "en_preparation"); await version(V.prep, O.prep, 1);
  await opp(O.act, "validee", ", true, '[{\"champ\":\"prix\"}]'::jsonb"); await version(V.act, O.act, 1);
  await opp(O.vide, "validee"); await version(V.vide, O.vide, 1, { publiques: "{}" });
  await opp(O.alerte, "validee"); await version(V.alerte, O.alerte, 1, { publiques: JSON.stringify({ ...PUBLIQUES, alertes: ["téléphone détecté"] }).replace(/'/g, "''") });
  await opp(O.expiree, "validee"); await version(V.expiree, O.expiree, 1, { jusquau: "current_date - 1" });
  for (const [o, v] of [[O.ok, V.ok], [O.prep, V.prep], [O.act, V.act], [O.vide, V.vide], [O.alerte, V.alerte], [O.expiree, V.expiree]])
    await d.exec(`update public.invest_opportunites set version_courante_id = '${v}' where id = '${o}'`);
  return d;
}
const empreinte = async () => (await db.query(`select (select count(*)::int from public.invest_dossier_etapes) as etapes, (select md5(string_agg(to_jsonb(e)::text, '|' order by id)) from public.invest_dossier_etapes e) as h_etapes,
  (select md5(string_agg(to_jsonb(v)::text, '|' order by id)) from public.invest_opportunite_versions v) as h_versions,
  (select md5(string_agg(to_jsonb(o)::text, '|' order by id)) from (select id, statut, version_courante_id, a_actualiser, ecarts from public.invest_opportunites) o) as h_opps,
  (select md5(string_agg(to_jsonb(b)::text, '|' order by id)) from public.invest_biens b) as h_biens`)).rows[0];
const envoyer = (jt, version, client, role = "authenticated") => sous(db, role, jt, `select public.invest_envoyer_opportunite($1, $2) as id`, [version, client]);
const vue = async (jt) => { const r = await sous(db, "authenticated", jt, `select ${COLONNES_PROPOSITIONS.join(", ")} from public.portail_propositions order by envoye_le desc, id`); return r.erreur ? { erreur: r.erreur } : { v: r.rows }; };
let avant, envoiA, envoiB;

test("6. banc : migration appliquée sur des opportunités existantes (aucune donnée existante modifiée)", async () => {
  db = await base();
  avant = await empreinte();
  await db.exec(SQL);
  assert.deepEqual(await empreinte(), avant, "versions, opportunités, biens, étapes intacts");
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_envois`)).rows[0].n, 0);
  const pol = (await db.query(`select policyname, permissive, cmd from pg_policies where tablename = 'invest_opportunite_envois' order by policyname`)).rows;
  assert.deepEqual(pol, [{ policyname: "invest_opportunite_envois_lecture", permissive: "PERMISSIVE", cmd: "SELECT" }, { policyname: "profero_collaborateurs_seulement", permissive: "RESTRICTIVE", cmd: "ALL" }]);
  const f = (await db.query(`select proname, prosecdef, proconfig from pg_proc where proname in ('invest_envoyer_opportunite','invest_retirer_envoi_opportunite') order by proname`)).rows;
  assert.deepEqual(f.map((x) => [x.proname, x.prosecdef, x.proconfig]), [["invest_envoyer_opportunite", true, ['search_path=""']], ["invest_retirer_envoi_opportunite", true, ['search_path=""']]]);
});
test("7. banc : refus des appelants non autorisés (anon, compte sans rôle, collaborateur sans accès, collaborateur sans le CRM, compte client, jeton client falsifié) — 42501", async () => {
  for (const [nom, role, jt] of [["anon", "anon", { role: "anon" }], ["compte sans rôle", "authenticated", J.libre], ["collaborateur sans accès Invest", "authenticated", J.ouvrier],
    ["collaborateur Opportunités sans CRM", "authenticated", OPPS], ["compte client du portail", "authenticated", J.client], ["commercial étiqueté client", "authenticated", J.commercialFalsifie]]) {
    const r = await envoyer(jt, V.ok, ID.cA, role);
    assert.ok(r.erreur, `${nom} : aucun refus`);
    assert.equal(r.erreur.code, "42501", `${nom} : ${r.erreur.message}`);
  }
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_envois`)).rows[0].n, 0);
});
test("8. banc : la base REFUSE une version non validée, remplacée, expirée, une opportunité en préparation ou à actualiser, un contenu vide ou avec alerte, un client sans accès", async () => {
  for (const [nom, v, client, code, motif] of [
    ["version non validée", V.nonValidee, ID.cA, "23514", /n'est pas validée/],
    ["version validée remplacée", V.ancienne, ID.cA, "23514", /plus la version en cours/],
    ["version expirée", V.expiree, ID.cA, "23514", /expiré/],
    ["opportunité en préparation", V.prep, ID.cA, "23514", /ni validée ni en commercialisation/],
    ["opportunité à actualiser", V.act, ID.cA, "23514", /à actualiser/],
    ["contenu figé absent", V.vide, ID.cA, "23514", /contenu figé/],
    ["alerte de confidentialité", V.alerte, ID.cA, "23514", /confidentielle/],
    ["client sans accès à l'espace client", V.ok, CSANS, "23514", /accès actif/],
    ["client inexistant", V.ok, "11111111-1111-1111-1111-111111111199", "P0002", /client introuvable/],
    ["version inexistante", "55555555-5555-5555-5555-555555555599", ID.cA, "P0002", /version introuvable/],
    ["version manquante", null, ID.cA, "22023", /manquant/]]) {
    const r = await envoyer(J.commercial, v, client);
    assert.ok(r.erreur, `${nom} : aucun refus`);
    assert.equal(r.erreur.code, code, `${nom} : ${r.erreur.message}`);
    assert.match(r.erreur.message, motif, nom);
  }
  // Écriture directe dans la table : refusée (aucun droit d'écriture, aucune policy d'écriture).
  for (const sql of [`insert into public.invest_opportunite_envois (opportunite_id, version_id, client_id, envoye_le, repondre_avant) values ('${O.ok}','${V.nonValidee}','${ID.cA}', now(), now() + interval '72 hours')`,
    `update public.invest_opportunite_envois set statut = 'envoyee'`, `delete from public.invest_opportunite_envois`]) {
    const r = await sous(db, "authenticated", J.admin, sql);
    assert.equal(r.erreur?.code, "42501", `écriture directe refusée : ${sql.slice(0, 30)}`);
  }
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_envois`)).rows[0].n, 0, "aucun envoi écrit");
});
test("9. banc : une version validée en cours part vers chaque client (envoyé + 72 h, auteur, journal) ; un doublon est refusé", async () => {
  const a = await envoyer(J.commercial, V.ok, ID.cA);
  assert.equal(a.erreur, null, a.erreur?.message);
  const b = await envoyer(J.admin, V.ok, CB);
  assert.equal(b.erreur, null, b.erreur?.message);
  envoiA = a.rows[0].id; envoiB = b.rows[0].id;
  const l = (await db.query(`select e.client_id, e.version_id, e.statut, e.repondre_avant = e.envoye_le + interval '72 hours' as delai, u.email from public.invest_opportunite_envois e
    left join public.utilisateurs u on u.id = e.envoye_par order by u.email`)).rows;
  assert.deepEqual(l, [{ client_id: CB, version_id: V.ok, statut: "envoyee", delai: true, email: "admin@test.fr" }, { client_id: ID.cA, version_id: V.ok, statut: "envoyee", delai: true, email: "commercial@test.fr" }],
    "version figée, délai de 72 h, auteur de chaque envoi");
  const ev = (await db.query(`select type, detail->>'version' as version from public.invest_opportunite_evenements where type = 'envoi_client'`)).rows;
  assert.deepEqual(ev, [{ type: "envoi_client", version: "2" }, { type: "envoi_client", version: "2" }]);
  const d = await envoyer(J.commercial, V.ok, ID.cA);
  assert.equal(d.erreur?.code, "23505", "doublon refusé");
});
test("10. banc : chaque client ne voit QUE sa proposition ; un collaborateur ne lit rien par la vue ; anon refusé ; un client ne lit pas la table d'envoi", async () => {
  const a = await vue(J.client), b = await vue(JB);
  assert.equal(a.erreur, undefined, a.erreur?.message);
  assert.deepEqual(a.v.map((x) => x.id), [envoiA]);
  assert.deepEqual(b.v.map((x) => x.id), [envoiB]);
  for (const jt of [J.admin, J.commercial, J.ouvrier, J.libre]) assert.deepEqual((await vue(jt)).v, [], "aucune ligne hors compte client");
  assert.equal((await sous(db, "anon", { role: "anon" }, `select count(*) from public.portail_propositions`)).erreur?.code, "42501");
  const t = await sous(db, "authenticated", J.client, `select count(*)::int as n from public.invest_opportunite_envois`);
  assert.ok(t.erreur || t.rows[0].n === 0, "le client ne lit pas la table d'envoi");
  assert.equal((await sous(db, "authenticated", J.commercial, `select count(*)::int as n from public.invest_opportunite_envois`)).rows[0].n, 2, "le bureau autorisé lit les envois");
  assert.equal((await sous(db, "authenticated", J.ouvrier, `select count(*)::int as n from public.invest_opportunite_envois`)).rows[0].n, 0, "collaborateur sans accès : rien");
});
test("11. banc : adresse exacte SEULEMENT sous mission signée en cours ; sinon la ville et le secteur", async () => {
  const a = (await vue(J.client)).v[0], b = (await vue(JB)).v[0];
  assert.equal(a.adresse, null, "client A : lettre de mission non signée");
  assert.deepEqual([a.ville, a.secteur], ["Villetest", "Centre"]);
  assert.equal(b.adresse, "12 rue Fictive, 99000 Villetest", "client B : mission signée");
  await db.exec(`update public.invest_dossiers set statut = 'clos' where id = '${DB}'`);
  assert.equal((await vue(JB)).v[0].adresse, null, "mission close : plus d'adresse exacte");
  await db.exec(`update public.invest_dossiers set statut = 'actif' where id = '${DB}'; update public.invest_dossiers set lettre_mission_statut = 'signee', statut = 'abandonne' where id = '${DA}'`);
  assert.equal((await vue(J.client)).v[0].adresse, null, "mission abandonnée : pas d'adresse");
  await db.exec(`update public.invest_dossiers set lettre_mission_statut = 'a_emettre', statut = 'actif' where id = '${DA}'`);
});
test("12. banc : aucune colonne ni valeur interne (honoraires, référence, vendeur, agence, annonce, prix, photos, coordonnées, identifiants internes)", async () => {
  const cols = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'portail_propositions' order by ordinal_position`)).rows.map((r) => r.column_name);
  assert.deepEqual(cols, [...COLONNES_PROPOSITIONS]);
  for (const jt of [J.client, JB]) {
    const tout = await sous(db, "authenticated", jt, `select to_jsonb(v) as v from public.portail_propositions v`);
    const texte = JSON.stringify(tout.rows);
    for (const interdit of INTERNES) assert.ok(!texte.includes(interdit), `fuite : ${interdit}`);
    assert.deepEqual(Object.keys(tout.rows[0].v).sort(), [...COLONNES_PROPOSITIONS].sort());
  }
});
test("13. banc : chiffres IDENTIQUES à la version figée (libellé, texte, nature), sans la ligne d'honoraires ; listes nettoyées ; « à confirmer » conservé", async () => {
  const a = (await vue(J.client)).v[0];
  assert.deepEqual(a.indicateurs, PUBLIQUES.indicateurs.map(({ libelle, texte, nature }) => ({ libelle, texte, nature })));
  assert.deepEqual(a.financement, PUBLIQUES.financement.filter((x) => !/honoraire/i.test(x.libelle)).map(({ libelle, texte, nature, aConfirmer }) => ({ libelle, texte, nature, aConfirmer: aConfirmer === true })));
  assert.deepEqual(a.logements, PUBLIQUES.logements.map(({ libelle, type, loyer, nature, aConfirmer }) => ({ libelle, type, loyer, nature, aConfirmer })));
  assert.deepEqual(a.points_forts, ["Point fort fictif 1", "Point fort fictif 2"], "textes seulement, vides retirés");
  assert.deepEqual([a.risques, a.mentions], [PUBLIQUES.risques, PUBLIQUES.mentions]);
  assert.deepEqual([a.titre, a.accroche, a.description, a.strategie], ["Immeuble fictif de rapport", PUBLIQUES.accroche, PUBLIQUES.description, "Locatif"]);
  const dates = await sous(db, "authenticated", J.client, `select p.valide_jusquau::text as client, (select valide_jusquau::text from public.invest_opportunite_versions where id = $1) as version from public.portail_propositions p`, [V.ok]);
  assert.equal(dates.erreur, null, dates.erreur?.message);
  assert.ok(dates.rows[0].client, "date de validité présente");
  assert.deepEqual((await vue(JB)).v[0].indicateurs, a.indicateurs, "même contenu pour chaque client");
});
test("14. banc : retrait réservé aux mêmes droits ; le client ne voit plus la proposition ; un nouvel envoi redevient possible ; aucun retrait en double", async () => {
  for (const jt of [J.ouvrier, OPPS, J.client]) assert.equal((await sous(db, "authenticated", jt, `select public.invest_retirer_envoi_opportunite($1)`, [envoiB])).erreur?.code, "42501");
  assert.equal((await sous(db, "authenticated", J.commercial, `select public.invest_retirer_envoi_opportunite($1)`, [envoiB])).erreur, null);
  assert.deepEqual((await vue(JB)).v, [], "proposition retirée invisible");
  assert.equal((await sous(db, "authenticated", J.commercial, `select public.invest_retirer_envoi_opportunite($1)`, [envoiB])).erreur?.code, "23514", "déjà retirée");
  const l = (await db.query(`select statut, retiree_le is not null as date from public.invest_opportunite_envois where id = $1`, [envoiB])).rows[0];
  assert.deepEqual(l, { statut: "retiree", date: true }, "la ligne reste, avec sa date de retrait");
  const r = await envoyer(J.commercial, V.ok, CB);
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.equal((await vue(JB)).v.length, 1, "nouvel envoi visible");
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_evenements where type = 'retrait_envoi_client'`)).rows[0].n, 1);
});
test("15. banc : invest_dossier_etapes, versions, opportunités et biens jamais modifiés par l'envoi ni le retrait", async () => {
  assert.deepEqual(await empreinte(), avant);
});
test("16. banc : retour arrière — vue et fonctions retirées, envois sauvegardés dans une table datée protégée, migration rejouable", async () => {
  await db.exec(ROLLBACK);
  for (const o of ["public.portail_propositions", "public.invest_opportunite_envois"]) assert.equal((await db.query(`select to_regclass($1) as v`, [o])).rows[0].v, null, `${o} retirée`);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname in ('invest_envoyer_opportunite','invest_retirer_envoi_opportunite')`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_envois_sauvegarde_20261210`)).rows[0].n, 3, "trois envois sauvegardés");
  assert.deepEqual((await db.query(`select policyname, permissive from pg_policies where tablename = 'invest_opportunite_envois_sauvegarde_20261210'`)).rows, [{ policyname: "profero_collaborateurs_seulement", permissive: "RESTRICTIVE" }]);
  assert.deepEqual(await empreinte(), avant, "données existantes intactes");
  await db.exec(SQL);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_envois`)).rows[0].n, 0, "migration rejouée");
});

// ── 3. Logique pure de la carte ────────────────────────────────────────────────────────────────
// Lignes telles que la vue les rend (exemple issu des tests, données fictives).
const LIGNE = { id: "p1", envoye_le: "2026-12-08T10:00:00+00:00", titre: "Immeuble fictif", accroche: "Quatre lots loués", description: "Description fictive.", strategie: "Locatif",
  ville: "Villetest", secteur: "Centre", adresse: null, points_forts: ["Point fort fictif"], risques: ["Risque fictif"], mentions: ["Mention fictive"], valide_jusquau: "2026-12-31",
  indicateurs: [{ libelle: "Rendement brut", texte: "6,2 %", nature: "estime" }], financement: [{ libelle: "Coût total", texte: "210 000 €", nature: "estime", aConfirmer: false }, { libelle: "Apport", texte: "", nature: "a_confirmer", aConfirmer: true }],
  logements: [{ libelle: "Lot 1", type: "T2", loyer: "620 €", nature: "estime", aConfirmer: false }] };
const LIGNES = [LIGNE, { ...LIGNE, id: "p2", envoye_le: "2026-12-09T10:00:00+00:00", titre: "", adresse: "12 rue Fictive, 99000 Villetest", valide_jusquau: "2026-12-01", mentions: ["Estimations prévisionnelles établies sur des hypothèses."] }];
test("17. états : chargement, erreur, vide, prêt distincts ; une erreur n'est jamais « aucune proposition »", () => {
  assert.equal(propositionsRecues(undefined).etat, "chargement");
  assert.equal(propositionsRecues({ etat: "chargement" }).texte, TEXTES_PROPOSITIONS.chargement);
  const e = propositionsRecues(S(null, { message: "relation portail_propositions does not exist" }));
  assert.deepEqual(e, { etat: "erreur", texte: TEXTES_PROPOSITIONS.erreur });
  assert.deepEqual(propositionsRecues(S([])), { etat: "vide", texte: TEXTES_PROPOSITIONS.vide });
  assert.notEqual(TEXTES_PROPOSITIONS.erreur, TEXTES_PROPOSITIONS.vide);
  assert.equal(propsApercu({ data: { compte_portail: true, client: {} }, error: null }).espace.propositions.etat, "erreur", "aperçu : clé absente = erreur");
});
test("18. prêt : chiffres repris tels quels (aucun recalcul ni reformatage), « à confirmer » lisible, mention toujours présente, échéance signalée, plus récent d'abord", () => {
  const r = propositionsRecues(S(LIGNES), "2026-12-10");
  assert.equal(r.etat, "pret");
  assert.deepEqual(r.propositions.map((p) => p.id), ["p2", "p1"]);
  const [p2, p1] = r.propositions;
  assert.deepEqual(p1.chiffres, [{ libelle: "Rendement brut", valeur: "6,2 %", nature: "estime", aConfirmer: false }]);
  assert.deepEqual(p1.financement, [{ libelle: "Coût total", valeur: "210 000 €", nature: "estime", aConfirmer: false }, { libelle: "Apport", valeur: "à confirmer", nature: null, aConfirmer: true }]);
  assert.deepEqual(p1.logements, [{ libelle: "Lot 1 · T2", valeur: "620 €", nature: "estime", aConfirmer: false }]);
  assert.deepEqual(p1.mentions, [MENTION_ESTIMATIONS, "Mention fictive"], "mention ajoutée si la version n'en porte pas");
  assert.deepEqual(p2.mentions, ["Estimations prévisionnelles établies sur des hypothèses."], "pas de doublon");
  assert.deepEqual(p1.lieu, { libelle: "Situation", texte: "Villetest · Centre", exacte: false });
  assert.deepEqual(p2.lieu, { libelle: "Adresse du bien", texte: "12 rue Fictive, 99000 Villetest", exacte: true });
  assert.equal(p2.titre, TEXTES_PROPOSITIONS.sansTitre);
  assert.deepEqual(p1.validite, { jusquau: "2026-12-31", depassee: false, texte: "Proposition valable jusqu'au 31/12/2026" });
  assert.equal(p2.validite.depassee, true);
  assert.match(p2.validite.texte, /arrivée à échéance le 01\/12\/2026/);
  assert.equal(p1.recueLe, "2026-12-08");
  assert.deepEqual(Object.keys(r).sort(), ["etat", "propositions"], "aucun compteur");
  assert.equal(lieuProposition({}), null);
});

// ── 4. Rendu réel (react-dom/server) ─────────────────────────────────────────────────────────────
const require = createRequire(import.meta.url);
let M2 = null;
test("19. l'écran se construit avec la carte (bundle esbuild, sans supabase)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-propositions");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit : ${a.path}` }] })); } }] });
  M2 = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
});
const ESPACE = { client: { prenom: "Alice" }, dossiers: S([]), etapes: S([]), taches: S([]), documents: S([]), evenements: S([]), conseiller: S([]), recherche: S([]), biens: S([]) };
const html = (propositions, { lectureSeule = false } = {}) => {
  if (!M2) throw new Error("rendu indisponible (contrôle 19 en échec)");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return renderToStaticMarkup(React.createElement(M2.EspaceClientEcran, { espace: { ...ESPACE, propositions }, infos: { etat: "chargement" }, pieces: { etat: "chargement" },
    aujourdhui: "2026-12-10", lectureSeule, actions: {} })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
};
// Lancement 4b : vide = une ligne du bloc « Bientôt dans votre espace » (même id, même texte) ; sinon la carte.
const carte = (h) => { const m = h.match(/<section class="pc-carte" id="pc-propositions"[\s\S]*?<\/section>/) || h.match(/<li class="pc-bientot-ligne" id="pc-propositions"[\s\S]*?<\/li>/); assert.ok(m, "carte rendue"); return m[0]; };
const texteVisible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const CAS = { complet: S(LIGNES), vide: S([]), erreur: S(null, { message: "relation portail_propositions does not exist" }), chargement: undefined };
test("20. carte juste après les biens ; détail dépliable ; chaque bloc de chiffres porte la mention ; adresse ou ville", () => {
  const h = html(CAS.complet);
  // Lancement 4b : recherche et biens vides sont regroupés dans « Bientôt ». Lancement 4l : la proposition ouvre
  // « Préparé pour vous », avant la carte du conseiller.
  assert.match(h, /<h2 class="pc-groupe">Préparé pour vous<\/h2><section class="pc-carte" id="pc-propositions"/, "première rubrique de « Préparé pour vous »");
  assert.ok(h.indexOf('id="pc-propositions"') < h.indexOf('id="pc-conseiller"'), "avant la carte du conseiller");
  assert.ok(h.indexOf('id="pc-biens"') > h.indexOf('id="pc-bientot"'), "biens vides dans « Bientôt »");
  const c = carte(h), t = texteVisible(c);
  for (const x of ["Vos propositions d'investissement", "Immeuble fictif", "Quatre lots loués", "Situation : Villetest · Centre", "Adresse du bien : 12 rue Fictive, 99000 Villetest", "Reçue le 08/12/2026",
    "Proposition valable jusqu'au 31/12/2026", "arrivée à échéance le 01/12/2026", "Voir le détail", "Chiffres clés", "Rendement brut", "6,2 %", "Plan de financement estimé", "210 000 €", "à confirmer",
    "Logements", "Lot 1 · T2", "620 €", "Points forts", "Point fort fictif", "Points de vigilance", "Risque fictif", "Mention fictive"]) assert.ok(t.includes(x), `attendu : ${x}`);
  const blocs = (c.match(/class="pc-prop-chiffres"/g) || []).length, mentions = (c.match(/class="pc-prop-mention">Estimations prévisionnelles, non garanties</g) || []).length;
  assert.equal(blocs, 6, "trois blocs de chiffres par proposition");
  assert.equal(mentions, blocs, "une mention par bloc de chiffres");
  assert.equal((c.match(/<details>/g) || []).length, 2, "un détail par proposition");
});
test("21. vide, erreur, chargement : textes distincts ; l'erreur est annoncée comme telle", () => {
  // Aucun dossier affiché (recherche de biens pas commencée) : le texte le dit (tâche 4a du lancement).
  assert.ok(texteVisible(carte(html(CAS.vide))).includes(TEXTES_PROPOSITIONS.avantRecherche));
  const e = carte(html(CAS.erreur));
  assert.match(e, /role="alert"/);
  assert.ok(texteVisible(e).includes(TEXTES_PROPOSITIONS.erreur) && !texteVisible(e).includes(TEXTES_PROPOSITIONS.vide) && !texteVisible(e).includes(TEXTES_PROPOSITIONS.avantRecherche));
  assert.ok(texteVisible(carte(html(CAS.chargement))).includes(TEXTES_PROPOSITIONS.chargement));
});
test("22. lecture seule : aucun bouton, aucun champ, aucun lien ; rendu identique pour le client et dans l'aperçu ; aucun mot interdit ; aucun compteur", () => {
  for (const cas of Object.values(CAS)) {
    const c = carte(html(cas));
    assert.ok(!/<(button|input|select|textarea|form|a)\b/.test(c), "aucune action");
    assert.equal(c, carte(html(cas, { lectureSeule: true })), "identique dans l'aperçu");
    assert.deepEqual(motsInterditsTrouves(texteVisible(c)), [], "mot interdit");
    assert.ok(!/honoraire|\(\d+\)|\d+ propositions?/i.test(texteVisible(c)), "ni honoraires, ni compteur");
  }
});

// ── 5. Bureau ─────────────────────────────────────────────────────────────────────────────────────
const OPP = { id: "o1", statut: "en_commercialisation", version_courante_id: "v1", a_actualiser: false, ecarts: [] };
const VER = { id: "v1", numero: 2, validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31", remplacee_par: null, donnees_publiques: { titre: "x", alertes: [] } };
test("23. contrôle avant envoi : mêmes règles que la base (version validée, en cours, non expirée, statut, à actualiser, contenu figé, alerte)", () => {
  const ok = (o, v) => controlerEnvoi({ opportunite: o, version: v, aujourdhui: "2026-12-10" });
  assert.deepEqual(ok(OPP, VER), { ok: true });
  for (const [nom, o, v, motif] of [["non validée", OPP, { ...VER, validee_le: null }, /pas validée/], ["remplacée", OPP, { ...VER, remplacee_par: "v2" }, /plus la version en cours/],
    ["pas la version en cours", { ...OPP, version_courante_id: "v9" }, VER, /plus la version en cours/], ["expirée", OPP, { ...VER, valide_jusquau: "2026-12-09" }, /expiré/],
    ["sans date de validité", OPP, { ...VER, valide_jusquau: null }, /expiré/], ["en préparation", { ...OPP, statut: "en_preparation" }, VER, /validée ou en commercialisation/],
    ["à actualiser", { ...OPP, a_actualiser: true }, VER, /actualiser/], ["écarts", { ...OPP, ecarts: [{}] }, VER, /actualiser/],
    ["contenu vide", OPP, { ...VER, donnees_publiques: {} }, /contenu figé/], ["alerte", OPP, { ...VER, donnees_publiques: { alertes: ["x"] } }, /confidentielle/]]) {
    const r = ok(o, v);
    assert.equal(r.ok, false, nom);
    assert.ok(r.raisons.some((x) => motif.test(x)), `${nom} : ${r.raisons}`);
  }
  assert.equal(ok(OPP, { ...VER, valide_jusquau: "2026-12-10" }).ok, true, "valable le jour même (comme la base)");
  assert.deepEqual(STATUTS_ENVOI, ["validee", "en_commercialisation"]);
  assert.equal(ok(null, null).ok, false);
});
test("24. messages : base pas encore à jour → envoi indisponible (bouton désactivé) ; droits ; refus de la base lisible", () => {
  for (const e of [{ code: "42P01", message: "relation \"public.invest_opportunite_envois\" does not exist" }, { code: "PGRST205", message: "Could not find the table 'public.invest_opportunite_envois' in the schema cache" },
    { code: "PGRST202", message: "Could not find the function public.invest_envoyer_opportunite" }, { code: "42883", message: "function does not exist" }]) {
    assert.equal(baseNonAJour(e), true, e.code);
    assert.equal(messageErreurEnvoi(e), TEXTES_ENVOI.indisponible);
  }
  assert.equal(messageErreurEnvoi({ code: "42501", message: "Accès refusé" }), TEXTES_ENVOI.droits);
  assert.equal(messageErreurEnvoi({ code: "23514", message: "Envoi refusé : cette version n'est pas validée." }), "La base a refusé : Envoi refusé : cette version n'est pas validée.");
  assert.equal(baseNonAJour({ code: "23514", message: "autre" }), false);
  assert.equal(messageErreurEnvoi(null), "");
  assert.match(confirmationEnvoi({ client: { prenom: "Alice", nom: "Exemple" }, version: VER }), /version 2 .* Alice Exemple \?[\s\S]*72 heures\. Aucun e-mail n'est envoyé\./);
  assert.equal(nomClient({}), "Client sans nom");
  const clients = [{ id: "c1", prenom: "Zoé", nom: "B" }, { id: "c2", prenom: "Alice", nom: "A" }, { id: "c3", prenom: "", nom: "Martin" }];
  const envois = [{ id: "e1", client_id: "c1", statut: "envoyee", envoye_le: "2026-12-09", repondre_avant: "2026-12-12" }, { id: "e2", client_id: "c2", statut: "retiree", envoye_le: "2026-12-10", retiree_le: "2026-12-10" }];
  assert.deepEqual(clientsDisponibles(clients, envois).map((c) => c.id), ["c2", "c3"], "un seul envoi actif par client ; retiré = de nouveau possible");
  assert.deepEqual(envoisAffiches(envois, clients).map((e) => [e.client, e.actif]), [["Zoé B", true], ["Alice A", false]], "actifs d'abord");
});
test("25. section du bureau : rendu (données fictives) — base pas à jour = bouton désactivé avec message ; version non validée = raisons, bouton désactivé ; aucun e-mail, écriture par les seules fonctions de la base", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-propositions");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "bureau.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/opportunites/EnvoiClientOpportunite.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "bouchons", setup(b) {
      b.onResolve({ filter: /\/supabase$|detailOpportunite\.js$/ }, (a) => ({ path: a.path, namespace: "bouchon" }));
      b.onLoad({ filter: /.*/, namespace: "bouchon" }, (a) => ({ loader: "js", contents: /supabase/.test(a.path)
        ? `export const supabase = new Proxy({}, { get() { throw new Error("appel à la base pendant l'affichage"); } });`
        : `export const aujourdhui = () => "2026-12-10";` }));
    } }] });
  const Mod = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { border: "#ccc", text: "#000", textMuted: "#666" };
  const rendu = (p) => renderToStaticMarkup(React.createElement(Mod.EnvoiClientVue, { T, clients: { tous: [], avecAcces: [{ id: "c1", prenom: "Alice", nom: "Exemple" }] }, envois: [], choix: "c1", setChoix: () => {},
    occupe: false, erreur: "", info: "", onEnvoyer: () => {}, onRetirer: () => {}, ...p })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const bouton = (h) => (h.match(/<button[^>]*>Envoyer au client<\/button>/) || [""])[0];
  const ind = rendu({ etat: "indisponible", garde: { ok: true } });
  assert.ok(ind.includes(TEXTES_ENVOI.indisponible), "message « base pas encore à jour »");
  assert.match(bouton(ind), /disabled=""/, "bouton désactivé");
  const nv = rendu({ etat: "pret", garde: controlerEnvoi({ opportunite: OPP, version: { ...VER, validee_le: null }, aujourdhui: "2026-12-10" }) });
  assert.match(bouton(nv), /disabled=""/);
  assert.ok(nv.includes("seule une version validée peut être envoyée"));
  const ok = rendu({ etat: "pret", garde: { ok: true }, envois: [{ id: "e1", client_id: "c9", statut: "envoyee", envoye_le: "2026-12-09T10:00:00Z", repondre_avant: "2026-12-12T10:00:00Z" }],
    clients: { tous: [{ id: "c9", prenom: "Bob", nom: "Fictif" }], avecAcces: [{ id: "c1", prenom: "Alice", nom: "Exemple" }] } });
  assert.ok(!/disabled/.test(bouton(ok)), "bouton actif quand tout est conforme");
  assert.ok(ok.includes("Bob Fictif") && ok.includes("Retirer") && ok.includes("Alice Exemple") && ok.includes("Aucun e-mail n'est envoyé"));
  const code = sansCommentaires(SECTION + ACCES);
  // Tâche 9b : le mémorandum présentable est figé après l'envoi, par une fonction de la base (invest_figer_memorandum).
  assert.deepEqual([...code.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]).sort(), ["invest_envoyer_opportunite", "invest_figer_memorandum", "invest_retirer_envoi_opportunite"]);
  assert.ok(!/\.(insert|update|upsert|delete)\(|functions\.invoke|\binvoke\(|mail/i.test(code.replace(/Aucun e-mail/g, "")), "aucune écriture directe, aucun e-mail");
  assert.match(sansCommentaires(DETAIL), /<EnvoiClientOpportunite T=\{T\} opp=\{opp\} courante=\{courante\}/);
  assert.match(DETAIL, /LIBELLES_EVENEMENTS\.envoi_client = /);
});

// ── 6. Code ───────────────────────────────────────────────────────────────────────────────────────
test("26. l'écran du client ne lit que les colonnes présentables ; erreur de lecture conservée ; modules purs ; aperçu même section", () => {
  const m = PORTAIL.match(/lire\("portail_propositions", "([^"]+)"\)\.order\("envoye_le", \{ ascending: false \}\)/);
  assert.ok(m, "chargement dans PortailClient.jsx, plus récente d'abord");
  // Tâche 10 : les colonnes de la réponse du client suivent, dans le même ordre (verif-portail-reponse-proposition).
  assert.deepEqual(m[1].split(","), [...COLONNES_PROPOSITIONS, ...COLONNES_REPONSE]);
  assert.ok(!/invest_opportunite|invest_biens/.test(sansCommentaires(PORTAIL)), "le portail ne lit jamais les tables du bureau");
  assert.match(sansCommentaires(PORTAIL), /propositions: etatSection\(pr\)/, "vue absente = erreur affichée");
  for (const f of ["src/Portail/propositionsVue.mjs", "src/Invest/opportunites/envoiClient.mjs"])
    assert.ok(!/\bimport\b|supabase|fetch\(|Date\.now|new Date/.test(lire(f).replace(/\/\/.*$/gm, "")), `${f} : module pur, sans import ni horloge`);
  assert.equal(lire("src/Portail/propositionsVue.js").trim(), 'export * from "./propositionsVue.mjs";');
  assert.equal(lire("src/Invest/opportunites/envoiClient.js").trim(), 'export * from "./envoiClient.mjs";');
  assert.match(sansCommentaires(ECRAN), /<CartePropositions section=\{espace\.propositions\} aujourdhui=\{aujourdhui\} memorandums=\{espace\.memorandums\} lecture=\{lecture\}\s+lectureSeule=\{lectureSeule\} repere=\{repere\} onRepondre=\{a\.repondreProposition\}( conseiller=\{espace\.conseiller\})?( nouveautes=\{nouveautes\})? \/>/); // tâche 11 : lien de réservation après « Intéressé »
  assert.match(lire("src/Portail/apercuVue.mjs"), /const SECTIONS = \[[^\]]*"propositions"[,\]]/, "aperçu : même section");
});
test("27. branché : workflow, journal des mises à jour", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-propositions\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Portail client Invest : les propositions d'investissement envoyées au client/);
});

await lancer();
