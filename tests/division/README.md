# Réponses de référence de Profero Plan (projet « Division de bâtiments »)

**Exemple issu des tests, données fictives.** Tous les plans de ce dossier sont des
fichiers de test synthétiques de Profero Plan (appartements, couloirs et pièces
dessinés pour l'occasion). Aucun n'est un relevé iMapper réel, aucun ne correspond
à un chantier.

## À quoi servent ces fichiers

Le projet réécrit en JavaScript le moteur de Profero Plan (application Python).
La règle du projet est : **mêmes résultats que Profero Plan**. Pour pouvoir le
vérifier, on a fait tourner une fois le vrai moteur Python sur ses fichiers de
test et on a enregistré ses réponses (« réponses de référence »). Chaque module
JavaScript réécrit (tâches 2, 5, 8, 11, 12, 14, 16…) sera comparé à ces réponses
par un script `verif-*` ; une différence est un contrôle rouge.

- `fixtures/*.dxf` : les 6 plans DXF de test de Profero Plan, copiés tels quels.
- `references/<plan>.json` : la réponse du moteur pour chaque plan DXF.
- `references/communs/*.json` : référentiels (contraintes, gammes, règles PRO,
  relevé technique) et cas représentatifs des tests Python de Profero Plan qui ne
  partent pas d'un DXF (plans construits en mémoire).
- `generer_references.py` : le script qui produit tout cela.
- `geometrie/cas-shapely.json` (tâche 2) : résultats de Shapely pour chaque
  opération géométrique du moteur (surfaces, validation, union, intersection,
  différence, tampons, découpes, distances, prédicats, transformations, index
  spatial, polygonisation), appliquée aux polygones des réponses de référence et
  à des cas difficiles (pièce en L, polygone tourné, oblique, trous, points
  dupliqués, polygones invalides). Produit par `geometrie/generer_cas_shapely.py`
  (même environnement Python), contrôlé par `scripts/verif-division-geometrie.mjs`.
- `regles/cas-formes-libres.json` (tâche 8b) : réponses du vrai Profero Plan sur
  un petit plan inventé dont toutes les formes sont non convexes ou obliques
  (pièce en L, pièce en U, pièce « en flèche », pièce concave à bord oblique,
  mur oblique de largeur variable, mur épais avec fenêtre, zones en U, enveloppe
  à pan coupé ; tout le plan tourné de 23°). Couvre la validation des
  géométries (9 cas), le moteur de règles contextuel (22 actions × 4 gammes =
  88 verdicts : cloisons dans / hors de l'enveloppe, contact ou traversée d'un
  accès linéaire, d'une entrée ponctuelle, d'une zone interdite en U, d'une zone
  verrouillée ; pièce d'eau concave ; façade, ouverture et démolition de murs
  obliques ; rampant non convexe) et les règles PRO-001 à PRO-010 (14 cas, dont
  PRO-005 dans une chambre en U et en flèche, PRO-006 sur 6 formes, PRO-008 avec
  rotation de repère). Produit par `regles/generer_cas_formes.py`, contrôlé par
  `scripts/verif-division-regles.mjs`. Exemple issu des tests, données fictives.

  ```bash
  /tmp/venv-profero/bin/python tests/division/regles/generer_cas_formes.py /chemin/Planning-chantier
  node scripts/verif-division-regles.mjs
  ```

  Déterministe (aucun hasard, aucune horloge ; vérifié : deux exécutions avec
  des graines de hachage Python différentes donnent le même fichier). Les
  coordonnées sont arrondies à 6 décimales avant le calcul, pour que le moteur
  JavaScript lise exactement les mêmes nombres que Python.

- `releve-reel/correspondance-g2.json` (tâche 6) : **données réelles du dépôt**
  (pas un plan de test). Réponses du vrai Profero Plan (`import_dxf`) sur le relevé
  iMapper réel `scripts/fixtures/releve-imapper-reference.dxf` (empreinte sha256
  enregistrée), plan G2, avec une correspondance de calques : `A-AREA` = pièce,
  `A-AREA-ONE-POLYLINE` = pièce, puis les deux ensemble. Sans correspondance, le
  moteur ne reconnaît aucune pièce sur ce relevé (contours classés « inconnus ») ;
  avec l'un des deux calques : 6 pièces, 56,72 m² ; avec les deux : 12 pièces
  (chaque contour en double, les deux calques portent les mêmes contours).
  Produit par `releve-reel/generer_correspondance.py`, contrôlé par
  `scripts/verif-division-ecran-import.mjs`.

  ```bash
  <venv Profero Plan>/bin/python tests/division/releve-reel/generer_correspondance.py /chemin/Planning-chantier
  ```

- `etat/cas-etat-versions.json` (tâche 9) : réponses du vrai Profero Plan sur l'état du
  plan et ses versions. Exemple issu des tests, données fictives (plans de test
  `imapper_like_cm.dxf`, plan G1, et `appartement_12x9_mm.dxf`). Trois familles :
  - `operations` (75 cas) : chaque opération d'édition (`classify`, `confirm_elements`,
    `set_wall_structure`, `add_constraint`, `update_constraint`, `delete_constraint`,
    `set_locked`, `set_comment`) et ses refus (élément verrouillé, introuvable, cible de
    mauvais type, catalogue, doublon, opération inconnue, lot atomique…), calculés par la
    fonction pure `apply_operations`, avec la différence `diff_states` ;
  - `differences` (4 cas) : `diff_states` sur des états construits à la main (objets ajoutés
    ou retirés, champs non détaillés, `0.0` contre `None`, état vide) ;
  - `versions` (7 scénarios, 106 étapes) : la couche base de Profero Plan
    (`persistence/editing.py` : éditions, annuler, rétablir, jalons, comparaison, conflits de
    version, refus sur élément verrouillé ; `persistence/plans.py` : import et réimport)
    rejouée sur une base SQLite temporaire créée par les migrations de Profero Plan, en
    suivant les scénarios de ses tests (`test_phase2.py` : 02, 05, 06, 06b, 07, 09, 10,
    catalogue ; `test_persistence.py` : confirmation et conflit). Chaque étape enregistre la
    version créée (numéro, parent, origine, `version_etat`, `etat_parent`, `pile_retablir`,
    libellé, résumé), « peut annuler / rétablir », ou l'erreur ; puis l'historique complet.
    Les états sont écrits en différence de l'état importé (contraintes complètes + objets
    modifiés).

  Identifiants stables : objets `obj-0001`… (compteur remis à zéro à chaque import),
  contraintes `ctr-0001`… (compteur remis à zéro à chaque cas ou scénario), niveau
  `niveau-1`. Produit par `etat/generer_cas_etat.py`, contrôlé par
  `scripts/verif-division-etat.mjs`, qui vérifie en plus qu'annuler puis rétablir redonne
  l'état exact et qu'aucune action ne modifie une version déjà enregistrée.

  ```bash
  /tmp/venv-profero/bin/python tests/division/etat/generer_cas_etat.py /chemin/Planning-chantier
  node scripts/verif-division-etat.mjs
  ```

  Déterministe (vérifié : deux exécutions avec des graines de hachage Python différentes
  donnent le même fichier). La base SQLite est créée dans un dossier temporaire, supprimé
  à la fin ; le dépôt Profero Plan n'est pas modifié.
