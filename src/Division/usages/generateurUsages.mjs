// Générateur DÉTERMINISTE d'affectations d'usages (« Phase 3C.2 » de Profero Plan) sur les espaces
// EXISTANTS d'une variante — réécriture pure de app/usages/generator.py.
//
// - Aucune géométrie n'est modifiée : pas de cloison, de porte, de fenêtre ni de réseau créés.
// - Usages verrouillés et usages confirmés (existant ou projeté) conservés tels quels.
// - Par lot : programmes de la typologie demandée (séjour + cuisine ou séjour-cuisine, n−1 chambres,
//   salle d'eau), énumérés sur les espaces libres ; gabarits minimaux ; pré-classement rapide aligné sur
//   les règles Profero ; puis évaluation COMPLÈTE PRO-001 à PRO-010 des meilleurs candidats.
// - Combinaison des lots en au plus `max_variants` variantes distinctes par les usages ET leurs
//   positions, dans un écart de note borné.
// - Note architecturale PROVISOIRE, toujours à part du score géométrique.
//
// Aucun solveur : énumération complète puis tris à clés totales (aucune égalité laissée au hasard).
// Module pur : aucune base, aucune horloge, aucun effet de bord ; l'état d'entrée n'est jamais modifié.

import { aire, distance } from "../geometrie/geometrie.mjs";
import { sha256Hex } from "../generateur/hachage.mjs";
import { archNote, evaluate as evaluerPro, NOT_SATISFIED, PASS } from "../regles/proEvaluation.mjs";
import { longueurParoiCommune } from "../regles/proGeometrie.mjs";
import { pyFixed } from "../regles/pyCompat.mjs";
import { cloner, largeurMin, poly } from "../redecoupage/etat.mjs";

export const GENERATOR_VERSION = "3c2.1.0";
export const TYPO_N = { T1: 1, T2: 2, T3: 3, "T4+": 4 };
export const CLASS = {
  KITCHEN: "K", LIVING_KITCHEN: "LK", LIVING: "L", BEDROOM: "B", SHOWER_ROOM: "W", BATHROOM: "W",
  WC: "T", LAUNDRY: "U", ENTRY: "E", STORAGE: "S", PRIVATE_CIRCULATION: "D",
};
export const WET_CLASSES = new Set(["K", "LK", "W", "T", "U"]);
export { archNote };

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const trie = (it) => [...it].sort(cmp);

// ------------------------------------------------------------------ paramètres (UsageParams)

export const PARAMETRES_USAGES_DEFAUT = Object.freeze({
  typologies: ["T1", "T2", "T3", "T4+"], lot_typologies: {}, max_variants: 5, quality_gap: 25,
  min_principal_m2: 7.0, min_principal_width_m: 2.2, min_wet_m2: 1.5, candidates_per_lot: 6,
});

/** Refus de paramètres (le 422 de validation de Profero Plan) : messages lisibles, rien n'est calculé. */
export class ErreurParametresUsages extends Error {
  constructor(messages) {
    super(messages.join(" ; "));
    this.name = "ErreurParametresUsages";
    this.code = "VALIDATION_ERROR";
    this.messages = messages;
  }
}

const BORNES = {
  max_variants: [1, 5, true, "Nombre de propositions"], quality_gap: [0, 100, false, "Écart de note maximal"],
  min_principal_m2: [0, null, false, "Surface minimale d'une pièce principale"],
  min_principal_width_m: [0, null, false, "Largeur minimale d'une pièce principale"],
  min_wet_m2: [0, null, false, "Surface minimale d'une pièce humide"], candidates_per_lot: [1, 12, true, "Candidats par lot"],
};

/**
 * Paramètres du générateur (UsageParams de Profero Plan : champs inconnus refusés, bornes vérifiées).
 * Lève ErreurParametresUsages si un paramètre est refusé.
 */
