-- ============================================================================
-- Quotidien immobilier — tâche 15 du projet portail-client-invest : collecte
-- automatique des sources officielles, du lundi au vendredi à 6 h 15 (heure de
-- Paris), avant les brouillons de 7 h (tâche 16).
-- Projet : docs/projets/portail-client-invest.md ; règles : skill
-- .claude/skills/quotidien-immobilier/SKILL.md.
--
-- QUI FAIT QUOI
--   - Le catalogue des sources, la lecture des réponses et la normalisation
--     sont dans un module pur (src/Invest/quotidien/quotidienCollecte.mjs).
--   - Le téléchargement et l'écriture sont dans le job du dispatcher Vercel
--     (/api/cron-dispatcher?job=quotidien_collecte,
--     api/_cron/cron-quotidien-collecte.js), avec la clé serveur
--     (service_role) déjà utilisée par le dispatcher.
--   - Cette migration : les trois tables et le créneau planifié.
--
-- CHANGEMENT (3 tables, 3 index, 1 tâche planifiée, 1 table de sauvegarde ;
-- UNE donnée existante réécrite : planning_config.access_pages_invest, voir 5 ;
-- aucune fonction créée)
--   1. public.invest_quotidien_passages — un passage de la collecte (une ligne
--      par exécution). en_cours tant qu'il n'est pas terminé : un passage resté
--      en_cours = collecte interrompue, affichée comme telle au bureau.
--   2. public.invest_quotidien_collectes — résultat de CHAQUE source à CHAQUE
--      passage (unicité passage × source). Statuts :
--        reussie         source lue ; nb_nouveaux peut valoir 0 (« source lue,
--                        rien de nouveau ») ;
--        echec           source injoignable ou réponse illisible : motif
--                        obligatoire, JAMAIS « pas d'actualité » ;
--        non_configuree  clé d'accès absente : motif obligatoire (clé à obtenir).
--   3. public.invest_quotidien_elements — éléments collectés (titre, lien,
--      court résumé, date de publication de la source), UNIQUES par source
--      (source_id, cle) : un élément n'est jamais enregistré deux fois d'un jour
--      à l'autre. periode = week_end pour ce que le passage du lundi reprend
--      d'avant le lundi (récapitulatif du week-end).
--   RLS des trois tables : policy RESTRICTIVE profero_collaborateurs_seulement ;
--   lecture pour les collaborateurs Invest ayant la page « actualites »
--   (Actualités immobilières, barre principale de l'espace Invest : tous les
--   rôles Invest, décision de Matthieu du 14/12/2026) ; AUCUNE écriture pour
--   authenticated ni anon : seul le service_role (dispatcher) écrit. L'écran
--   ne montre le détail technique (motifs, clés manquantes) qu'à l'admin.
--   4. Tâche planifiée pg_cron « quotidien_collecte » : du LUNDI au VENDREDI à
--      6 h 15, heure de Paris, été comme hiver (planifiée à 4 h 15 et 5 h 15 UTC,
--      ne fait rien si l'heure de Paris n'est pas 6 h). Elle appelle
--      /api/cron-dispatcher?job=quotidien_collecte avec la clé rangée dans le
--      Vault (« cron_secret », même mécanisme que 20261109134233 et la tâche 14).
--   5. Accès : ajout de la page « actualites » à la liste de CHAQUE rôle de
--      planning_config.access_pages_invest (toute clé dont la valeur est un
--      tableau), sauf si elle y est déjà. AVANT : la valeur actuelle est
--      sauvegardée dans public.sauvegarde_20261214_access_pages_invest (RLS,
--      profero_collaborateurs_seulement, aucun droit pour anon/authenticated).
--      Rejouable sans doublon. Aucune autre clé touchée, rien côté Rénovation.
--
-- Aucune fonction SECURITY DEFINER ; jamais invest_dossier_etapes ; aucune
-- policy hors des nouvelles tables (et de la table de sauvegarde) ; rien n'est ouvert au portail client (les
-- éléments collectés ne sont pas des articles : la publication est la tâche 17).
-- Retour arrière : sql/202612_quotidien_collecte_rollback.sql
-- ============================================================================

