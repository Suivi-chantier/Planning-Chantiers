-- ============================================================================
-- Portail client Invest v2 — tâche 9a : envoi d'une opportunité VALIDÉE à un
-- client ; carte « Vos propositions d'investissement » de l'espace client.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : nouvelle
-- table, nouvelles fonctions SECURITY DEFINER et nouvelle ouverture au client,
-- à montrer à Matthieu avant application).
--
-- SOURCE DES CHIFFRES (règle « même chiffre = même service »)
--   Les chiffres montrés au client sont ceux FIGÉS dans la version validée,
--   colonne invest_opportunite_versions.donnees_publiques : la liste blanche
--   construite à la validation par src/Invest/opportunites/supports/donneesPubliques.mjs
--   (même module que la fiche commerciale, le texte de publication et la page
--   publique /o/:jeton). Aucun recalcul : la vue recopie libellé, valeur
--   affichée et nature, champ par champ.
--
-- CHANGEMENT (purement additif : aucune table, colonne, policy ni donnée
-- existante modifiée ; seule la fonction d'aperçu est redéfinie)
--   1. Table public.invest_opportunite_envois : une ligne par proposition
--      envoyée à un client. Elle FIGE la version envoyée (version_id ; une
--      version validée ne se modifie plus, déclencheur existant
--      invest_opportunite_versions_figee). Colonnes prévues pour la réponse du
--      client (tâche 10) : envoye_le, repondre_avant (= envoyé + 72 heures,
--      vérifié par la base), statut. Les colonnes de réponse elles-mêmes
--      (réponse, motif, date) viendront avec la tâche 10, qui aura sa propre
--      fonction d'écriture et son propre arrêt : les créer ici laisserait des
--      colonnes sans règle ni écriture possible.
--      Policy RESTRICTIVE profero_collaborateurs_seulement + lecture par le
--      bureau (pages Opportunités ou CRM). AUCUNE policy d'écriture : une ligne
--      ne s'écrit QUE par les deux fonctions ci-dessous.
--   2. public.invest_envoyer_opportunite(version, client) — SECURITY DEFINER,
--      search_path vide. Contrôles, dans cet ordre, AVANT toute écriture :
--        - appelant collaborateur actif ayant les pages Opportunités ET CRM
--          (même règle invest_peut_voir que les policies existantes) ;
--        - version VALIDÉE (validee_le renseignée : seuls admin et direction
--          peuvent la poser, déclencheur invest_opportunite_versions_validation),
--          version EN COURS de l'opportunité, non remplacée, non expirée ;
--        - opportunité « validée » ou « en commercialisation », sans écart avec
--          le bien (a_actualiser faux, aucun écart) ;
--        - contenu figé présent (donnees_publiques), sans alerte de
--          confidentialité (mêmes règles que la diffusion, diffusabilite.mjs) ;
--        - client existant, avec un accès actif à l'espace client ;
--        - pas déjà envoyée à ce client (une seule proposition active par
--          opportunité et par client).
--      Écrit l'envoi et un événement « envoi_client » au journal de
--      l'opportunité. N'écrit JAMAIS dans invest_dossier_etapes (aucune
--      table du dossier n'est touchée, aucun déclencheur n'y mène).
--   3. public.invest_retirer_envoi_opportunite(envoi) — SECURITY DEFINER,
--      search_path vide, mêmes droits : retire une proposition envoyée par
--      erreur (statut « retiree », la ligne reste, événement au journal). Le
--      client ne la voit plus.
--   4. public.portail_propositions — vue client (security_barrier, appartient
--      à postgres comme les autres vues portail_*), filtrée sur
--      portail_client_id(), propositions non retirées. Colonnes listées une
--      par une, les listes reconstruites clé par clé :
--        id             identifiant technique de l'envoi
--        envoye_le      date d'envoi
--        titre, accroche, description, strategie, ville, secteur
--                       textes de la version validée
--        adresse        adresse exacte du bien SEULEMENT si le client a un
--                       dossier en cours dont la lettre de mission est signée
--                       (lettre_mission_statut = 'signee', dossier ni clos ni
--                       abandonné) ; sinon vide (le client voit la ville)
--        points_forts   liste de textes
--        indicateurs    [{ libelle, texte, nature }]
--        financement    [{ libelle, texte, nature, aConfirmer }] SANS la ligne
--                       « dont honoraires Profero Invest » (cas douteux pour un
--                       client sous mission : retenu comme interne)
--        logements      [{ libelle, type, loyer, nature, aConfirmer }]
--        risques        liste de textes
--        mentions       liste de textes (dont la mention prévisionnelle)
--        valide_jusquau date de fin de validité de la version
--      JAMAIS : vendeur, agence, lien d'annonce, prix d'acquisition ou négocié,
--      budget travaux, notes, commentaires, journal, référence interne du bien,
--      référence de l'opportunité, coordonnées du support, photos (chemins du
--      stockage), alertes, préparateur, validateur, checklist, empreinte,
--      donnees (résultat complet du calcul), identifiants de la version, de
--      l'opportunité ou du bien.
--   5. public.portail_apercu_client — même fonction (définition en service,
--      version 20261210094348, identique à la migration 20261210120000), avec
--      la clé « propositions » lue dans la vue portail_propositions, mêmes
--      colonnes que l'écran du client. Toujours réservée aux administrateurs,
--      STABLE (lecture seule), search_path vide.
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_propositions_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-propositions.mjs
--                 node scripts/verif-portail-apercu.mjs
-- ============================================================================

