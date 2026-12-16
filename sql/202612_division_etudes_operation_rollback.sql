-- Retour arrière de supabase/migrations/20261216141058_division_etudes_operation.sql
-- (projet visite-terrain-plan-decoupe, tâche 5a : étude rattachée à un bien
-- ou à une opération). Rétablit la contrainte « chantier ou bien » et retire
-- operation_id. Les études réécrites gardaient leur chantier_id : elles
-- retrouvent leur état d'avant (sauvegarde : division_etudes_sauvegarde_20261216).
--
-- À n'exécuter que si AUCUNE étude n'a que l'opération :
--   select count(*) from public.division_etudes where chantier_id is null and invest_bien_id is null;  -- doit être 0
-- Sinon l'ajout de la contrainte échoue (rien n'est changé) : leur donner
-- d'abord un chantier, ou les sauvegarder.
-- La table de sauvegarde est conservée (à supprimer à part, une fois inutile).

alter table public.division_etudes drop constraint if exists division_etudes_rattachement;
alter table public.division_etudes
  add constraint division_etudes_rattachement
  check (chantier_id is not null or invest_bien_id is not null);
drop index if exists public.division_etudes_operation_idx;
alter table public.division_etudes drop column if exists operation_id;
comment on column public.division_etudes.chantier_id is null;
comment on table public.division_etudes is
  'Division de bâtiments : une étude de préfaisabilité, rattachée à un chantier existant et/ou, avant l''achat, à un bien Invest (Profero Plan : projects).';
