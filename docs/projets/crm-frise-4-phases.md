# Projet : CRM Clients — frise en 4 phases

Demande de Matthieu du 17/12/2026 : « Il faut que tu retravailles le sujet CRM
client, nous devons préparer une logique de travail. La frise n'a d'intérêt que
si elle suit une logique. » Questions posées par Claude, réponses de Matthieu
le 17/12/2026, puis accord : « Oui, modifie l'étape 3 et crée le projet ».

> Les sections de François ci-dessous ont été rédigées par Claude à partir des
> réponses de Matthieu du 17/12/2026 (4 séries de questions).

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

La page CRM Clients doit répondre en 5 secondes à la question « où en est
chaque client ? », pour les conseillers Invest et pour la direction. La frise
suit une logique de travail claire : 4 phases, chacune avec des jalons et un
critère de sortie objectif. Un dossier change de phase quand le dernier jalon
de sa phase est coché, jamais « au jugé ».

| Phase | Jalons (mini-jauge sur la carte) | Sortie |
|---|---|---|
| 1 Mission & stratégie | Mission signée · Documents reçus · Analyse faite · Stratégie validée | Stratégie validée |
| 2 Recherche | Visites · Projet présenté · Offre acceptée · Compromis signé | Compromis signé |
| 3 Achat | Dossier bancaire · Offre de prêt · Conditions levées · Acte signé | Acte signé |
| 4 Suivi | Travaux · Mise en location · Bien loué | Clôture manuelle avec motif |

- **Avant la frise** : les prospects (Fluidify, réseau, cold calling) restent
  sur la page Prospection ; un dossier entre dans la frise à la mission signée.
