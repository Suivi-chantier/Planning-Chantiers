-- Retour arrière de la migration *_banque_justificatif_ecriture_admin.sql
-- (Banque et factures, tâche 5). Referme au navigateur les décisions « pas de
-- justificatif attendu » et les règles de classement : la page Banque affiche
-- alors « règles et décisions illisibles » (jamais « rien à justifier »).
-- Les décisions et règles déjà enregistrées ne sont pas touchées.
drop policy if exists banque_decisions_lecture_admin on public.banque_justificatif_decisions;
drop policy if exists banque_decisions_ajout_admin on public.banque_justificatif_decisions;
drop policy if exists banque_decisions_modification_admin on public.banque_justificatif_decisions;
drop policy if exists banque_decisions_suppression_admin on public.banque_justificatif_decisions;
drop policy if exists banque_regles_lecture_admin on public.banque_regles_justificatif;
drop policy if exists banque_regles_ajout_admin on public.banque_regles_justificatif;
drop policy if exists banque_regles_modification_admin on public.banque_regles_justificatif;
drop policy if exists banque_regles_suppression_admin on public.banque_regles_justificatif;
revoke all on table public.banque_justificatif_decisions from authenticated;
revoke all on table public.banque_regles_justificatif from authenticated;
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where name = 'banque_justificatif_ecriture_admin';
