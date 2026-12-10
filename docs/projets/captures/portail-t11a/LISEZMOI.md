exemple issu des tests, données fictives

# Captures — tâche 11a : réglage « Responsable d'équipe »

Toutes les captures montrent le vrai composant d'affichage du réglage
(`src/Invest/ResponsableEquipeEcran.jsx`), tel qu'il apparaît en haut de
Réglages Invest → Utilisateurs, avec des **données inventées** (« Camille
Exemple », « Bruno Exemple », « Diane Direction », « Alex Admin » : aucune
personne réelle). Aucune connexion à la base n'a eu lieu. Le fond et les
boutons reprennent les couleurs du thème sombre Invest, sans le reste de la page.

| Fichier | Ce qu'on voit |
|---|---|
| `ordinateur-1-vue-admin.png` | Vue administrateur ou direction : personne désignée, date, auteur, liste « Changer pour » et bouton « Désigner » — exemple issu des tests, données fictives |
| `ordinateur-6-confirmation.png` | Après « Désigner » : « Désigner Diane Direction comme responsable d'équipe ? » avec « Confirmer » / « Annuler » — exemple issu des tests, données fictives |
| `ordinateur-2-vue-collaborateur-lecture-seule.png` | Vue d'un autre collaborateur Invest (si l'écran lui était montré) : nom seulement, « Seuls un administrateur ou la direction peuvent changer cette personne », aucun bouton — exemple issu des tests, données fictives |
| `ordinateur-3-non-designe.png` | Personne n'est encore désigné : phrase claire et liste pour choisir — exemple issu des tests, données fictives |
| `ordinateur-4-erreur-lecture.png` | Lecture impossible : message d'erreur en rouge et « Réessayer », jamais « aucun responsable » — exemple issu des tests, données fictives |
| `ordinateur-5-base-pas-encore-a-jour.png` | Base pas encore mise à jour (migration non appliquée) : message distinct, rien de modifiable — exemple issu des tests, données fictives |

Captures prises avec Chrome sans fenêtre, densité ×2, largeur 1100 px, le 10/12/2026.
