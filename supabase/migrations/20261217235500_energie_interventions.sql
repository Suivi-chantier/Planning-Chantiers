-- ============================================================================
-- Pôle Énergie, tâche 1.3a — interventions rattachées au parc d'équipements
-- (docs/projets/pole-energie.md, étape 1 ; plan de lancement de François,
-- partie 2, « Interventions »).
--
-- ÉTAT : EN ATTENTE DE L'ACCORD DE FRANÇOIS (règle d'accès d'une table
-- nouvelle = arrêt obligatoire de CLAUDE.md). Rien n'est appliqué avant.
--
-- Ce que fait la migration (création seulement : aucune table, colonne,
-- fonction, règle d'accès ni droit EXISTANT n'est modifié ou supprimé) :
--   1. une table nouvelle, public.energie_interventions : une ligne par
--      intervention (mise en service, entretien, contrôle d'étanchéité,
--      dépannage, récupération), toujours rattachée à un équipement du parc ;
--   2. un déclencheur de verrou ORDINAIRE (plpgsql, search_path vide, PAS
--      SECURITY DEFINER), sur le modèle de mise_en_service_clim_verrou :
--        - une intervention se crée « saisie » (sauf la mise en service issue
--          d'une fiche signée, voir 3) ;
--        - seule une intervention « saisie » se modifie ;
--        - « saisie » → « validee » (validee_par, validee_le = heure de la
--          base) ou « rejetee » (motif obligatoire) : rien d'autre ne change
--          en même temps ;
--        - une intervention validée ou rejetée ne se modifie plus ;
--        - aucune suppression, TRUNCATE refusé ;
--   3. la mise en service devient la première intervention : un déclencheur
--      ORDINAIRE AFTER INSERT sur public.energie_equipements. Quand une unité
--      d'une fiche de mise en service SIGNÉE entre au parc (déclencheur de la
--      tâche 1.2, energie_parc_depuis_mise_en_service, NON modifié), une
--      intervention « mise_en_service » validée est créée pour elle, dans la
--      même transaction que la signature, avec le contenu figé de la fiche.
--      Choix d'un déclencheur NOUVEAU plutôt que de modifier celui de la
--      tâche 1.2 : rien n'est réécrit (la fonction en service et sa
--      vérification restent telles quelles), le retour arrière de chaque
--      tâche reste indépendant, et l'intervention naît de l'équipement
--      réellement créé (une unité déjà au parc n'en reçoit pas une seconde) ;
--   4. rattrapage : les équipements déjà issus d'une fiche signée (0 le
--      17/12/2026) reçoivent la même intervention (même correspondance que le
--      déclencheur, contrôlée à l'identique par la vérification).
--
-- Choix des colonnes :
--   - technicien_nom : le nom choisi dans la liste des ouvriers
--     (planning_config.ouvriers), exactement comme le champ « Technicien » de
--     la fiche de mise en service (technicien.nom) ; cette liste est celle des
--     prénoms de planning (utilisateurs.prenom_planning, lu par
--     mon_prenom_planning()), clé déjà utilisée par les règles « ouvrier » des
--     rapports et des besoins : la tâche 1.3b pourra s'y appuyer.
--     technicien_attestation : n° d'attestation d'aptitude, comme la fiche ;
--   - kg_charges / kg_recuperes : NULL = non renseigné, jamais 0 par défaut.
--     Pour la mise en service, kg_charges = le complément de charge ajouté
--     sur place (le fluide sorti des bouteilles de l'entreprise, base du
--     registre) ; la charge usine et la charge du circuit vont dans mesures ;
--   - resultat_etancheite : 'ok' ou 'fuite' (localisation obligatoire),
--     obligatoire pour un contrôle d'étanchéité ;
--   - mesures (jsonb), photos (jsonb, références texte seulement : aucun
--     stockage ici, celui de la tâche 2.1 sera réutilisé), numero_bsff
--     (texte, vide pour l'instant) ;
--   - equipement_id, chantier_id, mise_en_service_id : ON DELETE RESTRICT
--     (une trace réglementaire ne disparaît pas avec sa source).
--
-- Accès : même schéma que public.chantier_mises_en_service_clim et
-- public.energie_equipements (validé par François le 17/12/2026) :
--   - droits SQL : rien pour anon ; lecture, création, modification pour
--     authenticated ; ni suppression ni TRUNCATE ;
--   - RLS + policy RESTRICTIVE profero_collaborateurs_seulement (invariant) ;
--   - policy permissive « bureau » (tous les collaborateurs sauf les
--     ouvriers). Pas d'accès ouvrier : il viendra avec la tâche 1.3b.
-- Les deux déclencheurs s'exécutent avec les droits de l'utilisateur : la
-- règle « bureau » qui autorise à signer une fiche autorise aussi à écrire
-- l'intervention de mise en service.
--
-- Retour arrière : sql/202612_energie_interventions_rollback.sql
-- ============================================================================

-- 1. Table
create table public.energie_interventions (
  id                     uuid primary key default gen_random_uuid(),
  equipement_id          uuid not null references public.energie_equipements(id) on delete restrict,
  chantier_id            text references public.chantiers(id) on delete restrict,
  mise_en_service_id     uuid references public.chantier_mises_en_service_clim(id) on delete restrict,
  type                   text not null check (type in ('mise_en_service', 'entretien', 'controle_etancheite', 'depannage', 'recuperation')),
  date_intervention      date not null,
  technicien_nom         text,
  technicien_attestation text,
  fluide                 text,
  kg_charges             numeric check (kg_charges >= 0),
  kg_recuperes           numeric check (kg_recuperes >= 0),
  resultat_etancheite    text check (resultat_etancheite in ('ok', 'fuite')),
  localisation_fuite     text,
  mesures                jsonb not null default '{}'::jsonb check (jsonb_typeof(mesures) = 'object'),
  observations           text,
  numero_bsff            text,
  photos                 jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array'),
  statut                 text not null default 'saisie' check (statut in ('saisie', 'validee', 'rejetee')),
  validee_par            text,
  validee_le             timestamptz,
  rejetee_par            text,
  rejetee_le             timestamptz,
  motif_rejet            text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             text,
  updated_by             text,
  constraint energie_interventions_fuite_localisee
    check (resultat_etancheite is distinct from 'fuite' or nullif(btrim(localisation_fuite), '') is not null),
  constraint energie_interventions_controle_avec_resultat
    check (type <> 'controle_etancheite' or resultat_etancheite is not null),
  constraint energie_interventions_validee_complete
    check (statut <> 'validee' or (nullif(btrim(validee_par), '') is not null and validee_le is not null)),
  constraint energie_interventions_rejetee_motivee
    check (statut <> 'rejetee' or (nullif(btrim(motif_rejet), '') is not null and rejetee_le is not null)),
  constraint energie_interventions_fiche_mise_en_service
    check (mise_en_service_id is null or type = 'mise_en_service')
);

comment on table public.energie_interventions is
  'Pôle Énergie : interventions sur le parc (mise en service, entretien, contrôle d''étanchéité, dépannage, récupération). Saisie → validée ou rejetée par le bureau ; validée = non modifiable ; aucune suppression. Calculs : src/Energie/interventions.mjs.';

create index energie_interventions_equipement_idx on public.energie_interventions (equipement_id, date_intervention desc);
create index energie_interventions_chantier_idx on public.energie_interventions (chantier_id);
create index energie_interventions_a_valider_idx on public.energie_interventions (created_at) where statut = 'saisie';
create unique index energie_interventions_mise_en_service_uniq
  on public.energie_interventions (equipement_id, mise_en_service_id)
  where mise_en_service_id is not null;

create trigger energie_interventions_updated_at
  before update on public.energie_interventions
  for each row execute function public.set_updated_at();

-- 2. Verrou (fonction ordinaire, PAS SECURITY DEFINER)
create function public.energie_intervention_verrou()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_fiche_signee boolean;
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Les interventions ne peuvent pas être effacées en bloc';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Une intervention ne se supprime pas (rejeter avec un motif)';
  end if;
  if tg_op = 'INSERT' then
    if new.mise_en_service_id is not null then
      -- mise en service issue d'une fiche signée : née validée, pour une unité de cette fiche
      select f.statut = 'signee' into v_fiche_signee
        from public.chantier_mises_en_service_clim f
        join public.energie_equipements e on e.mise_en_service_id = f.id
       where f.id = new.mise_en_service_id and e.id = new.equipement_id;
      if v_fiche_signee is not true or new.statut <> 'validee' then
        raise exception 'Une intervention rattachée à une fiche de mise en service vient de la signature de cette fiche';
      end if;
      return new;
    end if;
    if new.statut <> 'saisie' or new.validee_par is not null or new.validee_le is not null
       or new.rejetee_par is not null or new.rejetee_le is not null or new.motif_rejet is not null then
      raise exception 'Une intervention se crée « saisie » ; elle est ensuite validée ou rejetée par le bureau';
    end if;
    return new;
  end if;
  -- UPDATE
  if old.statut = 'validee' then
    raise exception 'Intervention validée : elle ne peut plus être modifiée';
  end if;
  if old.statut = 'rejetee' then
    raise exception 'Intervention rejetée : elle ne peut plus être modifiée (saisir une nouvelle intervention)';
  end if;
  if new.statut = 'saisie' then
    if new.validee_par is not null or new.validee_le is not null or new.rejetee_par is not null
       or new.rejetee_le is not null or new.motif_rejet is not null or new.mise_en_service_id is distinct from old.mise_en_service_id then
      raise exception 'Une intervention saisie ne porte ni validation ni rejet';
    end if;
    return new;
  end if;
  -- décision du bureau : le contenu ne change pas en même temps
  if (to_jsonb(new) - array['statut','validee_par','validee_le','rejetee_par','rejetee_le','motif_rejet','updated_at','updated_by'])
     is distinct from (to_jsonb(old) - array['statut','validee_par','validee_le','rejetee_par','rejetee_le','motif_rejet','updated_at','updated_by']) then
    raise exception 'Validation refusée : l''intervention a changé entre-temps, rechargez-la';
  end if;
  if new.statut = 'validee' then
    if new.rejetee_par is not null or new.rejetee_le is not null or new.motif_rejet is not null then
      raise exception 'Une intervention validée ne porte pas de rejet';
    end if;
    new.validee_le := now();
  else
    if new.validee_par is not null or new.validee_le is not null then
      raise exception 'Une intervention rejetée ne porte pas de validation';
    end if;
    new.rejetee_le := now();
  end if;
  return new;
end $$;

comment on function public.energie_intervention_verrou() is
  'Pôle Énergie (tâche 1.3a) : une intervention se crée saisie, seule une intervention saisie se modifie, validée ou rejetée elle est figée ; aucune suppression. Fonction ordinaire.';

create trigger energie_interventions_verrou
  before insert or update or delete on public.energie_interventions
  for each row execute function public.energie_intervention_verrou();
create trigger energie_interventions_sans_truncate
  before truncate on public.energie_interventions
  for each statement execute function public.energie_intervention_verrou();

-- 3. La mise en service devient la première intervention (fonction ordinaire, PAS SECURITY DEFINER)
create function public.energie_intervention_depuis_parc()
returns trigger language plpgsql set search_path = '' as $$
declare
  f   record;
  c   jsonb;
  v_complement numeric;
  v_usine      numeric;
begin
  select id, statut, contenu_signe, signee_le, signee_par into f
    from public.chantier_mises_en_service_clim where id = new.mise_en_service_id;
  if f.id is null or f.statut <> 'signee' or f.contenu_signe is null or jsonb_typeof(f.contenu_signe) <> 'object' then
    return null;   -- unité rattachée à la main à une fiche encore en brouillon : rien
  end if;
  c := f.contenu_signe;
  if jsonb_typeof(c->'fluide'->'complement_kg') = 'number' then v_complement := (c->'fluide'->>'complement_kg')::numeric; end if;
  if jsonb_typeof(c->'fluide'->'charge_usine_kg') = 'number' then v_usine := (c->'fluide'->>'charge_usine_kg')::numeric; end if;

  insert into public.energie_interventions (
    equipement_id, chantier_id, mise_en_service_id, type, date_intervention,
    technicien_nom, technicien_attestation, fluide, kg_charges, kg_recuperes,
    resultat_etancheite, localisation_fuite, mesures, observations,
    statut, validee_par, validee_le, created_by, updated_by
  ) values (
    new.id, new.chantier_id, f.id, 'mise_en_service',
    coalesce(new.date_mise_en_service, (coalesce(f.signee_le, now()) at time zone 'Europe/Paris')::date),
    nullif(btrim(coalesce(c->'technicien'->>'nom', '')), ''),
    nullif(btrim(coalesce(c->'technicien'->>'attestation_aptitude', '')), ''),
    new.fluide,
    -- la charge va sur l'unité qui porte celle du circuit (une seule unité extérieure)
    case when new.charge_kg is not null and v_complement is not null and v_complement >= 0 then v_complement else null end,
    null, null, null,
    jsonb_strip_nulls(jsonb_build_object(
      'charge_circuit_kg', new.charge_kg,
      'charge_usine_kg', case when new.charge_kg is not null then v_usine else null end,
      'complement_kg', case when new.charge_kg is not null then v_complement else null end,
      'essai_etancheite_azote', c->'etancheite',
      'tirage_vide', c->'tirage_vide',
      'fonctionnement', c->'mesures'
    )),
    nullif(btrim(coalesce(c->'mesures'->>'observations', '')), ''),
    'validee', coalesce(nullif(btrim(coalesce(f.signee_par, '')), ''), 'Fiche de mise en service signée'),
    coalesce(f.signee_le, now()), f.signee_par, f.signee_par
  )
  on conflict (equipement_id, mise_en_service_id) where mise_en_service_id is not null do nothing;
  return null;
end $$;

comment on function public.energie_intervention_depuis_parc() is
  'Pôle Énergie (tâche 1.3a) : une unité d''une fiche de mise en service signée entre au parc → son intervention « mise en service » validée (contenu figé de la fiche). Fonction ordinaire : elle s''exécute avec les droits de l''utilisateur qui fait signer.';

create trigger energie_equipements_vers_interventions
  after insert on public.energie_equipements
  for each row
  when (new.mise_en_service_id is not null)
  execute function public.energie_intervention_depuis_parc();

-- 4. Rattrapage des équipements déjà issus d'une fiche signée (même correspondance que le déclencheur)
insert into public.energie_interventions (
  equipement_id, chantier_id, mise_en_service_id, type, date_intervention,
  technicien_nom, technicien_attestation, fluide, kg_charges, kg_recuperes,
  resultat_etancheite, localisation_fuite, mesures, observations,
  statut, validee_par, validee_le, created_by, updated_by
)
select
  e.id, e.chantier_id, f.id, 'mise_en_service',
  coalesce(e.date_mise_en_service, (coalesce(f.signee_le, now()) at time zone 'Europe/Paris')::date),
  nullif(btrim(coalesce(f.contenu_signe->'technicien'->>'nom', '')), ''),
  nullif(btrim(coalesce(f.contenu_signe->'technicien'->>'attestation_aptitude', '')), ''),
  e.fluide,
  case when e.charge_kg is not null and jsonb_typeof(f.contenu_signe->'fluide'->'complement_kg') = 'number'
            and (f.contenu_signe->'fluide'->>'complement_kg')::numeric >= 0
       then (f.contenu_signe->'fluide'->>'complement_kg')::numeric else null end,
  null, null, null,
  jsonb_strip_nulls(jsonb_build_object(
    'charge_circuit_kg', e.charge_kg,
    'charge_usine_kg', case when e.charge_kg is not null and jsonb_typeof(f.contenu_signe->'fluide'->'charge_usine_kg') = 'number'
                            then (f.contenu_signe->'fluide'->>'charge_usine_kg')::numeric else null end,
    'complement_kg', case when e.charge_kg is not null and jsonb_typeof(f.contenu_signe->'fluide'->'complement_kg') = 'number'
                          then (f.contenu_signe->'fluide'->>'complement_kg')::numeric else null end,
    'essai_etancheite_azote', f.contenu_signe->'etancheite',
    'tirage_vide', f.contenu_signe->'tirage_vide',
    'fonctionnement', f.contenu_signe->'mesures'
  )),
  nullif(btrim(coalesce(f.contenu_signe->'mesures'->>'observations', '')), ''),
  'validee', coalesce(nullif(btrim(coalesce(f.signee_par, '')), ''), 'Fiche de mise en service signée'),
  coalesce(f.signee_le, now()), f.signee_par, f.signee_par
from public.energie_equipements e
join public.chantier_mises_en_service_clim f on f.id = e.mise_en_service_id
where f.statut = 'signee' and f.contenu_signe is not null and jsonb_typeof(f.contenu_signe) = 'object'
on conflict (equipement_id, mise_en_service_id) where mise_en_service_id is not null do nothing;

-- 5. Droits SQL (modèle energie_equipements) : rien pour anon, pas de DELETE ni TRUNCATE.
revoke all on public.energie_interventions from anon, authenticated;
grant select, insert, update on public.energie_interventions to authenticated;

-- RLS
alter table public.energie_interventions enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.energie_interventions
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "parc equipements bureau"
create policy "interventions bureau" on public.energie_interventions
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
