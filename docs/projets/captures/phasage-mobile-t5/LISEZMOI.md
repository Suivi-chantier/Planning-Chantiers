# Phasage sur téléphone — tâche 5 : fenêtres en plein écran, bas de liste dégagé de la bulle (17/12/2026)

exemple issu des tests, données fictives — toutes les captures de ce dossier.

Rendu du vrai écran (serveur de développement, code de `main` avant la tâche pour « avant », code
de la branche pour « après ») avec une base Supabase **simulée** (même recette que les tâches 1
à 4 : annexe A de `docs/projets/appli-mobile-bureau-releve.md`). Chantier « FICTIF Chantier 1 »,
trois ouvrages inventés (« FICTIF Alimentation PER », « FICTIF Évacuations PVC », « FICTIF Tableau
électrique »), neuf tâches inventées, deux comptes rendus inventés, ouvriers « Véronique FICTIF »,
« Stéphane FICTIF »… Aucune requête vers la vraie base. Le bandeau « Information clim
indisponible » et la pastille « Erreur » viennent de cette base simulée (elle n'enregistre rien),
pas de la tâche.

Téléphone : 390 × 844 px, facteur 1 ; ordinateur : 1 280 × 800 px.

- **01** avant / après : « Modifier la tâche ». Avant : feuille qui monte du bas, coins arrondis,
  le haut de la page reste visible derrière. Après : plein écran, titre et croix en haut, « Supprimer »
  et « OK » collés en bas, le contenu défile entre les deux.
- **02** avant / après : même fenêtre, écran réduit à 450 px de haut (clavier simulé, champ « Nom sur
  le chantier » touché). « OK » visible dans les deux cas : le navigateur de test réduit tout l'écran,
  ce qui ne reproduit pas l'iPhone (voir 02b).
- **02b** après : clavier « à la manière de l'iPhone » — l'écran garde 844 px, seule la partie
  visible tombe à 450 px (le clavier couvre le reste). La fenêtre se cale sur la partie visible :
  titre en haut, « Supprimer » / « OK » juste au-dessus du clavier. Le bas de la capture (sous
  450 px) est la zone que le clavier recouvrirait. Avant la tâche, la fenêtre gardait sa hauteur
  d'écran entier et « OK » passait sous le clavier.
- **03** avant / après : « Modifier l'ouvrage ».
- **04** avant / après : « Répartition en % ». Après : croix « Fermer » ajoutée en haut sur téléphone
  (même effet qu'« Annuler »), boutons « Ajuster la dernière tâche », « Répartir l'écart »,
  « Annuler », « Enregistrer » collés en bas.
- **05** avant / après : comptes rendus d'une tâche (2 comptes rendus fictifs), plein écran.
- **06** avant / après : bas de la liste des tâches défilée jusqu'au bout. Avant : la bulle ronde
  « Mes tâches » couvre le bouton crayon de la dernière carte (bas de la carte à 756 px, haut de la
  bulle à 700 px). Après : un espace de 88 px en fin de liste, la dernière carte s'arrête à 668 px,
  au-dessus de la bulle. La bulle n'a pas bougé.
- **07 / 08** ordinateur avant / après : liste des tâches et fenêtre « Modifier la tâche ». Images
  identiques pixel pour pixel, à l'exception de l'indicateur « En ligne » en bas du menu (point vert
  animé) — même écart qu'aux tâches 1 à 4.
- **09** après : feuille « mise à jour rapide » (tâche 3) avec la partie visible réduite à 450 px :
  elle reste entière dans la partie visible (haut à 0 px, croix à 16 px du haut).

## Mesures (Playwright, 390 px, facteur 1 — données fictives)

Fenêtre ouverte, contenu défilé tout en bas. Écran entier (844 px) puis partie visible réduite à
450 px (clavier « à la manière de l'iPhone ») : mêmes résultats, la boîte mesurant alors 390 × 450.

| Fenêtre | Boîte | Haut de l'en-tête | Bas de la barre d'actions | Fermer | Débordement horizontal | Boutons d'action < 44 px | Champs < 16 px |
|---|---|---|---|---|---|---|---|
| Modifier la tâche | 390 × 844 | 1 px | 843 px | 44 × 44 | aucun | 0 | 0 |
| Modifier l'ouvrage | 390 × 844 | 1 px | 843 px | 44 × 44 | aucun | 0 | 0 |
| Répartition en % | 390 × 844 | 1 px | 843 px | 44 × 44 | aucun | 0 | 0 |
| Comptes rendus | 390 × 844 | 1 px | (pas de bouton) | 44 × 44 | aucun | 0 | 0 |
| Suivi direction | 390 × 844 | 1 px | 843 px | 44 × 44 | aucun | 0 | 0 |
| Pièces du chantier | 390 × 844 | 1 px | 843 px | 44 × 44 | aucun | 0 | 0 |
| Matériaux & commandes | 390 × 844 | 1 px | (formulaire en fin de liste) | 44 × 44 | aucun | 0 | 0 |
| Heures par mois | 390 × 844 | 1 px | 843 px (total) | 44 × 44 | aucun | 0 | 0 |
| Marge probable par lot | 390 × 844 | 1 px | (pas de bouton) | 44 × 44 | aucun (tableau qui défile à l'horizontale) | 0 | 0 |

Pendant la mise au point, « Matériaux & commandes » débordait de 25 px (ligne libellé / quantité / prix) :
les champs peuvent désormais rétrécir.
