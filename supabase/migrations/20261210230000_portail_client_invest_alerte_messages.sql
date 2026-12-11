-- ============================================================================
-- Portail client Invest v2 — tâche 13 : alerte au bureau à chaque message d'un
-- client dans son fil (tâche 12, table invest_portail_messages).
-- Projet : docs/projets/portail-client-invest.md (validation « auto »).
--
-- CE QUI SE PASSE QUAND UN CLIENT ÉCRIT
--   Le message est enregistré par portail_envoyer_message (tâche 12, SECURITY
--   DEFINER, propriétaire postgres). Un déclencheur sur la table choisit QUI
--   prévenir et pose une notification dans la cloche Invest
--   (invest_action_notifications, le même système que la tâche 11b) :
--     1. le conseiller du client : même règle que la carte « Votre conseiller »,
--        la réponse du client (tâche 10) et la relance « Sans réponse » (11b) :
--        invest_dossiers.conseiller_id du dossier non clos (sinon le plus
--        récent), collaborateur actif ;
--     2. sinon le responsable d'équipe désigné (tâche 11a), s'il est encore
--        collaborateur Invest actif (même règle que la 11b) ;
--     3. sinon PERSONNE : aucune notification, et le message porte
--        alerte_statut = 'aucun_destinataire' ; la fiche client l'affiche
--        (« aucun conseiller ni responsable à prévenir »).
--
-- UNE RAFALE NE FAIT PAS UNE NOTIFICATION PAR MESSAGE
--   Au plus UNE notification non lue par client et par destinataire :
--     - s'il en existe déjà une non lue (source_module 'portail_message', même
--       client, même destinataire), elle est MISE À JOUR (titre et texte :
--       « 3 messages non lus… ») au lieu d'en créer une autre ; sa date de
--       création reste celle du premier message (la cloche la classe donc à
--       l'ancienneté du plus ancien message non lu). La cloche relit la table
--       à chaque changement (abonnement temps réel sur tous les événements),
--       la mise à jour est donc visible aussitôt. Le message porte
--       alerte_statut = 'regroupe' ;
--     - sinon une nouvelle notification est créée (alerte_statut = 'notifie') ;
--     - la base le garantit : index unique partiel
--       invest_action_notifications_portail_message_non_lue
--       (destinataire, client) parmi les notifications 'portail_message' non
--       lues. Deux envois simultanés d'un même client sont déjà sérialisés par
--       le verrou de portail_envoyer_message (tâche 12).
--   La clé d'état (cle_etat) de la notification est propre au premier message
--   ('portail_message|<id du message>') : l'index unique existant
--   (destinataire_id, cle_etat) ne bloque donc jamais une nouvelle alerte une
--   fois la précédente lue.
--
-- QUAND LE BUREAU A LU
--   Dès qu'il ne reste plus aucun message non lu du client (réponse du bureau,
--   qui vaut lecture, ou « Marquer comme lus », tâche 12), les notifications
--   'portail_message' non lues de ce client passent « lues » (status 'read',
--   read_at et resolved_at) : la cloche et le bandeau disent la même chose.
--
-- UNE ERREUR DE NOTIFICATION N'EMPÊCHE JAMAIS LE MESSAGE D'ÊTRE ENREGISTRÉ
--   Tout le travail de notification est dans un bloc BEGIN … EXCEPTION WHEN
--   OTHERS (sous-transaction) : en cas d'erreur, la notification est annulée,
--   le message est enregistré quand même, et la trace n'est PAS silencieuse :
--     - le message porte alerte_statut = 'erreur' et alerte_erreur (code et
--       texte de l'erreur, 300 caractères au plus) : la fiche client affiche
--       « la notification n'a pas pu être créée, prévenez le conseiller » ;
--     - un avertissement (RAISE WARNING) part dans le journal de la base.
--   Même règle pour le passage « lu » des notifications : une erreur laisse la
--   notification non lue (avertissement au journal), la réponse du bureau est
--   enregistrée.
--
-- POURQUOI UN DÉCLENCHEUR « AVANT INSERTION » (BEFORE INSERT)
--   La trace (alerte_*) est écrite dans la ligne même du message, sans seconde
--   écriture ; si l'enregistrement du message échoue ensuite (contrainte), la
--   notification est annulée avec lui : jamais d'alerte pour un message qui
--   n'existe pas.
--
-- DROITS : AUCUN CHANGEMENT
--   - Les deux fonctions de déclencheur ne sont PAS SECURITY DEFINER : elles
--     s'exécutent avec les droits de l'appelant, qui est toujours une fonction
--     SECURITY DEFINER de la tâche 12 appartenant à postgres
--     (portail_envoyer_message pour l'insertion d'un message du client ;
--     invest_envoyer_message_client et invest_marquer_messages_client_lus pour
--     la lecture par le bureau). Personne d'autre ne peut écrire dans
--     invest_portail_messages (aucun droit INSERT / UPDATE pour authenticated
--     ni anon). postgres contourne la sécurité ligne à ligne (bypassrls),
--     vérifié en base le 10/12/2026.
--   - Aucune policy, aucun GRANT, aucune nouvelle table. Les 5 colonnes
--     ajoutées sont lisibles par ceux qui lisent déjà la table (collaborateurs
--     Invest avec CRM ou Structuration) ; la vue client portail_messages liste
--     ses 6 colonnes une à une : le client ne voit rien de l'alerte.
--   - Jamais invest_dossier_etapes ; aucun e-mail (tâche 14).
--
-- CHANGEMENT
--   1. invest_portail_messages : 5 colonnes de trace (alerte_statut,
--      alerte_destinataire_id, alerte_destinataire_role,
--      alerte_notification_id, alerte_erreur) + 1 contrainte (trace réservée aux
--      messages du client). Table vide en production le 10/12/2026.
--   2. invest_portail_messages_fige (tâche 12) redéfinie : la trace d'alerte
--      est figée elle aussi une fois le message enregistré.
--   3. Index unique partiel sur invest_action_notifications (aucune ligne
--      'portail_message' existante).
--   4. Fonction et déclencheur invest_portail_messages_alerte (BEFORE INSERT).
--   5. Fonction et déclencheur invest_portail_messages_alerte_lue
--      (AFTER UPDATE OF lu_bureau_le).
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_alerte_messages_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-alerte-messages.mjs
-- ============================================================================

-- 1. Trace de l'alerte, dans la ligne du message -----------------------------------------------------
alter table public.invest_portail_messages
  add column alerte_statut            text,
  add column alerte_destinataire_id   uuid,
  add column alerte_destinataire_role text,
  add column alerte_notification_id   uuid,
  add column alerte_erreur            text,
  add constraint invest_portail_messages_alerte check (
    (auteur = 'client' or (alerte_statut is null and alerte_destinataire_id is null and alerte_destinataire_role is null
                           and alerte_notification_id is null and alerte_erreur is null))
    and (alerte_statut is null or alerte_statut in ('notifie', 'regroupe', 'aucun_destinataire', 'erreur'))
    and (alerte_destinataire_role is null or alerte_destinataire_role in ('conseiller', 'responsable'))
    and (alerte_erreur is null or (alerte_statut = 'erreur' and char_length(alerte_erreur) <= 300))
  );
comment on column public.invest_portail_messages.alerte_statut is
  'Alerte au bureau pour un message du client (tâche 13) : notifie (notification créée), regroupe (notification non lue existante mise à jour), aucun_destinataire (ni conseiller ni responsable d''équipe), erreur (notification impossible, message enregistré quand même). Vide : message du bureau, ou message antérieur à la tâche 13. Jamais montré au client.';
comment on column public.invest_portail_messages.alerte_destinataire_id is 'Collaborateur prévenu (utilisateurs.id, trace sans clé étrangère). Jamais montré au client.';
comment on column public.invest_portail_messages.alerte_destinataire_role is 'conseiller (conseiller du dossier) | responsable (responsable d''équipe, faute de conseiller).';
comment on column public.invest_portail_messages.alerte_notification_id is 'Ligne de invest_action_notifications créée ou mise à jour.';
comment on column public.invest_portail_messages.alerte_erreur is 'Code et texte de l''erreur quand la notification n''a pas pu être créée (alerte_statut = erreur).';

-- 2. Message figé, trace d'alerte comprise -----------------------------------------------------------
create or replace function public.invest_portail_messages_fige()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.client_id, new.auteur, new.texte, new.envoye_le) is distinct from (old.id, old.client_id, old.auteur, old.texte, old.envoye_le)
     or (new.auteur_utilisateur_id is distinct from old.auteur_utilisateur_id and new.auteur_utilisateur_id is not null)
     or (old.lu_client_le is not null and new.lu_client_le is distinct from old.lu_client_le)
     or (old.lu_bureau_le is not null and new.lu_bureau_le is distinct from old.lu_bureau_le)
     or (new.alerte_statut, new.alerte_destinataire_id, new.alerte_destinataire_role, new.alerte_notification_id, new.alerte_erreur)
        is distinct from (old.alerte_statut, old.alerte_destinataire_id, old.alerte_destinataire_role, old.alerte_notification_id, old.alerte_erreur) then
    raise exception 'Un message envoyé ne se modifie pas.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- 3. Au plus une notification non lue par client et par destinataire ---------------------------------
