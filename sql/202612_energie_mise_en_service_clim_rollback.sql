-- Retour arrière de supabase/migrations/20261217094423_energie_mise_en_service_clim.sql
-- (Profero Énergie, tâche 4). Supprime la seule table créée (et donc son
-- index, son déclencheur, ses droits et ses règles d'accès). Aucun autre objet
-- n'est touché. ATTENTION : efface les fiches de mise en service saisies.
drop table if exists public.chantier_mises_en_service_clim;
