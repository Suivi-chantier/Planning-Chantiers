-- ============================================================================
-- Banque connectée et toutes les factures — tâche 8 : liaison d'un débit à
-- ses factures et tickets, depuis la page Banque.
--
-- DROITS D'ACCÈS — NON APPLIQUÉE tant que François n'a pas donné son accord.
--
-- OUVRE aux SEULS administrateurs actifs (comme la page Banque, décision de
-- François du 02/12/2026) la table banque_liens_justificatifs :
--   - lecture : voir les pièces liées à chaque débit, et « payée le … » sur
--     chaque facture et chaque ticket ;
--   - ajout : lier une pièce à un débit, avec le montant payé ;
--   - modification : SEULEMENT accepter un écart (ecart_accepte,
--     motif_ecart) et signer (lie_par, lie_le) — droit de mise à jour limité
--     à ces 4 colonnes : ni le débit, ni la pièce, ni le montant d'un lien ne
--     se changent (on supprime le lien et on le refait) ;
--   - suppression : délier une pièce.
--
-- CE QUE CE FICHIER FAIT (rien d'autre)
--   - une policy PERMISSIVE par opération (select, insert, update, delete),
--     pour authenticated, condition : public.is_admin() — fonction EXISTANTE
--     (déjà utilisée par la page Banque, tâches 4 et 5). AUCUNE fonction
--     nouvelle, aucun SECURITY DEFINER nouveau ;
--   - à l'ajout et à la modification, lie_par doit être l'utilisateur
--     connecté (personne ne signe à la place d'un autre) ;
--   - grant select, insert, delete et update (4 colonnes) à authenticated sur
--     cette seule table.
--
-- La policy RESTRICTIVE profero_collaborateurs_seulement reste en place : un
-- admin doit AUSSI être un collaborateur actif. Le déclencheur de contrôle
-- (débit seulement, somme ≤ débit, ticket ou facture hors avoir) s'applique à
-- chaque écriture.
--
-- CE QU'IL NE MODIFIE PAS
--   Ni les mouvements, ni les comptes (lecture seule pour les admins), ni les
--   factures, ni les commandes (policies inchangées : déjà lisibles par tout
--   utilisateur bureau, admins compris). anon n'a aucun droit. Aucune donnée.
--
-- Retour arrière : sql/202612_banque_liens_ecriture_admin_rollback.sql
-- Vérification  : node scripts/verif-banque-liaison.mjs (sur GitHub)
-- ============================================================================

drop policy if exists banque_liens_lecture_admin on public.banque_liens_justificatifs;
create policy banque_liens_lecture_admin on public.banque_liens_justificatifs
  as permissive for select to authenticated
  using ((select public.is_admin()));

drop policy if exists banque_liens_ajout_admin on public.banque_liens_justificatifs;
create policy banque_liens_ajout_admin on public.banque_liens_justificatifs
  as permissive for insert to authenticated
  with check ((select public.is_admin()) and lie_par = (select auth.uid()));

drop policy if exists banque_liens_modification_admin on public.banque_liens_justificatifs;
create policy banque_liens_modification_admin on public.banque_liens_justificatifs
  as permissive for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()) and lie_par = (select auth.uid()));

drop policy if exists banque_liens_suppression_admin on public.banque_liens_justificatifs;
create policy banque_liens_suppression_admin on public.banque_liens_justificatifs
  as permissive for delete to authenticated
  using ((select public.is_admin()));

grant select, insert, delete on table public.banque_liens_justificatifs to authenticated;
grant update (ecart_accepte, motif_ecart, lie_par, lie_le) on table public.banque_liens_justificatifs to authenticated;
