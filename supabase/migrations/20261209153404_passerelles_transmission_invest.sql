-- Passerelles Invest ↔ Rénovation, lot 2 : transmission d'un bien Invest à la
-- Rénovation. (docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md)
-- Numéro PROVISOIRE : NON appliquée tant que François n'a pas donné son accord.
--
-- PUREMENT ADDITIVE :
--   1. cinq colonnes FACULTATIVES sur public.operations (nulles par défaut ;
--      aucune opération existante n'est modifiée) :
--        invest_bien_id         → invest_biens(id)   ON DELETE SET NULL
--        invest_client_id       → invest_clients(id) ON DELETE SET NULL (l'acquéreur)
--        invest_transmis_le     timestamptz
--        invest_transmis_par    text
--        invest_budget_transmis numeric (budget travaux FIGÉ à la transmission)
--      Supprimer un bien ou un client Invest retire seulement le lien,
--      jamais l'opération ni ses chantiers ;
--   2. un index UNIQUE partiel sur invest_bien_id : UNE seule opération par
--      bien. C'est lui qui rend une deuxième transmission impossible, même en
--      cas de double clic ou de deux personnes en même temps ;
--   3. les deux nouveaux types de notification (P1 « nouveau bien transmis
--      par Invest », P2 « bien transmis abandonné côté Invest ») ajoutés aux
--      contrôles de type de public.notifications et public.notifications_etat.
--      Liste complète reprise de la base au 09/12/2026 (C1…D4, S1, S2, test),
--      le contrôle est seulement ÉLARGI : aucune ligne existante ne change.
--
-- Aucune table créée, aucune donnée réécrite, aucune policy, aucune fonction
-- (ni SECURITY DEFINER), aucun droit, aucun rôle. Les colonnes sont couvertes
-- par les policies existantes de public.operations (bureau hors ouvriers,
-- policy restrictive profero_collaborateurs_seulement). invest_dossier_etapes
-- n'est pas concernée.
--
-- Seul module du front qui écrit ces colonnes : src/Renovation/chantiersDonnees.js
-- (poserLienInvestOperation), appelé seulement quand l'interrupteur
-- « Passerelles Invest ↔ Rénovation » des Réglages est ouvert. Ces colonnes ne
-- sont PAS dans la liste de lecture habituelle des opérations : le reste de
-- l'application fonctionne de la même façon avant et après la migration.
-- Retour arrière : sql/202612_passerelles_transmission_invest_rollback.sql.

alter table public.operations
  add column if not exists invest_bien_id uuid
  references public.invest_biens(id) on delete set null;
alter table public.operations
  add column if not exists invest_client_id uuid
  references public.invest_clients(id) on delete set null;
alter table public.operations
  add column if not exists invest_transmis_le timestamptz;
alter table public.operations
  add column if not exists invest_transmis_par text;
alter table public.operations
  add column if not exists invest_budget_transmis numeric;

create unique index if not exists operations_invest_bien_id_uniq
  on public.operations (invest_bien_id)
  where invest_bien_id is not null;

comment on column public.operations.invest_bien_id is
  'Passerelles Invest ↔ Rénovation (lot 2) : bien Invest transmis à la Rénovation (une seule opération par bien).';
comment on column public.operations.invest_client_id is
  'Passerelles Invest ↔ Rénovation (lot 2) : acquéreur Invest du bien transmis.';
comment on column public.operations.invest_budget_transmis is
  'Passerelles Invest ↔ Rénovation (lot 2) : budget travaux Invest figé le jour de la transmission (null = non renseigné).';

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('C1','C2','C3','C4','C5','F1','F2','D1','D2','D3','D4','S1','S2','P1','P2','test'));

alter table public.notifications_etat drop constraint if exists notifications_etat_type_check;
alter table public.notifications_etat add constraint notifications_etat_type_check
  check (type in ('C1','C2','C3','C4','C5','F1','F2','D1','D2','D3','D4','S1','S2','P1','P2'));
