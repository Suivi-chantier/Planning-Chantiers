-- Profero Plan : étage d'un niveau (décision de François du 17/12/2026).
-- Formulaire de niveau : on choisit l'étage dans une liste (sous-sol −1, −2…,
-- rez-de-chaussée 0, 1er, 2e… étage) au lieu de demander l'altitude à la
-- création. L'étage sert uniquement à ORDONNER les niveaux (niveau voisin
-- au-dessus / au-dessous) quand l'altitude est inconnue ; il ne devient jamais
-- une altitude en mètres.
-- Migration purement additive : une colonne facultative, null = étage inconnu.
-- Aucune ligne existante n'est remplie (elles restent « étage inconnu »).
-- La table garde ses policies (dont profero_collaborateurs_seulement).

alter table public.division_niveaux add column if not exists etage integer;

comment on column public.division_niveaux.etage is
  'Étage du niveau : négatif = sous-sol (−1, −2…), 0 = rez-de-chaussée, 1 = 1er étage… ; null = étage inconnu. Sert à ordonner les niveaux quand l''altitude est inconnue, jamais converti en mètres.';
