-- DIAGNOSTIC — LECTURE SEULE (aucune écriture). À passer par Matthieu dans l'éditeur SQL.
--
-- Contexte : jusqu'ici, convertir un prospect en client écrivait la date du jour dans
-- invest_clients.date_signature. Cette date alimente le score « contrat signé », le filtre
-- « signés », le Suivi financier par mois, le tableau de bord et Finance.
-- Objectif : repérer les clients dont la date de signature vient très probablement de la
-- conversion et non d'une vraie signature. NE RIEN CORRIGER avant d'avoir regardé la liste.
--
-- 1) Combien de clients sont concernés ?
SELECT
  count(*)                                                        AS clients_issus_de_prospection,
  count(*) FILTER (WHERE c.date_signature IS NOT NULL)            AS avec_date_signature,
  count(*) FILTER (WHERE c.date_signature::date = c.created_at::date) AS date_signature_egale_date_creation
FROM public.invest_clients c
WHERE c.strategie_data->>'origine' = 'CRM Prospection';

-- 2) Détail à relire à la main : une ligne par client suspect.
--    « date_signature_egale_date_creation » = vrai est le signe d'une date posée par la conversion.
--    nb_dossiers > 0 est un indice qu'une mission existe réellement (donc peut-être une vraie signature).
SELECT c.id, c.nom, c.prenom, c.statut,
       c.date_signature::date                      AS date_signature,
       c.created_at::date                          AS cree_le,
       (c.date_signature::date = c.created_at::date) AS date_signature_egale_date_creation,
       p.statut                                    AS statut_prospect,
       p.converted_at::date                        AS converti_le,
       (SELECT count(*) FROM public.invest_dossiers d WHERE d.client_id = c.id) AS nb_dossiers
FROM   public.invest_clients c
LEFT JOIN public.invest_prospects p ON p.converted_client_id = c.id
WHERE  c.strategie_data->>'origine' = 'CRM Prospection'
  AND  c.date_signature IS NOT NULL
ORDER  BY c.created_at;

-- 3) Clients déjà doublonnés par une conversion rejouée (à régler avant l'index unique) :
SELECT strategie_data->>'prospect_id' AS prospect_id, count(*) AS nb_clients, array_agg(id) AS clients
FROM   public.invest_clients
WHERE  COALESCE(strategie_data->>'prospect_id', '') <> ''
GROUP  BY 1
HAVING count(*) > 1;
