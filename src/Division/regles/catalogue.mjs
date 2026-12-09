// Référentiel des contraintes (versionné) — réécriture de app/domain/catalog.py de Profero Plan.
//
// Chaque type définit : catégorie, libellé, symbole TEXTE (accessibilité : jamais la couleur seule),
// géométries admises, cible éventuelle (objet du plan), champs de valeur typés. Toute valeur absente
// est `null` = INCONNUE ; elle n'est jamais remplacée par une valeur par défaut « favorable ».
// Module pur : aucune base, aucune horloge.

import { aire, longueur, parties, segmentsSeCoupent } from "./geomLocale.mjs";
import { pyListRepr, pyStrRepr } from "./pyCompat.mjs";

export const CATALOG_VERSION = "1.2.0"; // 1.2.0 : relevé technique (équipements, hauteurs, ouvertures condamnées)

export const CATEGORIES = {
  STRUCTURE: "Structure",
  NETWORK: "Réseaux",
  ENVELOPE: "Enveloppe",
  CIRCULATION: "Circulation",
  GEOMETRY: "Géométrie et dimensions",
};

/** Champ typé : kind = number | bool | enum | text ; min = 0 par défaut (null = sans borne). */
const champ = (name, label, kind, unit = null, { options = [], min = 0.0, max = null } = {}) =>
  Object.freeze({ name, label, kind, unit, options: Object.freeze([...options]), min, max });

const H = champ("height_m", "Hauteur", "number", "m");
const W = champ("width_m", "Largeur", "number", "m");
const SILL = champ("sill_height_m", "Hauteur d'allège", "number", "m");
const Z = champ("z_m", "Altitude", "number", "m", { min: null });
const DIAM = champ("diameter_mm", "Diamètre", "number", "mm");
const SERVED = champ("served_levels", "Niveaux desservis", "text");
const LINKED = champ("linked_to", "Réseaux / éléments associés", "text");
const NET = [Z, SERVED, LINKED];

const type = (t, category, label, symbol, geometries, targets = [], fields = [], opts = {}) => Object.freeze({
  type: t, category, label, symbol,
  geometries: Object.freeze([...geometries]), targets: Object.freeze([...targets]), fields: Object.freeze([...fields]),
  has_existence: opts.has_existence ?? false, unique_per_target: opts.unique_per_target ?? false,
  notes: opts.notes ?? "",
});

const enumF = (name, label, options) => champ(name, label, "enum", null, { options });

