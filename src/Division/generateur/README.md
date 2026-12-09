# Générateur de découpages 3A (mode A de Profero Plan), en JavaScript

Réécriture en modules JS purs (sans écran, sans DOM) du générateur 3A de Profero Plan
(`app/generator/engine.py`, `prepare.py`, `selection.py`, `score.py`). Vérifié à
l'identique (tolérance 1e-6) par `scripts/verif-division-generateur.mjs`.

## API

```js
import { generer, rapportPreparation } from "src/Division/generateur/generateur.js";

const run = generer(plan, niveau, statutPlan, parametres, gamme, poids);
// → { generator_version, params, level, status, exhaustive, scenarios, diagnostics,
//     preparation, mesures: { noeuds_explores } }  (même forme que GenerationRun ;
//     status : COMPLETED | NO_SOLUTION | REFUSED ; mesures n'existe pas côté Python)

const rapport = rapportPreparation(plan, niveau, statutPlan, parametres, gamme);
// → { level, status, missing, blockers, uncertainties, launch, ... }  (bilan 11b)
```

`parametres`, `gamme`, `poids` : mêmes champs que l'API de Profero Plan (valeurs par
défaut appliquées par `normaliserParametres` / `normaliserPoids` ; paramètres refusés →
`ParametresInvalides`, messages en français).

## Web Worker

`travailleur.mjs` : `postMessage({ id, type: "generer" | "preparation", args: [...] })`,
réponse `{ id, ok, resultat }` ou `{ id, ok: false, erreur }`.

## Solveur (remplace CP-SAT)

Recherche arborescente exacte avec élagage (`solveur.mjs`), meilleures solutions gardées
au fil de l'eau. Ex aequo départagés par la règle décidée le 09/12/2026 (voir
`tests/division/README.md`). La limite `time_limit_s` est convertie en unités de travail
DÉTERMINISTES (`NOEUDS_PAR_SECONDE`) : même entrée → même sortie sur toute machine. Si la
limite coupe la recherche, `exhaustive` vaut `false` (jamais présenté comme complet).

## Limites connues

- Au-delà d'environ 20 pièces en grille dense, la recherche est coupée (non exhaustive),
  comme CP-SAT dans Profero Plan (qui met alors 50 à 160 s là où le JS met 2 à 3 s).
- Le plafond de 50 000 candidats (`MAX_CANDIDATES`) est repris tel quel.
