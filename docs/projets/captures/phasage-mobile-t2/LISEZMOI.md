# Phasage sur téléphone — tâche 2 : carte de tâche lisible (17/12/2026)

exemple issu des tests, données fictives — toutes les captures de ce dossier.

Rendu du vrai écran (serveur de développement, code de la branche pour « après », code de
`main` avant la tâche pour « avant ») avec une base Supabase **simulée** (même recette que la
tâche 1 : annexe A de `docs/projets/appli-mobile-bureau-releve.md`). Chantier « FICTIF
Chantier 1 », un ouvrage « FICTIF Alimentation PER » (lot Plomberie sanitaire) et cinq tâches
inventées pour couvrir chaque cas :

| Tâche (fictive) | Cas couvert |
|---|---|
| FICTIF Passage des réseaux… (nom long) | 4 ouvriers, heures en dépassement (3,84 h faites pour 2,85 h prévues), 2 comptes rendus liés |
| FICTIF Raccordement nourrice | 2 ouvriers, heures sous le prévu, 1 compte rendu lié |
| FICTIF Reprise fuite (travaux non prévus) | tâche hors devis |
| FICTIF Essais de pression | heures faites sans heures prévues |
| FICTIF Pose collecteur | heures prévues, aucune heure faite |

Aucune requête vers la vraie base. La pastille « Erreur » et le bandeau « Information clim
indisponible » viennent de la base simulée (la sauvegarde n'aboutit jamais), pas de la tâche.

- **01 / 02** : téléphone 390 × 844 px avant / après, juste après avoir ouvert l'ouvrage.
- **03 / 04** : mêmes écrans en 390 × 1 500 px pour voir les cinq cartes.
- **05 / 06** : ordinateur 1 280 × 800 px avant / après — images identiques pixel pour pixel,
  à l'exception de l'indicateur « En ligne » (point vert animé, 8 × 8 px, sans lien avec le
  Phasage).

Sur les captures téléphone, la première carte montre le panneau de saisie rapide (heures
réelles, avancement, ouvriers) : il s'ouvre au premier toucher, comme avant (comportement de
survol existant, remplacé par une feuille du bas à la tâche 3).

## Mesure du débordement (390 px, Playwright, facteur 1)

| Mesure | Avant | Après |
|---|---|---|
| Colonne Tâches : largeur réelle (scrollWidth) / largeur visible | 693 px dans un écran de 390 px | 390 / 390 px |
| Zone du Phasage (`.p2-root`) : scrollWidth / clientWidth | 693 / 390 px (débordement) | 390 / 390 px |
| Bord droit des cartes | 679 à 686 px (hors écran) | 380 px |
| Bouton compte rendu : bord droit | 614 à 620 px (coupé) | 315 px, au moins 44 × 44 px |
| Bouton « Modifier la tâche » | 40 à 41 px de côté, bord droit 664 à 671 px (hors écran) | 44 × 44 px, bord droit 367 px |
| Textes de la carte sous 13 px | — | aucun |

Cause du débordement : sur téléphone, la grille des colonnes passait à une seule colonne
« 1fr », qui prend au minimum la largeur de son contenu ; la ligne d'en-tête des tâches
(« ‹ Ouvrages », « + Tâche », « Pièces », filtre…) ne pouvait pas passer à la ligne et
imposait ~700 px. La colonne est maintenant limitée à la largeur de l'écran et l'en-tête
passe à la ligne.
