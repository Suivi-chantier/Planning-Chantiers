#!/usr/bin/env node
// Vérifie la tâche 13 du projet portail-client-invest : alerte au bureau à chaque message d'un client (bandeau de la
// fiche client + notification dans la cloche Invest).
//   - la migration 20261210230000 : 5 colonnes de trace, 1 contrainte, 1 index unique partiel, 2 fonctions de
//     déclencheur SANS SECURITY DEFINER (search_path vide), « message figé » = définition de la tâche 12 + la trace ;
//     aucune policy, aucun GRANT, aucune table ; jamais invest_dossier_etapes ; aucune suppression ; retour arrière
//     avec sauvegarde ;
//   - sur un VRAI PostgreSQL (PGlite) chargé des migrations portail, du responsable d'équipe (11a) et du fil (12) :
//     message du client → 1 notification au conseiller ; rafale → toujours 1 notification non lue (mise à jour) ;
//     autre client → sa propre notification ; conseiller inactif ou absent → responsable d'équipe ; ni l'un ni
//     l'autre → aucune notification, message enregistré, état gardé ; réponse du bureau ou « marquer lu » → plus rien
//     de non lu, notification lue ; message du bureau → aucune notification ; panne de la notification → message
//     enregistré quand même, trace « erreur » ; trace figée ; la cloche ne montre la notification qu'à son
//     destinataire ; la vue client ne montre rien de l'alerte ; invest_dossier_etapes intacte ;
//   - module pur des heures ouvrées (week-ends, jours fériés, heure d'été) et du bandeau (états distincts) ; écran ;
//     branchements (fiche client, cloche, workflow, journal) ;
//   - tâche 4k du projet lancement-portail-client (17/12/2026, décision de Matthieu) : engagement ramené de 72 h à
//     24 h ouvrées. Migration 20261217233000 : même fonction invest_portail_messages_alerte, corps identique à celui de
//     la tâche 13 au texte près ; seuil « proche » ramené à 4 h ouvrées.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-alerte-messages.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  ENGAGEMENT_HEURES_OUVREES, SEUIL_PROCHE_HEURES, COLONNES_ALERTE, TEXTES_ALERTE as TA,
  heuresOuvreesEntre, echeanceHeuresOuvrees, estJourOuvre, debutJourParis, jourParis, dateHeureParis, dureeLisible,
  alerteMessages, colonnesAlerteAbsentes,
} from "../src/Invest/crm/alerteMessages.mjs";
import { baseNonAJour } from "../src/Portail/messagesVue.mjs";
import { ligneEstPourMoi, CATEGORIES } from "../src/Invest/notificationsAuto.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261210230000_portail_client_invest_alerte_messages.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_alerte_messages_rollback.sql";
const MESSAGES = "supabase/migrations/20261210220000_portail_client_invest_messages.sql";
const RESPONSABLE = "supabase/migrations/20261210200000_invest_responsable_equipe.sql";
const REPONSE = "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql";
const SQL = lire(MIGRATION);
const MIGRATION_24H = "supabase/migrations/20261217233000_portail_messages_engagement_24h_ouvrees.sql";
const SQL_24H = lire(MIGRATION_24H);
const CODE = SQL.replace(/--.*$/gm, "");
const INSTRUCTIONS = CODE.replace(/comment on [\s\S]*?';\n/g, "");
const ROLLBACK = lire(ROLLBACK_F);
const CODE_RB = ROLLBACK.replace(/--.*$/gm, "");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const blancs = (t) => String(t || "").replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
const fonction = (code, nom) => (code.match(new RegExp(`create (?:or replace )?function public\\.${nom}\\([\\s\\S]*?\\$\\$;`)) || [])[0] || "";
const ALERTE = fonction(CODE, "invest_portail_messages_alerte");
const LUE = fonction(CODE, "invest_portail_messages_alerte_lue");
const FIGE = fonction(CODE, "invest_portail_messages_fige");
const FIGE_T12 = fonction(lire(MESSAGES).replace(/--.*$/gm, ""), "invest_portail_messages_fige");

// ── 1. Migration (lecture du SQL) ───────────────────────────────────────────────────────────────
test("1. migration : objets attendus, aucune suppression, aucune policy ni GRANT ni table, jamais invest_dossier_etapes", () => {
  const creations = [...INSTRUCTIONS.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["function public.invest_portail_messages_fige", "index invest_action_notifications_portail_message_non_lue",
    "function public.invest_portail_messages_alerte", "trigger invest_portail_messages_alerte",
    "function public.invest_portail_messages_alerte_lue", "trigger invest_portail_messages_alerte_lue"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(INSTRUCTIONS), "aucune suppression ni renommage");
  assert.ok(!/\bcreate\s+(table|policy|view)\b/i.test(INSTRUCTIONS), "aucune table, policy ni vue");
  assert.ok(!/\bgrant\b/i.test(INSTRUCTIONS), "aucun GRANT");
  assert.ok(!/security\s+definer/i.test(INSTRUCTIONS), "aucune fonction SECURITY DEFINER");
  assert.deepEqual([...new Set([...INSTRUCTIONS.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]))], ["public.invest_portail_messages"]);
  assert.ok(!/invest_dossier_etapes/.test(INSTRUCTIONS), "jamais invest_dossier_etapes");
  assert.ok(!/net\.http|vault|secret|resend|send-email/i.test(INSTRUCTIONS), "aucun appel HTTP, aucun e-mail");
  for (const f of [ALERTE, LUE, FIGE]) {
    assert.match(f, /language plpgsql\s+set search_path = ''\s+as \$\$/, "search_path vide");
    assert.ok(!/\bexecute\s/i.test(f), "aucun SQL dynamique");
  }
  assert.deepEqual([...new Set([...ALERTE.matchAll(/(insert into|update) public\.(\w+)/g)].map((m) => `${m[1]} ${m[2]}`))],
    ["update invest_action_notifications", "insert into invest_action_notifications"], "le déclencheur n'écrit que dans la cloche");
  assert.deepEqual([...new Set([...LUE.matchAll(/(insert into|update) public\.(\w+)/g)].map((m) => `${m[1]} ${m[2]}`))], ["update invest_action_notifications"]);
});
test("2. colonnes de trace, contrainte, index « une notification non lue par client et destinataire », déclencheurs", () => {
  for (const c of COLONNES_ALERTE) assert.match(CODE, new RegExp(`add column ${c}\\s+(text|uuid),`));
  assert.ok(!/references/i.test(CODE.slice(CODE.indexOf("alter table public.invest_portail_messages"), CODE.indexOf("add constraint"))), "trace sans clé étrangère (figée)");
  assert.match(CODE, /alerte_statut in \('notifie', 'regroupe', 'aucun_destinataire', 'erreur'\)/);
  assert.match(CODE, /auteur = 'client' or \(alerte_statut is null and alerte_destinataire_id is null/);
  assert.match(blancs(CODE), /create unique index invest_action_notifications_portail_message_non_lue on public\.invest_action_notifications \(destinataire_id, linked_entity_id\) where source_module = 'portail_message' and status = 'unread' and read_at is null;/);
  assert.match(blancs(CODE), /create trigger invest_portail_messages_alerte before insert on public\.invest_portail_messages for each row execute function public\.invest_portail_messages_alerte\(\);/);
  assert.match(blancs(CODE), /create trigger invest_portail_messages_alerte_lue after update of lu_bureau_le on public\.invest_portail_messages for each row execute function public\.invest_portail_messages_alerte_lue\(\);/);
  assert.match(ALERTE, /exception when others then/, "une erreur de notification n'empêche pas le message");
  assert.match(ALERTE, /raise warning/, "trace au journal de la base");
  assert.match(LUE, /exception when others then[\s\S]*raise warning/);
  assert.match(ALERTE, /'portail_message\|' \|\| new\.id::text/, "clé d'état propre au premier message");
  assert.match(ALERTE, /categorie, cle_etat\)/);
  assert.match(ALERTE, /'message', 'portail_message\|'/, "catégorie « message » de la cloche");
});
test("3. « message figé » = définition de la tâche 12 + la trace d'alerte ; même règle de conseiller que la tâche 11b", () => {
  assert.ok(FIGE_T12, "définition de la tâche 12 trouvée");
  const ajout = `     or (new.alerte_statut, new.alerte_destinataire_id, new.alerte_destinataire_role, new.alerte_notification_id, new.alerte_erreur)
        is distinct from (old.alerte_statut, old.alerte_destinataire_id, old.alerte_destinataire_role, old.alerte_notification_id, old.alerte_erreur) then`;
  assert.equal(FIGE.replace("create or replace function", "create function"),
    FIGE_T12.replace("     or (old.lu_bureau_le is not null and new.lu_bureau_le is distinct from old.lu_bureau_le) then",
      `     or (old.lu_bureau_le is not null and new.lu_bureau_le is distinct from old.lu_bureau_le)\n${ajout}`));
  const regle = `join public.utilisateurs u on u.id = d.conseiller_id and u.actif is true
     where d.client_id = new.client_id
     order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc`;
  assert.ok(ALERTE.includes(regle), "conseiller : même règle que la carte et la tâche 11b");
  assert.ok(lire("supabase/migrations/20261210210000_portail_client_invest_sans_reponse.sql").includes("join public.utilisateurs u on u.id = d.conseiller_id and u.actif is true"));
  assert.match(ALERTE, /where r\.id and coalesce\(u\.actif, false\) = true and u\.branches::text ilike '%invest%'/, "responsable : même règle que la tâche 11b");
});
test("4. retour arrière : sauvegarde datée d'abord (protégée), puis déclencheurs, index, « message figé » de la tâche 12, colonnes", () => {
  const ordre = ["create table if not exists public.invest_portail_messages_alerte_sauvegarde_20261210", "drop trigger if exists invest_portail_messages_alerte on",
    "drop function if exists public.invest_portail_messages_alerte()", "drop index if exists public.invest_action_notifications_portail_message_non_lue",
    "create or replace function public.invest_portail_messages_fige()", "drop column if exists alerte_statut"].map((x) => CODE_RB.indexOf(x));
  assert.ok(ordre.every((i) => i >= 0), `instructions : ${ordre}`);
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "sauvegarde d'abord");
  assert.match(CODE_RB, /create policy profero_collaborateurs_seulement on public\.%I as restrictive/);
  assert.equal(fonction(CODE_RB, "invest_portail_messages_fige").replace("create or replace function", "create function"), FIGE_T12, "définition de la tâche 12 à l'identique");
  assert.ok(!/delete from|truncate/i.test(CODE_RB), "les notifications de la cloche sont gardées");
  assert.match(CODE_RB, /^begin;[\s\S]*commit;\s*$/m);
});

