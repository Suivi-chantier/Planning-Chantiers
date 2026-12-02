-- ============================================================================
-- Banque connectée et toutes les factures — tâches 2+3 : passage automatique
-- de l'import des mouvements bancaires Qonto, TOUTES LES 15 MINUTES
-- (demande de François du 02/12/2026).
--
-- Même mécanisme que la tâche planifiée « progbat-devis-statut »
-- (20261106073709_refonte_operations_lot4.sql) : pg_cron appelle la fonction
-- Edge qonto-synchro avec pg_net, en lui passant le secret serveur lu dans le
-- coffre Vault « progbat_billing_cron_secret » dans l'en-tête
-- x-progbat-cron-secret. Les jobs pg_cron tournent en tant que postgres, qui
-- lit vault.decrypted_secrets sans fonction SECURITY DEFINER.
--
-- Chaque passage ne relit que depuis la dernière synchronisation complète de
-- chaque compte moins 3 jours ; un verrou (qonto_synchro_verrou) empêche deux
-- passages de tourner en même temps ; si Qonto répond 429 (trop d'appels), le
-- passage s'arrête et l'erreur est notée sur les comptes non lus.
--
-- Contenu : uniquement une planification cron (aucune table, aucune policy,
-- aucune fonction, aucun droit). Idempotent : le job est déplanifié s'il
-- existe déjà, puis replanifié.
-- Retour arrière : sql/202612_banque_comptes_transactions_rollback.sql
-- ============================================================================

select cron.unschedule(jobname) from cron.job where jobname = 'qonto-synchro';

select cron.schedule(
  'qonto-synchro',
  '*/15 * * * *',
  $cron$
  select net.http_post(
    url := 'https://yooksnzhlffqgpzkcjhl.supabase.co/functions/v1/qonto-synchro',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-progbat-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'progbat_billing_cron_secret')
    ),
    body := '{"action":"synchroniser"}'::jsonb,
    timeout_milliseconds := 150000
  );
  $cron$
);
