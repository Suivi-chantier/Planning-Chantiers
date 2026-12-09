-- ============================================================================
-- Portail client Invest v2 — tâche 1c : le téléphone saisi par le client
-- attend la validation du conseiller.
-- Projet : docs/projets/portail-client-invest.md. Décision de Matthieu
-- (09/12/2026) : « OK pour la validation du conseiller. »
--
-- AVANT : public.portail_maj_telephone(tel) écrivait directement dans
--   invest_clients.telephone.
-- APRÈS : le numéro saisi par le client devient une DEMANDE, rangée dans la
--   table d'attente existante invest_portail_reponses (section « telephone »,
--   donnees = {"telephone": "..."}), au statut « soumis ». La fiche client garde
--   l'ancien numéro tant qu'un collaborateur n'a pas accepté.
--
-- CE QUE FAIT CETTE MIGRATION
--   1. invest_portail_reponses accepte la section « telephone » (contrainte de
--      section élargie : aucune ligne existante n'est réécrite).
--   2. Index unique : au plus UNE demande de téléphone en attente par client.
--   3. portail_maj_telephone(tel) est REMPLACÉE (même signature, mêmes droits,
--      même contrôle du format : erreur 22023). Elle n'écrit plus dans
--      invest_clients : la demande en attente précédente passe « remplace » et
--      une nouvelle demande « soumis » est créée. Un numéro identique au numéro
--      actuel de la fiche annule simplement la demande en attente.
--   4. Nouvelle fonction invest_traiter_telephone_portail(id, accepter, note),
--      SECURITY INVOKER (droits de l'appelant, aucun privilège ajouté) :
--      SEULE écriture du téléphone venue du portail. Elle exige un collaborateur
--      actif ayant la page « crm » ou « structuration » (mêmes règles que le
--      traitement actuel des réponses), puis passe par les policies RLS
--      existantes de invest_clients et invest_portail_reponses. Un client du
--      portail (profero_population = client_invest) ou un visiteur anonyme est
--      refusé (42501) ; anon n'a pas le droit d'exécution.
--
-- RIEN D'AUTRE : aucune vue ni policy modifiée. La vue portail_reponses (et
--   donc l'aperçu admin portail_apercu_client, qui la lit) montre déjà au
--   client la dernière ligne de chaque section, y compris « telephone ».
--   portail_enregistrer_reponse refuse toujours la section « telephone ».
--   Aucune écriture dans invest_dossier_etapes.
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_telephone_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-telephone.mjs
-- ============================================================================

-- 1. Section « telephone » autorisée dans la table d'attente.
alter table public.invest_portail_reponses drop constraint invest_portail_reponses_section_check;
alter table public.invest_portail_reponses add constraint invest_portail_reponses_section_check
  check (section in ('foyer', 'flux', 'patrimoine', 'dettes', 'objectifs', 'telephone'));

-- 2. Une seule demande de téléphone en attente par client.
create unique index invest_portail_reponses_telephone_attente_uniq
  on public.invest_portail_reponses (client_id) where section = 'telephone' and statut = 'soumis';

-- 3. Le client demande un changement de téléphone (il n'écrit plus dans sa fiche).
create or replace function public.portail_maj_telephone(p_telephone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare cid uuid := public.portail_client_id(); t text := btrim(coalesce(p_telephone, '')); actuel text;
begin
  if cid is null then raise exception 'Accès refusé' using errcode = '42501'; end if;
  if t !~ '^[0-9+ ().-]{6,25}$' then raise exception 'Numéro de téléphone invalide' using errcode = '22023'; end if;
  -- Deux saisies simultanées du même client : traitées l'une après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('portail_telephone:' || cid::text, 0));
  -- La dernière saisie remplace la demande en attente.
  update public.invest_portail_reponses set statut = 'remplace', modifie_le = now()
    where client_id = cid and section = 'telephone' and statut = 'soumis';
  select btrim(coalesce(c.telephone, '')) into actuel from public.invest_clients c where c.id = cid;
  if t is distinct from actuel then
    -- clock_timestamp() : deux saisies d'une même transaction restent ordonnées (vue portail_reponses).
    insert into public.invest_portail_reponses (client_id, section, donnees, statut, cree_le, soumis_le)
    values (cid, 'telephone', jsonb_build_object('telephone', t), 'soumis', clock_timestamp(), clock_timestamp());
  end if;
end;
$$;
revoke all on function public.portail_maj_telephone(text) from public, anon;
grant execute on function public.portail_maj_telephone(text) to authenticated;

-- 4. Le conseiller accepte (le téléphone de la fiche change) ou refuse (motif facultatif).
create or replace function public.invest_traiter_telephone_portail(p_reponse_id uuid, p_accepter boolean, p_note text default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d record;
  t text;
  qui text;
  note text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '[[:cntrl:]]', ' ', 'g')), 500), '');
  n int;
begin
  if not (coalesce(public.est_collaborateur_actif(), false)
          and (coalesce(public.invest_peut_voir('crm'), false) or coalesce(public.invest_peut_voir('structuration'), false))) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_reponse_id is null or p_accepter is null then raise exception 'Demande invalide' using errcode = '22023'; end if;
  select r.id, r.client_id, r.donnees into d
    from public.invest_portail_reponses r
    where r.id = p_reponse_id and r.section = 'telephone' and r.statut = 'soumis'
    for update;
  if d.id is null then raise exception 'Demande introuvable ou déjà traitée' using errcode = 'P0002'; end if;
  select coalesce(nullif(btrim(u.nom), ''), u.email) into qui
    from public.utilisateurs u where lower(btrim(u.email)) = lower(btrim(auth.email())) and u.actif is true limit 1;
  qui := coalesce(qui, auth.email());
  if p_accepter then
    t := btrim(coalesce(d.donnees ->> 'telephone', ''));
    if t !~ '^[0-9+ ().-]{6,25}$' then raise exception 'Numéro de téléphone invalide' using errcode = '22023'; end if;
    update public.invest_clients set telephone = t where id = d.client_id;
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'Accès refusé' using errcode = '42501'; end if;
  end if;
  update public.invest_portail_reponses
    set statut = case when p_accepter then 'valide' else 'refuse' end,
        traite_par = qui, traite_le = now(), modifie_le = now(), note_traitement = note
    where id = d.id and statut = 'soumis';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Accès refusé' using errcode = '42501'; end if;
  return jsonb_build_object('id', d.id, 'statut', case when p_accepter then 'valide' else 'refuse' end);
end;
$$;
revoke all on function public.invest_traiter_telephone_portail(uuid, boolean, text) from public, anon;
grant execute on function public.invest_traiter_telephone_portail(uuid, boolean, text) to authenticated;
