-- ============================================================================
-- RETOUR ARRIÈRE — tâche 7 du projet opportunites-reseaux-sociaux : provenance
-- des demandes (supabase/migrations/20261210233000_invest_opportunite_demandes_canal.sql).
--
-- Supprime la colonne `canal` (et avec elle sa contrainte
-- invest_opportunite_demandes_canal_check) : la provenance déjà enregistrée est
-- perdue, les demandes elles-mêmes sont conservées. Après ce retour arrière, le
-- code continue d'enregistrer les demandes (sans provenance, affichées
-- « Page (provenance non suivie) »).
-- Pour garder une trace de la provenance avant de la supprimer :
--
--   select id, canal from public.invest_opportunite_demandes where canal <> 'page';
--
-- À exécuter d'un bloc (transaction).
-- ============================================================================
begin;

alter table public.invest_opportunite_demandes
  drop column if exists canal;

commit;
