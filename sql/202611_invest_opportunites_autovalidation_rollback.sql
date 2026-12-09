-- Retour arrière de supabase/migrations/20261130180000_invest_opportunites_autovalidation.sql
-- Remet la fonction de la tâche 8 (préparateur jamais validateur, même admin). Aucune donnée touchée.
create or replace function public.invest_opportunite_version_validation()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_email text;
  v_role  text;
  v_moi   uuid;
begin
  -- Pas de date de validation posée : rien à contrôler.
  if new.validee_le is null then
    return new;
  end if;
  -- Version déjà validée : c'est le déclencheur « version figée » qui décide.
  if tg_op = 'UPDATE' and old.validee_le is not null then
    return new;
  end if;

  v_email := auth.email();
  if v_email is null or v_email = '' then
    return new; -- aucune session utilisateur (éditeur SQL, clé de service)
  end if;

  v_role := lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'));
  if v_role not in ('admin', 'super_admin', 'direction') then
    raise exception 'Seuls l''administrateur et la direction valident une version d''opportunité.' using errcode = '42501';
  end if;

  select u.id into v_moi from public.utilisateurs u where u.email = v_email limit 1;
  if v_moi is null then
    raise exception 'Validation refusée : utilisateur introuvable.' using errcode = '42501';
  end if;

  if new.validee_par is distinct from v_moi then
    raise exception 'Validation refusée : le validateur enregistré doit être l''utilisateur connecté.' using errcode = '42501';
  end if;

  if new.preparee_par is not null and new.preparee_par = v_moi then
    raise exception 'Validation refusée : celui qui a préparé la version ne peut pas la valider.' using errcode = '42501';
  end if;

  return new;
end;
$$;
