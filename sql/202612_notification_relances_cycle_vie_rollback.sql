-- Retour arrière de supabase/migrations/20261217220000_notification_relances_cycle_vie.sql
-- (Relances du cycle de vie — tâche 4 : notification sur téléphone).
--
-- Rétablit le contrôle de type d'avant (sans R1). Les notifications R1 déjà
-- écrites sont d'abord retirées de la boîte de réception (sinon le contrôle
-- refuserait de se recréer) : sauvegarder avant si besoin
--   create table public.notifications_r1_sauvegarde as select * from public.notifications where type = 'R1';
-- (et poser profero_collaborateurs_seulement sur la sauvegarde).
-- Redéployer aussi send-push, notifications-boite et notifications-pilotage
-- dans leur version d'avant (catalogue sans R1).
-- Puis : npx supabase migration repair --status reverted 20261217220000 --linked
begin;

delete from public.notifications where type = 'R1';

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('C1','C2','C3','C4','C5','F1','F2','D1','D2','D3','D4','S1','S2','P1','P2','F3','test'));

commit;