- **Après la frise** : les dossiers clôturés (manuellement, avec motif),
  perdus ou abandonnés vont dans une **archive séparée**, avec leur motif et
  leurs documents (dont l'acte).
- **Carte client** : nom, mini-jauge de la phase (jalon en cours nommé),
  prochaine action + date (rouge si en retard), conseiller, qui agit (Profero,
  client, banque, notaire). Le détail s'ouvre au clic, sans changer de page.
- **Direction** en plus : filtre par conseiller avec le nombre de dossiers par
  phase ; dossiers à risque (seuil par phase : plus de 30 j en Mission &
  stratégie, 90 j en Recherche, 60 j en Achat, ou prochaine action en retard
  de plus de 7 j — seuils proposés, ajustables) ; honoraires attendus par
  phase, pris dans le montant de la mission déjà saisi (« non renseigné » s'il
  manque), visibles par la direction seulement.

## Règles et invariants

- Le dossier ne change de phase que par un jalon coché ; un retour en arrière
  (projet qui tombe) passe par le geste « retour à la recherche » du projet
  `issue-projet-client` et garde son motif.
- Les jalons viennent des données existantes (étapes, tâches, documents)
  quand elles existent ; sinon, ils sont cochés par le conseiller. Une
  correspondance étapes → jalons est montrée sur les vrais dossiers avant
  toute mise en service. Un jalon qu'on ne peut pas déterminer s'affiche
  « non renseigné », jamais « fait ».
- Aucune donnée existante n'est réécrite sans accord explicite de Matthieu
  (une reprise des données existantes vers les jalons est un arrêt
  obligatoire).
- Même chiffre = même service : prochaine action, retard, qui agit et budget
  viennent des mêmes sources que la fiche client et l'avancement actuels.
- Les honoraires ne sont visibles que par la direction : toute modification
  des droits d'accès est soumise à l'accord de Matthieu.
- Rien n'est supprimé : un dossier archivé reste consultable avec son
  historique et ses documents.

## Hors périmètre

- La page Prospection (prospects avant la mission signée).
- Le portail client.
- Le suivi des travaux côté Profero Rénovation (la phase 4 montre seulement
  les jalons Travaux / Mise en location / Bien loué du dossier Invest).
- Les taux de conversion entre phases (non retenus pour l'instant).

## Description des étapes

1. **Les 4 phases et les 15 jalons** : définition, source de chaque jalon
   (donnée existante ou case à cocher), correspondance montrée sur les vrais
   dossiers.
2. **Cocher un jalon** depuis la carte ou son panneau, avec passage
   automatique à la phase suivante quand le dernier jalon est coché.
3. **Nouvelle frise en 4 phases** et nouvelles cartes (mini-jauge,
   prochaine action, conseiller, qui agit), à la place des 7 groupes actuels.
4. **Archive séparée** : clôture manuelle avec motif ; dossiers clôturés,
   perdus, abandonnés consultables avec motif et documents.
5. **Vue direction** : filtre par conseiller, compteurs par phase, dossiers
   à risque.
6. **Honoraires attendus par phase**, réservés à la direction.
7. **Journal des mises à jour et guide du conseiller.**

## Validation automatique

Règle par défaut de `CLAUDE.md` (mode projet). Arrêts obligatoires maintenus,
notamment : reprise des données existantes vers les jalons, et droits
d'accès (honoraires réservés à la direction).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Module pur `phasesCrm.mjs` : 4 phases, 15 jalons, source de chaque jalon depuis les étapes / tâches / documents ; tableau de correspondance sur les vrais dossiers (requête, rien écrit) | en ligne | contrôles verts | verif : chaque étape tombe dans une phase ; jalon inconnu = « non renseigné » ; tableau réel dans le compte rendu | #834 |
| 2 | Stockage des jalons cochés à la main (migration additive si besoin, policy `profero_collaborateurs_seulement`) + geste « cocher un jalon » | en ligne | contrôles verts + migration vérifiée | verif : cocher le dernier jalon fait passer à la phase suivante | #837 |
| 3 | Frise 4 phases + cartes (mini-jauge, prochaine action, conseiller, qui agit) à la place des 7 groupes | en ligne | contrôles verts | verif : même prochaine action / retard que la fiche ; aucun dossier perdu | #857 |
| 3b | Décaler un dossier : geste « Décaler le dossier » (motif + date de reprise), option « reprendre la recherche plus tard » dans « Le projet ne se fait pas » ; carte grisée dans sa phase ; rappel à la date, reprise manuelle ; portail « en pause » + date | en ligne | contrôles verts + migration additive vérifiée ; **arrêt si droits / portail** | verif : décalé hors « à traiter », rappel à la date, reprise manuelle | #858 (migration 20261217150458 appliquée) |
| 3c | Portail client : « en pause » + date de reprise prévue (sans le motif) — ajout de `date_reprise_prevue` à la vue `portail_dossier` et à `portail_apercu_client` | en ligne | accord de Matthieu (droits) du 17/12/2026 + contrôles verts + test d'étanchéité à deux clients | verif : date visible, motif jamais exposé, un client ne voit pas la date d'un autre | #877 fusionnée (commit 9f07049e ; migration 20261218083236 appliquée) |
| 4 | Archive séparée + clôture manuelle avec motif | en ligne | contrôles verts | verif : dossier clôturé sort de la frise, reste consultable avec motif et documents | #860 (non fusionnée) |
| 5 | Vue direction : filtre conseiller, compteurs par phase, dossiers à risque (seuils par phase) | à faire | contrôles verts | verif : seuils appliqués ; compteurs = cartes | — |
| 6 | Honoraires attendus par phase, réservés à la direction | à faire | **arrêt : droits d'accès** | verif : « non renseigné » si montant absent ; invisible hors direction | — |
| 7 | Journal des mises à jour + guide du conseiller | à faire | contrôles verts | entrée `journalMaj.js` ; guide à jour | — |

## Journal des décisions

- 17/12/2026 — Réponses de Matthieu : parcours complet ; question clé « où en
  est chaque client » ; utilisateurs conseillers Invest + direction ;
  passage par critère objectif ; 4 grandes phases (Prépa · Recherche · Achat ·
  Suivi) ; carte = prochaine action + date, conseiller + qui agit ;
  prospects sur la page Prospection ; mini-jauge de jalons ; archive
  séparée ; clôture manuelle ; direction = filtre conseiller, dossiers à
  risque (seuil par phase), honoraires depuis le montant de la mission.
  Jalons proposés validés tels quels.
- 17/12/2026 — Le projet démarre après la fin du projet
  `issue-projet-client` (dont l'étape 3 a été modifiée pour suivre cette
  logique : l'acte signé fait passer en Suivi au lieu de clôturer).
- 17/12/2026 — Point connu : dans les données actuelles, le compromis signé
  est porté par l'étape « Acquisition », qui vient après « Financement ». La
  tâche 1 doit le placer dans la phase Recherche par la correspondance, sans
  réécrire les étapes.
- 17/12/2026 — Projet `issue-projet-client` terminé et en ligne (#814, #826,
  #830, #831). Constat repris ici : l'onglet Acquisition
  (`invest_dossier_acquisitions`) est vide pour tous les dossiers ; les biens
  n'existent que comme propositions (`invest_propositions`). La tâche 1 doit
  en tenir compte pour les jalons « Offre acceptée » / « Compromis signé ».
- 17/12/2026 — Tâche 1 : jalons lus dans les données existantes, jamais
  « fait » sans preuve (onglet, document, tâche modèle datée, étape
  terminée). État « sans objet » ajouté pour une étape « non applicable »
  (2 vrais dossiers en ont). Questions ouvertes pour Matthieu, qui ne
  bloquent pas la tâche 2 : (1) l'ancienne étape client 9 à 13 (reprise du
  30/09/2026) vaut-elle preuve du compromis signé ? (retenu : oui ; sinon
  Bessonneau et LEO et LEA reviennent en Recherche) ; (2) « Mise en
  location » = dossier transmis à la gestion, « Bien loué » = date « mise en
  location » de l'onglet Acquisition : correct ? (3) « Visites » non
  renseigné pour les 7 dossiers en Recherche : coché à la main, ou fait dès
  qu'un bien est noté « visité » dans la recherche (déjà retenu comme
  source) ?
- 17/12/2026 — Tâche 2 : table `invest_dossier_jalons` (migration additive
  20261217123355, appliquée et vérifiée). Décocher ne supprime pas la ligne :
  elle passe à l'état « annule » avec qui et quand (règle « rien n'est
  supprimé » ; le journal des événements n'est pas inscriptible depuis
  l'écran sans fonction SECURITY DEFINER, exclue). La table n'accorde aucun
  droit de suppression (plus strict que les autres tables invest_dossier_*,
  policies identiques à leur modèle). Un jalon déjà prouvé par les données
  (fait ou sans objet) ne se coche pas. Le bloc « Jalons » est affiché sur la
  fiche dossier (les deux fiches), pas encore sur la frise (tâche 3).

- 17/12/2026 — Tâche 3 : la frise remplace les 7 grandes étapes par 4 colonnes
  (une par phase). Les cas « Phase indéterminée », « Hors frise » et « Phase
  non lisible » sont affichés à part, sous les colonnes, seulement s'ils
  comptent un dossier. Le clic sur une tuile pour filtrer disparaît : chaque
  colonne montre déjà ses cartes. Les données des jalons sont lues par CrmV2
  (8 requêtes groupées, seulement quand la frise est affichée) ; le bloc
  « Jalons » de la fiche passe par le même chargement (une requête de plus
  pour lui : la mission). Sur téléphone, les colonnes passent en liste.
  Questions ouvertes à Matthieu (tâche 1) : choix par défaut gardés.

- 17/12/2026 — Réponses de Matthieu aux questions de la tâche 1, intégrées
  dans la tâche 3 :
  1. Compromis signé et ancienne étape client 9 à 13 : « NON, en effet,
     Loris et Léo et Léa le dossier n'a pas abouti, manque de financement. »
     → l'ancienne étape client (reprise du 30/09) ne prouve plus aucun jalon.
     Bessonneau et LEO et LEA reviennent en Recherche, sans qu'aucune donnée
     soit modifiée (le geste « retour à la recherche » reste au conseiller).
  2. Phase Suivi : « L'acquisition peut être faite sans forcément que la mise
     en location soit actée. Il faut dissocier la signature notaire de la
     possible date de mise en location. » → vérifié : Travaux, Mise en
     location et Bien loué ne sont jamais déduits de l'acte, de l'acquisition
     ni de l'étape Suivi terminée ; seulement de leur propre date (fin des
     travaux, date de transmission saisie à la main, date de mise en location
     de l'onglet Acquisition), sinon cochés à la main. Règle déjà en place,
     désormais figée par `verif-crm-phases`.
  3. Visites : Matthieu hésite ; décision de la session principale : on garde
     les deux (fait dès qu'un bien est noté « visité », sinon à cocher). Date
     retenue corrigée : la première visite (c'était la plus récente).
  4. « Sans objet » pour une étape non applicable : « ok ».

- 17/12/2026 — Réponse de Matthieu à la question portail de la tâche 3b :
  « Oui, ajoute la date de reprise au portail ». Accord pour ajouter la seule
  `date_reprise_prevue` (sans le motif) à la vue `portail_dossier` et à
  `portail_apercu_client` ; ce sera fait par une tâche séparée (3c) après la
  tâche 4.
- 17/12/2026 — Tâche 4 : archive = vue « Archives » dans la page CRM Clients
  (nouvelle entrée de `VUES_CRM`, en dernier), pas de page séparée : aucun
  droit modifié. Statuts existants seulement (« Projet terminé » → clos, autres
  motifs → abandonné). Réouverture : statut d'avant lu dans le journal du
  dossier (sinon « actif ») ; son motif est noté dans l'activité du client
  (`invest_notes`), faute de colonne dédiée (aucune migration).

## Comptes rendus

### Tâche 1 — 17/12/2026 (sous-agent)

- Demande de fusion #834, branche `claude/crm-4-phases-t1-1797508862`. Aucune
  migration, aucune écriture en base, aucun droit modifié, rien de visible
  (la frise actuelle est intacte). Fichiers : `src/Invest/crm/phasesCrm.mjs`
  (+ façade `.js`, module pur), `scripts/verif-crm-phases.mjs` (lot
  `rapides-3`, 9/9 en local ; `verif-regroupement-verifications` vert).
- États d'un jalon : **fait** (source + date), **à faire** (une donnée dit
  qu'il n'est pas atteint, ex. étape « à venir »), **non renseigné** (aucune
  donnée fiable : à cocher, tâche 2), **sans objet** (étape « non
  applicable » : ne bloque pas la sortie de phase).
- Phase : celle qui suit la dernière sortie atteinte. Sortie « non
  renseignée » suivie d'une sortie atteinte = franchie (le jalon reste
  affiché « non renseigné ») ; sortie « à faire » suivie d'une sortie
  atteinte = « phase indéterminée ». Clos / abandonné = hors frise
  (archive) ; mission non signée = hors frise. Suivi ne se quitte que par
  la clôture manuelle.

**Source retenue pour chaque jalon** (par ordre de priorité ; à défaut,
repli sur l'étape du parcours qui contient le jalon : terminée = fait, à
venir = à faire, en cours = non renseigné)

| Phase | Jalon | Source |
|---|---|---|
| 1 | Mission signée | en ligne |
| 1 | Documents reçus | en ligne |
| 1 | Analyse faite | en ligne |
| 1 | Stratégie validée | en ligne |
| 2 | Visites | en ligne |
| 2 | Projet présenté | en ligne |
| 2 | Offre acceptée | en ligne |
| 2 | Compromis signé | en ligne |
| 3 | Dossier bancaire | en ligne |
| 3 | Offre de prêt | en ligne |
| 3 | Conditions levées | en ligne |
| 3 | Acte signé | en ligne |
| 4 | Travaux | onglet Acquisition (fin des travaux) ; « Pas de travaux » = sans objet ; sinon à cocher |
| 4 | Mise en location | dossier transmis pour mise en location / gestion (date) ; sinon à cocher |
| 4 | Bien loué | onglet Acquisition (mise en location le) ; sinon à cocher |

- Tâches : seules les tâches modèles qui nomment le jalon, cochées **avec
  une date**. Une tâche cochée sans date (reprise en masse) ne prouve rien :
  cas réel INV-2026-0008 (LUCIENNE), « Archiver l'acte / attestation de
  propriété » cochée alors que le dossier est en Recherche.
  « Vérifier les conditions suspensives » n'est PAS retenue (cochée chez
  Sanyas, dont le financement a été refusé ensuite).
- Projet tombé : si la Recherche n'est plus terminée (retour à la
  recherche), tâches, ancienne étape client et offre du bien ne comptent
  plus pour Offre acceptée, Compromis et la phase Achat ; une acquisition
  abandonnée ne compte jamais.
