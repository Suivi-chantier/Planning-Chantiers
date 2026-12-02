-- ============================================================================
-- Banque connectée et toutes les factures — tâche 8 : liaison d'un débit
-- bancaire à ses factures et tickets de caisse (manuelle).
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - banque_liens_justificatifs : un lien = « ce débit a payé ce montant de
--     cette pièce ». Le mouvement est désigné par son identifiant QONTO
--     (qonto_transaction_id), jamais par l'identifiant interne : la
--     synchronisation réécrit les lignes de transactions_bancaires toutes les
--     15 minutes. La pièce est soit une facture (`factures` : facture de
--     chantier, de frais généraux, ticket de frais généraux), soit un ticket
--     de chantier (`commandes`, type « ticket ») : deux colonnes, chacune avec
--     sa clé étrangère, et une contrainte « exactement une des deux ».
--       montant_affecte : montant payé pour cette pièce par ce débit (> 0) ;
--       ecart_accepte + motif_ecart : reste accepté explicitement (escompte,
--         frais…), motif obligatoire ;
--       lie_par / lie_le : auteur et date du lien (ou de sa dernière
--         modification : acceptation d'un écart).
--     Plusieurs pièces par débit, plusieurs débits par pièce (acomptes) ;
--     jamais deux fois la même pièce sur le même débit ;
--   - un déclencheur de contrôle (fonction NON SECURITY DEFINER : elle lit
--     avec les droits de l'utilisateur qui écrit) : seul un DÉBIT se lie ; un
--     avoir ne se lie pas ; une commande liée est un ticket ; la somme des
--     liens d'un débit ne dépasse jamais son montant ;
--   - la RLS et la policy RESTRICTIVE profero_collaborateurs_seulement (copie
--     exacte du modèle des tables bancaires) ;
--   - le retrait explicite de tous les droits d'anon et d'authenticated.
--
-- QUI PEUT LIRE / ÉCRIRE : PERSONNE DEPUIS LE NAVIGATEUR, pour l'instant.
--   Aucune policy permissive. L'ouverture aux administrateurs est dans une
--   migration SÉPARÉE, *_banque_liens_ecriture_admin.sql, appliquée seulement
--   après l'accord de François (droits d'accès = arrêt obligatoire).
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune table, colonne, policy, fonction ni donnée existante : ni les
--   mouvements, ni les factures, ni les commandes. Les clés étrangères sont
--   en ON DELETE RESTRICT : une pièce ou un mouvement lié ne peut pas être
--   supprimé sans retirer d'abord le lien (un paiement ne disparaît jamais en
--   silence). Aucun chiffre financier (coûts chantier, encours fournisseurs,
--   États financiers) ne lit cette table. Aucun SECURITY DEFINER.
--
-- Retour arrière : sql/202612_banque_liens_justificatifs_rollback.sql
-- Vérification  : node scripts/verif-banque-liaison.mjs (sur GitHub)
-- ============================================================================

create table public.banque_liens_justificatifs (
  id                    uuid primary key default gen_random_uuid(),
  qonto_transaction_id  text not null
                        references public.transactions_bancaires (qonto_transaction_id)
                        on update cascade on delete restrict,
  facture_id            uuid references public.factures (id) on delete restrict,
  commande_id           uuid references public.commandes (id) on delete restrict,
  montant_affecte       numeric(12, 2) not null check (montant_affecte > 0),
  ecart_accepte         boolean not null default false,
  motif_ecart           text,
  lie_par               uuid default auth.uid(),
  lie_le                timestamptz not null default now(),
  constraint banque_liens_une_seule_piece check (num_nonnulls(facture_id, commande_id) = 1),
  constraint banque_liens_motif_ecart check (
    (ecart_accepte and motif_ecart is not null and char_length(btrim(motif_ecart)) between 3 and 300)
    or (not ecart_accepte and motif_ecart is null)
  )
);

comment on table public.banque_liens_justificatifs is
  'Liaison débit bancaire (identifiant Qonto) ↔ pièce (facture ou ticket), avec le montant payé. Ne modifie aucune pièce ni aucun mouvement.';

-- Jamais deux fois la même pièce sur le même débit.
create unique index banque_liens_facture_unique on public.banque_liens_justificatifs (qonto_transaction_id, facture_id) where facture_id is not null;
create unique index banque_liens_commande_unique on public.banque_liens_justificatifs (qonto_transaction_id, commande_id) where commande_id is not null;
-- « Payée le … » d'une pièce.
create index banque_liens_facture_idx on public.banque_liens_justificatifs (facture_id) where facture_id is not null;
create index banque_liens_commande_idx on public.banque_liens_justificatifs (commande_id) where commande_id is not null;

-- ── Contrôle à l'écriture (droits de l'appelant, pas SECURITY DEFINER) ─────
create function public.banque_liens_justificatifs_controle()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
declare
  v_sens    text;
  v_montant numeric;
  v_deja    numeric;
  v_type    text;
begin
  -- Un écrivain à la fois par débit : la somme ne peut pas dépasser en concurrence.
  perform pg_advisory_xact_lock(hashtext('banque_liens:' || new.qonto_transaction_id));

  select t.sens, abs(t.montant) into v_sens, v_montant
    from public.transactions_bancaires t where t.qonto_transaction_id = new.qonto_transaction_id;
  if not found then
    raise exception 'Mouvement bancaire introuvable : %', new.qonto_transaction_id;
  end if;
  if v_sens <> 'debit' then
    raise exception 'Seuls les débits se lient à une facture ou à un ticket.';
  end if;

  if new.facture_id is not null then
    select f.type_document into v_type from public.factures f where f.id = new.facture_id;
    if v_type = 'avoir' then
      raise exception 'Un avoir ne se lie pas à un paiement.';
    end if;
  end if;
  if new.commande_id is not null then
    select c.doc_type into v_type from public.commandes c where c.id = new.commande_id;
    if v_type is distinct from 'ticket' then
      raise exception 'Seul un ticket de caisse de la Saisie commande se lie à un paiement.';
    end if;
  end if;

  select coalesce(sum(l.montant_affecte), 0) into v_deja
    from public.banque_liens_justificatifs l
   where l.qonto_transaction_id = new.qonto_transaction_id and l.id <> new.id;
  if v_deja + new.montant_affecte > v_montant then
    raise exception 'Montant lié supérieur au débit : % déjà lié, % demandé, débit de %.', v_deja, new.montant_affecte, v_montant;
  end if;
  return new;
end
$fn$;

revoke all on function public.banque_liens_justificatifs_controle() from public, anon, authenticated;

create trigger banque_liens_justificatifs_controle
  before insert or update on public.banque_liens_justificatifs
  for each row execute function public.banque_liens_justificatifs_controle();

-- ── RLS + policy restrictive collaborateurs, AUCUNE policy permissive ───────
alter table public.banque_liens_justificatifs enable row level security;
create policy profero_collaborateurs_seulement on public.banque_liens_justificatifs as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
-- Fermée au navigateur : ni anon ni authenticated n'ont de droit.
revoke all on table public.banque_liens_justificatifs from anon, authenticated;
