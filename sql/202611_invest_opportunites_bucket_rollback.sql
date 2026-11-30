-- Retour arrière de supabase/migrations/20261130190000_invest_opportunites_bucket.sql
-- Retire les quatre policies du bucket, remet la policy restrictive à l'identique
-- de celle du 25/11/2026 (cinq buckets), et supprime le bucket SEULEMENT s'il est
-- vide (les photos copiées ne sont jamais effacées par ce script).
drop policy if exists invest_opportunites_photos_lecture on storage.objects;
drop policy if exists invest_opportunites_photos_ajout on storage.objects;
drop policy if exists invest_opportunites_photos_modification on storage.objects;
drop policy if exists invest_opportunites_photos_suppression on storage.objects;

drop policy if exists profero_collaborateurs_seulement on storage.objects;
create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves') or (select public.est_collaborateur_actif()))
  with check (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves') or (select public.est_collaborateur_actif()));

delete from storage.buckets b
 where b.id = 'invest-opportunites'
   and not exists (select 1 from storage.objects o where o.bucket_id = 'invest-opportunites');
