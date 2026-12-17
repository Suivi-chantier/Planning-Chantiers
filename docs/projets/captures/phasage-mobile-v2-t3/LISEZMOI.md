# Phasage sur téléphone (v2) — tâche 3 : plusieurs tâches d'un coup (17/12/2026)

exemple issu des tests, données fictives — toutes les captures et tous les chiffres de ce dossier.

Rendu du vrai écran (serveur de développement, code de la branche pour « après », code de
`main` — tâche 2 comprise — pour « avant ») avec une base Supabase **simulée** (recette :
annexe A de `docs/projets/appli-mobile-bureau-releve.md`, comme les tâches précédentes).
Chantier « FICTIF Chantier 1 », ouvrage inventé « FICTIF Salle de bain complète — logement 2 »
de 40 tâches inventées (4 à faire, 36 finies), ouvriers inventés (« Karim FICTIF »…). La base
simulée garde les sauvegardes du phasage dans le navigateur : on peut recharger la page et
relire ce qui a été écrit. Aucune requête vers la vraie base.

Téléphone : 390 × 844 px, facteur 1, barre du bas de l'application visible ;
ordinateur : 1 280 × 800 px. L'appui long est simulé par un vrai toucher maintenu 0,7 s.

- **01 / 02** : liste du chantier avant / après — « Reste à faire » est activé dès l'ouverture
  (un appui le désactive). Ce chantier fictif n'a aucun ouvrage fini : la mention « N ouvrages
  finis masqués » (déjà présente depuis la tâche 2) n'apparaît donc pas ici.
- **03 / 04** : ouvrage de 40 tâches à l'ouverture, avant / après — le bandeau « Avancement » du
  chantier n'est plus affiché au niveau des tâches ; l'avancement de l'ouvrage (93 %) est
  rappelé à droite du chemin, le même que sur sa ligne dans la liste du chantier (36/40 tâches).
- **05** : appui long sur « FICTIF Pose receveur extra-plat » puis toucher de 2 autres lignes :
  bandeau « 3 tâches choisies » (✕, « Tout choisir »), lignes cochées surlignées, barre
  d'actions au-dessus de la barre du bas.
- **06** : bas de la liste pendant la sélection : la dernière ligne reste au-dessus de la barre.
- **07** : après « Fini » : message « 3 tâches passées à 100 % », sélection fermée.
- **08** : les 3 tâches sont passées dans « Finies » (À faire · 1, Finies · 39).
- **09** : après rechargement de la page : les 3 tâches sont toujours à 100 %.
- **10 / 11** : « Affecter un ouvrier » sur 3 tâches finies, dont une a déjà Karim FICTIF :
  feuille avec « déjà sur 1/3 », puis message « Karim FICTIF affecté à 2 tâches · déjà sur 1 tâche ».
- **12** : « Planifier une date » : date prévue (même champ que la vue Chronologique).
- **13** : ordinateur avant / après — images identiques pixel pour pixel.

## Mesures (base simulée)

| Mesure | Résultat |
|---|---|
| Sauvegardes du phasage envoyées pour « Fini » sur 3 tâches | **1** |
| Contenu de cette sauvegarde | les 3 tâches à 100 %, la 4e inchangée (0 %) ; journal d'avancement daté pour les 3 |
| Relecture après rechargement | 3 tâches à 100 %, rangées dans « Finies » |
| « Affecter un ouvrier » (3 tâches) | 1 sauvegarde ; ouvrier ajouté à 2 tâches, aucun ouvrier retiré |
| « Planifier une date » (1 tâche) | 1 sauvegarde ; date prévue 2027-01-11 |
| Bandeau / barre / barre du bas de l'appli | bandeau 225-278 px ; barre 576-788 px ; barre de l'appli 788-844 px |
| Plus petite cible / plus petit texte (bandeau + barre) | 44 px / 15 px |
| Tâches visibles à l'ouverture de l'ouvrage de 40 tâches | 8 avant → **9** après |
| Tâches visibles après un court défilement | 12 avant → 12 après |

Les 3 sauvegardes envoyées à l'ouverture de la page sur la base simulée (avant toute action)
existent aussi sur `main` : elles ne viennent pas de cette tâche.