- `releve/cas-releve.json` et `releve/cas-bibliotheque.json` (tâche 11) : réponses du
  vrai Profero Plan pour le relevé technique. Exemple issu des tests, données fictives
  (plans synthétiques de Profero Plan, murs et points inventés).
  - `cas-releve.json`, produit par `releve/generer_cas_releve.py` : le script lance
    l'application Profero Plan complète (API + service du relevé) sur une base SQLite
    temporaire, jetée à la fin, et rejoue les scénarios de `test_survey.py`,
    `test_rt2.py` et `test_survey_compare.py` plus quelques variantes. Il enregistre
    62 étapes de fiches (enregistrer, annuler, rétablir, rattachement, avec les
    erreurs), 18 bilans de préparation, 2 contextes transmis aux moteurs,
    10 comparaisons aux métrés (+ 3 mesures de contours) et 400 affectations
    d'OR-Tools (matrices à graine fixe, beaucoup d'ex æquo). **Bilan de
    préparation** : Profero Plan le calcule en lisant la base ; pendant l'appel réel,
    le script intercepte ce que le bilan lit (fiches, niveau, état du plan, statut de
    la géométrie, rapport de préparation 3A, règles non évaluables, existence d'une
    variante) et l'enregistre comme entrées du cas, à côté de la réponse. Les
    identifiants tirés au hasard sont remplacés par des compteurs (`id-0001`,
    `ctr-0001`, `lot-0001`).
  - `cas-bibliotheque.json`, produit par `releve/generer_cas_bibliotheque.mjs` : la
    bibliothèque d'équipements de Profero Plan est écrite en TypeScript côté interface
    (`apps/web/src/features/survey/library.ts`) ; le script charge ce fichier d'origine
    (Node 22, types effacés) et enregistre 323 accrochages aux parois, 14 aperçus et
    42 changements de repère entre niveaux.

  ```bash
  /tmp/venv-profero/bin/python tests/division/releve/generer_cas_releve.py /chemin/Planning-chantier
  node --experimental-strip-types tests/division/releve/generer_cas_bibliotheque.mjs /chemin/Planning-chantier
  node scripts/verif-division-releve.mjs
  ```

  Déterministes (vérifié : deux exécutions, dont une avec une autre graine de hachage
  Python, donnent le même fichier). Contrôlés par `scripts/verif-division-releve.mjs`.

