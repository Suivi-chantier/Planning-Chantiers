-- Pôle Énergie, tâche 3.2 — outillage fluides avec étalonnage, rattaché au
-- module Matériel existant (table public.materiel, page « Inventaire des
-- équipes »). docs/projets/pole-energie.md.
--
-- Migration PUREMENT ADDITIVE : cinq colonnes nouvelles, toutes facultatives
-- et sans valeur par défaut (les 188 outils existants restent inchangés, à
-- null). Aucune table, aucune policy, aucun droit, aucune fonction : les
-- colonnes suivent les règles d'accès déjà en place sur materiel
-- (profero_collaborateurs_seulement, materiel_bureau_all,
-- materiel_ouvrier_sel) et le droit de table existant d'authenticated.
--
-- Retour arrière :
--   alter table public.materiel
--     drop column outillage_fluides, drop column numero_serie,
--     drop column date_dernier_etalonnage, drop column periodicite_etalonnage_mois,
--     drop column certificat_etalonnage;

alter table public.materiel
  add column outillage_fluides text
    constraint materiel_outillage_fluides_valeurs check (outillage_fluides in (
      'detecteur_fuites', 'station_recuperation', 'pompe_vide', 'vacuometre', 'balance_charge', 'manifold')),
  add column numero_serie text,
  add column date_dernier_etalonnage date,
  add column periodicite_etalonnage_mois integer
    constraint materiel_periodicite_etalonnage_bornes check (periodicite_etalonnage_mois between 1 and 120),
  add column certificat_etalonnage text;

comment on column public.materiel.outillage_fluides is
  'Pôle Énergie : type d''outillage fluides (null = outil ordinaire). Détecteur de fuites, station de récupération, pompe à vide, vacuomètre, balance de charge, manifold.';
comment on column public.materiel.numero_serie is
  'Numéro de série du fabricant (le code inscrit sur l''outil reste dans code).';
comment on column public.materiel.date_dernier_etalonnage is
  'Pôle Énergie : date du dernier étalonnage (null = non renseignée, jamais « à jour »).';
comment on column public.materiel.periodicite_etalonnage_mois is
  'Pôle Énergie : périodicité d''étalonnage en mois ; null = valeur par défaut du type (12 mois pour le détecteur de fuites, src/Energie/outillageFluides.mjs).';
comment on column public.materiel.certificat_etalonnage is
  'Pôle Énergie : référence du certificat d''étalonnage (texte, aucun fichier stocké).';
