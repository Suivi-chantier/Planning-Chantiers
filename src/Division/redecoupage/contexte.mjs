// Environnement d'une variante redécoupée — réécriture de app/redistribution/context.py (build_env,
// initial_state) et de app/redistribution/synth.py (to_plan_state) de Profero Plan.
//
// Lecture SEULE du plan source (murs, liaisons, entrées, fenêtres, chutes, statut des pièces) ; le plan
// source n'est jamais modifié. Les liaisons utilisables sont exactement celles retenues par la préparation 3A
// (portes connues confirmées, passages projetés évalués par les règles) : une proximité n'est jamais un passage.
// Module pur.

import { aire, pointInterieur } from "../geometrie/geometrie.mjs";
import { normaliserParametres } from "../generateur/modele.mjs";
import { construireContexte } from "../regles/proContexte.mjs";
import { evaluate as evaluerRegle } from "../regles/moteurRegles.mjs";
import { DEFAULT_PARTITION_M, etatVide, gj, poly, polygoneDe, surfaces } from "./etat.mjs";
import { contexteOperation } from "./operations.mjs";

/**
 * Environnement (Env de Profero Plan) : { plan, level, status, tier, params, survey, walls, links, entrances,
 * windows, stacks, room_status, locked_sources (Set), preparation, reglesFn(action), contexteOperation() }.
 */
export function construireEnvironnement(plan, level, status, params, tier, survey = {}) {
  const p = normaliserParametres(params ?? {});
  const env = construireContexte({ plan, level, status, params: p, tier, survey });
  env.params = p;
  env.locked_sources = new Set(env.locked_sources);
  env.reglesFn = (a) => evaluerRegle(plan, { action: a.action, target_stable_id: a.target_stable_id ?? null,
    geometry: a.geometry ?? null }, tier);
  env.contexteOperation = () => contexteOperation({
    regles: env.reglesFn,
    walls: Object.fromEntries(Object.entries(env.walls).map(([k, w]) => [k, { footprint: w.footprint, locked: w.locked }])),
    locked_sources: new Set(env.locked_sources), allow_partitions: tier.allow_partition_changes,
  });
  return env;
}

/** Copie de travail : pièces du plan source (identifiants conservés), affectations d'un scénario 3A. */
export function etatInitial(env, units = null, circulations = null, epaisseur = DEFAULT_PARTITION_M) {
  const st = etatVide(epaisseur);
  for (const sid of Object.keys(env.plan.objects).sort()) {
    const o = env.plan.objects[sid];
    if (o.element_type === "ROOM" && o.kind === "POLYGON") {
      st.spaces[sid] = { polygon: gj(polygoneDe(o.geometry.coordinates[0])), origin: "SOURCE", source_ids: [sid],
        confirmed: o.classification === "IDENTIFIED" };
    }
  }
  for (const u of units ?? []) {
    const lot = (u.label.startsWith("Lot ") ? u.label.slice(4) : u.label).trim();
    for (const r of u.rooms) if (r.existing_room_stable_id in st.spaces) st.assignments[r.existing_room_stable_id] = lot;
  }
  for (const c of circulations ?? []) if (c.room_stable_id in st.spaces) st.uses[c.room_stable_id] = "CIRCULATION";
  for (const [k, s] of Object.entries(env.room_status)) { // circulations désignées du plan
    if (s === "COMMON" && k in st.spaces) st.uses[k] = "CIRCULATION";
  }
  st.params.source_total_m2 = surfaces(st).total_m2;
  st.params.added_m2 = 0.0;
  return st;
}

// ------------------------------------------------------------------ état -> plan synthétique (synth.py)

function piece(p, confirme) {
  const c = pointInterieur(p);
  return { kind: "POLYGON", layer: "3B", geometry: { type: "Polygon", coordinates: [p.coordinates[0].map((x) => [x[0], x[1]])] },
    area_m2: aire(p), label_point: [c[0], c[1]], element_type: "ROOM", classification: confirme ? "IDENTIFIED" : "PROPOSED",
    classification_source: "REDISTRIBUTION", properties: {}, locked: false, comment: null };
}

function couloir(geom) {
  return { category: "CIRCULATION", type: "CORRIDOR", geometry: geom, target_stable_id: null, values: {},
    existence: "PLANNED", confirmation: "CONFIRMED", origin: "PROJECTED_3B", locked: false, comment: null, level_id: null };
}

/**
 * État de travail -> plan SYNTHÉTIQUE (en mémoire, jamais enregistré), pour réutiliser sans modification le
 * générateur 3A : chaque espace et chaque circulation créée devient une pièce ; portes projetées -> portes.
 */
export function versPlanSynthetique(state, env) {
  const src = env.plan;
  const out = { objects: {}, constraints: {} };
  for (const [sid, o] of Object.entries(src.objects)) {
    if (o.element_type === "ROOM") continue;
    if (o.element_type === "WALL" && state.removed_walls.includes(sid)) continue;
    out.objects[sid] = o;
  }
  for (const [sid, s] of Object.entries(state.spaces)) {
    out.objects[sid] = piece(poly(s.polygon), s.confirmed);
    if (state.uses[sid] === "CIRCULATION" && env.room_status[sid] !== "COMMON") { // commun créé dans la variante
      out.constraints[`3b-co-${sid}`] = couloir(s.polygon);
    }
  }
  for (const [cid, c] of Object.entries(state.circulations)) {
    out.objects[cid] = piece(poly(c.polygon), true);
    out.constraints[`3b-co-${cid}`] = couloir(c.polygon);
  }
  for (const [sid, c] of Object.entries(src.constraints)) {
    const tgt = c.target_stable_id;
    if (tgt && !(tgt in out.objects)) continue; // contrainte attachée à une pièce redécoupée : non transposable
    if (tgt && state.removed_walls.includes(tgt)) continue;
    out.constraints[sid] = c;
  }
  for (const [did, d] of Object.entries(state.doors)) {
    out.constraints[`3b-${did}`] = {
      category: "CIRCULATION", type: "INTERIOR_DOOR", geometry: { type: "LineString", coordinates: d.line.map((x) => [x[0], x[1]]) },
      target_stable_id: null, values: { width_m: d.width_m, height_m: null }, existence: "EXISTING", confirmation: "CONFIRMED",
      origin: "PROJECTED_3B", locked: false, comment: "Porte projetée (Phase 3B) : réserves portées par l'évaluation 3B", level_id: null,
    };
  }
  return out;
}