export function normaliserParametresUsages(saisie = {}) {
  const erreurs = [];
  const p = { ...PARAMETRES_USAGES_DEFAUT, typologies: [...PARAMETRES_USAGES_DEFAUT.typologies], lot_typologies: {} };
  for (const [k, v] of Object.entries(saisie ?? {})) {
    if (!(k in PARAMETRES_USAGES_DEFAUT)) {
      erreurs.push(`Paramètre inconnu : ${k}.`);
      continue;
    }
    if (k === "typologies") {
      if (!Array.isArray(v) || v.some((t) => typeof t !== "string")) erreurs.push("Typologies admises : liste de textes attendue.");
      else p.typologies = [...v];
    } else if (k === "lot_typologies") {
      if (v === null || typeof v !== "object" || Array.isArray(v) || Object.values(v).some((t) => typeof t !== "string")) {
        erreurs.push("Typologie imposée par lot : correspondance lot → typologie attendue.");
      } else p.lot_typologies = { ...v };
    } else {
      const [min, max, entier, nom] = BORNES[k];
      const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
      if (typeof n !== "number" || !Number.isFinite(n) || (entier && !Number.isInteger(n))) {
        erreurs.push(`${nom} : ${entier ? "nombre entier" : "nombre"} attendu.`);
      } else if (n < min || (max !== null && n > max)) {
        erreurs.push(`${nom} : ${max === null ? `au moins ${min}` : `entre ${min} et ${max}`}.`);
      } else p[k] = entier ? n : n * 1.0;
    }
  }
  if (erreurs.length) throw new ErreurParametresUsages(erreurs);
  return p;
}

// ------------------------------------------------------------------ lot

class Lot {
  constructor(unit, state, evaluation, env, rules) {
    this.lot = unit.lot;
    this.ids = trie(unit.space_ids);
    this.g = Object.fromEntries(this.ids.map((k) => [k, poly(state.spaces[k].polygon)]));
    this.aire = Object.fromEntries(this.ids.map((k) => [k, aire(this.g[k])]));
    const adj = new Map();
    const ajoute = (a, b) => {
      if (!adj.has(a)) adj.set(a, new Set());
      adj.get(a).add(b);
    };
    for (const e of evaluation.links ?? []) {
      ajoute(e.a, e.b);
      ajoute(e.b, e.a);
    }
    const ids = new Set(this.ids);
    this.adj = Object.fromEntries(this.ids.map((k) => [k, new Set([...(adj.get(k) ?? [])].filter((x) => ids.has(x)))]));
    const via = new Set(unit.access?.via ?? []);
    const entr = new Set(Object.keys(evaluation.entrances ?? {}));
    this.access = trie(this.ids.filter((k) => entr.has(k) || [...(adj.get(k) ?? [])].some((x) => via.has(x))));
    const p = Object.fromEntries(rules.map((r) => [r.id, r.values]));
    const wins = env.windows;
    const att = p["PRO-003"].attach_distance_m;
    this.window = Object.fromEntries(this.ids.map((k) => [k, wins.some((w) => distance(w.geom, this.g[k]) <= att)]));
    const dmax = p["PRO-002"].max_distance_m;
    this.nearStack = Object.fromEntries(this.ids.map((k) => [k,
      env.stacks.length > 0 && Math.min(...env.stacks.map(([, s]) => distance(this.g[k], s))) <= dmax]));
    const gap = p["PRO-001"].max_wall_m;
    const need = p["PRO-001"].min_shared_m;
    this.dos = new Set();
    this.ids.forEach((a, i) => {
      for (const b of this.ids.slice(i + 1)) {
        if (distance(this.g[a], this.g[b]) <= gap && longueurParoiCommune(this.g[a], this.g[b], gap) >= need) this.dos.add(`${a}|${b}`);
      }
    });
    this.bedMin = p["PRO-010"].bedroom_min_m2;
    this.livingMin = p["PRO-010"].living_min_m2;
  }

