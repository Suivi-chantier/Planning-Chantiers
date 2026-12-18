-- Projet fiche-client-salesforce, tâche 3 — champ « courtier » du bloc Financement de la fiche client.
-- Réponse de Matthieu du 18/12/2026 (question 2) : « ajoute le champ courtier ».
-- Migration PUREMENT ADDITIVE : une colonne texte facultative sur la table de financement existante.
-- Aucune reprise de données (le courtier déclaré dans le questionnaire de la mission n'est PAS recopié : il reste
-- montré en suggestion par la fiche). Aucune policy modifiée : celles de la table (dont
-- profero_collaborateurs_seulement) couvrent déjà la nouvelle colonne.
alter table public.invest_dossier_financements add column if not exists courtier text;
comment on column public.invest_dossier_financements.courtier is
  'Courtier du financement (nom, cabinet), saisi par le conseiller sur la fiche client. Vide = non renseigné.';
