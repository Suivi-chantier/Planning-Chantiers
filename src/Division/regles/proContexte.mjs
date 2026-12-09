// Contexte d'évaluation des règles PRO (« Env » de Profero Plan : redistribution.context.build_env).
//
// Construit, comme l'original, à partir de la VRAIE préparation du générateur 3A (tâche 12,
// src/Division/generateur/preparation.mjs) : liaisons utilisables (portes connues confirmées, passages
// projetés évalués par le moteur de règles), entrées, chutes EU/EV, statut des pièces. Murs et fenêtres
// avec la même méthode d'association que la préparation 3A. Lecture seule : le plan n'est jamais modifié.

import { tampon } from "../geometrie/geometrie.mjs";
import { empriseMur, fenetres, preparer } from "../generateur/preparation.mjs";
import { normaliserParametres } from "../generateur/modele.mjs";
import { forme } from "./formes.mjs";
import { wallStatus } from "./moteurRegles.mjs";

export { CONNECT_DISTANCE_M, empriseMur, fenetres } from "../generateur/preparation.mjs";

const triCles = (obj) => Object.keys(obj).sort();

function geomDe(plan, sid) {
  if (sid in plan.constraints && plan.constraints[sid].geometry) return forme(plan.constraints[sid].geometry);
  if (sid in plan.objects) return forme(plan.objects[sid].geometry);
  return null;
}

/**
 * Contexte des règles PRO pour un niveau : { plan, level, status, tier, params, survey, walls, links,
 * entrances, windows, stacks, room_status, locked_sources, preparation }. plan = { objects, constraints } ;
 * tier = paramètres de la gamme ; params = paramètres de génération (format de Profero Plan).
 */
export function construireContexte({ plan, level, status, params, tier, survey = {} }) {
  const inp = preparer(plan, level, status, normaliserParametres(params ?? {}), tier);
  const env = { plan, level, status, tier, params, survey, walls: {}, links: [], entrances: [], windows: [], stacks: [],
    room_status: {}, locked_sources: [], preparation: inp.report };
  for (const sid of triCles(plan.objects)) {
    const o = plan.objects[sid];
    if (o.element_type === "WALL") env.walls[sid] = { footprint: empriseMur(o), locked: Boolean(o.locked), status: wallStatus(plan, sid) };
  }
  inp.connections.forEach((c, i) => {
    if (!c.usable) return;
    const sid = c.ref ? c.ref.stable_id : c.object_stable_id;
    let g = sid ? geomDe(plan, sid) : null;
    if (g === null) return;
    if (c.object_stable_id && !c.ref) g = tampon(g, 0.05);
    env.links.push({ id: sid || `link-${i}`, geom: g, kind: c.kind, verdict: c.rule_verdict, wall: c.wall_stable_id });
  });
  for (const e of inp.entrances) {
    const g = geomDe(plan, e.constraint_ref.stable_id);
    if (g !== null) env.entrances.push({ id: e.constraint_ref.stable_id, geom: g });
  }
  env.windows = fenetres(plan); // même méthode d'association que la préparation 3A
  env.stacks = inp.stacks;
  for (const [k, r] of Object.entries(inp.rooms)) env.room_status[k] = r.status;
  env.locked_sources = Object.keys(inp.rooms).filter((k) => ["LOCKED", "PRESERVED"].includes(inp.rooms[k].status)).sort();
  return env;
}
