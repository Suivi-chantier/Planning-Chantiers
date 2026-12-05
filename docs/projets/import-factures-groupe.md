# Projet : Import groupé de factures

Brouillon rédigé par Claude le 05/12/2026 à partir de la demande de François
(« Il faudrait que je puisse importer d'un coup les factures et ensuite les
attribuer », captures de Rapprochement factures et d'un dossier « FA 11 2026 »
de 70 PDF). Validé par François le 05/12/2026 (« oui, un PDF = une facture,
lance le projet ») : les sections ci-dessous sont désormais les siennes.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Aujourd'hui, chaque facture se dépose une par une dans « Rapprochement
factures » : on choisit d'abord « chantier » ou « frais généraux », on dépose
le fichier, on attend la lecture, on enregistre, puis on recommence. Pour un
mois complet (70 factures en novembre 2026), c'est trop long.

Le but : déposer en une fois tous les PDF du mois (sélection multiple ou
glisser-déposer du dossier). Chaque PDF devient une facture lue
automatiquement, rangée dans une liste « À attribuer ». Ensuite, François
passe la liste et attribue chaque facture : chantier (elle part au
rapprochement avec ses BL, comme aujourd'hui) ou frais généraux (avec sa
catégorie). Les fournisseurs déjà connus sont proposés d'office (ex. FLEET
PRO → frais généraux, Carburant), pour attribuer plusieurs factures d'un coup.

## Règles et invariants

- Un PDF = une facture.
- Même lecture automatique, même bucket privé, mêmes règles qu'aujourd'hui :
  une facture attribuée « chantier » arrive « à rapprocher » exactement comme
  une facture déposée seule ; une facture attribuée « frais généraux » est
  enregistrée comme dans l'onglet Frais généraux. Aucun circuit parallèle.
- Une facture « à attribuer » n'entre dans AUCUN chiffre (coût chantier,
  encours fournisseurs, frais généraux, tuiles du bandeau) tant qu'elle n'est
  pas attribuée.
- Doublons signalés, jamais enregistrés deux fois : même fournisseur + même
  n° qu'une facture existante, ou même fichier déposé deux fois (ex. « HYPER U
  - 19_11 - 5042 - 17.54€ (1).pdf »).
- Une lecture impossible reste visible (« lecture impossible », avec la
  raison) : jamais une facture à 0 €.
- Réservé aux administrateurs, comme le dépôt de factures aujourd'hui.
- Coûts des chantiers et encours fournisseurs identiques avant / après
  chaque tâche (aucune facture existante modifiée).

## Hors périmètre

- La lecture automatique elle-même (même service).
- Le rapprochement facture ↔ BL (inchangé, se fait après attribution).
- Récupération automatique des factures par e-mail.
- Scanner un document (téléphone) : inchangé.

## Description des étapes

1. Déposer plusieurs PDF d'un coup dans Rapprochement factures ; chaque PDF
   est archivé et lu, avec une barre d'avancement ; les factures lues
   apparaissent dans une liste « À attribuer » (fournisseur, n°, date,
   montant HT, aperçu du PDF). La liste survit à un rechargement de la page.
2. Attribuer une facture : « Chantier » ouvre l'écran actuel de vérification
   déjà rempli (pas de seconde lecture), « Frais généraux » demande la
   catégorie ; « Supprimer » retire un doublon ou un fichier déposé par
   erreur.
3. Attribution rapide : proposition d'office d'après les factures déjà
   attribuées du même fournisseur ; cocher plusieurs factures et les
   attribuer en une fois (frais généraux surtout).

## Validation automatique

Règle par défaut de `CLAUDE.md`. La nouvelle table (factures à attribuer)
reçoit `profero_collaborateurs_seulement` : migration additive, appliquée
après vérification.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Table « factures à attribuer » (migration additive + `profero_collaborateurs_seulement`) ; dépôt multiple dans Rapprochement factures, archivage + lecture fichier par fichier (3 à la fois), barre d'avancement, liste « À attribuer » ; doublons signalés | en cours | contrôles verts + migration additive vérifiée | 70 PDF déposés en une fois apparaissent dans la liste ; coûts chantiers et encours identiques | — |
| 2 | Attribution une par une : Chantier (écran de vérification prérempli, enregistrement « à rapprocher » par le circuit existant) / Frais généraux (catégorie, circuit existant) / Supprimer | à faire | contrôles verts | une facture attribuée quitte la liste et apparaît dans le bon onglet, avec les mêmes valeurs qu'une saisie unitaire | — |
| 3 | Attribution rapide : proposition d'après le fournisseur, sélection multiple et attribution groupée | à faire | contrôles verts | plusieurs factures FLEET PRO attribuées « Frais généraux · Carburant » en un clic | — |

## Journal des décisions

- 05/12/2026 — Constat en base : la table `factures` impose une nature
  (`chantier` par défaut) et toute ligne y compte déjà dans les écrans.
  Pour qu'une facture non attribuée n'entre dans aucun chiffre, elle attend
  dans une table à part, et n'arrive dans `factures` qu'au moment de
  l'attribution, par les circuits existants.

- 05/12/2026 — François : « oui, un PDF = une facture, lance le projet ».
  Projet validé tel que rédigé ; démarrage de la tâche 1.

## Comptes rendus
