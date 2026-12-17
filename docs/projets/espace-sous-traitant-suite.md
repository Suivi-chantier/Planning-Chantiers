# Projet : espace sous-traitant, suite

Projet ouvert par Claude le 17/12/2026 pour regrouper quatre demandes de
François sur l'espace sous-traitant (suite du projet terminé
`chantiers-sous-traites.md`). Sections de François rédigées d'après ses
messages du 17/12/2026, qui valent accord pour chaque demande.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

1. L'espace sous-traitant a le même style que les pages Rénovation (héro en
   haut, cartes, boutons), avec le logo du groupe Profero.
2. Le sous-traitant n'envoie pas un compte rendu par jour mais un par
   semaine, en fin de semaine.
3. Quand un sous-traitant dépose une facture, Profero est prévenu par une
   notification.
4. Le contrat de sous-traitance que Profero réalise est déposé sur le chantier
   et visible par le sous-traitant dans son espace.

## Règles et invariants

- Le sous-traitant ne voit toujours aucun prix Profero ni aucune donnée d'un
  autre chantier ; il ne voit que ses chantiers.
- Rien ne change pour les collaborateurs en dehors de ces quatre points.
- Les comptes rendus déjà envoyés restent lisibles.

## Hors périmètre

- Signature électronique du contrat.
- Marges, Bilan, production (projet `production-sous-traitee-a-part.md`).

## Description des étapes

1. Refonte visuelle de l'espace sous-traitant.
2. Compte rendu de la semaine à la place du compte rendu de la journée.
3. Notification à l'arrivée d'une facture déposée par un sous-traitant.
4. Contrat de sous-traitance : dépôt sur la fiche chantier, consultation par
   le sous-traitant.

## Validation automatique

