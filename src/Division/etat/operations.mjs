// État du plan d'un niveau (objets + contraintes) et opérations d'édition PURES — réécriture de
// app/domain/plan_state.py de Profero Plan (apply_operations, EditError).
//
// Un état est { objects: { id: objet }, constraints: { id: contrainte } } (format de
// division_versions_plan.etat). `appliquerOperations` ne modifie jamais l'état reçu : il renvoie un
// NOUVEL état. Les opérations s'appliquent dans l'ordre, de façon atomique : une opération refusée
// = rien n'est appliqué. Mêmes codes d'erreur et mêmes messages que l'original.
// Module pur : aucune base, aucune horloge, aucun hasard (les identifiants des contraintes créées
// viennent de `nouvelId`, passé en paramètre).

import { BY_TYPE, CatalogError, validateGeometry, validateValues } from "../regles/catalogue.mjs";
import { pyListRepr, pyStr } from "../regles/pyCompat.mjs";
import { contraintesDe, statutMur } from "../import/etatPlan.mjs";
import { RESOLUTIONS, calculerCorrection, estPieceFermee } from "./correctionContours.mjs";

export { contraintesDe, statutMur };

export const OBJECT_FIELDS = Object.freeze(["kind", "layer", "geometry", "area_m2", "label_point", "element_type",
  "classification", "classification_source", "properties", "locked", "comment"]);
export const CONSTRAINT_FIELDS = Object.freeze(["category", "type", "geometry", "target_stable_id", "values",
  "existence", "confirmation", "origin", "locked", "comment"]);

export const OPERATIONS = Object.freeze(["classify", "confirm_elements", "set_wall_structure", "add_constraint",
  "update_constraint", "delete_constraint", "set_locked", "set_comment", "resolve_room_overlap"]);

export class EditError extends Error {
  constructor(code, message, field = null, refs = null) {
    super(message);
    this.name = "EditError";
    this.code = code;
    this.field = field;
    this.refs = refs || [];
  }
  get erreur() {
    const e = { code: this.code, message: this.message, field: this.field, refs: [...this.refs] };
    if (this.morceaux_m2) e.morceaux_m2 = [...this.morceaux_m2]; // correction en morceaux seulement
    return e;
  }
}

const aucun = (v) => v === null || v === undefined;
const possede = (o, k) => o !== null && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);
/** Valeur de vérité Python (None, False, 0, "", [], {} sont faux). */
export function pyVrai(v) {
  if (aucun(v) || v === false || v === 0 || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v).length > 0;
  return true;
}
/** dict.get() de Python : clé absente = None. */
const lire = (o, k) => (possede(o, k) && o[k] !== undefined ? o[k] : null);
/** Copie profonde (aller-retour JSON, comme le jsonb de la base). */
export const copieEtat = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** État vide. */
export const etatVide = () => ({ objects: {}, constraints: {} });

/** Élément (objet ou contrainte) d'un état → ["object" | "constraint", élément] (PlanState.item). */
export function element(etat, sid) {
  if (possede(etat.objects, sid)) return ["object", etat.objects[sid]];
  if (possede(etat.constraints, sid)) return ["constraint", etat.constraints[sid]];
  throw new EditError("NOT_FOUND", `Élément ${pyStr(sid)} introuvable dans cette version.`, null, [sid]);
}

function gardeVerrou(etat, sid) {
  const [, it] = element(etat, sid);
  if (it.locked) throw new EditError("LOCKED", `Élément ${pyStr(sid)} verrouillé : déverrouillez-le avant de le modifier.`, null, [sid]);
}

function gardeCible(etat, ct, cible) {
  if (aucun(cible)) {
    if (!ct.geometries.length) throw new EditError("CONSTRAINT_NEEDS_TARGET", `${ct.label} : un objet cible est requis.`, "target_stable_id");
    return;
  }
  if (!possede(etat.objects, cible)) throw new EditError("NOT_FOUND", `Objet cible ${pyStr(cible)} introuvable.`, "target_stable_id", [cible]);
  const et = etat.objects[cible].element_type;
  if (ct.targets.length && !ct.targets.includes(et)) {
    throw new EditError("CONSTRAINT_BAD_TARGET",
      `${ct.label} : cible de type ${pyVrai(et) ? pyStr(et) : "non classé"} non admise (${pyListRepr(ct.targets)}).`,
      "target_stable_id", [cible]);
  }
  gardeVerrou(etat, cible); // contraindre un objet verrouillé = le modifier
}

