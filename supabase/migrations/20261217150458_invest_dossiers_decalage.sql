-- ============================================================================
-- CRM Clients — frise en 4 phases (docs/projets/crm-frise-4-phases.md), tâche 3b :
-- décaler un dossier (reprise prévue plus tard).
--
-- Migration PUREMENT ADDITIVE : sept colonnes facultatives sur public.invest_dossiers, toutes vides
-- pour les dossiers existants. Aucune donnée réécrite, aucune policy, aucun droit, aucune vue, aucune
-- fonction (ni SECURITY DEFINER ni autre), aucun déclencheur touché.
--
-- Un dossier « décalé » est un dossier au statut existant « suspendu » (STATUTS_DOSSIER). Le geste
-- « Décaler le dossier » (src/Invest/crm/decalageDossier.mjs) écrit :
--   date_reprise_prevue    date à laquelle le conseiller prévoit de reprendre le dossier ;
--   motif_decalage         motif interne (jamais montré au client), 500 caractères au plus ;
--   decale_le / decale_par_id   quand et par qui (modèle des colonnes *_par_id existantes) ;
--   statut_avant_decalage  statut rendu à la reprise (ouvert ou actif).
-- Le geste « Reprendre le dossier » remet le statut d'avant et écrit repris_le / repris_par_id ; la
-- date de reprise prévue et le motif restent sur la ligne (historique du dernier décalage) ; le
-- changement de statut est en plus tracé par le déclencheur existant invest_dossiers_journal.
--
-- Aucune contrainte « date obligatoire si suspendu » : un dossier est déjà suspendu sans date
-- (reprise du 30/09/2026) ; l'écran l'affiche « date de reprise non renseignée ».
-- VÉRIFICATION : node scripts/verif-crm-decalage.mjs
-- ============================================================================

alter table public.invest_dossiers
  add column date_reprise_prevue   date,
  add column motif_decalage        text,
  add column decale_le             timestamptz,
  add column decale_par_id         uuid references public.utilisateurs(id) on delete set null,
  add column statut_avant_decalage text,
  add column repris_le             timestamptz,
  add column repris_par_id         uuid references public.utilisateurs(id) on delete set null;

alter table public.invest_dossiers
  add constraint invest_dossiers_motif_decalage_longueur
    check (motif_decalage is null or length(motif_decalage) <= 500),
  add constraint invest_dossiers_statut_avant_decalage_check
    check (statut_avant_decalage is null or statut_avant_decalage in ('ouvert', 'actif'));

comment on column public.invest_dossiers.date_reprise_prevue is 'Décalage (tâche 3b crm-frise-4-phases) : reprise prévue le. Vide = non renseignée.';
comment on column public.invest_dossiers.motif_decalage is 'Décalage : motif interne, jamais montré au client.';
comment on column public.invest_dossiers.statut_avant_decalage is 'Décalage : statut rendu par « Reprendre le dossier » (ouvert ou actif).';
