# Projet : Avenants rattachés à leur chantier initial (en branche)

Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

> Sections de François rédigées le 12/12/2026 à partir de la conversation avec
> Claude (cas déclencheur : opération Kathleen BILLAUD, où l'avenant « Faux
> plafond entrée » apparaît comme un 2ᵉ logement à côté de KATHLEEN T2).
> Proposition validée par François le 12/12/2026 (« Oui, oui et oui, oui » :
> réponses A, B, C et D ci-dessous).

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Distinguer un devis classique (un chantier) d'un avenant. Un avenant crée
toujours un chantier, comme aujourd'hui (avec son phasage, son planning, sa
facturation), mais ce chantier est relié à un chantier initial, en forme de
branche : on voit d'un coup d'œil que « Faux plafond entrée » est un avenant de
KATHLEEN T2, et non un nouveau logement.

## Règles et invariants

- Respecter `CLAUDE.md` : modules de calcul purs `.mjs` avec leur façade `.js`,
  entrée dans `src/Renovation/journalMaj.js`, scripts `verif-*` branchés dans un
  workflow.
- **A (oui)** : un avenant ne compte plus comme un logement de l'opération
  (compteurs « N logements », « x/N logements chiffrés », étapes du cycle de
  vie).
- **B (oui)** : dans ProGBat, le devis d'un avenant part comme avenant du devis
  initial (même affaire ProGBat), et non comme un nouveau devis séparé.
- **C (oui)** : les avenants déjà créés comme chantiers séparés sont rattachés à
  leur chantier initial (au minimum « Kathleen BILLAUD — Faux plafond entrée »
  sous KATHLEEN T2). La liste est présentée à François avant application.
- Un avenant reste un chantier à part entière : phasage, planning, relevés,
  facturation, QCD inchangés dans leur fonctionnement.
- Un avenant appartient à la même opération que son chantier initial et en
  reprend le client, le chargé d'affaires et l'adresse.
- Un avenant ne peut pas avoir lui-même d'avenant (une seule profondeur de
  branche) : un nouvel avenant se rattache toujours au chantier initial.
- **Chiffres inchangés** : les totaux d'une opération (vendu, production,
  marge, facturé) restent identiques au centime près, puisqu'ils additionnent
  déjà tous les chantiers. Les chiffres « avenants compris » d'un chantier
  initial sont une somme des chiffres déjà calculés, sans recalcul parallèle.
- Une impossibilité reste visible : un avenant dont le chantier initial est
  archivé ou introuvable le dit, il n'est pas affiché comme un devis classique.

## Hors périmètre

- La fusion d'un avenant dans le phasage du chantier initial (l'avenant garde
  son propre phasage).
- La logique « hors devis à arbitrer → avenant » des tâches (déjà existante,
  inchangée).
- La modification des tableaux de situations d'avancement, qui gèrent déjà
  devis principal et avenants ProGBat.

## Description des étapes

1. La base sait qu'un chantier est un avenant de tel chantier initial.
2. À la création (« Nouveau chiffrage », « Ajouter un chantier »), on choisit
   « Devis classique » ou « Avenant à un chantier existant » ; l'avenant reprend
   les informations du chantier initial et reçoit un nom automatique
   (« KATHLEEN T2 — Avenant 1 — Faux plafond entrée »).
3. Sur la page Opération et la liste des opérations, les avenants s'affichent
   sous leur chantier initial, décalés et reliés par un trait ; les compteurs de
   logements ne les comptent plus.
4. La fiche d'un chantier initial liste ses avenants ; la fiche d'un avenant
   renvoie au chantier initial.
5. Le chantier initial affiche aussi ses chiffres « avenants compris ».
6. Le devis d'un avenant part dans ProGBat comme avenant du devis initial.
7. Les avenants existants sont rattachés à leur chantier initial.

## Validation automatique

