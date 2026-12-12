-- ============================================================================
-- RETOUR ARRIÈRE de supabase/migrations/20261212065940_acces_sous_traitant.sql
--
-- Rétablit EXACTEMENT l'état d'avant : hook d'accès à deux populations
-- (collaborateur, client Invest), corps identique à la production du
-- 12/12/2026 (md5 du corps 1eb71d9ae71f6d1d4990ee7c1e129c03), puis retire
-- les fonctions, déclencheurs et la table des comptes sous-traitants.
-- Aucune autre donnée n'est touchée. Les comptes sous-traitants ne peuvent
-- plus obtenir de jeton dès l'application (le hook ne les connaît plus).
--
-- Si des comptes ont déjà été créés, sauvegarder la table avant :
--   create table public.sauvegarde_AAAAMMJJ_sous_traitant_comptes as
--     select * from public.sous_traitant_comptes;
--   (+ RLS et policy profero_collaborateurs_seulement, règle du dépôt)
-- ============================================================================

-- 1. Le hook d'abord : plus aucun jeton pour un sous-traitant.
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
begin
  v_user_id := (event ->> 'user_id')::uuid;
  if v_user_id is null or jsonb_typeof(event -> 'claims') is distinct from 'object' then
    return v_refus;
  end if;

  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_user_id;

  v_collab := coalesce(public.acces_collaborateur_autorise(v_email), false);
  v_client := coalesce(public.acces_client_invest_autorise(v_user_id), false);

  if v_collab and not v_client then
    return jsonb_set(event, '{claims,profero_population}', '"collaborateur"');
  end if;
  if v_client and not v_collab then
    return jsonb_set(event, '{claims,profero_population}', '"client_invest"');
  end if;
  return v_refus;
exception when others then
  return v_refus;
end;
$$;
revoke all on function public.acces_profero_hook(jsonb) from public, anon, authenticated;
grant execute on function public.acces_profero_hook(jsonb) to supabase_auth_admin;

-- 2. Fonctions du sous-traitant.
drop function if exists public.sous_traitant_saisir_avancement(text, text, numeric);
drop function if exists public.sous_traitant_plan(uuid);
drop function if exists public.sous_traitant_chantier(text);
drop function if exists public.sous_traitant_mes_chantiers();
drop function if exists public.sous_traitant_moi();
drop function if exists public._st_avancement_affiche(jsonb);
drop function if exists public._st_appliquer_avancement(jsonb, int);
drop function if exists public._st_taches_porteuses(jsonb);
drop function if exists public._st_nombre_js(jsonb);
drop function if exists public.sous_traitant_fournisseur_id();
drop function if exists public.acces_sous_traitant_autorise(uuid);

-- 3. Table des comptes (ses déclencheurs et policies partent avec elle ;
--    supprimer les lignes ne déclenche pas la suppression des sessions,
--    inutile puisque le hook refuse déjà ces comptes).
drop table if exists public.sous_traitant_comptes;
drop function if exists public.sous_traitant_comptes_revoquer_sessions();
drop function if exists public.sous_traitant_comptes_verifier_fiche();
