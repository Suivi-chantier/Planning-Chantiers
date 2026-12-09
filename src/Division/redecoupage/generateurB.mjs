// Générateur MODE B — redécoupage — réécriture de app/redistribution/generator.py de Profero Plan. Le mode A
// (regroupement de pièces existantes) reste le générateur 3A (src/Division/generateur/), inchangé.
//
// Méthode déterministe en trois temps :
// 1. TRANSFORMATIONS géométriques candidates, sur les plus grands espaces affectables (non verrouillés, non
//    communs) : gabarit « découpe » (une cloison médiane + porte) et gabarit « couloir + k cellules »
//    (circulation commune le long d'un grand côté, k cellules d'égale surface, une porte par cellule).
//    Chaque transformation passe par appliquerOperation (contrôles et règles) ; une transformation refusée
//    est écartée et tracée ;
// 2. RÉPARTITION en lots par le générateur 3A, réutilisé tel quel sur un plan synthétique ;
// 3. ÉVALUATION 3B complète ; variantes BLOQUANTES écartées ; dédoublonnage par empreinte ; classement.
// Aucune variante n'est inventée : seules les solutions admissibles sont renvoyées, avec les rejets.
// Module pur.

import { aire, centroide, intersection } from "../geometrie/geometrie.mjs";
import { generer } from "../generateur/moteur.mjs";
import { normaliserParametres } from "../generateur/modele.mjs";
import { pyRound } from "../regles/pyCompat.mjs";
import { DEFAULT_PARTITION_M, cloner, poly, polygoneDe } from "./etat.mjs";
import { versPlanSynthetique } from "./contexte.mjs";
import { evaluer } from "./evaluation.mjs";
import { ErreurOperation, appliquerOperation, axeDeCoupe } from "./operations.mjs";

export const GENERATOR_B_VERSION = "3b.1.0";
export const MACROS = ["split_with_door", "corridor_cells"];

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const trie = (l) => [...l].sort(cmp);

export class ParametresRedecoupageInvalides extends Error {
  constructor(messages) {
    super(messages.join(" ; "));
    this.name = "ParametresRedecoupageInvalides";
    this.messages = messages;
  }
}

/** Paramètres du redécoupage (RedistributionParams), valeurs par défaut comprises. */
export function normaliserParametresB(p = {}) {
  const err = [];
  const connus = ["generation", "corridor_width_m", "partition_thickness_m", "max_variants", "max_targets", "cells", "templates", "engine_time_limit_s"];
  const inconnus = Object.keys(p).filter((k) => !connus.includes(k));
  if (inconnus.length) err.push(`paramètres inconnus : ${inconnus.join(", ")}`);
  const borne = (v, nom, min, max, { minStrict = false, entier = false } = {}) => {
    if (typeof v !== "number" || !Number.isFinite(v) || (entier && !Number.isInteger(v))) err.push(`${nom} : nombre attendu`);
    else if ((minStrict ? v <= min : v < min) || v > max) err.push(`${nom} : hors bornes`);
    return v;
  };
  const out = {
    cells: [...(p.cells ?? [2, 3])],
    corridor_width_m: borne(p.corridor_width_m ?? 1.2, "corridor_width_m", 0.8, 3.0),
    engine_time_limit_s: borne(p.engine_time_limit_s ?? 3, "engine_time_limit_s", 0, 30, { minStrict: true }),
    generation: normaliserParametres(p.generation ?? {}),
    max_targets: borne(p.max_targets ?? 3, "max_targets", 1, 6, { entier: true }),
    max_variants: borne(p.max_variants ?? 5, "max_variants", 1, 5, { entier: true }),
    partition_thickness_m: borne(p.partition_thickness_m ?? DEFAULT_PARTITION_M, "partition_thickness_m", 0.05, 0.3),
    templates: [...(p.templates ?? ["SPLIT", "CORRIDOR_CELLS"])],
  };
  if (err.length) throw new ParametresRedecoupageInvalides(err);
  return out;
}

/**
 * Paramètres tels que Profero Plan les enregistre sur une variante (model_dump(by_alias=True)) :
 * le confort « T4_PLUS » s'écrit « T4+ ».
 */
export function parametresBEnregistres(rp) {
  const out = structuredClone(rp);
  const c = out.generation?.comfort;
  if (c && "T4_PLUS" in c) {
    out.generation.comfort = Object.fromEntries(Object.entries(c).map(([k, v]) => [k === "T4_PLUS" ? "T4+" : k, v]));
  }
  return out;
}

