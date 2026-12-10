-- ============================================================================
-- Opportunités réseaux sociaux — tâche 3h : carte du conseiller sur les
-- supports. Projet : docs/projets/opportunites-reseaux-sociaux.md.
-- Décision de Matthieu (admin) du 10/12/2026 : la direction doit pouvoir LIRE
-- les cartes des conseillers (pas les écrire), pour figer la carte du
-- conseiller du bien quand elle valide une version d'opportunité.
--
-- CHANGEMENT (purement additif : une policy ajoutée, rien d'autre)
--   Une policy PERMISSIVE, en LECTURE SEULE (select), sur
--   public.invest_conseiller_cartes, pour le rôle Invest « direction ».
--   Le rôle courant est lu par la fonction EXISTANTE
--   public.invest_role_courant() (déjà utilisée par la validation des
--   versions d'opportunité, migration 20261130170000), avec la même
--   normalisation (sans casse, espaces → « _ »). Aucune fonction créée ni
--   modifiée, aucune fonction SECURITY DEFINER nouvelle.
--
-- CE QUI NE CHANGE PAS
--   - invest_conseiller_cartes_admin (administrateurs : lecture et écriture) ;
--   - la policy RESTRICTIVE profero_collaborateurs_seulement : elle s'applique
--     toujours en plus (une policy permissive ne la contourne pas) ;
--   - aucune écriture pour la direction (insert, update, delete : refusés,
--     faute de policy) ;
--   - aucun droit pour le commercial ni pour les autres rôles, ni pour le
--     client du portail (anon et client_invest : aucun accès) ;
--   - aucune table, colonne, vue, fonction, donnée ni droit d'une autre table.
--
-- LIMITE CONNUE (à décider séparément) : pour reconnaître le conseiller du
--   bien, l'application lit aussi la fiche collaborateur (nom, e-mail, actif),
--   que la policy utilisateurs_select réserve aux administrateurs. Tant
--   qu'elle n'est pas ouverte, une validation par la direction d'un bien dont
--   le conseiller est nommé est refusée avec un message clair.
--
-- RETOUR ARRIÈRE : sql/202612_invest_conseiller_cartes_lecture_direction_rollback.sql
-- VÉRIFICATION  : node scripts/verif-invest-opportunites-carte-conseiller.mjs (sur GitHub)
-- ============================================================================

create policy invest_conseiller_cartes_lecture_direction on public.invest_conseiller_cartes
  as permissive for select to authenticated
  using ((select lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'))) = 'direction');

comment on policy invest_conseiller_cartes_lecture_direction on public.invest_conseiller_cartes is
  'Lecture seule des cartes des conseillers par la direction (gel de la carte du conseiller du bien à la validation d''une opportunité). Tâche 3h du projet opportunites-reseaux-sociaux.';