-- 1. Passages ---------------------------------------------------------------------------------------
create table public.invest_quotidien_passages (
  id          uuid primary key default gen_random_uuid(),
  edition     date not null,
  statut      text not null default 'en_cours',
  declencheur text not null default 'planifie',
  debut_le    timestamptz not null default now(),
  fin_le      timestamptz,
  resume      jsonb not null default '{}'::jsonb,
  constraint invest_quotidien_passages_statut check (statut in ('en_cours', 'termine')),
  constraint invest_quotidien_passages_fin check ((statut = 'termine') = (fin_le is not null)),
  constraint invest_quotidien_passages_declencheur check (declencheur in ('planifie', 'manuel')),
  constraint invest_quotidien_passages_resume_objet check (jsonb_typeof(resume) = 'object')
);
create index invest_quotidien_passages_debut_idx on public.invest_quotidien_passages (debut_le desc);

-- 2. Résultat par source et par passage ------------------------------------------------------------
create table public.invest_quotidien_collectes (
  id          uuid primary key default gen_random_uuid(),
  passage_id  uuid not null references public.invest_quotidien_passages(id) on delete cascade,
  source_id   text not null,
  statut      text not null,
  nb_lus      integer not null default 0,
  nb_retenus  integer not null default 0,
  nb_nouveaux integer not null default 0,
  motif       text,
  details     jsonb not null default '{}'::jsonb,
  duree_ms    integer,
  cree_le     timestamptz not null default now(),
  constraint invest_quotidien_collectes_une_par_passage unique (passage_id, source_id),
  constraint invest_quotidien_collectes_source check (source_id ~ '^[a-z][a-z_]{1,39}$'),
  constraint invest_quotidien_collectes_statut check (statut in ('reussie', 'echec', 'non_configuree')),
  constraint invest_quotidien_collectes_motif_requis check (statut = 'reussie' or length(btrim(coalesce(motif, ''))) > 0),
  constraint invest_quotidien_collectes_compteurs check (nb_lus >= 0 and nb_retenus >= 0 and nb_nouveaux >= 0 and nb_retenus <= nb_lus and nb_nouveaux <= nb_retenus),
  constraint invest_quotidien_collectes_vide_si_pas_lue check (statut = 'reussie' or (nb_retenus = 0 and nb_nouveaux = 0)),
  constraint invest_quotidien_collectes_longueurs check (length(coalesce(motif, '')) <= 500),
  constraint invest_quotidien_collectes_details_objet check (jsonb_typeof(details) = 'object')
);
create index invest_quotidien_collectes_source_idx on public.invest_quotidien_collectes (source_id, cree_le desc);

-- 3. Éléments collectés (uniques par source) -------------------------------------------------------
create table public.invest_quotidien_elements (
  id               uuid primary key default gen_random_uuid(),
  source_id        text not null,
  cle              text not null,
  titre            text not null,
  lien             text not null,
  resume           text,
  date_publication date,
  rubrique         text not null,
  periode          text not null default 'jour',
  edition          date not null,
  passage_id       uuid references public.invest_quotidien_passages(id) on delete set null,
  cree_le          timestamptz not null default now(),
  constraint invest_quotidien_elements_unique unique (source_id, cle),
  constraint invest_quotidien_elements_source check (source_id ~ '^[a-z][a-z_]{1,39}$'),
  constraint invest_quotidien_elements_lien check (lien ~ '^https://' and length(lien) <= 600),
  constraint invest_quotidien_elements_textes check (length(btrim(titre)) > 0 and length(titre) <= 300 and length(cle) between 1 and 300 and length(coalesce(resume, '')) <= 600),
  constraint invest_quotidien_elements_rubrique check (rubrique in ('taux', 'conditions_bancaires', 'lois', 'fiscalite', 'jurisprudence', 'marche')),
  constraint invest_quotidien_elements_periode check (periode in ('jour', 'week_end'))
);
create index invest_quotidien_elements_edition_idx on public.invest_quotidien_elements (edition desc, source_id);

comment on table public.invest_quotidien_passages is
  'Quotidien immobilier (tâche 15 du projet portail-client-invest) : un passage de la collecte des sources. en_cours resté ainsi = collecte interrompue. Écrit seulement par le dispatcher (service_role).';
comment on table public.invest_quotidien_collectes is
  'Quotidien immobilier : résultat de chaque source à chaque passage — reussie (nb_nouveaux peut valoir 0 : source lue, rien de nouveau), echec (motif, jamais « pas d''actualité »), non_configuree (clé absente). Écrit seulement par le dispatcher (service_role).';
