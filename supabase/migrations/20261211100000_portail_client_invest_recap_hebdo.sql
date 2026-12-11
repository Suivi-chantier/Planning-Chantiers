-- ============================================================================
-- Portail client Invest v2 — tâche 14 : récapitulatif hebdomadaire par e-mail
-- à chaque client qui a un accès actif à l'espace client.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire avant le
-- premier envoi réel : l'interrupteur est livré COUPÉ).
--
-- QUI FAIT QUOI
--   - Le contenu est calculé par un module pur partagé
--     (supabase/functions/_partage/portailRecapHebdo.mjs) dans la fonction Edge
--     portail-recap-hebdo, qui envoie par la messagerie Profero (Apps Script,
--     comme l'invitation au portail) au modèle unique des e-mails clients.
--   - La fonction Edge est appelée par le dispatcher Vercel
--     (/api/cron-dispatcher?job=portail_recap_hebdo), avec la clé serveur du
--     projet (même chemin que les notifications sur téléphone → send-push) :
--     aucun nouveau secret, aucune fonction Edge sans vérification du jeton.
--   - Cette migration : le journal d'envoi, la lecture des données d'UN client
--     (réservée au service_role), le réglage « envoi réel » (coupé) et le
--     créneau planifié.
--
-- CHANGEMENT (purement additif : 1 table, 1 fonction, 1 ligne de réglage,
-- 1 tâche planifiée ; aucune donnée existante modifiée)
--   1. public.invest_portail_recaps — journal : une ligne par client et par
--      semaine ISO (unicité : une semaine ne part jamais deux fois). Statuts :
--        envoye       e-mail parti ;
--        rien_a_dire  semaine sans nouveauté : AUCUN e-mail (jamais d'e-mail vide) ;
--        erreur       une donnée n'a pas pu être lue, ou l'e-mail n'a pas pu être
--                     construit ou envoyé : AUCUN e-mail, motif enregistré
--                     (jamais un faux « rien de nouveau ») ;
--        bloque       e-mail prêt mais non envoyé : envoi réel pas encore autorisé ;
--        en_cours     envoi commencé (réservation avant l'envoi) : s'il reste dans
--                     cet état, l'envoi a été interrompu — il n'est JAMAIS relancé
--                     automatiquement (on ne sait pas si l'e-mail est parti).
--      Ni le corps de l'e-mail ni son contenu personnel ne sont gardés : objet,
--      adresse de connexion du client, période, et dans `elements` des compteurs
--      et des identifiants techniques (pièces et actions déjà signalées).
--      RLS : policy RESTRICTIVE profero_collaborateurs_seulement ; lecture pour
--      les collaborateurs Invest ayant la page CRM ou Structuration (même règle
--      que le fil de messages) ; AUCUNE écriture pour authenticated ni anon :
--      seul le service_role (fonction Edge) écrit.
--   2. public.portail_recap_donnees(p_client_id) — lecture de ce que voit le
--      client, PAR LES VUES DU PORTAIL (portail_*), en se plaçant comme le
--      client (même procédé que portail_apercu_client) ; colonnes réduites au
--      strict nécessaire (aucun texte de message, aucun libellé de document,
--      aucun nom de collaborateur autre que le conseiller de la carte).
--      SECURITY INVOKER (pas de SECURITY DEFINER), search_path vide,
--      exécutable par le service_role SEULEMENT (révoquée pour public, anon,
--      authenticated).
--   3. planning_config « portail_recap_hebdo » = {"envoi_reel": false} :
--      interrupteur d'envoi réel, COUPÉ. Tant qu'il l'est, chaque client qui
--      aurait reçu un e-mail est noté « bloque » (motif « envoi réel pas encore
--      autorisé »). L'activer = passer "envoi_reel" à true (voir le compte
--      rendu de la tâche 14).
--   4. Tâche planifiée pg_cron « portail_recap_hebdo » : le VENDREDI à 16 h 05
--      (heure de Paris, été comme hiver : planifiée à 14 h 05 et 15 h 05 UTC,
--      ne fait rien si l'heure de Paris n'est pas 16 h). Elle appelle
--      /api/cron-dispatcher?job=portail_recap_hebdo avec la clé rangée dans le
--      Vault (« cron_secret », même mécanisme que les notifications sur
--      téléphone, 20261109134233). Interrupteur coupé : calcule et note dans
--      le journal, n'envoie RIEN.
--
-- Jamais invest_dossier_etapes en écriture ; aucune fonction SECURITY DEFINER ;
-- aucune policy hors de la nouvelle table ; aucun droit nouveau pour
-- authenticated au-delà de la lecture du journal (collaborateurs Invest).
-- Retour arrière : sql/202612_portail_client_invest_recap_hebdo_rollback.sql
-- ============================================================================

-- 1. Journal d'envoi ------------------------------------------------------------------------------
create table public.invest_portail_recaps (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.invest_clients(id) on delete cascade,
  semaine        text not null,
  statut         text not null,
  motif          text,
  sujet          text,
  destinataire   text,
  periode_debut  timestamptz not null,
  periode_fin    timestamptz not null,
  elements       jsonb not null default '{}'::jsonb,
  cree_le        timestamptz not null default now(),
  maj_le         timestamptz not null default now(),
  envoye_le      timestamptz,
  constraint invest_portail_recaps_une_par_semaine unique (client_id, semaine),
  constraint invest_portail_recaps_semaine_format check (semaine ~ '^[0-9]{4}-W[0-9]{2}$'),
  constraint invest_portail_recaps_statut_valeur check (statut in ('envoye', 'rien_a_dire', 'erreur', 'bloque', 'en_cours')),
  constraint invest_portail_recaps_motif_requis check (statut not in ('erreur', 'bloque') or length(btrim(coalesce(motif, ''))) > 0),
  constraint invest_portail_recaps_envoye_date check ((statut = 'envoye') = (envoye_le is not null)),
  constraint invest_portail_recaps_periode check (periode_fin > periode_debut),
  constraint invest_portail_recaps_longueurs check (length(coalesce(motif, '')) <= 500 and length(coalesce(sujet, '')) <= 200 and length(coalesce(destinataire, '')) <= 200),
  constraint invest_portail_recaps_elements_objet check (jsonb_typeof(elements) = 'object')
);
create index invest_portail_recaps_client_idx on public.invest_portail_recaps (client_id, cree_le desc);

comment on table public.invest_portail_recaps is
  'Journal du récapitulatif hebdomadaire envoyé aux clients Invest (une ligne par client et par semaine ISO). Écrit seulement par la fonction Edge portail-recap-hebdo (service_role) ; lu par les collaborateurs Invest (CRM ou Structuration) sur la fiche client. Tâche 14 du projet portail-client-invest.';
comment on column public.invest_portail_recaps.statut is 'envoye | rien_a_dire (aucun e-mail) | erreur (aucun e-mail, motif) | bloque (prêt, envoi réel pas encore autorisé) | en_cours (envoi commencé ; resté ainsi = interrompu, jamais relancé automatiquement).';
comment on column public.invest_portail_recaps.elements is 'Compteurs de la semaine et identifiants techniques (pièces et actions déjà signalées au client). Jamais le corps de l''e-mail.';

alter table public.invest_portail_recaps enable row level security;
create policy profero_collaborateurs_seulement on public.invest_portail_recaps
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_portail_recaps_lecture on public.invest_portail_recaps for select to authenticated
  using ((select public.invest_peut_voir('crm')) or (select public.invest_peut_voir('structuration')));
revoke all on public.invest_portail_recaps from public, anon, authenticated;
grant select on public.invest_portail_recaps to authenticated;
grant select, insert, update on public.invest_portail_recaps to service_role;

-- 2. Lecture des données d'un client, par les vues du portail (service_role seulement) -------------
create function public.portail_recap_donnees(p_client_id uuid)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_compte  uuid;
  v_claims  text;
  v_claim   text;
  v_sub     text;
  v_res     jsonb;
begin
  if p_client_id is null then
    raise exception 'Client manquant' using errcode = '22023';
  end if;

  select c.auth_user_id into v_compte
  from public.invest_portail_comptes c
  where c.client_id = p_client_id and c.statut = 'actif'
  order by c.invite_le
  limit 1;
  if v_compte is null then
    return jsonb_build_object('compte_portail', false);
  end if;

  -- Se placer comme le client (même procédé que portail_apercu_client) : les vues portail_*
  -- filtrent sur portail_client_id(), donc on lit exactement ce que le client voit.
  v_claims := current_setting('request.jwt.claims', true);
  v_claim  := current_setting('request.jwt.claim', true);
  v_sub    := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', v_compte, 'role', 'authenticated', 'profero_population', 'client_invest')::text, true);

  if public.portail_client_id() is distinct from p_client_id then
    raise exception 'Lecture comme le client impossible' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'compte_portail', true,
    'auth_user_id', v_compte,
    'client', (select to_jsonb(x) from (select v.prenom, v.nom from public.portail_client v limit 1) x),
    'dossiers', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.statut from public.portail_dossier v) x),
    'etapes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.etape, v.statut, v.date_debut, v.date_fin, v.client_doit_agir
      from public.portail_etapes v) x),
    'taches', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.status, v.due_date from public.portail_taches v) x),
    'documents', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.partage_le from public.portail_documents v) x),
    'evenements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.survenu_le from public.portail_evenements v) x),
    'conseiller', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.nom_complet, v.telephone, v.whatsapp, v.lien_rdv from public.portail_conseiller v) x),
    'propositions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.titre, v.ville, v.repondre_avant, v.etat_reponse from public.portail_propositions v) x),
    'messages', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.auteur, v.lu_client_le from public.portail_messages v) x),
    'pieces_demandees', (select coalesce(jsonb_agg(jsonb_build_object('id', p.x ->> 'id')), '[]'::jsonb)
      from jsonb_array_elements(public.portail_pieces_demandees()) as p(x)),
    'depots', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.piece_cle, v.statut from public.portail_depots v) x)
  ) into v_res;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim', coalesce(v_claim, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_res;
