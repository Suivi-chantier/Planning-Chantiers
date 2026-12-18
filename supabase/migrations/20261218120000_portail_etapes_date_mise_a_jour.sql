-- ============================================================================
-- Lancement du portail client — tâche 4l : « Dernière mise à jour le JJ/MM/AAAA »
-- en haut de l'espace client.
-- Projet : docs/projets/lancement-portail-client.md (arrêt droits levé par
-- l'accord de Matthieu du 17/12/2026 : « Oui, mets en place avec le bouton fixe
-- et la date », limité à la vue portail_etapes).
--
-- CONSTAT
--   La vue client portail_etapes ne portait pas la date de dernière
--   modification des étapes : l'écran ne pouvait pas dire au client quand son
--   dossier avait été mis à jour (et n'invente jamais de date).
--
-- CHANGEMENT (aucune donnée lue en écriture, modifiée ni supprimée)
--   public.portail_etapes — mêmes colonnes, même ordre, même filtre, même
--   jointure, même condition d'appartenance (portail_client_id()), même
--   security_barrier, même propriétaire, mêmes droits et même commentaire ;
--   UNE colonne ajoutée à la fin :
--     updated_at timestamptz = invest_dossier_etapes.updated_at (date de
--     dernière modification de l'étape, tenue par la base).
--   Aucune autre vue, policy ni fonction n'est touchée. L'aperçu « Voir comme
--   le client » (portail_apercu_client) n'est PAS modifié : il ne reçoit pas
--   cette date et n'affiche donc pas la ligne « Dernière mise à jour ».
--
-- RETOUR ARRIÈRE : sql/202612_portail_etapes_date_mise_a_jour_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-apercu.mjs (étanchéité à deux clients)
-- ============================================================================

create or replace view public.portail_etapes with (security_barrier = true) as
  select e.id, e.dossier_id, e.etape, e.statut, e.date_debut, e.date_fin,
         coalesce(e.balle = 'client', false) as client_doit_agir,
         e.updated_at
  from public.invest_dossier_etapes e
  join public.invest_dossiers d on d.id = e.dossier_id
  where e.operation_id is null
    and d.portail_visible is true
    and d.client_id = (select public.portail_client_id());
comment on view public.portail_etapes is
  'Espace client : étapes du dossier visible du client connecté (portail_client_id()). client_doit_agir = le bureau attend le client sur cette étape ; jamais la valeur interne ni le collaborateur désigné.';

revoke all on public.portail_etapes from public, anon, authenticated;
grant select on public.portail_etapes to authenticated;
