-- ============================================================================
-- Tableau d'avancement des situations, tâche 3a-bis (12/12/2026) — ouverture
-- au bureau des 7 tables de la tâche 3a. Fichier projet :
-- docs/projets/tableau-avancement-situations.md.
--
-- Accord explicite de François du 12/12/2026 (journal des décisions du
-- fichier projet : « ouvre les tables au bureau ») : lecture et écriture pour
-- tous les collaborateurs sauf les ouvriers, sur le modèle de « factures
-- client bureau » (chantier_factures_client : (select not est_ouvrier())).
--
-- Migration PUREMENT ADDITIVE : uniquement des policies PERMISSIVE pour
-- `authenticated`. La policy RESTRICTIVE profero_collaborateurs_seulement de
-- chaque table reste en place et s'ajoute (un compte non collaborateur actif
-- ne lit et n'écrit toujours rien ; un ouvrier non plus).
--
-- Au plus étroit utile, pour protéger l'historique :
-- - situations_avancement : lecture, création, modification (valider, poser
--   remplacee_par_id) ; suppression d'un BROUILLON seulement ;
-- - situations_avancement_lignes, situations_avancement_valeurs (valeurs
--   figées) : lecture et création seulement — aucune modification ni
--   suppression par l'application ;
-- - situations_avancement_forcages, situations_avancement_lignes_manuelles,
--   situations_avancement_bases, chantiers_litiges : lecture, création,
--   modification, suppression.
--
-- Rien d'autre : aucune fonction (SECURITY DEFINER ou non), aucun trigger,
-- aucun rôle, aucune autre table, aucune donnée lue ni modifiée.
-- Appliquée le 12/12/2026 (version 20261212075922) ; vérifiée avant (policies
-- absentes), simulée dans une transaction annulée (comptable / ouvrier) et
-- après (12 policies présentes, RESTRICTIVE intacte).
-- Retour arrière : drop policy des 12 policies ci-dessous.
-- ============================================================================

-- ─── 1. Situations (versions) ───────────────────────────────────────────────
create policy "situations avancement lecture bureau" on public.situations_avancement
  as permissive for select to authenticated
  using ((select not public.est_ouvrier()));
create policy "situations avancement creation bureau" on public.situations_avancement
  as permissive for insert to authenticated
  with check ((select not public.est_ouvrier()));
create policy "situations avancement modification bureau" on public.situations_avancement
  as permissive for update to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
create policy "situations avancement suppression brouillon bureau" on public.situations_avancement
  as permissive for delete to authenticated
  using ((select not public.est_ouvrier()) and statut = 'brouillon');

-- ─── 2. Lignes figées : lecture et création seulement ──────────────────────
create policy "situations lignes lecture bureau" on public.situations_avancement_lignes
  as permissive for select to authenticated
  using ((select not public.est_ouvrier()));
create policy "situations lignes creation bureau" on public.situations_avancement_lignes
  as permissive for insert to authenticated
  with check ((select not public.est_ouvrier()));

-- ─── 3. Valeurs figées : lecture et création seulement ─────────────────────
create policy "situations valeurs lecture bureau" on public.situations_avancement_valeurs
  as permissive for select to authenticated
  using ((select not public.est_ouvrier()));
create policy "situations valeurs creation bureau" on public.situations_avancement_valeurs
  as permissive for insert to authenticated
  with check ((select not public.est_ouvrier()));

-- ─── 4 à 7. Forçages, lignes manuelles, bases, litiges : tout ──────────────
create policy "situations forcages bureau" on public.situations_avancement_forcages
  as permissive for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
create policy "situations lignes manuelles bureau" on public.situations_avancement_lignes_manuelles
  as permissive for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
create policy "situations bases bureau" on public.situations_avancement_bases
  as permissive for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
create policy "chantiers litiges bureau" on public.chantiers_litiges
  as permissive for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
