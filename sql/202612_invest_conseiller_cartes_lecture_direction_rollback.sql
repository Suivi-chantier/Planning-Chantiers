-- Retour arrière de 20261210120000 (tâche 3h réseaux : lecture des cartes des
-- conseillers par la direction).
-- Supprime la seule policy ajoutée. La direction ne lit plus les cartes ;
-- les administrateurs gardent leur accès (invest_conseiller_cartes_admin) et
-- la règle RESTRICTIVE profero_collaborateurs_seulement reste en place.
-- Aucune donnée n'est touchée : les cartes déjà figées dans des versions
-- validées d'opportunité restent telles quelles.

drop policy if exists invest_conseiller_cartes_lecture_direction on public.invest_conseiller_cartes;
