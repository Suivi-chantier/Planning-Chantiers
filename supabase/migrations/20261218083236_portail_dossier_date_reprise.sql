-- ============================================================================
-- Projet CRM frise 4 phases — tâche 3c : portail client « en pause » + date de
-- reprise prévue d'un dossier décalé.
-- Projet : docs/projets/crm-frise-4-phases.md (arrêt droits : accord de
-- Matthieu du 17/12/2026, « Oui, ajoute la date de reprise au portail »,
-- limité à la seule date de reprise, sans le motif, dans la vue
-- portail_dossier et l'aperçu admin portail_apercu_client).
--
-- CONSTAT
--   La tâche 3b (migration 20261217150458) permet de décaler un dossier :
--   statut « suspendu », date de reprise prévue, motif, auteur. Le client lit
--   déjà « Votre accompagnement est en pause » mais pas la date de reprise.
--
-- CHANGEMENT (aucune donnée écrite, modifiée ni supprimée)
--   1. public.portail_dossier — mêmes colonnes, même ordre, même filtre, même
--      security_barrier, même propriétaire et mêmes droits ; UNE colonne
--      ajoutée à la fin :
--        date_reprise_prevue date = la date de reprise du décalage EN COURS
--        (dossier suspendu, décalé après sa dernière reprise), nulle sinon.
--      Même règle que l'écran du bureau (etatDecalage, decalageDossier.mjs) :
--      la date d'un décalage déjà repris n'est jamais montrée. Le motif,
--      l'auteur et les dates de décalage / reprise ne sortent JAMAIS de la
--      base : seule la date de reprise est calculée dans la vue.
--   2. public.portail_apercu_client — même fonction (définition de la
--      migration 20261210220000, identique à celle en service), avec la
--      nouvelle colonne dans la section « dossiers », comme l'écran du client.
--      Toujours réservée aux administrateurs, STABLE (lecture seule),
--      SECURITY DEFINER, search_path vide, mêmes droits.
--
-- RETOUR ARRIÈRE : sql/202612_portail_dossier_date_reprise_rollback.sql
-- VERSION EN BASE : 20261218083236 (portail_dossier_date_reprise)
-- VÉRIFICATION  : node scripts/verif-portail-date-reprise.mjs
--                 node scripts/verif-crm-decalage.mjs
-- ============================================================================

-- 1. Vue client des dossiers : date de reprise du décalage en cours, ajoutée à la fin --------
create or replace view public.portail_dossier with (security_barrier = true) as
  select d.id, d.reference, d.libelle, d.type_mission, d.statut, d.date_ouverture,
         d.lettre_mission_statut, d.lettre_mission_signee_le,
         case when d.statut = 'suspendu'
               and d.decale_le is not null
               and (d.repris_le is null or d.decale_le > d.repris_le)
              then d.date_reprise_prevue end as date_reprise_prevue
  from public.invest_dossiers d
  where d.portail_visible is true
    and d.client_id = (select public.portail_client_id());

revoke all on public.portail_dossier from public, anon, authenticated;
grant select on public.portail_dossier to authenticated;

-- 2. Aperçu admin : même écran que le client, date de reprise comprise ------------------------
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
  if not (coalesce(public.is_admin(), false) and coalesce(public.est_collaborateur_actif(), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_client_id is null then
    raise exception 'Client manquant' using errcode = '22023';
  end if;

  select c.auth_user_id into v_compte
  from public.invest_portail_comptes c
  where c.client_id = p_client_id and c.statut = 'actif'
  order by c.invite_le
  limit 1;
  if v_compte is null then
    return jsonb_build_object('compte_portail', false);
  end if;

  v_claims := current_setting('request.jwt.claims', true);
  v_claim  := current_setting('request.jwt.claim', true);
  v_sub    := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', v_compte, 'role', 'authenticated', 'profero_population', 'client_invest')::text, true);

  select jsonb_build_object(
    'compte_portail', true,
    'client', (select to_jsonb(x) from (select v.prenom, v.nom, v.telephone from public.portail_client v limit 1) x),
    'dossiers', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.reference, v.libelle, v.statut, v.date_ouverture, v.lettre_mission_statut, v.lettre_mission_signee_le, v.date_reprise_prevue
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
    'biens', (select coalesce(jsonb_agg(to_jsonb(x) order by x.propose_le desc nulls last, x.id), '[]'::jsonb) from (
      select v.id, v.type_bien, v.ville, v.surface, v.prix, v.statut, v.motif_ecart, v.motif_precision, v.propose_le
      from public.portail_biens v) x),
    'propositions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.titre, v.accroche, v.description, v.strategie, v.ville, v.secteur, v.adresse, v.points_forts, v.indicateurs, v.financement, v.logements, v.risques, v.mentions, v.valide_jusquau, v.repondre_avant, v.etat_reponse, v.reponse, v.reponse_motif, v.reponse_texte, v.repondu_le
      from public.portail_propositions v) x),
    'memorandums', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoi_id), '[]'::jsonb) from (
      select v.envoi_id, v.version_numero, v.date_version, v.contenu
      from public.portail_memorandums v) x),
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.auteur, v.auteur_nom, v.texte, v.lu_client_le
      from public.portail_messages v order by v.envoye_le desc, v.id desc limit 200) x),
    'reponses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.section, v.statut, v.donnees, v.soumis_le, v.traite_le, v.note_traitement, v.modifie_le
      from public.portail_reponses v) x),
    'donnees_dossier', public.portail_donnees_dossier(),
    'pieces_demandees', public.portail_pieces_demandees(),
    'depots', (select coalesce(jsonb_agg(to_jsonb(x) order by x.depose_le desc), '[]'::jsonb) from (
      select v.id, v.piece_cle, v.libelle, v.nom_fichier, v.taille, v.statut, v.depose_le, v.motif
      from public.portail_depots v) x)
  ) into v_res;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim', coalesce(v_claim, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_res;
end;
$$;

comment on function public.portail_apercu_client(uuid) is
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes, critères de recherche, biens sélectionnés, propositions d''investissement avec l''état de la réponse, mémorandums, fil de messages, date de reprise d''un dossier décalé compris) sous l''identité du compte portail du client. Ne marque aucun message comme lu. Tâches 3, 5b, 6, 7, 8, 9, 9b, 10 et 12 du projet portail-client-invest ; tâche 3c du projet crm-frise-4-phases.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
