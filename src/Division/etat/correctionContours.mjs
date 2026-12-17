// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — correction de deux pièces qui se recouvrent (projet
// plan-decoupe-premiers-retours, tâche 4 ; décision de François du 17/12/2026 :
// les conseillers ne retravaillent ni iMapper ni le DXF, la correction se fait
// dans l'application). Module PUR (aucune base, aucune horloge, aucun hasard),
// utilisé par l'opération d'édition `resolve_room_overlap` (operations.mjs).
//
// Les contours sont calculés par le module de géométrie existant
// (src/Division/geometrie : intersection, différence, union — mêmes résultats
// que Shapely / GEOS), jamais à la main ni par l'IA. La surface et le point
// d'étiquette de chaque contour viennent du MOTEUR, comme à l'import
// (construirePolygone + pointInterieur, import/importeur.mjs) : aucune surface
// n'est recalculée ailleurs.
//
// Le plan ne connaît que des pièces d'un seul tenant, sans trou : le moteur de
// découpe ne lit que le contour extérieur d'une pièce (generateur/preparation.mjs,
// polygonesPieces). Un résultat vide, en plusieurs morceaux ou troué est donc
// REFUSÉ, avec la raison. Seuls les morceaux et trous de surface inférieure à la
// tolérance des recouvrements (OVERLAP_TOLERANCE_M2, la même que la préparation)
// sont écartés, et comptés.
// ─────────────────────────────────────────────────────────────────────────────
import { aire, aireAnneau, construirePolygone, difference, intersecte, intersection, pointInterieur, polygonesDe, union } from "../geometrie/geometrie.mjs";
import { polygone } from "../regles/formes.mjs";
import { OVERLAP_TOLERANCE_M2 } from "../generateur/preparation.mjs";

export { OVERLAP_TOLERANCE_M2 };

/**
 * Corrections possibles d'une paire de pièces A, B qui se recouvrent :
 *   COMMON_TO_A   : la zone commune appartient à A (retirée de B) ;
 *   COMMON_TO_B   : la zone commune appartient à B (retirée de A) ;
 *   SEPARATE_ROOM : la zone commune devient une pièce à part (A et B réduites) ;
 *   MERGE         : les deux pièces sont réunies (A prend l'union, B sort des pièces).
 */
export const RESOLUTIONS = Object.freeze(["COMMON_TO_A", "COMMON_TO_B", "SEPARATE_ROOM", "MERGE"]);

/** Pièce fermée du plan (même lecture que la préparation : contour extérieur, refermé). */
export const estPieceFermee = (o) => o?.element_type === "ROOM" && o?.kind === "POLYGON" && Array.isArray(o?.geometry?.coordinates?.[0]);
export const polygonePiece = (o) => polygone(o.geometry.coordinates[0]);

/** Surface recouverte par deux pièces (0 si elles ne se touchent pas). */
export function surfaceCommune(pa, pb) {
  return intersecte(pa, pb) ? aire(intersection(pa, pb)) : 0;
}

/** La pièce X est-elle entièrement (à la tolérance près) dans la pièce Y ? */
export function estContenue(px, py) {
  return aire(difference(px, py)) <= OVERLAP_TOLERANCE_M2;
}

/**
 * Géométrie calculée → contour d'une pièce, avec surface et point d'étiquette du moteur.
 * → { ok: true, geometry, area_m2, label_point, ecartes: { morceaux, trous, surface_m2 } }
 *   | { ok: false, code: "CORRECTION_EMPTY" | "CORRECTION_SPLIT" | "CORRECTION_HOLE" | "CORRECTION_INVALID", detail }
 */
