-- ============================================================================
-- Opportunités investisseurs (Profero Invest) — tâche 8b : un ADMIN peut valider
-- une version qu'il a lui-même préparée.
--
-- DÉCISION de Matthieu du 30/11/2026 (option C) : il est le seul compte admin ;
-- la règle « celui qui prépare ne peut pas valider » est assouplie pour l'admin
-- seulement. La trace est écrite par l'application (événement du journal
-- « validation_par_preparateur »). La direction reste soumise à la règle ;
-- commercial et conseiller ne valident jamais.
--
-- CE QUE CE FICHIER FAIT (rien d'autre)
--   Remplace le corps de la fonction invest_opportunite_version_validation()
--   (CREATE OR REPLACE, SANS « security definer ») : préparateur = validateur
--   est accepté seulement si le rôle courant est admin ou super_admin (valeurs
--   existantes, comparées sans casse, espaces → « _ » : admin, Admin,
--   super_admin, Super Admin). Le déclencheur, les tables et les données ne
--   bougent pas. Purement additif.
--
-- Retour arrière : sql/202611_invest_opportunites_autovalidation_rollback.sql
--   (remet la fonction de la tâche 8).
-- ============================================================================

create or replace function public.invest_opportunite_version_validation()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_email text;
  v_role  text;
  v_moi   uuid;
begin
  if new.validee_le is null then
    return new;
  end if;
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

  -- Seul l'administrateur peut valider sa propre version (décision du 30/11/2026).
  if new.preparee_par is not null and new.preparee_par = v_moi and v_role not in ('admin', 'super_admin') then
    raise exception 'Validation refusée : celui qui a préparé la version ne peut pas la valider (seul l''administrateur le peut).' using errcode = '42501';
  end if;

  return new;
end;
$$;
