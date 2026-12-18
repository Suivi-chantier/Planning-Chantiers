# Lancement du portail, tâche 4m — récapitulatif hebdomadaire (18/12/2026)

Produits par `node scripts/apercu-portail-recap-t4m.mjs` (vraies fonctions du récapitulatif,
modèle unique des e-mails clients). Aucun e-mail envoyé, aucune base lue par le script.
Chaque aperçu porte en haut la mention « Exemple issu des tests, données fictives » (ajoutée
à l'aperçu seulement, absente de l'e-mail réel).

| Fichier | Ce qu'il montre | Données |
|---------|-----------------|---------|
| `1-semaine-avec-nouveaute*` | Semaine avec nouveauté : e-mail inchangé | Exemple issu des tests, données fictives (client « Alice », conseillère « Camille Exemple », numéro saisi « 0600000000 » affiché « 06 00 00 00 00 ») |
| `2-semaine-sans-nouveaute-actualites*` | Semaine sans nouveauté : l'actualité de la semaine | Exemple issu des tests, données fictives pour le client, le conseiller et le dossier (étape « Recherche de biens » inventée). Les 3 articles (rubrique, date, titre, résumé) sont de **vrais articles validés**, lus en lecture seule le 18/12/2026 (`articles-reels-2026-12-18.json`). |
| `3-fiche-client*` | Bloc « Récapitulatif hebdomadaire » de la fiche client (bureau), nouveaux cas | Exemple issu des tests, données fictives |

L'étape réelle de FRANÇOIS TEST n'est pas utilisée : son dossier n'est pas marqué visible dans
le portail, la vraie fonction n'en lirait donc aucune étape (la ligne du dossier serait omise).
