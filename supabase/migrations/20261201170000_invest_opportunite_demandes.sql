-- ============================================================================
-- Opportunités investisseurs (Profero Invest) — tâche 18 : table d'attente des
-- demandes envoyées depuis la page publique d'une opportunité (formulaire
-- « Je suis intéressé »).
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - invest_opportunite_demandes : une demande = ce qu'un visiteur a saisi
--     (nom, prénom, e-mail, téléphone, budget, message), le texte de
--     consentement exact qui lui a été montré et la date de son accord, une
--     empreinte de son adresse IP (jamais l'adresse en clair : calculée côté
--     serveur, avec un sel secret), un user-agent raccourci, et l'état de
--     traitement (nouvelle, rapprochée, ignorée) ;
--   - deux index (liste par opportunité et statut ; limite d'envois par IP) ;
--   - la RLS, la policy RESTRICTIVE profero_collaborateurs_seulement (copie
--     exacte du modèle de 20261001150000_profero_collaborateurs_seulement.sql)
--     et une policy permissive adossée à invest_peut_voir('opportunites')
--     (modèle de 20261201150000_invest_opportunite_interets.sql) ;
--   - le retrait explicite des droits du rôle anonyme sur cette table.
--
-- ACCÈS ANONYME : AUCUN. Aucune policy ne vise anon, et ses droits sont retirés.
-- L'insertion publique passe UNIQUEMENT par la route serveur
-- /api/opportunite-interet, avec la clé de service (qui contourne la RLS côté
-- serveur, jamais dans le navigateur).
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ou donnée existante. Il référence
--   seulement invest_opportunites, invest_opportunite_interets et
--   utilisateurs. Aucune fonction, aucun déclencheur, aucun SECURITY DEFINER.
--   Purement additif.
--
-- Rien n'entre dans le CRM sans le geste d'un collaborateur : « Rapprocher »
-- crée (ou rattache) le prospect et l'intérêt, puis renseigne interet_id.
--
-- Retour arrière : sql/202611_invest_opportunite_demandes_rollback.sql
-- Vérification  : node scripts/verif-invest-opportunites-formulaire.mjs (sur GitHub)
-- ============================================================================

create table if not exists public.invest_opportunite_demandes (
  id                  uuid primary key default gen_random_uuid(),
  opportunite_id      uuid not null references public.invest_opportunites(id) on delete restrict,
  nom                 text not null check (char_length(btrim(nom)) between 1 and 100),
  prenom              text check (prenom is null or char_length(prenom) <= 100),
  email               text check (email is null or char_length(email) <= 200),
  telephone           text check (telephone is null or char_length(telephone) <= 30),
  message             text check (message is null or char_length(message) <= 2000),
  budget_declare      numeric check (budget_declare is null or (budget_declare >= 0 and budget_declare <= 1000000000)),
  consentement_texte  text not null check (char_length(consentement_texte) between 1 and 2000),
  consentement_le     timestamptz not null,
  ip_hash             text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
  user_agent          text check (user_agent is null or char_length(user_agent) <= 200),
  traitee_par         uuid references public.utilisateurs(id) on delete set null,
  traitee_le          timestamptz,
  interet_id          uuid references public.invest_opportunite_interets(id) on delete set null,
  statut              text not null default 'nouvelle' check (statut in ('nouvelle', 'rapprochee', 'ignoree')),
  created_at          timestamptz not null default now(),
  -- au moins un moyen de recontacter la personne
  constraint invest_opportunite_demandes_un_contact
    check (nullif(btrim(coalesce(email, '')), '') is not null or nullif(btrim(coalesce(telephone, '')), '') is not null)
);

create index if not exists invest_opportunite_demandes_opp_statut_idx
  on public.invest_opportunite_demandes (opportunite_id, statut);
create index if not exists invest_opportunite_demandes_ip_idx
  on public.invest_opportunite_demandes (opportunite_id, ip_hash, created_at);

-- ── RLS, policy restrictive collaborateurs + policy métier ──────────────────
do $do$
declare
  t text;
  tables constant text[] := array['invest_opportunite_demandes'];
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
    -- Aucun accès anonyme : ni policy, ni droit sur la table.
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end
$do$;
