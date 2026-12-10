-- Retour arrière de la migration 20261210190000_portail_client_invest_reponse_proposition.sql
-- (tâche 10 du projet portail-client-invest : réponse du client à une proposition).
-- À n'exécuter que sur décision explicite. Ordre :
--   1. sauvegarde datée des réponses déjà données (table qui reçoit profero_collaborateurs_seulement) ;
--   2. vue bureau supprimée ; vue client remise dans sa version de la tâche 9a (sans les colonnes de réponse) ;
--   3. fonction de réponse, index, déclencheur, contraintes, colonnes et fonctions d'aide supprimés ;
--   4. portail_apercu_client remise dans sa version de la tâche 9b.
-- Les tâches conseiller déjà créées (invest_mission_actions, source_module = 'portail_reponse_proposition')
-- restent : ce sont des tâches ordinaires du bureau ; seul leur index d'unicité est retiré.
begin;

-- 1. Sauvegarde (avant toute suppression)
create table if not exists public.invest_opportunite_envois_reponses_sauvegarde_20261210 as
  select e.id, e.client_id, e.opportunite_id, e.reponse, e.reponse_motif, e.reponse_texte, e.repondu_le, e.reponse_tache_id, now() as sauvegarde_le
  from public.invest_opportunite_envois e where e.reponse is not null;
alter table public.invest_opportunite_envois_reponses_sauvegarde_20261210 enable row level security;
drop policy if exists profero_collaborateurs_seulement on public.invest_opportunite_envois_reponses_sauvegarde_20261210;
create policy profero_collaborateurs_seulement on public.invest_opportunite_envois_reponses_sauvegarde_20261210 as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on public.invest_opportunite_envois_reponses_sauvegarde_20261210 from public, anon, authenticated;

