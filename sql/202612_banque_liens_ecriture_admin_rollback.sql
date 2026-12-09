-- Retour arrière de la migration *_banque_liens_ecriture_admin.sql
-- (Banque et factures, tâche 8). Referme au navigateur la liaison débit ↔
-- factures / tickets : la page Banque affiche alors « liaisons illisibles »
-- et les onglets de Rapprochement factures « paiement bancaire illisible »
-- (jamais « non liée »). Les liens déjà enregistrés ne sont pas touchés.
drop policy if exists banque_liens_lecture_admin on public.banque_liens_justificatifs;
drop policy if exists banque_liens_ajout_admin on public.banque_liens_justificatifs;
drop policy if exists banque_liens_modification_admin on public.banque_liens_justificatifs;
drop policy if exists banque_liens_suppression_admin on public.banque_liens_justificatifs;
revoke all on table public.banque_liens_justificatifs from authenticated;
-- Si la migration avait été enregistrée comme appliquée :
-- delete from supabase_migrations.schema_migrations where name = 'banque_liens_ecriture_admin';
