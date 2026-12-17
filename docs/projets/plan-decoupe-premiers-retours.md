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
| 1 | Lisibilité après import : pièces nommées « Pièce à définir N » (numéro stable partout ; nom/usage s'il existe ; code dans « Détails techniques ») ; doublons iMapper (A-AREA, etc.) masqués avec mention ; « Pièces sans hauteur » remplacé par « N pièces à la hauteur du niveau (x m) » / « non mesurée » ; sélection synchronisée plan ↔ colonne de droite, fiche de l'élément en haut à droite ; blocages : un bouton d'action par blocage, pièces en cause nommées et mises en évidence (« Pièce 2 et Pièce 3 se recouvrent sur ~45 m² »), possibilité de retirer une pièce en trop vérifiée | en ligne | défaut | captures sur la fixture iMapper réelle ; vérification : nom stable, sélection, libellés de blocage | #818 |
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

- 17/12/2026 — Tâche 1 : le calcul de la surface recouverte vit dans
  `src/Division/contraintes/chevauchements.mjs` (et pas dans `ecrans/`) : la
  vérification `verif-division-ecran-import` interdit tout calcul de géométrie
  dans les écrans. Mêmes fonctions et même tolérance que la préparation.
- 17/12/2026 — Tâche 1 : les plans de test nommés « Piece__3 » gardent « Pièce 3 »
  (convention des plans de test, attendue par la vérification des hauteurs) ;
  tout autre calque donne « Pièce à définir N ».

## Comptes rendus

### Tâche 1 — lisibilité après import (#818)

Ce qui change à l'écran (onglet Plan) :
- pièces nommées « Pièce à définir 1, 2… », numéro stable (ordre des
  identifiants, donc celui d'iMapper), le même partout : liste de droite, fiche,
  étiquettes du plan, tableau « Hauteurs par pièce », barre d'avancement, aperçu
  des actions de l'assistant ; calque et identifiant dans « Détails techniques ».
  Module `src/Division/ecrans/nomsPieces.mjs`, paramètre `noms` prévu pour la
  tâche 2 (« Pièce N » du PDF) ;
- doublons iMapper (A-AREA, A-WALL-MERGED) : plus listés en « contours non
  reconnus », ligne repliable « N doublons iMapper ignorés » (chacun rattaché à
  sa pièce) ; sans réglage iMapper, rien ne change ;
- « Pièces sans hauteur sous plafond N » → « N pièces à la hauteur du niveau
  (2,67 m) » / « hauteur non mesurée » / « avec sa propre hauteur » (colonne de
  droite et revue par thème) ; sortie de la revue inchangée ;
- sélection synchronisée : clic sur le plan → ligne surlignée et amenée en vue
  (mur → « Murs »), fiche en haut de la colonne ; clic sur une ligne → élément
  sélectionné et centré. Sur téléphone la fiche suit le plan ;
- barre d'avancement : un bouton par blocage connu (« Placer l'entrée »,
  « Voir les pièces qui se recouvrent » avec noms et surface recouverte) ;
  « Étape suivante » = action du premier blocage ; blocage inconnu : texte seul.

Retrait d'une pièce : possible. L'opération `classify` existait déjà (« Reclasser…
› Aucun de ces types » dans la fiche des Contraintes). Elle est maintenant un
bouton explicite « Ce n'est pas une pièce » (fiche Plan et fiche Contraintes),
avec confirmation, annulable par « Annuler ». Aucune opération inventée.

Vérification : `scripts/verif-plan-retours-lisibilite.mjs` (lot rapides-2) sur le
relevé iMapper réel du dépôt ; `verif-division-ecran-import` et
`verif-plan-design-avancement` mis à jour. Captures (exemple issu des tests,
données fictives ; plan = relevé iMapper réel du dépôt + chevauchement fabriqué) :
`/tmp/claude-0/s/035559896740/scratchpad/retours-t1/` (avant / après, 1440 et 390 px).

