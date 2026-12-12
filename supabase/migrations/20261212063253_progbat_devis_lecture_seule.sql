-- ============================================================================
-- Tableau d'avancement des situations, tâche 1a-bis (12/12/2026) — lecture
-- seule des devis ProGBat. Fichier projet :
-- docs/projets/tableau-avancement-situations.md.
--
-- Migration PUREMENT ADDITIVE :
--   1. table public.progbat_devis : un devis ProGBat par ligne (clé = id du
--      devis ProGBat), remplie par l'Edge Function progbat-devis-statut-cron
--      (action « devis », GET /company/quotes, aucune écriture vers ProGBat).
--      Logique de transformation : src/Renovation/progbatDevis.mjs.
--   2. RLS activée + policy RESTRICTIVE profero_collaborateurs_seulement
--      (invariant « réservé aux collaborateurs »). AUCUNE autre policy : comme
--      progbat_quote_exports, la table n'est lue et écrite que par le
--      service_role (fonction serveur). L'ouverture en lecture à un écran est
--      une décision séparée.
--   3. tâche planifiée pg_cron « progbat-devis-lecture » : toutes les heures
--      (minute 41) de 6 h à 19 h UTC, même mécanisme et même secret (coffre
--      « progbat_billing_cron_secret ») que « progbat-devis-statut ».
--
-- Aucune donnée existante lue, réécrite ni supprimée ; aucune fonction
-- SECURITY DEFINER ; aucun droit existant modifié.
-- Retour arrière : select cron.unschedule('progbat-devis-lecture');
--                  drop table public.progbat_devis;
-- ============================================================================

-- ─── 1. Table des devis ProGBat ─────────────────────────────────────────────
create table public.progbat_devis (
  progbat_quote_id     bigint primary key check (progbat_quote_id > 0),
  code                 text not null,                -- « D-260264 »
  objet                text,                         -- libellé du devis (object)
  progbat_business_id  bigint,                       -- affaire ProGBat (businessId, 0 → null)
  affaire_libelle      text,                         -- businessLabel
  progbat_yard_id      bigint,                       -- chantier ProGBat (yardId, 0 → null)
  yard_libelle         text,                         -- yardLabel
  progbat_third_id     bigint,                       -- client ProGBat (thirdId)
  client_nom           text,                         -- clientBusinessName, sinon clientName
  montant_ht           numeric,                      -- dealNetTotal
  montant_tva          numeric,                      -- dealTaxes
  montant_ttc          numeric,                      -- dealAtiTotal
  statut               integer,                      -- 0 étude, 1 accepté, 2 refusé, 6 en attente
  statut_le            date,                         -- statusDate (date d'acceptation si statut 1)
  date_document        date,                         -- documentDate
  date_validite        date,                         -- validityDate
  revision_numero      integer,                      -- revisionNumber
  nature               text not null check (nature in ('principal', 'avenant')),
  nature_motif         text not null,                -- pourquoi principal / avenant
  present_dans_progbat boolean not null default true, -- false : disparu de la liste ProGBat
  lu_le                timestamptz not null,         -- dernière lecture
  cree_le              timestamptz not null default now()
);
comment on table public.progbat_devis is
  'Devis ProGBat lus en lecture seule (GET /company/quotes) par progbat-devis-statut-cron, action devis. Tableau d''avancement, tâche 1a-bis.';
create index progbat_devis_yard_idx on public.progbat_devis (progbat_yard_id);
create index progbat_devis_business_idx on public.progbat_devis (progbat_business_id);

-- ─── 2. Réservé aux collaborateurs ──────────────────────────────────────────
alter table public.progbat_devis enable row level security;
create policy profero_collaborateurs_seulement on public.progbat_devis
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- ─── 3. Tâche planifiée : lecture des devis (GET ProGBat) ───────────────────
select cron.schedule(
  'progbat-devis-lecture',
  '41 6-19 * * *',
  $cron$
  select net.http_post(
    url := 'https://yooksnzhlffqgpzkcjhl.supabase.co/functions/v1/progbat-devis-statut-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-progbat-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'progbat_billing_cron_secret')
    ),
    body := '{"action":"devis"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
