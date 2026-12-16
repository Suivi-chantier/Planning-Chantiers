-- Retour arrière de supabase/migrations/20261216120000_division_etudes_bien_invest.sql
-- (projet visite-terrain-plan-decoupe, tâche 5 : étude de découpe d'un bien
-- avant l'achat). Rétablit division_etudes.chantier_id obligatoire et retire
-- invest_bien_id. Aucune autre table touchée.
--
-- À n'exécuter que si AUCUNE étude n'est rattachée au seul bien :
--   select count(*) from public.division_etudes where chantier_id is null;  -- doit être 0
-- Sinon « set not null » échoue (rien n'est changé) : rattacher d'abord ces
-- études à un chantier, ou les sauvegarder.
-- Le lien bien ↔ étude des études qui ont AUSSI un chantier est perdu.

alter table public.division_etudes drop constraint if exists division_etudes_rattachement;
alter table public.division_etudes alter column chantier_id set not null;
drop index if exists public.division_etudes_invest_bien_idx;
alter table public.division_etudes drop column if exists invest_bien_id;
comment on table public.division_etudes is
  'Division de bâtiments : une étude de préfaisabilité, rattachée à un chantier existant (Profero Plan : projects).';
