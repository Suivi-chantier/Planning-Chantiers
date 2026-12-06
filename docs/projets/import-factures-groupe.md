# Projet : Import groupé de factures

Brouillon rédigé par Claude le 05/12/2026 à partir de la demande de François
(« Il faudrait que je puisse importer d'un coup les factures et ensuite les
attribuer », captures de Rapprochement factures et d'un dossier « FA 11 2026 »
de 70 PDF). Validé par François le 05/12/2026 (« oui, un PDF = une facture,
lance le projet ») : les sections ci-dessous sont désormais les siennes.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Aujourd'hui, chaque facture se dépose une par une dans « Rapprochement
factures » : on choisit d'abord « chantier » ou « frais généraux », on dépose
le fichier, on attend la lecture, on enregistre, puis on recommence. Pour un
mois complet (70 factures en novembre 2026), c'est trop long.

Le but : déposer en une fois tous les PDF du mois (sélection multiple ou
glisser-déposer du dossier). Chaque PDF devient une facture lue
automatiquement, rangée dans une liste « À attribuer ». Ensuite, François
passe la liste et attribue chaque facture : chantier (elle part au
rapprochement avec ses BL, comme aujourd'hui) ou frais généraux (avec sa
catégorie). Les fournisseurs déjà connus sont proposés d'office (ex. FLEET
PRO → frais généraux, Carburant), pour attribuer plusieurs factures d'un coup.

## Règles et invariants

- Un PDF = une facture.
- Même lecture automatique, même bucket privé, mêmes règles qu'aujourd'hui :
  une facture attribuée « chantier » arrive « à rapprocher » exactement comme
  une facture déposée seule ; une facture attribuée « frais généraux » est
  enregistrée comme dans l'onglet Frais généraux. Aucun circuit parallèle.
- Une facture « à attribuer » n'entre dans AUCUN chiffre (coût chantier,
  encours fournisseurs, frais généraux, tuiles du bandeau) tant qu'elle n'est
  pas attribuée.
- Doublons signalés, jamais enregistrés deux fois : même fournisseur + même
  n° qu'une facture existante, ou même fichier déposé deux fois (ex. « HYPER U
  - 19_11 - 5042 - 17.54€ (1).pdf »).
- Une lecture impossible reste visible (« lecture impossible », avec la
  raison) : jamais une facture à 0 €.
- Réservé aux administrateurs, comme le dépôt de factures aujourd'hui.
- Coûts des chantiers et encours fournisseurs identiques avant / après
  chaque tâche (aucune facture existante modifiée).

## Hors périmètre

- La lecture automatique elle-même (même service).
- Le rapprochement facture ↔ BL (inchangé, se fait après attribution).
- Récupération automatique des factures par e-mail.
- Scanner un document (téléphone) : inchangé.

## Description des étapes

1. Déposer plusieurs PDF d'un coup dans Rapprochement factures ; chaque PDF
   est archivé et lu, avec une barre d'avancement ; les factures lues
   apparaissent dans une liste « À attribuer » (fournisseur, n°, date,
   montant HT, aperçu du PDF). La liste survit à un rechargement de la page.
2. Attribuer une facture : « Chantier » ouvre l'écran actuel de vérification
   déjà rempli (pas de seconde lecture), « Frais généraux » demande la
   catégorie ; « Supprimer » retire un doublon ou un fichier déposé par
   erreur.
3. Attribution rapide : proposition d'office d'après les factures déjà
   attribuées du même fournisseur ; cocher plusieurs factures et les
   attribuer en une fois (frais généraux surtout).

## Validation automatique

