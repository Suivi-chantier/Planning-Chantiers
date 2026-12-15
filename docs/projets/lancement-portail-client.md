# Projet : lancement du portail client Invest

Proposition rédigée par Claude le 15/12/2026, à la demande de Matthieu
(« Nous devons finaliser le portail client. Il faut que tout soit à jour et que
le portail client soit intéressant et ergonomique. Nous ne devons pas louper le
lancement du portail client à nos clients »). Les sections de François
ci-dessous ont été validées par Matthieu le 15/12/2026 : elles font foi.

Projet précédent, terminé : `docs/projets/portail-client-invest.md`.

---

<!-- Sections de François : Claude ne les modifie jamais (une fois validées). -->

## Objectif métier

Ouvrir le portail client à nos clients Invest sans faux départ. Le jour où un
client reçoit son invitation, il doit trouver un espace :

- **à jour** : l'étape de son accompagnement, la prochaine action et son
  échéance sont justes ; ses critères de recherche sont remplis ; les biens que
  nous avons étudiés pour lui sont triés (montrés ou écartés avec la raison) ;
  les pièces qu'on attend de lui sont listées ;
- **intéressant** : il a envie d'y revenir (avancement visible, travail fait
  pour lui, actualités, messages avec son conseiller) ;
- **ergonomique** : sur téléphone, il comprend en quelques secondes où il en
  est et ce qu'on attend de lui, sans appeler ;
- **bien accueilli** : une invitation claire, une première connexion simple,
  un conseiller qui l'a prévenu.

Le lancement se fait par vagues : d'abord quelques clients pilotes choisis par
Matthieu, puis les autres, avec un suivi de qui s'est connecté.

## Règles et invariants

- Aucun e-mail réel à un client sans accord explicite de Matthieu, vague par
  vague (le premier e-mail réel reste un arrêt obligatoire).
- Un client n'est invité que si sa fiche est « prête » selon la liste de
  contrôle de l'étape 1.
- Une impossibilité reste visible : une donnée manquante ne s'affiche jamais
  comme un résultat (pas de « aucun bien » si le tri n'a pas été fait).
- Les règles du skill `portail-client` et du projet précédent restent vraies :
  rien d'interne n'est montré au client (honoraires, remarques, urgence,
  préconisations fiscales, noms des valideurs…).
- Le récapitulatif hebdomadaire et la relance quotidienne restent coupés tant
  que Matthieu ne les ouvre pas.

## Hors périmètre

- Profero Rénovation et ses clients.
- Le site www.groupe-profero.com (sauf lien éventuel vers l'espace client).
- Les règles de facturation et les honoraires.
- La remise à jour des fiches elles-mêmes : c'est le travail des conseillers ;
  le projet leur donne la liste de ce qui manque et les outils pour le faire
  vite, il ne remplit pas les fiches à leur place.

## Description des étapes

1. **Prêt pour le portail** — pour chaque client Invest, une liste de contrôle
   visible au bureau (e-mail, étape en cours, prochaine action et échéance non
   dépassée, critères, biens triés, pièces demandées, conseiller avec carte
   complète) et un tableau « Préparation du lancement » qui dit, client par
   client, ce qui manque et qui doit le faire.
2. **Audit d'ergonomie** — parcours complet du portail sur téléphone et
   ordinateur avec les vraies données d'un client pilote (aperçu « Voir comme
   le client »), captures commentées, liste d'améliorations classées par
   importance. Démonstration à Matthieu, qui choisit ce qui est fait.
3. **Améliorations** — celles retenues à l'étape 2 (par exemple : première
   connexion guidée, frise d'avancement, états vides plus parlants, raccourci
   « Ajouter à l'écran d'accueil », notifications de nouveauté).
4. **Invitation et première connexion** — e-mail d'invitation final au modèle
   bleu nuit et or, page de création du mot de passe, mot d'accueil du
   conseiller ; essai complet sur les comptes internes. Démonstration à
   Matthieu.
5. **Vague pilote** — 2 à 5 clients choisis par Matthieu, fiches prêtes,
   invitations envoyées après son accord ; suivi des connexions et des retours
   pendant une à deux semaines ; corrections.