test("4b. migration 24 h ouvrées (tâche 4k) : UNIQUEMENT la même fonction, corps identique à la tâche 13 hormis « 72 h » → « 24 h »", () => {
  const code = SQL_24H.replace(/--.*$/gm, "");
  const creations = [...code.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[1] ? "or replace " : ""}${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["or replace function public.invest_portail_messages_alerte"], "une seule instruction : la même fonction");
  const ALERTE_24H = fonction(code, "invest_portail_messages_alerte");
  assert.equal(code.trim(), ALERTE_24H.trim(), "rien d'autre que la fonction (ni GRANT, ni REVOKE, ni ALTER, ni commentaire, ni donnée)");
  assert.ok(!/security\s+definer|\bgrant\b|\brevoke\b|\balter\b|owner|policy|invest_dossier_etapes/i.test(code), "ni SECURITY DEFINER, ni droits, ni propriétaire, jamais invest_dossier_etapes");
  // Le corps en base ne garde pas les commentaires de la tâche 13 : on compare sans commentaires ni lignes vides.
  const net = (f) => f.replace("create or replace function", "create function").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim()).join("\n");
  const attendu = net(ALERTE).replace("réponse sous 72 h ouvrées", "réponse sous 24 h ouvrées");
  assert.notEqual(attendu, net(ALERTE), "le texte des 72 h a bien été trouvé dans la tâche 13");
  assert.equal(net(ALERTE_24H), attendu, "corps identique à la tâche 13, au texte près");
  assert.ok(ALERTE_24H.includes("Engagement affiché au client : réponse sous 24 h ouvrées. Ouvrez la fiche client pour lire et répondre."));
  assert.ok(!/72/.test(ALERTE_24H), "plus aucune trace de 72 h dans la notification");
  assert.ok(MIGRATION_24H > MIGRATION, "appliquée après la tâche 13");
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
const CZ = "11111111-1111-1111-1111-1111111111c9", UZ = "00000000-0000-0000-0000-0000000000c9";
const CI = "11111111-1111-1111-1111-1111111111d9";
const JB = jeton(UB, "b@exemple.fr", "client_invest"), JZ = jeton(UZ, "z@exemple.fr", "client_invest");
const U = { cons: "00000000-0000-0000-0000-0000000000d1", cons2: "00000000-0000-0000-0000-0000000000d2", resp: "00000000-0000-0000-0000-0000000000d3",
  inactif: "00000000-0000-0000-0000-0000000000d4" };
const JCONS = jeton(U.cons, "cons.a@test.fr");
const DA = "22222222-2222-2222-2222-2222222222f1", DB = "22222222-2222-2222-2222-2222222222f3", DI = "22222222-2222-2222-2222-2222222222f9";
const DEPENDANCES = `
create or replace function public.invest_role_courant() returns text language sql stable security definer set search_path to 'public' as $$
  select u.role from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%' limit 1; $$;
create or replace function public.invest_est_membre() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'); $$;
grant execute on function public.invest_role_courant() to authenticated; grant execute on function public.invest_est_membre() to authenticated;
-- Cloche Invest : colonnes, index et policies de la production (description fidèle, 10/12/2026).
create table public.invest_action_notifications (id uuid primary key default gen_random_uuid(), action_id text, recipient text, title text, message text,
  linked_entity_type text, linked_entity_id text, source_module text default 'dashboard_v7', priority text default 'normal', status text default 'unread',
  created_by text, created_at timestamptz not null default now(), read_at timestamptz, resolved_at timestamptz, destinataire_id text, categorie text, cle_etat text);
create unique index invest_action_notifications_etat_uniq on public.invest_action_notifications (destinataire_id, cle_etat) where cle_etat is not null;
alter table public.invest_action_notifications enable row level security;
grant all on public.invest_action_notifications to authenticated, service_role;
create policy invest_action_notifications_membres on public.invest_action_notifications for all to authenticated
  using ((select public.invest_peut_voir('crm')) or (select public.invest_peut_voir('dashboard'))) with check ((select public.invest_peut_voir('crm')) or (select public.invest_peut_voir('dashboard')));
create policy profero_collaborateurs_seulement on public.invest_action_notifications as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
`;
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
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr'), ('${UZ}','z@exemple.fr'), ('${U.cons}','cons.a@test.fr'), ('${U.cons2}','cons2@test.fr'), ('${U.resp}','resp@test.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CZ}','Zoé','Client Z'), ('${CI}','Inès','Client I');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}'), ('${CZ}','${UZ}');`);
  for (const f of M) await d.exec(lire(f));
  await d.exec(DEPENDANCES);
  await d.exec(lire(RESPONSABLE));
  await d.exec(lire(MESSAGES));
  await d.exec(`
    update public.utilisateurs set branches = '["renovation","invest"]'::jsonb where email in ('admin@test.fr','commercial@test.fr');
    insert into public.utilisateurs (id, email, nom, role, actif, branches) values
      ('${U.cons}','cons.a@test.fr','Camille Conseil','commercial',true,'["invest"]'),
      ('${U.cons2}','cons2@test.fr','Dominique Relais','commercial',true,'["invest"]'),
      ('${U.resp}','resp@test.fr','Rémi Responsable','commercial',true,'["invest"]'),
      ('${U.inactif}','parti@test.fr','Xavier Parti','commercial',false,'["invest"]');
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, conseiller_id, date_ouverture) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','actif',true,'${U.cons}','2026-10-01'),
      ('${DB}','${CB}','INV-B','Dossier fictif B','actif',true,'${U.cons2}','2026-10-01'),
      ('${DI}','${CI}','INV-I','Dossier fictif I','actif',false,'${U.inactif}','2026-10-01');
    update public.invest_dossiers set statut = 'clos', date_ouverture = '2026-01-01' where id = '${ID.d2}';
    insert into public.invest_dossier_etapes (dossier_id, etape, statut) values ('${DA}','recherche','en_cours'), ('${DB}','collecte','terminee');`);
  return d;
}
const refuse = (r, code) => { assert.ok(r.erreur, "accepté au lieu d'être refusé"); assert.equal(r.erreur.code, code, r.erreur.message); };
const ok = (r) => { assert.equal(r.erreur, null, r.erreur?.message); return r.rows; };
const envoyer = async (jt, t) => ok(await sous(db, "authenticated", jt, `select public.portail_envoyer_message($1) as r`, [t]))[0].r;
const message = async (id) => (await db.query(`select * from public.invest_portail_messages where id = $1`, [id])).rows[0];
const notifs = async (client) => (await db.query(`select * from public.invest_action_notifications where source_module = 'portail_message' and linked_entity_id = $1 order by created_at, id`, [client])).rows;
const nonLues = async (client) => (await notifs(client)).filter((n) => n.status === "unread" && !n.read_at);
const compter = async (sql) => (await db.query(`select count(*)::int as n from ${sql}`)).rows[0].n;
const empreinteEtapes = async () => (await db.query(`select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(e)::text, '|' order by id), '')) as e from public.invest_dossier_etapes e`)).rows[0].e;
let etapesAvant;

test("5. banc : migration appliquée par-dessus le fil de messages (tâche 12) et le responsable d'équipe (tâche 11a)", async () => {
  db = await base();
  etapesAvant = await empreinteEtapes();
  await db.exec(SQL);
  await db.exec(SQL_24H);
  const p = (await db.query(`select proname, prosecdef, proconfig from pg_proc where proname in ('invest_portail_messages_alerte', 'invest_portail_messages_alerte_lue') order by proname`)).rows;
  assert.deepEqual(p.map((x) => [x.proname, x.prosecdef, x.proconfig]), [["invest_portail_messages_alerte", false, ["search_path=\"\""]], ["invest_portail_messages_alerte_lue", false, ["search_path=\"\""]]]);
});
test("6. banc : message du client → 1 notification au conseiller (cloche, catégorie « message », ouvre la fiche client) ; trace sur le message", async () => {
  const r = await envoyer(J.client, "Bonjour, question fictive 1");
  const m = await message(r.id);
  assert.deepEqual([m.alerte_statut, m.alerte_destinataire_id, m.alerte_destinataire_role, m.alerte_erreur], ["notifie", U.cons, "conseiller", null]);
  const n = await notifs(ID.cA);
  assert.equal(n.length, 1);
  assert.deepEqual([n[0].id, n[0].destinataire_id, n[0].recipient, n[0].categorie, n[0].linked_entity_type, n[0].status, n[0].source_module, n[0].cle_etat],
    [m.alerte_notification_id, U.cons, "Camille Conseil", "message", "client", "unread", "portail_message", `portail_message|${m.id}`]);
  assert.match(n[0].title, /^Message du client — Alice Client A$/);
  assert.match(n[0].message, /^Nouveau message dans l'espace client, reçu le \d{2}\/\d{2}\/\d{4} à \d{2}:\d{2}\. Engagement affiché au client : réponse sous 24 h ouvrées\./);
  assert.ok(!n[0].message.includes("question fictive"), "le texte du message n'est pas recopié dans la cloche");
  assert.ok(CATEGORIES.some((c) => c.code === "message"), "catégorie connue de la cloche");
});
test("7. banc : rafale → toujours UNE notification non lue (mise à jour « N messages non lus ») ; l'index unique l'impose", async () => {
  for (let i = 2; i <= 5; i++) {
    const m = await message((await envoyer(J.client, `Question fictive ${i}`)).id);
    assert.equal(m.alerte_statut, "regroupe");
  }
  const n = await nonLues(ID.cA);
  assert.equal(n.length, 1);
  assert.match(n[0].message, /^5 messages non lus dans l'espace client, le plus ancien reçu le /);
  await assert.rejects(db.query(`insert into public.invest_action_notifications (destinataire_id, linked_entity_id, source_module, status) values ($1, $2, 'portail_message', 'unread')`, [U.cons, ID.cA]),
    /duplicate key|unique/i, "deux notifications non lues refusées par la base");
});
test("8. banc : un autre client → sa propre notification, à SON conseiller ; la cloche ne la montre qu'à son destinataire (règle existante : ligneEstPourMoi)", async () => {
  const m = await message((await envoyer(JB, "Question fictive de B")).id);
  assert.deepEqual([m.alerte_statut, m.alerte_destinataire_id], ["notifie", U.cons2]);
  const nA = (await nonLues(ID.cA))[0], nB = (await nonLues(CB))[0];
  assert.ok(ligneEstPourMoi(nA, { id: U.cons }) && !ligneEstPourMoi(nA, { id: U.cons2 }), "la notification de A n'apparaît que chez son conseiller");
  assert.ok(ligneEstPourMoi(nB, { id: U.cons2 }) && !ligneEstPourMoi(nB, { id: U.cons }), "et inversement");
});
test("9. banc : le client ne voit rien de l'alerte (vue à 6 colonnes inchangée) ; écriture directe toujours refusée", async () => {
  const v = ok(await sous(db, "authenticated", J.client, `select * from public.portail_messages`));
  assert.ok(v.length > 0);
  assert.deepEqual(Object.keys(v[0]).sort(), ["auteur", "auteur_nom", "envoye_le", "id", "lu_client_le", "texte"]);
  refuse(await sous(db, "authenticated", JCONS, `update public.invest_portail_messages set alerte_statut = 'erreur' where client_id = $1`, [ID.cA]), "42501");
  assert.equal(ok(await sous(db, "authenticated", J.client, `select count(*)::int as n from public.invest_action_notifications`))[0].n, 0, "la cloche est réservée aux collaborateurs");
});
test("10. banc : réponse du bureau → plus aucun message non lu, notification passée « lue » ; le message du bureau ne crée aucune notification", async () => {
  const avant = await compter(`public.invest_action_notifications`);
  const r = ok(await sous(db, "authenticated", JCONS, `select public.invest_envoyer_message_client($1, 'Réponse fictive') as r`, [ID.cA]))[0].r;
  assert.equal(await compter(`public.invest_action_notifications`), avant, "aucune notification pour un message du bureau");
  const m = await message(r.id);
  assert.deepEqual(COLONNES_ALERTE.map((c) => m[c]), [null, null, null, null, null]);
  assert.equal(await compter(`public.invest_portail_messages where client_id = '${ID.cA}' and auteur = 'client' and lu_bureau_le is null`), 0);
  const n = await notifs(ID.cA);
  assert.deepEqual(n.map((x) => [x.status, !!x.read_at, !!x.resolved_at]), [["read", true, true]]);
  const lecture = { data: (await db.query(`select * from public.invest_portail_messages where client_id = $1`, [ID.cA])).rows.map((x) => ({ ...x, envoye_le: x.envoye_le.toISOString(), lu_bureau_le: x.lu_bureau_le?.toISOString() || null })), error: null };
  assert.equal(alerteMessages({ lecture, maintenant: Date.now() }).etat, "aucun", "bandeau à 0");
});
test("11. banc : « Marquer comme lus » → notification lue ; un nouveau message ensuite → nouvelle notification", async () => {
  assert.equal(ok(await sous(db, "authenticated", J.commercial, `select public.invest_marquer_messages_client_lus($1) as n`, [CB]))[0].n, 1);
  assert.equal((await nonLues(CB)).length, 0);
  const m = await message((await envoyer(JB, "Nouvelle question fictive de B")).id);
  assert.equal(m.alerte_statut, "notifie");
  assert.equal((await notifs(CB)).length, 2);
  assert.equal((await nonLues(CB)).length, 1);
});
test("12. banc : client SANS conseiller, aucun responsable désigné → aucune notification, message enregistré, état « aucun_destinataire »", async () => {
  assert.equal(await compter(`public.invest_responsable_equipe`), 0);
  const avant = await compter(`public.invest_action_notifications`);
  const m = await message((await envoyer(JZ, "Question fictive de Z")).id);
  assert.ok(m, "message enregistré");
  assert.deepEqual([m.alerte_statut, m.alerte_destinataire_id, m.alerte_notification_id], ["aucun_destinataire", null, null]);
  assert.equal(await compter(`public.invest_action_notifications`), avant);
  // Conseiller du dossier désactivé : même chose (personne d'actif).
  const mi = (await db.query(`insert into public.invest_portail_messages (client_id, auteur, texte) values ($1, 'client', 'Question fictive de I') returning *`, [CI])).rows[0];
  assert.equal(mi.alerte_statut, "aucun_destinataire");
});
test("13. banc : responsable d'équipe désigné → le client sans conseiller (ou au conseiller inactif) le prévient", async () => {
  await db.query(`insert into public.invest_responsable_equipe (id, utilisateur_id, modifie_par_id) values (true, $1, $1)`, [U.resp]);
  const m = await message((await envoyer(JZ, "Deuxième question fictive de Z")).id);
  assert.deepEqual([m.alerte_statut, m.alerte_destinataire_id, m.alerte_destinataire_role], ["notifie", U.resp, "responsable"]);
  const n = (await nonLues(CZ))[0];
  assert.equal(n.destinataire_id, U.resp);
  assert.match(n.message, /^2 messages non lus[\s\S]*vous êtes prévenu en tant que responsable d'équipe\.$/);
  const mi = (await db.query(`insert into public.invest_portail_messages (client_id, auteur, texte) values ($1, 'client', 'Autre question fictive de I') returning *`, [CI])).rows[0];
  assert.deepEqual([mi.alerte_statut, mi.alerte_destinataire_role], ["notifie", "responsable"]);
  // Responsable plus actif : plus personne.
  await db.query(`update public.utilisateurs set actif = false where id = $1`, [U.resp]);
  const mz = await message((await envoyer(JZ, "Troisième question fictive de Z")).id);
  assert.equal(mz.alerte_statut, "aucun_destinataire");
  await db.query(`update public.utilisateurs set actif = true where id = $1`, [U.resp]);
});
test("14. banc : panne de la notification → le message est ENREGISTRÉ quand même, trace « erreur » lisible ; jamais silencieux", async () => {
  await db.exec(`alter table public.invest_action_notifications add constraint banc_panne check (source_module is distinct from 'portail_message') not valid`);
  const avant = await compter(`public.invest_action_notifications`);
  const r = ok(await sous(db, "authenticated", J.client, `select public.portail_envoyer_message('Question fictive pendant une panne') as r`))[0].r;
  const m = await message(r.id);
  assert.ok(m, "message enregistré");
  assert.equal(m.alerte_statut, "erreur");
  assert.match(m.alerte_erreur, /^23514 : /);
  assert.equal(await compter(`public.invest_action_notifications`), avant, "notification annulée seule");
  await db.exec(`alter table public.invest_action_notifications drop constraint banc_panne`);
  const lecture = { data: [{ id: m.id, auteur: "client", envoye_le: m.envoye_le.toISOString(), lu_bureau_le: null, alerte_statut: m.alerte_statut }], error: null };
  assert.ok(alerteMessages({ lecture, maintenant: Date.now() }).lignes.includes(TA.erreurNotif), "le bandeau le dit");
});
test("15. banc : trace d'alerte figée (comme le message) ; invest_dossier_etapes intacte", async () => {
  await assert.rejects(db.query(`update public.invest_portail_messages set alerte_statut = 'notifie', alerte_erreur = null where alerte_statut = 'erreur'`), /ne se modifie pas/);
  await assert.rejects(db.query(`update public.invest_portail_messages set alerte_destinataire_id = $1 where alerte_statut = 'notifie'`, [U.cons2]), /ne se modifie pas/);
  assert.equal(await empreinteEtapes(), etapesAvant);
});
test("16. banc : retour arrière → colonnes, déclencheurs, index retirés ; sauvegarde datée ; « message figé » de la tâche 12 ; envoi toujours possible", async () => {
  const traces = await compter(`public.invest_portail_messages where alerte_statut is not null`);
  await db.exec(ROLLBACK);
  assert.equal(await compter(`public.invest_portail_messages_alerte_sauvegarde_20261210`), traces);
  assert.equal(await compter(`information_schema.columns where table_name = 'invest_portail_messages' and column_name like 'alerte_%'`), 0);
  assert.equal(await compter(`pg_trigger where tgname like 'invest_portail_messages_alerte%'`), 0);
  assert.equal(await compter(`pg_indexes where indexname = 'invest_action_notifications_portail_message_non_lue'`), 0);
  assert.ok((await envoyer(J.client, "Question fictive après retour arrière")).id);
  await db.exec(SQL);
  await db.exec(SQL_24H);
  assert.equal(await compter(`pg_trigger where tgname like 'invest_portail_messages_alerte%'`), 2, "réapplicable après retour arrière");
  assert.equal((await db.query(`select prosecdef from pg_proc where proname = 'invest_portail_messages_alerte'`)).rows[0].prosecdef, false);
});

// ── 3. Module pur ───────────────────────────────────────────────────────────────────────────────
test("17. heures ouvrées : week-ends et jours fériés exclus, jours de Paris (heure d'été / d'hiver), 24 h = 1 jour ouvré plein", () => {
  assert.equal(ENGAGEMENT_HEURES_OUVREES, 24, "décision de Matthieu du 17/12/2026 (72 h auparavant)");
  assert.equal(SEUIL_PROCHE_HEURES, 4, "orange pendant les 4 dernières heures ouvrées");
  assert.ok(SEUIL_PROCHE_HEURES > 0 && SEUIL_PROCHE_HEURES < ENGAGEMENT_HEURES_OUVREES / 2, "le seuil « proche » reste une fin de délai, pas un orange dès la réception");
  assert.equal(heuresOuvreesEntre("2026-12-07T08:00:00Z", "2026-12-10T08:00:00Z"), 72, "lundi 9 h → jeudi 9 h");
  assert.equal(heuresOuvreesEntre("2026-12-11T09:00:00Z", "2026-12-14T09:00:00Z"), 24, "vendredi 10 h → lundi 10 h : le week-end ne compte pas");
  assert.equal(heuresOuvreesEntre("2026-12-12T09:00:00Z", "2026-12-13T20:00:00Z"), 0, "tout le week-end : 0");
  assert.equal(heuresOuvreesEntre("2026-12-10T08:00:00Z", "2026-12-10T08:00:00Z"), 0);
  assert.ok(Number.isNaN(heuresOuvreesEntre("pas une date", "2026-12-10T08:00:00Z")));
  // Échéance de l'engagement (24 h ouvrées, valeur par défaut) : 1 jour ouvré plein.
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-07T08:00:00Z")), "08/12/2026 à 09:00", "lundi 9 h → mardi 9 h");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-10T22:30:00Z")), "11/12/2026 à 23:30", "jeudi 23 h 30 → vendredi 23 h 30");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-11T09:00:00Z")), "14/12/2026 à 10:00", "vendredi 10 h → lundi 10 h : le week-end ne compte pas");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-12T09:00:00Z")), "15/12/2026 à 00:00", "samedi → compte à partir du lundi 0 h, le lundi entier");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-13T22:00:00Z")), "15/12/2026 à 00:00", "dimanche 23 h → idem");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-24T09:00:00Z")), "28/12/2026 à 10:00", "jeudi 24/12 10 h : Noël et le week-end ne comptent pas");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-31T09:00:00Z")), "04/01/2027 à 10:00", "31/12 : 1er janvier (vendredi) et le week-end ne comptent pas");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2027-03-26T09:00:00Z")), "30/03/2027 à 10:00", "vendredi avant Pâques 10 h → mardi 10 h (lundi de Pâques férié ; passage à l'heure d'été sans effet)");
  assert.equal(heuresOuvreesEntre("2026-12-24T09:00:00Z", echeanceHeuresOuvrees("2026-12-24T09:00:00Z")), 24, "l'échéance tombe exactement à 24 h ouvrées");
  // Le calcul garde la même règle pour une autre durée (contrôle de non-régression du moteur).
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-07T08:00:00Z", 72)), "10/12/2026 à 09:00");
  assert.equal(dateHeureParis(echeanceHeuresOuvrees("2026-12-23T09:00:00Z", 72)), "29/12/2026 à 10:00", "Noël ne compte pas");
  assert.ok(!estJourOuvre("2027-03-29") && !estJourOuvre("2026-05-14") && !estJourOuvre("2026-07-14") && !estJourOuvre("2026-12-26"), "lundi de Pâques, Ascension, 14 juillet, samedi");
  assert.ok(estJourOuvre("2026-12-10"));
  assert.equal(new Date(debutJourParis("2027-03-29")).toISOString(), "2027-03-28T22:00:00.000Z", "heure d'été");
  assert.equal(new Date(debutJourParis("2026-12-10")).toISOString(), "2026-12-09T23:00:00.000Z", "heure d'hiver");
  assert.equal(jourParis(Date.parse("2026-12-09T23:30:00Z")), "2026-12-10");
  assert.equal(heuresOuvreesEntre("2027-03-26T23:00:00Z", "2027-03-30T22:00:00Z"), 24, "week-end du passage à l'heure d'été et lundi de Pâques");
  assert.equal(dureeLisible(30000), "moins d'une minute"); assert.equal(dureeLisible(12 * 60000), "12 min");
  assert.equal(dureeLisible(5 * 3600000), "5 h"); assert.equal(dureeLisible(3 * 86400000), "3 jours");
});
const L = (lignes) => ({ data: lignes, error: null });
const MSG = (id, envoye_le, extra = {}) => ({ id, auteur: "client", envoye_le, lu_bureau_le: null, alerte_statut: "notifie", alerte_destinataire_id: "u1", alerte_destinataire_role: "conseiller", ...extra });
const UT = [{ id: "u1", nom: "Camille Exemple" }, { id: "u2", nom: "Rémi Exemple" }];
test("18. bandeau : chargement, erreur, base pas à jour, aucun non lu, non lus — états DISTINCTS ; jamais « aucun » sur une erreur", () => {
  const maintenant = "2026-12-10T10:00:00Z";
  const a = (lecture, extra = {}) => alerteMessages({ lecture, maintenant, utilisateurs: UT, baseNonAJour, ...extra });
  assert.deepEqual([a(undefined).etat, a(undefined).titre], ["chargement", TA.chargement]);
  const e = a({ data: null, error: { message: "panne" } });
  assert.deepEqual([e.etat, e.ton, e.titre], ["erreur", "erreur", TA.erreur]);
  const ind = a({ data: null, error: { code: "42P01", message: 'relation "public.invest_portail_messages" does not exist' } });
  assert.deepEqual([ind.etat, ind.titre], ["indisponible", TA.indisponible]);
  const vide = a(L([MSG("x", "2026-12-09T10:00:00Z", { lu_bureau_le: "2026-12-09T11:00:00Z" }), { id: "y", auteur: "profero", envoye_le: "2026-12-09T11:00:00Z" }]));
  assert.deepEqual([vide.etat, vide.titre, vide.nonLus], ["aucun", TA.aucun, 0]);
  const sansCol = a(L([MSG("x", "2026-12-10T09:00:00Z", { alerte_statut: undefined })]), { alerteIndisponible: true });
  assert.deepEqual([sansCol.etat, sansCol.ton], ["indisponible", "attention"], "base pas à jour : orange, distinct de « dans les temps »");
  assert.ok(sansCol.titre === "1 message non lu du client" && sansCol.lignes.includes(TA.alerteBaseAncienne), "base pas à jour : le nombre reste visible, l'alerte est dite absente");
  assert.equal(a(L([]), { alerteIndisponible: true }).etat, "indisponible");
  const etats = new Set([a(undefined), e, ind, vide, a(L([MSG("x", "2026-12-10T09:00:00Z")]))].map((x) => `${x.etat}|${x.titre}`));
  assert.equal(etats.size, 5, "cinq affichages différents");
  assert.ok(!e.titre.includes(TA.aucun) && !ind.titre.includes(TA.aucun));
});
test("19. bandeau : nombre, ancienneté du plus ancien, échéance 24 h ouvrées dans les temps / proche (moins de 4 h) / dépassée ; qui a été prévenu", () => {
  const a = (lignes, maintenant) => alerteMessages({ lecture: L(lignes), maintenant, utilisateurs: UT, baseNonAJour });
  const lignes = [MSG("b", "2026-12-08T08:00:00Z", { alerte_statut: "regroupe" }), MSG("a", "2026-12-07T08:00:00Z"), MSG("c", "2026-12-08T09:00:00Z", { alerte_statut: "regroupe" })];
  const t = a(lignes, "2026-12-07T13:00:00Z");
  assert.deepEqual([t.etat, t.ton, t.titre, t.nonLus], ["non_lus", "info", "3 messages non lus du client", 3]);
  assert.deepEqual(t.lignes, ["Le plus ancien attend depuis 5 h (reçu le 07/12/2026 à 09:00).",
    "Engagement « réponse sous 24 h ouvrées » : répondre avant le 08/12/2026 à 09:00.", "Notification envoyée à Camille Exemple (conseiller du client) dans la cloche."]);
  assert.equal(a(lignes, "2026-12-08T04:00:00Z").ton, "info", "il reste exactement 4 h : encore dans les temps");
  const p = a(lignes, "2026-12-08T04:00:01Z");
  assert.deepEqual([p.ton, p.lignes[1]], ["proche", "Échéance proche : moins de 4 h ouvrées pour répondre, avant le 08/12/2026 à 09:00 (engagement « réponse sous 24 h ouvrées »)."]);
  assert.equal(a(lignes, "2026-12-08T07:59:59Z").ton, "proche");
  assert.equal(a(lignes, "2026-12-08T08:00:00Z").ton, "depasse", "à l'échéance : dépassé");
  const d = a(lignes, "2026-12-08T08:00:01Z");
  assert.deepEqual([d.ton, d.lignes[0], d.lignes[1]], ["depasse", "Le plus ancien attend depuis 24 h (reçu le 07/12/2026 à 09:00).", "Engagement « réponse sous 24 h ouvrées » dépassé depuis le 08/12/2026 à 09:00."]);
  assert.equal(d.echeance, Date.parse("2026-12-08T08:00:00Z"));
  // Message du vendredi 18 h : le week-end ne compte pas, toujours dans les temps le lundi matin, orange le lundi après 14 h.
  const ven = [MSG("v", "2026-12-11T17:00:00Z")];
  assert.deepEqual([a(ven, "2026-12-14T08:00:00Z").ton, a(ven, "2026-12-14T08:00:00Z").echeance], ["info", Date.parse("2026-12-14T17:00:00Z")]);
  assert.equal(a(ven, "2026-12-14T13:30:00Z").ton, "proche");
  assert.equal(a(ven, "2026-12-14T17:00:01Z").ton, "depasse");
  const un = a([MSG("a", "2026-12-10T09:59:40Z")], "2026-12-10T10:00:00Z");
  assert.deepEqual([un.titre, un.lignes[0]], ["1 message non lu du client", "Le plus ancien attend depuis moins d'une minute (reçu le 10/12/2026 à 10:59)."]);
  // Qui : trace du dernier message non lu.
  const qui = (extra) => a([MSG("a", "2026-12-10T09:00:00Z", extra)], "2026-12-10T10:00:00Z");
  assert.equal(qui({ alerte_destinataire_id: "u2", alerte_destinataire_role: "responsable" }).lignes[2], "Notification envoyée à Rémi Exemple (responsable d'équipe, faute de conseiller actif) dans la cloche.");
  const personne = qui({ alerte_statut: "aucun_destinataire", alerte_destinataire_id: null });
  assert.deepEqual([personne.ton, personne.lignes[2]], ["attention", TA.personne]);
  assert.match(TA.personne, /aucun conseiller ni responsable à prévenir/);
  assert.deepEqual([qui({ alerte_statut: "erreur" }).ton, qui({ alerte_statut: "erreur" }).lignes[2]], ["attention", TA.erreurNotif]);
  assert.equal(qui({ alerte_statut: null }).lignes[2], TA.anterieur);
  assert.equal(qui({ alerte_destinataire_id: "inconnu" }).lignes[2], "Notification envoyée à un collaborateur (conseiller du client) dans la cloche.");
  const illisible = a([MSG("a", "pas une date")], "2026-12-10T10:00:00Z");
  assert.deepEqual([illisible.ton, illisible.lignes[0], illisible.echeance], ["attention", TA.dateIllisible, null]);
  assert.ok(colonnesAlerteAbsentes({ code: "42703", message: "column invest_portail_messages.alerte_statut does not exist" }));
  assert.ok(!colonnesAlerteAbsentes({ code: "42703", message: "column x.autre does not exist" }) && !colonnesAlerteAbsentes(null));
});
test("20. module pur : ni base, ni horloge, ni effet de bord ; façade .js ; jours fériés du module existant", () => {
  const code = sansCommentaires(lire("src/Invest/crm/alerteMessages.mjs"));
  assert.ok(!/supabase|fetch\(|localStorage|Date\.now\(|new Date\(\)|process\./.test(code), "pur");
  assert.match(code, /import \{ joursFeriesFrance \} from "\.\.\/\.\.\/Renovation\/relevesHeures\.mjs";/);
  assert.equal(lire("src/Invest/crm/alerteMessages.js").trim(), 'export * from "./alerteMessages.mjs";');
});

// ── 4. Écran et branchements ────────────────────────────────────────────────────────────────────
const cache = join(racine, "node_modules", ".cache", "verif-portail-alerte-messages");
const decode = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const rendre = (C, props) => decode(require("react-dom/server").renderToStaticMarkup(require("react").createElement(C, props)));
test("21. écran du bandeau : construit sans la base ; états distincts à l'écran ; couleur rouge si dépassé, orange si proche", async () => {
  const esbuild = require("esbuild");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, `bandeau-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/crm/AlerteMessagesEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", loader: { ".js": "jsx" }, packages: "external", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], logLevel: "silent",
    plugins: [{ name: "bouchons", setup(b) {
      b.onResolve({ filter: /\/supabase$/ }, () => ({ path: "supabase", namespace: "bouchon" }));
      b.onLoad({ filter: /.*/, namespace: "bouchon" }, () => ({ loader: "js", contents: `export const supabase = new Proxy({}, { get() { throw new Error("appel à la base pendant l'affichage"); } });` }));
    } }] });
  const Bandeau = (await import(`file://${sortie.replace(/\\/g, "/")}`)).default;
  const T = { text: "#111", textMuted: "#555" };
  const h = (lecture, maintenant = "2026-12-10T10:00:00Z", extra = {}) => rendre(Bandeau, { T, alerte: alerteMessages({ lecture, maintenant, utilisateurs: UT, baseNonAJour, ...extra }) });
  assert.match(h(undefined), /data-alerte-messages="chargement"/);
  assert.match(h({ data: null, error: { message: "panne" } }), /data-alerte-messages="erreur" data-alerte-ton="erreur" role="alert"/);
  assert.match(h(L([]), undefined, { alerteIndisponible: true }), /data-alerte-messages="indisponible"/);
  assert.ok(h(L([])).includes(TA.aucun));
  const lignes = [MSG("a", "2026-12-07T08:00:00Z")];
  const dep = h(L(lignes), "2026-12-11T08:00:00Z");
  assert.match(dep, /data-alerte-messages="non_lus" data-alerte-ton="depasse" role="alert"/);
  assert.ok(dep.includes("#dc2626") && dep.includes("1 message non lu du client") && dep.includes("dépassé depuis"));
  assert.ok(h(L(lignes), "2026-12-08T06:00:00Z").includes("#d97706"), "proche : orange");
  assert.ok(!h(L(lignes), "2026-12-07T13:00:00Z").includes("#d97706"), "le jour de réception : pas orange");
  assert.ok(h(L([MSG("a", "2026-12-10T09:00:00Z", { alerte_statut: "aucun_destinataire" })])).includes("aucun conseiller ni responsable à prévenir"));
});
test("22. branchements : même lecture que le fil (+ trace) ; relecture sans la trace si la base n'est pas à jour ; bandeau sous l'engagement ; cloche", () => {
  const bureau = sansCommentaires(lire("src/Invest/crm/MessagesClient.jsx"));
  assert.deepEqual([...bureau.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]), ["invest_portail_messages"], "une seule lecture, la table du fil");
  assert.match(bureau, /lire\(`\$\{COLONNES_FIL\},\$\{COLONNES_ALERTE\.join\(","\)\}`\)/);
  assert.match(bureau, /colonnesAlerteAbsentes\(r\.error\) \? lire\(COLONNES_FIL\)/);
  assert.match(bureau, /alerteMessages\(\{ lecture, alerteIndisponible, maintenant: Date\.now\(\), utilisateurs, baseNonAJour \}\)/);
  assert.match(bureau, /bandeau=\{<AlerteMessagesEcran T=\{T\} alerte=\{alerte\} \/>\}/);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(bureau), "aucune écriture directe");
  const ecran = sansCommentaires(lire("src/Invest/crm/MessagesClientEcran.jsx"));
  assert.match(ecran, /\{TX\.engagement\}<\/div>\s*\{bandeau\}/);
  assert.ok(!/supabase/.test(sansCommentaires(lire("src/Invest/crm/AlerteMessagesEcran.jsx"))));
  const cloche = lire("src/Invest/notifications.jsx");
  assert.match(cloche, /message: "#3f6fd1"/); assert.match(cloche, /message: 8,/);
  assert.match(cloche, /case "client":\s+return NAV\.ficheClient\(id\);/, "la notification ouvre la fiche client");
});
test("23. access.js inchangé ; workflow ; journal juste au-dessus de la tâche 12", () => {
  assert.ok(!/alerte_?messages|AlerteMessages/i.test(lire("src/access.js")), "aucune page ni droit ajouté");
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-alerte-messages\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  const j = lire("src/Renovation/journalMaj.js");
  const i13 = j.indexOf("Profero Invest : alerte au bureau à chaque message d'un client"), i12 = j.indexOf("Profero Invest : fil de messages entre le client et Profero");
  assert.ok(i13 > 0 && i12 > i13, "entrée au-dessus de la tâche 12");
  assert.equal((j.slice(i13, i12).match(/titre:/g) || []).length, 1, "juste au-dessus : aucune autre entrée entre les deux");
});

await lancer();
