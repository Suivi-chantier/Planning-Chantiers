-- Rapprochement factures, tâche 8 (cahier §6 cas 5, points 1 à 3) : un bon de
-- commande / accusé de réception est « consommé » par ses BL.
-- Purement additif : une colonne vide sur commandes et son index. Aucune ligne
-- existante n'est réécrite (la reprise des bons de commande existants est la
-- tâche 10). La table commandes porte déjà la policy RESTRICTIVE
-- profero_collaborateurs_seulement ; aucune policy n'est ajoutée ni modifiée.
--
-- livre_bon_commande_id : sur un BL (ou ticket), le bon de commande qu'il livre,
-- renseigné seulement quand l'utilisateur confirme « Ce BL livre la commande X ».
-- Un bon peut être livré par plusieurs BL (livraison partielle). Quand le reste
-- à livrer est nul, le bon est marqué remplacé par le BL qui le solde (colonne
-- existante remplace_par_id).
alter table public.commandes
  add column livre_bon_commande_id uuid references public.commandes(id) on delete set null;

create index commandes_livre_bon_commande_id_idx
  on public.commandes (livre_bon_commande_id)
  where livre_bon_commande_id is not null;

comment on column public.commandes.livre_bon_commande_id is
  'BL ou ticket : bon de commande / accusé de réception livré par ce document (confirmé par l''utilisateur). Plusieurs BL possibles par bon.';
