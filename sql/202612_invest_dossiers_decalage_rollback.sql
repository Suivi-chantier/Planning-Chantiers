-- Retour arrière de supabase/migrations/20261217150458_invest_dossiers_decalage.sql
-- (CRM Clients, frise en 4 phases, tâche 3b : décaler un dossier).
-- ATTENTION : efface les dates de reprise et motifs de décalage saisis depuis la mise en ligne.
-- Les dossiers restent au statut où ils sont (un dossier décalé reste « suspendu »).
alter table public.invest_dossiers
  drop constraint if exists invest_dossiers_motif_decalage_longueur,
  drop constraint if exists invest_dossiers_statut_avant_decalage_check,
  drop column if exists date_reprise_prevue,
  drop column if exists motif_decalage,
  drop column if exists decale_le,
  drop column if exists decale_par_id,
  drop column if exists statut_avant_decalage,
  drop column if exists repris_le,
  drop column if exists repris_par_id;
