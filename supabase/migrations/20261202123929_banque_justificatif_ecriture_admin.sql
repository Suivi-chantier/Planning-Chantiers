-- ============================================================================
-- Banque connectée et toutes les factures — tâche 5 : décisions « pas de
-- justificatif attendu » et règles de classement, depuis la page Banque.
--
-- OUVRE aux SEULS administrateurs actifs (comme la page Banque, décision de
-- François du 02/12/2026) la lecture ET l'écriture de :
--   - banque_justificatif_decisions (confirmer / refuser une proposition,
--     « pas de justificatif attendu » avec motif, annuler une décision) ;
--   - banque_regles_justificatif (activer / désactiver une règle, passer une
--     règle de « proposition » à « automatique », ajouter une règle).
-- DROITS D'ACCÈS : appliquée seulement après l'accord de François.
--
-- CE QUE CE FICHIER FAIT (rien d'autre)
--   - par table, une policy PERMISSIVE par opération (select, insert, update,
--     delete), pour authenticated, condition : public.is_admin() — fonction
--     EXISTANTE (déjà utilisée par la lecture de la banque, tâche 4). AUCUNE
--     fonction nouvelle, aucun SECURITY DEFINER nouveau ;
--   - à l'écriture d'une décision, decide_par doit être l'utilisateur connecté
--     (personne ne signe à la place d'un autre) ;
--   - « grant select, insert, update, delete » à authenticated sur ces deux
--     tables seulement.
--
-- La policy RESTRICTIVE profero_collaborateurs_seulement reste en place : un
-- admin doit AUSSI être un collaborateur actif.
--
-- CE QU'IL NE MODIFIE PAS
--   transactions_bancaires et comptes_bancaires restent en lecture seule pour
--   les admins (la synchronisation Qonto reste seule à y écrire). anon n'a
--   aucun droit. Aucune donnée, colonne, fonction ni déclencheur.
--
-- Retour arrière : sql/202612_banque_justificatif_ecriture_admin_rollback.sql
-- Vérification  : node scripts/verif-banque-justificatif.mjs (sur GitHub)
-- ============================================================================

-- ── Décisions par mouvement ─────────────────────────────────────────────────
drop policy if exists banque_decisions_lecture_admin on public.banque_justificatif_decisions;
create policy banque_decisions_lecture_admin on public.banque_justificatif_decisions
  as permissive for select to authenticated
  using ((select public.is_admin()));

drop policy if exists banque_decisions_ajout_admin on public.banque_justificatif_decisions;
create policy banque_decisions_ajout_admin on public.banque_justificatif_decisions
  as permissive for insert to authenticated
  with check ((select public.is_admin()) and decide_par = (select auth.uid()));

drop policy if exists banque_decisions_modification_admin on public.banque_justificatif_decisions;
create policy banque_decisions_modification_admin on public.banque_justificatif_decisions
  as permissive for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()) and decide_par = (select auth.uid()));

drop policy if exists banque_decisions_suppression_admin on public.banque_justificatif_decisions;
create policy banque_decisions_suppression_admin on public.banque_justificatif_decisions
  as permissive for delete to authenticated
  using ((select public.is_admin()));

-- ── Règles de classement ────────────────────────────────────────────────────
drop policy if exists banque_regles_lecture_admin on public.banque_regles_justificatif;
create policy banque_regles_lecture_admin on public.banque_regles_justificatif
  as permissive for select to authenticated
  using ((select public.is_admin()));

drop policy if exists banque_regles_ajout_admin on public.banque_regles_justificatif;
create policy banque_regles_ajout_admin on public.banque_regles_justificatif
  as permissive for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists banque_regles_modification_admin on public.banque_regles_justificatif;
create policy banque_regles_modification_admin on public.banque_regles_justificatif
  as permissive for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists banque_regles_suppression_admin on public.banque_regles_justificatif;
create policy banque_regles_suppression_admin on public.banque_regles_justificatif
  as permissive for delete to authenticated
  using ((select public.is_admin()));

grant select, insert, update, delete on table public.banque_justificatif_decisions to authenticated;
grant select, insert, update, delete on table public.banque_regles_justificatif to authenticated;
