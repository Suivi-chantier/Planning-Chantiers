# Projet : Relances du cycle de vie vers un responsable par étape

Cahier rédigé le 17/12/2026 par Claude à partir de la demande de François et
de ses réponses (même jour). Validé par François le 17/12/2026
(« Oui, lance le projet »).
Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Quand une étape du cycle de vie d'un chantier (pages Opérations et Chantiers)
n'est pas validée à temps, la personne responsable de ce type d'étape est
prévenue, par une notification sur son téléphone et par e-mail, jusqu'à ce que
l'étape soit validée :

- **Devis** → Loris : devis envoyé et toujours pas signé.
- **Facturation** → Camille :
  - devis signé mais aucune facture d'acompte émise ;
  - facture d'acompte émise et pas encore réglée ;
  - réception faite mais facture de solde pas émise, ou émise et pas réglée.
- **Phasage** → François : chantier dont la date de début approche et dont
  l'étape « Phasage créé » n'est pas validée.

Le responsable de chaque famille (Devis, Facturation, Phasage) se change dans
Réglages → Relances, sans passer par un développeur.

## Règles et invariants

1. **Aucune détection réécrite.** L'état « validé / pas validé » d'une étape
   vient du module du cycle de vie (`cycleVie.mjs`), le même que la fiche
   chantier. L'acompte vient de `etatAcompteChantier`, le solde de l'étape
   « Facture de solde ». L'écran et les relances disent toujours la même chose.
2. **Une relance par semaine au plus**, par chantier et par étape, jamais deux
   fois la même (anti-doublon déjà en place dans `relancesCycleVie.mjs`).
   Notification et e-mail partent ensemble, une seule fois.
3. **Une impossibilité reste visible.** Pas de responsable réglé, compte
   inactif, adresse introuvable, chantier sans date de début : la fiche
   chantier l'affiche (« relance impossible : … »), on ne fait pas comme si
   tout allait bien.
4. **Aucune relance** pour un chantier perdu ou archivé.
5. **L'interrupteur reste maître.** Relances éteintes dans les Réglages =
   rien ne part (ni notification ni e-mail). Aujourd'hui, l'interrupteur n'a
   jamais été allumé (aucune relance envoyée à ce jour).
6. Pas de notification au rôle `ouvrier` (règle du projet notifications push).

## Hors périmètre

- Les autres étapes du cycle de vie (visites, plans techniques, fiche
  sécurité, réception…) : pas de relance dans ce projet.
- Les factures de situation intermédiaires.
- Toute relance envoyée au client : ces relances sont internes.

## Description des étapes

1. **Responsables par famille** : Réglages → Relances propose trois listes
   (Devis, Facturation, Phasage) pré-remplies avec Loris, Camille et François.
   Les relances devis / acompte existantes partent vers ce responsable au lieu
   du chargé d'affaires. La fiche chantier affiche le destinataire.
2. **Nouvelles relances facturation** : acompte pas facturé (X jours après
   « Devis signé »), solde pas émis (X jours après « Réception + PV »), solde
   pas réglé (X jours après émission).
3. **Relance phasage** : X jours avant la date de début du chantier si
   « Phasage créé » n'est pas validé, puis chaque semaine.
4. **Notification sur le téléphone** en plus de l'e-mail : un nouveau type de
   notification dans Réglages → Notifications, ciblé sur la personne (et non
   un rôle), visible dans la cloche de l'application.
5. **Simulation puis allumage** : tableau « qui aurait reçu quoi » sur les
   vrais chantiers (aucun envoi), puis François allume l'interrupteur.

## Validation automatique