export const TYPES = Object.freeze([
  // ---------------------------------------------------------------- structure
  type("WALL_STRUCTURE", "STRUCTURE", "Nature structurelle du mur", "M", [], ["WALL"], [
    enumF("status", "Statut", ["BEARING", "NON_BEARING", "UNKNOWN"]),
    champ("modifiable", "Cloison modifiable", "bool"),
    H,
  ], { unique_per_target: true,
    notes: "Porteur / non porteur / inconnu. Seul l'utilisateur (ou une étude) qualifie un mur porteur." }),
  type("COLUMN", "STRUCTURE", "Poteau", "PT", ["Point", "Polygon"], [], [
    champ("section_m", "Section (côté ou diamètre)", "number", "m")]),
  type("BEAM", "STRUCTURE", "Poutre", "PO", ["LineString"], [], [
    champ("underside_height_m", "Hauteur sous poutre", "number", "m")]),
  type("FLOOR_OPENING", "STRUCTURE", "Trémie", "TR", ["Polygon"]),
  type("FLOOR", "STRUCTURE", "Plancher", "PL", ["Polygon"], [], [
    champ("thickness_m", "Épaisseur", "number", "m"), Z,
    enumF("structure_type", "Nature", ["BOIS", "BETON", "METAL", "VOUTAINS", "AUTRE"])]),
  type("STAIR", "STRUCTURE", "Escalier", "ESC", ["Polygon"], [], [
    champ("to_level_label", "Vers le niveau", "text"),
    champ("riser_count", "Nombre de marches", "number")],
  { notes: "Liaison verticale : à préserver ; traitée aussi comme circulation." }),
  // ---------------------------------------------------------------- réseaux
  type("SOIL_STACK", "NETWORK", "Colonne d'évacuation EU/EV", "EU", ["Point"], [], [
    enumF("kind", "Nature", ["EU", "EV", "EU_EV"]), DIAM, Z, SERVED, LINKED],
  { has_existence: true, notes: "Sans altitude, aucune pente de raccordement n'est validable." }),
  type("WATER_SUPPLY", "NETWORK", "Arrivée d'eau", "EAU", ["Point"], [], [
    enumF("kind", "Nature", ["ARRIVEE_GENERALE_EF", "EF", "ECS", "AUTRE"]), DIAM, ...NET], { has_existence: true }),
  type("WATER_METER", "NETWORK", "Compteur d'eau", "CPT", ["Point"], [], [
    champ("meter_id", "N° de compteur", "text"), DIAM, ...NET], { has_existence: true }),
  type("BACKFLOW_PREVENTER", "NETWORK", "Disconnecteur hydraulique", "DIS", ["Point"], [], [DIAM, ...NET],
    { has_existence: true }),
  type("VALVE", "NETWORK", "Vanne", "VAN", ["Point"], [], [
    enumF("kind", "Nature", ["ARRET_GENERAL", "SECTIONNEMENT", "AUTRE"]), DIAM, ...NET], { has_existence: true }),
  type("RAINWATER_PIPE", "NETWORK", "Chute EP (eaux pluviales)", "EP", ["Point"], [], [DIAM, ...NET],
    { has_existence: true, notes: "Eaux pluviales : jamais utilisable comme évacuation EU/EV." }),
  type("PIPE", "NETWORK", "Canalisation", "CAN", ["LineString"], [], [
    enumF("fluid", "Fluide", ["EF", "ECS", "EU", "EV", "EP", "GAZ", "CHAUFFAGE", "AUTRE"]), DIAM, ...NET],
  { has_existence: true }),
  type("DUCT", "NETWORK", "Conduit", "CND", ["LineString", "Point"], [], [
    enumF("usage", "Usage", ["FUMEE", "VENTILATION", "AUTRE"]),
    champ("section_cm", "Section", "number", "cm"), ...NET], { has_existence: true }),
  type("TECH_SHAFT", "NETWORK", "Gaine technique", "GT", ["Point", "Polygon"], [], [
    champ("usage", "Usage", "text"), ...NET], { has_existence: true }),
  type("VENTILATION", "NETWORK", "Ventilation", "VMC", ["Point", "LineString"], [], [
    enumF("kind", "Type", ["VMC_SIMPLE_FLUX", "VMC_DOUBLE_FLUX", "NATURELLE", "AUTRE"]),
    enumF("element", "Élément", ["BOUCHE", "SORTIE", "RESEAU", "CAISSON", "AUTRE"]), ...NET],
  { has_existence: true }),
  type("ELECTRICAL", "NETWORK", "Électricité", "ELEC", ["Point", "LineString"], [], [
    enumF("kind", "Type", ["TABLEAU", "DISJONCTEUR_BRANCHEMENT", "COLONNE", "COMPTEUR", "RESEAU", "AUTRE"]),
    ...NET], { has_existence: true }),
  // ---------------------------------------------------------------- enveloppe
  type("EXTERIOR_WALL", "ENVELOPE", "Mur extérieur", "EXT", [], ["WALL"], [], { unique_per_target: true }),
  type("WINDOW", "ENVELOPE", "Fenêtre", "FEN", ["LineString"], ["OPENING", "WINDOW"], [W, SILL, H],
    { has_existence: true }),
  type("EXTERIOR_DOOR", "ENVELOPE", "Porte extérieure", "PE", ["LineString"], ["OPENING", "DOOR"], [W, H],
    { has_existence: true }),
  type("MODIFIABLE_FACADE", "ENVELOPE", "Façade potentiellement modifiable", "FM", ["LineString"], ["WALL"],
    [champ("reason", "Justification", "text")],
    { notes: "« Potentiellement » : reste conditionnelle (urbanisme, copropriété, structure)." }),
  type("OPENING", "ENVELOPE", "Ouverture", "OUV", ["LineString"], ["OPENING"], [W, SILL, H], { has_existence: true }),
  type("BLOCKED_OPENING", "ENVELOPE", "Ouverture condamnée", "OC", ["LineString"], ["OPENING"], [W, SILL, H],
    { notes: "Baie murée ou condamnée : ni fenêtre, ni passage (jamais comptée comme éclairement ou accès)." }),
  // ---------------------------------------------------------------- circulation
  type("ENTRANCE", "CIRCULATION", "Entrée", "ENT", ["Point", "LineString"], [], [],
    { notes: "Accès au niveau (depuis l'escalier, le palier ou l'extérieur) : relie la pièce la plus proche." }),
  type("INTERIOR_DOOR", "CIRCULATION", "Porte intérieure / passage", "PI", ["LineString"], [], [W, H], {
    has_existence: true,
    notes: "Seule une liaison explicite relie deux pièces : un contact entre pièces n'est jamais un passage. "
      + "Tracez la ligne en travers du mur, d'une pièce à l'autre.",
  }),
  type("CORRIDOR", "CIRCULATION", "Couloir", "COUL", ["Polygon"]),
  type("LANDING", "CIRCULATION", "Palier", "PAL", ["Polygon"]),
  type("MANDATORY_CIRCULATION_ZONE", "CIRCULATION", "Zone de circulation imposée", "CIRC", ["Polygon"]),
  type("PRESERVED_ACCESS", "CIRCULATION", "Accès à préserver", "ACC", ["Point", "LineString"]),
  // ---------------------------------------------------------------- géométrie et dimensions
  type("CEILING_HEIGHT", "GEOMETRY", "Hauteur sous plafond", "HSP", ["Polygon"], ["ROOM"], [H],
    { unique_per_target: true }),
  type("LEVEL_DIFFERENCE", "GEOMETRY", "Différence de niveau", "ΔN", ["Polygon", "LineString"], [], [
    champ("delta_m", "Dénivelé", "number", "m", { min: null })]),
  type("SLOPED_CEILING", "GEOMETRY", "Rampant", "RMP", ["Polygon"], [], [
    champ("low_height_m", "Hauteur basse", "number", "m"),
    champ("high_height_m", "Hauteur haute", "number", "m")]),
  type("SURFACE_REFERENCE", "GEOMETRY", "Surface de référence (relevé)", "S", [], ["ROOM"], [
    champ("reference_area_m2", "Surface relevée", "number", "m²"),
    champ("source", "Source", "text")], {
    unique_per_target: true,
    notes: "Valeur saisie depuis le relevé d'origine pour contrôle ; ne remplace jamais la surface calculée.",
  }),
  type("HEIGHT_POINT", "GEOMETRY", "Hauteur ponctuelle", "H", ["Point"], [], [
    H, enumF("reference", "Référence", ["SOUS_PLAFOND", "SOUS_POUTRE", "SOUS_RAMPANT", "AUTRE"])],
  { notes: "Hauteur mesurée depuis le sol fini du niveau (référentiel : docs/releve-technique.md)." }),
  type("HEIGHT_ZONE", "GEOMETRY", "Zone de hauteur variable", "HV", ["Polygon"], [], [
    champ("min_height_m", "Hauteur minimale", "number", "m"), champ("max_height_m", "Hauteur maximale", "number", "m")]),
  type("INACCESSIBLE_ZONE", "GEOMETRY", "Zone inaccessible", "INA", ["Polygon"], [], [
    champ("reason", "Motif", "text")]),
  type("FORBIDDEN_ZONE", "GEOMETRY", "Zone interdite", "INT", ["Polygon"]),
  type("RESERVED_ZONE", "GEOMETRY", "Zone réservée", "RES", ["Polygon"], [], [
    champ("purpose", "Affectation", "text")]),
]);

