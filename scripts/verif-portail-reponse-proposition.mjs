#!/usr/bin/env node
// Vérifie la réponse du client à une proposition d'investissement (tâche 10 du projet portail-client-invest) :
//   - la migration 20261210190000 : colonnes de réponse sur invest_opportunite_envois (contraintes, réponse figée,
//     réponse après le délai refusée par la base), fonction portail_repondre_proposition (SECURITY DEFINER,
//     search_path vide, client contrôlé AVANT toute lecture, jamais invest_dossier_etapes), état « Sans réponse »
//     calculé à la lecture par une seule fonction, vue client étendue SANS changer ses colonnes existantes, vue
//     bureau security_invoker, aperçu admin redéfini depuis la définition en service ; retour arrière avec sauvegarde ;
//   - sur un VRAI PostgreSQL (PGlite) chargé de TOUTES les migrations portail (comme verif-portail-apercu) : réponse
//     acceptée, une seule tâche même au double appel ; refus : autre client, délai dépassé, envoi retiré, deuxième
//     réponse, « Pas pour moi » sans motif, textes piégés, visiteur, compte sans portail, collaborateur ; « Sans
//     réponse » après le délai ; aperçu identique à l'écran du client ; invest_dossier_etapes intacte ;
//   - l'écran : trois boutons puis confirmation, état après réponse, délai passé, base pas à jour, état inconnu,
//     aperçu sans aucun bouton ; aucun mot interdit ; même phrase côté bureau sur la fiche opportunité et la fiche
//     client ;
//   - modules purs, branchement (workflow, journal des mises à jour).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-reponse-proposition.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  CHOIX_REPONSE, MOTIFS_PAS_POUR_MOI, TEXTE_MAX, COLONNES_REPONSE, TEXTES_REPONSE, problemeTexte, controlerReponse, messageErreurReponse,
  etatReponseClient, resumeReponseBureau, dateHeureFr, libelleMotif,
} from "../src/Portail/reponsePropositionVue.mjs";
import { COLONNES_PROPOSITIONS } from "../src/Portail/propositionsVue.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION = "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_reponse_proposition_rollback.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire(ROLLBACK_F);
const CODE_RB = ROLLBACK.replace(/--.*$/gm, "");
const MEMOS = "supabase/migrations/20261210170000_portail_client_invest_photos_memorandum.sql";
const PROPOSITIONS = "supabase/migrations/20261210150000_portail_client_invest_propositions.sql";
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const blancs = (t) => String(t || "").replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
const fonction = (code, nom) => (code.match(new RegExp(`create (?:or replace )?function public\\.${nom}\\([\\s\\S]*?\\$\\$;`)) || [])[0] || "";
const REPONDRE = fonction(CODE, "portail_repondre_proposition");
const corpsApercu = (code) => (code.slice(code.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
const COLS_T9 = "v.id, v.envoye_le, v.titre, v.accroche, v.description, v.strategie, v.ville, v.secteur, v.adresse, v.points_forts, v.indicateurs, v.financement, v.logements, v.risques, v.mentions, v.valide_jusquau";
const COLS_T10 = `${COLS_T9}, v.repondre_avant, v.etat_reponse, v.reponse, v.reponse_motif, v.reponse_texte, v.repondu_le`;

// ── 1. Migration (lecture du SQL) ───────────────────────────────────────────────────────────────
test("1. migration additive : objets créés attendus ; aucune suppression ; seules tables modifiées : invest_opportunite_envois (colonnes, contraintes) et un index sur invest_mission_actions", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["function public.invest_reponse_texte_probleme", "index invest_opportunite_envois_une_tache", "function public.invest_opportunite_envois_reponse_figee",
    "trigger invest_opportunite_envois_reponse_figee", "function public.invest_etat_reponse_envoi", "index invest_mission_actions_une_par_reponse",
    "function public.portail_repondre_proposition", "view public.portail_propositions", "view public.invest_opportunite_envois_suivi", "function public.portail_apercu_client"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(CODE), "aucune suppression ni renommage");
  assert.ok(!/create\s+(or\s+replace\s+)?policy/i.test(CODE), "aucune policy créée ni modifiée");
  assert.deepEqual([...new Set([...CODE.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]))], ["public.invest_opportunite_envois"]);
  assert.ok(!/add column [^,;]*not null/i.test(CODE), "colonnes facultatives : aucune ligne existante réécrite");
  assert.ok(!/(insert into|update|delete from|truncate)\s+(public\.)?invest_dossier_etapes/i.test(CODE), "jamais d'écriture dans invest_dossier_etapes");
});
test("2. contraintes : réponse dans la liste, datée, AVANT repondre_avant ; motif exigé pour « Pas pour moi » et dans la liste ; texte contrôlé ; « Autre » précisé ; réponse figée", () => {
  for (const re of [/check \(reponse is null or reponse in \('interesse', 'question', 'pas_pour_moi'\)\)/,
    /check \(\(reponse is null\) = \(repondu_le is null\)\)/,
    /invest_opportunite_envois_reponse_dans_delai check \(repondu_le is null or repondu_le <= repondre_avant\)/,
    /check \(\(reponse is not distinct from 'pas_pour_moi'\) = \(reponse_motif is not null\)\)/,
    /reponse_motif in \('budget', 'rentabilite', 'emplacement', 'travaux', 'type_bien', 'calendrier', 'autre'\)/,
    /reponse_texte is null or \(reponse is not null and public\.invest_reponse_texte_probleme\(reponse_texte\) is null\)/,
    /check \(reponse_motif is distinct from 'autre' or reponse_texte is not null\)/]) assert.match(CODE, re);
  assert.deepEqual(MOTIFS_PAS_POUR_MOI.map((m) => m.cle), ["budget", "rentabilite", "emplacement", "travaux", "type_bien", "calendrier", "autre"], "même liste que la base");
  assert.deepEqual(CHOIX_REPONSE.map((c) => c.cle), ["interesse", "question", "pas_pour_moi"]);
  assert.match(CODE, /raise exception 'Une réponse du client ne se modifie pas\.'/);
  assert.match(CODE, /when char_length\(p_texte\) > 500/);
  assert.equal(TEXTE_MAX, 500);
});
test("3. fonction de réponse : SECURITY DEFINER, search_path vide, client contrôlé AVANT toute lecture, envoi filtré sur le client connecté et verrouillé, délai et réponse unique vérifiés avant l'écriture", () => {
  assert.ok(REPONDRE.length > 2000, "fonction trouvée");
  assert.match(REPONDRE, /language plpgsql\s+volatile\s+security definer\s+set search_path = ''/);
  assert.match(REPONDRE, /v_client\s+uuid := public\.portail_client_id\(\);/);
  const refus = REPONDRE.indexOf("raise exception 'Accès refusé' using errcode = '42501'");
  assert.ok(refus > 0 && REPONDRE.indexOf("if v_client is null then") < refus);
  for (const apres of ["from public.invest_opportunite_envois", "from public.invest_dossiers", "insert into", "update public"]) assert.ok(REPONDRE.indexOf(apres) > refus, `${apres} après le contrôle`);
  assert.match(REPONDRE, /where id = p_envoi_id and client_id = v_client\s+for update;/, "envoi du client connecté seulement, verrouillé");
  const ecriture = REPONDRE.indexOf("insert into public.invest_mission_actions");
  for (const avant of ["v_envoi.statut <> 'envoyee'", "v_envoi.reponse is not null", "v_maintenant > v_envoi.repondre_avant", "v_reponse = 'pas_pour_moi' and v_motif is null", "public.invest_reponse_texte_probleme(v_texte)"])
    assert.ok(REPONDRE.indexOf(avant) > 0 && REPONDRE.indexOf(avant) < ecriture, `${avant} vérifié avant l'écriture`);
  assert.deepEqual([...REPONDRE.matchAll(/(insert into|update) public\.(\w+)/g)].map((m) => m[2]), ["invest_mission_actions", "invest_opportunite_envois", "invest_opportunite_evenements"]);
  assert.ok(!/\bexecute\s/i.test(REPONDRE), "aucun SQL dynamique");
  assert.ok(!/p_client|client_id\s*=\s*p_/.test(REPONDRE), "aucun identifiant de client reçu de l'écran");
  assert.match(REPONDRE, /visible_client, due_reminder_enabled,[\s\S]*?false, false,/, "tâche invisible du client, sans relance e-mail");
  assert.match(REPONDRE, /'invest_opportunite_envoi', v_envoi\.id::text, 'portail_reponse_proposition'/);
  assert.match(CODE, /create unique index invest_mission_actions_une_par_reponse\s+on public\.invest_mission_actions \(linked_entity_id\) where source_module = 'portail_reponse_proposition';/);
  assert.match(CODE, /revoke all on function public\.portail_repondre_proposition\(uuid, text, text, text\) from public, anon, authenticated;\s+grant execute on function public\.portail_repondre_proposition\(uuid, text, text, text\) to authenticated;/);
});
test("4. « Sans réponse » calculé à la lecture par UNE fonction, appelée avec now() par la vue client et la vue bureau ; aucune tâche planifiée", () => {
  const etat = fonction(CODE, "invest_etat_reponse_envoi");
  assert.match(etat, /language sql\s+immutable/);
  assert.match(etat, /when p_a <= p_repondre_avant then 'en_attente'\s+else 'sans_reponse'/);
  assert.equal((CODE.match(/public\.invest_etat_reponse_envoi\(e\.statut, e\.reponse, e\.repondre_avant, now\(\)\) as etat_reponse/g) || []).length, 2, "vue client + vue bureau");
  assert.ok(!/cron|pg_net|schedule/i.test(CODE), "aucune tâche planifiée");
});
test("5. vue client : mêmes colonnes que la tâche 9 dans le même ordre, plus 6 colonnes à la fin ; même filtre ; jamais la tâche ni le conseiller", () => {
  const vue = (CODE.match(/create or replace view public\.portail_propositions with \(security_barrier = true\) as([\s\S]*?);\s*\ncomment on view/) || [])[1] || "";
  const vue9 = (lire(PROPOSITIONS).replace(/--.*$/gm, "").match(/create view public\.portail_propositions with \(security_barrier = true\) as([\s\S]*?);\s*\ncomment on view/) || [])[1] || "";
  assert.ok(vue && vue9);
  const ajout = `,
    e.repondre_avant,
    public.invest_etat_reponse_envoi(e.statut, e.reponse, e.repondre_avant, now()) as etat_reponse,
    e.reponse,
    e.reponse_motif,
    e.reponse_texte,
    e.repondu_le
  from public.invest_opportunite_envois e`;
  assert.equal(vue.replace(ajout, "\n  from public.invest_opportunite_envois e"), vue9, "vue de la tâche 9 à l'identique, plus les 6 colonnes");
  assert.deepEqual([...COLONNES_REPONSE], ["repondre_avant", "etat_reponse", "reponse", "reponse_motif", "reponse_texte", "repondu_le"]);
  assert.ok(!/reponse_tache_id|envoye_par|responsable/.test(vue), "ni la tâche, ni l'auteur, ni le conseiller");
  assert.match(CODE, /revoke all on public\.portail_propositions from public, anon, authenticated;\s+grant select on public\.portail_propositions to authenticated;/);
  const bureau = (CODE.match(/create view public\.invest_opportunite_envois_suivi with \(security_invoker = true\) as([\s\S]*?);\s*\ncomment on view/) || [])[1] || "";
  assert.ok(bureau, "vue bureau security_invoker (droits de la table pour l'appelant)");
  assert.match(CODE, /revoke all on public\.invest_opportunite_envois_suivi from public, anon, authenticated;\s+grant select on public\.invest_opportunite_envois_suivi to authenticated;/);
});
test("6. aperçu : définition en service (tâche 9b) à l'identique, seule la lecture des propositions reçoit les 6 colonnes ; STABLE, admin contrôlé d'abord", () => {
  const corps9b = corpsApercu(lire(MEMOS).replace(/--.*$/gm, ""));
  const corps = corpsApercu(CODE);
  assert.ok(corps.includes(COLS_T10), "propositions lues avec l'état de la réponse");
  assert.equal(blancs(corps.replace(COLS_T10, COLS_T9)), blancs(corps9b), "aperçu de la tâche 9b, plus les colonnes");
  assert.match(CODE.slice(CODE.indexOf("create or replace function public.portail_apercu_client")), /language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.ok(!/\b(insert|update|delete)\b/i.test(corps), "lecture seule");
});
test("7. retour arrière : sauvegarde datée protégée AVANT toute suppression ; vue de la tâche 9 et aperçu de la tâche 9b restaurés à l'identique", () => {
  const ordre = ["create table if not exists public.invest_opportunite_envois_reponses_sauvegarde_20261210 as", "drop view public.portail_propositions;",
    "drop function if exists public.portail_repondre_proposition(uuid, text, text, text);", "drop column if exists reponse,"].map((t) => CODE_RB.indexOf(t));
  assert.ok(ordre.every((i) => i >= 0), `instructions : ${ordre}`);
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "sauvegarde d'abord");
  assert.match(CODE_RB, /alter table public\.invest_opportunite_envois_reponses_sauvegarde_20261210 enable row level security;/);
  assert.match(CODE_RB, /create policy profero_collaborateurs_seulement on public\.invest_opportunite_envois_reponses_sauvegarde_20261210 as restrictive/);
  const vue9 = (lire(PROPOSITIONS).match(/create view public\.portail_propositions with \(security_barrier = true\) as[\s\S]*?grant select on public\.portail_propositions to authenticated;/) || [])[0];
  assert.ok(vue9 && ROLLBACK.includes(vue9), "vue de la tâche 9 recopiée telle quelle");
  assert.equal(blancs(corpsApercu(CODE_RB)), blancs(corpsApercu(lire(MEMOS).replace(/--.*$/gm, ""))), "aperçu de la tâche 9b");
});

