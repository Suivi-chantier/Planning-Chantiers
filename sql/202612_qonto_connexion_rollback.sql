-- Retour arrière de 20261202101044_qonto_connexion.sql (Banque et factures, tâche 1).
-- Supprime la table qui range l'identifiant et la clé de l'API Qonto (la clé
-- est perdue : il faudra la recoller dans Réglages › Maintenance).
-- À n'utiliser qu'en connaissance de cause.
drop table if exists public.qonto_connexion;
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where version = '20261202101044';