create unique index invest_action_notifications_portail_message_non_lue
  on public.invest_action_notifications (destinataire_id, linked_entity_id)
  where source_module = 'portail_message' and status = 'unread' and read_at is null;

-- 4. Alerte à chaque message du client ---------------------------------------------------------------
create function public.invest_portail_messages_alerte()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_dest_id     uuid;
  v_dest_nom    text;
  v_role        text;
  v_client_nom  text;
  v_notif       uuid;
  v_non_lus     integer;
  v_premier     timestamptz;
  v_titre       text;
  v_texte       text;
  v_etat        text;
  v_msg         text;
begin
  if new.auteur is distinct from 'client' then
    return new;
  end if;
  begin
    -- a) Conseiller du client : même règle que la carte « Votre conseiller » et que la tâche 11b.
    select u.id, coalesce(nullif(btrim(u.nom), ''), u.email) into v_dest_id, v_dest_nom
      from public.invest_dossiers d
      join public.utilisateurs u on u.id = d.conseiller_id and u.actif is true
     where d.client_id = new.client_id
     order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc
     limit 1;
    if v_dest_id is not null then
      v_role := 'conseiller';
    else
      -- b) Sinon le responsable d'équipe désigné, encore collaborateur Invest actif (même règle que la tâche 11b).
      select u.id, coalesce(nullif(btrim(u.nom), ''), u.email) into v_dest_id, v_dest_nom
        from public.invest_responsable_equipe r
        join public.utilisateurs u on u.id = r.utilisateur_id
       where r.id and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%';
      if v_dest_id is not null then
        v_role := 'responsable';
      end if;
    end if;

    -- c) Personne à prévenir : aucune notification, l'état est gardé sur le message (affiché par la fiche client).
    if v_dest_id is null then
      new.alerte_statut := 'aucun_destinataire';
      return new;
    end if;

    select nullif(btrim(concat_ws(' ', nullif(btrim(c.prenom), ''), nullif(btrim(c.nom), ''))), '') into v_client_nom
      from public.invest_clients c where c.id = new.client_id;
    -- Messages du client encore non lus par le bureau, celui-ci compris (pas encore dans la table).
    select count(*) + 1, least(min(m.envoye_le), new.envoye_le) into v_non_lus, v_premier
      from public.invest_portail_messages m
     where m.client_id = new.client_id and m.auteur = 'client' and m.lu_bureau_le is null;

    v_titre := 'Message du client — ' || coalesce(v_client_nom, 'client');
    v_texte := case when v_non_lus > 1
                    then v_non_lus || ' messages non lus dans l''espace client, le plus ancien reçu le '
                    else 'Nouveau message dans l''espace client, reçu le ' end
      || to_char(v_premier at time zone 'Europe/Paris', 'DD/MM/YYYY "à" HH24:MI') || '. '
      || 'Engagement affiché au client : réponse sous 72 h ouvrées. Ouvrez la fiche client pour lire et répondre.'
      || case when v_role = 'responsable'
              then ' Aucun conseiller actif n''est rattaché à ce client : vous êtes prévenu en tant que responsable d''équipe.'
              else '' end;

    -- d) Une notification non lue existe déjà pour ce client et ce destinataire : on la met à jour.
    select n.id into v_notif
      from public.invest_action_notifications n
     where n.source_module = 'portail_message' and n.status = 'unread' and n.read_at is null
       and n.destinataire_id = v_dest_id::text and n.linked_entity_id = new.client_id::text
     limit 1
     for update;
    if v_notif is not null then
      update public.invest_action_notifications
         set title = v_titre, message = v_texte, recipient = v_dest_nom
       where id = v_notif;
      new.alerte_statut := 'regroupe';
    else
      insert into public.invest_action_notifications (
        recipient, title, message, linked_entity_type, linked_entity_id, source_module,
        priority, status, created_by, destinataire_id, categorie, cle_etat)
      values (
        v_dest_nom, v_titre, v_texte, 'client', new.client_id::text, 'portail_message',
        'high', 'unread', 'Espace client', v_dest_id::text, 'message', 'portail_message|' || new.id::text)
      returning id into v_notif;
      new.alerte_statut := 'notifie';
    end if;
    new.alerte_destinataire_id := v_dest_id;
    new.alerte_destinataire_role := v_role;
    new.alerte_notification_id := v_notif;
  exception when others then
    -- La notification est annulée (sous-transaction), le message est enregistré quand même ; trace visible.
    get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text;
    new.alerte_statut := 'erreur';
    new.alerte_destinataire_id := null;
    new.alerte_destinataire_role := null;
    new.alerte_notification_id := null;
    new.alerte_erreur := left(coalesce(v_etat, '?????') || ' : ' || coalesce(v_msg, 'erreur inconnue'), 300);
    raise warning 'Portail client : alerte non créée pour le message % du client % (%) : %', new.id, new.client_id, v_etat, v_msg;
  end;
  return new;