Règle par défaut de `CLAUDE.md`. L'allumage de l'interrupteur est fait par
François lui-même après la simulation.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Responsables par famille : réglage `relances_cycle_vie.responsables` (Devis / Facturation / Phasage → identifiant d'utilisateur), écran Réglages → Relances avec trois listes, `relancesCycleVie.mjs` adresse les relances devis / acompte au responsable de la famille, message « relance impossible » si personne n'est réglé ou compte inactif ; tâche planifiée et fiche chantier suivent ; `verif-*` branché ; entrée `journalMaj.js` | en ligne | Auto (pas de migration : réglage dans `planning_config`) | Contrôles verts ; la fiche chantier affiche « Relance devis → Loris Bessonneau » | [n°820](https://github.com/Suivi-chantier/Planning-Chantiers/pull/820) (fusionnée le 17/12) |
| 2 | Relances facturation : types `acompte_non_facture` (référence « Devis signé »), `solde_non_emis` (référence « Réception + PV »), `solde_non_regle` (référence émission de la facture de solde), mêmes règles de délai / semaine / anti-doublon, e-mails dédiés ; étapes visibles sur la fiche chantier | en ligne | Auto | Simulation sur les vrais chantiers (aucun envoi) recopiée dans le compte rendu | [n°828](https://github.com/Suivi-chantier/Planning-Chantiers/pull/828) (fusionnée le 17/12) |
| 3 | Relance phasage : type `phasage`, référence = date de début du chantier moins le délai réglé, terminée quand « Phasage créé » est validé ; « relance impossible : date de début inconnue » visible | en ligne | Auto | Simulation sur les vrais chantiers recopiée dans le compte rendu | [n°836](https://github.com/Suivi-chantier/Planning-Chantiers/pull/836) (fusionnée le 17/12) |
| 4 | Notification téléphone : nouveau type de notification « Relance cycle de vie », ciblage par personne dans le moteur `send-push`, envoi groupé (une notification par personne et par jour, qui liste les chantiers), même anti-doublon que l'e-mail | en ligne | Auto (migration additive éventuelle vérifiée) | La notification apparaît dans la cloche du destinataire ; aucun doublon avec l'e-mail | [n°840](https://github.com/Suivi-chantier/Planning-Chantiers/pull/840) (fusionnée le 17/12) |
| 6 | Étape « Facture de solde » : voir aussi les factures ProGBat rattachées à l'échéance « solde » (aujourd'hui seules les factures saisies à la main comptent), même règle pour la fiche et la relance ; à faire AVANT la tâche 5 | en ligne | Auto | Simulation sur les vrais chantiers : un solde émis dans ProGBat compte comme émis sur la fiche et dans la relance | [n°842](https://github.com/Suivi-chantier/Planning-Chantiers/pull/842) (fusionnée le 17/12) |
| 7 | Relance phasage : quand le phasage n'a aucune date, date de début = premier jour où le chantier est posé au planning (cases remplies de `planning_cells`), date du phasage prioritaire, même calcul fiche et tâche planifiée ; à faire AVANT la tâche 5 | en ligne | Auto | Simulation avant / après sur les vrais chantiers | [n°841](https://github.com/Suivi-chantier/Planning-Chantiers/pull/841) (fusionnée le 17/12) |
| 8 | Règle des 7 jours pour tous les types de relance : jamais deux relances du même chantier et du même type à moins de 7 jours (auparavant seulement pour le phasage) ; date « prochaine le … » affichée en conséquence | en ligne | Auto | Re-simulation sur les vrais chantiers : plus aucun doublon à moins de 7 jours | [n°852](https://github.com/Suivi-chantier/Planning-Chantiers/pull/852) (fusionnée le 17/12) |
| 5 | Simulation 7 jours par personne (aucun envoi), puis allumage par François | en ligne | **Arrêt** : François allume l'interrupteur | Tableau par personne dans le compte rendu | — (allumé le 17/12, premier passage réel le 18/12) |

## Journal des décisions

**17/12/2026 — Demande de François et réponses.** Canal : notification +
e-mail. Facturation : acompte pas facturé, acompte non encaissé, facture de
solde. Phasage : relance avant le début du chantier. Destinataire : une
personne fixe par famille, réglable. Constat sur la base : Loris Bessonneau,
Camille Landais et François Huet sont actifs (rôle admin, adresse e-mail
réelle) ; le réglage des relances n'existe pas encore (donc éteint) et aucune
relance n'a jamais été envoyée.

**17/12/2026 — Feu vert de François.** « Oui, lance le projet » : le cahier
et le découpage en 5 tâches sont validés tels quels. Démarrage par la tâche 1.

**17/12/2026 — Tâche 1, décisions prises pendant la réalisation.**
- Les noms des responsables sont aussi enregistrés dans le réglage
  (`responsables_noms`) : un compte non admin ne lit que sa propre fiche
  utilisateur, il ne verrait pas sinon « → Loris Bessonneau » sur la fiche
  chantier. La tâche planifiée revérifie le compte avant tout envoi.
- Plus aucun repli sur le chargé d'affaires : sans responsable réglé, la
  relance est « impossible » (affiché). Un responsable de rôle ouvrier est
  aussi « impossible » (règle 6).
- Tant que rien n'est enregistré, l'écran PROPOSE Loris / Camille / François
  (mention orange « Proposé, pas encore enregistré ») ; cocher l'interrupteur
  enregistre les responsables affichés.
- Deux conflits avec d'autres fusions du jour (journal des mises à jour, liste
  des vérifications) résolus en gardant les deux côtés ; contrôles verts à
  chaque fois.

**17/12/2026 — Tâche 2, décisions prises pendant la réalisation.**
- Pas de nouvelle étape dans le cycle de vie (elle aurait changé les
  compteurs de phases, la déduction de la phase et l'export d'opération) :
  les relances Facturation s'affichent sur les étapes existantes « Relance
  acompte » et « Facture de solde ».
- Dates de référence : date de signature saisie sur « Devis signé », date de
  réception saisie sur « Réception + PV ». Sans date saisie : « relance
  impossible » avec la raison, jamais de date de remplacement.
- Migration : la contrainte sur le type des relances n'acceptait que devis /
  acompte ; remplacée par une contrainte plus large. Table vide (0 ligne
  touchée), essai en transaction annulée concluant, pas de sauvegarde
  nécessaire. Appliquée après la fusion.

**17/12/2026 — Questions à François (non bloquantes, posées dans la
conversation).**
1. L'étape « Facture de solde » ne voit que les factures saisies à la main
   dans l'application, alors que toutes les factures en base viennent de
   ProGBat. Un solde émis dans ProGBat reste « non émis » pour l'étape, et
   donc pour la relance (invariant). Sans effet aujourd'hui (aucune réception
   datée). Proposition : tâche dédiée pour que l'étape voie les factures
   ProGBat. En attente de réponse.
2. Les chantiers « Terminé » restent relancés (seuls perdus / archivés sont
   exclus par le cahier). À confirmer.

**17/12/2026 — Réponses de François.** « Oui ajoute la tâche ProGBat, et
oui relance les terminés. » Tâche 6 ajoutée (étape « Facture de solde » qui
voit les factures ProGBat), menée avant la simulation finale (tâche 5) pour que
celle-ci ne montre pas de relances de solde pour des factures déjà émises. Les
chantiers « Terminé » restent relancés pour acompte / solde impayés.

**17/12/2026 — Tâche 3, décisions prises pendant la réalisation.**
- Date de début = première date prévue des tâches du phasage (la même que le
  « Démarrage prévu » des alertes de la fiche sécurité) ; inconnue = « relance
  impossible », visible sur la fiche.
- Concernés : chantiers Planifié, En cours, En pause ; à l'étude et terminés
  = sans objet (raison affichée) ; perdus / archivés exclus.
- Garde propre au phasage : pas deux relances à moins de 7 jours, même si la
  date de début bouge avec le planning.
- Lien de l'e-mail vers la fiche chantier (pas de lien direct vers la page
  Phasage dans l'application).
- Un contrôle a échoué (règle « le test terminé n'est écrit qu'à un
  endroit ») ; corrigé en reprenant les constantes de statut du module
  commun, comportement inchangé.
- Migration `relances_cycle_vie_type_phasage` : contrainte élargie au type
  phasage, essai en transaction annulée concluant, 0 ligne touchée.

**17/12/2026 — Questions à François sur la relance phasage (non bloquantes,
posées dans la conversation, en attente).**
1. Les chantiers déjà commencés sans phasage complet sont relancés chaque
   semaine (5 chantiers d'une même opération commencés en septembre) : à
   garder, ou seulement avant le début ?
2. À l'étude et terminés exclus de la relance phasage : d'accord ?
3. Chantiers sans aucune date dans leur phasage (7) : prendre à la place le
   premier jour posé au planning (environ 4 en auraient une) ?
Défaut existant signalé (non corrigé) : la fiche rattache parfois à un
chantier le phasage d'un autre chantier au nom ressemblant.

**17/12/2026 — Réponses de François sur la relance phasage.** « Oui relance
chaque semaine, exclus étude et terminés, prends le planning. » Les deux
premiers points étaient déjà le comportement en ligne. Le troisième devient
la tâche 7 (ajoutée au plan, menée avant la tâche 5).

**17/12/2026 — Travail en parallèle, à la demande de François.** « Lance
toutes les tâches qui peuvent être lancées en simultané. » Les tâches 6 et 7,
indépendantes, ont été menées en même temps (une branche et un espace de
travail chacune) pendant la fin de la tâche 4. La tâche 5 reste la dernière :
elle dépend de toutes les autres. Un conflit entre 6 et 7 (contrôle de la
tâche 4 sur la position de son entrée dans le journal des mises à jour) a été
résolu en ne gardant que la vérification de présence.

**17/12/2026 — Tâche 4 : fonctions serveur redéployées.** La notification R1
demandait de redéployer `send-push` (v10 → v11), `notifications-boite`
(v5 → v6) et `notifications-pilotage` (v3 → v4). Avant le déploiement, chaque
fichier en service a été comparé au code de `main` d'avant la fusion :
identique, aucun code hors dépôt écrasé. Après : code en service identique à
`main`. Aucune notification envoyée pendant l'opération.

**17/12/2026 — Chantier « dépôt » passé en Terminé, à la demande de
François.** « DÉPOT n'est pas un vrai chantier, change son statut. » Une
ligne modifiée dans `chantiers` (statut en cours → terminé) ; historique et
jours de planning conservés ; pas archivé (il aurait disparu de partout).
Retour arrière : le remettre « En cours » depuis sa fiche.

**17/12/2026 — Correction d'une information donnée à François.** Après la
tâche 6, il lui a été dit que les « étapes des factures de situation » avaient
le même défaut que le solde. C'est faux : le cycle de vie n'a pas d'étape
pour les situations (seule « Facture de solde » lit une facture). Corrigé dans
la conversation. Point réel à rappeler avant l'allumage : sur 152 factures
ProGBat, 134 ne sont rattachées à aucune échéance ; un solde émis dans ProGBat
mais non rattaché reste « non émis » pour l'étape et la relance.

**17/12/2026 — Tâche 5 : arrêt pour François (allumage).** Simulation
terminée (compte rendu ci-dessous). Question posée : « Vous allumez les
relances dans Réglages → Relances (après avoir cliqué Enregistrer pour les
responsables) ? » Points soumis avant l'allumage : écart de 4 jours possible
entre deux relances Devis / Facturation (la garde des 7 jours n'existe que
pour le phasage) ; une relance d'acompte de 2025 probablement annulée par
avoir à vérifier dans ProGBat ; un devis non signé à confirmer par Loris.

**17/12/2026 — Règle des 7 jours partout, à la demande de François.** « Oui
applique la règle des 7 jours partout. » Tâche 8 ajoutée et mise en ligne
avant l'allumage.

**17/12/2026 — Allumage.** François a indiqué « C'est allumé », mais le réglage
n'était pas en base (enregistrement jamais parvenu, cause non identifiée :
probablement l'ancienne version de l'écran). À sa demande (« Enregistre-le
pour moi »), le réglage `relances_cycle_vie` a été enregistré directement le
17/12 à 17h15 (Paris) : actif, délai 7 jours, Devis = Loris Bessonneau,
Facturation = Camille Landais, Phasage = François Huet ; lu correctement par
le module avant validation.

**18/12/2026 — Constat : horaire réel de la tâche planifiée.** Le créneau
GitHub prévu à 06h15 UTC (07h15 Paris) démarre avec des heures de retard
(constaté sur les 15 derniers jours : de 02h16 à 18h09). Premier passage réel
des relances le 18/12 à 13h38 (Paris). Pas un défaut du projet, mais signalé à
François : le rappel de rapport et le récap du vendredi, qui passent par le
même mécanisme, subissent les mêmes retards.

## Comptes rendus

### Tâche 1 — Responsables par famille (en ligne le 17/12/2026)

Demande de fusion n°820, fusionnée après 18 contrôles verts ; déploiement
terminé, l'application s'ouvre (page de connexion, aucune erreur).
Aucune migration, aucun droit d'accès modifié, rien écrit en base.

- Réglages → Relances : trois listes Devis / Facturation / Phasage (comptes
  actifs hors ouvriers), pré-remplies Loris Bessonneau / Camille Landais /
  François Huet avec la mention « proposé, pas encore enregistré ».
- Fiche chantier, étapes « Relance devis » / « Relance acompte » : le
  destinataire est affiché (« → Loris Bessonneau (responsable Devis) ») ou
  « relance impossible : … » avec la raison.
- Relance acompte → responsable Facturation ; relance devis → responsable
  Devis. Relance phasage : arrive avec la tâche 3.
- Vérification `verif-relances-responsables.mjs` (données fictives) branchée
  dans le lot `rapides-3`. Entrée ajoutée dans `journalMaj.js`.
- État réel : le réglage n'est toujours pas enregistré en base, donc rien ne
  part.

### Tâche 2 — Relances Facturation (en ligne le 17/12/2026)

Demande de fusion n°828, fusionnée après 18 contrôles verts (conflit dans le
journal des mises à jour résolu en gardant les deux entrées). Déploiement
terminé, l'application s'ouvre. Migration
`relances_cycle_vie_types_facturation` appliquée et enregistrée : contrainte
élargie à 5 types, 0 ligne touchée, pas de sauvegarde (table vide).

- Trois relances pour le responsable Facturation : facture d'acompte pas
  émise, facture de solde pas émise, facture de solde pas réglée.
- Visibles sur la fiche chantier (étapes « Relance acompte » et « Facture de
  solde »), avec le destinataire ou « relance impossible : … ».
- Correction au passage : le signalement orange « relance impossible » ne
  s'affichait jamais, y compris pour la tâche 1.
- Vérification `verif-relances-facturation.mjs` (données fictives, lot
  rapides-3). Entrée ajoutée dans `journalMaj.js`.
- Simulation sur les vrais chantiers (requête sur la base, aucun envoi ;
  Loris / Camille / François, 7 jours, interrupteur supposé allumé) :
  94 chantiers non archivés ; 3 e-mails partiraient aujourd'hui (1 devis
  pour Loris, 1 acompte non réglé et 1 acompte pas émis pour Camille) ;
  1 relance de solde « impossible » (réception validée sans date). Le
  détail par chantier est dans la conversation du 17/12.

### Tâche 3 — Relance Phasage (en ligne le 17/12/2026)

Demande de fusion n°836, fusionnée après 18 contrôles verts (un contrôle
rouge corrigé au premier essai). Déploiement terminé, l'application s'ouvre.
Migration `relances_cycle_vie_type_phasage` appliquée et enregistrée
(0 ligne touchée, table vide, pas de sauvegarde nécessaire).

- Relance du responsable Phasage le délai réglé avant la date de début du
  chantier, puis chaque semaine tant que « Phasage créé » n'est pas validé.
- Visible sur la fiche chantier à l'étape « Phasage créé » (destinataire ou
  « relance impossible : date de début du chantier inconnue »).
- Vérification `verif-relances-phasage.mjs` (données fictives, lot
  rapides-3). Entrée ajoutée dans `journalMaj.js`.
- Simulation sur les vrais chantiers (requête sur la base, aucun envoi ;
  mêmes hypothèses) : relance phasage 5 à envoyer, 7 impossibles (pas de date
  au phasage), 57 terminées, 25 sans objet. Tous types confondus, 8 e-mails
  partiraient aujourd'hui (1 Loris, 2 Camille, 5 François). Détail par
  chantier dans la conversation du 17/12.

### Tâche 4 — Notification sur téléphone (en ligne le 17/12/2026)

Demande de fusion n°840, fusionnée après 18 contrôles verts. Migration
`notification_relances_cycle_vie` appliquée (type R1 ajouté à la liste des
types de notification ; 461 notifications existantes toutes acceptées, essai
en transaction annulée concluant). Trois fonctions serveur redéployées (voir
journal). Déploiement de l'application terminé, elle s'ouvre.

- Type de notification R1 « Relances du cycle de vie », envoyé à UNE
  personne (le responsable réglé), jamais à un ouvrier ; interrupteur
  général, préférence personnelle et plage de silence respectés.
- Une notification par personne et par passage de la tâche planifiée, qui
  liste les chantiers relancés ; uniquement pour les e-mails réellement
  partis. Notification en échec = e-mail conservé.
- Vérification `verif-relances-notification.mjs` (données fictives).

### Tâche 7 — Phasage : date du planning (en ligne le 17/12/2026)

Demande de fusion n°841, fusionnée après 17 contrôles verts. Pas de
migration. Simulation sur les vrais chantiers (requête sur la base, aucun
envoi) : relances phasage à envoyer 5 → 8, impossibles 7 → 4 (3 chantiers
datés grâce au planning). Après le passage du chantier « dépôt » en Terminé :
7 à envoyer. Détail par chantier dans la conversation du 17/12.

### Tâche 6 — « Facture de solde » voit les factures ProGBat (en ligne le 17/12/2026)

Demande de fusion n°842, fusionnée après 18 contrôles verts (conflit avec la
tâche 7 résolu). Pas de migration. Une seule fonction fabrique les échéances
vues par les étapes : pour l'échéance solde, une facture ProGBat rattachée
suffit. Facturation non lue = « non lue », jamais « non émise ». Aucun montant
affiché ne change. Simulation sur les vrais chantiers : 1 chantier sur 94 voit
son étape passer à « émise » ; 0 e-mail de relance en plus ou en moins.

### Tâche 5 — Simulation sur 5 jours ouvrés (17/12 → 23/12/2026), arrêt pour François

Données réelles lues en base le 17/12/2026, aucun envoi, aucune écriture ;
code en ligne (tâches 1 à 4, 6 et 7). Hypothèses : interrupteur allumé, délai
7 jours, Devis = Loris, Facturation = Camille, Phasage = François. Journal des
relances simulé jour après jour (anti-doublon).

| Jour | Loris (Devis) | Camille (Facturation) | François (Phasage) |
|---|---|---|---|
| jeu. 17/12 | 1 e-mail / 1 notif. | 2 / 1 | 9 / 1 |
| ven. 18/12 | 0 | 0 | 0 |
| lun. 21/12 | 0 | 2 / 1 | 0 |
| mar. 22/12 | 0 | 0 | 0 |
| mer. 23/12 | 0 | 0 | 0 |
| Total | 1 / 1 | 4 / 2 | 9 / 1 |

- Au plus une notification groupée par personne et par jour ; personne ne
  dépasse 3 notifications par jour en moyenne.
- Phasage : 9 au lieu des 7 attendus : deux chantiers ont été posés au
  planning le 17/12 à la mi-journée (vraie donnée nouvelle), ils deviennent
  datés. Impossibles restants : 2 phasage (ni date au phasage ni planning),
  1 solde (réception validée sans date).
- La tâche planifiée passe à 06h15 UTC, soit 07h15 à Paris en hiver : allumée
  le 17/12 après ce passage, le premier envoi réel aurait lieu le 18/12.
- Détail par chantier dans la conversation du 17/12.

### Tâche 8 — 7 jours minimum entre deux relances, pour tous les types (en ligne le 17/12/2026)

Demande de fusion n°852, fusionnée après 17 contrôles verts (conflit dans le
journal des mises à jour résolu en gardant les deux entrées). Pas de
migration. Déploiement terminé, l'application s'ouvre. Re-simulation sur les
vrais chantiers (mêmes données que la tâche 5, aucun envoi) : premier envoi
le 17/12 → Camille 4 e-mails sur la période avant, 2 après (doublons du lundi
supprimés) ; premier envoi le 18/12 → Loris 2 → 1, Camille 4 → 2. Premier
jour inchangé : 1 Loris, 2 Camille, 9 François.

### Tâche 5 — Premier passage réel (18/12/2026, 13h38 Paris)

Lu en base après le passage : 11 relances, toutes « envoyée », aucun échec.

| Personne | E-mails | Notification (cloche) | Notification téléphone |
|---|---|---|---|
| Loris (Devis) | 1 | 1 | envoyée |
| Camille (Facturation) | 3 | 1 groupée | aucun appareil activé |
| François (Phasage) | 7 | 1 groupée | aucun appareil activé |

Écarts avec la simulation de la veille (1 / 2 / 9), tous dus à des données
réelles modifiées entre-temps, pas au code :
- Facturation +1 : « Devis signé » validé le 18/12 au matin sur un chantier
  sans facture d'acompte → relance « acompte pas émis » légitime.
- Phasage −2 : sur deux chantiers, les cases du planning posées le 17/12 ont
  été vidées (texte planifié effacé) ; sans date au phasage ni case remplie,
  leur relance redevient « impossible » (affichée sur la fiche).

## Synthèse finale du projet

**Ce qui a changé.**
- Direction / bureau : chaque étape à valider du cycle de vie d'un chantier
  a maintenant un responsable, réglable dans Réglages → Relances (Devis →
  Loris, Facturation → Camille, Phasage → François). Le responsable est
  relancé par e-mail et par une notification (cloche de l'application et
  téléphone si activé), au plus une fois tous les 7 jours par chantier et par
  sujet, jusqu'à ce que l'étape soit validée.
- Relances couvertes : devis non signé ; facture d'acompte pas émise ;
  facture d'acompte non réglée ; facture de solde pas émise ; facture de solde
  non réglée ; phasage pas prêt avant le début du chantier (date du phasage,
  sinon premier jour au planning), puis chaque semaine.
- Fiche chantier : chaque relance affiche son destinataire, ou « relance
  impossible : … » avec la raison (pas de date, pas de responsable…).
- L'étape « Facture de solde » voit maintenant les factures ProGBat
  rattachées à l'échéance solde.
- Conducteurs et ouvriers : rien ne change pour eux (aucune notification aux
  ouvriers).

**Chiffres avant / après.** Avant : aucune relance n'était jamais partie
(interrupteur jamais allumé, relances adressées au chargé d'affaires). Après,
premier passage réel : 11 relances (1 Loris, 3 Camille, 7 François). Aucun
montant financier affiché n'a changé (vérifié tâche 6).

**Points en suspens.**
- Acompte d'août 2025 relancé chaque semaine à Camille, probablement annulé
  par avoir dans ProGBat : à vérifier par François.
- 134 des 152 factures ProGBat ne sont rattachées à aucune échéance : un
  solde émis mais non rattaché reste « non émis » pour l'étape et la relance.
- Camille et François n'ont pas activé les notifications sur téléphone
  (profil → « Activer les notifications »).
- Retards importants des tâches planifiées déclenchées par GitHub (voir
  journal du 18/12).
- Rattachement d'un phasage à un chantier par ressemblance de nom (défaut
  existant de la fiche, signalé tâche 3) : non corrigé.

**Entrées ajoutées dans `src/Renovation/journalMaj.js`.**
- « Relances du cycle de vie : un responsable par famille (Devis,
  Facturation, Phasage), réglable dans Réglages → Relances »
- « Relances Facturation : facture d'acompte pas émise, facture de solde pas
  émise ou pas réglée »
- « Relance Phasage : prévenu avant le début d'un chantier dont le phasage
  n'est pas prêt »
- « Relances du cycle de vie : une notification sur le téléphone en plus de
  l'e-mail »
- « Cycle de vie : l'étape « Facture de solde » voit aussi les factures
  ProGBat »
- « Relance Phasage : le planning donne la date de début quand le phasage n'a
  pas de date »
- « Relances par e-mail : jamais deux relances du même sujet à moins de
  7 jours »