(Vide : règle par défaut de `CLAUDE.md`.)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Base : colonne `chantier_parent_id` sur `chantiers` (lien vers le chantier initial, vide = devis classique ; garde-fous : pas soi-même, pas d'avenant d'avenant) ; lecture / écriture dans `chantiersDonnees.js` ; module pur `avenants.mjs` (est un avenant, avenants d'un chantier, numéro d'avenant, nom automatique, logements hors avenants, parent introuvable) + `verif-avenants.mjs` branché | en ligne (12/12/2026 : migration 20261212094551 appliquée, 88 chantiers lus « devis classique », 53 contrôles verts, fusion, déploiement réussi, application ouverte) | Migration additive (auto) ; aucun écran | Colonne présente, tous les chantiers existants lus « devis classique » ; contrôles verts | #614 |
| 2 | Création : choix « Devis classique / Avenant à un chantier existant » dans « Nouveau chiffrage » et « Ajouter un chantier » ; héritage opération, client, chargé d'affaires, adresse ; nom automatique ; possibilité de rattacher / détacher un chantier existant depuis sa fiche ; entrée `journalMaj.js` | en ligne (12/12/2026 : aucune migration, 102 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto | Un avenant créé sur une opération d'essai porte bien son chantier initial | #616 |
| 3 | Page Opération (tableau de bord, cycle de vie, QCD, Financier, Facturation) et liste des opérations : avenants en branche sous leur chantier initial ; compteurs de logements hors avenants ; entrée `journalMaj.js` | en ligne (12/12/2026 : aucune migration, 97 contrôles verts, fusion, déploiement réussi, application ouverte) | Auto ; totaux d'opération identiques | Totaux d'opération inchangés sur les vrais chantiers ; compteurs corrects | #618 |
| 4 | Fiche chantier : lien « Avenant de … » sur un avenant, liste « Avenants » sur le chantier initial ; entrée `journalMaj.js` | en ligne (12/12/2026 : aucune migration, 98 contrôles verts après 1 correction du test, fusion, déploiement réussi, application ouverte) | Auto | Liens visibles dans les deux sens | #620 |
| 5 | Chiffres « avenants compris » sur le chantier initial (vendu, facturé, marge, avancement), somme des chiffres existants ; entrée `journalMaj.js` | en ligne (12/12/2026 : aucune migration, 98 contrôles verts après 1 correction du test, fusion, déploiement réussi, application ouverte) | Chiffres financiers : tableau avant / après (aucun chiffre existant ne doit bouger) | Tableau avant / après sur les vrais chantiers | #620 |
| 6 | ProGBat : le devis d'un avenant est envoyé comme avenant de l'affaire ProGBat du chantier initial ; entrée `journalMaj.js` | en ligne (12/12/2026 : fusionnée, 95 contrôles verts, application déployée ; fonctions `progbat-quote` v9 → v10 et `progbat-operations` v4 → v5 redéployées, code en service identique au dépôt fichier par fichier) | Auto ; arrêt si cela demande de toucher aux droits | Envoi vérifié sans écrire dans ProGBat réel tant que non validé | #621 |
| 7 | Reprise : rattacher les avenants existants à leur chantier initial ; liste et simulation, puis **arrêt** | en ligne (12/12/2026 : accord de François, migration 20261212110751 appliquée après essai annulé, 2 chantiers rattachés, sauvegarde `sauvegarde_20261212_reprise_avenants_chantiers` (2 lignes), application ouverte) | **Arrêt** : reprise de données | Liste validée par François, sauvegarde datée | — |

## Journal des décisions

- 12/12/2026 — Projet créé. Réponses de François : A oui (avenant hors
  compteurs de logements), B oui (avenant ProGBat sur la même affaire), C oui
  (rattacher Faux plafond entrée à KATHLEEN T2), D oui (mener le projet).
- 12/12/2026 — Candidats repérés dans la base pour la tâche 7 (à confirmer par
  François au moment de la reprise) : « Kathleen BILLAUD — Faux plafond entrée »
  → KATHLEEN T2 (confirmé) ; « PROD'HOMME LES PONTS DE CE (DEVIS
  COMPLÉMENTAIRE) » → PROD'HOMME LES PONTS DE CE ; « MONTILLERS (DEVIS
  COMPLÉMENTAIRE) » → chantier initial à préciser (4 appartements) ; « Sablé
  Île – R+2 appartement 1 (lot 06) – reprise en T2 » → à préciser (variante ou
  avenant ?).

- 12/12/2026 — Le lancement d'un agent chargé de toute la tâche (base +
  fusion) a de nouveau été refusé par la sécurité de la session. Nouvelle
  organisation : l'agent écrit seulement le code ; la session principale
  applique la migration, ouvre la demande de fusion et fusionne, étape par
  étape. La branche n'est jamais réécrite (mise à jour par fusion de main).
