-- ============================================================================
-- RETOUR ARRIÈRE de 20261212062423_miroir_chantiers_mode_execution.sql
-- (Chantiers sous-traités, tâche 6b).
--
-- Remet refonte_appliquer_chantiers et refonte_miroir_chantiers dans leur
-- définition de production du 12/12/2026 (relevée par pg_get_functiondef
-- avant la migration), puis recalcule la copie planning_config « chantiers »
-- sans mode_execution. Mêmes propriétaire, SECURITY INVOKER, search_path et
-- droits (create or replace les conserve).
--
-- La copie exacte d'avant la migration reste dans
-- public.sauvegarde_20261212_miroir_chantiers (non supprimée ici). Pour la
-- remettre telle quelle à la place du recalcul :
--   update public.planning_config pc set value = s.value, updated_at = s.updated_at
--     from public.sauvegarde_20261212_miroir_chantiers s where s.key = pc.key;
-- ============================================================================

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
    v_donnees := r.e - array['id', 'nom', 'couleur', 'statut', 'operation_id'];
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
             'statut', c.statut, 'operation_id', c.operation_id))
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

-- Recalcul de la copie sans mode_execution
do $do$
declare
  v jsonb;
  n integer;
begin
  perform 1 from public.planning_config where key = 'chantiers' for update;
  select coalesce(jsonb_agg(
           c.donnees || jsonb_strip_nulls(jsonb_build_object(
             'id', c.id, 'nom', c.nom, 'couleur', c.couleur,
             'statut', c.statut, 'operation_id', c.operation_id))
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
