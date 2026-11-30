-- ============================================================================
-- Opportunités investisseurs — tâche 9 : bucket PRIVÉ « invest-opportunites ».
--
-- Les photos retenues d'une opportunité y sont copiées (une copie redimensionnée,
-- jamais l'original du bien) : invest-opportunites/{opportunite_id}/{uuid}.jpg.
--
-- CHANGEMENT
--   1. Le bucket « invest-opportunites » est créé PRIVÉ (public = false), limité
--      à 5 Mo par fichier et au format JPEG. Rien n'est supprimé ni modifié.
--   2. Policy RESTRICTIVE profero_collaborateurs_seulement : la définition en
--      place (créée en 3a, étendue le 25/11/2026 avec les deux buckets sécurité)
--      est recréée à l'identique avec « invest-opportunites » en plus. Un compte
--      client du portail n'a donc aucun accès au bucket. Garde-fou : si la
--      définition en base n'est pas celle attendue, la migration s'arrête sans
--      rien changer.
--   3. Quatre policies permissives (lecture, ajout, modification, suppression),
--      limitées à ce bucket et à invest_peut_voir('opportunites').
--   Aucune lecture anonyme : la page publique de la phase 5 passera par une
--   fonction serveur. Aucune fonction SECURITY DEFINER, aucune table touchée.
--
-- RETOUR ARRIÈRE : sql/202611_invest_opportunites_bucket_rollback.sql
-- VÉRIFICATION  : node scripts/verif-invest-opportunites-photos.mjs
-- ============================================================================

-- Garde-fou : la policy restrictive actuelle doit couvrir exactement les cinq
-- buckets connus ; sinon on ne la réécrit pas.
do $do$
declare v_qual text;
begin
  select qual into v_qual from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE';
  if v_qual is null then
    raise exception 'Policy restrictive profero_collaborateurs_seulement absente de storage.objects : migration arrêtée.';
  end if;
  if v_qual not like '%chantier-documents%' or v_qual not like '%invest-documents%' or v_qual not like '%photos%'
     or v_qual not like '%securite-confidentiel%' or v_qual not like '%securite-preuves%' then
    raise exception 'La policy profero_collaborateurs_seulement ne couvre pas les cinq buckets attendus : migration arrêtée, rien modifié.';
  end if;
end
$do$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invest-opportunites', 'invest-opportunites', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists profero_collaborateurs_seulement on storage.objects;
create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites') or (select public.est_collaborateur_actif()))
  with check (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites') or (select public.est_collaborateur_actif()));

drop policy if exists invest_opportunites_photos_lecture on storage.objects;
create policy invest_opportunites_photos_lecture on storage.objects for select to authenticated
  using (bucket_id = 'invest-opportunites' and (select public.invest_peut_voir('opportunites')));

drop policy if exists invest_opportunites_photos_ajout on storage.objects;
create policy invest_opportunites_photos_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'invest-opportunites' and (select public.invest_peut_voir('opportunites')));

drop policy if exists invest_opportunites_photos_modification on storage.objects;
create policy invest_opportunites_photos_modification on storage.objects for update to authenticated
  using (bucket_id = 'invest-opportunites' and (select public.invest_peut_voir('opportunites')))
  with check (bucket_id = 'invest-opportunites' and (select public.invest_peut_voir('opportunites')));

drop policy if exists invest_opportunites_photos_suppression on storage.objects;
create policy invest_opportunites_photos_suppression on storage.objects for delete to authenticated
  using (bucket_id = 'invest-opportunites' and (select public.invest_peut_voir('opportunites')));
