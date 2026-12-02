-- Retour arrière de supabase/migrations/20261202125521_factures_frais_generaux.sql
-- (projet banque-et-factures, tâche 6). À n'exécuter qu'après avoir vérifié
-- qu'aucune facture de frais généraux n'est à garder : les colonnes supprimées
-- emportent la nature et la catégorie des factures saisies depuis.
--   select count(*) from public.factures where nature = 'frais_generaux';

drop trigger if exists factures_frais_generaux_sans_liaison on public.factures;
drop trigger if exists factures_frais_generaux_sans_cout on public.facture_bl;
drop trigger if exists factures_frais_generaux_sans_cout on public.facture_frais;
drop trigger if exists factures_frais_generaux_sans_cout on public.facture_couts_chantiers;
drop trigger if exists factures_frais_generaux_sans_cout on public.avoirs_fournisseurs_imputations;
drop function if exists public.refuser_facture_liee_en_frais_generaux();
drop function if exists public.refuser_cout_facture_frais_generaux();
drop index if exists public.factures_nature_date_idx;
alter table public.factures drop constraint if exists factures_categorie_fg_nature_check;
alter table public.factures drop constraint if exists factures_categorie_fg_check;
alter table public.factures drop constraint if exists factures_nature_check;
alter table public.factures drop column if exists categorie_fg;
alter table public.factures drop column if exists nature;
