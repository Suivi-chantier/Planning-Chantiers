# Projet : Visite terrain → Plan et Découpe

Demande de Matthieu (16/12/2026) : faire de l'onglet « Visite terrain » d'un
bien l'outil principal de découverte et de prise de décision, et lui faire
recueillir les informations nécessaires à Profero Plan (plans et découpe).
Réponses de Matthieu : le code de Profero Plan est dans l'application ; la
visite est faite par le conseiller ; les conseillers ont un télémètre laser.

---

<!-- Sections de François : Claude ne les modifie jamais. -->
<!-- Rédigées par Claude le 16/12/2026, validées par Matthieu le 16/12/2026. -->

## Objectif métier

À la fin de sa visite, le conseiller a recueilli, sur son téléphone, tout ce
qu'il faut pour :

- décider (avis sur le bien, potentiel de découpe, points bloquants) ;
- lancer les plans et la découpe dans Profero Plan sans retourner sur place :
  relevé laser du bien, informations techniques du bâtiment (structure,
  réseaux, compteurs, accès) et intentions de découpe (nombre de lots,
  typologies), avec photos à l'appui.

Quand le bien devient une opération, Profero Plan reprend ces informations au
lieu de les faire ressaisir.

## Règles et invariants

- Un seul vocabulaire : les informations techniques sont les mêmes que la fiche
  de relevé de Profero Plan (rubriques A à F : mêmes questions, mêmes choix,
  même état « connu / à confirmer / inconnu »). Aucune liste parallèle.
- Une information non relevée reste visible comme « inconnu » : jamais une
  valeur par défaut présentée comme constatée (hauteur sous plafond par
  défaut, fenêtres non relevées…).
- Les dimensions viennent du relevé laser (fichiers iMapper), jamais d'une
  saisie recopiée à la main.
- La visite reste faisable sur téléphone, d'une main, pièce par pièce ; rien
  n'est obligatoire pour enregistrer.
- Aucune donnée existante des 37 visites déjà saisies n'est perdue ni
  réécrite.
- L'avis du bien (À qualifier / Intéressant / À négocier / Pas intéressant)
  reste choisi par le conseiller : la visite ne le change jamais.

## Hors périmètre

- Le calcul de la découpe lui-même (générateur, règles, scénarios de Profero
  Plan) : inchangé.
- Les droits d'accès à Profero Plan (rôles) : inchangés.
- La page Rénovation « Plans » (table `plans`).
- Le portail client.

## Description des étapes

1. **Relevé technique du bâtiment dans la visite** : les rubriques A à F de
   Profero Plan (type de bâtiment, époque, copropriété, niveaux, structure,
   murs porteurs, fenêtres, évacuations, chauffage, ventilation, compteurs,
   typologies et nombre de lots visés…), chaque réponse avec son état connu /
   à confirmer / inconnu. Les points déjà présents dans la checklist
   (chauffage, VMC, compteurs, copropriété, urbanisme, lots possibles) sont
   reliés, pas dupliqués.
2. **Relevé laser joint à la visite** : le conseiller dépose les fichiers
   iMapper (plan DXF et PDF « pour les devis ») par niveau, avec la hauteur
   sous plafond mesurée. La visite affiche aussitôt la synthèse : pièces,
   surfaces, total par niveau, alertes du relevé.
3. **Photos des éléments techniques** : points photo dédiés aux éléments dont
   la découpe dépend (entrée, chutes EU/EV, arrivée d'eau, compteurs, tableau
   électrique, ventilation, escalier, murs porteurs supposés).
4. **« Prêt pour Plan et Découpe »** : un indicateur dans la visite, avec la
   liste de ce qui manque encore avant de pouvoir lancer une découpe, selon
   les mêmes critères que le bilan de préparation de Profero Plan.
5. **Reprise dans Profero Plan** : sur une étude de découpe d'une opération
   issue d'un bien, un bouton « Reprendre la visite terrain » pré-remplit la
   fiche de relevé, les niveaux et importe les fichiers laser de la visite.

## Validation automatique

