-- ============================================================================
-- Chiffrages types (T1, T2, T3…) — demande de François du 14/12/2026.
--
-- Un chiffrage type est une ligne de profero_projets dont `modele_nom` est
-- renseigné. Il porte des ouvrages (profero_ouvrages_selectionnes) comme un
-- chiffrage normal, mais n'a ni client, ni chantier, ni devis ProGBat. Le
-- bouton « Créer un chiffrage à partir de ce type » recopie ses ouvrages dans
-- un nouveau chiffrage ; le type n'est jamais modifié.
--
-- Migration PUREMENT ADDITIVE : une colonne nullable, un index partiel.
-- Aucune ligne existante modifiée (toutes restent à NULL = chiffrage normal).
-- Aucune nouvelle table : la policy profero_collaborateurs_seulement de
-- profero_projets s'applique déjà aux chiffrages types.
-- Appliquée le 14/12/2026 (version 20261214094707), accord de François.
-- Retour arrière : alter table public.profero_projets drop column modele_nom;
-- ============================================================================

alter table public.profero_projets
  add column if not exists modele_nom text;

comment on column public.profero_projets.modele_nom is
  'Nom du chiffrage type (T1, T2…). NULL = chiffrage normal (client). Un chiffrage type n''a ni client, ni chantier, ni devis ProGBat.';

-- Un nom de type n'existe qu'une fois (sans tenir compte des majuscules).
create unique index if not exists profero_projets_modele_nom_unique
  on public.profero_projets (lower(btrim(modele_nom)))
  where modele_nom is not null;
