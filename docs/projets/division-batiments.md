# Projet : Division de bâtiments (intégration de Profero Plan)

Dec 9, 2026 · @General

Rédigé par Claude le 09/12/2026 à partir des réponses de François dans la
conversation : **à relire et corriger par François avant de lancer le projet.**
Règles complètes : `CLAUDE.md`, section « Projets longs : travail en autonomie ».

Source reprise : dépôt `Suivi-chantier/Planning-chantier` (application
« Profero Plan », Phase 3B + RT.2, environ 17 000 lignes de moteur Python et
12 000 lignes d'interface). Ce dépôt reste en l'état : il sert de référence.

---

<!-- Sections de François : Claude ne les modifie jamais. -->

## Objectif métier

Intégrer à l'application une page **« Plan v2 »** (nom provisoire, à renommer plus tard) qui reprend
toutes les fonctionnalités de Profero Plan. Elle aide à étudier la division d'un
bâtiment existant en logements, sous forme d'une étude de préfaisabilité. Elle ne
remplace pas un plan d'exécution. On y fait, sans quitter l'application :

- l'import du relevé iMapper (DXF), avec contrôle et validation de la géométrie ;
- la saisie des contraintes : murs porteurs, gaines, chutes, fenêtres, zones
  interdites, hauteurs, etc. ;
- le relevé technique (fiches A–F) ;
- la génération de scénarios de découpe : regroupement de pièces (mode A) et
  redécoupage avec nouvelles cloisons et circulations (mode B), dans les trois
  gammes économique, équilibrée et ambitieuse ;
- la comparaison, l'édition et les versions des scénarios ;
- l'assistant IA, qui propose et ne fait jamais rien sans confirmation ;
- les exports de données.

Chaque étude est **rattachée à un chantier existant**. La page est visible des
**admins et des conducteurs** dès le départ.

## Règles et invariants

1. **Tout est réécrit en JavaScript dans l'application** : aucun service Python
   à héberger à part. Les données vivent dans Supabase, les calculs dans des
   modules purs `.mjs` (invariant de `CLAUDE.md`).
2. **Mêmes résultats que Profero Plan.** Sur les fichiers de test de Profero
   Plan (DXF synthétiques), le moteur réécrit donne les mêmes surfaces, les
   mêmes statuts, les mêmes réserves et les mêmes scénarios que l'original. Les
   réponses de l'original sont enregistrées une fois pour toutes (« réponses de
   référence ») et comparées par les scripts `verif-*`.
3. **Les principes de Profero Plan sont conservés** : mètres partout ; surfaces
   calculées seulement par le moteur ; une donnée inconnue n'est jamais un
   « conforme » (UNKNOWN ≠ PASS) ; aucune IA dans la chaîne géométrique ; le
   meilleur statut possible reste « préfaisable à confirmer » ; un scénario ne
   modifie jamais le plan source.
4. **Une impossibilité reste visible** : un calcul qui n'aboutit pas, ou une
   recherche de scénarios coupée par la limite de temps, l'affiche comme tel.
5. **Rien n'est modifié dans l'existant de l'application** (plans, relevés,
   chantiers). L'import iMapper existant (`releveImapper.mjs`) peut être
   réutilisé ou étendu, sans changer son comportement pour les pages actuelles.
6. Nouvelles tables avec la policy `profero_collaborateurs_seulement` ;
   nouvelle page dans `src/access.js` ; entrée dans `journalMaj.js`.
7. L'assistant IA passe par le service IA déjà en place (`/api/ai`), avec un
   plafond de coût, au lieu d'OpenAI.

## Hors périmètre

- Ce que Profero Plan ne faisait pas encore : exports PDF/DXF, import PDF ou
  image, DWG, rendu 3D, redécoupage multi-niveaux.
- La reprise des projets de démonstration enregistrés en local dans Profero
  Plan.
- Le branchement aux autres pages (phasage, chiffrage, espace ouvrier).
- La suppression du dépôt Profero Plan.

## Description des étapes

1. **Fondations** : réponses de référence enregistrées, modules de géométrie,
   tables, page vide visible des admins et conducteurs, étude rattachée à un
   chantier.
2. **Relevé** : import DXF iMapper (contours, murs, ouvertures, plans
   multiples), affichage du plan, niveaux et hauteurs, validation de la
   géométrie.
3. **Contraintes** : référentiel de contraintes, outils de saisie (point, ligne,
   zone, nature des murs, verrou, commentaire), moteur de règles, règles
   PRO-001 à 010, gammes, versions (annuler, rétablir, jalons, comparaison),
   validation technique.
4. **Relevé technique** : fiches A–F, bibliothèque d'équipements, bilan de
   préparation.
5. **Découpes mode A** : rapport de préparation, génération des scénarios par
   regroupement, classement, comparateur.
6. **Découpes mode B** : redécoupage, édition des variantes, révisions,
   actualisation des variantes.
7. **Usages et assistant IA**, puis **exports** de données.

À la fin de chaque étape, la partie concernée fonctionne dans l'application sur
un vrai relevé iMapper déjà en base.

## Validation automatique

Règle par défaut de `CLAUDE.md`, avec ces ajouts :

- une différence entre le moteur réécrit et les réponses de référence de
  Profero Plan est un contrôle rouge : on ne met pas en ligne ;
- aucune écriture dans les tables existantes (`plans`, `chantiers`…) depuis la
  nouvelle page ;
- comptes rendus avec captures faites sur un vrai relevé, jamais sur un exemple
  inventé (sinon mention « exemple issu des tests, données fictives »).

---

<!-- Sections de Claude : mises à jour après chaque tâche et avant tout arrêt. -->

## Tâches

Statuts : à faire, en cours, en attente de François, en ligne, bloquée, abandonnée.
Tous les fichiers vivent dans `src/Division/` (modules purs `.mjs` + façade
`.js`, composants courts). Les réponses de référence et les fichiers de test
vivent dans `tests/division/`.

