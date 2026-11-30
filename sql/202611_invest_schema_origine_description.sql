-- =====================================================================
-- Schéma d'origine des tables Invest — DESCRIPTION de la production
-- =====================================================================
-- Fidèle à la production relevée le 30/11/2026 par une requête d'introspection
-- en LECTURE SEULE (lancée par Matthieu dans l'éditeur SQL Supabase) :
-- colonnes (type, NOT NULL, défaut), clés primaires, clés étrangères, index.
--
-- SANS EFFET EN PRODUCTION : ces tables y existent déjà, avec exactement cette
-- structure. Tout est écrit en « IF NOT EXISTS » : rien n'est créé, modifié ni
-- supprimé si on l'exécutait là-bas. Ce fichier n'est donc PAS une migration
-- (rien à appliquer ni à enregistrer) ; il vit dans sql/ avec les autres SQL
-- historiques.
--
-- Usage : décrire le schéma dans le dépôt, et construire le banc de test
-- (scripts/lib/banc-invest.mjs, scripts/verif-invest-schema-origine.mjs).
-- Le banc crée d'abord des versions réduites de invest_clients et invest_biens :
-- les « ADD COLUMN IF NOT EXISTS » les complètent.
--
-- Non repris ici :
--   - les policies (déjà en production : sql/202609_invest_securite_0x_*.sql et
--     supabase/migrations/20261001150000_profero_collaborateurs_seulement.sql) ;
--   - les triggers trg_set_invest_bien_reference (invest_biens) et
--     trg_invest_prospects_updated_at (invest_prospects) : ils existent en
--     production, mais le corps de leurs fonctions n'a pas été relevé, on ne
--     les invente pas.
--
-- Constats (non corrigés ici) :
--   - idx_invest_biens_visite_data et idx_invest_biens_visite_data_gin sont deux
--     index GIN identiques sur invest_biens.visite_data ;
--   - aucune unicité (client_id, bien_id) sur invest_propositions ;
--   - invest_prospects.converted_client_id n'a pas de clé étrangère ;
--   - invest_clients n'a pas de colonne conseiller_id (seulement « conseiller », texte) ;
--   - invest_biens n'a pas de colonnes surface, surface_totale ni photo_url,
--     pourtant lues par src/Invest/Biens.jsx (voir sql/README-schema.md).
-- =====================================================================

-- ---------------------------------------------------------------------
-- invest_clients
-- ---------------------------------------------------------------------
create table if not exists public.invest_clients (
  id                    uuid        not null default gen_random_uuid(),
  nom                   text        not null,
  prenom                text,
  conseiller            text,
  email                 text,
  telephone             text,
  source                text        default 'autre'::text,
  statut                text        default 'Prospect'::text,
  budget                numeric     default 0,
  etape_num             integer     default 1,
  etape                 text,
  avancement            integer     default 0,
  niveau                text,
  prochaine_action      text,
  date_prochaine_action date,
  date_creation         timestamptz default now(),
  date_signature        date,
  notes_rapides         text,
  created_at            timestamptz default now(),
  updated_at            timestamptz default now(),
  date_avant_contact    date,
  date_premier_contact  date,
  strategie_data        jsonb       not null default '{}'::jsonb,
  sujet_structuration   boolean     not null default false,
  constraint invest_clients_pkey primary key (id)
);

-- Complément des versions réduites (banc de test). « nom » reste NOT NULL dans
-- la description ci-dessus ; on ne le force pas ici.
alter table public.invest_clients add column if not exists nom                   text;
alter table public.invest_clients add column if not exists prenom                text;
alter table public.invest_clients add column if not exists conseiller            text;
alter table public.invest_clients add column if not exists email                 text;
alter table public.invest_clients add column if not exists telephone             text;
alter table public.invest_clients add column if not exists source                text        default 'autre'::text;
alter table public.invest_clients add column if not exists statut                text        default 'Prospect'::text;
alter table public.invest_clients add column if not exists budget                numeric     default 0;
alter table public.invest_clients add column if not exists etape_num             integer     default 1;
alter table public.invest_clients add column if not exists etape                 text;
alter table public.invest_clients add column if not exists avancement            integer     default 0;
alter table public.invest_clients add column if not exists niveau                text;
alter table public.invest_clients add column if not exists prochaine_action      text;
alter table public.invest_clients add column if not exists date_prochaine_action date;
alter table public.invest_clients add column if not exists date_creation         timestamptz default now();
alter table public.invest_clients add column if not exists date_signature        date;
alter table public.invest_clients add column if not exists notes_rapides         text;
alter table public.invest_clients add column if not exists created_at            timestamptz default now();
alter table public.invest_clients add column if not exists updated_at            timestamptz default now();
alter table public.invest_clients add column if not exists date_avant_contact    date;
alter table public.invest_clients add column if not exists date_premier_contact  date;
alter table public.invest_clients add column if not exists strategie_data        jsonb       not null default '{}'::jsonb;
alter table public.invest_clients add column if not exists sujet_structuration   boolean     not null default false;

create index if not exists idx_invest_clients_strategie_data        on public.invest_clients using gin (strategie_data);
create index if not exists idx_invest_clients_date_prochaine_action on public.invest_clients using btree (date_prochaine_action);

-- ---------------------------------------------------------------------
-- invest_biens
-- ---------------------------------------------------------------------
create table if not exists public.invest_biens (
  id                      uuid        not null default gen_random_uuid(),
  adresse                 text,
  ville                   text,
  code_postal             text,
  commentaire             text,
  date_visite             date,
  interlocuteur           text,
  telephone_interlocuteur text,
  agence                  text,
  lien_annonce            text,
  prix_vente              numeric     default 0,
  prix_travaux            numeric     default 0,
  cout_total              numeric     default 0,
  rendement_brut          numeric     default 0,
  cashflow_estime         numeric     default 0,
  lien_drive              text,
  lien_rentabilite        text,
  montant_offre           numeric     default 0,
  statut                  text        default 'À analyser'::text,
  date_relance            date,
  statut_relance          text,
  created_at              timestamptz default now(),
  updated_at              timestamptz default now(),
  latitude                numeric,
  longitude               numeric,
  reference_interne       text,
  conseiller_profero      text,
  source_bien             text,
  visite_data             jsonb       not null default '{}'::jsonb,
  annonce_id              uuid,
  constraint invest_biens_pkey primary key (id)
);

alter table public.invest_biens add column if not exists adresse                 text;
alter table public.invest_biens add column if not exists ville                   text;
alter table public.invest_biens add column if not exists code_postal             text;
alter table public.invest_biens add column if not exists commentaire             text;
alter table public.invest_biens add column if not exists date_visite             date;
alter table public.invest_biens add column if not exists interlocuteur           text;
alter table public.invest_biens add column if not exists telephone_interlocuteur text;
alter table public.invest_biens add column if not exists agence                  text;
alter table public.invest_biens add column if not exists lien_annonce            text;
alter table public.invest_biens add column if not exists prix_vente              numeric     default 0;
alter table public.invest_biens add column if not exists prix_travaux            numeric     default 0;
alter table public.invest_biens add column if not exists cout_total              numeric     default 0;
alter table public.invest_biens add column if not exists rendement_brut          numeric     default 0;
alter table public.invest_biens add column if not exists cashflow_estime         numeric     default 0;
alter table public.invest_biens add column if not exists lien_drive              text;
alter table public.invest_biens add column if not exists lien_rentabilite        text;
alter table public.invest_biens add column if not exists montant_offre           numeric     default 0;
alter table public.invest_biens add column if not exists statut                  text        default 'À analyser'::text;
alter table public.invest_biens add column if not exists date_relance            date;
alter table public.invest_biens add column if not exists statut_relance          text;
alter table public.invest_biens add column if not exists created_at              timestamptz default now();
alter table public.invest_biens add column if not exists updated_at              timestamptz default now();
alter table public.invest_biens add column if not exists latitude                numeric;
alter table public.invest_biens add column if not exists longitude               numeric;
alter table public.invest_biens add column if not exists reference_interne       text;
alter table public.invest_biens add column if not exists conseiller_profero      text;
alter table public.invest_biens add column if not exists source_bien             text;
alter table public.invest_biens add column if not exists visite_data             jsonb       not null default '{}'::jsonb;
alter table public.invest_biens add column if not exists annonce_id              uuid;

-- Clé étrangère vers sourcing_annonces : ajoutée seulement si cette table existe
-- (elle n'existe pas dans tous les bancs de test), et jamais en double.
do $$
begin
  if to_regclass('public.sourcing_annonces') is not null
     and not exists (select 1 from pg_constraint
                     where conname = 'invest_biens_annonce_fk'
                       and conrelid = 'public.invest_biens'::regclass) then
    alter table public.invest_biens
      add constraint invest_biens_annonce_fk foreign key (annonce_id)
      references public.sourcing_annonces(id) on delete set null;
  end if;
end $$;

-- NB : idx_invest_biens_visite_data et idx_invest_biens_visite_data_gin sont
-- deux index GIN identiques en production. Reproduits tels quels ; on ne
-- corrige pas ici.
create index if not exists idx_invest_biens_visite_data      on public.invest_biens using gin (visite_data);
create index if not exists idx_invest_biens_reference_interne on public.invest_biens using btree (reference_interne);
create index if not exists idx_invest_biens_source_bien       on public.invest_biens using btree (source_bien);
create index if not exists idx_invest_biens_visite_data_gin  on public.invest_biens using gin (visite_data);
create index if not exists idx_invest_biens_date_relance      on public.invest_biens using btree (date_relance);
create index if not exists idx_invest_biens_annonce           on public.invest_biens using btree (annonce_id) where (annonce_id is not null);

-- Trigger existant en production, non recréé (corps non relevé) :
--   trg_set_invest_bien_reference

-- ---------------------------------------------------------------------
-- invest_propositions
-- ---------------------------------------------------------------------
-- NB : aucune contrainte d'unicité (client_id, bien_id) en production.
create table if not exists public.invest_propositions (
  id               uuid        not null default gen_random_uuid(),
  client_id        uuid,
  bien_id          uuid,
  date_proposition date        default now(),
  statut           text        default 'proposé'::text,
  commentaire      text,
  lien_dossier     text,
  created_at       timestamptz default now(),
  constraint invest_propositions_pkey primary key (id),
  constraint invest_propositions_bien_id_fkey   foreign key (bien_id)   references public.invest_biens(id)   on delete cascade,
  constraint invest_propositions_client_id_fkey foreign key (client_id) references public.invest_clients(id) on delete cascade
);

alter table public.invest_propositions add column if not exists client_id        uuid;
alter table public.invest_propositions add column if not exists bien_id          uuid;
alter table public.invest_propositions add column if not exists date_proposition date        default now();
alter table public.invest_propositions add column if not exists statut           text        default 'proposé'::text;
alter table public.invest_propositions add column if not exists commentaire      text;
alter table public.invest_propositions add column if not exists lien_dossier     text;
alter table public.invest_propositions add column if not exists created_at       timestamptz default now();

-- ---------------------------------------------------------------------
-- invest_prospects
-- ---------------------------------------------------------------------
-- NB : converted_client_id n'a pas de clé étrangère en production.
create table if not exists public.invest_prospects (
  id                        uuid        not null default gen_random_uuid(),
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  created_by                text,
  updated_by                text,
  is_deleted                boolean     not null default false,
  civilite                  text,
  nom                       text        not null default ''::text,
  prenom                    text        not null default ''::text,
  societe                   text,
  telephone                 text,
  email                     text,
  adresse                   text,
  ville                     text,
  code_postal               text,
  pays                      text        default 'France'::text,
  source                    text,
  responsable               text,
  statut                    text        not null default 'nouveau'::text,
  priorite                  text        not null default 'moyenne'::text,
  score                     text        not null default 'B'::text,
  profil_investisseur       text,
  experience                text,
  nb_biens                  integer,
  situation_professionnelle text,
  objectif                  text,
  zone_recherche            text,
  type_bien                 text,
  strategie                 text,
  budget_global             numeric,
  budget_travaux            numeric,
  apport                    numeric,
  capacite_emprunt          numeric,
  delai_achat               text,
  motivation                text,
  maturite                  text,
  probabilite_signature     numeric,
  offre_recommandee         text,
  honoraires_estimes_ht     numeric,
  honoraires_estimes_ttc    numeric,
  ca_potentiel_ht           numeric,
  objections                text,
  besoins                   text,
  prochaine_action          text,
  date_prochaine_action     date,
  date_relance              date,
  date_premier_contact      date,
  date_rdv                  date,
  heure_rdv                 text,
  type_rdv                  text,
  lieu_rdv                  text,
  statut_rdv                text,
  compte_rendu_rdv          text,
  date_proposition          date,
  statut_proposition        text,
  date_signature            date,
  date_perte                date,
  raison_perte              text,
  commentaire               text,
  donnees                   jsonb       not null default '{}'::jsonb,
  converted_client_id       uuid,
  converted_at              timestamptz,
  constraint invest_prospects_pkey primary key (id)
);

alter table public.invest_prospects add column if not exists created_at                timestamptz not null default now();
alter table public.invest_prospects add column if not exists updated_at                timestamptz not null default now();
alter table public.invest_prospects add column if not exists created_by                text;
alter table public.invest_prospects add column if not exists updated_by                text;
alter table public.invest_prospects add column if not exists is_deleted                boolean     not null default false;
alter table public.invest_prospects add column if not exists civilite                  text;
alter table public.invest_prospects add column if not exists nom                       text        not null default ''::text;
alter table public.invest_prospects add column if not exists prenom                    text        not null default ''::text;
alter table public.invest_prospects add column if not exists societe                   text;
alter table public.invest_prospects add column if not exists telephone                 text;
alter table public.invest_prospects add column if not exists email                     text;
alter table public.invest_prospects add column if not exists adresse                   text;
alter table public.invest_prospects add column if not exists ville                     text;
alter table public.invest_prospects add column if not exists code_postal               text;
alter table public.invest_prospects add column if not exists pays                      text        default 'France'::text;
alter table public.invest_prospects add column if not exists source                    text;
alter table public.invest_prospects add column if not exists responsable               text;
alter table public.invest_prospects add column if not exists statut                    text        not null default 'nouveau'::text;
alter table public.invest_prospects add column if not exists priorite                  text        not null default 'moyenne'::text;
alter table public.invest_prospects add column if not exists score                     text        not null default 'B'::text;
alter table public.invest_prospects add column if not exists profil_investisseur       text;
alter table public.invest_prospects add column if not exists experience                text;
alter table public.invest_prospects add column if not exists nb_biens                  integer;
alter table public.invest_prospects add column if not exists situation_professionnelle text;
alter table public.invest_prospects add column if not exists objectif                  text;
alter table public.invest_prospects add column if not exists zone_recherche            text;
alter table public.invest_prospects add column if not exists type_bien                 text;
alter table public.invest_prospects add column if not exists strategie                 text;
alter table public.invest_prospects add column if not exists budget_global             numeric;
alter table public.invest_prospects add column if not exists budget_travaux            numeric;
alter table public.invest_prospects add column if not exists apport                    numeric;
alter table public.invest_prospects add column if not exists capacite_emprunt          numeric;
alter table public.invest_prospects add column if not exists delai_achat               text;
alter table public.invest_prospects add column if not exists motivation                text;
alter table public.invest_prospects add column if not exists maturite                  text;
alter table public.invest_prospects add column if not exists probabilite_signature     numeric;
alter table public.invest_prospects add column if not exists offre_recommandee         text;
alter table public.invest_prospects add column if not exists honoraires_estimes_ht     numeric;
alter table public.invest_prospects add column if not exists honoraires_estimes_ttc    numeric;
alter table public.invest_prospects add column if not exists ca_potentiel_ht           numeric;
alter table public.invest_prospects add column if not exists objections                text;
alter table public.invest_prospects add column if not exists besoins                   text;
alter table public.invest_prospects add column if not exists prochaine_action          text;
alter table public.invest_prospects add column if not exists date_prochaine_action     date;
alter table public.invest_prospects add column if not exists date_relance              date;
alter table public.invest_prospects add column if not exists date_premier_contact      date;
alter table public.invest_prospects add column if not exists date_rdv                  date;
alter table public.invest_prospects add column if not exists heure_rdv                 text;
alter table public.invest_prospects add column if not exists type_rdv                  text;
alter table public.invest_prospects add column if not exists lieu_rdv                  text;
alter table public.invest_prospects add column if not exists statut_rdv                text;
alter table public.invest_prospects add column if not exists compte_rendu_rdv          text;
alter table public.invest_prospects add column if not exists date_proposition          date;
alter table public.invest_prospects add column if not exists statut_proposition        text;
alter table public.invest_prospects add column if not exists date_signature            date;
alter table public.invest_prospects add column if not exists date_perte                date;
alter table public.invest_prospects add column if not exists raison_perte              text;
alter table public.invest_prospects add column if not exists commentaire               text;
alter table public.invest_prospects add column if not exists donnees                   jsonb       not null default '{}'::jsonb;
alter table public.invest_prospects add column if not exists converted_client_id       uuid;
alter table public.invest_prospects add column if not exists converted_at              timestamptz;

create index if not exists idx_invest_prospects_statut                on public.invest_prospects using btree (statut);
create index if not exists idx_invest_prospects_responsable           on public.invest_prospects using btree (responsable);
create index if not exists idx_invest_prospects_date_prochaine_action on public.invest_prospects using btree (date_prochaine_action);
create index if not exists idx_invest_prospects_is_deleted            on public.invest_prospects using btree (is_deleted);
create index if not exists idx_invest_prospects_source                on public.invest_prospects using btree (source);
create index if not exists idx_invest_prospects_email                 on public.invest_prospects using btree (email);
create index if not exists idx_invest_prospects_date_relance          on public.invest_prospects using btree (date_relance);

-- Trigger existant en production, non recréé (corps non relevé) :
--   trg_invest_prospects_updated_at

-- ---------------------------------------------------------------------
-- invest_prospect_actions
-- ---------------------------------------------------------------------
create table if not exists public.invest_prospect_actions (
  id                    uuid        not null default gen_random_uuid(),
  prospect_id           uuid        not null,
  created_at            timestamptz not null default now(),
  created_by            text,
  date_action           timestamptz not null default now(),
  type_action           text        not null default 'note'::text,
  resume                text        not null default ''::text,
  resultat              text,
  prochaine_action      text,
  date_prochaine_action date,
  donnees               jsonb       not null default '{}'::jsonb,
  constraint invest_prospect_actions_pkey primary key (id),
  constraint invest_prospect_actions_prospect_id_fkey foreign key (prospect_id) references public.invest_prospects(id) on delete cascade
);

alter table public.invest_prospect_actions add column if not exists prospect_id           uuid;
alter table public.invest_prospect_actions add column if not exists created_at            timestamptz not null default now();
alter table public.invest_prospect_actions add column if not exists created_by            text;
alter table public.invest_prospect_actions add column if not exists date_action           timestamptz not null default now();
alter table public.invest_prospect_actions add column if not exists type_action           text        not null default 'note'::text;
alter table public.invest_prospect_actions add column if not exists resume                text        not null default ''::text;
alter table public.invest_prospect_actions add column if not exists resultat              text;
alter table public.invest_prospect_actions add column if not exists prochaine_action      text;
alter table public.invest_prospect_actions add column if not exists date_prochaine_action date;
alter table public.invest_prospect_actions add column if not exists donnees               jsonb       not null default '{}'::jsonb;

create index if not exists idx_invest_prospect_actions_prospect_id on public.invest_prospect_actions using btree (prospect_id);
create index if not exists idx_invest_prospect_actions_date_action on public.invest_prospect_actions using btree (date_action desc);
