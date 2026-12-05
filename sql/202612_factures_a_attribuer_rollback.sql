-- Retour arrière de supabase/migrations/20261205120000_factures_a_attribuer.sql
-- (projet import-factures-groupe, tâche 1). À n'exécuter qu'après avoir
-- vérifié qu'aucune facture importée n'attend encore son attribution : la
-- suppression de la table emporte la liste « À attribuer ».
--   select count(*) from public.factures_a_attribuer;
-- Les PDF archivés dans factures-privees/a_attribuer/ restent dans le bucket.
-- Aucune facture de `factures` n'est touchée.

drop table if exists public.factures_a_attribuer;
