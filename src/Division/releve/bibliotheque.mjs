// Bibliothèque technique du relevé — réécriture de apps/web/src/features/survey/library.ts de Profero Plan.
//
// Chaque élément est un PRÉRÉGLAGE d'un type du référentiel de contraintes (aucun modèle concurrent).
// Fonctions pures : accrochage aux parois, aperçu. Les géométries produites sont des SAISIES (coordonnées
// en mètres), jamais des surfaces calculées. Le changement de repère entre niveaux est dans rattachement.mjs.
// Module pur : aucune base, aucune horloge.

const el = (id, label, type, symbol, placement, group, extra = {}) =>
  Object.freeze({ id, label, type, symbol, placement, group, ...extra });

const P = "Ponctuels";
const L = "Linéaires";
const S = "Surfaciques";
const R = "Rattachés à une paroi";

/** Les 27 éléments de la bibliothèque, dans l'ordre de Profero Plan. */
export const LIBRARY = Object.freeze([
  el("water_main", "Arrivée générale EF", "WATER_SUPPLY", "EF", "point", P, { values: { kind: "ARRIVEE_GENERALE_EF" } }),
  el("water_meter", "Compteur d’eau", "WATER_METER", "CPT", "point", P),
  el("backflow", "Disconnecteur hydraulique", "BACKFLOW_PREVENTER", "DIS", "point", P),
  el("valve", "Vanne", "VALVE", "VAN", "point", P),
  el("stack_eu", "Colonne EU", "SOIL_STACK", "EU", "point", P, { values: { kind: "EU" } }),
  el("stack_ev", "Colonne EV", "SOIL_STACK", "EV", "point", P, { values: { kind: "EV" } }),
  el("rain", "Chute EP", "RAINWATER_PIPE", "EP", "point", P),
  el("panel", "Tableau électrique", "ELECTRICAL", "TE", "point", P, { values: { kind: "TABLEAU" } }),
  el("breaker", "Disjoncteur de branchement", "ELECTRICAL", "DB", "point", P, { values: { kind: "DISJONCTEUR_BRANCHEMENT" } }),
  el("vent_outlet", "Bouche / sortie de ventilation", "VENTILATION", "VMC", "point", P, { values: { element: "BOUCHE" } }),
  el("column", "Poteau", "COLUMN", "PT", "point", P),
  el("shaft", "Gaine technique", "TECH_SHAFT", "GT", "point", P),
  el("height_point", "Hauteur ponctuelle", "HEIGHT_POINT", "H", "point", P),
  el("pipe", "Canalisation", "PIPE", "CAN", "line", L),
  el("duct", "Conduit", "DUCT", "CND", "line", L),
  el("beam", "Poutre", "BEAM", "PO", "line", L),
  el("elec_net", "Réseau électrique", "ELECTRICAL", "ELEC", "line", L, { values: { kind: "RESEAU" } }),
  el("vent_net", "Réseau de ventilation", "VENTILATION", "VMC", "line", L, { values: { element: "RESEAU" } }),
  el("trap", "Trémie", "FLOOR_OPENING", "TR", "polygon", S),
  el("slope", "Zone sous rampant", "SLOPED_CEILING", "RMP", "polygon", S),
  el("height_zone", "Zone de hauteur variable", "HEIGHT_ZONE", "HV", "polygon", S),
  el("inaccessible", "Zone inaccessible", "INACCESSIBLE_ZONE", "INA", "polygon", S),
  el("reservation", "Réservation technique", "RESERVED_ZONE", "RES", "polygon", S, { values: { purpose: "Réservation technique" } }),
  el("entrance", "Entrée du niveau", "ENTRANCE", "ENT", "wall", R, { wall: "across" }),
  el("door", "Porte", "INTERIOR_DOOR", "PI", "wall", R, { wall: "across", values: { width_m: 0.9 } }),
  el("window", "Fenêtre", "WINDOW", "FEN", "wall", R, { wall: "along", width_m: 1.2, values: { width_m: 1.2 } }),
  el("blocked", "Ouverture condamnée", "BLOCKED_OPENING", "OC", "wall", R, { wall: "along", width_m: 1.0, values: { width_m: 1.0 } }),
]);
export const LIBRARY_BY_ID = Object.freeze(Object.fromEntries(LIBRARY.map((i) => [i.id, i])));
export const LIBRARY_GROUPS = Object.freeze([P, L, S, R]);
export const DND_TYPE = "application/x-profero-library";
export const DISTANCE_ACCROCHAGE_M = 0.6;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Axe et épaisseur d'un mur à emprise rectangulaire (4 sommets). */
function wallAxis(fp) {
  const [p0, p1, p2, p3] = fp;
  return len(sub(p1, p0)) >= len(sub(p2, p1))
    ? { a: mid(p0, p3), b: mid(p1, p2), t: len(sub(p2, p1)) }
    : { a: mid(p0, p1), b: mid(p3, p2), t: len(sub(p1, p0)) };
}

