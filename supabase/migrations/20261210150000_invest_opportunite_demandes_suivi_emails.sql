-- ============================================================================
-- Opportunités réseaux sociaux — tâche 3k : e-mails du formulaire « Je suis
-- intéressé ». Projet : docs/projets/opportunites-reseaux-sociaux.md.
-- Décision de Matthieu (admin) du 10/12/2026 : confirmation au prospect et
-- demande interne au conseiller (copie contact@groupe-profero.com), la demande
-- étant TOUJOURS enregistrée d'abord ; un échec d'envoi doit rester visible
-- dans « Demandes reçues ».
--
-- CHANGEMENT (purement additif : quatre colonnes facultatives, rien d'autre)
--   public.invest_opportunite_demandes :
--     confirmation_envoyee_le  timestamptz — confirmation au prospect partie le
--     confirmation_erreur      text        — raison du non-envoi (texte fixe de l'application)
--     notification_envoyee_le  timestamptz — demande interne partie le
--     notification_erreur      text        — raison de l'échec, ou note (copie contact@ seule)
--   Toutes nullable, sans valeur par défaut : les demandes existantes restent
--   vides, affichées « envoi non suivi (demande antérieure) ».
--   Écrites uniquement par la route serveur (clé de service) après l'envoi.
--
-- CE QUI NE CHANGE PAS
--   Aucune policy (la table porte déjà la RESTRICTIVE
--   profero_collaborateurs_seulement et invest_opportunite_demandes_membres,
--   vérifié en base le 10/12/2026), aucune fonction, aucun déclencheur, aucun
--   SECURITY DEFINER, aucune donnée existante, aucune autre table.
--
-- Ordre : le code fonctionne sans ces colonnes (écriture du suivi refusée,
-- journalisée, demande enregistrée quand même) ; appliquer la migration avant
-- ou juste après la mise en ligne pour que le suivi soit visible.
-- Retour arrière : sql/202612_invest_opportunite_demandes_suivi_emails_rollback.sql
-- Vérification  : node scripts/verif-invest-opportunites-emails-demande.mjs (sur GitHub)
-- ============================================================================

alter table public.invest_opportunite_demandes
  add column if not exists confirmation_envoyee_le timestamptz,
  add column if not exists confirmation_erreur     text check (confirmation_erreur is null or char_length(confirmation_erreur) <= 500),
  add column if not exists notification_envoyee_le timestamptz,
  add column if not exists notification_erreur     text check (notification_erreur is null or char_length(notification_erreur) <= 500);
