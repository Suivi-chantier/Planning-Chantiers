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
| 1 | Ouvrage dense : lignes fines, à faire / finies, filtres | en cours | automatique | Capture 390 px d'un ouvrage de 40 tâches : ≥ 12 tâches visibles ; compteurs = mêmes règles que la carte actuelle ; ordinateur identique | — |
| 2 | Chantier sur un écran : lots + ouvrages, recherche élargie, filtres | à faire | automatique | Capture 390 px : tous les lots d'un chantier fictif visibles avec leurs ouvrages ; recherche par pièce et ouvrier | — |
| 3 | Sélection multiple et actions groupées | à faire | automatique | Base simulée : 3 tâches passées à « Fini » en une action, une seule sauvegarde, relues après rechargement | — |

## Journal des décisions

- 17/12/2026 — Après le projet `phasage-mobile.md`, François juge l'écran
  encore « adapté de l'ordinateur ». Maquette de 3 écrans proposée, validée
  (« oui lance le projet… on modifiera »). Découpage en 3 tâches, une par
  écran.

## Comptes rendus

_(aucun pour l'instant)_
