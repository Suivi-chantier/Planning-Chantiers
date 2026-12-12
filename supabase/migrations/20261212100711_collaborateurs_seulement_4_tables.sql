-- ============================================================================
-- Réservé aux collaborateurs : les 4 tables de public qui n'avaient pas la
-- policy restrictive profero_collaborateurs_seulement (constat du projet
-- « Chantiers sous-traités », 12/12/2026). Accord de François le 12/12/2026
-- (« oui corrige les tables aussi »).
--
-- État avant (vérifié en base le 12/12/2026) : RLS déjà activé sur les 4.
--   facture_couts_chantiers, avoirs_fournisseurs_imputations : une policy de
--     lecture pour tout compte connecté → désormais lecture par les seuls
--     collaborateurs actifs (comme toutes les autres tables).
--   _tmp_import_combree, planning_cells_sauvegarde_w51_20261211 : aucune
--     policy (donc déjà fermées), mais droits SQL ouverts à anon et
--     authenticated → droits retirés, en plus de la policy.
-- Aucune donnée modifiée. Aucune policy existante modifiée ni supprimée.
-- Appliquée le 12/12/2026 (version 20261212100711). Fichier préparé sous 20261212200000.
-- Retour arrière : sql/202612_collaborateurs_seulement_4_tables_rollback.sql
-- ============================================================================

create policy profero_collaborateurs_seulement on public.facture_couts_chantiers
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));

create policy profero_collaborateurs_seulement on public.avoirs_fournisseurs_imputations
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));

create policy profero_collaborateurs_seulement on public._tmp_import_combree
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));

create policy profero_collaborateurs_seulement on public.planning_cells_sauvegarde_w51_20261211
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));

-- Tables de travail / sauvegarde : aucun accès depuis l'application.
revoke all on table public._tmp_import_combree from anon, authenticated;
revoke all on table public.planning_cells_sauvegarde_w51_20261211 from anon, authenticated;