end;
$$;
comment on function public.portail_recap_donnees(uuid) is
  'Récapitulatif hebdomadaire (tâche 14 du projet portail-client-invest) : ce que voit le client dans son espace (vues portail_*), colonnes réduites au nécessaire. SECURITY INVOKER, réservée au service_role (fonction Edge portail-recap-hebdo).';
revoke all on function public.portail_recap_donnees(uuid) from public, anon, authenticated;
grant execute on function public.portail_recap_donnees(uuid) to service_role;

-- 3. Interrupteur d'envoi réel : COUPÉ -----------------------------------------------------------
insert into public.planning_config (key, value, updated_at)
values ('portail_recap_hebdo', '{"envoi_reel": false}'::jsonb, now())
on conflict (key) do nothing;

-- 4. Créneau : vendredi 16 h 05, heure de Paris ------------------------------------------------
-- 14h05 UTC = 16h05 en été ; 15h05 UTC = 16h05 en hiver.
select cron.unschedule(jobname) from cron.job where jobname = 'portail_recap_hebdo';
select cron.schedule(
  'portail_recap_hebdo',
  '5 14,15 * * 5',
  $cmd$
do $do$
declare v_secret text;
begin
  if extract(hour from (now() at time zone 'Europe/Paris')) <> 16 then
    return; -- passage de l'autre saison : rien à faire
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if coalesce(v_secret, '') = '' then
    raise exception 'portail_recap_hebdo : secret cron_secret absent du Vault, aucun appel envoyé';
  end if;
  perform net.http_get(
    url := 'https://planning-chantiers.vercel.app/api/cron-dispatcher?job=portail_recap_hebdo',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 120000
  );
end
$do$;
$cmd$
);
