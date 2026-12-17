-- ============================================================================
-- Pôle Énergie, tâche 3.3 — coffre administratif du pôle
-- (docs/projets/pole-energie.md, étape 3 ; plan de lancement de François,
-- étape 1 « Coffre administratif du pôle » et étape 4 « Échéancier de
-- l'attestation »).
--
-- Additive : une table nouvelle, public.energie_documents_entreprise, ses
-- index, son déclencheur de date de mise à jour (fonction EXISTANTE
-- public.set_updated_at(), ordinaire, pas SECURITY DEFINER), ses droits et ses
-- règles d'accès ; un bucket Storage nouveau, PRIVÉ, « energie-coffre », et ses
-- règles. Aucune table, fonction ni donnée existante n'est modifiée. Seule
-- réécriture : la policy RESTRICTIVE profero_collaborateurs_seulement de
-- storage.objects, recréée À L'IDENTIQUE avec « energie-coffre » en plus
-- (même méthode que 20261130190000_invest_opportunites_bucket.sql). Garde-fou :
-- si la définition en base ne couvre pas EXACTEMENT les sept buckets connus au
-- 17/12/2026 (les six d'origine + « energie-habilitations », ajouté par la
-- tâche 3.1, 20261217233100_energie_habilitations.sql, appliquée avant), la
-- migration s'arrête sans rien changer (un autre bucket ajouté entre-temps ne
-- peut pas être perdu ; aucun bucket n'est jamais retiré de la liste).
--
-- Choix :
--   - une ligne = un document (attestation de capacité fluides, assurance
--     décennale, RC pro, Kbis, qualification RGE…, certificat d'étalonnage,
--     autre) avec numéro, catégorie (A1 « FF + HC »…), organisme, dates de
--     délivrance et de fin de validité, référence du fichier ;
--   - date de fin de validité NULL = « date d'échéance non renseignée »
--     (jamais « valide ») : l'état est calculé par le module pur
--     src/Energie/coffreEntreprise.mjs, rien n'est stocké ;
--   - aucune suppression : un document renouvelé reçoit « remplacé par »
--     (lien vers le nouveau document) et la date du remplacement ;
--   - fichier : chemin dans le bucket energie-coffre ({document_id}/…), jamais
--     d'URL publique ; lecture par lien signé temporaire.
--
-- Accès à la table : même schéma que public.energie_equipements et
-- public.chantier_mises_en_service_clim (validé par François le 17/12/2026) :
--   - droits SQL : rien pour anon ; lecture, création, modification pour
--     authenticated ; ni suppression ni TRUNCATE ;
--   - RLS + policy RESTRICTIVE profero_collaborateurs_seulement (invariant) ;
--   - policy permissive « bureau » (tous les collaborateurs sauf les ouvriers).
-- Accès au bucket : bureau (tous sauf les ouvriers) lit et ajoute ; personne
-- ne modifie ni ne supprime un fichier (aucune policy UPDATE / DELETE), comme
-- le bucket securite-preuves ; compte sans fiche collaborateur : rien
-- (policy RESTRICTIVE étendue).
--
-- RETOUR ARRIÈRE : sql/202612_energie_coffre_entreprise_rollback.sql
-- VÉRIFICATION  : node scripts/verif-energie-coffre.mjs
-- ============================================================================

-- 0. Garde-fou Storage : la policy restrictive actuelle doit couvrir exactement
--    les sept buckets connus ; sinon on ne la réécrit pas.
do $do$
declare
  v_qual text;
  v_buckets text[];
  v_attendus text[] := array['chantier-documents', 'energie-habilitations', 'invest-documents', 'invest-opportunites', 'photos', 'securite-confidentiel', 'securite-preuves'];
begin
  select qual into v_qual from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE';
  if v_qual is null then
    raise exception 'Policy restrictive profero_collaborateurs_seulement absente de storage.objects : migration arrêtée.';
  end if;
  select array_agg(distinct m[1] order by m[1]) into v_buckets
    from regexp_matches(v_qual, '''([a-z0-9-]+)''', 'g') as m;
  if v_buckets is distinct from v_attendus then
    raise exception 'La policy profero_collaborateurs_seulement de storage.objects ne couvre pas exactement les sept buckets attendus (trouvé : %) : migration arrêtée, rien modifié.', v_buckets;
  end if;
end
$do$;

-- 1. Table du coffre
create table public.energie_documents_entreprise (
  id                 uuid primary key default gen_random_uuid(),
  type_document      text not null check (type_document in (
                       'attestation_capacite', 'assurance_decennale', 'rc_pro', 'kbis',
                       'qualification', 'certificat_etalonnage', 'autre')),
  libelle            text,
  numero             text,
  categorie          text,
  organisme          text,
  date_delivrance    date,
  date_fin_validite  date,
  fichier_chemin     text,
  fichier_nom        text,
  remplace_par       uuid references public.energie_documents_entreprise(id) on delete restrict,
  remplace_le        date,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         text,
  updated_by         text,
  constraint energie_documents_entreprise_dates
    check (date_fin_validite is null or date_delivrance is null or date_fin_validite >= date_delivrance),
  constraint energie_documents_entreprise_pas_soi_meme
    check (remplace_par is null or remplace_par <> id),
  constraint energie_documents_entreprise_remplacement_date
    check ((remplace_par is null) = (remplace_le is null)),
  constraint energie_documents_entreprise_libelle_autre
    check (type_document <> 'autre' or nullif(btrim(libelle), '') is not null)
);

comment on table public.energie_documents_entreprise is
  'Pôle Énergie : coffre administratif (attestation de capacité, assurances, Kbis, qualifications…). Aucune suppression : remplace_par + remplace_le. État calculé par src/Energie/coffreEntreprise.mjs. Fichiers : bucket energie-coffre.';

create index energie_documents_entreprise_type_idx on public.energie_documents_entreprise (type_document);
create index energie_documents_entreprise_remplace_par_idx on public.energie_documents_entreprise (remplace_par);

create trigger energie_documents_entreprise_updated_at
  before update on public.energie_documents_entreprise
  for each row execute function public.set_updated_at();

-- Droits SQL (modèle energie_equipements) : rien pour anon, pas de DELETE ni TRUNCATE.
revoke all on public.energie_documents_entreprise from anon, authenticated;
grant select, insert, update on public.energie_documents_entreprise to authenticated;

alter table public.energie_documents_entreprise enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.energie_documents_entreprise
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "parc equipements bureau"
create policy "coffre entreprise bureau" on public.energie_documents_entreprise
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));