## Comment ils ont été produits

- Profero Plan : dépôt `Planning-chantier`, commit
  `ca7fb8ab0472118bfe7ed11ced09dfea91eee381` (enregistré aussi dans chaque JSON,
  champ `profero_plan.commit`).
- Python 3.12.3, Shapely 2.2.0 (GEOS 3.14.1), ezdxf 1.4.5, OR-Tools 9.15.6755
  (versions exactes de Profero Plan ; détail dans `references/communs/environnement.json`).
- Avant de produire les références, les tests de Profero Plan ont été lancés :
  245 réussis, 14 ignorés (tests qui demandent un vrai export iMapper ou une clé
  OpenAI, absents ici : c'est normal), 0 échec.
- Le script appelle directement les fonctions de calcul de Profero Plan (import
  DXF, géométrie, règles, générateurs), sans serveur ni base de données. Les
  étapes que l'application fait en base (valider la géométrie, appliquer les
  opérations de saisie) sont reproduites avec les mêmes fonctions pures.

## Comment les régénérer

À ne faire que si Profero Plan change (les références décrivent une version précise).

```bash
# 1. environnement Python de Profero Plan (une fois, hors du dépôt)
uv venv --python 3.12 /tmp/venv-profero
uv pip install --python /tmp/venv-profero/bin/python -r /chemin/Planning-chantier/services/api/pyproject.toml pytest httpx
# 2. production (écrase fixtures/ et references/)
/tmp/venv-profero/bin/python tests/division/generer_references.py /chemin/Planning-chantier
# 3. contrôle
node scripts/verif-division-references.mjs
```

Le script ne modifie pas le dépôt Profero Plan. Lancé deux fois, il produit
exactement les mêmes fichiers (vérifié, y compris avec des graines de hachage
Python différentes).

## Règles d'écriture des JSON

- **Arrondis** : tous les nombres décimaux sont arrondis à 9 chiffres après la
  virgule (`round(x, 9)` de Python, arrondi au pair) ; `-0.0` est écrit `0.0`.
  Un nombre impossible serait écrit `"NaN"` ou `"Infinity"` (aucun n'apparaît
  aujourd'hui). Pour comparer le moteur JavaScript, utiliser une tolérance
  (1e-6 m² pour les surfaces, comme prévu au projet), pas une égalité stricte.
- **Ordre** : clés triées ; ensembles écrits en listes triées ; listes du moteur
  gardées dans l'ordre du moteur (l'ordre fait partie du résultat : rangs des
  scénarios, ordre des éléments importés…).
- **Identifiants** : l'application d'origine tire des identifiants au hasard
  (UUID) pour les objets importés et les contraintes créées. Ici, ils sont
  remplacés par des identifiants stables : `obj-0001`, `obj-0002`… dans l'ordre
  de l'import, et `ctr-0001`, `ctr-0002`… dans l'ordre de création des
  contraintes (compteur remis à zéro pour chaque plan). Le moteur trie souvent
  par identifiant : le moteur JavaScript doit recevoir **ces mêmes
  identifiants** pour reproduire les mêmes réponses. Les identifiants déjà
  calculés par le moteur (lots, empreintes de scénarios, espaces `sp-…`,
  cloisons, portes) sont conservés tels quels.
- **Pas d'horodatage ni de durée.** Le nom aléatoire du fichier temporaire
  d'import, cité par un message d'erreur d'ezdxf, est remplacé par
  `<fichier temporaire>.dxf`.
- **Entrées partagées** (fichiers `communs/` avec des `cas`) : les gros objets
  communs à plusieurs cas (plan, état de travail, évaluation 3B) sont écrits une
  fois dans `entrees_partagees` et cités par une clé de 12 caractères.
- Niveau utilisé pour les plans DXF : `niveau-1`, libellé « RDC », altitude et
  hauteur sous plafond inconnues ; géométrie « validée » si le moteur ne trouve
  aucun blocage (échelle confirmée), validation technique non faite.

## Ce qui est couvert

