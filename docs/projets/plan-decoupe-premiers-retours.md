# Projet : Profero Plan — premiers retours sur un vrai relevé

Retours de François (17/12/2026) après le premier import d'un vrai relevé
iMapper (étude TEST, opération DÉPOT, « Briollay Appt 6 et 7 »).
Déjà en ligne avant ce fichier : calques iMapper reconnus automatiquement
(#804), formulaire de niveau avec étage (#806, migration
20261217091757), hauteurs sous plafond par pièce (#808).

---

<!-- Sections de François : Claude ne les modifie jamais. -->
<!-- Rédigées par Claude le 17/12/2026 à partir des messages de François
     (« Oui, ajoute l'import du PDF avec les photos », accords précédents). -->

## Objectif métier

Après l'import d'un relevé iMapper, l'utilisateur comprend ce qu'il voit et
sait quoi faire : les pièces portent un nom compréhensible, ce qu'on
sélectionne sur le plan se retrouve dans la liste, chaque blocage dit quoi
faire avec un bouton, et le PDF iMapper (photos de chaque pièce) est importé
avec le DXF pour placer fenêtres, chutes et rampants depuis le bureau.

## Règles et invariants

- Aucun calcul de découpe changé ; réponses de référence (tests/division/)
  inchangées.
- Une impossibilité reste visible (inconnu ≠ vide, blocage ≠ fait).
- Les photos montrent l'intérieur de logements : stockage privé, chemins
  seulement, comme la page Plans de Rénovation.
- Réutiliser la lecture iMapper existante de Rénovation (DXF et PDF) : une
  seule source.

## Hors périmètre

- Le générateur de découpe et les règles.
- La page Plans de Rénovation (lue, pas modifiée dans son comportement).

## Description des étapes

1. Lisibilité du plan après import : noms des pièces, doublons iMapper,
   compteur des hauteurs, sélection synchronisée plan ↔ liste, blocages
   actionnables.
2. Import du PDF iMapper avec le DXF : noms « Pièce 1, 2… », photos par
   pièce, contrôle des surfaces, reprise du PDF de la visite terrain.

## Validation automatique

Règle par défaut de `CLAUDE.md` (mode projet).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Lisibilité après import : pièces nommées « Pièce à définir N » (numéro stable partout ; nom/usage s'il existe ; code dans « Détails techniques ») ; doublons iMapper (A-AREA, etc.) masqués avec mention ; « Pièces sans hauteur » remplacé par « N pièces à la hauteur du niveau (x m) » / « non mesurée » ; sélection synchronisée plan ↔ colonne de droite, fiche de l'élément en haut à droite ; blocages : un bouton d'action par blocage, pièces en cause nommées et mises en évidence (« Pièce 2 et Pièce 3 se recouvrent sur ~45 m² »), possibilité de retirer une pièce en trop vérifiée | en cours | défaut | captures sur la fixture iMapper réelle ; vérification : nom stable, sélection, libellés de blocage | — |
| 2 | Import du PDF iMapper avec le DXF (facultatif) : réutilise releveImapperImport.js / releveImapper.mjs ; pièces nommées « Pièce N » d'après le PDF (par surface) ; photos de la pièce affichées en la cliquant ; écart de surface PDF/DXF signalé ; reprise du PDF déposé à la visite terrain | à faire | défaut ; arrêt si droits du stockage à modifier | vérification sur un PDF iMapper ; photos en stockage privé | — |

## Journal des décisions

- 17/12/2026 — François : noms de calques illisibles → « Pièce à définir » ;
  surbrillance de la sélection ; « Que suis-je censé faire ? » devant
  « Étape suivante : Lever le blocage » ; import du PDF validé (« Oui,
  ajoute l'import du PDF avec les photos »).
- 17/12/2026 — Constat sur le vrai relevé : pièces 2 et 3 d'iMapper se
  recouvrent (148,35 m² de pièces pour 102,86 m² d'emprise) ; c'est le
  relevé, pas l'application. Explication donnée à François (corriger dans
  iMapper ou retirer la pièce en trop ; placer et confirmer l'entrée).

## Comptes rendus
