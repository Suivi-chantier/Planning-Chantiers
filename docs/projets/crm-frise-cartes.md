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
| 1 | Vue « Frise & cartes » : module pur (regroupement en grandes étapes, urgence, tri) construit sur `lignesAvancement` ; frise cliquable + cartes + « Fiche → » | en ligne | contrôles verts | `verif-crm-frise-cartes` : comptes de la frise = cartes ; urgence identique à Avancement ; budget absent / sans étape visibles || #773 |
| 2 | « Faire le point » et « Appeler » depuis la carte | en ligne | contrôles verts | `verif-crm-carte-faire-le-point` : même panneau d'étape, aucun autre chemin d'écriture || #774 |
| 3 | Vue par défaut à l'arrivée (choix retenu) + mise en page téléphone | en ligne | contrôles verts | verif : vue par défaut, choix mémorisé, lien direct vers les autres vues intact | #775 |
| 4 | Journal des mises à jour + guide du conseiller | en ligne | contrôles verts | entrée `journalMaj.js` ; guide mis à jour | #776 |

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
- 16/12/2026 — Tâche 1 : regroupement des 11 étapes du parcours en 7 grandes
  étapes, dans l'ordre RÉEL du parcours (Recherche, n° 6, avant Opportunités,
  n° 7 — la maquette les inversait) : 1 Collecte = signature, collecte,
  documents · 2 Stratégie = analyse, stratégie (phase Patrimoine de l'audit
  patrimonial / Offre 3) · 3 Recherche · 4 Opportunités · 5 Financement ·
  6 Acquisition = structuration, acquisition · 7 Après signature = suivi.
  Chaque étape tombe dans exactement un groupe (contrôlé par
  `verif-crm-frise-cartes`). Les jalons « Rapport & restitution » et
  « Cadrage » de l'Offre 3 ne sont pas des étapes : un dossier dans cet
  entre-deux n'a pas d'étape en cours et va, comme une étape inconnue, dans
  une tuile « Étape non renseignée » affichée dès qu'elle compte un dossier.
  Source : `src/Invest/crm/friseCartes.mjs`.
- 16/12/2026 — Tâche 1 : urgence d'une carte = bloqué > en retard (jours
  décroissants) > sans date ou sans action > sans étape en cours (« à
  clore ? » si toutes les étapes sont finies) > dans les temps ; « à traiter »
  = tout sauf « dans les temps ». Les jours de retard sont ceux déjà calculés
  par le pilotage (`missionPilotee.retardJours`), désormais transmis tels
  quels par `lignesAvancement` (champ `retardJours` ajouté, aucun calcul
  nouveau). La prochaine action affichée est celle de l'Avancement : quand
  rien n'est écrit, le pilotage propose déjà un texte (« Définir la prochaine
  action (…) », « Suivre l'attente : … ») ; « Aucune prochaine action — à
  écrire » ne s'affiche que si la ligne n'a aucune action.
- 16/12/2026 — Tâche 1 : mesure en lecture seule sur la base — 19 dossiers en
  cours hors clients test (21 moins 2) : Collecte 1, Stratégie 3,
  Recherche 7, Opportunités 0, Financement 3, Acquisition 4, Après
  signature 0, Étape non renseignée 1.

## Comptes rendus

### Tâche 1 — vue « Frise & cartes » (en ligne, #773, 16/12/2026)

- Ce qui change pour le conseiller : 4e vue du tableau CRM. Frise de 7
  grandes étapes (Collecte, Stratégie, Recherche, Opportunités, Financement,
  Acquisition, Après signature) + « Étape non renseignée » si nécessaire ;
  cartes triées par urgence (bloqué, en retard, sans date / sans action, sans
  étape en cours, dans les temps), avec badge, mini-frise, étape, qui doit
  agir, prochaine action, « Faire le point » (ouvre pour l'instant la fiche
  client, mission dépliée), « Appeler » (ou « Pas de numéro ») et « Fiche → ».
  Les filtres de la barre s'appliquent ; dossiers clos jamais affichés.
- Même source que la vue Avancement (`lignesAvancement`) ; seul ajout à la
  fonction partagée : `retardJours`, recopie du chiffre déjà calculé par le
  pilotage.
- Comptes réels (lecture seule, 16/12/2026, 19 dossiers hors clients test) :
  Collecte 1, Stratégie 3, Recherche 7, Opportunités 0, Financement 3,
  Acquisition 4, Après signature 0, Étape non renseignée 1.
- Vérifié : 18 contrôles GitHub verts, fusion, déploiement Vercel terminé,
  application répond. Écran non ouvert dans un navigateur connecté.
- Points ouverts : « Inclure les projets clos » sans effet sur cette vue ;
  le panneau Filtres de cette vue n'a que le seuil d'inactivité.