-- 1. Table d'envoi ----------------------------------------------------------------------------
create table public.invest_opportunite_envois (
  id              uuid primary key default gen_random_uuid(),
  opportunite_id  uuid not null references public.invest_opportunites(id) on delete restrict,
  version_id      uuid not null references public.invest_opportunite_versions(id) on delete restrict,
  client_id       uuid not null references public.invest_clients(id) on delete cascade,
  statut          text not null default 'envoyee',
  envoye_le       timestamptz not null default now(),
  repondre_avant  timestamptz not null,
  envoye_par      uuid references public.utilisateurs(id) on delete set null,
  retiree_le      timestamptz,
  retiree_par     uuid references public.utilisateurs(id) on delete set null,
  constraint invest_opportunite_envois_statut_valeur check (statut in ('envoyee', 'retiree')),
  constraint invest_opportunite_envois_delai_72h check (repondre_avant = envoye_le + interval '72 hours'),
  constraint invest_opportunite_envois_retrait check ((statut = 'retiree') = (retiree_le is not null))
);
create unique index invest_opportunite_envois_un_actif
  on public.invest_opportunite_envois (client_id, opportunite_id) where statut = 'envoyee';
create index invest_opportunite_envois_opportunite_idx on public.invest_opportunite_envois (opportunite_id);

comment on table public.invest_opportunite_envois is
  'Propositions d''investissement envoyées à un client (espace client). Fige la version validée envoyée. Écriture uniquement par invest_envoyer_opportunite / invest_retirer_envoi_opportunite. Tâche 9 du projet portail-client-invest.';

alter table public.invest_opportunite_envois enable row level security;
create policy profero_collaborateurs_seulement on public.invest_opportunite_envois as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_opportunite_envois_lecture on public.invest_opportunite_envois for select to authenticated
  using ((select public.invest_peut_voir('opportunites')) or (select public.invest_peut_voir('crm')));
revoke all on public.invest_opportunite_envois from public, anon, authenticated;
grant select on public.invest_opportunite_envois to authenticated;

