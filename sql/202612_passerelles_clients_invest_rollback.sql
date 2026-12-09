-- Retour arrière de supabase/migrations/20261209170000_passerelles_clients_invest.sql
-- (Passerelles Invest ↔ Rénovation, lot 1).
--
-- ATTENTION : retire la colonne clients.invest_client_id, donc les liens
-- posés à la main entre fiches Rénovation et clients Invest. Les fiches
-- elles-mêmes ne sont pas touchées. Avant de l'exécuter, sauvegarder les
-- liens existants si on veut pouvoir les reposer :
--   create table public.sauvegarde_liens_clients_invest_AAAAMMJJ as
--     select id, invest_client_id from public.clients where invest_client_id is not null;
--   (et lui poser la policy profero_collaborateurs_seulement, règle du dépôt).
--
-- Plus simple et sans perte : couper l'interrupteur « Passerelles Invest ↔
-- Rénovation » dans les Réglages. L'application se comporte alors comme avant,
-- et la colonne reste en place, inutilisée.

begin;
drop index if exists public.clients_invest_client_id_idx;
alter table public.clients drop column if exists invest_client_id;
commit;
