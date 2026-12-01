-- Retour arrière de 20261201150000_invest_opportunite_interets.sql (tâche 14).
-- Supprime la table des intérêts (et ses lignes : qui s'est intéressé à quelle
-- opportunité). Les prospects, clients et leur historique ne sont pas touchés.
-- À n'utiliser qu'en connaissance de cause.
drop table if exists public.invest_opportunite_interets;
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where version = '20261201150000';