| N° | Tâche | Statut | Validation | Preuve de réussite | Demande de fusion |
|----|-------|--------|------------|--------------------|-------------------|
| 1 | **Étape 1** — Réponses de référence : script (dans une copie locale de Profero Plan) qui fait tourner le moteur Python sur les 6 DXF de test et enregistre en JSON imports, surfaces, contrôles, règles, scénarios 3A/3B. Copie des DXF et des JSON dans `tests/division/`. Aucun écran. | en ligne | Contrôles verts | JSON produits par le vrai moteur, nombre de cas listé | [#457](https://github.com/Suivi-chantier/Planning-Chantiers/pull/457) |
| 2 | Module pur de géométrie (validation de polygone, surface, union, découpe, distance, index spatial) : bibliothèque libre à choisir (licence vérifiée). `verif-division-geometrie`. | en ligne | Contrôles verts | Surfaces identiques aux références à 1e-6 m² | [#465](https://github.com/Suivi-chantier/Planning-Chantiers/pull/465) |
| 3 | Tables Supabase (études rattachées à `chantiers`, niveaux, fichiers sources, versions de plan, contraintes, validations, gammes, relevé technique, usages, générations, scénarios, lots, variantes, révisions, journal assistant), migration additive + `profero_collaborateurs_seulement` ; couche de lecture / écriture. | en ligne | Migration additive vérifiée | Tables créées, policy posée, l'application s'ouvre | [#459](https://github.com/Suivi-chantier/Planning-Chantiers/pull/459) |
| 4 | Page « Plan v2 » : `src/access.js` (admin + conducteurs, réponse du 09/12/2026), navigation, liste des études par chantier, création d'une étude et de ses niveaux. Entrée `journalMaj.js`. | en ligne | **Arrêt obligatoire (droits d'accès)** : relecture de la configuration en base avant mise en ligne | Page visible des rôles prévus (configuration relue) | [#463](https://github.com/Suivi-chantier/Planning-Chantiers/pull/463) |
| 5 | **Étape 2** — Import DXF pur (unités, entités, blocs, textes, cotes, classification identifié / proposé / inconnu, reconstruction iMapper : marqueurs, contours, murs et ouvertures, plans multiples). `verif-division-import`. | en ligne | Contrôles verts | Réponses de référence identiques sur les 6 DXF | [#467](https://github.com/Suivi-chantier/Planning-Chantiers/pull/467) |
| 6 | Dépôt du DXF dans la page, rapport d'import, choix du plan (G1–G4), fichier source conservé ; affichage du plan (interface Konva de Profero Plan reprise). | en ligne | Contrôles verts | Capture sur un vrai relevé en base | [#472](https://github.com/Suivi-chantier/Planning-Chantiers/pull/472) |
| 7 | Niveaux (altitudes, HSP), mesure, validation de la géométrie, sortie paramétrique. | en ligne | Contrôles verts | Surfaces affichées = références ; capture | [#480](https://github.com/Suivi-chantier/Planning-Chantiers/pull/480) |
| 8 | **Étape 3** — Référentiel de contraintes (5 catégories, 38 types — catalogue v1.2.0) + moteur de règles contextuel + PRO-001..010 + gammes, en modules purs. `verif-division-regles`. | en ligne | Contrôles verts | Réponses de référence identiques | [#462](https://github.com/Suivi-chantier/Planning-Chantiers/pull/462) |
| 8b | Règles branchées sur la géométrie partagée (fin de la limite « pièces convexes ou orthogonales ») ; cas de formes libres calculés par le vrai Profero Plan. | en ligne | Contrôles verts | 199 + 111 cas reproduits sans écart | [#466](https://github.com/Suivi-chantier/Planning-Chantiers/pull/466) |
| 9 | État du plan et opérations pures (modifier, verrouiller, commenter, diff) ; versions, annuler / rétablir, jalons, comparaison. | en ligne | Contrôles verts | Script : annuler puis rétablir redonne l'état exact | [#470](https://github.com/Suivi-chantier/Planning-Chantiers/pull/470) |
| 10 | Écran Contraintes : outils Point / Ligne / Zone, nature des murs, hauteurs, revue guidée, validation technique. | en ligne | Contrôles verts | Capture sur un vrai relevé | [#485](https://github.com/Suivi-chantier/Planning-Chantiers/pull/485) |
| 11 | **Étape 4** — Relevé technique : fiches A–F versionnées, bibliothèque d'équipements, rattachement des niveaux, bilan de préparation (module pur + écran). | en ligne | Contrôles verts | Références identiques ; capture | [#468](https://github.com/Suivi-chantier/Planning-Chantiers/pull/468) + [#487](https://github.com/Suivi-chantier/Planning-Chantiers/pull/487) |
| 12 | **Étape 5** — Générateur mode A pur : rapport de préparation, graphe des pièces, lots candidats, sélection optimale (solveur JS en remplacement de CP-SAT), classement 5 critères. `verif-division-generateur`. | en ligne | Contrôles verts | Scénarios identiques aux références (mêmes lots, mêmes scores) | [#473](https://github.com/Suivi-chantier/Planning-Chantiers/pull/473) |
| 13 | Écran Découpes mode A : paramètres, cartes de scénarios, superposition des lots, comparateur, sélection. Calcul dans un « worker » pour ne pas figer la page. | en ligne | Contrôles verts | Capture sur un vrai relevé | [#482](https://github.com/Suivi-chantier/Planning-Chantiers/pull/482) |
| 14 | **Étape 6** — Redécoupage mode B pur (transformations, évaluation, générateur à gabarits, actualisation / rebasage). `verif-division-redecoupage`. | en ligne | Contrôles verts | Références identiques | [#483](https://github.com/Suivi-chantier/Planning-Chantiers/pull/483) |
| 15 | Écran mode B : outils d'édition des variantes, parcours guidé, révisions, comparateur avec écart de cloisons. | en ligne | Contrôles verts | Capture sur un vrai relevé | [#493](https://github.com/Suivi-chantier/Planning-Chantiers/pull/493) |
| 16 | **Étape 7** — Usages : saisie, statuts, générateur d'affectations (module pur + écran). | en ligne | Contrôles verts | Références identiques ; capture | [#490](https://github.com/Suivi-chantier/Planning-Chantiers/pull/490) |
| 17 | Assistant IA via `/api/ai` : outils typés, actions soumises à confirmation, plafond de coût, journal. | en ligne | Contrôles verts | Capture : une proposition confirmée puis appliquée | [#494](https://github.com/Suivi-chantier/Planning-Chantiers/pull/494) |
| 18 | Exports de données (JSON, préparation 3D) ; bilan final de conformité aux références. | en ligne | Contrôles verts | Tableau final références / moteur réécrit, écart nul | [#498](https://github.com/Suivi-chantier/Planning-Chantiers/pull/498) |

## Journal des décisions

- 09/12/2026 — Réponses de François : (1) tout réécrire en JavaScript plutôt
  qu'héberger le moteur Python à part ; (2) page visible des admins et des
  conducteurs dès le départ ; (3) chaque étude rattachée à un chantier.
- 09/12/2026 — Remplacements techniques prévus (à confirmer à la tâche
  concernée) : bibliothèque Python de géométrie (Shapely) remplacée par une
  bibliothèque JS libre ; lecture DXF (ezdxf) réécrite en partant de
  `lireDXF` de `releveImapper.mjs` ; solveur d'optimisation (OR-Tools CP-SAT)
  remplacé par un solveur JS. Le problème posé est petit (choix de lots parmi
  des candidats) : une recherche exacte maison ou un solveur libre suffit.
  Interface : reprise de l'interface Konva de Profero Plan (react-konva
  compatible React 18), plutôt qu'une réécriture en SVG.
- 09/12/2026 — François valide le fichier et lance le projet à partir de la tâche 1. La page s'appelle « Plan v2 » pour l'instant (renommage prévu plus tard) ; le nom a été changé dans l'objectif métier à sa demande.
- 09/12/2026 — Lien avec le projet « nouvel éditeur de plans » (annulé le
  25/11/2026) : rien n'en est repris, il n'en reste rien en ligne.
- 09/12/2026 — Tâche 1, décisions sur les réponses de référence :
  (1) **arrondi** : tous les nombres décimaux à 9 chiffres après la virgule,
  `-0.0` écrit `0.0` ; les comparaisons JS se feront avec une tolérance
  (1e-6 m² pour les surfaces), jamais à l'égalité stricte ;
  (2) **identifiants** : les UUID tirés au hasard par Profero Plan (objets
  importés, contraintes créées) sont remplacés par `obj-0001`… (ordre de
  l'import) et `ctr-0001`… (ordre de création). Le moteur trie souvent par
  identifiant : le moteur JS devra recevoir ces mêmes identifiants pour
  comparer ; les identifiants calculés par le moteur (lots uuid5, empreintes,
  espaces `sp-…`) sont gardés tels quels ;
  (3) le script appelle les fonctions pures de Profero Plan, sans API ni base ;
  les étapes faites en base (valider la géométrie, appliquer les opérations)
  sont reproduites avec les mêmes fonctions pures ;
  (4) **non couvert, avec raison** (détail dans `tests/division/README.md`) :
  bilan de préparation du relevé technique (calcul mêlé à la base),
  actualisation / révisions des variantes 3B (enchaînées par la base),
  versions du plan (base), comparaison avec un relevé iMapper réel (aucun
  export réel), assistant IA (non déterministe), exports.
- 09/12/2026 — Écart constaté avec le tableau des tâches : le référentiel de
  contraintes de Profero Plan (version 1.2.0) compte **38 types** dans
  5 catégories, et non 27 (tâche 8). La tâche 8 devra reprendre les 38 types
  enregistrés dans `tests/division/references/communs/catalogue-contraintes.json`.
- 09/12/2026 — Point d'attention pour la tâche 12 : le solveur CP-SAT renvoie,
  pour un nombre de lots donné, au plus 5 solutions ; quand plusieurs
  solutions ont la même valeur (cas fréquent sur l'enfilade : trois scénarios
  à 60,89), le choix de celles qui sont renvoyées dépend de la recherche
  interne de CP-SAT. Le solveur JS devra reproduire exactement l'ensemble
  renvoyé (ordre d'énumération et départage) ou la comparaison sera rouge sur
  ces cas : à traiter en priorité au début de la tâche 12.

- 09/12/2026 — Décision de François : les tâches indépendantes peuvent tourner en même temps (assouplissement de la règle « une tâche à la fois » de `CLAUDE.md` pour ce projet). Chaque tâche garde sa propre demande de fusion et ses contrôles verts. Première vague après la tâche 1 : tâches 2, 3 et 8. Les écrans et les découpes restent l'un après l'autre. Seule la session principale met à jour ce fichier, pour éviter les conflits.

- 09/12/2026 — Décision de François : mise en ligne par Claude à chaque tâche dès que les contrôles sont verts, sans lui redemander.
- 09/12/2026 — Tâche 3, arrêt obligatoire (droits d'accès) levé par François : les données des études sont ouvertes au bureau mais pas aux ouvriers (policy permissive `bureau_all` en plus de `profero_collaborateurs_seulement`, même modèle que 13 autres migrations). La page elle-même reste réservée aux admins et conducteurs (tâche 4).
- 09/12/2026 — Tâche 3 : DXF stockés dans le bucket existant `chantier-documents` (`division/<chantier>/<étude>/`), pour rester purement additif. Limite : ce bucket permet la suppression d'un fichier par un collaborateur ; la ligne en base, elle, reste immuable avec son empreinte. Objets géométriques et contraintes rangés dans l'état jsonb de chaque version (une version = une seule insertion). Usages = variantes d'origine USAGES (comme l'original). Consommation IA du jour recalculée depuis le journal des appels (une seule source).

- 09/12/2026 — Tâches 2, 3 et 8 lancées en parallèle, chacune sur sa branche.
- 09/12/2026 — Tâche 8 : en attendant le module de géométrie partagé (tâche 2), les règles utilisent une géométrie locale (`src/Division/regles/geomLocale.mjs`, `geomConstructions.mjs`, `proGeometrie.mjs`) limitée aux pièces convexes ou orthogonales ; toute autre forme lève « Géométrie non prise en charge » au lieu d'un résultat approché. À remplacer par le module partagé avant les écrans (tâche 10). 9 verdicts du moteur de règles contenus dans les références des générateurs seront rejoués aux tâches 12 (6) et 14 (3).

- 09/12/2026 — Tâche 4 : la configuration des accès en base (`planning_config.access_pages_renovation`) remplace la liste par défaut pour chaque rôle sauf admin. Sans modification, seul admin voit « Plan v2 » (ajout automatique). Pour appliquer la décision de François (admin + conducteurs), `plan_v2` est ajouté à la liste `conducteur` en base après la mise en ligne de la page. `super_admin` ne la verra pas (question posée à François).

- 09/12/2026 — François : les comptes Super Admin ne voient pas la page Plan v2 (« non pas besoin »).
- 09/12/2026 — Tâche 2 : aucune dépendance ajoutée ; algorithmes de JTS (licence EDL-1.0) réécrits en suivant GEOS 3.14.1 (JSTS et Turf écartés : ordre des sommets différent, donc identifiants 3B différents). 9 écarts connus et bornés, comptés à part sans faire échouer le contrôle : 1 identifiant 3B ambigu à cause de l'arrondi des références à 9 décimales (retrouvé en essayant les deux côtés de l'égalité) ; 3 tampons avec un écart < 1e-15 m sur un sommet d'arc ; 5 tampons dont les contours se recoupent (même forme et même surface, ordre des sommets différent). Aucun écart de surface. À surveiller à la tâche 14 (identifiants après fusion d'espaces).

- 09/12/2026 — Tâche 8b ajoutée au plan (raison : lever tout de suite la limite provisoire de la tâche 8 plutôt qu'à la tâche 10, en parallèle de la tâche 5). Deux ajouts au module de géométrie, vérifiés contre Shapely : `touche` entre points et lignes, et correction d'un plantage quand une ligne longe exactement le bord d'une surface.

- 09/12/2026 — Tâche 5 : lecteur DXF dédié (`src/Division/import/`) plutôt qu'une extension de `releveImapper.mjs`, qui reste inchangé. DXF binaire et DWG refusés avec un message clair. Import d'un relevé de ~5 700 éléments : ~10 s sous Node, l'écran (tâche 6) le lancera dans un worker.
- 09/12/2026 — Tâche 11 découpée : 11a (calcul pur, en parallèle de la tâche 5) puis 11b (écran, après l'affichage du plan, tâche 6).

- 09/12/2026 — Tâches 6 (écran d'import) et 9 (état du plan et versions) lancées en parallèle.
- 09/12/2026 — Tâche 11a : l'affectation optimale de la comparaison relevé / métrés reprend à l'identique l'algorithme d'OR-Tools 9.15 (calcul entier exact) et non un algorithme hongrois, qui ne départage pas les égalités de la même façon (vérifié sur 2 000 matrices tirées au hasard). Écart possible assumé : la liste des champs « à confirmer » du bilan suit l'ordre des clés lues en base (le jsonb ne garde pas l'ordre de saisie) ; sans effet sur les références, l'ordre peut différer quand plusieurs champs sont à confirmer. Tant que les tâches 12 et 14 ne sont pas en ligne, l'écran du bilan affichera l'aptitude « non calculable », jamais « prête ».

- 09/12/2026 — Tâche 12, arrêt au point critique : le moteur d'origine garde au plus 5 scénarios par nombre de logements ; quand plusieurs sont à égalité à la limite, CP-SAT en garde un selon sa recherche interne (dépend de la graine : démontré sur un même modèle, graine 0/7 et graine 1 donnent un 5e scénario différent). 13 lancements de référence sur 43 sont concernés, uniquement sur les derniers rangs. Question posée à François ; réponse le 09/12/2026 : « Garder le meilleur » — parmi les ex aequo, d'abord sans point bloquant, puis note la plus haute, puis moins de réserves, puis empreinte croissante (égalité de circulations : plus petite liste triée). Les références touchées (11 sur 43, uniquement en mieux) sont recalculées avec cette règle dans une copie locale du moteur, signalée dans les fichiers.
- 09/12/2026 — Tâche 9 : trois refus ajoutés là où l'original plantait (champ manquant dans une opération : `BAD_OPERATION` ; jalon sans nom : `LABEL_REQUIRED`) ; les contraintes créées depuis l'écran reçoivent un UUID. La tâche 6 a son propre enregistrement de la version d'import (`importDonnees.js`) : à unifier avec `enregistrerVersionImport` de la tâche 9 à la tâche 7.
- 09/12/2026 — Tâche 6 : Konva 9 (et non 10) pour ne rien déplacer dans le fichier de verrouillage des paquets. Sur le relevé iMapper réel du dépôt, sans correspondance des calques, aucune pièce n'est reconnue (contours `A-AREA` « inconnus ») : l'étape de correspondance des calques de Profero Plan est ajoutée avant mise en ligne.
- 09/12/2026 — Tâche 6, correspondance des calques : l'original propose une simple zone de texte ; ici, liste des calques du fichier avec leur classement, ouverte d'office quand aucune pièce n'est reconnue. Comme l'original, une autre correspondance donne un nouvel import. Écart assumé : au réimport, la correspondance et le plan de l'import courant sont repris (lus dans la clé d'options déjà enregistrée, rien de nouveau en base). Pour relancer, il faut redonner le fichier (le DXF stocké n'est pas relu). « Murs déduits 0 » sur le relevé G2 est normal : le chiffre ne compte que les murs reconstruits à partir de deux traits, ici les 71 murs viennent des noms de calques (identique à l'original).

- 09/12/2026 — Tâche 12 : 12 lancements de référence sur 43 changent et non 11 : le 12e (« typologies demandées T2 », diagnostics seulement) vient de l'arrondi à 9 décimales des entrées des cas de test (59,999999999 m² au lieu de 60 changeait la typologie et n'était pas reproductible en JS) ; données de test fictives. Le solveur JS remplace CP-SAT : recherche exacte avec départage « garder le meilleur », limite de temps convertie en unités de travail fixes (même entrée, même sortie sur toute machine ; recherche coupée signalée « non exhaustive »). Le contexte des règles PRO (`proContexte`) est maintenant construit depuis la vraie préparation 3A.

- 09/12/2026 — Tâche 7 : un seul chemin d'écriture de la version d'import (`enregistrerVersionImport` de la tâche 9, avec un verrou `versionBase` facultatif pour l'écran d'import). Effet de bord voulu : la version d'un réimport retient maintenant le plan précédent, comme l'original (on peut donc annuler un réimport). Le relevé réel G2 a 2 contours invalides : sa géométrie ne peut pas être validée (le vrai Profero Plan refuse aussi, même message), donc le générateur le refusera tant que ces contours ne sont pas corrigés. Écarts d'écran assumés : refus affiché dans le bloc de validation (et non en bandeau), pas d'accrochage à la grille (mode expert absent), « Confirmer les éléments proposés » renvoyé à la revue guidée (tâche 10), HSP de 0 refusée (règle de la base, tâche 4).

- 09/12/2026 — Tâche 13 : statut du niveau pour le générateur = celui de la tâche 7 (un seul service). Le contrôle `verif-division-ecran-import` accepte les modules de données sans accès direct à la base et les noms de table passés en paramètre, à condition qu'ils commencent par `division_` (la règle « aucune écriture hors tables division_* » reste vérifiée). Ajouts par rapport à l'original : réserves et points bloquants détaillés sur chaque carte, « retenu pour édition » relu en base, avertissement si la recherche porte sur une ancienne version du plan. Sur le relevé réel G2, la préparation reste « Bloqué » (géométrie non validable : 2 contours invalides ; puis entrée et passages à saisir).
- 09/12/2026 — Tâche 11b, réponse de François : « Garder » l'accrochage des portes, fenêtres et entrées sur les contours de murs à 4 côtés d'un relevé iMapper (28 murs sur 71 en G2). Écart assumé avec l'original, où aucune entrée ne peut être posée sur un relevé iMapper (les découpes y restent bloquées).
- 09/12/2026 — Tâche 10, choix du pilote (signalés à François) : pas de bascule Étude / Expert, tout reste visible ; les règles PRO montrent sur l'écran Contraintes ce qu'elles liront et sont évaluées sur les scénarios.

- 09/12/2026 — Tâche 14 : le module géométrie (tâche 2) est corrigé pour suivre GEOS jusque dans son mode de secours (cloison presque parallèle à un mur oblique : 2 identifiants différaient et une découpe était refusée à tort) ; contrôle géométrie inchangé (4387/4396, mêmes 9 écarts). Identifiants 3B : 984/984 identiques, y compris après fusion d'espaces. Les révisions et l'actualisation, non couvertes à la tâche 1, ont leurs attendus produits par le vrai Profero Plan sur base temporaire. Départage « garder le meilleur » appliqué au 3A appelé par le générateur mode B ; références 3B existantes inchangées. `entreesBilanModeB` est prête mais non branchée sur le bilan (à faire avec l'écran mode B, tâche 15). Non couvert : générateur d'affectations d'usages (tâche 16).

- 09/12/2026 — Contours invalides du relevé réel G2 (obj-0028 A-WALL, obj-0040 A-WALL-MERGED) : vérifié avec le vrai moteur, aucune action de l'original (reclasser, confirmer, nature, verrou, réimport avec autre correspondance ou autre plan) ne lève le blocage ; seule issue : corriger le DXF. Réponse de François : « Comme l'original » (blocage gardé, règle R01). En contrepartie, l'écran liste chaque contour invalide (identifiant, calque, type, « Localiser ») avec « À corriger dans le fichier DXF (logiciel de dessin), puis réimporter le relevé. »
- 09/12/2026 — Tâche 10 : validation de la géométrie, statut du niveau et mesure partagés avec la tâche 7 (un seul service ; départage des validations de même date par identifiant, comme l'original). Règles PRO non évaluées sur le plan seul (elles jugent un découpage). Contrôle `verif-division-ecran-import` : une seule règle d'accès aux données (module passant par un autre module de données ou nom de table en paramètre, `division_*` exigé partout).

- 09/12/2026 — Tâche 11b : bilan de préparation branché sur le vrai rapport 3A (tâche 12), le statut de géométrie de la tâche 7 et `entreesBilanModeB` (tâche 14). Sans variante, « Redécoupage » et « Affectations d'usages » affichent « non calculable » avec la raison (l'original afficherait « ne peut pas aboutir » pour les usages) ; avec une variante, les deux sont calculés. Comparaison relevé / métrés mise à l'écran (script seulement dans l'original), pièces repérées par identifiant de plan. Suggestions du bilan supposant le mode B retirées tant que l'écran mode B (tâche 15) n'est pas en ligne.

- 09/12/2026 — Ordre des clés jsonb : la base range les clés d'un objet par longueur puis ordre alphabétique ; l'état relu d'une variante perd l'ordre des espaces, cloisons, lots, dont le moteur dépend (tâche 15 : 6 parcours de référence sur 9 changent sans correction). Correction commune `src/Division/redecoupage/etatBase.mjs` : l'ordre est enregistré sous `_ordre_cles` et rétabli à la lecture ; utilisée par les usages, le bilan et le mode B. Vérification de l'état du plan lui-même en cours.
- 09/12/2026 — Tâche 16 : pas de solveur dans le générateur d'usages (énumération complète, tri sur clés complètes : pas d'égalité laissée au hasard). Aptitude « Affectations d'usages » du bilan : règle de l'original (« ne peut pas aboutir » sans variante, statut calculé sinon ; « non calculable » seulement si les variantes n'ont pas pu être lues). Écarts : usage sans statut affiché « statut non enregistré » (et non « proposé »), autres niveaux non transmis à la base de calcul, typologies T1–T3 cochées par défaut comme l'interface d'origine.

- 09/12/2026 — Tâche 15 : copie de travail d'un scénario partagée avec les usages (`redecoupage/copieDeTravail.mjs`) et conversion variante ↔ base unique (`etatBase.mjs`). Écarts : les variantes du générateur sont enregistrées une par une (en cas d'échec, celles déjà créées restent, nombre affiché) ; « Actualiser » fait deux écritures successives (la fonction SQL ne met pas à jour la version du plan de la variante ; message « recharger » si la seconde échoue) ; comparaison PRO avec les variantes des autres niveaux non reprise (l'écran d'origine ne s'en sert pas).

- 09/12/2026 — Tâche 17, réponses de François : plafond de l'assistant 2 € par étude et par jour (plus 300 appels et 600 000 jetons) ; accès admin + conducteurs (arrêt obligatoire « droits d'accès » levé par sa réponse). Même modèle que les Copilotes, via /api/ai (tâche `division_assistant` ajoutée au registre ; `api/ai.js` renvoie en plus les jetons d'entrée et de sortie, ajout rétrocompatible). Écarts : outils en JSON dans le texte (/api/ai ne gère pas les outils natifs) ; nombre écrit en texte refusé (plus strict) ; appel en échec journalisé avec coût « inconnu » (jamais 0) ; journée comptée depuis minuit heure locale (UTC dans l'original) ; plafond de coût absent de l'original. Aucun appel réel au modèle fait pendant le développement (réponses simulées) : premier vrai essai en production. Limite : la variante ouverte dans les onglets mode B / Usages n'est pas encore transmise à l'assistant (il la retrouve par la liste).

- 09/12/2026 — Correctif ordre des clés (après enquête) : l'état du plan (`constraints`, identifiants UUID) et les fiches du relevé perdaient aussi leur ordre en jsonb. Effets constatés : ordre des listes (revue, revue guidée, réserves, verdicts du moteur de règles, sortie paramétrique, « À confirmer » du bilan) et une égalité latente (deux chutes à égale distance : chute retenue différente, verdict possible différent). Aucun verdict, scénario ni statut des cas existants ne changeait. Correction : module partagé `donnees/ordreCles.mjs` (utilisé aussi par `redecoupage/etatBase.mjs`) ; ordre enregistré à l'écriture (`planDonnees.enregistrerVersionPlan`, fiches) et rétabli à la lecture. Les versions et fiches déjà en base gardent l'ordre lu. Contrôles : faux clients qui rangent les clés comme jsonb.

- 09/12/2026 — Tâche 18 : dans Profero Plan, les exports sont écrits par le navigateur (dossier Python vide) : trois fichiers JSON repris à l'identique (scénario, modèle paramétrique — même service que la tâche 7 —, rapport d'import) ; PDF et DXF « non disponibles » comme l'original. Décision du pilote : pas d'enregistrement de l'ordre des clés pour les rapports d'import et les scénarios (contenu identique ; seul l'ordre des clés diffère après relecture en base, sans effet pour un lecteur) ; ces 32 écarts sont classés « connus et bornés ». Bilan final `verif-division-conformite` : 8 926 cas et contrôles, 8 885 identiques, 41 écarts connus et bornés (9 géométrie, 32 ordre des clés des exports), 0 non expliqué — détail dans `tests/division/CONFORMITE.md`.

- 10/12/2026 — Après le projet, demandes de François : la page devient l'espace « Profero Plan » du portail (logo orange dans le style des deux autres, accent #EA6C14), accessible à tout le bureau (admin, conducteur, commercial, comptable, chargé d'affaires ; pas ouvrier ni super_admin), retirée du menu Rénovation ; à la connexion, ces rôles arrivent au portail. Accès décidé par le rôle en code (`src/espacesPortail.mjs`), base inchangée ; assistant IA toujours admin + conducteur. Demande de fusion #537.

## Comptes rendus

### Tâche 1 — Réponses de référence (09/12/2026, en cours : demande de fusion à ouvrir)

Ce qui est fait (exemple issu des tests, données fictives : tous les plans sont
des fichiers de test synthétiques de Profero Plan) :

- Profero Plan (commit `ca7fb8a`) installé à part, ses tests lancés une fois :
  **245 réussis, 14 ignorés, 0 échec** (les 14 ignorés demandent un vrai export
  iMapper ou une clé OpenAI, absents : normal).
- `tests/division/generer_references.py` fait tourner le vrai moteur Python et
  enregistre ses réponses ; `tests/division/fixtures/` contient les **6 plans
  DXF** de test, `tests/division/references/` une réponse par DXF et
  10 fichiers communs.
- Couverture : import DXF (8 imports, dont les 2 plans séparés du fichier
  iMapper, et 9 cas d'erreurs ou d'options), géométrie (7 cas de polygones +
  tous les contours des plans), classification (17 noms), validation, revue et
  sortie paramétrique de chaque plan, référentiel de contraintes, gammes,
  moteur de règles (10 cas, 104 évaluations), règles PRO-001 à 010 (40 cas),
  générateur 3A (27 cas des tests + 16 lancements sur les DXF), redécoupage 3B
  (29 cas + 3 lancements sur les DXF, avec les règles PRO de chaque variante),
  usages (7 cas), catalogue du relevé technique. Non couvert : voir journal.
- Déterminisme vérifié : le script lancé plusieurs fois (y compris avec des
  graines de hachage Python différentes) donne exactement les mêmes fichiers.
- Contrôle `scripts/verif-division-references.mjs` (workflow
  `verify-division-references.yml`) : chaque DXF a sa réponse, chaque JSON se
  lit et a la structure attendue, chaque DXF correspond à son empreinte
  sha256 ; lancé une fois en local : 20/20 contrôles réussis (et il refuse bien
  un DXF modifié).
- Pas d'entrée dans `src/Renovation/journalMaj.js` : rien de visible pour les
  utilisateurs dans cette tâche.

### Tâche 3 — tables des études (en ligne le 09/12/2026, #459)

20 tables `division_*` créées en base, chacune rattachée (directement ou par son étude) à un chantier existant. Vérifié après application : 20 tables avec protection activée, 20 avec « réservé aux collaborateurs », 20 avec « bureau oui, ouvriers non », aucune fonction à droits élevés, migration enregistrée sous `20261209132742` (fichier renommé en conséquence dans la tâche 8). Purement additive : rien de l'existant n'est modifié. Contrôle `verif-division-tables` : 187/187. Les DXF iront dans le stockage existant des documents de chantier. Pas d'entrée `journalMaj.js` (rien de visible).

### Tâche 8 — contraintes, règles et gammes (en ligne le 09/12/2026, #462)

Modules purs `src/Division/regles/` : référentiel des contraintes (38 types), gammes, moteur de règles, règles PRO-001 à 010. Contrôle `verif-division-regles` : 199 cas de référence reproduits sans écart (exemple issu des tests, données fictives). Pas d'entrée `journalMaj.js` (rien de visible).

### Tâche 4 — page Plan v2 (en ligne le 09/12/2026, #463)

Après mise en ligne et déploiement : `plan_v2` ajouté à la liste `conducteur` de `planning_config.access_pages_renovation` (17 → 18 pages, rien d'autre changé). Visible : admin (ajout automatique) et conducteurs. Non visible : super_admin (décision de François), commercial, comptable, charge_affaires, ouvrier.

Page « Plan v2 » : choix du chantier, études du chantier (création, archivage sans suppression), bâtiments et niveaux (une hauteur vide s'affiche « inconnue », jamais 0). Import DXF, contraintes, relevé technique, découpes, assistant et exports affichés « à venir », sans bouton. Contrôle `verif-division-page` : 61/61 ; compilation de l'application vérifiée.

### Tâche 2 — géométrie (en ligne le 09/12/2026, #465)

Module pur `src/Division/geometrie/` (15 modules) : validation, surfaces, union, intersection, différence, découpe, tampons, distances, transformations, index spatial, identifiants stables. Contrôle `verif-division-geometrie` : 4387 / 4396 résultats identiques à Shapely au caractère près, les 9 autres expliqués au journal ; toutes les surfaces identiques (exemple issu des tests, données fictives). La géométrie locale provisoire de la tâche 8 sera remplacée par ce module avant les écrans (tâche 10).

### Tâche 8b — règles sur la géométrie partagée (en ligne le 09/12/2026, #466)

Plus de limite de forme : PRO-005, PRO-006 et PRO-008 font désormais exactement le calcul de Profero Plan. 111 nouveaux cas sur un plan inventé tourné de 23° (pièces en L, en U, en flèche, concaves, murs obliques), calculés par le vrai Profero Plan : 111/111 reproduits ; les 199 cas d'origine restent sans écart (exemple issu des tests, données fictives).

### Tâche 5 — import DXF (en ligne le 09/12/2026, #467)

Module pur `src/Division/import/` : lecture DXF, unités, classification, reconstruction iMapper (contours, murs, ouvertures, plans multiples), état initial du plan, validation géométrique, revue, sortie paramétrique. Contrôle `verif-division-import` : 80/80 cas de référence sans écart (exemple issu des tests, données fictives). Contrôle supplémentaire sur le relevé iMapper réel déjà présent dans le dépôt (`scripts/fixtures/releve-imapper-reference.dxf`, 5 717 éléments) : import, surfaces, validation, revue et sortie paramétrique identiques à Profero Plan.

### Tâche 11a — relevé technique, partie calcul (en ligne le 09/12/2026, #468)

Modules purs `src/Division/releve/` : fiches A–F, bibliothèque des 27 équipements, versions des fiches, rattachement des niveaux, comparaison relevé / métrés, bilan de préparation. Attendus produits par le vrai Profero Plan (le bilan n'était pas couvert par la tâche 1). Contrôle `verif-division-releve` : 877/877 cas reproduits (exemple issu des tests, données fictives).

### Tâche 9 — état du plan et versions (en ligne le 09/12/2026, #470)

Modules purs `src/Division/etat/` (opérations, différences, versions : annuler, rétablir, jalons, comparaison) et `donnees/editionPlanDonnees.js` (verrou optimiste, conflit sans rien écrire). Attendus produits par le vrai Profero Plan sur une base temporaire (l'enchaînement des versions n'était pas couvert par la tâche 1). Contrôle `verif-division-etat` : 443/443, dont une suite de 400 actions où annuler puis rétablir redonne toujours l'état exact et où aucune version enregistrée n'est jamais modifiée (exemple issu des tests, données fictives).

### Tâche 6 — écran d'import et affichage du plan (en ligne le 09/12/2026, #472)

Dans la page Plan v2 : dépôt du DXF (lecture en arrière-plan, ~10 s sur un vrai relevé), choix du plan (G1–G4), rapport d'import, fichier source rangé avec les documents du chantier, affichage du plan (Konva), et étape « Correspondance des calques ». Sur le relevé iMapper réel du dépôt, plan G2, en déclarant le calque A-AREA comme pièce : 6 pièces, 56,72 m², identiques au vrai Profero Plan (identifiants, calques, surfaces). Contrôle `verif-division-ecran-import` : 189/189 ; `verif-division-page` : 65/65 ; compilation vérifiée. Capture faite sur une page de démonstration locale avec ce relevé, pas encore dans l'application avec la base.

### Tâche 12 — générateur de découpes, mode A (en ligne le 09/12/2026, #473)

Module pur `src/Division/generateur/` (préparation, graphe des pièces, lots candidats, solveur exact en remplacement de CP-SAT, hauteurs, score 5 critères), utilisable en arrière-plan (Web Worker). Contrôle `verif-division-generateur` (exemple issu des tests, données fictives) : 27/27 cas des tests de Profero Plan, 16/16 lancements sur les plans DXF, 120/120 plans en grille tirés au hasard, chaque cas calculé deux fois (même résultat). Références recalculées avec la règle « garder le meilleur » (décision du 09/12/2026), signalées dans les fichiers. Aucun cas de référence au-delà de 70 ms. Rien de visible pour les utilisateurs tant que l'écran (tâche 13) n'est pas fait.

### Tâche 7 — niveaux, mesure, validation de la géométrie (en ligne le 09/12/2026, #480)

Sous le plan d'un niveau : outil « Mesure » (accrochage aux sommets), fiche du niveau (altitude, HSP, plancher ; vide = « inconnue »), bloc « Valider la géométrie » (contours invalides ou ouverts, échelle vérifiée, cote de contrôle à 1 %, résultat validée / refusée enregistré), pastille « Géométrie » par niveau, modèle paramétrique avec téléchargement JSON identique à l'original. Contrôle `verif-division-niveaux` : 377/377 (8 plans, 207 étapes rejouées contre le vrai Profero Plan ; exemple issu des tests, données fictives, sauf le relevé réel G2). Relevé réel G2 : 6 pièces, 56,72 m², identiques ; validation refusée pour 2 contours invalides, comme l'original. Captures sur page de démonstration locale.

### Tâche 13 — écran Découpes mode A (en ligne le 09/12/2026, #482)

Onglet « Découpes (mode A) » sous le plan d'un niveau : rapport de préparation (Bloqué / Exploration provisoire / Prêt), paramètres, recherche en arrière-plan (page réactive pendant le calcul), résultats (aucune solution / refus expliqués, « recherche non exhaustive » signalée), cartes de scénarios avec score et 5 critères, superposition des lots sur le plan, comparateur 2–3 scénarios, « Retenir pour édition ». Contrôle `verif-division-ecran-decoupes` : 190/190, dont 23 scénarios affichés identiques aux références (exemple issu des tests, données fictives). Capture : plan de test validé via l'écran de la tâche 7, puis 5 scénarios identiques à la référence. Relevé réel G2 : préparation « Bloqué », raison affichée.

### Tâche 14 — redécoupage mode B, partie calcul (en ligne le 09/12/2026, #483)

Modules purs `src/Division/redecoupage/` : 15 opérations et 2 transformations composées, évaluation d'une variante, générateur à gabarits, révisions (aperçu, annuler, rétablir, sauvegarder, comparaison), actualisation et rebasage. Contrôle `verif-division-redecoupage` (exemple issu des tests, données fictives) : tous les cas identiques à Profero Plan — 16 suites d'opérations, 3 gabarits, 10 formes non rectangulaires, 3 lancements DXF avec verdicts PRO, 9 parcours de révisions (75 étapes, 286 révisions), 984 identifiants. Relevé réel G2 : « aucune solution » (aucune pièce assez grande), comme l'original ; calculs en 0,1 à 0,4 s. Rien de visible (écran : tâche 15).

### Tâche 10 — écran Contraintes (en ligne le 09/12/2026, #485)

Onglet « Contraintes » sous le plan d'un niveau : outils Point / Ligne / Zone / Mesure, 38 types du référentiel, fiche de l'élément (nature du mur, hauteurs, confirmation, verrou, commentaire, avis du moteur de règles), annuler / rétablir / jalon / historique / comparaison, revue guidée avec « Localiser » et « Confirmer les éléments proposés », règles PRO, validation technique enregistrée. Contrôle `verif-division-contraintes` : 590/590, attendus du vrai Profero Plan sur base temporaire (relevé réel G2 : 38 étapes dont 7 refus ; appartement de test : 12 étapes ; contraintes posées = exemple, données fictives). Captures sur le relevé réel G2 (page de démonstration locale), dont la liste des 2 contours invalides à corriger.

### Tâche 11b — écran du relevé technique (en ligne le 09/12/2026, #487)

Carte « Relevé technique » sous le plan d'un niveau : fiches A–F (statut par champ, enregistrer / annuler / rétablir, conflits signalés), rattachement des niveaux, équipements sur le plan (bibliothèque des 27 éléments, accrochage aux murs, y compris aux contours de murs à 4 côtés d'un relevé iMapper — décision de François), comparaison aux métrés iMapper, bilan de préparation. Contrôle `verif-division-ecran-releve` : 96/96 ; sur le relevé réel G2 contre les 6 PDF iMapper réels : 6 pièces conformes, écart total +0,0044 m², identique au vrai Profero Plan. Fiches et équipements des captures : exemple, données fictives.

### Tâche 16 — usages (en ligne le 09/12/2026, #490)

Module pur `src/Division/usages/` (catalogue, saisie et statuts, générateur d'affectations) et onglet « Usages » : choix de la découpe, copie de travail du scénario retenu, plan coloré par usage, saisie (usage, existant, confirmer, verrouiller), propositions calculées en arrière-plan. Contrôle `verif-division-usages` (exemple issu des tests, données fictives) : 7/7 cas, 27/27 scénarios 3A, 15/15 variantes 3B, 3/3 parcours en base, 126 propositions identiques au vrai Profero Plan, relecture façon jsonb comprise. Relevé réel G2 : aucune solution (comme l'original) ; à l'écran, « Retenez d'abord un scénario » tant que la géométrie n'est pas validable.

### Tâche 15 — écran Découpes mode B (en ligne le 09/12/2026, #493)

Onglet « Découpes (modes A et B) » : « Modifier la distribution » depuis un scénario, redécoupage à gabarits en arrière-plan, éditeur de variante (9 outils, parcours guidé en 6 étapes, aperçu avant validation, annuler / rétablir, révisions), actualisation après changement du relevé (conflits affichés), comparateur avec écart de cloisons, règles PRO de la variante. Contrôle `verif-division-ecran-mode-b` : 148/148 (exemple issu des tests, données fictives) — plan « plateau » : 10 variantes relues identiques aux références (notes 63,12 / 63,12 / 51,09 / 51,09 / 48,37) ; les 9 parcours de référence (75 étapes, 12 refus) rejoués avec une base qui range les clés comme Postgres : identiques. Relevé réel G2 : redécoupage refusé, raison affichée (géométrie non validée).

### Tâche 17 — assistant IA (en ligne le 09/12/2026, #494)

Carte « Assistant IA » dans l'étude : 10+ outils typés (lecture de l'état, des contraintes, des règles, des scénarios et variantes ; propositions d'opérations sur le plan, de réglages, de générations A / B / usages, de changements d'usage, comparaison de variantes). Toute proposition est essayée à blanc, affichée avec un avant / après, et n'est appliquée qu'après « Confirmer » via les services existants ; une proposition devenue périmée n'écrit rien. Plafond et compteur visibles, journal dans les tables `division_assistant_*`. Contrôle `verif-division-assistant` : 88 contrôles, comparés au vrai Profero Plan (générations 15/15, usages 4/4, comparaisons 4/4, arguments 34/35 — l'écart est le refus voulu d'un nombre écrit en texte). Captures avec réponses simulées, étiquetées.

### Correctif — ordre des clés du plan et des fiches (en ligne le 09/12/2026, #495)

Les listes du plan et du relevé retrouvent l'ordre de saisie de Profero Plan après relecture en base (nouvelles versions et fiches). Contrôles : contraintes 599/599 (dont 9 cas de relecture façon jsonb, cas des deux chutes à égale distance compris), écran relevé 101, tous les autres contrôles verts. Rien de visible à signaler au journal des MAJ (correction).

### Tâche 18 — exports et bilan final de conformité (en ligne le 09/12/2026, #498)

Onglet « Exports » sous le plan d'un niveau : scénario, modèle paramétrique (préparation 3D) et rapport d'import, mêmes noms et même contenu que Profero Plan (53 fichiers identiques au caractère près en calcul seul ; relus en base : contenu identique, ordre des clés parfois différent). Relevé réel G2 : modèle paramétrique et rapport d'import identiques au vrai Profero Plan ; aucun scénario (géométrie non validable). Bilan final : 8 926 cas et contrôles, 8 885 identiques, 41 écarts connus et bornés, 0 non expliqué (`tests/division/CONFORMITE.md`, contrôle `verif-division-conformite`).