function porteEnTravers(axe, epaisseur) {
  const [[x1, y1], [x2, y2]] = axe;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const ln = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5;
  const nx = -(y2 - y1) / ln;
  const ny = (x2 - x1) / ln;
  const h = epaisseur / 2 + 0.2;
  return [[mx - nx * h, my - ny * h], [mx + nx * h, my + ny * h]];
}

/** Gabarit « découpe » : cloison médiane d'égale surface + porte projetée entre les deux parties. */
export function gabaritDecoupe(st, env, sid, t, ctx = null) {
  const c = ctx ?? env.contexteOperation();
  const r = appliquerOperation(st, { op: "split_even", space_id: sid, parts: 2, thickness_m: t }, c);
  const pid = r.created.find((x) => x in r.state.partitions);
  const r2 = appliquerOperation(r.state, { op: "add_door", line: porteEnTravers(r.state.partitions[pid].axis, t) }, c);
  return { state: r2.state, gabarit: { template: "SPLIT", space: sid, parts: 2 }, issues: [...r.issues, ...r2.issues] };
}

/** Couloir de largeur w le long d'un grand côté (cote 0 / 1) ; reste découpé en k cellules ; portes. */
export function gabaritCouloir(st, env, sid, cote, k, w, t, ctx = null) {
  const c = ctx ?? env.contexteOperation();
  const issues = [];
  const p = poly(st.spaces[sid].polygon);
  const [ux, uy] = axeDeCoupe(p, "auto");
  const vx = -uy;
  const vy = ux;
  const anneau = p.coordinates[0];
  const us = anneau.map(([x, y]) => x * ux + y * uy);
  const vs = anneau.map(([x, y]) => x * vx + y * vy);
  const u0 = Math.min(...us) - 1;
  const u1 = Math.max(...us) + 1;
  const v0 = Math.min(...vs);
  const v1 = Math.max(...vs);
  if (v1 - v0 < w + t + 2.0) throw new ErreurOperation("TOO_NARROW", "Espace trop étroit pour un couloir et des cellules.");
  const [a, b] = cote === 0 ? [v0, v0 + w] : [v1 - w, v1];
  const pt = (u, v) => [u * ux + v * vx, u * uy + v * vy];
  const bandeau = [pt(u0, a), pt(u1, a), pt(u1, b), pt(u0, b), pt(u0, a)];
  const couloir = intersection(polygoneDe(bandeau), p);
  if (couloir.type !== "Polygon") throw new ErreurOperation("CORRIDOR_FRAGMENTED", "Couloir non connexe.");
  let r = appliquerOperation(st, { op: "create_circulation", polygon: couloir.coordinates[0].map((x) => [x[0], x[1]]),
    thickness_m: t, origin: "GENERATED" }, c);
  issues.push(...r.issues);
  const cid = r.created.find((x) => x in r.state.circulations);
  const reste = r.created.filter((x) => x in r.state.spaces);
  if (reste.length !== 1) throw new ErreurOperation("CORRIDOR_SPLITS_SPACE", "Le couloir fragmente l'espace.");
  r = appliquerOperation(r.state, { op: "split_even", space_id: reste[0], parts: k, orientation: "auto", thickness_m: t }, c);
  issues.push(...r.issues);
  const cellules = r.created.filter((x) => x in r.state.spaces);
  let s = r.state;
  const bord = cote === 0 ? b + t / 2 : a - t / 2; // milieu de la cloison couloir / cellules
  const projU = (id) => {
    const g = centroide(poly(s.spaces[id].polygon));
    return g[0] * ux + g[1] * uy;
  };
  const ordre = [...cellules].sort((x, y) => projU(x) - projU(y));
  for (const cel of ordre) {
    const g = centroide(poly(s.spaces[cel].polygon));
    const uc = g[0] * ux + g[1] * uy;
    const h = t / 2 + 0.2;
    const rd = appliquerOperation(s, { op: "add_door", line: [pt(uc, bord - h), pt(uc, bord + h)] }, c);
    s = rd.state;
    issues.push(...rd.issues);
  }
  return { state: s, gabarit: { template: "CORRIDOR_CELLS", space: sid, side: cote, cells: k, circulation: cid }, issues };
}