6. **Lancement général et suivi** — invitations par vagues, tableau d'adoption
   (invité, connecté, actif, messages), puis décision sur le récapitulatif
   hebdomadaire.

## Validation automatique

Règle par défaut de `CLAUDE.md`. Arrêts supplémentaires proposés :
- démonstration à Matthieu à la fin des étapes 2 et 4 ;
- tout envoi réel d'invitation, vague par vague ;
- toute ouverture du récapitulatif hebdomadaire ou de la relance quotidienne.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Premier découpage, à revoir après la validation de Matthieu.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 0 | Validation de ce fichier par Matthieu | en ligne (validé le 15/12/2026) | arrêt | « Oui, je valide le plan, lance le projet » | #681 |
| 1 | Liste de contrôle « Prêt pour le portail » (module pur) et pastille sur la fiche client | à faire | auto | contrôles verts ; chiffres du tableau égaux à une requête sur la base | |
| 2 | Tableau « Préparation du lancement » : clients × points manquants, responsable, lien vers la fiche | à faire | auto (droits si nouvelle page : visible admin, autres rôles à confirmer) | tableau recopié dans le compte rendu (vraies données) | |
| 3 | Audit d'ergonomie sur le client pilote : captures téléphone / ordinateur commentées, liste classée | à faire | auto (lecture seule) | document d'audit + captures | |
| — | **Démonstration étape 2** | à faire | arrêt | choix de Matthieu noté | |
| 4… | Améliorations retenues (une tâche par amélioration) | à faire | selon la tâche | | |
| 5 | Invitation finale + page de première connexion + mot d'accueil du conseiller | à faire | auto, envoi réel = arrêt | e-mail d'essai reçu sur l'adresse Profero de Matthieu seulement | |
| — | **Démonstration étape 4** | à faire | arrêt | | |
| 6 | Suivi d'adoption : invité / connecté / actif / messages, par client | à faire | auto | | |
| 7 | Vague pilote (2 à 5 clients choisis par Matthieu) | à faire | arrêt (envoi réel) | connexions des pilotes constatées | |
| 8 | Lancement général par vagues | à faire | arrêt par vague | tableau d'adoption | |

## Journal des décisions

- **15/12/2026** — Projet proposé par Claude (demande trop grosse pour une
  session : transformée en fichier projet, règle « Hors mode projet » de
  `CLAUDE.md`).
- **15/12/2026** — Matthieu : « Oui, je valide le plan, lance le projet ».
  Le projet est mené dans une conversation Claude séparée, à sa demande
  (« Peux tu lancer le plan dans une autre page claude ? »). Prochaine tâche : 1.

## Comptes rendus

### État des lieux du 15/12/2026 (requêtes sur la base, lecture seule)

| Point | Constat |
|-------|---------|
| Clients Invest | 28 : 19 actifs, 2 prospects, 1 en pause, 2 inactifs, 4 terminés |
| E-mail renseigné | 24 sur 28 (téléphone : 23) |
| Dossiers | 21 clients avec un dossier ouvert ou actif (16 actifs, 4 ouverts, 1 suspendu, 5 clos) ; tous ont un conseiller |
| Accès au portail | 2 comptes actifs, tous deux internes ; aucun vrai client invité ; 1 seul dossier marqué visible dans le portail |
| Étapes en cours | 28 ; 15 ont une échéance dépassée ; 12 n'ont pas de prochaine action écrite |
| Biens montrés au client | aucun client : les 14 biens proposés ne sont ni « montrés » ni « écartés avec motif » (le client verrait une rubrique vide) |
| Critères de recherche | budget rempli pour 26 clients ; zones, apport, stratégie très peu remplis (cf. tâche 7 du projet précédent) |
| Cartes conseiller | les 2 conseillers qui ont des dossiers actifs ont une carte complète (photo, téléphone, WhatsApp, lien de rendez-vous) |
| Messages | aucun échangé |

Lecture : le portail fonctionne, mais lancé aujourd'hui, la plupart des clients
verraient une étape en retard, sans prochaine action, et une rubrique « biens
étudiés » vide. L'étape 1 (préparation des fiches) est la condition du
lancement.
