# Projet : Phasage utilisable sur téléphone

> **Brouillon proposé par Claude le 17/12/2026 — à valider par François.**
> Les sections « de François » ci-dessous sont une proposition rédigée à partir
> de sa demande (« le phasage n'est pas encore assez utilisable sur mobile, il
> faut repenser l'interface pour mobile ») et de la capture d'écran du chantier
> FOURMOND 001. Tant que François ne les a pas validées, le projet ne démarre
> pas. Une fois validées, Claude ne les modifie plus.

---

<!-- Sections de François : Claude ne les modifie jamais (une fois validées). -->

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
| 1 | En-tête compact téléphone + menu « ⋯ » | en attente de François | automatique | Capture 390 px : 1re tâche visible sans défiler ; chaque bouton de l'ancien en-tête atteignable dans le menu ; capture ordinateur identique | — |
| 2 | Carte de tâche : largeur, heures libellées, ouvriers, avancement | en attente de François | automatique | Capture 390 px sans débordement horizontal ; script `verif-` qui contrôle l'absence de débordement | — |
| 3 | Feuille du bas « mise à jour rapide » d'une tâche | en attente de François | automatique | Au doigt (émulation téléphone) : avancement passé à 50 % puis relu identique après rechargement | — |
| 4 | Chemin collant, retour, recherche de tâche, filtre pièce | en attente de François | automatique | Captures de navigation lot › ouvrage › tâche et recherche | — |
| 5 | Fenêtres du Phasage en plein écran + bouton flottant | en attente de François | automatique | Capture clavier ouvert : « Enregistrer » visible | — |

## Journal des décisions

- 17/12/2026 — Demande de François (capture FOURMOND 001 sur téléphone). Trop
  grosse pour une session (fichier `PhasageV2.jsx` de ~7 800 lignes) :
  transformée en fichier projet selon `CLAUDE.md`. Brouillon soumis à
  validation.

## Comptes rendus

_(aucun pour l'instant)_
