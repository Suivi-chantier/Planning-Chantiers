-- ============================================================================
-- Chantiers sous-traités, tâche 1 (12/12/2026) — réglages en base.
-- Fichier projet : docs/projets/chantiers-sous-traites.md.
--
-- Migration PUREMENT ADDITIVE : des colonnes ajoutées à chantiers et à
-- fournisseurs. Aucune table créée (donc aucune nouvelle policy), aucune donnée
-- existante lue, réécrite ni supprimée, aucune policy, aucun droit, aucune
-- fonction SECURITY DEFINER touchés. Miroir planning_config inchangé (il ne
-- recopie que id, nom, couleur, statut, operation_id et donnees).
--
--   1. chantiers.mode_execution : 'interne' (par défaut) ou 'sous_traite'.
--      Tous les chantiers existants deviennent 'interne' par la valeur par
--      défaut : leur fonctionnement ne change pas.
--      chantiers.sous_traitant_id : la fiche fournisseur du sous-traitant
--      (vidée si la fiche est supprimée, le chantier reste).
--      chantiers.montant_sous_traite_ht : montant HT du contrat, facultatif
--      (vide = « montant sous-traité non renseigné », jamais 0).
--      chantiers.intervention_debut / intervention_fin : dates d'intervention
--      prévues du sous-traitant, facultatives.
--   2. fournisseurs.est_sous_traitant : marque « sous-traitant » (faux par
--      défaut pour les fournisseurs existants).
--      fournisseurs.regime_tva : 'franchise' | 'autoliquidation' | 'normale',
--      facultatif. fournisseurs.siret / contact / telephone : coordonnées
--      facultatives (l'e-mail existe déjà : fournisseurs.email).
--
-- Retour arrière : supprimer les colonnes ajoutées (aucune donnée antérieure
-- n'y était stockée).
-- ============================================================================

-- ─── 1. Chantier : mode d'exécution et sous-traitant ────────────────────────
alter table public.chantiers
  add column if not exists mode_execution         text    not null default 'interne',
  add column if not exists sous_traitant_id       uuid    references public.fournisseurs(id) on delete set null,
  add column if not exists montant_sous_traite_ht numeric,
  add column if not exists intervention_debut     date,
  add column if not exists intervention_fin       date,
  add constraint chantiers_mode_execution_valide
    check (mode_execution in ('interne', 'sous_traite')),
  add constraint chantiers_montant_sous_traite_positif
    check (montant_sous_traite_ht is null or montant_sous_traite_ht >= 0);
create index if not exists chantiers_sous_traitant_id_idx on public.chantiers (sous_traitant_id);

-- ─── 2. Fournisseur : marque sous-traitant, TVA, coordonnées ────────────────
alter table public.fournisseurs
  add column if not exists est_sous_traitant boolean not null default false,
  add column if not exists regime_tva        text,
  add column if not exists siret             text,
  add column if not exists contact           text,
  add column if not exists telephone         text,
  add constraint fournisseurs_regime_tva_valide
    check (regime_tva is null or regime_tva in ('franchise', 'autoliquidation', 'normale'));
