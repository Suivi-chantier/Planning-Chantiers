-- Retour arrière de supabase/migrations/20261218010130_energie_contrats_entretien.sql
-- (Pôle Énergie, tâche 4.1). Retire les deux tables nouvelles (contrats
-- d'entretien et équipements couverts). Le parc, les interventions et les
-- clients ne sont pas touchés. ATTENTION : supprime les contrats saisis ;
-- les sauvegarder avant si les tables contiennent des données réelles.
drop table if exists public.energie_contrats_equipements;
drop table if exists public.energie_contrats_entretien;
