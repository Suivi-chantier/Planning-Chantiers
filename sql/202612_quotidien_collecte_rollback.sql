-- ============================================================================
-- RETOUR ARRIÈRE — tâche 15 du projet portail-client-invest : collecte du
-- quotidien immobilier (supabase/migrations/20261211130000_quotidien_collecte.sql).
--
-- 1. Arrêt du créneau planifié (plus aucun appel du dispatcher).
-- 2. Sauvegardes datées, AVANT toute suppression, des trois tables
--    (public.invest_quotidien_*_sauvegarde_20261211, protégées par
--    profero_collaborateurs_seulement, lecture administrateurs seulement).
-- 3. Suppression des trois tables.
-- À exécuter d'un bloc (transaction). Le job du dispatcher reste sans effet :
-- son écriture échoue et il le signale dans sa réponse.
-- ============================================================================
begin;

select cron.unschedule(jobname) from cron.job where jobname = 'quotidien_collecte';

create table if not exists public.invest_quotidien_passages_sauvegarde_20261211 as
  select now() as sauvegarde_le, p.* from public.invest_quotidien_passages p;
create table if not exists public.invest_quotidien_collectes_sauvegarde_20261211 as
  select now() as sauvegarde_le, c.* from public.invest_quotidien_collectes c;
create table if not exists public.invest_quotidien_elements_sauvegarde_20261211 as
  select now() as sauvegarde_le, e.* from public.invest_quotidien_elements e;

do $$ declare t text; begin
  foreach t in array array['invest_quotidien_passages_sauvegarde_20261211', 'invest_quotidien_collectes_sauvegarde_20261211', 'invest_quotidien_elements_sauvegarde_20261211'] loop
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

drop table if exists public.invest_quotidien_elements;
drop table if exists public.invest_quotidien_collectes;
drop table if exists public.invest_quotidien_passages;

commit;
