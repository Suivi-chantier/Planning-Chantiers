-- ============================================================================
-- RETOUR ARRIÈRE — tâche 16 du projet portail-client-invest : brouillons du
-- quotidien immobilier (supabase/migrations/20261214180000_quotidien_brouillons.sql).
--
-- 1. Arrêt du créneau planifié (plus aucun brouillon, plus d'e-mail du matin).
-- 2. Retrait de la fonction de validation (plus aucune écriture des utilisateurs).
-- 3. Sauvegardes datées, AVANT toute suppression, des deux tables
--    (public.invest_quotidien_*_sauvegarde_20261214b, protégées par
--    profero_collaborateurs_seulement, lecture administrateurs seulement).
-- 4. Suppression des deux tables.
-- À exécuter d'un bloc (transaction). Le job du dispatcher reste sans effet :
-- son écriture échoue et il le signale dans sa réponse.
-- ============================================================================
begin;

select cron.unschedule(jobname) from cron.job where jobname = 'quotidien_brouillons';

drop function if exists public.invest_quotidien_decider_article(uuid, text, text);

create table if not exists public.invest_quotidien_articles_sauvegarde_20261214b as
  select now() as sauvegarde_le, a.* from public.invest_quotidien_articles a;
create table if not exists public.invest_quotidien_redactions_sauvegarde_20261214b as
  select now() as sauvegarde_le, r.* from public.invest_quotidien_redactions r;

do $$ declare t text; begin
  foreach t in array array['invest_quotidien_articles_sauvegarde_20261214b', 'invest_quotidien_redactions_sauvegarde_20261214b'] loop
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

drop table if exists public.invest_quotidien_articles;
drop table if exists public.invest_quotidien_redactions;

commit;
