#!/usr/bin/env node
// Vérifie la tâche 11b du projet portail-client-invest : proposition « Sans réponse » après 3 jours → tâche de
// relance du conseiller + notification du responsable d'équipe ; « Confier à un autre conseiller », réservé au
// responsable d'équipe désigné, jamais automatique.
//   - la migration 20261210210000 : additive (4 colonnes, 1 index, 1 table avec profero_collaborateurs_seulement,
//     3 fonctions, vue bureau étendue, 1 tâche pg_cron sans secret) ; traitement exécutable par postgres seul ;
//     réattribution SECURITY DEFINER à search_path vide, appelant contrôlé avant toute écriture ; jamais
//     invest_dossier_etapes ; retour arrière avec sauvegarde ;
//   - sur un VRAI PostgreSQL (PGlite) chargé des migrations portail : 1 relance et 1 notification par envoi, rien au
//     2e passage ; sans responsable : 0 notification, puis rattrapage à la désignation ; envois dans le délai,
//     retirés ou répondus jamais traités ; refus (admin non responsable, commercial, client, visiteur, service_role,
//     écriture directe) ; cible inactive / hors Invest refusée ; réattribution : mission, fiche client, carte
//     « Votre conseiller » du client, tâches ouvertes, historique ; le traitement ne réattribue jamais ;
//   - module pur, écran (états distincts, bandeau « aucun responsable », bouton réservé, confirmation), branchement.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-sans-reponse.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  FONCTIONS_SANS_REPONSE, COLONNES_SUIVI_SANS_REPONSE, TEXTES_SANS_REPONSE as TX, MOTIF_MAX,
  etatSansReponse, choixConseillerValide, resultatConfier, problemeMotif, unSeulEnvoi,
} from "../src/Invest/crm/sansReponseVue.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261210210000_portail_client_invest_sans_reponse.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_sans_reponse_rollback.sql";
const REPONSE = "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql";
const RESPONSABLE = "supabase/migrations/20261210200000_invest_responsable_equipe.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const INSTRUCTIONS = CODE.replace(/comment on [\s\S]*?';\n/g, ""); // sans les textes descriptifs (comment on …)
const ROLLBACK = lire(ROLLBACK_F);
const CODE_RB = ROLLBACK.replace(/--.*$/gm, "");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const blancs = (t) => String(t || "").replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
const fonction = (code, nom) => (code.match(new RegExp(`create (?:or replace )?function public\\.${nom}\\([\\s\\S]*?\\$\\$;`)) || [])[0] || "";
const TRAITER = fonction(CODE, "invest_traiter_propositions_sans_reponse");
const CONFIER = fonction(CODE, "invest_confier_client_conseiller");
const CONTEXTE = fonction(CODE, "invest_confier_client_contexte");
const vueSuivi = (code, motif) => ((code.match(new RegExp(`${motif} view public\\.invest_opportunite_envois_suivi with \\(security_invoker = true\\) as([\\s\\S]*?);`)) || [])[1] || "");

