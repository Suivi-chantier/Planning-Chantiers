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

- `redecoupage/cas-redecoupage.json` (tâche 14) : réponses du vrai Profero Plan pour les
  variantes 3B versionnées et leur actualisation sur un relevé modifié. Exemple issu des tests,
  données fictives (plateau synthétique de Profero Plan). Produit par
  `redecoupage/generer_cas_redecoupage.py` : le script lance l'application Profero Plan complète
  (API + persistance des variantes) sur une base SQLite temporaire, jetée à la fin, et rejoue les
  scénarios de `test_redistribution_api.py` et `test_rt2.py` plus quelques variantes :
  - `scenarios` (9 parcours, 75 étapes) : copie de travail d'un scénario 3A, générateur mode B
    (variantes d'un même lot), aperçu, opérations acceptées et refusées (espace résiduel,
    traversée d'un mur, introuvable, pièce verrouillée), annuler, rétablir, sauvegarder, conflits
    de version, lecture, comparaison au relevé courant et rebasage (chute déplacée, fenêtre
    ajoutée, porte déconfirmée, hauteur du niveau, fiches du relevé, second niveau rattaché,
    diamètre et commentaire, pièce reclassée → conflit, rien à actualiser ; refus : confirmation
    absente, concurrence, relevé modifié depuis l'aperçu). Pour chaque étape : la requête, la
    réponse de l'API (sans horodatages), TOUT ce que Profero Plan a lu en base pour la calculer
    (environnement du niveau, bases de calcul, états du plan comparés, fiches, versions du plan,
    réglages PRO, scénario 3A de départ), puis la variante telle qu'elle est en base (toutes ses
    révisions, avec l'ordre d'insertion des dictionnaires de l'état, que le tri des clés du JSON
    ferait perdre) ;
  - `fonctions` (14 cas) : fonctions pures du rebasage (`plan_changes`, `references`, `conflicts`,
    `apply_attribute_updates`, évaluations avant / après) sur des plans construits en mémoire (cas
    de `test_rt2.py` : mur qualifié porteur, mur déplacé, pièce ajoutée ; et variantes : pièce
    supprimée, reclassée, modifiée à 1e-8 m près, contraintes ajoutées, supprimées, modifiées) ;
  - `bilans` (3 cas) : règles non évaluables et existence d'une variante pour le bilan de
    préparation (`_rules_not_evaluable`, `_latest_variant`) : plan sans affectation, dernière
    variante, réglage PRO enregistré ; entrées interceptées pendant l'appel réel.

  Identifiants tirés au hasard remplacés par des compteurs (`id-0001`, `ctr-0001`, `lot-0001`).
  La règle de départage du générateur 3A (`departage_3a.py`) est appliquée comme pour les autres
  références (le générateur mode B appelle le générateur 3A).

  ```bash
  /tmp/venv-profero/bin/python tests/division/redecoupage/generer_cas_redecoupage.py /chemin/Planning-chantier
  node scripts/verif-division-redecoupage.mjs            # + --releve-reel pour les durées sur le relevé réel
  ```

  Déterministe (vérifié : deux exécutions, dont une avec une autre graine de hachage Python,
  donnent le même fichier). Le dépôt Profero Plan n'est pas modifié.

- `assistant/references-assistant.json` : assistant IA de Profero Plan (`app/assistant`) —
  réduction de l'historique, contrôle avant appel, limites, propositions de réglages et de
  génération, validation des arguments d'outils, consignes du système. Produit sans aucun appel
  au modèle par `assistant/generer_references_assistant.py`, contrôlé par
  `scripts/verif-division-assistant.mjs` (modèle simulé, aucun appel réseau).

  ```bash
  cd /chemin/Planning-chantier/services/api && PYTHONPATH=. /tmp/venv-profero/bin/python \
    /chemin/tests/division/assistant/generer_references_assistant.py /chemin/tests/division/assistant/references-assistant.json
  node scripts/verif-division-assistant.mjs
  ```

- `usages/cas-usages.json` (tâche 16) : réponses du vrai Profero Plan pour les usages des pièces
  (saisie, statuts) et le générateur d'affectations d'usages (`app/usages/generator.py`, version
  3c2.1.0). Exemple issu des tests, données fictives (plans synthétiques de Profero Plan). Produit
  par `usages/generer_cas_usages.py`, qui reprend le banc de `redecoupage/generer_cas_redecoupage.py`
  (application complète sur une base SQLite temporaire, jetée à la fin). Trois familles :
  - `scenarios_3a` (27 cas) : le générateur d'affectations sur CHAQUE scénario 3A des parcours de
    test (enfilade, plateau), avec des variantes de paramètres (typologie imposée à un lot, typologies
    permises et nombre de propositions, gabarits relevés) et un réglage PRO enregistré (PRO-003) ;
  - `variantes_3b` (15 cas) : le générateur sur chaque variante du générateur mode B des tests ;
  - `parcours` (3 parcours, 28 étapes et un relevé du contexte) : l'enchaînement par l'API — catalogue des usages, copie de
    travail, saisie (usage inconnu, existant, projeté, verrou, refus), propositions enregistrées
    comme variantes (origine USAGES), paramètres refusés, aucune solution, confirmation, annuler,
    rétablir, sauvegarder, lecture. Pour chaque étape : la requête, la réponse, ce que Profero Plan
    a lu en base, puis chaque variante telle qu'elle est en base (avec l'ordre d'insertion des
    dictionnaires de l'état).

  Identifiants tirés au hasard remplacés par des compteurs (`id-0001`, `lot-0001`). Les gros objets
  communs (plans, états, évaluations) sont écrits une fois dans `entrees_partagees`.

  ```bash
  /tmp/venv-profero/bin/python tests/division/usages/generer_cas_usages.py /chemin/Planning-chantier
  node scripts/verif-division-usages.mjs                 # + --releve-reel pour le relevé réel G2
  ```

  Le contrôle rejoue aussi les parcours en relisant chaque écriture à travers un faux client qui
  range les clés comme jsonb (ordre rétabli par `src/Division/redecoupage/etatBase.mjs`, clé
  `_ordre_cles`). Déterministe (vérifié avec une autre graine de hachage Python). Le dépôt Profero
  Plan n'est pas modifié.

- `exports/cas-exports.json` (tâche 18) : les trois fichiers JSON de l'espace « Exports » de
  Profero Plan (`scenario_<libellé>.json`, `parametrique_<niveau>.json`, `rapport_import.json`),
  c'est-à-dire les réponses de son API (sérialisation de FastAPI, sans arrondi) que le navigateur
  écrivait avec `JSON.stringify(données, null, 2)`. Vrai Profero Plan sur une base SQLite
  temporaire : 6 plans de test (exemple issu des tests, données fictives ; parcours enfilade et
  plateau avec leurs 8 générations 3A, contraintes d'exemple sur l'appartement) et le relevé
  iMapper réel G2 (A-AREA = pièce). Identifiants et dates de la base remplacés par `<base>`.
  Produit par `exports/generer_cas_exports.py`, contrôlé par `scripts/verif-division-exports.mjs`.
  Le bilan de tous les contrôles est dans `CONFORMITE.md` (`scripts/verif-division-conformite.mjs`).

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

## Modifications locales : règle de départage (décision de François du 09/12/2026)

Les références du générateur 3A (`communs/generateur-3a.json`, et les parties
`generateur_3a_par_defaut` / `parcours_application.generateur_3a` des six plans DXF)
ne sont **pas** la sortie brute de Profero Plan : leur en-tête porte
`profero_plan.modifications_locales` = « règle de départage (décision de François du
09/12/2026) : tests/division/departage_3a.py ». Les autres familles (import,
géométrie, règles, 3B, usages, relevé) sont la sortie brute, inchangée octet pour octet.

**Pourquoi.** Profero Plan choisit les scénarios avec CP-SAT (OR-Tools), limité à 5
solutions par nombre de lots. Quand plusieurs découpages ont le même objectif à la
limite, CP-SAT garde ceux qu'il trouve en premier : le résultat dépend alors de la
graine, du nombre de fils et de l'ordre des candidats. Étude faite (tâche 12) sur les
43 lancements des références : 15 appels du solveur ont un groupe d'ex aequo coupé à la
limite ; en changeant seulement la graine, 8 fils ou l'ordre des candidats, 3 à 13
lancements sur 43 changent de scénarios. Preuve sur un modèle identique (enfilade,
3 lots) : graines 0 et 7 gardent en 5e position [R1][R3][R4,R5,R6], graine 1 garde
[R1][R2,R3][R5,R6]. Aucun programme JS ne peut reproduire ce hasard : il fallait une règle.

**La règle** (`departage_3a.py`, appliquée à une COPIE en mémoire du moteur, le dépôt
Profero Plan n'est pas modifié) : CP-SAT énumère TOUTES les solutions de chaque niveau
d'objectif (du meilleur vers le moins bon) ; à objectif égal pour un même ensemble de
lots, on garde la plus petite liste triée de pièces converties en circulation ; le
groupe d'ex aequo coupé par la limite est départagé par : sans point bloquant d'abord,
puis score le plus haut, puis le moins de réserves, puis empreinte croissante.

**Effet mesuré** : 12 lancements sur 43 changent par rapport à la sortie brute.
11 par la règle (communs : enfilade 3 lots, graine 7, R6 sans liaison, zone interdite,
confort abaissé, HSP 2,0, données complètes, poids surface seule ; enfilade_m parcours
ECONOMIQUE / EQUILIBREE / AMBITIEUSE à 3 lots), 1 par l'arrondi des entrées (ci-dessous :
« typologies demandées T2 », diagnostics seulement). `verif-division-references` reste
vert sans changer d'empreinte de fixture.

**Arrondi des entrées.** Les 27 cas communs construisent leurs pièces en Python ; leurs
coordonnées sont arrondies (9 décimales, comme le JSON) AVANT le calcul, pour que le JS
lise exactement les mêmes nombres (sinon 59,999999999 m² au lieu de 60 change une typologie).

**Cas aléatoires** : `generateur/cas-aleatoires.json` (120 plans en grille, graine
20261209, 45 aboutis / 75 sans solution), calculés par Profero Plan avec la même règle :

```bash
/tmp/venv-profero/bin/python tests/division/generer_references.py /chemin/Planning-chantier
/tmp/venv-profero/bin/python tests/division/generateur/generer_cas_aleatoires.py /chemin/Planning-chantier
node scripts/verif-division-generateur.mjs            # + --releve-reel pour les durées sur le relevé réel
```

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
| Générateur 3A : rapport de préparation, scénarios (lots, scores, statuts, réserves, diagnostics) | couvert : 27 cas des tests + 16 lancements sur les DXF + 120 cas aléatoires (avec la règle de départage, voir plus haut) | `communs/generateur-3a.json`, `generateur_3a_par_defaut` et `parcours_application.generateur_3a`, `generateur/cas-aleatoires.json` |
| Redécoupage 3B : opérations, évaluation, générateur de variantes, formes en L / obliques / tournées | couvert : 29 cas + 3 lancements sur les DXF | `communs/redecoupage-3b.json`, `parcours_application.redecoupage_3b` |
| Redécoupage 3B : révisions (aperçu, annuler, rétablir, sauvegarder, conflits), actualisation / rebasage sur un relevé modifié, entrées mode B du bilan de préparation (tâche 14) | couvert : 9 parcours (75 étapes, vrai Profero Plan sur base temporaire) + 14 cas de fonctions pures + 3 bilans | `redecoupage/cas-redecoupage.json` |
| Usages : générateur d'affectations | couvert : 7 cas + 27 scénarios 3A + 15 variantes 3B (tâche 16) | `communs/usages.json`, `usages/cas-usages.json` |
| Usages : saisie, statuts, propositions enregistrées comme variantes, confirmation, annuler / rétablir (tâche 16) | couvert : 3 parcours, 28 étapes (vrai Profero Plan sur base temporaire) | `usages/cas-usages.json` (`parcours`) |
| Relevé technique : catalogue des fiches A–F | couvert | `communs/releve-technique-catalogue.json` |
| Relevé technique : fiches (versions, annuler / rétablir, erreurs), rattachement des niveaux, bilan de préparation, contexte des moteurs, comparaison aux métrés, affectation OR-Tools, bibliothèque d'équipements | couvert : 62 + 18 + 2 + 13 + 400 + 381 cas (tâche 11) | `releve/cas-releve.json`, `releve/cas-bibliotheque.json` |

## Ce qui n'est pas couvert (et pourquoi)

- **Bilan de préparation du relevé technique** : couvert depuis la tâche 11
  (`releve/cas-releve.json`, entrées interceptées pendant l'appel réel). Le rapport de
  préparation 3A et les règles non évaluables y sont des ENTRÉES : leur calcul relève
  des tâches 12 (générateur 3A) et 14 (variantes 3B ; couvert par
  `redecoupage/cas-redecoupage.json`, famille `bilans`).
- **Fiches de relevé remplies** : les fixtures n'en contiennent pas ; les
  moteurs reçoivent un relevé vide (comme un niveau sans fiche dans
  l'application).
- **Actualisation / rebasage des variantes 3B** et **révisions** : couverts depuis la
  tâche 14 (`redecoupage/cas-redecoupage.json`, voir plus haut) ; le générateur d'affectations
  d'usages appelé par l'API l'est depuis la tâche 16 (`usages/cas-usages.json`). Reste non
  couvert : l'ordre de la liste des variantes (date de création, gérée par la base).
- **Versions du plan** (annuler / rétablir / jalons) : gérées par la base ; non
  couvertes par la tâche 1, elles le sont depuis la tâche 9 (`etat/`, voir plus haut).
- **Comparaison avec un relevé iMapper réel** : la comparaison elle-même
  (`importers.survey_compare`) est couverte depuis la tâche 11 sur des rapports
  synthétiques ; les tests sur exports réels restent impossibles (aucun export réel
  disponible, les tests correspondants de Profero Plan sont eux-mêmes ignorés).
- **Assistant IA** : réponses d'un fournisseur simulé ou d'OpenAI, pas un calcul
  déterministe ; il sera rebranché sur le service IA de l'application.
- **Exports** (JSON de l'API) : non couverts par la tâche 1 ; couverts depuis la tâche 18
  (`exports/cas-exports.json`).
