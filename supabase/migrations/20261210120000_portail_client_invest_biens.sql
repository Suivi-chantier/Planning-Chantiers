-- ============================================================================
-- Portail client Invest v2 — tâche 8 : biens montrés au client.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : nouvelle
-- ouverture au client et modification d'une table métier, à montrer à
-- Matthieu avant application).
--
-- OÙ SONT LES BIENS DU CLIENT
--   La recherche d'un client est la liste de ses propositions
--   (invest_propositions : un client, un bien du Stock invest_biens, un statut).
--   Le bureau la gère dans la fiche Mission, onglet « Recherche & biens »
--   (src/Invest/dossiers/MissionBiens.jsx) ; aucun second suivi n'est créé.
--
-- CHANGEMENT
--   1. invest_propositions : trois colonnes, toutes vides ou fausses pour les
--      lignes existantes (aucune donnée lue, réécrite ni supprimée) :
--        montrer_client         booléen, FAUX par défaut : rien n'est montré
--                               tant que Profero ne coche pas la case ;
--        motif_ecart            motif d'un bien écarté, une valeur de la liste
--                               (src/Portail/biensVue.mjs, MOTIFS_ECART) ;
--        motif_ecart_precision  précision facultative, 300 caractères au plus,
--                               LUE PAR LE CLIENT : la base refuse un vendeur,
--                               une agence, des honoraires, une négociation,
--                               un lien ou une adresse e-mail.
--      Quatre contraintes :
--        - motif dans la liste ;
--        - précision non vide, 300 caractères au plus, sans mot interdit ;
--        - « Autre raison » exige une précision ;
--        - un bien MONTRÉ au client et ÉCARTÉ (statut « refusé ») a un motif.
--      Toutes les lignes existantes ont montrer_client = false et aucun motif :
--      aucune ne viole ces contraintes.
--      Droits de la table inchangés (policies invest_propositions_membres et
--      profero_collaborateurs_seulement) : le client n'y a toujours aucun accès.
--   2. public.portail_biens — vue client (security_barrier, appartient à
--      postgres comme les autres vues portail_*), filtrée sur
--      portail_client_id() ET montrer_client. Colonnes listées une par une :
--        id               identifiant technique de la proposition
--        type_bien        type de bien de la fiche visite, seulement une valeur
--                         de la liste du bureau (« Autre » et texte libre exclus)
--        ville            commune du bien (jamais l'adresse, ni le code postal)
--        surface          surface totale de la fiche visite (m²), si nombre > 0
--        prix             prix affiché du Stock (prix_vente), si > 0 ;
--                         jamais le montant de l'offre ni le prix négocié
--        statut           statut traduit pour le client : propose, visite_prevue,
--                         visite, retenu, ecarte (même correspondance que le
--                         bureau, statutBien() de src/Invest/dossiers/offre2Vue.mjs ;
--                         valeur inconnue = propose, comme le bureau)
--        motif_ecart      motif, seulement pour un bien écarté
--        motif_precision  précision, seulement pour un bien écarté
--        propose_le       date de la proposition
--      JAMAIS : adresse, code postal, coordonnées GPS, vendeur / interlocuteur
--      et son téléphone, agence, lien d'annonce, lien Drive, simulateur,
--      montant de l'offre, prix négocié, travaux, rendement, cash-flow,
--      commentaire (notes internes), référence interne, conseiller, source,
--      relance, statut du Stock, ni le JSON visite_data entier. Aucune photo :
--      les photos des biens sont rangées dans des données internes (dossier de
--      présentation, simulateur) et peuvent montrer la façade ou la rue.
--      Aucun compteur : la vue ne donne que les biens montrés, un par ligne.
--   3. public.portail_apercu_client — même fonction (définition en service,
--      version 20261210080649, identique à la migration 20261210090000), avec
--      la clé « biens » lue dans la vue portail_biens, mêmes colonnes que
--      l'écran du client. Toujours réservée aux administrateurs, STABLE
--      (lecture seule), search_path vide.
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_biens_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-biens.mjs
--                 node scripts/verif-portail-apercu.mjs
-- ============================================================================

-- 1. Case « Montrer au client » et motif d'écart ---------------------------------------------
alter table public.invest_propositions
  add column montrer_client boolean not null default false,
  add column motif_ecart text,
  add column motif_ecart_precision text;

comment on column public.invest_propositions.montrer_client is
  'Espace client : bien montré au client (carte « Les biens sélectionnés pour vous »). Faux par défaut.';
comment on column public.invest_propositions.motif_ecart is
  'Motif d''écart d''un bien (liste MOTIFS_ECART de src/Portail/biensVue.mjs). Obligatoire pour un bien montré au client et refusé.';
comment on column public.invest_propositions.motif_ecart_precision is
  'Précision du motif d''écart, LUE PAR LE CLIENT : 300 caractères, jamais de vendeur, d''agence, d''honoraires, de négociation ni de lien.';

alter table public.invest_propositions
  add constraint invest_propositions_motif_ecart_valeur check (
    motif_ecart is null or motif_ecart in ('prix_trop_eleve', 'rentabilite_insuffisante', 'travaux_trop_lourds', 'emplacement', 'etat_diagnostics', 'copropriete', 'vendu', 'autre')),
  add constraint invest_propositions_motif_precision_texte check (
    motif_ecart_precision is null or (
      char_length(btrim(motif_ecart_precision)) between 1 and 300
      and motif_ecart_precision !~* '\m(vendeurs?|vendeuses?|agences?|honoraires?)\M|n[eé]goci|https?://|www\.|@')),
  add constraint invest_propositions_motif_autre_precision check (
    motif_ecart is distinct from 'autre' or motif_ecart_precision is not null),
  add constraint invest_propositions_bien_montre_ecarte_motif check (
    montrer_client is not true or lower(btrim(coalesce(statut, ''))) <> 'refusé' or motif_ecart is not null);

-- 2. Vue client : biens montrés au client connecté, champs présentables seulement -------------
create view public.portail_biens with (security_barrier = true) as
  select
    p.id,
    case when (b.visite_data -> 'general' ->> 'type_bien') in ('Immeuble de rapport', 'Maison', 'Appartement', 'Local commercial', 'Mixte habitation / commerce', 'Terrain')
         then b.visite_data -> 'general' ->> 'type_bien' end as type_bien,
    nullif(left(btrim(b.ville), 80), '') as ville,
    case when jsonb_typeof(b.visite_data -> 'general' -> 'surface_totale') in ('number', 'string')
          and (b.visite_data -> 'general' ->> 'surface_totale') ~ '^\s*[0-9]+([.,][0-9]+)?\s*$'
         then nullif(replace(btrim(b.visite_data -> 'general' ->> 'surface_totale'), ',', '.')::numeric, 0) end as surface,
    case when b.prix_vente > 0 then b.prix_vente end as prix,
    case lower(btrim(coalesce(p.statut, '')))
      when 'visite prévue' then 'visite_prevue'
      when 'visite programmée' then 'visite_prevue'
      when 'visité' then 'visite'
      when 'retenu' then 'retenu'
      when 'offre en cours' then 'retenu'
      when 'refusé' then 'ecarte'
      else 'propose' end as statut,
    case when lower(btrim(coalesce(p.statut, ''))) = 'refusé' then p.motif_ecart end as motif_ecart,
    case when lower(btrim(coalesce(p.statut, ''))) = 'refusé' then nullif(btrim(p.motif_ecart_precision), '') end as motif_precision,
    p.date_proposition as propose_le
  from public.invest_propositions p
  join public.invest_biens b on b.id = p.bien_id
  where p.montrer_client is true
    and p.client_id = (select public.portail_client_id());
comment on view public.portail_biens is
  'Espace client : biens que Profero a choisi de montrer au client connecté (portail_client_id() et montrer_client), avec leur statut et, pour un bien écarté, le motif. Jamais l''adresse, le vendeur, l''agence, le lien d''annonce, l''offre ni les notes. Tâche 8 du projet portail-client-invest.';

revoke all on public.portail_biens from public, anon, authenticated;
grant select on public.portail_biens to authenticated;

-- 3. Aperçu admin : même écran que le client, biens sélectionnés compris ----------------------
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
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes, critères de recherche et biens sélectionnés compris) sous l''identité du compte portail du client. Tâches 3, 5b, 6, 7 et 8 du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
