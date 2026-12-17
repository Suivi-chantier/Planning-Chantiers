-- Retour arrière de supabase/migrations/20261217233200_energie_coffre_entreprise.sql
-- (Pôle Énergie, tâche 3.3). Supprime la table créée (index, déclencheur,
-- droits et règles d'accès partent avec elle), les deux règles du bucket, remet
-- la policy restrictive de storage.objects telle qu'elle était avant (sept
-- buckets : les six d'origine + energie-habilitations) et retire le bucket s'il est vide (s'il contient des fichiers, les
-- vider d'abord depuis le tableau de bord Supabase).
drop table if exists public.energie_documents_entreprise;
drop policy if exists "energie coffre bureau lecture" on storage.objects;
drop policy if exists "energie coffre bureau ajout" on storage.objects;
drop policy if exists profero_collaborateurs_seulement on storage.objects;
create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites', 'energie-habilitations') or (select public.est_collaborateur_actif()))
  with check (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites', 'energie-habilitations') or (select public.est_collaborateur_actif()));
delete from storage.buckets where id = 'energie-coffre' and not exists (select 1 from storage.objects where bucket_id = 'energie-coffre');
