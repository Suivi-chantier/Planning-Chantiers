#!/usr/bin/env node
// Vérifie la tâche 5c du projet lancement-portail-client : mot d'accueil du conseiller (amélioration U4).
//   - module pur motAccueil.mjs : texte proposé (prénom mis en forme, conseiller nommé, vouvoiement, 4 à 6
//     lignes, rien d'interne), même règle de texte que l'espace client et la base, décision « une seule
//     fois » (fil encore vide), états du bloc au bureau ;
//   - fonction Edge portail-inviter-client : texte vérifié AVANT toute création de compte, enregistré APRÈS
//     l'ouverture de l'accès et AVANT l'e-mail, une seule écriture de plus, aucun e-mail ni appel de plus,
//     contrôles d'accès inchangés, échec du mot d'accueil = invitation quand même ;
//   - écran du bureau : champ modifiable, aperçu par la MÊME carte « Messages » que l'espace client (lecture
//     seule), aucune écriture depuis l'écran ;
//   - sur un VRAI PostgreSQL (PGlite) chargé des migrations du fil (tâche 12) et de l'alerte (tâche 13) :
//     la ligne préparée par la fonction est acceptée telle quelle (droits du service_role), le client la voit
//     signée de son conseiller et marquée « Nouveau », aucune notification au bureau, un second passage ne
//     l'ajoute pas, un autre client ne la voit pas, le client peut y répondre.
// Données : exemple issu des tests, données fictives (aucune donnée réelle, aucun e-mail, aucun compte).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-mot-accueil.mjs
import assert from "node:assert/strict";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  motAccueilParDefaut, problemeMotAccueil, nettoyerMotAccueil, longueurMotAccueil, decisionMotAccueil, etatMotAccueil,
  resultatMotAccueil, RESULTATS_MOT_ACCUEIL, TEXTES_MOT_ACCUEIL, MOT_ACCUEIL_MAX,
} from "../supabase/functions/portail-inviter-client/motAccueil.mjs";
import { choisirConseillerDossier, conseillerInvitation } from "../supabase/functions/portail-inviter-client/invitation.mjs";
import { problemeMessage, nettoyerMessage, filMessages, sectionMessages, MESSAGE_MAX } from "../src/Portail/messagesVue.mjs";
import { nomAffiche } from "../src/Portail/portailVue.mjs";

const { test, lancer } = lanceur();
const FN = lire("supabase/functions/portail-inviter-client/index.ts");
const MOD = lire("supabase/functions/portail-inviter-client/motAccueil.mjs");
const UI = lire("src/Invest/crm/AccesPortail.jsx");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const i = (t) => FN.indexOf(t);
const CONSEILLERE = "Camille Exemple"; // conseillère fictive
const DEFAUT = motAccueilParDefaut({ prenom: "FRANÇOIS", nom: "EXEMPLE", conseiller: CONSEILLERE });

