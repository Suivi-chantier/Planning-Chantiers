-- Retour arrière de la migration *_banque_justificatif_regles_decisions.sql
-- (Banque et factures, tâche 5). SUPPRIME les règles de classement et les
-- décisions « pas de justificatif attendu » : à n'exécuter qu'après avoir
-- sauvegardé ces deux tables si des décisions ont été prises.
-- Appliquer d'abord sql/202612_banque_justificatif_ecriture_admin_rollback.sql
-- si la migration d'ouverture aux admins a été appliquée.
drop table if exists public.banque_justificatif_decisions;
drop table if exists public.banque_regles_justificatif;
-- delete from supabase_migrations.schema_migrations where name = 'banque_justificatif_regles_decisions';
