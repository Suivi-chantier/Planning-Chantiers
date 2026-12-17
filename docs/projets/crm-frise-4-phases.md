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
| 1 | Module pur `phasesCrm.mjs` : 4 phases, 15 jalons, source de chaque jalon depuis les étapes / tâches / documents ; tableau de correspondance sur les vrais dossiers (requête, rien écrit) | en cours | contrôles verts | verif : chaque étape tombe dans une phase ; jalon inconnu = « non renseigné » ; tableau réel dans le compte rendu | — |
| 2 | Stockage des jalons cochés à la main (migration additive si besoin, policy `profero_collaborateurs_seulement`) + geste « cocher un jalon » | à faire | contrôles verts + migration vérifiée | verif : cocher le dernier jalon fait passer à la phase suivante | — |
| 3 | Frise 4 phases + cartes (mini-jauge, prochaine action, conseiller, qui agit) à la place des 7 groupes | à faire | contrôles verts | verif : même prochaine action / retard que la fiche ; aucun dossier perdu | — |
| 4 | Archive séparée + clôture manuelle avec motif | à faire | contrôles verts | verif : dossier clôturé sort de la frise, reste consultable avec motif et documents | — |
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

## Comptes rendus