/** « Couloir + N logements » : chaque cellule devient un lot distinct (la première garde le lot d'origine). */
function unLotParCellule(avant, st, sid) {
  const cellules = trie(Object.keys(st.spaces).filter((k) => !(k in avant.spaces)));
  const utilises = new Set(Object.values(st.assignments));
  const premier = avant.assignments[sid] ?? null;
  const libres = [];
  for (let c = 65; c <= 90; c += 1) if (!utilises.has(String.fromCharCode(c))) libres.push(String.fromCharCode(c));
  let iLibre = 0;
  const cle = (k) => {
    const g = centroide(poly(st.spaces[k].polygon));
    return [pyRound(g[0], 3), pyRound(g[1], 3)];
  };
  const ordre = [...cellules].sort((x, y) => {
    const [a, b] = [cle(x), cle(y)];
    return a[0] - b[0] || a[1] - b[1];
  });
  ordre.forEach((c, i) => {
    if (i === 0 && premier) st.assignments[c] = premier;
    else {
      if (iLibre >= libres.length) throw new Error("StopIteration : plus de lettre de lot disponible");
      st.assignments[c] = libres[iLibre];
      iLibre += 1;
    }
  });
}

/**
 * Transformations COMPOSÉES (parcours guidé, mêmes gabarits que le générateur) : une seule révision ;
 * chaque étape passe par appliquerOperation. Échec d'une étape = rien n'est appliqué.
 */
export function appliquerMacro(state, op, env) {
  const t = Number(op.thickness_m || state.params.partition_thickness_m);
  const sid = op.space_id || "";
  if (!(sid in state.spaces)) throw new ErreurOperation("NOT_FOUND", "Espace introuvable.");
  let st;
  let issues;
  if (op.op === "split_with_door") ({ state: st, issues } = gabaritDecoupe(state, env, sid, t));
  else {
    const k = Math.trunc(Number(op.parts || 2));
    const w = Number(op.width_m || 1.2);
    const cotes = op.side === 0 || op.side === 1 ? [op.side] : [0, 1];
    let meilleur = null;
    let err = null;
    for (const cote of cotes) { // côté automatique : celui dont la variante a le moins de blocages
      let res;
      try {
        res = gabaritCouloir(state, env, sid, cote, k, w, t);
      } catch (e) {
        if (!(e instanceof ErreurOperation)) throw e;
        err ??= e;
        continue;
      }
      unLotParCellule(state, res.state, sid);
      const nb = evaluer(res.state, env, {}).blocking.length;
      if (meilleur === null || nb < meilleur[0]) meilleur = [nb, res.state, res.issues];
    }
    if (meilleur === null) throw err ?? new ErreurOperation("CORRIDOR_IMPOSSIBLE", "Couloir impossible dans cet espace.");
    [, st, issues] = meilleur;
  }
  const avant = new Set([...Object.keys(state.spaces), ...Object.keys(state.partitions)]);
  const apres = new Set([...Object.keys(st.spaces), ...Object.keys(st.partitions)]);
  return { state: st, issues, created: trie([...apres].filter((x) => !avant.has(x))), removed: trie([...avant].filter((x) => !apres.has(x))) };
}

/** Opération ou macro (persistence._apply). */
export function appliquer(state, op, env) {
  return MACROS.includes(op.op) ? appliquerMacro(state, op, env) : appliquerOperation(state, op, env.contexteOperation());
}

function cibles(st, env, n) {
  const minAire = 2 * env.params.comfort.T1;
  const ok = [];
  for (const [sid, s] of Object.entries(st.spaces)) {
    if (st.uses[sid] === "CIRCULATION" || s.source_ids.some((x) => env.locked_sources.has(x))) continue;
    if (s.source_ids.some((x) => ["FORBIDDEN", "RESERVED", "COMMON"].includes(env.room_status[x]))) continue;
    const a = aire(poly(s.polygon));
    if (a >= minAire) ok.push([-pyRound(a, 6), sid]);
  }
  ok.sort((x, y) => x[0] - y[0] || cmp(x[1], y[1]));
  return ok.slice(0, n).map((x) => x[1]);
}

/** Répartitions en lots proposées par le générateur 3A (inchangé) sur le plan synthétique. */
function repartitions(state, env, rp, poids) {
  const st = cloner(state);
  st.assignments = {};
  const garder = Object.fromEntries(Object.entries(st.uses).filter(([, v]) => v !== "CIRCULATION"));
  const communs = Object.fromEntries(Object.keys(state.uses)
    .filter((k) => state.uses[k] === "CIRCULATION" && env.room_status[k] === "COMMON").map((k) => [k, "CIRCULATION"]));
  st.uses = { ...garder, ...communs };
  const plan = versPlanSynthetique(st, env);
  const gp = { ...rp.generation, time_limit_s: rp.engine_time_limit_s, preserve: [] };
  const run = generer(plan, env.level, env.status, gp, env.tier, poids);
  const out = [];
  for (const sc of run.scenarios) {
    const v = cloner(st);
    for (const u of sc.units) for (const r of u.rooms) v.assignments[r.existing_room_stable_id] = (u.label.startsWith("Lot ") ? u.label.slice(4) : u.label).trim();
    for (const c of sc.circulations) if (c.room_stable_id in v.spaces) v.uses[c.room_stable_id] = "CIRCULATION";
    out.push(v);
  }
  return { variantes: out, raisons: run.diagnostics.reasons ?? [], run };
}

