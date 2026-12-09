// État initial du plan d'un niveau après import, et contrôles qui en découlent (module pur) :
// - état du plan (objets « obj-0001 »… dans l'ordre de l'import, aucune contrainte) ;
// - contrôle des contours et surfaces calculées par le moteur ;
// - blocages de la validation de la géométrie (`persistence/validation.py`,
//   geometry_blockers) et statut du niveau après « Valider la géométrie » ;
// - revue (éléments proposés non confirmés, inconnues) : `review` ;
// - sortie paramétrique (préparation 3D, aucun rendu) : `domain/parametric.py`.
// Réécriture des fonctions pures de Profero Plan ; mêmes résultats que les références.

import { construirePolygone, expliquerValidite, estValide } from "../geometrie/geometrie.mjs";
import { erreurApi } from "./reconstruction.mjs";
import { compareChaines } from "./python.mjs";

export const VERSION_SCHEMA_PARAMETRIQUE = "0.1.0";

const copie = (x) => JSON.parse(JSON.stringify(x));

/** État du plan tel que la base le recharge, à partir du résultat de l'import. */
export function etatDepuisImport(imp) {
  const objects = {};
  for (const el of imp.elements) {
    const d = copie(el);
    objects[el.id] = {
      kind: d.kind, layer: d.layer, geometry: d.geometry, area_m2: d.area_m2, label_point: d.label_point,
      element_type: d.element_type, classification: d.classification, classification_source: d.classification_source,
      properties: d.properties, locked: false, comment: null,
    };
  }
  return { objects, constraints: {} };
}

/** Contraintes d'un objet (constraints_of). */
export const contraintesDe = (etat, cible, type = null) =>
  Object.entries(etat.constraints).filter(([, c]) => c.target_stable_id === cible && (type === null || c.type === type));

/** Statut structurel effectif d'un mur : seulement issu d'une contrainte CONFIRMÉE. */
export function statutMur(etat, id) {
  const cs = contraintesDe(etat, id, "WALL_STRUCTURE");
  if (!cs.length || cs[0][1].confirmation !== "CONFIRMED") return "UNKNOWN";
  return cs[0][1].values.status || "UNKNOWN";
}

/** Validation des contours et surfaces calculées par le moteur, pour chaque polygone. */
export function controlesGeometrie(etat) {
  const out = [];
  for (const id of Object.keys(etat.objects).sort(compareChaines)) {
    const o = etat.objects[id];
    if (o.kind === "POLYGON") {
      const anneau = o.geometry.coordinates[0];
      const p = construirePolygone(anneau);
      const r = p.ok ? { valide: true, surface_m2: p.surface_m2 } : { valide: false, erreur: { type: "DomainError", ...erreurApi(p) } };
      const brut = { type: "Polygon", coordinates: [anneau] };
      Object.assign(r, { shapely_is_valid: estValide(brut), shapely_explication: expliquerValidite(brut), surface_import_m2: o.area_m2 });
      out.push({ id, calque: o.layer, type: o.element_type, ...r });
    } else if (o.properties.geometry_error) {
      out.push({ id, calque: o.layer, type: o.element_type, valide: false, erreur: o.properties.geometry_error });
    }
  }
  return { polygones: out };
}

/** Blocages de la validation de la géométrie et détails (geometry_blockers). */
export function blocagesGeometrie(etat) {
  const blocages = [];
  const entrees = Object.entries(etat.objects);
  const invalides = entrees.filter(([, o]) => o.properties.geometry_error).map(([k]) => k);
  if (invalides.length) blocages.push({ code: "GEOMETRY_INVALID", message: `${invalides.length} contour(s) invalide(s).`, refs: invalides.slice(0, 50) });
  const groupes = [...new Set(entrees
    .filter(([, o]) => !["SURVEY_POINTS", "SCAN_STATION"].includes(o.properties.role))
    .map(([, o]) => o.properties.plan_group ?? null))].filter((g) => g !== null).sort(compareChaines);
  if (groupes.length > 1) {
    blocages.push({ code: "MULTIPLE_PLANS", message: `${groupes.length} plans distincts sur ce niveau : réimportez en choisissant un seul plan.`, refs: groupes });
  }
  const fermes = entrees.filter(([, o]) => o.kind === "POLYGON" && o.area_m2).map(([k]) => k);
  if (!fermes.length) blocages.push({ code: "NO_CLOSED_CONTOUR", message: "Aucun contour fermé (pièce ou enveloppe).", refs: [] });
  return { blocages, details: { plan_groups: groupes, closed_contours: fermes.length } };
}

