-- ============================================================================
-- Chantiers sous-traités — tâche 13 : photos, compte rendu de journée,
-- factures et documents déposés par le sous-traitant.
-- Projet : docs/projets/chantiers-sous-traites.md (« Accès sous-traitant »,
-- étape 9). MODIFICATION DES DROITS D'ACCÈS : arrêt obligatoire, à appliquer
-- seulement après l'accord de François, APRÈS
-- 20261212065940_acces_sous_traitant.sql (appliquée) et
-- 20261205120000_factures_a_attribuer.sql (appliquée).
--
-- PRINCIPE (même modèle que le dépôt de pièces du portail client)
--   Le sous-traitant ne touche JAMAIS directement au stockage de fichiers ni
--   à une table : la policy restrictive profero_collaborateurs_seulement et la
--   policy de factures-privees restent inchangées, aucun bucket n'est ouvert.
--   Un fichier passe en deux temps par la fonction serveur
--   « sous-traitant-depot » (Edge Function) :
--     1. « préparer » : la fonction serveur appelle, AVEC LE JETON DU
--        SOUS-TRAITANT, sous_traitant_preparer_depot(). La base vérifie que
--        c'est bien un sous-traitant actif et que le chantier est le sien,
--        CHOISIT ELLE-MÊME le chemin du fichier (dans son dossier) et note le
--        dépôt « en attente du fichier ». La fonction serveur renvoie une
--        adresse de dépôt à usage unique vers CE chemin seulement.
--     2. « confirmer » : la fonction serveur relit le fichier, contrôle sa
--        taille et ses premiers octets, calcule son empreinte, puis appelle
--        sous_traitant_confirmer_depot() (réservée au serveur). Fichier non
--        conforme : dépôt annulé, fichier supprimé. Facture conforme : elle
--        entre dans la liste « À attribuer » du rapprochement des factures.
--   Photos et compte rendu : sous_traitant_envoyer_compte_rendu() rattache
--   ses photos reçues à un compte rendu de journée.
--   Lecture : sous_traitant_mes_envois() — ce qu'il a envoyé, sans aucun
--   montant (les montants lus sur ses factures restent côté Profero).
--
-- RANGEMENT DES FICHIERS (buckets EXISTANTS, aucun nouveau bucket)
--   photos    : chantier-documents / sous-traitants/<fiche>/<chantier>/photos/<dépôt>.<ext>
--   documents : chantier-documents / sous-traitants/<fiche>/documents/<dépôt>.<ext>
--   factures  : factures-privees   / a_attribuer/sous-traitants/<fiche>/<chantier>/<dépôt>.<ext>
--   Jamais dans le bucket public « photos ».
--
-- CHANGEMENT
--   1. Table sous_traitant_depots : un fichier envoyé (photo, facture,
--      document), son état (en attente du fichier / reçu / annulé), son
--      empreinte. Reçoit profero_collaborateurs_seulement ; lecture par les
--      collaborateurs hors ouvriers (comme les factures) ; aucune écriture
--      directe (seulement par les fonctions ci-dessous).
--   2. Table sous_traitant_comptes_rendus : compte rendu de journée (date,
--      texte, auteur). Mêmes droits.
--   3. factures_a_attribuer : 3 colonnes ADDITIVES — origine ('import' par
--      défaut pour les 47 lignes existantes, ou 'sous_traitant'),
--      chantier_propose_id (le chantier choisi par le sous-traitant),
--      sous_traitant_depot_id. Policies de la table inchangées.
--   4. Fonctions SECURITY DEFINER (search_path vide, contrôle d'identité EN
--      TÊTE par sous_traitant_fournisseur_id(), erreur 42501 sinon) :
--        sous_traitant_preparer_depot(...)        écrit : sous_traitant_depots (une ligne « en attente »)
--        sous_traitant_envoyer_compte_rendu(...)  écrit : sous_traitant_comptes_rendus, sous_traitant_depots.compte_rendu_id
--        sous_traitant_mes_envois(chantier)        lecture seule
--      Fonction SECURITY DEFINER réservée au serveur (service_role, jamais un
--      compte connecté ; l'identité est celle vérifiée par la fonction
--      serveur et recontrôlée ici : compte actif, fiche sous-traitante) :
--        sous_traitant_confirmer_depot(...)       écrit : sous_traitant_depots, factures_a_attribuer (une ligne)
--      Aucune n'écrit dans invest_dossier_etapes ni ailleurs.
--
-- CE QUI NE CHANGE PAS
--   est_collaborateur_actif(), toutes les policies existantes (tables et
--   stockage), les buckets, les fonctions sous_traitant_* existantes, le
--   hook de connexion. Aucune table existante n'est ouverte au sous-traitant.
--   Aucun chiffre ne lit factures_a_attribuer (déjà le cas) : une facture
--   déposée ne compte dans aucun coût tant que Profero ne l'a pas attribuée.
--
-- RETOUR ARRIÈRE : sql/202612_sous_traitant_envois_rollback.sql
-- VÉRIFICATION  : node scripts/verif-envois-sous-traitant.mjs
-- ============================================================================

