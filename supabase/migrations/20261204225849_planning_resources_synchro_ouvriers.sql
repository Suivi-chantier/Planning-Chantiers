-- ============================================================================
-- Ressources planning : synchronisation automatique avec la liste des ouvriers
-- et les comptes.
--
-- Constat du 04/12/2026 : Tonyo a été ajouté à planning_config.ouvriers et son
-- compte créé dans utilisateurs, mais aucune ligne planning_resources n'a été
-- créée (elles venaient d'une migration unique). Il était absent du moteur de
-- planning, des absences, de l'export et des rapports mobiles. Sa ligne a été
-- ajoutée à la main (metadata.source = 'ajout_manuel_claude') : la clé de
-- comparaison ci-dessous la retrouve, elle n'est donc jamais dupliquée.
--
-- Clé de comparaison d'un prénom : lower(btrim(nom_planning)), la même que
-- l'index unique planning_resources_nom_planning_uq.
--
-- Ce que fait la migration :
--   1. planning_resource_assurer(nom, reactiver) : retrouve la ressource d'un
--      prénom ou la crée (personne, capacité 1 ; « Externe » = prestataire,
--      capacité 0 ; metadata.source = 'sync_planning_config'). Avec
--      reactiver = true, une ressource inactive de ce nom est réactivée au lieu
--      d'en créer une seconde. SECURITY INVOKER : les RLS de planning_resources
--      s'appliquent (bureau seulement).
--   2. Trigger AFTER INSERT OR UPDATE sur planning_config (key = 'ouvriers') :
--      chaque prénom de la liste a une ressource active ; un prénom RETIRÉ de
--      la liste (présent avant, absent après) passe sa ressource à
--      actif = false. Jamais de suppression : cellules, pointages et
--      événements y font référence. Une ressource qui n'a jamais été dans la
--      liste n'est pas touchée.
--   3. renommer_ressource_planning(ancien, nouveau) : appelée par Admin →
--      Ouvriers AVANT d'enregistrer la liste renommée. Un trigger ne peut pas
--      distinguer un renommage d'un retrait suivi d'un ajout ; cette fonction
--      renomme la ressource existante (nom, nom_planning) au lieu d'en créer
--      une seconde. SECURITY INVOKER, réservée aux comptes authentifiés.
--   4. Trigger AFTER INSERT OR UPDATE OF prenom_planning, email sur
--      utilisateurs : relie la ressource du même prénom (utilisateur_id, et
--      auth_user_id trouvé par email dans auth.users), la crée si besoin, et
--      délie l'ancienne ressource si le prénom change. SECURITY DEFINER (lecture
--      de auth.users) ; n'écrit que dans planning_resources ; EXECUTE retiré à
--      tous les rôles clients. Seul un administrateur peut changer
--      prenom_planning ou email (trigger utilisateurs_proteger_champs_sensibles).
--   5. Rattrapage idempotent : chaque prénom de la liste a une ressource ;
--      chaque compte avec prenom_planning est relié à sa ressource.
--
-- Aucune policy, aucune table, aucune suppression. Ne touche pas
-- invest_dossier_etapes.
-- ============================================================================

-- ─── 1. Retrouver ou créer la ressource d'un prénom ─────────────────────────
create or replace function public.planning_resource_assurer(
  p_nom text,
  p_reactiver boolean default true
) returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_nom   text := btrim(coalesce(p_nom, ''));
  v_id    uuid;
  v_actif boolean;
  v_prest boolean;
