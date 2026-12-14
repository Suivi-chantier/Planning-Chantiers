-- ============================================================================
-- Quotidien immobilier — titres de la presse immobilière avec leur visuel
-- (décisions de Matthieu du 14/12/2026 : « ajoute aussi les titres de la presse
-- immobilière. Si tu as les visuels en plus, cela permet d'avoir envie de lire »).
-- Projet : docs/projets/portail-client-invest.md ; règles : skill
-- .claude/skills/quotidien-immobilier/SKILL.md.
--
-- CHANGEMENT (purement additif : 2 colonnes facultatives, 2 contraintes)
--   public.invest_quotidien_elements
--     image_url  adresse https du visuel FOURNI PAR LE FLUX du journal, chargé
--                par le navigateur depuis le site de l'éditeur (jamais copié
--                chez Profero) ; vide = visuel neutre aux couleurs Profero.
--     journal    nom de l'éditeur affiché sur la carte (« Ouest-France »…).
--   Aucune donnée existante modifiée (colonnes vides pour les lignes déjà
--   collectées), aucune table, aucune fonction, aucune policy : les règles de
--   lecture de la table (profero_collaborateurs_seulement, page « actualites »)
--   s'appliquent aux nouvelles colonnes. Rien n'est ouvert au portail client.
--
-- Avant application, le job de collecte détecte l'absence des colonnes et
-- enregistre les éléments sans visuel ni journal ; l'écran se replie de même.
-- Retour arrière : retirer les deux contraintes puis les deux colonnes (aucune
-- autre donnée concernée ; les visuels et noms de journaux collectés entre-temps
-- seraient perdus, les éléments eux-mêmes restent).
-- ============================================================================

alter table public.invest_quotidien_elements add column image_url text;
alter table public.invest_quotidien_elements add column journal text;

alter table public.invest_quotidien_elements add constraint invest_quotidien_elements_visuel
  check (image_url is null or (image_url ~ '^https://' and length(image_url) <= 600));
alter table public.invest_quotidien_elements add constraint invest_quotidien_elements_journal
  check (journal is null or length(journal) <= 120);

comment on column public.invest_quotidien_elements.image_url is
  'Visuel fourni par le flux du journal (adresse https de l''éditeur, jamais copié chez Profero) ; null = visuel neutre. Presse seulement, usage interne.';
comment on column public.invest_quotidien_elements.journal is
  'Nom du journal affiché sur la carte de presse (balise source de Google Actualités ou nom du flux). Presse seulement.';
