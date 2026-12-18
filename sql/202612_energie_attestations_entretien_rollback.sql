-- Retour arrière de supabase/migrations/20261218120000_energie_attestations_entretien.sql
-- (Pôle Énergie, tâche 4.2). Retire le registre des envois d'attestations
-- d'entretien et son verrou. Les interventions ne sont pas touchées.
-- ATTENTION : supprime la trace des envois ; la sauvegarder avant si la table
-- contient des données réelles.
drop table if exists public.energie_attestations_entretien;
drop function if exists public.energie_attestation_entretien_verrou();
