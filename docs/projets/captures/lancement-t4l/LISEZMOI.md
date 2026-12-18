# Tâche 4l — nouvelle organisation de l'espace client (captures avant / après)

Organisation validée par Matthieu le 17/12/2026 sur maquettes. « Avant » = application en ligne (main) ; « après » =
cette demande de fusion. Captures faites le 18/12/2026 sur le vrai écran, sans aucune requête vers la base (les
réponses de la base sont servies par le banc de capture ; aucune écriture).

## Deux jeux de données

- **`reel`** — fiche d'essai FRANÇOIS TEST : vraies lignes lues dans la base en lecture seule le 15/12/2026, dossier INV-2026-0026
  affiché comme si la case « Montrer au client » était cochée (elle ne l'est pas aujourd'hui). Date de mise à jour :
  vraie valeur, 10/12/2026 (lue en SELECT le 18/12/2026 ; la vue client la fournit depuis la migration de cette tâche).
- **`fictif`** — Exemple issu des tests, données fictives : client « avancé » inventé (étape Recherche de biens,
  2 documents demandés, 1 proposition à laquelle répondre, 2 biens, 1 message). Chaque image porte le bandeau
  « Exemple issu des tests, données fictives ».

## Longueur de la page sur téléphone (390 × 844, un écran = 664 px)

| Jeu | Avant | Après |
|---|---|---|
| FRANÇOIS TEST (réel) | 8,2 écrans (5 428 px) | 5,0 écrans (3 306 px) |
| Client avancé — Exemple issu des tests, données fictives | 10,8 écrans (7 153 px) | 8,7 écrans (5 798 px) |

## Fichiers

- `*-reel-telephone-premier-ecran.png`, `*-reel-telephone-page-entiere.png`, `apres-reel-telephone-bouton-fixe-ouvert.png`,
  `*-reel-ordinateur.png`, `*-reel-ordinateur-page-entiere.png`, `*-reel-apercu-bureau.png` (« Voir comme le client »).
- `*-fictif-*.png` — Exemple issu des tests, données fictives (mêmes vues).
- Page entière sur téléphone : le bouton fixe « Contacter Matthieu » est masqué pour la capture (sinon il apparaît au
  milieu de l'image) ; sur le téléphone il reste en bas de l'écran.
- Aperçu « Voir comme le client » : pas de bouton fixe, pas de bouton « Écrire », et pas de ligne « Dernière mise à
  jour » (la fonction de l'aperçu n'a pas été modifiée et ne reçoit pas cette date).
