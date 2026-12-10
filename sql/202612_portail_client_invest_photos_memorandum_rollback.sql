-- Retour arrière de la migration 20261210170000_portail_client_invest_photos_memorandum.sql
-- (tâche 9b du projet portail-client-invest : photos et mémorandum dans l'espace client).
-- À n'exécuter que sur décision explicite. Ordre :
--   1. sauvegarde datée des mémorandums figés (table qui reçoit profero_collaborateurs_seulement) ;
--   2. suppression de la vue client, des fonctions et de la table ;
--   3. remise de portail_apercu_client dans sa version de la tâche 9a (sans « memorandums »).
-- Les photos du stockage ne sont pas touchées (aucun fichier n'est créé par la tâche 9b).
-- La fonction Edge portail-proposition-photos, si elle a été déployée, se supprime à part.
begin;

-- 1. Sauvegarde (avant toute suppression)
create table if not exists public.invest_opportunite_memorandums_sauvegarde_20261210 as
  select m.*, now() as sauvegarde_le from public.invest_opportunite_memorandums m;
alter table public.invest_opportunite_memorandums_sauvegarde_20261210 enable row level security;
drop policy if exists profero_collaborateurs_seulement on public.invest_opportunite_memorandums_sauvegarde_20261210;
create policy profero_collaborateurs_seulement on public.invest_opportunite_memorandums_sauvegarde_20261210 as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on public.invest_opportunite_memorandums_sauvegarde_20261210 from public, anon, authenticated;

-- 2. Suppression des objets de la tâche 9b
drop view if exists public.portail_memorandums;
drop function if exists public.portail_photos_proposition(uuid);
drop function if exists public.invest_envoi_photos_chemins(uuid);
drop function if exists public.invest_figer_memorandum(uuid, jsonb);
drop function if exists public.invest_memorandum_controle(uuid, jsonb);
drop function if exists public.invest_memo_textes(jsonb);
drop function if exists public.invest_memo_liste_conforme(jsonb, jsonb);
drop function if exists public.invest_memo_ligne_conforme(jsonb, text, jsonb, text);
drop function if exists public.invest_memo_texte_conforme(text, text, numeric);
drop function if exists public.invest_memo_cles(jsonb);
drop function if exists public.invest_memo_norm(text);
drop function if exists public.invest_memo_nature(text);
drop function if exists public.invest_memo_valeur(jsonb);
drop table if exists public.invest_opportunite_memorandums;
drop function if exists public.invest_opportunite_memorandums_fige();

-- 3. Aperçu « Voir comme le client » : version de la tâche 9a (migration 20261210150000)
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
    'biens', (select coalesce(jsonb_agg(to_jsonb(x) order by x.propose_le desc nulls last, x.id), '[]'::jsonb) from (
      select v.id, v.type_bien, v.ville, v.surface, v.prix, v.statut, v.motif_ecart, v.motif_precision, v.propose_le
      from public.portail_biens v) x),
    'propositions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.titre, v.accroche, v.description, v.strategie, v.ville, v.secteur, v.adresse, v.points_forts, v.indicateurs, v.financement, v.logements, v.risques, v.mentions, v.valide_jusquau
      from public.portail_propositions v) x),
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
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes, critères de recherche, biens sélectionnés et propositions d''investissement compris) sous l''identité du compte portail du client. Tâches 3, 5b, 6, 7, 8 et 9 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;

commit;
