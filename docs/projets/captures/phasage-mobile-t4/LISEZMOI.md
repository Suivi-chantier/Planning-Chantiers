# Phasage sur téléphone — tâche 4 : chemin Lots › Ouvrages › Tâches, recherche, filtre pièce (17/12/2026)

exemple issu des tests, données fictives — toutes les captures de ce dossier.

Rendu du vrai écran (serveur de développement, code de la branche pour « après », code de
`main` avant la tâche pour « avant ») avec une base Supabase **simulée** (même recette que les
tâches 1 à 3 : annexe A de `docs/projets/appli-mobile-bureau-releve.md`). Chantier « FICTIF
Chantier 1 », quatre ouvrages inventés (« FICTIF Alimentation PER », « FICTIF Évacuations PVC »,
« FICTIF Tableau électrique », « FICTIF Dépose cuisine »), dix tâches inventées, deux pièces
inventées (« FICTIF Salle de bain », « FICTIF Cuisine »). Aucune requête vers la vraie base.
Le bandeau « Information clim indisponible » vient de cette base simulée, pas de la tâche.

Téléphone : 390 × 844 px, facteur 1 ; ordinateur : 1 280 × 800 px.

- **01** : niveau Lots — barre de chemin « Lots » et champ « Rechercher une tâche… ».
- **02** : niveau Ouvrages après avoir touché « Plomberie sanitaire » — chemin
  « ‹ Lots › Plomberie sanitaire », recherche toujours disponible.
- **03** : niveau Tâches — chemin « ‹ Lots › Plomberie sa… › FICTIF Alimentati… » (chaque
  élément souligné se touche pour remonter, la flèche remonte d'un niveau) ; en-tête des
  tâches : « + Tâche », « Répartition : 100 % », « Pièces : toutes ».
- **04** : recherche « EVACUATION » (majuscules, sans accent) : 2 tâches trouvées, avec leur
  lot › ouvrage.
- **05** : recherche « carrelage » : « Aucune tâche trouvée pour « carrelage » dans ce chantier. »
- **06** : réglages des pièces dépliés, pièce « FICTIF Salle de bain » choisie : 2 tâches
  sur 4 affichées (même filtre qu'à l'ordinateur).
- **07** : même chose avec « Grouper » coché (titre de groupe « FICTIF SALLE DE BAIN · 2 »).
- **07b** : réglages repliés : le filtre actif reste écrit sur le bouton (« Pièce : FICTIF Sa… »).
- **08** : résultat « FICTIF Pose évacuation douche » touché : l'ouvrage s'ouvre et la feuille
  « mise à jour rapide » de la tâche 3 aussi.
- **09** : feuille fermée : chemin « Lots › Plomberie sanitaire › FICTIF Évacuations PVC »,
  la tâche est entourée quelques secondes ; le bouton des % de cet ouvrage dit
  « Répartition : 95 % ≠ 100 % » en rouge (les % fictifs y font 95).
- **10** : aucun chantier choisi : « Touchez « Choisir un chantier » en haut pour commencer. »
- **11** : ordinateur avant / après, lot et ouvrage ouverts ; **12** : ordinateur sans
  chantier. Images identiques pixel pour pixel, à l'exception de l'indicateur « En ligne » en
  bas du menu (point vert animé, 8 × 8 px). Sur une autre prise, un unique pixel du coin du
  bandeau a varié de 4/255 entre deux rendus du même code : bruit du rendu, pas la tâche.

## Mesures (390 px, Playwright, facteur 1)

| Mesure | Résultat |
|---|---|
| Cibles tactiles des nouveaux éléments (chemin, retour, recherche, résultats, en-tête des tâches) | toutes ≥ 44 px |
| Textes des nouveaux éléments | aucun sous 15 px (champ de recherche et liste des pièces en 16 px) |
| Débordement horizontal | aucun |
| Retour (flèche) depuis Tâches / depuis Ouvrages | → Ouvrages / → Lots |
