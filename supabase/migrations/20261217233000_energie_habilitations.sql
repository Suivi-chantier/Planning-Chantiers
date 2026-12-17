-- ============================================================================
-- Pôle Énergie, tâche 3.1 — fiche compétences par collaborateur (habilitations)
-- (docs/projets/pole-energie.md, étape 3 ; plan de lancement de François :
-- « attestation d'aptitude, catégorie, habilitation, dates de validité, PDF
-- joints »).
--
-- CHANGEMENT
--   1. Une table nouvelle, public.energie_habilitations : une ligne par
--      attestation (aptitude fluides, habilitation électrique, autre) d'un
--      collaborateur. Index, déclencheur de date de mise à jour (fonction
--      EXISTANTE public.set_updated_at(), ordinaire, pas SECURITY DEFINER),
--      droits et règles d'accès sur le modèle de public.energie_equipements et
--      public.chantier_mises_en_service_clim (validé par François le
--      17/12/2026) : rien pour anon ; lecture, création, modification pour
--      authenticated ; ni suppression ni TRUNCATE ; RLS ; RESTRICTIVE
--      profero_collaborateurs_seulement ; permissive « bureau » (tous les
--      collaborateurs sauf les ouvriers).
--   2. Un bucket PRIVÉ nouveau, « energie-habilitations » (justificatifs PDF ou
--      photo, 10 Mo au plus) : documents personnels des salariés, lecture et
--      dépôt réservés aux ADMINISTRATEURS (public.is_admin(), fonction
--      existante, même règle que le bucket securite-confidentiel des aptitudes
--      médicales). Aucune règle de modification ni de suppression : un
--      justificatif ne s'écrase pas, une nouvelle attestation dépose un
--      nouveau fichier.
--   3. Policy RESTRICTIVE profero_collaborateurs_seulement de storage.objects :
--      définition en place (dernière modification : bucket invest-opportunites,
--      30/11/2026) recréée à l'identique avec « energie-habilitations » en
--      plus. Garde-fou : si la liste des buckets couverts en base n'est pas
--      EXACTEMENT celle attendue (par exemple parce qu'une autre migration du
--      pôle vient d'y ajouter un bucket), la migration s'arrête sans rien
--      changer, pour ne jamais retirer un bucket de la règle.
--   Aucune table, fonction ni règle existante n'est modifiée en dehors du
--   point 3. Aucune fonction SECURITY DEFINER créée.
--
-- Choix :
--   - rattachement au collaborateur : resource_id → public.planning_resources
--     (identifiant stable). planning_config.ouvriers n'est qu'une liste de
--     prénoms (un nom peut changer) ; chaque nom de cette liste a sa ligne dans
--     planning_resources (nom_planning unique, sans casse), qui porte aussi le
--     lien vers le compte utilisateurs (utilisateur_id). Les fiches de mise en
--     service choisissent le technicien par ce nom : on retrouve sa ressource
--     par nom_planning. ON DELETE RESTRICT : une trace réglementaire ne
--     disparaît pas avec une ressource (on la passe « inactive ») ;
--   - pas de suppression : statut « active », « remplacee » (avec, si connue,
--     l'attestation qui la remplace) ou « retiree » (motif obligatoire) ;
--   - catégories contrôlées par type ; date de fin de validité NULL = « non
--     renseignée » (jamais considérée comme valide) ;
--   - une aptitude fluides délivrée à partir du 12/03/2024 (ou sans date de
--     délivrance) ne peut pas finir après le 12/03/2029 (plan, « Dates
--     réglementaires ») ;
--   - le justificatif est rangé sous {resource_id}/… dans le bucket.
--
-- RETOUR ARRIÈRE : sql/202612_energie_habilitations_rollback.sql
-- VÉRIFICATION  : node scripts/verif-energie-habilitations.mjs
-- ============================================================================

-- Garde-fous : objets nouveaux absents, policy restrictive de Storage telle
-- qu'attendue. Sinon rien n'est modifié.
do $do$
declare
  v_qual text;
  v_buckets text[];
begin
  if to_regclass('public.energie_habilitations') is not null then
    raise exception 'La table public.energie_habilitations existe déjà : migration arrêtée, rien modifié.';
  end if;
  if exists (select 1 from storage.buckets where id = 'energie-habilitations') then
    raise exception 'Le bucket energie-habilitations existe déjà : migration arrêtée, rien modifié.';
  end if;
  select qual into v_qual from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE';
  if v_qual is null then
    raise exception 'Policy restrictive profero_collaborateurs_seulement absente de storage.objects : migration arrêtée.';
  end if;
  select array_agg(distinct m[1] order by m[1]) into v_buckets
    from regexp_matches(v_qual, '''([a-z0-9_-]+)''', 'g') as m;
  if v_buckets is distinct from array['chantier-documents', 'invest-documents', 'invest-opportunites', 'photos', 'securite-confidentiel', 'securite-preuves']::text[] then
    raise exception 'La policy profero_collaborateurs_seulement ne couvre pas exactement les six buckets attendus (%) : migration arrêtée, rien modifié.', v_buckets;
  end if;
end
$do$;

-- 1. Table des habilitations
create table public.energie_habilitations (
  id                   uuid primary key default gen_random_uuid(),
  resource_id          uuid not null references public.planning_resources(id) on delete restrict,
  type                 text not null check (type in ('aptitude_fluides', 'habilitation_electrique', 'autre')),
  categorie            text,
  numero_attestation   text,
  organisme            text,
  date_delivrance      date,
  date_fin_validite    date,
  justificatif_chemin  text,
  justificatif_nom     text,
  statut               text not null default 'active' check (statut in ('active', 'remplacee', 'retiree')),
  remplacee_par        uuid references public.energie_habilitations(id) on delete restrict,
  statut_le            date,
  statut_motif         text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           text,
  updated_by           text,
  constraint energie_habilitations_categorie_fluides
    check (type <> 'aptitude_fluides' or coalesce(categorie, '') in ('A1', 'A1 HC', 'A2', 'B', 'C', 'D', 'E', 'V')),
  constraint energie_habilitations_categorie_electrique
    check (type <> 'habilitation_electrique' or coalesce(categorie, '') in ('B0', 'H0V', 'BS', 'BE', 'BR', 'BC', 'B1', 'B1V', 'B2', 'B2V')),
  constraint energie_habilitations_autre_libelle
    check (type <> 'autre' or nullif(btrim(categorie), '') is not null),
  constraint energie_habilitations_dates
    check (date_fin_validite is null or date_delivrance is null or date_fin_validite >= date_delivrance),
  constraint energie_habilitations_fin_12_mars_2029
    check (type <> 'aptitude_fluides' or date_fin_validite is null or date_fin_validite <= date '2029-03-12'
           or coalesce(date_delivrance < date '2024-03-12', false)),
  constraint energie_habilitations_retrait_motive
    check (statut <> 'retiree' or nullif(btrim(statut_motif), '') is not null),
  constraint energie_habilitations_remplacement
    check ((remplacee_par is null or statut = 'remplacee') and (remplacee_par is null or remplacee_par <> id)),
  constraint energie_habilitations_justificatif_range
    check (justificatif_chemin is null or justificatif_chemin like resource_id::text || '/%')
);

comment on table public.energie_habilitations is
  'Pôle Énergie : fiche compétences (attestations d''aptitude fluides, habilitations électriques, autres) par collaborateur (planning_resources). Aucune suppression : statut remplacee / retiree. États et contrôles : src/Energie/habilitations.mjs. Justificatifs : bucket energie-habilitations (admins).';

create index energie_habilitations_resource_idx on public.energie_habilitations (resource_id);
create index energie_habilitations_remplacee_par_idx on public.energie_habilitations (remplacee_par) where remplacee_par is not null;

create trigger energie_habilitations_updated_at
  before update on public.energie_habilitations
  for each row execute function public.set_updated_at();

-- Droits SQL (modèle energie_equipements) : rien pour anon, pas de DELETE ni TRUNCATE.
revoke all on public.energie_habilitations from anon, authenticated;
grant select, insert, update on public.energie_habilitations to authenticated;

-- RLS
alter table public.energie_habilitations enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.energie_habilitations
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "parc equipements bureau"
create policy "habilitations bureau" on public.energie_habilitations
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));

-- 2. Bucket privé des justificatifs (documents personnels : administrateurs seulement)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('energie-habilitations', 'energie-habilitations', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png']);

create policy "energie habilitations admin lecture" on storage.objects for select to authenticated
  using (bucket_id = 'energie-habilitations' and (select public.is_admin()));
create policy "energie habilitations admin ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'energie-habilitations' and (select public.is_admin()));

-- 3. Verrou commun (deny by default) : définition en place recréée à
-- l'identique avec 'energie-habilitations' en plus. Rien d'autre.
drop policy if exists profero_collaborateurs_seulement on storage.objects;
create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites', 'energie-habilitations') or (select public.est_collaborateur_actif()))
  with check (bucket_id not in ('chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites', 'energie-habilitations') or (select public.est_collaborateur_actif()));