  adosses(a, b) {
    return this.dos.has(a < b ? `${a}|${b}` : `${b}|${a}`);
  }

  /** Pièces (chambres, salle d'eau) atteignables depuis l'accès sans traverser une chambre ni une pièce humide. */
  cleanPaths(roles) {
    const seen = new Set(this.access);
    const todo = [...this.access];
    while (todo.length) {
      const x = todo.pop();
      for (const y of trie(this.adj[x])) {
        if (seen.has(y)) continue;
        seen.add(y);
        const c = CLASS[roles[y] ?? ""] ?? "";
        if (!WET_CLASSES.has(c) && c !== "B") todo.push(y);
      }
    }
    let ok = 0;
    for (const [k, u] of Object.entries(roles)) if ((CLASS[u] === "B" || CLASS[u] === "W") && seen.has(k)) ok += 1;
    return ok;
  }

  prescore(roles) {
    let s = 0.0;
    const cls = Object.fromEntries(Object.entries(roles).map(([k, u]) => [k, CLASS[u] ?? ""]));
    for (const [k, c] of Object.entries(cls)) {
      if (["L", "LK", "B"].includes(c) && this.window[k]) s += 3;
      if (WET_CLASSES.has(c) && this.nearStack[k]) s += 2;
      if (c === "B" && this.aire[k] >= this.bedMin) s += 1;
      if (["L", "LK"].includes(c) && this.aire[k] >= this.livingMin) s += 1;
    }
    const kit = Object.keys(cls).filter((k) => cls[k] === "K" || cls[k] === "LK");
    const bath = Object.keys(cls).filter((k) => cls[k] === "W");
    if (kit.some((a) => bath.some((b) => this.adosses(a, b)))) s += 3;
    for (const a of this.access) {
      const c = cls[a];
      s += WET_CLASSES.has(c) || c === "B" ? -3 : ["E", "L", "LK", "D"].includes(c) ? 1 : 0;
    }
    s -= 2 * this.ids.filter((k) => !(k in roles) && this.aire[k] >= 7).length;
    return s + this.cleanPaths(roles);
  }
}

function programmes(n) {
  const beds = Array(n - 1).fill("BEDROOM");
  return [["LIVING_KITCHEN", ...beds, "BATH"], ["LIVING", "KITCHEN", ...beds, "BATH"]];
}

/** permutations(liste, r) de Python, dans le même ordre (lexicographique sur les positions). */
function* permutations(liste, r) {
  const n = liste.length;
  if (r > n) return;
  const pris = Array(n).fill(false);
  const courant = [];
  function* rec() {
    if (courant.length === r) {
      yield courant.map((i) => liste[i]);
      return;
    }
    for (let i = 0; i < n; i += 1) {
      if (pris[i]) continue;
      pris[i] = true;
      courant.push(i);
      yield* rec();
      courant.pop();
      pris[i] = false;
    }
  }
  yield* rec();
}

/** Clé d'une affectation : espaces triés et classe d'usage (_key). */
export function cleAffectation(roles) {
  return Object.keys(roles).sort(cmp).map((k) => `${k}:${CLASS[roles[k]] ?? roles[k]}`).join("|");
}

