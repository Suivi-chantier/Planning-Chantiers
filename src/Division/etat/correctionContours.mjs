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
//
// Éclats de tracé (correctif du 17/12/2026, relevé réel de François) : deux
// contours iMapper ne coïncident jamais exactement ; la différence laisse, à côté
// du morceau principal, de petits morceaux le long des murs. Un morceau est un
// ÉCLAT s'il fait moins de ECLAT_SURFACE_MAX_M2 (0,5 m²) OU s'il n'a nulle part
// plus de ECLAT_LARGEUR_MAX_M (10 cm) de large (il disparaît quand on le
// rétrécit de 5 cm de chaque côté : tampon négatif du module de géométrie). Les
// éclats ne sont retirés QUE s'il reste exactement UN morceau qui n'en est pas
// un ; ils sont alors comptés (nombre, surface) et l'aperçu le dit. S'il reste
// plusieurs morceaux significatifs, refus comme avant, avec leurs surfaces.
// ─────────────────────────────────────────────────────────────────────────────
import { aire, aireAnneau, construirePolygone, difference, intersecte, intersection, pointInterieur, polygonesDe, tampon, union } from "../geometrie/geometrie.mjs";
import { polygone } from "../regles/formes.mjs";
import { OVERLAP_TOLERANCE_M2 } from "../generateur/preparation.mjs";

export { OVERLAP_TOLERANCE_M2 };

/** Éclat de tracé : morceau de moins de 0,5 m²… */
export const ECLAT_SURFACE_MAX_M2 = 0.5;
/** … ou nulle part plus large que 10 cm. */
export const ECLAT_LARGEUR_MAX_M = 0.1;
/**
 * Pièce « presque entièrement » dans une autre : au moins 95 % de sa surface. En dessous, la
 * partie qui dépasse n'est plus un défaut de tracé (≥ 5 % de la pièce) : on ne la présente pas
 * comme contenue.
 */
export const PART_PRESQUE_CONTENUE = 0.95;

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

/** Part (0 à 1) de la surface de la pièce X qui est dans la pièce Y. */
export function partDans(px, py) {
  const s = aire(px);
  return s > 0 ? surfaceCommune(px, py) / s : 0;
}

/**
 * Pièce de la paire (objets du plan) entièrement ou presque entièrement dans l'autre :
 * → { contenue: "a" | "b", part, entiere } | null. Si les deux le sont (relevé en double), la plus
 * contenue l'emporte.
 */
export function pieceContenue(oa, ob) {
  const pa = polygonePiece(oa), pb = polygonePiece(ob);
  const ca = { contenue: "a", part: partDans(pa, pb), entiere: estContenue(pa, pb) };
  const cb = { contenue: "b", part: partDans(pb, pa), entiere: estContenue(pb, pa) };
  const ok = [ca, cb].filter((c) => c.entiere || c.part >= PART_PRESQUE_CONTENUE);
  if (!ok.length) return null;
  return ok.sort((x, y) => (y.entiere - x.entiere) || (y.part - x.part))[0];
}

/** Morceau (anneaux) : éclat de tracé (moins de 0,5 m², ou nulle part plus large que 10 cm) ? */
export function estEclat(anneaux, surface) {
  if (surface < ECLAT_SURFACE_MAX_M2) return true;
  const retreci = tampon({ type: "Polygon", coordinates: anneaux }, -ECLAT_LARGEUR_MAX_M / 2);
  return aire(retreci) <= OVERLAP_TOLERANCE_M2;
}

/**
 * Géométrie calculée → contour d'une pièce, avec surface et point d'étiquette du moteur.
 * → { ok: true, geometry, area_m2, label_point, ecartes: { morceaux, trous, surface_m2 }, eclats: { nombre, surface_m2 } }
 *   | { ok: false, code: "CORRECTION_EMPTY" | "CORRECTION_SPLIT" | "CORRECTION_HOLE" | "CORRECTION_INVALID", detail }
 * `ecartes` : poussières sous la tolérance (1 cm²), écartées comme avant ; `eclats` : éclats de
 * tracé retirés à côté du morceau principal (annoncés à l'écran).
 */
export function contourPiece(g) {
  const parts = polygonesDe(g).map((p) => ({ p, s: aire({ type: "Polygon", coordinates: p }) }));
  let gardes = parts.filter((x) => x.s > OVERLAP_TOLERANCE_M2);
  const ecartes = { morceaux: parts.length - gardes.length, trous: 0, surface_m2: parts.filter((x) => x.s <= OVERLAP_TOLERANCE_M2).reduce((t, x) => t + x.s, 0) };
  const eclats = { nombre: 0, surface_m2: 0 };
  if (!gardes.length) return { ok: false, code: "CORRECTION_EMPTY", detail: { surface_m2: ecartes.surface_m2 } };
  if (gardes.length > 1) {
    const significatifs = gardes.filter((x) => !estEclat(x.p, x.s));
    if (significatifs.length !== 1) {
      const morceaux = (significatifs.length ? significatifs : gardes).map((x) => x.s).sort((x, y) => y - x);
      return { ok: false, code: "CORRECTION_SPLIT", detail: { morceaux } };
    }
    const retires = gardes.filter((x) => x !== significatifs[0]);
    eclats.nombre = retires.length;
    eclats.surface_m2 = retires.reduce((t, x) => t + x.s, 0);
    gardes = significatifs;
  }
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
    area_m2: r.surface_m2, label_point: [lp[0], lp[1]], ecartes, eclats,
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
  const contenue = pieceContenue(oa, ob)?.contenue ?? null;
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
