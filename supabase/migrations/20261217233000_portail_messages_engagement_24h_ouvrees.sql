-- Portail client Profero Invest — engagement de réponse aux messages : 72 h → 24 h ouvrées
-- (décision de Matthieu du 17/12/2026, tâche 4k du projet lancement-portail-client).
--
-- Seul changement : le texte de la notification envoyée au conseiller dans la cloche Invest
-- (« Engagement affiché au client : réponse sous 24 h ouvrées. »). Le corps de la fonction est
-- recopié À L'IDENTIQUE de la définition en base au 17/12/2026 (pg_get_functiondef), à ce texte
-- près ; aucun commentaire n'est ajouté dans le corps, pour que la comparaison avant / après ne
-- porte que sur ce texte.
--
-- CREATE OR REPLACE conserve le propriétaire (postgres), les droits d'exécution
-- (postgres et service_role seulement), le commentaire de la fonction et le déclencheur.
-- Pas SECURITY DEFINER (inchangé), search_path vide (inchangé). Aucune donnée n'est réécrite :
-- les notifications déjà créées gardent leur texte.
--
-- Hors périmètre : le délai de réponse du client à une proposition d'investissement (72 heures,
-- contrainte invest_opportunite_envois_delai_72h) n'est pas concerné.

create or replace function public.invest_portail_messages_alerte()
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
    select u.id, coalesce(nullif(btrim(u.nom), ''), u.email) into v_dest_id, v_dest_nom
      from public.invest_dossiers d
      join public.utilisateurs u on u.id = d.conseiller_id and u.actif is true
     where d.client_id = new.client_id
     order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc
     limit 1;
    if v_dest_id is not null then
      v_role := 'conseiller';
    else
      select u.id, coalesce(nullif(btrim(u.nom), ''), u.email) into v_dest_id, v_dest_nom
        from public.invest_responsable_equipe r
        join public.utilisateurs u on u.id = r.utilisateur_id
       where r.id and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%';
      if v_dest_id is not null then
        v_role := 'responsable';
      end if;
    end if;
    if v_dest_id is null then
      new.alerte_statut := 'aucun_destinataire';
      return new;
    end if;
    select nullif(btrim(concat_ws(' ', nullif(btrim(c.prenom), ''), nullif(btrim(c.nom), ''))), '') into v_client_nom
      from public.invest_clients c where c.id = new.client_id;
    select count(*) + 1, least(min(m.envoye_le), new.envoye_le) into v_non_lus, v_premier
      from public.invest_portail_messages m
     where m.client_id = new.client_id and m.auteur = 'client' and m.lu_bureau_le is null;
    v_titre := 'Message du client — ' || coalesce(v_client_nom, 'client');
    v_texte := case when v_non_lus > 1
                    then v_non_lus || ' messages non lus dans l''espace client, le plus ancien reçu le '
                    else 'Nouveau message dans l''espace client, reçu le ' end
      || to_char(v_premier at time zone 'Europe/Paris', 'DD/MM/YYYY "à" HH24:MI') || '. '
      || 'Engagement affiché au client : réponse sous 24 h ouvrées. Ouvrez la fiche client pour lire et répondre.'
      || case when v_role = 'responsable'
              then ' Aucun conseiller actif n''est rattaché à ce client : vous êtes prévenu en tant que responsable d''équipe.'
              else '' end;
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
