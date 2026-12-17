-- ============================================================================
-- CRM Clients — frise en 4 phases (docs/projets/crm-frise-4-phases.md), tâche 2 :
-- jalons cochés à la main par le conseiller.
--
-- public.invest_dossier_jalons : UNE ligne au plus par mission et par jalon (clé de JALONS_CRM,
-- src/Invest/crm/phasesCrm.mjs). Seuls les jalons qu'aucune donnée existante ne prouve sont cochés ici ;
-- la phase du dossier n'est PAS stockée : elle se calcule (phaseDuDossier) à partir des données et de
-- ces lignes.
--   etat        fait | sans_objet | annule (case décochée : la ligne reste, avec qui et quand) ;
--   date_jalon  date à laquelle le jalon a été atteint (obligatoire si « fait ») ;
--   coche_par_id / annule_par_id  fiche utilisateurs de l'auteur (modèle invest_dossier_etapes.modifie_par_id).
-- Rien n'est supprimé : aucun droit de suppression n'est accordé (décocher = etat « annule »).
-- Aucune reprise : aucune ligne n'est créée pour les dossiers existants.
--
-- Accès : modèle des tables invest_dossier_* (CRM : invest_peut_voir('crm')) + restrictive
-- « collaborateurs seulement ». Rien pour le client ni pour anon. Aucune fonction SECURITY DEFINER.
-- VÉRIFICATION : node scripts/verif-crm-jalons-coches.mjs
-- ============================================================================

create table public.invest_dossier_jalons (
  id             uuid primary key default gen_random_uuid(),
  dossier_id     uuid not null references public.invest_dossiers(id) on delete cascade,
  jalon          text not null check (jalon in (
                   'mission_signee', 'documents_recus', 'analyse_faite', 'strategie_validee',
                   'visites', 'projet_presente', 'offre_acceptee', 'compromis_signe',
                   'dossier_bancaire', 'offre_pret', 'conditions_levees', 'acte_signe',
                   'travaux', 'mise_en_location', 'bien_loue')),
  etat           text not null default 'fait' check (etat in ('fait', 'sans_objet', 'annule')),
  date_jalon     date,
  commentaire    text check (commentaire is null or length(commentaire) <= 1000),
  coche_par_id   uuid references public.utilisateurs(id) on delete set null,
  annule_le      timestamptz,
  annule_par_id  uuid references public.utilisateurs(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint invest_dossier_jalons_unique unique (dossier_id, jalon),
  constraint invest_dossier_jalons_date_si_fait check (etat <> 'fait' or date_jalon is not null),
  constraint invest_dossier_jalons_annulation check ((etat = 'annule') = (annule_le is not null))
);

alter table public.invest_dossier_jalons enable row level security;
revoke all on public.invest_dossier_jalons from public, anon, authenticated;
grant select, insert, update on public.invest_dossier_jalons to authenticated;
create policy invest_dossier_jalons_crm on public.invest_dossier_jalons for all to authenticated
  using ((select public.invest_peut_voir('crm'))) with check ((select public.invest_peut_voir('crm')));
-- Règle du dépôt : toute nouvelle table reçoit la restrictive 3a.
create policy profero_collaborateurs_seulement on public.invest_dossier_jalons as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
