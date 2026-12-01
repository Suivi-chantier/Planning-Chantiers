-- ============================================================================
-- Opportunités investisseurs (Profero Invest) — tâche 14 : intérêts des
-- investisseurs pour une opportunité (plusieurs à plusieurs : une personne peut
-- s'intéresser à plusieurs opportunités, une opportunité a plusieurs intéressés).
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - invest_opportunite_interets : un intérêt = une personne (un prospect OU un
--     client du CRM, jamais les deux) pour une opportunité, avec le canal par
--     lequel elle est arrivée, éventuellement la diffusion concernée, son budget,
--     son financement, son statut commercial et sa prochaine action ;
--   - deux index uniques partiels : une personne n'a qu'un seul intérêt par
--     opportunité (côté prospect et côté client) ;
--   - la RLS, la policy RESTRICTIVE profero_collaborateurs_seulement (copie
--     exacte du modèle de 20261001150000_profero_collaborateurs_seulement.sql)
--     et une policy permissive adossée à invest_peut_voir('opportunites')
--     (modèle de 20261130150000_invest_opportunites.sql).
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ou donnée existante. Il référence
--   seulement invest_opportunites, invest_opportunite_versions,
--   invest_opportunite_diffusions, invest_prospects, invest_clients et
--   utilisateurs. Aucune fonction, aucun déclencheur, aucun SECURITY DEFINER.
--   Purement additif.
--
-- Retour arrière : sql/202611_invest_opportunite_interets_rollback.sql
-- Vérification  : node scripts/verif-invest-opportunites-interets.mjs (sur GitHub)
-- ============================================================================

create table if not exists public.invest_opportunite_interets (
  id                    uuid primary key default gen_random_uuid(),
  opportunite_id        uuid not null references public.invest_opportunites(id) on delete restrict,
  version_id            uuid references public.invest_opportunite_versions(id) on delete restrict,
  prospect_id           uuid references public.invest_prospects(id) on delete cascade,
  client_id             uuid references public.invest_clients(id) on delete cascade,
  canal                 text not null check (canal in ('whatsapp', 'linkedin', 'email', 'groupe', 'salon', 'autre', 'page')),
  diffusion_id          uuid references public.invest_opportunite_diffusions(id) on delete set null,
  date_interet          date not null default current_date,
  budget                numeric check (budget is null or budget >= 0),
  financement           text check (financement is null or financement in ('non_etudie', 'accord_principe', 'accord_ferme', 'comptant')),
  statut_commercial     text not null default 'nouveau'
                        check (statut_commercial in ('nouveau', 'qualifie', 'rendez_vous', 'dossier_envoye', 'reserve', 'converti', 'perdu')),
  consultant_id         uuid references public.utilisateurs(id) on delete set null,
  commentaire           text,
  prochaine_action      text,
  date_prochaine_action date,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  -- exactement une personne : un prospect OU un client
  constraint invest_opportunite_interets_une_personne check ((prospect_id is null) <> (client_id is null))
);

-- Une personne = un seul intérêt par opportunité.
create unique index if not exists invest_opportunite_interets_opp_prospect_uq
  on public.invest_opportunite_interets (opportunite_id, prospect_id) where prospect_id is not null;
create unique index if not exists invest_opportunite_interets_opp_client_uq
  on public.invest_opportunite_interets (opportunite_id, client_id) where client_id is not null;
create index if not exists invest_opportunite_interets_prospect_idx
  on public.invest_opportunite_interets (prospect_id) where prospect_id is not null;
create index if not exists invest_opportunite_interets_client_idx
  on public.invest_opportunite_interets (client_id) where client_id is not null;

-- ── RLS, policy restrictive collaborateurs + policy métier ──────────────────
do $do$
declare
  t text;
  tables constant text[] := array['invest_opportunite_interets'];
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
