-- ============================================================================
-- Opportunités investisseurs (Profero Invest) — tâche 5 : les trois tables.
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - la séquence invest_opportunites_ref_seq (numérotation des références) ;
--   - invest_opportunites           : une opportunité commerciale tirée d'un
--                                     bien du stock (référence OPP-AAAA-NNNN) ;
--   - invest_opportunite_versions   : les versions de l'opportunité ; une
--                                     version validée est figée ;
--   - invest_opportunite_evenements : le journal de l'opportunité ;
--   - deux fonctions de déclencheur (mise à jour de updated_at, protection
--     des versions validées), toutes deux SANS « security definer » ;
--   - sur chaque table : la RLS, la policy RESTRICTIVE
--     profero_collaborateurs_seulement (copie exacte du modèle de
--     20261001150000_profero_collaborateurs_seulement.sql) et une policy
--     permissive adossée à invest_peut_voir('opportunites').
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ou donnée existante. Il référence
--   seulement invest_biens et utilisateurs (clés étrangères). Purement additif.
--
-- ACCÈS À LA PAGE : invest_peut_voir('opportunites') lit la configuration
--   planning_config.access_pages_invest. Tant que le fichier
--   sql/2026xx_invest_opportunites_acces.sql n'est pas appliqué, personne
--   (administrateur compris) ne lit ces tables : c'est voulu (deny by default).
--
-- Ordre d'application : ce fichier d'abord, puis le fichier d'accès.
-- Retour arrière : sql/202611_invest_opportunites_rollback.sql
-- Vérification  : node scripts/verif-invest-opportunites-t5.mjs (sur GitHub)
-- ============================================================================

create sequence if not exists public.invest_opportunites_ref_seq;
grant usage, select on sequence public.invest_opportunites_ref_seq to authenticated, service_role;

-- ── invest_opportunites ─────────────────────────────────────────────────────
create table if not exists public.invest_opportunites (
  id                      uuid primary key default gen_random_uuid(),
  reference               text not null unique
                            default ('OPP-' || to_char(now(), 'YYYY') || '-'
                                     || lpad(nextval('public.invest_opportunites_ref_seq')::text, 4, '0')),
  bien_id                 uuid not null references public.invest_biens(id) on delete restrict,
  simulation_id           text,
  strategie               text not null
                            check (strategie in ('locatif', 'achat_revente', 'division', 'patrimonial')),
  statut                  text not null default 'a_preparer'
                            check (statut in ('a_preparer', 'en_preparation', 'en_attente_validation', 'validee',
                                              'en_commercialisation', 'reservee', 'convertie', 'suspendue', 'archivee')),
  statut_avant_suspension text
                            check (statut_avant_suspension is null
                                   or statut_avant_suspension in ('a_preparer', 'en_preparation', 'en_attente_validation', 'validee',
                                              'en_commercialisation', 'reservee', 'convertie', 'suspendue', 'archivee')),
  consultant_id           uuid references public.utilisateurs(id) on delete set null,
  titre                   text,
  accroche                text,
  description             text,
  points_forts            jsonb not null default '[]'::jsonb,
  risques                 jsonb not null default '[]'::jsonb,
  mentions                text,
  secteur_public          text,
  selection               jsonb not null default '{}'::jsonb,
  version_courante_id     uuid,
  a_actualiser            boolean not null default false,
  ecarts                  jsonb not null default '[]'::jsonb,
  page_active             boolean not null default false,
  page_jeton              text unique,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid references public.utilisateurs(id) on delete set null
);
create index if not exists invest_opportunites_bien_idx on public.invest_opportunites (bien_id);
create index if not exists invest_opportunites_statut_idx on public.invest_opportunites (statut);

-- ── invest_opportunite_versions ─────────────────────────────────────────────
create table if not exists public.invest_opportunite_versions (
  id                  uuid primary key default gen_random_uuid(),
  opportunite_id      uuid not null references public.invest_opportunites(id) on delete cascade,
  numero              integer not null check (numero > 0),
  donnees             jsonb not null default '{}'::jsonb,
  donnees_publiques   jsonb not null default '{}'::jsonb,
  donnees_qualifiees  jsonb not null default '{}'::jsonb,
  empreinte_source    text,
  checklist           jsonb not null default '[]'::jsonb,
  preparee_par        uuid references public.utilisateurs(id) on delete set null,
  validee_par         uuid references public.utilisateurs(id) on delete set null,
  validee_le          timestamptz,
  valide_jusquau      date,
  remplacee_par       uuid references public.invest_opportunite_versions(id) on delete set null,
  created_at          timestamptz not null default now(),
  unique (opportunite_id, numero)
);

-- La version courante pointe vers une version (clé ajoutée après la création des deux tables).
do $do$
begin
  if not exists (select 1 from pg_constraint where conname = 'invest_opportunites_version_courante_fk') then
    alter table public.invest_opportunites
      add constraint invest_opportunites_version_courante_fk
      foreign key (version_courante_id) references public.invest_opportunite_versions(id) on delete set null;
  end if;
end
$do$;

-- ── invest_opportunite_evenements ───────────────────────────────────────────
create table if not exists public.invest_opportunite_evenements (
  id              uuid primary key default gen_random_uuid(),
  opportunite_id  uuid not null references public.invest_opportunites(id) on delete cascade,
  type            text not null check (btrim(type) <> ''),
  detail          jsonb not null default '{}'::jsonb,
  auteur          uuid references public.utilisateurs(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists invest_opportunite_evenements_idx
  on public.invest_opportunite_evenements (opportunite_id, created_at desc);

-- ── Déclencheurs (aucune fonction SECURITY DEFINER) ─────────────────────────
create or replace function public.invest_opportunites_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists invest_opportunites_updated_at on public.invest_opportunites;
create trigger invest_opportunites_updated_at
  before update on public.invest_opportunites
  for each row execute function public.invest_opportunites_touch_updated_at();

-- Une version validée (validee_le non nul) ne se modifie ni ne se supprime ;
-- seule exception : remplacee_par (la version est remplacée par une plus récente).
create or replace function public.invest_opportunite_version_figee()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.validee_le is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Une version validée d''opportunité ne se supprime pas.' using errcode = '42501';
  end if;
  if (to_jsonb(new) - 'remplacee_par') is distinct from (to_jsonb(old) - 'remplacee_par') then
    raise exception 'Une version validée d''opportunité ne se modifie pas (seul remplacee_par peut changer).' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists invest_opportunite_versions_figee on public.invest_opportunite_versions;
create trigger invest_opportunite_versions_figee
  before update or delete on public.invest_opportunite_versions
  for each row execute function public.invest_opportunite_version_figee();

-- ── RLS, policy restrictive collaborateurs + policy métier ──────────────────
do $do$
declare
  t text;
  tables constant text[] := array['invest_opportunites', 'invest_opportunite_versions', 'invest_opportunite_evenements'];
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