function objetOuErreur(etat, sid) {
  if (possede(etat.objects, sid) && pyVrai(etat.objects[sid])) return etat.objects[sid];
  throw new EditError("NOT_FOUND", `Objet ${pyStr(sid)} introuvable (ou ce n'est pas un objet du plan).`, null, [sid]);
}

const typeContrainte = (t) => (typeof t === "string" && possede(BY_TYPE, t) ? BY_TYPE[t] : null);

/** Champs lus avec op[…] par l'original (absents : l'original plantait, ici erreur BAD_OPERATION). */
const CHAMPS_REQUIS = {
  classify: ["stable_id"], confirm_elements: ["stable_ids"], set_wall_structure: ["wall_stable_id"],
  add_constraint: ["type"], update_constraint: ["stable_id"], delete_constraint: ["stable_id"],
  set_locked: ["stable_id", "locked"], set_comment: ["stable_id"], resolve_room_overlap: ["room_a", "room_b", "resolution"],
};

/**
 * Identifiant d'une pièce créée par une correction : « obj-NNNN » suivant le plus grand de l'état
 * (après tous les objets de l'import : les numéros « Pièce à définir N » existants ne bougent pas).
 */
export function idObjetSuivant(etat) {
  let n = 0;
  for (const k of Object.keys(etat.objects)) {
    const m = /^obj-(\d+)$/.exec(k);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `obj-${String(n + 1).padStart(4, "0")}`;
}

const MSG_CORRECTION = {
  NO_OVERLAP: "les deux pièces ne se recouvrent pas : rien à corriger",
  BAD_RESOLUTION: `correction inconnue (${RESOLUTIONS.join(", ")})`,
  CORRECTION_EMPTY: "le contour obtenu serait vide",
  CORRECTION_SPLIT: "le contour obtenu serait en plusieurs morceaux séparés",
  CORRECTION_HOLE: "le contour obtenu aurait un trou (une pièce du plan est d'un seul tenant, sans trou)",
  CORRECTION_INVALID: "le contour obtenu serait invalide",
  CORRECTION_STILL_OVERLAPS: "les pièces se recouvriraient encore",
};

/**
 * resolve_room_overlap (projet plan-decoupe-premiers-retours, tâche 4) : corrige deux pièces qui se
 * recouvrent en remplaçant leur contour par un contour CALCULÉ (correctionContours.mjs) et, pour
 * « pièce à part », en ajoutant la zone commune comme nouvelle pièce. Surface et point d'étiquette
 * du moteur. Le contour d'origine reste dans les versions précédentes (annulable) ; la surface
 * d'origine est gardée dans properties.correction_contour (rapprochement avec le PDF iMapper).
 */
function corrigerRecouvrement(st, op) {
  const a = op.room_a, b = op.room_b;
  if (a === b) throw new EditError("BAD_OPERATION", "Deux pièces différentes sont attendues.", "room_b", [a]);
  for (const sid of [a, b]) {
    gardeVerrou(st, sid);
    if (!estPieceFermee(objetOuErreur(st, sid))) throw new EditError("NOT_A_ROOM", `Objet ${pyStr(sid)} : ce n'est pas une pièce fermée du plan.`, null, [sid]);
  }
  const oa = st.objects[a], ob = st.objects[b];
  const r = calculerCorrection(oa, ob, op.resolution);
  if (!r.ok) {
    const cible = r.cle === "a" ? a : r.cle === "b" ? b : null;
    const err = new EditError(r.code, `Correction refusée : ${MSG_CORRECTION[r.code] || r.code}${cible ? ` (${pyStr(cible)})` : ""}.`,
      r.code === "BAD_RESOLUTION" ? "resolution" : null, cible ? [cible] : [a, b]);
    // Surfaces des morceaux significatifs, pour le message à l'écran (correctif du 17/12/2026).
    if (r.code === "CORRECTION_SPLIT") err.morceaux_m2 = r.detail.morceaux;
    throw err;
  }
  // Éclats de tracé retirés à côté du morceau principal : gardés dans la trace (aperçu, fiche).
  const eclats = (c) => (c.eclats?.nombre ? { eclats_retires: { nombre: c.eclats.nombre, surface_m2: c.eclats.surface_m2 } } : {});
  const origine = (o) => ({ surface_origine_m2: o.properties?.correction_contour?.surface_origine_m2 ?? o.area_m2 });
  const remplacer = (o, c) => {
    const trace = origine(o);
    Object.assign(o, { geometry: c.geometry, area_m2: c.area_m2, label_point: c.label_point });
    o.properties = { ...(o.properties || {}), correction_contour: { ...trace, correction: op.resolution, ...eclats(c) } };
  };
  if (r.contours.a) remplacer(oa, r.contours.a);
  if (r.contours.b) remplacer(ob, r.contours.b);
  if (r.retireB) {
    Object.assign(ob, { element_type: null, classification: "IDENTIFIED", classification_source: "USER_CONFIRMATION" });
    ob.properties = { ...(ob.properties || {}), correction_contour: { ...origine(ob), correction: op.resolution, reunie_dans: a } };
  }
  if (r.contours.nouvelle) {
    const c = r.contours.nouvelle;
    st.objects[idObjetSuivant(st)] = {
      kind: "POLYGON", layer: null, geometry: c.geometry, area_m2: c.area_m2, label_point: c.label_point,
      element_type: "ROOM", classification: "IDENTIFIED", classification_source: "USER_CONFIRMATION",
      properties: { correction_contour: { creee: true, correction: op.resolution, depuis: [a, b], ...eclats(c) } }, locked: false, comment: null,
    };
  }
}

function nouvelleContrainte(etat, ct, niveauId, geometrie, cible, valeurs, existence, confirmation, commentaire, nouvelId) {
  const sid = nouvelId(etat);
  etat.constraints[sid] = {
    category: ct.category, type: ct.type, geometry: copieEtat(geometrie) ?? null, target_stable_id: cible ?? null,
    values: valeurs, existence, confirmation, origin: "USER", locked: false, comment: commentaire ?? null, level_id: niveauId,
  };
  return sid;
}

function appliquerUne(st, op, niveauId, nouvelId) {
  const kind = op.op;
  for (const k of CHAMPS_REQUIS[kind] || []) {
    if (!possede(op, k) || op[k] === undefined) throw new EditError("BAD_OPERATION", `Champ « ${k} » manquant.`, k);
  }
  if (kind === "classify") {
    const sid = op.stable_id;
    gardeVerrou(st, sid);
    const o = objetOuErreur(st, sid);
    o.element_type = lire(op, "element_type");
    o.classification = "IDENTIFIED";
    o.classification_source = "USER_CONFIRMATION";
    if (o.element_type === "WALL") {
      for (const [k, v] of [["thickness_m", null], ["thickness_source", "UNKNOWN"], ["structural_status", "UNKNOWN"], ["height_m", null]]) {
        if (!possede(o.properties, k)) o.properties[k] = v;
      }
    }
    return [];
  }
  if (kind === "confirm_elements") {
    for (const sid of op.stable_ids) {
      gardeVerrou(st, sid);
      const o = objetOuErreur(st, sid);
      if (aucun(o.element_type)) {
        throw new EditError("NOTHING_TO_CONFIRM", `Objet ${pyStr(sid)} sans type proposé : utilisez « classify ».`, null, [sid]);
      }
      o.classification = "IDENTIFIED";
      o.classification_source = "USER_CONFIRMATION";
    }
    return [];
  }
  if (kind === "set_wall_structure") {
    const mur = op.wall_stable_id;
    const ct = BY_TYPE.WALL_STRUCTURE;
    gardeCible(st, ct, mur);
    const existantes = contraintesDe(st, mur, "WALL_STRUCTURE");
    let valeurs = existantes.length ? { ...existantes[0][1].values } : {};
    for (const k of ["status", "modifiable", "height_m"]) if (possede(op, k)) valeurs[k] = op[k] ?? null;
    valeurs = validateValues(ct, valeurs);
    const statut = pyVrai(valeurs.status) ? valeurs.status : "UNKNOWN";
    const conf = statut === "UNKNOWN" ? "UNKNOWN" : "CONFIRMED";
    if (existantes.length) {
      const [sid, c] = existantes[0];
      if (pyVrai(c.locked)) throw new EditError("LOCKED", `Contrainte ${sid} verrouillée.`, null, [sid]);
      Object.assign(c, { values: valeurs, confirmation: conf, origin: "USER" });
      return [];
    }
    return [nouvelleContrainte(st, ct, niveauId, null, mur, valeurs, "UNKNOWN", conf, lire(op, "comment"), nouvelId)];
  }
  if (kind === "add_constraint") {
    const ct = typeContrainte(op.type);
    if (!ct) throw new EditError("CONSTRAINT_BAD_TYPE", `Type inconnu : ${pyStr(op.type)}`, "type");
    const cible = lire(op, "target_stable_id");
    gardeCible(st, ct, cible);
    validateGeometry(ct, lire(op, "geometry"), cible !== null);
    if (ct.unique_per_target && pyVrai(cible)) {
      const doublons = contraintesDe(st, cible, ct.type);
      if (doublons.length) throw new EditError("CONSTRAINT_DUPLICATE", `${ct.label} existe déjà pour cet objet : modifiez-la.`, null, [doublons[0][0]]);
    }
    const existence = pyVrai(lire(op, "existence")) ? op.existence : ct.has_existence ? "UNKNOWN" : "EXISTING";
    const valeurs = validateValues(ct, lire(op, "values"));
    return [nouvelleContrainte(st, ct, niveauId, lire(op, "geometry"), cible, valeurs, existence,
      pyVrai(lire(op, "confirmation")) ? op.confirmation : "CONFIRMED", lire(op, "comment"), nouvelId)];
  }
  if (kind === "update_constraint") {
    const sid = op.stable_id;
    if (!possede(st.constraints, sid)) throw new EditError("NOT_FOUND", `Contrainte ${pyStr(sid)} introuvable.`, null, [sid]);
    const c = st.constraints[sid];
    gardeVerrou(st, sid);
    const ct = BY_TYPE[c.type];
    if (possede(op, "values")) c.values = validateValues(ct, { ...c.values, ...(op.values || {}) });
    if (possede(op, "geometry")) {
      validateGeometry(ct, op.geometry ?? null, !aucun(c.target_stable_id));
      c.geometry = copieEtat(op.geometry) ?? null;
    }
    for (const k of ["existence", "confirmation"]) if (pyVrai(lire(op, k))) c[k] = op[k];
    return [];
  }
  if (kind === "delete_constraint") {
    const sid = op.stable_id;
    if (!possede(st.constraints, sid)) throw new EditError("NOT_FOUND", `Contrainte ${pyStr(sid)} introuvable.`, null, [sid]);
    gardeVerrou(st, sid);
    delete st.constraints[sid];
    return [];
  }
  if (kind === "set_locked") {
    const [, it] = element(st, op.stable_id);
    it.locked = pyVrai(op.locked);
    return [];
  }
  if (kind === "resolve_room_overlap") {
    corrigerRecouvrement(st, op);
    return [];
  }
  if (kind === "set_comment") {
    gardeVerrou(st, op.stable_id);
    const [, it] = element(st, op.stable_id);
    it.comment = pyVrai(lire(op, "comment")) ? Array.from(pyStr(op.comment)).slice(0, 2000).join("") : null;
    return [];
  }
  throw new EditError("BAD_OPERATION", `Opération inconnue : ${pyStr(kind ?? null)}`, "op");
}

/**
 * Identifiant par défaut des contraintes créées : « ctr-0001 », « ctr-0002 »… (le plus grand
 * « ctr-NNNN » de l'état + 1). L'application passe des UUID (`crypto.randomUUID`) pour qu'un
 * identifiant ne soit jamais réutilisé d'une branche d'annulation à l'autre.
 */
export function idSuivant(etat) {
  let n = 0;
  for (const k of Object.keys(etat.constraints)) {
    const m = /^ctr-(\d+)$/.exec(k);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `ctr-${String(n + 1).padStart(4, "0")}`;
}

/**
 * Applique les opérations dans l'ordre, de façon atomique (apply_operations).
 * → { ok: true, etat (nouvel état), creees (identifiants des contraintes créées) }
 *   | { ok: false, erreur: { code, message, field, refs } } (rien n'est appliqué).
 * `options.nouvelId(etat)` : identifiant d'une nouvelle contrainte (par défaut `idSuivant`).
 */
export function appliquerOperations(etat, ops, niveauId, { nouvelId = idSuivant } = {}) {
  const st = copieEtat(etat);
  const creees = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    try {
      creees.push(...appliquerUne(st, op, niveauId, nouvelId));
    } catch (e) {
      if (e instanceof CatalogError) {
        return { ok: false, erreur: { code: e.code, message: `Opération ${i + 1} : ${e.message}`, field: e.field ?? null, refs: [] } };
      }
      if (e instanceof EditError) {
        const nom = op && typeof op === "object" ? pyStr(op.op ?? null) : "None";
        return { ok: false, erreur: { ...e.erreur, message: `Opération ${i + 1} (${nom}) : ${e.message}` } };
      }
      throw e;
    }
  }
  return { ok: true, etat: st, creees };
}
