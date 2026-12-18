-- Projet fiche-client-salesforce, tâche 5 — onglet « Biens » de la fiche client.
-- Migration PUREMENT ADDITIVE : deux colonnes facultatives sur la table des biens proposés aux clients.
--   - avis_client : ce que le client pense du bien, noté par le conseiller (aucun champ n'existait par bien) ;
--   - visite_le   : date de la visite du bien (le jalon « Visites » prend la PREMIÈRE date, décision de Matthieu).
-- La raison d'un refus existe déjà (motif_ecart / motif_ecart_precision) : rien n'est ajouté pour elle.
-- Aucune reprise de données. Aucune policy modifiée : celles de la table (invest_propositions_membres et
-- profero_collaborateurs_seulement) couvrent déjà les nouvelles colonnes. La vue portail_biens liste ses colonnes
-- une à une : le client ne voit ni l'avis noté par le conseiller ni la date de visite.
alter table public.invest_propositions add column if not exists avis_client text;
alter table public.invest_propositions add column if not exists visite_le date;
comment on column public.invest_propositions.avis_client is
  'Avis du client sur le bien, noté par le conseiller (fiche client, onglet Biens). Vide = non renseigné.';
comment on column public.invest_propositions.visite_le is
  'Date de la visite du bien. Vide = non renseignée (le jalon Visites retombe alors sur la date de proposition).';
