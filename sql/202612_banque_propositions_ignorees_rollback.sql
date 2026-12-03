-- Retour arrière de la migration *_banque_propositions_ignorees.sql
-- (Banque et factures, tâche 9). SUPPRIME les propositions ignorées : elles
-- seraient de nouveau proposées. Aucune pièce, aucun mouvement, aucun lien
-- n'est touché. Appliquer d'abord
-- sql/202612_banque_propositions_ecriture_admin_rollback.sql si la migration
-- d'ouverture aux admins a été appliquée.
drop table if exists public.banque_propositions_ignorees;
-- delete from supabase_migrations.schema_migrations where name = 'banque_propositions_ignorees';
