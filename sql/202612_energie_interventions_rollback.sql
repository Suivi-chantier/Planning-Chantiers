-- Retour arrière de supabase/migrations/20261217235500_energie_interventions.sql
-- (Pôle Énergie, tâche 1.3a). Retire le déclencheur « mise en service →
-- première intervention » et sa fonction, puis la table des interventions
-- (avec son verrou). Le parc d'équipements et le déclencheur de la tâche 1.2
-- ne sont pas touchés. ATTENTION : supprime les interventions saisies ;
-- les sauvegarder avant si la table contient des données réelles.
drop trigger if exists energie_equipements_vers_interventions on public.energie_equipements;
drop function if exists public.energie_intervention_depuis_parc();
drop table if exists public.energie_interventions;
drop function if exists public.energie_intervention_verrou();
