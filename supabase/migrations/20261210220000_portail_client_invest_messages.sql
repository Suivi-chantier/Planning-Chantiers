-- ============================================================================
-- Portail client Invest v2 — tâche 12 : fil de messages client ↔ conseiller,
-- avec l'engagement affiché « Réponse sous 72 h ouvrées ».
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : le client
-- reçoit un droit d'écriture ; à montrer à Matthieu avant application).
--
-- MODÈLE
--   Une seule table, invest_portail_messages : un fil par client (client_id), un
--   message par ligne, auteur « client » ou « profero » (collaborateur qui a
--   écrit : auteur_utilisateur_id, jamais montré au client). Un message ne se
--   modifie plus une fois envoyé (déclencheur) ; seules les marques de lecture
--   se posent, une fois :
--     - lu_client_le : message du bureau lu par le client (portail) ;
--     - lu_bureau_le / lu_bureau_par : message du client lu par le bureau —
--       colonnes prévues pour l'alerte de la tâche 13 (bandeau, notification).
--   AUCUNE écriture directe : ni le client ni le bureau n'ont de droit
--   INSERT / UPDATE / DELETE sur la table ; tout passe par les 4 fonctions
--   ci-dessous.
--
-- RÈGLE DU TEXTE (invest_message_texte_probleme, même règle pour la
-- contrainte de la table, les deux fonctions d'envoi et l'écran) :
--   - vide (après retrait des espaces) : refusé ;
--   - plus de 2 000 caractères : refusé. 2 000 caractères ≈ 300 mots, soit une
--     question détaillée (financement, plusieurs points) ; au-delà, un appel ou
--     un document déposé (« Documents à nous transmettre ») convient mieux, et
--     le fil reste lisible sur un téléphone ;
--   - balise (< ou >), caractère de contrôle (sauf le retour à la ligne) ou
--     caractère invisible (espaces de largeur nulle, inversions de sens
--     d'écriture) : refusé ;
--   - adresse e-mail ou lien : refusés (même règle que la tâche 10) ;
--   - numéro de téléphone : PERMIS (différence avec la tâche 10, point de
--     décision signalé à Matthieu) : dans un échange, « rappelez-moi au … » est
--     une demande normale ; un numéro n'ouvre rien, alors qu'un lien peut mener
--     à une page piégée et qu'une adresse e-mail fait sortir l'échange du
--     portail. Le numéro donné dans un message NE MODIFIE PAS la fiche client
--     (le changement de téléphone reste la demande validée par le conseiller,
--     tâche 1c).
--
-- QUI ÉCRIT
--   - le client connecté (portail_client_id()), dans SON fil seulement ;
--     limite de débit : 30 messages par heure glissante ; un même texte
--     renvoyé dans les 30 secondes (double clic, deux onglets) n'est enregistré
--     qu'une fois ;
--   - côté bureau : tout collaborateur actif ayant la page CRM ou Structuration
--     d'Invest (même règle que la lecture de la table et que les autres tables
--     d'attente du portail : invest_portail_reponses, invest_portail_depots, et
--     que la validation du téléphone invest_traiter_telephone_portail). Pas
--     seulement le conseiller du client : l'engagement « 72 h ouvrées » doit
--     tenir pendant une absence, 3 clients n'ont pas de conseiller attribué, et
--     aucune fonction de traitement du portail n'est réservée au conseiller.
--     Point de décision signalé à Matthieu. Le client voit le nom de celui qui
--     a écrit (même source que la carte « Votre conseiller » : utilisateurs.nom).
--     Répondre vaut lecture : les messages du client antérieurs à la réponse
--     sont marqués lus par le bureau.
--
-- CHANGEMENT (purement additif : 1 table, 1 vue client, 5 fonctions, 1
-- déclencheur, aperçu admin redéfini ; aucune donnée existante modifiée)
--   1. public.invest_message_texte_probleme(texte) — fonction pure (IMMUTABLE).
--   2. public.invest_portail_messages — RLS, policy RESTRICTIVE
--      profero_collaborateurs_seulement, lecture bureau (CRM ou Structuration),
--      AUCUN droit d'écriture ; déclencheur « message figé ».
--   3. public.portail_messages — vue client security_barrier, filtrée sur
--      portail_client_id(), 6 colonnes listées une à une : id, envoye_le, auteur
--      (client | profero), auteur_nom (nom du collaborateur, pour un message du
--      bureau seulement), texte, lu_client_le. Jamais l'identifiant ni l'e-mail
--      du collaborateur, jamais les marques de lecture du bureau.
--   4. public.portail_envoyer_message(texte) — client (SECURITY DEFINER,
--      search_path vide).
--   5. public.portail_marquer_messages_lus() — client : pose lu_client_le sur
--      les messages du bureau de SON fil.
--   6. public.invest_envoyer_message_client(client, texte) — bureau (SECURITY
--      DEFINER, search_path vide) ; refuse un client sans accès actif au
--      portail (il ne pourrait pas lire la réponse).
--   7. public.invest_marquer_messages_client_lus(client) — bureau.
--   8. public.portail_apercu_client — définition en service (version
--      20261210154335, pg_get_functiondef, identique à la tâche 10) plus la
--      seule clé « messages », lue dans la vue portail_messages : l'aperçu
--      reste en lecture seule (STABLE) et ne marque rien comme lu.
--   Aucune de ces fonctions n'écrit dans invest_dossier_etapes ; elles
--   n'écrivent que dans invest_portail_messages.
--
-- HORS TÂCHE : alerte au conseiller (tâche 13), e-mails (tâches 14 et 14b).
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_messages_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-messages.mjs
--                 node scripts/verif-portail-apercu.mjs
-- ============================================================================

