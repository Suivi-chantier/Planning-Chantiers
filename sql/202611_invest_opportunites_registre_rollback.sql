-- Retour arrière de 20261130210000_invest_opportunites_registre.sql (tâche 13).
-- Supprime les deux tables du registre (et leurs lignes : supports générés et
-- diffusions déclarées) puis la fonction de déclencheur. À n'utiliser qu'en
-- connaissance de cause : l'historique des diffusions est perdu.
drop table if exists public.invest_opportunite_diffusions;
drop table if exists public.invest_opportunite_supports;
drop function if exists public.invest_opportunite_registre_ajout_seul();
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where version = '20261130210000';
