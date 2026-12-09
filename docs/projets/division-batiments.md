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
| 1 | **Étape 1** — Réponses de référence : script (dans une copie locale de Profero Plan) qui fait tourner le moteur Python sur les 6 DXF de test et enregistre en JSON imports, surfaces, contrôles, règles, scénarios 3A/3B. Copie des DXF et des JSON dans `tests/division/`. Aucun écran. | à faire | Contrôles verts | JSON produits par le vrai moteur, nombre de cas listé | — |
| 2 | Module pur de géométrie (validation de polygone, surface, union, découpe, distance, index spatial) : bibliothèque libre à choisir (licence vérifiée). `verif-division-geometrie`. | à faire | Contrôles verts | Surfaces identiques aux références à 1e-6 m² | — |
| 3 | Tables Supabase (études rattachées à `chantiers`, niveaux, fichiers sources, versions de plan, contraintes, validations, gammes, relevé technique, usages, générations, scénarios, lots, variantes, révisions, journal assistant), migration additive + `profero_collaborateurs_seulement` ; couche de lecture / écriture. | à faire | Migration additive vérifiée | Tables créées, policy posée, l'application s'ouvre | — |
| 4 | Page « Plan v2 » : `src/access.js` (admin + conducteurs, réponse du 09/12/2026), navigation, liste des études par chantier, création d'une étude et de ses niveaux. Entrée `journalMaj.js`. | à faire | **Arrêt obligatoire (droits d'accès)** : relecture de la configuration en base avant mise en ligne | Page visible des rôles prévus (configuration relue) | — |
| 5 | **Étape 2** — Import DXF pur (unités, entités, blocs, textes, cotes, classification identifié / proposé / inconnu, reconstruction iMapper : marqueurs, contours, murs et ouvertures, plans multiples). `verif-division-import`. | à faire | Contrôles verts | Réponses de référence identiques sur les 6 DXF | — |
| 6 | Dépôt du DXF dans la page, rapport d'import, choix du plan (G1–G4), fichier source conservé ; affichage du plan (interface Konva de Profero Plan reprise). | à faire | Contrôles verts | Capture sur un vrai relevé en base | — |
| 7 | Niveaux (altitudes, HSP), mesure, validation de la géométrie, sortie paramétrique. | à faire | Contrôles verts | Surfaces affichées = références ; capture | — |
| 8 | **Étape 3** — Référentiel de contraintes (5 catégories, 27 types) + moteur de règles contextuel + PRO-001..010 + gammes, en modules purs. `verif-division-regles`. | à faire | Contrôles verts | Réponses de référence identiques | — |
| 9 | État du plan et opérations pures (modifier, verrouiller, commenter, diff) ; versions, annuler / rétablir, jalons, comparaison. | à faire | Contrôles verts | Script : annuler puis rétablir redonne l'état exact | — |
| 10 | Écran Contraintes : outils Point / Ligne / Zone, nature des murs, hauteurs, revue guidée, validation technique. | à faire | Contrôles verts | Capture sur un vrai relevé | — |
| 11 | **Étape 4** — Relevé technique : fiches A–F versionnées, bibliothèque d'équipements, rattachement des niveaux, bilan de préparation (module pur + écran). | à faire | Contrôles verts | Références identiques ; capture | — |
| 12 | **Étape 5** — Générateur mode A pur : rapport de préparation, graphe des pièces, lots candidats, sélection optimale (solveur JS en remplacement de CP-SAT), classement 5 critères. `verif-division-generateur`. | à faire | Contrôles verts | Scénarios identiques aux références (mêmes lots, mêmes scores) | — |
| 13 | Écran Découpes mode A : paramètres, cartes de scénarios, superposition des lots, comparateur, sélection. Calcul dans un « worker » pour ne pas figer la page. | à faire | Contrôles verts | Capture sur un vrai relevé | — |
| 14 | **Étape 6** — Redécoupage mode B pur (transformations, évaluation, générateur à gabarits, actualisation / rebasage). `verif-division-redecoupage`. | à faire | Contrôles verts | Références identiques | — |
| 15 | Écran mode B : outils d'édition des variantes, parcours guidé, révisions, comparateur avec écart de cloisons. | à faire | Contrôles verts | Capture sur un vrai relevé | — |
| 16 | **Étape 7** — Usages : saisie, statuts, générateur d'affectations (module pur + écran). | à faire | Contrôles verts | Références identiques ; capture | — |
| 17 | Assistant IA via `/api/ai` : outils typés, actions soumises à confirmation, plafond de coût, journal. | à faire | Contrôles verts | Capture : une proposition confirmée puis appliquée | — |
| 18 | Exports de données (JSON, préparation 3D) ; bilan final de conformité aux références. | à faire | Contrôles verts | Tableau final références / moteur réécrit, écart nul | — |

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

## Comptes rendus

(aucun pour l'instant)
