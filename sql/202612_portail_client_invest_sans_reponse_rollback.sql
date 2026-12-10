-- ============================================================================
-- RETOUR ARRIÈRE — tâche 11b du projet portail-client-invest :
-- propositions « Sans réponse » (relance, notification) et « Confier à un autre
-- conseiller » (supabase/migrations/20261210210000_portail_client_invest_sans_reponse.sql).
--
-- 1. Sauvegarde datée, AVANT toute suppression (tables *_sauvegarde_20261210,
--    protégées par profero_collaborateurs_seulement, lecture administrateurs
--    seulement) : l'historique des réattributions et les marques de traitement
--    des envois. L'historique garde l'ancien et le nouveau conseiller de chaque
--    client confié : c'est lui qui permet de remettre l'ancien conseiller à la
--    main si on le souhaite (ce script ne réécrit AUCUN conseiller).
-- 2. Arrêt de la tâche planifiée, suppression des 3 fonctions, retour de la vue
--    bureau à sa définition de la tâche 10, suppression de l'index, des colonnes
--    et de la table.
-- Les tâches de relance et les notifications déjà créées restent (ce sont des
-- tâches et des notifications ordinaires, que le bureau peut clore).
-- À exécuter d'un bloc (transaction).
-- ============================================================================
begin;

create table if not exists public.invest_conseiller_reattributions_sauvegarde_20261210 as
  select now() as sauvegarde_le, h.* from public.invest_conseiller_reattributions h;
create table if not exists public.invest_opportunite_envois_relances_sauvegarde_20261210 as
  select now() as sauvegarde_le, e.id as envoi_id, e.relance_tache_id, e.relance_creee_le, e.responsable_notifie_le, e.responsable_notifie_id
    from public.invest_opportunite_envois e
   where e.relance_creee_le is not null or e.responsable_notifie_le is not null;

do $$ declare t text; begin
  foreach t in array array['invest_conseiller_reattributions_sauvegarde_20261210', 'invest_opportunite_envois_relances_sauvegarde_20261210'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'lecture_admin') then
      execute format('create policy lecture_admin on public.%I for select to authenticated using ((select public.is_admin()))', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'profero_collaborateurs_seulement') then
      execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
    end if;
  end loop;
end $$;

select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'invest_propositions_sans_reponse';

drop function if exists public.invest_confier_client_contexte(uuid);
drop function if exists public.invest_confier_client_conseiller(uuid, uuid, text);
drop function if exists public.invest_traiter_propositions_sans_reponse(timestamptz);

-- Vue bureau : définition de la tâche 10 (20261210190000), à l'identique.
drop view if exists public.invest_opportunite_envois_suivi;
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
revoke all on public.invest_opportunite_envois_suivi from public, anon, authenticated;
grant select on public.invest_opportunite_envois_suivi to authenticated;

drop index if exists public.invest_mission_actions_une_relance;
alter table public.invest_opportunite_envois drop constraint if exists invest_opportunite_envois_notifie_complet;
alter table public.invest_opportunite_envois
  drop column if exists relance_tache_id,
  drop column if exists relance_creee_le,
  drop column if exists responsable_notifie_le,
  drop column if exists responsable_notifie_id;
drop table if exists public.invest_conseiller_reattributions;

commit;
