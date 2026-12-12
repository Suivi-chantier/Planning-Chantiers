-- ============================================================================
-- Chantiers sous-traités, tâche 12 (12/12/2026) — consignes pour le sous-traitant.
-- Fichier projet : docs/projets/chantiers-sous-traites.md (réponse de François
-- du 12/12 : un champ « consignes pour le sous-traitant » est créé sur le
-- chantier ; les notes actuelles restent internes).
--
-- Migration PUREMENT ADDITIVE : une colonne texte facultative sur chantiers.
-- Aucune table créée (donc aucune nouvelle policy), aucune donnée existante
-- lue, réécrite ni supprimée, aucune policy, aucun droit, aucune fonction
-- touchés. Miroir planning_config inchangé (il ne recopie que id, nom,
-- couleur, statut, operation_id, mode_execution et donnees).
--
-- La colonne est saisie dans le bloc « Exécution » de la fiche chantier
-- (lue et écrite par chantiersTables.mjs). Le sous-traitant ne la lit PAS
-- directement (il ne lit aucune table) : elle lui sera montrée par
-- sous_traitant_chantier(), modifiée dans une migration séparée
-- (20261212160100_sous_traitant_chantier_consignes.sql, droits d'accès).
--
-- Contrôle : 4 000 caractères au plus (même limite que l'écran).
-- Retour arrière : alter table public.chantiers drop column consignes_sous_traitant;
-- (aucune donnée antérieure n'y était stockée).
-- ============================================================================

alter table public.chantiers
  add column if not exists consignes_sous_traitant text,
  add constraint chantiers_consignes_sous_traitant_longueur
    check (consignes_sous_traitant is null or char_length(consignes_sous_traitant) <= 4000);
