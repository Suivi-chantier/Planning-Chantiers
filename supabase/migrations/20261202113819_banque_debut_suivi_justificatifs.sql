-- ============================================================================
-- Banque connectée et toutes les factures — tâche 5 : date de début du suivi
-- des justificatifs (décision de François du 02/12/2026 : « on ne commence les
-- justificatifs à fournir qu'à partir de ce mois-ci »).
--
-- CE QUE CE FICHIER FAIT (rien d'autre) : ajoute UNE ligne de réglage dans
-- planning_config, là où l'application range déjà ses réglages
-- (taux_mo_previsionnel, fg_taux_horaires…) :
--   key   = 'banque_debut_suivi_justificatifs'
--   value = "2026-12-01"  (premier jour où un justificatif est exigé)
-- Les débits antérieurs s'affichent « avant le suivi (01/12/2026) » dans la
-- page Banque, jamais comme justifiés ni « rien à fournir ».
-- La date se change en modifiant cette ligne.
--
-- Purement additif : « on conflict do nothing » — une valeur déjà réglée n'est
-- jamais écrasée. Aucune table, colonne, policy ni fonction : les droits de
-- planning_config ne changent pas (lecture bureau existante, admins compris ;
-- ouvriers et anon n'y ont pas accès pour cette clé).
--
-- Retour arrière :
--   delete from public.planning_config where key = 'banque_debut_suivi_justificatifs';
-- ============================================================================

insert into public.planning_config (key, value, updated_at)
values ('banque_debut_suivi_justificatifs', '"2026-12-01"'::jsonb, now())
on conflict (key) do nothing;
