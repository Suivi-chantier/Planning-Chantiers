# Projet : espace sous-traitant, suite

Projet ouvert par Claude le 17/12/2026 pour regrouper quatre demandes de
François sur l'espace sous-traitant (suite du projet terminé
`chantiers-sous-traites.md`). Sections de François rédigées d'après ses
messages du 17/12/2026, qui valent accord pour chaque demande.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

1. L'espace sous-traitant a le même style que les pages Rénovation (héro en
   haut, cartes, boutons), avec le logo du groupe Profero.
2. Le sous-traitant n'envoie pas un compte rendu par jour mais un par
   semaine, en fin de semaine.
3. Quand un sous-traitant dépose une facture, Profero est prévenu par une
   notification.
4. Le contrat de sous-traitance que Profero réalise est déposé sur le chantier
   et visible par le sous-traitant dans son espace.

## Règles et invariants

- Le sous-traitant ne voit toujours aucun prix Profero ni aucune donnée d'un
  autre chantier ; il ne voit que ses chantiers.
- Rien ne change pour les collaborateurs en dehors de ces quatre points.
- Les comptes rendus déjà envoyés restent lisibles.

## Hors périmètre

- Signature électronique du contrat.
- Marges, Bilan, production (projet `production-sous-traitee-a-part.md`).

## Description des étapes

1. Refonte visuelle de l'espace sous-traitant.
2. Compte rendu de la semaine à la place du compte rendu de la journée.
3. Notification à l'arrivée d'une facture déposée par un sous-traitant.
4. Contrat de sous-traitance : dépôt sur la fiche chantier, consultation par
   le sous-traitant.

## Validation automatique

(vide : règle par défaut de CLAUDE.md. Toute ouverture d'un fichier ou d'une
donnée au sous-traitant est une modification de droits : arrêt obligatoire.)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Refonte visuelle de l'espace sous-traitant (héro, logo du groupe, style Rénovation) | en cours | Auto (visuel seul) | Contrôles verts, écran conforme au style Rénovation | — |
| 2 | Compte rendu de la semaine (choix de la semaine en cours ou précédente ; affichage « Semaine du … au … » côté bureau ; anciens comptes rendus lisibles) | à faire | Auto ; arrêt si la fonction protégée doit changer | Un compte rendu par semaine, anciens visibles | — |
| 3 | Notification aux administrateurs quand une facture déposée par un sous-traitant arrive dans « À attribuer » | à faire | Auto ; déploiement de fonction serveur vérifié | Notification reçue lors d'un dépôt (essai) | — |
| 4 | Contrat de sous-traitance : dépôt sur la fiche chantier (bloc Exécution), consultation par le sous-traitant dans son espace | à faire | **Arrêt** : ouverture d'un fichier au sous-traitant (droits) | Le sous-traitant ouvre son contrat, et seulement le sien | — |

## Journal des décisions

- 17/12/2026 — Projet ouvert : demandes de François du 17/12 (style, compte
  rendu hebdomadaire, notification des factures, contrat visible). Tâches 2 à
  4 attendent la tâche 1 (mêmes écrans).

## Comptes rendus