Règle par défaut de `CLAUDE.md`.

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | Relevé technique A–F dans la visite (réutilise `src/Division/releve/catalogue.mjs`), stocké dans `visite_data.mode_visite_terrain.releve_technique` ; points existants reliés | en ligne | défaut (aucune migration) | test : mêmes champs que Profero Plan, état inconnu par défaut, anciennes visites relues sans perte | #739 |
| 2 | Dépôt des fichiers iMapper par niveau (bucket `invest-documents`, dossier `biens/{id}/releve/`), synthèse pièces / surfaces avec les modules existants | en ligne | défaut | test sur fichiers iMapper fictifs ; HSP « par défaut » visible comme telle | #745 |
| 3 | Points photo techniques (s'appuie sur les photos de visite existantes) | en ligne | défaut | test : nouveaux points, anciennes photos inchangées | #748 |
| 4 | Indicateur « Prêt pour Plan et Découpe » (module pur, critères alignés sur `bilanPreparation`) | en ligne | défaut | test : liste des manques, aucun « prêt » sans entrée confirmée | #751 |
| 5a | Étude de découpe rattachée à un **bien** (Invest, avant l'achat) ou à une **opération** (Réno), plus jamais à un chantier : migration `division_etudes` (`invest_bien_id`, `operation_id`, `chantier_id` facultatif, exactement un rattachement bien ou opération), sélecteur en deux groupes « Biens Invest » / « Opérations Réno », étude d'un bien visible depuis l'opération qui en est issue (`operations.invest_bien_id`), étude « TEST » déplacée du chantier DÉPOT vers l'opération DÉPOT (sauvegarde datée) | en ligne | migration validée par François le 16/12/2026 ; vérifications « Mise en ligne » de CLAUDE.md (réécriture d'1 ligne, sauvegarde) | test sur base embarquée : étude sur bien, sur opération, refus sans rattachement ; en base : 1 étude, rattachée à l'opération DÉPOT | #761 |
| 5b | Reprise de la visite terrain dans Profero Plan : sur une étude rattachée à un bien (ou à l'opération issue d'un bien), bouton « Reprendre la visite terrain » qui pré-remplit la fiche de relevé A–F, les niveaux et importe les fichiers iMapper de la visite | en ligne | défaut | test : fiche pré-remplie avec les mêmes états connu / à confirmer / inconnu, rien d'écrasé sans confirmation | #754 |

## Journal des décisions

- 16/12/2026 — Constats avant découpage :
  - Profero Plan (`src/Division/`) possède déjà la fiche de relevé A–F
    (`releve/catalogue.mjs`), le bilan de préparation (`releve/bilan.mjs`) et
    l'import des relevés iMapper : le projet les réutilise au lieu d'inventer
    une liste.
  - Une étude de découpe est rattachée à un chantier (`division_etudes.chantier_id`
    obligatoire). Le seul chemin depuis un bien : bien → opération
    (`operations.invest_bien_id`, colonne présente, 0 opération liée
    aujourd'hui) → chantier → étude. Donc aujourd'hui, une étude de découpe
    n'existe qu'après la transmission du bien à Rénovation.
  - 37 biens ont déjà une visite terrain enregistrée ; 1 étude de découpe
    existe.
- 16/12/2026 — Question posée à Matthieu (en attente) : faut-il pouvoir lancer
  une étude de découpe AVANT l'achat (pour décider de l'offre), alors
  qu'aujourd'hui Profero Plan ne la permet qu'une fois le bien devenu une
  opération ? Si oui, l'étape 5 change : rattacher une étude directement à un
  bien (changement de structure de Profero Plan, à valider avec François).
- 16/12/2026 — Réponse de Matthieu : « Oui, lance la première étape,
  découpe avant l'achat ». Étapes validées. Étape 5 revue : une étude de
  découpe pourra être rattachée directement à un bien, avant l'achat. Cette
  étape touche la structure de Profero Plan et ses droits d'accès : arrêt
  obligatoire avant sa migration (CLAUDE.md), avec le SQL et les comptes.
- 16/12/2026 — Demande de Matthieu pendant la tâche 1 : « Mets des libellés
  plus lisibles, change Renseigné en Connu ». Fait à la source commune
  (`src/Division/ecrans/releve/ecranReleve.mjs`, table `LIBELLES_OPTIONS`) :
  Profero Plan et la visite terrain affichent les mêmes mots.
- 16/12/2026 — Matthieu : « Oui, applique la modification et mets l'étape 5
  en ligne » → migration de la tâche 5 appliquée (20261216125301).
- 16/12/2026 — Matthieu : « Continue jusqu'à l'étape 5 ». Tâches 2 à 4
  menées sans arrêt ; arrêt obligatoire maintenu avant la migration de la
  tâche 5 (structure et droits d'accès de Profero Plan).
- 16/12/2026 — Remarque de François en ouvrant Profero Plan : l'étude
  demande un chantier, alors qu'une découpe se fait sur une opération
  (l'immeuble ; un chantier = un logement, il n'existe qu'après la découpe)
  ou sur un bien Invest. Constats en base : 41 opérations, 90 chantiers,
  123 biens, 0 opération liée à un bien, 1 seule étude (« TEST », chantier
  DÉPOT). Proposition : rattacher une étude à un bien OU à une opération,
  plus jamais à un chantier ; l'étude d'un bien suit l'opération qui en est
  issue ; « TEST » passe à l'opération DÉPOT ; ouverture aux conseillers
  Invest.
- 16/12/2026 — Réponse de François : « Oui, je valide les deux, vas-y »
  (rattachement bien / opération et ouverture à l'équipe Invest). Tâche 5
  découpée en 5a (rattachement) et 5b (reprise de la visite).
- 16/12/2026 — Droits d'accès : rien à changer. En base, les 5 utilisateurs
  de l'équipe Invest ont le rôle « commercial » (aucun rôle « conseiller »
  n'est attribué) ; « commercial » fait déjà partie des rôles qui ouvrent
  Profero Plan (`ROLES_PROFERO_PLAN`, `src/espacesPortail.mjs`), et les
  tables `division_*` sont ouvertes à tout le bureau (non-ouvriers). Seul
  l'agent EDL (1 personne) n'y a pas accès. Tâche 5a sans modification des
  droits.
- 16/12/2026 — Demande hors projet de François : logo Profero Plan gris au
  lieu d'orange. En ligne (#757).
- 16/12/2026 — Tâche 5a : dépôt des plans DXF d'une étude dans un dossier
  par étude (`division/etudes/<étude>/`, bucket `chantier-documents`
  inchangé) au lieu d'un dossier par chantier ou par bien : le chemin ne
  dépend plus du rattachement et reste valable quand un bien devient une
  opération. Les règles d'accès du bucket ne lisent pas le chemin (vérifié en
  base) : aucun droit touché. Aucun fichier n'était encore déposé.
- 16/12/2026 — Constat après la tâche 5a : la reprise de la visite terrain
  (bouton « Reprendre la visite terrain ») était déjà en ligne depuis #754,
  menée par une autre session, et fonctionne aussi depuis une étude
  d'opération issue d'un bien. Tâche 5b marquée « en ligne (#754) ».
- 16/12/2026 — Demande hors projet de François : boutons et couleurs de
  l'espace Profero Plan en gris, comme le logo.

## Comptes rendus

### Tâche 1 — Relevé technique dans la visite (en ligne le 16/12/2026, #739)

- Nouvelle carte « Relevé technique du bâtiment » dans l'onglet Visite
  terrain : rubriques A à F importées de `src/Division/releve/catalogue.mjs`,
  état Connu / À confirmer / Inconnu, inconnu par défaut.
- Stockage : `visite_data.mode_visite_terrain.releve_technique` =
  `{ version, catalogue, batiment:{code:{value,status}}, niveaux:{ tous:{…} } }`,
  même forme que les fiches Profero Plan (`preparerEnregistrement` /
  `lireFiche` les acceptent telles quelles) ; seuls les champs répondus
  sont stockés.
- Rappels de la checklist (chauffage, VMC, compteurs, copropriété,
  urbanisme, lots possibles) à côté des questions ; « lots possibles »
  repris seulement sur action, en « À confirmer ».
- Fonction `fichesProferoPlan` prête pour la tâche 5.
- Libellés lisibles et « Connu » (demande de Matthieu), partagés avec
  Profero Plan.
- Aucune migration, aucun droit d'accès touché, aucune donnée réécrite ;
  pas de chiffre financier concerné.
- Limite connue : comme les autres champs de visite, deux appareils
  modifiant la même visite en même temps peuvent s'écraser (seules les
  photos sont fusionnées).

### Tâche 2 — Relevé laser iMapper joint à la visite (en ligne le 16/12/2026, #745)

- Carte « Relevé laser (iMapper) » après le relevé technique : par niveau,
  dépôt du DXF et du PDF iMapper, hauteur sous plafond (vide = « non
  mesurée — 2,50 m par défaut, pas une mesure »), synthèse pièces /
  surfaces calculée avec `releveDepuisDXF` + `calculerMetres` (même calcul
  que la page Plans). Le PDF est stocké, pas analysé.
- Fichiers : `invest-documents/biens/{id}/releve/{niveau}_{horodatage}.{dxf|pdf}`,
  originaux conservés pour la tâche 5.
- Stockage : `visite_data.mode_visite_terrain.releve_laser`
  (`{ version, niveaux:[{ id, libelle, ordre, hsp_m, hsp_statut, fichiers, synthese, importe_le, importe_par }] }`),
  écrit dès l'import / la suppression, fusionné avec la base à chaque
  sauvegarde (niveaux supprimés jamais réintroduits).
- Correction en cours de route : la vérification exigeait l'entrée du
  journal en première position ; une autre mise à jour du jour était passée
  devant → vérifie désormais « entrée présente ».
- Aucune migration, aucun droit d'accès, aucun chiffre financier.
- Pas encore essayé avec un vrai fichier iMapper : demandé à Matthieu.

### Tâche 3 — Photos des éléments techniques (en ligne le 16/12/2026, #748)

- Bloc « Photos des éléments techniques » après le relevé laser : 12 points
  (`POINTS_PHOTO_TECHNIQUES`, clés `tech_*`) avec bouton « Photo », vignettes
  et compteur « n/12 ».
- Correspondance avec les types de contrainte de Profero Plan
  (`contrainte_plan`) : entrée ENTRANCE, chutes SOIL_STACK, arrivée d'eau
  WATER_SUPPLY, compteur d'eau WATER_METER, compteur et tableau électriques
  ELECTRICAL, ventilation VENTILATION, escalier STAIR, murs porteurs
  WALL_STRUCTURE, plancher FLOOR, façades/fenêtres WINDOW ; compteur gaz :
  aucun type dans Profero Plan.
- 12 points au lieu de 11 prévus : arrivée d'eau et compteur d'eau séparés,
  car Profero Plan les distingue.
- Même chemin d'envoi que les photos existantes ; checklist et pourcentage
  de complétion inchangés ; plafond de 60 photos par visite inchangé.
- Premier lancement de la tâche interrompu par une erreur du service (rien
  modifié), relancé.
- Aucune migration, aucun droit d'accès, aucun chiffre financier.

### Tâche 4 — Indicateur « Prêt pour Plan et Découpe » (en ligne le 16/12/2026, #751)

- Carte en tête de la colonne de droite de la visite : Pas prêt / Partiel /
  Prêt avec réserves / Prêt côté visite, liste des manques avec où les
  compléter, blocs repliables « À confirmer », « À faire dans Profero
  Plan », « Déjà recueilli ».
- `bilanPreparation` (src/Division/releve/bilan.mjs) appelé tel quel par
  niveau, sans géométrie simulée (`plan: null`) ; champs indispensables lus
  dans sa sortie (donc dans le catalogue) ; hauteur non mesurée = manque.
- Entrée : sans photo `tech_entree` → « Pas prêt » ; avec photo → en tête de
  « À faire dans Profero Plan » (confirmer l'entrée sur le plan), avec le
  message de Profero Plan. Choix fait pour qu'une visite complète puisse
  être « prête côté visite » sans jamais cacher ce rappel.
- Affichage seul, rien en base. Aucune migration, aucun droit d'accès.
- Limite signalée à Matthieu : libellés « à faire dans Profero Plan » repris
  tels quels de Profero Plan (un peu techniques).

### Tâche 5 — Étude avant achat + reprise de la visite (ARRÊT avant migration, 16/12/2026)

Statut : code prêt sur la branche `claude/visite-plan-decoupe-t5-1797422580`,
migration NON appliquée, en attente de l'accord de Matthieu.

Fait :
- Migration `supabase/migrations/20261216120000_division_etudes_bien_invest.sql`
  (retour arrière : `sql/202612_division_etudes_bien_invest_rollback.sql`) :
  colonne `division_etudes.invest_bien_id` (uuid → invest_biens, on delete
  restrict) + index ; `chantier_id` n'est plus obligatoire ; contrainte « au
  moins un des deux » (les deux possibles, pour garder le lien d'origine quand
  le bien devient une opération). Aucune donnée réécrite, aucune policy,
  aucun droit, aucune fonction ajoutée.
- Vérifié sur la vraie base (lecture seule) : 1 étude, 0 sans chantier ;
  colonne, contrainte et index absents ; policies de `division_etudes` :
  `bureau_all` (permissive) + `profero_collaborateurs_seulement`
  (restrictive), aucune ne lit `chantier_id` ; aucune fonction SECURITY
  DEFINER sur la table ; `invest_biens.id` est un uuid.
- Essai dans une transaction annulée : migration passée, après = 1 étude,
  0 sans chantier, 0 rattachée à un bien ; annulation vérifiée (colonne
  absente, `chantier_id` toujours obligatoire).
- Code (fonctionne avant la migration avec le message « Étude avant achat :
  en attente de mise à jour de la base ») : choix « Un bien (avant achat) »
  dans Profero Plan, bouton « Étudier la découpe dans Profero Plan » dans la
  visite (rôles de Profero Plan seulement), carte « Reprendre la visite
  terrain » dans l'étude (fiche bâtiment, fiches de niveau, niveaux avec
  hauteur seulement si mesurée, import du plan de la visite par niveau sur
  clic ; rien n'est écrasé). Chemin de dépôt du DXF corrigé pour une étude
  sans chantier (`division/bien-<id>/<étude>/`).
- Vérifications : `verif-plan-reprise-visite` (rapides-3, 20 OK) et
  `verif-plan-etude-bien-base` (base-embarquee-6, PGlite, 41 OK).

Points pour décider :
- Visibilité : les études d'un bien sont visibles par tout le bureau, comme
  les études de chantier aujourd'hui (aucun changement de droits). Le bouton
  n'apparaît que pour les rôles de Profero Plan (admin, conducteur,
  commercial, comptable, chargé d'affaires).
- Un bien qui a une étude ne peut plus être supprimé (il faut l'archiver) ;
  la fiche l'annonce.

Question à Matthieu : « J'applique la modification de la base (étude de
découpe possible sur un bien avant l'achat, aucune donnée réécrite, aucun
droit changé) et je mets l'étape 5 en ligne ? »

Réponse de Matthieu (16/12/2026) : « Oui, applique la modification et mets
l'étape 5 en ligne ». Migration appliquée (version enregistrée
20261216125301, fichier renommé). Vérifié après : 1 étude, 0 sans chantier,
0 rattachée à un bien, colonne `invest_bien_id` et contrainte
`division_etudes_rattachement` présentes, policies inchangées
(`bureau_all`, `profero_collaborateurs_seulement`).

Mise en ligne : #754 fusionnée le 16/12/2026, déploiement terminé,
application ouverte sans erreur.

### Tâche 5a — Étude rattachée à un bien ou à une opération (en ligne le 16/12/2026, #761)

- Profero Plan : une seule liste « Bien ou opération » en haut de l'écran,
  deux groupes « Biens Invest » (biens non archivés visibles par
  l'utilisateur) et « Opérations Réno » (opérations non archivées, chargées
  par `chargerOperations` de Rénovation), libellés « nom — adresse ». Plus
  de choix « Un chantier » ni de création d'étude sur un chantier.
- L'étude suit le bien ↔ l'opération : depuis une opération issue d'un bien
  (`operations.invest_bien_id`), ses études + celles du bien ; depuis un
  bien, ses études + celles des opérations qui en sont issues. Rien n'est
  recopié ; un lien illisible est dit à l'écran (pas « aucune étude »).
- Module pur `src/Division/ecrans/rattachementEtude.mjs` (liste, lecture du
  choix, libellés) ; `etudesDonnees.js` : `listerEtudesOperation`,
  `creerEtudeOperation` (création sur chantier supprimée) ;
  `lectureVisiteBien.js` : `operationsDuBien` (lecture seule). La carte
  « Visite terrain du bien » s'appuie sur l'opération de l'étude.
- DXF : un dossier par étude (voir journal des décisions).
- Migration `20261216141058_division_etudes_operation.sql` (préparée sous
  20261216180000) : colonne `operation_id` (→ `operations`, on delete
  restrict, on update cascade) + index ; contrainte
  `division_etudes_rattachement` = exactement un (bien ou opération) ;
  `chantier_id` conservé pour l'historique.
  - Avant : SQL relu ; colonne et sauvegarde absentes ; 1 étude, 1 ligne à
    réécrire ; essai dans une transaction annulée (résultat : « TEST » sur
    l'opération DÉPOT, sauvegarde 1 ligne, 0 étude hors règle), annulation
    vérifiée.
  - Lignes réécrites : 1 (étude « TEST » : chantier DÉPOT → opération DÉPOT,
    chantier conservé).
  - Sauvegarde : `division_etudes_sauvegarde_20261216` (1 ligne ; RLS + seule
    policy RESTRICTIVE `profero_collaborateurs_seulement` ; aucun droit anon /
    authenticated).
  - Après : migration enregistrée (20261216141058) ; « TEST » a
    `operation_id` = opération DÉPOT ; contrainte `num_nonnulls = 1` ;
    policies de `division_etudes` inchangées (`bureau_all`,
    `profero_collaborateurs_seulement`).
- Droits d'accès : rien changé (ni `src/access.js`, ni
  `src/espacesPortail.mjs`, ni fonction SECURITY DEFINER ; seule policy
  posée : celle de la table de sauvegarde). Aucun chiffre financier.
- Vérifications : nouveau `verif-plan-etude-operation-base` (base embarquée,
  données fictives : étude sur bien, sur opération, refus sans rattachement,
  avec les deux ou sur chantier seul, droits inchangés, retour arrière) ;
  `verif-division-page`, `verif-division-ecran-import`,
  `verif-plan-reprise-visite` mis à jour.
- Correction en cours de route (1) : le contrôle « tables adressées toutes
  division_* » prenait le nom d'une colonne passée en paramètre pour une
  table ; et le nom de la table de sauvegarde (avec chiffres) n'était pas
  reconnu par le nouveau contrôle. Corrigé, tout vert.
- Mise en ligne : migration appliquée puis #761 fusionnée aussitôt,
  déploiement terminé, application répond. Le renommage du fichier de
  migration à sa version enregistrée et ce compte rendu suivent dans une
  demande de fusion séparée.
- Points en suspens : aucune étude réelle encore créée sur un bien ou une
  opération ; « Reprendre la visite terrain » (5b) déjà en ligne depuis #754,
  désormais aussi depuis une étude d'opération issue d'un bien.

## Synthèse finale (16/12/2026, complétée après la tâche 5a)

Projet terminé : toutes les tâches sont en ligne (#739, #745, #748, #751,
#754, #761, #770).

Ce qui a changé pour les conseillers (onglet « Visite terrain » d'un bien) :
- relevé technique du bâtiment avec les mêmes questions que Profero Plan
  (Connu / À confirmer / Inconnu), rappels de la checklist ;
- relevé laser iMapper déposé par niveau (plan + PDF), pièces et surfaces
  affichées, hauteur sous plafond « non mesurée » tant qu'elle n'est pas
  saisie ;
- photos des 12 éléments techniques (entrée, chutes, compteurs, tableau,
  ventilation, escalier, murs porteurs, plancher, façades) ;
- indicateur « Prêt pour Plan et Découpe » avec ce qui manque et où le
  compléter ;
- bouton « Étudier la découpe dans Profero Plan » (rôles de Profero Plan,
  dont « commercial » : les 5 personnes de l'équipe Invest y ont accès sans
  changement de droits).

Ce qui a changé dans Profero Plan (pour l'Invest comme pour la Réno) :
- une étude de découpe se rattache à un bien (Invest, avant l'achat) ou à
  une opération (Réno, l'immeuble), plus jamais à un chantier (un chantier
  est un logement : il n'existe qu'après la découpe). Le menu du haut
  devient « Bien ou opération », en deux groupes « Biens Invest » et
  « Opérations Réno » (demande de François) ;
- quand un bien devient une opération, son étude la suit : elle apparaît
  sous l'opération, marquée « bien … (avant achat) », sans rien ressaisir ;
- carte « Reprendre la visite terrain » : fiche bâtiment, niveaux, hauteurs
  mesurées, import du plan de la visite en un clic ; rien n'est écrasé ;
  disponible aussi sur une étude d'opération issue d'un bien ;
- libellés de la fiche de relevé plus lisibles (« Connu », « De 1948 à
  1974 », « Pompe à chaleur »…), partagés avec la visite ;
- hors projet, à la demande de François : logo, boutons et couleurs de
  l'espace en gris au lieu d'orange (#757, #771).

Base de données : deux migrations.
- 20261216125301 (additive) : rattachement possible à un bien, aucune
  donnée réécrite.
- 20261216141058 : rattachement à une opération, exactement un
  rattachement (bien ou opération) par étude. 1 ligne réécrite : l'étude
  « TEST » passe du chantier DÉPOT à l'opération DÉPOT (chantier conservé
  pour l'historique). Sauvegarde : `division_etudes_sauvegarde_20261216`
  (1 ligne).
- Aucun droit d'accès modifié ; aucun chiffre financier touché. En base :
  1 étude avant, 1 étude après.

Points en suspens :
- aucun essai encore avec un vrai relevé iMapper, ni une vraie étude sur un
  bien ou une opération : seule l'étude « TEST » existe. À faire par un
  conseiller ou un conducteur ;
- le PDF iMapper est conservé mais pas lu (surfaces issues du plan) ;
- libellés « à faire dans Profero Plan » de l'indicateur repris tels quels
  de Profero Plan (un peu techniques) ;
- un bien ou une opération qui a une étude de découpe ne peut plus être
  supprimé (archivage seulement) ;
- deux appareils modifiant la même visite en même temps : la dernière
  sauvegarde l'emporte (sauf photos et niveaux laser, fusionnés) ;
- l'entrée du Journal des MAJ de #754 parle encore du choix « Un bien
  (avant achat) », remplacé depuis par « Bien ou opération » : laissée
  comme historique.

Entrées du Journal des MAJ :
- « Visite terrain : relevé technique du bâtiment, avec les mêmes questions
  que Profero Plan »
- « Visite terrain : relevé laser iMapper joint à la visite, niveau par
  niveau »
- « Visite terrain : photos des éléments techniques pour les plans et la
  découpe »
- « Visite terrain : indicateur « Prêt pour Plan et Découpe », avec la liste
  de ce qui manque »
- « Profero Plan : étudier la découpe avant l'achat, directement sur un
  bien, et reprendre la visite terrain »
- « Profero Plan : une étude de découpe se rattache à un bien ou à une
  opération, plus à un chantier »
- hors projet : « Profero Plan : le logo passe en gris » et « Profero
  Plan : les boutons et couleurs de l'espace passent en gris, comme le
  logo »