export const BY_TYPE = Object.freeze(Object.fromEntries(TYPES.map((t) => [t.type, t])));

export class CatalogError extends Error {
  constructor(code, message, field = null) {
    super(message);
    this.name = "CatalogError";
    this.code = code;
    this.field = field;
  }
}

const estNombre = (v) => typeof v === "number" && Number.isFinite(v);

/** Retourne TOUS les champs du type ; absents -> null (inconnu). Refuse champs/valeurs invalides. */
export function validateValues(ct, values) {
  const vals = { ...(values || {}) };
  const known = Object.fromEntries(ct.fields.map((f) => [f.name, f]));
  const extra = Object.keys(vals).filter((k) => !(k in known)).sort();
  if (extra.length) {
    throw new CatalogError("CONSTRAINT_BAD_FIELD", `Champ(s) inconnu(s) pour ${ct.type} : ${pyListRepr(extra)}`, extra[0]);
  }
  const out = {};
  for (const [name, f] of Object.entries(known)) {
    const v = vals[name];
    if (v === null || v === undefined) {
      out[name] = null;
      continue;
    }
    if (f.kind === "number") {
      if (!estNombre(v)) throw new CatalogError("CONSTRAINT_BAD_VALUE", `${f.label} : nombre attendu`, name);
      if ((f.min !== null && v < f.min) || (f.max !== null && v > f.max)) {
        throw new CatalogError("CONSTRAINT_BAD_VALUE", `${f.label} hors bornes`, name);
      }
      out[name] = v;
    } else if (f.kind === "bool") {
      if (typeof v !== "boolean") throw new CatalogError("CONSTRAINT_BAD_VALUE", `${f.label} : booléen attendu`, name);
      out[name] = v;
    } else if (f.kind === "enum") {
      if (!f.options.includes(v)) {
        throw new CatalogError("CONSTRAINT_BAD_VALUE", `${f.label} : valeur parmi ${pyListRepr(f.options)}`, name);
      }
      out[name] = v;
    } else {
      out[name] = String(v).slice(0, 500);
    }
  }
  return out;
}

