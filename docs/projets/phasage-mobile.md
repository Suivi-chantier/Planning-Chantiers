# Projet : Phasage utilisable sur téléphone

> Sections « de François » rédigées par Claude d'après sa demande et sa
> capture (FOURMOND 001), validées par François le 17/12/2026.

---

<!-- Sections de François : Claude ne les modifie jamais . -->

## Objectif métier

Un conducteur doit pouvoir, debout sur un chantier, téléphone à la main, faire
en quelques secondes ce qu'il fait le plus souvent dans le Phasage :

1. trouver une tâche (par lot, ouvrage ou pièce) ;
2. voir où elle en est (avancement, heures réalisées / prévues, date prévue,
   ouvriers) ;
3. mettre à jour son avancement et ses ouvriers ;
4. ouvrir le compte rendu lié.

Aujourd'hui sur téléphone : l'en-tête (fil d'Ariane, titre, choix du chantier,
5 vues, 4 boutons, import de devis) occupe plus de la moitié de l'écran avant
la première tâche ; les cartes de tâche débordent à droite (bouton compte rendu
coupé) ; les initiales des ouvriers se chevauchent (« VE ST 10 » illisible) ;
les heures « 3,84h / 2,85h » s'affichent en rouge sans dire ce qu'elles sont ;
le panneau de saisie rapide (heures, avancement, ouvriers) ne s'ouvre qu'au
survol de la souris, donc jamais au doigt ; le bouton rond flottant cache le
bas des cartes ; le bouton « % : 100 » ne dit pas à quoi il sert.

## Règles et invariants

- Aucun calcul ne change : avancement, heures, marge, KPI sont lus tels
  qu'aujourd'hui. Aucun chiffre ne doit bouger.
- L'écran ordinateur reste identique.
- Rien n'est retiré du téléphone : ce qui sert rarement (import de devis,
  Gantt, Rang, PDF, réglages direction) reste accessible, mais rangé dans un
  menu au lieu d'occuper l'écran.
- Une impossibilité reste visible (pas d'avancement ≠ 0 %, heures sans prévu
  ≠ dépassement).

## Hors périmètre

- Le phasage des ouvriers (« Mes phases »), qui a déjà son écran téléphone.
- Le parcours « Préparer le chantier » et les vues Gantt / Rang / Chronologique
  / Prévisionnel : ils restent accessibles mais ne sont pas redessinés ici.
- Toute modification de base de données.

## Description des étapes

1. **En-tête compact** : sur téléphone, une seule ligne (retour, nom du
   chantier qui ouvre le choix du chantier, état de sauvegarde en pastille,
   menu « ⋯ » qui contient les vues secondaires, PDF, Préparer le chantier,
   Hors devis, Importer un devis, réglages). La première tâche est visible sans
   faire défiler.
2. **Carte de tâche lisible** : la carte tient dans la largeur de l'écran ;
   nom sur 2 lignes maximum ; une ligne « 3,8 h faites / 2,9 h prévues » en
   clair ; date ; ouvriers lisibles (« Vé., St. +1 » ou pastilles non
   chevauchées) ; avancement en grand. Le bouton compte rendu est visible.
3. **Saisie au doigt** : toucher une tâche ouvre une feuille du bas avec les
   gros boutons d'avancement (0 / 25 / 50 / 75 / 100 % et champ libre), les
   ouvriers à cocher, la date, l'accès au compte rendu, puis « Modifier tout »
   pour la fenêtre complète. Remplace le panneau au survol, inexistant au
   doigt.
4. **Navigation Lots › Ouvrages › Tâches** : barre de chemin collante en haut
   de la liste (« Plomberie › Alimentation PER »), retour en un geste,
   recherche d'une tâche par son nom, filtre par pièce accessible.
