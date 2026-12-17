-- Retour arrière de supabase/migrations/20261217233000_energie_habilitations.sql
-- (Pôle Énergie, tâche 3.1). À n'utiliser que si aucune donnée réelle n'a été
-- saisie : la table et ses lignes sont supprimées. Les fichiers du bucket
-- doivent avoir été retirés avant (Supabase refuse de supprimer un bucket non
-- vide).
-- Policy restrictive de storage.objects remise dans son état précédent.
drop policy if exists profero_collaborateurs_seulement on storage.objects;
create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites') or (select public.est_collaborateur_actif()))
  with check (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites') or (select public.est_collaborateur_actif()));
drop policy if exists "energie habilitations admin lecture" on storage.objects;
drop policy if exists "energie habilitations admin ajout" on storage.objects;
delete from storage.buckets where id = 'energie-habilitations';
drop table if exists public.energie_habilitations;
