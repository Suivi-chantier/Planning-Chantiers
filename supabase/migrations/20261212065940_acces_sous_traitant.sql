-- ============================================================================
-- Chantiers sous-traités — tâche 10 : accès du sous-traitant (base seulement).
-- Projet : docs/projets/chantiers-sous-traites.md (section « Accès
-- sous-traitant », étape 7). MODIFICATION DES DROITS D'ACCÈS : arrêt
-- obligatoire, à appliquer seulement après l'accord de François.
--
-- PRINCIPE
--   Un sous-traitant est un EXTERNE, jamais un collaborateur. Son jeton porte
--   l'étiquette des clients Invest (profero_population = client_invest), ce
--   qui le met d'office hors de est_collaborateur_actif() et donc hors des
--   209 tables de public et des buckets (policy restrictive
--   profero_collaborateurs_seulement). Cette migration n'ouvre AUCUNE table :
--   tout passe par cinq fonctions dédiées, qui ne renvoient que des colonnes
--   choisies, sur ses seuls chantiers, sans aucun prix.
--
-- CHANGEMENT
--   1. Table public.sous_traitant_comptes : un compte de connexion = une fiche
--      fournisseur marquée sous-traitant (plusieurs comptes possibles par
--      fiche). Actif / désactivé. Gérée par les administrateurs. Reçoit
--      profero_collaborateurs_seulement (invariant du dépôt).
--   2. public.acces_sous_traitant_autorise(uuid) : lit cette table PAR
--      IDENTIFIANT Auth (jamais par e-mail), fermée par défaut.
--   3. public.acces_profero_hook(event) redéfini : une troisième population
--      possible, le sous-traitant, qui reçoit l'étiquette client_invest. Une
--      identité relève toujours d'UNE seule population : collaborateur ET
--      sous-traitant, client ET sous-traitant → refus (403). Les deux cas
--      existants (collaborateur, client) sont inchangés.
--   4. public.sous_traitant_fournisseur_id() : la fiche fournisseur de
--      l'appelant, ou null. Exige le jeton étiqueté, un compte actif, une
--      fiche toujours marquée sous-traitant, et l'absence de toute autre
--      population (client du portail, collaborateur actif).
--   5. Lecture : sous_traitant_moi(), sous_traitant_mes_chantiers(),
--      sous_traitant_chantier(id), sous_traitant_plan(id). Colonnes choisies
--      une par une, jamais de prix, de marge, de coût, de montant de devis, de
--      facturation, de taux horaire ni d'heures. Seul montant renvoyé : celui
--      de SON contrat (chantiers.montant_sous_traite_ht).
--   6. Écriture : sous_traitant_saisir_avancement(chantier, ouvrage, %).
--      Même règle que l'écran du conducteur (avancementSousTraite.mjs,
--      tâche 4) : tâche gérée « Réalisé par le sous-traitant » ou tâches déjà
--      présentes mises au même %. Même circuit : mise à jour de
--      phasages.ouvrages, donc mêmes déclencheurs (journal d'avancement
--      source « phasage », historique, révision). Auteur du journal = son nom.
--      Le conducteur peut corriger ensuite : rien ne change pour lui.
--   7. Désactivation (actif → false, suppression de la ligne, changement de
--      compte ou de fiche) : sessions Auth du compte supprimées, comme pour le
--      portail client. Les fonctions relisent l'état à chaque appel : l'accès
--      aux données est coupé à l'instant même.
--
-- CE QUI NE CHANGE PAS
--   est_collaborateur_actif(), la policy restrictive, toutes les policies et
--   vues existantes, le portail client. Aucune table existante n'est ouverte.
--   La contrainte « source » du journal d'avancement n'est pas modifiée
--   (source « phasage », comme l'écran du conducteur).
--
-- FONCTIONS SECURITY DEFINER CRÉÉES (audit : search_path vide, contrôle
-- d'identité en tête, aucune écriture hors périmètre, aucune écriture dans
-- invest_dossier_etapes) : acces_profero_hook (redéfinie, inchangée sur le
-- principe), sous_traitant_fournisseur_id, sous_traitant_moi,
-- sous_traitant_mes_chantiers, sous_traitant_chantier, sous_traitant_plan,
-- sous_traitant_saisir_avancement (seule écriture : phasages.ouvrages du
-- chantier du sous-traitant), sous_traitant_comptes_revoquer_sessions
-- (déclencheur : supprime les sessions Auth du compte désactivé).
--
-- HORS PÉRIMÈTRE (tâche 13) : photos, comptes rendus, factures, documents,
-- Storage. Aucun bucket n'est ouvert ici.
--
-- RETOUR ARRIÈRE : sql/202612_acces_sous_traitant_rollback.sql
-- VÉRIFICATION  : node scripts/verif-isolement-sous-traitant.mjs
-- ============================================================================

-- ── 1. Comptes sous-traitants ───────────────────────────────────────────────
create table public.sous_traitant_comptes (
  id             uuid primary key default gen_random_uuid(),
  auth_user_id   uuid not null unique references auth.users(id) on delete cascade,
  fournisseur_id uuid not null references public.fournisseurs(id) on delete cascade,
  nom            text check (nom is null or char_length(nom) <= 120),
  actif          boolean not null default true,
  cree_par       text,
  cree_le        timestamptz not null default now(),
  desactive_par  text,
  desactive_le   timestamptz
);
create index sous_traitant_comptes_fournisseur_idx on public.sous_traitant_comptes (fournisseur_id);

alter table public.sous_traitant_comptes enable row level security;
revoke all on public.sous_traitant_comptes from anon;
grant select, insert, update, delete on public.sous_traitant_comptes to authenticated;

create policy sous_traitant_comptes_admin on public.sous_traitant_comptes
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Règle du dépôt : toute nouvelle table reçoit la restrictive 3a.
create policy profero_collaborateurs_seulement on public.sous_traitant_comptes
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));

