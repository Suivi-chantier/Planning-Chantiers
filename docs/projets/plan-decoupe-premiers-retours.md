# Projet : Profero Plan — premiers retours sur un vrai relevé

Retours de François (17/12/2026) après le premier import d'un vrai relevé
iMapper (étude TEST, opération DÉPOT, « Briollay Appt 6 et 7 »).
Déjà en ligne avant ce fichier : calques iMapper reconnus automatiquement
(#804), formulaire de niveau avec étage (#806, migration
20261217091757), hauteurs sous plafond par pièce (#808).

---

<!-- Sections de François : Claude ne les modifie jamais. -->
<!-- Rédigées par Claude le 17/12/2026 à partir des messages de François
     (« Oui, ajoute l'import du PDF avec les photos », accords précédents). -->

## Objectif métier

Après l'import d'un relevé iMapper, l'utilisateur comprend ce qu'il voit et
sait quoi faire : les pièces portent un nom compréhensible, ce qu'on
sélectionne sur le plan se retrouve dans la liste, chaque blocage dit quoi
faire avec un bouton, et le PDF iMapper (photos de chaque pièce) est importé
avec le DXF pour placer fenêtres, chutes et rampants depuis le bureau.

## Règles et invariants

- Aucun calcul de découpe changé ; réponses de référence (tests/division/)
  inchangées.
- Une impossibilité reste visible (inconnu ≠ vide, blocage ≠ fait).
- Les photos montrent l'intérieur de logements : stockage privé, chemins
  seulement, comme la page Plans de Rénovation.
- Réutiliser la lecture iMapper existante de Rénovation (DXF et PDF) : une
  seule source.

## Hors périmètre

- Le générateur de découpe et les règles.
- La page Plans de Rénovation (lue, pas modifiée dans son comportement).

## Description des étapes

1. Lisibilité du plan après import : noms des pièces, doublons iMapper,
   compteur des hauteurs, sélection synchronisée plan ↔ liste, blocages
   actionnables.
2. Import du PDF iMapper avec le DXF : noms « Pièce 1, 2… », photos par
   pièce, contrôle des surfaces, reprise du PDF de la visite terrain.

## Validation automatique

Règle par défaut de `CLAUDE.md` (mode projet).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Lisibilité après import : pièces nommées « Pièce à définir N » (numéro stable partout ; nom/usage s'il existe ; code dans « Détails techniques ») ; doublons iMapper (A-AREA, etc.) masqués avec mention ; « Pièces sans hauteur » remplacé par « N pièces à la hauteur du niveau (x m) » / « non mesurée » ; sélection synchronisée plan ↔ colonne de droite, fiche de l'élément en haut à droite ; blocages : un bouton d'action par blocage, pièces en cause nommées et mises en évidence (« Pièce 2 et Pièce 3 se recouvrent sur ~45 m² »), possibilité de retirer une pièce en trop vérifiée | en ligne | défaut | captures sur la fixture iMapper réelle ; vérification : nom stable, sélection, libellés de blocage | #818 |
| 2 | Import du PDF iMapper avec le DXF (facultatif) : réutilise releveImapperImport.js / releveImapper.mjs ; pièces nommées « Pièce N » d'après le PDF (par surface) ; photos de la pièce affichées en la cliquant ; écart de surface PDF/DXF signalé ; reprise du PDF déposé à la visite terrain | en ligne | défaut ; arrêt si droits du stockage à modifier | vérification sur un PDF iMapper ; photos en stockage privé | #824 |
| 3 | Écran de recherche « Bien ou opération » (ordinateur et téléphone) : barre de recherche (référence, adresse, ville, nom ; sans accents ni casse), filtres Tous / Biens Invest / Opérations Réno, conseiller (biens : `conseiller_profero`) / chargé d'affaires (opérations : `charge_affaires_nom`) avec « Non renseigné », ville, avis du bien, « avec une étude » ; résultats en cartes avec nombre d'études ; « Études récentes » ; compteur et message « aucun résultat » | en ligne | défaut | vérification : recherche sans accents, filtres combinés, « Non renseigné » ; capture 390 px | #843 |
| 4 | Pièces qui se recouvrent : zone commune montrée (surface), corrections en un clic avec aperçu et confirmation (zone à l'une des pièces, pièce à part, réunir, retirer une pièce), nouvelle opération de plan annulable et versionnée (DXF jamais modifié), signalement dès l'import, recommandation possible par l'assistant (confirmation obligatoire) | en ligne | défaut ; références de découpe inchangées | vérification : surfaces recalculées par le moteur, annulation, références inchangées ; cas Briollay au banc | #854 |

## Journal des décisions

- 17/12/2026 — François : noms de calques illisibles → « Pièce à définir » ;
  surbrillance de la sélection ; « Que suis-je censé faire ? » devant
  « Étape suivante : Lever le blocage » ; import du PDF validé (« Oui,
  ajoute l'import du PDF avec les photos »).
- 17/12/2026 — Constat sur le vrai relevé : pièces 2 et 3 d'iMapper se
  recouvrent (148,35 m² de pièces pour 102,86 m² d'emprise) ; c'est le
  relevé, pas l'application. Explication donnée à François (corriger dans
  iMapper ou retirer la pièce en trop ; placer et confirmer l'entrée).

- 17/12/2026 — Tâche 1 : le calcul de la surface recouverte vit dans
  `src/Division/contraintes/chevauchements.mjs` (et pas dans `ecrans/`) : la
  vérification `verif-division-ecran-import` interdit tout calcul de géométrie
  dans les écrans. Mêmes fonctions et même tolérance que la préparation.
- 17/12/2026 — Tâche 1 : les plans de test nommés « Piece__3 » gardent « Pièce 3 »
  (convention des plans de test, attendue par la vérification des hauteurs) ;
  tout autre calque donne « Pièce à définir N ».

- 17/12/2026 — Tâche 2 : la liste pièce → photos n'a pas de table. Une nouvelle
  table aurait demandé une policy d'accès en plus de `profero_collaborateurs_seulement`
  (arrêt obligatoire), et `division_fichiers_sources` n'accepte que le type DXF
  (contrainte à réécrire). Choix : une « fiche du PDF » (JSON, chemins seulement)
  dans le dossier privé de l'étude, `division/etudes/<étude>/niveaux/<niveau>/pdf-imapper/`,
  la plus récente faisant foi. Aucune migration, aucune policy touchée.
- 17/12/2026 — Tâche 2 : correspondance PDF ↔ plan par la surface du moteur
  (`area_m2`, jamais recalculée) à 0,01 m² près (le PDF arrondit au centième).
  Une pièce proche d'une seule pièce du plan (moins de 0,5 m² ou 3 %) est signalée
  comme écart, sans nom ni photos : on ne devine pas.
- 17/12/2026 — Tâche 2 : positions des pastilles photo NON reportées sur le plan :
  le PDF donne leurs coordonnées sur la page, mais rien ne relie la page au plan
  (ni origine ni rotation). Photos rangées par pièce, ordre 1 à 10, avec le mur
  montré quand le tableau du PDF le dit.
- 17/12/2026 — Tâche 2 : PDF de la visite terrain lu avec les droits de
  l'utilisateur (bucket invest-documents, lecture déjà ouverte aux collaborateurs) ;
  non recopié, seules ses photos sont extraites dans le dossier de l'étude.
- 17/12/2026 — François : « Fais que l'assistant IA utilise aussi les noms des
  pièces » (demande isolée, une demande de fusion).
- 17/12/2026 — Suite assistant : les noms passent dans le CONTEXTE de la question
  (« Pièce 4 = obj-0046 ; … » + consigne), pas dans l'instruction système : elle
  reste celle de Profero Plan (version division-assistant-2026.12-2), le serveur
  n'est pas touché et, sans noms fournis (paramètre facultatif), le texte envoyé
  est exactement celui d'avant — réponses de référence de `tests/division/assistant/`
  inchangées. Noms du niveau ouvert seulement (identifiants propres à un plan) ;
  PDF du niveau courant relu avant chaque question. À l'affichage, identifiants
  restés dans une réponse ou une carte d'action remplacés par le nom ; une action
  proposée avant que le PDF soit joint suit le nom actuel.
- 17/12/2026 — Tâche 4 : la correction est une ÉDITION DU PLAN par l'utilisateur (nouvelle version
  USER_EDIT, annulable), pas un scénario : l'invariant « un scénario ne modifie jamais le plan source »
  de division-batiments vise les scénarios de découpe ; ici, comme « Ce n'est pas une pièce »
  (classify), c'est l'utilisateur qui corrige son plan, et la version d'import (lue du DXF) reste
  intacte dans l'historique. Le fichier DXF n'est jamais réécrit.
- 17/12/2026 — Tâche 4 : une pièce du plan reste d'un seul tenant et sans trou : le moteur de découpe ne
  lit que le contour extérieur d'une pièce (preparation.mjs, polygonesPieces) — le changer modifierait
  la découpe. Une correction qui donnerait une pièce vide, en morceaux ou trouée est donc refusée, avec
  la raison ; seuls les morceaux et trous sous la tolérance des recouvrements (1 cm², celle de la
  préparation) sont écartés. Conséquence : une pièce au milieu d'une autre SANS toucher ses murs ne peut
  pas être « retirée » (trou) : « Réunir » ou « n'est pas une pièce » restent proposés.
- 17/12/2026 — Tâche 4 : la pièce créée (« pièce à part ») prend l'identifiant suivant le plus grand du
  plan : les numéros « Pièce à définir N » existants ne bougent pas. « Réunir » : la pièce A prend
  l'union, B sort des pièces comme avec « Ce n'est pas une pièce » (son contour reste dans le plan).
- 17/12/2026 — Tâche 4 : PDF iMapper : une pièce corrigée est retrouvée par sa surface À L'IMPORT
  (gardée dans la pièce) et garde nom et photos, avec « modifiée dans l'application ».
- 17/12/2026 — Tâche 4 : assistant : l'opération entre dans le catalogue de `propose_plan_operations`
  (deux pièces + une correction, aucune géométrie) ; instruction système et réponses de référence de
  `tests/division/assistant/` inchangées (l'outil propose_plan_operations n'y figure pas).
- 17/12/2026 — Correctif tâche 4 (constat de François sur son vrai relevé, étude TEST / DÉPOT, RDC,
  version 2 : seules « Réunir » et « n'est pas une pièce » possibles). Cause mesurée sur le vrai plan :
  Pièce 3 (45,13 m²) est à 96,9 % dans Pièce 2 (73,94 m²) ; son contour iMapper déborde de 1,40 m²
  (tracé dans l'épaisseur du mur de gauche, jusqu'à 37 cm) — donc jamais « entièrement contenue » — et
  les différences laissent, à côté du morceau principal, des éclats : 0,03 m² (3,7 cm de large) pour
  Pièce 2 − Pièce 3, 0,10 m² pour Pièce 3 − Pièce 2 → « en plusieurs morceaux ». Seuils retenus :
  ÉCLAT = morceau de moins de 0,5 m² OU nulle part plus large que 10 cm (il disparaît quand on le
  rétrécit de 5 cm de chaque côté : tampon négatif du module de géométrie, plus sûr qu'une largeur
  moyenne qui classerait éclat un morceau mince mais doté d'une vraie partie large) ; retirés SEULEMENT
  s'il reste exactement un morceau significatif, comptés et annoncés dans l'aperçu (« 1 petit éclat de
  tracé retiré (0,03 m² au total) »), gardés dans la trace de la pièce (eclats_retires) ; sinon refus,
  avec les surfaces des morceaux. Les trous restent refusés comme avant (un trou de 0,4 m² peut être
  une vraie gaine). « Presque entièrement dans » = au moins 95 % de la surface de la pièce
  (au-delà de 5 % qui dépasse, ce n'est plus un défaut de tracé) ; la part est dite quand elle n'est pas
  de 100 % (« presque entièrement dans Pièce 2 (97 %) »). Opération resolve_room_overlap inchangée dans
  son principe (versionnée, annulable, DXF intact) ; aucun calcul de découpe changé.

- 17/12/2026 — François : la liste « Choisir un bien ou une opération »
  est trop longue (123 biens, 41 opérations) → vrai écran de recherche avec
  filtres, dont le conseiller (« Oui, ajoute aussi le filtre par
  conseiller »). Constat : noms de conseiller saisis de deux façons ;
  accord de François (« Oui, corrige les 5 biens ») : reprise appliquée le
  17/12 (migration 20261217124047_reprise_conseillers_biens_noms) —
  4 « Matthieu » → « Matthieu Fumoleau », 1 « TOM » → « Tom Fourmond »,
  5 lignes touchées (essai en transaction annulée : 5/5), sauvegarde
  `invest_biens_conseiller_sauvegarde_20261217` (5 lignes, RLS +
  profero_collaborateurs_seulement). Après : Tom Fourmond 47, Matthieu
  Fumoleau 13, Benjamin Suaudeau 4, non renseigné 54 (biens non archivés).
- 17/12/2026 — François : les conseillers ne retravaillent ni iMapper ni le
  DXF ; les pièces qui se recouvrent doivent se corriger dans
  l'application (« Oui, lance la correction des pièces qui se
  recouvrent ») → tâche 4 ; correction calculée par l'application (pas
  l'IA), l'assistant peut seulement recommander.

- 17/12/2026 — Tâche 3 : l'avis du bien est la colonne `invest_biens.statut`, lue
  par `avisDuBien` (src/Invest/statutBien.mjs, même traduction des anciens statuts
  que l'onglet Biens) ; la ville d'une opération est lue dans son adresse
  (« 49125 Briollay »), sinon « Non renseigné » — pas de colonne ville sur
  `operations`. Biens et opérations : mêmes chargements qu'avant (avis et
  conseiller ajoutés aux colonnes des biens) ; une lecture des études non
  archivées et des liens opération → bien pour les nombres d'études et
  « Études récentes » (date de mise à jour de l'étude, pas de nouvelle table).
  Études illisibles : « études non lues », jamais « aucune étude ».
- 17/12/2026 — François : « comment je peux placer des portes intérieures sans avoir fait
  de découpe ? » puis « Oui, renomme en passage existant entre pièces » (demande isolée,
  une demande de fusion). Le type INTERIOR_DOOR décrit les passages qui EXISTENT dans le
  bâtiment relevé (lus par « Regrouper les pièces ») ; « Redécouper avec de nouvelles
  cloisons » crée lui-même cloisons, portes et circulations. Renommage à l'affichage
  seulement (vocabulaire.mjs, table `TYPES_RENOMMES`) : code, libellé « Porte intérieure /
  passage » et symbole « PI » du référentiel inchangés (réponse de référence
  `catalogue-contraintes.json`) ; abréviation affichée « PAS » (« PE » est déjà la porte
  extérieure).
- 17/12/2026 — Message « Aucun passage entre pièces connu » : reclassé en information À
  L'ÉCRAN seulement (`revueAffichee`). Le module de revue (`revueGuidee.mjs`) le garde parmi
  « à confirmer » et le message du moteur (`preparation.mjs`, comparé aux références) est
  inchangé. Vérifié : ce classement ne sert qu'aux compteurs et sections de la revue ; la
  barre d'avancement lit les blocages, pas ce point. En revanche, le BILAN s'en sert comme
  vrai critère : sans passage connu, « Regrouper les pièces » et le redécoupage sont
  « possibles avec limitations » (`bilan.mjs`, références `cas-releve.json`) ; ce critère
  n'est pas changé.
- 18/12/2026 — François, sur téléphone, étude TEST à l'étape 3 (Contraintes « en cours »),
  onglet Plan › Contraintes déjà ouvert : « j'ai beau appuyer sur Étape suivante, il ne se
  passe rien ». Cause : le bouton visait l'onglet où il était déjà ; ce qui fait passer
  l'étape 3 à « fait » (validation technique du niveau) était dans une section repliée en bas
  de l'onglet, sans que rien ne le dise. Décision (correctif isolé, une demande de fusion) :
  règle générale, un clic de la barre d'avancement n'est jamais sans effet visible — chaque
  destination nomme l'élément d'action à atteindre (`etude/ciblesAction.mjs`), qui est amené
  en vue sous la barre d'onglets, ouvert s'il est replié, reçoit le focus et est mis en
  évidence ~1,5 s (`etude/atteindreCible.js`), même s'il est déjà à l'écran. Étape 3 : texte
  « Valider techniquement le niveau » tant que la validation n'a jamais été faite (statut
  `NONE` déjà calculé). Règle affichée lue dans `contraintes/validationNiveau.mjs` :
  bloquant = élément proposé ou contrainte non confirmés (et géométrie non validée) ;
  réserves = nature des murs, hauteurs sous plafond, valeurs inconnues → « validé avec
  réserves ». Étape 4 après une recherche refusée : « Voir la recherche refusée » ne montrait
  rien (une recherche refusée n'est pas affichée dans l'onglet Découpe) → « Revoir les
  paramètres et relancer la recherche » (onglet Paramètres). Aucun calcul, aucune donnée,
  aucun droit changés.

## Comptes rendus

### Tâche 1 — lisibilité après import (#818)

Ce qui change à l'écran (onglet Plan) :
- pièces nommées « Pièce à définir 1, 2… », numéro stable (ordre des
  identifiants, donc celui d'iMapper), le même partout : liste de droite, fiche,
  étiquettes du plan, tableau « Hauteurs par pièce », barre d'avancement, aperçu
  des actions de l'assistant ; calque et identifiant dans « Détails techniques ».
  Module `src/Division/ecrans/nomsPieces.mjs`, paramètre `noms` prévu pour la
  tâche 2 (« Pièce N » du PDF) ;
- doublons iMapper (A-AREA, A-WALL-MERGED) : plus listés en « contours non
  reconnus », ligne repliable « N doublons iMapper ignorés » (chacun rattaché à
  sa pièce) ; sans réglage iMapper, rien ne change ;
- « Pièces sans hauteur sous plafond N » → « N pièces à la hauteur du niveau
  (2,67 m) » / « hauteur non mesurée » / « avec sa propre hauteur » (colonne de
  droite et revue par thème) ; sortie de la revue inchangée ;
- sélection synchronisée : clic sur le plan → ligne surlignée et amenée en vue
  (mur → « Murs »), fiche en haut de la colonne ; clic sur une ligne → élément
  sélectionné et centré. Sur téléphone la fiche suit le plan ;
- barre d'avancement : un bouton par blocage connu (« Placer l'entrée »,
  « Voir les pièces qui se recouvrent » avec noms et surface recouverte) ;
  « Étape suivante » = action du premier blocage ; blocage inconnu : texte seul.

Retrait d'une pièce : possible. L'opération `classify` existait déjà (« Reclasser…
› Aucun de ces types » dans la fiche des Contraintes). Elle est maintenant un
bouton explicite « Ce n'est pas une pièce » (fiche Plan et fiche Contraintes),
avec confirmation, annulable par « Annuler ». Aucune opération inventée.

Vérification : `scripts/verif-plan-retours-lisibilite.mjs` (lot rapides-2) sur le
relevé iMapper réel du dépôt ; `verif-division-ecran-import` et
`verif-plan-design-avancement` mis à jour. Captures (exemple issu des tests,
données fictives ; plan = relevé iMapper réel du dépôt + chevauchement fabriqué) :
`/tmp/claude-0/s/035559896740/scratchpad/retours-t1/` (avant / après, 1440 et 390 px).

### Tâche 2 — PDF iMapper joint au DXF (#824)

Ce qui change à l'écran (onglet Plan › Plan et import) :
- bouton « Joindre le PDF iMapper (photos, facultatif) » à côté du DXF ; sur un
  niveau qui a déjà un plan, le même bouton ajoute le PDF après coup ; DXF seul :
  rien ne change ;
- lecture du PDF par la fonction de la page Plans de Rénovation
  (`lirePdfImapperFichier`, extraite de `lireSourcesReleve` sans changer son
  comportement) : une seule lecture dans l'application ;
- pièce du PDF retrouvée sur le plan par sa surface → « Pièce N » partout (plan,
  liste, fiche, Contraintes, hauteurs, barre d'avancement) ; un nom déjà donné
  n'est pas remplacé ; deux pièces de même surface ou aucune → « Pièce à définir N »
  et « pièce du PDF non retrouvée » ;
- bloc « PDF iMapper (photos des pièces) » : retrouvée / écart de surface
  (« Pièce 5 : 23,54 m² dans le PDF, 23,50 m² dans le plan ») / non retrouvée,
  pièces du plan absentes du PDF, photos de chaque pièce du PDF consultables ;
- pièce cliquée (plan ou liste) : photos sous sa fiche, en haut de la colonne de
  droite, agrandissement, « Précédente / Suivante », flèches du clavier ; sur
  téléphone sous le plan avec la fiche ;
- visite terrain : « Importer le plan de la visite » joint aussi le PDF du niveau.

Stockage : bucket privé chantier-documents, dossier de l'étude, URL signées à
l'affichage, chemins seulement (fiche JSON). Aucune migration ; aucune policy ni
droit modifiés.

Vérifié sur le vrai PDF de François (au banc, fichier non commité) : 7 pages,
3 pièces lues (Pièce #1 27,28 m², #2 73,94 m², #3 45,13 m²), photos extraites
page par page : 10, 6 et 10 (la Pièce #2 n'a que 6 photos dans le PDF : 4 cases
vides dans iMapper), photos réelles affichées dans le navigateur. Son DXF n'étant
pas disponible ici, la correspondance par la surface a été vérifiée sur le relevé
de référence du dépôt (6 pièces sur 6 retrouvées à 0,005 m² près).

Vérification : `scripts/verif-plan-pdf-imapper.mjs` (lot rapides-2) ;
`verif-plan-retours-lisibilite` et `verif-division-ecran-import` adaptés. Captures
(exemple issu des tests, données fictives, sauf `francois-*` = vrai PDF sur le
plan de référence) : `/tmp/claude-0/s/035559896740/scratchpad/retours-t2/`.

### Suite : noms des pièces dans l'assistant (#839)

Ce qui change : l'assistant IA de l'étude parle des pièces avec les noms du plan
(« Pièce 4 » du PDF iMapper du niveau, sinon « Pièce à définir N » ou le nom donné) ;
réponses et cartes d'action n'affichent plus d'identifiant technique. Les
propositions restent les mêmes (même pièce visée, même opération, toujours à
confirmer). Coût : une vingtaine de caractères par pièce et par question, 80
pièces au plus. Aucune migration, aucun droit modifié.

Vérification : `scripts/verif-plan-assistant-noms.mjs` (lot rapides-2) ;
`verif-plan-retours-lisibilite` adapté. Captures (exemple issu des tests, données
fictives ; réponse du modèle simulée) : `/tmp/claude-0/s/035559896740/scratchpad/assistant-noms/`.

### Tâche 3 — écran de recherche « Bien ou opération » (#843)

Ce qui change à l'écran (accueil de Profero Plan, ordinateur et téléphone) :
- la liste déroulante disparaît ; en tête « Études récentes » (5 sur ordinateur,
  3 sur téléphone) pour rouvrir une étude en un clic ;
- barre de recherche à chaque frappe : référence, adresse, ville, nom de
  l'opération, sans accents ni majuscules, mots dans n'importe quel ordre ;
- filtres combinables, chacun avec son nombre : Tous / Biens Invest / Opérations
  Réno, « Avec une étude », avis du bien, conseiller / chargé d'affaires (dont
  « Non renseigné »), ville (liste) ; « Effacer les filtres » ; sur téléphone
  chaque ligne de puces défile sur elle-même ;
- cartes : référence ou nom, adresse, type, avis, conseiller ou chargé
  d'affaires, nombre d'études (l'étude d'un bien compte aussi sur l'opération
  issue du bien) ; compteur « N résultats » ; « Aucun résultat pour « … » avec
  ces filtres » + Effacer ; champ vide « non renseigné » ;
- un clic ouvre les études comme avant ; « Changer » revient à la recherche avec
  les mêmes filtres ; « Étudier la découpe dans Profero Plan » ouvre toujours
  directement le bien. Archivés toujours masqués.

Aucune migration, aucun droit modifié. Vérification :
`scripts/verif-plan-recherche.mjs` (lot rapides-2) ;
`verif-plan-etude-operation-base` et `verif-plan-reprise-visite` adaptés.
Captures (exemple issu des tests, données fictives) :
`/tmp/claude-0/s/035559896740/scratchpad/retours-t3/` (1440 et 390 px : accueil,
recherche + filtres, aucun résultat, bien choisi ; aucun débordement horizontal).

### Tâche 4 — pièces qui se recouvrent corrigées dans l'application (#854)

Ce qui change à l'écran (onglet Plan) :
- dès l'ouverture du plan (donc juste après l'import), un encadré au-dessus du plan dit quelles pièces se
  recouvrent, avec le bouton « Voir les pièces qui se recouvrent » (le même que la barre d'avancement) ;
  la fiche de chacune des deux pièces dit « Recouvre Pièce X sur environ N m² » et « Corriger le recouvrement » ;
- les corrections s'affichent en haut de la colonne de droite (sous le plan sur téléphone) : « La zone
  commune appartient à Pièce A / Pièce B », « En faire une pièce à part », « Réunir les deux pièces »,
  « Pièce A / B n'est pas une pièce » ; pièce entièrement dans l'autre : « Retirer Pièce X de Pièce Y » en
  premier. Chaque choix dessine le résultat sur le plan (contours et surfaces du moteur) ; une correction
  impossible dit pourquoi et ne peut pas être confirmée ; « Confirmer » puis « Annuler la correction » ;
- plus de deux pièces : paire par paire (l'aperçu dit qu'un autre recouvrement reste à corriger) ;
- bloc « PDF iMapper » : pièce corrigée « modifiée dans l'application » (nom et photos gardés), pièce
  créée « créée dans l'application », pièce réunie « réunie à … » — aucune n'est une alerte d'import ;
- assistant IA : peut proposer une de ces corrections (carte à confirmer) ; les contours sont calculés
  par l'application.

Principes : opération `resolve_room_overlap` du moteur d'édition (même mécanique que les autres :
nouvelle version, verrou de version, annuler / rétablir) ; contours par le module de géométrie
(intersection, différence, union), surfaces par le moteur (construirePolygone), aucune IA ; DXF et
version d'import jamais modifiés. Après une correction, la géométrie est « à revalider » comme après
toute modification du plan. Aucun calcul de découpe changé ; aucune migration, aucun droit modifié.

Vérification : `scripts/verif-plan-chevauchements-correction.mjs` (lot rapides-2) ;
`verif-plan-retours-lisibilite` adapté (aide du blocage). Captures (exemple issu des tests, données
fictives ; plan = relevé iMapper réel du dépôt + recouvrement fabriqué) :
`/tmp/claude-0/s/035559896740/scratchpad/retours-t4/` (blocage, aperçu, après confirmation, annulation ;
1440 et 390 px).

### Correctif tâche 4 — pièces presque superposées (17/12/2026)

Vérifié sur le VRAI plan de François (étude TEST, opération DÉPOT, RDC, version 2 ; lecture seule de la
base, rejoué en local avec les modules de l'application, rien écrit en base) :
- avant : « zone commune à Pièce 2 / à Pièce 3 » et « pièce à part » impossibles (en morceaux) ;
- après : « Retirer Pièce 3 de Pièce 2 » proposé en premier (« presque entièrement dans Pièce 2 (97 %) ») :
  Pièce 2 73,94 → 30,18 m², Pièce 3 45,13 m² inchangée, 1 éclat de 0,03 m² retiré et annoncé ;
  « La zone commune appartient à Pièce 2 » : Pièce 3 45,13 → 1,30 m² (la partie dans le mur ; 1 éclat de
  0,10 m² retiré) ; « En faire une pièce à part » : 30,18 m² + 1,30 m² + nouvelle pièce 43,74 m² (2 éclats,
  0,13 m²) ; « Réunir » : 75,34 m² ; « n'est pas une pièce » inchangés.

Vérification : `scripts/verif-plan-chevauchements-correction.mjs` complété (cas fictif « presque
superposées avec 4 cm de décalage » : éclat retiré et annoncé, « Retirer » dès 95 %, morceaux
significatifs refusés avec leurs surfaces, seuils ; références tests/division inchangées).

### Suite : « Passage existant entre pièces » (#870)

Ce qui change à l'écran (onglet Plan › Contraintes) : « Porte intérieure » devient
« Passage existant entre pièces » (bouton de « Que voulez-vous placer ? », liste « Autre… »,
fiches, liste des contraintes, message « Contrainte ajoutée », légende sous le plan avec
l'abréviation PAS, bibliothèque de la visite), avec la ligne d'aide « Une porte ou une ouverture
qui existe aujourd'hui entre deux pièces. ». Le message de la revue devient « Aucun passage
existant entre pièces : « Regrouper les pièces » sera limité à une pièce par logement. Pour un
plateau à réaménager, choisissez « Redécouper avec de nouvelles cloisons » (onglet Découpe). »
et il est rangé dans « Informations complémentaires » (le compteur « À confirmer » baisse d'un).
Même texte dans le rapport de préparation de l'onglet Découpe.

Non changé : code et libellé du référentiel, sorties des moteurs, classement du module de revue,
critère du bilan (« possible avec limitations » sans passage connu). Aucune migration, aucun droit.

Vérification : `scripts/verif-plan-passage-existant.mjs` (lot rapides-2) ;
`verif-plan-design-plan` et `verif-plan-design-vocabulaire` mis à jour.

### Correctif : « Étape suivante » jamais sans effet (18/12/2026, #873)

Ce qui change : chaque bouton de la barre d'avancement (« Étape suivante », étapes 1 à 6,
boutons des blocages) ouvre l'onglet et le niveau où agir, puis amène en vue le bouton à
utiliser, ouvre sa section si elle est repliée, lui donne le focus et l'entoure ~1,5 s (sans
animation si « réduire les animations » est demandé) ; sur téléphone, il s'arrête sous la barre
d'onglets collée en haut. Cibles : 1 « Importer le relevé iMapper », 2 « Valider la géométrie »,
3 section « Validation technique du niveau » (ou « Que voulez-vous placer ? » / correction des
pièces qui se recouvrent pour un blocage), 4 « Lancer la recherche » (onglet Paramètres) ou
« Retenir ce scénario » (onglet Résultats), 5 colonne des usages ou « Nouvelle copie de travail »,
6 cartes d'export ; étude vide : « Ajouter un niveau ». Étape 3 jamais validée : « Étape suivante :
Valider techniquement le niveau », et une ligne sous la barre dit ce que la validation regarde.
Étape 4 refusée : « Revoir les paramètres et relancer la recherche ».

Capture au banc (exemple issu des tests, données fictives, étude de démonstration, 390 px) :
avant le clic, bouton et ligne d'explication ; après, section ouverte, 16 px sous la barre
d'onglets, contour, focus sur « Valider techniquement le niveau » ; 2e clic : même effet.

Vérification : `scripts/verif-plan-etape-suivante.mjs` (lot rapides-2). Aucune migration, aucun droit.

## Synthèse finale

Ce qui a changé pour l'équipe (conducteurs, direction) dans Profero Plan :
- après l'import d'un relevé iMapper, les pièces ne portent plus des noms de
  calques illisibles : « Pièce à définir 1, 2… », ou « Pièce 1, 2… » comme dans
  iMapper quand le PDF est joint ;
- ce qu'on clique sur le plan est surligné dans la liste de droite, et
  inversement ; la fiche de l'élément s'ouvre en haut de la colonne ;
- chaque blocage de l'étude a son bouton (« Placer l'entrée », « Voir les pièces
  qui se recouvrent ») au lieu d'un « Lever le blocage » sans explication ;
- le PDF iMapper se joint au DXF : les photos de chaque pièce s'affichent en la
  cliquant, pour placer fenêtres, chutes et rampants depuis le bureau ; les
  surfaces du PDF et du plan sont comparées et tout écart est signalé ;
- tâche 3 (#843) : le bien ou l'opération se choisit par un vrai écran de
  recherche (barre, filtres dont le conseiller, études récentes) ;
- tâche 4 (#854) : deux pièces qui se recouvrent se corrigent dans Profero Plan,
  sans retoucher iMapper ni le DXF (zone commune à l'une des pièces, pièce à
  part, réunir, « n'est pas une pièce »), avec aperçu, confirmation et
  annulation ; signalé dès l'import ; l'assistant peut recommander une correction.

Chiffres : aucun calcul de découpe changé ; sur le relevé de référence, 6 pièces
sur 6 retrouvées par la surface.

Points en suspens :
- les numéros des photos ne sont pas placés sur le plan (pas de repère commun
  entre le PDF et le plan) ;
- une pièce en écart de surface n'est pas rattachée à la main : il faut corriger
  le relevé dans iMapper ou réimporter ;
- reprise de la visite : le PDF n'est joint qu'avec l'import du DXF de la visite ;
  sur un niveau qui a déjà un plan, joindre le PDF à la main ;
- ~~l'assistant IA nomme encore les pièces « Pièce à définir N »~~ : réglé le
  17/12/2026, il emploie les noms du plan (PDF du niveau compris) ;
- le relevé de François (pièces 2 et 3 qui se recouvrent) : se corrige maintenant
  dans l'onglet Plan ; vérifié le 17/12/2026 sur son plan enregistré (correctif tâche 4 :
  « Retirer Pièce 3 de Pièce 2 » → Pièce 2 = 30,18 m²) ;
- une pièce au milieu d'une autre sans toucher ses murs ne peut pas en être
  « retirée » (le plan ne gère pas les pièces trouées) : « Réunir » ou « n'est pas
  une pièce » ;
- la correction est proposée dans la fiche de l'onglet Plan, pas dans celle de
  l'onglet Contraintes.

Entrées ajoutées dans `src/Renovation/journalMaj.js` (17/12/2026) :
« Profero Plan : pièces nommées, sélection suivie dans la liste, blocages avec
leur bouton » et « Profero Plan : le PDF iMapper se joint au DXF, avec les photos
de chaque pièce ». Suite du 17/12/2026 : « Profero Plan : l'IA appelle les pièces par leur
nom (Pièce 1, Pièce à définir 2…), comme sur le plan ». Tâche 3 : « Profero Plan :
choisir le bien ou l'opération par une recherche avec filtres ». Tâche 4 :
« Profero Plan : deux pièces qui se recouvrent se corrigent dans l'application,
sans retoucher iMapper ni le DXF ». Suite : « Profero Plan : « Porte intérieure » devient
« Passage existant entre pièces » ». Correctif du 18/12/2026 : « Profero Plan : « Étape
suivante » amène au bouton à utiliser, même s'il était replié ».
