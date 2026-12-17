# Projet : Issue d'un projet client — retour à la recherche ou clôture chez le notaire

Demandes de Matthieu du 17/12/2026 :
1. « Lorsque nous validons un projet pour un client mais que celui-ci n'est pas
   accepté après signature du compromis à cause du financement ou de
   l'urbanisme par exemple, que le dossier revienne à la recherche de projet
   sans date fixée. » Plan en 3 étapes proposé par Claude (geste « Le projet ne
   se fait pas → retour à la recherche », avec modification de la règle de la
   base) et validé : « Oui, lance le projet en 3 étapes ».
2. « Il faut également que nous puissions classer le client / projet comme
   terminé (signature notaire) avec l'acte en archive. » Ajoutée au projet
   comme étape 3 (voir journal).

> Les sections de François ci-dessous ont été rédigées par Claude à partir des
> demandes et du plan validé par Matthieu le 17/12/2026.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Un projet d'acquisition peut finir de deux façons, et le CRM doit savoir les
traiter toutes les deux sans bricolage.

- **Le projet tombe** après le compromis (financement refusé, urbanisme
  refusé, vendeur qui se retire…). Aujourd'hui le dossier reste bloqué en
  Financement (cas réels au 17/12/2026 : Bessonneau, Sanyas, MARTIN Thibault)
  et aucune règle ne permet de revenir en arrière. Objectif : un geste
  « Le projet ne se fait pas → retour à la recherche » qui remet la mission en
  Recherche, sans date, avec le motif gardé, le bien abandonné gardé dans
  l'historique, et les étapes suivantes remises « à venir ».
- **Le projet aboutit** à la signature chez le notaire. Objectif : un geste
  « Signature chez le notaire » qui enregistre la date de signature, range
  l'acte (PDF) dans les documents du client comme acte archivé, termine les
  étapes d'achat restantes et fait passer le dossier en **Suivi** (travaux,
  mise en location). Le dossier n'est PAS clôturé à l'acte : la clôture vers
  l'archive se fait plus tard, à la main, avec un motif (projet
  `crm-frise-4-phases`). *(Modifié le 17/12/2026 à la demande de Matthieu :
  « Oui, modifie l'étape 3 et crée le projet ».)*

## Règles et invariants

- Rien ne se fait sans geste explicite d'un conseiller, avec un motif pour le
  retour à la recherche. Aucune donnée existante n'est modifiée par la mise en
  ligne : les dossiers Bessonneau, Sanyas, MARTIN Thibault ne sont pas touchés.
- La règle de la base (`invest_etapes_regles_pilotage`) n'est assouplie que
  pour ce cas : une étape ne redevient « à venir » qu'avec un motif ; aucun
  autre enchaînement ne change. Pas de fonction SECURITY DEFINER nouvelle.
- Rien n'est supprimé : tâches des étapes remises à venir passées « non
  concerné » ; bien abandonné et acte gardés ; tout est tracé dans le journal
  de l'étape / du dossier.
- Une écriture à moitié faite est dite clairement (ex. Recherche rouverte mais
  une étape suivante non remise « à venir »).
- L'acte est stocké dans le stockage existant des documents client (même
  bucket, mêmes droits) ; aucun nouveau bucket sans la policy
  `profero_collaborateurs_seulement`.

## Hors périmètre

- Les missions Offre 2 (déjà closes par « transmis »), audit patrimonial.
- La reprise automatique des dossiers déjà bloqués.
- Le portail client (l'acte n'y est pas montré automatiquement).
- Le passage du dossier à Profero Rénovation après la signature.

## Description des étapes

1. **Règle de la base** : autoriser le retour d'une étape à « à venir »
   uniquement avec un motif (commentaire), et rien d'autre ; module pur
   `transitions.mjs` aligné.
2. **Geste « Le projet ne se fait pas → retour à la recherche »** dans
   « Autres actions » des étapes après la Recherche : motif (financement
   refusé, urbanisme refusé, vendeur, autre + précision) ; Recherche en cours,
   prochaine action « Relancer la recherche », sans date, Profero qui agit ;
   étapes suivantes « à venir », tâches ouvertes « non concerné » ; bien
   abandonné gardé avec le motif.
3. **Geste « Signature chez le notaire »** : date de signature, dépôt de
   l'acte (PDF) rangé comme « Acte authentique » dans les documents du
   client, étapes restantes de l'acquisition terminées, étape Suivi en
   cours ; le dossier reste dans le CRM (il passe en Suivi) et la fiche client
   montre « Acte signé le JJ/MM/AAAA » avec un lien vers l'acte. Pas de
   clôture du dossier à cette étape. *(Modifiée le 17/12/2026 à la demande de
   Matthieu.)*
