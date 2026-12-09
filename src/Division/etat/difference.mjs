// Différence entre deux états du plan, par identifiant stable — réécriture de diff_states
// (app/domain/plan_state.py de Profero Plan). Module pur.

import { compareChaines } from "../import/python.mjs";
import { CONSTRAINT_FIELDS, OBJECT_FIELDS } from "./operations.mjs";

const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nombreOuBooleen = (v) => (typeof v === "boolean" ? Number(v) : v);

/**
 * Égalité de deux valeurs JSON au sens de Python (`==`) : 1 == 1.0, True == 1, dictionnaires
 * comparés sans tenir compte de l'ordre des clés, listes dans l'ordre.
 */
export function egalPython(a, b) {
  if (a === undefined) a = null;
  if (b === undefined) b = null;
  if ((typeof a === "number" || typeof a === "boolean") && (typeof b === "number" || typeof b === "boolean")) {
    return nombreOuBooleen(a) === nombreOuBooleen(b);
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => egalPython(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && egalPython(a[k], b[k]));
}

const lire = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined ? o[k] : null);
const NON_DETAILLES = new Set(["geometry", "properties"]);

function partie(x, y, champs) {
  const kx = Object.keys(x), ky = Object.keys(y);
  const sx = new Set(kx), sy = new Set(ky);
  const added = ky.filter((k) => !sx.has(k)).sort(compareChaines);
  const removed = kx.filter((k) => !sy.has(k)).sort(compareChaines);
  const changed = [];
  for (const k of kx.filter((k) => sy.has(k)).sort(compareChaines)) {
    const f = champs.filter((n) => !egalPython(lire(x[k], n), lire(y[k], n)));
    if (f.length) {
      const vue = (o) => Object.fromEntries(f.filter((n) => !NON_DETAILLES.has(n)).map((n) => [n, lire(o, n)]));
      changed.push({ stable_id: k, fields: f, before: vue(x[k]), after: vue(y[k]) });
    }
  }
  return { added, removed, changed };
}

/**
 * Différences de a vers b (diff_states) : { objects: { added, removed, changed }, constraints: … } ;
 * `changed` = [{ stable_id, fields, before, after }] (géométrie et propriétés citées dans
 * `fields` mais pas détaillées dans before / after, comme l'original).
 */
export function differenceEtats(a, b) {
  return {
    objects: partie(a.objects, b.objects, OBJECT_FIELDS),
    constraints: partie(a.constraints, b.constraints, CONSTRAINT_FIELDS),
  };
}

/** Deux états ont-ils exactement le même contenu (mêmes éléments, mêmes valeurs) ? */
export function etatsIdentiques(a, b) {
  return estObjet(a) && estObjet(b) && egalPython(a.objects, b.objects) && egalPython(a.constraints, b.constraints);
}

/** Nombre total de changements d'une différence (0 = aucun). */
export function nombreChangements(d) {
  return ["objects", "constraints"].reduce((n, p) => n + d[p].added.length + d[p].removed.length + d[p].changed.length, 0);
}