-- ── 1. Fichiers envoyés ─────────────────────────────────────────────────────
create table public.sous_traitant_depots (
  id                     uuid primary key default gen_random_uuid(),
  compte_id              uuid references public.sous_traitant_comptes(id) on delete set null,
  auth_user_id           uuid not null,
  fournisseur_id         uuid not null references public.fournisseurs(id),
  chantier_id            text references public.chantiers(id) on delete set null,
  nature                 text not null
                         constraint sous_traitant_depots_nature_check check (nature in ('photo', 'facture', 'document')),
  type_document          text
                         constraint sous_traitant_depots_type_document_check
                         check (type_document is null or type_document in ('decennale', 'urssaf', 'kbis', 'attestation', 'autre')),
  nom_fichier            text not null check (char_length(nom_fichier) between 1 and 200),
  bucket                 text not null
                         constraint sous_traitant_depots_bucket_check check (bucket in ('chantier-documents', 'factures-privees')),
  chemin                 text not null unique,
  mime                   text not null,
  taille                 bigint not null check (taille > 0),
  empreinte_sha256       text check (empreinte_sha256 is null or empreinte_sha256 ~ '^[0-9a-f]{64}$'),
  statut                 text not null default 'en_attente_fichier'
                         constraint sous_traitant_depots_statut_check check (statut in ('en_attente_fichier', 'recu', 'annule')),
  motif                  text,
  auteur                 text,
  compte_rendu_id        uuid,
  facture_a_attribuer_id uuid references public.factures_a_attribuer(id) on delete set null,
  cree_le                timestamptz not null default now(),
  recu_le                timestamptz,
  -- Un document porte son type ; une photo ou une facture n'en a pas.
  constraint sous_traitant_depots_type_coherent check ((nature = 'document') = (type_document is not null)),
  -- Un dépôt annulé dit pourquoi (une impossibilité reste visible).
  constraint sous_traitant_depots_motif_annule check (statut <> 'annule' or motif is not null)
);
create index sous_traitant_depots_chantier_idx on public.sous_traitant_depots (chantier_id, nature, statut);
create index sous_traitant_depots_fournisseur_idx on public.sous_traitant_depots (fournisseur_id, nature, statut);
create index sous_traitant_depots_compte_cree_idx on public.sous_traitant_depots (auth_user_id, cree_le desc);

comment on table public.sous_traitant_depots is
  'Fichiers envoyés par un sous-traitant depuis son espace (photos, factures, documents). Écrite seulement par les fonctions sous_traitant_* et la fonction serveur sous-traitant-depot.';

-- ── 2. Comptes rendus de journée ────────────────────────────────────────────
create table public.sous_traitant_comptes_rendus (
  id             uuid primary key default gen_random_uuid(),
  compte_id      uuid references public.sous_traitant_comptes(id) on delete set null,
  fournisseur_id uuid not null references public.fournisseurs(id),
  chantier_id    text not null references public.chantiers(id) on delete cascade,
  date_jour      date not null,
  texte          text check (texte is null or char_length(texte) <= 4000),
  auteur         text,
  cree_le        timestamptz not null default now()
);
create index sous_traitant_comptes_rendus_chantier_idx on public.sous_traitant_comptes_rendus (chantier_id, date_jour desc);

alter table public.sous_traitant_depots
  add constraint sous_traitant_depots_compte_rendu_fk
  foreign key (compte_rendu_id) references public.sous_traitant_comptes_rendus(id) on delete set null;

comment on table public.sous_traitant_comptes_rendus is
  'Comptes rendus de journée envoyés par un sous-traitant (texte + photos rattachées dans sous_traitant_depots).';

