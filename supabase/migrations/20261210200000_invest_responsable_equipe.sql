-- ============================================================================
-- Portail client Invest v2 — tâche 11a : réglage « Responsable d'équipe ».
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : droits).
--
-- RÈGLE (décision de Matthieu du 09/12/2026, B)
--   Le responsable d'équipe est UNE PERSONNE désignée par un administrateur ou
--   la direction (réglage modifiable), pas un rôle entier. Il sera notifié
--   quand une proposition reste sans réponse et pourra, par sa seule décision,
--   confier le client à un autre conseiller (tâche 11b ; jamais automatique).
--
-- MODÈLE : une seule personne pour tout Profero Invest. La base ne connaît
--   aucune notion d'équipe (aucune table ni colonne « équipe », 1 seul rôle
--   par collaborateur) et Invest compte aujourd'hui 2 conseillers actifs : un
--   réglage par équipe n'aurait rien à quoi se rattacher.
--
-- CHANGEMENT (purement additif : 2 tables, 3 fonctions ; aucune donnée
-- existante lue en écriture, modifiée ni supprimée ; aucune policy ni aucun
-- droit d'une autre table modifié)
--
--   1. public.invest_responsable_equipe — le réglage : UNE ligne au plus
--      (clé « id » toujours vraie), la personne désignée, quand, par qui.
--      Sans clé étrangère vers utilisateurs : la suppression d'un
--      collaborateur n'est jamais bloquée ; la lecture signale alors
--      « n'est plus actif » (la personne est contrôlée à l'écriture).
--   2. public.invest_responsable_equipe_historique — chaque changement :
--      ancien, nouveau, par qui, quand. Jamais réécrit (aucun droit
--      d'écriture, aucune fonction qui le modifie). Identifiants sans clé
--      étrangère : l'historique survit au départ d'un collaborateur.
--      Les deux tables : RLS, lecture par les collaborateurs Invest actifs
--      (invest_est_membre(), fonction existante), règle RESTRICTIVE
--      profero_collaborateurs_seulement (invariant CLAUDE.md), AUCUN droit
--      d'écriture direct (insert / update / delete non accordés). Le client
--      du portail n'y a aucun accès ; aucune vue portail.
--   3. public.invest_designer_responsable_equipe(p_utilisateur_id) —
--      SEULE écriture possible. SECURITY DEFINER, search_path vide.
--      Refuse tout appelant qui n'est pas collaborateur actif ET de rôle
--      Invest admin, super_admin ou direction — MÊME règle que la validation
--      des versions d'opportunité (migration 20261130170000) : rôle lu par
--      la fonction existante invest_role_courant(), sans casse, espaces → « _ ».
--      Refuse une personne inconnue, désactivée ou sans la branche Invest.
--      Écrit le réglage et une ligne d'historique ; même personne qu'avant :
--      rien n'est écrit. N'écrit JAMAIS dans invest_dossier_etapes ni dans
--      aucune autre table.
--   4. public.invest_responsable_equipe_lire() — lecture pour l'écran (et
--      pour la tâche 11b) : personne désignée (identifiant, nom, encore
--      active ou non), date, auteur, 10 derniers changements, et
--      « peut_modifier » calculé par la même règle que l'écriture.
--      SECURITY DEFINER (les noms viennent de utilisateurs, dont la lecture
--      directe est réservée aux administrateurs) ; réservée aux
--      collaborateurs Invest actifs. Ne renvoie ni e-mail, ni rôle.
--   5. public.invest_responsable_equipe_candidats() — liste (identifiant,
--      nom) des collaborateurs actifs de la branche Invest, pour le
--      sélecteur ; réservée à ceux qui peuvent modifier (admin, direction).
--
-- CE QUI NE CHANGE PAS
--   utilisateurs, ses policies et son déclencheur ; is_admin(),
--   invest_role_courant(), invest_est_membre(), est_collaborateur_actif() ;
--   src/access.js ; toute table du dossier Invest (invest_dossier_etapes
--   compris) ; les vues et fonctions portail_*.
--
-- RETOUR ARRIÈRE : sql/202612_invest_responsable_equipe_rollback.sql
--                  (sauvegarde datée du réglage et de l'historique avant suppression)
-- VÉRIFICATION  : node scripts/verif-portail-responsable-equipe.mjs (sur GitHub)
-- ============================================================================

-- 1. Le réglage : une seule ligne ------------------------------------------------
create table public.invest_responsable_equipe (
  id             boolean primary key default true check (id),
  utilisateur_id uuid not null,
  modifie_le     timestamptz not null default now(),
  modifie_par_id uuid not null
);
comment on table public.invest_responsable_equipe is
  'Responsable d''équipe Invest : une seule personne, désignée par un administrateur ou la direction (fonction invest_designer_responsable_equipe). Notifié des propositions sans réponse ; seul à pouvoir confier un client à un autre conseiller (tâche 11b). Tâche 11a du projet portail-client-invest.';

-- 2. L'historique des changements -----------------------------------------------
create table public.invest_responsable_equipe_historique (
  id                     bigint generated always as identity primary key,
  ancien_utilisateur_id  uuid,
  nouveau_utilisateur_id uuid not null,
  modifie_par_id         uuid not null,
  modifie_le             timestamptz not null default now()
);
comment on table public.invest_responsable_equipe_historique is
  'Historique des désignations du responsable d''équipe Invest : ancien, nouveau, par qui, quand. Écrit seulement par invest_designer_responsable_equipe ; jamais réécrit.';

alter table public.invest_responsable_equipe enable row level security;
alter table public.invest_responsable_equipe_historique enable row level security;

create policy invest_responsable_equipe_lecture on public.invest_responsable_equipe
  for select to authenticated using ((select public.invest_est_membre()));
create policy profero_collaborateurs_seulement on public.invest_responsable_equipe
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

create policy invest_responsable_equipe_historique_lecture on public.invest_responsable_equipe_historique
  for select to authenticated using ((select public.invest_est_membre()));
create policy profero_collaborateurs_seulement on public.invest_responsable_equipe_historique
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

revoke all on public.invest_responsable_equipe from public, anon, authenticated;
revoke all on public.invest_responsable_equipe_historique from public, anon, authenticated;
grant select on public.invest_responsable_equipe to authenticated;
grant select on public.invest_responsable_equipe_historique to authenticated;

-- 3. Écriture : admin, super admin ou direction seulement --------------------------
create or replace function public.invest_designer_responsable_equipe(p_utilisateur_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role   text;
  v_moi    uuid;
  v_ancien uuid;
  v_ok     boolean;
begin
  -- 1. Contrôle AVANT toute lecture : collaborateur actif, rôle Invest admin / super admin / direction.
  v_role := lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'));
  if not coalesce(public.est_collaborateur_actif(), false) or v_role not in ('admin', 'super_admin', 'direction') then
    raise exception 'Seuls un administrateur ou la direction désignent le responsable d''équipe.' using errcode = '42501';
  end if;
  select u.id into v_moi from public.utilisateurs u
  where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true
  limit 1;
  if v_moi is null then
    raise exception 'Seuls un administrateur ou la direction désignent le responsable d''équipe.' using errcode = '42501';
  end if;

  -- 2. La personne désignée : collaborateur actif de la branche Invest.
  if p_utilisateur_id is null then
    raise exception 'Choisissez la personne à désigner.' using errcode = '22023';
  end if;
  select coalesce(u.actif, false) = true and u.branches::text ilike '%invest%' into v_ok
  from public.utilisateurs u where u.id = p_utilisateur_id;
  if not coalesce(v_ok, false) then
    raise exception 'Cette personne n''est pas un collaborateur Invest actif.' using errcode = '22023';
  end if;

  -- 3. Écriture (verrou sur la ligne du réglage : deux désignations simultanées se suivent).
  select r.utilisateur_id into v_ancien from public.invest_responsable_equipe r where r.id for update;
  if v_ancien is not distinct from p_utilisateur_id then
    return jsonb_build_object('modifie', false, 'utilisateur_id', p_utilisateur_id);
  end if;
  insert into public.invest_responsable_equipe as r (id, utilisateur_id, modifie_le, modifie_par_id)
  values (true, p_utilisateur_id, now(), v_moi)
  on conflict (id) do update set utilisateur_id = excluded.utilisateur_id, modifie_le = excluded.modifie_le, modifie_par_id = excluded.modifie_par_id;
  insert into public.invest_responsable_equipe_historique (ancien_utilisateur_id, nouveau_utilisateur_id, modifie_par_id)
  values (v_ancien, p_utilisateur_id, v_moi);
  return jsonb_build_object('modifie', true, 'utilisateur_id', p_utilisateur_id);
end;
$$;
comment on function public.invest_designer_responsable_equipe(uuid) is
  'Désigne le responsable d''équipe Invest (une personne). Admin, super admin ou direction seulement (même règle que la validation des opportunités). Écrit le réglage et l''historique ; n''écrit dans aucune autre table.';
revoke all on function public.invest_designer_responsable_equipe(uuid) from public, anon;
grant execute on function public.invest_designer_responsable_equipe(uuid) to authenticated;

-- 4. Lecture : collaborateurs Invest actifs ----------------------------------------
create or replace function public.invest_responsable_equipe_lire()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_res  jsonb;
begin
  if not (coalesce(public.est_collaborateur_actif(), false) and coalesce(public.invest_est_membre(), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  v_role := lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'));

  select jsonb_build_object(
    'peut_modifier', v_role in ('admin', 'super_admin', 'direction'),
    'responsable', (
      select jsonb_build_object(
        'utilisateur_id', r.utilisateur_id,
        'nom', u.nom,
        'actif', coalesce(u.actif, false) = true and coalesce(u.branches::text ilike '%invest%', false),
        'modifie_le', r.modifie_le,
        'modifie_par_nom', p.nom)
      from public.invest_responsable_equipe r
      left join public.utilisateurs u on u.id = r.utilisateur_id
      left join public.utilisateurs p on p.id = r.modifie_par_id
      where r.id),
    'historique', coalesce((
      select jsonb_agg(jsonb_build_object(
        'modifie_le', h.modifie_le, 'ancien_nom', a.nom, 'nouveau_nom', n.nom, 'modifie_par_nom', p.nom) order by h.id desc)
      from (select * from public.invest_responsable_equipe_historique order by id desc limit 10) h
      left join public.utilisateurs a on a.id = h.ancien_utilisateur_id
      left join public.utilisateurs n on n.id = h.nouveau_utilisateur_id
      left join public.utilisateurs p on p.id = h.modifie_par_id), '[]'::jsonb)
  ) into v_res;
  return v_res;
end;
$$;
comment on function public.invest_responsable_equipe_lire() is
  'Responsable d''équipe Invest pour l''écran et la tâche 11b : personne désignée (identifiant, nom, encore active), date, auteur, 10 derniers changements, peut_modifier. Collaborateurs Invest actifs seulement ; ni e-mail ni rôle.';
revoke all on function public.invest_responsable_equipe_lire() from public, anon;
grant execute on function public.invest_responsable_equipe_lire() to authenticated;

-- 5. Candidats du sélecteur : pour ceux qui peuvent modifier -----------------------
create or replace function public.invest_responsable_equipe_candidats()
returns table (id uuid, nom text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  v_role := lower(replace(coalesce(public.invest_role_courant(), ''), ' ', '_'));
  if not coalesce(public.est_collaborateur_actif(), false) or v_role not in ('admin', 'super_admin', 'direction') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return query
    select u.id, u.nom from public.utilisateurs u
    where coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'
    order by u.nom;
end;
$$;
comment on function public.invest_responsable_equipe_candidats() is
  'Collaborateurs Invest actifs (identifiant, nom) proposés au sélecteur « Responsable d''équipe ». Admin, super admin ou direction seulement.';
revoke all on function public.invest_responsable_equipe_candidats() from public, anon;
grant execute on function public.invest_responsable_equipe_candidats() to authenticated;
