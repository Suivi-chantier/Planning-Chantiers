-- Retour arrière de supabase/migrations/20261205150000_factures_a_attribuer_attribution.sql
-- (projet import-factures-groupe, tâche 2). Les lignes déjà attribuées
-- réapparaîtraient alors dans la liste « À attribuer » : à n'exécuter
-- qu'après avoir supprimé ces lignes (leurs factures restent dans `factures`).
--   select count(*) from public.factures_a_attribuer where attribuee_le is not null;
-- Aucune facture de `factures` n'est touchée.

drop index if exists public.factures_a_attribuer_non_attribuees_idx;
alter table public.factures_a_attribuer
  drop constraint if exists factures_a_attribuer_attribution_coherente,
  drop column if exists attribuee_facture_id,
  drop column if exists attribuee_le;
