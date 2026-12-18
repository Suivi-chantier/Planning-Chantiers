-- ============================================================================
-- Pôle Énergie, tâche 4.1 — contrats d'entretien rattachés au parc
-- (docs/projets/pole-energie.md, étape 4 ; plan de lancement de François,
-- partie 2, « Contrats d'entretien : formule, prix, échéance, prochaine
-- visite, reconduction » ; étape 6, « formule : visite obligatoire tous les
-- 2 ans maximum, option annuelle, dépannage prioritaire »).
--
-- ÉTAT : EN ATTENTE DE L'ACCORD DE FRANÇOIS (règle d'accès de tables
-- nouvelles = arrêt obligatoire de CLAUDE.md). Rien n'est appliqué avant.
--
-- Ce que fait la migration (création seulement : aucune table, colonne,
-- fonction, règle d'accès ni droit EXISTANT n'est modifié ou supprimé) :
--   1. une table nouvelle, public.energie_contrats_entretien : un contrat par
--      ligne (client, formule, prix annuel HT, date de début, durée,
--      reconduction tacite, périodicité des visites, résiliation) ;
--   2. une table nouvelle, public.energie_contrats_equipements : le
--      rattachement d'un contrat à un ou plusieurs équipements du parc
--      (public.energie_equipements). Retirer un équipement d'un contrat =
--      date de retrait, jamais une suppression (rattacher de nouveau =
--      effacer la date).
--
-- Rien n'est calculé ni stocké en base : l'échéance, la reconduction et la
-- prochaine visite sont calculées par le module pur
-- src/Energie/contratsEntretien.mjs, à partir de ces colonnes et des
-- interventions d'entretien VALIDÉES de public.energie_interventions (lues,
-- jamais recopiées). Une donnée absente reste NULL (« non renseigné ») :
-- aucune valeur par défaut pour le prix, la date de début, la durée ou la
-- périodicité.
--
-- Choix des colonnes :
--   - client : client_id → clients (facultatif) et client_nom (texte affiché),
--     comme public.energie_equipements ; chantier_id facultatif ;
--   - formule : 'biennale' (visite obligatoire tous les 2 ans au plus) ou
--     'annuelle' (option annuelle) ; depannage_prioritaire : option ;
--   - prix_annuel_ht : NULL = non renseigné, jamais 0 par défaut ; aucun lien
--     avec la facturation ni les chiffres des chantiers ;
--   - duree_mois : durée d'une période (reconduite si reconduction_tacite) ;
--   - periodicite_mois : intervalle maximal entre deux visites, 1 à 24 mois ;
--   - resilie_le + motif_resiliation : un contrat ne se supprime pas ;
--   - clés étrangères ON DELETE RESTRICT (un contrat ne disparaît pas avec
--     son client, son chantier ou son équipement).
--
-- Accès : même schéma que public.chantier_mises_en_service_clim,
-- public.energie_equipements et public.energie_interventions (validé par
-- François le 17/12/2026) :
--   - droits SQL : rien pour anon ; lecture, création, modification pour
--     authenticated ; ni suppression ni TRUNCATE ;
--   - RLS + policy RESTRICTIVE profero_collaborateurs_seulement (invariant) ;
--   - policy permissive « bureau » (tous les collaborateurs sauf les
--     ouvriers).
-- Aucune fonction SECURITY DEFINER, aucun bucket, aucun déclencheur nouveau
-- (hors date de modification, fonction existante public.set_updated_at).
--
-- Retour arrière : sql/202612_energie_contrats_entretien_rollback.sql
-- ============================================================================

-- 1. Contrats
create table public.energie_contrats_entretien (
  id                     uuid primary key default gen_random_uuid(),
  client_id              uuid references public.clients(id) on delete restrict,
  client_nom             text,
  adresse                text,
  chantier_id            text references public.chantiers(id) on delete restrict,
  formule                text not null check (formule in ('biennale', 'annuelle')),
  depannage_prioritaire  boolean not null default false,
  prix_annuel_ht         numeric check (prix_annuel_ht >= 0),
  date_debut             date,
  duree_mois             integer check (duree_mois between 1 and 120),
  reconduction_tacite    boolean not null default true,
  periodicite_mois       integer check (periodicite_mois between 1 and 24),
  observations           text,
  resilie_le             date,
  motif_resiliation      text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             text,
  updated_by             text,
  constraint energie_contrats_entretien_client_renseigne
    check (client_id is not null or nullif(btrim(client_nom), '') is not null),
  constraint energie_contrats_entretien_resiliation_motivee
    check ((resilie_le is null and motif_resiliation is null)
        or (resilie_le is not null and nullif(btrim(motif_resiliation), '') is not null))
);

comment on table public.energie_contrats_entretien is
  'Pôle Énergie : contrats d''entretien (formule, prix annuel HT, début, durée, reconduction, périodicité des visites). Aucune suppression : résiliation = date + motif. Calculs (échéance, prochaine visite) : src/Energie/contratsEntretien.mjs.';

create index energie_contrats_entretien_client_idx on public.energie_contrats_entretien (client_id);
create index energie_contrats_entretien_chantier_idx on public.energie_contrats_entretien (chantier_id);

create trigger energie_contrats_entretien_updated_at
  before update on public.energie_contrats_entretien
  for each row execute function public.set_updated_at();

-- 2. Équipements couverts par un contrat
create table public.energie_contrats_equipements (
  id             uuid primary key default gen_random_uuid(),
  contrat_id     uuid not null references public.energie_contrats_entretien(id) on delete restrict,
  equipement_id  uuid not null references public.energie_equipements(id) on delete restrict,
  retire_le      date,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     text,
  updated_by     text,
  constraint energie_contrats_equipements_uniq unique (contrat_id, equipement_id)
);

comment on table public.energie_contrats_equipements is
  'Pôle Énergie : équipements du parc couverts par un contrat d''entretien. Retrait = date, jamais une suppression.';

create index energie_contrats_equipements_equipement_idx on public.energie_contrats_equipements (equipement_id);

create trigger energie_contrats_equipements_updated_at
  before update on public.energie_contrats_equipements
  for each row execute function public.set_updated_at();

-- 3. Droits SQL (modèle energie_equipements) : rien pour anon, pas de DELETE ni TRUNCATE.
revoke all on public.energie_contrats_entretien from anon, authenticated;
grant select, insert, update on public.energie_contrats_entretien to authenticated;
revoke all on public.energie_contrats_equipements from anon, authenticated;
grant select, insert, update on public.energie_contrats_equipements to authenticated;

-- RLS
alter table public.energie_contrats_entretien enable row level security;
alter table public.energie_contrats_equipements enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.energie_contrats_entretien
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy profero_collaborateurs_seulement on public.energie_contrats_equipements
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "parc equipements bureau"
create policy "contrats entretien bureau" on public.energie_contrats_entretien
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
create policy "contrats equipements bureau" on public.energie_contrats_equipements
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
