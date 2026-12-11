exemple issu des tests, données fictives

# Aperçus — collecte des sources du quotidien immobilier (portail client Invest, tâche 15)

Chaque fichier de ce dossier est produit par le vrai code de la tâche 15 (état calculé par
`src/Invest/quotidien/quotidienCollecte.mjs`, affiché par le vrai bloc
`src/Invest/quotidien/CollecteQuotidienEcran.jsx` de l'onglet « Quotidien » des Réglages Invest)
avec des **données inventées** (titres « Exemple fictif… », compteurs et motifs choisis pour les
tests). Aucune base n'a été lue, aucune source n'a été appelée.
Date simulée : lundi 14/12/2026 à 7 h 20 (heure de Paris).

| Cas | Ce que montre l'écran |
|---|---|
| 1 | Passage du lundi : une source avec nouveautés (bleu), une « source lue, rien de nouveau » (discret), deux « SOURCE INDISPONIBLE » avec le motif (rouge), trois « NON CONFIGURÉE » avec la clé à obtenir (orange) ; derniers éléments collectés, dont un marqué « récapitulatif du week-end » — exemple issu des tests, données fictives |
| 2 | Une source pas lue au dernier passage (orange, avec la date de sa dernière lecture) — exemple issu des tests, données fictives |
| 3 | Passage interrompu (rouge) — exemple issu des tests, données fictives |
| 4 | Aucun passage depuis plus de 4 jours (rouge) — exemple issu des tests, données fictives |
| 5 | La collecte n'a encore jamais tourné — exemple issu des tests, données fictives |
| 6 | État illisible : jamais affiché comme « pas d'actualité » — exemple issu des tests, données fictives |
| 7 | Base pas encore à jour (migration non appliquée) — exemple issu des tests, données fictives |

Fichiers : `collecte-quotidien.html` (rendu exact), `collecte-quotidien-telephone.png` (390 px) et
`collecte-quotidien-ordinateur.png` (1280 px), pris avec Chrome le 11/12/2026, toute requête réseau
bloquée.

Régénérer : `node scripts/apercu-quotidien-collecte.mjs` (après `npm ci`).
