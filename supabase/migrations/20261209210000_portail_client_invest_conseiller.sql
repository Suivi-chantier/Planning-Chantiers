-- ============================================================================
-- Portail client Invest v2 — tâches 6 et 6b : carte du conseiller.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : nouvelle
-- ouverture au client).
--
-- CHANGEMENT (purement additif : une table, une vue, une fonction remplacée
-- à l'identique + une clé ; aucune donnée existante lue en écriture, modifiée
-- ni supprimée)
--
--   1. public.invest_conseiller_cartes — ce que le client voit de son
--      conseiller, réglé dans la fiche collaborateur (Réglages Invest →
--      Utilisateurs) : photo, téléphone professionnel, numéro WhatsApp, lien de
--      la page de réservation Google Agenda. Une ligne par collaborateur, au
--      plus. Table dédiée plutôt que des colonnes sur utilisateurs : ses droits
--      sont indépendants de ceux de la table des collaborateurs (rôle, e-mail,
--      accès), et une colonne ajoutée plus tard à utilisateurs ne peut pas
--      apparaître ici.
--      Droits : administrateurs actifs seulement (lecture et écriture), plus la
--      règle RESTRICTIVE profero_collaborateurs_seulement (invariant CLAUDE.md).
--      Le client n'y a AUCUN accès direct.
--
--      Photo : petite image (redimensionnée par le bureau, 320 px) rangée dans
--      la ligne elle-même, au format « data:image/...;base64 ». Choix fait à la
--      place d'un bucket Storage : aucun fichier à exposer, aucun lien signé à
--      fabriquer, aucune fonction Edge à déployer ; la photo n'arrive au client
--      que par la vue portail_conseiller, comme les autres champs publics, et
--      seulement pour SON conseiller. Taille bornée par une contrainte.
--
--      Lien de rendez-vous : page de réservation GOOGLE AGENDA uniquement
--      (https://calendar.app.google/… ou https://calendar.google.com/…), jamais
--      le calendrier iPhone ; contrainte en base. Le rendez-vous téléphonique
--      par défaut se règle dans la page de réservation elle-même (Google).
--
--   2. public.portail_conseiller — vue client (security_barrier, appartient à
--      postgres comme les autres vues portail_*), filtrée sur
--      portail_client_id(). Une ligne au plus : le conseiller du client
--      connecté. Colonnes listées une par une :
--        nom_complet  (utilisateurs.nom, « Prénom Nom » de la fiche)
--        photo, telephone, whatsapp, lien_rdv (invest_conseiller_cartes)
--      JAMAIS : e-mail, rôle, branches, droits, statut, identifiant.
--      Le conseiller est celui du dossier Invest du client (invest_dossiers.
--      conseiller_id, même source que le bureau) : dossier non clos d'abord,
--      sinon le plus récent. Collaborateur désactivé = aucun conseiller
--      présenté. Le champ texte libre invest_clients.conseiller n'est PAS
--      utilisé (rapprochement par nom non fiable).
--
--   3. public.portail_apercu_client — même fonction (définition de la
--      migration 20261209160000, identique à celle en service), avec la clé
--      « conseiller » lue dans la vue portail_conseiller, mêmes colonnes que
--      l'écran du client. Toujours réservée aux administrateurs, STABLE
--      (lecture seule).
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_conseiller_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-conseiller.mjs
--                 node scripts/verif-portail-apercu.mjs
-- ============================================================================

-- 1. Fiche « carte du conseiller » ---------------------------------------------
create table public.invest_conseiller_cartes (
  utilisateur_id uuid primary key references public.utilisateurs(id) on delete cascade,
  photo          text check (photo is null or (length(photo) <= 300000
                   and photo ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$')),
  telephone_pro  text check (telephone_pro is null or telephone_pro ~ '^\+?[0-9][0-9 .]{8,18}[0-9]$'),
  whatsapp       text check (whatsapp is null or whatsapp ~ '^[1-9][0-9]{7,14}$'),
  lien_rdv       text check (lien_rdv is null or (length(lien_rdv) <= 500
                   and lien_rdv ~ '^https://(calendar\.app\.google|calendar\.google\.com)/[^[:space:]<>"'']+$')),
  modifie_le     timestamptz not null default now(),
  modifie_par_id uuid references public.utilisateurs(id) on delete set null
);
comment on table public.invest_conseiller_cartes is
  'Carte du conseiller montrée au client dans son espace (photo, téléphone pro, WhatsApp, page de réservation Google Agenda). Réglée par un administrateur dans la fiche collaborateur. Tâches 6 et 6b du projet portail-client-invest.';

alter table public.invest_conseiller_cartes enable row level security;
create policy invest_conseiller_cartes_admin on public.invest_conseiller_cartes
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy profero_collaborateurs_seulement on public.invest_conseiller_cartes
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on public.invest_conseiller_cartes from public, anon, authenticated;
grant select, insert, update, delete on public.invest_conseiller_cartes to authenticated;

-- 2. Vue client : le conseiller du client connecté, champs publics seulement ----
create view public.portail_conseiller with (security_barrier = true) as
  select u.nom as nom_complet, k.photo, k.telephone_pro as telephone, k.whatsapp, k.lien_rdv
  from (
    select d.conseiller_id
    from public.invest_dossiers d
    where d.client_id = (select public.portail_client_id())
    order by coalesce(d.statut in ('clos', 'abandonne'), false), d.date_ouverture desc nulls last, d.created_at desc
    limit 1
  ) choix
  join public.utilisateurs u on u.id = choix.conseiller_id and u.actif is true
  left join public.invest_conseiller_cartes k on k.utilisateur_id = u.id;
comment on view public.portail_conseiller is
  'Espace client : le conseiller du client connecté (portail_client_id()) — nom, photo, téléphone pro, WhatsApp, lien de réservation. Jamais l''e-mail, le rôle ni les droits.';

revoke all on public.portail_conseiller from public, anon, authenticated;
grant select on public.portail_conseiller to authenticated;

-- 3. Aperçu admin : même écran que le client, carte du conseiller comprise ------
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
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller comprise) sous l''identité du compte portail du client. Tâches 3 et 6 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
