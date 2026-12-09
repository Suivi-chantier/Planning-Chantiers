// Configuration des trois gammes de travaux (Économique / Équilibrée / Ambitieuse) — réécriture de
// app/domain/tiers.py de Profero Plan.
//
// Ce sont des PRÉFÉRENCES de recherche, pas des garanties de coût. Aucune option ne permet de lever une
// règle BLOQUANTE : une gamme peut seulement interdire davantage (rendre bloquante une action
// conditionnelle) ou plafonner des quantités. Module pur.
//
// La validation reproduit les refus du modèle pydantic d'origine (mêmes messages, préfixe
// « Value error, » compris) : { type: "ValidationError", messages: [...] }.

import { pyStr } from "./pyCompat.mjs";

export const TIER_SCHEMA_VERSION = "1.0.0";
export const TIER_KEYS = ["ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE"];
const NET_ORDER = { MINIMAL: 0, LIMITED: 1, SIGNIFICANT: 2 };

/** Champs de TierParams, dans l'ordre du modèle d'origine : [nom, nature, borne inférieure]. */
const CHAMPS_GAMME = [
  ["label", "str"],
  ["allow_structural_openings", "bool"],
  ["max_structural_openings", "int", 0],
  ["allow_new_facade_openings", "bool"],
  ["max_new_facade_openings", "int", 0],
  ["allow_wet_room_relocation", "bool"],
  ["max_wet_room_relocations", "int", 0],
  ["allow_new_drains", "bool"],
  ["max_drain_distance_m", "float", 0],
  ["network_change_level", "net"],
  ["allow_partition_changes", "bool"],
  ["max_partition_demolition_m", "float", 0],
  ["circulation_optimization", "bool"],
  ["penalty_structural_opening", "float", 0],
  ["penalty_facade_opening", "float", 0],
  ["penalty_wet_room_relocation", "float", 0],
  ["penalty_partition_m", "float", 0],
];
const CHAMPS_POIDS = [["quality", 30], ["work_simplicity", 25], ["area_efficiency", 20],
  ["technical_feasibility", 15], ["flexibility", 10]];

export class TierValidationError extends Error {
  constructor(messages) {
    super(messages.join(" ; "));
    this.name = "ValidationError";
    this.messages = messages;
  }
}

function gamme(label, v) {
  return {
    label, allow_structural_openings: v[0], max_structural_openings: v[1], allow_new_facade_openings: v[2],
    max_new_facade_openings: v[3], allow_wet_room_relocation: v[4], max_wet_room_relocations: v[5],
    allow_new_drains: v[6], max_drain_distance_m: v[7], network_change_level: v[8], allow_partition_changes: v[9],
    max_partition_demolition_m: v[10], circulation_optimization: v[11], penalty_structural_opening: v[12],
    penalty_facade_opening: v[13], penalty_wet_room_relocation: v[14], penalty_partition_m: v[15],
  };
}

/** Configuration par défaut (pondération V1 du cahier des charges, NON CONFIRMÉE, §7.4). */
export function defaultConfig() {
  return {
    schema_version: TIER_SCHEMA_VERSION,
    ECONOMIQUE: gamme("Économique", [false, 0, false, 0, false, 0, false, 1.5, "MINIMAL", true, 6.0, false, 100, 100, 60, 4]),
    EQUILIBREE: gamme("Équilibrée", [false, 0, false, 0, true, 2, true, 4.0, "LIMITED", true, 20.0, true, 60, 50, 25, 2]),
    AMBITIEUSE: gamme("Ambitieuse", [true, 3, true, 4, true, 6, true, 8.0, "SIGNIFICANT", true, 60.0, true, 25, 20, 10, 1]),
    score_weights: { quality: 30, work_simplicity: 25, area_efficiency: 20, technical_feasibility: 15, flexibility: 10,
      confirmed: false },
  };
}

const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const estNombre = (v) => typeof v === "number" && Number.isFinite(v);

function verifierChamp(nature, v, borne, messages) {
  if (nature === "str") {
    if (typeof v !== "string") messages.push("Input should be a valid string");
    return v;
  }
  if (nature === "bool") {
    if (typeof v !== "boolean") {
      messages.push("Input should be a valid boolean");
      return undefined;
    }
    return v;
  }
  if (nature === "net") {
    if (!(v in NET_ORDER)) messages.push("Input should be 'MINIMAL', 'LIMITED' or 'SIGNIFICANT'");
    return v;
  }
  if (!estNombre(v) || typeof v === "boolean") {
    messages.push(nature === "int" ? "Input should be a valid integer" : "Input should be a valid number");
    return undefined;
  }
  if (nature === "int" && !Number.isInteger(v)) {
    messages.push("Input should be a valid integer, got a number with a fractional part");
    return undefined;
  }
  if (borne !== undefined && v < borne) {
    messages.push(`Input should be greater than or equal to ${borne}`);
    return undefined;
  }
  return v;
}