// ── 1. Migration (lecture du SQL) ───────────────────────────────────────────────────────────────
test("1. migration additive : objets attendus ; aucune suppression ; tables modifiées : invest_opportunite_envois (colonnes) et la nouvelle table ; jamais invest_dossier_etapes", () => {
  const creations = [...INSTRUCTIONS.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["index invest_mission_actions_une_relance", "function public.invest_traiter_propositions_sans_reponse",
    "table public.invest_conseiller_reattributions", "index invest_conseiller_reattributions_client_idx",
    "policy invest_conseiller_reattributions_lecture", "policy profero_collaborateurs_seulement",
    "function public.invest_confier_client_conseiller", "function public.invest_confier_client_contexte", "view public.invest_opportunite_envois_suivi"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(INSTRUCTIONS), "aucune suppression ni renommage");
  assert.deepEqual([...new Set([...INSTRUCTIONS.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]))], ["public.invest_opportunite_envois", "public.invest_conseiller_reattributions"]);
  assert.ok(!/add column [^,;]*not null/i.test(INSTRUCTIONS), "colonnes facultatives : aucune ligne existante réécrite");
  assert.ok(!/invest_dossier_etapes/.test(INSTRUCTIONS), "jamais invest_dossier_etapes");
  assert.ok(!/portail_(propositions|conseiller|apercu_client)\b/.test(INSTRUCTIONS), "aucune vue ni fonction du portail client redéfinie");
  assert.ok(!/net\.http|vault|secret|https?:\/\//i.test(INSTRUCTIONS), "aucun appel HTTP, aucun secret");
});
test("2. nouvelle table : RLS, profero_collaborateurs_seulement RESTRICTIVE, lecture collaborateurs Invest, AUCUN droit d'écriture", () => {
  const t = "invest_conseiller_reattributions";
  assert.match(CODE, new RegExp(`alter table public\\.${t} enable row level security;`));
  assert.match(CODE, new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t}\\s+as restrictive for all to authenticated\\s+using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`));
  assert.match(CODE, new RegExp(`create policy ${t}_lecture on public\\.${t}\\s+for select to authenticated using \\(\\(select public\\.invest_est_membre\\(\\)\\)\\);`));
  assert.match(CODE, new RegExp(`revoke all on public\\.${t} from public, anon, authenticated;\\s+grant select on public\\.${t} to authenticated;`));
  assert.ok(!new RegExp(`grant (insert|update|delete|all)[^;]*on public\\.${t}\\b`, "i").test(CODE));
});
test("3. traitement planifié : SECURITY INVOKER, search_path vide, exécutable par AUCUN rôle de l'application (ni service_role) ; écrit relance, notification, marques ; ne réattribue rien", () => {
  assert.ok(TRAITER.length > 1500, "fonction trouvée");
  assert.match(TRAITER, /language plpgsql\s+volatile\s+security invoker\s+set search_path = ''/);
  assert.match(CODE, /revoke all on function public\.invest_traiter_propositions_sans_reponse\(timestamptz\) from public, anon, authenticated, service_role;/);
  assert.ok(!/grant execute on function public\.invest_traiter_propositions_sans_reponse/.test(CODE), "aucun droit accordé");
  assert.deepEqual([...TRAITER.matchAll(/(insert into|update) public\.(\w+)/g)].map((m) => `${m[1]} ${m[2]}`),
    ["insert into invest_mission_actions", "update invest_opportunite_envois", "insert into invest_action_notifications", "update invest_opportunite_envois"]);
  assert.ok(!/invest_dossiers\s+set|invest_clients\s+set|conseiller_id\s*=/.test(TRAITER), "aucune réattribution");
  assert.match(TRAITER, /public\.invest_etat_reponse_envoi\(e\.statut, e\.reponse, e\.repondre_avant, p_a\) = 'sans_reponse'/, "même calcul que la tâche 10, heure en paramètre");
  assert.ok(!/now\(\)|clock_timestamp|current_date/.test(TRAITER), "aucune horloge dans le traitement : l'heure arrive en paramètre");
  assert.match(TRAITER, /on conflict \(linked_entity_id\) where source_module = 'portail_relance_sans_reponse' do nothing/);
  assert.match(TRAITER, /on conflict \(destinataire_id, cle_etat\) where cle_etat is not null do nothing/);
  assert.match(TRAITER, /visible_client, due_reminder_enabled,[\s\S]*?false, false,/, "relance invisible du client, sans e-mail automatique");
  assert.match(CODE, /create unique index invest_mission_actions_une_relance\s+on public\.invest_mission_actions \(linked_entity_id\) where source_module = 'portail_relance_sans_reponse';/);
  assert.match(CODE, /select cron\.schedule\(\s+'invest_propositions_sans_reponse',\s+'23 \* \* \* \*',\s+\$cmd\$select public\.invest_traiter_propositions_sans_reponse\(now\(\)\);\$cmd\$\s+\);/);
});
test("4. réattribution : SECURITY DEFINER, search_path vide ; responsable désigné contrôlé AVANT toute lecture du client et toute écriture ; écrit mission, fiche client, tâches portail ouvertes, historique", () => {
  assert.match(CONFIER, /language plpgsql\s+volatile\s+security definer\s+set search_path = ''/);
  const refus = CONFIER.indexOf("if v_moi is null or v_resp is null or v_resp <> v_moi then");
  assert.ok(refus > 0 && CONFIER.indexOf("from public.invest_responsable_equipe r where r.id") < refus);
  for (const apres of ["from public.invest_clients", "from public.invest_dossiers", "update public", "insert into"]) assert.ok(CONFIER.indexOf(apres) > refus, `${apres} après le contrôle`);
  const ecriture = CONFIER.indexOf("update public.invest_dossiers");
  for (const avant of ["'sans_reponse') then", "u.branches::text ilike '%invest%'", "v_ancien_id is not distinct from v_nouveau.id", "char_length(v_motif) > 300"])
    assert.ok(CONFIER.indexOf(avant) > 0 && CONFIER.indexOf(avant) < ecriture, `${avant} vérifié avant l'écriture`);
  assert.deepEqual([...CONFIER.matchAll(/(insert into|update) public\.(\w+)/g)].map((m) => m[2]),
    ["invest_dossiers", "invest_clients", "invest_mission_actions", "invest_conseiller_reattributions"]);
  assert.match(CONFIER, /order by coalesce\(d\.statut in \('clos', 'abandonne'\), false\), d\.date_ouverture desc nulls last, d\.created_at desc/, "même mission que portail_conseiller");
  const conseiller = lire("supabase/migrations/20261209210000_portail_client_invest_conseiller.sql");
  assert.ok(conseiller.includes("order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc"), "règle reprise de portail_conseiller");
  assert.match(CONFIER, /a\.source_module in \('portail_relance_sans_reponse', 'portail_reponse_proposition'\)\s+and a\.status = 'a_faire'/, "seules les tâches portail ouvertes");
  assert.ok(!/\bexecute\s/i.test(CONFIER), "aucun SQL dynamique");
  assert.match(CODE, /revoke all on function public\.invest_confier_client_conseiller\(uuid, uuid, text\) from public, anon, authenticated;\s+grant execute on function public\.invest_confier_client_conseiller\(uuid, uuid, text\) to authenticated;/);
  assert.match(CONTEXTE, /language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.ok(!/'email'|'role'/.test(CONTEXTE), "contexte : ni e-mail ni rôle renvoyés");
  assert.match(CONTEXTE, /'candidats', case when v_peut then/, "liste des conseillers pour le responsable seulement");
});
test("5. vue bureau : définition de la tâche 10 à l'identique, plus 3 colonnes à la fin ; retour arrière : sauvegarde d'abord, vue de la tâche 10 restaurée, tâche planifiée arrêtée", () => {
  const v10 = vueSuivi(lire(REPONSE).replace(/--.*$/gm, ""), "create");
  const v11 = vueSuivi(CODE, "create or replace");
  assert.ok(v10 && v11);
  assert.equal(blancs(v11.replace(",\n    e.relance_tache_id,\n    e.relance_creee_le,\n    e.responsable_notifie_le", "")), blancs(v10));
  assert.equal(blancs(vueSuivi(CODE_RB, "create")), blancs(v10), "retour arrière : vue de la tâche 10");
  const ordre = ["create table if not exists public.invest_conseiller_reattributions_sauvegarde_20261210 as",
    "create table if not exists public.invest_opportunite_envois_relances_sauvegarde_20261210 as", "select cron.unschedule",
    "drop function if exists public.invest_confier_client_conseiller", "drop column if exists relance_tache_id", "drop table if exists public.invest_conseiller_reattributions;"].map((t) => CODE_RB.indexOf(t));
  assert.ok(ordre.every((i) => i >= 0), `instructions : ${ordre}`);
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "sauvegarde d'abord");
  assert.match(CODE_RB, /create policy profero_collaborateurs_seulement on public\.%I as restrictive/);
  assert.ok(!/update public\.invest_(dossiers|clients)/.test(CODE_RB), "le retour arrière ne réécrit aucun conseiller (l'historique sauvegardé le permet à la main)");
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
const CZ = "11111111-1111-1111-1111-1111111111c9";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const U = {
  cons: "00000000-0000-0000-0000-0000000000d1", cons2: "00000000-0000-0000-0000-0000000000d2", resp: "00000000-0000-0000-0000-0000000000d3",
  inactif: "00000000-0000-0000-0000-0000000000d4", horsInvest: "00000000-0000-0000-0000-0000000000d5",
};
const JRESP = jeton(U.resp, "resp@test.fr"), JCONS2 = jeton(U.cons2, "cons2@test.fr"), JHORS = jeton(U.horsInvest, "hors@test.fr");
const DA = "22222222-2222-2222-2222-2222222222f1", DB = "22222222-2222-2222-2222-2222222222f3", DZ = "22222222-2222-2222-2222-2222222222f9";
const BIEN = "33333333-3333-3333-3333-3333333333e1";
const O = ["44444444-4444-4444-4444-4444444444e1", "44444444-4444-4444-4444-4444444444e2", "44444444-4444-4444-4444-4444444444e3"];
const V = ["55555555-5555-5555-5555-5555555555e1", "55555555-5555-5555-5555-5555555555e2", "55555555-5555-5555-5555-5555555555e3"];
const E = { a: "66666666-6666-6666-6666-6666666666a1", b: "66666666-6666-6666-6666-6666666666b1", a2: "66666666-6666-6666-6666-6666666666a2",
  delai: "66666666-6666-6666-6666-6666666666c1", retire: "66666666-6666-6666-6666-6666666666c2", repondu: "66666666-6666-6666-6666-6666666666a3" };
const PUBLIQUES = { titre: "Immeuble fictif", ville: "Villetest", points_forts: [], risques: [], mentions: [], indicateurs: [], financement: [], logements: [] };
const DEPENDANCES = `
create or replace function public.invest_role_courant() returns text language sql stable security definer set search_path to 'public' as $$
  select u.role from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%' limit 1; $$;
create or replace function public.invest_est_membre() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'); $$;
grant execute on function public.invest_role_courant() to authenticated; grant execute on function public.invest_est_membre() to authenticated;
-- Cloche Invest : colonnes de la production (description fidèle, 10/12/2026), index « un état par personne ».
create table public.invest_action_notifications (id uuid primary key default gen_random_uuid(), action_id text, recipient text, title text, message text,
  linked_entity_type text, linked_entity_id text, source_module text default 'dashboard_v7', priority text default 'normal', status text default 'unread',
  created_by text, created_at timestamptz default now(), read_at timestamptz, resolved_at timestamptz, destinataire_id text, categorie text, cle_etat text);
create unique index invest_action_notifications_etat_uniq on public.invest_action_notifications (destinataire_id, cle_etat) where cle_etat is not null;
alter table public.invest_action_notifications enable row level security;
grant all on public.invest_action_notifications to authenticated, service_role;
create policy profero_collaborateurs_seulement on public.invest_action_notifications as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
-- pg_cron réduit à ce dont la migration a besoin.
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(i bigint) returns boolean language sql as $$ delete from cron.job where jobid = i returning true $$;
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
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr'), ('${U.resp}','resp@test.fr'), ('${U.cons2}','cons2@test.fr'), ('${U.horsInvest}','hors@test.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CZ}','Zoé','Client Z');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');`);
  for (const f of M) await d.exec(lire(f));
  await d.exec(DEPENDANCES);
  await d.exec(lire(RESPONSABLE));
  const P = JSON.stringify(PUBLIQUES).replace(/'/g, "''");
  await d.exec(`
    update public.utilisateurs set branches = '["renovation","invest"]'::jsonb where email in ('admin@test.fr','commercial@test.fr');
    insert into public.utilisateurs (id, email, nom, role, actif, branches) values
      ('${U.cons}','cons.a@test.fr','Camille Conseil','commercial',true,'["invest"]'),
      ('${U.cons2}','cons2@test.fr','Dominique Relais','commercial',true,'["invest"]'),
      ('${U.resp}','resp@test.fr','Rémi Responsable','commercial',true,'["invest"]'),
      ('${U.inactif}','parti@test.fr','Xavier Parti','commercial',false,'["invest"]'),
      ('${U.horsInvest}','hors@test.fr','Paul Travaux','conducteur',true,'["renovation"]');
    update public.invest_clients set conseiller = 'Camille' where id in ('${ID.cA}','${CB}');
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, conseiller_id, date_ouverture) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','actif',true,'${U.cons}', '2026-10-01'), ('${DB}','${CB}','INV-B','Dossier fictif B','actif',true,'${U.cons}', '2026-10-01'),
      ('${DZ}','${CZ}','INV-Z','Dossier fictif Z','actif',false,'${U.cons}', '2026-10-01');
    update public.invest_dossiers set statut = 'clos', date_ouverture = '2026-01-01' where id = '${ID.d2}';
    insert into public.invest_dossier_etapes (dossier_id, etape, statut) values ('${DA}','recherche','en_cours'), ('${DB}','collecte','terminee');
    insert into public.invest_mission_actions (client_id, step_key, step_label, action_title, responsable_id, responsable) values ('${ID.cA}','recherche','Recherche','Tâche ordinaire fictive','${U.cons}','Camille Conseil');
    insert into public.invest_biens (id, adresse, ville, code_postal) values ('${BIEN}', '9 rue Fictive', 'Villetest', '99000');
    insert into public.invest_opportunites (id, bien_id, strategie, statut) values ${O.map((o) => `('${o}', '${BIEN}', 'locatif', 'en_commercialisation')`).join(", ")};
    insert into public.invest_opportunite_versions (id, opportunite_id, numero, donnees, donnees_publiques, validee_le, valide_jusquau) values
      ${V.map((v, i) => `('${v}', '${O[i]}', 1, '{}', '${P}'::jsonb, now(), current_date + 30)`).join(", ")};
    -- Envois fictifs : a (client A, expiré), b (client B, expiré), delai (client Z, dans le délai), retire (client Z, retiré, expiré),
    -- repondu (client A, dans le délai, la réponse arrive par la fonction du client).
    insert into public.invest_opportunite_envois (id, opportunite_id, version_id, client_id, statut, envoye_le, repondre_avant, retiree_le) values
      ('${E.a}', '${O[0]}', '${V[0]}', '${ID.cA}', 'envoyee', now() - interval '4 days', now() - interval '1 day', null),
      ('${E.delai}', '${O[0]}', '${V[0]}', '${CZ}', 'envoyee', now() - interval '1 hour', now() - interval '1 hour' + interval '72 hours', null),
      ('${E.retire}', '${O[1]}', '${V[1]}', '${CZ}', 'retiree', now() - interval '5 days', now() - interval '2 days', now() - interval '4 days'),
      ('${E.repondu}', '${O[2]}', '${V[2]}', '${ID.cA}', 'envoyee', now() - interval '1 hour', now() - interval '1 hour' + interval '72 hours', null);`);
  return d;
}
const traiter = async (a = "now()") => (await db.query(`select public.invest_traiter_propositions_sans_reponse(${a}) as r`)).rows[0].r;
const compter = async (sql) => (await db.query(`select count(*)::int as n from ${sql}`)).rows[0].n;
const refuse = (r, code) => { assert.ok(r.erreur, "accepté au lieu d'être refusé"); assert.equal(r.erreur.code, code, r.erreur.message); };
const confier = (jt, client, cible, motif = null, role = "authenticated") => sous(db, role, jt, `select public.invest_confier_client_conseiller($1, $2, $3) as r`, [client, cible, motif]);
const contexte = (jt, client) => sous(db, "authenticated", jt, `select public.invest_confier_client_contexte($1) as c`, [client]);
const empreinte = async () => (await db.query(`select
  (select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(e)::text, '|' order by id), '')) from public.invest_dossier_etapes e) as etapes,
  (select md5(string_agg(to_jsonb(v)::text, '|' order by id)) from public.invest_opportunite_versions v) as versions,
  (select md5(string_agg(to_jsonb(a)::text, '|' order by id)) from public.invest_mission_actions a where coalesce(a.source_module, '') not like 'portail_%') as taches_ordinaires`)).rows[0];
let avant;

test("6. banc : migration appliquée par-dessus les migrations portail, la réponse (tâche 10) et le responsable (tâche 11a) ; tâche planifiée enregistrée", async () => {
  db = await base();
  assert.equal((await sous(db, "authenticated", J.client, `select public.portail_repondre_proposition($1, 'question', null, 'Question fictive') as r`, [E.repondu])).erreur, null, "réponse du client A (tâche 10)");
  avant = await empreinte();
  await db.exec(SQL);
  const job = (await db.query(`select schedule, command from cron.job where jobname = 'invest_propositions_sans_reponse'`)).rows;
  assert.deepEqual(job, [{ schedule: "23 * * * *", command: "select public.invest_traiter_propositions_sans_reponse(now());" }]);
  await db.exec(SQL.slice(SQL.lastIndexOf("select cron.unschedule")));
  assert.equal(await compter(`cron.job`), 1, "replanifier ne crée pas de doublon");
});
test("7. banc : AUCUN responsable désigné → 1 relance, 0 notification, envoi « en attente du responsable » ; l'état « aucun responsable » est lu par le bureau", async () => {
  const r = await traiter();
  assert.deepEqual(r, { relances: 1, notifications: 0, responsable_designe: false, en_attente_responsable: 1 });
  assert.equal(await compter(`public.invest_action_notifications`), 0, "personne n'est notifié par défaut");
  const t = (await db.query(`select responsable_id, visible_client, due_reminder_enabled, status, linked_entity_type from public.invest_mission_actions where source_module = 'portail_relance_sans_reponse'`)).rows;
  assert.deepEqual(t, [{ responsable_id: U.cons, visible_client: false, due_reminder_enabled: false, status: "a_faire", linked_entity_type: "invest_opportunite_envoi" }]);
  const c = await contexte(J.commercial, ID.cA);
  assert.equal(c.erreur, null, c.erreur?.message);
  assert.equal(c.rows[0].c.responsable, null);
  const etat = etatSansReponse({ data: [{ id: E.a, titre: "Immeuble fictif", etat_reponse: "sans_reponse", relance_creee_le: "2026-12-10T10:00:00Z", responsable_notifie_le: null }], error: null }, { data: c.rows[0].c, error: null });
  assert.equal(etat.bandeau, TX.aucunResponsable);
  assert.equal(etat.lignes[0].responsable, TX.responsableNonPrevenuAucun);
});
test("8. banc : désignation puis passage → la notification part (rattrapage), une seule ; passage suivant : rien", async () => {
  await db.query(`insert into public.invest_responsable_equipe (id, utilisateur_id, modifie_par_id) values (true, $1, $1)`, [U.resp]);
  assert.deepEqual(await traiter(), { relances: 0, notifications: 1, responsable_designe: true, en_attente_responsable: 0 });
  assert.deepEqual(await traiter(), { relances: 0, notifications: 0, responsable_designe: true, en_attente_responsable: 0 });
  const n = (await db.query(`select destinataire_id, recipient, linked_entity_type, linked_entity_id, categorie, status, source_module from public.invest_action_notifications`)).rows;
  assert.deepEqual(n, [{ destinataire_id: U.resp, recipient: "Rémi Responsable", linked_entity_type: "client", linked_entity_id: ID.cA, categorie: "retard", status: "unread", source_module: "portail_sans_reponse" }]);
});
test("9. banc : nouvel envoi expiré avec un responsable → 1 relance ET 1 notification ; 2e passage : rien ; envois dans le délai, retirés ou répondus jamais traités ; rattrapage d'une panne (heure passée en paramètre)", async () => {
  await db.query(`insert into public.invest_opportunite_envois (id, opportunite_id, version_id, client_id, statut, envoye_le, repondre_avant) values ($1, $2, $3, $4, 'envoyee', now() - interval '10 days', now() - interval '7 days')`, [E.b, O[0], V[0], CB]);
  assert.deepEqual(await traiter(), { relances: 1, notifications: 1, responsable_designe: true, en_attente_responsable: 0 });
  assert.deepEqual(await traiter(), { relances: 0, notifications: 0, responsable_designe: true, en_attente_responsable: 0 });
  assert.equal(await compter(`public.invest_mission_actions where source_module = 'portail_relance_sans_reponse'`), 2);
  assert.equal(await compter(`public.invest_action_notifications`), 2);
  for (const e of [E.delai, E.retire, E.repondu]) assert.equal(await compter(`public.invest_mission_actions where source_module = 'portail_relance_sans_reponse' and linked_entity_id = '${e}'`), 0, e);
  // Panne de 10 jours : au passage suivant, l'envoi du client Z (délai échu entre-temps) est rattrapé ; l'envoi répondu, jamais.
  assert.deepEqual(await traiter("now() + interval '10 days'"), { relances: 1, notifications: 1, responsable_designe: true, en_attente_responsable: 0 });
  assert.equal(await compter(`public.invest_mission_actions where source_module = 'portail_relance_sans_reponse' and linked_entity_id = '${E.delai}'`), 1, "rattrapage après la panne");
  assert.equal(await compter(`public.invest_mission_actions where source_module = 'portail_relance_sans_reponse' and linked_entity_id = '${E.repondu}'`), 0, "envoi répondu : jamais « sans réponse », même plus tard");
  assert.deepEqual(await traiter("now() + interval '10 days'"), { relances: 0, notifications: 0, responsable_designe: true, en_attente_responsable: 0 });
  const marques = (await db.query(`select relance_tache_id is not null as t, relance_creee_le is not null as r, responsable_notifie_id from public.invest_opportunite_envois where id = $1`, [E.b])).rows[0];
  assert.deepEqual(marques, { t: true, r: true, responsable_notifie_id: U.resp });
  await assert.rejects(db.query(`select public.invest_traiter_propositions_sans_reponse(null)`), /Heure du traitement manquante/);
});
test("10. banc : le traitement n'est lançable par AUCUN rôle de l'application (collaborateur, client, visiteur, service_role)", async () => {
  for (const [role, jt] of [["authenticated", J.admin], ["authenticated", JRESP], ["authenticated", J.client], ["anon", { role: "anon" }], ["service_role", { role: "service_role" }]])
    refuse(await sous(db, role, jt, `select public.invest_traiter_propositions_sans_reponse(now())`), "42501");
});
test("11. banc : refusés pour la réattribution — admin non responsable, commercial, conseiller actuel, client du portail, jeton falsifié, visiteur ; écriture directe de l'historique refusée", async () => {
  for (const jt of [J.admin, J.commercial, jeton(U.cons, "cons.a@test.fr"), J.client, J.commercialFalsifie, J.libre, JHORS]) refuse(await confier(jt, ID.cA, U.cons2), "42501");
  refuse(await confier({ role: "anon" }, ID.cA, U.cons2, null, "anon"), "42501");
  for (const sql of [`insert into public.invest_conseiller_reattributions (client_id, dossier_id, nouveau_conseiller_id, par_id) values ('${ID.cA}', '${DA}', '${U.cons2}', '${U.resp}')`,
    `update public.invest_conseiller_reattributions set motif = 'x'`, `delete from public.invest_conseiller_reattributions`]) {
    for (const jt of [J.admin, JRESP]) refuse(await sous(db, "authenticated", jt, sql), "42501");
  }
  assert.equal(await compter(`public.invest_conseiller_reattributions`), 0);
  assert.equal((await db.query(`select conseiller_id from public.invest_dossiers where id = $1`, [DA])).rows[0].conseiller_id, U.cons, "rien changé");
});
test("12. banc : cible inactive, hors Invest, inconnue, identique ; client sans proposition sans réponse ; motif trop long ou balisé : REFUSÉS, rien écrit", async () => {
  refuse(await confier(JRESP, ID.cA, U.inactif), "22023");
  refuse(await confier(JRESP, ID.cA, U.horsInvest), "22023");
  refuse(await confier(JRESP, ID.cA, "99999999-9999-9999-9999-999999999999"), "22023");
  refuse(await confier(JRESP, ID.cA, U.cons), "22023");
  refuse(await confier(JRESP, ID.cA, null), "22023");
  refuse(await confier(JRESP, CZ, U.cons2), "23514");
  refuse(await confier(JRESP, "99999999-9999-9999-9999-999999999999", U.cons2), "P0002");
  refuse(await confier(JRESP, ID.cA, U.cons2, "x".repeat(MOTIF_MAX + 1)), "22023");
  refuse(await confier(JRESP, ID.cA, U.cons2, "<b>motif</b>"), "22023");
  assert.equal(await compter(`public.invest_conseiller_reattributions`), 0);
});
test("13. banc : contexte — le responsable peut confier (liste des conseillers) ; un admin non responsable, non ; refusé au client, au collaborateur hors Invest et au visiteur", async () => {
  const r = await contexte(JRESP, ID.cA);
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.equal(r.rows[0].c.peut_confier, true);
  assert.equal(r.rows[0].c.sans_reponse, 1);
  assert.deepEqual(r.rows[0].c.conseiller, { id: U.cons, nom: "Camille Conseil", actif: true });
  assert.ok(r.rows[0].c.candidats.some((c) => c.id === U.cons2) && !r.rows[0].c.candidats.some((c) => [U.inactif, U.horsInvest].includes(c.id)));
  const a = await contexte(J.admin, ID.cA);
  assert.deepEqual([a.rows[0].c.peut_confier, a.rows[0].c.candidats], [false, []], "admin non responsable : ni bouton ni liste");
  assert.ok(!/@test\.fr|"role"/.test(JSON.stringify(r.rows[0].c)), "ni e-mail ni rôle");
  for (const jt of [J.client, JHORS, J.commercialFalsifie]) refuse(await contexte(jt, ID.cA), "42501");
  refuse(await sous(db, "anon", { role: "anon" }, `select public.invest_confier_client_contexte($1)`, [ID.cA]), "42501");
});
test("14. banc : le responsable confie le client A → mission, fiche client, carte « Votre conseiller » du client, tâches portail ouvertes, historique (ancien, nouveau, par qui, motif) ; client B inchangé", async () => {
  const carte = async (jt) => (await sous(db, "authenticated", jt, `select nom_complet from public.portail_conseiller`)).rows.map((x) => x.nom_complet);
  assert.deepEqual(await carte(J.client), ["Camille Conseil"]);
  const r = await confier(JRESP, ID.cA, U.cons2, "  Relance restée sans suite  ");
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.equal(r.rows[0].r.taches_reassignees, 2, "relance + réponse à la proposition");
  assert.equal((await db.query(`select conseiller_id from public.invest_dossiers where id = $1`, [DA])).rows[0].conseiller_id, U.cons2);
  assert.equal((await db.query(`select conseiller_id from public.invest_dossiers where id = $1`, [ID.d2])).rows[0].conseiller_id, null, "mission close non touchée");
  assert.equal((await db.query(`select conseiller from public.invest_clients where id = $1`, [ID.cA])).rows[0].conseiller, "Dominique Relais");
  assert.deepEqual(await carte(J.client), ["Dominique Relais"], "le client voit son nouveau conseiller");
  assert.deepEqual(await carte(JB), ["Camille Conseil"], "l'autre client : inchangé");
  const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1)::text as t`, [ID.cA]);
  assert.ok(ap.erreur === null && ap.rows[0].t.includes("Dominique Relais"), "aperçu admin = écran du client");
  const t = (await db.query(`select source_module, responsable_id, responsable from public.invest_mission_actions where client_id = $1 order by source_module nulls first`, [ID.cA])).rows;
  assert.deepEqual(t, [{ source_module: null, responsable_id: U.cons, responsable: "Camille Conseil" },
    { source_module: "portail_relance_sans_reponse", responsable_id: U.cons2, responsable: "Dominique Relais" },
    { source_module: "portail_reponse_proposition", responsable_id: U.cons2, responsable: "Dominique Relais" }], "seules les tâches portail ouvertes changent");
  const h = (await db.query(`select client_id, dossier_id, ancien_conseiller_id, nouveau_conseiller_id, ancien_conseiller_texte, motif, taches_reassignees, par_id from public.invest_conseiller_reattributions`)).rows;
  assert.deepEqual(h, [{ client_id: ID.cA, dossier_id: DA, ancien_conseiller_id: U.cons, nouveau_conseiller_id: U.cons2, ancien_conseiller_texte: "Camille", motif: "Relance restée sans suite", taches_reassignees: 2, par_id: U.resp }]);
  const c = await contexte(J.commercial, ID.cA);
  assert.deepEqual(c.rows[0].c.historique.map((x) => [x.ancien_nom, x.nouveau_nom, x.par_nom, x.motif]), [["Camille Conseil", "Dominique Relais", "Rémi Responsable", "Relance restée sans suite"]]);
  const lu = await sous(db, "authenticated", J.commercial, `select count(*)::int as n from public.invest_conseiller_reattributions`);
  assert.equal(lu.rows[0].n, 1, "historique lisible par les collaborateurs Invest");
  const cl = await sous(db, "authenticated", J.client, `select count(*)::int as n from public.invest_conseiller_reattributions`);
  assert.equal(cl.erreur ? 0 : cl.rows[0].n, 0, "jamais par le client");
});
test("15. banc : le traitement planifié ne réattribue jamais (même 30 jours plus tard) ; invest_dossier_etapes, versions et tâches ordinaires intactes", async () => {
  await traiter("now() + interval '30 days'");
  assert.equal((await db.query(`select conseiller_id from public.invest_dossiers where id = $1`, [DB])).rows[0].conseiller_id, U.cons, "client B (sans réponse) : toujours son conseiller");
  assert.equal(await compter(`public.invest_conseiller_reattributions`), 1);
  assert.deepEqual(await empreinte(), avant);
});
test("16. retour arrière : sauvegardes protégées, fonctions et tâche planifiée retirées, vue bureau de la tâche 10 ; conseillers non réécrits", async () => {
  await db.exec(ROLLBACK);
  assert.equal(await compter(`public.invest_conseiller_reattributions_sauvegarde_20261210`), 1);
  assert.equal(await compter(`public.invest_opportunite_envois_relances_sauvegarde_20261210`), 3, "envois a, b et celui du client Z");
  assert.equal(await compter(`pg_policies where policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE' and tablename like '%sauvegarde_20261210'`), 2);
  assert.equal(await compter(`pg_proc where proname in ('invest_traiter_propositions_sans_reponse', 'invest_confier_client_conseiller', 'invest_confier_client_contexte')`), 0);
  assert.equal(await compter(`cron.job`), 0);
  const cols = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'invest_opportunite_envois_suivi' order by ordinal_position`)).rows.map((r) => r.column_name);
  assert.equal(cols.at(-1), "reponse_tache_id");
  assert.equal(await compter(`information_schema.columns where table_name = 'invest_opportunite_envois' and column_name like 'relance%'`), 0);
  assert.equal((await db.query(`select conseiller_id from public.invest_dossiers where id = $1`, [DA])).rows[0].conseiller_id, U.cons2, "aucun conseiller réécrit par le retour arrière");
  assert.deepEqual(await empreinte(), avant);
});

// ── 3. Module pur ───────────────────────────────────────────────────────────────────────────────
// Exemple issu des tests, données fictives.
const CTX = { responsable: { nom: "Rémi Responsable", actif: true }, peut_confier: true, a_mission: true, conseiller: { id: "u1", nom: "Camille Conseil", actif: true }, sans_reponse: 1,
  candidats: [{ id: "u1", nom: "Camille Conseil" }, { id: "u2", nom: "Dominique Relais" }],
  historique: [{ le: "2026-12-10T15:00:00Z", ancien_nom: "Alex Ancien", nouveau_nom: "Camille Conseil", par_nom: "Rémi Responsable", motif: "Absence prolongée", taches_reassignees: 1 }] };
const ENVOIS = [{ id: "e1", titre: "Immeuble fictif", envoye_le: "2026-12-05T10:00:00Z", repondre_avant: "2026-12-08T10:00:00Z", etat_reponse: "sans_reponse", relance_creee_le: "2026-12-08T10:23:00Z", responsable_notifie_le: "2026-12-08T10:23:00Z" },
  { id: "e2", titre: "Autre", etat_reponse: "en_attente" }];
test("17. module pur : chargement, erreur, base pas à jour, rien, suivi ; bandeau « aucun responsable » / « plus actif » ; bouton seulement pour le responsable avec une proposition sans réponse", () => {
  assert.equal(etatSansReponse(null, { data: CTX, error: null }).etat, "chargement");
  assert.equal(etatSansReponse({ data: null, error: { code: "42703", message: "column invest_opportunite_envois_suivi.relance_tache_id does not exist" } }, { data: CTX, error: null }).etat, "base_ancienne");
  assert.equal(etatSansReponse({ data: [], error: null }, { data: null, error: { code: "PGRST202", message: "Could not find the function" } }).etat, "base_ancienne");
  assert.equal(etatSansReponse({ data: null, error: { message: "Failed to fetch" } }, { data: CTX, error: null }).etat, "erreur");
  assert.equal(etatSansReponse({ data: [], error: null }, { data: null, error: { code: "42501", message: "Accès refusé" } }).etat, "erreur");
  assert.equal(etatSansReponse({ data: [], error: null }, { data: [], error: null }).etat, "erreur", "réponse mal formée = erreur");
  assert.equal(etatSansReponse({ data: [ENVOIS[1]], error: null }, { data: { ...CTX, historique: [] }, error: null }).etat, "rien");
  const s = etatSansReponse({ data: ENVOIS, error: null }, { data: CTX, error: null });
  assert.equal(s.etat, "suivi"); assert.equal(s.bandeau, null); assert.equal(s.lignes.length, 1);
  assert.deepEqual([s.lignes[0].relance, s.lignes[0].responsable, s.lignes[0].delaiLe], [TX.relanceCreee("08/12/2026"), TX.responsablePrevenu("08/12/2026"), "08/12/2026"]);
  assert.equal(s.peutConfier, true);
  assert.deepEqual(s.options, [{ id: "u2", nom: "Dominique Relais" }], "le conseiller actuel n'est pas proposé");
  assert.deepEqual(s.historique[0], { le: "10/12/2026", ancien: "Alex Ancien", nouveau: "Camille Conseil", par: "Rémi Responsable", motif: "Absence prolongée", taches: 1 });
  const aucun = etatSansReponse({ data: [{ ...ENVOIS[0], responsable_notifie_le: null }], error: null }, { data: { ...CTX, responsable: null, peut_confier: false }, error: null });
  assert.deepEqual([aucun.bandeau, aucun.lignes[0].responsable, aucun.peutConfier], [TX.aucunResponsable, TX.responsableNonPrevenuAucun, false]);
  const inactif = etatSansReponse({ data: ENVOIS, error: null }, { data: { ...CTX, responsable: { nom: "Rémi Responsable", actif: false } }, error: null });
  assert.ok(inactif.bandeau.startsWith("Le responsable d'équipe désigné (Rémi Responsable) n'est plus"));
  const aVenir = etatSansReponse({ data: [{ ...ENVOIS[0], relance_creee_le: null, responsable_notifie_le: null }], error: null }, { data: CTX, error: null });
  assert.deepEqual([aVenir.lignes[0].relance, aVenir.lignes[0].responsable], [TX.relanceAVenir, TX.responsableAVenir]);
  assert.equal(etatSansReponse({ data: [ENVOIS[1]], error: null }, { data: CTX, error: null }).peutConfier, false, "sans proposition sans réponse : pas de bouton (historique seul)");
  assert.equal(etatSansReponse({ data: ENVOIS, error: null }, { data: { ...CTX, a_mission: false }, error: null }).peutConfier, false, "sans mission : pas de bouton");
  const messages = new Set([TX.erreur, TX.baseAncienne, TX.aucunResponsable, TX.relanceAVenir, TX.responsableAVenir, TX.responsableNonPrevenuAucun]);
  assert.equal(messages.size, 6, "textes distincts");
});
test("18. module pur : motif, choix valide, messages après l'appel, un seul envoi à la fois", async () => {
  assert.equal(problemeMotif(""), null); assert.equal(problemeMotif("  "), null); assert.equal(problemeMotif("Relance sans suite"), null);
  assert.equal(problemeMotif("x".repeat(MOTIF_MAX + 1)), TX.motifTropLong); assert.equal(problemeMotif("a <b>"), TX.motifBalise);
  const options = [{ id: "u2", nom: "Dominique Relais" }];
  assert.equal(choixConseillerValide({ choix: "u2", options, occupe: false, motif: "" }), true);
  assert.equal(choixConseillerValide({ choix: "u2", options, occupe: true, motif: "" }), false);
  assert.equal(choixConseillerValide({ choix: "u9", options, occupe: false, motif: "" }), false);
  assert.equal(choixConseillerValide({ choix: "", options, occupe: false, motif: "" }), false);
  assert.equal(choixConseillerValide({ choix: "u2", options, occupe: false, motif: "<x>" }), false);
  assert.deepEqual(resultatConfier({ data: null, error: { code: "42501", message: "…" } }), { ok: false, texte: TX.refus });
  assert.deepEqual(resultatConfier({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }), { ok: false, texte: TX.baseAncienne });
  assert.deepEqual(resultatConfier({ data: null, error: { code: "22023", message: "Ce conseiller suit déjà ce client." } }), { ok: false, texte: "Ce conseiller suit déjà ce client." });
  assert.deepEqual(resultatConfier({ data: { taches_reassignees: 2 }, error: null }, "Dominique Relais"), { ok: true, texte: "Client confié à Dominique Relais. 2 tâches ouvertes lui ont été confiées." });
  assert.deepEqual(resultatConfier({ data: { taches_reassignees: 0 }, error: null }, "Dominique Relais"), { ok: true, texte: "Client confié à Dominique Relais." });
  const garde = unSeulEnvoi(); let appels = 0; let liberer;
  const p1 = garde(() => new Promise((ok) => { appels++; liberer = ok; }));
  assert.equal(await garde(async () => { appels++; }), null); liberer(); await p1; assert.equal(appels, 1, "double clic = un seul appel");
  const pur = sansCommentaires(lire("src/Invest/crm/sansReponseVue.mjs"));
  assert.ok(!/supabase|Date\.now|new Date|fetch\(/.test(pur), "module pur : ni base ni horloge");
  assert.equal(lire("src/Invest/crm/sansReponseVue.js").trim(), 'export * from "./sansReponseVue.mjs";');
  assert.deepEqual(FONCTIONS_SANS_REPONSE, { contexte: "invest_confier_client_contexte", confier: "invest_confier_client_conseiller" });
  assert.deepEqual(COLONNES_SUIVI_SANS_REPONSE.split(",").slice(-3), ["relance_tache_id", "relance_creee_le", "responsable_notifie_le"]);
});

// ── 4. Écran (rendu réel, sans base) ────────────────────────────────────────────────────────────
const cache = join(racine, "node_modules", ".cache", "verif-portail-sans-reponse");
let Ecran = null;
const T = { card: "#fff", surface: "#fff", border: "#ddd", text: "#111", textMuted: "#555", textSub: "#555", input: "#fff" };
const html = (props) => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return renderToStaticMarkup(React.createElement(Ecran, { T, ouvert: false, choix: "", onChoix: () => {}, motif: "", onMotif: () => {}, onOuvrir: () => {}, onConfirmer: () => {}, onAnnuler: () => {}, occupe: false, message: null, ...props }))
    .replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
};
const visible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
test("19. l'affichage se construit sans aucun accès à la base (bundle esbuild)", async () => {
  const esbuild = require("esbuild");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, `ecran-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/crm/SansReponseEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", loader: { ".js": "jsx" }, packages: "external", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], logLevel: "silent",
    // Le client supabase (importé par src/constants.js via ui.jsx) est remplacé par un bouchon qui casse au moindre appel.
    plugins: [{ name: "bouchons", setup(b) {
      b.onResolve({ filter: /\/supabase$/ }, () => ({ path: "supabase", namespace: "bouchon" }));
      b.onLoad({ filter: /.*/, namespace: "bouchon" }, () => ({ loader: "js", contents: `export const supabase = new Proxy({}, { get() { throw new Error("appel à la base pendant l'affichage"); } });` }));
    } }] });
  Ecran = (await import(`file://${sortie.replace(/\\/g, "/")}`)).default;
  assert.equal(typeof Ecran, "function");
});
test("20. états à l'écran : chargement et « rien » n'affichent rien ; erreur (avec Réessayer) et base pas à jour distinctes ; bandeau « aucun responsable » ; relance et responsable prévenu", () => {
  assert.equal(html({ etat: { etat: "chargement" } }), "");
  assert.equal(html({ etat: { etat: "rien" } }), "");
  const err = html({ etat: etatSansReponse({ data: null, error: { message: "Failed to fetch" } }, { data: CTX, error: null }), onReessayer: () => {} });
  assert.match(err, /data-sans-reponse="erreur" role="alert"/); assert.ok(err.includes(TX.erreur) && err.includes("Réessayer"));
  const vieille = html({ etat: etatSansReponse({ data: null, error: { code: "42703", message: "column does not exist" } }, { data: CTX, error: null }) });
  assert.match(vieille, /data-sans-reponse="base_ancienne"/); assert.ok(vieille.includes(TX.baseAncienne) && !/<button/.test(vieille));
  const aucun = html({ etat: etatSansReponse({ data: [{ ...ENVOIS[0], responsable_notifie_le: null }], error: null }, { data: { ...CTX, responsable: null, peut_confier: false }, error: null }) });
  assert.match(aucun, /data-bandeau-responsable="aucun" role="alert"/);
  assert.ok(visible(aucun).includes(TX.aucunResponsable) && visible(aucun).includes(TX.responsableNonPrevenuAucun));
  assert.ok(!/<button/.test(aucun), "personne ne peut confier : aucun bouton");
  const ok = html({ etat: etatSansReponse({ data: ENVOIS, error: null }, { data: CTX, error: null }) });
  assert.ok(visible(ok).includes("Réponse : sans réponse (délai dépassé le 08/12/2026)"));
  assert.match(ok, /data-relance="creee"/); assert.match(ok, /data-responsable-prevenu="oui"/);
  assert.ok(visible(ok).includes("Conseiller actuel : Camille Conseil"));
  assert.ok(visible(ok).includes("10/12/2026 — Alex Ancien → Camille Conseil (décision de Rémi Responsable) — motif : « Absence prolongée » — 1 tâche confiée"));
});
test("21. bouton réservé au responsable ; boîte de confirmation : conseiller, motif, conséquences, Confirmer grisé sans choix ou pendant l'envoi ; collaborateur : lecture seule", () => {
  const etat = etatSansReponse({ data: ENVOIS, error: null }, { data: CTX, error: null });
  const ferme = html({ etat });
  assert.deepEqual([...ferme.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]), [TX.bouton]);
  const ouvert = html({ etat, ouvert: true });
  assert.match(ouvert, /role="dialog"/);
  assert.match(ouvert, /<select id="choix-conseiller-confier"/);
  assert.ok(ouvert.includes('<option value="u2">Dominique Relais</option>') && !ouvert.includes('<option value="u1">'), "le conseiller actuel n'est pas proposé");
  assert.match(ouvert, /<textarea id="motif-confier"/);
  assert.match(ouvert, /disabled="">Confirmer<\/button>/, "sans choix : Confirmer grisé");
  const choisi = html({ etat, ouvert: true, choix: "u2" });
  assert.ok(choisi.includes(TX.confirmer("Dominique Relais")) && choisi.includes(TX.consequence));
  assert.ok(/>Confirmer<\/button>/.test(choisi) && !/disabled="">Confirmer/.test(choisi));
  assert.match(html({ etat, ouvert: true, choix: "u2", occupe: true }), /disabled="">Enregistrement…<\/button>/, "double clic : bouton désactivé pendant l'envoi");
  assert.match(html({ etat, ouvert: true, choix: "u2", motif: "<x>" }), /disabled="">Confirmer<\/button>/, "motif refusé : Confirmer grisé");
  const collab = html({ etat: etatSansReponse({ data: ENVOIS, error: null }, { data: { ...CTX, peut_confier: false, candidats: [] }, error: null }) });
  assert.ok(!/<button|<select|<textarea/.test(collab) && collab.includes(TX.reserve), "collaborateur non responsable : lecture seule");
  const msg = html({ etat, message: { ok: true, texte: "Client confié à Dominique Relais." } });
  assert.match(msg, /role="status"[^>]*>Client confié à Dominique Relais\./);
});