-- ── Droits des deux nouvelles tables ────────────────────────────────────────
-- Invariant du dépôt : RLS + restrictive « réservé aux collaborateurs ».
-- Lecture : collaborateurs hors ouvriers (même règle que `factures`).
-- Aucune écriture directe par un compte connecté : tout passe par les
-- fonctions ci-dessous (ou le serveur).
alter table public.sous_traitant_depots enable row level security;
alter table public.sous_traitant_comptes_rendus enable row level security;

create policy profero_collaborateurs_seulement on public.sous_traitant_depots
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));
create policy profero_collaborateurs_seulement on public.sous_traitant_comptes_rendus
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif()))
  with check ((select public.est_collaborateur_actif()));

create policy bureau_lecture on public.sous_traitant_depots
  for select to authenticated using ((select not public.est_ouvrier()));
create policy bureau_lecture on public.sous_traitant_comptes_rendus
  for select to authenticated using ((select not public.est_ouvrier()));

revoke all on table public.sous_traitant_depots from anon, authenticated;
revoke all on table public.sous_traitant_comptes_rendus from anon, authenticated;
grant select on table public.sous_traitant_depots to authenticated;
grant select on table public.sous_traitant_comptes_rendus to authenticated;

-- ── 3. factures_a_attribuer : origine et chantier proposé (additif) ─────────
alter table public.factures_a_attribuer
  add column origine text not null default 'import'
    constraint factures_a_attribuer_origine_check check (origine in ('import', 'sous_traitant')),
  add column chantier_propose_id text references public.chantiers(id) on delete set null,
  add column sous_traitant_depot_id uuid references public.sous_traitant_depots(id) on delete set null;

comment on column public.factures_a_attribuer.origine is
  'import = import groupé par Profero ; sous_traitant = déposée par le sous-traitant depuis son espace.';
comment on column public.factures_a_attribuer.chantier_propose_id is
  'Chantier choisi par le sous-traitant au dépôt (proposé à l''attribution, modifiable).';

