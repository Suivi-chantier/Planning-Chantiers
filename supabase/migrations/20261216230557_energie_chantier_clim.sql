-- ============================================================================
-- Profero Énergie — marquer un chantier « clim » (tâche 1).
-- Projet : docs/projets/profero-energie.md.
--
-- PUREMENT ADDITIF : une seule colonne ajoutée à public.chantiers, valeur par
-- défaut « non » pour tous les chantiers existants. Aucune policy, aucune
-- fonction, aucune donnée réécrite.
--
-- ÉTAT : APPLIQUÉE le 16/12/2026 (version enregistrée 20261216230557).
-- Vérifié avant : colonne absente. Vérifié après : colonne boolean NOT NULL
-- default false ; 90 chantiers, aucun marqué clim.
--
-- Lecture / écriture : chantiersTables.mjs (COLONNES_CHANTIER_ENERGIE),
-- case « Chantier clim — Profero Énergie » de la fiche chantier.
-- ============================================================================
alter table public.chantiers add column if not exists est_clim boolean not null default false;
comment on column public.chantiers.est_clim is 'Chantier clim — Profero Énergie (pose et mise en service de climatisation). Coché depuis la fiche chantier.';
