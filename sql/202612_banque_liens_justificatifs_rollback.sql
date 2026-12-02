-- Retour arrière de la migration *_banque_liens_justificatifs.sql
-- (Banque et factures, tâche 8). SUPPRIME les liens débit ↔ factures /
-- tickets : à n'exécuter qu'après avoir sauvegardé la table si des liens ont
-- été enregistrés. Aucune pièce ni aucun mouvement n'est touché.
-- Appliquer d'abord sql/202612_banque_liens_ecriture_admin_rollback.sql si la
-- migration d'ouverture aux admins a été appliquée.
drop table if exists public.banque_liens_justificatifs;
drop function if exists public.banque_liens_justificatifs_controle();
-- delete from supabase_migrations.schema_migrations where name = 'banque_liens_justificatifs';