### Tâche 2 — agir depuis la carte (en ligne, #774, 16/12/2026)

- Ce qui change pour le conseiller : « Faire le point » sur une carte ouvre un
  panneau à droite (chemin de la mission, étape en cours ouverte, formulaire
  prêt, statut actuel conservé) sans quitter les cartes ; une seule carte
  ouverte à la fois ; après enregistrement, les cartes se recalculent et le
  panneau reste ouvert avec la confirmation. Dossier sans étape en cours :
  chemin et « choisissez une étape », aucune étape inventée. En-tête : client,
  référence, « Fiche client → », « Fermer ». « Appeler » utilise le même lien
  que la fiche client (`lienTelephone`) ; sinon « Pas de numéro » grisé.
- Aucune écriture nouvelle : seules celles du panneau d'étape existant.
- Vérifié : 18 contrôles GitHub verts, fusion, déploiement Vercel terminé,
  application répond. Écran non ouvert dans un navigateur connecté.
- Points ouverts : `lienTelephone` accepte un numéro très court (moins strict
  que l'ancien contrôle de la carte) — choisi pour que carte et fiche donnent
  le même lien ; Échap ou clic hors du panneau le ferme même en cours de
  saisie (comportement du panneau latéral existant).

### Tâche 3 — écran d'arrivée et téléphone (en ligne, #775, 16/12/2026)

- Ce qui change pour le conseiller : le CRM Clients s'ouvre sur « Frise &
  cartes », premier onglet ; le dernier choix de vue est retenu sur le
  navigateur (clé `crm.vue`), une valeur inconnue ramène à la frise. Sur
  téléphone (seuil 767 px, celui d'Invest) : frise qui défile, cartes sur une
  colonne, boutons ≥ 40 px, panneau « Faire le point » plein écran.
- Liens existants vérifiés : filtre par statut → Synthèse (sans écraser le
  choix retenu) ; fiche client / action / `?crm_client=` / assistant /
  étude patrimoniale inchangés.
- Vérifié : 18 contrôles GitHub verts, fusion, déploiement Vercel terminé,
  application répond. Écran non ouvert dans un navigateur connecté.
- Point ouvert : choix de vue retenu par navigateur, pas par compte.

### Tâche 4 — journal et guide (en ligne, #776, 16/12/2026)

- Entrée du 16/12/2026 ajoutée dans `src/Renovation/journalMaj.js` (page
  CRM Clients, « nouveauté ») : frise, cartes par urgence, « Faire le point »
  et « Appeler » depuis la carte, choix de vue retenu, téléphone.
- Guide du conseiller (document Claude « CRM Clients — guide du conseiller »)
  mis à jour par la session principale : tableau des écrans (4 vues, Frise &
  cartes à l'arrivée ; « Faire le point » dans la mission), démonstration
  réécrite sur la frise et les cartes (MARTIN Lucienne, RABINEAU Mathieu,
  données de la base au 16/12/2026), réflexes « Qui doit agir ».
- Vérifié : 17 contrôles GitHub verts (le contrôle propre aux fichiers de
  workflow ne tourne pas, aucun n'étant modifié), fusion, déploiement Vercel
  terminé, application répond.

## Synthèse du projet (16/12/2026)

**Pour les conseillers.** Le CRM Clients s'ouvre sur « Frise & cartes » : en
haut, les 7 grandes étapes du parcours avec, pour chacune, le nombre de
dossiers et le nombre « à traiter » (clic = filtre) ; en dessous, une carte par
dossier, la plus urgente d'abord, avec badge, mini-frise, qui doit agir et
prochaine action. « Faire le point » ouvre l'étape en cours dans un panneau à
droite, sans quitter les cartes ; « Appeler » compose le numéro. Le dernier
choix de vue est retenu ; l'écran est adapté au téléphone. Les vues
Avancement, Synthèse et Actions & planning restent disponibles.

**Pour la direction.** La frise donne la photo du pipeline en un coup d'œil
(au 16/12/2026 : Collecte 1, Stratégie 3, Recherche 7, Opportunités 0,
Financement 3, Acquisition 4, Après signature 0, Étape non renseignée 1).
Mêmes chiffres que la vue Avancement (même calcul).

**Chiffres.** Aucun chiffre financier touché, aucune migration, aucun droit
modifié. 4 demandes de fusion (#773, #774, #775, #776).

**En suspens.** Écran pas encore ouvert dans un navigateur connecté ;
« Inclure les projets clos » sans effet sur cette vue ; choix de vue retenu par
navigateur, pas par compte ; Échap ferme le panneau même en cours de saisie ;
le lien d'appel accepte un numéro très court.