/** Validité simple d'une géométrie (équivalent de is_valid de Shapely pour points, lignes, polygones simples). */
function geometrieValide(g) {
  const q = parties(g);
  const coords = [...q.pts, ...q.lignes.flat(), ...q.polys.flat(2)];
  if (!coords.length || !coords.every((p) => Array.isArray(p) && p.length >= 2 && p.every(estNombre))) return false;
  if (g.type === "LineString") return longueur(g) > 0;
  if (g.type === "Polygon") {
    for (const r of q.polys[0]) {
      if (r.length < 4) return false;
      const segs = r.slice(0, -1).map((p, i) => [p, r[i + 1]]);
      for (let i = 0; i < segs.length; i += 1) {
        for (let j = i + 1; j < segs.length; j += 1) {
          const voisins = j === i + 1 || (i === 0 && j === segs.length - 1);
          if (!voisins && segmentsSeCoupent(segs[i][0], segs[i][1], segs[j][0], segs[j][1])) return false;
        }
      }
    }
  }
  return true;
}

export function validateGeometry(ct, geometry, hasTarget) {
  if (geometry === null || geometry === undefined) {
    if (!hasTarget) throw new CatalogError("CONSTRAINT_NEEDS_GEOMETRY", `${ct.label} : géométrie ou cible requise`, "geometry");
    return;
  }
  const gtype = geometry.type;
  if (!ct.geometries.includes(gtype)) {
    const admis = ct.geometries.length ? pyListRepr(ct.geometries) : pyStrRepr("cible seule");
    throw new CatalogError("CONSTRAINT_BAD_GEOMETRY",
      `${ct.label} : géométrie ${gtype ?? "None"} non admise (${admis})`, "geometry");
  }
  let ok;
  try {
    ok = geometrieValide(geometry);
  } catch (e) {
    throw new CatalogError("CONSTRAINT_BAD_GEOMETRY", `Géométrie illisible : ${e.message}`, "geometry");
  }
  if (!ok || (gtype === "Polygon" && aire(geometry) <= 0) || (gtype === "LineString" && longueur(geometry) <= 0)) {
    throw new CatalogError("CONSTRAINT_BAD_GEOMETRY", "Géométrie invalide (vide, nulle ou auto-intersectante)", "geometry");
  }
}

/** Référentiel servi à l'interface (même forme que /api/catalog de Profero Plan). */
export function catalogDict() {
  return {
    version: CATALOG_VERSION,
    categories: Object.entries(CATEGORIES).map(([key, label]) => ({ key, label })),
    types: TYPES.map((t) => ({
      type: t.type, category: t.category, label: t.label, symbol: t.symbol,
      geometries: [...t.geometries], targets: [...t.targets], has_existence: t.has_existence,
      unique_per_target: t.unique_per_target, notes: t.notes,
      fields: t.fields.map((f) => ({ name: f.name, label: f.label, kind: f.kind, unit: f.unit, options: [...f.options] })),
    })),
  };
}
