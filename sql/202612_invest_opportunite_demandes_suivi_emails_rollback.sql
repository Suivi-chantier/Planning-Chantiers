-- Retour arrière de supabase/migrations/20261210150000_invest_opportunite_demandes_suivi_emails.sql
-- (tâche 3k réseaux). Supprime les quatre colonnes de suivi des e-mails : le
-- suivi déjà écrit est perdu (les demandes elles-mêmes sont conservées).
-- Après ce retour arrière, le code continue d'enregistrer les demandes et
-- d'envoyer les e-mails ; seule l'écriture du suivi est refusée (journalisée).
alter table public.invest_opportunite_demandes
  drop column if exists confirmation_envoyee_le,
  drop column if exists confirmation_erreur,
  drop column if exists notification_envoyee_le,
  drop column if exists notification_erreur;