- Offre du bien : le statut est porté par le bien, qui peut être proposé à
  plusieurs clients (POILVILAIN a un bien « proposé » dont l'offre est
  « Acceptée » pour un autre client) ; seul un bien **retenu** (« offre en
  cours ») du client compte.
- Données vides aujourd'hui : onglet Acquisition (0 ligne), onglet
  Financement (0 dossier bancaire, 0 banque), 0 acte authentique, 0 bien
  « visité », 0 bien montré au client. Ces sources comptent dès qu'elles
  sont remplies.

**Correspondance sur les vrais dossiers** (requête en lecture seule du
17/12/2026 sur les 21 dossiers non clos ; « frise actuelle » = 7 groupes de
`friseCartes.mjs` ; « non renseigné » = jalons de la phase courante, puis
ceux des autres phases)

| Dossier | Frise actuelle (étape) | Phase calculée (jalons atteints) | Jalon en cours | Non renseigné |
|---|---|---|---|---|
| INV-2025-0019 ALEX et DELPHINE | 3 Recherche (Recherche) | 2 Recherche (0/4) | Visites (Non renseigné) | Visites |
| INV-2026-0002 NORNIELLA FABIEN | 6 Acquisition (Acquisition) | 2 Recherche (2/4) | Offre acceptée (Non renseigné) | Offre acceptée, Compromis signé — autres phases : Conditions levées, Acte signé |
| INV-2026-0004 LEO et LEA | 6 Acquisition (Acquisition) | 3 Achat (0/4) | Dossier bancaire (Non renseigné) | Dossier bancaire, Offre de prêt, Conditions levées, Acte signé — autres phases : Projet présenté |
| INV-2026-0005 Bessonneau Loris | 5 Financement (Financement) | 3 Achat (0/4) | Dossier bancaire (Non renseigné) | Dossier bancaire, Offre de prêt, Conditions levées, Acte signé — autres phases : Offre acceptée |
| INV-2026-0007 RABINEAU MATHIEU | 3 Recherche (Recherche) | 2 Recherche (0/4) | Visites (Non renseigné) | Visites |
| INV-2026-0008 LUCIENNE MARTIN | 3 Recherche (Recherche) | 2 Recherche (0/4) | Visites (Non renseigné) | Visites |
| INV-2026-0009 SANYAS RAPHAEL | 5 Financement (Financement) | 3 Achat (1/4) | Offre de prêt (Non renseigné) | Offre de prêt, Conditions levées, Acte signé — autres phases : Offre acceptée |
| INV-2026-0010 PELLETREAU LOUISON | Étape non renseignée | 4 Suivi (0/3) | Travaux (À faire) | Mise en location, Bien loué |
| INV-2026-0011 LEGAULT THOMAS | 3 Recherche (Recherche) | 2 Recherche (0/4) | Visites (Non renseigné) | Visites |
| INV-2026-0012 POILVILAIN PIERRE | 2 Stratégie (Stratégie) | 1 Mission & stratégie (3/4) | Stratégie validée (À faire) | aucun |
| INV-2026-0013 MARTIN THIBAULT | 5 Financement (Financement) | 2 Recherche (2/4) | Offre acceptée (Non renseigné) | Offre acceptée, Compromis signé — autres phases : Dossier bancaire, Offre de prêt, Conditions levées, Acte signé |
| INV-2026-0014 LANDAIS JULES | 6 Acquisition (Acquisition) | 2 Recherche (2/4) | Offre acceptée (Non renseigné) | Offre acceptée, Compromis signé — autres phases : Dossier bancaire, Offre de prêt, Conditions levées, Acte signé |
| INV-2026-0015 Bossard Paul | 2 Stratégie (Stratégie) | 1 Mission & stratégie (3/4) | Stratégie validée (À faire) | aucun |
| INV-2026-0018 MAËLYS et LUCAS | 6 Acquisition (Acquisition) | 3 Achat (1/4) | Offre de prêt (Non renseigné) | Offre de prêt, Conditions levées, Acte signé |
| INV-2026-0020 Martin Laurent | 1 Collecte (Collecte) | 1 Mission & stratégie (1/4) | Documents reçus (À faire) | aucun |
| INV-2026-0021 Marcheix Quentin | 2 Stratégie (Stratégie) | 1 Mission & stratégie (3/4) | Stratégie validée (À faire) | aucun |
| INV-2026-0022 ANITEI WILLIAM | 3 Recherche (Recherche) | 2 Recherche (0/4) | Visites (Non renseigné) | Visites |
| INV-2026-0024 Marius and co CGP49 | 3 Recherche (Recherche) | 2 Recherche (0/4) | Visites (Non renseigné) | Visites |
| INV-2026-0025 MARET Stéphane | 3 Recherche (Recherche) | 2 Recherche (0/4) | Visites (Non renseigné) | Visites |

