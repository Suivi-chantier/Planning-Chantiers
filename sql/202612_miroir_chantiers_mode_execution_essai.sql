-- ============================================================================
-- ESSAI (transaction annulée) de 20261212062423_miroir_chantiers_mode_execution.sql
-- Ne modifie RIEN : la dernière instruction lève volontairement une erreur
-- qui annule toute la transaction et affiche le résultat (« RESULTAT {...} »).
--
-- Contrôle : sauvegarde = 1 ligne identique à la copie ; copie inchangée
-- après migration (tous les chantiers sont « interne ») ; chantiers,
-- opérations et autres clés planning_config inchangés ; propriétaire,
-- SECURITY, search_path et droits des deux fonctions identiques ; RLS et
-- policy de la sauvegarde. Puis, toujours dans la transaction : PROD'HOMME
-- passé en sous-traité → la copie porte mode_execution pour lui seul ; et
-- sens inverse : refonte_resynchroniser_depuis_config() ne met jamais
-- mode_execution dans donnees et ne touche pas la colonne.
-- Le corps de la migration est recopié sans ses commentaires.
-- ============================================================================
begin;
create temp table t_avant as
  select (select value from public.planning_config where key='chantiers') copie,
         (select updated_at from public.planning_config where key='chantiers') copie_maj,
         (select md5(string_agg(c::text, '|' order by id)) from public.chantiers c) h_chantiers,
         (select md5(string_agg(o::text, '|' order by id)) from public.operations o) h_operations,
         (select md5(string_agg(p::text, '|' order by key)) from public.planning_config p where key <> 'chantiers') h_config_autres,
         (select proacl::text||prosecdef||proconfig::text||proowner from pg_proc where proname='refonte_miroir_chantiers') d_miroir,
         (select proacl::text||prosecdef||proconfig::text||proowner from pg_proc where proname='refonte_appliquer_chantiers') d_appliquer;

