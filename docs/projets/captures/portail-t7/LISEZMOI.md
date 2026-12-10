exemple issu des tests, données fictives

# Captures — portail client Invest, tâche 7 (carte « Votre recherche »)

Toutes les captures de ce dossier montrent le vrai composant de l'espace client
(`/espace-client`) affiché avec des **données inventées** (budget 250 000 €,
« Ville fictive et alentours », conseiller « Camille Exemple » — aucune personne
ni aucun client réel). Aucune donnée réelle n'a été utilisée, aucune connexion à
la base n'a eu lieu.

| Fichier | Ce qu'on voit | Taille d'écran |
|---|---|---|
| `telephone-carte-complet.png` | Tous les critères : budget, zone, rendement visé, stratégie, travaux, apport ; « Un changement ? Parlez-en à votre conseiller » et le lien vers sa carte — exemple issu des tests, données fictives | téléphone 390 × 844 |
| `telephone-carte-partiel.png` | Seulement budget et zone : les critères absents ne sont pas affichés (ni « 0 € », ni « — ») — exemple issu des tests, données fictives | téléphone 390 × 844 |
| `telephone-carte-vide.png` | Aucun critère : « Vos critères seront précisés avec votre conseiller » — exemple issu des tests, données fictives | téléphone 390 × 844 |
| `telephone-carte-erreur.png` | Lecture impossible : message d'erreur, jamais une carte vide — exemple issu des tests, données fictives | téléphone 390 × 844 |
| `telephone-sans-conseiller.png` | Pas de conseiller affiché : la phrase reste, sans lien (jamais un lien mort) — exemple issu des tests, données fictives | téléphone 390 × 844 |
| `telephone-apercu-lecture-seule.png` | Même carte dans l'aperçu « Voir comme le client » : identique — exemple issu des tests, données fictives | téléphone 390 × 844 |
| `telephone-page.png` | La carte dans la page, juste après la carte du conseiller — exemple issu des tests, données fictives | téléphone 390 × 844 |
| `ordinateur-carte-complete.png` | Carte complète sur ordinateur (trois critères par ligne) — exemple issu des tests, données fictives | ordinateur 1366 × 900 |

Captures prises avec Chromium (Playwright), densité ×2, le 10/12/2026.
Mesures relevées au même moment sur 360, 390 et 1366 px de large : aucun
débordement horizontal, aucun champ de saisie ni bouton dans la carte, lien
« Contacter votre conseiller » d'au moins 44 px de haut, aucune erreur dans la
console.
