exemple issu des tests, données fictives

# Captures — tâche 11b : proposition « Sans réponse », relance, responsable prévenu, « Confier à un autre conseiller »

Toutes les captures montrent le vrai composant d'affichage du cadre « Propositions sans réponse »
(`src/Invest/crm/SansReponseEcran.jsx`), tel qu'il apparaît sur la fiche client, onglet « Ensemble »,
avec des **données inventées** (« Immeuble fictif — Villetest », « Camille Exemple », « Dominique
Exemple », « Alex Exemple », « Rémi Exemple » : aucune personne ni aucun bien réels). Aucune connexion à
la base n'a eu lieu. Le fond et les boutons reprennent les couleurs du thème sombre Invest, sans le reste
de la page.

| Fichier | Ce qu'on voit |
|---|---|
| `ordinateur-1-responsable.png` | Vue du responsable d'équipe : proposition « sans réponse (délai dépassé le …) », tâche de relance créée, responsable prévenu, conseiller actuel, bouton « Confier à un autre conseiller », historique — exemple issu des tests, données fictives |
| `ordinateur-2-confirmation.png` | Après le bouton : choix du conseiller (le conseiller actuel n'est pas proposé), motif facultatif, « Confier ce client à Dominique Exemple ? », conséquences, « Confirmer » / « Annuler » — exemple issu des tests, données fictives |
| `ordinateur-3-collaborateur-lecture-seule.png` | Vue d'un autre collaborateur Invest (administrateur compris) : même information, aucun bouton, phrase « Seul le responsable d'équipe désigné peut confier ce client… » — exemple issu des tests, données fictives |
| `ordinateur-4-aucun-responsable.png` | Aucun responsable d'équipe désigné : bandeau rouge, « Responsable d'équipe non prévenu : aucun responsable n'est désigné », aucun bouton — exemple issu des tests, données fictives |
| `ordinateur-5-apres-confier.png` | Juste après la confirmation : message « Client confié à Dominique Exemple. 2 tâches ouvertes lui ont été confiées. », nouveau conseiller, historique mis à jour — exemple issu des tests, données fictives |
| `ordinateur-6-erreur-lecture.png` | Lecture impossible : message d'erreur en rouge et « Réessayer », jamais « rien à signaler » — exemple issu des tests, données fictives |
| `ordinateur-7-base-pas-encore-a-jour.png` | Base pas encore mise à jour (migration 11b non appliquée) : message distinct, rien de modifiable — exemple issu des tests, données fictives |

Quand un client n'a aucune proposition sans réponse et aucun changement de conseiller, le cadre ne
s'affiche pas (pas de capture).
