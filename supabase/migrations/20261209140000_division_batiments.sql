-- ============================================================================
-- Division de bâtiments (page « Plan v2 ») — tâche 3 : tables des études.
-- Projet : docs/projets/division-batiments.md. Reprise du modèle de Profero
-- Plan (services/api/app/persistence/models.py, migrations Alembic 0001-0009),
-- préfixe division_, noms de colonnes en français.
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   20 tables, leurs index, 6 fonctions SANS « security definer » (3 de
--   déclencheur, 3 d'enregistrement groupé en une transaction), leurs
--   déclencheurs, leurs droits et leurs policies :
--     division_etudes                  étude rattachée à un chantier existant
--     division_batiments               bâtiment(s) de l'étude
--     division_niveaux                 niveaux (altitude Z, plancher, HSP)
--     division_fichiers_sources        DXF déposés — IMMUABLES
--     division_imports                 tentatives d'import — ajout seul
--     division_versions_plan           instantanés du plan — ajout seul
--     division_validations_niveau      validations géométrie / technique — ajout seul
--     division_reglages_gammes         réglages des 3 gammes, versionnés — ajout seul
--     division_reglages_regles_pro     réglages PRO-001..010, versionnés — ajout seul
--     division_fiches_releve           relevé technique A–F, versionné — ajout seul
--     division_generations             lancements du générateur — ajout seul
--     division_scenarios               scénarios de découpe — ajout seul
--     division_lots                    logements proposés d'un scénario — ajout seul
--     division_selections_scenario     sélections de scénario — ajout seul
--     division_variantes               copies de travail (mode B, usages)
--     division_revisions               révisions d'une variante — ajout seul
--     division_assistant_conversations conversations de l'assistant IA
--     division_assistant_actions       actions proposées (à confirmer)
--     division_assistant_appels        journal des appels IA et de leur coût — ajout seul
--     division_assistant_limites       plafonds propres à une étude
--
-- ÉCARTS ASSUMÉS AVEC L'ORIGINAL
--   - Objets géométriques et contraintes : Profero Plan recopiait TOUS les
--     objets et contraintes dans deux tables à chaque version, et relisait
--     toujours l'ensemble d'une version d'un bloc (editing.load_state). Ici
--     l'état complet est dans division_versions_plan.etat (jsonb) : une version
--     s'écrit en UNE insertion, donc jamais à moitié, et reste immuable.
--   - Usages : comme dans l'original, une affectation d'usages est une variante
--     (origine USAGES) dont la révision porte l'opération apply_uses ; pas de
--     table à part.
--   - Consommation quotidienne de l'assistant (assistant_usage) : pas de
--     compteur séparé ; les totaux du jour se lisent dans le journal
--     division_assistant_appels (un seul chiffre, une seule source).
--   - project_id composite de l'original -> etude_id composite : chaque clé
--     étrangère vers un parent est (etude_id, parent_id), la base refuse un
--     enfant rattaché au parent d'une autre étude.
--
-- RATTACHEMENT AU CHANTIER : division_etudes.chantier_id text references
--   public.chantiers(id) on update cascade on delete restrict (convention de
--   plans_v2 et de la refonte Opérations). Un chantier qui a des études ne
--   peut pas être supprimé ; aucune clé du fichier n'est en « on delete
--   cascade » : supprimer un parent ne détruit jamais une étude ni son
--   historique (toutes en restrict).
--
-- AUTEUR : cree_par uuid default auth.uid(), sans clé étrangère (une clé
--   « on delete set null » réécrirait des lignes en ajout seul).
--
-- STOCKAGE DU DXF : bucket privé EXISTANT chantier-documents (documents du
--   chantier, URL signées, déjà couvert par profero_collaborateurs_seulement,
--   aucune policy UPDATE : un fichier déposé n'est jamais écrasé). Le chemin
--   et l'empreinte sha256 sont dans division_fichiers_sources. Aucun bucket
--   ni policy de stockage créé ou modifié.
--
-- AJOUT SEUL : déclencheur division_ajout_seul() (refuse UPDATE et DELETE),
--   modèle invest_opportunite_registre_ajout_seul ; en plus, sur ces tables,
--   authenticated ne reçoit que SELECT et INSERT.
--
-- DROITS : sur chaque table, RLS + policy RESTRICTIVE
--   profero_collaborateurs_seulement (copie exacte du modèle) + policy
--   permissive bureau_all (tout le bureau, pas les ouvriers : la page est
--   prévue pour admin et conducteurs). Rien pour anon.
--
-- CE QU'IL NE MODIFIE PAS : aucune table, colonne, policy, fonction, bucket
--   ni donnée existante. Purement additif.
--
-- Retour arrière : sql/202612_division_batiments_rollback.sql
-- Vérification  : node scripts/verif-division-tables.mjs (sur GitHub)
-- ============================================================================

-- ── Fonctions de déclencheur (aucune « security definer ») ──────────────────
create or replace function public.division_ajout_seul()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Division de bâtiments : % est en ajout seul, une ligne enregistrée ne se modifie ni ne se supprime.', tg_table_name
    using errcode = '42501';
  return null;
end;
$$;

-- Une action proposée par l'assistant est figée : seule sa décision
-- (statut, résultat, date) s'écrit ensuite. Jamais supprimée.
create or replace function public.division_assistant_action_figee()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Division de bâtiments : une action de l''assistant ne se supprime pas.' using errcode = '42501';
  end if;
  if new.id is distinct from old.id or new.etude_id is distinct from old.etude_id
     or new.conversation_id is distinct from old.conversation_id or new.type is distinct from old.type
     or new.contenu is distinct from old.contenu or new.apercu is distinct from old.apercu
     or new.base is distinct from old.base or new.created_at is distinct from old.created_at
     or new.cree_par is distinct from old.cree_par then
    raise exception 'Division de bâtiments : une action proposée est figée, seule sa décision s''enregistre.' using errcode = '42501';
  end if;
  if old.statut <> 'PENDING' then
    raise exception 'Division de bâtiments : cette action est déjà décidée (%).', old.statut using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.division_maj_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── Études, bâtiments, niveaux (modifiables) ────────────────────────────────
create table if not exists public.division_etudes (
  id               uuid        primary key default gen_random_uuid(),
  chantier_id      text        not null references public.chantiers(id) on update cascade on delete restrict,
  nom              text        not null,
  juridiction      text        not null default 'FR',
  adresse          text,
  notes            text,
  version_regles   text,
  archivee_le      timestamptz,
  cree_par         uuid        default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint division_etudes_nom_non_vide check (btrim(nom) <> '')
);
create index if not exists division_etudes_chantier_idx on public.division_etudes (chantier_id, created_at desc);
comment on table public.division_etudes is
  'Division de bâtiments : une étude de préfaisabilité, rattachée à un chantier existant (Profero Plan : projects).';

create table if not exists public.division_batiments (
  id          uuid        primary key default gen_random_uuid(),
  etude_id    uuid        not null references public.division_etudes(id) on delete restrict,
  libelle     text        not null,
  usage       text,
  notes       text,
  cree_par    uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  constraint division_batiments_etude_id_unique unique (etude_id, id),
  constraint division_batiments_libelle_non_vide check (btrim(libelle) <> '')
);

create table if not exists public.division_niveaux (
  id                    uuid        primary key default gen_random_uuid(),
  etude_id              uuid        not null,
  batiment_id           uuid        not null,
  libelle               text        not null,
  altitude_m            double precision,          -- altitude Z du niveau fini ; vide = inconnue
  epaisseur_plancher_m  double precision,
  hsp_m                 double precision,          -- hauteur sous plafond par défaut ; vide = inconnue
  ordre                 integer     not null default 0,
  cree_par              uuid        default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint division_niveaux_batiment_fk foreign key (etude_id, batiment_id)
    references public.division_batiments (etude_id, id) on delete restrict,
  constraint division_niveaux_etude_id_unique unique (etude_id, id),
  constraint division_niveaux_libelle_non_vide check (btrim(libelle) <> ''),
  constraint division_niveaux_hsp_positive check (hsp_m is null or hsp_m > 0),
  constraint division_niveaux_plancher_positif check (epaisseur_plancher_m is null or epaisseur_plancher_m >= 0)
);
create index if not exists division_niveaux_batiment_idx on public.division_niveaux (batiment_id, ordre);
comment on column public.division_niveaux.hsp_m is 'Hauteur sous plafond par défaut, en mètres. Vide = inconnue (jamais 0).';

-- ── Fichiers sources (immuables) et imports ─────────────────────────────────
create table if not exists public.division_fichiers_sources (
  id              uuid        primary key default gen_random_uuid(),
  etude_id        uuid        not null,
  niveau_id       uuid        not null,
  type            text        not null default 'DXF' check (type in ('DXF')),
  nom_origine     text        not null,
  sha256          text        not null check (sha256 ~ '^[0-9a-f]{64}$'),
  taille_octets   bigint      not null check (taille_octets >= 0),
  bucket          text        not null default 'chantier-documents',
  chemin          text        not null,
  cree_par        uuid        default auth.uid(),
  created_at      timestamptz not null default now(),
  constraint division_fichiers_sources_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict,
  constraint division_fichiers_sources_etude_id_unique unique (etude_id, id),
  constraint division_fichiers_sources_niveau_sha unique (niveau_id, sha256)   -- idempotence de l'import
);
comment on table public.division_fichiers_sources is
  'Fichiers sources IMMUABLES (DXF) : octets dans le bucket chantier-documents, empreinte sha256. Ni modification ni suppression.';

create table if not exists public.division_imports (
  id                uuid        primary key default gen_random_uuid(),
  etude_id          uuid        not null,
  fichier_source_id uuid        not null,
  cle_options       text        not null,          -- empreinte des options (unités, correspondance des calques)
  statut            text        not null check (statut in ('SUCCEEDED', 'FAILED')),
  unites_origine    text,
  facteur_echelle   double precision,
  transformation    jsonb,
  statut_lecture    text,
  erreur            jsonb,
  rapport           jsonb,
  cree_par          uuid        default auth.uid(),
  created_at        timestamptz not null default now(),
  constraint division_imports_fichier_fk foreign key (etude_id, fichier_source_id)
    references public.division_fichiers_sources (etude_id, id) on delete restrict,
  constraint division_imports_etude_id_unique unique (etude_id, id),
  constraint division_imports_fichier_options unique (fichier_source_id, cle_options),
  constraint division_imports_echec_explique check (statut <> 'FAILED' or erreur is not null)
);

-- ── Versions du plan (instantanés immuables) ────────────────────────────────
create table if not exists public.division_versions_plan (
  id                  uuid        primary key default gen_random_uuid(),
  etude_id            uuid        not null,
  niveau_id           uuid        not null,
  version             integer     not null check (version >= 1),
  version_parent      integer,
  origine             text        not null check (origine in ('IMPORT', 'USER_EDIT', 'UNDO', 'REDO', 'CHECKPOINT')),
  import_id           uuid,
  resume_changements  jsonb,
  version_etat        integer,                      -- état canonique reproduit (annuler / rétablir en ajout seul)
  etat_parent         integer,                      -- état précédent (annuler)
  pile_retablir       jsonb       not null default '[]'::jsonb check (jsonb_typeof(pile_retablir) = 'array'),
  libelle             text,                         -- nom du jalon (CHECKPOINT)
  operations          jsonb,
  etat                jsonb       not null check (jsonb_typeof(etat) = 'object'),  -- objets + contraintes, en mètres
  cree_par            uuid        default auth.uid(),
  created_at          timestamptz not null default now(),
  constraint division_versions_plan_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict,
  constraint division_versions_plan_import_fk foreign key (etude_id, import_id)
    references public.division_imports (etude_id, id) on delete restrict,
  constraint division_versions_plan_etude_id_unique unique (etude_id, id),
  -- Verrou optimiste : deux éditions concurrentes ne peuvent pas créer la même version.
  constraint division_versions_plan_niveau_version unique (niveau_id, version),
  constraint division_versions_plan_import_present check (origine <> 'IMPORT' or import_id is not null),
  constraint division_versions_plan_parent check (version_parent is null or version_parent < version)
);
comment on column public.division_versions_plan.etat is
  'État canonique complet du plan à cette version (objets géométriques et contraintes, mètres). Immuable.';

create table if not exists public.division_validations_niveau (
  id             uuid        primary key default gen_random_uuid(),
  etude_id       uuid        not null,
  niveau_id      uuid        not null,
  type           text        not null check (type in ('GEOMETRY', 'TECHNICAL')),
  version_plan   integer     not null,
  version_etat   integer     not null,
  statut         text        not null check (statut in ('VALIDATED', 'VALIDATED_WITH_RESERVES', 'REFUSED')),
  bloquants      jsonb       not null default '[]'::jsonb,
  reserves       jsonb       not null default '[]'::jsonb,
  details        jsonb       not null default '{}'::jsonb,
  note           text,
  cree_par       uuid        default auth.uid(),
  created_at     timestamptz not null default now(),
  constraint division_validations_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict
);

-- ── Réglages versionnés ─────────────────────────────────────────────────────
create table if not exists public.division_reglages_gammes (
  id          uuid        primary key default gen_random_uuid(),
  etude_id    uuid        not null references public.division_etudes(id) on delete restrict,
  version     integer     not null check (version >= 1),
  config      jsonb       not null check (jsonb_typeof(config) = 'object'),
  cree_par    uuid        default auth.uid(),
  created_at  timestamptz not null default now(),
  constraint division_reglages_gammes_version unique (etude_id, version)
);

create table if not exists public.division_reglages_regles_pro (
  id              uuid        primary key default gen_random_uuid(),
  etude_id        uuid        not null references public.division_etudes(id) on delete restrict,
  version         integer     not null check (version >= 1),
  version_regles  text        not null,
  reglages        jsonb       not null check (jsonb_typeof(reglages) = 'object'),
  cree_par        uuid        default auth.uid(),
  created_at      timestamptz not null default now(),
  constraint division_reglages_regles_pro_version unique (etude_id, version)
);

-- ── Relevé technique (fiches A–F, équipements, rattachement des niveaux) ────
create table if not exists public.division_fiches_releve (
  id              uuid        primary key default gen_random_uuid(),
  etude_id        uuid        not null,
  portee          text        not null check (portee in ('BUILDING', 'LEVEL')),
  batiment_id     uuid,
  niveau_id       uuid,
  version         integer     not null check (version >= 1),
  version_parent  integer,
  pile_retablir   jsonb       not null default '[]'::jsonb check (jsonb_typeof(pile_retablir) = 'array'),
  origine         text        not null check (origine in ('SAVE', 'UNDO', 'REDO')),
  donnees         jsonb       not null default '{}'::jsonb check (jsonb_typeof(donnees) = 'object'),  -- rubriques A–F, équipements
  rattachement    jsonb,                            -- niveau : rattachement spatial (référence, dx, dy, rotation, confirmé)
  cree_par        uuid        default auth.uid(),
  created_at      timestamptz not null default now(),
  constraint division_fiches_releve_batiment_fk foreign key (etude_id, batiment_id)
    references public.division_batiments (etude_id, id) on delete restrict,
  constraint division_fiches_releve_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict,
  constraint division_fiches_releve_cible check (
    (portee = 'BUILDING' and batiment_id is not null and niveau_id is null)
    or (portee = 'LEVEL' and niveau_id is not null and batiment_id is null)),
  constraint division_fiches_releve_rattachement_niveau check (rattachement is null or portee = 'LEVEL')
);
create unique index if not exists division_fiches_releve_version_unique
  on public.division_fiches_releve (etude_id, portee, coalesce(batiment_id, niveau_id), version);

-- ── Générations, scénarios, lots, sélections (mode A) ───────────────────────
create table if not exists public.division_generations (
  id                  uuid        primary key default gen_random_uuid(),
  etude_id            uuid        not null,
  niveau_id           uuid        not null,
  version_plan        integer     not null,
  version_etat        integer     not null,
  version_generateur  text        not null,
  parametres          jsonb       not null,
  statut              text        not null check (statut in ('COMPLETED', 'NO_SOLUTION', 'REFUSED')),
  exhaustive          boolean     not null,      -- faux = recherche coupée (limite de temps) : à afficher
  preparation         jsonb       not null,
  diagnostics         jsonb       not null,
  duree_ms            integer     not null check (duree_ms >= 0),
  cree_par            uuid        default auth.uid(),
  created_at          timestamptz not null default now(),
  constraint division_generations_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict,
  constraint division_generations_etude_id_unique unique (etude_id, id)
);
create index if not exists division_generations_niveau_idx on public.division_generations (niveau_id, created_at desc);

create table if not exists public.division_scenarios (
  id              uuid        primary key default gen_random_uuid(),
  etude_id        uuid        not null,
  generation_id   uuid        not null,
  niveau_id       uuid        not null,
  rang            integer     not null,
  libelle         text        not null,
  empreinte       text        not null,
  statut          text        not null,
  provisoire      boolean     not null,
  nb_logements    integer     not null,
  surfaces        jsonb       not null,
  score           jsonb       not null,
  circulations    jsonb       not null default '[]'::jsonb,
  non_affectes    jsonb       not null default '[]'::jsonb,
  modifications   jsonb       not null default '[]'::jsonb,
  problemes       jsonb       not null default '[]'::jsonb,
  bloquants       jsonb       not null default '[]'::jsonb,
  reserves        jsonb       not null default '[]'::jsonb,
  cree_par        uuid        default auth.uid(),
  created_at      timestamptz not null default now(),
  constraint division_scenarios_generation_fk foreign key (etude_id, generation_id)
    references public.division_generations (etude_id, id) on delete restrict,
  constraint division_scenarios_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict,
  constraint division_scenarios_etude_id_unique unique (etude_id, id),
  constraint division_scenarios_empreinte unique (generation_id, empreinte)
);
create index if not exists division_scenarios_generation_idx on public.division_scenarios (generation_id, rang);

create table if not exists public.division_lots (
  id                 uuid        primary key default gen_random_uuid(),
  etude_id           uuid        not null,
  scenario_id        uuid        not null,
  stable_id          text        not null,
  libelle            text        not null,
  typologie          text        not null,
  geometrie          jsonb       not null,
  surface_m2         double precision not null,
  pieces             jsonb       not null default '[]'::jsonb,
  acces              jsonb       not null default '{}'::jsonb,
  refs_contraintes   jsonb       not null default '[]'::jsonb,
  modifications      jsonb       not null default '[]'::jsonb,
  problemes          jsonb       not null default '[]'::jsonb,
  etat_validation    text        not null,
  cree_par           uuid        default auth.uid(),
  created_at         timestamptz not null default now(),
  constraint division_lots_scenario_fk foreign key (etude_id, scenario_id)
    references public.division_scenarios (etude_id, id) on delete restrict
);
create index if not exists division_lots_scenario_idx on public.division_lots (scenario_id);

create table if not exists public.division_selections_scenario (
  id           uuid        primary key default gen_random_uuid(),
  etude_id     uuid        not null,
  niveau_id    uuid        not null,
  scenario_id  uuid        not null,
  note         text,
  cree_par     uuid        default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint division_selections_scenario_fk foreign key (etude_id, scenario_id)
    references public.division_scenarios (etude_id, id) on delete restrict,
  constraint division_selections_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict
);
create index if not exists division_selections_niveau_idx on public.division_selections_scenario (niveau_id, created_at desc);

-- ── Variantes (mode B, usages) et révisions ─────────────────────────────────
-- La variante porte le pointeur de révision courante et la pile « rétablir »
-- (modifiable, verrou optimiste par `version`) ; ses révisions sont en ajout seul.
create table if not exists public.division_variantes (
  id                    uuid        primary key default gen_random_uuid(),
  etude_id              uuid        not null,
  niveau_id             uuid        not null,
  scenario_source_id    uuid,
  version_plan          integer     not null,
  version_etat          integer     not null,
  libelle               text        not null,
  origine               text        not null check (origine in ('MANUAL', 'GENERATED', 'USAGES')),
  lot_generation_id     uuid,                       -- batch_id : variantes produites ensemble
  rang                  integer,
  parametres            jsonb       not null,
  gabarit               jsonb,
  version               integer     not null default 1,
  revision_courante     integer     not null default 1,
  pile_retablir         jsonb       not null default '[]'::jsonb check (jsonb_typeof(pile_retablir) = 'array'),
  revision_enregistree  integer,
  cree_par              uuid        default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint division_variantes_niveau_fk foreign key (etude_id, niveau_id)
    references public.division_niveaux (etude_id, id) on delete restrict,
  constraint division_variantes_scenario_fk foreign key (etude_id, scenario_source_id)
    references public.division_scenarios (etude_id, id) on delete restrict,
  constraint division_variantes_etude_id_unique unique (etude_id, id)
);
create index if not exists division_variantes_niveau_idx on public.division_variantes (niveau_id, created_at desc);

create table if not exists public.division_revisions (
  id               uuid        primary key default gen_random_uuid(),
  etude_id         uuid        not null,
  variante_id      uuid        not null,
  revision         integer     not null check (revision >= 1),
  revision_parent  integer,
  operation        jsonb,
  etat             jsonb       not null,
  evaluation       jsonb       not null,
  problemes        jsonb       not null default '[]'::jsonb,
  base             jsonb,        -- base de calcul (version du plan, hauteurs, versions des fiches et réglages)
  cree_par         uuid        default auth.uid(),
  created_at       timestamptz not null default now(),
  constraint division_revisions_variante_fk foreign key (etude_id, variante_id)
    references public.division_variantes (etude_id, id) on delete restrict,
  constraint division_revisions_numero unique (variante_id, revision)
);

-- ── Assistant IA ────────────────────────────────────────────────────────────
create table if not exists public.division_assistant_conversations (
  id           uuid        primary key default gen_random_uuid(),
  etude_id     uuid        not null references public.division_etudes(id) on delete restrict,
  fournisseur  text        not null,
  modele       text        not null,
  messages     jsonb       not null default '[]'::jsonb,
  transcription jsonb      not null default '[]'::jsonb,
  cree_par     uuid        default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint division_assistant_conversations_etude_id_unique unique (etude_id, id)
);
create index if not exists division_assistant_conversations_etude_idx
  on public.division_assistant_conversations (etude_id, updated_at desc);

create table if not exists public.division_assistant_actions (
  id               uuid        primary key default gen_random_uuid(),
  etude_id         uuid        not null,
  conversation_id  uuid        not null,
  type             text        not null,
  contenu          jsonb       not null,
  apercu           jsonb       not null,
  base             jsonb       not null default '{}'::jsonb,   -- versions de référence (conflit -> refus)
  statut           text        not null default 'PENDING'
                   check (statut in ('PENDING', 'CONFIRMED', 'REJECTED', 'FAILED', 'STALE')),
  resultat         jsonb,
  decide_le        timestamptz,
  decide_par       uuid,
  cree_par         uuid        default auth.uid(),
  created_at       timestamptz not null default now(),
  constraint division_assistant_actions_conversation_fk foreign key (etude_id, conversation_id)
    references public.division_assistant_conversations (etude_id, id) on delete restrict,
  constraint division_assistant_actions_decision check ((statut = 'PENDING') = (decide_le is null))
);
create index if not exists division_assistant_actions_conversation_idx
  on public.division_assistant_actions (conversation_id, created_at);

create table if not exists public.division_assistant_appels (
  id                uuid        primary key default gen_random_uuid(),
  etude_id          uuid        not null,
  conversation_id   uuid        not null,
  fournisseur       text        not null,
  modele            text        not null,
  version_systeme   text        not null,
  jetons_entree     integer,
  jetons_sortie     integer,
  cout_estime       numeric,                        -- vide = tarif ou consommation inconnus (jamais 0 inventé)
  devise            text,
  nb_outils         integer     not null default 0,
  duree_ms          integer     not null default 0,
  statut            text        not null,           -- ok | code d'erreur
  cree_par          uuid        default auth.uid(),
  created_at        timestamptz not null default now(),
  constraint division_assistant_appels_conversation_fk foreign key (etude_id, conversation_id)
    references public.division_assistant_conversations (etude_id, id) on delete restrict
);
create index if not exists division_assistant_appels_etude_jour_idx
  on public.division_assistant_appels (etude_id, created_at desc);

create table if not exists public.division_assistant_limites (
  etude_id          uuid        primary key references public.division_etudes(id) on delete restrict,
  appels_par_jour   integer     check (appels_par_jour is null or appels_par_jour >= 0),
  jetons_par_jour   integer     check (jetons_par_jour is null or jetons_par_jour >= 0),
  cout_par_jour     numeric     check (cout_par_jour is null or cout_par_jour >= 0),
  modifie_par       uuid        default auth.uid(),
  updated_at        timestamptz not null default now()
);

-- ── Déclencheurs ────────────────────────────────────────────────────────────
do $do$
declare
  t text;
  ajout_seul constant text[] := array[
    'division_fichiers_sources', 'division_imports', 'division_versions_plan', 'division_validations_niveau',
    'division_reglages_gammes', 'division_reglages_regles_pro', 'division_fiches_releve',
    'division_generations', 'division_scenarios', 'division_lots', 'division_selections_scenario',
    'division_revisions', 'division_assistant_appels'];
  dates constant text[] := array[
    'division_etudes', 'division_niveaux', 'division_variantes', 'division_assistant_conversations',
    'division_assistant_limites'];
begin
  foreach t in array ajout_seul loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.division_ajout_seul()',
                   t || '_ajout_seul', t);
  end loop;
  foreach t in array dates loop
    execute format('create trigger %I before update on public.%I for each row execute function public.division_maj_date()',
                   t || '_maj_date', t);
  end loop;
end;
$do$;

create trigger division_assistant_actions_figee before update or delete on public.division_assistant_actions
  for each row execute function public.division_assistant_action_figee();

-- ── Enregistrements en plusieurs tables, en une seule transaction ───────────
-- Fonctions SANS « security definer » (security invoker) : elles s'exécutent
-- avec les droits de l'appelant, RLS et policies comprises.

-- Une génération, ses scénarios et leurs lots : tout ou rien.
create or replace function public.division_enregistrer_generation(p_generation jsonb, p_scenarios jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  g_id uuid;
  s jsonb;
  s_id uuid;
  l jsonb;
begin
  insert into public.division_generations (etude_id, niveau_id, version_plan, version_etat, version_generateur,
    parametres, statut, exhaustive, preparation, diagnostics, duree_ms)
  values ((p_generation->>'etude_id')::uuid, (p_generation->>'niveau_id')::uuid, (p_generation->>'version_plan')::int,
    (p_generation->>'version_etat')::int, p_generation->>'version_generateur', p_generation->'parametres',
    p_generation->>'statut', (p_generation->>'exhaustive')::boolean, p_generation->'preparation',
    p_generation->'diagnostics', (p_generation->>'duree_ms')::int)
  returning id into g_id;
  for s in select * from jsonb_array_elements(coalesce(p_scenarios, '[]'::jsonb)) loop
    insert into public.division_scenarios (etude_id, generation_id, niveau_id, rang, libelle, empreinte, statut,
      provisoire, nb_logements, surfaces, score, circulations, non_affectes, modifications, problemes, bloquants, reserves)
    values ((p_generation->>'etude_id')::uuid, g_id, (p_generation->>'niveau_id')::uuid, (s->>'rang')::int,
      s->>'libelle', s->>'empreinte', s->>'statut', (s->>'provisoire')::boolean, (s->>'nb_logements')::int,
      s->'surfaces', s->'score', coalesce(s->'circulations', '[]'), coalesce(s->'non_affectes', '[]'),
      coalesce(s->'modifications', '[]'), coalesce(s->'problemes', '[]'), coalesce(s->'bloquants', '[]'),
      coalesce(s->'reserves', '[]'))
    returning id into s_id;
    for l in select * from jsonb_array_elements(coalesce(s->'lots', '[]'::jsonb)) loop
      insert into public.division_lots (etude_id, scenario_id, stable_id, libelle, typologie, geometrie, surface_m2,
        pieces, acces, refs_contraintes, modifications, problemes, etat_validation)
      values ((p_generation->>'etude_id')::uuid, s_id, l->>'stable_id', l->>'libelle', l->>'typologie', l->'geometrie',
        (l->>'surface_m2')::double precision, coalesce(l->'pieces', '[]'), coalesce(l->'acces', '{}'),
        coalesce(l->'refs_contraintes', '[]'), coalesce(l->'modifications', '[]'), coalesce(l->'problemes', '[]'),
        l->>'etat_validation');
    end loop;
  end loop;
  return g_id;
end;
$$;

-- Une variante et sa première révision : tout ou rien.
create or replace function public.division_creer_variante(p_variante jsonb, p_revision jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.division_variantes (etude_id, niveau_id, scenario_source_id, version_plan, version_etat, libelle,
    origine, lot_generation_id, rang, parametres, gabarit)
  values ((p_variante->>'etude_id')::uuid, (p_variante->>'niveau_id')::uuid, (p_variante->>'scenario_source_id')::uuid,
    (p_variante->>'version_plan')::int, (p_variante->>'version_etat')::int, p_variante->>'libelle',
    p_variante->>'origine', (p_variante->>'lot_generation_id')::uuid, (p_variante->>'rang')::int,
    p_variante->'parametres', p_variante->'gabarit')
  returning id into v_id;
  insert into public.division_revisions (etude_id, variante_id, revision, revision_parent, operation, etat, evaluation,
    problemes, base)
  values ((p_variante->>'etude_id')::uuid, v_id, 1, null, p_revision->'operation', p_revision->'etat',
    p_revision->'evaluation', coalesce(p_revision->'problemes', '[]'), p_revision->'base');
  return v_id;
end;
$$;

-- Nouvelle révision d'une variante (verrou optimiste) : la révision s'ajoute,
-- le pointeur avance, la pile « rétablir » se vide. Tout ou rien.
create or replace function public.division_ajouter_revision(p_variante_id uuid, p_version_attendue integer, p_revision jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  v public.division_variantes%rowtype;
  n integer;
begin
  select * into v from public.division_variantes where id = p_variante_id for update;
  if not found then
    raise exception 'Variante introuvable.' using errcode = 'P0002';
  end if;
  if v.version <> p_version_attendue then
    raise exception 'VERSION_CONFLICT: la variante a changé (version %, action basée sur %). Rechargez : rien n''a été écrasé.',
      v.version, p_version_attendue using errcode = '40001';
  end if;
  select coalesce(max(revision), 0) + 1 into n from public.division_revisions where variante_id = p_variante_id;
  insert into public.division_revisions (etude_id, variante_id, revision, revision_parent, operation, etat, evaluation,
    problemes, base)
  values (v.etude_id, v.id, n, v.revision_courante, p_revision->'operation', p_revision->'etat', p_revision->'evaluation',
    coalesce(p_revision->'problemes', '[]'), p_revision->'base');
  update public.division_variantes
     set revision_courante = n, pile_retablir = '[]'::jsonb, version = v.version + 1
   where id = p_variante_id;
  return n;
end;
$$;

revoke all on function public.division_ajout_seul() from public, anon;
revoke all on function public.division_assistant_action_figee() from public, anon;
revoke all on function public.division_maj_date() from public, anon;
revoke all on function public.division_enregistrer_generation(jsonb, jsonb) from public, anon;
revoke all on function public.division_creer_variante(jsonb, jsonb) from public, anon;
revoke all on function public.division_ajouter_revision(uuid, integer, jsonb) from public, anon;
grant execute on function public.division_enregistrer_generation(jsonb, jsonb) to authenticated, service_role;
grant execute on function public.division_creer_variante(jsonb, jsonb) to authenticated, service_role;
grant execute on function public.division_ajouter_revision(uuid, integer, jsonb) to authenticated, service_role;

-- ── Droits : RLS, réservé aux collaborateurs, bureau seulement ──────────────
do $do$
declare
  t text;
  toutes constant text[] := array[
    'division_etudes', 'division_batiments', 'division_niveaux', 'division_fichiers_sources', 'division_imports',
    'division_versions_plan', 'division_validations_niveau', 'division_reglages_gammes',
    'division_reglages_regles_pro', 'division_fiches_releve', 'division_generations', 'division_scenarios',
    'division_lots', 'division_selections_scenario', 'division_variantes', 'division_revisions',
    'division_assistant_conversations', 'division_assistant_actions', 'division_assistant_appels',
    'division_assistant_limites'];
  ajout_seul constant text[] := array[
    'division_fichiers_sources', 'division_imports', 'division_versions_plan', 'division_validations_niveau',
    'division_reglages_gammes', 'division_reglages_regles_pro', 'division_fiches_releve',
    'division_generations', 'division_scenarios', 'division_lots', 'division_selections_scenario',
    'division_revisions', 'division_assistant_appels'];
begin
  foreach t in array toutes loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated '
                   'using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
    execute format('create policy bureau_all on public.%I for all to authenticated '
                   'using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()))', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    if t = any (ajout_seul) then
      execute format('grant select, insert on table public.%I to authenticated', t);
    else
      execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    end if;
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end;
$do$;