-- ── 4. Préparer un dépôt (appelée par la fonction serveur, jeton du sous-traitant) ──
create or replace function public.sous_traitant_preparer_depot(
  p_chantier_id text, p_nature text, p_type_document text,
  p_nom_fichier text, p_mime text, p_taille bigint)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
  v_compte record;
  v_ext text;
  v_mime_attendu text;
  v_max bigint;
  v_chantier text := nullif(btrim(coalesce(p_chantier_id, '')), '');
  v_nom text := btrim(coalesce(p_nom_fichier, ''));
  v_archive timestamptz;
  v_id uuid := gen_random_uuid();
  v_bucket text;
  v_chemin text;
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select c.id, c.auth_user_id,
         coalesce(nullif(btrim(c.nom), '') || ' (sous-traitant ' || f.nom || ')', f.nom || ' (sous-traitant)') as auteur
    into v_compte
  from public.sous_traitant_comptes c
  join public.fournisseurs f on f.id = c.fournisseur_id
  where c.auth_user_id = auth.uid();

  if p_nature is null or p_nature not in ('photo', 'facture', 'document') then
    return jsonb_build_object('ok', false, 'code', 'nature_invalide');
  end if;
  if p_nature = 'document' and (p_type_document is null or p_type_document not in ('decennale', 'urssaf', 'kbis', 'attestation', 'autre')) then
    return jsonb_build_object('ok', false, 'code', 'type_document_invalide');
  end if;

  if v_nom = '' or char_length(v_nom) > 200 then
    return jsonb_build_object('ok', false, 'code', 'nom_fichier_invalide');
  end if;
  v_ext := lower(substring(v_nom from '\.([A-Za-z0-9]{1,5})$'));
  if v_ext is null
     or (p_nature = 'photo' and v_ext not in ('jpg', 'jpeg', 'png'))
     or (p_nature <> 'photo' and v_ext not in ('pdf', 'jpg', 'jpeg', 'png')) then
    return jsonb_build_object('ok', false, 'code', 'format_refuse');
  end if;
  v_mime_attendu := case v_ext when 'pdf' then 'application/pdf' when 'png' then 'image/png' else 'image/jpeg' end;
  if lower(coalesce(p_mime, '')) <> v_mime_attendu then
    return jsonb_build_object('ok', false, 'code', 'format_refuse');
  end if;
  v_max := case when p_nature = 'photo' then 10485760 else 20971520 end;   -- 10 Mo / 20 Mo
  if p_taille is null or p_taille <= 0 then
    return jsonb_build_object('ok', false, 'code', 'fichier_vide');
  end if;
  if p_taille > v_max then
    return jsonb_build_object('ok', false, 'code', 'fichier_trop_gros');
  end if;

  -- Chantier : obligatoire pour une photo ou une facture, facultatif pour un
  -- document (rattaché à sa fiche). Toujours un des SIENS, sous-traité.
  if v_chantier is null and p_nature <> 'document' then
    return jsonb_build_object('ok', false, 'code', 'chantier_introuvable');
  end if;
  if v_chantier is not null then
    select c.archive_le into v_archive
    from public.chantiers c
    where c.id = v_chantier and c.sous_traitant_id = v_f and c.mode_execution = 'sous_traite';
    if not found then
      return jsonb_build_object('ok', false, 'code', 'chantier_introuvable');
    end if;
    if v_archive is not null and p_nature <> 'document' then
      return jsonb_build_object('ok', false, 'code', 'chantier_archive');
    end if;
  end if;

  -- Garde-fou : 200 fichiers par compte et par 24 h.
  if (select count(*) from public.sous_traitant_depots d
      where d.auth_user_id = auth.uid() and d.cree_le > now() - interval '24 hours') >= 200 then
    return jsonb_build_object('ok', false, 'code', 'trop_de_depots');
  end if;

  -- Le chemin est fabriqué ICI : le sous-traitant ne le choisit jamais.
  if p_nature = 'facture' then
    v_bucket := 'factures-privees';
    v_chemin := 'a_attribuer/sous-traitants/' || v_f || '/' || v_chantier || '/' || v_id || '.' || v_ext;
  elsif p_nature = 'photo' then
    v_bucket := 'chantier-documents';
    v_chemin := 'sous-traitants/' || v_f || '/' || v_chantier || '/photos/' || v_id || '.' || v_ext;
  else
    v_bucket := 'chantier-documents';
    v_chemin := 'sous-traitants/' || v_f || '/documents/' || v_id || '.' || v_ext;
  end if;

  insert into public.sous_traitant_depots
    (id, compte_id, auth_user_id, fournisseur_id, chantier_id, nature, type_document,
     nom_fichier, bucket, chemin, mime, taille, auteur)
  values
    (v_id, v_compte.id, auth.uid(), v_f, v_chantier, p_nature,
     case when p_nature = 'document' then p_type_document end,
     v_nom, v_bucket, v_chemin, v_mime_attendu, p_taille, v_compte.auteur);

  return jsonb_build_object('ok', true, 'code', 'prepare', 'depot_id', v_id,
    'bucket', v_bucket, 'chemin', v_chemin, 'taille_max', v_max);
end;
$$;

