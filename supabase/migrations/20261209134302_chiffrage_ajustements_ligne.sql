-- Ajustements d'UNE ligne de chiffrage (heures, matériaux, texte du devis).
-- Purement additif : une colonne nullable, aucune donnée existante réécrite.
-- null = ligne non ajustée (comportement d'avant). Contenu décrit dans
-- src/Renovation/ajustementsLigne.mjs. La table porte déjà la policy
-- profero_collaborateurs_seulement : rien à ajouter côté droits.
alter table public.profero_ouvrages_selectionnes
  add column if not exists ajustements_ligne jsonb;

comment on column public.profero_ouvrages_selectionnes.ajustements_ligne is
  'Ajustements propres à cette ligne (heures/unité, quantités de matériaux, texte du devis) par-dessus l''ouvrage de bibliothèque. null = aucun. Voir src/Renovation/ajustementsLigne.mjs';