(vide : règle par défaut de CLAUDE.md. Toute ouverture d'un fichier ou d'une
donnée au sous-traitant est une modification de droits : arrêt obligatoire.)

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Refonte visuelle de l'espace sous-traitant (héro, logo du groupe, style Rénovation) | en ligne | Auto (visuel seul) | Contrôles verts, écran conforme au style Rénovation | #801 |
| 2 | Compte rendu de la semaine (choix de la semaine en cours ou précédente ; affichage « Semaine du … au … » côté bureau ; anciens comptes rendus lisibles) | en ligne (#802) | Auto ; arrêt si la fonction protégée doit changer | Un compte rendu par semaine, anciens visibles | #802 |
| 3 | Notification aux administrateurs quand une facture déposée par un sous-traitant arrive dans « À attribuer » | en cours | Auto ; déploiement de fonction serveur vérifié | Notification reçue lors d'un dépôt (essai) | #805 |
| 4 | Contrat de sous-traitance : dépôt sur la fiche chantier (bloc Exécution), consultation par le sous-traitant dans son espace | à faire | **Arrêt** : ouverture d'un fichier au sous-traitant (droits) | Le sous-traitant ouvre son contrat, et seulement le sien | — |

## Journal des décisions

- 17/12/2026 — Projet ouvert : demandes de François du 17/12 (style, compte
  rendu hebdomadaire, notification des factures, contrat visible). Tâches 2 à
  4 attendent la tâche 1 (mêmes écrans).
- 17/12/2026 — Tâche 2 : compte rendu de la semaine stocké SANS modifier la
  base (date_jour = lundi de la semaine choisie, dans les bornes de la
  fonction existante). Critère ancien / nouveau : « Semaine du … » seulement
  pour un lundi ≥ 07/12/2026 ; la base ne contenait aucun compte rendu au
  17/12/2026 (lecture seule), donc aucun risque de mal présenter un ancien.
- 17/12/2026 — Tâche 3 : canal existant réutilisé, aucun nouveau système.
  Nouveau type F3 « Facture déposée par un sous-traitant » au catalogue des
  notifications (cloche + téléphone, préférence, silence, interrupteur),
  destinataires IMPOSÉS administrateurs (seuls à voir « À attribuer » :
  RapprochementFactures, estAdmin = rôle admin). Envoi par send-push (mode
  serveur) depuis sous-traitant-depot, après la confirmation réussie, avec la
  clé service_role déjà présente : la fonction protégée
  sous_traitant_confirmer_depot n'est PAS modifiée. Migration nécessaire
  (contrôle de type de notifications élargi à F3, sans réécriture) : préparée,
  non appliquée par le sous-agent ; déploiement des fonctions laissé à la
  session principale.

## Comptes rendus

### Tâche 3 — notification à l'arrivée d'une facture (#805, en cours)

- Quand une facture déposée par un sous-traitant entre dans « À attribuer »,
  les administrateurs reçoivent : titre « Nouvelle facture de <sous-traitant>
  — <chantier> », texte « Déposée dans son espace sous-traitant. Montant pas
  encore lu : à lire et attribuer dans Rapprochement factures › À
  attribuer. » Aucun montant. Toucher la notification ouvre Rapprochement
  factures, onglet « À attribuer ».
- Canal : type F3 du catalogue existant, via send-push → cloche + téléphone
  (si activé dans « Mon profil »), préférence personnelle, plage de silence,
  interrupteur général (allumé en base au 17/12/2026, lecture seule ; F3
  absent des réglages enregistrés → actif, admin, par défaut). Une
  notification par facture (clé F3-<ligne À attribuer>).
- Destinataires : administrateurs actifs rattachés à la Rénovation avec un
  compte de connexion (base au 17/12/2026 : 4 administrateurs actifs).
  Rôles imposés : un autre rôle coché à la main est retiré.
- Déclenchement : fonction serveur sous-traitant-depot, après la
  confirmation réussie d'une facture (photo, document, refus, doublon : rien).
  Jamais bloquant : un échec est journalisé, le dépôt reste reçu. Lecture
  seule (dépôt, nom du fournisseur, nom du chantier).
- Migration 20261217120000_notification_facture_sous_traitant.sql (NON
  appliquée) : contrôle de type de notifications élargi à F3 (drop + add du
  même contrôle, liste plus large ; aucune ligne réécrite, aucune policy,
  aucun droit, aucune fonction). Retour arrière :
  sql/202612_notification_facture_sous_traitant_rollback.sql.
- À déployer, dans l'ordre, APRÈS la migration : send-push,
  notifications-boite, notifications-pilotage (catalogue partagé
  _partage/notificationsPushV1.mjs), puis sous-traitant-depot (index.ts,
  notification.ts, notificationFacture.mjs, regles.mjs ; verify_jwt = true
  pour les quatre).
- Droits : aucun changement (ni policy, ni SECURITY DEFINER, ni access.js).
- Vérification : nouvelle étape verif-notification-facture-sous-traitant
  (rapides-3) ; verif-notifications-push et verif-securite-alertes adaptés à
  F3. Journal des MAJ : « Une notification quand un sous-traitant dépose une
  facture » (17/12/2026, nouveauté).
- Reste à faire : appliquer la migration, déployer, essai réel d'un dépôt
  (preuve de réussite du tableau).

### Tâche 2 — compte rendu de la semaine (#802, en ligne)

- Espace sous-traitant : « Compte rendu de la journée » devient « Compte
  rendu de la semaine » ; choix « Cette semaine » / « Semaine dernière »
  (« Semaine du lun. 14/12 au ven. 18/12/2026 ») ; texte « Ce qui a été fait
  cette semaine, ce qui bloque » ; photos inchangées. Si un compte rendu a déjà
  été envoyé pour la semaine choisie, l'écran le dit, sans bloquer un
  complément.
- Historique du sous-traitant et bloc « Envois du sous-traitant » de la fiche
  chantier : « Semaine du … au … », ou « Journée du … » pour un ancien.
- Base inchangée : date_jour = lundi de la semaine choisie (toujours entre
  aujourd'hui − 13 j et aujourd'hui, bornes de la fonction : − 31 j à
  aujourd'hui). Logique dans src/SousTraitant/semaineCompteRendu.mjs (pur).
- Critère ancien / nouveau : lundi ≥ 07/12/2026. Base au 17/12/2026 7 h
  (lecture seule) : 0 compte rendu. Limite connue : un écran resté ouvert sur
  l'ancienne version pourrait encore envoyer un compte rendu journalier daté
  d'un lundi, qui s'afficherait comme hebdomadaire.
- Vérifications (verif-envois-sous-traitant, étape existante) : C2 adapté
  (nouveaux champs de lecture), A8 complété (la fonction accepte les deux
  lundis proposés), C6 nouveau (lundi, dimanche, changement d'année, chaque
  jour 2026-2028, libellés, « déjà envoyé », écrans, journal).
- Journal des MAJ : « Espace sous-traitant : un compte rendu par semaine au
  lieu d'un par jour » (17/12/2026, amélioration).