comment on table public.invest_quotidien_elements is
  'Quotidien immobilier : éléments collectés (titre, lien, résumé de la source), uniques par (source_id, cle). Matière des brouillons (tâche 16) ; jamais montrés tels quels aux clients. Écrit seulement par le dispatcher (service_role).';

-- RLS : collaborateurs seulement, lecture Invest (page « actualites »), écriture service_role seulement
alter table public.invest_quotidien_passages enable row level security;
create policy profero_collaborateurs_seulement on public.invest_quotidien_passages
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_quotidien_passages_lecture on public.invest_quotidien_passages for select to authenticated
  using ((select public.invest_peut_voir('actualites')));
revoke all on public.invest_quotidien_passages from public, anon, authenticated;
grant select on public.invest_quotidien_passages to authenticated;
grant select, insert, update on public.invest_quotidien_passages to service_role;

alter table public.invest_quotidien_collectes enable row level security;
create policy profero_collaborateurs_seulement on public.invest_quotidien_collectes
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_quotidien_collectes_lecture on public.invest_quotidien_collectes for select to authenticated
  using ((select public.invest_peut_voir('actualites')));
revoke all on public.invest_quotidien_collectes from public, anon, authenticated;
grant select on public.invest_quotidien_collectes to authenticated;
grant select, insert, update on public.invest_quotidien_collectes to service_role;

alter table public.invest_quotidien_elements enable row level security;
create policy profero_collaborateurs_seulement on public.invest_quotidien_elements
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_quotidien_elements_lecture on public.invest_quotidien_elements for select to authenticated
  using ((select public.invest_peut_voir('actualites')));
revoke all on public.invest_quotidien_elements from public, anon, authenticated;
grant select on public.invest_quotidien_elements to authenticated;
grant select, insert, update on public.invest_quotidien_elements to service_role;

-- 4. Créneau : du lundi au vendredi à 6 h 15, heure de Paris --------------------------------------
-- 4h15 UTC = 6h15 en été ; 5h15 UTC = 6h15 en hiver.
select cron.unschedule(jobname) from cron.job where jobname = 'quotidien_collecte';
select cron.schedule(
  'quotidien_collecte',
  '15 4,5 * * 1-5',
  $cmd$
do $do$
declare v_secret text;
begin
  if extract(hour from (now() at time zone 'Europe/Paris')) <> 6 then
    return; -- passage de l'autre saison : rien à faire
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if coalesce(v_secret, '') = '' then
    raise exception 'quotidien_collecte : secret cron_secret absent du Vault, aucun appel envoyé';
  end if;
  perform net.http_get(
    url := 'https://planning-chantiers.vercel.app/api/cron-dispatcher?job=quotidien_collecte',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 120000
  );
end
$do$;
$cmd$
);

-- 5. Accès : page « actualites » pour chaque rôle Invest enregistré ----------------------------------
-- Sauvegarde AVANT la réécriture (une seule ligne par clé : rejouer la migration ne l'écrase pas).
create table if not exists public.sauvegarde_20261214_access_pages_invest (
  key           text primary key,
  value         jsonb,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261214_access_pages_invest enable row level security;
do $pol$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sauvegarde_20261214_access_pages_invest' and policyname = 'profero_collaborateurs_seulement') then
    create policy profero_collaborateurs_seulement on public.sauvegarde_20261214_access_pages_invest
      as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
  end if;
end $pol$;
revoke all on public.sauvegarde_20261214_access_pages_invest from public, anon, authenticated;

insert into public.sauvegarde_20261214_access_pages_invest (key, value)
select key, value from public.planning_config where key = 'access_pages_invest'
on conflict (key) do nothing;

update public.planning_config set value = (
  select jsonb_object_agg(k, case
    when jsonb_typeof(v) = 'array' and not (v ? 'actualites') then v || '["actualites"]'::jsonb
    else v end)
  from jsonb_each(value) as t(k, v)), updated_at = now()
where key = 'access_pages_invest'
  and jsonb_typeof(value) = 'object'
  and exists (select 1 from jsonb_each(value) as t(k, v) where jsonb_typeof(v) = 'array' and not (v ? 'actualites'));
