# Phasage sur téléphone (v2) — tâche 2 : tout le chantier sur un écran (17/12/2026)

exemple issu des tests, données fictives — toutes les captures de ce dossier.

Rendu du vrai écran (serveur de développement : code de la branche pour « après », code de
`main` avant la tâche pour « avant ») avec une base Supabase **simulée** (méthode de
`docs/projets/captures/phasage-mobile-t1/LISEZMOI.md`) : chantier « FICTIF Chantier 1 » de
6 lots utilisés (Démolition et Maçonnerie terminées, Électricité, Plomberie sanitaire, Murs
cloison doublages, Menuiserie), 1 ouvrage « Sans lot », 2 lots vides, 12 ouvrages, 3 pièces
fictives, 4 ouvriers fictifs ; aucune requête vers la vraie base. Le bandeau « Information clim
indisponible » et la pastille « Erreur » (la base simulée refuse les sauvegardes) viennent de
cette base simulée, pas de la tâche ; ils sont aussi sur les captures « avant ».

- **01 / 02** : téléphone avant — niveau Lots (grosses bulles), puis niveau Ouvrages d'un lot.
- **03** : téléphone après — tous les lots du chantier avec leurs ouvrages : « N ouvrages · X % »,
  « f/t tâches », barre d'avancement, alerte rouge « N dépassée(s) ».
- **04 / 05** : bas de la liste — « ✓ 2 lots terminés — afficher » replié, puis déplié ;
  « + 2 lots vides ».
- **06 / 07** : un ouvrage touché ouvre ses tâches (chemin « Chantier › lot › ouvrage ») ; la
  flèche retour ramène à la liste, sur l'ouvrage quitté.
- **08 / 09** : bouton « ⋯ » d'un ouvrage (Voir les tâches, Modifier l'ouvrage, Matériaux &
  commandes, heures, détail de l'avancement replié) et d'un lot (Ajouter un ouvrage, Matériaux &
  commandes du lot).
- **10 / 11** : recherche par ouvrier — par initiales (« ST ») puis par nom (« julie »).
- **12** : recherche par pièce (« salle de bain » → ses tâches). **13** : « Aucun résultat ».
- **14** : « Cette semaine » (semaine du 14 au 20/12/2026, date du jour de la capture).
- **15** : « Reste à faire » (« 3 ouvrages finis masqués »).
- **16 / 17** : « Par pièce », haut de la liste puis « Sans pièce » en bas.
- **18** : un ouvrage touché depuis « Sans pièce » s'ouvre filtré sur « sans pièce ».
- **19 / 20** : ordinateur 1 280 px avant / après — à l'ouverture, puis un ouvrage ouvert :
  images identiques pixel pour pixel.
- Téléphone : 390 × 844 px, facteur 1 ; ordinateur : 1 280 × 800 px.
