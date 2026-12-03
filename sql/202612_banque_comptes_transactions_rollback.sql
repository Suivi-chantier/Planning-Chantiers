-- Retour arrière de la migration *_banque_comptes_transactions.sql et de la
-- planification *_qonto_synchro_planifiee.sql (Banque et factures, tâches 2+3).
-- Supprime la tâche planifiée et les mouvements importés depuis Qonto (ils
-- seraient réimportés depuis le 01/01/2026 au prochain passage).
-- À n'utiliser qu'en connaissance de cause.
select cron.unschedule(jobname) from cron.job where jobname = 'qonto-synchro';
drop table if exists public.transactions_bancaires;
drop table if exists public.qonto_synchro_verrou;
drop table if exists public.comptes_bancaires;
-- Si les migrations avaient été enregistrées comme appliquées :
-- delete from supabase_migrations.schema_migrations where name in ('banque_comptes_transactions', 'qonto_synchro_planifiee');