/**
 * Élément rattaché à une paroi : accroché au mur le plus proche (≤ maxDist), en travers (entrée, porte) ou
 * le long du mur (fenêtre, ouverture condamnée). Aucune paroi à proximité : null (rien n'est inventé).
 * `walls` : [{ id, fp }] (emprise `footprint_m` des objets WALL du plan).
 */
export function wallSnap(p, walls, item, maxDist = DISTANCE_ACCROCHAGE_M) {
  let best = null;
  for (const w of walls) {
    if (w.fp.length < 4) continue;
    const { a, b, t } = wallAxis(w.fp);
    const ab = sub(b, a);
    const L0 = len(ab);
    if (L0 < 1e-9) continue;
    const u = [ab[0] / L0, ab[1] / L0];
    const s = Math.max(0, Math.min(L0, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]));
    const q = [a[0] + u[0] * s, a[1] + u[1] * s];
    const d = Math.max(0, len(sub(p, q)) - t / 2);
    if (d <= maxDist && (!best || d < best.d)) best = { d, w, q, u, t, L: L0, s };
  }
  if (!best) return null;
  const { q, u, t, w } = best;
  const n = [-u[1], u[0]];
  const r = (x) => Math.round(x * 1000) / 1000;
  if (item.wall === "across") {
    const h = t / 2 + 0.15;
    return { wall_id: w.id, geometry: { type: "LineString",
      coordinates: [[r(q[0] - n[0] * h), r(q[1] - n[1] * h)], [r(q[0] + n[0] * h), r(q[1] + n[1] * h)]] } };
  }
  const half = (item.width_m ?? 1) / 2;
  const s0 = Math.max(0, best.s - half);
  const s1 = Math.min(best.L, best.s + half);
  const a = [q[0] - u[0] * (best.s - s0), q[1] - u[1] * (best.s - s0)];
  const b = [q[0] + u[0] * (s1 - best.s), q[1] + u[1] * (s1 - best.s)];
  return { wall_id: w.id, geometry: { type: "LineString", coordinates: [[r(a[0]), r(a[1])], [r(b[0]), r(b[1])]] } };
}

/** Murs du plan au format attendu par wallSnap (objets WALL avec emprise). */
export const mursDuPlan = (objets) => Object.entries(objets || {})
  .filter(([, o]) => o.element_type === "WALL")
  .map(([id, o]) => ({ id: o.stable_id ?? id, fp: (o.properties || {}).footprint_m ?? [] }));

/** Anneaux d'aperçu (affichage seul) pour une géométrie saisie. */
export function ghostRings(g, size = 0.25) {
  if (g.type === "Point") {
    const [x, y] = g.coordinates;
    return [[[x - size, y - size], [x + size, y - size], [x + size, y + size], [x - size, y + size], [x - size, y - size]]];
  }
  if (g.type === "LineString") {
    const pts = g.coordinates;
    return pts.slice(1).map((b, i) => {
      const a = pts[i];
      const d = sub(b, a);
      const L0 = len(d) || 1;
      const n = [(-d[1] / L0) * 0.06, (d[0] / L0) * 0.06];
      return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]], [a[0] + n[0], a[1] + n[1]]];
    });
  }
  if (g.type === "Polygon") return [g.coordinates[0]];
  return [];
}

/**
 * Dépôt d'un élément sur le plan (ConstraintsSpace de Profero Plan) → { aperçu } ou { message }.
 * Élément de paroi : accroché au mur le plus proche ; sans mur à proximité, rien n'est créé.
 * `p` : point du dépôt en coordonnées réelles (m).
 */
export function deposerElement(itemId, p, walls) {
  const it = LIBRARY_BY_ID[itemId];
  if (!it) return { apercu: null, message: null };
  if (it.placement === "wall") {
    const snap = wallSnap(p, walls, it);
    if (!snap) return { apercu: null, message: `« ${it.label} » se place sur une paroi : aucun mur identifié à proximité (rien n’a été créé).` };
    return { apercu: { itemId: it.id, type: it.type, geometry: snap.geometry, values: { ...(it.values ?? {}) }, wall_id: snap.wall_id }, message: null };
  }
  return { apercu: { itemId: it.id, type: it.type, geometry: { type: "Point", coordinates: p }, values: { ...(it.values ?? {}) } }, message: null };
}

/** Élément linéaire ou surfacique tracé → aperçu. */
export const apercuTrace = (item, geometry) => ({ itemId: item.id, type: item.type, geometry, values: { ...(item.values ?? {}) } });

/**
 * Opération enregistrée par « Valider » (PendingPlacementCard de Profero Plan) : fiabilité choisie
 * (par défaut « observé »), état seulement si le type du référentiel a un champ d'existence.
 */
export function operationValidation(apercu, { confirmation = "OBSERVED", existence = "EXISTING", aExistence = false } = {}) {
  return { op: "add_constraint", type: apercu.type, geometry: apercu.geometry, values: apercu.values, confirmation,
    ...(aExistence ? { existence } : {}) };
}