Règle par défaut de `CLAUDE.md`. La nouvelle table (factures à attribuer)
reçoit `profero_collaborateurs_seulement` : migration additive, appliquée
après vérification.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Table « factures à attribuer » (migration additive + `profero_collaborateurs_seulement`) ; dépôt multiple dans Rapprochement factures, archivage + lecture fichier par fichier (3 à la fois), barre d'avancement, liste « À attribuer » ; doublons signalés | en ligne | contrôles verts + migration additive vérifiée | 70 PDF déposés en une fois apparaissent dans la liste ; coûts chantiers et encours identiques | #425 |
| 2 | Attribution une par une : Chantier (écran de vérification prérempli, enregistrement « à rapprocher » par le circuit existant) / Frais généraux (catégorie, circuit existant) / Supprimer | en ligne | contrôles verts | une facture attribuée quitte la liste et apparaît dans le bon onglet, avec les mêmes valeurs qu'une saisie unitaire | #429 |
| 3 | Attribution rapide : proposition d'après le fournisseur, sélection multiple et attribution groupée | en ligne | contrôles verts | plusieurs factures FLEET PRO attribuées « Frais généraux · Carburant » en un clic | #438 |
| 4 | Protection des avoirs dans la saisie unitaire (« Nouvelle facture » chantier et frais généraux) : même détection que l'import groupé, montant présenté en crédit, enregistrement comme facture bloqué avec renvoi vers « Créer un avoir fournisseur » | en ligne | contrôles verts | un avoir déposé seul ne peut plus être enregistré comme facture positive | #442 |
| 5 | Fenêtre « Paiement trouvé » (même composant et mêmes règles que Scanner un document) après l'attribution d'une facture depuis « À attribuer » | en ligne | contrôles verts | après attribution, le débit bancaire correspondant est proposé ; rien n'est lié sans clic | #443 |
| 6 | Avertissement « facture en devise étrangère » (liste À attribuer et écrans de vérification) : montant à saisir en euros, jamais converti automatiquement | en ligne | contrôles verts | une facture en dollars affiche l'avertissement ; aucune conversion inventée | #444 |

## Journal des décisions

- 05/12/2026 — Constat en base : la table `factures` impose une nature
  (`chantier` par défaut) et toute ligne y compte déjà dans les écrans.
  Pour qu'une facture non attribuée n'entre dans aucun chiffre, elle attend
  dans une table à part, et n'arrive dans `factures` qu'au moment de
  l'attribution, par les circuits existants.

- 05/12/2026 — François : « oui, un PDF = une facture, lance le projet ».
  Projet validé tel que rédigé ; démarrage de la tâche 1.

- 05/12/2026 — Le système de sécurité de la session a refusé le lancement
  d'un agent chargé de fusionner, mettre en ligne et appliquer la migration
  seul. Conformément à « Autorisations » de CLAUDE.md, pas de contournement :
  l'agent a fait le code et ouvert la demande de fusion, sans toucher la base
  ni fusionner. Fusion et migration attendent l'accord de François.
- 05/12/2026 — Tâche 1 : la nouvelle table reçoit, en plus de
  `profero_collaborateurs_seulement`, la policy `bureau_all` (copie exacte de
  celle de `factures` : tout sauf ouvriers). C'est une policy de droits, donc
  arrêt obligatoire : accord de François demandé.
- 05/12/2026 — Pour la tâche 2 : garder l'empreinte du PDF après attribution
  (état « attribuée » plutôt que suppression), sinon un même PDF pourrait être
  réimporté. Deux factures du même fournisseur et du même n° lues dans le même
  lot de 3 pourraient ne pas être marquées doublon entre elles : à couvrir en
  tâche 2 (contrôle au moment de l'attribution, déjà fait par le circuit
  existant).
- 05/12/2026 — François : « oui, crée le tableau et mets en ligne »
  (accord sur la policy `bureau_all`, la migration et la mise en ligne de
  la tâche 1).
- 05/12/2026 — Après fusion, la remise à zéro de la branche de travail a été
  refusée par la configuration : la tâche 2 part d'une nouvelle branche
  issue de `main`.
- 05/12/2026 — François : « oui, ajoute les colonnes et mets en ligne »
  (accord migration + mise en ligne de la tâche 2).
- 05/12/2026 — Capture de François : 70 PDF déposés dans « Nouvelle facture
  de frais généraux » (écran d'une seule facture) → lus comme 70 pages,
  refus « 40 pages au maximum ». Ajout à la demande de fusion #429 : pour un
  administrateur, plus d'un PDF dans l'écran d'une facture → encadré
  proposant l'import groupé (fichiers déjà chargés), ou « c'est une seule
  facture en plusieurs PDF ». 43 contrôles verts (une correction d'un
  contrôle mal écrit).
- 05/12/2026 — François : « verifie ». Constat en base : 47 factures
  importées (toutes lues, 13 500,72 € HT, 47 PDF archivés, `factures`
  inchangée à 32 lignes) ; les 23 premières du dossier par ordre alphabétique
  (FLEET PRO, GOOGLE, HDJ 49, HYPER U…) absentes — question posée à
  François. Demande de fusion #429 en conflit avec `main` (journalMaj.js,
  autres sessions) : `main` fusionnée dans la branche, conflit résolu en
  gardant toutes les entrées.