-- Un compte ne se rattache qu'à une fiche marquée sous-traitant. Déclencheur
-- ordinaire (pas SECURITY DEFINER) : il lit la fiche avec les droits de
-- l'appelant (administrateur ou serveur).
create or replace function public.sous_traitant_comptes_verifier_fiche()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.fournisseurs f
                 where f.id = new.fournisseur_id and f.est_sous_traitant is true) then
    raise exception 'La fiche fournisseur % n''est pas marquée sous-traitant.', new.fournisseur_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.sous_traitant_comptes_verifier_fiche() from public, anon, authenticated;

create trigger sous_traitant_comptes_verifier_fiche
  before insert or update of fournisseur_id on public.sous_traitant_comptes
  for each row execute function public.sous_traitant_comptes_verifier_fiche();

-- ── 2. Hook d'accès : population sous-traitant ──────────────────────────────
-- Contrat (le même que acces_client_invest_autorise) : identifiant Auth, fermé
-- par défaut, sql stable, search_path vide, sans security definer (appelée
-- par le hook, qui s'exécute en tant que propriétaire).
create or replace function public.acces_sous_traitant_autorise(p_user_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_user_id is not null
     and exists (
       select 1
       from public.sous_traitant_comptes c
       join public.fournisseurs f on f.id = c.fournisseur_id
       where c.auth_user_id = p_user_id
         and c.actif is true
         and f.est_sous_traitant is true);
$$;
revoke all on function public.acces_sous_traitant_autorise(uuid) from public, anon, authenticated;

create or replace function public.acces_profero_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_refus constant jsonb := jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Accès Profero refusé : compte désactivé ou non autorisé.'));
  v_user_id uuid;
  v_email   text;
  v_collab  boolean;
  v_client  boolean;
  v_st      boolean;
begin
  v_user_id := (event ->> 'user_id')::uuid;
  if v_user_id is null or jsonb_typeof(event -> 'claims') is distinct from 'object' then
    return v_refus;
  end if;

  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_user_id;

  v_collab := coalesce(public.acces_collaborateur_autorise(v_email), false);
  v_client := coalesce(public.acces_client_invest_autorise(v_user_id), false);
  v_st     := coalesce(public.acces_sous_traitant_autorise(v_user_id), false);

  -- Une identité relève d'UNE population ; aucune, ou plusieurs : refus.
  if v_collab and not v_client and not v_st then
    return jsonb_set(event, '{claims,profero_population}', '"collaborateur"');
  end if;
  if v_client and not v_collab and not v_st then
    return jsonb_set(event, '{claims,profero_population}', '"client_invest"');
  end if;
  -- Sous-traitant : même étiquette que les clients Invest (externe, jamais
  -- collaborateur). Ce qui lui est ouvert passe par sous_traitant_fournisseur_id().
  if v_st and not v_collab and not v_client then
    return jsonb_set(event, '{claims,profero_population}', '"client_invest"');
  end if;
  return v_refus;
exception when others then
  return v_refus;
end;
$$;
revoke all on function public.acces_profero_hook(jsonb) from public, anon, authenticated;
grant execute on function public.acces_profero_hook(jsonb) to supabase_auth_admin;

-- ── 3. La fiche fournisseur de l'appelant ───────────────────────────────────
-- Ne renseigne que l'appelant. Toutes les conditions sont relues à chaque
-- appel : désactiver le compte ou retirer la marque sous-traitant coupe
-- l'accès aux données immédiatement, sans attendre l'expiration du jeton.
create or replace function public.sous_traitant_fournisseur_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.fournisseur_id
  from public.sous_traitant_comptes c
  join public.fournisseurs f on f.id = c.fournisseur_id
  where c.auth_user_id = auth.uid()
    and c.actif is true
    and f.est_sous_traitant is true
    and coalesce(auth.jwt() ->> 'profero_population', '') = 'client_invest'
    and not exists (select 1 from public.invest_portail_comptes p
                    where p.auth_user_id = auth.uid() and p.statut = 'actif')
    and not coalesce(public.acces_collaborateur_autorise(lower(btrim(coalesce(auth.email(), '')))), false)
  limit 1;
$$;
revoke all on function public.sous_traitant_fournisseur_id() from public, anon;
grant execute on function public.sous_traitant_fournisseur_id() to authenticated;

-- ── 4. Règle d'avancement (même règle que avancementSousTraite.mjs) ─────────
-- Fonctions PURES et internes (aucune lecture de table, non exécutables par
-- les comptes connectés). Comparées au module JS par le script de vérification.

-- Number(x) de JavaScript, pour une valeur JSON : null si NaN.
create or replace function public._st_nombre_js(v jsonb)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare s text;
begin
  if v is null then return null; end if;                       -- propriété absente : NaN
  case jsonb_typeof(v)
    when 'number' then return (v #>> '{}')::numeric;
    when 'null' then return 0;
    when 'boolean' then return case when v = 'true'::jsonb then 1 else 0 end;
    when 'string' then
      s := btrim(v #>> '{}');
      if s = '' then return 0; end if;
      if s !~ '^[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?$' then return null; end if;
      return s::numeric;
    else return null;
  end case;
exception when others then return null;
end;
$$;

-- Tâches qui portent l'avancement : hors devis exclues sauf si toutes le sont,
-- reprises exclues sauf si toutes le sont (tachesPorteuses du module JS).
-- Renvoie les positions (0, 1, …) de ces tâches dans le tableau.
create or replace function public._st_taches_porteuses(p_taches jsonb)
returns int[]
language sql
immutable
set search_path = ''
as $$
  with t as (
    select (n - 1)::int as i, e
    from jsonb_array_elements(case when jsonb_typeof(p_taches) = 'array' then p_taches else '[]'::jsonb end)
         with ordinality as x(e, n)
  ),
  comp as (select * from t where not coalesce(e -> 'hors_devis' = 'true'::jsonb, false)),
  base as (
    select * from comp
    union all
    select * from t where not exists (select 1 from comp)
  ),
  sans_reprise as (select * from base where not coalesce(e -> 'nature' = '"reprise"'::jsonb, false)),
  porteuses as (
    select * from sans_reprise
    union all
    select * from base where not exists (select 1 from sans_reprise)
  )
  select coalesce(array_agg(i order by i), '{}'::int[]) from porteuses;
$$;

-- Applique un % (entier 0-100) à un ouvrage. Renvoie l'ouvrage modifié, ou
-- null si rien ne change (appliquerAvancementSaisi du module JS).
create or replace function public._st_appliquer_avancement(p_ouvrage jsonb, p_pct int)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_taches jsonb;
  v_porteuses int[];
  v_nouvelles jsonb := '[]'::jsonb;
  v_modifie boolean := false;
  v_t jsonb;
  i int;
begin
  if p_ouvrage is null or jsonb_typeof(p_ouvrage) <> 'object' or p_pct is null then
    return null;
  end if;
  v_taches := case when jsonb_typeof(p_ouvrage -> 'taches') = 'array' then p_ouvrage -> 'taches' else '[]'::jsonb end;

  if jsonb_array_length(v_taches) = 0 then
    if p_pct = 0 then return null; end if;                     -- l'ouvrage vaut déjà 0
    return jsonb_set(p_ouvrage, '{taches}', jsonb_build_array(jsonb_build_object(
      'id', 'st_' || coalesce(p_ouvrage ->> 'id', ''),
      'nom', 'Réalisé par le sous-traitant',
      'geree_par', 'sous_traitance',
      'avancement', p_pct,
      'ratio', null,
      'ouvriers', '[]'::jsonb,
      'heures_estimees', 0,
      'heures_vendues', 0,
      'heures_reelles', null)));
  end if;

  v_porteuses := public._st_taches_porteuses(v_taches);
  for i in 0 .. jsonb_array_length(v_taches) - 1 loop
    v_t := v_taches -> i;
    if i = any (v_porteuses)
       and jsonb_typeof(v_t) = 'object'
       and public._st_nombre_js(v_t -> 'avancement') is distinct from p_pct then
      v_t := jsonb_set(v_t, '{avancement}', to_jsonb(p_pct));
      v_modifie := true;
    end if;
    v_nouvelles := v_nouvelles || jsonb_build_array(v_t);
  end loop;

  if not v_modifie then return null; end if;
  return jsonb_set(p_ouvrage, '{taches}', v_nouvelles);
end;
$$;

-- % affiché pour le sous-traitant : la valeur commune des tâches porteuses
-- (0 sans tâche). Si elles ne sont pas toutes au même % (chantier passé en
-- sous-traité après avoir été suivi par nos équipes), l'avancement exact
-- dépend des heures prévues, qu'on ne lui montre pas : null, et l'écran
-- affichera « à confirmer » (une impossibilité reste visible).
create or replace function public._st_avancement_affiche(p_ouvrage jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  with taches as (
    select case when jsonb_typeof(p_ouvrage -> 'taches') = 'array' then p_ouvrage -> 'taches' else '[]'::jsonb end as t
  ),
  valeurs as (
    select public._avancement_valeur(taches.t -> i) as v
    from taches, unnest(public._st_taches_porteuses(taches.t)) as i
  )
  select case
    when (select count(*) from valeurs) = 0 then 0
    when (select count(distinct v) from valeurs) = 1 then (select round(min(v)) from valeurs)
    else null
  end;
$$;

revoke all on function public._st_nombre_js(jsonb) from public, anon, authenticated;
revoke all on function public._st_taches_porteuses(jsonb) from public, anon, authenticated;
revoke all on function public._st_appliquer_avancement(jsonb, int) from public, anon, authenticated;
revoke all on function public._st_avancement_affiche(jsonb) from public, anon, authenticated;

-- ── 5. Lecture ──────────────────────────────────────────────────────────────
-- Toutes refusent (erreur 42501) un compte qui n'est pas un sous-traitant
-- actif : une absence de droit ne doit jamais ressembler à « aucun chantier ».

create or replace function public.sous_traitant_moi()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'nom', nullif(btrim(c.nom), ''),
      'entreprise', f.nom)
    from public.sous_traitant_comptes c
    join public.fournisseurs f on f.id = c.fournisseur_id
    where c.auth_user_id = auth.uid());
end;
$$;

create or replace function public.sous_traitant_mes_chantiers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'nom', c.nom,
        'operation', o.nom,
        'adresse', nullif(btrim(o.adresse), ''),
        'statut', c.statut,
        'intervention_debut', c.intervention_debut,
        'intervention_fin', c.intervention_fin,
        'montant_contrat_ht', c.montant_sous_traite_ht,
        'archive', c.archive_le is not null)
      order by c.archive_le is not null, c.intervention_debut nulls last, c.nom, c.id)
    from public.chantiers c
    join public.operations o on o.id = c.operation_id
    where c.sous_traitant_id = v_f
      and c.mode_execution = 'sous_traite'), '[]'::jsonb);
