-- ============================================================================
-- Opportunités investisseurs (Profero Invest) — tâche 13 : registre des
-- supports générés et des diffusions réelles. « Ne pas confondre génération et
-- diffusion » : générer un support (PDF, image, texte) n'est pas le diffuser.
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - invest_opportunite_supports   : un support généré (une ligne par
--                                     téléchargement ou copie depuis l'éditeur) ;
--   - invest_opportunite_diffusions : une diffusion réelle déclarée par un
--                                     collaborateur (canal, cible, date) ;
--   - une fonction de déclencheur SANS « security definer » : le registre est en
--     ajout seul (aucune ligne ne se modifie ni ne se supprime) ;
--   - sur chaque table : la RLS, la policy RESTRICTIVE
--     profero_collaborateurs_seulement (copie exacte du modèle de
--     20261001150000_profero_collaborateurs_seulement.sql) et une policy
--     permissive adossée à invest_peut_voir('opportunites') (modèle de
--     20261130150000_invest_opportunites.sql).
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ou donnée existante. Il référence
--   seulement invest_opportunites, invest_opportunite_versions et utilisateurs.
--   Purement additif. Le bucket invest-opportunites n'est pas touché.
--
-- Retour arrière : sql/202611_invest_opportunites_registre_rollback.sql
-- Vérification  : node scripts/verif-invest-opportunites-registre.mjs (sur GitHub)
-- ============================================================================

create table if not exists public.invest_opportunite_supports (
  id              uuid primary key default gen_random_uuid(),
  opportunite_id  uuid not null references public.invest_opportunites(id) on delete restrict,
  version_id      uuid not null references public.invest_opportunite_versions(id) on delete restrict,
  type            text not null check (type in ('fiche', 'image', 'memorandum', 'texte')),
  variante        text not null check (btrim(variante) <> ''),
  diffusable      boolean not null default false,
  chemin          text,
  genere_par      uuid references public.utilisateurs(id) on delete set null,
  genere_le       timestamptz not null default now()
);
create index if not exists invest_opportunite_supports_opp_idx
  on public.invest_opportunite_supports (opportunite_id, genere_le desc);

create table if not exists public.invest_opportunite_diffusions (
  id              uuid primary key default gen_random_uuid(),
  opportunite_id  uuid not null references public.invest_opportunites(id) on delete restrict,
  version_id      uuid not null references public.invest_opportunite_versions(id) on delete restrict,
  support_id      uuid references public.invest_opportunite_supports(id) on delete restrict,
  canal           text not null check (canal in ('whatsapp', 'linkedin', 'email', 'groupe', 'salon', 'autre')),
  cible           text not null check (btrim(cible) <> ''),
  diffuse_par     uuid references public.utilisateurs(id) on delete set null,
  diffuse_le      timestamptz not null default now(),
  commentaire     text
);
create index if not exists invest_opportunite_diffusions_opp_idx
  on public.invest_opportunite_diffusions (opportunite_id, diffuse_le desc);

-- Registre en ajout seul : une ligne enregistrée n'est jamais écrasée ni supprimée
-- (aucune fonction SECURITY DEFINER).
create or replace function public.invest_opportunite_registre_ajout_seul()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Le registre des supports et des diffusions est en ajout seul : une ligne enregistrée ne se modifie ni ne se supprime.' using errcode = '42501';
  return null;
end;
$$;

drop trigger if exists invest_opportunite_supports_ajout_seul on public.invest_opportunite_supports;
create trigger invest_opportunite_supports_ajout_seul
  before update or delete on public.invest_opportunite_supports
  for each row execute function public.invest_opportunite_registre_ajout_seul();

drop trigger if exists invest_opportunite_diffusions_ajout_seul on public.invest_opportunite_diffusions;
create trigger invest_opportunite_diffusions_ajout_seul
  before update or delete on public.invest_opportunite_diffusions
  for each row execute function public.invest_opportunite_registre_ajout_seul();

-- ── RLS, policy restrictive collaborateurs + policy métier ──────────────────
do $do$
declare
  t text;
  tables constant text[] := array['invest_opportunite_supports', 'invest_opportunite_diffusions'];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists profero_collaborateurs_seulement on public.%I', t);
    execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
    execute format('drop policy if exists %I on public.%I', t || '_membres', t);
    execute format('create policy %I on public.%I for all to authenticated
      using ((select public.invest_peut_voir(''opportunites'')))
      with check ((select public.invest_peut_voir(''opportunites'')))', t || '_membres', t);
  end loop;
end
$do$;
