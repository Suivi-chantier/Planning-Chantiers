-- Passerelles Invest ↔ Rénovation, lot 1 : une même personne des deux côtés.
-- (docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md)
--
-- PUREMENT ADDITIVE :
--   - une colonne FACULTATIVE clients.invest_client_id (uuid, nulle par
--     défaut), référence invest_clients(id) ON DELETE SET NULL : supprimer un
--     client Invest retire seulement le lien, jamais la fiche Rénovation ;
--   - un index sur cette colonne.
-- Un client Invest peut avoir PLUSIEURS clients Rénovation (lui-même, sa ou
-- ses sociétés) : aucune contrainte d'unicité.
--
-- Aucune table créée, aucune donnée modifiée (toutes les fiches existantes
-- restent sans lien : aucune liaison automatique, François liera les
-- doublons à la main), aucune policy, aucune fonction, aucun droit modifié.
-- La colonne est couverte par les policies existantes de public.clients
-- (lecture / écriture pour les collaborateurs hors ouvriers, policy
-- restrictive profero_collaborateurs_seulement).
--
-- Seul module du front qui écrit cette colonne : src/Renovation/clientsDonnees.js
-- (lierClientInvest), appelé seulement quand l'interrupteur « Passerelles
-- Invest ↔ Rénovation » des Réglages est actif.
-- Retour arrière : sql/202612_passerelles_clients_invest_rollback.sql.

alter table public.clients
  add column if not exists invest_client_id uuid
  references public.invest_clients(id) on delete set null;

create index if not exists clients_invest_client_id_idx
  on public.clients (invest_client_id);

comment on column public.clients.invest_client_id is
  'Passerelles Invest ↔ Rénovation (lot 1) : client Invest correspondant (facultatif, posé à la main). Plusieurs fiches Rénovation peuvent pointer vers le même client Invest.';
