-- ============================================================================
-- Pôle Énergie, tâche 1.1 — parc d'équipements clim
-- (docs/projets/pole-energie.md, étape 1 ; plan de lancement de François,
-- partie 2, « Parc d'équipements »).
--
-- Additive : une seule table nouvelle, public.energie_equipements, ses index,
-- son déclencheur de date de mise à jour (fonction EXISTANTE
-- public.set_updated_at(), ordinaire, pas SECURITY DEFINER), ses droits et ses
-- règles d'accès. Aucune table, fonction ni règle existante n'est modifiée.
--
-- Choix :
--   - nom « energie_equipements » : le parc vit après le chantier (il n'est
--     pas préfixé « chantier_ » comme chantier_mises_en_service_clim) ; il
--     ouvre la famille des tables propres au pôle (interventions, bouteilles,
--     contrats…) et pourra recevoir d'autres équipements que la clim
--     (pompes à chaleur) sans changer de nom ;
--   - une ligne = une unité (intérieure, extérieure ou monobloc) ;
--   - client : client_id → clients (facultatif) et client_nom (texte affiché,
--     saisi à la main si le client n'a pas de fiche) ; adresse en texte ;
--   - chantier_id → chantiers et mise_en_service_id → fiche de mise en
--     service, facultatifs, ON DELETE RESTRICT (convention des tables métier :
--     une trace réglementaire ne disparaît pas avec un chantier ou une fiche) ;
--   - mise_en_service_unite : rang de l'unité dans la fiche signée ; avec
--     l'index unique partiel, une unité de fiche n'entre qu'une fois dans le
--     parc (préparé pour la tâche 1.2) ;
--   - charge et puissance : NULL = non renseignée (jamais 0 par défaut) ; la
--     t éq. CO₂ n'est pas stockée, elle est calculée par le module pur
--     src/Energie/parcEquipements.mjs (un seul calcul) ;
--   - aucune suppression : « retiré du parc » = date + motif obligatoires.
--
-- Accès : même schéma que public.chantier_mises_en_service_clim (tâche 4 du
-- projet profero-energie, validé par François le 17/12/2026) :
--   - droits SQL : rien pour anon ; lecture, création, modification pour
--     authenticated ; ni suppression ni TRUNCATE ;
--   - RLS + policy RESTRICTIVE profero_collaborateurs_seulement (invariant) ;
--   - policy permissive « bureau » (tous les collaborateurs sauf les
--     ouvriers). Pas d'accès ouvrier (saisie par les techniciens : question
--     en attente de réponse de François).
-- ============================================================================

create table public.energie_equipements (
  id                     uuid primary key default gen_random_uuid(),
  client_id              uuid references public.clients(id) on delete restrict,
  client_nom             text,
  adresse                text,
  chantier_id            text references public.chantiers(id) on delete restrict,
  mise_en_service_id     uuid references public.chantier_mises_en_service_clim(id) on delete restrict,
  mise_en_service_unite  integer check (mise_en_service_unite >= 0),
  type_unite             text not null check (type_unite in ('interieure', 'exterieure', 'monobloc')),
  marque                 text,
  modele                 text,
  numero_serie           text,
  puissance_kw           numeric check (puissance_kw > 0),
  fluide                 text,
  charge_kg              numeric check (charge_kg >= 0),
  date_mise_en_service   date,
  fin_garantie           date,
  retire_le              date,
  retrait_motif          text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             text,
  updated_by             text,
  constraint energie_equipements_client_renseigne
    check (client_id is not null or nullif(btrim(client_nom), '') is not null),
  constraint energie_equipements_retrait_motive
    check (retire_le is null or nullif(btrim(retrait_motif), '') is not null),
  constraint energie_equipements_unite_de_fiche
    check ((mise_en_service_id is null) = (mise_en_service_unite is null))
);

comment on table public.energie_equipements is
  'Pôle Énergie : parc d''équipements clim (une ligne par unité). Aucune suppression : retire_le + retrait_motif. t éq. CO₂ calculée par src/Energie/parcEquipements.mjs.';

create index energie_equipements_client_idx on public.energie_equipements (client_id);
create index energie_equipements_chantier_idx on public.energie_equipements (chantier_id);
create unique index energie_equipements_unite_fiche_uniq
  on public.energie_equipements (mise_en_service_id, mise_en_service_unite)
  where mise_en_service_id is not null;

create trigger energie_equipements_updated_at
  before update on public.energie_equipements
  for each row execute function public.set_updated_at();

-- Droits SQL (modèle chantier_mises_en_service_clim) : rien pour anon, pas de DELETE ni TRUNCATE.
revoke all on public.energie_equipements from anon, authenticated;
grant select, insert, update on public.energie_equipements to authenticated;

-- RLS
alter table public.energie_equipements enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.energie_equipements
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "mise en service clim bureau"
create policy "parc equipements bureau" on public.energie_equipements
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
