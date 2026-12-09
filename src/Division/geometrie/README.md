# Module géométrique de la division de bâtiments

Réécriture en JavaScript du module géométrique de Profero Plan (Python, Shapely 2.2.0 /
GEOS 3.14.1), pour la page « Plan v2 » (projet « Division de bâtiments », tâche 2).

Règle du projet : **mêmes résultats que Profero Plan**. Ici, « mêmes résultats » veut dire
mêmes nombres au dernier bit et mêmes WKT caractère pour caractère (ordre des sommets
compris), parce que le moteur trie, compare et identifie ses objets à partir de ces
écritures (identifiants `sp-`, `pa-`, `pc-`, `ci-`, `do-` du redécoupage 3B = sha1 du WKT).

- Modules purs `.mjs` : aucun accès Supabase, aucune horloge, aucun effet de bord ;
  fonctionnent à l'identique dans le navigateur et sous Node 22.
- Point d'entrée : `geometrie.mjs` (tout le module), façade `geometrie.js`.
- Géométries au format GeoJSON (`{ type: "Polygon", coordinates: [...] }`), en mètres.
- Vérification : `node scripts/verif-division-geometrie.mjs` (workflow
  `verify-division-geometrie.yml`).

## Choix de la bibliothèque : aucune dépendance

| Candidat | Licence | Pourquoi écarté |
|---|---|---|
| JSTS 2.12 (portage JS de JTS) | EDL-1.0 ou EPL-1.0 | Ancien moteur de superposition (pas d'OverlayNG), pas de `MinimumAreaRectangle` : surfaces justes, mais sommets et ordre différents de Shapely 2.2 → identifiants 3B et tris différents. |
| Turf / polygon-clipping | MIT | Algorithmes différents de GEOS : même constat, et pas de validation au sens de GEOS (messages `explain_validity`). |

Retenu : **réécriture des algorithmes de JTS** (licence EDL-1.0, de type BSD), en suivant
pas à pas leur portage C++ GEOS 3.14.1 (celui qu'utilise Shapely) pour reproduire son
comportement exact : prédicats robustes (filtre + calcul exact en entiers), points
d'intersection en double-double (`CGAlgorithmsDD`), superposition OverlayNG, union en
cascade, tampons, validation `IsValidOp`, polygonisation, distances, arbre STR (y compris
le tri `std::sort` de la bibliothèque C++ pour les ex-aequo). Aucun code GEOS ni glibc
n'est copié ; aucune dépendance ajoutée à `package.json`.

## Fichiers

| Fichier | Contenu |
|---|---|
| `robuste.mjs` | orientation exacte, intersection de segments (`LineIntersector`), intersection de droites en double-double, distances point / segment |
| `trigo.mjs` | sinus / cosinus correctement arrondis (double-double) |
| `mesures.mjs` | surface, périmètre, enveloppe, orientation, centroïde, point représentatif, localisation d'un point, enveloppe convexe, rectangle minimal orienté, `boite` |
| `wkt.mjs` | écriture WKT au format Shapely, lecture WKT, sha1, identifiants stables 3B |
| `index-spatial.mjs` | arbre STR (`STRtree` de Shapely, même ordre de réponses) |
| `noeuds.mjs`, `superposition.mjs` | superposition OverlayNG : `union`, `intersection`, `difference`, `differenceSymetrique` (surfaces et lignes) |
| `union.mjs` | `unionMultiple` (`unary_union`, union en cascade) |
| `validation.mjs` | `estValide`, `expliquerValidite` (`explain_validity`), `construirePolygone` (`build_polygon`, règle R01) |
| `decoupe.mjs` | `polygoniser` (`polygonize`), `decouper` (`split` polygone / ligne) |
| `tampon.mjs` | `tampon` (`buffer` : arrondi, onglet, biseau ; extrémités ronde, plate, carrée) |
| `distance.mjs` | `distance`, `plusProches` (`nearest_points`), `distanceHausdorff` |
| `predicats.mjs` | `intersecte`, `contient`, `couvre`, `estDans`, `touche`, `chevauche`, `croise`, `contientAvecTolerance` (`buffer(1e-6).contains`) |
| `affine.mjs` | `translater`, `tourner`, `etirer`, `transformationAffine` |

## Inventaire des opérations Shapely de Profero Plan

Relevé sur tout `services/api/app/**` (hors tests) ; « vérifié » renvoie au script de
vérification (références de la tâche 1 et corpus `tests/division/geometrie/cas-shapely.json`).

| Où (Profero Plan) | Opérations Shapely | Équivalent JS | Vérifié |
|---|---|---|---|
| `geometry/polygons.py` | `Polygon`, `is_valid`, `explain_validity`, `area` | `construirePolygone`, `expliquerValidite`, `aire` | oui (codes R01_OPEN_CONTOUR, R01_INVALID_POLYGON, R01_ZERO_AREA, messages et champ) |
| `importers/dxf.py`, `importers/reconstruct.py` (tâche 5) | `Polygon`, `LineString`, `box`, `area`, `length`, `representative_point`, `exterior.coords`, `is_valid`, `intersects`, `intersection(...).area`, `buffer` (rond, `-SNAP`), `STRtree.query` (ordre de l'arbre), `polygonize(unary_union(lignes))`, `Polygon(p.exterior)` | `aire`, `longueur`, `boite`, `pointInterieur`, `estValide`, `intersecte`, `intersection`, `tampon`, `ArbreSTR.requete`, `polygoniser(lignesDe(unionMultiple(...)))` | oui |
| `domain/catalog.py`, `constraints/rules.py` (tâche 8) | `shape`, `is_valid`, `area`, `length`, `is_empty`, `intersects`, `touches`, `distance` (y compris au contour extérieur), `buffer(1e-6).contains` | `estValide`, `aire`, `longueur`, `estVide`, `intersecte`, `touche`, `distance`, `contientAvecTolerance` | oui |
| `prorules/evaluate.py` (tâche 8) | `minimum_rotated_rectangle`, `buffer` onglet ±, `Point.buffer` (16 segments par quart), `intersection`, `difference`, `unary_union`, `convex_hull`, `distance`, `nearest_points`, `LineString.crosses(polygone)`, `prep(...).contains`, `box`, `rotate(origin=(0, 0))`, `translate`, `is_ccw`, `area`, `length`, ouverture `buffer(-r).buffer(r)` | `rectangleMinimal`, `tampon`, `intersection`, `difference`, `unionMultiple`, `enveloppeConvexe`, `distance`, `plusProches`, `croise`, `contient`, `boite`, `tourner`, `translater`, `estAntihoraire` | oui (ouverture : voir limites) |
| `generator/engine.py`, `preparation.py`, `heights.py` (tâche 12) | `unary_union`, `centroid` (arrondi à 3 décimales), `intersection(...).area`, `distance`, `buffer` rond 0,05 et 0,35 de lignes / points, `contains`, `intersects`, `touches`, `union_geometry` → `MultiPolygon` | `unionMultiple`, `centroide`, `intersection`, `distance`, `tampon`, `contient`, `intersecte`, `touche` | oui (ordre des sommets de l'union compris) |
| `redistribution/*.py` (tâche 14) | identifiant = sha1 du WKT à 3 décimales, `split`, `unary_union`, `intersection` avec une longue ligne (corde), `difference`, `buffer(1e-6).contains`, `LineString.buffer` plat / onglet (cloison), `c.buffer(t, onglet)`, `buffer(0)`, `minimum_rotated_rectangle`, `centroid`, `convex_hull`, `translate`, `is_valid`, `geom_type` ; `rebase.py` : `symmetric_difference(...).area`, `hausdorff_distance` | `identifiantStable`, `decouper`, `unionMultiple`, `intersection`, `difference`, `contientAvecTolerance`, `tampon`, `rectangleMinimal`, `centroide`, `enveloppeConvexe`, `translater`, `estValide`, `differenceSymetrique`, `distanceHausdorff` | oui |
| `redistribution/context.py`, `evaluate.py` | `buffer(0.05)`, `buffer(épaisseur / 2)` de murs, `distance`, `intersection(...).area` | `tampon`, `distance`, `intersection` | oui |

## Tolérances et écarts connus

- Surfaces : comparées à 1e-6 m² ; en pratique identiques au dernier bit (127 / 127).
- Tout le reste est comparé à l'identique (WKT caractère pour caractère, nombres exacts),
  sauf deux écarts bornés, comptés à part par le script :
  - **arcs de tampons arrondis** : la glibc (utilisée par GEOS) n'arrondit pas toujours
    correctement ses sinus / cosinus ; notre calcul, lui, l'est. Environ 0,3 % des sommets
    d'arc diffèrent d'une unité sur le dernier bit (écart < 1e-15 m, même nombre de
    sommets). `Math.sin` de JavaScript aurait donné 6 % d'écarts.
  - **tampons dont les courbes décalées se recoupent** (pièce en U érodée jusqu'à se couper
    en deux, polygones voisins qui fusionnent, ligne en zigzag…) : même surface et même
    forme (différence symétrique < 1e-9 m²), mais ordre des sommets différent : GEOS passe
    alors par son ancien graphe de construction (`BufferBuilder`), non reproduit. Quand les
    courbes ne se recoupent pas (rectangles, pièces en L, bandes de cloison, disques, trous
    éloignés du contour), le WKT est identique à Shapely.
- `geometry_epsilon_m` = 1e-6 : `contientAvecTolerance(a, b)` calcule vraiment
  `a.buffer(1e-6)` (arcs à 16 segments par quart de cercle) puis `contains`, comme Profero
  Plan.
- Identifiants 3B : 192 / 193 reproduits à l'identique sur les états des références. Le
  dernier (`sp-9fdf5d386c`) dépend d'une coordonnée qui tombe sur une égalité à 3 décimales
  (x,xxx5) : les références arrondissent les coordonnées à 9 décimales, alors que Profero
  Plan arrondit la valeur non arrondie. Le script le reproduit en essayant les deux côtés de
  l'égalité et le signale à part.

## Limites connues

- Superposition (revue à la tâche 14) : comme GEOS `OverlayNGRobust`, le calcul flottant est
  suivi d'un contrôle du découpage (`FastNodingValidator`) ; en cas d'échec, nouveaux essais
  avec accrochage des sommets (`SnappingNoder`, tolérance = grandeur des coordonnées × 1e-12,
  multipliée par 10 jusqu'à 5 fois). Les arêtes qui ne bordent pas une géométrie sont
  étiquetées comme dans GEOS (`OverlayLabeller` : propagation autour des nœuds, puis
  localisation par les deux extrémités), et non plus par un point au milieu de l'arête, qui se
  trompait quand une arête longe un bord à 1e-15 près (cloison posée au ras du bord d'une pièce
  tournée de 30° : 2 identifiants 3B et un refus différaient de Shapely ; désormais identiques).
  Non repris : `overlaySnapBoth` et l'arrondi sur grille (`SnapRoundingNoder`) de GEOS ; à leur
  place, derniers recours jamais atteints par les cas de test : étiquetage point par point, puis
  coordonnées arrondies au nanomètre. Corpus Shapely inchangé (4 387 / 4 396, mêmes 9 écarts
  connus). Superposition avec des points (`intersection(point, polygone)`) non prise en
  charge : utiliser `localiserPoint` / `contient`.
- Corrigé à la tâche 8b : une ligne posée exactement sur le bord d'une surface (cloison le long
  d'une zone) faisait échouer la superposition ; la localisation « ligne » d'une arête de ligne
  est désormais inconnue pour le choix des surfaces, comme dans GEOS (`OverlayLabel::initLine`).
  Vérifié contre Shapely (intersection, différence, union, prédicats) et par `verif-division-regles`.
- Tampons d'un seul côté (`single_sided`) non pris en charge (Profero Plan ne s'en sert pas).
- `croise` ne traite que le cas ligne / surface (seul utilisé par Profero Plan). `touche` traite
  aussi points et lignes entre eux (ajout de la tâche 8b : `rules.py` appelle `touches` entre une
  contrainte ponctuelle ou linéaire et une action linéaire), selon la règle « mod 2 » de GEOS pour
  le bord d'une ligne ; vérifié par `verif-division-regles` (cas générés avec Shapely).
- Distance à une géométrie vide : 0 (comme GEOS).

## Points d'attention pour les tâches suivantes

- **Tâche 5 (import DXF)** : l'ordre des murs reconstruits dépend de l'ordre des réponses
  de `STRtree.query` → utiliser `ArbreSTR.requete` (ordre de l'arbre, pas d'insertion). Les
  contours iMapper : `polygoniser(lignesDe(unionMultiple(lignes)))`, ordre de Shapely
  reproduit. `buffer(-SNAP)` d'un quadrilatère convexe : chemin exact du tampon.
- **Tâche 8 (règles)** : `buffer(1e-6).contains` → `contientAvecTolerance` ; distance au
  contour extérieur → passer le contour comme `LineString`. L'« ouverture »
  `p.buffer(-r).buffer(r)` (PRO) peut passer par le chemin général du tampon : surface
  juste, ordre des sommets possiblement différent (sans effet sur une surface ou un
  booléen, à surveiller si le résultat est écrit tel quel).
- **Tâche 12 (générateur 3A)** : `unary_union` reproduit à l'identique, ordre des sommets
  compris (`union_geometry`) ; centroïdes identiques au dernier bit (arrondi à 3 décimales
  ensuite par le moteur). Les tampons ronds 0,05 / 0,35 servent à des surfaces : sans
  risque.
- **Tâche 14 (redécoupage 3B)** : `identifiantStable(prefixe, geometrie)` = `rid` de
  `state.py` ; `decouper` reproduit `split` (ordre des morceaux et sommet de départ) ; les
  bandes de cloison `LineString.buffer(t/2, plat, onglet)` et `c.buffer(t, onglet)` sont
  exactes quand le contour est simple. **`buffer(0)` après `unary_union`** (fusion de deux
  espaces, `ops.py`) : exact si le résultat n'a pas de trou touchant le contour ; sinon
  ordre des sommets possiblement différent, donc identifiant différent → à comparer aux
  références en premier.

## Régénérer le corpus

```bash
<venv Profero Plan>/bin/python tests/division/geometrie/generer_cas_shapely.py /chemin/vers/Planning-chantier
node scripts/verif-division-geometrie.mjs
```

Le corpus est un exemple issu des tests, données fictives (polygones des réponses de
référence et cas construits).