- 05/12/2026 — Avoir REXEL 490068128 lu en positif (+815,22 € HT ; la
  lecture ne le signale que dans ses remarques). Ajout à #429 : détection
  prudente (montant négatif, remarque « avoir », montant négatif dans le nom
  du fichier), badge « Avoir », montant affiché en crédit, attribution
  Chantier / Frais généraux bloquée avec renvoi vers « Créer un avoir
  fournisseur » (circuit existant). Sur les 47 lignes réelles : 2 détectés
  (REXEL 490068128 ; reprise LEROY MERLIN 054085002020261110). 44 contrôles
  verts. Constat : la saisie unitaire ne détecte pas non plus les avoirs
  (risque existant, hors périmètre) — question posée à François.
- 06/12/2026 — Reprise programmée après la limite Vercel : `main` (2
  nouvelles fusions d'autres sessions) fusionnée dans la branche sans
  conflit ; nouvelle tentative de mise en ligne de #429 (accord de François
  du 05/12/2026).
- 06/12/2026 — Une autre session a désactivé les aperçus Vercel des
  branches `claude/*` (vercel.json) pour économiser la limite quotidienne :
  plus de statut Vercel sur les demandes de fusion, seul le déploiement de
  `main` en produit un. Tâche 2 fusionnée et en ligne. Tâche 3 en attente
  des réponses de François (23 factures manquantes ; protection avoirs dans
  la saisie unitaire).
- 06/12/2026 — Tâche 3 : attribution groupée limitée aux lignes proposées
  « Frais généraux » (fournisseur reconnu dont toutes les factures
  précédentes sont des frais généraux). Raison : la première version
  laissait cocher 16 lignes LEROY MERLIN / SIDER (fournisseurs sans
  historique, très probablement des achats de chantier). Pas d'attribution
  groupée en chantier (vérification BL humaine).
- 06/12/2026 — François : « oui, mets en ligne » (tâche 3). Questions sur
  les 23 factures absentes et la protection des avoirs en saisie unitaire
  toujours sans réponse.
- 06/12/2026 — François : « oui, ajoute la protection des avoirs » → tâche 4
  ajoutée (point en suspens n° 2 de la synthèse). Question de François sur
  la fenêtre « lier à une transaction » : en ligne (#435/#436, autre
  session), mais seulement dans Scanner un document et la saisie de ticket
  de frais généraux, pas dans Rapprochement factures ni à l'attribution.
- 06/12/2026 — François : « oui, ajoute la fenêtre après l'attribution » →
  tâche 5, démarrée quand la tâche 4 sera en ligne.
- 06/12/2026 — Tâche 4 : règle de détection déplacée dans un module partagé
  (`detectionAvoir.mjs`), utilisée par l'import groupé et la saisie
  unitaire ; blocage aussi dans les deux fonctions d'enregistrement ;
  « Ce n'est pas un avoir » seulement si la remarque de la lecture est le
  seul signe ; « Archiver sans rapprocher » bloqué pour un avoir ; bouton
  ouvrant le formulaire d'avoir prérempli (Rapprochement factures).
- 06/12/2026 — François : « oui, mets en ligne » (tâche 4).
- 06/12/2026 — Constat en base : première attribution réelle par François
  (SUPABASE ABCNEB-00013, frais généraux « Logiciel / abonnement »). Facture
  en dollars (35 $) enregistrée à 35 € ; débit réel 31,24 € + 1,02 € de
  frais carte. Rien corrigé. François : « oui, ajoute l'avertissement pour
  les devises » → tâche 6, après la tâche 5.
- 06/12/2026 — Tâche 5 : le suivi bancaire commence le 01/12/2026 ; les
  paiements des factures de novembre sont antérieurs, la fenêtre ne leur
  proposera presque jamais de débit. Fenêtre aussi ouverte après « Archiver
  sans rapprocher » (sans TTC : message « montant TTC non renseigné » du
  composant). Saisie unitaire hors « À attribuer » : pas de fenêtre (hors
  périmètre, inchangé).