end;
$$;
comment on function public.invest_portail_messages_alerte() is
  'Déclencheur (avant insertion) : à chaque message du client, notification dans la cloche Invest au conseiller du client, sinon au responsable d''équipe, sinon personne (état gardé sur le message). Au plus une notification non lue par client et destinataire (mise à jour en cas de rafale). Une erreur n''empêche jamais l''enregistrement du message : trace dans alerte_statut / alerte_erreur et avertissement au journal. Pas SECURITY DEFINER : s''exécute sous portail_envoyer_message. Jamais invest_dossier_etapes. Tâche 13 du projet portail-client-invest.';
revoke all on function public.invest_portail_messages_alerte() from public, anon, authenticated;

create trigger invest_portail_messages_alerte before insert on public.invest_portail_messages
  for each row execute function public.invest_portail_messages_alerte();

-- 5. Plus aucun message non lu : la notification passe « lue » ----------------------------------------
create function public.invest_portail_messages_alerte_lue()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_etat text;
  v_msg  text;
begin
  if new.auteur = 'client' and old.lu_bureau_le is null and new.lu_bureau_le is not null then
    begin
      if not exists (select 1 from public.invest_portail_messages m
                      where m.client_id = new.client_id and m.auteur = 'client' and m.lu_bureau_le is null) then
        update public.invest_action_notifications n
           set status = 'read', read_at = coalesce(n.read_at, new.lu_bureau_le), resolved_at = coalesce(n.resolved_at, new.lu_bureau_le)
         where n.source_module = 'portail_message' and n.linked_entity_id = new.client_id::text
           and n.status = 'unread' and n.read_at is null;
      end if;
    exception when others then
      get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text;
      raise warning 'Portail client : notification de message non passée « lue » pour le client % (%) : %', new.client_id, v_etat, v_msg;
    end;
  end if;
  return null;
end;
$$;
comment on function public.invest_portail_messages_alerte_lue() is
  'Déclencheur (après lecture par le bureau) : quand plus aucun message du client n''est non lu, ses notifications « message du client » passent lues. Une erreur n''empêche jamais la réponse ou la lecture (avertissement au journal). Pas SECURITY DEFINER. Tâche 13 du projet portail-client-invest.';
revoke all on function public.invest_portail_messages_alerte_lue() from public, anon, authenticated;

create trigger invest_portail_messages_alerte_lue after update of lu_bureau_le on public.invest_portail_messages
  for each row execute function public.invest_portail_messages_alerte_lue();
