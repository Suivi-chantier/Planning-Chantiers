-- ============================================================================
-- RETOUR ARRIÈRE — tâche 11a du projet portail-client-invest :
-- réglage « Responsable d'équipe »
-- (supabase/migrations/20261210200000_invest_responsable_equipe.sql).
--
-- 1. Sauvegarde datée du réglage et de son historique (tables
--    *_sauvegarde_20261210, protégées par profero_collaborateurs_seulement,
--    lecture administrateurs seulement), pour pouvoir revenir en arrière.
-- 2. Suppression des 3 fonctions puis des 2 tables.
-- Rien d'autre n'est touché (aucune autre table, policy ni fonction).
-- À exécuter d'un bloc (transaction).
-- ============================================================================
begin;

create table if not exists public.invest_responsable_equipe_sauvegarde_20261210 as
  select now() as sauvegarde_le, r.* from public.invest_responsable_equipe r;
create table if not exists public.invest_responsable_equipe_historique_sauvegarde_20261210 as
  select now() as sauvegarde_le, h.* from public.invest_responsable_equipe_historique h;

do $$ declare t text; begin
  foreach t in array array['invest_responsable_equipe_sauvegarde_20261210', 'invest_responsable_equipe_historique_sauvegarde_20261210'] loop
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

drop function if exists public.invest_responsable_equipe_candidats();
drop function if exists public.invest_responsable_equipe_lire();
drop function if exists public.invest_designer_responsable_equipe(uuid);
drop table if exists public.invest_responsable_equipe_historique;
drop table if exists public.invest_responsable_equipe;

commit;