-- 2. Envoi : la base vérifie que la version est validée et que l'appelant est autorisé ----------
create function public.invest_envoyer_opportunite(p_version_id uuid, p_client_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_version  public.invest_opportunite_versions%rowtype;
  v_opp      public.invest_opportunites%rowtype;
  v_auteur   uuid;
  v_envoi    uuid;
  v_maintenant timestamptz := now();
begin
  -- 1. Droits AVANT toute lecture : collaborateur actif, pages Opportunités et CRM.
  if not (coalesce(public.est_collaborateur_actif(), false)
          and coalesce(public.invest_peut_voir('opportunites'), false)
          and coalesce(public.invest_peut_voir('crm'), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_version_id is null or p_client_id is null then
    raise exception 'Envoi refusé : version ou client manquant.' using errcode = '22023';
  end if;

  -- 2. Version et opportunité (verrouillées le temps de l'envoi).
  select * into v_version from public.invest_opportunite_versions where id = p_version_id;
  if not found then
    raise exception 'Envoi refusé : version introuvable.' using errcode = 'P0002';
  end if;
  select * into v_opp from public.invest_opportunites where id = v_version.opportunite_id for update;

  -- 3. Seule une version VALIDÉE, en cours, non expirée peut partir.
  if v_version.validee_le is null then
    raise exception 'Envoi refusé : cette version n''est pas validée.' using errcode = '23514';
  end if;
  if v_version.remplacee_par is not null or v_opp.version_courante_id is distinct from v_version.id then
    raise exception 'Envoi refusé : cette version n''est plus la version en cours de l''opportunité.' using errcode = '23514';
  end if;
  if v_version.valide_jusquau is null or v_version.valide_jusquau < current_date then
    raise exception 'Envoi refusé : la version validée a expiré ; validez une nouvelle version.' using errcode = '23514';
  end if;
  if v_opp.statut not in ('validee', 'en_commercialisation') then
    raise exception 'Envoi refusé : l''opportunité n''est ni validée ni en commercialisation.' using errcode = '23514';
  end if;
  if v_opp.a_actualiser or jsonb_array_length(coalesce(v_opp.ecarts, '[]'::jsonb)) > 0 then
    raise exception 'Envoi refusé : l''opportunité est à actualiser (le bien a changé depuis la validation).' using errcode = '23514';
  end if;
  if jsonb_typeof(v_version.donnees_publiques) is distinct from 'object' or v_version.donnees_publiques = '{}'::jsonb then
    raise exception 'Envoi refusé : cette version n''a pas de contenu figé ; validez une nouvelle version.' using errcode = '23514';
  end if;
  if jsonb_typeof(v_version.donnees_publiques -> 'alertes') = 'array' and jsonb_array_length(v_version.donnees_publiques -> 'alertes') > 0 then
    raise exception 'Envoi refusé : une donnée confidentielle a été détectée dans les textes de la version.' using errcode = '23514';
  end if;

  -- 4. Client : existant, avec un accès actif à l'espace client.
  if not exists (select 1 from public.invest_clients c where c.id = p_client_id) then
    raise exception 'Envoi refusé : client introuvable.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.invest_portail_comptes pc where pc.client_id = p_client_id and pc.statut = 'actif') then
    raise exception 'Envoi refusé : ce client n''a pas d''accès actif à son espace client.' using errcode = '23514';
  end if;
  if exists (select 1 from public.invest_opportunite_envois e
             where e.client_id = p_client_id and e.opportunite_id = v_opp.id and e.statut = 'envoyee') then
    raise exception 'Envoi refusé : cette opportunité a déjà été envoyée à ce client.' using errcode = '23505';
  end if;

  -- 5. Écriture : l'envoi (version figée), puis le journal de l'opportunité.
  select u.id into v_auteur from public.utilisateurs u
  where lower(u.email) = lower(coalesce(auth.email(), '')) and u.actif is true
  limit 1;

  insert into public.invest_opportunite_envois (opportunite_id, version_id, client_id, statut, envoye_le, repondre_avant, envoye_par)
  values (v_opp.id, v_version.id, p_client_id, 'envoyee', v_maintenant, v_maintenant + interval '72 hours', v_auteur)
  returning id into v_envoi;

  insert into public.invest_opportunite_evenements (opportunite_id, type, detail, auteur)
  values (v_opp.id, 'envoi_client', jsonb_build_object('envoi_id', v_envoi, 'client_id', p_client_id, 'version', v_version.numero), v_auteur);

  return v_envoi;
end;
$$;

comment on function public.invest_envoyer_opportunite(uuid, uuid) is
  'Envoie au client (espace client) la version VALIDÉE en cours d''une opportunité. La base refuse une version non validée, remplacée ou expirée, une opportunité à actualiser, un contenu avec alerte, un client sans accès, un doublon. Collaborateurs avec les pages Opportunités et CRM. Tâche 9 du projet portail-client-invest.';
revoke all on function public.invest_envoyer_opportunite(uuid, uuid) from public, anon, authenticated;
grant execute on function public.invest_envoyer_opportunite(uuid, uuid) to authenticated;

-- 3. Retrait d'une proposition envoyée par erreur --------------------------------------------
create function public.invest_retirer_envoi_opportunite(p_envoi_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_envoi  public.invest_opportunite_envois%rowtype;
  v_auteur uuid;
begin
  if not (coalesce(public.est_collaborateur_actif(), false)
          and coalesce(public.invest_peut_voir('opportunites'), false)
          and coalesce(public.invest_peut_voir('crm'), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select * into v_envoi from public.invest_opportunite_envois where id = p_envoi_id for update;
  if not found then
    raise exception 'Retrait refusé : envoi introuvable.' using errcode = 'P0002';
  end if;
  if v_envoi.statut <> 'envoyee' then
    raise exception 'Retrait refusé : cette proposition est déjà retirée.' using errcode = '23514';
  end if;
  select u.id into v_auteur from public.utilisateurs u
  where lower(u.email) = lower(coalesce(auth.email(), '')) and u.actif is true
  limit 1;
  update public.invest_opportunite_envois
     set statut = 'retiree', retiree_le = now(), retiree_par = v_auteur
   where id = v_envoi.id;
  insert into public.invest_opportunite_evenements (opportunite_id, type, detail, auteur)
  values (v_envoi.opportunite_id, 'retrait_envoi_client', jsonb_build_object('envoi_id', v_envoi.id, 'client_id', v_envoi.client_id), v_auteur);
end;
$$;

comment on function public.invest_retirer_envoi_opportunite(uuid) is
  'Retire une proposition envoyée à un client (le client ne la voit plus ; la ligne reste). Mêmes droits que l''envoi. Tâche 9 du projet portail-client-invest.';
revoke all on function public.invest_retirer_envoi_opportunite(uuid) from public, anon, authenticated;
grant execute on function public.invest_retirer_envoi_opportunite(uuid) to authenticated;

-- 4. Vue client : propositions envoyées au client connecté, champs présentables seulement -------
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

-- 5. Aperçu admin : même écran que le client, propositions comprises --------------------------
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
