-- ============================================================================
-- Opportunités réseaux sociaux — tâche 7 : provenance d'une demande « Je suis
-- intéressé ». Projet : docs/projets/opportunites-reseaux-sociaux.md (accord de
-- Matthieu du 10/12/2026 : « oui modifie la page publique »).
--
-- CHANGEMENT (purement additif : une colonne, rien d'autre)
--   public.invest_opportunite_demandes.canal text not null default 'page'
--     Réseau du lien par lequel la personne est arrivée sur la page publique
--     (/o/<jeton>?c=linkedin…) : liste fermée, la même que
--     src/Invest/opportunites/canalLien.mjs (CANAUX_DEMANDE), contrôlée par la
--     contrainte nommée invest_opportunite_demandes_canal_check.
--     Les demandes existantes prennent la valeur par défaut 'page' (lien simple,
--     seul lien qui existait avant cette tâche) : rien n'est réécrit à la main.
--   Écrite uniquement par la route serveur (clé de service), après revalidation
--   contre la liste fermée (valeur inconnue → 'page').
--
-- CE QUI NE CHANGE PAS
--   Aucune policy (la table porte déjà la RESTRICTIVE
--   profero_collaborateurs_seulement et invest_opportunite_demandes_membres,
--   vérifié en base le 10/12/2026), aucune fonction, aucun déclencheur, aucun
--   SECURITY DEFINER, aucun droit, aucune autre table. Colonne absente le
--   10/12/2026 (vérifié en base avant d'écrire la migration).
--
-- Ordre : le code fonctionne sans cette colonne (demande enregistrée sans
-- provenance, affichée « Page (provenance non suivie) ») ; appliquer la
-- migration avant ou juste après la mise en ligne.
-- Retour arrière : sql/202612_invest_opportunite_demandes_canal_rollback.sql
-- Vérification  : node scripts/verif-invest-opportunites-lien-reseau.mjs (sur GitHub)
-- ============================================================================

alter table public.invest_opportunite_demandes
  add column if not exists canal text not null default 'page'
    constraint invest_opportunite_demandes_canal_check
    check (canal in ('page', 'linkedin', 'facebook', 'instagram', 'whatsapp', 'email'));