// ── 2. Banc réel (PGlite) : toutes les migrations portail ─────────────────────────────────────────
const M = ["supabase/migrations/20261001200000_portail_client_invest_lecture.sql", "supabase/migrations/20261001210000_portail_client_invest_documents.sql",
  "supabase/migrations/20261001220000_portail_client_invest_ecran.sql", "supabase/migrations/20261002180000_portail_client_invest_reponses.sql",
  "supabase/migrations/20261002200000_portail_client_invest_depots.sql", "supabase/migrations/20261209160000_portail_client_invest_apercu.sql",
  "supabase/migrations/20261209210000_portail_client_invest_conseiller.sql", "supabase/migrations/20261209220000_portail_client_invest_client_doit_agir.sql",
  "supabase/migrations/20261210090000_portail_client_invest_recherche.sql", "supabase/migrations/20261210120000_portail_client_invest_biens.sql",
  "supabase/migrations/20261130150000_invest_opportunites.sql", PROPOSITIONS, MEMOS];
const CB = "11111111-1111-1111-1111-1111111111b9", UB = "00000000-0000-0000-0000-0000000000b9";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const CONS = "00000000-0000-0000-0000-0000000000d1";
const DA = "22222222-2222-2222-2222-2222222222f1", DB = "22222222-2222-2222-2222-2222222222f3";
const BIEN = "33333333-3333-3333-3333-3333333333e1";
const OA = "44444444-4444-4444-4444-4444444444e1", OB = "44444444-4444-4444-4444-4444444444e2", VA = "55555555-5555-5555-5555-5555555555e1", VB = "55555555-5555-5555-5555-5555555555e2";
const E = { a: "66666666-6666-6666-6666-6666666666a1", b: "66666666-6666-6666-6666-6666666666b1", tard: "66666666-6666-6666-6666-6666666666b2", retire: "66666666-6666-6666-6666-6666666666b3" };
// Contenu figé d'une version validée (exemple issu des tests, données fictives).
const PUBLIQUES = { titre: "Immeuble fictif", accroche: "Accroche fictive", ville: "Villetest", secteur: "Centre", points_forts: [], risques: [], mentions: ["Mention fictive"], alertes: [],
  indicateurs: [{ libelle: "Rendement brut", texte: "6,0 %", nature: "estime" }], financement: [], logements: [] };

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
    -- Tâches : colonnes de la production utilisées par la fonction de réponse (description fidèle, 10/12/2026).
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
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');`);
  for (const f of M) await d.exec(lire(f));
  const P = JSON.stringify(PUBLIQUES).replace(/'/g, "''");
  await d.exec(`
    insert into public.utilisateurs (id, email, nom, role, actif) values ('${CONS}','cons.a@test.fr','Camille Conseil','commercial',true);
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, conseiller_id) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','actif',true,'${CONS}'), ('${DB}','${CB}','INV-B','Dossier fictif B','actif',true,null);
    insert into public.invest_dossier_etapes (dossier_id, etape, statut) values ('${DA}','recherche','en_cours'), ('${DB}','collecte','terminee');
    insert into public.invest_biens (id, adresse, ville, code_postal) values ('${BIEN}', '9 rue Fictive', 'Villetest', '99000');
    insert into public.invest_opportunites (id, bien_id, strategie, statut) values ('${OA}', '${BIEN}', 'locatif', 'en_commercialisation'), ('${OB}', '${BIEN}', 'locatif', 'en_commercialisation');
    insert into public.invest_opportunite_versions (id, opportunite_id, numero, donnees, donnees_publiques, validee_le, valide_jusquau) values
      ('${VA}', '${OA}', 1, '{}', '${P}'::jsonb, now(), current_date + 30), ('${VB}', '${OB}', 1, '{}', '${P}'::jsonb, now(), current_date + 30);
    update public.invest_opportunites set version_courante_id = '${VA}' where id = '${OA}';
    update public.invest_opportunites set version_courante_id = '${VB}' where id = '${OB}';
    -- Envois fictifs : A (client A, actif), B (client B, actif), tard (client B, envoyé il y a 4 jours), retire (client B, retiré).
    insert into public.invest_opportunite_envois (id, opportunite_id, version_id, client_id, statut, envoye_le, repondre_avant, envoye_par, retiree_le) values
      ('${E.a}', '${OA}', '${VA}', '${ID.cA}', 'envoyee', now(), now() + interval '72 hours', null, null),
      ('${E.b}', '${OA}', '${VA}', '${CB}', 'envoyee', now() - interval '1 hour', now() - interval '1 hour' + interval '72 hours', '${CONS}', null),
      ('${E.tard}', '${OB}', '${VB}', '${CB}', 'envoyee', now() - interval '4 days', now() - interval '4 days' + interval '72 hours', null, null),
      ('${E.retire}', '${OB}', '${VB}', '${CB}', 'retiree', now() - interval '2 hours', now() - interval '2 hours' + interval '72 hours', null, now());`);
  return d;
}
const repondre = (jt, envoi, reponse, motif = null, texte = null, role = "authenticated") =>
  sous(db, role, jt, `select public.portail_repondre_proposition($1, $2, $3, $4) as r`, [envoi, reponse, motif, texte]);
