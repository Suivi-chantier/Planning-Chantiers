# Projet : CRM Invest suivi avec rigueur par les commerciaux

Fichier rédigé par Claude le 15/12/2026 à partir des décisions de Matthieu,
prises en conversation le même jour, et validé par Matthieu le 15/12/2026.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Le CRM Invest (prospects et clients) doit refléter la réalité commerciale,
chaque jour, sans relance de la direction. Aujourd'hui (relevé du 15/12/2026) :
83 des 96 prospects actifs ont une prochaine action dépassée ou absente, et on
note entre 1 et 6 échanges par semaine, par une ou deux personnes. Fluidify
est arrêté : les 76 prospects actifs qui en viennent doivent être repris par
l'équipe.

À la fin du projet :

- un commercial ne peut plus travailler dans la partie Invest avec un prospect
  en retard : l'application le bloque tant qu'il n'a pas mis ses prospects à
  jour ;
- les mises à jour « de façade » (reporter sans rien faire) se voient et sont
  limitées ;
- chaque commercial démarre sa journée sur sa liste du jour et reçoit un rappel
  le matin ;
- la direction voit, par commercial et par semaine, si le CRM est tenu.

## Règles et invariants

- Le blocage s'applique **au seul rôle « commercial »** (aujourd'hui : Tom
  Fourmond et Benjamin Suaudeau, comptes actifs). Matthieu (admin), la
  direction et les conseillers ne sont pas bloqués.
- Le blocage porte **seulement sur la partie Invest**. La partie Rénovation
  n'est jamais bloquée.
- Seuil : **dès le premier jour de retard** (prochaine action datée d'hier ou
  avant), ou un prospect actif sans prochaine action.
- Le blocage ne porte que sur les prospects **dont le commercial est
  responsable**.
- Porte de sortie unique : la consultation d'urgence d'une fiche, **en lecture
  seule**, notée et visible par la direction.
- Pas de bouton « Passer » dans l'écran de blocage.
- Mise en place progressive : une première période où l'écran s'affiche mais
  peut être fermé, puis le blocage réel. La date de bascule est réglable par
  l'admin.
- Les règles de suivi déjà en ligne restent vraies : motif de perte
  obligatoire, « Et ensuite ? » à chaque changement d'étape, prochaine action
  datée d'aujourd'hui ou plus tard.
- Rien n'est supprimé : les prospects, l'historique et les sources existantes
  (dont Fluidify) restent consultables.

## Hors périmètre

- La partie Rénovation (aucun blocage, aucune modification).
- Les rôles autres que « commercial ».
- La redistribution des prospects de Matthieu vers les commerciaux : Matthieu la
  fait lui-même dans l'application.
- La recherche d'un nouveau prestataire de leads.

## Description des étapes

