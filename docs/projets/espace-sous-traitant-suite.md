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
| 3 | Notification aux administrateurs quand une facture déposée par un sous-traitant arrive dans « À attribuer » | en ligne (#805) | Auto ; déploiement de fonction serveur vérifié | Notification reçue lors d'un dépôt (essai) | #805 |
| 4 | Contrat de sous-traitance : dépôt sur la fiche chantier (bloc Exécution), consultation par le sous-traitant dans son espace | en ligne (#811), accord de François du 17/12 | **Arrêt** : ouverture d'un fichier au sous-traitant (droits) | Le sous-traitant ouvre son contrat, et seulement le sien | #811 (brouillon) |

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
- 17/12/2026 — Tâche 4 : fichier rangé comme le devis du sous-traitant
  (chantier-documents, fiche dans `donnees`), sans nouvelle colonne. Accès du
  sous-traitant par UNE nouvelle fonction protégée en lecture seule
  (sous_traitant_contrat_chantier) plutôt qu'en redéfinissant
  sous_traitant_chantier (moins de surface touchée) ; fichier servi par la
  fonction serveur existante sous-traitant-depot (action « contrat_url »,
  adresse signée de 5 minutes), aucun bucket ouvert. Arrêt : changement de
  droits, question posée à François (#811 en brouillon).

- 17/12/2026 — Réponse de François à la question de la tâche 4 : « Oui,
  applique ». Migration appliquée (20261217100548), vérifiée : SECURITY
  DEFINER, propriétaire postgres, search_path vide, aucun droit anon.

## Comptes rendus

### Tâche 4 — contrat de sous-traitance (#811, en attente de François)

Rien n'est appliqué ni déployé : la demande de fusion #811 est en brouillon.

- **Bureau** (aucun changement de droits) : fiche chantier, bloc « Exécution »
  d'un chantier sous-traité, nouvelle partie « Contrat de sous-traitance » :
  « Déposer le contrat (PDF) », « Ouvrir / télécharger », « Remplacer le
  contrat ». Même mécanique que le devis du sous-traitant, mise en commun
  (dépôt, ouverture, ligne du fichier, bouton) : bucket privé
  chantier-documents, dossier `sous-traitance-contrat/<chantier>/`, fiche dans
  le chantier (clé `contrat_sous_traitance` de `donnees`, aucune colonne).
  PDF seulement, aucune lecture de montant.
- **Sous-traitant** : sur la fiche de son chantier, carte « Votre contrat de
  sous-traitance » avec « Ouvrir le contrat » ; « Le contrat n'a pas encore
  été déposé par Profero » s'il n'y en a pas ; « Bientôt disponible » tant
  que la base ou la fonction serveur ne sont pas à jour (jamais « pas de
  contrat » à la place). L'adresse d'ouverture ne vaut que 5 minutes.
- **Audit des droits** :
  - Créée (seul objet) : `public.sous_traitant_contrat_chantier(text)`,
    SECURITY DEFINER, propriétaire postgres, stable (lecture seule), search_path
    vide. Commence par `sous_traitant_fournisseur_id()` (compte sous-traitant
    actif, fiche marquée sous-traitant, ni collaborateur ni client) → 42501
    sinon. Lit seulement `chantiers` (id, sous_traitant_id, mode_execution, et
    la seule clé `donnees.contrat_sous_traitance`) pour SON chantier en mode
    sous-traité ; chantier d'un autre, interne ou inconnu → rien. Ne rend le
    chemin que s'il est un fichier direct de `sous-traitance-contrat/<ce
    chantier>/` (sinon « à vérifier par Profero », sans chemin) : un chemin
    glissé vers le devis ou vers le contrat d'un autre chantier n'est jamais
    rendu. Réponse : disponible, état, nom du fichier, date de dépôt, chemin ;
    aucun prix, aucun montant, ni le nom de la personne qui a déposé.
  - Droits : `revoke all … from public, anon` ; `grant execute … to
    authenticated`. Aucune écriture, aucune table, colonne, policy, bucket ni
    règle Storage ; rien dans invest_dossier_etapes ; `sous_traitant_chantier`
    n'est pas redéfinie (un booléen « contrat_disponible » y aurait demandé de
    recopier toute la fonction protégée : écarté, la nouvelle fonction suffit).
  - Fonction serveur `sous-traitant-depot`, nouvelle action « contrat_url » :
    jeton vérifié, puis la fonction ci-dessus appelée AVEC LE JETON du
    sous-traitant, chemin revérifié, et seulement alors une adresse signée de
    5 minutes (service_role) vers ce seul fichier du bucket chantier-documents.
    Aucun chemin ni bucket lu dans la requête.
  - Le bucket chantier-documents reste fermé au sous-traitant (policy
    restrictive inchangée).
- **À appliquer, dans l'ordre, après accord** : 1) migration
  `supabase/migrations/20261217100548_sous_traitant_contrat.sql` (numéro
  provisoire) ; 2) déploiement de `sous-traitant-depot` (index.ts, regles.mjs,
  notification.ts, notificationFacture.mjs ; verify_jwt = true) ; 3) fusion de
  #811. Retour arrière : `sql/202612_sous_traitant_contrat_rollback.sql`.
- **Vérification** : nouvelle étape `verif-contrat-sous-traitance` (lot base
  embarquée 4/7, PGlite, exemple issu des tests, données fictives) : chemin de
  SON contrat seulement, collègue de la même entreprise aussi ; 42501 pour
  admin, conducteur, ouvrier, client Invest, compte sans rôle, sous-traitant
  désactivé ou fiche démarquée ; rien pour le chantier d'un autre ou un
  chantier interne ; aucune voie vers le devis (5 chemins piégés) ; même règle
  de dossier au bureau, en base et dans la fonction serveur ; audit de la
  fonction ; retour arrière. `verif-espace-sous-traitant` adapté (imports).
- **Non vérifié** : aucun essai sur la vraie base ni avec un vrai compte
  sous-traitant (rien n'est appliqué) ; ouverture réelle du PDF sur téléphone.
- Journal des MAJ : « Contrat de sous-traitance : déposé sur la fiche
  chantier, consultable par le sous-traitant » (17/12/2026, nouveauté).
- **Question à François** : « J'ouvre au sous-traitant la lecture de son
  contrat de sous-traitance, uniquement celui de ses chantiers (jamais le devis
  ni un autre document) ? » — oui / non.

### Tâche 3 — notification à l'arrivée d'une facture (#805, en ligne)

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
- Migration 20261217091513_notification_facture_sous_traitant.sql (NON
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

## Synthèse de fin de projet (17/12/2026)

Les quatre tâches sont en ligne (#801, #802, #805, #811).

**Pour le sous-traitant**
- Son espace a le style des pages Rénovation : héro sombre en haut avec le
  logo du groupe Profero, cartes blanches, statuts en couleur.
- Il envoie un compte rendu par semaine (semaine en cours ou précédente), avec
  ses photos.
- Il ouvre son contrat de sous-traitance depuis la fiche de son chantier, et
  seulement le sien (lien valable 5 minutes).

**Pour le bureau et la direction**
- Les administrateurs reçoivent une notification (cloche de l'application et
  téléphone si activé) à chaque facture déposée par un sous-traitant ; elle
  ouvre Rapprochement factures › À attribuer.
- Le bloc « Exécution » d'un chantier sous-traité permet de déposer, ouvrir et
  remplacer le contrat de sous-traitance (PDF).
- Le bloc « Envois du sous-traitant » affiche les comptes rendus « Semaine du
  … au … ».

**Base et droits**
- Migration `20261217091513_notification_facture_sous_traitant` : type de
  notification F3 ajouté (aucune ligne touchée).
- Migration `20261217100548_sous_traitant_contrat` (accord de François) :
  fonction protégée en lecture seule `sous_traitant_contrat_chantier`, le
  sous-traitant n'obtient que le contrat de ses chantiers.
- Fonctions serveur redéployées : send-push, notifications-boite,
  notifications-pilotage, sous-traitant-depot.

**Chiffres** : aucun chiffre financier touché.

**Points en suspens**
- Rien n'a encore été essayé avec un vrai dépôt : premier compte rendu, première
  facture (notification) et premier contrat de NOVACAZA serviront de test.

**Entrées ajoutées dans le journal des mises à jour**
- Espace sous-traitant : même présentation que la Rénovation, avec le logo du groupe Profero
- Espace sous-traitant : un compte rendu par semaine au lieu d'un par jour
- Une notification quand un sous-traitant dépose une facture
- Contrat de sous-traitance : déposé sur la fiche chantier, consultable par le sous-traitant
