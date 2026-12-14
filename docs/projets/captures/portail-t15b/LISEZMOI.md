exemple issu des tests, données fictives

# Aperçus — page « Actualités immobilières » de l'espace Invest (14/12/2026)

Chaque fichier de ce dossier est produit par le vrai code de la page (état calculé par
`src/Invest/quotidien/actualites.mjs`, affiché par le vrai bloc
`src/Invest/quotidien/ActualitesEcran.jsx` ; panneau des administrateurs par
`src/Invest/quotidien/CollecteQuotidienEcran.jsx`) avec des **données inventées** (titres
« Exemple fictif… », résumés et compteurs choisis pour les tests — exemple issu des tests, données
fictives). Aucune base n'a été lue, aucune source n'a été appelée. La collecte n'est pas encore
installée sur la vraie base : en réalité, la page affiche aujourd'hui « La collecte des actualités
n'est pas encore installée ».
Date simulée : lundi 14/12/2026 à 7 h 20 (heure de Paris).

| Fichier | Ce que montre l'écran |
|---|---|
| `actualites-telephone.png`, `actualites-ordinateur.png` | Page vue par un administrateur : édition du lundi puis reste de la semaine, par rubrique, mention « week-end », lien « Lire à la source », 5 sources sur 7 non lues ; repli « État des sources (administrateurs) » fermé en bas (absent pour les autres rôles) — exemple issu des tests, données fictives |
| `actualites-admin-ouvert-telephone.png`, `actualites-admin-ouvert-ordinateur.png` | Même page, repli des administrateurs ouvert (motifs, clés à obtenir) — exemple issu des tests, données fictives |
| `etats-telephone.png` | Les états distincts : collecte pas encore installée, aucun passage, passage interrompu, collecte en retard, aucune nouveauté (avec et sans sources non lues), erreur de lecture — exemple issu des tests, données fictives |

Fichiers `.html` : rendu exact. Captures prises avec Chrome le 14/12/2026 (390 px et 1280 px), toute
requête réseau bloquée.

Régénérer : `node scripts/apercu-actualites.mjs` (après `npm ci`).