- 12/12/2026 — Réponse de François à l'arrêt avant la tâche 1 : « Oui, je
  t'autorise, vas-y » (modifier la base et mettre en ligne seule pour ce
  projet). Reprise de la tâche 1.

- 12/12/2026 — Demande de François : « Si tu peux commencer plusieurs tâches
  en même temps, fais-le pour aller plus vite. » Le plan change : les tâches 4
  et 5 (fiche chantier) sont écrites ensemble par un agent, la tâche 6
  (ProGBat) par un autre, en parallèle, chacun dans une copie séparée ; la
  simulation de la tâche 7 (lecture seule) est préparée en même temps. Les
  mises en ligne restent une par une, chacune après contrôles verts.

- 12/12/2026 — Réponse de François : « Vas-y remets en service, et oui très
  bien, pour Montillers ne le rattache pas ». Donc : redéploiement des deux
  fonctions ProGBat depuis le dépôt (anciens changements compris), reprise des
  deux rattachements sûrs, MONTILLERS (DEVIS COMPLÉMENTAIRE) et Sablé Île
  « reprise en T2 » laissés en devis classiques.

## Comptes rendus

- 12/12/2026 — Arrêt avant la tâche 1 : le lancement de l'agent chargé de la
  tâche 1 (modification de la base, demande de fusion, fusion et mise en
  ligne) a été refusé par la configuration de sécurité de la session. Rien n'a
  été modifié dans la base ni dans l'application. Conformément à CLAUDE.md,
  pas de contournement. Question à François : « Autorises-tu cette session à
  modifier la base et mettre en ligne seule pour ce projet ? »
