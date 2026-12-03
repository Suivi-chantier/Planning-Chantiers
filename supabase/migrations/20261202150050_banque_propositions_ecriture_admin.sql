-- ============================================================================
-- Banque connectée et toutes les factures — tâche 9 : « Ignorer » une
-- proposition de liaison depuis la page Banque.
--
-- OUVRE aux SEULS administrateurs actifs (comme la page Banque, décision de
-- François du 02/12/2026) la lecture, l'ajout et la suppression des lignes de
-- banque_propositions_ignorees. DROITS D'ACCÈS : appliquée seulement après
-- l'accord de François.
--
-- CE QUE CE FICHIER FAIT (rien d'autre)
--   - une policy PERMISSIVE par opération (select, insert, delete), pour
--     authenticated, condition public.is_admin() — fonction EXISTANTE (déjà
--     utilisée par la page Banque). AUCUNE fonction nouvelle, aucun SECURITY
--     DEFINER ;
--   - à l'ajout, ignore_par doit être l'utilisateur connecté ;
--   - aucune modification d'un refus (pas d'update) : on l'ajoute ou on le
--     supprime ;
--   - « grant select, insert, delete » à authenticated sur cette table seule.
--
-- La policy RESTRICTIVE profero_collaborateurs_seulement reste en place : un
-- admin doit AUSSI être un collaborateur actif. anon n'a aucun droit.
-- Aucune donnée, colonne, fonction ni déclencheur ; aucune autre table.
--
-- Retour arrière : sql/202612_banque_propositions_ecriture_admin_rollback.sql
-- Vérification  : node scripts/verif-banque-propositions.mjs (sur GitHub)
-- ============================================================================

drop policy if exists banque_propositions_lecture_admin on public.banque_propositions_ignorees;
create policy banque_propositions_lecture_admin on public.banque_propositions_ignorees
  as permissive for select to authenticated
  using ((select public.is_admin()));

drop policy if exists banque_propositions_ajout_admin on public.banque_propositions_ignorees;
create policy banque_propositions_ajout_admin on public.banque_propositions_ignorees
  as permissive for insert to authenticated
  with check ((select public.is_admin()) and ignore_par = (select auth.uid()));

drop policy if exists banque_propositions_suppression_admin on public.banque_propositions_ignorees;
create policy banque_propositions_suppression_admin on public.banque_propositions_ignorees
  as permissive for delete to authenticated
  using ((select public.is_admin()));

grant select, insert, delete on table public.banque_propositions_ignorees to authenticated;
