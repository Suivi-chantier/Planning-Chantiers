# Projet : CRM Clients — frise du parcours et cartes clients

Demande de Matthieu du 16/12/2026 : « Pour le visuel, nous pourrions avoir un
modèle avec une frise et les cartes clients en dessous ? » puis, après la
maquette (option C, 19 vrais dossiers), « lance l'option C frise et cartes ».

> Les sections de François ci-dessous ont été rédigées par Claude à partir de
> la demande et de la maquette validée par Matthieu le 16/12/2026.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Le tableau CRM présente aujourd'hui les dossiers en lignes (vue Avancement) ou
en tableau (Synthèse). Il ne dit pas d'un coup d'œil où se trouvent les
dossiers dans le parcours ni par lequel commencer.

Objectif : **un écran d'arrivée qui donne la vue d'ensemble et dit quoi faire.**

- En haut, une frise des grandes étapes du parcours : nombre de dossiers par
  étape et nombre « à traiter » ; un clic sur une étape filtre les cartes.
- En dessous, une carte par dossier, les plus urgentes d'abord (bloqué, puis
  en retard du plus ancien, puis sans date / sans action, puis dans les
  temps) : client, budget, mini-frise du dossier, étape, qui doit agir,
  prochaine action, et les boutons « Faire le point », « Appeler », « Fiche ».
- « Faire le point » depuis la carte, sans quitter l'écran.

## Règles et invariants

- Même chiffre = même service : l'étape, le retard, qui doit agir, la
  prochaine action et les alertes d'une carte viennent des mêmes fonctions que
  la vue Avancement (`lignesAvancement`, `etapeCourante`…), jamais d'un calcul
  parallèle. Un dossier compté « bloqué » sur la carte l'est aussi dans
  Avancement.
- Une impossibilité reste visible : budget non renseigné, dossier sans étape
  active, lecture impossible — écrits comme tels, jamais montrés comme 0 ou
  « dans les temps ».
- « Faire le point » sur la carte = le même formulaire que dans l'étape
  (projet completion-avancement), mêmes écritures.
- Les vues existantes (Synthèse, Avancement, Actions & planning) restent
  accessibles et inchangées.
- Aucune donnée modifiée, aucune migration, aucun droit changé.

## Hors périmètre

- Le contenu des étapes, le formulaire « Faire le point » lui-même.
- La fiche client et la mission.
- Le glisser-déposer d'une carte entre étapes (une étape se termine dans la
  mission, pour garder le journal).
- Le portail client.

## Description des étapes

1. **Vue « Frise & cartes »** dans le tableau CRM, à côté des trois vues
   existantes : frise des grandes étapes (dossiers, à traiter, filtre au clic,
   « Tous ») et cartes triées par urgence avec mini-frise ; « Fiche → » ouvre
   la fiche client. Filtres existants « Mes dossiers / Toute l'équipe »
   appliqués.
2. **Agir depuis la carte** : « Faire le point » ouvre l'étape en cours sous
   la carte (ou en panneau latéral) avec le formulaire existant ;
   « Appeler » compose le numéro du client (absent : dit clairement).
3. **Écran d'arrivée et téléphone** : la vue devient celle qui s'ouvre par
   défaut (le dernier choix du conseiller est retenu) ; mise en page
   téléphone (frise qui défile, cartes en une colonne).
4. **Journal des mises à jour** et guide du conseiller mis à jour.

## Validation automatique

Règle par défaut de `CLAUDE.md` : mise en ligne seule si tous les contrôles
GitHub sont verts (accord de Matthieu pour fusionner chaque étape). Aucune
migration attendue.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Vue « Frise & cartes » : module pur (regroupement en grandes étapes, urgence, tri) construit sur `lignesAvancement` ; frise cliquable + cartes + « Fiche → » | en cours | contrôles verts | `verif-crm-frise-cartes` : comptes de la frise = cartes ; urgence identique à Avancement ; budget absent / sans étape visibles | — |
| 2 | « Faire le point » et « Appeler » depuis la carte | à faire | contrôles verts | `verif-crm-carte-faire-le-point` : même panneau d'étape, aucun autre chemin d'écriture | — |
| 3 | Vue par défaut à l'arrivée (choix retenu) + mise en page téléphone | à faire | contrôles verts | verif : vue par défaut, choix mémorisé, lien direct vers les autres vues intact | — |
| 4 | Journal des mises à jour + guide du conseiller | à faire | contrôles verts | entrée `journalMaj.js` ; guide mis à jour | — |

## Journal des décisions

- 16/12/2026 — Projet lancé sur accord de Matthieu (« lance l'option C frise
  et cartes »). Accord de fusionner chaque étape une fois les contrôles verts
  (donné pour les projets précédents, rappelé à chaque lancement).
- 16/12/2026 — Maquette de référence : option C du canevas « CRM Clients —
  nouvelle disposition (maquettes) ». La frise y montrait 7 grandes étapes
  (Collecte, Stratégie, Opportunités, Recherche, Acquisition, Financement,
  Après signature) ; le regroupement exact des étapes du parcours (et des
  jalons Offre 2 / Offre 3 / audit patrimonial) est décidé dans la tâche 1 à
  partir du code existant, et noté ici.
- 16/12/2026 — La nouvelle vue s'ajoute dans la page CRM existante : pas de
  nouvelle page, donc pas de changement de `src/access.js`.

## Comptes rendus