end;
$$;

create or replace function public.sous_traitant_chantier(p_chantier_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
  v_c record;
  v_nb_phasages int;
  v_ouvrages jsonb;
  v_etat text;
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select c.id, c.nom, o.nom as operation, nullif(btrim(o.adresse), '') as adresse, c.statut,
         c.intervention_debut, c.intervention_fin, c.montant_sous_traite_ht, c.archive_le
    into v_c
  from public.chantiers c
  join public.operations o on o.id = c.operation_id
  where c.id = p_chantier_id
    and c.sous_traitant_id = v_f
    and c.mode_execution = 'sous_traite';
  if not found then
    return null;                                               -- pas le sien : il n'existe pas pour lui
  end if;

  select count(*) into v_nb_phasages from public.phasages p where p.chantier_id = v_c.id;
  if v_nb_phasages = 0 then
    v_etat := 'aucun_ouvrage';
    v_ouvrages := '[]'::jsonb;
  elsif v_nb_phasages > 1 then
    v_etat := 'a_verifier_par_profero';                        -- deux phasages : on ne choisit pas à sa place
    v_ouvrages := null;
  else
    v_etat := 'ok';
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.e ->> 'id',
        'libelle', o.e ->> 'libelle',
        'quantite', case when jsonb_typeof(o.e -> 'quantite') = 'number' then o.e -> 'quantite' else null end,
        'unite', o.e ->> 'unite',
        'avancement', public._st_avancement_affiche(o.e),
        'avancement_connu', public._st_avancement_affiche(o.e) is not null)
      order by o.n), '[]'::jsonb)
      into v_ouvrages
    from public.phasages p,
         jsonb_array_elements(case when jsonb_typeof(p.ouvrages) = 'array' then p.ouvrages else '[]'::jsonb end)
           with ordinality as o(e, n)
    where p.chantier_id = v_c.id
      and jsonb_typeof(o.e) = 'object';
  end if;

  return jsonb_build_object(
    'id', v_c.id,
    'nom', v_c.nom,
    'operation', v_c.operation,
    'adresse', v_c.adresse,
    'statut', v_c.statut,
    'intervention_debut', v_c.intervention_debut,
    'intervention_fin', v_c.intervention_fin,
    'montant_contrat_ht', v_c.montant_sous_traite_ht,
    'archive', v_c.archive_le is not null,
    'ouvrages_etat', v_etat,
    'ouvrages', v_ouvrages,
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object('id', pl.id, 'nom', pl.name, 'maj', pl.updated_at)
                       order by pl.updated_at desc nulls last, pl.id)
      from public.plans pl where pl.chantier_id = v_c.id), '[]'::jsonb));
