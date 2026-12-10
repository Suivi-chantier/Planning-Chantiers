-- ============================================================================
-- RETOUR ARRIÈRE — tâche 6 du projet opportunites-reseaux-sociaux : canaux
-- Facebook et Instagram
-- (supabase/migrations/20261210230000_invest_opportunites_canaux_reseaux.sql).
--
-- Remet les deux contraintes CHECK à leur définition exacte d'avant la tâche.
-- ÉCHOUE (et la transaction est annulée, rien n'est changé) si des lignes
-- portent déjà le canal 'facebook' ou 'instagram'. Les compter d'abord :
--
--   select 'diffusions' as table_, canal, count(*) from public.invest_opportunite_diffusions
--    where canal in ('facebook', 'instagram') group by canal
--   union all
--   select 'interets', canal, count(*) from public.invest_opportunite_interets
--    where canal in ('facebook', 'instagram') group by canal;
--
-- Si ce compte n'est pas nul, décider d'abord du sort de ces lignes (aucune
-- réécriture automatique ici).
-- À exécuter d'un bloc (transaction).
-- ============================================================================
begin;

alter table public.invest_opportunite_diffusions drop constraint if exists invest_opportunite_diffusions_canal_check;
alter table public.invest_opportunite_diffusions add constraint invest_opportunite_diffusions_canal_check
  check (canal in ('whatsapp', 'linkedin', 'email', 'groupe', 'salon', 'autre'));

alter table public.invest_opportunite_interets drop constraint if exists invest_opportunite_interets_canal_check;
alter table public.invest_opportunite_interets add constraint invest_opportunite_interets_canal_check
  check (canal in ('whatsapp', 'linkedin', 'email', 'groupe', 'salon', 'autre', 'page'));

commit;