5. **Fenêtres du Phasage en plein écran sur téléphone** (édition de tâche,
   d'ouvrage, répartition %, comptes rendus) : bouton « Enregistrer » toujours
   visible, même clavier ouvert. Le bouton rond flottant ne cache plus le bas
   de la liste.

## Validation automatique

Laisser vide = règle par défaut de `CLAUDE.md`.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | En-tête compact téléphone + menu « ⋯ » | en ligne | automatique | Capture 390 px : 1re tâche visible sans défiler ; chaque bouton de l'ancien en-tête atteignable dans le menu ; capture ordinateur identique | #815 |
| 2 | Carte de tâche : largeur, heures libellées, ouvriers, avancement | en ligne | automatique | Capture 390 px sans débordement horizontal ; script `verif-` qui contrôle l'absence de débordement | #821 |
| 3 | Feuille du bas « mise à jour rapide » d'une tâche | en ligne | automatique | Au doigt (émulation téléphone) : avancement passé à 50 % puis relu identique après rechargement | #827 |
| 4 | Chemin collant, retour, recherche de tâche, filtre pièce | en ligne | automatique | Captures de navigation lot › ouvrage › tâche et recherche | #829 |
| 5 | Fenêtres du Phasage en plein écran + bouton flottant | en ligne | automatique | Capture clavier ouvert : « Enregistrer » visible | #832 |

## Journal des décisions

- 17/12/2026 — Demande de François (capture FOURMOND 001 sur téléphone). Trop
  grosse pour une session (fichier `PhasageV2.jsx` de ~7 800 lignes) :
  transformée en fichier projet selon `CLAUDE.md`. Brouillon soumis à
  validation.
- 17/12/2026 — François : « oui lance le projet ». Sections validées telles
  quelles ; démarrage par la tâche 1.
- 17/12/2026 — Tâche 1 en ligne (#815). Le message « Sélectionne un chantier
  en haut à droite » n'est plus exact sur téléphone : corrigé dans la tâche 4
  (navigation). Réécriture de la branche de travail refusée par la
  configuration : chaque tâche suivante part sur une nouvelle branche
  `claude/phasage-mobile-tN-…` créée depuis main. Plan inchangé.
- 17/12/2026 — Tâche 2 en ligne (#821). Points relevés, reportés à la
  tâche 3 : (a) un avancement jamais saisi s'affiche « 0 % », comme sur
  ordinateur ; la tâche 3 vérifie si la donnée distingue « non saisi » de
  « 0 » et, si oui, l'affiche « — » dans la feuille ; sinon le point reste en
  suspens pour la synthèse finale (pas de nouvelle règle inventée) ; (b) le
  panneau de saisie au survol s'ouvre encore au toucher : remplacé par la
  feuille du bas à la tâche 3.
- 17/12/2026 — Tâche 3 en ligne (#827). « Non saisi » contre « 0 % » : la
  donnée ne les distingue pas (toute tâche naît à 0 ; vraie base, lecture
  seule : 3 600 tâches, 1 703 à 0, aucune vide). Rien changé ; point en
  suspens pour la synthèse finale. Le suivi par quantités est éteint dans
  l'application (`SUIVI_QUANTITE_ACTIF = false`) : la feuille le gère déjà
  pour le jour où il sera rallumé.
- 17/12/2026 — Tâche 4 en ligne (#829). Bouton « retour » du téléphone non
  branché : l'application n'utilise l'historique du navigateur nulle part ;
  l'ajouter au seul Phasage créerait des retours sans effet après avoir
  quitté la page. Le comportement reste celui d'avant. La bulle « Mes
  tâches » qui cache le bas des cartes est traitée à la tâche 5.
- 17/12/2026 — Tâche 5 en ligne (#832). Laissées volontairement hors tâche :
  le détail d'un indicateur (fenêtre partagée avec 5 autres pages, déjà en
  feuille du bas) et « Préparer le chantier » (hors périmètre). Projet
  terminé.
- 17/12/2026 — François, sur « non saisi » contre « 0 % » : « non, laisse
  0 % ». Décision close : un avancement jamais saisi reste affiché 0 %.

## Comptes rendus

### Tâche 1 — En-tête compact et menu « ⋯ » (en ligne, #815, 17/12/2026)

- Sur téléphone, l'en-tête passe d'environ 350 px à une ligne de 57 px :
  retour, nom du chantier (touché = choix du chantier), pastille de
  sauvegarde (erreurs toujours visibles, en rouge), bouton « ⋯ ».
- Le menu « ⋯ » (feuille du bas) contient : les 5 vues, PDF, Préparer le
  chantier, Hors devis · N, Réglages direction, Importer un devis, Fiche
  chantier, Retour à l'opération — mêmes actions et mêmes conditions
  qu'avant.
- Ordinateur : bandeau identique (captures avant / après égales au pixel près,
  hors l'indicateur « En ligne »).
- Contrôles : 18/18 verts ; nouveau filet `verif-phasage-mobile-entete`.
- Captures : `docs/projets/captures/phasage-mobile-t1/` — exemple issu des
  tests, données fictives (base simulée, chantiers « FICTIF Chantier 1 à 6 »).
- Aucun chiffre financier touché : pas de tableau avant / après nécessaire.
- Déploiement Production terminé ; l'application s'ouvre ; le nouveau menu est
  présent dans la version en ligne.


### Tâche 2 — Carte de tâche lisible (en ligne, #821, 17/12/2026)

- Sur téléphone, la carte tient dans l'écran : la colonne Tâches mesurait
  693 px dans un écran de 390 px (ligne d'en-tête qui ne passait pas à la
  ligne) ; elle mesure maintenant 390 px.
- Heures écrites en clair (« 3,8 h faites / 2,9 h prévues »), mêmes calculs
  et même rouge qu'avant ; « — h prévues » en gris quand rien n'est prévu ;
  « hors devis » pour une tâche hors devis.
- Avancement en grand à droite, ouvriers en pastilles de 28 px qui ne se
  chevauchent plus (« +N » au-delà de 3), boutons compte rendu et modifier
  de 44 px, aucun texte sous 13 px.
- Ordinateur inchangé (captures identiques hors indicateur « En ligne »).
- Contrôles : 18/18 verts ; nouveau filet `verif-phasage-mobile-carte`.
- Captures : `docs/projets/captures/phasage-mobile-t2/` — exemple issu des
  tests, données fictives.
- Aucun chiffre financier touché.
- Déploiement Production terminé ; l'application s'ouvre ; la nouvelle carte
  est présente dans la version en ligne.

### Tâche 3 — Mise à jour rapide au doigt (en ligne, #827, 17/12/2026)

- Sur téléphone, toucher une tâche ouvre une feuille du bas : boutons
  0 / 25 / 50 / 75 / 100 % et case « Autre », date « réalisé le », heures
  réelles (non modifiables s'il y a des pointages, écrit en clair), ouvriers
  à cocher, « Comptes rendus (N) », « Modifier tout », « Fermer ».
- Enregistrement par les mêmes fonctions que le panneau au survol de
  l'ordinateur : une seule sauvegarde du phasage, identique.
- Le panneau au survol n'apparaît plus dans les cartes sur téléphone ;
  ordinateur inchangé (captures identiques à l'ouverture, au survol, au clic).
- Contrôles : 18/18 verts ; nouveau filet `verif-phasage-mobile-saisie`.
- Captures : `docs/projets/captures/phasage-mobile-t3/` — exemple issu des
  tests, données fictives (appui sur 50 % → carte à 50 %, y compris après
  rechargement, sur la base simulée).
- Aucun chiffre financier touché.
- Déploiement Production terminé ; l'application s'ouvre ; la feuille est
  présente dans la version en ligne.

### Tâche 4 — Se repérer et retrouver une tâche (en ligne, #829, 17/12/2026)

- Barre de chemin collante sur téléphone (« Lots › Plomberie › Alimentation
  PER »), chaque niveau touchable, flèche retour de 44 px ; elle remplace
  les petits boutons « ‹ Lots » / « ‹ Ouvrages ».
- Recherche d'une tâche par son nom (accents et majuscules ignorés), avec
  « lot › ouvrage » pour chaque résultat et « Aucune tâche trouvée » quand
  rien ne correspond ; toucher un résultat ouvre l'ouvrage et la mise à jour
  rapide de la tâche. Recherche sur les données déjà affichées, sans calcul.
- « % : 100 » devient « Répartition : 100 % » (ou « 95 % ≠ 100 % » en
  rouge) ; bouton « Pièces : toutes » qui regroupe le filtre par pièce,
  « Grouper », « Pièces · N » et « Choisir plusieurs ».
- Sans chantier choisi : « Touchez « Choisir un chantier » en haut pour
  commencer. »
- Ordinateur inchangé. Contrôles : 18/18 verts ; nouveau filet
  `verif-phasage-mobile-navigation`.
- Captures : `docs/projets/captures/phasage-mobile-t4/` — exemple issu des
  tests, données fictives.
- Aucun chiffre financier touché. Déploiement Production terminé ;
  l'application s'ouvre ; la recherche est présente dans la version en ligne.

### Tâche 5 — Fenêtres en plein écran et bulle (en ligne, #832, 17/12/2026)

- 14 fenêtres du Phasage passent en plein écran sur téléphone : titre et
  croix toujours en haut, boutons collés en bas, au-dessus du clavier
  (édition de tâche, d'ouvrage, suivi direction, répartition %, comptes
  rendus, matériaux et commandes, commandes du chantier, heures par mois,
  marge par lot, import de devis, conflit de sauvegarde, rangs, groupes
  types, affectation d'équipe, hors devis, pièces et duplication).
- Un espace en bas des listes : la dernière carte n'est plus cachée par la
  bulle « Mes tâches ».
- Ordinateur inchangé. Contrôles : 18/18 verts ; nouveau filet
  `verif-phasage-mobile-fenetres`.
- Captures : `docs/projets/captures/phasage-mobile-t5/` — exemple issu des
  tests, données fictives. Clavier simulé (écran réduit), pas un vrai
  téléphone.
- Aucun chiffre financier touché. Déploiement Production terminé ;
  l'application s'ouvre ; les nouvelles fenêtres sont dans la version en
  ligne.

## Synthèse finale (17/12/2026)

**Ce qui a changé pour les conducteurs** (sur téléphone uniquement ; rien ne
change sur ordinateur) :
- l'en-tête tient sur une ligne ; les actions rares sont dans le menu « ⋯ » ;
- les cartes de tâche tiennent dans l'écran, les heures sont écrites en
  clair (« 3,8 h faites / 2,9 h prévues »), les ouvriers sont lisibles ;
- toucher une tâche ouvre une mise à jour rapide : 0 / 25 / 50 / 75 / 100 %,
  date, ouvriers, comptes rendus ;
- un chemin « Lots › Lot › Ouvrage » toujours visible, une recherche de
  tâche par son nom, le filtre par pièce au doigt ;
- les fenêtres de modification s'ouvrent en plein écran, bouton de
  validation toujours visible, même clavier ouvert.

**Ouvriers et direction** : pas de changement (l'écran ouvrier « Mes
phases » est hors périmètre ; aucun chiffre ne bouge).

**Chiffres avant / après** : aucun calcul touché, aucune migration. Mesure
d'écran (exemple issu des tests, données fictives, 390 px) : en-tête
~350 px → 57 px ; liste des tâches 693 px de large → 390 px (plus de
débordement).

**Points en suspens** :
- un avancement jamais saisi s'affiche « 0 % » : décision de François du
  17/12/2026, on garde 0 % (point clos) ;
- le bouton retour du téléphone garde son fonctionnement habituel
  (l'application n'utilise l'historique nulle part) ;
- le comportement « clavier ouvert » est vérifié par simulation, pas sur un
  vrai téléphone ;
- non retouchés : détail d'un indicateur (partagé avec 5 pages) et
  « Préparer le chantier ».

**Entrées ajoutées dans `src/Renovation/journalMaj.js`** :
- « Phasage sur téléphone : un en-tête sur une seule ligne et un menu « ⋯ » » ;
- « Phasage sur téléphone : des cartes de tâche lisibles, qui tiennent dans
  l'écran » ;
- « Phasage sur téléphone : mettre à jour une tâche au doigt, en quelques
  secondes » ;
- « Phasage sur téléphone : se repérer d'un coup d'œil et retrouver une
  tâche par son nom » ;
- « Phasage sur téléphone : fenêtres en plein écran, bouton « OK » toujours
  visible même clavier ouvert ».
