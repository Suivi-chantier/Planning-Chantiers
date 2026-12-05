-- ============================================================================
-- Import groupé de factures — tâche 2 : attribution une par une.
-- Projet : docs/projets/import-factures-groupe.md
--
-- CE QUE CE FICHIER AJOUTE (rien d'autre)
--   Deux colonnes sur la table EXISTANTE factures_a_attribuer (créée par
--   20261205120000_factures_a_attribuer.sql, déjà protégée par
--   profero_collaborateurs_seulement et bureau_all) :
--     attribuee_facture_id : facture (`factures`) créée à l'attribution, par
--                            le circuit existant (chantier « à rapprocher »
--                            ou frais généraux). Vidée si cette facture est
--                            supprimée plus tard ;
--     attribuee_le         : moment de l'attribution.
--   Une ligne attribuée quitte la liste « À attribuer » mais RESTE en base :
--   son empreinte (index unique existant) empêche de réimporter le même PDF.
--   Un contrôle de cohérence et un index sur les lignes non attribuées.
--
-- CE QUE CE FICHIER NE FAIT PAS
--   Aucune donnée écrite ni modifiée (la table est vide ou ne contient que des
--   lignes non attribuées : les deux colonnes valent NULL), aucune policy,
--   aucune fonction, aucun bucket, aucune facture de `factures` touchée.
--
-- Retour arrière : sql/202612_factures_a_attribuer_attribution_rollback.sql
-- ============================================================================

alter table public.factures_a_attribuer
  add column attribuee_facture_id uuid references public.factures(id) on delete set null,
  add column attribuee_le timestamptz;

alter table public.factures_a_attribuer
  add constraint factures_a_attribuer_attribution_coherente
  check (attribuee_facture_id is null or attribuee_le is not null);

comment on column public.factures_a_attribuer.attribuee_facture_id is
  'Facture créée à l''attribution (chantier ou frais généraux), par le circuit existant.';
comment on column public.factures_a_attribuer.attribuee_le is
  'Attribuée le : la ligne quitte la liste « À attribuer », son empreinte reste (pas de réimport).';

create index factures_a_attribuer_non_attribuees_idx
  on public.factures_a_attribuer (created_at desc) where attribuee_le is null;
