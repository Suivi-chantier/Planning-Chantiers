-- Retour arrière de supabase/migrations/20261130170000_invest_opportunites_validation.sql
-- Retire le contrôle de validation en base ; le contrôle de l'écran reste. Aucune donnée touchée.
drop trigger if exists invest_opportunite_versions_validation on public.invest_opportunite_versions;
drop function if exists public.invest_opportunite_version_validation();
