-- ============================================================================
-- Opportunités investisseurs (Profero Invest) — tâche 8 : contrôle en base de
-- la validation d'une version (défense en profondeur).
--
-- RÈGLE POSÉE (une phrase)
--   Une version d'opportunité ne peut recevoir une date de validation
--   (validee_le) que si l'utilisateur connecté est admin ou direction, qu'il
--   s'inscrit lui-même comme validateur (validee_par) et qu'il n'est pas celui
--   qui a préparé la version (preparee_par).
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - une fonction de déclencheur invest_opportunite_version_validation(),
--     SANS « security definer » : elle s'exécute avec les droits de
--     l'appelant ;
--   - un déclencheur « avant insertion ou modification » sur
--     invest_opportunite_versions.
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy ni donnée. Le déclencheur de la tâche 5
--   (version figée) est conservé tel quel : il agit APRÈS la validation (une
--   version validée ne change plus) ; celui-ci agit AU MOMENT de la validation.
--
-- DÉPENDANCE
--   public.invest_role_courant() (sql/202609_invest_securite_01_helpers.sql),
--   déjà en place. Pour la vérifier : select public.invest_role_courant();
--
-- COMPORTEMENT
--   - rôles reconnus (comparaison sans casse, espaces → « _ ») : admin,
--     super_admin, direction ;
--   - si l'appelant est introuvable dans « utilisateurs » (ou sans rôle Invest),
--     la validation est REFUSÉE (on ne laisse rien passer par défaut) ;
--   - appel sans session utilisateur (auth.email() vide : éditeur SQL de
--     Supabase, clé de service du serveur) : non contrôlé ; ces accès ne
--     passent pas par un compte de l'application.
--
-- Retour arrière : sql/202611_invest_opportunites_validation_rollback.sql
-- Vérification  : node scripts/verif-invest-opportunites-validation.mjs (sur GitHub)
-- ============================================================================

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

drop trigger if exists invest_opportunite_versions_validation on public.invest_opportunite_versions;
create trigger invest_opportunite_versions_validation
  before insert or update on public.invest_opportunite_versions
  for each row execute function public.invest_opportunite_version_validation();