Dossiers de test (à part) :

| Dossier | Frise actuelle (étape) | Phase calculée | Jalon en cours | Non renseigné |
|---|---|---|---|---|
| INV-2026-0023 RECETTE-T2A NE PAS UTILISER | 2 Stratégie (Analyse) | 1 Mission & stratégie (2/4) | Analyse faite (À faire) | aucun |
| INV-2026-0026 TEST FRANÇOIS | 1 Collecte (Signature) | Hors frise — mission non signée | — | aucun |

- Par phase (19 vrais dossiers) : Mission & stratégie 4, Recherche 10,
  Achat 4, Suivi 1 ; aucune « phase indéterminée », aucun hors frise.
- Saisie manuelle : 42 jalons « non renseigné » sur les 19 vrais dossiers,
  dont 29 dans la phase courante (Visites 7, Offre de prêt 4, Conditions
  levées 4, Acte signé 4, Offre acceptée 3, Compromis signé 3, Dossier
  bancaire 2, Mise en location 1, Bien loué 1). Toutes phases : Visites 7,
  Conditions levées 7, Acte signé 7, Offre de prêt 6, Offre acceptée 5,
  Dossier bancaire 4, Compromis signé 3, Projet présenté 1, Mise en
  location 1, Bien loué 1. Aucun jalon de la phase 1 n'est « non
  renseigné ».
