-- Retour arrière de supabase/migrations/20261217160000_energie_mise_en_service_signature.sql
-- (Profero Énergie, tâche 5). Retire les déclencheurs, la fonction, les
-- contrôles et les colonnes ajoutés, et remet le contrôle de statut de la
-- tâche 4 ('brouillon' seul).
-- ATTENTION : échoue tant qu'une fiche signée existe (le contrôle 'brouillon'
-- seul la refuserait) : c'est voulu, une fiche signée ne s'efface pas en
-- silence. Il faudrait d'abord la sauvegarder dans une table datée.
drop trigger if exists chantier_mises_en_service_clim_sans_truncate on public.chantier_mises_en_service_clim;
drop trigger if exists chantier_mises_en_service_clim_verrou on public.chantier_mises_en_service_clim;
drop function if exists public.mise_en_service_clim_verrou();
drop index if exists public.chantier_mises_en_service_clim_refait_depuis_idx;
alter table public.chantier_mises_en_service_clim
  drop constraint if exists chantier_mises_en_service_clim_signatures_taille,
  drop constraint if exists chantier_mises_en_service_clim_signature_technicien_forme,
  drop constraint if exists chantier_mises_en_service_clim_empreinte_format,
  drop constraint if exists chantier_mises_en_service_clim_signee_complete,
  drop constraint if exists chantier_mises_en_service_clim_statut_check;
alter table public.chantier_mises_en_service_clim
  add constraint chantier_mises_en_service_clim_statut_check check (statut in ('brouillon'));
alter table public.chantier_mises_en_service_clim
  drop column if exists refait_depuis,
  drop column if exists signee_par,
  drop column if exists signee_le,
  drop column if exists signature_technicien,
  drop column if exists signature_client,
  drop column if exists empreinte,
  drop column if exists contenu_signe;
