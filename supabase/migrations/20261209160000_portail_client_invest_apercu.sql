-- ============================================================================
-- Portail client Invest v2 — tâche 3 : « Voir comme le client » (aperçu admin).
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : droits).
--
-- CHANGEMENT (purement additif : une fonction, rien d'autre)
--   public.portail_apercu_client(p_client_id uuid) -> jsonb
--   Renvoie EXACTEMENT ce que le client voit dans /espace-client, pour l'aperçu
--   en lecture seule de la fiche client du bureau.
--
-- QUI PEUT L'APPELER
--   Un collaborateur actif dont le rôle est « admin » (public.is_admin(), même
--   règle que la gestion des comptes portail, ET public.est_collaborateur_actif()).
--   Tout autre appelant (commercial, comptable, ouvrier, client du portail,
--   visiteur anonyme) reçoit « Accès refusé » (42501). anon n'a pas le droit
--   d'exécution.
--
-- COMMENT ELLE LIT : AUCUN RECALCUL
--   La fonction ne reprend aucun filtre. Après le contrôle admin, elle se place,
--   le temps de la lecture, dans l'identité du compte portail actif du client
--   (claims du jeton : sub = compte du client, profero_population =
--   client_invest), puis lit les MÊMES vues portail_* et appelle les MÊMES
--   fonctions (portail_donnees_dossier, portail_pieces_demandees) que l'écran
--   du client, avec les mêmes colonnes et le même ordre. portail_client_id()
--   renvoie donc le client simulé, comme pour le client lui-même : toute règle
--   de visibilité modifiée plus tard dans les vues s'applique aussi à l'aperçu.
--   L'identité de l'admin est rétablie avant le retour.
--   Un client sans compte portail actif ne voit rien : la fonction le dit
--   (compte_portail = false) au lieu de montrer un écran vide.
--
-- ÉCRITURE IMPOSSIBLE
--   Fonction STABLE : PL/pgSQL refuse tout INSERT / UPDATE / DELETE dans une
--   fonction non volatile, et PostgREST l'exécute dans une transaction en
--   lecture seule. Elle n'appelle aucune fonction d'écriture du portail
--   (portail_enregistrer_reponse, portail_maj_telephone) et n'écrit jamais dans
--   invest_dossier_etapes (audit « SECURITY DEFINER » de CLAUDE.md).
--
-- JOURNAL DE CONSULTATION : aucune table d'audit adaptée n'existe ; rien n'est
-- journalisé (signalé dans le compte rendu de la tâche 3).
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_apercu_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-apercu.mjs
-- ============================================================================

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
      select v.id, v.dossier_id, v.etape, v.statut, v.date_debut, v.date_fin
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
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* sous l''identité du compte portail du client. Tâche 3 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
