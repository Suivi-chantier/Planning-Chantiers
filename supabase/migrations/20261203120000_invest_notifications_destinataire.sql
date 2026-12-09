-- ============================================================================
-- Refonte Invest, tâche 10 : notifications automatiques Invest.
-- Le destinataire d'une notification Invest est reconnu par son compte
-- (identifiant utilisateur), plus seulement par un nom tapé à la main.
--
-- PURELEMENT ADDITIF : trois colonnes facultatives et deux index. Aucune ligne
-- existante n'est lue ni réécrite (les anciennes lignes restent rattachées par
-- le nom, à l'affichage). Aucune policy, aucun GRANT, aucune fonction : les
-- droits de invest_action_notifications ne changent pas (la table garde ses
-- policies actuelles, dont profero_collaborateurs_seulement).
--
--   destinataire_id : identifiant (public.utilisateurs.id) de la personne.
--   categorie       : retard | bloque | aujourdhui | confie (vide = confié, comme avant).
--   cle_etat        : clé de l'état notifié ; sert à ne notifier qu'un CHANGEMENT
--                     d'état (règle 2 de notifications-push). Un même état ne
--                     peut être écrit deux fois pour la même personne.
-- ============================================================================

alter table public.invest_action_notifications add column if not exists destinataire_id text;
alter table public.invest_action_notifications add column if not exists categorie text;
alter table public.invest_action_notifications add column if not exists cle_etat text;

create index if not exists invest_action_notifications_destinataire_idx
  on public.invest_action_notifications (destinataire_id, created_at desc);

create unique index if not exists invest_action_notifications_etat_uniq
  on public.invest_action_notifications (destinataire_id, cle_etat)
  where cle_etat is not null;
