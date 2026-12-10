-- ============================================================================
-- Portail client Invest v2 — tâche 11b : proposition « Sans réponse » après le
-- délai de 3 jours → tâche de relance pour le conseiller, notification au
-- responsable d'équipe ; « Confier à un autre conseiller », réservé au
-- responsable d'équipe désigné, jamais automatique.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : droits et
-- réécriture du conseiller d'un client ; à montrer à Matthieu avant application).
--
-- RÈGLES (fichier projet, « Sans réponse après 3 jours », décision A du 09/12)
--   - la proposition passe « Sans réponse » (déjà calculé à la lecture par
--     invest_etat_reponse_envoi, tâche 10 : inchangé) ;
--   - le conseiller reçoit UNE tâche de relance par envoi ;
--   - le responsable d'équipe désigné (tâche 11a) est notifié UNE fois par envoi ;
--     aucun responsable désigné : personne n'est notifié par défaut, l'envoi
--     reste « responsable non prévenu » (visible au bureau) et sera notifié au
--     premier passage qui suit la désignation ;
--   - la réattribution n'est JAMAIS automatique : seule la fonction appelée par
--     le responsable désigné (un clic + confirmation à l'écran) change le
--     conseiller. Le traitement planifié n'y touche pas.
--
-- DÉCLENCHEMENT : pg_cron (déjà utilisé par 11 tâches de cette base), une fois
-- par heure (minute 23), appelle DIRECTEMENT la fonction de la base ci-dessous.
--   - aucun appel HTTP, aucun secret, aucune tâche Vercel ;
--   - l'heure est passée en paramètre (now() dans la commande du planificateur) ;
--   - rattrapage : chaque passage prend TOUS les envois « Sans réponse » pas
--     encore traités, quelle que soit la date d'expiration (panne comprise) ;
--   - idempotent : marques sur l'envoi (relance_creee_le, responsable_notifie_le),
--     index unique « une relance par envoi », index unique existant « un état
--     notifié par personne » ; un second passage n'écrit rien.
--
-- CHANGEMENT (additif ; la seule réécriture de données est celle de la fonction
-- de réattribution, appelée à la main par le responsable)
--   1. invest_opportunite_envois : 4 colonnes facultatives (relance_tache_id,
--      relance_creee_le, responsable_notifie_le, responsable_notifie_id),
--      1 contrainte. 0 envoi en base le 10/12/2026 : aucune ligne touchée.
--   2. Index unique invest_mission_actions_une_relance : une seule tâche de
--      relance par envoi (source_module = 'portail_relance_sans_reponse' ;
--      0 ligne concernée aujourd'hui).
--   3. public.invest_traiter_propositions_sans_reponse(p_a) — SECURITY INVOKER
--      (aucun droit propre), search_path vide. Exécutable par PERSONNE d'autre
--      que postgres, son propriétaire, sous lequel tourne pg_cron : droit
--      retiré à public, anon, authenticated ET service_role (aucune clé de
--      l'application ne peut la lancer).
--      Écrit : la tâche de relance (invest_mission_actions, étape Opportunités,
--      invisible du client, sans relance e-mail), la notification
--      (invest_action_notifications, la cloche Invest du bureau : aucun e-mail),
--      les marques sur l'envoi. Ne réattribue RIEN, n'écrit JAMAIS dans
--      invest_dossier_etapes.
--   4. public.invest_conseiller_reattributions — historique : client, mission,
--      ancien et nouveau conseiller, ancien texte « conseiller » de la fiche,
--      motif court facultatif, tâches réassignées, par qui, quand. RLS, lecture
--      collaborateurs Invest actifs, profero_collaborateurs_seulement, AUCUN
--      droit d'écriture direct.
--   5. public.invest_confier_client_conseiller(client, nouveau, motif) —
--      SECURITY DEFINER, search_path vide. Contrôles AVANT toute écriture :
--      appelant = collaborateur actif ET LA personne désignée responsable
--      d'équipe (invest_responsable_equipe), encore active dans Invest (un
--      admin non désigné est refusé) ; client existant ; au moins une
--      proposition « Sans réponse » pour ce client ; nouveau conseiller actif
--      de la branche Invest, différent de l'actuel ; motif ≤ 300 caractères.
--      Écrit : invest_dossiers.conseiller_id de la mission que lit
--      portail_conseiller (même règle : mission non close, sinon la plus
--      récente) ; invest_clients.conseiller (le nom, texte affiché par le CRM) ;
--      les tâches portail OUVERTES de ce client (relance et réponse à une
--      proposition) passent au nouveau conseiller ; une ligne d'historique.
--      Les déclencheurs existants de invest_dossiers écrivent le journal du
--      dossier (invest_dossier_evenements, « Conseiller : A → B ») ; aucun
--      n'écrit dans invest_dossier_etapes (vérifié sur la base le 10/12/2026).
--   6. public.invest_confier_client_contexte(client) — lecture pour la fiche
--      client : responsable désigné ou non, « peut_confier » (l'appelant est le
--      responsable), conseiller actuel, propositions sans réponse, conseillers
--      proposables (seulement pour le responsable), historique du client.
--      SECURITY DEFINER (les noms viennent de utilisateurs), collaborateurs
--      Invest actifs seulement ; ni e-mail ni rôle.
--   7. public.invest_opportunite_envois_suivi — même vue, mêmes colonnes dans
--      le même ordre (définition en service, tâche 10), plus 3 colonnes à la
--      fin : relance_tache_id, relance_creee_le, responsable_notifie_le.
--   8. pg_cron : tâche « invest_propositions_sans_reponse », '23 * * * *'.
--
-- CE QUI NE CHANGE PAS
--   portail_propositions, portail_conseiller, portail_apercu_client et toute vue
--   ou fonction portail_* ; invest_etat_reponse_envoi ; les policies de toutes
--   les tables existantes ; src/access.js ; invest_dossier_etapes.
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_sans_reponse_rollback.sql
--                  (sauvegarde datée de l'historique et des marques avant suppression)
-- VÉRIFICATION  : node scripts/verif-portail-sans-reponse.mjs (sur GitHub)
-- ============================================================================

-- 1. Marques de traitement sur l'envoi -------------------------------------------------------------
alter table public.invest_opportunite_envois
  add column relance_tache_id       uuid references public.invest_mission_actions(id) on delete set null,
  add column relance_creee_le       timestamptz,
  add column responsable_notifie_le timestamptz,
  add column responsable_notifie_id uuid;
alter table public.invest_opportunite_envois
  add constraint invest_opportunite_envois_notifie_complet check ((responsable_notifie_le is null) = (responsable_notifie_id is null));
comment on column public.invest_opportunite_envois.relance_creee_le is
  'Proposition « Sans réponse » : date du passage qui a créé la tâche de relance du conseiller (invest_traiter_propositions_sans_reponse). Jamais montrée au client.';
comment on column public.invest_opportunite_envois.responsable_notifie_le is
  'Proposition « Sans réponse » : date à laquelle le responsable d''équipe a été notifié (vide : pas encore, ou aucun responsable désigné). Jamais montrée au client.';

-- 2. Une seule relance par envoi -----------------------------------------------------------------
create unique index invest_mission_actions_une_relance
  on public.invest_mission_actions (linked_entity_id) where source_module = 'portail_relance_sans_reponse';

-- 3. Traitement planifié : relance + notification (jamais de réattribution) ----------------------
create function public.invest_traiter_propositions_sans_reponse(p_a timestamptz)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_resp_id      uuid;
  v_resp_nom     text;
  v_e            public.invest_opportunite_envois%rowtype;
  v_titre        text;
  v_client_nom   text;
  v_conseiller   public.utilisateurs%rowtype;
  v_action       text;
  v_tache        uuid;
  v_relances     integer := 0;
  v_notifs       integer := 0;
  v_attente      integer := 0;
begin
  if p_a is null then
    raise exception 'Heure du traitement manquante.' using errcode = '22023';
  end if;

  -- Responsable d'équipe : la personne désignée, seulement si elle est encore collaborateur Invest actif.
  select u.id, coalesce(nullif(btrim(u.nom), ''), u.email) into v_resp_id, v_resp_nom
    from public.invest_responsable_equipe r
    join public.utilisateurs u on u.id = r.utilisateur_id
   where r.id and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%';

  for v_e in
    select e.* from public.invest_opportunite_envois e
     where public.invest_etat_reponse_envoi(e.statut, e.reponse, e.repondre_avant, p_a) = 'sans_reponse'
       and (e.relance_creee_le is null or e.responsable_notifie_le is null)
     order by e.repondre_avant, e.id
     for update skip locked
  loop
    select nullif(btrim(v.donnees_publiques ->> 'titre'), '') into v_titre
      from public.invest_opportunite_versions v where v.id = v_e.version_id;
    select nullif(btrim(concat_ws(' ', nullif(btrim(c.prenom), ''), nullif(btrim(c.nom), ''))), '') into v_client_nom
      from public.invest_clients c where c.id = v_e.client_id;
    -- Même règle que la carte « Votre conseiller » et que la réponse du client (tâche 10).
    v_conseiller := null;
    select u.* into v_conseiller
      from public.invest_dossiers d
      join public.utilisateurs u on u.id = d.conseiller_id and u.actif is true
     where d.client_id = v_e.client_id
     order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc
     limit 1;
    if v_conseiller.id is null and v_e.envoye_par is not null then
      select u.* into v_conseiller from public.utilisateurs u where u.id = v_e.envoye_par and u.actif is true;
    end if;

    -- a) Tâche de relance du conseiller : une seule par envoi.
    v_tache := v_e.relance_tache_id;
    if v_e.relance_creee_le is null then
      v_action := 'Proposition « ' || coalesce(v_titre, 'sans titre') || ' » : sans réponse du client après 3 jours, le relancer'
        || ' — envoyée le ' || to_char(v_e.envoye_le at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI');
      if exists (select 1 from public.invest_mission_actions a where a.client_id = v_e.client_id and a.step_key = 'opportunites' and a.action_title = v_action) then
        v_action := v_action || ' — réf. ' || left(v_e.id::text, 8);
      end if;
      insert into public.invest_mission_actions (
        client_id, step_key, step_label, step_index, etape, sort_order, action_title, status, due_date,
        responsable, responsable_email, responsable_id, commentaire, visible_client, due_reminder_enabled,
        linked_entity_type, linked_entity_id, source_module, source_context, created_by)
      values (
        v_e.client_id, 'opportunites', 'Opportunités', 7, 'opportunites', 999, v_action, 'a_faire',
        (p_a at time zone 'Europe/Paris')::date,
        v_conseiller.nom, v_conseiller.email, v_conseiller.id,
        'Le client n''a pas répondu dans les 3 jours : il ne peut plus répondre depuis son espace. Le relancer par téléphone.',
        false, false,
        'invest_opportunite_envoi', v_e.id::text, 'portail_relance_sans_reponse',
        jsonb_build_object('envoi_id', v_e.id, 'opportunite_id', v_e.opportunite_id, 'repondre_avant', v_e.repondre_avant),
        'Traitement automatique')
      on conflict (linked_entity_id) where source_module = 'portail_relance_sans_reponse' do nothing
      returning id into v_tache;
      if v_tache is null then
        select a.id into v_tache from public.invest_mission_actions a
         where a.source_module = 'portail_relance_sans_reponse' and a.linked_entity_id = v_e.id::text;
      else
        v_relances := v_relances + 1;
      end if;
      update public.invest_opportunite_envois set relance_tache_id = v_tache, relance_creee_le = p_a where id = v_e.id;
    end if;

    -- b) Notification du responsable d'équipe : une seule par envoi ; aucune s'il n'est pas désigné.
    if v_e.responsable_notifie_le is null then
      if v_resp_id is null then
        v_attente := v_attente + 1;
      else
        insert into public.invest_action_notifications (
          action_id, recipient, title, message, linked_entity_type, linked_entity_id, source_module,
          priority, status, created_by, destinataire_id, categorie, cle_etat)
        values (
          v_tache::text, v_resp_nom,
          'Proposition sans réponse — ' || coalesce(v_client_nom, 'client'),
          'La proposition « ' || coalesce(v_titre, 'sans titre') || ' », envoyée le '
            || to_char(v_e.envoye_le at time zone 'Europe/Paris', 'DD/MM/YYYY') || ', est restée sans réponse après 3 jours. '
            || case when v_conseiller.id is null then 'Aucun conseiller actif n''est rattaché à ce client : la tâche de relance n''a pas de responsable. '
                    else 'Une tâche de relance a été créée pour ' || coalesce(nullif(btrim(v_conseiller.nom), ''), 'le conseiller') || '. ' end
            || 'Si la relance reste sans suite, vous pouvez confier le client à un autre conseiller depuis sa fiche.',
          'client', v_e.client_id::text, 'portail_sans_reponse',
          'high', 'unread', 'Traitement automatique', v_resp_id::text, 'retard', 'portail_sans_reponse|' || v_e.id::text)
        on conflict (destinataire_id, cle_etat) where cle_etat is not null do nothing;
        if found then v_notifs := v_notifs + 1; end if;
        update public.invest_opportunite_envois set responsable_notifie_le = p_a, responsable_notifie_id = v_resp_id where id = v_e.id;
      end if;
    end if;
  end loop;

  return jsonb_build_object('relances', v_relances, 'notifications', v_notifs,
    'responsable_designe', v_resp_id is not null, 'en_attente_responsable', v_attente);
end;
$$;
comment on function public.invest_traiter_propositions_sans_reponse(timestamptz) is
  'Propositions « Sans réponse » à l''instant p_a : une tâche de relance pour le conseiller et une notification (cloche Invest) pour le responsable d''équipe désigné, une seule fois par envoi ; rattrape tout envoi non traité. Aucune réattribution, jamais invest_dossier_etapes. Appelée par pg_cron (invest_propositions_sans_reponse) sous postgres ; aucun autre rôle. Tâche 11b du projet portail-client-invest.';
revoke all on function public.invest_traiter_propositions_sans_reponse(timestamptz) from public, anon, authenticated, service_role;

-- 4. Historique des réattributions ---------------------------------------------------------------
create table public.invest_conseiller_reattributions (
  id                      bigint generated always as identity primary key,
  client_id               uuid not null,
  dossier_id              uuid not null,
  ancien_conseiller_id    uuid,
  nouveau_conseiller_id   uuid not null,
  ancien_conseiller_texte text,
  motif                   text check (motif is null or char_length(motif) between 1 and 300),
  taches_reassignees      integer not null default 0,
  par_id                  uuid not null,
  le                      timestamptz not null default now()
);
comment on table public.invest_conseiller_reattributions is
  'Client confié à un autre conseiller par le responsable d''équipe (après une proposition « Sans réponse ») : ancien, nouveau, par qui, quand, motif. Écrit seulement par invest_confier_client_conseiller ; jamais réécrit. Tâche 11b du projet portail-client-invest.';
create index invest_conseiller_reattributions_client_idx on public.invest_conseiller_reattributions (client_id, le desc);

alter table public.invest_conseiller_reattributions enable row level security;
create policy invest_conseiller_reattributions_lecture on public.invest_conseiller_reattributions
  for select to authenticated using ((select public.invest_est_membre()));
create policy profero_collaborateurs_seulement on public.invest_conseiller_reattributions
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on public.invest_conseiller_reattributions from public, anon, authenticated;
grant select on public.invest_conseiller_reattributions to authenticated;

-- 5. « Confier à un autre conseiller » : le responsable d'équipe désigné, et lui seul -------------
create function public.invest_confier_client_conseiller(p_client_id uuid, p_nouveau_conseiller_id uuid, p_motif text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_moi         uuid;
  v_resp        uuid;
  v_motif       text := nullif(btrim(coalesce(p_motif, '')), '');
  v_nouveau     public.utilisateurs%rowtype;
  v_dossier_id  uuid;
  v_ancien_id   uuid;
  v_ancien_txt  text;
  v_taches      integer;
  v_hist        bigint;
begin
  -- 1. Appelant, AVANT toute lecture : collaborateur actif, Invest, ET la personne désignée responsable d'équipe.
  if not coalesce(public.est_collaborateur_actif(), false) then
    raise exception 'Seul le responsable d''équipe désigné peut confier un client à un autre conseiller.' using errcode = '42501';
  end if;
  select u.id into v_moi from public.utilisateurs u
   where lower(btrim(u.email)) = lower(btrim(coalesce(auth.email(), ''))) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'
   order by u.id limit 1;
  select r.utilisateur_id into v_resp from public.invest_responsable_equipe r where r.id for share;
  if v_moi is null or v_resp is null or v_resp <> v_moi then
    raise exception 'Seul le responsable d''équipe désigné peut confier un client à un autre conseiller.' using errcode = '42501';
  end if;

  -- 2. Demande.
  if p_client_id is null or p_nouveau_conseiller_id is null then
    raise exception 'Choisissez le client et le nouveau conseiller.' using errcode = '22023';
  end if;
  if v_motif is not null and (char_length(v_motif) > 300 or v_motif ~ '[<>]' or v_motif ~ '[\x01-\x09\x0b-\x1f\x7f]') then
    raise exception 'Motif refusé : 300 caractères au plus, sans balise.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.invest_clients c where c.id = p_client_id) then
    raise exception 'Client introuvable.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.invest_opportunite_envois e
                  where e.client_id = p_client_id
                    and public.invest_etat_reponse_envoi(e.statut, e.reponse, e.repondre_avant, now()) = 'sans_reponse') then
    raise exception 'Ce client n''a aucune proposition restée sans réponse : il ne peut pas être confié à un autre conseiller depuis ce bouton.' using errcode = '23514';
  end if;
  select u.* into v_nouveau from public.utilisateurs u
   where u.id = p_nouveau_conseiller_id and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%';
  if v_nouveau.id is null then
    raise exception 'Ce conseiller n''est pas un collaborateur Invest actif.' using errcode = '22023';
  end if;

  -- 3. La mission dont portail_conseiller lit le conseiller (même règle), verrouillée.
  select d.id, d.conseiller_id into v_dossier_id, v_ancien_id
    from public.invest_dossiers d
   where d.client_id = p_client_id
   order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc
   limit 1
   for update;
  if v_dossier_id is null then
    raise exception 'Ce client n''a aucune mission Invest : le conseiller se choisit à l''ouverture de la mission.' using errcode = '23514';
  end if;
  if v_ancien_id is not distinct from v_nouveau.id then
    raise exception 'Ce conseiller suit déjà ce client.' using errcode = '22023';
  end if;
  select c.conseiller into v_ancien_txt from public.invest_clients c where c.id = p_client_id for update;

  -- 4. Écritures : mission, fiche client, tâches portail ouvertes, historique. Jamais invest_dossier_etapes.
  update public.invest_dossiers set conseiller_id = v_nouveau.id where id = v_dossier_id;
  update public.invest_clients set conseiller = v_nouveau.nom where id = p_client_id;
  update public.invest_mission_actions a
     set responsable = v_nouveau.nom, responsable_email = v_nouveau.email, responsable_id = v_nouveau.id
   where a.client_id = p_client_id
     and a.source_module in ('portail_relance_sans_reponse', 'portail_reponse_proposition')
     and a.status = 'a_faire';
  get diagnostics v_taches = row_count;
  insert into public.invest_conseiller_reattributions
    (client_id, dossier_id, ancien_conseiller_id, nouveau_conseiller_id, ancien_conseiller_texte, motif, taches_reassignees, par_id)
  values (p_client_id, v_dossier_id, v_ancien_id, v_nouveau.id, v_ancien_txt, v_motif, v_taches, v_moi)
  returning id into v_hist;

  return jsonb_build_object('reattribution_id', v_hist, 'nouveau_conseiller_id', v_nouveau.id, 'nouveau_conseiller_nom', v_nouveau.nom,
                            'taches_reassignees', v_taches);
end;
$$;
comment on function public.invest_confier_client_conseiller(uuid, uuid, text) is
  'Confie un client à un autre conseiller Invest actif. Réservé au responsable d''équipe désigné (pas à tout administrateur), seulement si une proposition est restée sans réponse. Réécrit le conseiller de la mission lue par portail_conseiller et le nom sur la fiche client, réassigne les tâches portail ouvertes, écrit l''historique. Jamais invest_dossier_etapes ; jamais appelée par un traitement planifié. Tâche 11b du projet portail-client-invest.';
revoke all on function public.invest_confier_client_conseiller(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.invest_confier_client_conseiller(uuid, uuid, text) to authenticated;

-- 6. Lecture pour la fiche client --------------------------------------------------------------------
create function public.invest_confier_client_contexte(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_moi        uuid;
  v_resp_id    uuid;
  v_resp_nom   text;
  v_resp_actif boolean;
  v_peut       boolean;
  v_dossier_id uuid;
  v_cons_id    uuid;
begin
  if not (coalesce(public.est_collaborateur_actif(), false) and coalesce(public.invest_est_membre(), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_client_id is null then
    raise exception 'Client manquant.' using errcode = '22023';
  end if;
  select u.id into v_moi from public.utilisateurs u
   where lower(btrim(u.email)) = lower(btrim(coalesce(auth.email(), ''))) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'
   order by u.id limit 1;
  select r.utilisateur_id, u.nom, coalesce(u.actif, false) = true and coalesce(u.branches::text ilike '%invest%', false)
    into v_resp_id, v_resp_nom, v_resp_actif
    from public.invest_responsable_equipe r left join public.utilisateurs u on u.id = r.utilisateur_id where r.id;
  v_peut := v_moi is not null and v_resp_id = v_moi and coalesce(v_resp_actif, false);
  select d.id, d.conseiller_id into v_dossier_id, v_cons_id
    from public.invest_dossiers d where d.client_id = p_client_id
   order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc
   limit 1;

  return jsonb_build_object(
    'responsable', case when v_resp_id is null then null
                        else jsonb_build_object('nom', v_resp_nom, 'actif', coalesce(v_resp_actif, false)) end,
    'peut_confier', v_peut,
    'a_mission', v_dossier_id is not null,
    'conseiller', (select jsonb_build_object('id', u.id, 'nom', u.nom, 'actif', coalesce(u.actif, false) = true)
                     from public.utilisateurs u where u.id = v_cons_id),
    'sans_reponse', (select count(*) from public.invest_opportunite_envois e
                      where e.client_id = p_client_id
                        and public.invest_etat_reponse_envoi(e.statut, e.reponse, e.repondre_avant, now()) = 'sans_reponse'),
    'candidats', case when v_peut then coalesce((
                    select jsonb_agg(jsonb_build_object('id', u.id, 'nom', u.nom) order by u.nom)
                      from public.utilisateurs u
                     where coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'), '[]'::jsonb)
                 else '[]'::jsonb end,
    'historique', coalesce((
      select jsonb_agg(jsonb_build_object('le', h.le, 'ancien_nom', coalesce(a.nom, h.ancien_conseiller_texte), 'nouveau_nom', n.nom,
                                          'par_nom', p.nom, 'motif', h.motif, 'taches_reassignees', h.taches_reassignees) order by h.id desc)
        from (select * from public.invest_conseiller_reattributions x where x.client_id = p_client_id order by x.id desc limit 20) h
        left join public.utilisateurs a on a.id = h.ancien_conseiller_id
        left join public.utilisateurs n on n.id = h.nouveau_conseiller_id
        left join public.utilisateurs p on p.id = h.par_id), '[]'::jsonb));
end;
$$;
comment on function public.invest_confier_client_contexte(uuid) is
  'Fiche client : responsable d''équipe désigné ou non, peut_confier (l''appelant est le responsable désigné), conseiller actuel, nombre de propositions sans réponse, conseillers proposables (pour le responsable seulement), historique des réattributions. Collaborateurs Invest actifs ; ni e-mail ni rôle. Tâche 11b du projet portail-client-invest.';
revoke all on function public.invest_confier_client_contexte(uuid) from public, anon, authenticated;
grant execute on function public.invest_confier_client_contexte(uuid) to authenticated;

-- 7. Vue bureau : mêmes colonnes, plus l'état du traitement « Sans réponse » ----------------------
create or replace view public.invest_opportunite_envois_suivi with (security_invoker = true) as
  select
    e.id,
    e.opportunite_id,
    e.version_id,
    e.client_id,
    e.statut,
    e.envoye_le,
    e.repondre_avant,
    e.retiree_le,
    nullif(btrim(v.donnees_publiques ->> 'titre'), '') as titre,
    public.invest_etat_reponse_envoi(e.statut, e.reponse, e.repondre_avant, now()) as etat_reponse,
    e.reponse,
    e.reponse_motif,
    e.reponse_texte,
    e.repondu_le,
    e.reponse_tache_id,
    e.relance_tache_id,
    e.relance_creee_le,
    e.responsable_notifie_le
  from public.invest_opportunite_envois e
  left join public.invest_opportunite_versions v on v.id = e.version_id;
comment on view public.invest_opportunite_envois_suivi is
  'Bureau : propositions envoyées aux clients, leur réponse (état calculé à la lecture par invest_etat_reponse_envoi, comme l''espace client) et le traitement « Sans réponse » (relance créée, responsable notifié). security_invoker : droits de la table (Opportunités ou CRM). Tâches 10 et 11b du projet portail-client-invest.';
revoke all on public.invest_opportunite_envois_suivi from public, anon, authenticated;
grant select on public.invest_opportunite_envois_suivi to authenticated;

-- 8. Planification : toutes les heures, minute 23 (aucun appel HTTP, aucun secret) -----------------
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'invest_propositions_sans_reponse';
select cron.schedule(
  'invest_propositions_sans_reponse',
  '23 * * * *',
  $cmd$select public.invest_traiter_propositions_sans_reponse(now());$cmd$
);
