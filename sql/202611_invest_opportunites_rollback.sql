-- Retour arrière de supabase/migrations/20261130150000_invest_opportunites.sql.
-- Supprime les trois tables, leurs fonctions de déclencheur et la séquence.
-- À n'utiliser que si les tables sont vides (elles ne portent aucune donnée avant la tâche 6).
drop table if exists public.invest_opportunite_evenements;
alter table if exists public.invest_opportunites drop constraint if exists invest_opportunites_version_courante_fk;
drop table if exists public.invest_opportunite_versions;
drop table if exists public.invest_opportunites;
drop function if exists public.invest_opportunite_version_figee();
drop function if exists public.invest_opportunites_touch_updated_at();
drop sequence if exists public.invest_opportunites_ref_seq;
