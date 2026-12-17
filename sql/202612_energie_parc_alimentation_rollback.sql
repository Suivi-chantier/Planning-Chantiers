-- Retour arrière de supabase/migrations/20261217230000_energie_parc_alimentation.sql
-- (Pôle Énergie, tâche 1.2). Retire le déclencheur et sa fonction : les
-- signatures suivantes n'alimentent plus le parc. Les équipements déjà créés
-- restent (aucune suppression dans le parc).
drop trigger if exists chantier_mises_en_service_clim_vers_parc on public.chantier_mises_en_service_clim;
drop function if exists public.energie_parc_depuis_mise_en_service();
