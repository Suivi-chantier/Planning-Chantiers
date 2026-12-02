-- Retour arrière de la migration *_banque_lecture_admin.sql (Banque et
-- factures, tâche 4). Referme la lecture des comptes et mouvements bancaires
-- depuis le navigateur : la page Banque affichera alors « lecture impossible »
-- (jamais « aucun mouvement »). Les données importées ne sont pas touchées.
drop policy if exists banque_comptes_lecture_admin on public.comptes_bancaires;
drop policy if exists banque_transactions_lecture_admin on public.transactions_bancaires;
revoke all on table public.comptes_bancaires from authenticated;
revoke all on table public.transactions_bancaires from authenticated;
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where name = 'banque_lecture_admin';
