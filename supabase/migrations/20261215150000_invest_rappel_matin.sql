-- ============================================================================
-- CRM Invest suivi avec rigueur — tâche 5 : rappel du matin des commerciaux.
-- Projet : docs/projets/crm-rigueur-commerciaux.md.
--
-- QUI FAIT QUOI
--   - Les comptes (actions du jour, prospects en retard) sont calculés par le
--     module pur partagé supabase/functions/_partage/investRappelMatin.mjs, qui
--     s'appuie sur journeeConseiller (_partage/prospectionSuivi.mjs) : mêmes
--     chiffres que « Ma journée ».
--   - La fonction Edge invest-rappel-matin envoie la notification (Web Push) et
--     l'e-mail (API Gmail), et tient le journal ci-dessous.
--   - Elle est appelée par le dispatcher Vercel
--     (/api/cron-dispatcher?job=invest_rappel_matin) avec la clé serveur du
--     projet (même chemin que portail_recap_hebdo) : aucun nouveau secret.
--
-- CHANGEMENT (purement additif : 1 table, 1 index unique, 1 policy RESTRICTIVE,
-- 1 tâche planifiée ; aucune donnée existante modifiée, aucune fonction)
--   1. public.invest_rappels_matin — journal : une ligne par commercial et par
--      jour (unicité : un rappel ne part jamais deux fois le même jour).
--      Statuts :
--        en_cours         réservé avant l'envoi (resté ainsi = interrompu,
--                         jamais relancé automatiquement) ;
--        envoye           au moins un canal a abouti (détail par canal) ;
--        erreur           aucun canal n'a abouti (motif) ;
--        rien_a_signaler  0 action et 0 retard : AUCUN envoi ;
--        impossible       comptes impossibles à établir (ex. nom absent du
--                         compte) : AUCUN envoi, motif.
--      Ni adresse ni texte gardés : comptes et statuts seulement.
--      RLS : policy RESTRICTIVE profero_collaborateurs_seulement ; AUCUNE
--      policy permissive et aucun droit pour authenticated ni anon : seul le
--      service_role (fonction Edge) lit et écrit. Aucun droit d'accès nouveau.
--   2. Tâche planifiée pg_cron « invest_rappel_matin » : du lundi au vendredi à
--      7 h 30 (heure de Paris, été comme hiver : planifiée à 5 h 30 et 6 h 30
--      UTC, ne fait rien si l'heure de Paris n'est pas 7 h). Elle appelle
--      /api/cron-dispatcher?job=invest_rappel_matin avec la clé rangée dans le
--      Vault (« cron_secret », même mécanisme que 20261109134233). Secret absent :
--      aucun appel, erreur visible dans cron.job_run_details.
--
-- Jamais invest_dossier_etapes ; aucune fonction SECURITY DEFINER ; aucune
-- policy hors de la nouvelle table.
--
-- RETOUR ARRIÈRE (non destructif pour les données métier) :
--   select cron.unschedule('invest_rappel_matin');
--   drop table public.invest_rappels_matin;
-- ============================================================================

-- 1. Journal --------------------------------------------------------------------------------------
create table public.invest_rappels_matin (
  id              uuid primary key default gen_random_uuid(),
  utilisateur_id  uuid not null references public.utilisateurs(id) on delete cascade,
  jour            date not null,
  statut          text not null,
  actions         integer,
  retards         integer,
  push_statut     text,
  email_statut    text,
  motif           text,
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now(),
  envoye_le       timestamptz,
  constraint invest_rappels_matin_un_par_jour unique (utilisateur_id, jour),
  constraint invest_rappels_matin_statut_valeur check (statut in ('en_cours', 'envoye', 'erreur', 'rien_a_signaler', 'impossible')),
  constraint invest_rappels_matin_motif_requis check (statut not in ('erreur', 'impossible') or length(btrim(coalesce(motif, ''))) > 0),
  constraint invest_rappels_matin_envoye_date check ((statut = 'envoye') = (envoye_le is not null)),
  constraint invest_rappels_matin_comptes check (coalesce(actions, 0) >= 0 and coalesce(retards, 0) >= 0),
  constraint invest_rappels_matin_longueurs check (length(coalesce(motif, '')) <= 500 and length(coalesce(push_statut, '')) <= 40 and length(coalesce(email_statut, '')) <= 40)
);

comment on table public.invest_rappels_matin is
  'Journal du rappel du matin des commerciaux Invest (une ligne par commercial et par jour). Écrit et lu seulement par la fonction Edge invest-rappel-matin (service_role). Tâche 5 du projet crm-rigueur-commerciaux.';

alter table public.invest_rappels_matin enable row level security;
create policy profero_collaborateurs_seulement on public.invest_rappels_matin
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on public.invest_rappels_matin from public, anon, authenticated;
grant select, insert, update on public.invest_rappels_matin to service_role;

-- 2. Créneau : lundi à vendredi, 7 h 30 heure de Paris ------------------------------------------
-- 05h30 UTC = 7h30 en été ; 06h30 UTC = 7h30 en hiver.
select cron.unschedule(jobname) from cron.job where jobname = 'invest_rappel_matin';
select cron.schedule(
  'invest_rappel_matin',
  '30 5,6 * * 1-5',
  $cmd$
do $do$
declare v_secret text;
begin
  if extract(hour from (now() at time zone 'Europe/Paris')) <> 7 then
    return; -- passage de l'autre saison : rien à faire
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if coalesce(v_secret, '') = '' then
    raise exception 'invest_rappel_matin : secret cron_secret absent du Vault, aucun appel envoyé';
  end if;
  perform net.http_get(
    url := 'https://planning-chantiers.vercel.app/api/cron-dispatcher?job=invest_rappel_matin',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 120000
  );
end
$do$;
$cmd$
);