- Écarts avec la frise actuelle : MARTIN Thibault (Financement → Recherche :
  compromis non prouvé, ancienne étape « 8 Signature du compromis »),
  NORNIELLA et LANDAIS (Acquisition → Recherche : ancienne étape « 6 Offre
  d'achat ») ; LEO et LEA, Bessonneau, Sanyas, MAËLYS et LUCAS en Achat
  (compromis prouvé) ; PELLETREAU, sans étape en cours aujourd'hui, en
  Suivi (acquisition terminée).
- Questions pour Matthieu : journal des décisions, 17/12/2026 (1 à 3).

### Tâche 1 — mise en ligne (session principale, 17/12/2026)

- #834 fusionnée (18 contrôles verts), déploiement terminé, application
  ouverte. Rien de visible.
- Questions posées à Matthieu (en attente, ne bloquent pas la tâche 2) :
  1. Ancienne étape client 9 à 13 (reprise du 30/09) = preuve du compromis
     signé ? (retenu : oui)
  2. « Mise en location » = dossier transmis à la gestion ; « Bien loué » =
     date de mise en location de l'onglet Acquisition ?
  3. « Visites » : coché à la main, ou fait dès qu'un bien est noté
     « visité » dans la recherche ? (les deux pris en compte)
  4. État « sans objet » (étape non applicable) ajouté : validé ?


### Tâche 2 — 17/12/2026 (sous-agent)

- Demande de fusion #837, branche `claude/crm-4-phases-t2-1797510292`.
- **Migration** `supabase/migrations/20261217123355_invest_dossier_jalons.sql`
  (version attribuée par la base : 20261217123355, nom `invest_dossier_jalons`),
  purement additive : une table `invest_dossier_jalons` (une ligne au plus par
  mission et par jalon ; jalon = une des 15 clés ; état fait / sans objet /
  annulé ; date obligatoire si « fait » ; commentaire ; qui a coché, qui a
  décoché et quand). Policies sur le modèle exact des tables
  `invest_dossier_*` (`invest_dossier_jalons_crm` : `invest_peut_voir('crm')`)
  + RESTRICTIVE `profero_collaborateurs_seulement`. Aucune fonction SECURITY
  DEFINER, aucune policy existante touchée, `src/access.js` inchangé. Droits :
  lecture, création, modification pour les comptes connectés ; **pas de
  suppression** ; rien pour anon.
  - Avant : SQL relu en entier (création seule) ; table absente en base.
  - Essai réel dans une transaction annulée (bloc qui se termine en erreur
    volontaire) : RLS active, 2 policies (CRM permissive + restrictive),
    anon sans lecture, aucune suppression possible, aucune fonction SECURITY
    DEFINER créée ; un collaborateur (jeton d'un admin) coche « Visites » sur
    INV-2026-0026 (TEST FRANÇOIS) = 1 ligne ; « fait » sans date refusé ;
    doublon refusé ; décochage = 1 ligne mise à jour ; suppression refusée ;
    un jeton client voit 0 ligne. Après l'essai : table toujours absente.
  - Après application : migration enregistrée (20261217123355), RLS active,
    policies `invest_dossier_jalons_crm` (PERMISSIVE, ALL, authenticated) et
    `profero_collaborateurs_seulement` (RESTRICTIVE, ALL, authenticated),
    0 ligne (aucune reprise).
- **Module pur** `src/Invest/crm/jalonsCoches.mjs` (+ façade) :
  `preparerJalon(dossier, jalon, etat, date, aujourdhui, options)` →
  `{ ligne, existante, operation, erreurs }` ; `vueJalons(donnees, lignes)`
  (phase, mini-jauge ●●○○, jalon en cours, 4 phases et 15 jalons).
  `jalonsDuDossier` lit désormais les lignes de la table (« annule »
  ignoré, « sans objet » à la main pris en compte ; un jalon prouvé par les
  données garde sa source même si une ligne existe).
- **Décochage** : la ligne n'est jamais supprimée ; elle passe à « annule »
  avec la date et l'auteur ; recocher réutilise la même ligne.
- **Écran** : bloc « Jalons » sur la fiche dossier (fiche Offre 2 et fiche
  historique), sous « Acte signé ». Phase + mini-jauge + jalon en cours ;
  « Les 4 phases » déplie tout ; chaque jalon : état, source, date ;
  « Cocher » (fait + date non future, ou sans objet ; commentaire
  facultatif) pour les jalons non prouvés ; « Décocher » pour un cochage à la
  main. Message « Le dossier passe en phase … » quand le cochage change la
  phase. Lecture d'une source impossible = dite, et aucune case proposée.
- Vérification `scripts/verif-crm-jalons-coches.mjs` (lot `base-embarquee-2`,
  8/8 en local) ; `verif-crm-phases` (9/9, test 8 adapté : seul le bloc
  Jalons utilise les phases), `verif-regroupement-verifications`,
  `verif-crm-etape-depliee`, `verif-crm-carte-faire-le-point` verts en local.
- Entrée ajoutée dans `src/Renovation/journalMaj.js` (CRM Clients).

### Tâche 2 — arrêt pour accord (session principale, 17/12/2026)

- #837 : 18 contrôles verts, NON fusionnée.
- Arrêt obligatoire (droits d'accès) : la migration de la nouvelle table
  `invest_dossier_jalons` (déjà appliquée, vide) pose, en plus de
  `profero_collaborateurs_seulement`, la policy `invest_dossier_jalons_crm`
  (accès réservé aux personnes ayant la page CRM, copie exacte du modèle des
  autres tables `invest_dossier_*`) et des droits lecture / ajout /
  modification, sans suppression. Seule la pose de
  `profero_collaborateurs_seulement` est dispensée d'accord : la session
  aurait dû s'arrêter avant d'appliquer. Rien n'est encore visible.
- Question à Matthieu : « Je garde ces droits (identiques aux autres tables
  du CRM, sans suppression) et je mets en ligne ? » Sinon : suppression de
  la table vide et nouvelle proposition.
- Réponse de Matthieu (17/12/2026) : « Oui, garde ces droits et mets en
  ligne ». Droits conservés tels quels, #837 fusionnée.

### Tâche 3 — 17/12/2026 (sous-agent)

- Demande de fusion #857, branche `claude/crm-4-phases-t3-1797518141`.
  Aucune migration, aucune écriture en base, aucun droit modifié
  (`src/access.js` inchangé : la vue est dans la page CRM existante).
- **Ce que voit le conseiller** : dans « Frise & cartes », 4 colonnes
  (Mission & stratégie · Recherche · Achat · Suivi), chacune avec son nombre
  de dossiers, un trait de couleur par dossier et « X à traiter » / « rien
  d'urgent ». Dessous, les cartes de la phase, les plus urgentes d'abord
  (même tri qu'avant). Carte : client, référence · budget, badge d'urgence,
  mini-jauge (●●○○, un point par jalon, plein seulement si fait ou sans
  objet) + « Jalon en cours : X (état) », « non renseigné » en orange ;
  prochaine action ; date (en rouge si en retard) ; conseiller (« conseiller
  non renseigné » s'il manque) ; qui agit ; étape en cours ; blocage.
  Boutons inchangés : « Faire le point » (panneau 860 px sur place),
  « Appeler », « Fiche → ». Lecture des jalons impossible : bandeau rouge, et
  tous les dossiers dans « Phase non lisible ». Pendant la première lecture :
  « Lecture des jalons des dossiers… » (aucune phase affichée).
- **Mêmes sources** : action, échéance, retard, qui agit, conseiller viennent
  de `lignesAvancement` / `ouEnEstOn` ; la phase et la jauge de `jaugePhase`
  (même module que le bloc « Jalons »). Module `friseCartes.mjs` adapté (pur,
  façade inchangée) ; nouveau module pur `sourcesPhases.mjs` (+ façade) qui
  répartit les lignes lues par dossier ; chargement `phasesChargement.js`.
- **Requêtes** : 8 requêtes groupées pour tous les dossiers en cours
  (missions, tâches nommant un jalon, documents « Acte authentique », biens
  proposés par client, acquisitions, financement, banques, jalons cochés),
  filtrées sur la liste des dossiers, lancées seulement quand la frise est
  affichée et relues après chaque « Actualiser » ou enregistrement. Les étapes
  sont celles déjà chargées par le CRM.
- **Dossiers clos** : 5 dossiers clos (INV-2026-0001, 0003, 0006, 0016,
  0017) ne sont pas dans la frise ; ils en étaient déjà exclus (filtre
  « dossier en cours » de `lignesAvancement`, inchangé). Archive : tâche 4.
- **Vrais dossiers** (lecture seule du 17/12/2026, module branché rejoué sur
  les 21 dossiers non clos) :

| Colonne | Vrais dossiers (19) |
|---|---|
| 1 Mission & stratégie | 4 (POILVILAIN, Bossard, Martin Laurent, Marcheix) |
| 2 Recherche | 12 (ALEX et DELPHINE, NORNIELLA, LEO et LEA, Bessonneau, RABINEAU, LUCIENNE, LEGAULT, MARTIN Thibault, LANDAIS, ANITEI, Marius and co, MARET) |
| 3 Achat | 2 (SANYAS, MAËLYS et LUCAS) |
| 4 Suivi | 1 (PELLETREAU) |
| Phase indéterminée | 0 |
| Hors frise | 0 |
| Phase non lisible | 0 |

  Dossiers de test (à part) : RECETTE-T2A en Mission & stratégie, TEST
  FRANÇOIS en « Hors frise » (mission non signée). Avec les réponses de
  Matthieu du 17/12 (journal des décisions) : LEO et LEA (jalon en cours
  « Projet présenté », non renseigné) et Bessonneau (« Offre acceptée », non
  renseigné) passent d'Achat à Recherche ; les 17 autres sont dans la même
  phase qu'à la tâche 1. Le nombre « à traiter » par colonne n'a pas été
  recalculé hors de l'application.
- Vérifications : `verif-crm-frise-cartes` réécrite pour les 4 phases (14
  contrôles, lot `rapides-*`, nom d'étape mis à jour) ; `verif-crm-phases`
  (interdiction de brancher la frise levée : seuls la frise et le bloc
  Jalons lisent les phases ; nouveau contrôle des réponses de Matthieu :
  10/10), `verif-crm-carte-faire-le-point`,
  `verif-crm-frise-par-defaut` (téléphone : colonnes en liste) adaptées.
  En local : ces quatre + `verif-crm-faire-le-point`,
  `verif-mobile-invest-fenetres`, `verif-regroupement-verifications`,
  `verif-crm-etape-depliee`, `verif-invest-crm-v2` verts.
  `verif-crm-jalons-coches` non lancé en local (PGlite non installé) : il
  tourne sur GitHub.
- Entrée ajoutée en tête de `src/Renovation/journalMaj.js` (CRM Clients).

### Tâche 3 — mise en ligne (session principale, 17/12/2026)

- #857 fusionnée (18 contrôles verts), déploiement terminé, application
  ouverte. Comptage réel : Mission & stratégie 4, Recherche 12, Achat 2,
  Suivi 1 (19 vrais dossiers).

### Nouvelle demande — décalage d'un dossier (17/12/2026)

- Demande de Matthieu : « Nous pouvons également ajouter le concept de
  décalage d'un dossier. Par exemple, nous avons travaillé sur un dossier, le
  financement ne passe pas car les clients doivent retravailler leur dossier
  et cela prend plusieurs semaines ou mois, alors nous décalons le dossier de
  recherche dans un futur. »
- Réponses de Matthieu : carte dans sa phase, grisée (« Décalé · reprise le
  … »), hors « à traiter » ; à la date, rappel « reprise prévue dépassée »
  mais le dossier reste décalé jusqu'au clic « Reprendre » ; option dans le
  geste « Le projet ne se fait pas » ; le client voit « en pause » + date de
  reprise sur son portail (sans le motif).
- Réponse « Visites » : « Ok, garde les deux pour les visites ».
- Ajoutée en tâche 3b, avant l'archive (même moment du parcours que la tâche
  « retour à la recherche » déjà en ligne).


### Tâche 3b — 17/12/2026 (sous-agent)

- Demande de fusion #858, branche `claude/crm-4-phases-t4-1797519622`. Nettoyage : quatre copies de la ligne 3b s'étaient
  glissées dans le tableau « Source retenue pour chaque jalon » (tâche 1) ;
  retirées, le tableau des tâches garde la seule ligne 3b.
- **Base, avant** (lecture) : aucune colonne de date de reprise ni de motif sur
  `invest_dossiers` ; statut « suspendu » déjà permis par la contrainte
  `invest_dossiers_statut_check`. Déclencheurs relus
  (`invest_dossiers_avant_ecriture`, `invest_offre_regles`,
  `invest_dossiers_journal`…) : aucun ne bloque actif / ouvert → suspendu →
  actif / ouvert ; le changement de statut est tracé dans le journal du
  dossier (« Statut du dossier : … → Suspendu »). Dossiers par statut : actif
  16, ouvert 4, clos 5, **suspendu 1** (INV-2026-0007 RABINEAU, repris le
  30/09/2026, sans date). Il s'affiche « Décalé · date de reprise non
  renseignée », grisé, hors « à traiter » (aucune date inventée, aucune donnée
  modifiée).
- **Migration** `supabase/migrations/20261217150458_invest_dossiers_decalage.sql`
  (version enregistrée en base : 20261217150458, nom
  `invest_dossiers_decalage`), purement additive : 7 colonnes facultatives sur
  `invest_dossiers` — `date_reprise_prevue date`, `motif_decalage text`
  (≤ 500 caractères), `decale_le timestamptz`, `decale_par_id uuid`
  (→ utilisateurs, on delete set null), `statut_avant_decalage text`
  (ouvert / actif), `repris_le timestamptz`, `repris_par_id uuid` — et deux
  contraintes portant sur ces seules colonnes. Aucune policy, aucun droit,
  aucune vue, aucune fonction, aucune contrainte « date obligatoire si
  suspendu » (RABINEAU la violerait). Retour arrière :
  `sql/202612_invest_dossiers_decalage_rollback.sql`.
  - Avant : SQL relu (création seule) ; colonnes absentes en base.
  - Essai dans une transaction annulée (rôle service_role) sur INV-2026-0026
    (TEST FRANÇOIS) : décalage ouvert → suspendu accepté ; reprise →
    « ouvert » acceptée, date et motif gardés ; motif de 501 caractères
    refusé ; statut d'avant « clos » refusé ; 2 événements de journal écrits.
    Second essai annulé : Financement → à venir, Recherche rouverte avec
    échéance 01/03/2027, dossier décalé, écriture gardée par le statut lu
    (0 ligne si le statut a changé), reprise. Après : colonnes absentes,
    dossier de test inchangé (ouvert, étapes « à venir »).
  - Après application : migration enregistrée (20261217150458) ; 26 dossiers,
    0 colonne de décalage remplie.
- **Module pur** `src/Invest/crm/decalageDossier.mjs` (+ façade) :
  `preparerDecalage(dossier, motif, dateReprise, aujourdhui, { monId,
  maintenantIso })` (date obligatoire et future, motif obligatoire, « Autre »
  avec précision ; déjà décalé = changement de date) ; `preparerReprise`
  (statut d'avant, « actif » par défaut ; date et motif **gardés** sur la
  ligne, `repris_le` posé : historique du dernier décalage + journal du
  dossier) ; `etatDecalage` (seule source : `lignesAvancement` la recopie dans
  chaque ligne, la frise et la fiche la lisent). Une date n'est lue que si elle
  appartient au décalage en cours (`decale_le` postérieur à `repris_le`).
- **Choix « à traiter »** : avant la date, hors « à traiter », carte grisée en
  fin de colonne (la plus proche reprise d'abord). Le jour de la date et
  après, badge rouge « Reprise prévue aujourd'hui » / « Reprise prévue
  dépassée depuis X j », la carte **compte dans « à traiter »** et remonte avec
  les retards (sinon personne ne la voit), mais reste grisée et décalée
  jusqu'au clic « Reprendre le dossier ».
- **Écrans** : bloc « Décaler le dossier » / bandeau « Décalé · reprise le … »
  + « Reprendre le dossier » / « Changer la date », sur les deux fiches
  dossier et en tête du panneau « Faire le point » de la carte. Récapitulatif
  puis « Confirmer » ; une seule écriture, gardée par le statut lu ; échec =
  « Décaler le dossier : impossible (…). Rien n'a été modifié. ». Retour à la
  recherche : case « Reprendre la recherche plus tard, le … » + date ; si
  cochée, la Recherche rouverte a cette date pour échéance et le décalage est
  écrit **en dernier** (motif : « Financement à retravailler » si financement
  refusé, sinon « Autre : Projet tombé : … ») ; message d'échec partiel
  complété (« … « Décaler le dossier » sur la fiche »).
- **Portail client : non fait (arrêt obligatoire, droits).** Le portail lit
  les dossiers par la vue `portail_dossier` (security_barrier, colonnes
  listées une à une : id, reference, libelle, type_mission, statut,
  date_ouverture, lettre_mission_statut, lettre_mission_signee_le), reprise
  par les fonctions `portail_apercu_client` et `portail_recap_donnees`. Le
  client voit déjà « Votre accompagnement est en pause pour le moment… » pour
  un dossier suspendu (`src/Portail/ouEnEst.mjs`). Pour la date, il faudrait :
  ajouter `date_reprise_prevue` (jamais `motif_decalage`) à la vue
  `portail_dossier` (create or replace view, même filtre), l'ajouter dans
  `portail_apercu_client` (fonction SECURITY DEFINER, aperçu « Voir comme le
  client »), puis l'afficher dans `ouEnEst.mjs` (« reprise prévue le
  JJ/MM/AAAA », seulement si renseignée) avec test d'étanchéité deux clients.
  Question pour Matthieu : « J'ajoute la seule date de reprise (sans le motif)
  à la vue du portail client ? »
- Vérifications : `scripts/verif-crm-decalage.mjs` (8 contrôles, lot
  `rapides-3`). En local : verif-crm-decalage 8/8, verif-crm-frise-cartes,
  verif-crm-phases 10/10, verif-invest-retour-recherche 10/10 (inchangée),
  verif-crm-carte-faire-le-point, verif-regroupement-verifications, et les
  autres verif lisant les fichiers touchés : vertes (celles qui exigent
  PGlite tournent sur GitHub).
- Entrée en tête de `src/Renovation/journalMaj.js` (nouveauté, CRM Clients).
- `src/access.js` inchangé (pas de nouvelle page).

### Tâche 3b — mise en ligne (session principale, 17/12/2026)

- #858 fusionnée (18 contrôles verts), déploiement terminé, application
  ouverte. Migration additive `20261217150458_invest_dossiers_decalage`
  appliquée et vérifiée par la tâche.
- Partie portail NON faite (arrêt obligatoire, droits) : afficher la date
  de reprise au client demande d'ajouter `date_reprise_prevue` à la vue
  `portail_dossier` et à `portail_apercu_client` (SECURITY DEFINER).
  Question posée à Matthieu : « J'ajoute la seule date de reprise (sans le
  motif) à ce que le portail client peut lire ? »
- Un seul dossier déjà suspendu : INV-2026-0007 RABINEAU, sans date
  (affiché « date de reprise non renseignée », hors « à traiter »).


### Tâche 4 — 17/12/2026 (sous-agent)

- Demande de fusion #860, branche `claude/crm-4-phases-t5-1797521108`. Aucune
  migration, aucune policy, aucun droit, aucune fonction ; `src/access.js`
  inchangé (vue dans la page CRM existante : même visibilité que le CRM).
- **Base, avant** (lecture) : contrainte `invest_dossiers_motif_cloture`
  (clos / abandonné exigent un motif), `invest_dossiers_dates` (clôture ≥
  ouverture) ; `invest_dossiers_avant_ecriture` pose `date_cloture` si vide au
  passage clos / abandonné et la **vide** au retour vers un statut en cours
  (le motif reste) ; `invest_dossiers_journal` trace « Statut du dossier : … →
  Abandonné (motif) » avec le statut d'avant ; `invest_offre_regles` ne gêne
  pas (offre / restitution / cadrage non touchés). Réouverture permise par la
  base : bouton proposé.
- **Essai en transaction annulée** sur INV-2026-0026 (TEST / FRANÇOIS), rôle
  `authenticated` avec le jeton d'un admin (collaborateur CRM) : clôture
  « Client renonce » = 1 ligne (abandonne, 17/12/2026) ; garde « statut lu
  périmé » = 0 ligne ; statut d'avant lu dans le journal = ouvert ;
  réouverture = 1 ligne (ouvert, date vidée, motif gardé) ; note d'activité
  écrite ; motif vide refusé ; étapes 11/11 inchangées. Premier essai
  (service_role) : sans motif refusé par la contrainte. Après : dossier de
  test « ouvert », sans date ni motif, aucune note d'essai.
- **Module pur** `src/Invest/crm/clotureDossier.mjs` (+ façade) :
  `preparerCloture(dossier, motif, aujourdhui)` → `{ statut, motif_cloture,
  date_cloture }` ; `preparerReouverture(dossier, motif, statutAvant)` ;
  `statutAvantCloture(evenements)` ; `lignesArchive` (phase atteinte =
  `jaugePhase` calculée comme pour un dossier en cours ; acte =
  `acteSigneVue`, même source que la fiche) ; `filtrerArchive`,
  `optionsArchive`, `categorieMotif` (ancien motif libre = « Clôture
  antérieure (motif libre) », gardé tel quel).
- **Écrans** : `ClotureDossier.jsx` (fiche dossier ×2, panneau « Faire le
  point », ligne de l'archive) ; `CrmArchive.jsx` (vue « Archives » : client,
  conseiller, référence, statut, motif, date, phase atteinte, « ⬇ Acte »,
  « Rouvrir… », « Fiche → » ; recherche, filtres motif / année ; données des
  jalons par la même lecture groupée que la frise, colonnes `chemin`,
  `nom_fichier` ajoutées à la lecture des documents « Acte authentique »).
  Barre du CRM : en « Archives », seules les vues (filtres propres à
  l'archive). Fiche client : « Missions archivées (closes ou abandonnées) »,
  repliées, « date de clôture non renseignée » si absente. Le « Autres
  actions » (•••) de la carte n'existe pas : le geste est dans le panneau
  « Faire le point », à côté de « Décaler le dossier ».
- **Frise** : inchangée, elle ne prend que les dossiers en cours (`enCours`
  de `lignesAvancement`) ; vérifié par `verif-crm-archive` (compteur =
  dossiers en cours, dossier clôturé sorti de la frise).
- **Archive réelle** (lecture du 17/12/2026) : 5 dossiers, tous « Clos »,
  0 « Abandonné » ; motif : 5 « Clôture antérieure (motif libre) » (3
  « Reprise : statut client « Terminé » » : ERCEAU, FOURMOND, TOM et CAMILLE ;
  1 « Fin de mission Invest : acte signé… » : CHAILLOU ; 1 recette
  INV-2026-0001 RECETTE-T1, dossier de test) ; dates : 2 au 30/09/2026, 3
  « date de clôture non renseignée » ; 0 acte rangé. Soit 4 vrais dossiers
  + 1 de test.
- Vérifications : `scripts/verif-crm-archive.mjs` (6 contrôles, lot
  `rapides-3`) ; adaptées sans affaiblissement : `verif-crm-frise-par-defaut`,
  `verif-invest-crm-presentation`, `verif-invest-crm-v2` (5 vues),
  `verif-crm-phases` (l'archive lit la phase par le même module),
  `verif-crm-carte-faire-le-point` (même rappel pour 3 vues). En local :
  ces scripts + `verif-crm-frise-cartes`, `verif-crm-decalage`,
  `verif-regroupement-verifications`, `verif-invest-signature-notaire` et 25
  autres verif lisant les fichiers touchés : verts ; `verif-crm-jalons-coches`
  et `verif-invest-dossiers-t1` (PGlite) tournent sur GitHub.
- Entrée en tête de `src/Renovation/journalMaj.js` (nouveauté, CRM Clients).

### Tâche 4 — mise en ligne (session principale, 17/12/2026)

- #860 fusionnée après fusion de main (conflit du journal des mises à jour :
  les deux entrées gardées), 18 contrôles verts, déploiement terminé,
  application ouverte. Archive réelle : 5 dossiers clos (4 vrais + 1 test).
- Tâche 3c ouverte : accord de Matthieu pour la modification de droits
  (« Oui, ajoute la date de reprise au portail »).
- Ordre (décision du 17/12/2026, voir `docs/projets/fiche-client-salesforce.md`) :
  après 3c, le projet « Fiche client » passe avant les tâches 5 et 6 de ce
  projet.

### Tâche 3c — 18/12/2026 (sous-agent)

- Demande de fusion #877, branche `claude/crm-4-phases-t3c-1797523271` (main fusionnée
  dedans avant le premier envoi). Statut : en cours (contrôles GitHub en attente), à
  fusionner par la session principale.
- **Base, avant** (lecture) : vue `portail_dossier` = 8 colonnes (id, reference, libelle,
  type_mission, statut, date_ouverture, lettre_mission_statut, lettre_mission_signee_le),
  `security_barrier=true`, propriétaire postgres, droits
  `{postgres=arwdDxtm, service_role=arwdDxtm, authenticated=r}`, aucune vue dépendante.
  `portail_apercu_client(uuid)` : jsonb, SECURITY DEFINER, STABLE, `search_path=""`,
  propriétaire postgres, droits `{postgres=X, service_role=X, authenticated=X}`, définition
  identique au fichier 20261210220000 (tâche 12 du projet portail). `portail_recap_donnees`
  ne lit que `id, statut` des dossiers : non touchée. 1 dossier suspendu en base
  (RABINEAU), 0 date de reprise renseignée.
- **Migration** `supabase/migrations/20261218083236_portail_dossier_date_reprise.sql`
  (version enregistrée : 20261218083236, nom `portail_dossier_date_reprise`) :
  1. `create or replace view public.portail_dossier` : les 8 colonnes inchangées + EN FIN
     `case when d.statut = 'suspendu' and d.decale_le is not null and (d.repris_le is null
     or d.decale_le > d.repris_le) then d.date_reprise_prevue end as date_reprise_prevue`
     (date du décalage en cours seulement, même règle que `etatDecalage` du bureau) ;
     même filtre, `security_barrier`, `revoke all … from public, anon, authenticated` +
     `grant select … to authenticated` (droits identiques) ;
  2. `create or replace function public.portail_apercu_client(uuid)` : corps de
     20261210220000 avec `, v.date_reprise_prevue` dans la section « dossiers », rien
     d'autre (signature et type jsonb inchangés : pas de drop) ; commentaire complété ;
     mêmes revoke / grant. Aucun motif, auteur, policy, droit nouveau.
  Retour arrière : `sql/202612_portail_dossier_date_reprise_rollback.sql`.
- **Essai en transaction annulée** (migration + test, annulé par une exception finale),
  deux comptes portail de test : A = RECETTE-T2A (INV-2026-0023), B = TEST FRANÇOIS
  (INV-2026-0026, rendu visible dans l'essai seulement). Dans l'essai : A décalé au
  01/03/2027 motif « MOTIF-SECRET-A », B au 15/05/2027 « MOTIF-SECRET-B ».
  Rôle `authenticated` + `request.jwt.claims` du client :
  - A lit 1 dossier, INV-2026-0023, date 2027-03-01 ; B lit 1 dossier, INV-2026-0026,
    date 2027-05-15 ; aucun ne voit l'autre ;
  - A appelant l'aperçu sur B : « Accès refusé » ; aperçu admin A → date 2027-03-01,
    aperçu B → 2027-05-15, motif absent des deux résultats (recherche du texte
    MOTIF-SECRET : faux) ; anon : « permission denied for view portail_dossier » ;
  - décalage de A marqué repris : A ne lit plus de date (null) ;
  - colonnes de la vue : les 8 + date_reprise_prevue ; droits, options, SECURITY DEFINER,
    search_path inchangés.
  Après l'essai : vue à 8 colonnes, fonction sans la date, dossiers de test inchangés
  (ouvert, sans motif ; INV-2026-0026 toujours non visible au portail).
- **Après application** : migration enregistrée (20261218083236) ; vue = 9 colonnes, même
  `security_barrier`, propriétaire et droits identiques à avant ; fonction : mêmes droits,
  SECURITY DEFINER, STABLE, `search_path=""`, jsonb ; `motif_decalage` absent de la vue et
  de toutes les fonctions `portail_*` (0).
- **Note** : une migration `portail_etapes_date_mise_a_jour` (20261218082425, ajout de
  `updated_at` à la vue `portail_etapes`) a été appliquée en base par un autre travail juste
  avant ; elle ne touche ni `portail_dossier` ni l'aperçu, et son fichier n'est pas encore
  sur main. Si ce travail redéfinit plus tard `portail_apercu_client`, il devra repartir de
  la version 20261218083236 (sinon la date disparaît de l'aperçu).
- **Écran** : `src/Portail/ouEnEst.mjs`, `textePause(date, aujourdhui)` : date à venir ou du
  jour « Votre accompagnement est en pause, reprise prévue le JJ/MM/AAAA. Votre conseiller
  reprendra contact avec vous pour la suite. » ; date passée « Votre accompagnement est en
  pause. La reprise était prévue le JJ/MM/AAAA : votre conseiller vous recontacte pour la
  suite. » (choix : la reprise est manuelle, le dossier peut rester en pause après la date ;
  on ne promet donc rien) ; sans date ou date illisible : texte d'avant. `PortailClient.jsx`
  lit la colonne ; l'aperçu reçoit la même via la fonction.
- Vérifications : nouvelle `scripts/verif-portail-date-reprise.mjs` (12 contrôles, dont
  banc PGlite à deux clients fictifs ; lot `dependances-4`, après « Où en est ») ;
  `verif-crm-decalage` contrôle 7 étendu (une seule migration portail lit la date ; aucune
  autre colonne du décalage). En local : verif-portail-date-reprise 12/12 (PGlite installé
  hors dépôt), verif-crm-decalage 8/8, verif-portail-pret-lancement 25/25,
  verif-regroupement-verifications OK ; verif-portail-ou-en-est et verif-portail-ecran : seuls
  les contrôles de rendu échouent faute d'esbuild en local (npm ci), ils tournent sur GitHub.
- Entrée en tête de `src/Renovation/journalMaj.js` (amélioration, page CRM Clients).
  `src/access.js` inchangé.
- Correction 1 (contrôle rouge « Vérifications avec dépendances (4/4) ») :
  `verif-portail-apercu` contrôle 5 comparait les colonnes de l'écran du client à la
  définition de l'aperçu de la tâche 12 (sans la date). Il lit désormais la définition en
  vigueur (20261218083236) et un nouveau contrôle 4c vérifie qu'elle ne diffère de la
  tâche 12 que par la date de reprise. En local : 30/31 (le seul écart, rendu React,
  demande npm ci et tourne sur GitHub).

