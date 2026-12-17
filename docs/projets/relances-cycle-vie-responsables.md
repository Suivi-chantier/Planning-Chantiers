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
| 3 | Relance phasage : type `phasage`, référence = date de début du chantier moins le délai réglé, terminée quand « Phasage créé » est validé ; « relance impossible : date de début inconnue » visible | en cours | Auto | Simulation sur les vrais chantiers recopiée dans le compte rendu | — |
| 4 | Notification téléphone : nouveau type de notification « Relance cycle de vie », ciblage par personne dans le moteur `send-push`, envoi groupé (une notification par personne et par jour, qui liste les chantiers), même anti-doublon que l'e-mail | à faire | Auto (migration additive éventuelle vérifiée) | La notification apparaît dans la cloche du destinataire ; aucun doublon avec l'e-mail | — |
| 5 | Simulation 7 jours par personne (aucun envoi), puis allumage par François | à faire | **Arrêt** : François allume l'interrupteur | Tableau par personne dans le compte rendu | — |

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