end;
$$;

create or replace function public.sous_traitant_plan(p_plan_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('id', pl.id, 'nom', pl.name, 'data', pl.data)
    from public.plans pl
    join public.chantiers c on c.id = pl.chantier_id
    where pl.id = p_plan_id
      and c.sous_traitant_id = v_f
      and c.mode_execution = 'sous_traite');
end;
$$;

-- ── 6. Écriture de l'avancement ─────────────────────────────────────────────
create or replace function public.sous_traitant_saisir_avancement(
  p_chantier_id text, p_ouvrage_id text, p_pourcentage numeric)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
  v_pct int;
  v_nb int;
  v_phasage_id uuid;
  v_ouvrages jsonb;
  v_pos int;
  v_nouvel jsonb;
  v_auteur text;
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_pourcentage is null then
    return jsonb_build_object('ok', false, 'code', 'pourcentage_invalide');
  end if;
  -- normaliserPourcentageSaisi : entier, borné à 0-100.
  v_pct := greatest(0, least(100, round(p_pourcentage)))::int;

  if not exists (select 1 from public.chantiers c
                 where c.id = p_chantier_id and c.sous_traitant_id = v_f and c.mode_execution = 'sous_traite') then
    return jsonb_build_object('ok', false, 'code', 'chantier_introuvable');
  end if;

  select count(*) into v_nb from public.phasages p where p.chantier_id = p_chantier_id;
  if v_nb = 0 then
    return jsonb_build_object('ok', false, 'code', 'phasage_introuvable');
  elsif v_nb > 1 then
    return jsonb_build_object('ok', false, 'code', 'phasage_ambigu');
  end if;

  select p.id, p.ouvrages into v_phasage_id, v_ouvrages
  from public.phasages p where p.chantier_id = p_chantier_id
  for update;

  select count(*), min(o.n) - 1 into v_nb, v_pos
  from jsonb_array_elements(case when jsonb_typeof(v_ouvrages) = 'array' then v_ouvrages else '[]'::jsonb end)
       with ordinality as o(e, n)
  where jsonb_typeof(o.e) = 'object' and o.e ->> 'id' = p_ouvrage_id;
  if v_nb = 0 then
    return jsonb_build_object('ok', false, 'code', 'ouvrage_introuvable');
  elsif v_nb > 1 then
    return jsonb_build_object('ok', false, 'code', 'ouvrage_ambigu');
  end if;

  v_nouvel := public._st_appliquer_avancement(v_ouvrages -> v_pos, v_pct);
  if v_nouvel is null then
    return jsonb_build_object('ok', true, 'code', 'inchange', 'avancement', v_pct);
  end if;

  select coalesce(nullif(btrim(c.nom), '') || ' (sous-traitant ' || f.nom || ')', f.nom || ' (sous-traitant)')
    into v_auteur
  from public.sous_traitant_comptes c
  join public.fournisseurs f on f.id = c.fournisseur_id
  where c.auth_user_id = auth.uid();

  -- Même circuit que conducteur_sauvegarder_phasage_v2 : contexte du journal
  -- pour CETTE transaction seulement, puis mise à jour de phasages.ouvrages
  -- (déclencheurs : journal d'avancement, historique, révision).
  perform set_config('profero.journal_avancement', jsonb_build_object(
    'source', 'phasage',
    'auteur', v_auteur,
    'date', to_char((now() at time zone 'Europe/Paris')::date, 'YYYY-MM-DD'))::text, true);

  update public.phasages
  set ouvrages   = jsonb_set(v_ouvrages, array[v_pos::text], v_nouvel),
      updated_at = now()
  where id = v_phasage_id;

  perform set_config('profero.journal_avancement', '', true);

  return jsonb_build_object('ok', true, 'code', 'enregistre', 'avancement', v_pct);
end;
$$;

revoke all on function public.sous_traitant_moi() from public, anon;
revoke all on function public.sous_traitant_mes_chantiers() from public, anon;
revoke all on function public.sous_traitant_chantier(text) from public, anon;
revoke all on function public.sous_traitant_plan(uuid) from public, anon;
revoke all on function public.sous_traitant_saisir_avancement(text, text, numeric) from public, anon;
grant execute on function public.sous_traitant_moi() to authenticated;
grant execute on function public.sous_traitant_mes_chantiers() to authenticated;
grant execute on function public.sous_traitant_chantier(text) to authenticated;
grant execute on function public.sous_traitant_plan(uuid) to authenticated;
grant execute on function public.sous_traitant_saisir_avancement(text, text, numeric) to authenticated;

-- ── 7. Désactivation : sessions supprimées ──────────────────────────────────
create or replace function public.sous_traitant_comptes_revoquer_sessions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and not (old.actif is true and new.actif is not true)
     and old.auth_user_id = new.auth_user_id
     and old.fournisseur_id = new.fournisseur_id then
    return null;
  end if;
  begin
    delete from auth.sessions s where s.user_id = old.auth_user_id;
  exception when others then
    raise warning 'sous_traitant_comptes_revoquer_sessions : sessions non supprimées (%) ; le hook d''accès reste la garantie.', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.sous_traitant_comptes_revoquer_sessions() from public, anon, authenticated;

create trigger sous_traitant_comptes_revoquer_sessions
  after update of actif, auth_user_id, fournisseur_id or delete on public.sous_traitant_comptes
  for each row execute function public.sous_traitant_comptes_revoquer_sessions();