- 06/12/2026 — François : « oui, mets en ligne » (tâche 5).
- 06/12/2026 — Tâche 6 : la lecture ne renvoie aucun champ de devise ;
  détection par le nom du fichier et les remarques de la lecture. Case
  « J'ai saisi les montants en euros » obligatoire (écran et fonctions
  d'enregistrement ; « Archiver sans rapprocher » : écran seulement). Pour
  une facture de chantier en devise, TVA et TTC laissés vides au lieu d'être
  enregistrés comme des euros (ils ne se modifient pas à l'écran).
- 06/12/2026 — François : « oui, mets en ligne » (tâche 6).

## Comptes rendus

### Tâche 1 — Dépôt groupé et liste « À attribuer » (05/12/2026) — demande de fusion #425

Statut : en ligne (05/12/2026). Migration `factures_a_attribuer` appliquée
après accord de François (enregistrée en base sous 20261205030214) ; table
vérifiée avec ses deux policies (`bureau_all` permissive,
`profero_collaborateurs_seulement` restrictive). 43 contrôles sur 43 verts,
fusion (commit f72047f), déploiement Vercel « Production » terminé avec
succès. L'ouverture de l'application depuis la session n'a pas pu être
testée : le réseau de la session refuse l'adresse Vercel. Factures en base :
32 avant, inchangé (la migration ne touche pas `factures`).

- Ce qui change pour l'administrateur : dans Rapprochement factures, bouton
  « Importer plusieurs factures » (sélection multiple ou glisser-déposer de
  PDF), lecture 3 par 3 avec une barre « 12 / 70 lues », bilan de fin d'import,
  onglet « À attribuer » avec compteur, aperçu du PDF, état lue / illisible
  (avec raison) / doublon. Les autres rôles ne voient rien de nouveau.
- Ces factures n'entrent dans aucun chiffre : elles attendent dans une table
  à part (`factures_a_attribuer`), aucune écriture dans `factures`.
- Migration `supabase/migrations/20261205120000_factures_a_attribuer.sql` :
  ne fait que créer (table, 2 index, policies
  `profero_collaborateurs_seulement` + `bureau_all`, droits retirés au rôle
  anonyme). Vérifié en lecture : la table n'existe pas en base. Retour
  arrière : `sql/202612_factures_a_attribuer_rollback.sql`.
- Tant que la migration n'est pas appliquée, l'onglet affiche « Import
  groupé indisponible : la base n'est pas encore à jour ».
- Question posée à François : « Je peux créer le tableau en base (accès :
  tout le bureau sauf les ouvriers, comme les factures) et mettre en ligne ? »

### Tâche 2 — Attribution une par une (05/12/2026) — demande de fusion #429

Statut : en ligne (06/12/2026) — fusion de #429 (commit 5325012), 44
contrôles verts, déploiement Vercel « Production » terminé avec succès
(l'ouverture depuis la session reste impossible : adresse refusée par le
réseau de la session). Base après mise en ligne : 32 factures (inchangé),
47 factures à attribuer, 0 attribuée. Historique ci-dessous :
bloquée (05/12/2026). Migration appliquée après accord de François
(enregistrée sous 20261205032014, 2 colonnes vérifiées en base, table à 0
ligne, `factures` inchangée : 32 lignes). Les 43 contrôles du code sont
verts, mais l'hébergeur (Vercel) refuse toute nouvelle mise en ligne :
« Deployment rate limited — retry in 24 hours » (limite de mises en ligne
par jour de l'offre gratuite). Pas de fusion : une fusion maintenant ne
serait pas mise en ligne et le contrôle Vercel est rouge. La version en
ligne (tâche 1) fonctionne avec les nouvelles colonnes (ajout seulement).
À reprendre : relancer la vérification de la demande de fusion #429 après
le délai, fusionner quand tout est vert, vérifier le déploiement.

- Sur chaque ligne « À attribuer » : « Chantier » et « Frais généraux »
  ouvrent l'écran de vérification existant déjà rempli (lecture de l'import,
  pas de seconde lecture IA ; PDF retéléchargé depuis le dossier privé pour
  « Saisir ce BL » et « relire avec consignes »), enregistrement par les
  fonctions existantes (mêmes contrôles, même refus de doublon). « Supprimer »
  avec confirmation. Ligne illisible attribuable, champs vides, aucun montant
  inventé.
- Une facture attribuée quitte la liste ; son empreinte reste (pas de
  réimport du même PDF). Après « Supprimer », le réimport reste possible.
- Migration `supabase/migrations/20261205150000_factures_a_attribuer_attribution.sql`,
  purement additive (2 colonnes + 1 contrainte + 1 index, table à 0 ligne,
  aucune policy). Retour arrière :
  `sql/202612_factures_a_attribuer_attribution_rollback.sql`. Avant
  application, l'attribution est grisée avec « Attribution indisponible : la
  base n'est pas encore à jour ».
- Question posée à François : « J'ajoute les deux colonnes et je mets en
  ligne ? »

### Tâche 3 — Attribution rapide (06/12/2026) — demande de fusion #438

Statut : en ligne (06/12/2026) — accord de François, conflit
journalMaj.js avec `main` résolu, 44 contrôles verts, fusion (commit
babfb5a), déploiement Vercel « Production » terminé avec succès. Base
après mise en ligne : 32 factures (inchangé), 47 à attribuer, 0 attribuée.

- Proposition d'office sur chaque ligne d'après les factures déjà
  enregistrées du fournisseur reconnu (« Proposé : Frais généraux ·
  <catégorie> » ou « Proposé : Chantier »), jamais appliquée sans clic ;
  sinon la raison est affichée.
- Cases à cocher et « Attribuer N factures en frais généraux » pour les
  seules lignes proposées « Frais généraux », récapitulatif et confirmation,
  enregistrement par la fonction existante, bilan ligne par ligne.
- Vraies données (requête en lecture seule, 47 lignes) : 15 proposées
  « Chantier » (Partedis 12, REXEL 3), 0 proposée « Frais généraux »,
  0 cochable ; 24 fournisseurs reconnus sans historique (LEROY MERLIN,
  SIDER), 6 non reconnus, 2 avoirs. Le cas « plusieurs FLEET PRO en un
  clic » ne pourra être constaté qu'après import des 23 factures absentes.
- Question posée à François : « Je mets en ligne l'attribution rapide ? »

### Synthèse finale — projet « Import groupé de factures » (06/12/2026)

Projet terminé : trois demandes de fusion (#425, #429, #438), toutes en
ligne, et deux ajouts de base purement additifs (table
`factures_a_attribuer`, puis deux colonnes d'attribution), appliqués après
accord de François.

**Ce qui a changé pour la direction (administrateurs)**

- Rapprochement factures : « Importer plusieurs factures » dépose d'un coup
  tous les PDF du mois (un PDF = une facture), lus 3 par 3 avec une barre
  d'avancement, rangés dans l'onglet « À attribuer ». Rien n'y compte dans
  les chiffres tant que ce n'est pas attribué.
- Chaque facture s'attribue « Chantier » (écran de vérification déjà rempli,
  rapprochement BL habituel) ou « Frais généraux » (catégorie proposée), ou
  se supprime. Le même PDF ne peut pas être réimporté.
- Propositions d'office d'après les factures précédentes du fournisseur ;
  attribution groupée en frais généraux pour les fournisseurs toujours
  classés en frais généraux, après récapitulatif.
- Garde-fous : doublons signalés ; avoirs repérés (badge, montant en
  crédit, jamais enregistrés comme facture) ; plusieurs PDF déposés dans
  l'écran « Nouvelle facture » → proposition d'import groupé.
- Conducteurs et ouvriers : rien ne change (fonction réservée aux
  administrateurs ; accès à la table : bureau sauf ouvriers, comme
  `factures`).

**Chiffres (requêtes sur la base réelle)**

- Factures enregistrées : 32 avant, 32 après (aucune touchée par le
  projet).
- Import du 05/12/2026 : 47 factures lues, 13 500,72 € HT, 0 doublon,
  2 avoirs repérés, 6 fournisseurs inconnus, 10 tickets Leroy Merlin sans
  n° lu ; 0 attribuée au 06/12/2026.

**Points en suspens (décisions de François)**

1. 23 factures du dossier « FA 11 2026 » absentes de l'import (FLEET PRO,
   GOOGLE, HDJ 49, HYPER U…) : laissées de côté exprès ?
2. Protection des avoirs dans la saisie unitaire (« Nouvelle facture ») :
   un avoir y est encore enregistrable comme facture positive.
3. Le cas « plusieurs FLEET PRO en un clic » n'a pas pu être constaté sur
   les vraies données (aucune ligne proposée « Frais généraux » parmi les 47).
4. L'ouverture de l'application n'a jamais pu être testée depuis la
   session (adresse refusée par le réseau) : seuls les contrôles et le
   déploiement ont été vérifiés.

**Entrées ajoutées au Journal des MAJ** : « Rapprochement factures :
importer plusieurs factures d'un coup » (05/12) ; « Rapprochement
factures : attribuer les factures importées » (05/12) ; « Rapprochement
factures : attribution rapide des factures importées » (06/12).

### Tâche 4 — Protection des avoirs en saisie unitaire (06/12/2026) — demande de fusion #442

Statut : en ligne (06/12/2026) — accord de François, 44 contrôles verts,
fusion (commit 8ea7658), déploiement Vercel « Production » terminé avec
succès. Tâche 5 démarrée.

- Écrans couverts : Rapprochement factures (Nouvelle facture chantier et
  frais généraux), Scanner un document (factures chantier et frais
  généraux, admin). Encadré rouge, montant en crédit, enregistrement comme
  facture bloqué à l'écran et dans les fonctions d'enregistrement, renvoi
  vers « Créer un avoir fournisseur » (formulaire prérempli depuis
  Rapprochement factures).
- Vérification des factures existantes (requêtes en lecture seule) : 33
  factures, 0 avoir, 0 montant négatif, 0 remarque de lecture signalant un
  avoir. Aucun avoir passé inaperçu.
- Limite : le PDF de l'avoir n'est pas joint à l'avoir créé (le formulaire
  existant n'accepte pas de fichier).

### Tâche 5 — Fenêtre « Paiement trouvé » après attribution (06/12/2026) — demande de fusion #443

Statut : en ligne (06/12/2026) — accord de François, 44 contrôles verts,
fusion (commit 5a12305), déploiement Vercel « Production » terminé avec
succès. Tâche 6 démarrée.

- Même composant que Scanner un document (`PropositionPaiementScan.jsx`,
  inchangé), réservé aux administrateurs. Attribution une par une : la
  fenêtre s'ouvre après un enregistrement réussi. Attribution groupée :
  bouton « Chercher le paiement » sur chaque ligne enregistrée du bilan.
- Requête en base pour SUPABASE ABCNEB-00013 : aucun débit proposé (35,00 €
  enregistré contre 31,24 € débité ; débit du 06-09/11 antérieur au début
  du suivi bancaire, 01/12/2026).
- Deux workflows sans rapport (`verify-refonte-lot4`, `verify-organisation-jour`)
  échouent aussi sur `main` ; ils ne bloquent pas la fusion. Non touchés.

### Tâche 6 — Avertissement devises (06/12/2026) — demande de fusion #444

Statut : en ligne (06/12/2026) — accord de François, 44 contrôles verts,
fusion (commit 2dcffcc), déploiement Vercel « Production » terminé avec
succès.

- Badge « $ USD » et montant « à convertir » dans « À attribuer » ; encadré
  orange + case obligatoire sur les écrans de vérification (Rapprochement
  factures, Scanner un document) ; jamais d'attribution groupée ; aucune
  conversion.
- Requêtes en base : 1 facture enregistrée concernée (SUPABASE ABCNEB-00013,
  35 enregistré comme euros, à corriger par François), 1 ligne à attribuer
  (OPENAI 4BAB9392-0024, 20 $). Le bilan de fin d'import additionne encore
  les montants lus, devises comprises.

### Synthèse finale, complément — tâches 4 à 6 (06/12/2026)

Projet terminé : six demandes de fusion en ligne (#425, #429, #438, #442,
#443, #444), deux ajouts de base additifs.

- Tâche 4 : un avoir n'est plus enregistrable comme facture, ni dans
  l'import groupé, ni dans la saisie unitaire, ni dans Scanner un document ;
  renvoi vers « Créer un avoir fournisseur » prérempli.
- Tâche 5 : fenêtre « Paiement trouvé » après attribution (une par une ;
  bouton dans le bilan d'une attribution groupée). Utile surtout à partir
  des factures de décembre (suivi bancaire depuis le 01/12/2026).
- Tâche 6 : avertissement « facture en devise étrangère », case « J'ai saisi
  les montants en euros » obligatoire, aucune conversion automatique.

Base au 06/12/2026 (requête) : 33 factures (dont la SUPABASE attribuée par
François), 0 avoir, 46 à attribuer, 1 attribuée.

Points en suspens : (1) corriger à la main le montant en euros de la
facture SUPABASE ABCNEB-00013 (35 $ enregistrés comme 35 €) ; (2) 23
factures du dossier de novembre non importées (question sans réponse) ;
(3) l'ouverture de l'application n'a jamais pu être testée depuis la
session ; (4) le bilan de fin d'import additionne les montants lus, devises
comprises.

Entrées ajoutées au Journal des MAJ (06/12) : protection des avoirs ; lier
au paiement bancaire après l'attribution ; avertissement pour les factures
en dollars (ou autre devise).