-- 2. Vues : bureau supprimée, client remise à la version de la tâche 9a (migration 20261210150000)
drop view if exists public.invest_opportunite_envois_suivi;
drop view public.portail_propositions;
create view public.portail_propositions with (security_barrier = true) as
  select
    e.id,
    e.envoye_le,
    case when jsonb_typeof(v.donnees_publiques -> 'titre') = 'string' then nullif(btrim(v.donnees_publiques ->> 'titre'), '') end as titre,
    case when jsonb_typeof(v.donnees_publiques -> 'accroche') = 'string' then nullif(btrim(v.donnees_publiques ->> 'accroche'), '') end as accroche,
    case when jsonb_typeof(v.donnees_publiques -> 'description') = 'string' then nullif(btrim(v.donnees_publiques ->> 'description'), '') end as description,
    case when jsonb_typeof(v.donnees_publiques -> 'strategie') = 'string' then nullif(btrim(v.donnees_publiques ->> 'strategie'), '') end as strategie,
    case when jsonb_typeof(v.donnees_publiques -> 'ville') = 'string' then nullif(btrim(v.donnees_publiques ->> 'ville'), '') end as ville,
    case when jsonb_typeof(v.donnees_publiques -> 'secteur') = 'string' then nullif(btrim(v.donnees_publiques ->> 'secteur'), '') end as secteur,
    case when nullif(btrim(b.adresse), '') is not null
          and exists (select 1 from public.invest_dossiers d
                      where d.client_id = e.client_id
                        and d.lettre_mission_statut = 'signee'
                        and coalesce(d.statut, '') not in ('clos', 'abandonne'))
         then concat_ws(', ', btrim(b.adresse), nullif(btrim(concat_ws(' ', nullif(btrim(b.code_postal), ''), nullif(btrim(b.ville), ''))), '')) end as adresse,
    (select coalesce(jsonb_agg(to_jsonb(btrim(t.x #>> '{}')) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'points_forts') = 'array' then v.donnees_publiques -> 'points_forts' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'string' and btrim(t.x #>> '{}') <> '') as points_forts,
    (select coalesce(jsonb_agg(jsonb_build_object('libelle', t.x ->> 'libelle', 'texte', t.x ->> 'texte', 'nature', t.x ->> 'nature') order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'indicateurs') = 'array' then v.donnees_publiques -> 'indicateurs' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'object') as indicateurs,
    (select coalesce(jsonb_agg(jsonb_build_object('libelle', t.x ->> 'libelle', 'texte', t.x ->> 'texte', 'nature', t.x ->> 'nature', 'aConfirmer', (t.x -> 'aConfirmer') = 'true'::jsonb) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'financement') = 'array' then v.donnees_publiques -> 'financement' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'object' and coalesce(t.x ->> 'libelle', '') !~* 'honoraire') as financement,
    (select coalesce(jsonb_agg(jsonb_build_object('libelle', t.x ->> 'libelle', 'type', t.x ->> 'type', 'loyer', t.x ->> 'loyer', 'nature', t.x ->> 'nature', 'aConfirmer', (t.x -> 'aConfirmer') = 'true'::jsonb) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'logements') = 'array' then v.donnees_publiques -> 'logements' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'object') as logements,
    (select coalesce(jsonb_agg(to_jsonb(btrim(t.x #>> '{}')) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'risques') = 'array' then v.donnees_publiques -> 'risques' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'string' and btrim(t.x #>> '{}') <> '') as risques,
    (select coalesce(jsonb_agg(to_jsonb(btrim(t.x #>> '{}')) order by t.n), '[]'::jsonb)
       from jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'mentions') = 'array' then v.donnees_publiques -> 'mentions' else '[]'::jsonb end) with ordinality t(x, n)
      where jsonb_typeof(t.x) = 'string' and btrim(t.x #>> '{}') <> '') as mentions,
    v.valide_jusquau
  from public.invest_opportunite_envois e
  join public.invest_opportunite_versions v on v.id = e.version_id
  join public.invest_opportunites o on o.id = e.opportunite_id
  join public.invest_biens b on b.id = o.bien_id
  where e.statut = 'envoyee'
    and v.validee_le is not null
    and e.client_id = (select public.portail_client_id());
comment on view public.portail_propositions is
  'Espace client : propositions d''investissement envoyées au client connecté (portail_client_id()), contenu de la version VALIDÉE envoyée, champ par champ. Adresse exacte seulement sous mission signée. Jamais le vendeur, l''agence, l''annonce, le prix d''acquisition, les honoraires, les notes. Tâche 9 du projet portail-client-invest.';

revoke all on public.portail_propositions from public, anon, authenticated;
grant select on public.portail_propositions to authenticated;

-- 3. Écriture du client et colonnes de réponse
drop function if exists public.portail_repondre_proposition(uuid, text, text, text);
drop index if exists public.invest_mission_actions_une_par_reponse;
drop trigger if exists invest_opportunite_envois_reponse_figee on public.invest_opportunite_envois;
drop function if exists public.invest_opportunite_envois_reponse_figee();
drop index if exists public.invest_opportunite_envois_une_tache;
alter table public.invest_opportunite_envois
  drop constraint if exists invest_opportunite_envois_reponse_valeur,
  drop constraint if exists invest_opportunite_envois_reponse_datee,
  drop constraint if exists invest_opportunite_envois_reponse_dans_delai,
  drop constraint if exists invest_opportunite_envois_reponse_motif_exige,
  drop constraint if exists invest_opportunite_envois_reponse_motif_valeur,
  drop constraint if exists invest_opportunite_envois_reponse_texte_controle,
  drop constraint if exists invest_opportunite_envois_reponse_autre_precision,
  drop column if exists reponse,
  drop column if exists reponse_motif,
  drop column if exists reponse_texte,
  drop column if exists repondu_le,
  drop column if exists reponse_tache_id;
drop function if exists public.invest_etat_reponse_envoi(text, text, timestamptz, timestamptz);
drop function if exists public.invest_reponse_texte_probleme(text);

-- 4. Aperçu « Voir comme le client » : version de la tâche 9b (migration 20261210170000)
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
    'memorandums', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoi_id), '[]'::jsonb) from (
      select v.envoi_id, v.version_numero, v.date_version, v.contenu
      from public.portail_memorandums v) x),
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
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes, critères de recherche, biens sélectionnés, propositions d''investissement et leurs mémorandums compris) sous l''identité du compte portail du client. Tâches 3, 5b, 6, 7, 8, 9 et 9b du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;

commit;