/**
 * Générateur mode B (generate). base : état de départ (etatInitial) ; env : construireEnvironnement ;
 * rp : paramètres (normaliserParametresB) ; poids : poids du score.
 * Renvoie { generator_version, status (COMPLETED | NO_SOLUTION), variants [{ state, evaluation, template, rank }], diagnostics }.
 */
export function genererVariantes(base, env, rpBruts = {}, poids = {}) {
  const rp = normaliserParametresB(rpBruts);
  const t = rp.partition_thickness_m;
  const transformees = [];
  const rejets = [];
  const cib = cibles(base, env, rp.max_targets);
  let noeuds = 0;
  for (const sid of cib) {
    const travaux = [];
    if (rp.templates.includes("SPLIT")) travaux.push(() => gabaritDecoupe(base, env, sid, t));
    if (rp.templates.includes("CORRIDOR_CELLS")) {
      for (const cote of [0, 1]) for (const k of rp.cells) travaux.push(() => gabaritCouloir(base, env, sid, cote, k, rp.corridor_width_m, t));
    }
    for (const job of travaux) {
      try {
        const r = job();
        transformees.push([r.state, r.gabarit]);
      } catch (e) {
        if (!(e instanceof ErreurOperation)) throw e;
        rejets.push({ space: sid, code: e.code, reason: e.message });
      }
    }
  }
  const reserve = new Map();
  let bloquees = 0;
  let sansCloison = 0;
  let exhaustif = true;
  for (const [st, tpl] of transformees) {
    const { variantes, raisons, run } = repartitions(st, env, rp, poids);
    noeuds += run.mesures?.noeuds_explores ?? 0;
    exhaustif = exhaustif && run.exhaustive !== false;
    if (!variantes.length) rejets.push({ ...tpl, code: "NO_LOT_DISTRIBUTION", reason: raisons.slice(0, 2).join("; ") });
    for (const v of variantes) {
      const ev = evaluer(v, env, poids);
      if (ev.blocking.length) {
        bloquees += 1;
        continue;
      }
      if (!ev.counts.partitions_created) {
        sansCloison += 1;
        continue;
      }
      if (!reserve.has(ev.fingerprint)) reserve.set(ev.fingerprint, { state: v, evaluation: ev, template: tpl });
    }
  }
  const cleTri = (x) => [-((x.evaluation.score ?? {}).total ?? 0), x.evaluation.reserves.length, x.evaluation.fingerprint];
  const cmpCles = (a, b) => {
    for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
  };
  const classes = [...reserve.values()].sort((a, b) => cmpCles(cleTri(a), cleTri(b)));
  const tete = new Map();
  for (const x of classes) { // diversité : d'abord la meilleure variante de chaque géométrie distincte
    const cle = Object.keys(x.template).filter((k) => k !== "circulation").sort(cmp).map((k) => `${k}=${String(x.template[k])}`).join("|");
    if (!tete.has(cle)) tete.set(cle, x);
  }
  const listeTete = [...tete.values()].sort((a, b) => classes.indexOf(a) - classes.indexOf(b));
  const ordonnees = [...listeTete, ...classes.filter((x) => !listeTete.includes(x))];
  const gardees = ordonnees.slice(0, rp.max_variants);
  gardees.forEach((x, i) => { x.rank = i + 1; });
  return {
    generator_version: GENERATOR_B_VERSION, status: gardees.length ? "COMPLETED" : "NO_SOLUTION", variants: gardees,
    diagnostics: { targets: cib, transformations_tried: transformees.length + rejets.length, transformations_valid: transformees.length,
      rejected: rejets, variants_blocking: bloquees, variants_without_new_partition: sansCloison, admissible: reserve.size,
      returned: gardees.length,
      note: "Aucune variante n'est ajoutée artificiellement : seules les solutions admissibles sont renvoyées." },
    mesures: { noeuds_explores_3a: noeuds, repartitions_exhaustives: exhaustif },
  };
}