export function contourPiece(g) {
  const parts = polygonesDe(g).map((p) => ({ p, s: aire({ type: "Polygon", coordinates: p }) }));
  const gardes = parts.filter((x) => x.s > OVERLAP_TOLERANCE_M2);
  const ecartes = { morceaux: parts.length - gardes.length, trous: 0, surface_m2: parts.filter((x) => x.s <= OVERLAP_TOLERANCE_M2).reduce((t, x) => t + x.s, 0) };
  if (!gardes.length) return { ok: false, code: "CORRECTION_EMPTY", detail: { surface_m2: ecartes.surface_m2 } };
  if (gardes.length > 1) return { ok: false, code: "CORRECTION_SPLIT", detail: { morceaux: gardes.map((x) => x.s) } };
  const [ext, ...trous] = gardes[0].p;
  const grands = trous.filter((t) => aireAnneau(t) > OVERLAP_TOLERANCE_M2);
  if (grands.length) return { ok: false, code: "CORRECTION_HOLE", detail: { trous: grands.map(aireAnneau) } };
  ecartes.trous = trous.length;
  ecartes.surface_m2 += trous.reduce((t, r) => t + aireAnneau(r), 0);
  const r = construirePolygone(ext.map((c) => [c[0], c[1]]));
  if (!r.ok) return { ok: false, code: "CORRECTION_INVALID", detail: { message: r.message } };
  const lp = pointInterieur(r.polygone);
  return {
    ok: true, geometry: { type: "Polygon", coordinates: [r.polygone.coordinates[0].map((c) => [c[0], c[1]])] },
    area_m2: r.surface_m2, label_point: [lp[0], lp[1]], ecartes,
  };
}

/**
 * Contours calculés pour une correction de la paire (oa, ob) — objets du plan, pièces fermées.
 * → { ok: true, contours: { a: contour | null, b: contour | null, nouvelle: contour | null }, retireB: bool, contenue: "a" | "b" | null }
 *   (null = contour inchangé ou absent) | { ok: false, code, cle: "a" | "b" | "nouvelle" | null, detail }.
 * Codes : NO_OVERLAP, BAD_RESOLUTION, CORRECTION_*, CORRECTION_STILL_OVERLAPS.
 */
export function calculerCorrection(oa, ob, resolution) {
  if (!RESOLUTIONS.includes(resolution)) return { ok: false, code: "BAD_RESOLUTION", cle: null, detail: {} };
  const pa = polygonePiece(oa), pb = polygonePiece(ob);
  const commune = surfaceCommune(pa, pb);
  if (!(commune > OVERLAP_TOLERANCE_M2)) return { ok: false, code: "NO_OVERLAP", cle: null, detail: { surface_m2: commune } };
  const contenue = estContenue(pa, pb) ? "a" : estContenue(pb, pa) ? "b" : null;
  const calculs = {
    COMMON_TO_A: { b: () => difference(pb, pa) },
    COMMON_TO_B: { a: () => difference(pa, pb) },
    SEPARATE_ROOM: { a: () => difference(pa, pb), b: () => difference(pb, pa), nouvelle: () => intersection(pa, pb) },
    MERGE: { a: () => union(pa, pb) },
  }[resolution];
  const contours = { a: null, b: null, nouvelle: null };
  for (const cle of ["a", "b", "nouvelle"]) {
    if (!calculs[cle]) continue;
    const c = contourPiece(calculs[cle]());
    if (!c.ok) return { ok: false, code: c.code, cle, detail: { ...c.detail, contenue } };
    contours[cle] = c;
  }
  // Contrôle : plus aucun recouvrement entre les pièces qui restent.
  const restantes = resolution === "MERGE" ? [] : [
    contours.a ? polygone(contours.a.geometry.coordinates[0]) : pa,
    contours.b ? polygone(contours.b.geometry.coordinates[0]) : pb,
    ...(contours.nouvelle ? [polygone(contours.nouvelle.geometry.coordinates[0])] : []),
  ];
  for (let i = 0; i < restantes.length; i += 1) {
    for (let j = i + 1; j < restantes.length; j += 1) {
      const s = surfaceCommune(restantes[i], restantes[j]);
      if (s > OVERLAP_TOLERANCE_M2) return { ok: false, code: "CORRECTION_STILL_OVERLAPS", cle: null, detail: { surface_m2: s } };
    }
  }
  return { ok: true, contours, retireB: resolution === "MERGE", contenue, commune_m2: commune };
}