-- ── 5. Confirmer un dépôt (SERVEUR SEULEMENT : service_role) ────────────────
-- p_auth_user_id : l'identité vérifiée par la fonction serveur (jeton
-- contrôlé par auth.getUser). Recontrôlée ici : le dépôt est à CE compte, le
-- compte est toujours actif et sa fiche toujours sous-traitante.
-- p_conforme / p_motif : résultat du contrôle du fichier (taille, premiers
-- octets) ; p_empreinte : SHA-256 calculée par le serveur sur le fichier reçu.
create or replace function public.sous_traitant_confirmer_depot(
  p_depot_id uuid, p_auth_user_id uuid, p_conforme boolean,
  p_motif text, p_taille bigint, p_empreinte text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_d record;
  v_actif boolean;
  v_faa uuid;
  v_nom_fourn text;
begin
  select d.* into v_d
  from public.sous_traitant_depots d
  where d.id = p_depot_id and d.auth_user_id = p_auth_user_id and d.statut = 'en_attente_fichier'
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'depot_introuvable', 'supprimer_fichier', false);
  end if;

  select exists (
    select 1 from public.sous_traitant_comptes c
    join public.fournisseurs f on f.id = c.fournisseur_id
    where c.auth_user_id = p_auth_user_id and c.actif is true and f.est_sous_traitant is true
      and c.fournisseur_id = v_d.fournisseur_id) into v_actif;
  if not v_actif then
    update public.sous_traitant_depots set statut = 'annule', motif = 'Accès du sous-traitant fermé avant la fin du dépôt'
    where id = v_d.id;
    return jsonb_build_object('ok', false, 'code', 'acces_ferme', 'supprimer_fichier', true);
  end if;

  if p_conforme is not true then
    update public.sous_traitant_depots
    set statut = 'annule', motif = coalesce(nullif(btrim(p_motif), ''), 'Fichier non conforme')
    where id = v_d.id;
    return jsonb_build_object('ok', false, 'code', 'fichier_non_conforme', 'supprimer_fichier', true);
  end if;
  if p_empreinte is null or p_empreinte !~ '^[0-9a-f]{64}$' or p_taille is null or p_taille <= 0 then
    update public.sous_traitant_depots set statut = 'annule', motif = 'Contrôle du fichier incomplet'
    where id = v_d.id;
    return jsonb_build_object('ok', false, 'code', 'fichier_non_conforme', 'supprimer_fichier', true);
  end if;

  if v_d.nature = 'facture' then
    -- Le chantier doit être toujours le sien au moment de la réception.
    if v_d.chantier_id is null or not exists (
         select 1 from public.chantiers c
         where c.id = v_d.chantier_id and c.sous_traitant_id = v_d.fournisseur_id and c.mode_execution = 'sous_traite') then
      update public.sous_traitant_depots set statut = 'annule', motif = 'Chantier plus confié à ce sous-traitant'
      where id = v_d.id;
      return jsonb_build_object('ok', false, 'code', 'chantier_introuvable', 'supprimer_fichier', true);
    end if;
    -- Même fichier déjà reçu (par lui ou par l'import groupé de Profero).
    if exists (select 1 from public.factures_a_attribuer a where a.empreinte_sha256 = p_empreinte) then
      update public.sous_traitant_depots set statut = 'annule', motif = 'Facture déjà reçue (même fichier)'
      where id = v_d.id;
      return jsonb_build_object('ok', false, 'code', 'facture_deja_recue', 'supprimer_fichier', true);
    end if;
    select f.nom into v_nom_fourn from public.fournisseurs f where f.id = v_d.fournisseur_id;
    -- Arrive dans la liste « À attribuer » : lecture en attente (Profero la
    -- lit et l'attribue). Aucun montant inventé : n°, date, montants vides.
    insert into public.factures_a_attribuer
      (fichiers, nom_fichier, empreinte_sha256, etat_lecture, fournisseur_id, fournisseur_nom_lu,
       saisi_par, origine, chantier_propose_id, sous_traitant_depot_id)
    values
      (jsonb_build_array(v_d.chemin), v_d.nom_fichier, p_empreinte, 'en_attente', v_d.fournisseur_id, v_nom_fourn,
       v_d.auteur, 'sous_traitant', v_d.chantier_id, v_d.id)
    returning id into v_faa;
  end if;

  update public.sous_traitant_depots
  set statut = 'recu', taille = p_taille, empreinte_sha256 = p_empreinte, recu_le = now(),
      facture_a_attribuer_id = v_faa
  where id = v_d.id;

  return jsonb_build_object('ok', true, 'code', 'recu', 'nature', v_d.nature, 'supprimer_fichier', false);
end;
$$;

-- ── 6. Compte rendu de journée ──────────────────────────────────────────────
create or replace function public.sous_traitant_envoyer_compte_rendu(
  p_chantier_id text, p_date_jour date, p_texte text, p_photos uuid[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
  v_compte record;
  v_archive timestamptz;
  v_aujourdhui date := (now() at time zone 'Europe/Paris')::date;
  v_date date := coalesce(p_date_jour, (now() at time zone 'Europe/Paris')::date);
  v_texte text := nullif(btrim(coalesce(p_texte, '')), '');
  v_photos uuid[];
  v_nb int;
  v_id uuid;
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select c.archive_le into v_archive
  from public.chantiers c
  where c.id = p_chantier_id and c.sous_traitant_id = v_f and c.mode_execution = 'sous_traite';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'chantier_introuvable');
  end if;
  if v_archive is not null then
    return jsonb_build_object('ok', false, 'code', 'chantier_archive');
  end if;
  if v_date > v_aujourdhui then
    return jsonb_build_object('ok', false, 'code', 'date_future');
  end if;
  if v_date < v_aujourdhui - 31 then
    return jsonb_build_object('ok', false, 'code', 'date_trop_ancienne');
  end if;
  if v_texte is not null and char_length(v_texte) > 4000 then
    return jsonb_build_object('ok', false, 'code', 'texte_trop_long');
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_photos
  from unnest(coalesce(p_photos, '{}'::uuid[])) x where x is not null;
  if cardinality(v_photos) > 20 then
    return jsonb_build_object('ok', false, 'code', 'trop_de_photos');
  end if;
  if v_texte is null and cardinality(v_photos) = 0 then
    return jsonb_build_object('ok', false, 'code', 'compte_rendu_vide');
  end if;

  -- Chaque photo : reçue, à sa fiche, de CE chantier, pas encore rattachée.
  select count(*) into v_nb
  from public.sous_traitant_depots d
  where d.id = any (v_photos) and d.fournisseur_id = v_f and d.chantier_id = p_chantier_id
    and d.nature = 'photo' and d.statut = 'recu' and d.compte_rendu_id is null
  ;
  if v_nb <> cardinality(v_photos) then
    return jsonb_build_object('ok', false, 'code', 'photo_introuvable');
  end if;

  select c.id,
         coalesce(nullif(btrim(c.nom), '') || ' (sous-traitant ' || f.nom || ')', f.nom || ' (sous-traitant)') as auteur
    into v_compte
  from public.sous_traitant_comptes c
  join public.fournisseurs f on f.id = c.fournisseur_id
  where c.auth_user_id = auth.uid();

  insert into public.sous_traitant_comptes_rendus (compte_id, fournisseur_id, chantier_id, date_jour, texte, auteur)
  values (v_compte.id, v_f, p_chantier_id, v_date, v_texte, v_compte.auteur)
  returning id into v_id;

  update public.sous_traitant_depots set compte_rendu_id = v_id
  where id = any (v_photos);

  return jsonb_build_object('ok', true, 'code', 'enregistre', 'id', v_id, 'nb_photos', cardinality(v_photos));
end;
$$;

-- ── 7. Ce qu'il a envoyé (lecture seule, aucun montant) ─────────────────────
create or replace function public.sous_traitant_mes_envois(p_chantier_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if not exists (select 1 from public.chantiers c
                 where c.id = p_chantier_id and c.sous_traitant_id = v_f and c.mode_execution = 'sous_traite') then
    return null;                                               -- pas le sien : il n'existe pas pour lui
  end if;

  return jsonb_build_object(
    'comptes_rendus', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', r.id, 'date_jour', r.date_jour, 'texte', r.texte, 'auteur', r.auteur,
          'nb_photos', (select count(*) from public.sous_traitant_depots d where d.compte_rendu_id = r.id))
        order by r.date_jour desc, r.cree_le desc)
      from (select * from public.sous_traitant_comptes_rendus x
            where x.chantier_id = p_chantier_id and x.fournisseur_id = v_f
            order by x.date_jour desc, x.cree_le desc limit 50) r), '[]'::jsonb),
    'factures', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', d.id, 'nom_fichier', d.nom_fichier, 'depose_le', d.recu_le,
          'etat', case
            when d.facture_a_attribuer_id is null then 'retiree'
            when a.attribuee_le is not null then 'prise_en_compte'
            else 'recue' end)
        order by d.recu_le desc)
      from public.sous_traitant_depots d
      left join public.factures_a_attribuer a on a.id = d.facture_a_attribuer_id
      where d.chantier_id = p_chantier_id and d.fournisseur_id = v_f
        and d.nature = 'facture' and d.statut = 'recu'), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', d.id, 'type_document', d.type_document, 'nom_fichier', d.nom_fichier, 'depose_le', d.recu_le)
        order by d.recu_le desc)
      from public.sous_traitant_depots d
      where d.fournisseur_id = v_f and d.nature = 'document' and d.statut = 'recu'), '[]'::jsonb));
end;
$$;

revoke all on function public.sous_traitant_preparer_depot(text, text, text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.sous_traitant_confirmer_depot(uuid, uuid, boolean, text, bigint, text) from public, anon, authenticated;
revoke all on function public.sous_traitant_envoyer_compte_rendu(text, date, text, uuid[]) from public, anon, authenticated;
revoke all on function public.sous_traitant_mes_envois(text) from public, anon, authenticated;
grant execute on function public.sous_traitant_preparer_depot(text, text, text, text, text, bigint) to authenticated;
grant execute on function public.sous_traitant_envoyer_compte_rendu(text, date, text, uuid[]) to authenticated;
grant execute on function public.sous_traitant_mes_envois(text) to authenticated;
-- Réservée au serveur : jamais un compte connecté (l'empreinte et le contrôle
-- du fichier viennent de la fonction serveur).
grant execute on function public.sous_traitant_confirmer_depot(uuid, uuid, boolean, text, bigint, text) to service_role;
