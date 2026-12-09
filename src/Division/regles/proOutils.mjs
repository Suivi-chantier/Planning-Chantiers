// Outils communs des règles PRO (statut, note, couverture, appariement, file de priorité) — extraits de
// app/prorules/evaluate.py de Profero Plan. Module pur.

import { tourner } from "./geomConstructions.mjs";
import { pyRound, pySum } from "./pyCompat.mjs";

export const PASS = "PASS";
export const NOT_SATISFIED = "NOT_SATISFIED";
export const NOT_EVALUABLE = "NOT_EVALUABLE";
export const DISABLED = "DISABLED";
export const ORDER = { PREFAISABLE_A_CONFIRMER: 0, CONDITIONNEL: 1, INVALIDE: 2 };
export const CONNECT_M = 0.35;

// ------------------------------------------------------------------ outils

export function usesOf(st) {
  const out = {};
  for (const [k, v] of Object.entries(st.uses || {})) if (v) out[k] = String(v).toUpperCase();
  return out;
}

export function spacesOf(st) {
  return Object.fromEntries(Object.entries(st.spaces).map(([k, s]) => [k, s.polygon]));
}

export const uniquesTries = (l) => [...new Set(l)].sort();
export const uniquesOrdre = (l) => l.filter((x, i) => l.indexOf(x) === i);

export function surveyFlag(env, key) {
  const e = ((env.survey || {}).level || {})[key] || {};
  return e.status === "KNOWN" && e.value === true;
}

export function frame(env, levelId) {
  const al = ((env.survey || {}).alignments || {})[levelId ?? ""];
  if (!al) return null;
  if (al.reference_level_id === null || al.reference_level_id === undefined) return [levelId, 0.0, 0.0, 0.0];
  if (!al.confirmed) return null;
  return [al.reference_level_id, al.dx_m, al.dy_m, al.rotation_deg];
}

export function toFrame(geoms, fr) {
  const [, dx, dy, rot] = fr;
  return geoms.map((g) => {
    const r = tourner(g, rot);
    const t = (x, prof) => (prof === 0 ? [x[0] + dx, x[1] + dy] : x.map((y) => t(y, prof - 1)));
    return { type: r.type, coordinates: t(r.coordinates, r.type === "Polygon" ? 2 : 3) };
  });
}

export function res(rule, status, score, coverage, evaluated = null, missing = null, explanations = null, reserves = null, extra = {}) {
  return {
    rule_id: rule.id, title: rule.title, category: rule.category, priority: rule.priority, status,
    score: score === null ? null : pyRound(score, 2), coverage: pyRound(coverage, 4),
    complete: coverage >= 1 - 1e-9 && status !== NOT_EVALUABLE, params: rule.values,
    evaluated: evaluated || [], missing_data: uniquesTries(missing || []),
    explanations: explanations || [], reserves: reserves || [], ...extra,
  };
}

export function finish(rule, items, missing, expl, reserves = null, coverage = null, weights = null, extra = {}) {
  const known = items.filter((i) => i.score !== null);
  const cov = coverage !== null ? coverage : (items.length ? known.length / items.length : 0.0);
  if (!known.length) return res(rule, NOT_EVALUABLE, null, coverage === null ? 0.0 : cov, items, missing, expl, reserves, extra);
  const w = weights || {};
  const poids = (i) => (i.id in w ? w[i.id] : 1.0);
  const tw = pySum(known.map(poids));
  const score = pySum(known.map((i) => poids(i) * i.score)) / tw;
  let status;
  let ex = expl;
  if (score < rule.values.pass_score) status = NOT_SATISFIED;
  else if (cov < 1 - 1e-9) {
    status = NOT_EVALUABLE;
    ex = [...expl, "Évaluation incomplète : la note porte sur les seuls éléments mesurés (voir couverture)."];
  } else status = PASS;
  return res(rule, status, score, cov, items, missing, ex, reserves, extra);
}

/** Appariement de poids maximal (chaque pièce au plus une fois) — petits effectifs, recherche exhaustive. */
export function maxMatching(nodes, edges) {
  const memo = new Map();
  const cle = (a, b) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
  const best = (mask) => {
    const rest = nodes.filter((_, i) => mask & (1 << i));
    if (rest.length < 2) return 0.0;
    if (memo.has(mask)) return memo.get(mask);
    const ia = nodes.indexOf(rest[0]);
    const r = mask & ~(1 << ia);
    let v = best(r);
    for (const b of rest.slice(1)) {
      const e = edges.get(cle(rest[0], b));
      if (e !== undefined) v = Math.max(v, e + best(r & ~(1 << nodes.indexOf(b))));
    }
    memo.set(mask, v);
    return v;
  };
  if (nodes.length > 30) throw new Error("Trop de pièces humides pour l'appariement exhaustif");
  return best((2 ** nodes.length) - 1);
}


/** File de priorité (tas binaire) ordonnée comme heapq sur des couples (coût, identifiant). */
export class Tas {
  constructor() { this.t = []; }

  static inf(a, b) { return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); }

  push(x) {
    const t = this.t;
    t.push(x);
    let i = t.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!Tas.inf(t[i], t[p])) break;
      [t[i], t[p]] = [t[p], t[i]];
      i = p;
    }
  }

  pop() {
    const t = this.t;
    const top = t[0];
    const last = t.pop();
    if (t.length) {
      t[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < t.length && Tas.inf(t[l], t[m])) m = l;
        if (r < t.length && Tas.inf(t[r], t[m])) m = r;
        if (m === i) break;
        [t[i], t[m]] = [t[m], t[i]];
        i = m;
      }
    }
    return top;
  }

  get size() { return this.t.length; }
}
