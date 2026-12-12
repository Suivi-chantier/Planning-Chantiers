-- ============================================================================
-- Tableau d'avancement des situations, tâche 1b (12/12/2026) — lecture des
-- devis ProGBat par le bureau. Fichier projet :
-- docs/projets/tableau-avancement-situations.md.
--
-- Accord explicite de François du 12/12/2026 (journal des décisions du
-- fichier projet), limité à cette policy : la page États financiers →
-- Avancement de chantier lit public.progbat_devis.
--
-- Migration PUREMENT ADDITIVE : une policy PERMISSIVE de LECTURE SEULE pour
-- `authenticated`, tous les collaborateurs sauf les ouvriers, sur le modèle de
-- « factures client bureau » (chantier_factures_client). La policy RESTRICTIVE
-- profero_collaborateurs_seulement reste en place et s'ajoute (un compte non
-- collaborateur actif ne lit toujours rien).
--
-- Rien d'autre : pas d'écriture (insert / update / delete restent réservés à
-- la fonction serveur, service_role), aucune fonction SECURITY DEFINER, aucune
-- autre table, aucune donnée lue ni modifiée.
-- Retour arrière : drop policy "devis progbat lecture bureau" on public.progbat_devis;
-- ============================================================================

create policy "devis progbat lecture bureau" on public.progbat_devis
  as permissive for select to authenticated
  using ((select not public.est_ouvrier()));