-- 1. Règle du texte : SEUL endroit où elle s'écrit ------------------------------------------------
create function public.invest_message_texte_probleme(p_texte text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_texte is null or char_length(btrim(p_texte, E' \n')) = 0 then 'Le message est vide.'
    when char_length(p_texte) > 2000 then 'Le message dépasse 2 000 caractères : raccourcissez-le ou appelez votre conseiller.'
    when p_texte ~ '[<>]' or p_texte ~ '[\x01-\x09\x0b-\x1f\x7f]' or p_texte ~ '[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]'
      then 'Le message contient des caractères non autorisés (< > ou caractères invisibles).'
    when p_texte ~ '@' then 'Pour votre sécurité, n''indiquez pas d''adresse e-mail dans le message.'
    when p_texte ~* '(https?://|www\.|\m[a-z0-9-]+\.(fr|com|net|org|io|eu|info|biz|be|ch)\M)' then 'Pour votre sécurité, n''indiquez pas de lien dans le message.'
  end
$$;
comment on function public.invest_message_texte_probleme(text) is
  'Message du fil client ↔ conseiller : null si acceptable, sinon la raison du refus (vide, > 2 000 caractères, balise, caractère de contrôle ou invisible, e-mail, lien). Numéro de téléphone permis. Utilisée par la contrainte de invest_portail_messages et par les deux fonctions d''envoi. Tâche 12 du projet portail-client-invest.';
revoke all on function public.invest_message_texte_probleme(text) from public, anon, authenticated;

-- 2. Table du fil ----------------------------------------------------------------------------------
create table public.invest_portail_messages (
  id                     uuid primary key default gen_random_uuid(),
  client_id              uuid not null references public.invest_clients(id) on delete cascade,
  auteur                 text not null,
  auteur_utilisateur_id  uuid references public.utilisateurs(id) on delete set null,
  texte                  text not null,
  envoye_le              timestamptz not null default now(),
  lu_client_le           timestamptz,
  lu_bureau_le           timestamptz,
  lu_bureau_par          uuid references public.utilisateurs(id) on delete set null,
  constraint invest_portail_messages_auteur_valeur check (auteur in ('client', 'profero')),
  constraint invest_portail_messages_auteur_client check (auteur <> 'client' or auteur_utilisateur_id is null),
  constraint invest_portail_messages_texte_controle check (public.invest_message_texte_probleme(texte) is null),
  constraint invest_portail_messages_lu_client check (lu_client_le is null or auteur = 'profero'),
  constraint invest_portail_messages_lu_bureau check (lu_bureau_le is null or auteur = 'client'),
  constraint invest_portail_messages_lu_bureau_par check (lu_bureau_par is null or lu_bureau_le is not null)
);
create index invest_portail_messages_fil_idx on public.invest_portail_messages (client_id, envoye_le desc);
create index invest_portail_messages_a_lire_idx on public.invest_portail_messages (client_id) where auteur = 'client' and lu_bureau_le is null;

comment on table public.invest_portail_messages is
  'Fil de messages entre un client Invest (espace client) et Profero. Écriture uniquement par portail_envoyer_message, portail_marquer_messages_lus, invest_envoyer_message_client, invest_marquer_messages_client_lus. Tâche 12 du projet portail-client-invest.';
comment on column public.invest_portail_messages.auteur is 'client (écrit depuis l''espace client) | profero (écrit depuis la fiche client du bureau).';
comment on column public.invest_portail_messages.auteur_utilisateur_id is 'Collaborateur qui a écrit (auteur = profero). Jamais montré au client : seul son nom l''est.';
comment on column public.invest_portail_messages.lu_client_le is 'Message du bureau lu par le client dans son espace.';
comment on column public.invest_portail_messages.lu_bureau_le is 'Message du client lu (ou répondu) par le bureau. Sert à l''alerte conseiller (tâche 13).';

alter table public.invest_portail_messages enable row level security;
create policy profero_collaborateurs_seulement on public.invest_portail_messages as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_portail_messages_lecture on public.invest_portail_messages for select to authenticated
  using ((select public.invest_peut_voir('crm')) or (select public.invest_peut_voir('structuration')));
revoke all on public.invest_portail_messages from public, anon, authenticated;
grant select on public.invest_portail_messages to authenticated;

-- Un message envoyé ne se modifie plus ; une marque de lecture se pose une fois.
create function public.invest_portail_messages_fige()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.client_id, new.auteur, new.texte, new.envoye_le) is distinct from (old.id, old.client_id, old.auteur, old.texte, old.envoye_le)
     or (new.auteur_utilisateur_id is distinct from old.auteur_utilisateur_id and new.auteur_utilisateur_id is not null)
     or (old.lu_client_le is not null and new.lu_client_le is distinct from old.lu_client_le)
     or (old.lu_bureau_le is not null and new.lu_bureau_le is distinct from old.lu_bureau_le) then
    raise exception 'Un message envoyé ne se modifie pas.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger invest_portail_messages_fige before update on public.invest_portail_messages
  for each row execute function public.invest_portail_messages_fige();

