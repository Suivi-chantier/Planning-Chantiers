-- ============================================================================
-- Pôle Énergie, tâche 3.4 — stock de bouteilles de fluide frigorigène
-- (docs/projets/pole-energie.md, étape 3 ; plan de lancement de François :
-- « suivre chaque bouteille (fluide, poids entrée/sortie, chantier) pour que
-- le bilan annuel se calcule seul » ; « Bouteilles : n°, fluide, fournisseur,
-- poids entrée/sortie, chantier, retour distributeur »).
--
-- ÉTAT : EN ATTENTE DE L'ACCORD DE FRANÇOIS (règles d'accès de deux tables
-- nouvelles = arrêt obligatoire de CLAUDE.md). Rien n'est appliqué avant.
--
-- Ce que fait la migration (création seulement : aucune table, colonne,
-- fonction, règle d'accès ni droit EXISTANT n'est modifié ou supprimé) :
--   1. public.energie_bouteilles : une ligne par bouteille entrée au stock
--      (fluide, n° / identifiant, fournisseur, neuve ou de récupération,
--      tare, poids pesé à l'entrée, date d'entrée) ;
--   2. public.energie_bouteilles_mouvements : sorties vers un chantier, un
--      équipement du parc ou une intervention, retours avec le poids pesé,
--      pesées de contrôle, retour au fournisseur.
--
-- Poids : NULL = non pesé / non renseigné, jamais 0 par défaut. Le kg restant
-- n'est PAS stocké : il est calculé depuis les pesées par le module pur
-- src/Energie/stockBouteilles.mjs (pesée manquante → « non calculable »).
-- Les kg chargés déclarés sur une intervention restent ceux de
-- energie_interventions.kg_charges (lus, jamais recopiés ici).
--
-- Registre annuel (tâche 3.5, préparé, non fait) : type de bouteille (neuve
-- = fluide acheté ; récupération = fluide récupéré), poids daté de chaque
-- mouvement, destination de chaque sortie et retour fournisseur suffisent
-- pour cumuler achetés / chargés / récupérés / stockés sur une période.
--
-- Clés étrangères : vers public.chantiers, public.energie_equipements et
-- public.energie_interventions, ON DELETE RESTRICT (une trace réglementaire
-- ne disparaît pas avec sa source). Aucune suppression (ni droit DELETE ni
-- TRUNCATE) : une erreur se corrige par modification.
--
-- Accès : même schéma que public.chantier_mises_en_service_clim,
-- public.energie_equipements et public.energie_interventions (validé par
-- François le 17/12/2026) :
--   - droits SQL : rien pour anon ; lecture, création, modification pour
--     authenticated ; ni suppression ni TRUNCATE ;
--   - RLS + policy RESTRICTIVE profero_collaborateurs_seulement (invariant) ;
--   - policy permissive « bureau » (tous les collaborateurs sauf les
--     ouvriers).
-- Aucune fonction SECURITY DEFINER, aucun bucket, aucun déclencheur hormis
-- la date de mise à jour (fonction existante public.set_updated_at).
--
-- Retour arrière : sql/202612_energie_stock_bouteilles_rollback.sql
-- ============================================================================

-- 1. Bouteilles
create table public.energie_bouteilles (
  id               uuid primary key default gen_random_uuid(),
  fluide           text not null check (btrim(fluide) <> ''),
  numero           text not null check (btrim(numero) <> ''),
  fournisseur      text,
  type             text not null check (type in ('neuve', 'recuperation')),
  tare_kg          numeric check (tare_kg > 0),
  poids_entree_kg  numeric check (poids_entree_kg >= 0),
  date_entree      date not null,
  observations     text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       text,
  updated_by       text
);

comment on table public.energie_bouteilles is
  'Pôle Énergie : bouteilles de fluide frigorigène du stock (neuves ou de récupération). Poids NULL = non pesé. Kg restant calculé depuis les pesées : src/Energie/stockBouteilles.mjs. Aucune suppression.';

create index energie_bouteilles_numero_idx on public.energie_bouteilles (lower(btrim(numero)));
create index energie_bouteilles_fluide_idx on public.energie_bouteilles (fluide);

create trigger energie_bouteilles_updated_at
  before update on public.energie_bouteilles
  for each row execute function public.set_updated_at();

-- 2. Mouvements
create table public.energie_bouteilles_mouvements (
  id               uuid primary key default gen_random_uuid(),
  bouteille_id     uuid not null references public.energie_bouteilles(id) on delete restrict,
  type             text not null check (type in ('sortie', 'retour', 'pesee', 'retour_fournisseur')),
  date_mouvement   date not null,
  poids_kg         numeric check (poids_kg >= 0),
  chantier_id      text references public.chantiers(id) on delete restrict,
  equipement_id    uuid references public.energie_equipements(id) on delete restrict,
  intervention_id  uuid references public.energie_interventions(id) on delete restrict,
  technicien_nom   text,
  observations     text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       text,
  updated_by       text,
  constraint energie_bouteilles_mouvements_sortie_destination
    check (type <> 'sortie' or chantier_id is not null or equipement_id is not null or intervention_id is not null),
  constraint energie_bouteilles_mouvements_destination_sortie_seule
    check (type = 'sortie' or (chantier_id is null and equipement_id is null and intervention_id is null))
);

comment on table public.energie_bouteilles_mouvements is
  'Pôle Énergie : mouvements d''une bouteille de fluide (sortie vers chantier / équipement / intervention, retour pesé, pesée de contrôle, retour fournisseur). Poids NULL = pesée manquante, jamais 0. Aucune suppression.';

create index energie_bouteilles_mouvements_bouteille_idx on public.energie_bouteilles_mouvements (bouteille_id, date_mouvement, created_at);
create index energie_bouteilles_mouvements_chantier_idx on public.energie_bouteilles_mouvements (chantier_id);
create index energie_bouteilles_mouvements_equipement_idx on public.energie_bouteilles_mouvements (equipement_id);
create index energie_bouteilles_mouvements_intervention_idx on public.energie_bouteilles_mouvements (intervention_id);

create trigger energie_bouteilles_mouvements_updated_at
  before update on public.energie_bouteilles_mouvements
  for each row execute function public.set_updated_at();

-- 3. Droits SQL (modèle energie_equipements / energie_interventions) : rien pour anon, pas de DELETE ni TRUNCATE.
revoke all on public.energie_bouteilles from anon, authenticated;
grant select, insert, update on public.energie_bouteilles to authenticated;
revoke all on public.energie_bouteilles_mouvements from anon, authenticated;
grant select, insert, update on public.energie_bouteilles_mouvements to authenticated;

-- RLS
alter table public.energie_bouteilles enable row level security;
alter table public.energie_bouteilles_mouvements enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.energie_bouteilles
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy profero_collaborateurs_seulement on public.energie_bouteilles_mouvements
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "parc equipements bureau" et "interventions bureau"
create policy "bouteilles bureau" on public.energie_bouteilles
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
create policy "bouteilles mouvements bureau" on public.energie_bouteilles_mouvements
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
