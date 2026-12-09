-- ============================================================================
-- Portail client Invest v2 — tâche 5b : « Nous avons besoin de vous » quand le
-- bureau indique que l'étape attend le client.
-- Projet : docs/projets/portail-client-invest.md (arrêt droits : accord de
-- Matthieu du 09/12/2026, limité à la vue portail_etapes et à l'aperçu admin).
--
-- CONSTAT
--   Le bureau dit qui doit agir sur une étape de dossier dans la colonne
--   interne invest_dossier_etapes.balle (client, profero, banque, notaire,
--   tiers ; renseignée seulement pour une étape en cours, en attente ou
--   bloquée). La vue client portail_etapes ne la montrait pas : sans tâche ni
--   pièce visible, le client lisait « Votre conseiller s'en occupe » même quand
--   le bureau attendait un retour de sa part.
--
-- CHANGEMENT (aucune donnée lue en écriture, modifiée ni supprimée)
--   1. public.portail_etapes — mêmes colonnes, même ordre, même filtre, même
--      security_barrier, même propriétaire et mêmes droits ; UNE colonne
--      ajoutée à la fin :
--        client_doit_agir boolean = (balle = 'client'), faux sinon (jamais nul).
--      Le mot interne et ses autres valeurs (profero, banque, notaire, tiers),
--      le collaborateur désigné (balle_utilisateur_id) et le libellé du tiers
--      (balle_tiers_libelle) ne sortent JAMAIS de la base : seul ce booléen est
--      calculé dans la vue.
--   2. public.portail_apercu_client — même fonction (définition de la
--      migration 20261209210000, identique à celle en service), avec la
--      nouvelle colonne dans la section « etapes », comme l'écran du client.
--      Toujours réservée aux administrateurs, STABLE (lecture seule),
--      search_path vide.
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_client_doit_agir_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-apercu.mjs
--                 node scripts/verif-portail-ou-en-est.mjs
-- ============================================================================

-- 1. Vue client des étapes : indication « vous devez agir » ajoutée à la fin --------
create or replace view public.portail_etapes with (security_barrier = true) as
  select e.id, e.dossier_id, e.etape, e.statut, e.date_debut, e.date_fin,
         coalesce(e.balle = 'client', false) as client_doit_agir
  from public.invest_dossier_etapes e
  join public.invest_dossiers d on d.id = e.dossier_id
  where e.operation_id is null
    and d.portail_visible is true
    and d.client_id = (select public.portail_client_id());
comment on view public.portail_etapes is
  'Espace client : étapes du dossier visible du client connecté (portail_client_id()). client_doit_agir = le bureau attend le client sur cette étape ; jamais la valeur interne ni le collaborateur désigné.';

revoke all on public.portail_etapes from public, anon, authenticated;
grant select on public.portail_etapes to authenticated;

-- 2. Aperçu admin : même écran que le client, indication comprise ---------------------
create or replace function public.portail_apercu_client(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_compte  uuid;
  v_claims  text;
  v_claim   text;
  v_sub     text;
  v_res     jsonb;
begin
  -- 1. Contrôle AVANT toute lecture : administrateur collaborateur actif.
  if not (coalesce(public.is_admin(), false) and coalesce(public.est_collaborateur_actif(), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_client_id is null then
    raise exception 'Client manquant' using errcode = '22023';
  end if;

  -- 2. Compte portail actif du client (même condition que portail_client_id()).
  select c.auth_user_id into v_compte
  from public.invest_portail_comptes c
  where c.client_id = p_client_id and c.statut = 'actif'
  order by c.invite_le
  limit 1;
  if v_compte is null then
    return jsonb_build_object('compte_portail', false);
  end if;

  -- 3. Identité du client, le temps de la lecture (auth.uid() et auth.jwt()
  --    lisent ces réglages ; les deux réglages hérités sont vidés car prioritaires).
  v_claims := current_setting('request.jwt.claims', true);
  v_claim  := current_setting('request.jwt.claim', true);
  v_sub    := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', v_compte, 'role', 'authenticated', 'profero_population', 'client_invest')::text, true);

  -- 4. Lecture : mêmes vues, mêmes colonnes, même ordre que src/Portail/
  --    (PortailClient.jsx, MonDossier.jsx, MesPieces.jsx).
  select jsonb_build_object(
    'compte_portail', true,
    'client', (select to_jsonb(x) from (select v.prenom, v.nom, v.telephone from public.portail_client v limit 1) x),
    'dossiers', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.reference, v.libelle, v.statut, v.date_ouverture, v.lettre_mission_statut, v.lettre_mission_signee_le
      from public.portail_dossier v) x),
    'etapes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.etape, v.statut, v.date_debut, v.date_fin, v.client_doit_agir
      from public.portail_etapes v) x),
    'taches', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.step_label, v.action_title, v.status, v.due_date, v.completed_at
      from public.portail_taches v) x),
    'documents', (select coalesce(jsonb_agg(to_jsonb(x) order by x.partage_le desc), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.libelle, v.partage_le
      from public.portail_documents v) x),
    'evenements', (select coalesce(jsonb_agg(to_jsonb(x) order by x.survenu_le desc), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.type, v.resume, v.survenu_le
      from public.portail_evenements v order by v.survenu_le desc limit 10) x),
    'conseiller', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.nom_complet, v.photo, v.telephone, v.whatsapp, v.lien_rdv
      from public.portail_conseiller v) x),
    'reponses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.section, v.statut, v.donnees, v.soumis_le, v.traite_le, v.note_traitement, v.modifie_le
      from public.portail_reponses v) x),
    'donnees_dossier', public.portail_donnees_dossier(),
    'pieces_demandees', public.portail_pieces_demandees(),
    'depots', (select coalesce(jsonb_agg(to_jsonb(x) order by x.depose_le desc), '[]'::jsonb) from (
      select v.id, v.piece_cle, v.libelle, v.nom_fichier, v.taille, v.statut, v.depose_le, v.motif
      from public.portail_depots v) x)
  ) into v_res;

  -- 5. Identité de l'appelant rétablie.
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim', coalesce(v_claim, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_res;
end;
$$;

comment on function public.portail_apercu_client(uuid) is
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller et indication « vous devez agir » des étapes comprises) sous l''identité du compte portail du client. Tâches 3, 5b et 6 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
