-- ============================================================================
-- Portail client Invest v2 — tâche 7 : critères de recherche visibles, en
-- lecture seule.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : nouvelle
-- ouverture au client, à montrer à Matthieu avant application).
--
-- OÙ SONT LES CRITÈRES
--   Fiche client du bureau, carte « Dossier investisseur » (src/Invest/CRM.jsx,
--   ClientStrategyCard) : colonne invest_clients.budget et champ JSON
--   invest_clients.strategie_data. C'est aussi la source unique du budget dans
--   le bureau (besoinClient() de src/Invest/crm/avancementVue.mjs, repris par la
--   fiche mission : « Repris de la fiche client »). Le questionnaire du dossier
--   (invest_dossiers.questionnaire_data, section « Objectifs ») n'est PAS lu :
--   une seule source par chiffre.
--
-- CHANGEMENT (aucune table créée ni modifiée ; aucune donnée lue en écriture,
-- modifiée ni supprimée)
--   1. public.portail_recherche — vue client (security_barrier, appartient à
--      postgres comme les autres vues portail_*), filtrée sur
--      portail_client_id(). Une ligne au plus : la fiche du client connecté.
--      Colonnes listées une par une, chacune extraite d'UNE clé du JSON (le JSON
--      lui-même ne sort jamais) :
--        budget          strategie_data.budget_max, sinon invest_clients.budget
--                        (même règle que besoinClient() du bureau) ; nombre > 0
--        apport          strategie_data.apport (« Apport disponible ») ; > 0
--        rendement_vise  strategie_data.rendement_min (« Rendement min (%) ») ; > 0
--        zones           strategie_data.zones (« Zones recherchées »), texte
--        strategie       strategie_data.objectif, seulement une valeur de la
--                        liste du bureau (Cash-flow, Patrimoine, Fiscalité,
--                        Revente à terme, Diversification, Premier
--                        investissement) : un texte libre n'est jamais montré
--        travaux_acceptes strategie_data.travaux_acceptes, seulement une valeur
--                        de la liste (Léger, Moyen, Lourd, Création de lots,
--                        À éviter) ; « À préciser » = non renseigné
--      Un nombre illisible, nul ou négatif, un texte vide = NULL (le client ne
--      voit jamais « 0 € »).
--      JAMAIS : remarques (« Freins / remarques »), urgence, fiscalité cible,
--      honoraires estimés, responsable, prospect d'origine, liste des pièces,
--      prochaine étape CRM, notes rapides, niveau, source, statut, conseiller
--      (texte), e-mail, téléphone, ni le JSON strategie_data entier.
--   2. public.portail_apercu_client — même fonction (définition de la
--      migration 20261209220000, identique à celle en service, version
--      20261209182731), avec la clé « recherche » lue dans la vue
--      portail_recherche, mêmes colonnes que l'écran du client. Toujours
--      réservée aux administrateurs, STABLE (lecture seule), search_path vide.
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_recherche_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-recherche.mjs
--                 node scripts/verif-portail-apercu.mjs
-- ============================================================================

-- 1. Vue client : critères de recherche du client connecté, champs présentables seulement ----
create view public.portail_recherche with (security_barrier = true) as
  select
    coalesce(
      case when jsonb_typeof(c.strategie_data -> 'budget_max') in ('number', 'string')
            and (c.strategie_data ->> 'budget_max') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$'
           then nullif((c.strategie_data ->> 'budget_max')::numeric, 0) end,
      case when c.budget > 0 then c.budget end) as budget,
    case when jsonb_typeof(c.strategie_data -> 'apport') in ('number', 'string')
          and (c.strategie_data ->> 'apport') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$'
         then nullif((c.strategie_data ->> 'apport')::numeric, 0) end as apport,
    case when jsonb_typeof(c.strategie_data -> 'rendement_min') in ('number', 'string')
          and (c.strategie_data ->> 'rendement_min') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$'
         then nullif((c.strategie_data ->> 'rendement_min')::numeric, 0) end as rendement_vise,
    case when jsonb_typeof(c.strategie_data -> 'zones') = 'string'
         then nullif(left(btrim(c.strategie_data ->> 'zones'), 200), '') end as zones,
    case when (c.strategie_data ->> 'objectif') in ('Cash-flow', 'Patrimoine', 'Fiscalité', 'Revente à terme', 'Diversification', 'Premier investissement')
         then c.strategie_data ->> 'objectif' end as strategie,
    case when (c.strategie_data ->> 'travaux_acceptes') in ('Léger', 'Moyen', 'Lourd', 'Création de lots', 'À éviter')
         then c.strategie_data ->> 'travaux_acceptes' end as travaux_acceptes
  from public.invest_clients c
  where c.id = (select public.portail_client_id());
comment on view public.portail_recherche is
  'Espace client : critères de recherche du client connecté (portail_client_id()), en lecture seule — budget, apport, rendement visé, zones, stratégie, travaux acceptés. Jamais les remarques, l''urgence, les honoraires ni le JSON strategie_data. Tâche 7 du projet portail-client-invest.';

revoke all on public.portail_recherche from public, anon, authenticated;
grant select on public.portail_recherche to authenticated;

-- 2. Aperçu admin : même écran que le client, critères de recherche compris -----------------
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
    'recherche', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.budget, v.apport, v.rendement_vise, v.zones, v.strategie, v.travaux_acceptes
      from public.portail_recherche v) x),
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
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes et critères de recherche compris) sous l''identité du compte portail du client. Tâches 3, 5b, 6 et 7 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
