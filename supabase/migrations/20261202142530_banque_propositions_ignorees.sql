-- ============================================================================
-- Banque connectée et toutes les factures — tâche 9 : propositions
-- automatiques de liaison débit ↔ pièce, « Ignorer » une proposition.
--
-- POURQUOI UNE TABLE NOUVELLE (et pas banque_justificatif_decisions, tâche 5)
--   banque_justificatif_decisions porte UNE décision par mouvement (unique sur
--   qonto_transaction_id, écrite par upsert et annulée par suppression de la
--   ligne du mouvement), et sa valeur « a_justifier » change le classement du
--   débit. Un refus de proposition vise un COUPLE débit + pièce, il peut y en
--   avoir plusieurs par débit, et il ne doit rien changer à l'état du débit.
--   L'y ranger aurait demandé de réécrire sa contrainte d'unicité et aurait
--   fait effacer les refus par « Annuler la décision ».
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - banque_propositions_ignorees : une ligne = « cette pièce ne doit plus
--     être proposée pour ce débit ». Débit désigné par son identifiant QONTO
--     (la synchronisation réécrit transactions_bancaires toutes les 15 min) ;
--     pièce = facture OU ticket de chantier (commandes), exactement une ;
--     auteur et date. Jamais deux fois le même couple.
--     Clés étrangères en ON DELETE CASCADE : un refus n'a plus de sens si la
--     pièce ou le mouvement disparaît (ce n'est pas un paiement).
--   - la RLS et la policy RESTRICTIVE profero_collaborateurs_seulement ;
--   - le retrait explicite de tous les droits d'anon et d'authenticated.
--
-- QUI PEUT LIRE / ÉCRIRE : PERSONNE DEPUIS LE NAVIGATEUR, pour l'instant.
--   Aucune policy permissive. L'ouverture aux administrateurs est dans une
--   migration SÉPARÉE, *_banque_propositions_ecriture_admin.sql, appliquée
--   seulement après l'accord de François (droits d'accès = arrêt obligatoire).
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ni donnée existante. Aucune
--   fonction, aucun déclencheur, aucun SECURITY DEFINER. Aucun chiffre
--   financier ne lit cette table. Purement additif.
--
-- Retour arrière : sql/202612_banque_propositions_ignorees_rollback.sql
-- Vérification  : node scripts/verif-banque-propositions.mjs (sur GitHub)
-- ============================================================================

create table public.banque_propositions_ignorees (
  id                    uuid primary key default gen_random_uuid(),
  qonto_transaction_id  text not null
                        references public.transactions_bancaires (qonto_transaction_id)
                        on update cascade on delete cascade,
  facture_id            uuid references public.factures (id) on delete cascade,
  commande_id           uuid references public.commandes (id) on delete cascade,
  ignore_par            uuid default auth.uid(),
  ignore_le             timestamptz not null default now(),
  constraint banque_propositions_ignorees_une_piece check (num_nonnulls(facture_id, commande_id) = 1)
);

comment on table public.banque_propositions_ignorees is
  'Propositions automatiques de liaison ignorées par un admin : cette pièce n''est plus proposée pour ce débit. Ne change aucun état ni aucun chiffre.';

create unique index banque_propositions_ignorees_facture_unique on public.banque_propositions_ignorees (qonto_transaction_id, facture_id) where facture_id is not null;
create unique index banque_propositions_ignorees_commande_unique on public.banque_propositions_ignorees (qonto_transaction_id, commande_id) where commande_id is not null;
create index banque_propositions_ignorees_facture_idx on public.banque_propositions_ignorees (facture_id) where facture_id is not null;
create index banque_propositions_ignorees_commande_idx on public.banque_propositions_ignorees (commande_id) where commande_id is not null;

-- ── RLS + policy restrictive collaborateurs, AUCUNE policy permissive ───────
alter table public.banque_propositions_ignorees enable row level security;
create policy profero_collaborateurs_seulement on public.banque_propositions_ignorees as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
-- Fermée au navigateur : ni anon ni authenticated n'ont de droit.
revoke all on table public.banque_propositions_ignorees from anon, authenticated;