begin
  if v_nom = '' then
    return null;
  end if;

  select id, actif into v_id, v_actif
    from public.planning_resources
   where lower(btrim(nom_planning)) = lower(v_nom)
   limit 1;

  if v_id is not null then
    if p_reactiver and not v_actif then
      update public.planning_resources
         set actif = true,
             updated_at = now(),
             metadata = metadata || jsonb_build_object('reactive_le', now(), 'reactive_par', 'sync_planning_config')
       where id = v_id;
    end if;
    return v_id;
  end if;

  v_prest := lower(v_nom) = 'externe';
  begin
    insert into public.planning_resources (nom, nom_planning, kind, actif, capacite_facteur, metadata)
    values (
      v_nom, v_nom,
      case when v_prest then 'prestataire' else 'personne' end,
      true,
      case when v_prest then 0.00 else 1.00 end,
      jsonb_build_object('source', 'sync_planning_config', 'cree_le', now())
    )
    returning id into v_id;
  exception when unique_violation then
    -- Créée entre-temps par une autre écriture : on reprend celle-là.
    select id into v_id
      from public.planning_resources
     where lower(btrim(nom_planning)) = lower(v_nom)
     limit 1;
  end;
  return v_id;
end;
$$;

revoke all on function public.planning_resource_assurer(text, boolean) from public, anon;
grant execute on function public.planning_resource_assurer(text, boolean) to authenticated;

-- ─── 2. Liste des ouvriers → ressources ─────────────────────────────────────
create or replace function public.sync_planning_resources_from_config()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_nom      text;
  v_nouveaux text[];