1. **Données propres** — « Fluidify » n'est plus proposé comme source pour un
   nouveau prospect (il reste affiché sur les fiches existantes) ; conseiller
   et source obligatoires à la création ; un seul nom pour Matthieu comme
   responsable (aujourd'hui « Matthieu » et « Matthieu Fumoleau »).
2. **Garde-fous contre les mises à jour de façade** — au 3e report d'un même
   prospect sans échange noté entre-temps, une vraie décision est exigée ;
   prochaine action à 30 jours maximum, sauf prospect « long terme » avec une
   justification ; résultat obligatoire quand on déclare une action « faite »
   (répondeur, échange, RDV pris, pas intéressé…).
3. **Écran « À mettre à jour » et blocage Invest des commerciaux** — à
   l'ouverture de la partie Invest, un commercial ayant au moins un prospect en
   retard ou sans suite voit l'écran de mise à jour (sans « Passer ») ; les
   autres pages Invest sont fermées tant que la liste n'est pas vide ;
   consultation d'urgence en lecture seule, journalisée ; période où l'écran
   peut être fermé, puis blocage réel à la date réglée par l'admin.
4. **« Ma journée »** — chaque commercial ouvre la Prospection sur sa liste du
   jour (à appeler, RDV, à relancer), triée par priorité, avec la saisie rapide
   d'un appel (résultat et suite) depuis le téléphone.
5. **Rappel du matin** — chaque jour ouvré, chaque commercial reçoit le nombre
   d'actions du jour et de retards, par notification sur le téléphone et par
   e-mail.
6. **Tableau de suivi de la discipline (direction)** — par commercial et par
   semaine : échanges notés, reports, prospects en retard, sans suite, RDV
   obtenus, consultations d'urgence. Sert au point pipeline du lundi.

## Validation automatique

(vide : règle par défaut de `CLAUDE.md`)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Découpage proposé ; il sera revu après chaque tâche.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1a | Sources : Fluidify retiré de la liste pour un nouveau prospect ; conseiller et source obligatoires à la création | en ligne | contrôles verts | verif dédiée ; fiche existante Fluidify toujours affichée | #691 |
| 1b | Responsable « Matthieu » unifié en « Matthieu Fumoleau » (reprise de données) | en ligne | **arrêt obligatoire** : reprise de données appliquée pour de vrai | simulation : nombre de lignes touchées ; sauvegarde datée | migration 20261215110725 |
| 1c | Fiche client du CRM Clients : Fluidify retiré des sources proposées (gardé sur les fiches existantes) | en ligne | contrôles verts | verif dédiée | #694 |
| 2 | Garde-fous : 3e report sans échange bloqué, 31 jours max sauf « long terme » justifié, résultat obligatoire pour « Fait » | en ligne | contrôles verts | verif dédiée (module pur) | #695 |
| 3a | Écran « À mettre à jour » pour les commerciaux, fermable (période d'essai) | en ligne | contrôles verts | verif dédiée ; seuls les prospects du commercial | #697 |
| 3b | Blocage réel des pages Invest à la date de bascule + consultation d'urgence en lecture seule journalisée | en ligne (blocage effectif le 04/01/2027) | **arrêt obligatoire** : modification des accès | Matthieu valide avant mise en ligne | #708 + migration 20261215164444 |
| 4 | « Ma journée » + saisie rapide d'un appel | en ligne | contrôles verts | verif dédiée | #699 |
| 5 | Rappel du matin | en ligne | contrôles verts ; migration additive vérifiée si besoin | verif dédiée ; destinataires = commerciaux actifs seulement | #701 + migration 20261215143340 |
| 5b | Bouton « Activer les notifications » dans la partie Invest (les commerciaux n'ont aucun appareil enregistré) | en ligne | contrôles verts | verif dédiée ; aucun changement d'accès | #706 |
| 6 | Tableau de suivi de la discipline (direction) | en ligne | contrôles verts ; visibilité par rôle à confirmer (accès) | verif dédiée ; chiffres issus d'une requête sur la base | #711 |

## Journal des décisions

- 15/12/2026 — Décisions de Matthieu : blocage pour le seul rôle commercial
  (Matthieu ne travaille presque plus comme commercial et redistribue ses
  clients) ; blocage limité à la partie Invest ; seuil dès le premier jour de
  retard.
- 15/12/2026 — Fluidify arrêté (information de Matthieu) : 91 prospects en
  source Fluidify, dont 76 actifs, à reprendre par l'équipe.
- 15/12/2026 — Déjà en ligne avant le projet : colonnes Signé/Perdu masquables,
  remise à plat des retards, « Et ensuite ? », motif de perte obligatoire.
- 15/12/2026 — Matthieu valide le fichier et lance le projet (« Oui lance le
  projet »). Rappel du matin : **notification et e-mail**.
- 15/12/2026 — Tâche 1b, simulation (requête sur la base) : 14 prospects ont
  le responsable « Matthieu » (4 visibles, tous actifs ; 10 supprimés) et 22
  « Matthieu Fumoleau » ; les clients du CRM n'utilisent que « Matthieu
  Fumoleau » (18). Question posée à Matthieu : renommer les 14 fiches
  « Matthieu » en « Matthieu Fumoleau », avec sauvegarde datée ?
- 15/12/2026 — Réponse de Matthieu : « Oui, renomme les 14 fiches avec
  sauvegarde ». Tâche 1b faite avant la fin de 1a (indépendante : données
  seulement, aucun code), sur accord explicite.
- 15/12/2026 — Point relevé pendant 1a : la fiche client du CRM Clients
  (`src/Invest/CRM.jsx`, liste des sources client) propose encore Fluidify.
  Hors périmètre de 1a ; ajouté comme tâche courte 1c.
- 15/12/2026 — Tâche 2 : maximum fixé à **31 jours** (au lieu de 30) pour que
  le report « +1 mois » reste toujours possible. « Répondeur / pas de réponse »
  ne remet pas le compteur de reports à zéro et compte lui-même comme un
  report (sinon on contourne la règle). Annoncé à Matthieu ; réversible s'il
  préfère plus souple.
- 15/12/2026 — Tâche 3a : la page d'arrivée d'un commercial dans la partie
  Invest devient la Prospection (même sans retard) ; « Plus tard » referme
  l'écran pour la journée (mémoire de l'onglet). Tom Fourmond : environ 62
  prospects à mettre à jour, Benjamin Suaudeau : environ 2 (requête
  approchée sur la base).
- 15/12/2026 — **Arrêt obligatoire avant 3b** (modification des accès).
  Question posée à Matthieu : « Je mets en place le blocage réel à partir du
  lundi 4 janvier 2027 (ou quelle date) ? » Éléments : période d'essai
  fermable en ligne depuis le 15/12 ; Tom a ~62 prospects à traiter, à
  rééquilibrer avant la bascule ; le blocage ferme toutes les pages Invest
  sauf l'écran de mise à jour, avec consultation d'urgence en lecture seule
  journalisée (nouvelle table de journal, migration additive avec
  `profero_collaborateurs_seulement`).
- 15/12/2026 — Changement d'ordre : en attendant la réponse sur 3b, la tâche
  4 (« Ma journée », aucune modification d'accès) démarre. Raison : ne pas
  bloquer le projet ; 3b ne dépend pas de 4 et 4 ne dépend pas de 3b.

- 15/12/2026 — Réponse de Matthieu (3b) : blocage réel à partir du **lundi 4 janvier 2027**. Il demande une fiche ou un e-mail pour informer les commerciaux (texte rédigé dans la conversation). Tom est prévenu et met à jour ses prospects et clients. La mise en ligne de 3b reste soumise à sa validation (modification des accès).
- 15/12/2026 — Découverte tâche 5 : Tom et Benjamin n'ont aucun appareil enregistré pour les notifications (bouton présent seulement côté Rénovation). Matthieu valide l'ajout d'une tâche 5b « bouton notifications dans Invest », faite avant 3b.

- 15/12/2026 — 3b préparée (demande de fusion #708, migration `invest_consultations_urgence` non appliquée). Arrêt obligatoire : question posée à Matthieu « Je mets en ligne le blocage et j'ouvre le journal des consultations d'urgence (écriture : commerciaux, à leur nom ; lecture : admin et direction) ? ». Points à trancher en même temps : nombre de consultations d'urgence illimité (une fiche à la fois) ; si la liste ne peut pas être vérifiée, Invest reste fermé avec explication et « Réessayer ».

- 15/12/2026 — Réponse de Matthieu : « Oui, mets en ligne le blocage du 4 janvier » (droits du journal des consultations et les deux choix acceptés).

- 15/12/2026 — Tâche 6 : tableau visible par le rôle admin seulement (contrôle à l'affichage, `src/access.js` non modifié) ; la direction n'a pas la lecture de la liste des utilisateurs. Réponse de Matthieu : « Garde les règles actuelles pour les reports et les notes » (date repoussée après un échange = report ; note manuelle = échange).

## Comptes rendus

### Synthèse — projet terminé (15/12/2026)

**Ce qui a changé pour les commerciaux (Tom, Benjamin)**
- La Prospection s'ouvre sur « Ma journée » : en retard, aujourd'hui, 7 prochains jours ; bouton « Appelé » pour noter un appel en quelques secondes depuis le téléphone.
- Garde-fous : prochaine action obligatoire, 31 jours maximum sauf « long terme » justifié, résultat obligatoire pour « Fait », 3e report sans échange refusé, motif obligatoire pour un perdu.
- Écran « À mettre à jour » à l'ouverture d'Invest, fermable jusqu'au 3 janvier ; **à partir du lundi 4 janvier 2027, Invest reste fermé tant qu'il reste un prospect en retard ou sans suite** (consultation d'urgence en lecture seule, journalisée).
- Rappel chaque jour ouvré à 7h30 par e-mail (et notification une fois activée sur le téléphone).
- Source « Fluidify » retirée pour les nouveaux prospects et clients ; conseiller et source obligatoires.

**Ce qui a changé pour la direction**
- Tableau « Discipline CRM » (admin) : par commercial et par semaine, échanges notés, reports, RDV obtenus, consultations d'urgence ; retards et sans suite du jour.
- Réglage de la date de blocage dans Réglages Invest › Utilisateurs.
- Responsable « Matthieu » unifié en « Matthieu Fumoleau » (36 fiches).

**Chiffres avant / après (base, 15/12/2026)**
- Prospects actifs en retard ou sans suite : 83 au démarrage du projet ; ce soir Tom 62, Benjamin 2, 9 au nom de Matthieu, 12 sans responsable.
- Échanges notés sur 8 semaines : Tom 16, Benjamin 9 ; aucun RDV obtenu enregistré.

**Points en suspens**
- 12 prospects actifs sans responsable : à attribuer (ils ne bloquent personne et personne ne les suit).
- Réattribution d'une partie des prospects de Tom avant le 04/01 (il est en cours de mise à jour).
- Notifications jamais essayées sur un vrai téléphone ; à activer par Tom et Benjamin.
- Limites connues : blocage d'écran seulement ; date de blocage modifiable techniquement par tout collaborateur de bureau ; pas de compte « direction » ; retards des semaines passées non mesurables.
- Mélange tutoiement / vouvoiement dans le panneau des notifications Invest.

**Entrées ajoutées dans `src/Renovation/journalMaj.js`**
- Prospection : les colonnes « Signé » et « Perdu » peuvent être masquées
- Prospection : remise à plat des retards, prochaine action obligatoire et motif de perte
- Prospection : Fluidify n'est plus proposé comme source, conseiller et source obligatoires
- CRM Clients : Fluidify n'est plus proposé comme source d'un nouveau client
- Prospection : garde-fous contre les relances repoussées sans rien faire
- Prospection : écran « À mettre à jour » pour les commerciaux
- Prospection : « Ma journée » et saisie rapide d'un appel
- Prospection : rappel du matin des commerciaux
- Invest : activer les notifications sur son téléphone pour recevoir le rappel du matin
- Invest : à partir du 4 janvier 2027, un commercial doit mettre à jour ses prospects en retard avant d'accéder à la partie Invest
- Invest : tableau « Discipline CRM »

### Tâche 6 — en ligne (15/12/2026, demande de fusion #711)

- Bouton « Discipline CRM » dans la Prospection, rôle admin seulement (Matthieu, Camille, François, Loris). Aucun changement d'accès.
- Colonnes : échanges notés, reports (règle de la tâche 2), RDV obtenus (aller-retour annulé dans la semaine non compté), consultations d'urgence (non mesurable avant le 15/12), en retard / sans suite (aujourd'hui seulement, même liste que « À mettre à jour »).
- Tableau réel présenté à Matthieu dans la conversation. Conflit avec main résolu (vérifications 28 et 13 OK). Contrôles verts, déploiement terminé, application s'ouvre (200).

### Tâche 3b — en ligne (15/12/2026, demande de fusion #708, validée par Matthieu)

- À partir du 04/01/2027 (réglable : Réglages Invest › Utilisateurs › « Blocage des commerciaux », clé `planning_config.invest_blocage_commerciaux`), un commercial avec au moins un prospect en retard ou sans suite ne voit que l'écran « À mettre à jour » (sans « Plus tard ») ; Invest se rouvre dès que la liste est vide. Rénovation jamais bloquée ; autres rôles jamais bloqués.
- Liste invérifiable → Invest reste fermé, avec explication, « Réessayer » et consultation d'urgence.
- Consultation d'urgence : motif obligatoire, journalisée avant ouverture, fiche en lecture seule, nombre illimité.
- Migration appliquée (version 20261215164444 ; fichier 20261215170000) : table `invest_consultations_urgence` — écriture par le commercial à son nom, lecture admin/super_admin/direction, `profero_collaborateurs_seulement` vérifiée ; réglage initialisé à 2027-01-04. Contrôles verts, déploiement terminé, application s'ouvre (200).
- Limites connues (dites à Matthieu) : blocage d'écran seulement ; `planning_config` modifiable par tout collaborateur de bureau (donc la date) ; aucun compte « direction » aujourd'hui.
- Le module partagé `_partage/prospectionSuivi.mjs` a reçu des ajouts : la fonction `invest-rappel-matin` déployée garde l'ancienne version (comportement identique pour le rappel).

### Tâche 5b — en ligne (15/12/2026, demande de fusion #706)

- Bannière dans « Ma journée » (commerciaux) « Active les notifications pour recevoir ton rappel du matin », avec un message distinct par obstacle (iPhone sans application installée, navigateur incompatible, autorisation refusée, serveur indisponible, appareil désinscrit). Bouton téléphone permanent à côté de la cloche Invest (tous rôles sauf ouvrier).
- Mécanisme d'abonnement de « Mon profil » Rénovation réutilisé (extrait en `useNotificationsAppareil`). `push-abonnement` accepte un commercial (refuse seulement non connecté, non collaborateur, ouvrier) : aucun changement d'accès.
- Vérification `verif-invest-notifications` (19 contrôles). Contrôles GitHub verts, déploiement terminé, application s'ouvre (200).
- Points ouverts : jamais essayé sur un vrai téléphone ; tutoiement (Invest) et vouvoiement (messages repris de « Mon profil ») mélangés dans le panneau.

### Tâche 5 — en ligne (15/12/2026, demande de fusion #701)

- Rappel chaque jour ouvré à 7h30 (Paris) aux commerciaux actifs : nombre d'actions du jour et de prospects en retard, mêmes chiffres que « Ma journée » (module de règles partagé entre l'écran et le serveur). Rien si 0 et 0 ; rien en cas d'erreur de lecture ; un seul rappel par jour.
- Correctif CI : le nouvel envoi classé « interne » dans `verif-email-client-modele`.
- Fonction Edge `invest-rappel-matin` déployée (version 1, contenu vérifié identique au dépôt). Migration additive appliquée (version enregistrée 20261215143340 ; fichier du dépôt 20261215150000) : table `invest_rappels_matin` (policy `profero_collaborateurs_seulement` vérifiée), tâche planifiée `30 5,6 * * 1-5` UTC. Application : s'ouvre (200).
- Essai à blanc sur la vraie base pour le 16/12 : Benjamin 2 actions / 2 en retard ; Tom 1 action / 63 en retard. E-mail configuré ; notification configurée mais 0 appareil pour les deux → tâche 5b.
- Premier vrai envoi : mercredi 16/12/2026 à 7h30.

### Tâche 4 — en ligne (15/12/2026, demande de fusion #699)

- Un commercial arrive sur « Ma journée » : ses prospects actifs en trois blocs (En retard — y compris sans suite —, Aujourd'hui — action ou RDV du jour —, À venir 7 jours), un prospect dans un seul bloc, tri par score de transformation.
- Bouton « Appelé » : résultat obligatoire, note facultative, suite obligatoire (garde-fous de la tâche 2 : 31 jours max hors long terme, répondeur = report, refusé au 3e). « RDV pris » propose de passer l'étape en RDV ; « Pas intéressé » propose « Classer perdu » avec motif. L'historique enregistre une entrée de type « appel ». Aucun nouveau chemin d'écriture.
- Admin / direction : page toujours sur le Pipeline, « Ma journée » disponible avec sélecteur « Voir la journée de ».
- Choix fait sans Matthieu : recherche et filtres rapides masqués dans « Ma journée » (ils n'agissent pas sur cette vue).
- Aucun changement d'accès, de base ni de rôle. Vérification `verif-invest-prospection-suivi` : 34 contrôles (8 nouveaux). Tous les contrôles GitHub verts, déploiement terminé.
- Pas encore essayé dans l'application réelle par un commercial.

### Tâche 3a — en ligne (15/12/2026, demande de fusion #697)

- Un commercial (rôle « commercial ») qui ouvre la partie Invest arrive sur la
  Prospection ; s'il est responsable de prospects actifs en retard (dès le
  lendemain de la date prévue) ou sans suite, l'écran « À mettre à jour —
  1 / n » s'ouvre : explication en tête, mêmes actions que la remise à plat
  (reporter, fait + résultat, perdu), **pas de « Passer »**, bouton « Plus
  tard » (période d'essai) et mention « Bientôt, cet écran devra être terminé
  avant d'accéder à la partie Invest ».
- Fiches du CRM Clients, prospects d'autrui ou sans responsable : hors file.
  Liste non chargée ou nom absent du compte : « vérification impossible… cela
  ne veut pas dire que tout est à jour ».
- Admin, direction, conseiller : aucun changement (vérifié dans les tests).
  Aucun accès modifié.
- Rapprochement responsable ↔ personne déplacé tel quel de la vue « Par
  conseiller » vers le module pur `prospectionSuivi.mjs` (une seule règle).
- 17 contrôles verts (`verif-invest-prospection-suivi` : 26 vérifications) ;
  fusionné ; déploiement terminé. Pas encore essayé dans l'application réelle.

### Tâche 2 — en ligne (15/12/2026, demande de fusion #695)

- Compteur « reports sans échange » (`donnees.suivi.reports_sans_echange`,
  colonne jsonb existante, aucune migration) : +1 à chaque report (remise à
  plat ; fiche qui repousse une date existante sans changer d'étape ;
  « Fait » avec résultat « Répondeur »). Remis à 0 par un échange noté, un
  changement d'étape, ou « Fait » avec un autre résultat. Au 3e report :
  boutons grisés avec la raison écrite ; fiche refusée avec message clair.
- Prochaine action à 31 jours maximum (attribut max + mention « au plus tard
  le … ») sauf « Prospect long terme » avec justification obligatoire
  (`donnees.suivi.long_terme`). Une date lointaine déjà enregistrée n'est pas
  un retard et n'empêche pas de modifier une ancienne fiche.
- « Fait, prochaine étape » : résultat obligatoire (Répondeur, Échange, RDV
  pris, Pas intéressé, Autre), écrit dans l'historique ; « Pas intéressé »
  propose « Classer perdu ».
- `donnees` relu en base avant chaque écriture et fusionné clé par clé
  (corrige au passage un écrasement possible des données complémentaires par
  la copie affichée).
- 17 contrôles verts (`verif-invest-prospection-suivi` : 18 vérifications dont
  9 nouvelles) ; fusionné ; déploiement terminé. Pas encore essayé dans
  l'application réelle.

### Tâche 1c — en ligne (15/12/2026, demande de fusion #694)

- CRM Clients (fenêtre de saisie et fiche client) : « Fluidify » n'est plus
  proposé comme source ; un client existant garde sa source (Fluidify ou hors
  liste), affichée et sélectionnée. Corrigé au passage : une source hors liste
  s'affichait comme le premier choix de la liste dans la fenêtre de
  modification.
- Filtre par source de la liste des clients : propose toujours Fluidify et
  toute source déjà portée, pour retrouver les anciens clients. Statistiques
  par source inchangées (calculées sur les sources réelles).
- Règle ajoutée au module pur `prospectionSources.mjs` ; 5 cas ajoutés à
  `verif-invest-prospection-sources`. Entrée au journal des MAJ.
- Contrôles verts ; fusionné ; déploiement terminé. La demande embarquait aussi
  l'enregistrement de la migration 1b (20261215110725) et le fichier projet.
- Point laissé : un nouveau client a « Autre » comme source par défaut et la
  source n'y est pas obligatoire (comportement antérieur, hors périmètre).

### Tâche 1a — en ligne (15/12/2026, demande de fusion #691)

- Nouveau prospect : « Fluidify » n'est plus proposé comme source ; une fiche
  qui a déjà Fluidify (ou une source hors liste, ex. ancien import) la garde,
  affichée et sélectionnée (avant : une source hors liste s'affichait vide).
- Création refusée sans conseiller ou sans source, avec un message qui dit quoi
  remplir (bloc « Identité & contact »). Fiches existantes et import en masse
  non bloqués. Conseiller pré-rempli à la création.
- Règles : module pur `prospectionSources.mjs` ; contrôle
  `verif-invest-prospection-sources` ; `verif-passerelles-lot1` adapté (il
  cherchait l'ancienne liste dans la page). Entrée au journal des MAJ.
- 18 contrôles verts ; fusionné ; déploiement terminé (Vercel « completed »).
- Incident sans effet : le fichier de migration de 1b avait été embarqué par
  erreur dans la branche, puis retiré par un second commit avant fusion.

### Tâche 1b — en ligne (15/12/2026)

Le responsable « Matthieu » des prospects est devenu « Matthieu Fumoleau ».

- Vérifié avant : 14 lignes attendues (4 visibles, 10 supprimées) ; essai
  dans une transaction annulée : 14 sauvegardées, 0 « Matthieu » restant ;
  la base est revenue à l'état initial après l'essai.
- Appliqué : migration `20261215110725_invest_prospects_responsable_unifie`
  (enregistrée comme appliquée).
- Vérifié après : 0 « Matthieu » ; 36 « Matthieu Fumoleau » (22 + 14) ;
  **14 lignes** dans la sauvegarde `sauvegarde_20261215_invest_prospects_responsable`,
  protégée par `profero_collaborateurs_seulement`.
- Retour arrière : écrit en tête du fichier de migration.
