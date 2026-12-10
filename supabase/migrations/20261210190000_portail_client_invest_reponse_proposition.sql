-- ============================================================================
-- Portail client Invest v2 — tâche 10 : réponse du client à une proposition
-- d'investissement (« Intéressé », « J'ai une question », « Pas pour moi » avec
-- un motif), dans les 3 jours ; « Sans réponse » ensuite ; une tâche pour le
-- conseiller à chaque réponse.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : le client
-- reçoit un droit d'écriture ; à montrer à Matthieu avant application).
--
-- CHOIX : COLONNES SUR invest_opportunite_envois (pas de nouvelle table)
--   Une proposition envoyée reçoit UNE réponse au plus : la relation est 1 pour
--   1. Des colonnes sur la ligne d'envoi gardent la règle « une seule réponse »
--   dans de simples contraintes (aucune jointure, aucun doublon possible), la vue
--   client reste une ligne par proposition, et la table garde ses protections
--   actuelles (profero_collaborateurs_seulement, lecture bureau, AUCUNE policy
--   d'écriture). Une table à part aurait demandé une nouvelle ouverture et un
--   index unique pour obtenir la même garantie.
--
-- SÉPARATION AVEC LA TÂCHE 11
--   Tâche 10 (ici) : la réponse, ses contrôles, « Sans réponse » calculé à la
--   lecture, et UNE tâche conseiller par réponse (quelle qu'elle soit : rappeler
--   un client intéressé, répondre à une question, prendre note d'un refus).
--   Tâche 11 : après « Intéressé », la page de réservation Google Agenda du
--   conseiller proposée au client. Tâche 11b : relance planifiée « Sans
--   réponse » (elle réutilisera linked_entity_type / source_module ci-dessous).
--
-- CHANGEMENT (purement additif : aucune donnée existante modifiée ; 0 envoi en
-- base le 10/12/2026)
--   1. invest_opportunite_envois : 5 colonnes (reponse, reponse_motif,
--      reponse_texte, repondu_le, reponse_tache_id), 7 contraintes, un
--      déclencheur « une réponse ne se modifie plus ».
--        - réponse : interesse | question | pas_pour_moi ;
--        - réponse et date de réponse présentes ensemble ;
--        - RÉPONSE APRÈS LE DÉLAI REFUSÉE PAR LA BASE : repondu_le <= repondre_avant ;
--        - motif exigé pour « Pas pour moi », interdit sinon ; motif dans la liste :
--            budget        Au-dessus de mon budget
--            rentabilite   Rentabilité insuffisante pour moi
--            emplacement   L'emplacement ne me convient pas
--            travaux       Trop de travaux à prévoir
--            type_bien     Ce type de bien ne me correspond pas
--            calendrier    Ce n'est pas le bon moment pour moi
--            autre         Autre raison (précision obligatoire)
--        - texte libre : 500 caractères au plus, ni adresse e-mail, ni lien, ni
--          numéro de téléphone, ni balise (< >), ni caractère de contrôle
--          (fonction invest_reponse_texte_probleme, même règle pour la
--          contrainte et pour le message affiché au client).
--   2. public.invest_etat_reponse_envoi(statut, reponse, repondre_avant, a) —
--      fonction pure (IMMUTABLE) : repondue | retiree | en_attente |
--      sans_reponse | inconnu. Seul endroit où « Sans réponse » se calcule ;
--      les deux vues ci-dessous l'appellent avec now() : calcul à la lecture,
--      aucun traitement planifié.
--   3. public.portail_repondre_proposition(envoi, reponse, motif, texte) —
--      SECURITY DEFINER, search_path vide, appelée avec le jeton du client.
--      Contrôles AVANT toute écriture : client du portail connecté
--      (portail_client_id(), sinon 42501 : visiteur, compte sans portail,
--      collaborateur) ; réponse, motif et texte valides (22023) ; envoi de CE
--      client (sinon « introuvable », P0002, sans dire à qui il appartient) ;
--      envoi actif (23514) ; pas encore de réponse (23505) ; délai non dépassé
--      (23514). Ligne verrouillée (FOR UPDATE) : deux clics simultanés donnent
--      une réponse et UNE tâche, le second est refusé.
--      Écrit : la réponse sur l'envoi ; UNE tâche conseiller dans
--      invest_mission_actions (étape « Opportunités », visible_client = false,
--      sans relance e-mail automatique, responsable = conseiller du dossier,
--      sinon l'auteur de l'envoi) ; un événement « reponse_client » au journal
--      de l'opportunité. N'écrit JAMAIS dans invest_dossier_etapes (les deux
--      déclencheurs de invest_mission_actions n'y écrivent pas non plus).
--   4. Index unique invest_mission_actions_une_par_reponse : une seule tâche
--      par envoi pour source_module = 'portail_reponse_proposition' (0 ligne
--      concernée aujourd'hui : source_module est vide partout).
--   5. public.portail_propositions — même vue (create or replace), mêmes
--      colonnes dans le même ordre, plus 6 colonnes à la fin : repondre_avant,
--      etat_reponse, reponse, reponse_motif, reponse_texte, repondu_le.
--      Jamais reponse_tache_id ni le conseiller assigné.
--   6. public.invest_opportunite_envois_suivi — vue BUREAU (security_invoker :
--      les droits de la table s'appliquent à l'appelant, lecture Opportunités
--      ou CRM) : envoi + titre de la version + état de la réponse. Même calcul
--      que le client (point 2). Lue par la fiche opportunité et la fiche client.
--   7. public.portail_apercu_client — définition en service (version
--      20261210141628, pg_get_functiondef), seule la lecture des propositions
--      reçoit les 6 colonnes.
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_reponse_proposition_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-reponse-proposition.mjs
--                 node scripts/verif-portail-apercu.mjs
-- ============================================================================

-- 1. Colonnes de réponse sur l'envoi -----------------------------------------------------------
create function public.invest_reponse_texte_probleme(p_texte text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_texte is null then null
    when char_length(btrim(p_texte)) = 0 then 'Le message est vide.'
    when char_length(p_texte) > 500 then 'Le message dépasse 500 caractères.'
    when p_texte ~ '[<>]' or p_texte ~ '[\x01-\x09\x0b-\x1f\x7f]' then 'Le message contient des caractères non autorisés.'
    when p_texte ~ '@' then 'Pour votre sécurité, n''indiquez pas d''adresse e-mail dans le message.'
    when p_texte ~* '(https?://|www\.|\m[a-z0-9-]+\.(fr|com|net|org|io|eu|info|biz|be|ch)\M)' then 'Pour votre sécurité, n''indiquez pas de lien dans le message.'
    when p_texte ~ '([0-9][ .()-]{0,2}){8,}' then 'Pour votre sécurité, n''indiquez pas de numéro de téléphone dans le message : votre conseiller a déjà vos coordonnées.'
  end
$$;
comment on function public.invest_reponse_texte_probleme(text) is
  'Message libre d''une réponse client à une proposition : null si acceptable, sinon la raison du refus (vide, > 500 caractères, balise, e-mail, lien, téléphone). Utilisée par la contrainte et par portail_repondre_proposition. Tâche 10 du projet portail-client-invest.';
revoke all on function public.invest_reponse_texte_probleme(text) from public, anon, authenticated;

alter table public.invest_opportunite_envois
  add column reponse          text,
  add column reponse_motif    text,
  add column reponse_texte    text,
  add column repondu_le       timestamptz,
  add column reponse_tache_id uuid references public.invest_mission_actions(id) on delete set null;

comment on column public.invest_opportunite_envois.reponse is
  'Réponse du client depuis son espace : interesse | question | pas_pour_moi. Écrite uniquement par portail_repondre_proposition, une seule fois, avant repondre_avant.';
comment on column public.invest_opportunite_envois.reponse_motif is
  'Motif de « Pas pour moi » (liste fermée), LU PAR LE CLIENT et le bureau.';
comment on column public.invest_opportunite_envois.reponse_texte is
  'Message libre du client (500 caractères, sans e-mail, lien ni téléphone).';
comment on column public.invest_opportunite_envois.reponse_tache_id is
  'Tâche conseiller créée par la réponse (invest_mission_actions). Jamais montrée au client.';

alter table public.invest_opportunite_envois
  add constraint invest_opportunite_envois_reponse_valeur check (reponse is null or reponse in ('interesse', 'question', 'pas_pour_moi')),
  add constraint invest_opportunite_envois_reponse_datee check ((reponse is null) = (repondu_le is null)),
  add constraint invest_opportunite_envois_reponse_dans_delai check (repondu_le is null or repondu_le <= repondre_avant),
  add constraint invest_opportunite_envois_reponse_motif_exige check ((reponse is not distinct from 'pas_pour_moi') = (reponse_motif is not null)),
  add constraint invest_opportunite_envois_reponse_motif_valeur check (
    reponse_motif is null or reponse_motif in ('budget', 'rentabilite', 'emplacement', 'travaux', 'type_bien', 'calendrier', 'autre')),
  add constraint invest_opportunite_envois_reponse_texte_controle check (
    reponse_texte is null or (reponse is not null and public.invest_reponse_texte_probleme(reponse_texte) is null)),
  add constraint invest_opportunite_envois_reponse_autre_precision check (reponse_motif is distinct from 'autre' or reponse_texte is not null);

create unique index invest_opportunite_envois_une_tache on public.invest_opportunite_envois (reponse_tache_id) where reponse_tache_id is not null;

-- Une réponse donnée ne se modifie plus (seul le lien vers la tâche peut être vidé si la tâche est supprimée).
create function public.invest_opportunite_envois_reponse_figee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.reponse is not null and (new.reponse, new.reponse_motif, new.reponse_texte, new.repondu_le)
       is distinct from (old.reponse, old.reponse_motif, old.reponse_texte, old.repondu_le) then
    raise exception 'Une réponse du client ne se modifie pas.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger invest_opportunite_envois_reponse_figee before update on public.invest_opportunite_envois
  for each row execute function public.invest_opportunite_envois_reponse_figee();

-- 2. État de la réponse : SEUL endroit où « Sans réponse » se calcule --------------------------
create function public.invest_etat_reponse_envoi(p_statut text, p_reponse text, p_repondre_avant timestamptz, p_a timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_reponse in ('interesse', 'question', 'pas_pour_moi') then 'repondue'
    when p_reponse is not null then 'inconnu'
    when p_statut = 'retiree' then 'retiree'
    when p_statut is distinct from 'envoyee' or p_repondre_avant is null or p_a is null then 'inconnu'
    when p_a <= p_repondre_avant then 'en_attente'
    else 'sans_reponse'
  end
$$;
comment on function public.invest_etat_reponse_envoi(text, text, timestamptz, timestamptz) is
  'État de la réponse à une proposition, à l''instant p_a : repondue | retiree | en_attente | sans_reponse | inconnu. Appelée avec now() par portail_propositions et invest_opportunite_envois_suivi (calcul à la lecture). Tâche 10 du projet portail-client-invest.';
revoke all on function public.invest_etat_reponse_envoi(text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.invest_etat_reponse_envoi(text, text, timestamptz, timestamptz) to authenticated;

-- 3. Une seule tâche conseiller par réponse ------------------------------------------------------
create unique index invest_mission_actions_une_par_reponse
  on public.invest_mission_actions (linked_entity_id) where source_module = 'portail_reponse_proposition';

-- 4. Réponse du client ---------------------------------------------------------------------------
create function public.portail_repondre_proposition(p_envoi_id uuid, p_reponse text, p_motif text default null, p_texte text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_client     uuid := public.portail_client_id();
  v_reponse    text := nullif(btrim(coalesce(p_reponse, '')), '');
  v_motif      text := nullif(btrim(coalesce(p_motif, '')), '');
  v_texte      text := nullif(btrim(coalesce(p_texte, '')), '');
  v_probleme   text;
  v_envoi      public.invest_opportunite_envois%rowtype;
  v_titre      text;
  v_conseiller public.utilisateurs%rowtype;
  v_motif_lib  text;
  v_action     text;
  v_tache      uuid;
  v_maintenant timestamptz := now();
  v_jour       date := (now() at time zone 'Europe/Paris')::date;
begin
  -- 1. Client du portail connecté, AVANT toute lecture (visiteur, compte sans portail, collaborateur : refus).
  if v_client is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  -- 2. Contenu de la réponse.
  if p_envoi_id is null then
    raise exception 'Réponse refusée : proposition manquante.' using errcode = '22023';
  end if;
  if v_reponse is null or v_reponse not in ('interesse', 'question', 'pas_pour_moi') then
    raise exception 'Réponse refusée : choisissez « Intéressé », « J''ai une question » ou « Pas pour moi ».' using errcode = '22023';
  end if;
  if v_reponse = 'pas_pour_moi' and v_motif is null then
    raise exception 'Merci d''indiquer pourquoi cette proposition n''est pas pour vous.' using errcode = '22023';
  end if;
  if v_reponse <> 'pas_pour_moi' and v_motif is not null then
    raise exception 'Réponse refusée : un motif ne s''indique que pour « Pas pour moi ».' using errcode = '22023';
  end if;
  if v_motif is not null and v_motif not in ('budget', 'rentabilite', 'emplacement', 'travaux', 'type_bien', 'calendrier', 'autre') then
    raise exception 'Réponse refusée : motif inconnu.' using errcode = '22023';
  end if;
  if v_motif = 'autre' and v_texte is null then
    raise exception 'Merci de préciser en quelques mots la raison.' using errcode = '22023';
  end if;
  v_probleme := public.invest_reponse_texte_probleme(v_texte);
  if v_probleme is not null then
    raise exception '%', v_probleme using errcode = '22023';
  end if;

  -- 3. L'envoi : celui de CE client, verrouillé (deux clics simultanés passent l'un après l'autre).
  select * into v_envoi from public.invest_opportunite_envois
   where id = p_envoi_id and client_id = v_client
   for update;
  if not found then
    raise exception 'Cette proposition est introuvable.' using errcode = 'P0002';
  end if;
  if v_envoi.statut <> 'envoyee' then
    raise exception 'Cette proposition n''est plus disponible : votre conseiller l''a retirée.' using errcode = '23514';
  end if;
  if v_envoi.reponse is not null then
    raise exception 'Vous avez déjà répondu à cette proposition.' using errcode = '23505';
  end if;
  if v_maintenant > v_envoi.repondre_avant then
    raise exception 'Le délai de réponse de 3 jours est dépassé : votre conseiller reviendra vers vous.' using errcode = '23514';
  end if;

  -- 4. Titre de la version envoyée (validée, figée) et conseiller à prévenir.
  select nullif(btrim(v.donnees_publiques ->> 'titre'), '') into v_titre
    from public.invest_opportunite_versions v
   where v.id = v_envoi.version_id and v.validee_le is not null;
  if not found then
    raise exception 'Cette proposition n''est plus disponible.' using errcode = '23514';
  end if;
  -- Même règle que la carte « Votre conseiller » (portail_conseiller) : dossier non clos, sinon le plus récent.
  select u.* into v_conseiller
    from public.invest_dossiers d
    join public.utilisateurs u on u.id = d.conseiller_id and u.actif is true
   where d.client_id = v_client
   order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc
   limit 1;
  if v_conseiller.id is null and v_envoi.envoye_par is not null then
    select u.* into v_conseiller from public.utilisateurs u where u.id = v_envoi.envoye_par and u.actif is true;
  end if;

  v_motif_lib := case v_motif
    when 'budget' then 'au-dessus de son budget' when 'rentabilite' then 'rentabilité insuffisante'
    when 'emplacement' then 'emplacement' when 'travaux' then 'trop de travaux' when 'type_bien' then 'type de bien'
    when 'calendrier' then 'pas le bon moment' when 'autre' then 'autre raison' end;
  v_action := case v_reponse
      when 'interesse' then 'Proposition « ' || coalesce(v_titre, 'sans titre') || ' » : client intéressé, le rappeler'
      when 'question' then 'Proposition « ' || coalesce(v_titre, 'sans titre') || ' » : question du client, lui répondre'
      else 'Proposition « ' || coalesce(v_titre, 'sans titre') || ' » : pas pour le client (' || v_motif_lib || '), en tenir compte'
    end || ' — envoyée le ' || to_char(v_envoi.envoye_le at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI');
  -- Intitulé unique par client et par étape (contrainte existante) : cas d'un second envoi dans la même minute.
  if exists (select 1 from public.invest_mission_actions a where a.client_id = v_client and a.step_key = 'opportunites' and a.action_title = v_action) then
    v_action := v_action || ' — réf. ' || left(v_envoi.id::text, 8);
  end if;

  -- 5. Écritures : la tâche conseiller (une seule par réponse), la réponse, le journal de l'opportunité.
  insert into public.invest_mission_actions (
    client_id, step_key, step_label, step_index, etape, sort_order, action_title, status, due_date,
    responsable, responsable_email, responsable_id, commentaire, visible_client, due_reminder_enabled,
    linked_entity_type, linked_entity_id, source_module, source_context, created_by)
  values (
    v_client, 'opportunites', 'Opportunités', 7, 'opportunites', 999, v_action, 'a_faire',
    v_jour + case when v_reponse = 'pas_pour_moi' then 3 else 1 end,
    v_conseiller.nom, v_conseiller.email, v_conseiller.id,
    concat_ws(E'\n', 'Réponse du client depuis son espace client.', case when v_texte is not null then 'Message du client : ' || v_texte end),
    false, false,
    'invest_opportunite_envoi', v_envoi.id::text, 'portail_reponse_proposition',
    jsonb_build_object('envoi_id', v_envoi.id, 'opportunite_id', v_envoi.opportunite_id, 'reponse', v_reponse, 'motif', v_motif),
    'Espace client')
  returning id into v_tache;

  update public.invest_opportunite_envois
     set reponse = v_reponse, reponse_motif = v_motif, reponse_texte = v_texte, repondu_le = v_maintenant, reponse_tache_id = v_tache
   where id = v_envoi.id;

  insert into public.invest_opportunite_evenements (opportunite_id, type, detail, auteur)
  values (v_envoi.opportunite_id, 'reponse_client',
          jsonb_build_object('envoi_id', v_envoi.id, 'client_id', v_client, 'reponse', v_reponse, 'motif', v_motif, 'tache_id', v_tache), null);

  return jsonb_build_object('reponse', v_reponse, 'reponse_motif', v_motif, 'reponse_texte', v_texte, 'repondu_le', v_maintenant);
end;
$$;

comment on function public.portail_repondre_proposition(uuid, text, text, text) is
  'Espace client : le client connecté répond à une proposition reçue (Intéressé / J''ai une question / Pas pour moi + motif), une seule fois, dans le délai de 3 jours. Crée une tâche pour son conseiller. N''écrit jamais dans invest_dossier_etapes. Tâche 10 du projet portail-client-invest.';
revoke all on function public.portail_repondre_proposition(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.portail_repondre_proposition(uuid, text, text, text) to authenticated;

-- 5. Vue client : mêmes colonnes, plus l'état de la réponse --------------------------------------
create or replace view public.portail_propositions with (security_barrier = true) as
  select
    e.id,
    e.envoye_le,
    case when jsonb_typeof(v.donnees_publiques -> 'titre') = 'string' then nullif(btrim(v.donnees_publiques ->> 'titre'), '') end as titre,
    case when jsonb_typeof(v.donnees_publiques -> 'accroche') = 'string' then nullif(btrim(v.donnees_publiques ->> 'accroche'), '') end as accroche,
    case when jsonb_typeof(v.donnees_publiques -> 'description') = 'string' then nullif(btrim(v.donnees_publiques ->> 'description'), '') end as description,
    case when jsonb_typeof(v.donnees_publiques -> 'strategie') = 'string' then nullif(btrim(v.donnees_publiques ->> 'strategie'), '') end as strategie,
    case when jsonb_typeof(v.donnees_publiques -> 'ville') = 'string' then nullif(btrim(v.donnees_publiques ->> 'ville'), '') end as ville,
    case when jsonb_typeof(v.donnees_publiques -> 'secteur') = 'string' then nullif(btrim(v.donnees_publiques ->> 'secteur'), '') end as secteur,
    case when nullif(btrim(b.adresse), '') is not null
          and exists (select 1 from public.invest_dossiers d
                      where d.client_id = e.client_id
                        and d.lettre_mission_statut = 'signee'
                        and coalesce(d.statut, '') not in ('clos', 'abandonne'))
         then concat_ws(', ', btrim(b.adresse), nullif(btrim(concat_ws(' ', nullif(btrim(b.code_postal), ''), nullif(btrim(b.ville), ''))), '')) end as adresse,
    (select coalesce(jsonb_agg(to_jsonb(btrim(t.x #>> '{}')) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'points_forts') = 'array' then v.donnees_publiques -> 'points_forts' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'string' and btrim(t.x #>> '{}') <> '') as points_forts,
    (select coalesce(jsonb_agg(jsonb_build_object('libelle', t.x ->> 'libelle', 'texte', t.x ->> 'texte', 'nature', t.x ->> 'nature') order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'indicateurs') = 'array' then v.donnees_publiques -> 'indicateurs' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'object') as indicateurs,
    (select coalesce(jsonb_agg(jsonb_build_object('libelle', t.x ->> 'libelle', 'texte', t.x ->> 'texte', 'nature', t.x ->> 'nature', 'aConfirmer', (t.x -> 'aConfirmer') = 'true'::jsonb) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'financement') = 'array' then v.donnees_publiques -> 'financement' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'object' and coalesce(t.x ->> 'libelle', '') !~* 'honoraire') as financement,
    (select coalesce(jsonb_agg(jsonb_build_object('libelle', t.x ->> 'libelle', 'type', t.x ->> 'type', 'loyer', t.x ->> 'loyer', 'nature', t.x ->> 'nature', 'aConfirmer', (t.x -> 'aConfirmer') = 'true'::jsonb) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'logements') = 'array' then v.donnees_publiques -> 'logements' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'object') as logements,
    (select coalesce(jsonb_agg(to_jsonb(btrim(t.x #>> '{}')) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'risques') = 'array' then v.donnees_publiques -> 'risques' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'string' and btrim(t.x #>> '{}') <> '') as risques,
    (select coalesce(jsonb_agg(to_jsonb(btrim(t.x #>> '{}')) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'mentions') = 'array' then v.donnees_publiques -> 'mentions' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'string' and btrim(t.x #>> '{}') <> '') as mentions,
    v.valide_jusquau,
    e.repondre_avant,
    public.invest_etat_reponse_envoi(e.statut, e.reponse, e.repondre_avant, now()) as etat_reponse,
    e.reponse,
    e.reponse_motif,
    e.reponse_texte,
    e.repondu_le
  from public.invest_opportunite_envois e
  join public.invest_opportunite_versions v on v.id = e.version_id
  join public.invest_opportunites o on o.id = e.opportunite_id
  join public.invest_biens b on b.id = o.bien_id
  where e.statut = 'envoyee'
    and v.validee_le is not null
    and e.client_id = (select public.portail_client_id());
comment on view public.portail_propositions is
  'Espace client : propositions d''investissement envoyées au client connecté (portail_client_id()), contenu de la version VALIDÉE envoyée, champ par champ, et état de SA réponse (délai, « Sans réponse » calculé à la lecture). Adresse exacte seulement sous mission signée. Jamais le vendeur, l''agence, l''annonce, le prix d''acquisition, les honoraires, les notes, la tâche conseiller. Tâches 9 et 10 du projet portail-client-invest.';

revoke all on public.portail_propositions from public, anon, authenticated;
grant select on public.portail_propositions to authenticated;

-- 6. Vue bureau : envois et réponses, même calcul d'état que le client ----------------------------
create view public.invest_opportunite_envois_suivi with (security_invoker = true) as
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
    e.reponse_tache_id
  from public.invest_opportunite_envois e
  left join public.invest_opportunite_versions v on v.id = e.version_id;
comment on view public.invest_opportunite_envois_suivi is
  'Bureau : propositions envoyées aux clients et leur réponse (état calculé à la lecture par invest_etat_reponse_envoi, comme l''espace client). security_invoker : droits de la table (Opportunités ou CRM). Lue par la fiche opportunité et la fiche client. Tâche 10 du projet portail-client-invest.';
revoke all on public.invest_opportunite_envois_suivi from public, anon, authenticated;
grant select on public.invest_opportunite_envois_suivi to authenticated;

-- 7. Aperçu admin : même écran que le client, état de la réponse compris -------------------------
create or replace function public.portail_apercu_client(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_compte  uuid;
  v_claims  text;
  v_claim   text;
  v_sub     text;
  v_res     jsonb;
begin
  if not (coalesce(public.is_admin(), false) and coalesce(public.est_collaborateur_actif(), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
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

  v_claims := current_setting('request.jwt.claims', true);
  v_claim  := current_setting('request.jwt.claim', true);
  v_sub    := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', v_compte, 'role', 'authenticated', 'profero_population', 'client_invest')::text, true);

  select jsonb_build_object(
    'compte_portail', true,
    'client', (select to_jsonb(x) from (select v.prenom, v.nom, v.telephone from public.portail_client v limit 1) x),
    'dossiers', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.reference, v.libelle, v.statut, v.date_ouverture, v.lettre_mission_statut, v.lettre_mission_signee_le
      from public.portail_dossier v) x),
    'etapes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.etape, v.statut, v.date_debut, v.date_fin, v.client_doit_agir
      from public.portail_etapes v) x),
    'taches', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.step_label, v.action_title, v.status, v.due_date, v.completed_at
      from public.portail_taches v) x),
    'documents', (select coalesce(jsonb_agg(to_jsonb(x) order by x.partage_le desc), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.libelle, v.partage_le
      from public.portail_documents v) x),
    'evenements', (select coalesce(jsonb_agg(to_jsonb(x) order by x.survenu_le desc), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.type, v.resume, v.survenu_le
      from public.portail_evenements v order by v.survenu_le desc limit 10) x),
    'conseiller', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.nom_complet, v.photo, v.telephone, v.whatsapp, v.lien_rdv
      from public.portail_conseiller v) x),
    'recherche', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.budget, v.apport, v.rendement_vise, v.zones, v.strategie, v.travaux_acceptes
      from public.portail_recherche v) x),
    'biens', (select coalesce(jsonb_agg(to_jsonb(x) order by x.propose_le desc nulls last, x.id), '[]'::jsonb) from (
      select v.id, v.type_bien, v.ville, v.surface, v.prix, v.statut, v.motif_ecart, v.motif_precision, v.propose_le
      from public.portail_biens v) x),
    'propositions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.titre, v.accroche, v.description, v.strategie, v.ville, v.secteur, v.adresse, v.points_forts, v.indicateurs, v.financement, v.logements, v.risques, v.mentions, v.valide_jusquau, v.repondre_avant, v.etat_reponse, v.reponse, v.reponse_motif, v.reponse_texte, v.repondu_le
      from public.portail_propositions v) x),
    'memorandums', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoi_id), '[]'::jsonb) from (
      select v.envoi_id, v.version_numero, v.date_version, v.contenu
      from public.portail_memorandums v) x),
    'reponses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.section, v.statut, v.donnees, v.soumis_le, v.traite_le, v.note_traitement, v.modifie_le
      from public.portail_reponses v) x),
    'donnees_dossier', public.portail_donnees_dossier(),
    'pieces_demandees', public.portail_pieces_demandees(),
    'depots', (select coalesce(jsonb_agg(to_jsonb(x) order by x.depose_le desc), '[]'::jsonb) from (
      select v.id, v.piece_cle, v.libelle, v.nom_fichier, v.taille, v.statut, v.depose_le, v.motif
      from public.portail_depots v) x)
  ) into v_res;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim', coalesce(v_claim, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_res;
end;
$$;

comment on function public.portail_apercu_client(uuid) is
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes, critères de recherche, biens sélectionnés, propositions d''investissement avec l''état de la réponse, mémorandums compris) sous l''identité du compte portail du client. Tâches 3, 5b, 6, 7, 8, 9, 9b et 10 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
