-- Retour arrière de 20261201170000_invest_opportunite_demandes.sql (tâche 18).
-- Supprime la table d'attente des demandes de la page publique (et ses lignes :
-- les coordonnées saisies par les visiteurs). Les prospects, clients et intérêts
-- déjà créés par un « Rapprocher » ne sont pas touchés.
-- À n'utiliser qu'en connaissance de cause.
drop table if exists public.invest_opportunite_demandes;
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where version = '20261201170000';