4. **Journal des mises à jour et guide du conseiller.**

## Validation automatique

Règle par défaut de `CLAUDE.md` (mode projet) : mise en ligne si contrôles
verts ; migration appliquée sans demander une fois vérifiée (relue en entier,
essayée dans une transaction annulée, enregistrée comme appliquée). Arrêts
obligatoires de `CLAUDE.md` maintenus.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Migration : retour « → à venir » permis seulement avec motif ; `TRANSITIONS` aligné | en ligne | contrôles verts + migration vérifiée (transaction annulée) | verif : matrice SQL = module ; sans motif refusé | #814 (migration appliquée 17/12/2026, version 20261217103340) |
| 2 | Geste « retour à la recherche » (module pur + panneau d'étape) | en ligne | contrôles verts | verif : écritures dans l'ordre, rien supprimé, échec partiel dit | #826 |
| 3 | Geste « Signature chez le notaire » : acte archivé, dossier passe en Suivi | en ligne | contrôles verts | verif : acte rangé, étapes d'achat terminées, Suivi en cours, dossier non clos | #830 (non fusionnée) |
| 4 | Journal des mises à jour + guide du conseiller | en ligne | contrôles verts | entrée `journalMaj.js` ; guide à jour | — |

## Journal des décisions

- 17/12/2026 — Projet lancé sur accord de Matthieu (« Oui, lance le projet en
  3 étapes »), modification de la règle de la base comprise. Accord de
  fusionner chaque étape une fois les contrôles verts (projets précédents).
- 17/12/2026 — Seconde demande de Matthieu (clôture notaire + acte archivé)
  arrivée pendant le lancement : ajoutée comme étape 3 car elle porte sur le
  même moment de la mission (issue du projet) et touche les mêmes écrans ;
  le journal et le guide passent en étape 4.
- 17/12/2026 — Vérifié : `invest_etapes_regles_pilotage` est en SECURITY
  INVOKER (pas DEFINER) ; `invest_transition_etape_autorisee` porte la
  matrice. Statut de dossier « clos » et colonnes `date_cloture`,
  `motif_cloture` existent déjà.
- 17/12/2026 — Matthieu a défini la logique du CRM en 4 phases (Mission &
  stratégie · Recherche · Achat · Suivi, clôture manuelle vers une archive
  séparée). L'étape 3 « clôture à l'acte » la contredisait. Proposé :
  l'acte signé fait passer le dossier en Suivi au lieu de le clôturer.
  Réponse : « Oui, modifie l'étape 3 et crée le projet ». Objectif et étape 3
  réécrits en conséquence ; projet `crm-frise-4-phases` créé, il démarre
  après celui-ci.

## Comptes rendus

### Tâche 1 — 17/12/2026 (sous-agent)

- Demande de fusion #814, branche `claude/issue-projet-t1-1797500789`.
  Migration `20261217103340_invest_etapes_remise_a_venir.sql` **non
  appliquée** (la session principale l'applique après contrôles verts).
- Définitions réelles en base relues : identiques à la migration 2a ; la
  migration en part. Essai dans une transaction annulée (rôle service_role,
  soumis aux règles ; l'outil SQL tourne en `postgres`, qui y échappe) :
  sans motif refusé, motif vide refusé, avec motif accepté (dates, balle,
  blocage à vide), « à venir → terminée » refusé ; après annulation,
  fonctions et ligne de test inchangées.
- Dates : la règle de la base remet `date_debut` et `date_fin` à vide au
  passage « → à venir » ; `blocage_motif`, `bloquee_depuis` et la balle
  l'étaient déjà par `invest_etapes_avant_ecriture` (non modifiée).
- Point pour la tâche 2 : depuis « Bloquée », le journal écrit « débloquée
  (À venir) » sans le motif dans le résumé (fonction de journal inchangée,
  security definer) ; le motif reste dans le commentaire de l'étape.

### Tâche 1 — application de la migration (session principale, 17/12/2026)

- SQL relu en entier : deux `create or replace function` (matrice et règles,
  security invoker conservé) et deux `revoke` identiques à la 2a ; aucune
  table, policy ni donnée touchée.
- Appliquée en base, enregistrée sous la version `20261217103340` ; fichier
  renommé en conséquence (et ses références dans les deux verif et
  `transitions.mjs`).
- Contrôle après : « Terminée → À venir » autorisé, « À venir → Terminée »
  toujours refusé, règles toujours aux droits de l'appelant.

### Tâche 2 — 17/12/2026 (sous-agent)

- Demande de fusion #826, branche `claude/issue-projet-t2-1797504394`. Aucune
  migration. Fichiers : `src/Invest/dossiers/retourRecherche.mjs` (+ façade
  `.js`, module pur), `RetourRecherche.jsx` (formulaire, récapitulatif,
  exécution), branchement dans `PanneauEtape` (« Autres actions »),
  `scripts/verif-invest-retour-recherche.mjs` (lot `rapides-3`).
- Étapes « d'opération » : la base interdit aujourd'hui toute ligne avec
  `operation_id` (contrainte `invest_etapes_operation_t1`) ; Financement,
  Structuration, Acquisition et Suivi sont des lignes du dossier et sont donc
  remises « à venir » normalement. Si une ligne d'opération apparaît un jour
  (Tranche 5), le geste ne la touche pas et le récapitulatif la cite comme
  « non concernée » (le bon geste sera alors d'abandonner l'opération).
- Bien abandonné : modèle existant `invest_dossier_acquisitions`
  (`abandon_le`, `abandon_motif`, stade « Abandonnée » déjà affiché dans
  l'onglet Acquisition). Une acquisition avec acte signé ou déjà abandonnée
  n'est jamais proposée (contrainte de la base). `invest_propositions` n'est
  pas utilisé : son statut « refusé » veut dire « refusé par le client » et ses
  motifs (`motif_ecart`) ne couvrent ni le financement ni l'urbanisme.
  Constat sur la base : aucune acquisition n'est enregistrée aujourd'hui (0
  ligne), y compris pour Bessonneau, Sanyas et MARTIN Thibault ; pour eux le
  geste dira « aucun bien marqué abandonné » et le motif restera dans le
  commentaire des étapes.
- Trace du motif : commentaire daté de chaque étape remise à venir et de la
  Recherche (le journal du dossier n'est pas écrivable par l'application ;
  depuis « Bloquée », la base écrit « débloquée (À venir) » sans le motif).
  L'ancienne prochaine action et l'ancienne échéance des étapes remises à
  venir sont recopiées dans ce commentaire avant d'être vidées.
- Essai réel dans une transaction annulée sur INV-2026-0026 (rôle
  service_role) : Opportunités terminée, Financement bloquée, Acquisition en
  cours → « à venir » acceptées, dates/balle/blocage vidés ; Recherche
  terminée → en cours, Profero, sans échéance, date de début conservée.
  Après coup, le dossier de test est inchangé (vérifié).
- Vérifications lancées en local : verif-invest-retour-recherche (10/10),
  verif-crm-faire-le-point, verif-crm-carte-faire-le-point,
  verif-invest-retour-a-venir, verif-regroupement-verifications,
  verif-invest-opportunites-retour-arriere : toutes vertes.

### Tâche 2 — mise en ligne (session principale, 17/12/2026)

- #826 fusionnée (18 contrôles verts), déploiement terminé, application
  ouverte. Une correction avait été nécessaire : `verif-crm-etape-depliee`
  figeait la liste des paramètres de `PanneauEtape` ; élargi au seul
  paramètre facultatif `lignesDossier`.
- Point à suivre : la table des acquisitions est vide (0 ligne) ; pour les
  dossiers réels, le geste dira « aucun bien marqué abandonné ».

### Tâche 3 — 17/12/2026 (sous-agent)

- Demande de fusion #830, branche `claude/issue-projet-t3-1797506960`. Aucune
  migration, aucun droit modifié. Fichiers : `signatureNotaire.mjs` (+ façade
  `.js`, module pur), `SignatureNotaire.jsx` (formulaire, récapitulatif,
  exécution), `ActeSigne.jsx` (« Acte signé le … » + lien, fiche dossier Offre 2
  et historique), branchement dans `PanneauEtape` (« Autres actions »),
  `piecesMission.mjs` (catégorie « Acte authentique », hors avancement des
  pièces attendues), `scripts/verif-invest-signature-notaire.mjs` (lot
  `rapides-3`).
- Où : « Autres actions » de Financement, Structuration ET Acquisition
  (dossier non clos, étape Suivi présente). Raison : ce sont les 3 étapes de la
  phase Achat et le geste les termine toutes ; les dossiers réels restent
  souvent arrêtés en Financement alors que l'acte se signe.
- Rangement de l'acte : stockage existant de l'onglet Documents de la
  mission — bucket `invest-documents`, chemin
  `clients/<client>/mission/<dossier>/piece_client/…`, table
  `invest_dossier_pieces`, genre « pièce du client », catégorie
  `acte_authentique` (colonne libre en base : valeur ajoutée côté
  application seulement), statut « reçue » à la date de signature, intitulé
  « Acte authentique signé le JJ/MM/AAAA » (unique par date). Non partagé avec
  le client (le partage reste un geste explicite de l'onglet Documents).
- Étapes d'achat : en cours / en attente → terminée ; bloquée → en cours →
  terminée (« bloquée → terminée » est interdit) ; Acquisition « à venir » →
  en cours → terminée (début et fin = date de l'acte : l'achat a eu lieu) ;
  Financement / Structuration « à venir » → « non applicable » avec motif
  « Acte signé le … sans que cette étape ait été suivie dans le CRM » (les dire
  terminées inventerait des dates ; le conseiller peut les rouvrir). Date de
  fin = date de l'acte, sauf étape commencée après l'acte (contrainte de la
  base fin ≥ début) : la base pose alors la date du jour, et le récapitulatif
  le dit. Recherche / Opportunités encore ouvertes ne sont pas touchées
  (citées dans le récapitulatif).
- Suivi : « en cours », Profero, « Lancer travaux / mise en location », sans
  échéance, début = date de l'acte ; déjà en cours = laissé tel quel.
- Acquisition : seule une acquisition sous compromis (compromis ≤ date de
  l'acte, ni abandonnée ni signée) peut recevoir `acte_signe_le` (contraintes
  de la base) ; sinon le récapitulatif dit pourquoi. Table vide aujourd'hui.
- Échec : dépôt du fichier raté = rien d'autre écrit ; ligne de document
  refusée = le fichier déposé à l'instant est retiré (même règle que l'onglet
  Documents, pas de fichier orphelin) et rien d'autre écrit ; échec plus loin
  = message « déjà fait / pas fait ». Aucune ligne supprimée.
- Essai réel dans une transaction annulée sur INV-2026-0026 (rôle
  service_role, soumis aux règles) : ligne « Acte authentique » acceptée ;
  Financement et Structuration « à venir » → non applicable acceptés ;
  Acquisition à venir → en cours → terminée (15/12 → 15/12) ; Suivi en cours,
  Profero, prochaine action posée ; dossier toujours « ouvert », sans date de
  clôture. Après annulation : dossier de test inchangé, 0 acte en base.
  Aucun fichier déposé dans le stockage.
- Vérifications lancées en local : verif-invest-signature-notaire (11/11),
  verif-invest-retour-recherche, verif-crm-faire-le-point,
  verif-crm-carte-faire-le-point, verif-crm-etape-depliee,
  verif-regroupement-verifications, verif-invest-documents-ecran,
  verif-invest-crm-v2 : toutes vertes.

### Tâche 3 — mise en ligne (session principale, 17/12/2026)

- #830 fusionnée (18 contrôles verts), déploiement terminé, application
  ouverte.

### Tâche 4 — journal et guide (session principale, 17/12/2026)

- Deux entrées ajoutées en tête de `src/Renovation/journalMaj.js` :
  « Signature chez le notaire » et « Le projet ne se fait pas → retour à la
  recherche ».
- Guide du conseiller (Claude Doc « CRM Clients — guide du conseiller ») :
  section sur l'issue d'un projet ajoutée.

## Synthèse finale (17/12/2026)

- **Conseillers** : deux nouveaux gestes dans « Autres actions » d'une
  étape. « Le projet ne se fait pas → retour à la recherche » (motif
  obligatoire ; étapes suivantes « à venir », tâches ouvertes « non
  concerné », Recherche rouverte sans date). « Signature chez le notaire »
  (date + acte PDF rangé « Acte authentique » ; étapes d'achat terminées ;
  dossier en Suivi, non clôturé ; bandeau « Acte signé le … » avec lien).
- **Base** : une étape peut redevenir « à venir », seulement avec un motif
  (migration 20261217103340). Aucun autre enchaînement changé, aucun droit
  modifié.
- **Données** : aucun dossier réel modifié par la mise en ligne.
- **En suspens** : l'onglet Acquisition est vide pour tous les dossiers ;
  les gestes le disent en clair. Où saisir le bien en cours d'achat sera
  traité dans le projet `crm-frise-4-phases`.

