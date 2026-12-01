-- Retour arrière de supabase/migrations/20261201100000_invest_opportunites_bucket_fichiers.sql (tâche 13b).
-- Remet le bucket « invest-opportunites » à 5 Mo et JPEG seul. Les fichiers déjà
-- déposés (PDF, PNG, texte) ne sont PAS supprimés ; ils restent lisibles mais
-- aucun nouveau dépôt de ce type n'est possible.
update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg']
 where id = 'invest-opportunites';
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where version = '20261201100000';
