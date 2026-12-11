-- ============================================================================
-- RETOUR ARRIÈRE — tâche 14 du projet portail-client-invest : récapitulatif
-- hebdomadaire par e-mail
-- (supabase/migrations/20261211100000_portail_client_invest_recap_hebdo.sql).
--
-- 1. Arrêt du créneau planifié (plus aucun appel du dispatcher).
-- 2. Sauvegarde datée, AVANT toute suppression : tout le journal
--    (public.invest_portail_recaps_sauvegarde_20261211, protégée par
--    profero_collaborateurs_seulement, lecture administrateurs seulement), et
--    la valeur du réglage d'envoi réel.
-- 3. Suppression de la fonction de lecture, du réglage et de la table.
-- À exécuter d'un bloc (transaction). La fonction Edge portail-recap-hebdo et
-- le job du dispatcher restent sans effet : la lecture refuse, rien ne part.
-- ============================================================================
begin;

select cron.unschedule(jobname) from cron.job where jobname = 'portail_recap_hebdo';

create table if not exists public.invest_portail_recaps_sauvegarde_20261211 as
  select now() as sauvegarde_le, r.*,
         (select c.value from public.planning_config c where c.key = 'portail_recap_hebdo') as reglage_envoi_reel
  from public.invest_portail_recaps r;

do $$ declare t text := 'invest_portail_recaps_sauvegarde_20261211'; begin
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

drop function if exists public.portail_recap_donnees(uuid);
delete from public.planning_config where key = 'portail_recap_hebdo';
drop table if exists public.invest_portail_recaps;

commit;