// ── 1. Module pur ───────────────────────────────────────────────────────────────────────────────
test("1. texte proposé : prénom mis en forme comme l'espace client, conseiller nommé, chaleureux, vouvoiement, 4 à 6 lignes", () => {
  const lignes = DEFAUT.split("\n").filter((l) => l.trim());
  assert.equal(lignes[0], `Bonjour ${nomAffiche("FRANÇOIS")},`);
  assert.equal(lignes[0], "Bonjour François,");
  assert.match(DEFAUT, /Je suis Camille Exemple, votre conseiller Profero Invest\. Bienvenue dans votre espace client !/);
  assert.match(DEFAUT, /Répondez-moi simplement ici : je vous réponds sous 72 h ouvrées\./, "invite à répondre, engagement 72 h ouvrées");
  assert.equal(lignes[lignes.length - 1], "Camille", "signé du prénom du conseiller");
  const corps = lignes.slice(1, -2);
  assert.ok(corps.length >= 3 && corps.length <= 4, `corps de 3 à 4 phrases (${corps.length})`);
  assert.ok(lignes.length >= 4 && lignes.length <= 8, `${lignes.length} lignes`);
  assert.ok(/vous/.test(DEFAUT) && !/(?<!\p{L})(tu|ton|ta|tes|toi)(?!\p{L})/iu.test(DEFAUT), "vouvoiement");
  for (const interdit of ["honoraires", "note interne", "urgence", "urgent", "vendeur", "agence", "prix négocié", "balle", "bloquée", "préconisation", "@", "http"]) assert.ok(!DEFAUT.toLowerCase().includes(interdit), interdit);
  assert.equal(problemeMotAccueil(DEFAUT), null);
  assert.equal(problemeMessage(DEFAUT), null, "accepté par la règle de l'espace client (donc de la base)");
  assert.match(motAccueilParDefaut({ prenom: "", nom: "MARTIN", conseiller: CONSEILLERE }), /^Bonjour Martin,\n/);
  assert.match(motAccueilParDefaut({ conseiller: CONSEILLERE }), /^Bonjour,\n/);
  assert.equal(motAccueilParDefaut({ prenom: "Alice", conseiller: "" }), "", "sans conseiller : aucun texte inventé");
  assert.equal(motAccueilParDefaut({ prenom: "Alice", conseiller: "Dominique" }).split("\n").pop(), "Dominique");
});
test("2. règle du texte : copie fidèle de celle de l'espace client (même résultat, mêmes phrases), bornes identiques", () => {
  assert.equal(MOT_ACCUEIL_MAX, MESSAGE_MAX);
  const corpus = ["", "   ", "\n\n", "Bonjour", " Bonjour \r\n à vous \n", "a".repeat(2000), "a".repeat(2001), "😀".repeat(2000), "😀".repeat(2001), "<b>gras</b>", "x > y",
    "tab\tici", "nul\x01", "invisible​", "sens‮", "bom﻿", "écrivez à camille@exemple.fr", "voir https://x.fr", "www.exemple", "site exemple.com", "exemple.com.",
    "Profero Invest. Bienvenue", "rappelez-moi au 06 12 34 56 78", "72 h ouvrées", "fin.fr", DEFAUT, null, undefined, 42];
  for (const t of corpus) {
    assert.equal(problemeMotAccueil(t), problemeMessage(t), JSON.stringify(t));
    assert.equal(nettoyerMotAccueil(t), nettoyerMessage(t), JSON.stringify(t));
  }
  assert.equal(longueurMotAccueil("😀é"), 2);
});
test("3. décision : une seule fois (fil vide), jamais sans conseiller, jamais un texte refusé, jamais à l'aveugle", () => {
  const base = { texte: DEFAUT, clientId: "c1", conseillerId: "u1", messagesExistants: 0 };
  assert.deepEqual(decisionMotAccueil(base), { action: "inserer", ligne: { client_id: "c1", auteur: "profero", auteur_utilisateur_id: "u1", texte: DEFAUT } });
  assert.deepEqual(Object.keys(decisionMotAccueil(base).ligne).sort(), ["auteur", "auteur_utilisateur_id", "client_id", "texte"], "aucune marque de lecture ni d'alerte posée");
  assert.equal(decisionMotAccueil({ ...base, texte: `  \r\n${DEFAUT}\n ` }).ligne.texte, DEFAUT, "texte nettoyé comme la base");
  assert.deepEqual(decisionMotAccueil({ ...base, messagesExistants: 1 }), { action: "ignorer", statut: "deja_echanges" }, "renvoyer un lien : pas de doublon");
  assert.deepEqual(decisionMotAccueil({ ...base, messagesExistants: 7 }), { action: "ignorer", statut: "deja_echanges" });
  assert.deepEqual(decisionMotAccueil({ ...base, messagesExistants: null }), { action: "ignorer", statut: "fil_illisible" }, "lecture impossible : on n'écrit pas");
  assert.deepEqual(decisionMotAccueil({ ...base, messagesExistants: undefined }), { action: "ignorer", statut: "fil_illisible" });
  assert.deepEqual(decisionMotAccueil({ ...base, conseillerId: null }), { action: "ignorer", statut: "sans_conseiller" });
  assert.deepEqual(decisionMotAccueil({ ...base, texte: "" }), { action: "ignorer", statut: "non_demande" });
  assert.deepEqual(decisionMotAccueil({ ...base, texte: undefined }), { action: "ignorer", statut: "non_demande" });
  assert.deepEqual(decisionMotAccueil({ ...base, texte: "écrivez à a@b.fr" }), { action: "ignorer", statut: "texte_refuse" });
  for (const s of ["ajoute", "deja_echanges", "sans_conseiller", "fil_illisible", "texte_refuse", "erreur"]) assert.ok(resultatMotAccueil(s)?.texte, s);
  assert.equal(resultatMotAccueil("non_demande"), null);
  assert.equal(resultatMotAccueil(undefined), null, "ancienne fonction (pas encore redéployée) : rien d'inventé");
  assert.equal(resultatMotAccueil("toString"), null);
  assert.equal(RESULTATS_MOT_ACCUEIL.erreur.ok, false);
});
test("4. bloc au bureau : même conseiller que l'e-mail et la carte ; chaque état est dit, aucun n'est confondu", () => {
  const d = [{ conseiller_id: "u1", statut: "ouvert", date_ouverture: "2026-12-01", created_at: "2026-12-01" }];
  const u = { nom: CONSEILLERE, actif: true };
  assert.deepEqual(etatMotAccueil({ dossiers: d, utilisateur: u, messagesExistants: 0 }), { etat: "a_proposer", conseiller: CONSEILLERE });
  assert.deepEqual(etatMotAccueil({ dossiers: d, utilisateur: u, messagesExistants: 2 }), { etat: "deja_echanges", conseiller: CONSEILLERE });
  assert.deepEqual(etatMotAccueil({ dossiers: d, utilisateur: u, messagesExistants: null }), { etat: "fil_illisible", conseiller: CONSEILLERE });
  assert.equal(etatMotAccueil({ dossiers: d, utilisateur: { ...u, actif: false }, messagesExistants: 0 }).etat, "sans_conseiller");
  assert.equal(etatMotAccueil({ dossiers: [], utilisateur: u, messagesExistants: 0 }).etat, "sans_conseiller");
  assert.equal(etatMotAccueil({ dossiers: null, utilisateur: u, messagesExistants: 0 }).etat, "conseiller_illisible");
  assert.equal(etatMotAccueil({ dossiers: d, utilisateurLu: false, messagesExistants: 0 }).etat, "conseiller_illisible");
  assert.equal(choisirConseillerDossier(d), "u1");
  assert.equal(conseillerInvitation({ utilisateur: u }).nom, CONSEILLERE, "même règle que l'e-mail d'invitation");
  for (const t of Object.values(TEXTES_MOT_ACCUEIL)) assert.ok(typeof t === "string" && t.length > 3);
});
test("5. module pur : aucun accès base, réseau, horloge ; seul import = le module de l'invitation", () => {
  const src = sansCommentaires(MOD);
  assert.deepEqual([...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]), ["./invitation.mjs"]);
  assert.ok(!/supabase\.|fetch\(|new Date|Date\.now|Deno\.|process\.|window\.|document\./.test(src));
  assert.match(lire("src/Invest/crm/motAccueil.js"), /export \* from "\.\.\/\.\.\/\.\.\/supabase\/functions\/portail-inviter-client\/motAccueil\.mjs";/);
});

