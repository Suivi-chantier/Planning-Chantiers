-- ============================================================================
-- RETOUR ARRIÈRE — tâche 13 du projet portail-client-invest : alerte au bureau à
-- chaque message d'un client
-- (supabase/migrations/20261210230000_portail_client_invest_alerte_messages.sql).
--
-- 1. Sauvegarde datée, AVANT toute suppression : la trace d'alerte de chaque
--    message du client (public.invest_portail_messages_alerte_sauvegarde_20261210,
--    protégée par profero_collaborateurs_seulement, lecture administrateurs
--    seulement).
-- 2. Suppression des deux déclencheurs et de leurs fonctions, de l'index unique
--    partiel sur invest_action_notifications.
-- 3. invest_portail_messages_fige remise dans sa version de la tâche 12, à
--    l'identique ; contrainte et 5 colonnes de trace supprimées.
-- Les notifications déjà posées dans la cloche (source_module 'portail_message')
-- sont GARDÉES : ce sont des lignes ordinaires de la cloche, lisibles et
-- marquables comme lues comme les autres.
-- À exécuter d'un bloc (transaction).
-- ============================================================================
begin;

create table if not exists public.invest_portail_messages_alerte_sauvegarde_20261210 as
  select now() as sauvegarde_le, m.id as message_id, m.client_id, m.envoye_le, m.alerte_statut, m.alerte_destinataire_id,
         m.alerte_destinataire_role, m.alerte_notification_id, m.alerte_erreur
    from public.invest_portail_messages m
   where m.alerte_statut is not null;

do $$ declare t text := 'invest_portail_messages_alerte_sauvegarde_20261210'; begin
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
  execute format('grant select on public.%I to authenticated', t);
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'lecture_admin') then
    execute format('create policy lecture_admin on public.%I for select to authenticated using ((select public.is_admin()))', t);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'profero_collaborateurs_seulement') then
    execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
  end if;
end $$;

drop trigger if exists invest_portail_messages_alerte on public.invest_portail_messages;
drop trigger if exists invest_portail_messages_alerte_lue on public.invest_portail_messages;
drop function if exists public.invest_portail_messages_alerte();
drop function if exists public.invest_portail_messages_alerte_lue();
drop index if exists public.invest_action_notifications_portail_message_non_lue;

-- Message figé : définition de la tâche 12 (20261210220000), à l'identique.
create or replace function public.invest_portail_messages_fige()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.client_id, new.auteur, new.texte, new.envoye_le) is distinct from (old.id, old.client_id, old.auteur, old.texte, old.envoye_le)
     or (new.auteur_utilisateur_id is distinct from old.auteur_utilisateur_id and new.auteur_utilisateur_id is not null)
     or (old.lu_client_le is not null and new.lu_client_le is distinct from old.lu_client_le)
     or (old.lu_bureau_le is not null and new.lu_bureau_le is distinct from old.lu_bureau_le) then
    raise exception 'Un message envoyé ne se modifie pas.' using errcode = '23514';
  end if;
  return new;
end;
$$;

alter table public.invest_portail_messages
  drop constraint if exists invest_portail_messages_alerte,
  drop column if exists alerte_statut,
  drop column if exists alerte_destinataire_id,
  drop column if exists alerte_destinataire_role,
  drop column if exists alerte_notification_id,
  drop column if exists alerte_erreur;

commit;
