-- Retour arrière de supabase/migrations/*_tickets_caisse.sql
-- (projet banque-et-factures, tâche 7). À n'exécuter qu'après avoir vérifié
-- qu'aucun TTC de ticket n'est à garder : les colonnes supprimées emportent
-- les montants TTC / TVA lus sur les tickets de chantier saisis depuis.
--   select count(*) from public.commandes where montant_ttc is not null or montant_tva is not null;
-- Les tickets eux-mêmes (commandes, factures de frais généraux) restent.

alter table public.factures drop constraint if exists factures_ticket_frais_generaux_check;
alter table public.commandes drop column if exists montant_tva;
alter table public.commandes drop column if exists montant_ttc;