-- 2. Bucket PRIVÉ des fichiers du coffre : PDF ou images, 10 Mo au plus.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('energie-coffre', 'energie-coffre', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Verrou commun (deny by default) : définition en place au 17/12/2026 (sept
-- buckets, dont 'energie-habilitations'), recréée à l'identique avec
-- 'energie-coffre' en plus. Rien d'autre, aucun bucket retiré.
drop policy if exists profero_collaborateurs_seulement on storage.objects;
create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites', 'energie-habilitations', 'energie-coffre') or (select public.est_collaborateur_actif()))
  with check (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites', 'energie-habilitations', 'energie-coffre') or (select public.est_collaborateur_actif()));

-- Bureau : lecture et ajout. Aucune policy UPDATE ni DELETE : un fichier
-- déposé ne s'écrase ni ne s'efface (un upsert est refusé).
create policy "energie coffre bureau lecture" on storage.objects for select to authenticated
  using (bucket_id = 'energie-coffre' and (select not public.est_ouvrier()));
create policy "energie coffre bureau ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'energie-coffre' and (select not public.est_ouvrier()));

-- 3. Garde-fous finaux : rien n'est appliqué si la couverture n'est pas complète.
do $do$
begin
  if not exists (select 1 from pg_policies p
                  where p.schemaname = 'storage' and p.tablename = 'objects'
                    and p.policyname = 'profero_collaborateurs_seulement' and p.permissive = 'RESTRICTIVE'
                    and p.qual like '%energie-coffre%' and p.with_check like '%energie-coffre%') then
    raise exception 'Bucket energie-coffre non couvert par profero_collaborateurs_seulement';
  end if;
  if exists (select 1 from pg_policies p
              where p.schemaname = 'storage' and p.tablename = 'objects' and p.permissive = 'PERMISSIVE'
                and p.cmd in ('UPDATE', 'DELETE', 'ALL')
                and (p.qual like '%energie-coffre%' or p.with_check like '%energie-coffre%')) then
    raise exception 'Une policy permet de modifier ou supprimer un fichier energie-coffre';
  end if;
end
$do$;
