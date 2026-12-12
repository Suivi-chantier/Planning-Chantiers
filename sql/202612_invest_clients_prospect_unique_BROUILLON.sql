-- BROUILLON — NON APPLIQUÉ. Ne pas appliquer sans l'accord de Matthieu.
--
-- Garde-fou côté base : un prospect ne peut avoir qu'une seule fiche client issue de sa
-- conversion. Le code (conversionProspect.mjs) retrouve déjà le client existant avant d'en
-- créer un ; cet index empêcherait en plus deux conversions simultanées de créer un doublon.
--
-- Migration purement additive (création d'un index). Avant de l'appliquer :
--   1. passer la requête 3 de sql/202612_invest_conversion_diagnostic_signatures.sql :
--      elle doit renvoyer 0 ligne, sinon la création de l'index échouerait ;
--   2. vérifier que l'index n'existe pas déjà.
-- Retour arrière : DROP INDEX public.invest_clients_prospect_origine_uniq;
CREATE UNIQUE INDEX IF NOT EXISTS invest_clients_prospect_origine_uniq
  ON public.invest_clients ((strategie_data->>'prospect_id'))
  WHERE COALESCE(strategie_data->>'prospect_id', '') <> '';