function candidatsLot(L, fixed, typos, prm) {
  const free = L.ids.filter((k) => !(k in fixed));
  const out = [];
  for (const t of typos) {
    for (const prog of programmes(TYPO_N[t])) {
      const need = [...prog];
      for (const u of Object.values(fixed)) { // un usage confirmé remplit son rôle dans le programme
        const key = u === "SHOWER_ROOM" || u === "BATHROOM" ? "BATH" : u;
        const i = need.indexOf(key);
        if (i >= 0) need.splice(i, 1);
      }
      if (need.length > free.length) continue;
      for (const combo of permutations(free, need.length)) {
        const roles = { ...fixed };
        let ok = true;
        for (let i = 0; i < combo.length; i += 1) {
          const k = combo[i];
          const role = need[i];
          const g = L.g[k];
          if (["LIVING", "LIVING_KITCHEN", "BEDROOM"].includes(role)
            && (L.aire[k] < prm.min_principal_m2 || largeurMin(g) < prm.min_principal_width_m)) {
            ok = false;
            break;
          }
          if ((role === "BATH" || role === "KITCHEN") && L.aire[k] < prm.min_wet_m2) {
            ok = false;
            break;
          }
          roles[k] = role === "BATH" ? (L.aire[k] >= 5 ? "BATHROOM" : "SHOWER_ROOM") : role;
        }
        if (!ok) continue;
        for (const k of free) { // espaces restants : entrée, WC, rangement ou dégagement ; sinon programme incohérent
          if (k in roles) continue;
          if (L.access.includes(k)) roles[k] = "ENTRY";
          else if (largeurMin(L.g[k]) < 1.3) roles[k] = "PRIVATE_CIRCULATION";
          else if (L.aire[k] <= 3.0) roles[k] = Object.values(roles).includes("WC") ? "STORAGE" : "WC";
          else {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        out.push([L.prescore(roles), t, roles]);
      }
    }
  }
  const cles = new Map(out.map((x) => [x, cleAffectation(x[2])]));
  out.sort((a, b) => b[0] - a[0] || cmp(cles.get(a), cles.get(b)));
  const seen = new Set();
  const best = [];
  for (const x of out) {
    const k = cles.get(x);
    if (!seen.has(k)) {
      seen.add(k);
      best.push(x);
    }
  }
  return best;
}

/** État avec les usages proposés (_with) : les usages fixés ne sont pas touchés. */
function avecUsages(state, roles, fixed) {
  const st = cloner(state);
  for (const [k, u] of Object.entries(roles)) {
    if (k in fixed) continue;
    st.uses[k] = u;
    (st.use_status ??= {})[k] = "PROPOSED";
  }
  return st;
}

/** Explications : règles satisfaites et, face à la variante suivante, les règles qui font la différence (_why). */
function pourquoi(v, nxt) {
  const out = v.rules.filter((r) => r.status === PASS).map((r) => `${r.rule_id} ${r.title} : satisfaite (${pyFixed(r.score, 0)}/100)`);
  out.push(...v.rules.filter((r) => r.status === NOT_SATISFIED)
    .map((r) => `${r.rule_id} ${r.title} : NON satisfaite (${pyFixed(r.score, 0)}/100)`));
  if (nxt) {
    const other = Object.fromEntries(nxt.rules.map((r) => [r.rule_id, r]));
    for (const r of v.rules) {
      const o = other[r.rule_id];
      if (r.score !== null && o && o.score !== null && r.score - o.score >= 5) {
        out.push(`Préférée à la variante suivante sur ${r.rule_id} (${pyFixed(r.score, 0)} contre ${pyFixed(o.score, 0)}).`);
      }
    }
  }
  return out;
}

const RAISON_SANS_PROGRAMME = "aucun programme complet des typologies demandées sur les espaces existants (une salle "
  + "d'eau ou une chambre exigerait une cloison : redécoupage 3B)";

/**
 * Affectations d'usages proposées (generate_uses de Profero Plan).
 * state, evaluation : révision courante de la variante (évaluation 3B) ; env : environnement du niveau
 * (construireEnvironnement) ; rules : règles PRO effectives (effective(réglages)) ; prm : paramètres
 * (objet brut ou déjà normalisé). → { status: "COMPLETED" | "NO_SOLUTION", variants, diagnostics }.
 */
export function genererUsages(state, evaluation, env, rules, prm = {}) {
  const p = normaliserParametresUsages(prm);
  const locked = new Set(state.use_locked ?? []);
  const status = state.use_status ?? {};
  const fixedAll = Object.fromEntries(Object.entries(state.uses).filter(([k, u]) => u && (locked.has(k) || (status[k] ?? "PROPOSED") !== "PROPOSED")));
  const diag = { lots: {}, fixed_uses: trie(Object.keys(fixedAll)), generator_version: GENERATOR_VERSION };
  const perLot = {};
  const units = [...evaluation.units].sort((a, b) => cmp(a.lot, b.lot));
  for (const unit of units) {
    const L = new Lot(unit, state, evaluation, env, rules);
    const typos = (L.lot in p.lot_typologies ? [p.lot_typologies[L.lot]] : p.typologies).filter((t) => t in TYPO_N);
    const ids = new Set(L.ids);
    const fixed = Object.fromEntries(Object.entries(fixedAll).filter(([k]) => ids.has(k)));
    const cands = candidatsLot(L, fixed, typos, p);
    const byT = {};
    for (const c of cands) (byT[c[1]] ??= []).push(c); // diversité : les meilleurs de CHAQUE typologie, à tour de rôle
    const pick = [];
    for (let i = 0; i < p.candidates_per_lot; i += 1) for (const t of typos) if (byT[t]?.[i]) pick.push(byT[t][i]);
    const scored = [];
    for (const [, t, roles] of pick.slice(0, p.candidates_per_lot)) {
      const st = avecUsages(state, roles, fixed);
      const a = archNote(evaluerPro({ state: st, evaluation, env }, rules));
      scored.push([a.note ?? 0.0, t, roles, a.coverage, cleAffectation(roles)]);
    }
    scored.sort((a, b) => b[0] - a[0] || b[3] - a[3] || cmp(a[4], b[4]));
    perLot[L.lot] = scored;
    diag.lots[L.lot] = { spaces: L.ids.length, candidates: cands.length, evaluated: scored.length,
      reason: scored.length ? null : RAISON_SANS_PROGRAMME };
  }
  const lots = trie(Object.keys(perLot).filter((l) => perLot[l].length));
  if (!lots.length) return { status: "NO_SOLUTION", variants: [], diagnostics: diag };
  const zero = () => Object.fromEntries(lots.map((l) => [l, 0]));
  const combos = [zero()];
  const alts = [];
  for (const lot of lots) for (let r = 1; r < perLot[lot].length; r += 1) alts.push([perLot[lot][0][0] - perLot[lot][r][0], lot, r]);
  alts.sort((a, b) => a[0] - b[0] || cmp(a[1], b[1]) || a[2] - b[2]);
  for (const [, lot, r] of alts) combos.push({ ...zero(), [lot]: r });
  const variants = [];
  const seen = new Set();
  for (const combo of combos) {
    const roles = {};
    const typos = {};
    for (const [lot, r] of Object.entries(combo)) {
      Object.assign(roles, perLot[lot][r][2]);
      typos[lot] = perLot[lot][r][1];
    }
    const key = cleAffectation(roles);
    if (seen.has(key)) continue;
    seen.add(key);
    const st = avecUsages(state, roles, fixedAll);
    const res = evaluerPro({ state: st, evaluation, env }, rules);
    variants.push({ state: st, uses: roles, typologies: typos, rules: res, architecture: archNote(res), key: sha256Hex(key).slice(0, 16) });
    if (variants.length >= 3 * p.max_variants) break;
  }
  variants.sort((a, b) => (b.architecture.note ?? 0) - (a.architecture.note ?? 0)
    || b.architecture.coverage - a.architecture.coverage || cmp(a.key, b.key));
  const best = variants[0].architecture.note ?? 0;
  const kept = variants.filter((v) => (v.architecture.note ?? 0) >= best - p.quality_gap).slice(0, p.max_variants);
  kept.forEach((v, i) => {
    v.rank = i + 1;
    v.why = pourquoi(v, i + 1 < kept.length ? kept[i + 1] : null);
  });
  diag.combinations = variants.length;
  diag.returned = kept.length;
  return { status: "COMPLETED", variants: kept, diagnostics: diag };
}
