-- Retour arrière de la migration *_banque_propositions_ecriture_admin.sql
-- (Banque et factures, tâche 9). Referme au navigateur les propositions
-- ignorées : la page Banque n'offre plus « Ignorer » et le dit. Les refus
-- déjà enregistrés ne sont pas touchés.
drop policy if exists banque_propositions_lecture_admin on public.banque_propositions_ignorees;
drop policy if exists banque_propositions_ajout_admin on public.banque_propositions_ignorees;
drop policy if exists banque_propositions_suppression_admin on public.banque_propositions_ignorees;
revoke all on table public.banque_propositions_ignorees from authenticated;
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where name = 'banque_propositions_ecriture_admin';
