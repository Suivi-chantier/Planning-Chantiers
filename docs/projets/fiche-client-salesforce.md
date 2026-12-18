# Projet : Fiche client — refonte style « Salesforce » (maquette B)

Demande de Matthieu du 17/12/2026 : « Il faut travailler sur la fiche client.
Il nous faut un travail de fond et de forme comme la page CRM client. »
Questions posées par Claude, réponses de Matthieu le 17/12/2026, deux
maquettes présentées (https://claude.ai/artifact/GXNw5i6o6maKRBFD4DmLTb),
choix : « Je prends la maquette style Salesforce pour la fiche client ».

> Les sections de François ci-dessous ont été rédigées par Claude à partir des
> réponses de Matthieu du 17/12/2026 et de la maquette B qu'il a choisie.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

La fiche client sert d'abord à **faire avancer le dossier** : c'est le poste
de travail du conseiller. Aujourd'hui elle montre trop d'informations au même
niveau, il en manque d'utiles (profil investisseur, financement, biens
visités), elle est peu lisible et la saisie demande trop de clics.

Disposition retenue (maquette B, style Salesforce) :

- **En-tête chiffré**, toujours visible : nom, référence ; budget, apport,
  capacité d'emprunt, conseiller, qui agit, prochaine action (rouge si en
  retard) ; boutons Appeler · E-mail · Décaler · plus.
- **Chemin des 4 phases en chevrons** (Mission & stratégie · Recherche · Achat
  · Suivi) avec un bouton « Cocher « <jalon en cours> » » ; dessous, les jalons
  de la phase et le dernier échange (date, type, résumé).
- **Onglets** : Dossier (par défaut) · Biens · Documents · Profil.
  - Dossier : toutes les missions empilées (la plus récente en haut, les
    anciennes repliées) ; blocs repliables « Informations de la mission »
    (modifiables sur place, crayon ✎), « Financement » dès la phase Achat
    (banques, statut, montant, taux, courtier, accord de principe, offre de
    prêt — il coche les jalons « Dossier bancaire » et « Offre de prêt »),
    « Tâches de l'étape ».
  - Biens : biens proposés et visités, avis du client, raison d'un refus.
  - Documents : pièces du dossier et acte authentique.
  - Profil : profil investisseur (situation, revenus, épargne, apport,
    capacité d'emprunt, objectifs). Rempli par le client sur son portail
    (questionnaire), complété et validé par le conseiller.
- **Colonne de droite « Activité »** : saisie rapide d'un échange (type,
  compte rendu, prochaine action + date), « À venir », « Passé » (derniers
  événements) ; onglet « Historique » pour tout l'historique.
- **Saisie** : modifier sur place (clic sur la valeur, enregistrement
  immédiat).

## Règles et invariants

- Même chiffre = même service : phase, jauge, prochaine action, retard, qui
  agit, acte signé, décalage viennent des modules déjà en ligne
  (`phasesCrm.mjs`, `jalonsCoches.mjs`, `lignesAvancement` / `ouEnEstOn`,
  `signatureNotaire.mjs`, `decalageDossier.mjs`) ; aucun recalcul parallèle.
- Une impossibilité reste visible : une donnée absente s'affiche « non
  renseigné », jamais 0 € ni une valeur inventée.
- Rien n'est supprimé ; une modification sur place est tracée (auteur, date)
  là où l'application trace déjà.
- Les honoraires restent réservés à la direction (projet
  `crm-frise-4-phases`, tâche 6).
- Le questionnaire du portail donne au client un droit d'écriture : toute
  modification de droits est soumise à l'accord de Matthieu.

## Hors périmètre

- La frise du CRM (projet `crm-frise-4-phases`).
- La page Prospection.
- Les fiches de Profero Rénovation.

## Description des étapes

1. Inventaire de la fiche actuelle et des sources de chaque information ;
   module pur de la nouvelle fiche (en-tête chiffré, chemin, dernier échange).
2. En-tête chiffré + chemin des 4 phases en chevrons + bouton du jalon en
   cours, à la place du bandeau actuel.
3. Onglet Dossier : missions empilées, blocs repliables, modification sur
   place, bloc Financement branché sur les données de financement existantes.
4. Colonne Activité (saisie, À venir, Passé) + onglet Historique.
5. Onglet Biens (proposés, visités, avis, raison du refus).
6. Onglet Documents.
7. Onglet Profil, saisie conseiller (nouveaux champs si besoin).
8. Questionnaire du profil sur le portail client, validé par le conseiller.
9. Journal des mises à jour et guide du conseiller.

## Validation automatique

Règle par défaut de `CLAUDE.md` (mode projet). Arrêts obligatoires
maintenus, notamment l'étape 8 (droits du portail client).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Inventaire des données de la fiche (requête réelle, lecture seule) + module pur `ficheClientVue.mjs` | en cours | contrôles verts | tableau source par information ; « non renseigné » jamais 0 | — |
| 2 | En-tête chiffré + chemin en chevrons + bouton jalon | à faire | contrôles verts | verif : mêmes chiffres que la frise | — |
| 3 | Onglet Dossier (missions empilées, blocs repliables, saisie sur place, Financement) | à faire | contrôles verts (+ migration additive vérifiée si besoin) | verif : Financement coche les jalons ; rien supprimé | — |
| 4 | Colonne Activité + onglet Historique | à faire | contrôles verts | verif : saisie en une fois, À venir / Passé | — |
| 5 | Onglet Biens | à faire | contrôles verts | verif : statuts et avis des propositions | — |
| 6 | Onglet Documents | à faire | contrôles verts | verif : acte via `signatureNotaire.mjs` | — |
| 7 | Onglet Profil (saisie conseiller) | à faire | contrôles verts + migration additive vérifiée | verif : « non renseigné » visible | — |
| 8 | Questionnaire du profil sur le portail client | à faire | **arrêt : droits du portail** | verif d'étanchéité à deux clients | — |
| 9 | Journal + guide du conseiller | à faire | contrôles verts | entrée `journalMaj.js` ; guide à jour | — |

## Journal des décisions

- 17/12/2026 — Réponses de Matthieu : rôle = faire avancer le dossier ; haut
  de fiche = phase + jauge, prochaine action + qui agit, dernier échange ;
  onglets revus Dossier · Biens · Documents · Profil ; manquent profil
  investisseur, suivi du financement, biens visités et avis ; saisie sur
  place ; colonne de droite gardée, allégée ; Financement dans Dossier dès la
  phase Achat ; missions toutes empilées ; profil = saisie conseiller +
  formulaire client ; maquette demandée avant de coder.
- 17/12/2026 — Deux maquettes présentées (A style frise, B style
  Salesforce). Choix de Matthieu : « Je prends la maquette style Salesforce
  pour la fiche client ».
- 17/12/2026 — Ordre : le projet démarre quand les tâches en cours du projet
  `crm-frise-4-phases` (archive, date de reprise sur le portail) sont en
  ligne ; la vue direction et les honoraires de ce projet passent après la
  fiche client (la fiche est l'outil quotidien des conseillers).

## Comptes rendus
- 18/12/2026 — Matthieu : « ok, enchaîne avec la fiche client ». Tâche 1
  lancée pendant que la tâche 3c du projet `crm-frise-4-phases` (portail)
  finit ses contrôles : la tâche 1 est en lecture seule et ne touche que de
  nouveaux fichiers, aucun risque de collision.

