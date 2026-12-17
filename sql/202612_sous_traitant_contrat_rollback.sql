-- Retour arrière de supabase/migrations/20261217100548_sous_traitant_contrat.sql
-- (Espace sous-traitant, suite — tâche 4 : contrat de sous-traitance visible
-- par le sous-traitant). Numéro provisoire : remplacer par le numéro réel si
-- la migration est renommée à l'application.
--
-- Retire la seule fonction créée. Rien d'autre à défaire : aucune table,
-- aucune colonne, aucune policy, aucun bucket. Les contrats déjà déposés par
-- le bureau restent dans chantier-documents (dossier sous-traitance-contrat/)
-- et restent consultables depuis le bloc Exécution ; l'espace sous-traitant
-- affiche alors « Bientôt disponible ».
-- Puis : npx supabase migration repair --status reverted 20261217100548 --linked
begin;

drop function if exists public.sous_traitant_contrat_chantier(text);

commit;
