#!/usr/bin/env node
// Vérifie la tâche 12 du projet portail-client-invest : fil de messages client ↔ conseiller (« Réponse sous 24 h
// ouvrées » depuis le 17/12/2026, 72 h auparavant).
//   - la migration 20261210220000 : additive (1 table avec profero_collaborateurs_seulement et AUCUN droit d'écriture,
//     1 vue client security_barrier à 6 colonnes, 5 fonctions dont 4 d'écriture SECURITY DEFINER à search_path vide,
//     aperçu admin = définition de la tâche 10 plus la seule clé « messages ») ; jamais invest_dossier_etapes ;
//     retour arrière avec sauvegarde ;
//   - sur un VRAI PostgreSQL (PGlite) chargé des migrations portail : chaque client ne voit et n'écrit que son fil ;
//     message vide, trop long, piégé (balise, contrôle, invisible), e-mail, lien refusés ; téléphone accepté ; même
//     règle en JavaScript et en base ; 30 messages par heure ; double envoi = un message ; réponse du bureau signée du
//     nom (même source que la carte conseiller), refus pour un collaborateur sans CRM, un visiteur, un compte sans
//     portail, un client sans accès ; écriture directe refusée ; message figé ; aperçu = écran du client, sans rien
//     marquer comme lu ; invest_dossier_etapes intacte ;
//   - module pur, écran client (engagement, états distincts, lecture seule, bouton désactivé pendant l'envoi), écran
//     du bureau, branchements (chargement, fiche client, workflow, journal).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-messages.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  MESSAGE_MAX, COLONNES_MESSAGES, COLONNES_MESSAGES_BUREAU, FONCTIONS_MESSAGES, TEXTES_MESSAGES as TM, TEXTES_MESSAGES_BUREAU as TB, ENGAGEMENT,
  nettoyerMessage, problemeMessage, controlerMessage, sectionMessages, filMessages, filBureau, aMarquerLus, messageErreurEnvoi,
  dateHeureMessage, unSeulEnvoi, baseNonAJour, longueurMessage,
} from "../src/Portail/messagesVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261210220000_portail_client_invest_messages.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_messages_rollback.sql";
const REPONSE = "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const INSTRUCTIONS = CODE.replace(/comment on [\s\S]*?';\n/g, "");
const ROLLBACK = lire(ROLLBACK_F);
const CODE_RB = ROLLBACK.replace(/--.*$/gm, "");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const blancs = (t) => String(t || "").replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
const fonction = (code, nom) => (code.match(new RegExp(`create (?:or replace )?function public\\.${nom}\\([\\s\\S]*?\\$\\$;`)) || [])[0] || "";
const corpsApercu = (code) => ((code.slice(code.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "");
const ENVOYER = fonction(CODE, "portail_envoyer_message");
const MARQUER = fonction(CODE, "portail_marquer_messages_lus");
const REPONDRE = fonction(CODE, "invest_envoyer_message_client");
const MARQUER_B = fonction(CODE, "invest_marquer_messages_client_lus");
const BLOC_MESSAGES = `
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.auteur, v.auteur_nom, v.texte, v.lu_client_le
      from public.portail_messages v order by v.envoye_le desc, v.id desc limit 200) x),`;

// ── 1. Migration (lecture du SQL) ───────────────────────────────────────────────────────────────
test("1. migration additive : objets attendus, aucune suppression, seule table modifiée : la nouvelle ; jamais invest_dossier_etapes", () => {
  const creations = [...INSTRUCTIONS.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["function public.invest_message_texte_probleme", "table public.invest_portail_messages", "index invest_portail_messages_fil_idx",
    "index invest_portail_messages_a_lire_idx", "policy profero_collaborateurs_seulement", "policy invest_portail_messages_lecture",
    "function public.invest_portail_messages_fige", "trigger invest_portail_messages_fige", "view public.portail_messages",
    "function public.portail_envoyer_message", "function public.portail_marquer_messages_lus", "function public.invest_envoyer_message_client",
    "function public.invest_marquer_messages_client_lus", "function public.portail_apercu_client"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(INSTRUCTIONS), "aucune suppression ni renommage");
  assert.deepEqual([...new Set([...INSTRUCTIONS.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]))], ["public.invest_portail_messages"]);
  assert.ok(!/invest_dossier_etapes/.test(INSTRUCTIONS), "jamais invest_dossier_etapes");
  for (const f of [ENVOYER, MARQUER, REPONDRE, MARQUER_B]) {
    assert.deepEqual([...new Set([...f.matchAll(/(insert into|update) public\.(\w+)/g)].map((m) => m[2]))], ["invest_portail_messages"], "n'écrit que dans le fil");
    assert.ok(!/\bexecute\s/i.test(f), "aucun SQL dynamique");
  }
  assert.ok(!/net\.http|vault|secret|https?:\/\/[a-z]/i.test(INSTRUCTIONS.replace(/'\(https\?:\/\/\|www/g, "")), "aucun appel HTTP, aucun secret");
});
test("2. table : RLS, profero_collaborateurs_seulement RESTRICTIVE, lecture CRM ou Structuration, AUCUN droit d'écriture ; message figé", () => {
  const t = "invest_portail_messages";
  assert.match(CODE, new RegExp(`alter table public\\.${t} enable row level security;`));
  assert.match(CODE, new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t} as restrictive for all to authenticated\\s+using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`));
  assert.match(CODE, new RegExp(`create policy ${t}_lecture on public\\.${t} for select to authenticated\\s+using \\(\\(select public\\.invest_peut_voir\\('crm'\\)\\) or \\(select public\\.invest_peut_voir\\('structuration'\\)\\)\\);`));
  assert.match(CODE, new RegExp(`revoke all on public\\.${t} from public, anon, authenticated;\\s+grant select on public\\.${t} to authenticated;`));
  assert.ok(!new RegExp(`grant (insert|update|delete|all)[^;]*on public\\.${t}\\b`, "i").test(CODE), "aucun droit d'écriture");
  assert.equal([...CODE.matchAll(/create policy \w+ on public\.invest_portail_messages/g)].length, 2, "aucune policy d'écriture");
  assert.match(CODE, /constraint invest_portail_messages_texte_controle check \(public\.invest_message_texte_probleme\(texte\) is null\)/, "la table elle-même refuse un texte non conforme");
  assert.match(CODE, /create trigger invest_portail_messages_fige before update on public\.invest_portail_messages/);
});
test("3. vue client : security_barrier, filtrée sur portail_client_id(), 6 colonnes listées une à une ; jamais l'identifiant ni l'e-mail du collaborateur", () => {
  const v = (CODE.match(/create view public\.portail_messages with \(security_barrier = true\) as([\s\S]*?);/) || [])[1] || "";
  assert.ok(v, "vue trouvée");
  const select = v.slice(0, v.indexOf("from public.invest_portail_messages"));
  assert.equal(blancs(select), "select m.id, m.envoye_le, m.auteur, case when m.auteur = 'profero' then nullif(btrim(u.nom), '') end as auteur_nom, m.texte, m.lu_client_le");
  assert.ok(!/\*|email|auteur_utilisateur_id|lu_bureau/.test(select), "aucune colonne interne");
  assert.match(v, /left join public\.utilisateurs u on u\.id = m\.auteur_utilisateur_id\s+where m\.client_id = \(select public\.portail_client_id\(\)\)$/);
  const carte = lire("supabase/migrations/20261209210000_portail_client_invest_conseiller.sql");
  assert.ok(carte.includes("select u.nom as nom_complet"), "même source que la carte « Votre conseiller » : utilisateurs.nom");
  assert.match(CODE, /revoke all on public\.portail_messages from public, anon, authenticated;\s+grant select on public\.portail_messages to authenticated;/);
});
test("4. fonctions : SECURITY DEFINER, search_path vide, appelant contrôlé AVANT toute lecture et toute écriture ; ni public ni anon", () => {
  for (const [nom, f, controle] of [["portail_envoyer_message", ENVOYER, "if v_client is null then"], ["portail_marquer_messages_lus", MARQUER, "if v_client is null then"],
    ["invest_envoyer_message_client", REPONDRE, "if not (coalesce(public.est_collaborateur_actif(), false)"], ["invest_marquer_messages_client_lus", MARQUER_B, "if not (coalesce(public.est_collaborateur_actif(), false)"]]) {
    assert.ok(f.length > 200, `${nom} trouvée`);
    assert.match(f, /language plpgsql\s+volatile\s+security definer\s+set search_path = ''/, `${nom} : SECURITY DEFINER, search_path vide`);
    const i = f.indexOf(controle);
    assert.ok(i > 0, `${nom} : contrôle de l'appelant`);
    for (const apres of ["from public.invest_portail_messages", "insert into", "update public", "from public.invest_clients", "from public.invest_portail_comptes"])
      assert.ok(f.indexOf(apres) === -1 || f.indexOf(apres) > i, `${nom} : ${apres} après le contrôle`);
    const sig = (f.match(new RegExp(`function public\\.${nom}\\(([^)]*)\\)`)) || [])[1].split(",").map((p) => p.trim().split(/\s+/)[1]).filter(Boolean).join(", ");
    assert.match(CODE, new RegExp(`revoke all on function public\\.${nom}\\(${sig.replace(/[()]/g, "\\$&")}\\) from public, anon, authenticated;\\s+grant execute on function public\\.${nom}\\(${sig}\\) to authenticated;`), `${nom} : droits`);
  }
  assert.match(REPONDRE, /coalesce\(public\.invest_peut_voir\('crm'\), false\) or coalesce\(public\.invest_peut_voir\('structuration'\), false\)/, "même règle que la lecture et que invest_traiter_telephone_portail");
  assert.match(lire("supabase/migrations/20261209180000_portail_client_invest_telephone_a_verifier.sql"), /coalesce\(public\.invest_peut_voir\('crm'\), false\) or coalesce\(public\.invest_peut_voir\('structuration'\), false\)/);
  assert.match(ENVOYER, /if v_n >= 30 then/, "30 messages par heure");
  assert.match(ENVOYER, /interval '1 hour'/);
  assert.match(ENVOYER, /pg_advisory_xact_lock/, "un envoi à la fois par client");
  assert.match(REPONDRE, /pc\.statut = 'actif'\) then\s+raise exception 'Envoi refusé : ce client n''a pas d''accès actif/, "client sans accès actif refusé");
  assert.match(CODE, /revoke all on function public\.invest_message_texte_probleme\(text\) from public, anon, authenticated;/);
});
test("5. aperçu : définition de la tâche 10 à l'identique, plus la seule clé « messages » (lecture seule) ; retour arrière : sauvegarde d'abord, aperçu de la tâche 10", () => {
  const c10 = corpsApercu(lire(REPONSE).replace(/--.*$/gm, ""));
  const c12 = corpsApercu(CODE);
  assert.ok(c10 && c12.includes(BLOC_MESSAGES), "clé « messages » lue dans la vue portail_messages");
  assert.equal(blancs(c12.replace(BLOC_MESSAGES, "")), blancs(c10), "corps de la tâche 10 + la seule clé « messages »");
  assert.ok(!/\b(insert|update|delete)\b/i.test(c12) && !/portail_marquer_messages_lus/.test(c12), "l'aperçu ne marque rien comme lu");
  assert.equal(blancs(corpsApercu(CODE_RB)), blancs(c10), "retour arrière : aperçu de la tâche 10");
  const ordre = ["create table if not exists public.invest_portail_messages_sauvegarde_20261210 as", "create or replace function public.portail_apercu_client",
    "drop view if exists public.portail_messages;", "drop table if exists public.invest_portail_messages;"].map((t) => CODE_RB.indexOf(t));
  assert.ok(ordre.every((i) => i >= 0), `instructions : ${ordre}`);
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "sauvegarde d'abord");
  assert.match(CODE_RB, /create policy profero_collaborateurs_seulement on public\.%I as restrictive/);
  assert.match(CODE_RB, /^begin;[\s\S]*commit;\s*$/m);
});

// ── 2. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
// Exemple issu des tests, données fictives.
const M = ["supabase/migrations/20261001200000_portail_client_invest_lecture.sql", "supabase/migrations/20261001210000_portail_client_invest_documents.sql",
  "supabase/migrations/20261001220000_portail_client_invest_ecran.sql", "supabase/migrations/20261002180000_portail_client_invest_reponses.sql",
  "supabase/migrations/20261002200000_portail_client_invest_depots.sql", "supabase/migrations/20261209160000_portail_client_invest_apercu.sql",
  "supabase/migrations/20261209210000_portail_client_invest_conseiller.sql", "supabase/migrations/20261209220000_portail_client_invest_client_doit_agir.sql",
  "supabase/migrations/20261210090000_portail_client_invest_recherche.sql", "supabase/migrations/20261210120000_portail_client_invest_biens.sql",
  "supabase/migrations/20261130150000_invest_opportunites.sql", "supabase/migrations/20261210150000_portail_client_invest_propositions.sql",
  "supabase/migrations/20261210170000_portail_client_invest_photos_memorandum.sql", REPONSE];
const CB = "11111111-1111-1111-1111-1111111111b9", UB = "00000000-0000-0000-0000-0000000000b9";
const CSANS = "11111111-1111-1111-1111-1111111111c9";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const JSANS = jeton("00000000-0000-0000-0000-0000000000e9", "sans@exemple.fr", "client_invest");
const DA = "22222222-2222-2222-2222-2222222222f1", DB = "22222222-2222-2222-2222-2222222222f3";
let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(`
    alter table public.invest_clients add column if not exists telephone text;
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text,
      balle text, balle_utilisateur_id uuid, balle_tiers_libelle text);
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid not null, dossier_id uuid, step_key text not null, step_label text not null,
      step_index int not null default 0, sort_order int not null default 0, action_title text not null, responsable text, status text not null default 'a_faire', due_date date,
      completed_at timestamptz, commentaire text, created_by text, responsable_email text, responsable_id uuid, etape text,
      due_reminder_enabled boolean not null default true, linked_entity_type text, linked_entity_id text, source_module text, source_context jsonb default '{}'::jsonb,
      constraint invest_mission_actions_unique unique (client_id, step_key, action_title));
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (true) with check (true)', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CSANS}','Sans','Compte');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');`);
  for (const f of M) await d.exec(lire(f));
  await d.exec(`
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, conseiller_id, date_ouverture) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','actif',true,(select id from public.utilisateurs where email = 'commercial@test.fr'), '2026-10-01'),
      ('${DB}','${CB}','INV-B','Dossier fictif B','actif',true,(select id from public.utilisateurs where email = 'commercial@test.fr'), '2026-10-01');
    insert into public.invest_dossier_etapes (dossier_id, etape, statut) values ('${DA}','recherche','en_cours'), ('${DB}','collecte','terminee');`);
  return d;
}
const refuse = (r, code) => { assert.ok(r.erreur, "accepté au lieu d'être refusé"); assert.equal(r.erreur.code, code, r.erreur.message); };
const ok = (r) => { assert.equal(r.erreur, null, r.erreur?.message); return r.rows; };
const envoyer = (jt, t, role = "authenticated") => sous(db, role, jt, `select public.portail_envoyer_message($1) as r`, [t]);
const repondre = (jt, client, t, role = "authenticated") => sous(db, role, jt, `select public.invest_envoyer_message_client($1, $2) as r`, [client, t]);
const VUE = `select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le, x.id), '[]'::jsonb) as v from (select id, envoye_le, auteur, auteur_nom, texte, lu_client_le from public.portail_messages order by envoye_le desc, id desc limit 200) x`;
const vu = async (jt) => ok(await sous(db, "authenticated", jt, VUE))[0].v;
const apercu = async (client) => ok(await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [client]))[0].v;
const compter = async (sql) => (await db.query(`select count(*)::int as n from ${sql}`)).rows[0].n;
const empreinte = async () => (await db.query(`select
  (select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(e)::text, '|' order by id), '')) from public.invest_dossier_etapes e) as etapes,
  (select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(c)::text, '|' order by id), '')) from public.invest_clients c) as clients,
  (select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(c)::text, '|' order by client_id), '')) from public.invest_portail_comptes c) as comptes`)).rows[0];
let avant, apercuAvant;

test("6. banc : migration appliquée par-dessus les migrations portail (jusqu'à la tâche 10)", async () => {
  db = await base();
  avant = await empreinte();
  apercuAvant = await apercu(ID.cA);
  await db.exec(SQL);
  assert.equal(await compter(`public.invest_portail_messages`), 0);
});
test("7. banc : chaque client n'écrit et ne lit que SON fil ; écrire chez l'autre est impossible", async () => {
  ok(await envoyer(J.client, "Bonjour, message fictif de A"));
  ok(await envoyer(JB, "  Bonjour, message fictif de B\r\n  "));
  const a = await vu(J.client), b = await vu(JB);
  assert.deepEqual(a.map((m) => m.texte), ["Bonjour, message fictif de A"]);
  assert.deepEqual(b.map((m) => m.texte), ["Bonjour, message fictif de B"], "texte nettoyé par la base comme par l'écran");
  assert.equal(nettoyerMessage("  Bonjour, message fictif de B\r\n  "), "Bonjour, message fictif de B");
  assert.deepEqual((await db.query(`select client_id from public.invest_portail_messages where texte like '%de A'`)).rows, [{ client_id: ID.cA }]);
  refuse(await sous(db, "authenticated", J.client, `insert into public.invest_portail_messages (client_id, auteur, texte) values ($1, 'client', 'intrus')`, [CB]), "42501");
  refuse(await repondre(J.client, CB, "intrus"), "42501");
  assert.equal(ok(await sous(db, "authenticated", J.client, `select count(*)::int as n from public.invest_portail_messages`))[0].n, 0, "table réservée aux collaborateurs");
});
const CAS_TEXTE = [
  ["", false], ["   \n  ", false], ["a".repeat(MESSAGE_MAX), true], ["a".repeat(MESSAGE_MAX + 1), false], ["😀".repeat(MESSAGE_MAX), true],
  ["<script>alert(1)</script>", false], ["moins de 3 > 2", false], ["test\u0007cloche", false], ["te​st", false], ["test ‮fdp.exe", false], ["a\tb", false],
  ["écrivez-moi à x@exemple.fr", false], ["voir https://exemple.fr/page", false], ["voir www.exemple.fr", false], ["voir exemple.com", false],
  ["Rappelez-moi au 06 00 00 00 00 svp", true], ["Ligne 1\nLigne 2", true], ["Prix : 200 000 €, rendement 6,5 %", true], ["M. Dupont, 3 rue de la Paix.", true],
];
test("8. banc : vide, trop long, balise, contrôle, invisible, e-mail, lien refusés ; téléphone accepté ; MÊME verdict et même phrase en JavaScript et en base", async () => {
  for (const [t, attendu] of CAS_TEXTE) {
    const base = (await db.query(`select public.invest_message_texte_probleme($1) as p`, [nettoyerMessage(t)])).rows[0].p;
    assert.equal(base === null, attendu, `base : « ${t.slice(0, 30)} »`);
    assert.equal(problemeMessage(t), base, `JavaScript = base : « ${t.slice(0, 30)} »`);
    assert.equal(controlerMessage(t).ok, attendu);
  }
  assert.equal(longueurMessage("😀😀"), 2, "un émoji compte pour un caractère, comme char_length");
  for (const t of ["", "  ", "a".repeat(MESSAGE_MAX + 1), "<b>x</b>", "x\u0007", "a​b", "x@y.fr", "https://x.fr"]) refuse(await envoyer(J.client, t), "22023");
  refuse(await envoyer(J.client, null), "22023");
  ok(await envoyer(J.client, "Rappelez-moi au 06 00 00 00 00 svp"));
  for (const t of ["", "voir www.exemple.fr"]) refuse(await repondre(J.admin, ID.cA, t), "22023");
});
test("9. banc : même texte renvoyé aussitôt (double clic, deux onglets) = un seul message ; 30 messages par heure, le 31e refusé", async () => {
  const n = await compter(`public.invest_portail_messages where client_id = '${ID.cA}'`);
  const r = ok(await envoyer(J.client, "Rappelez-moi au 06 00 00 00 00 svp"))[0].r;
  assert.equal(r.doublon, true);
  assert.equal(await compter(`public.invest_portail_messages where client_id = '${ID.cA}'`), n, "aucun doublon enregistré");
  for (let i = 2; i <= 30; i++) ok(await envoyer(JB, `Message fictif numéro ${i}`));
  assert.equal(await compter(`public.invest_portail_messages where client_id = '${CB}' and auteur = 'client'`), 30);
  refuse(await envoyer(JB, "Message de trop"), "54000");
  const e = (await envoyer(JB, "Message de trop")).erreur;
  assert.match(messageErreurEnvoi(e), /beaucoup de messages en peu de temps/, "phrase de la base montrée au client");
});
test("10. banc : réponse du bureau (admin, commercial) ; le client la voit signée du nom de l'auteur (utilisateurs.nom), jamais son identifiant ni son e-mail ; répondre vaut lecture", async () => {
  ok(await repondre(J.admin, ID.cA, "Réponse fictive du bureau"));
  ok(await repondre(J.commercial, CB, "Réponse fictive du commercial"));
  const a = await vu(J.client);
  const rep = a.filter((m) => m.auteur === "profero");
  assert.deepEqual(rep.map((m) => [m.auteur_nom, m.texte]), [["Admin", "Réponse fictive du bureau"]]);
  assert.deepEqual(Object.keys(rep[0]).sort(), [...COLONNES_MESSAGES].sort());
  const admin = (await db.query(`select id from public.utilisateurs where email = 'admin@test.fr'`)).rows[0].id;
  assert.ok(!JSON.stringify(a).includes(admin) && !JSON.stringify(a).includes("@"), "ni identifiant ni e-mail du collaborateur");
  assert.ok(!(await vu(JB)).some((m) => m.texte === "Réponse fictive du bureau"), "B ne voit pas la réponse faite à A");
  assert.equal(await compter(`public.invest_portail_messages where client_id = '${ID.cA}' and auteur = 'client' and lu_bureau_le is null`), 0, "messages de A lus par le bureau");
  assert.deepEqual(filMessages(sectionMessages({ data: a, error: null })).messages.filter((m) => !m.deClient).map((m) => [m.auteur, m.nouveau]), [["Admin", true]]);
});
test("11. banc : refus — collaborateur sans CRM, visiteur, compte sans portail, client, client sans accès actif ; écriture directe ; message figé", async () => {
  refuse(await repondre(J.ouvrier, ID.cA, "Bonjour"), "42501");
  refuse(await repondre({ role: "anon" }, ID.cA, "Bonjour", "anon"), "42501");
  refuse(await repondre(J.commercialFalsifie, ID.cA, "Bonjour"), "42501");
  refuse(await repondre(J.admin, CSANS, "Bonjour"), "23514");
  refuse(await envoyer({ role: "anon" }, "Bonjour", "anon"), "42501");
  refuse(await envoyer(JSANS, "Bonjour"), "42501");
  refuse(await envoyer(J.libre, "Bonjour"), "42501");
  refuse(await envoyer(J.admin, "Bonjour"), "42501");
  refuse(await sous(db, "authenticated", JSANS, `select public.portail_marquer_messages_lus()`), "42501");
  refuse(await sous(db, "authenticated", J.ouvrier, `select public.invest_marquer_messages_client_lus($1)`, [ID.cA]), "42501");
  assert.equal(ok(await sous(db, "authenticated", JSANS, `select count(*)::int as n from public.portail_messages`))[0].n, 0);
  assert.equal(ok(await sous(db, "authenticated", J.ouvrier, `select count(*)::int as n from public.invest_portail_messages`))[0].n, 0, "collaborateur sans CRM : rien");
  assert.ok(ok(await sous(db, "authenticated", J.commercial, `select count(*)::int as n from public.invest_portail_messages`))[0].n > 0, "collaborateur CRM : lecture");
  refuse(await sous(db, "anon", { role: "anon" }, `select count(*) from public.portail_messages`), "42501");
  refuse(await sous(db, "anon", { role: "anon" }, `select count(*) from public.invest_portail_messages`), "42501");
  for (const sql of [`insert into public.invest_portail_messages (client_id, auteur, texte) values ('${ID.cA}', 'profero', 'direct')`,
    `update public.invest_portail_messages set lu_bureau_le = now()`, `delete from public.invest_portail_messages`]) {
    refuse(await sous(db, "authenticated", J.admin, sql), "42501");
    refuse(await sous(db, "authenticated", J.client, sql), "42501");
  }
  await assert.rejects(db.query(`update public.invest_portail_messages set texte = 'modifié' where texte = 'Bonjour, message fictif de A'`), /ne se modifie pas/);
});
test("12. banc : l'aperçu admin montre le fil IDENTIQUE à l'écran du client, ne marque rien comme lu ; le reste de l'aperçu inchangé", async () => {
  const nonLus = await compter(`public.invest_portail_messages where auteur = 'profero' and lu_client_le is null`);
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const ap = await apercu(client);
    assert.deepEqual(ap.messages, await vu(jt), `client ${client} : aperçu = écran du client`);
    assert.equal(propsApercu({ data: ap, error: null }).espace.messages.etat, "ok");
  }
  assert.equal(await compter(`public.invest_portail_messages where auteur = 'profero' and lu_client_le is null`), nonLus, "l'aperçu ne marque rien");
  const { messages, ...reste } = await apercu(ID.cA);
  assert.ok(Array.isArray(messages));
  assert.deepEqual(reste, apercuAvant, "aperçu inchangé hors « messages »");
  refuse(await sous(db, "authenticated", J.commercial, `select public.portail_apercu_client($1)`, [ID.cA]), "42501");
});
test("13. banc : « marquer comme lu » côté client (son fil seulement) et côté bureau ; invest_dossier_etapes, clients et comptes intacts", async () => {
  assert.equal(ok(await sous(db, "authenticated", J.client, `select public.portail_marquer_messages_lus() as n`))[0].n, 1);
  assert.ok((await vu(J.client)).filter((m) => m.auteur === "profero").every((m) => m.lu_client_le), "lu par le client");
  assert.equal(await compter(`public.invest_portail_messages where client_id = '${CB}' and auteur = 'profero' and lu_client_le is null`), 1, "rien marqué chez B");
  ok(await envoyer(J.client, "Merci, autre question fictive"));
  assert.equal(ok(await sous(db, "authenticated", J.admin, `select public.invest_marquer_messages_client_lus($1) as n`, [ID.cA]))[0].n, 1);
  assert.deepEqual(await empreinte(), avant, "aucune écriture hors du fil");
});
test("14. retour arrière : messages sauvegardés (protégés), table, vue et fonctions retirées, aperçu de la tâche 10 (sans « messages »)", async () => {
  const n = await compter(`public.invest_portail_messages`);
  await db.exec(ROLLBACK);
  assert.equal(await compter(`public.invest_portail_messages_sauvegarde_20261210`), n, "tous les messages sauvegardés");
  assert.equal((await db.query(`select count(*)::int as n from pg_policies where tablename = 'invest_portail_messages_sauvegarde_20261210' and policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE'`)).rows[0].n, 1);
  assert.equal((await db.query(`select to_regclass('public.invest_portail_messages') as t, to_regclass('public.portail_messages') as v`)).rows[0].t, null);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname in ('portail_envoyer_message', 'portail_marquer_messages_lus', 'invest_envoyer_message_client', 'invest_marquer_messages_client_lus', 'invest_message_texte_probleme')`)).rows[0].n, 0);
  const ap = await apercu(ID.cA);
  assert.ok(!("messages" in ap));
  assert.deepEqual(ap, apercuAvant, "aperçu de la tâche 10");
  assert.equal(propsApercu({ data: ap, error: null }).espace.messages.etat, "indisponible", "aperçu : « la messagerie arrive très bientôt », jamais « aucun message »");
  const r = await sous(db, "authenticated", J.client, `select * from public.portail_messages`);
  assert.equal(sectionMessages({ data: null, error: { code: r.erreur?.code, message: r.erreur?.message } }).etat, "indisponible", "vue absente = base pas à jour");
  assert.deepEqual(await empreinte(), avant);
});

// ── 3. Module pur ───────────────────────────────────────────────────────────────────────────────
// Exemple issu des tests, données fictives.
const L = [
  { id: "m2", envoye_le: "2026-12-10T14:05:00+00:00", auteur: "profero", auteur_nom: "Camille Exemple", texte: "Réponse fictive", lu_client_le: null },
  { id: "m1", envoye_le: "2026-12-10T13:03:00+00:00", auteur: "client", auteur_nom: null, texte: "Question fictive", lu_client_le: null },
  { id: "m3", envoye_le: "2026-12-10T15:00:00+00:00", auteur: "profero", auteur_nom: null, texte: "Sans nom", lu_client_le: "2026-12-10T15:10:00+00:00" },
];
test("15. module pur : quatre états distincts (chargement, erreur, base pas à jour, aucun message) ; fil chronologique ; « Nouveau » ; nom ou « Votre conseiller Profero »", () => {
  assert.equal(filMessages(undefined).etat, "chargement");
  assert.equal(filMessages(sectionMessages({ data: null, error: { code: "XX000", message: "panne" } })).etat, "erreur");
  for (const e of [{ code: "42P01", message: 'relation "public.portail_messages" does not exist' }, { code: "PGRST205", message: "Could not find the table 'public.portail_messages' in the schema cache" }, { code: "PGRST202", message: "Could not find the function public.portail_envoyer_message" }])
    assert.equal(sectionMessages({ data: null, error: e }).etat, "indisponible", e.code);
  assert.equal(filMessages({ etat: "indisponible", lignes: [] }).texte, TM.indisponible);
  assert.equal(filMessages(sectionMessages({ data: [], error: null })).etat, "vide");
  const textes = new Set(["chargement", "erreur", "indisponible", "vide"].map((k) => TM[k]));
  assert.equal(textes.size, 4, "quatre phrases différentes");
  assert.ok(!TM.erreur.includes("Aucun") && TM.vide.includes("Aucun"), "une erreur n'est jamais « aucun message »");
  const f = filMessages(sectionMessages({ data: L, error: null }));
  assert.deepEqual(f.messages.map((m) => [m.id, m.auteur, m.deClient, m.nouveau]), [["m1", "Vous", true, false], ["m2", "Camille Exemple", false, true], ["m3", "Votre conseiller Profero", false, false]]);
  assert.equal(f.messages[0].date, "10/12/2026 à 14:03", "heure de Paris");
  assert.equal(dateHeureMessage("pas une date"), "");
  assert.equal(aMarquerLus(sectionMessages({ data: L, error: null })), true);
  assert.equal(aMarquerLus(sectionMessages({ data: [L[1], L[2]], error: null })), false);
  assert.equal(ENGAGEMENT, "Réponse sous 24 h ouvrées");
  assert.equal(TM.engagement, "Réponse sous 24 h ouvrées");
  // Tâche 4k (17/12/2026) : l'engagement passe de 72 h à 24 h ouvrées PARTOUT où il est affiché ou écrit au client.
  assert.equal(TM.envoye, "Message envoyé. Votre conseiller vous répond sous 24 h ouvrées.");
  assert.equal(TB.engagement, "Engagement affiché au client : réponse sous 24 h ouvrées.");
  for (const f of ["src/Portail/messagesVue.mjs", "src/Portail/MessagesEcran.jsx", "src/Portail/accueilVue.mjs", "src/Invest/crm/alerteMessages.mjs",
    "supabase/functions/portail-inviter-client/motAccueil.mjs", "supabase/functions/portail-inviter-client/invitation.mjs",
    "supabase/functions/_partage/portailRecapHebdo.mjs"]) {
    assert.ok(!/72 ?h(eures)? ouvr|3 jours ouvrés/.test(lire(f)), `${f} : plus aucun « 72 h ouvrées »`);
  }
});
test("16. module pur : phrases d'erreur d'envoi ; un seul envoi à la fois ; fil du bureau (à lire, lu par le client, nom du collaborateur)", async () => {
  assert.match(messageErreurEnvoi({ code: "42501" }), /reconnectez-vous/);
  assert.equal(messageErreurEnvoi({ code: "22023", message: "Le message est vide." }), "Le message est vide.");
  assert.equal(messageErreurEnvoi({ code: "PGRST202", message: "Could not find the function public.portail_envoyer_message" }), TM.indisponible);
  assert.match(messageErreurEnvoi({ message: "réseau" }), /n'a pas pu être envoyé/);
  assert.match(messageErreurEnvoi({ code: "42501" }, { bureau: true }), /vos droits/);
  assert.equal(baseNonAJour(null), false);
  let n = 0;
  const g = unSeulEnvoi();
  const lent = () => new Promise((r) => setTimeout(() => { n++; r(); }, 20));
  await Promise.all([g(lent), g(lent), g(lent)]);
  assert.equal(n, 1, "trois clics, un seul envoi");
  await g(lent);
  assert.equal(n, 2, "un nouvel envoi possible une fois le premier fini");
  assert.equal(filBureau(undefined).etat, "chargement");
  assert.equal(filBureau({ data: null, error: { message: "panne" } }).etat, "erreur");
  assert.equal(filBureau({ data: null, error: { code: "42P01", message: 'relation "public.invest_portail_messages" does not exist' } }).etat, "indisponible");
  assert.equal(filBureau({ data: [], error: null }).etat, "vide");
  const b = filBureau({ data: [
    { id: "a", auteur: "client", texte: "Q", envoye_le: "2026-12-10T10:00:00Z", lu_bureau_le: null },
    { id: "b", auteur: "profero", auteur_utilisateur_id: "u1", texte: "R", envoye_le: "2026-12-10T11:00:00Z", lu_client_le: "2026-12-10T12:00:00Z" },
    { id: "c", auteur: "client", texte: "Q2", envoye_le: "2026-12-10T13:00:00Z", lu_bureau_le: "2026-12-10T13:05:00Z" }], error: null }, [{ id: "u1", nom: "Camille Exemple" }]);
  assert.equal(b.aLire, 1);
  assert.deepEqual(b.messages.map((m) => [m.auteur, m.aLire, m.luParClient]), [["Client", true, false], ["Camille Exemple", false, true], ["Client", false, false]]);
  assert.deepEqual([...COLONNES_MESSAGES_BUREAU], ["id", "auteur", "auteur_utilisateur_id", "texte", "envoye_le", "lu_client_le", "lu_bureau_le"]);
  assert.deepEqual(Object.values(FONCTIONS_MESSAGES), ["portail_envoyer_message", "portail_marquer_messages_lus", "invest_envoyer_message_client", "invest_marquer_messages_client_lus"]);
});

// ── 4. Écrans (rendu réel, sans base) ───────────────────────────────────────────────────────────
const cache = join(racine, "node_modules", ".cache", "verif-portail-messages");
const decode = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const visible = (h) => decode(h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ")).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");
let Carte = null, Espace = null, Bureau = null;
const rendre = (C, props) => decode(require("react-dom/server").renderToStaticMarkup(require("react").createElement(C, props)));
test("17. écran client : construit sans le module supabase ; carte « Messages » juste après les propositions", async () => {
  const esbuild = require("esbuild");
  mkdirSync(cache, { recursive: true });
  const interdit = { name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit dans l'affichage : ${a.path}` }] })); } };
  for (const [entree, nom] of [["src/Portail/MessagesEcran.jsx", "carte"], ["src/Portail/PortailEcran.jsx", "espace"]]) {
    const sortie = join(cache, `${nom}-${Date.now()}.mjs`);
    await esbuild.build({ entryPoints: [join(racine, entree)], outfile: sortie, bundle: true, format: "esm", platform: "node",
      packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], plugins: [interdit] });
    const mod = await import(`file://${sortie.replace(/\\/g, "/")}`);
    if (nom === "carte") Carte = mod.default; else Espace = mod.EspaceClientEcran;
  }
  assert.equal(typeof Carte, "function");
  const sec = (l) => ({ etat: l.length ? "ok" : "vide", lignes: l });
  const espace = { client: { prenom: "Alice" }, dossiers: sec([]), etapes: sec([]), taches: sec([]), documents: sec([]), evenements: sec([]), conseiller: sec([]), recherche: sec([]), biens: sec([]), propositions: sec([]), memorandums: [], messages: sec(L) };
  const h = rendre(Espace, { espace, infos: { etat: "chargement" }, pieces: { etat: "chargement" }, aujourdhui: "2026-12-10", actions: { envoyerMessage: async () => ({ ok: true }) } });
  // Lancement 4b : propositions vides regroupées dans « Bientôt » ; les messages suivent la carte du conseiller.
  assert.match(h, /id="pc-conseiller"[\s\S]*?<\/section><section class="pc-carte" id="pc-messages"/, "après le conseiller, avant « Bientôt »");
  assert.ok(h.indexOf('id="pc-propositions"') > h.indexOf('id="pc-bientot"'), "propositions vides dans « Bientôt »");
  assert.ok(h.includes("Réponse sous 24 h ouvrées") && h.includes("Envoyer mon message"));
  const ls = rendre(Espace, { espace, infos: { etat: "chargement" }, pieces: { etat: "chargement" }, aujourdhui: "2026-12-10", lectureSeule: true, actions: { envoyerMessage: () => { throw new Error("appelée"); } } });
  const carte = (ls.match(/<section class="pc-carte" id="pc-messages"[\s\S]*?<\/section>/) || [])[0];
  assert.ok(carte && carte.includes("Question fictive") && carte.includes(TM.apercu), "aperçu : le fil, en lecture seule");
  assert.ok(!/<(textarea|button|form)\b/.test(carte), "aperçu : ni saisie, ni bouton");
});
test("18. écran client : engagement affiché dans tous les états ; chargement, erreur, base pas à jour, aucun message distincts ; zone de saisie seulement si le fil est lisible", () => {
  const cas = { chargement: undefined, erreur: { etat: "erreur", lignes: [] }, indisponible: { etat: "indisponible", lignes: [] }, vide: { etat: "vide", lignes: [] }, ok: { etat: "ok", lignes: L } };
  const r = {};
  for (const [k, section] of Object.entries(cas)) {
    r[k] = rendre(Carte, { section, onEnvoyer: async () => ({ ok: true }) });
    assert.ok(r[k].includes("Réponse sous 24 h ouvrées"), `${k} : engagement affiché`);
    assert.deepEqual(motsInterditsTrouves(visible(r[k])), [], `${k} : mot interdit`);
  }
  assert.match(r.erreur, /role="alert"[^>]*>Impossible d'afficher vos messages/);
  assert.ok(!r.erreur.includes(TM.vide) && !r.indisponible.includes(TM.vide) && !r.chargement.includes(TM.vide));
  assert.ok(r.indisponible.includes(TM.indisponible) && !/role="alert"/.test(r.indisponible), "base pas à jour : annoncé, sans alarme");
  assert.ok(r.vide.includes(TM.vide) && !/role="alert"/.test(r.vide));
  for (const k of ["chargement", "erreur", "indisponible"]) assert.ok(!/<textarea/.test(r[k]), `${k} : pas de saisie`);
  for (const k of ["vide", "ok"]) assert.ok(/<textarea[^>]*maxlength="2000"/i.test(r[k]) && r[k].includes(">Envoyer mon message<"), `${k} : saisie et envoi`);
  assert.ok(r.ok.includes("Camille Exemple") && r.ok.includes(">Nouveau<") && r.ok.includes("Vous"));
  assert.ok(r.ok.indexOf("Question fictive") < r.ok.indexOf("Réponse fictive"), "ordre chronologique");
  assert.ok(!/<textarea/.test(rendre(Carte, { section: cas.ok })), "sans action d'envoi : aucune saisie");
});
test("19. écran client : pendant l'envoi, bouton et champ désactivés (« Envoi en cours… ») ; erreur affichée ; message envoyé confirmé", () => {
  const occ = rendre(Carte, { section: { etat: "ok", lignes: L }, onEnvoyer: async () => ({ ok: true }), initial: { texte: "Bonjour", occupe: true } });
  assert.match(occ, /<textarea[^>]*disabled=""/);
  assert.match(occ, /<button type="submit" class="pc-btn pc-btn-or" disabled="">Envoi en cours…<\/button>/);
  const err = rendre(Carte, { section: { etat: "ok", lignes: L }, onEnvoyer: async () => ({ ok: true }), initial: { texte: "x@y.fr", erreur: "Pour votre sécurité, n'indiquez pas d'adresse e-mail dans le message." } });
  assert.match(err, /role="alert"[^>]*>Pour votre sécurité/);
  const env = rendre(Carte, { section: { etat: "ok", lignes: L }, onEnvoyer: async () => ({ ok: true }), initial: { envoye: true } });
  assert.match(env, /role="status"[^>]*>Message envoyé/);
  const code = sansCommentaires(lire("src/Portail/MessagesEcran.jsx"));
  assert.match(code, /return garde\.current\(async \(\) => \{/, "un seul envoi à la fois");
  assert.match(code, /disabled=\{occupe\}>\{occupe \? T\.envoi : T\.envoyer\}/);
  assert.ok(!/supabase|\.rpc\(|\.from\(/.test(code), "l'affichage n'appelle pas la base");
  assert.match(code, /import \{ C \} from "\.\/portailCharte";/);
  assert.ok(!/#[0-9a-fA-F]{6}\b/.test(code), "couleurs de la charte (aucun code recopié)");
  assert.ok(!/font-size:1[0-2]px|fontSize: 1[0-2]\b/.test(code), "aucun texte sous 13 px");
});
test("20. écran du bureau : états distincts ; messages à lire ; « lu par le client » ; réponse seulement si le fil est lisible", async () => {
  const esbuild = require("esbuild");
  const sortie = join(cache, `bureau-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/crm/MessagesClientEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", loader: { ".js": "jsx" }, packages: "external", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], logLevel: "silent",
    plugins: [{ name: "bouchons", setup(b) {
      b.onResolve({ filter: /\/supabase$/ }, () => ({ path: "supabase", namespace: "bouchon" }));
      b.onLoad({ filter: /.*/, namespace: "bouchon" }, () => ({ loader: "js", contents: `export const supabase = new Proxy({}, { get() { throw new Error("appel à la base pendant l'affichage"); } });` }));
    } }] });
  Bureau = (await import(`file://${sortie.replace(/\\/g, "/")}`)).default;
  const T = { card: "#fff", surface: "#fff", border: "#ddd", text: "#111", textMuted: "#555", textSub: "#555", input: "#fff" };
  const h = (fil, extra = {}) => rendre(Bureau, { T, fil, onRepondre: () => {}, onMarquerLus: () => {}, onSaisie: () => {}, ...extra });
  const pret = filBureau({ data: [{ id: "a", auteur: "client", texte: "Question fictive", envoye_le: "2026-12-10T10:00:00Z", lu_bureau_le: null },
    { id: "b", auteur: "profero", auteur_utilisateur_id: "u1", texte: "Réponse fictive", envoye_le: "2026-12-10T11:00:00Z", lu_client_le: "2026-12-10T12:00:00Z" }], error: null }, [{ id: "u1", nom: "Camille Exemple" }]);
  const p = h(pret);
  assert.ok(p.includes("1 message du client à lire") && p.includes(">Marquer comme lus<") && p.includes("Lu par le client") && p.includes("Camille Exemple"));
  assert.ok(p.includes("Engagement affiché au client : réponse sous 24 h ouvrées.") && p.includes(">Envoyer la réponse<"));
  const err = h(filBureau({ data: null, error: { message: "panne" } }), { onReessayer: () => {} });
  assert.match(err, /data-messages-bureau="erreur"[\s\S]*role="alert"/);
  assert.ok(err.includes(TB.erreur) && err.includes("Réessayer") && !/<textarea/.test(err), "erreur : pas de saisie, jamais « aucun message »");
  const ind = h(filBureau({ data: null, error: { code: "42P01", message: 'relation "public.invest_portail_messages" does not exist' } }));
  assert.ok(ind.includes(TB.indisponible) && !/<textarea/.test(ind));
  const vide = h(filBureau({ data: [], error: null }));
  assert.ok(vide.includes(TB.vide) && /<textarea/.test(vide));
  assert.ok(h(undefined).includes(TB.chargement));
  const occ = h(pret, { occupe: true, saisie: "Bonjour" });
  assert.match(occ, /<button type="submit"[^>]*disabled=""[^>]*>Envoi…<\/button>/);
});
test("21. branchements : le client lit la vue (6 colonnes) et écrit par 2 fonctions ; le bureau lit la table et écrit par 2 fonctions ; aucune écriture directe ; fiche client ; aperçu", () => {
  const portail = sansCommentaires(lire("src/Portail/PortailClient.jsx"));
  assert.match(portail, /lire\("portail_messages", "id,envoye_le,auteur,auteur_nom,texte,lu_client_le"\)\.order\("envoye_le", \{ ascending: false \}\)\.order\("id", \{ ascending: false \}\)\.limit\(200\)/);
  assert.equal(COLONNES_MESSAGES.join(","), "id,envoye_le,auteur,auteur_nom,texte,lu_client_le");
  assert.match(portail, /envoyerMessage: actionsMessages\.envoyerMessage/);
  assert.match(portail, /espace=\{espace \? \{ \.\.\.espace, messages \} : null\}/);
  const mes = sansCommentaires(lire("src/Portail/MesMessages.jsx"));
  assert.deepEqual([...mes.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]), ["portail_envoyer_message", "portail_marquer_messages_lus"]);
  assert.ok(!/\.from\(|\.insert\(|\.update\(|\.delete\(|client_id|service_role/.test(mes), "aucun accès direct, aucun identifiant de client envoyé");
  const bureau = sansCommentaires(lire("src/Invest/crm/MessagesClient.jsx"));
  assert.deepEqual([...bureau.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]), ["invest_portail_messages"]);
  // Tâche 13 : mêmes colonnes du fil (constante), plus la trace de l'alerte relue à part si elle manque.
  assert.match(bureau, /const COLONNES_FIL = "id,auteur,auteur_utilisateur_id,texte,envoye_le,lu_client_le,lu_bureau_le";/);
  assert.deepEqual([...bureau.matchAll(/appeler\("([a-z_]+)"/g)].map((m) => m[1]), ["invest_envoyer_message_client", "invest_marquer_messages_client_lus"]);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(bureau), "aucune écriture directe");
  assert.match(bureau, /garde\.current\(async \(\) => \{/, "un seul envoi à la fois");
  assert.ok(!/supabase/.test(sansCommentaires(lire("src/Invest/crm/MessagesClientEcran.jsx"))), "l'affichage du bureau n'appelle pas la base");
  const fiche = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  // Projet fiche-client-salesforce, tâche 7 : bloc de l'ancien onglet Suivi, désormais dans la relation client de l'onglet Dossier.
  assert.match(fiche, /onglet === "dossier" && \(\s*<div id="fiche-relation"[\s\S]*?<MessagesClient T=\{T\} clientId=\{clientId\} utilisateurs=\{donnees\.utilisateurs\} rev=\{rev\} \/>/);
  assert.match(sansCommentaires(lire("src/Portail/apercuVue.mjs")), /espace\.messages = !\("messages" in d\) \? \{ etat: "indisponible", lignes: \[\] \}/);
  assert.ok(!/<MessagesClient|<CarteMessages/.test(sansCommentaires(lire("src/Invest/crm/ApercuClient.jsx"))), "l'aperçu passe par l'écran du client, sans action");
});
test("22. access.js inchangé ; workflow ; journal juste au-dessus de la tâche 11b", () => {
  assert.ok(!/MessagesClient|portail_messages|messages_client/i.test(lire("src/access.js")), "aucune page ni droit ajouté dans access.js");
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-messages\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  const j = lire("src/Renovation/journalMaj.js");
  const i12 = j.indexOf("Profero Invest : fil de messages entre le client et Profero"), i11b = j.indexOf("Profero Invest : proposition restée sans réponse");
  assert.ok(i12 > 0 && i11b > i12, "entrée au-dessus de la tâche 11b");
  assert.equal((j.slice(i12, i11b).match(/titre:/g) || []).length, 1, "juste au-dessus : aucune autre entrée entre les deux");
});

await lancer();