// ── 2. Fonction Edge (lecture du code) ─────────────────────────────────────────────────────────
test("6. fonction : contrôles d'accès inchangés et d'abord ; texte vérifié AVANT toute création de compte", () => {
  assert.ok(i("auth.getUser") > 0 && i("auth.getUser") < i('rpc("portail_gestionnaire")') && i('rpc("portail_gestionnaire")') < i("createClient(url, cleService"));
  assert.match(FN, /gestionnaire !== true\) return json\(\{ ok: false, error: "Réservé aux administrateurs et aux commerciaux\." \}, 403\)/);
  assert.match(FN, /motAccueil = nettoyerMotAccueil\(typeof corps\?\.motAccueil === "string" \? corps\.motAccueil : ""\);/);
  assert.ok(i("problemeMotAccueil(motAccueil)") > i('rpc("portail_gestionnaire")'), "lu après le contrôle du droit");
  assert.ok(i("problemeMotAccueil(motAccueil)") < i("generateLink"), "texte refusé = rien n'est créé");
  assert.match(FN, /if \(problemeAccueil\) return json\(\{ ok: false, error: `Mot d'accueil : \$\{problemeAccueil\} Aucun accès n'a été créé\.` \}, 422\);/);
  assert.ok(!/corps\?\.(email|conseiller|auteur|client_id)/.test(FN), "l'auteur et le client ne viennent jamais de la requête");
});
test("7. fonction : enregistré APRÈS l'ouverture de l'accès et AVANT l'e-mail ; fil compté d'abord ; signé du conseiller du dossier", () => {
  const lien = i(".insert({ client_id: clientId, auth_user_id: compteId");
  const compte = i('from("invest_portail_messages").select("id", { count: "exact", head: true }).eq("client_id", clientId)');
  const ecrit = i('from("invest_portail_messages").insert(accueil.ligne)');
  assert.ok(lien > 0 && compte > lien && ecrit > compte && ecrit < i("await fetch(scriptUrl"), `ordre : ${[lien, compte, ecrit, i("await fetch(scriptUrl")]}`);
  assert.match(FN, /decisionMotAccueil\(\{ texte: motAccueil, clientId, conseillerId: conseiller \? conseillerId : null, messagesExistants: existants \}\)/, "conseiller actif seulement");
  assert.match(FN, /statutAccueil = eAccueil \? "erreur" : "ajoute";/, "un échec n'empêche jamais l'invitation");
  assert.equal((sansCommentaires(FN).match(/invest_portail_messages/g) || []).length, 2, "un comptage, une écriture : rien d'autre sur le fil");
  assert.ok(!/\.from\("invest_portail_messages"\)\.(update|delete|upsert)/.test(FN));
});
test("8. fonction : aucun e-mail ni appel de plus (l'e-mail d'invitation suffit) ; statut renvoyé au bureau, jamais le texte", () => {
  assert.equal((FN.match(/fetch\(/g) || []).length, 1, "un seul envoi : l'e-mail d'invitation");
  assert.ok(!/rpc\("(portail_envoyer_message|invest_envoyer_message_client)"/.test(FN), "pas les fonctions d'envoi du fil (elles exigent un collaborateur connecté)");
  assert.match(FN, /return json\(\{ ok: true, renvoi, envoyeA: email, motAccueil: statutAccueil \}\)/);
  const reponses = [...FN.matchAll(/return json\(\{[^}]*\}/g)].map((m) => m[0]).join("\n");
  assert.ok(!/motAccueil: motAccueil|accueil\.ligne/.test(reponses), "le texte n'est jamais renvoyé");
  assert.ok(!/console\.(log|info|warn|error)/.test(FN), "rien au journal");
  assert.match(FN, /import \{ decisionMotAccueil, nettoyerMotAccueil, problemeMotAccueil \} from "\.\/motAccueil\.mjs";/);
});

// ── 3. Écran du bureau (lecture du code) ───────────────────────────────────────────────────────
test("9. bureau : texte proposé et modifiable, aperçu par la carte « Messages » de l'espace client en lecture seule, rien n'est écrit", () => {
  assert.match(UI, /import CarteMessages from "\.\.\/\.\.\/Portail\/MessagesEcran";/, "même composant que l'espace client");
  assert.match(UI, /<CarteMessages lectureSeule section=/);
  assert.match(UI, /auteur: "profero", auteur_nom: accueil\.conseiller, texte: accueilEnvoye, lu_client_le: null/, "le texte exactement envoyé");
  assert.match(UI, /<textarea id="mot-accueil-texte"/);
  assert.match(UI, /setTexteAccueil\(motAccueilParDefaut\(\{ prenom: client\.prenom, nom: client\.nom, conseiller: e\.conseiller \}\)\)/);
  assert.match(UI, /disabled=\{occupe \|\| !email \|\| !!problemeAccueil\}/, "texte refusé : invitation bloquée avant tout envoi");
  assert.match(UI, /invoquerFonction\("portail-inviter-client", accueilEnvoye \? \{ clientId: client\.id, motAccueil: accueilEnvoye \} : \{ clientId: client\.id \}\)/);
  const lecture = UI.slice(UI.indexOf("const chargerAccueil = useCallback"), UI.indexOf("useEffect(() => { if (autorise) chargerAccueil(); }"));
  assert.ok(lecture.length > 100 && !/invoquerFonction|\.insert\(|\.update\(|\.delete\(|\.upsert\(|\.rpc\(/.test(lecture), "lectures seules");
  assert.match(lecture, /\.from\("invest_portail_messages"\)\.select\("id", \{ count: "exact", head: true \}\)/, "le nombre de messages, jamais leur contenu");
  for (const e of ["deja_echanges", "sans_conseiller", "conseiller_illisible", "fil_illisible"]) assert.ok(UI.includes(`"${e}"`), `état ${e} affiché`);
  assert.match(UI, /setNoteAccueil\(resultatMotAccueil\(r\.motAccueil\)\)/, "le résultat est dit après l'invitation");
  assert.match(UI, /ROLES_GESTIONNAIRES = \["admin", "commercial"\]/);
  assert.match(UI, /if \(!autorise\) return null;/, "bloc toujours réservé aux gestionnaires");
});
test("10. aperçu : ce que verra le client (exemple issu des tests, données fictives)", () => {
  const f = filMessages(sectionMessages({ data: [{ id: "x", envoye_le: "", auteur: "profero", auteur_nom: CONSEILLERE, texte: DEFAUT, lu_client_le: null }], error: null }));
  assert.equal(f.etat, "pret");
  assert.deepEqual([f.messages[0].auteur, f.messages[0].deClient, f.messages[0].nouveau, f.messages[0].texte], [CONSEILLERE, false, true, DEFAUT]);
});

// ── 4. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
// Exemple issu des tests, données fictives. Base : même préparation que scripts/verif-portail-alerte-messages.mjs.
const MESSAGES = "supabase/migrations/20261210220000_portail_client_invest_messages.sql";
const RESPONSABLE = "supabase/migrations/20261210200000_invest_responsable_equipe.sql";
const REPONSE = "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql";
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
const ALERTE = "supabase/migrations/20261210230000_portail_client_invest_alerte_messages.sql";
const ok = (r) => { assert.equal(r.erreur, null, r.erreur?.message); return r.rows; };
const SERVICE = { role: "service_role" };
const empreinteEtapes = async () => (await db.query(`select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(e)::text, '|' order by id), '')) as e from public.invest_dossier_etapes e`)).rows[0].e;
const compter = async (sql) => (await db.query(`select count(*)::int as n from ${sql}`)).rows[0].n;
// Ce que fait la fonction Edge après l'ouverture de l'accès, avec les droits du service_role.
async function inviter(clientId, texte) {
  const dossiers = ok(await sous(db, "service_role", SERVICE, `select conseiller_id, statut, date_ouverture::text as date_ouverture, created_at::text as created_at from public.invest_dossiers where client_id = $1`, [clientId]));
  const conseillerId = choisirConseillerDossier(dossiers);
  const utilisateur = conseillerId ? ok(await sous(db, "service_role", SERVICE, `select nom, actif from public.utilisateurs where id = $1`, [conseillerId]))[0] : null;
  const conseiller = conseillerInvitation({ utilisateur });
  const existants = ok(await sous(db, "service_role", SERVICE, `select count(*)::int as n from public.invest_portail_messages where client_id = $1`, [clientId]))[0].n;
  const d = decisionMotAccueil({ texte, clientId, conseillerId: conseiller ? conseillerId : null, messagesExistants: existants });
  if (d.action !== "inserer") return d.statut;
  const l = d.ligne;
  ok(await sous(db, "service_role", SERVICE, `insert into public.invest_portail_messages (client_id, auteur, auteur_utilisateur_id, texte) values ($1, $2, $3, $4)`, [l.client_id, l.auteur, l.auteur_utilisateur_id, l.texte]));
  return "ajoute";
}
let etapesAvant, notifsAvant;
const ACCUEIL_A = motAccueilParDefaut({ prenom: "ALICE", nom: "Client A", conseiller: "Camille Conseil" });

test("11. banc : fil (tâche 12) et alerte (tâche 13) en place ; le service_role a le droit d'écrire (comme en production), le client non", async () => {
  db = await base();
  await db.exec(lire(ALERTE));
  etapesAvant = await empreinteEtapes();
  notifsAvant = await compter(`public.invest_action_notifications`);
  assert.equal(ok(await sous(db, "service_role", SERVICE, `select has_table_privilege('service_role', 'public.invest_portail_messages', 'insert') as p`))[0].p, true);
  const direct = await sous(db, "authenticated", J.client, `insert into public.invest_portail_messages (client_id, auteur, texte) values ($1, 'profero', 'faux mot')`, [ID.cA]);
  assert.ok(direct.erreur, "le client n'écrit jamais en direct");
});
test("12. banc : invitation avec mot d'accueil → UN message du conseiller, accepté par la base ; aucune notification au bureau", async () => {
  assert.equal(await inviter(ID.cA, ACCUEIL_A), "ajoute");
  const m = (await db.query(`select * from public.invest_portail_messages where client_id = $1`, [ID.cA])).rows;
  assert.equal(m.length, 1);
  assert.deepEqual([m[0].auteur, m[0].auteur_utilisateur_id, m[0].texte, m[0].lu_client_le, m[0].lu_bureau_le], ["profero", U.cons, ACCUEIL_A, null, null]);
  assert.deepEqual([m[0].alerte_statut, m[0].alerte_destinataire_id, m[0].alerte_notification_id], [null, null, null], "pas d'alerte « message client »");
  assert.equal(await compter(`public.invest_action_notifications`), notifsAvant, "aucune notification");
});
test("13. banc : le client le voit signé de son conseiller, marqué « Nouveau » ; un autre client ne le voit pas", async () => {
  const v = ok(await sous(db, "authenticated", J.client, `select * from public.portail_messages`));
  assert.equal(v.length, 1);
  assert.deepEqual([v[0].auteur, v[0].auteur_nom, v[0].texte, v[0].lu_client_le], ["profero", "Camille Conseil", ACCUEIL_A, null]);
  const f = filMessages(sectionMessages({ data: v.map((x) => ({ ...x, envoye_le: new Date(x.envoye_le).toISOString() })), error: null }));
  assert.deepEqual([f.etat, f.messages[0].auteur, f.messages[0].nouveau], ["pret", "Camille Conseil", true]);
  assert.match(f.messages[0].texte, /^Bonjour Alice,\n/);
  assert.equal(ok(await sous(db, "authenticated", JB, `select count(*)::int as n from public.portail_messages`))[0].n, 0, "étanchéité : le client B ne voit rien");
});
test("14. banc : renvoyer un lien → aucun second mot d'accueil ; sans texte → rien ; sans conseiller actif → rien", async () => {
  assert.equal(await inviter(ID.cA, ACCUEIL_A), "deja_echanges");
  assert.equal(await inviter(ID.cA, "Autre mot d'accueil"), "deja_echanges");
  assert.equal(await compter(`public.invest_portail_messages where client_id = '${ID.cA}'`), 1);
  assert.equal(await inviter(CZ, ""), "non_demande");
  assert.equal(await inviter(CZ, "Bonjour Zoé, bienvenue."), "sans_conseiller", "client Z : aucun dossier, donc aucun conseiller");
  assert.equal(await inviter(CI, "Bonjour Inès, bienvenue."), "sans_conseiller", "conseiller désactivé");
  assert.equal(await compter(`public.invest_portail_messages where client_id in ('${CZ}', '${CI}')`), 0);
});
test("15. banc : le client peut répondre au mot d'accueil (alerte au conseiller, comme tout message du client) et le marquer lu", async () => {
  const r = ok(await sous(db, "authenticated", J.client, `select public.portail_envoyer_message('Merci, à bientôt !') as r`))[0].r;
  assert.equal((await db.query(`select alerte_statut from public.invest_portail_messages where id = $1`, [r.id])).rows[0].alerte_statut, "notifie");
  assert.equal(await compter(`public.invest_action_notifications`), notifsAvant + 1, "une notification : celle de la réponse du client");
  assert.equal(ok(await sous(db, "authenticated", J.client, `select public.portail_marquer_messages_lus() as n`))[0].n, 1);
});
test("16. banc : un texte refusé par la règle l'est aussi par la base ; invest_dossier_etapes intacte", async () => {
  const r = await sous(db, "service_role", SERVICE, `insert into public.invest_portail_messages (client_id, auteur, auteur_utilisateur_id, texte) values ($1, 'profero', $2, 'écrivez à a@b.fr')`, [CB, U.cons2]);
  assert.ok(r.erreur && /invest_portail_messages_texte_controle/.test(r.erreur.message), `contrainte de la base (${r.erreur?.message})`);
  assert.equal(await empreinteEtapes(), etapesAvant);
});
test("17. branchements : une étape du workflow (lot PGlite), entrée du journal des mises à jour", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.equal((wf.match(/run: node scripts\/verif-portail-mot-accueil\.mjs/g) || []).length, 1);
  const bloc = wf.slice(wf.indexOf("dependances-4:"));
  assert.ok(bloc.includes("run: node scripts/verif-portail-mot-accueil.mjs"), "dans le lot dependances-4 (PGlite)");
  assert.match(lire("src/Renovation/journalMaj.js"), /mot d'accueil/i);
});

await lancer();
