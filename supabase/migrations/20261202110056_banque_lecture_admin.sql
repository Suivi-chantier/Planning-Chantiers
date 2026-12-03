-- ============================================================================
-- Banque connectée et toutes les factures — tâche 4 : page « Banque ».
--
-- OUVRE LA LECTURE de comptes_bancaires et transactions_bancaires aux SEULS
-- administrateurs actifs (décision de François du 02/12/2026 : page Banque
-- visible pour admin seulement). DROITS D'ACCÈS : appliquée seulement après
-- l'accord de François.
--
-- CE QUE CE FICHIER FAIT (rien d'autre)
--   - une policy PERMISSIVE « for select » par table, pour authenticated,
--     condition : public.is_admin() — fonction EXISTANTE (SECURITY DEFINER,
--     propriétaire postgres, déjà utilisée par utilisateurs,
--     taux_horaires_vente, coefficients_vente, securite_justificatifs) :
--     vrai si l'utilisateur connecté a le rôle « admin » ET actif = true dans
--     utilisateurs. AUCUNE fonction nouvelle ;
--   - « grant select » à authenticated sur ces deux tables, et rien d'autre
--     (ni insert, ni update, ni delete : aucune écriture depuis le navigateur ;
--     seule la fonction Edge qonto-synchro écrit, avec la clé service role).
--
-- La policy RESTRICTIVE profero_collaborateurs_seulement reste en place : un
-- admin doit AUSSI être un collaborateur actif (les deux conditions).
--
-- CE QU'IL NE MODIFIE PAS
--   qonto_synchro_verrou et qonto_connexion restent fermées au navigateur.
--   anon n'a toujours aucun droit. Aucune donnée, aucune colonne, aucune
--   fonction, aucun déclencheur.
--
-- Retour arrière : sql/202612_banque_lecture_admin_rollback.sql
-- Vérification  : node scripts/verif-banque-page.mjs (sur GitHub)
-- ============================================================================

drop policy if exists banque_comptes_lecture_admin on public.comptes_bancaires;
create policy banque_comptes_lecture_admin on public.comptes_bancaires
  as permissive for select to authenticated
  using ((select public.is_admin()));

drop policy if exists banque_transactions_lecture_admin on public.transactions_bancaires;
create policy banque_transactions_lecture_admin on public.transactions_bancaires
  as permissive for select to authenticated
  using ((select public.is_admin()));

grant select on table public.comptes_bancaires to authenticated;
grant select on table public.transactions_bancaires to authenticated;
