-- Retour arrière de supabase/migrations/20261212100711_collaborateurs_seulement_4_tables.sql
-- (rend l'état du 12/12/2026 avant correction).
drop policy if exists profero_collaborateurs_seulement on public.facture_couts_chantiers;
drop policy if exists profero_collaborateurs_seulement on public.avoirs_fournisseurs_imputations;
drop policy if exists profero_collaborateurs_seulement on public._tmp_import_combree;
drop policy if exists profero_collaborateurs_seulement on public.planning_cells_sauvegarde_w51_20261211;
grant all on table public._tmp_import_combree to anon, authenticated;
grant all on table public.planning_cells_sauvegarde_w51_20261211 to anon, authenticated;
