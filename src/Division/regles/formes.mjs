// Lecture des géométries du plan pour les règles (projet « Division de bâtiments », tâche 8b).
//
// Équivalents de `shape(d)` et `Polygon(anneau)` de Shapely : comme Shapely, un anneau de polygone
// non fermé est refermé sur son premier point. Tous les calculs géométriques des règles passent
// ensuite par le module partagé src/Division/geometrie/ (mêmes résultats que Shapely / GEOS).
// Module pur, sans dépendance.

function fermer(ring) {
  if (!ring.length) return ring;
  const a = ring[0];
  const b = ring[ring.length - 1];
  return a[0] === b[0] && a[1] === b[1] ? ring : [...ring, [a[0], a[1]]];
}

/** `Polygon(anneau)` de Shapely : polygone GeoJSON sans trou, anneau refermé si besoin. */
export function polygone(ring) {
  return { type: "Polygon", coordinates: [fermer(ring)] };
}

/** `shape(d)` de Shapely : la géométrie GeoJSON, anneaux des polygones refermés si besoin. */
export function forme(g) {
  if (!g) return g;
  if (g.type === "Polygon") return { type: "Polygon", coordinates: g.coordinates.map(fermer) };
  if (g.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: g.coordinates.map((p) => p.map(fermer)) };
  if (g.type === "GeometryCollection") return { type: g.type, geometries: g.geometries.map(forme) };
  return g;
}
