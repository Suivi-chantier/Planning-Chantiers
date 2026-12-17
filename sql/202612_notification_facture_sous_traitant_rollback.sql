-- Retour arrière de supabase/migrations/20261217120000_notification_facture_sous_traitant.sql
-- (Espace sous-traitant, suite — tâche 3 : notification à l'arrivée d'une facture).
--
-- Rétablit le contrôle de type d'avant (sans F3). Les notifications F3 déjà
-- écrites sont d'abord retirées de la boîte de réception (sinon le contrôle
-- refuserait de se recréer) : sauvegarder avant si besoin
--   create table public.notifications_f3_sauvegarde as select * from public.notifications where type = 'F3';
-- (et poser profero_collaborateurs_seulement sur la sauvegarde).
-- Redéployer aussi send-push, notifications-boite, notifications-pilotage et
-- sous-traitant-depot dans leur version d'avant (catalogue sans F3).
-- Puis : npx supabase migration repair --status reverted 20261217120000 --linked
begin;

delete from public.notifications where type = 'F3';

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('C1','C2','C3','C4','C5','F1','F2','D1','D2','D3','D4','S1','S2','P1','P2','test'));

commit;