// ── 5. Branchement ────────────────────────────────────────────────────────────────────────────────
test("22. chargement : la vue bureau et deux fonctions de la base, aucune écriture directe ; fiche client ; access.js inchangé ; workflow ; journal juste au-dessus de la tâche 11a", () => {
  const jsx = sansCommentaires(lire("src/Invest/crm/SansReponseClient.jsx"));
  assert.ok(!/\.(insert|update|delete|upsert)\(/.test(jsx), "aucune écriture directe");
  assert.deepEqual([...jsx.matchAll(/\.from\("(\w+)"\)/g)].map((m) => m[1]), ["invest_opportunite_envois_suivi"]);
  assert.deepEqual([...jsx.matchAll(/\.rpc\(F\.(\w+)/g)].map((m) => m[1]), ["contexte", "confier"]);
  assert.match(jsx, /const confirmer = \(\) => garde\.current\(async \(\) => \{/);
  assert.ok(!/supabase/.test(sansCommentaires(lire("src/Invest/crm/SansReponseEcran.jsx"))), "l'affichage n'appelle pas la base");
  const fiche = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  // Projet fiche-client-salesforce, tâche 7 : bloc de l'ancien onglet Suivi, désormais dans la relation client de l'onglet Dossier.
  assert.match(fiche, /onglet === "dossier" && \(\s*<div id="fiche-relation"[\s\S]*?<SansReponseClient T=\{T\} clientId=\{clientId\} rev=\{rev\} onChange=\{rafraichir\} \/>/);
  assert.ok(!/SansReponse|confier/i.test(lire("src/access.js")), "aucune page ni droit ajouté dans access.js");
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-sans-reponse\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  const j = lire("src/Renovation/journalMaj.js");
  const i11b = j.indexOf("Profero Invest : proposition restée sans réponse"), i11a = j.indexOf("Profero Invest : réglage « Responsable d'équipe »");
  assert.ok(i11b > 0 && i11a > i11b, "entrée au-dessus de la tâche 11a");
  assert.equal(j.slice(i11b, i11a).split("titre:").length, 2, "juste au-dessus : aucune autre entrée entre les deux");
});

await lancer();
