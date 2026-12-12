-- Retour arrière de supabase/migrations/20261212180000_sous_traitant_envois.sql
-- (Chantiers sous-traités, tâche 13 : envois du sous-traitant).
--
-- Rétablit exactement l'état d'avant : fonctions retirées, colonnes ajoutées
-- à factures_a_attribuer retirées, tables des envois supprimées.
-- ATTENTION : supprime les comptes rendus et la trace des fichiers envoyés
-- par les sous-traitants. Les fichiers eux-mêmes restent dans les buckets
-- (dossiers « sous-traitants/ ») ; les factures déjà dans « À attribuer »
-- y restent (comme une facture importée par Profero). Sauvegarder d'abord
-- les deux tables si elles contiennent des lignes.
-- Puis : npx supabase migration repair --status reverted 20261212180000 --linked
begin;

drop function if exists public.sous_traitant_mes_envois(text);
drop function if exists public.sous_traitant_envoyer_compte_rendu(text, date, text, uuid[]);
drop function if exists public.sous_traitant_confirmer_depot(uuid, uuid, boolean, text, bigint, text);
drop function if exists public.sous_traitant_preparer_depot(text, text, text, text, text, bigint);

alter table public.factures_a_attribuer
  drop column if exists sous_traitant_depot_id,
  drop column if exists chantier_propose_id,
  drop column if exists origine;

alter table if exists public.sous_traitant_depots drop constraint if exists sous_traitant_depots_compte_rendu_fk;
drop table if exists public.sous_traitant_comptes_rendus;
drop table if exists public.sous_traitant_depots;

commit;
