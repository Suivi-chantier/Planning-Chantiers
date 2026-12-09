# Import DXF de la division de bâtiments

Réécriture en JavaScript de l'import DXF de Profero Plan (`importers/dxf.py`,
`classify.py`, `reconstruct.py`, et la part d'ezdxf 1.4.5 qu'ils utilisent), pour la page
« Plan v2 » (projet « Division de bâtiments », tâche 5). Toute la géométrie passe par
`src/Division/geometrie/`.

- Modules purs `.mjs` : aucun accès Supabase, aucune horloge, aucun effet de bord.
- Point d'entrée : `importDxf.mjs`, façade `importDxf.js`.
- Vérification : `node scripts/verif-division-import.mjs` (workflow
  `verify-division-import.yml`) rejoue tous les cas d'import des références
  (`tests/division/`), tolérance 1e-6 sur les réels, égalité exacte sinon.

## Utilisation (écran d'import, tâche 6)

```js
import { importerDxf, etatDepuisImport, analyserPlan } from "../import/importDxf.js";

const r = importerDxf(octets, { unites: null, correspondance: null, groupePlan: null });
if (!r.ok) {
  // r.erreur = { code, message, field, recoverable, geometry_refs }
  // IMPORT_EMPTY_FILE, IMPORT_DWG_UNSUPPORTED, IMPORT_CORRUPT_FILE, IMPORT_UNITS_UNKNOWN,
  // IMPORT_BAD_UNITS, IMPORT_BAD_MAPPING, IMPORT_BAD_PLAN_GROUP…
}
const etat = etatDepuisImport(r.import);   // { objects: { "obj-0001": … }, constraints: {} }
const analyse = analyserPlan(etat, niveau); // { geometrie, validation_geometrie, revue, parametrique }
```

- `octets` : `Uint8Array` / `ArrayBuffer` du fichier (ou texte déjà décodé).
- `unites` : `"mm" | "cm" | "m"` quand le fichier n'en déclare pas (`IMPORT_UNITS_UNKNOWN`,
  récupérable : redemander à l'utilisateur) ou pour forcer.
- `correspondance` : `{ calque: "WALL" | "DOOR" | "WINDOW" | "ROOM" | "OPENING" }`.
- `groupePlan` : `"G1"`, `"G2"`… quand le fichier contient plusieurs plans
  (avertissement `MULTIPLE_PLANS`, liste dans `import.rapport.plan_groups`).
- `r.import` a le format des références : `unites_origine`, `facteur_vers_m`,
  `unites_confirmees`, `statut_lecture`, `transformation`, `calques`, `entites_ignorees`,
  `journal`, `polylignes`, `elements` (identifiants `obj-0001`… dans l'ordre d'import),
  `rapport` (comptes, avertissements, contour, groupes de plans).

## Fichiers

| Fichier | Contenu |
|---|---|
| `dxfLecture.mjs` | lecture du DXF texte comme ezdxf : étiquettes, sections, codage, poignées, entités, blocs ; erreurs au texte d'ezdxf |
| `dxfTransformations.mjs` | vecteurs, matrices, repère objet (OCS), insertion de blocs (`virtual_entities`) |
| `dxfCourbes.mjs` | arcs, renflements et polylignes en segments (`make_path` + `flattening`) |
| `python.mjs` | comportements Python à reproduire : arrondi pair, `hypot`, médiane, somme, ordre des ensembles, `repr` |
| `classification.mjs` | classement des calques et des blocs (version 0.2.0) |
| `reconstruction.mjs` | marqueurs, contours iMapper, groupes de plans, contour extérieur |
| `reconstructionMurs.mjs` | murs à faces parallèles |
| `importeur.mjs` / `importeurPost.mjs` | import (unités, entités, avertissements, rapport) et post-traitement |
| `etatPlan.mjs` | état initial du plan, contrôles, blocages, revue, sortie paramétrique |

## Limites

- DXF binaire et DWG refusés (message explicite) ; seul le DXF texte (ASCII) est lu.
- Entités reconnues : LINE, LWPOLYLINE, POLYLINE (sommets seuls, comme l'original), ARC, CIRCLE, POINT, TEXT, MTEXT,
  INSERT (blocs imbriqués, 5 niveaux), DIMENSION linéaire / alignée. ELLIPSE, SPLINE, HATCH,
  SOLID, 3DFACE… vont dans les entités non reconnues, comme l'original.
- INSERT en grille (MINSERT) : seule la première insertion est prise, comme ezdxf.
- Extrusions et repères 3D pris en charge, mais vérifiés seulement sur des plans 2D.
- Durée : quelques secondes pour un relevé iMapper de 5 700 éléments (environ 10 s sous Node).
