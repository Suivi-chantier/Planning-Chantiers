-- Retour arrière de 20261218120000 (date de mise à jour des étapes, tâche 4l du lancement).
-- La vue client portail_etapes reprend sa définition de la migration
-- 20261209220000 (sept colonnes, sans updated_at). Une colonne ne pouvant pas
-- être retirée par « create or replace view », la vue est supprimée puis
-- recréée, avec les mêmes droits et le même commentaire. Aucune vue n'en
-- dépend (les fonctions plpgsql ne créent pas de dépendance) ; à vérifier si
-- ce n'est plus vrai le jour du retour.
-- L'écran du client relit alors la vue sans la colonne (PortailClient.jsx sait
-- le faire) : la ligne « Dernière mise à jour » disparaît, rien d'autre ne change.
-- Aucune table n'est touchée ; aucune donnée n'est perdue.
-- À exécuter d'un seul bloc (une seule transaction, comme l'éditeur SQL de Supabase).

drop view public.portail_etapes;
create view public.portail_etapes with (security_barrier = true) as
  select e.id, e.dossier_id, e.etape, e.statut, e.date_debut, e.date_fin,
         coalesce(e.balle = 'client', false) as client_doit_agir
  from public.invest_dossier_etapes e
  join public.invest_dossiers d on d.id = e.dossier_id
  where e.operation_id is null
    and d.portail_visible is true
    and d.client_id = (select public.portail_client_id());
comment on view public.portail_etapes is
  'Espace client : étapes du dossier visible du client connecté (portail_client_id()). client_doit_agir = le bureau attend le client sur cette étape ; jamais la valeur interne ni le collaborateur désigné.';

revoke all on public.portail_etapes from public, anon, authenticated;
grant select on public.portail_etapes to authenticated;