create table public.sauvegarde_20261212_miroir_chantiers (
  like public.planning_config,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261212_miroir_chantiers enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261212_miroir_chantiers
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on table public.sauvegarde_20261212_miroir_chantiers from anon, authenticated;

do $do$
declare n integer;
begin
  perform 1 from public.planning_config where key = 'chantiers' for update;
  insert into public.sauvegarde_20261212_miroir_chantiers (key, value, updated_at, sauvegarde_le)
  select pc.key, pc.value, pc.updated_at, now() from public.planning_config pc where pc.key = 'chantiers';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Sauvegarde : % lignes au lieu de 1, rien n''est modifié', n; end if;
end
$do$;

create or replace function public.refonte_appliquer_chantiers(p_items jsonb, p_avant jsonb)
 returns integer
 language plpgsql
 set search_path to 'public'
as $function$
declare
  r         record;
  n         integer := 0;
  v_id      text;
  v_op      text;
  v_statut  text;
  v_avant   jsonb;
  v_donnees jsonb;
  v_ordre_change boolean := false;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return 0;
  end if;
  if p_avant is null or jsonb_typeof(p_avant) <> 'array' then
    v_ordre_change := true;
  else
    v_ordre_change := (select array_agg(e->>'id' order by o) from jsonb_array_elements(p_items) with ordinality t(e, o))
       is distinct from (select array_agg(e->>'id' order by o) from jsonb_array_elements(p_avant) with ordinality t(e, o));
  end if;
  for r in select e, (o - 1)::integer as pos from jsonb_array_elements(p_items) with ordinality t(e, o) loop
    continue when jsonb_typeof(r.e) <> 'object' or coalesce(btrim(r.e->>'id'), '') = '';
    v_id := r.e->>'id';
    if p_avant is not null and jsonb_typeof(p_avant) = 'array' then
      select e into v_avant from jsonb_array_elements(p_avant) e where e->>'id' = v_id limit 1;
      if v_avant is not null and v_avant = r.e then
        if v_ordre_change then
          update public.chantiers set ordre = r.pos where id = v_id and ordre is distinct from r.pos;
        end if;
        continue;
      end if;
    end if;
    v_op := nullif(btrim(coalesce(r.e->>'operation_id', '')), '');
    if v_op is not null and not exists (select 1 from public.operations where id = v_op) then
      v_op := null;
    end if;
    v_statut  := nullif(btrim(coalesce(r.e->>'statut', '')), '');
    v_donnees := r.e - array['id', 'nom', 'couleur', 'statut', 'operation_id', 'mode_execution'];
    if exists (select 1 from public.chantiers where id = v_id) then
      update public.chantiers c
         set nom = coalesce(r.e->>'nom', ''),
             couleur = coalesce(nullif(r.e->>'couleur', ''), '#888888'),
             statut = v_statut,
             operation_id = coalesce(v_op, c.operation_id),
             donnees = v_donnees,
             ordre = case when v_ordre_change then r.pos else c.ordre end
       where c.id = v_id
         and ((c.nom, c.couleur, c.statut, c.operation_id, c.donnees) is distinct from
              (coalesce(r.e->>'nom', ''), coalesce(nullif(r.e->>'couleur', ''), '#888888'), v_statut,
               coalesce(v_op, c.operation_id), v_donnees)
              or (v_ordre_change and c.ordre is distinct from r.pos));
    else
      insert into public.chantiers (id, operation_id, nom, couleur, statut, ordre, donnees)
      values (v_id, v_op, coalesce(r.e->>'nom', ''), coalesce(nullif(r.e->>'couleur', ''), '#888888'),
              v_statut, r.pos, v_donnees);
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$function$;

create or replace function public.refonte_miroir_chantiers()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v jsonb;
begin
  perform 1 from public.planning_config where key = 'chantiers' for update;
  select coalesce(jsonb_agg(
           c.donnees || jsonb_strip_nulls(jsonb_build_object(
             'id', c.id, 'nom', c.nom, 'couleur', c.couleur,
             'statut', c.statut, 'operation_id', c.operation_id,
             'mode_execution', case when c.mode_execution <> 'interne' then c.mode_execution end))
           order by c.ordre, c.created_at, c.id), '[]'::jsonb)
    into v
    from public.chantiers c
   where c.archive_le is null;
  insert into public.planning_config as pc (key, value, updated_at)
  values ('chantiers', v, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
   where pc.value is distinct from excluded.value;
  return null;
end;
$function$;

do $do$
declare
  v jsonb;
  n integer;
begin
  perform 1 from public.planning_config where key = 'chantiers' for update;
  select coalesce(jsonb_agg(
           c.donnees || jsonb_strip_nulls(jsonb_build_object(
             'id', c.id, 'nom', c.nom, 'couleur', c.couleur,
             'statut', c.statut, 'operation_id', c.operation_id,
             'mode_execution', case when c.mode_execution <> 'interne' then c.mode_execution end))
           order by c.ordre, c.created_at, c.id), '[]'::jsonb)
    into v
    from public.chantiers c
   where c.archive_le is null;
  insert into public.planning_config as pc (key, value, updated_at)
  values ('chantiers', v, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
   where pc.value is distinct from excluded.value;
  get diagnostics n = row_count;
  raise notice 'Copie planning_config « chantiers » : % ligne(s) réécrite(s)', n;
end
$do$;
create temp table t_res as select
  (select count(*) from public.sauvegarde_20261212_miroir_chantiers) sauvegarde_lignes,
  (select value = (select copie from t_avant) from public.sauvegarde_20261212_miroir_chantiers) sauvegarde_identique,
  (select value = (select copie from t_avant) from public.planning_config where key='chantiers') copie_inchangee_apres_migration,
  (select updated_at = (select copie_maj from t_avant) from public.planning_config where key='chantiers') copie_date_inchangee,
  (select md5(string_agg(c::text, '|' order by id)) from public.chantiers c) = (select h_chantiers from t_avant) chantiers_inchanges,
  (select md5(string_agg(o::text, '|' order by id)) from public.operations o) = (select h_operations from t_avant) operations_inchangees,
  (select md5(string_agg(p::text, '|' order by key)) from public.planning_config p where key <> 'chantiers') = (select h_config_autres from t_avant) autres_cles_config_inchangees,
  (select proacl::text||prosecdef||proconfig::text||proowner from pg_proc where proname='refonte_miroir_chantiers') = (select d_miroir from t_avant) droits_miroir_identiques,
  (select proacl::text||prosecdef||proconfig::text||proowner from pg_proc where proname='refonte_appliquer_chantiers') = (select d_appliquer from t_avant) droits_appliquer_identiques,
  (select relrowsecurity from pg_class where oid='public.sauvegarde_20261212_miroir_chantiers'::regclass) sauvegarde_rls,
  (select count(*) from pg_policies where tablename='sauvegarde_20261212_miroir_chantiers' and policyname='profero_collaborateurs_seulement' and permissive='RESTRICTIVE') sauvegarde_policy;
-- Simulation : PROD'HOMME passe en sous-traité (dans la transaction annulée)
update public.chantiers set mode_execution='sous_traite' where id='prodhomme-les-ponts-de-ce-1796977480088';
alter table t_res add column copie_avec_mode jsonb, add column copie_nb_cles_mode int;
update t_res set copie_avec_mode = (select jsonb_agg(jsonb_build_object('id', e->>'id', 'mode', e->>'mode_execution')) from public.planning_config pc, jsonb_array_elements(pc.value) e where pc.key='chantiers' and e ? 'mode_execution'),
  copie_nb_cles_mode = (select count(*) from public.planning_config pc, jsonb_array_elements(pc.value) e where pc.key='chantiers' and e ? 'mode_execution');
-- Sens inverse : resynchronisation complète depuis la copie
alter table t_res add column resync jsonb, add column donnees_avec_mode int, add column mode_col_prodhomme text, add column nb_sous_traites int;
update t_res set resync = public.refonte_resynchroniser_depuis_config();
update t_res set donnees_avec_mode = (select count(*) from public.chantiers where donnees ? 'mode_execution'),
  mode_col_prodhomme = (select mode_execution from public.chantiers where id='prodhomme-les-ponts-de-ce-1796977480088'),
  nb_sous_traites = (select count(*) from public.chantiers where mode_execution='sous_traite');
do $$ begin raise exception 'RESULTAT %', (select row_to_json(t_res)::text from t_res); end $$;