const taches = async (envoi) => (await db.query(`select count(*)::int as n from public.invest_mission_actions where source_module = 'portail_reponse_proposition' and linked_entity_id = $1`, [envoi])).rows[0].n;
const empreinte = async () => (await db.query(`select (select count(*)::int from public.invest_dossier_etapes) as etapes,
  (select md5(string_agg(to_jsonb(e)::text, '|' order by id)) from public.invest_dossier_etapes e) as h_etapes,
  (select md5(string_agg(to_jsonb(v)::text, '|' order by id)) from public.invest_opportunite_versions v) as h_versions,
  (select md5(string_agg(to_jsonb(e)::text, '|' order by id)) from (select id, opportunite_id, version_id, client_id, statut, envoye_le, repondre_avant from public.invest_opportunite_envois) e) as h_envois`)).rows[0];
let avant;

test("8. banc : migration appliquée par-dessus toutes les migrations portail ; aucune donnée existante modifiée ; protections de la table intactes", async () => {
  db = await base();
  avant = await empreinte();
  await db.exec(SQL);
  assert.deepEqual(await empreinte(), avant, "étapes, versions et envois intacts");
  const pol = (await db.query(`select policyname from pg_policies where tablename = 'invest_opportunite_envois' order by 1`)).rows.map((r) => r.policyname);
  assert.deepEqual(pol, ["invest_opportunite_envois_lecture", "profero_collaborateurs_seulement"]);
  const f = (await db.query(`select prosecdef, proconfig from pg_proc where proname = 'portail_repondre_proposition'`)).rows[0];
  assert.deepEqual([f.prosecdef, f.proconfig], [true, ['search_path=""']]);
  const cols = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'portail_propositions' order by ordinal_position`)).rows.map((r) => r.column_name);
  assert.deepEqual(cols, [...COLONNES_PROPOSITIONS, ...COLONNES_REPONSE]);
});
test("9. banc : le client répond à SON envoi → une tâche pour son conseiller ; un double appel est refusé et ne crée pas de seconde tâche", async () => {
  const r = await repondre(J.client, E.a, "interesse");
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.equal(r.rows[0].r.reponse, "interesse");
  const d = await repondre(J.client, E.a, "interesse");
  assert.equal(d.erreur?.code, "23505", "double clic refusé");
  assert.equal(await taches(E.a), 1, "une seule tâche");
  const t = (await db.query(`select a.etape, a.step_key, a.visible_client, a.due_reminder_enabled, a.status, a.responsable, a.responsable_id, a.dossier_id is null as sans_dossier, e.reponse_tache_id = a.id as reliee,
    a.due_date = (now() at time zone 'Europe/Paris')::date + 1 as echeance from public.invest_mission_actions a join public.invest_opportunite_envois e on e.id::text = a.linked_entity_id where e.id = $1`, [E.a])).rows[0];
  assert.deepEqual(t, { etape: "opportunites", step_key: "opportunites", visible_client: false, due_reminder_enabled: false, status: "a_faire", responsable: "Camille Conseil", responsable_id: CONS, sans_dossier: true, reliee: true, echeance: true });
  const s = await sous(db, "postgres", null, `insert into public.invest_mission_actions (client_id, step_key, step_label, action_title, source_module, linked_entity_id) values ($1, 'opportunites', 'Opportunités', 'doublon', 'portail_reponse_proposition', $2)`, [ID.cA, E.a]);
  assert.equal(s.erreur?.code, "23505", "une seconde tâche pour la même réponse est refusée par la base");
  assert.deepEqual((await sous(db, "authenticated", J.client, `select count(*)::int as n from public.portail_taches`)).rows[0], { n: 0 }, "tâche conseiller invisible du client");
});
test("10. banc : refus — envoi d'un autre client, délai dépassé, envoi retiré, deuxième réponse, motif absent ou inconnu, « Autre » sans précision, motif hors « Pas pour moi »", async () => {
  for (const [nom, jt, envoi, rep, motif, texte, code] of [
    ["envoi d'un autre client", J.client, E.b, "interesse", null, null, "P0002"],
    ["envoi inexistant", J.client, "66666666-6666-6666-6666-666666666699", "interesse", null, null, "P0002"],
    ["délai de 72 h dépassé", JB, E.tard, "interesse", null, null, "23514"],
    ["envoi retiré", JB, E.retire, "interesse", null, null, "23514"],
    ["deuxième réponse (autre choix)", J.client, E.a, "question", null, null, "23505"],
    ["« Pas pour moi » sans motif", JB, E.b, "pas_pour_moi", null, null, "22023"],
    ["motif inconnu", JB, E.b, "pas_pour_moi", "vendeur", null, "22023"],
    ["« Autre » sans précision", JB, E.b, "pas_pour_moi", "autre", "  ", "22023"],
    ["motif avec « Intéressé »", JB, E.b, "interesse", "budget", null, "22023"],
    ["réponse inconnue", JB, E.b, "oui", null, null, "22023"],
    ["envoi manquant", JB, null, "interesse", null, null, "22023"]]) {
    const r = await repondre(jt, envoi, rep, motif, texte);
    assert.equal(r.erreur?.code, code, `${nom} : ${r.erreur?.message || "accepté"}`);
  }
  assert.equal(await taches(E.b) + await taches(E.tard) + await taches(E.retire), 0, "aucune tâche créée par un refus");
});
test("11. banc : textes piégés refusés (e-mail, lien, site, téléphone, balise, caractère de contrôle, plus de 500 caractères) ; mêmes règles à l'écran", async () => {
  for (const t of ["écrivez-moi a.b@exemple.invalid", "voir https://exemple.invalid/x", "voir www.exemple.invalid", "voir monsite.fr svp", "appelez le 06 12 34 56 78", "+33612345678",
    "<script>alert(1)</script>", "texte\u0007bip", "a".repeat(501)]) {
    const r = await repondre(JB, E.b, "question", null, t);
    assert.equal(r.erreur?.code, "22023", `« ${t.slice(0, 30)} » : ${r.erreur?.message || "accepté"}`);
    assert.ok(problemeTexte(t), `écran : « ${t.slice(0, 30)} » signalé`);
    assert.equal(controlerReponse({ reponse: "question", texte: t }).ok, false);
  }
  for (const t of ["Je préfère un T3 proche de la gare, budget 250 000 €.", "Disponible le 12/01 après 18 h ?", "a".repeat(500)]) assert.equal(problemeTexte(t), null, `texte propre accepté : ${t.slice(0, 30)}`);
});
test("12. banc : visiteur, compte sans portail, compte sans population client, collaborateurs (admin, commercial) et jeton falsifié refusés comme client (42501) ; écriture directe refusée", async () => {
  for (const [nom, role, jt] of [["visiteur (anon)", "anon", { role: "anon" }], ["compte sans portail", "authenticated", jeton("00000000-0000-0000-0000-0000000000ee", "x@exemple.fr", "client_invest")],
    ["compte sans population", "authenticated", J.libre], ["administrateur", "authenticated", J.admin], ["commercial", "authenticated", J.commercial],
    ["commercial étiqueté client", "authenticated", J.commercialFalsifie]]) {
    const r = await repondre(jt, E.b, "interesse", null, null, role);
    assert.equal(r.erreur?.code, "42501", `${nom} : ${r.erreur?.message || "accepté"}`);
  }
  for (const jt of [J.admin, JB]) {
    const r = await sous(db, "authenticated", jt, `update public.invest_opportunite_envois set reponse = 'interesse', repondu_le = now() where id = $1`, [E.b]);
    assert.equal(r.erreur?.code, "42501", "aucune écriture directe dans la table");
  }
  const tard = await sous(db, "postgres", null, `update public.invest_opportunite_envois set reponse = 'interesse', repondu_le = now() where id = $1`, [E.tard]);
  assert.equal(tard.erreur?.code, "23514", "même le propriétaire ne peut pas dater une réponse après le délai (contrainte)");
  const fige = await sous(db, "postgres", null, `update public.invest_opportunite_envois set reponse = 'question' where id = $1`, [E.a]);
  assert.equal(fige.erreur?.code, "23514", "une réponse donnée ne se modifie pas (déclencheur)");
});
test("13. banc : « Pas pour moi » avec motif « Autre » et précision ; responsable = auteur de l'envoi quand le dossier n'a pas de conseiller ; échéance à 3 jours", async () => {
  const r = await repondre(JB, E.b, "pas_pour_moi", "autre", "  Je cherche plutôt un T3.  ");
  assert.equal(r.erreur, null, r.erreur?.message);
  const l = (await db.query(`select reponse, reponse_motif, reponse_texte from public.invest_opportunite_envois where id = $1`, [E.b])).rows[0];
  assert.deepEqual(l, { reponse: "pas_pour_moi", reponse_motif: "autre", reponse_texte: "Je cherche plutôt un T3." });
  const t = (await db.query(`select responsable_id, due_date = (now() at time zone 'Europe/Paris')::date + 3 as echeance, commentaire from public.invest_mission_actions where linked_entity_id = $1`, [E.b])).rows[0];
  assert.deepEqual([t.responsable_id, t.echeance], [CONS, true]);
  assert.match(t.commentaire, /Message du client : Je cherche plutôt un T3\./);
  assert.equal(await taches(E.b), 1);
  const ev = (await db.query(`select count(*)::int as n from public.invest_opportunite_evenements where type = 'reponse_client'`)).rows[0].n;
  assert.equal(ev, 2, "journal de l'opportunité");
});
test("14. banc : états lus à la lecture — répondue, « Sans réponse » après le délai, en attente ; retiré invisible ; chaque client ne voit que ses propositions", async () => {
  const lu = async (jt) => (await sous(db, "authenticated", jt, `select id, etat_reponse, reponse, reponse_motif, repondre_avant is not null as delai from public.portail_propositions order by envoye_le desc`)).rows;
  assert.deepEqual(await lu(JB), [{ id: E.b, etat_reponse: "repondue", reponse: "pas_pour_moi", reponse_motif: "autre", delai: true }, { id: E.tard, etat_reponse: "sans_reponse", reponse: null, reponse_motif: null, delai: true }]);
  assert.deepEqual((await lu(J.client)).map((x) => [x.id, x.etat_reponse]), [[E.a, "repondue"]]);
  await db.query(`insert into public.invest_opportunite_envois (opportunite_id, version_id, client_id, envoye_le, repondre_avant) values ($1, $2, $3, now(), now() + interval '72 hours')`, [OB, VB, ID.cA]);
  assert.deepEqual((await lu(J.client)).map((x) => x.etat_reponse).sort(), ["en_attente", "repondue"]);
  for (const jt of [J.admin, J.commercial, J.libre]) assert.equal((await sous(db, "authenticated", jt, `select count(*)::int as n from public.portail_propositions`)).rows[0].n, 0);
  assert.equal((await sous(db, "anon", { role: "anon" }, `select 1 from public.portail_propositions`)).erreur?.code, "42501");
  const etat = async (s, r, a, t) => (await db.query(`select public.invest_etat_reponse_envoi($1, $2, $3::timestamptz, $4::timestamptz) as e`, [s, r, a, t])).rows[0].e;
  assert.equal(await etat("envoyee", null, "2026-12-13T10:00:00Z", "2026-12-13T10:00:00Z"), "en_attente", "jusqu'à l'échéance incluse");
  assert.equal(await etat("envoyee", null, "2026-12-13T10:00:00Z", "2026-12-13T10:00:01Z"), "sans_reponse");
  assert.equal(await etat("retiree", null, "2026-12-13T10:00:00Z", "2026-12-12T10:00:00Z"), "retiree");
  assert.equal(await etat("envoyee", "bizarre", "2026-12-13T10:00:00Z", "2026-12-12T10:00:00Z"), "inconnu", "valeur imprévue : inconnu, jamais en attente");
  assert.equal(await etat("autre", null, null, "2026-12-12T10:00:00Z"), "inconnu");
});
test("15. banc : vue bureau — même état que le client ; lue par le bureau autorisé, rien pour un client ni un collaborateur sans accès, refusée au visiteur", async () => {
  const b = (await sous(db, "authenticated", J.commercial, `select id, etat_reponse, titre from public.invest_opportunite_envois_suivi order by id`)).rows;
  const attendu = { [E.a]: "repondue", [E.b]: "repondue", [E.tard]: "sans_reponse", [E.retire]: "retiree" };
  for (const [id, e] of Object.entries(attendu)) assert.equal(b.find((x) => x.id === id)?.etat_reponse, e, `envoi ${id}`);
  assert.ok(b.every((x) => x.titre === "Immeuble fictif"));
  for (const jt of [J.client, JB, J.ouvrier]) assert.equal((await sous(db, "authenticated", jt, `select count(*)::int as n from public.invest_opportunite_envois_suivi`)).rows[0]?.n ?? 0, 0);
  assert.equal((await sous(db, "anon", { role: "anon" }, `select 1 from public.invest_opportunite_envois_suivi`)).erreur?.code, "42501");
});
test("16. banc : aperçu admin IDENTIQUE à l'écran de chacun des deux clients (propositions et état de la réponse)", async () => {
  const lecture = `select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]'::jsonb) as v from (select ${COLS_T10} from public.portail_propositions v) x`;
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = (await sous(db, "authenticated", jt, lecture)).rows[0].v;
    const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [client]);
    assert.equal(ap.erreur, null, ap.erreur?.message);
    assert.deepEqual(ap.rows[0].v.propositions, vu, `client ${client}`);
    const p = propsApercu({ data: ap.rows[0].v, error: null });
    assert.equal(p.espace.propositions.etat, "ok");
    assert.ok(p.espace.propositions.lignes.every((l) => "etat_reponse" in l));
  }
  assert.equal((await sous(db, "authenticated", J.client, `select public.portail_apercu_client($1)`, [ID.cA])).erreur?.code, "42501", "aperçu refusé au client");
});
test("17. banc : invest_dossier_etapes jamais touchée ; retour arrière : réponses sauvegardées, vue de la tâche 9, aperçu égal à l'écran du client", async () => {
  const apres = await empreinte();
  assert.deepEqual([apres.etapes, apres.h_etapes, apres.h_versions], [avant.etapes, avant.h_etapes, avant.h_versions], "étapes et versions intactes");
  await db.exec(ROLLBACK);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_envois_reponses_sauvegarde_20261210`)).rows[0].n, 2, "réponses sauvegardées");
  const cols = (await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'portail_propositions' order by ordinal_position`)).rows.map((r) => r.column_name);
  assert.deepEqual(cols, [...COLONNES_PROPOSITIONS]);
  assert.equal((await db.query(`select to_regclass('public.invest_opportunite_envois_suivi') as v`)).rows[0].v, null);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname in ('portail_repondre_proposition', 'invest_etat_reponse_envoi', 'invest_reponse_texte_probleme')`)).rows[0].n, 0);
  const lecture = `select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]'::jsonb) as v from (select ${COLS_T9} from public.portail_propositions v) x`;
  const vu = (await sous(db, "authenticated", JB, lecture)).rows[0].v;
  assert.deepEqual((await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [CB])).rows[0].v.propositions, vu);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_mission_actions where source_module = 'portail_reponse_proposition'`)).rows[0].n, 2, "tâches du bureau conservées");
});

// ── 3. Logique pure ───────────────────────────────────────────────────────────────────────────────
test("18. états côté client : en attente (avec la date), répondue (choix, motif, message), sans réponse, inconnu, base pas à jour ; jamais un état inventé", () => {
  const base = { id: "e1", repondre_avant: "2026-12-13T13:05:00Z" };
  const a = etatReponseClient({ ...base, etat_reponse: "en_attente", reponse: null });
  assert.deepEqual([a.etat, a.peutRepondre], ["en_attente", true]);
  assert.equal(a.texte, "Merci de répondre avant le 13/12/2026 à 14 h 05.");
  const r = etatReponseClient({ ...base, etat_reponse: "repondue", reponse: "pas_pour_moi", reponse_motif: "emplacement", reponse_texte: "Trop loin.", repondu_le: "2026-12-11T08:00:00Z" });
  assert.deepEqual([r.etat, r.peutRepondre, r.titre, r.message], ["repondue", false, "Votre réponse : Pas pour moi — L'emplacement ne me convient pas", "Trop loin."]);
  assert.match(r.texte, /^Envoyée le 11\/12\/2026 à 09 h 00\./);
  const s = etatReponseClient({ ...base, etat_reponse: "sans_reponse" });
  assert.deepEqual([s.etat, s.peutRepondre, s.titre, s.texte], ["sans_reponse", false, "Sans réponse", TEXTES_REPONSE.sansReponse]);
  for (const l of [{ ...base, etat_reponse: "bizarre" }, { ...base, etat_reponse: null }, { ...base, etat_reponse: "repondue", reponse: "peut-etre" }])
    assert.deepEqual([etatReponseClient(l).etat, etatReponseClient(l).peutRepondre], ["inconnu", false], JSON.stringify(l));
  const i = etatReponseClient({ ...base });
  assert.deepEqual([i.etat, i.peutRepondre, i.texte], ["indisponible", false, TEXTES_REPONSE.indisponible], "base pas à jour : jamais « en attente »");
});
test("19. bureau : une seule phrase pour la fiche opportunité et la fiche client (choix, motif, message, date ; en attente avec la date ; sans réponse ; retirée ; inconnu ; base pas à jour)", () => {
  const b = { repondre_avant: "2026-12-13T13:05:00Z" };
  assert.deepEqual(resumeReponseBureau({ ...b, etat_reponse: "repondue", reponse: "interesse", repondu_le: "2026-12-11T08:00:00Z" }),
    { etat: "repondue", libelle: "Intéressé", detail: "Réponse du client le 11/12/2026 à 09 h 00 · tâche créée pour le conseiller", message: null, ton: "ok" });
  const p = resumeReponseBureau({ ...b, etat_reponse: "repondue", reponse: "pas_pour_moi", reponse_motif: "budget", reponse_texte: "Trop cher", repondu_le: "2026-12-11T08:00:00Z" });
  assert.deepEqual([p.libelle, p.message], ["Pas pour le client — Au-dessus de mon budget", "Trop cher"]);
  assert.equal(resumeReponseBureau({ ...b, etat_reponse: "en_attente" }).libelle, "En attente (répondre avant le 13/12/2026 à 14 h 05)");
  assert.equal(resumeReponseBureau({ ...b, etat_reponse: "sans_reponse" }).libelle, "Sans réponse");
  assert.equal(resumeReponseBureau({ ...b, etat_reponse: "retiree" }).etat, "retiree");
  assert.equal(resumeReponseBureau({ ...b, etat_reponse: "xyz" }).etat, "inconnu");
  assert.equal(resumeReponseBureau({ ...b }).etat, "indisponible");
  assert.equal(libelleMotif("calendrier"), "Ce n'est pas le bon moment pour moi");
  assert.equal(dateHeureFr("pas une date"), "");
});
test("20. contrôle avant envoi (mêmes règles que la base) et messages d'erreur clairs", () => {
  assert.deepEqual(controlerReponse({ reponse: "interesse" }), { ok: true, envoi: { reponse: "interesse", motif: null, texte: null } });
  assert.equal(controlerReponse({ reponse: "pas_pour_moi" }).ok, false);
  assert.equal(controlerReponse({ reponse: "pas_pour_moi", motif: "autre", texte: " " }).ok, false);
  assert.equal(controlerReponse({ reponse: "interesse", motif: "budget" }).ok, false);
  assert.equal(controlerReponse({ reponse: "peut-etre" }).ok, false);
  assert.deepEqual(controlerReponse({ reponse: "pas_pour_moi", motif: "travaux", texte: "  Trop lourd  " }).envoi, { reponse: "pas_pour_moi", motif: "travaux", texte: "Trop lourd" });
  assert.match(messageErreurReponse({ code: "42501", message: "Accès refusé" }), /Reconnectez-vous/);
  assert.equal(messageErreurReponse({ code: "23514", message: "Le délai de réponse de 3 jours est dépassé : votre conseiller reviendra vers vous." }), "Le délai de réponse de 3 jours est dépassé : votre conseiller reviendra vers vous.");
  assert.equal(messageErreurReponse({ code: "PGRST202", message: "Could not find the function public.portail_repondre_proposition" }), TEXTES_REPONSE.indisponible);
  assert.match(messageErreurReponse({ code: "XX000", message: "panne interne détaillée" }), /n'a pas pu être enregistrée/, "erreur technique jamais recopiée telle quelle");
  for (const f of ["src/Portail/reponsePropositionVue.mjs"]) {
    const code = lire(f).replace(/\/\/.*$/gm, "");
    assert.ok(!/\bimport\b|supabase|fetch\(|Date\.now|new Date\(\)/.test(code), `${f} : module pur, sans import ni horloge`);
  }
  assert.equal(lire("src/Portail/reponsePropositionVue.js").trim(), 'export * from "./reponsePropositionVue.mjs";');
});

// ── 4. Écran (rendu réel, bundle esbuild sans supabase) ───────────────────────────────────────────
const require = createRequire(import.meta.url);
const cache = join(racine, "node_modules", ".cache", "verif-portail-reponse-proposition");
async function construire(entree, nom, bouchons = false) {
  const esbuild = require("esbuild");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, `${nom}-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [join(racine, entree)], outfile: sortie, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", loader: { ".js": "jsx" }, packages: "external", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], logLevel: "silent", // comme verif-portail-ecran
    plugins: bouchons ? [{ name: "bouchons", setup(b) {
      b.onResolve({ filter: /\/supabase$/ }, () => ({ path: "supabase", namespace: "bouchon" }));
      b.onLoad({ filter: /.*/, namespace: "bouchon" }, () => ({ loader: "js", contents: `export const supabase = new Proxy({}, { get() { throw new Error("appel à la base pendant l'affichage"); } });` }));
    } }] : [] });
  return import(`file://${sortie.replace(/\\/g, "/")}`);
}
const visible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
// Exemple issu des tests, données fictives.
const LIGNE = { id: "e1", envoye_le: "2026-12-10T13:05:00Z", titre: "Immeuble fictif", ville: "Villetest", indicateurs: [], financement: [], logements: [], points_forts: [], risques: [], mentions: [],
  valide_jusquau: "2027-01-10", repondre_avant: "2026-12-13T13:05:00Z", etat_reponse: "en_attente", reponse: null, reponse_motif: null, reponse_texte: null, repondu_le: null };
