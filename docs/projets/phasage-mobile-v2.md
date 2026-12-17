# Projet : Phasage sur téléphone, interface repensée (v2)

> Sections « de François » rédigées par Claude d'après sa demande du
> 17/12/2026 (« on essaie juste d'adapter l'interface ordi sur smartphone…
> je devrais voir à peu près l'ensemble sur mon écran ») et la maquette
> « Phasage mobile — nouvelle interface (maquette) » (3 écrans, données
> fictives), validées par François le 17/12/2026 : « oui lance le projet, on
> teste et on verra bien, si il le faut on modifiera ».

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Sur téléphone, le conducteur voit d'un coup d'œil l'ensemble d'un ouvrage,
même de 40 tâches, et l'ensemble d'un chantier, au lieu de faire défiler de
grosses cartes trois par trois. Il met à jour plusieurs tâches à la fois.
C'est une interface pensée pour le téléphone, pas l'écran ordinateur rétréci.

## Règles et invariants

- Aucun calcul ne change : avancement, heures faites / prévues, dépassement
  (même règle de couleur qu'aujourd'hui), marges. Aucun chiffre ne bouge.
- L'écran ordinateur reste identique.
- Ce que le projet précédent (`phasage-mobile.md`) a apporté et qui sert
  toujours reste : en-tête compact et menu « ⋯ », feuille « mise à jour
  rapide », fenêtres en plein écran.
- Un avancement jamais saisi reste affiché « 0 % » (décision du 17/12/2026).
- Une impossibilité reste visible.

## Hors périmètre

- L'écran ouvrier « Mes phases », « Préparer le chantier », les vues Gantt /
  Rang / Chronologique / Prévisionnel.
- Toute modification de base de données.

## Description des étapes

1. **Un ouvrage dense** (écran 1 de la maquette) : une tâche = une ligne
   fine (cercle d'avancement, nom, heures, %). Les tâches restant à faire en
   haut ; les tâches finies en dessous, en lignes plus fines, repliables ;
   heures dépassées en rouge. Filtres « À faire · N », « Dépassées · N »,
   « Finies · N ». Environ 12 tâches visibles sur un écran. Toucher une
   ligne ouvre la mise à jour rapide existante.
2. **Tout le chantier sur un écran** (écran 2) : tous les lots avec leurs
   ouvrages (barre d'avancement, « 36/40 tâches », alerte « N dépassées »),
   lots terminés repliés ; une recherche unique (tâche, pièce, ouvrier) ;
   filtres « Reste à faire », « Cette semaine », « Par pièce ». Toucher un
   ouvrage ouvre l'écran 1.
3. **Plusieurs tâches d'un coup** (écran 3) : appui long pour choisir
   plusieurs tâches, « Tout choisir », puis 25 / 50 / 75 % ou « Fini »,
   affecter un ouvrier, planifier une date.

## Validation automatique

Laisser vide = règle par défaut de `CLAUDE.md`.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Ouvrage dense : lignes fines, à faire / finies, filtres | en ligne | automatique | Capture 390 px d'un ouvrage de 40 tâches : ≥ 12 tâches visibles ; compteurs = mêmes règles que la carte actuelle ; ordinateur identique | #851 |
| 2 | Chantier sur un écran : lots + ouvrages, recherche élargie, filtres | en ligne | automatique | Capture 390 px : tous les lots d'un chantier fictif visibles avec leurs ouvrages ; recherche par pièce et ouvrier | #856 |
| 3 | Sélection multiple et actions groupées | en ligne | automatique | Base simulée : 3 tâches passées à « Fini » en une action, une seule sauvegarde, relues après rechargement | #864 |

## Journal des décisions

- 17/12/2026 — Après le projet `phasage-mobile.md`, François juge l'écran
  encore « adapté de l'ordinateur ». Maquette de 3 écrans proposée, validée
  (« oui lance le projet… on modifiera »). Découpage en 3 tâches, une par
  écran.
- 17/12/2026 — François : « lance toutes les tâches qui peuvent être lancées
  en simultané ». Écart assumé à la règle « une tâche à la fois » : tâches 1
  et 2 menées en parallèle (copies de travail séparées) ; la tâche 3 attend
  la 1, car elle coche les tâches dans les lignes fines de la tâche 1.
- 17/12/2026 — Coupure (limite d'usage) pendant les tâches 1 et 2 ; reprise
  sans perte.
- 17/12/2026 — Tâche 1 en ligne (#851). 8 tâches visibles à l'ouverture d'un
  ouvrage (2 avant), 12 après un court défilement qui efface l'en-tête et le
  bandeau d'avancement. 12 dès l'ouverture demanderait de retirer le bandeau
  d'avancement au niveau Tâches : question gardée pour François. Tâche 3
  lancée.
- 17/12/2026 — Tâche 2 en ligne (#856).
- 17/12/2026 — François : « oui active reste à faire et retire la barre
  d'avancement ». Ajoutés à la tâche 3 (même écran, évite deux modifications
  parallèles du même fichier).
- 17/12/2026 — Tâche 3 en ligne (#864). « Planifier une date » écrit la date
  prévue de chaque tâche (comme la vue Chronologique) mais n'envoie pas dans
  le planning de la semaine : l'envoi groupé demanderait une logique
  nouvelle, non inventée. Projet terminé.

## Comptes rendus

### Tâche 1 — Un ouvrage dense (en ligne, #851, 17/12/2026)

- Sur téléphone, une tâche = une ligne : cercle d'avancement, nom, « 2,1 / 3 h »,
  initiales des ouvriers, date, pièce, % à droite.
- Tâches à faire en haut ; « ✓ Finies · N — masquer / afficher » puis les
  finies en lignes fines ; heures dépassées en rouge (même règle qu'avant).
- Pastilles « À faire · N », « Dépassées · N », « Finies · N ».
- La page entière défile ; l'en-tête et le bandeau d'avancement s'effacent,
  le chemin et les pastilles restent collés en haut.
- Toucher une ligne ouvre la mise à jour rapide (comptes rendus et
  « Modifier tout » y sont).
- Tâches visibles, ouvrage fictif de 40 tâches à 390 × 844 (exemple issu des
  tests, données fictives) : 2 → 8 à l'ouverture, 12 après défilement.
- Ordinateur inchangé ; contrôles 18/18 verts ; nouveau filet
  `verif-phasage-mobile-ouvrage-dense` ; 3 filets adaptés à la ligne.
- Captures : `docs/projets/captures/phasage-mobile-v2-t1/`.
- Aucun chiffre financier touché. Déploiement Production terminé ;
  l'application s'ouvre ; la liste dense est dans la version en ligne.

### Tâche 2 — Tout le chantier sur un écran (en ligne, #856, 17/12/2026)

- Sur téléphone, le Phasage s'ouvre sur une seule liste : tous les lots et
  leurs ouvrages en lignes fines (barre, « f/t tâches », alerte rouge
  « N dépassées ») ; lots terminés repliés ; plus de niveau « Ouvrages d'un
  lot ».
- Recherche unique : tâche, pièce, ouvrier (nom ou initiales).
- Filtres « Reste à faire », « Cette semaine » (dit clairement s'il n'y a
  rien), « Par pièce » (« Sans pièce » visible).
- Actions de l'ancien écran dans les « ⋯ » de chaque lot et ouvrage.
- Chantiers sous-traités : écran d'avant conservé. Ordinateur inchangé.
- Contrôles 18/18 verts ; nouveau filet `verif-phasage-mobile-chantier-ecran`.
- Captures : `docs/projets/captures/phasage-mobile-v2-t2/` — exemple issu des
  tests, données fictives.
- Aucun chiffre financier touché. Déploiement terminé, nouvel écran présent
  dans la version en ligne.

### Tâche 3 — Plusieurs tâches d'un coup (en ligne, #864, 17/12/2026)

- Appui long sur une tâche (ou « Choisir plusieurs ») : bandeau « N tâches
  choisies », « Tout choisir », barre d'actions : 25 / 50 / 75 % / Fini,
  Affecter un ouvrier (ajoute, ne retire jamais), Planifier une date (date
  prévue), Rattacher à une pièce.
- Mêmes fonctions d'écriture que la feuille et l'ordinateur ; regroupées en
  une seule sauvegarde (mesuré sur la base simulée : « Fini » sur 3 tâches =
  1 sauvegarde, relue après rechargement — exemple issu des tests, données
  fictives).
- Ajouts de François : « Reste à faire » activé à l'ouverture du chantier ;
  bandeau d'avancement retiré de la liste des tâches d'un ouvrage,
  avancement de l'ouvrage affiché dans le chemin (« 93 % »).
- Tâches visibles à l'ouverture d'un ouvrage de 40 tâches : 9 (12 après un
  court défilement).
- Ordinateur inchangé ; contrôles 18/18 verts ; nouveau filet
  `verif-phasage-mobile-selection`.
- Captures : `docs/projets/captures/phasage-mobile-v2-t3/`.
- Aucun chiffre financier touché. Déploiement terminé, sélection présente
  dans la version en ligne.

## Synthèse finale (17/12/2026)

**Ce qui a changé pour les conducteurs** (téléphone uniquement ; ordinateur
inchangé) :
- le Phasage s'ouvre sur tout le chantier en un écran, ouvrages finis cachés
  d'office, recherche par tâche, pièce ou ouvrier ;
- un ouvrage s'affiche une tâche par ligne : à faire en haut, finies
  repliables, dépassements en rouge, filtres « À faire / Dépassées /
  Finies » ;
- plusieurs tâches se mettent à jour d'un coup (avancement, ouvrier, date,
  pièce).

**Ouvriers et direction** : pas de changement.

**Chiffres** : aucun calcul touché, aucune migration. Tâches visibles à
l'ouverture d'un ouvrage de 40 tâches (exemple issu des tests, données
fictives) : 2 avant le projet, 9 maintenant, 12 après un court défilement.

**Points en suspens** :
- « Planifier une date » n'envoie pas dans le planning de la semaine ;
- 12 tâches dès l'ouverture demanderait de réduire encore l'en-tête ;
- l'appui long n'a été essayé qu'en simulation, pas sur un vrai téléphone.

**Entrées ajoutées dans `src/Renovation/journalMaj.js`** :
- « Phasage sur téléphone : tout un ouvrage d'un coup d'œil, une tâche par
  ligne » ;
- « Phasage sur téléphone : tout le chantier sur un écran, et une recherche
  par tâche, pièce ou ouvrier » ;
- « Phasage sur téléphone : mettre à jour plusieurs tâches d'un coup ».