| Module de Profero Plan | Couverture | Où |
|---|---|---|
| Import DXF : unités, transformation, éléments classés (identifié / proposé / inconnu), textes, cotes, blocs, marqueurs iMapper, contours reconstruits avec surfaces, murs et ouvertures proposés, plans multiples, avertissements, rejets, erreurs | couvert | `references/<plan>.json` (`import`, `import_par_plan`, `import_plan_inconnu`), `communs/geometrie-import.json` (fichiers vides, corrompus, DWG, unité absente ou imposée, correspondance de calques) |
| Géométrie : validation des polygones, surfaces | couvert | `plan_complet.geometrie`, `communs/geometrie-import.json` (`polygones`) |
| Classification des noms de calques et de blocs | couvert | `communs/geometrie-import.json` |
| Validation de la géométrie (blocages), revue, sortie paramétrique (préparation 3D) | couvert | `plan_complet` de chaque plan |
| Opérations de saisie (confirmer, contraintes, nature des murs, verrou) et différence entre versions | partiel : celles des parcours de test | `parcours_application` (enfilade, plateau), cas du moteur de règles (iMapper) |
| Opérations de saisie : toutes les opérations et leurs refus, différence entre états (tâche 9) | couvert : 75 + 4 cas | `etat/cas-etat-versions.json` (`operations`, `differences`) |
| Versions du plan : édition, annuler, rétablir, jalons, comparaison, conflits, réimport (tâche 9) | couvert : 7 scénarios, 106 étapes + historiques | `etat/cas-etat-versions.json` (`versions`) |
| Référentiel des contraintes (5 catégories, 38 types, version 1.2.0) | couvert | `communs/catalogue-contraintes.json` |
| Gammes (configuration par défaut, configurations refusées) | couvert | `communs/gammes.json` |
| Moteur de règles contextuel (R00–R16, gammes) | couvert : 10 cas, 104 évaluations | `imapper_like_cm.json` (`moteur_regles_plan_G1`) |
| Règles PRO-001 à PRO-010 (référentiel, réglages, synthèse) | couvert : 40 cas | `communs/regles-pro-referentiel.json`, `communs/regles-pro-cas.json`, et sur chaque variante 3B des plans DXF |
| Validation des géométries, moteur de règles et règles PRO sur des formes non convexes ou obliques | couvert : 9 + 88 + 14 cas | `regles/cas-formes-libres.json` (tâche 8b) |
| Générateur 3A : rapport de préparation, scénarios (lots, scores, statuts, réserves, diagnostics) | couvert : 27 cas des tests + 16 lancements sur les DXF | `communs/generateur-3a.json`, `generateur_3a_par_defaut` et `parcours_application.generateur_3a` |
| Redécoupage 3B : opérations, évaluation, générateur de variantes, formes en L / obliques / tournées | couvert : 29 cas + 3 lancements sur les DXF | `communs/redecoupage-3b.json`, `parcours_application.redecoupage_3b` |
| Usages : générateur d'affectations | couvert : 7 cas | `communs/usages.json` |
| Relevé technique : catalogue des fiches A–F | couvert | `communs/releve-technique-catalogue.json` |
| Relevé technique : fiches (versions, annuler / rétablir, erreurs), rattachement des niveaux, bilan de préparation, contexte des moteurs, comparaison aux métrés, affectation OR-Tools, bibliothèque d'équipements | couvert : 62 + 18 + 2 + 13 + 400 + 381 cas (tâche 11) | `releve/cas-releve.json`, `releve/cas-bibliotheque.json` |

## Ce qui n'est pas couvert (et pourquoi)

- **Bilan de préparation du relevé technique** : couvert depuis la tâche 11
  (`releve/cas-releve.json`, entrées interceptées pendant l'appel réel). Le rapport de
  préparation 3A et les règles non évaluables y sont des ENTRÉES : leur calcul relève
  des tâches 12 (générateur 3A) et 14 (variantes 3B).
- **Fiches de relevé remplies** : les fixtures n'en contiennent pas ; les
  moteurs reçoivent un relevé vide (comme un niveau sans fiche dans
  l'application).
- **Actualisation / rebasage des variantes 3B** (`redistribution.rebase`) et
  **révisions** (annuler, rétablir, sauvegarder une variante) : enchaînés par la
  couche base de données ; non exportés ici. À reprendre à la tâche 14.
- **Versions du plan** (annuler / rétablir / jalons) : gérées par la base ; non
  couvertes par la tâche 1, elles le sont depuis la tâche 9 (`etat/`, voir plus haut).
- **Comparaison avec un relevé iMapper réel** : la comparaison elle-même
  (`importers.survey_compare`) est couverte depuis la tâche 11 sur des rapports
  synthétiques ; les tests sur exports réels restent impossibles (aucun export réel
  disponible, les tests correspondants de Profero Plan sont eux-mêmes ignorés).
- **Assistant IA** : réponses d'un fournisseur simulé ou d'OpenAI, pas un calcul
  déterministe ; il sera rebranché sur le service IA de l'application.
- **Exports** (JSON de l'API) : simple mise en forme des données déjà couvertes.
