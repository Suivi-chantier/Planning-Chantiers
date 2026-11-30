-- Rapprochement factures, tâche 6 : un accusé de réception de commande est
-- reconnu au scan et enregistré comme tel (doc_type = 'accuse_reception').
-- Purement additif : la contrainte accepte une valeur de plus ; les valeurs
-- existantes (ticket, bon_commande, bl) restent valides, aucune ligne réécrite.
alter table public.commandes drop constraint commandes_doc_type_check;
alter table public.commandes add constraint commandes_doc_type_check
  check (doc_type = any (array['ticket'::text, 'bon_commande'::text, 'bl'::text, 'accuse_reception'::text]));