begin
  if jsonb_typeof(new.value) is distinct from 'array' then
    return null;
  end if;

  select coalesce(array_agg(btrim(e #>> '{}')), '{}')
    into v_nouveaux
    from jsonb_array_elements(new.value) e
   where jsonb_typeof(e) = 'string' and btrim(e #>> '{}') <> '';

  foreach v_nom in array v_nouveaux loop
    perform public.planning_resource_assurer(v_nom, true);
  end loop;

  -- Prénoms retirés de la liste : ressource inactive, jamais supprimée.
  if tg_op = 'UPDATE' and jsonb_typeof(old.value) = 'array' then
    update public.planning_resources r
       set actif = false,
           updated_at = now(),
           metadata = r.metadata || jsonb_build_object('desactive_le', now(), 'desactive_par', 'sync_planning_config')
     where r.actif
       and lower(btrim(r.nom_planning)) in (
             select lower(btrim(e #>> '{}'))
               from jsonb_array_elements(old.value) e
              where jsonb_typeof(e) = 'string')
       and lower(btrim(r.nom_planning)) not in (
             select lower(x) from unnest(v_nouveaux) x);
  end if;

  return null;
end;
$$;

revoke all on function public.sync_planning_resources_from_config() from public, anon, authenticated;

drop trigger if exists planning_config_sync_resources on public.planning_config;
create trigger planning_config_sync_resources
  after insert or update on public.planning_config
  for each row
  when (new.key = 'ouvriers')
  execute function public.sync_planning_resources_from_config();

-- ─── 3. Renommage d'un ouvrier ──────────────────────────────────────────────
create or replace function public.renommer_ressource_planning(p_ancien text, p_nouveau text)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_ancien text := btrim(coalesce(p_ancien, ''));
  v_nouveau text := btrim(coalesce(p_nouveau, ''));
  v_id_ancien uuid;
  v_id_nouveau uuid;
begin
  if v_nouveau = '' then
    raise exception 'Le nouveau prénom est vide.' using errcode = '22023';
  end if;

  select id into v_id_ancien from public.planning_resources
   where lower(btrim(nom_planning)) = lower(v_ancien) limit 1;
  select id into v_id_nouveau from public.planning_resources
   where lower(btrim(nom_planning)) = lower(v_nouveau) limit 1;

  -- Aucune ressource sous l'ancien nom : on assure simplement le nouveau.
  if v_id_ancien is null then
    return public.planning_resource_assurer(v_nouveau, true);
  end if;

  -- Une autre ressource porte déjà le nouveau nom : on la garde (réactivée) ;
  -- l'ancienne passera inactive à l'enregistrement de la liste.
  if v_id_nouveau is not null and v_id_nouveau <> v_id_ancien then
    return public.planning_resource_assurer(v_nouveau, true);
  end if;

  update public.planning_resources
     set nom = v_nouveau,
         nom_planning = v_nouveau,
         actif = true,
         updated_at = now(),
         metadata = metadata || jsonb_build_object('renomme_depuis', nom_planning, 'renomme_le', now())
   where id = v_id_ancien;
  return v_id_ancien;
end;
$$;

revoke all on function public.renommer_ressource_planning(text, text) from public, anon;
grant execute on function public.renommer_ressource_planning(text, text) to authenticated;

-- ─── 4. Compte utilisateur → ressource reliée ───────────────────────────────
create or replace function public.sync_planning_resource_from_utilisateur()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id   uuid;
  v_auth uuid;
begin
  -- Prénom changé ou retiré : l'ancienne ressource n'est plus reliée à ce compte.
  if tg_op = 'UPDATE' then
    update public.planning_resources
       set utilisateur_id = null,
           auth_user_id = null,
           updated_at = now()
     where utilisateur_id = new.id
       and (new.prenom_planning is null
            or lower(btrim(nom_planning)) <> lower(btrim(new.prenom_planning)));
  end if;

  if new.prenom_planning is null or btrim(new.prenom_planning) = '' then
    return null;
  end if;

  -- Ne réactive pas une ressource retirée de la liste : la liste fait foi.
  v_id := public.planning_resource_assurer(new.prenom_planning, false);

  select a.id into v_auth
    from auth.users a
   where lower(a.email) = lower(btrim(new.email))
   order by a.created_at
   limit 1;

  update public.planning_resources
     set utilisateur_id = new.id,
         auth_user_id = coalesce(v_auth, auth_user_id),
         updated_at = now()
   where id = v_id
     and (utilisateur_id is distinct from new.id
          or auth_user_id is distinct from coalesce(v_auth, auth_user_id));

  return null;
end;
$$;

revoke all on function public.sync_planning_resource_from_utilisateur() from public, anon, authenticated;

drop trigger if exists utilisateurs_sync_planning_resource on public.utilisateurs;
create trigger utilisateurs_sync_planning_resource
  after insert or update of prenom_planning, email on public.utilisateurs
  for each row
  execute function public.sync_planning_resource_from_utilisateur();

-- ─── 5. Rattrapage idempotent ───────────────────────────────────────────────
-- 5a. Chaque prénom de la liste a une ressource (aucune création attendue au
--     04/12/2026 : les 15 prénoms en ont déjà une, Tonyo compris).
select public.planning_resource_assurer(e #>> '{}', true)
  from public.planning_config c, jsonb_array_elements(c.value) e
 where c.key = 'ouvriers'
   and jsonb_typeof(c.value) = 'array'
   and jsonb_typeof(e) = 'string';

-- 5b. Chaque compte avec prenom_planning a une ressource…
select public.planning_resource_assurer(u.prenom_planning, false)
  from public.utilisateurs u
 where u.prenom_planning is not null and btrim(u.prenom_planning) <> '';

-- 5c. …reliée (utilisateur_id + auth_user_id). Ne remplit que ce qui manque ou
--     diffère ; ne délie rien (des ressources reliées à un compte sans
--     prenom_planning restent telles quelles).
update public.planning_resources r
   set utilisateur_id = u.id,
       auth_user_id = coalesce(
         (select a.id from auth.users a
           where lower(a.email) = lower(btrim(u.email))
           order by a.created_at limit 1),
         r.auth_user_id),
       updated_at = now()
  from public.utilisateurs u
 where u.prenom_planning is not null
   and lower(btrim(r.nom_planning)) = lower(btrim(u.prenom_planning))
   and (r.utilisateur_id is distinct from u.id
        or r.auth_user_id is distinct from coalesce(
             (select a.id from auth.users a
               where lower(a.email) = lower(btrim(u.email))
               order by a.created_at limit 1),
             r.auth_user_id));
