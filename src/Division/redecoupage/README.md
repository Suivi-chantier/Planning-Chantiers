# Redécoupage mode B (« Phase 3B » de Profero Plan), en JavaScript

Réécriture en modules JS purs (sans écran, sans base, sans horloge) du redécoupage de Profero Plan
(`app/redistribution/*.py` et la logique de `app/persistence/redistribution.py`). Vérifié à
l'identique (tolérance 1e-6) par `scripts/verif-division-redecoupage.mjs`. L'écran viendra à la
tâche 15.

| Fichier | Profero Plan | Contenu |
|---|---|---|
| `etat.mjs` | `state.py` | état de travail (espaces, cloisons, circulations, portes, murs supprimés, lots, usages), identifiants stables |
| `operations.mjs` | `ops.py` | les 15 transformations (découper, scinder en parts égales, déplacer / supprimer une cloison, supprimer un mur, fusionner, circulation, porte, lot, usage, verrous, validation des usages…) avec leurs refus ; les 2 macros (découpe avec porte, couloir + cellules) sont dans `generateurB.mjs` |
| `contexte.mjs` | `context.py`, `synth.py` | environnement d'un niveau, copie de travail initiale, plan synthétique pour le générateur 3A |
| `evaluation.mjs` | `evaluate.py` | évaluation d'une variante (lots, accès, surfaces, score, blocages, réserves) |
| `generateurB.mjs` | `generator.py` | générateur à gabarits (découpe, couloir + cellules) et macros |
| `rebasage.mjs` | `rebase.py` | changements entre deux relevés, références, conflits, mises à jour sans géométrie, usages à revoir |
| `revisions.mjs` | `persistence/redistribution.py` | variante en ajout seul : révisions, aperçu, annuler, rétablir, sauvegarder, vue, base de calcul, comparaison, plan de rebasage, rebasage |
| `bilanModeB.mjs` | `survey/service.py` (`_latest_variant`, `_rules_not_evaluable`) | entrées mode B du bilan de préparation |

## API

```js
import * as R from "src/Division/redecoupage/redecoupage.js";

const env = R.construireEnvironnement(plan, niveau, statut, parametres, gamme, releve);
const base = R.etatInitial(env, lots3A, circulations3A, 0.07);      // copie de travail
const ev = R.evaluer(base, env, poids);
const gen = R.genererVariantes(base, env, parametresB, poids);       // { status, variants, diagnostics }

let v = R.nouvelleVariante({ id, level_id, plan_version, label, origin: "MANUAL", params, state: base,
  evaluation: ev, operation: { op: "copy_scenario", scenario_id }, base: R.baseDeCalcul({ plan_version, niveau }) });
R.apercu(v, op, env, poids);                                         // rien n'est écrit
v = R.appliquerRevision(v, op, v.version, env, poids, baseDuJour);   // nouvelle variante (l'ancienne est intacte)
v = R.annuler(v, v.version); v = R.retablir(v, v.version); v = R.sauvegarder(v, v.version, "V1");
R.vuePublique(v, baseActuelle);                                      // même forme que l'API (sans horodatages)

const cmp = R.comparer(v, { planAncien, planNouveau, baseActuelle, fiches });
const p = R.planRebasage(v, { comparaison: cmp, envAncien, envNouveau, poidsNouveau, reglagesPro, resolutions });
v = R.appliquerRebasage(v, v.version, p.token, true, { comparaison: cmp, envAncien, envNouveau, poidsNouveau, reglagesPro, resolutions });

R.entreesBilanModeB({ variantes, revisionCourante, env, poids, reglagesPro, autres });
// → { aVariante, reglesNonEvaluables } : à passer à releve/bilan.mjs (bilanPreparation)
```

Les refus lèvent `ErreurOperation` (opération : code, message, refs) ou `ErreurRevision`
(VERSION_CONFLICT, NOTHING_TO_UNDO, NOTHING_TO_REDO, CONFIRMATION_REQUIRED, SURVEY_CHANGED,
REBASE_CONFLICT, NOTHING_TO_REBASE, NOT_FOUND) avec les messages de Profero Plan. Une action refusée
ne renvoie rien et ne modifie rien.

## Ce que l'appelant fournit (lu en base par Profero Plan)

Environnement du niveau (plan de la version de la variante, niveau, statut de la géométrie,
paramètres, gamme, relevé technique), poids du score, base de calcul (`baseDeCalcul` : version
du plan, hauteurs du niveau, versions des fiches, rattachements, versions des gammes et des
réglages PRO), états du plan aux deux versions comparées, fiches du relevé, réglages PRO,
versions de plan (`versionsPlan(n)` pour annuler / rétablir un rebasage). Les horodatages
(`created_at`, `updated_at`) et l'ordre des listes de variantes restent à la couche données.

## Écarts connus

- Géométrie : la superposition (GEOS OverlayNG) étiquette désormais les arêtes comme GEOS
  (propagation autour des nœuds), contrôle le découpage et se replie, comme GEOS, sur un
  accrochage des sommets (`SnappingNoder`) ; le repli final sur une grille au nanomètre n'a été
  rencontré par aucun cas de test. Mis en évidence par la pièce tournée de 30° (cloison posée
  au ras d'un bord oblique).
- Les libellés de changement des valeurs numériques suivent le référentiel des contraintes : un
  champ « nombre » est un flottant (`100.0`), comme après la validation de Profero Plan.