-- 3. Vue client ------------------------------------------------------------------------------------
create view public.portail_messages with (security_barrier = true) as
  select
    m.id,
    m.envoye_le,
    m.auteur,
    case when m.auteur = 'profero' then nullif(btrim(u.nom), '') end as auteur_nom,
    m.texte,
    m.lu_client_le
  from public.invest_portail_messages m
  left join public.utilisateurs u on u.id = m.auteur_utilisateur_id
  where m.client_id = (select public.portail_client_id());
comment on view public.portail_messages is
  'Espace client : fil de messages du client connecté (portail_client_id()) avec Profero. Nom du collaborateur auteur (même source que la carte « Votre conseiller »), jamais son identifiant ni son e-mail, jamais les marques de lecture du bureau. Tâche 12 du projet portail-client-invest.';
revoke all on public.portail_messages from public, anon, authenticated;
grant select on public.portail_messages to authenticated;

-- 4. Envoi par le client ---------------------------------------------------------------------------
create function public.portail_envoyer_message(p_texte text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_client     uuid := public.portail_client_id();
  v_texte      text := btrim(replace(coalesce(p_texte, ''), E'\r\n', E'\n'), E' \n');
  v_probleme   text;
  v_existant   public.invest_portail_messages%rowtype;
  v_n          int;
  v_id         uuid;
  v_maintenant timestamptz := now();
begin
  -- 1. Client du portail connecté, AVANT toute lecture (visiteur, compte sans portail, collaborateur : refus).
  if v_client is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  -- 2. Texte.
  v_probleme := public.invest_message_texte_probleme(v_texte);
  if v_probleme is not null then
    raise exception '%', v_probleme using errcode = '22023';
  end if;
  -- 3. Un envoi à la fois par client (deux onglets, double clic) ; même texte dans les 30 s = déjà enregistré.
  perform pg_advisory_xact_lock(hashtext('invest_portail_messages'), hashtext(v_client::text));
  select * into v_existant from public.invest_portail_messages m
   where m.client_id = v_client and m.auteur = 'client' and m.texte = v_texte and m.envoye_le > v_maintenant - interval '30 seconds'
   order by m.envoye_le desc limit 1;
  if found then
    return jsonb_build_object('id', v_existant.id, 'envoye_le', v_existant.envoye_le, 'doublon', true);
  end if;
  -- 4. Limite de débit : 30 messages par heure glissante.
  select count(*) into v_n from public.invest_portail_messages m
   where m.client_id = v_client and m.auteur = 'client' and m.envoye_le > v_maintenant - interval '1 hour';
  if v_n >= 30 then
    raise exception 'Vous avez envoyé beaucoup de messages en peu de temps : merci de patienter un peu avant d''écrire à nouveau. Votre conseiller a bien reçu vos messages.' using errcode = '54000';
  end if;
  -- 5. Écriture : SON fil seulement.
  insert into public.invest_portail_messages (client_id, auteur, texte, envoye_le)
  values (v_client, 'client', v_texte, v_maintenant)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'envoye_le', v_maintenant, 'doublon', false);