/**
 * Statut du niveau juste après « Valider la géométrie » avec l'échelle confirmée (aucune
 * validation technique) : VALIDATED si aucun blocage, sinon REFUSED.
 */
export function statutApresValidation(etat, version) {
  const ok = !blocagesGeometrie(etat).blocages.length;
  return {
    plan_version: version, state_version: version,
    geometry: { status: ok ? "VALIDATED" : "REFUSED", validated_version: version },
    technical: { status: "NONE", validated_version: null },
    available_for_generator: ok, technically_validated: false,
  };
}

/** Revue : éléments non confirmés, inconnues, contraintes à revoir (review). */
export function revue(etat) {
  const entrees = Object.entries(etat.objects);
  const proposes = entrees.filter(([, o]) => o.classification === "PROPOSED" && o.element_type);
  const parType = new Map();
  for (const [k, o] of proposes) {
    if (!parType.has(o.element_type)) parType.set(o.element_type, []);
    parType.get(o.element_type).push(k);
  }
  const murs = entrees.filter(([, o]) => o.element_type === "WALL").map(([k]) => k);
  const contraintes = Object.entries(etat.constraints);
  const pieces = entrees.filter(([, o]) => o.element_type === "ROOM").map(([k]) => k);
  return {
    unconfirmed_elements: Object.fromEntries([...parType.entries()].sort((a, b) => compareChaines(a[0], b[0]))),
    unconfirmed_count: proposes.length,
    walls_total: murs.length,
    walls_structure_unknown: murs.filter((k) => statutMur(etat, k) === "UNKNOWN"),
    unconfirmed_constraints: contraintes.filter(([, c]) => c.confirmation !== "CONFIRMED").map(([k]) => k),
    constraints_with_unknown_values: contraintes
      .filter(([, c]) => Object.values(c.values).some((v) => v === null))
      .map(([k, c]) => ({ stable_id: k, type: c.type, fields: Object.entries(c.values).filter(([, v]) => v === null).map(([f]) => f).sort(compareChaines) })),
    rooms_without_ceiling_height: pieces.filter((k) => !contraintesDe(etat, k, "CEILING_HEIGHT").some(([, c]) => c.values.height_m !== null && c.values.height_m !== undefined)),
    openings_type_unknown: entrees.filter(([, o]) => o.element_type === "OPENING").map(([k]) => k),
    locked: [...entrees, ...contraintes].filter(([, o]) => o.locked).map(([k]) => k),
  };
}

const vrai = (x) => x !== null && x !== undefined && x !== 0 && x !== false && x !== "";
const ou = (...xs) => { for (const x of xs) if (vrai(x)) return x; return xs[xs.length - 1]; };

/**
 * Description paramétrique d'un niveau (préparation 3D, aucun rendu). `niveau` : { id, label,
 * elevation_m, floor_thickness_m, ceiling_height_m, z_order, plan_version }. Toute dimension
 * absente reste null et est listée dans `unknowns`.
 */
