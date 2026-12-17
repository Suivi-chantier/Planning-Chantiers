-- ============================================================================
-- Espace sous-traitant, suite — tâche 3 : notification à l'arrivée d'une
-- facture déposée par un sous-traitant (demande de François du 17/12/2026).
-- Projet docs/projets/espace-sous-traitant-suite.md.
--
-- Même mécanisme que les notifications existantes (aucun nouveau modèle) :
-- le type F3 « Facture déposée par un sous-traitant » (administrateurs
-- seulement) est ajouté au contrôle de type de public.notifications (liste
-- fermée, comme C1…P2). Le contrôle est seulement ÉLARGI : toutes les lignes
-- existantes le respectent toujours, aucune ligne n'est lue ni réécrite.
-- public.notifications_etat n'est pas concernée (aucune tâche planifiée :
-- c'est la fonction serveur sous-traitant-depot qui prévient, au dépôt).
--
-- Droits : AUCUN changement. Aucune table, aucune policy, aucun GRANT, aucune
-- fonction (ni SECURITY DEFINER). notifications reste fermée au navigateur ;
-- seul le serveur (service role, via send-push) y écrit.
-- invest_dossier_etapes n'est pas concernée.
--
-- RETOUR ARRIÈRE : sql/202612_notification_facture_sous_traitant_rollback.sql
-- VÉRIFICATION  : node scripts/verif-notification-facture-sous-traitant.mjs
-- ============================================================================

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('C1','C2','C3','C4','C5','F1','F2','D1','D2','D3','D4','S1','S2','P1','P2','F3','test'));
