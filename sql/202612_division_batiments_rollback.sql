-- Retour arrière de supabase/migrations/20261209140000_division_batiments.sql
-- (projet division-batiments, tâche 3). Supprime les 20 tables division_*,
-- leurs déclencheurs, index et policies (emportés avec les tables), et les
-- 6 fonctions de la migration. Aucune table existante n'est touchée.
--
-- À n'exécuter qu'après avoir vérifié qu'aucune étude n'existe encore : la
-- suppression emporte toutes les études et leur historique.
--   select count(*) from public.division_etudes;
-- Les DXF déposés dans chantier-documents/division/ restent dans le bucket.

drop table if exists public.division_assistant_limites;
drop table if exists public.division_assistant_appels;
drop table if exists public.division_assistant_actions;
drop table if exists public.division_assistant_conversations;
drop table if exists public.division_revisions;
drop table if exists public.division_variantes;
drop table if exists public.division_selections_scenario;
drop table if exists public.division_lots;
drop table if exists public.division_scenarios;
drop table if exists public.division_generations;
drop table if exists public.division_fiches_releve;
drop table if exists public.division_reglages_regles_pro;
drop table if exists public.division_reglages_gammes;
drop table if exists public.division_validations_niveau;
drop table if exists public.division_versions_plan;
drop table if exists public.division_imports;
drop table if exists public.division_fichiers_sources;
drop table if exists public.division_niveaux;
drop table if exists public.division_batiments;
drop table if exists public.division_etudes;

drop function if exists public.division_ajouter_revision(uuid, integer, jsonb);
drop function if exists public.division_creer_variante(jsonb, jsonb);
drop function if exists public.division_enregistrer_generation(jsonb, jsonb);
drop function if exists public.division_maj_date();
drop function if exists public.division_assistant_action_figee();
drop function if exists public.division_ajout_seul();
