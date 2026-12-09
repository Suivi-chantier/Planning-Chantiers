// Paramètres et constantes du générateur de découpes 3A (regroupement de pièces) — réécriture de
// app/generator/model.py de Profero Plan (v3a.1.0). Module pur.
//
// Surfaces : SURFACES AU SOL calculées par le moteur, jamais des surfaces habitables.

export const GENERATOR_VERSION = "3a.1.0";
export const TYPOLOGY_ORDER = ["T1", "T2", "T3", "T4+"];
export const TIERS = ["ECONOMIQUE", "EQUILIBREE", "AMBITIEUSE"];

/** Poids par défaut du score (modèle ScoreWeightsIn). */
export const POIDS_PAR_DEFAUT = Object.freeze({
  quality: 30, work_simplicity: 25, area_efficiency: 20, technical_feasibility: 15, flexibility: 10,
});
const CRITERES = Object.keys(POIDS_PAR_DEFAUT);

/** Seuils de CONFORT du projet (préférences internes, PAS des minima légaux). */
export const CONFORT_PAR_DEFAUT = Object.freeze({ T1: 18, T2: 30, T3: 45, T4_PLUS: 60, principal_room_m2: 9 });

export class ParametresInvalides extends Error {
  constructor(messages) {
    super(messages.join(" ; "));
    this.name = "ParametresInvalides";
    this.messages = messages;
  }
}

function nombre(v, nom, err, { min = null, minStrict = null, max = null, entier = false } = {}) {
  if (typeof v !== "number" || !Number.isFinite(v) || (entier && !Number.isInteger(v))) {
    err.push(`${nom} : ${entier ? "entier" : "nombre"} attendu`);
    return v;
  }
  if (min !== null && v < min) err.push(`${nom} : doit être ≥ ${min}`);
  if (minStrict !== null && v <= minStrict) err.push(`${nom} : doit être > ${minStrict}`);
  if (max !== null && v > max) err.push(`${nom} : doit être ≤ ${max}`);
  return v;
}

/**
 * Poids du score validés (ScoreWeightsIn) : 5 critères ≥ 0, somme positive. Accepte aussi directement
 * les poids de la configuration des gammes (score_weights, dont l'indicateur « confirmed » est ignoré).
 */
export function normaliserPoids(p = {}) {
  const err = [];
  const inconnus = Object.keys(p).filter((k) => !CRITERES.includes(k) && k !== "confirmed");
  if (inconnus.length) err.push(`poids inconnus : ${inconnus.join(", ")}`);
  const out = {};
  for (const k of CRITERES) out[k] = nombre(p[k] ?? POIDS_PAR_DEFAUT[k], k, err, { min: 0 });
  if (!err.length && CRITERES.reduce((s, k) => s + out[k], 0) <= 0) err.push("La somme des poids doit être positive");
  if (err.length) throw new ParametresInvalides(err);
  return out;
}

/**
 * Paramètres de génération validés, valeurs par défaut comprises (GenerationParams). Le seuil T4+
 * s'écrit « T4+ » ou « T4_PLUS » ; la sortie suit l'écriture de Profero Plan (T4_PLUS).
 */
export function normaliserParametres(p = {}) {
  const err = [];
  const connus = ["n_units", "n_min", "n_max", "typologies", "comfort", "tier", "preserve", "allow_auto_circulation",
    "max_scenarios", "seed", "time_limit_s", "weights", "max_rooms_per_unit"];
  const inconnus = Object.keys(p).filter((k) => !connus.includes(k));
  if (inconnus.length) err.push(`paramètres inconnus : ${inconnus.join(", ")}`);
  const c = p.comfort ?? {};
  const comfort = {
    T1: nombre(c.T1 ?? CONFORT_PAR_DEFAUT.T1, "comfort.T1", err, { min: 0 }),
    T2: nombre(c.T2 ?? CONFORT_PAR_DEFAUT.T2, "comfort.T2", err, { min: 0 }),
    T3: nombre(c.T3 ?? CONFORT_PAR_DEFAUT.T3, "comfort.T3", err, { min: 0 }),
    T4_PLUS: nombre(c["T4+"] ?? c.T4_PLUS ?? CONFORT_PAR_DEFAUT.T4_PLUS, "comfort.T4+", err, { min: 0 }),
    principal_room_m2: nombre(c.principal_room_m2 ?? CONFORT_PAR_DEFAUT.principal_room_m2, "comfort.principal_room_m2", err, { min: 0 }),
  };
  const out = {
    allow_auto_circulation: p.allow_auto_circulation ?? true,
    comfort,
    max_rooms_per_unit: nombre(p.max_rooms_per_unit ?? 8, "max_rooms_per_unit", err, { min: 1, max: 12, entier: true }),
    max_scenarios: nombre(p.max_scenarios ?? 5, "max_scenarios", err, { min: 1, max: 5, entier: true }),
    n_max: nombre(p.n_max ?? 8, "n_max", err, { min: 1, max: 30, entier: true }),
    n_min: nombre(p.n_min ?? 2, "n_min", err, { min: 1, max: 30, entier: true }),
    n_units: p.n_units == null ? null : nombre(p.n_units, "n_units", err, { min: 1, max: 30, entier: true }),
    preserve: [...(p.preserve ?? [])],
    seed: nombre(p.seed ?? 0, "seed", err, { entier: true }),
    tier: p.tier ?? "EQUILIBREE",
    time_limit_s: nombre(p.time_limit_s ?? 10, "time_limit_s", err, { minStrict: 0, max: 60 }),
    typologies: [...(p.typologies ?? TYPOLOGY_ORDER)],
    weights: p.weights == null ? null : normaliserPoids(p.weights),
  };
  if (!TIERS.includes(out.tier)) err.push(`tier : ${out.tier} inconnu`);
  if (typeof out.allow_auto_circulation !== "boolean") err.push("allow_auto_circulation : booléen attendu");
  if (out.typologies.some((t) => !TYPOLOGY_ORDER.includes(t))) err.push("typologies : T1, T2, T3 ou T4+");
  if (!err.length && out.n_min > out.n_max) err.push("n_min doit être ≤ n_max");
  if (!err.length && !out.typologies.length) err.push("Au moins une typologie");
  if (err.length) throw new ParametresInvalides(err);
  return out;
}

/** Seuil de confort d'une typologie. */
export function confortDe(comfort, t) {
  return { T1: comfort.T1, T2: comfort.T2, T3: comfort.T3, "T4+": comfort.T4_PLUS }[t];
}

/** Constat de faisabilité (FeasibilityIssue). */
export function constat(code, severity, message, refs = null, rule_id = null, required_validation = null) {
  return { code, severity, message, refs: refs ?? [], rule_id: rule_id ?? null, required_validation: required_validation ?? null };
}
