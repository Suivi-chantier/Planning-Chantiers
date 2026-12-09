-- Retour arrière de supabase/migrations/20261209153404_passerelles_transmission_invest.sql
-- (Passerelles Invest ↔ Rénovation, lot 2). Numéro provisoire : à aligner sur
-- la version enregistrée si la migration est appliquée sous un autre numéro.
--
-- Plus simple et sans perte : couper l'interrupteur « Passerelles Invest ↔
-- Rénovation » dans les Réglages. L'application se comporte alors comme avant,
-- les colonnes restent en place, inutilisées.
--
-- ATTENTION : ce script retire les liens opération ↔ bien Invest (les
-- opérations et leurs chantiers ne sont pas touchés). Avant, sauvegarder :
--   create table public.sauvegarde_liens_operations_invest_AAAAMMJJ as
--     select id, invest_bien_id, invest_client_id, invest_transmis_le,
--            invest_transmis_par, invest_budget_transmis
--     from public.operations where invest_bien_id is not null;
--   (et lui poser la policy profero_collaborateurs_seulement, règle du dépôt).
-- Les notifications P1 / P2 déjà écrites doivent être retirées (ou gardées
-- dans une sauvegarde) AVANT de resserrer les contrôles de type, sinon la
-- base refuse le nouveau contrôle.

begin;
drop index if exists public.operations_invest_bien_id_uniq;
alter table public.operations drop column if exists invest_budget_transmis;
alter table public.operations drop column if exists invest_transmis_par;
alter table public.operations drop column if exists invest_transmis_le;
alter table public.operations drop column if exists invest_client_id;
alter table public.operations drop column if exists invest_bien_id;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('C1','C2','C3','C4','C5','F1','F2','D1','D2','D3','D4','S1','S2','test'));
alter table public.notifications_etat drop constraint if exists notifications_etat_type_check;
alter table public.notifications_etat add constraint notifications_etat_type_check
  check (type in ('C1','C2','C3','C4','C5','F1','F2','D1','D2','D3','D4','S1','S2'));
commit;