function validerGamme(d, messages) {
  if (!estObjet(d)) {
    messages.push("Input should be a valid dictionary or instance of TierParams");
    return null;
  }
  const n0 = messages.length;
  const out = {};
  for (const [nom, nature, borne] of CHAMPS_GAMME) {
    if (!(nom in d)) {
      messages.push("Field required");
      continue;
    }
    out[nom] = verifierChamp(nature, d[nom], borne, messages);
  }
  for (const k of Object.keys(d)) if (!CHAMPS_GAMME.some(([n]) => n === k)) messages.push("Extra inputs are not permitted");
  if (messages.length > n0) return null;
  // validateur « after » du modèle : plafond > 0 seulement si l'option est permise
  for (const [flag, cap] of [["allow_structural_openings", "max_structural_openings"],
    ["allow_new_facade_openings", "max_new_facade_openings"], ["allow_wet_room_relocation", "max_wet_room_relocations"]]) {
    if (!out[flag] && out[cap] > 0) {
      messages.push(`Value error, ${cap} doit valoir 0 si ${flag} est faux`);
      return null;
    }
  }
  if (!out.allow_partition_changes && out.max_partition_demolition_m > 0) {
    messages.push("Value error, max_partition_demolition_m doit valoir 0 si allow_partition_changes est faux");
    return null;
  }
  return out;
}

function validerPoids(d, messages) {
  if (d === undefined) return defaultConfig().score_weights;
  if (!estObjet(d)) {
    messages.push("Input should be a valid dictionary or instance of ScoreWeights");
    return null;
  }
  const out = {};
  for (const [nom, def] of CHAMPS_POIDS) out[nom] = nom in d ? verifierChamp("float", d[nom], 0, messages) : def;
  out.confirmed = "confirmed" in d ? verifierChamp("bool", d.confirmed, undefined, messages) : false;
  for (const k of Object.keys(d)) {
    if (!CHAMPS_POIDS.some(([n]) => n === k) && k !== "confirmed") messages.push("Extra inputs are not permitted");
  }
  return out;
}

/**
 * Valide une configuration de gammes (TierConfig). Renvoie la configuration normalisée ou lève
 * TierValidationError (messages identiques à ceux de Profero Plan).
 */
export function validateTierConfig(d) {
  const messages = [];
  if (!estObjet(d)) throw new TierValidationError(["Input should be a valid dictionary or instance of TierConfig"]);
  const out = { schema_version: TIER_SCHEMA_VERSION };
  if ("schema_version" in d) out.schema_version = verifierChamp("str", d.schema_version, undefined, messages);
  for (const k of TIER_KEYS) {
    if (!(k in d)) messages.push("Field required");
    else out[k] = validerGamme(d[k], messages);
  }
  out.score_weights = validerPoids(d.score_weights, messages);
  for (const k of Object.keys(d)) {
    if (!["schema_version", "score_weights", ...TIER_KEYS].includes(k)) messages.push("Extra inputs are not permitted");
  }
  if (messages.length) throw new TierValidationError(messages);
  // validateur « after » : Économique ≤ Équilibrée ≤ Ambitieuse en permissivité, champ par champ
  const [e, b, a] = TIER_KEYS.map((k) => out[k]);
  for (const [nom, nature] of CHAMPS_GAMME) {
    if (nom === "label" || nom.startsWith("penalty_")) continue;
    let [ve, vb, va] = [e[nom], b[nom], a[nom]];
    if (nature === "net") [ve, vb, va] = [NET_ORDER[ve], NET_ORDER[vb], NET_ORDER[va]];
    if (!(ve <= vb && vb <= va)) {
      const f = (v) => pyStr(v, nature !== "float");
      throw new TierValidationError([`Value error, Gammes incohérentes sur « ${nom} » : Économique ≤ Équilibrée ≤ `
        + `Ambitieuse attendu (${f(ve)} / ${f(vb)} / ${f(va)})`]);
    }
  }
  return out;
}

/** Paramètres d'une gamme de la configuration (ex. gammeDe(cfg, "EQUILIBREE")). */
export function gammeDe(config, cle) {
  if (!TIER_KEYS.includes(cle)) throw new Error(`Gamme inconnue : ${cle}`);
  return config[cle];
}