end;
$$;
comment on function public.portail_envoyer_message(text) is
  'Espace client : le client connecté écrit dans SON fil de messages (texte contrôlé par invest_message_texte_probleme, 30 messages par heure, même texte dans les 30 s enregistré une fois). N''écrit que dans invest_portail_messages, jamais dans invest_dossier_etapes. Tâche 12 du projet portail-client-invest.';
revoke all on function public.portail_envoyer_message(text) from public, anon, authenticated;
grant execute on function public.portail_envoyer_message(text) to authenticated;

-- 5. Lecture par le client des messages du bureau ---------------------------------------------------
create function public.portail_marquer_messages_lus()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_client uuid := public.portail_client_id();
  v_n      integer;
begin
  if v_client is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  update public.invest_portail_messages m
     set lu_client_le = now()
   where m.client_id = v_client and m.auteur = 'profero' and m.lu_client_le is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
comment on function public.portail_marquer_messages_lus() is
  'Espace client : marque comme lus les messages du bureau dans le fil du client connecté. Tâche 12 du projet portail-client-invest.';
revoke all on function public.portail_marquer_messages_lus() from public, anon, authenticated;
grant execute on function public.portail_marquer_messages_lus() to authenticated;

-- 6. Réponse du bureau -------------------------------------------------------------------------------
create function public.invest_envoyer_message_client(p_client_id uuid, p_texte text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_auteur     uuid;
  v_texte      text := btrim(replace(coalesce(p_texte, ''), E'\r\n', E'\n'), E' \n');
  v_probleme   text;
  v_existant   public.invest_portail_messages%rowtype;
  v_id         uuid;
  v_maintenant timestamptz := now();
begin
  -- 1. Droits AVANT toute lecture : collaborateur actif, page CRM ou Structuration d'Invest, fiche utilisateur active.
  if not (coalesce(public.est_collaborateur_actif(), false)
          and (coalesce(public.invest_peut_voir('crm'), false) or coalesce(public.invest_peut_voir('structuration'), false))) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select u.id into v_auteur from public.utilisateurs u
   where lower(btrim(u.email)) = lower(btrim(coalesce(auth.email(), ''))) and u.actif is true
   limit 1;
  if v_auteur is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  -- 2. Client et texte.
  if p_client_id is null then
    raise exception 'Envoi refusé : client manquant.' using errcode = '22023';
  end if;
  v_probleme := public.invest_message_texte_probleme(v_texte);
  if v_probleme is not null then
    raise exception '%', v_probleme using errcode = '22023';
  end if;
  if not exists (select 1 from public.invest_clients c where c.id = p_client_id) then
    raise exception 'Envoi refusé : client introuvable.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.invest_portail_comptes pc where pc.client_id = p_client_id and pc.statut = 'actif') then
    raise exception 'Envoi refusé : ce client n''a pas d''accès actif à son espace client, il ne pourrait pas lire ce message.' using errcode = '23514';
  end if;
  -- 3. Même verrou que le client ; même texte du même collaborateur dans les 30 s = déjà enregistré.
  perform pg_advisory_xact_lock(hashtext('invest_portail_messages'), hashtext(p_client_id::text));
  select * into v_existant from public.invest_portail_messages m
   where m.client_id = p_client_id and m.auteur = 'profero' and m.auteur_utilisateur_id = v_auteur
     and m.texte = v_texte and m.envoye_le > v_maintenant - interval '30 seconds'
   order by m.envoye_le desc limit 1;
  if found then
    return jsonb_build_object('id', v_existant.id, 'envoye_le', v_existant.envoye_le, 'doublon', true);
  end if;
  -- 4. Écritures : la réponse, puis « répondre vaut lecture » des messages du client antérieurs.
  insert into public.invest_portail_messages (client_id, auteur, auteur_utilisateur_id, texte, envoye_le)
  values (p_client_id, 'profero', v_auteur, v_texte, v_maintenant)
  returning id into v_id;
  update public.invest_portail_messages m
     set lu_bureau_le = v_maintenant, lu_bureau_par = v_auteur
   where m.client_id = p_client_id and m.auteur = 'client' and m.lu_bureau_le is null and m.envoye_le <= v_maintenant;
  return jsonb_build_object('id', v_id, 'envoye_le', v_maintenant, 'doublon', false);
end;
$$;
comment on function public.invest_envoyer_message_client(uuid, text) is
  'Bureau : un collaborateur Invest actif (page CRM ou Structuration) répond dans le fil d''un client qui a un accès actif à son espace. Texte contrôlé par invest_message_texte_probleme. Répondre marque lus les messages antérieurs du client. N''écrit que dans invest_portail_messages, jamais dans invest_dossier_etapes. Tâche 12 du projet portail-client-invest.';
revoke all on function public.invest_envoyer_message_client(uuid, text) from public, anon, authenticated;
grant execute on function public.invest_envoyer_message_client(uuid, text) to authenticated;

-- 7. Lecture par le bureau des messages du client ----------------------------------------------------
create function public.invest_marquer_messages_client_lus(p_client_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_auteur uuid;
  v_n      integer;
begin
  if not (coalesce(public.est_collaborateur_actif(), false)
          and (coalesce(public.invest_peut_voir('crm'), false) or coalesce(public.invest_peut_voir('structuration'), false))) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select u.id into v_auteur from public.utilisateurs u
   where lower(btrim(u.email)) = lower(btrim(coalesce(auth.email(), ''))) and u.actif is true
   limit 1;
  if v_auteur is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_client_id is null then
    raise exception 'Client manquant.' using errcode = '22023';
  end if;
  update public.invest_portail_messages m
     set lu_bureau_le = now(), lu_bureau_par = v_auteur
   where m.client_id = p_client_id and m.auteur = 'client' and m.lu_bureau_le is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
comment on function public.invest_marquer_messages_client_lus(uuid) is
  'Bureau : marque comme lus les messages d''un client (mêmes droits que la réponse). Tâche 12 du projet portail-client-invest ; sert à l''alerte de la tâche 13.';
revoke all on function public.invest_marquer_messages_client_lus(uuid) from public, anon, authenticated;
grant execute on function public.invest_marquer_messages_client_lus(uuid) to authenticated;

-- 8. Aperçu admin : même écran que le client, fil de messages compris (lecture seule) -------------------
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
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes, critères de recherche, biens sélectionnés, propositions d''investissement avec l''état de la réponse, mémorandums, fil de messages compris) sous l''identité du compte portail du client. Ne marque aucun message comme lu. Tâches 3, 5b, 6, 7, 8, 9, 9b, 10 et 12 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