export function sortieParametrique(etat, niveau) {
  const inconnues = [];
  const z = niveau.elevation_m ?? null;
  const hsp = niveau.ceiling_height_m ?? null;
  for (const k of ["elevation_m", "floor_thickness_m", "ceiling_height_m"]) if (niveau[k] === null || niveau[k] === undefined) inconnues.push({ ref: "level", field: k });
  const murs = [], ouvertures = [], pieces = [], verticales = [], rampants = [];
  for (const [sid, o] of Object.entries(etat.objects)) {
    const p = o.properties;
    if (o.element_type === "WALL" && (o.kind === "LINE" || o.kind === "POLYLINE")) {
      const ws = contraintesDe(etat, sid, "WALL_STRUCTURE");
      const hMur = ws.length ? ws[0][1].values.height_m ?? null : null;
      const h = ou(hMur, p.height_m ?? null, hsp);
      const w = {
        stable_id: sid, axis_m: o.geometry.coordinates, thickness_m: p.thickness_m ?? null, height_m: h,
        height_source: (ws.length && vrai(hMur)) || vrai(p.height_m) ? "WALL" : hsp !== null ? "LEVEL_DEFAULT" : null,
        base_z_m: z, structural_status: statutMur(etat, sid), confirmed: o.classification === "IDENTIFIED",
      };
      murs.push(w);
      for (const f of ["thickness_m", "height_m"]) if (w[f] === null) inconnues.push({ ref: sid, field: f });
    } else if (["OPENING", "DOOR", "WINDOW"].includes(o.element_type)) {
      ouvertures.push({ stable_id: sid, type: o.element_type, geometry: o.geometry, width_m: p.width_m ?? null, sill_height_m: p.sill_height_m ?? null, height_m: p.height_m ?? null });
      for (const f of ["sill_height_m", "height_m"]) if (p[f] === null || p[f] === undefined) inconnues.push({ ref: sid, field: f });
    } else if (o.element_type === "ROOM" && o.kind === "POLYGON") {
      const ch = contraintesDe(etat, sid, "CEILING_HEIGHT");
      const h = ch.length ? ch[0][1].values.height_m ?? null : null;
      const hh = h !== null ? h : hsp;
      pieces.push({ stable_id: sid, polygon_m: o.geometry.coordinates, floor_area_m2: o.area_m2, ceiling_height_m: hh, volume_m3: vrai(h) || vrai(hsp) ? o.area_m2 * hh : null });
    }
  }
  for (const [sid, c] of Object.entries(etat.constraints)) {
    if (["WINDOW", "EXTERIOR_DOOR", "OPENING"].includes(c.type) && c.geometry) ouvertures.push({ stable_id: sid, type: c.type, geometry: c.geometry, ...c.values });
    if (["STAIR", "FLOOR_OPENING"].includes(c.type)) verticales.push({ stable_id: sid, type: c.type, polygon: c.geometry, ...c.values });
    if (c.type === "SLOPED_CEILING") {
      rampants.push({ stable_id: sid, polygon: c.geometry, ...c.values });
      for (const f of ["low_height_m", "high_height_m"]) if (c.values[f] === null || c.values[f] === undefined) inconnues.push({ ref: sid, field: f });
    }
  }
  return {
    schema_version: VERSION_SCHEMA_PARAMETRIQUE, unit_system: "m", level: niveau,
    floor: { z_m: z, thickness_m: niveau.floor_thickness_m ?? null },
    walls: murs, openings: ouvertures, rooms: pieces, vertical_links: verticales, sloped_ceilings: rampants, unknowns: inconnues,
    note: "Données préparatoires à une extrusion paramétrique ; aucun rendu 3D.",
  };
}

/**
 * Analyse d'un plan importé : contrôle des contours, validation de la géométrie (blocages,
 * statut du niveau), revue et sortie paramétrique. `niveau` : voir sortieParametrique.
 */
export function analyserPlan(etat, niveau) {
  const version = niveau.plan_version ?? 1;
  const { blocages, details } = blocagesGeometrie(etat);
  return {
    geometrie: controlesGeometrie(etat),
    validation_geometrie: { blocages, details, statut_niveau: statutApresValidation(etat, version) },
    revue: revue(etat),
    parametrique: sortieParametrique(etat, niveau),
  };
}
