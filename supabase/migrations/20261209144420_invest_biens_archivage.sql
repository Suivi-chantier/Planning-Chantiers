-- Stock de biens — archivage d'un bien.
-- Un bien archivé disparaît de la liste principale du Stock de biens (et de sa
-- carte) sans être supprimé : bouton « Biens archivés » pour le retrouver et
-- le désarchiver. archive_le null = bien actif.
-- Purement additive : une colonne nullable, aucune donnée réécrite, aucune
-- policy modifiée (invest_biens porte déjà profero_collaborateurs_seulement).

alter table public.invest_biens add column archive_le timestamptz;