let ecran = null;
test("21. écran client : trois boutons, puis confirmation (motifs pour « Pas pour moi ») ; aperçu : l'état seul, AUCUN bouton ni champ ; états lisibles ; aucun mot interdit", async () => {
  const M = await construire("src/Portail/ReponsePropositionEcran.jsx", "reponse");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const r = (p) => renderToStaticMarkup(React.createElement(M.default, p)).replace(/&#x27;/g, "'");
  ecran = { M, r };
  const onRepondre = async () => ({ ok: true });
  const choix = r({ ligne: LIGNE, onRepondre });
  assert.deepEqual([...choix.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]), ["Intéressé", "J'ai une question", "Pas pour moi"]);
  assert.ok(choix.includes("Merci de répondre avant le 13/12/2026 à 14 h 05."));
  const conf = r({ ligne: LIGNE, onRepondre, initial: { etape: "confirmation", reponse: "pas_pour_moi" } });
  assert.equal((conf.match(/type="radio"/g) || []).length, MOTIFS_PAS_POUR_MOI.length, "un choix par motif");
  assert.ok(conf.includes("Confirmer ma réponse") && conf.includes("Annuler") && conf.includes(`maxLength="${TEXTE_MAX}"`) && conf.includes(TEXTES_REPONSE.unique));
  const err = r({ ligne: LIGNE, onRepondre, initial: { etape: "confirmation", reponse: "question", erreur: "Le délai de réponse de 3 jours est dépassé : votre conseiller reviendra vers vous." } });
  assert.match(err, /role="alert"[^>]*>Le délai de réponse/);
  for (const [nom, l] of [["en attente", LIGNE], ["répondue", { ...LIGNE, etat_reponse: "repondue", reponse: "question", reponse_texte: "Quel quartier ?", repondu_le: "2026-12-11T08:00:00Z" }],
    ["sans réponse", { ...LIGNE, etat_reponse: "sans_reponse" }], ["inconnu", { ...LIGNE, etat_reponse: "???" }], ["base pas à jour", { id: "e1" }]]) {
    const ap = r({ ligne: l, lectureSeule: true, onRepondre });
    assert.ok(!/<button|<input|<textarea/.test(ap), `aperçu ${nom} : aucun bouton ni champ`);
    const cl = r({ ligne: l, onRepondre });
    if (nom !== "en attente") assert.ok(!/<button/.test(cl), `${nom} : plus de bouton pour le client`);
    assert.deepEqual(motsInterditsTrouves(visible(cl) + visible(ap)), [], `${nom} : mot interdit`);
  }
  assert.ok(r({ ligne: LIGNE, lectureSeule: true }).includes(TEXTES_REPONSE.apercu));
  assert.ok(r({ ligne: { ...LIGNE, etat_reponse: "sans_reponse" } }).includes(TEXTES_REPONSE.sansReponse));
  assert.ok(r({ ligne: { id: "e1" }, onRepondre }).includes(TEXTES_REPONSE.indisponible), "base pas à jour : message, pas de bouton");
  assert.ok(r({ ligne: { ...LIGNE, etat_reponse: "repondue", reponse: "interesse", repondu_le: "2026-12-11T08:00:00Z" } }).includes("Votre réponse : Intéressé"));
  assert.ok(r({ ligne: LIGNE, onRepondre, initial: { envoye: true } }).includes(TEXTES_REPONSE.merci));
});
test("22. carte complète (PortailEcran) : le bloc réponse est sous chaque proposition ; client = boutons, aperçu en lecture seule = aucun bouton d'écriture", async () => {
  const P = await construire("src/Portail/PortailEcran.jsx", "ecran");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const S = (l) => etatSection({ data: l, error: null });
  const espace = { client: { prenom: "Alice" }, dossiers: S([]), etapes: S([]), taches: S([]), documents: S([]), evenements: S([]), conseiller: S([]), recherche: S([]), biens: S([]),
    propositions: S([LIGNE, { ...LIGNE, id: "e2", envoye_le: "2026-12-01T10:00:00Z", etat_reponse: "sans_reponse" }]), memorandums: [] };
  const rendu = (lectureSeule) => renderToStaticMarkup(React.createElement(P.EspaceClientEcran, { espace, infos: { etat: "pret", reponses: {}, connu: {}, telephone: "" },
    pieces: { etat: "pret", demandees: [], depots: [] }, aujourdhui: "2026-12-10", lectureSeule, actions: { repondreProposition: async () => ({ ok: true }) } })).replace(/&#x27;/g, "'");
  const client = rendu(false), apercu = rendu(true);
  assert.equal((client.match(/data-reponse="/g) || []).length, 2, "un bloc par proposition");
  assert.ok(client.includes(">Intéressé</button>") && client.includes(">Pas pour moi</button>"));
  assert.ok(!apercu.includes(">Intéressé</button>") && !/<button(?![^>]*role="tab")[^>]*>(Intéressé|J'ai une question|Pas pour moi|Confirmer)/.test(apercu), "aperçu sans bouton de réponse");
  assert.ok(apercu.includes("Sans réponse") && client.includes("Sans réponse"));
  assert.match(P.CSS_ESPACE, /\.pc-rep-boutons \.pc-btn\{width:100%;min-height:48px\}/, "téléphone d'abord : boutons pleine largeur, 48 px");
});
test("23. bureau : la fiche opportunité et la fiche client affichent la MÊME phrase (même composant, même vue) ; quatre états du bloc fiche client ; aucun recalcul de délai", async () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { border: "#ddd", text: "#111", textMuted: "#666" };
  const L = await construire("src/Invest/opportunites/LigneReponseClient.jsx", "ligne");
  const F = await construire("src/Invest/crm/PropositionsEnvoyeesClient.jsx", "fiche", true);
  const envoi = { id: "e1", client_id: "c1", statut: "envoyee", envoye_le: "2026-12-10T13:05:00Z", repondre_avant: "2026-12-13T13:05:00Z", titre: "Immeuble fictif",
    etat_reponse: "repondue", reponse: "pas_pour_moi", reponse_motif: "budget", reponse_texte: "Trop cher pour moi", repondu_le: "2026-12-11T08:00:00Z" };
  const ligne = renderToStaticMarkup(React.createElement(L.default, { T, envoi }));
  const fiche = renderToStaticMarkup(React.createElement(F.PropositionsEnvoyeesVue, { T, lecture: { etat: "pret", envois: [envoi] } }));
  assert.ok(fiche.includes(ligne), "fiche client = même rendu que la fiche opportunité");
  assert.ok(visible(ligne).includes("Pas pour le client — Au-dessus de mon budget") && visible(ligne).includes("Trop cher pour moi") && visible(ligne).includes("11/12/2026 à 09 h 00"));
  const attente = renderToStaticMarkup(React.createElement(F.PropositionsEnvoyeesVue, { T, lecture: { etat: "pret", envois: [{ ...envoi, etat_reponse: "en_attente", reponse: null }] } }));
  assert.ok(visible(attente).includes("En attente (répondre avant le 13/12/2026 à 14 h 05)"));
  for (const [etat, texte] of [["chargement", "Lecture des propositions envoyées…"], ["erreur", "lecture impossible"], ["indisponible", "pas encore disponibles"]]) {
    const h = renderToStaticMarkup(React.createElement(F.PropositionsEnvoyeesVue, { T, lecture: { etat } }));
    assert.ok(h.includes(texte), `${etat} : ${texte}`);
  }
  assert.ok(renderToStaticMarkup(React.createElement(F.PropositionsEnvoyeesVue, { T, lecture: { etat: "pret", envois: [] } })).includes("Aucune proposition"));
  const section = sansCommentaires(lire("src/Invest/opportunites/EnvoiClientOpportunite.jsx")), acces = lire("src/Invest/opportunites/envoiClientSupabase.js");
  assert.match(section, /<LigneReponseClient T=\{T\} envoi=\{bruts\.get\(l\.id\)\} \/>/);
  assert.match(acces, /from\("invest_opportunite_envois_suivi"\)\.select\(COLONNES_SUIVI_ENVOIS\)\s+\.eq\("opportunite_id", opportuniteId\)/);
  assert.match(acces, /from\("invest_opportunite_envois_suivi"\)\.select\(COLONNES_SUIVI_ENVOIS\)\s+\.eq\("client_id", clientId\)/);
  for (const f of ["src/Invest/opportunites/LigneReponseClient.jsx", "src/Invest/crm/PropositionsEnvoyeesClient.jsx", "src/Invest/opportunites/EnvoiClientOpportunite.jsx"])
    assert.ok(!/Date\.now|new Date\(\)|72 \* 3600|259200/.test(sansCommentaires(lire(f))), `${f} : aucun calcul de délai`);
  // Projet fiche-client-salesforce, tâche 7 : bloc de l'ancien onglet Suivi, désormais dans la relation client de l'onglet Dossier.
  assert.match(sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx")), /onglet === "dossier" && \(\s*<div id="fiche-relation"[\s\S]*?<PropositionsEnvoyeesClient T=\{T\} clientId=\{clientId\} rev=\{rev\} \/>/);
});

// ── 5. Code et branchement ────────────────────────────────────────────────────────────────────────
test("24. le client écrit seulement par la fonction de la base, sans identifiant de client ; l'écran lit l'état de la base ; base pas à jour = colonnes de la tâche 9 relues", () => {
  const hook = sansCommentaires(lire("src/Portail/MesPropositions.jsx"));
  assert.deepEqual([...hook.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]), ["portail_repondre_proposition"]);
  assert.match(hook, /\{ p_envoi_id: envoiId, p_reponse: reponse, p_motif: motif, p_texte: texte \}/);
  assert.ok(!/\.(from|insert|update|upsert|delete)\(|client_id|functions\.|mail/i.test(hook), "aucune autre lecture ni écriture, aucun e-mail");
  const portail = lire("src/Portail/PortailClient.jsx");
  const m = portail.match(/lire\("portail_propositions", "([^"]+)"\)\.order\("envoye_le", \{ ascending: false \}\)/);
  assert.deepEqual(m[1].split(","), [...COLONNES_PROPOSITIONS, ...COLONNES_REPONSE]);
  assert.match(portail, /const COLONNES_PROPOSITIONS_T9 = "([^"]+)"/);
  assert.deepEqual(portail.match(/const COLONNES_PROPOSITIONS_T9 = "([^"]+)"/)[1].split(","), [...COLONNES_PROPOSITIONS]);
  assert.match(portail, /useReponsesPropositions\(charger\)/);
  assert.match(sansCommentaires(lire("src/Portail/PortailEcran.jsx")), /<ReponseProposition ligne=\{brute\(p\.id\)\} lectureSeule=\{lectureSeule\} onRepondre=\{lectureSeule \? undefined : onRepondre\}( conseiller=\{conseiller\})? \/>/); // tâche 11
  assert.match(lire("src/Invest/crm/ApercuClient.jsx"), /lectureSeule=\{true\} actions=\{\{\}\}/, "aperçu : aucune action");
});
test("25. branché : workflow (script et déclencheurs), journal des mises à jour (juste au-dessus de la tâche 9b)", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-reponse-proposition\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  const j = lire("src/Renovation/journalMaj.js");
  const i10 = j.indexOf("Portail client Invest : le client répond à une proposition"), i9b = j.indexOf("Portail client Invest : photos et mémorandum dans les propositions");
  assert.ok(i10 > 0 && i9b > i10, "entrée juste au-dessus de la tâche 9b");
  assert.ok(j.slice(i10, i9b).split("titre:").length === 2, "aucune autre entrée entre les deux");
});

await lancer();