- 12/12/2026 — Tâche 1 en ligne (#614). La base sait maintenant qu'un chantier
  est l'avenant d'un chantier initial. Rien ne change encore à l'écran : les 88
  chantiers existants restent des devis classiques. Garde-fous : un chantier ne
  peut pas être l'avenant de lui-même, un avenant ne peut pas avoir d'avenant,
  et un avenant reste dans l'opération de son chantier initial. Points pour la
  suite : la copie de secours des chantiers ne connaît pas encore le lien (un
  avenant y paraîtrait devis classique) — à ajouter ; pour la reprise
  (tâche 7), un chantier doit être dans la même opération que son chantier
  initial avant d'y être rattaché.
- 12/12/2026 — Tâche 2 en ligne (#616). Dans « Nouveau chiffrage » et
  « Ajouter un chantier », on choisit « Devis classique » (par défaut) ou
  « Avenant à un chantier existant ». Pour un avenant, on choisit le chantier
  initial de l'opération et on écrit l'objet de l'avenant ; le nom se remplit
  seul (« KATHLEEN T2 — Avenant 1 — Faux plafond entrée ») et reste
  modifiable ; client, chargé d'affaires et adresse sont repris du chantier
  initial. Sur la fiche chantier (Tableau de bord, au-dessus du bloc
  Exécution), un bloc « Devis classique ou avenant » permet de rattacher ou
  détacher un chantier ; quand c'est impossible, la raison est affichée.
  Points pour la suite : le reste de l'application ne charge que les chantiers
  non archivés (un chantier initial archivé y paraîtrait « introuvable ») ; un
  avenant créé hors chiffrage n'a pas de chiffrage (tâche 6 : retrouver
  l'affaire ProGBat par le chantier initial).
- 12/12/2026 — Tâche 3 en ligne (#618). Sur la page d'une opération
  (Tableau de bord, Financier, Facturation, Photo) et dans la liste des
  opérations, chaque avenant s'affiche sous son chantier initial, décalé, relié
  par un trait, avec « Avenant 1 ». Les avenants ne comptent plus comme
  logements (« 2 logements + 1 avenant ») ; les étapes du cycle de vie des
  avenants sont comptées à part. Ils comptent toujours dans le voyant QCD.
  Totaux financiers inchangés : les fonctions qui calculent vendu, production,
  marges, facturé et QCD reçoivent toujours tous les chantiers ; seul l'ordre
  d'affichage et les compteurs changent. Comme aucun chantier n'est encore
  déclaré avenant en base, rien ne bouge à l'écran avant le premier
  rattachement (tâche 7). Deux conflits avec d'autres mises en ligne du jour
  (journal des mises à jour) ont été résolus en gardant les deux entrées.
- 12/12/2026 — Préparation de la tâche 7 (lecture seule) : « Kathleen BILLAUD
  — Faux plafond entrée » a été envoyé dans ProGBat comme devis principal
  d'une affaire séparée (#130, 648,80 € HT), alors que KATHLEEN T2 est dans
  l'affaire #107 — c'est exactement le cas que corrige la tâche 6 pour la
  suite. « PROD'HOMME (DEVIS COMPLÉMENTAIRE) » correspond au devis D-260305,
  déjà avenant dans ProGBat (affaire 119) → à rattacher à PROD'HOMME.
  « Sablé Île – R+2 appartement 1 – reprise en T2 » est un devis principal
  dans sa propre affaire (#170, « Rénovation appartement 1 R+2 en T2 ») :
  c'est une variante du devis de l'appartement 1, pas un avenant → proposé de
  ne pas le rattacher. « MONTILLERS (DEVIS COMPLÉMENTAIRE) » : chantier initial
  à demander à François (4 appartements possibles).
- 12/12/2026 — Tâche 7, arrêt obligatoire (reprise de données). Simulation
  dans une transaction annulée : les deux rattachements sûrs passent les
  garde-fous (Faux plafond entrée → KATHLEEN T2 ; PROD'HOMME devis
  complémentaire → PROD'HOMME). Après annulation, la base compte toujours 0
  avenant. Question posée à François : « Je rattache ces deux-là, je laisse
  Sablé Île "reprise en T2" (variante, pas un avenant), et MONTILLERS (DEVIS
  COMPLÉMENTAIRE) va sous quel appartement (1, 2, 3 ou 4) ? » Sauvegarde
  prévue avant application : table datée de l'état actuel des chantiers
  concernés (lien vide).
- 12/12/2026 — Tâches 4 et 5 en ligne (#620, une seule demande de fusion).
  Sur la fiche d'un avenant : pastille « Avenant 1 de KATHLEEN T2 » qui ouvre
  la fiche du chantier initial (orange et sans lien si celui-ci est archivé ou
  introuvable). Sur la fiche d'un chantier qui a des avenants : bloc
  « Avenants (N) » avec, pour chacun, numéro, nom, statut et lien, et les
  chiffres « avenants compris » (vendu HT, facturé et reste à facturer, marge
  prévue → probable, avancement pondéré par le vendu). Ce sont des sommes des
  chiffres déjà affichés sur chaque fiche ; un chiffre manquant rend le total
  « incomplet » en nommant le chantier ; un avenant à l'étude, perdu ou
  archivé est nommé « hors total ». Le bandeau du chantier initial reste celui
  du chantier seul : aucun chiffre existant ne change. Tableau avant / après :
  aucun chantier n'est encore déclaré avenant en base, donc aucun chiffre ne
  peut bouger avant la tâche 7. Un contrôle a été rouge une fois (un test
  vérifiait que le bandeau utilisait la nouvelle fonction, alors qu'il a été
  volontairement laissé tel quel) : test corrigé, tout vert ensuite.
- 12/12/2026 — Tâche 6 fusionnée (#621), application déployée et ouverte.
  ProGBat n'a pas de champ « avenant » : un avenant y est un devis de plus
  dans la même affaire et le même chantier ProGBat (vu sur les vrais devis,
  ex. KATHLEEN affaire 107). L'envoi d'un avenant reprendra donc l'affaire du
  chantier initial, avec un objet « Avenant — … » ; s'il manque l'affaire du
  chantier initial, l'envoi est bloqué avec la raison (jamais un devis
  séparé). **Pas encore actif** : la décision est prise par les deux fonctions
  serveur `progbat-quote` et `progbat-operations`, qui doivent être
  redéployées. Tant qu'elles ne le sont pas, l'envoi fonctionne comme avant
  (aucun bandeau « avenant » n'apparaît, rien de trompeur à l'écran), mais
  l'entrée du journal des mises à jour annonce déjà la fonctionnalité.
  Arrêt : `progbat-quote` en ligne est une ancienne version (v9, octobre) ; le
  dépôt contient des changements de plusieurs projets jamais redéployés
  (refonte Opérations lots 2 et 4, noté « à redéployer à l'occasion »).
  Redéployer pour les avenants mettrait aussi en service ces changements, sur
  la fonction qui écrit dans ProGBat. Par ailleurs, cette session ne peut
  déployer qu'en recopiant ~370 Ko de code à la main (risque d'erreur), alors
  que la commande `npx supabase functions deploy progbat-quote
  progbat-operations --project-ref yooksnzhlffqgpzkcjhl --use-api` le fait
  depuis un poste où Supabase est connecté. Question à François : « Je
  redéploie les deux fonctions ProGBat depuis le dépôt (avec les anciens
  changements en attente), ou tu préfères que Loris le fasse avec la
  commande ? »
- 12/12/2026 — Tâche 7 en ligne. Migration `20261212110751_reprise_avenants_existants`
  appliquée après un essai complet dans une transaction annulée. Lignes
  touchées : 2 (prévu : 2), seule la colonne « chantier initial » change.
  « Kathleen BILLAUD — Faux plafond entrée » est maintenant l'avenant 1 de
  KATHLEEN T2 ; « PROD'HOMME LES PONTS DE CE (DEVIS COMPLÉMENTAIRE) »
  l'avenant 1 de PROD'HOMME LES PONTS DE CE. Sauvegarde :
  `sauvegarde_20261212_reprise_avenants_chantiers` (2 lignes, réservée aux
  collaborateurs). Aucun montant, phasage ou statut modifié : les totaux des
  deux opérations ne peuvent pas bouger (ils additionnent toujours tous les
  chantiers) ; seuls changent l'affichage en branche et le compteur de
  logements (Kathleen : 1 logement + 1 avenant au lieu de 2 logements).
  Non rattachés, à la demande de François : MONTILLERS (DEVIS
  COMPLÉMENTAIRE) ; Sablé Île « reprise en T2 » (variante).
- 12/12/2026 — Tâche 6 active. Fonctions redéployées depuis le dépôt :
  `progbat-operations` v4 → v5, `progbat-quote` v9 → v10. Vérification : le
  code renvoyé par Supabase après déploiement est identique au dépôt, octet
  pour octet (8 + 7 fichiers). `progbat-quote` v10 met aussi en service les
  changements anciens jamais déployés (règles de saisie du lot 2 et envoi du
  lot 4 de la refonte Opérations), avec l'accord de François. Les fonctions
  n'ont pas été appelées pour essai (elles écrivent dans ProGBat) : le premier
  vrai envoi d'un devis sera le premier essai réel.

## Synthèse finale (12/12/2026)

**Ce qui a changé**

- *Chargés d'affaires / direction* : à la création d'un chantier (« Nouveau
  chiffrage » ou « Ajouter un chantier »), on choisit « Devis classique » ou
  « Avenant à un chantier existant ». L'avenant reprend client, chargé
  d'affaires et adresse du chantier initial et reçoit un nom automatique
  (« KATHLEEN T2 — Avenant 1 — Faux plafond entrée »). Un chantier existant
  se rattache ou se détache depuis sa fiche.
- Page Opération et liste des opérations : les avenants sont rangés sous leur
  chantier initial, en branche, et ne comptent plus comme logements.
- Fiche chantier : un avenant renvoie à son chantier initial ; le chantier
  initial liste ses avenants avec les chiffres « avenants compris ».
- ProGBat : le devis d'un avenant part dans l'affaire du chantier initial
  (objet « Avenant — … »), ou est bloqué avec la raison ; plus de devis
  séparé comme pour Faux plafond entrée (affaire #130).
- Conducteurs et ouvriers : rien ne change (un avenant reste un chantier, avec
  son phasage et son planning).

**Chiffres avant / après** : aucun montant n'a été réécrit. Les totaux des
opérations additionnent toujours tous les chantiers, avenants compris ; seuls
l'ordre d'affichage et le compteur de logements changent (Kathleen BILLAUD :
« 2 logements » → « 1 logement + 1 avenant » ; PROD'HOMME de même).

**Points en suspens**

- MONTILLERS (DEVIS COMPLÉMENTAIRE) laissé en devis classique (décision de
  François) ; il peut être rattaché plus tard depuis sa fiche.
- « Faux plafond entrée » a déjà sa propre affaire ProGBat (#130) : un nouvel
  envoi de devis pour lui sera bloqué (« affaire propre différente »), à
  trancher à la main si besoin.
- La copie de secours des chantiers (`planning_config`) ne connaît pas le
  lien avenant : si l'application bascule dessus, un avenant y paraît devis
  classique.
- Premier envoi réel d'un avenant à ProGBat à surveiller.

**Entrées ajoutées dans `src/Renovation/journalMaj.js`** : 4 (création d'un
avenant ; page Opération ; fiche chantier et chiffres avenants compris ;
ProGBat).
