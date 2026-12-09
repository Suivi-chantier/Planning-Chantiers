// Contexte d'évaluation des règles PRO (« Env » de Profero Plan), PROVISOIRE.
//
// Profero Plan construit ce contexte avec redistribution.context.build_env, qui appelle la
// préparation du générateur 3A (generator.preparation.prepare). Ces deux modules relèvent des tâches
// 12 (générateur 3A) et 14 (redécoupage 3B). Ici, on n'en reprend QUE ce que lisent les règles PRO :
// murs (emprise, verrou, nature), liaisons utilisables, entrées, fenêtres exploitables, chutes EU/EV
// confirmées. À remplacer par l'environnement des tâches 12 / 14 dès qu'il existera.
//
// Écart connu, sans effet sur les règles PRO : en cas d'égalité de distance, la préparation d'origine
// départage les pièces voisines d'une liaison par la surface recouverte ; ici seul le nombre de pièces
// voisines est utilisé (les règles PRO ne lisent pas quelles pièces une liaison relie).

import { cercle, tamponSegment } from "./geomConstructions.mjs";
import { distance, intersecte, longueurDans, polygone } from "./geomLocale.mjs";
import { evaluate as evaluerAction, wallStatus } from "./moteurRegles.mjs";

export const CONNECT_DISTANCE_M = 0.35;
const ACCESS_TYPES = ["ENTRANCE", "EXTERIOR_DOOR", "PRESERVED_ACCESS"];

const triCles = (obj) => Object.keys(obj).sort();

/** Tampon par défaut de Shapely (bouts ronds) d'une géométrie simple : point ou segment. */
function tampon(g, r) {
  if (g.type === "Point") return cercle(g.coordinates, r);
  if (g.type === "LineString" && g.coordinates.length === 2) return tamponSegment(g, r);
  throw new Error(`Géométrie non prise en charge pour une zone tampon : ${g.type}`);
}

/** Emprise d'un mur : footprint_m, sinon axe élargi de l'épaisseur (0,20 m par défaut). */
export function empriseMur(o) {
  const fp = o.properties?.footprint_m;
  return fp ? polygone(fp) : tampon(o.geometry, (o.properties?.thickness_m || 0.2) / 2);
}

function piecesSource(plan) {
  const out = {};
  for (const [k, o] of Object.entries(plan.objects)) {
    if (o.element_type === "ROOM" && o.kind === "POLYGON") out[k] = polygone(o.geometry.coordinates[0]);
  }
  return out;
}

function nbPiecesProches(g, polys) {
  return Object.values(polys).filter((p) => distance(p, g) <= CONNECT_DISTANCE_M).length;
}

function murTraverse(plan, g) {
  let best = null;
  for (const [sid, o] of Object.entries(plan.objects)) {
    if (o.element_type !== "WALL") continue;
    const wg = empriseMur(o);
    if (intersecte(wg, g)) {
      if (g.type !== "LineString") throw new Error("Géométrie non prise en charge : liaison non linéaire");
      const inter = longueurDans(g, wg);
      if (best === null || inter > best[0]) best = [inter, sid];
    }
  }
  return best ? best[1] : null;
}

/**
 * Fenêtres exploitables (window_geoms) : contraintes WINDOW existantes CONFIRMÉES et fenêtres
 * identifiées du plan. Une fenêtre posée dans un mur plus épais est élargie de
 * (épaisseur / 2 + 5 cm − 0,35 m) : renvoyée ici comme { id, geom, elargissement, width_m, height_m }.
 */
export function fenetres(plan) {
  const raw = [];
  for (const k of triCles(plan.constraints)) {
    const c = plan.constraints[k];
    if (c.type === "WINDOW" && c.geometry && c.existence === "EXISTING" && c.confirmation === "CONFIRMED") {
      raw.push([k, c.geometry, c.values?.width_m ?? null, c.values?.height_m ?? null]);
    }
  }
  for (const k of triCles(plan.objects)) {
    const o = plan.objects[k];
    if (o.element_type === "WINDOW" && o.classification === "IDENTIFIED") raw.push([k, o.geometry, null, null]);
  }
  const murs = Object.values(plan.objects).filter((o) => o.element_type === "WALL" && o.properties?.footprint_m)
    .map((o) => [o.properties.thickness_m, polygone(o.properties.footprint_m)]);
  return raw.map(([id, g, w, h]) => {
    const t = Math.max(0.0, ...murs.filter(([, fp]) => intersecte(fp, g)).map(([th]) => th || 0.0));
    const extra = t / 2 + 0.05 - CONNECT_DISTANCE_M;
    return { id, geom: g, elargissement: extra > 0 ? extra : 0, width_m: w, height_m: h };
  });
}

/** Distance d'une fenêtre (élargie si besoin) à une géométrie. */
export function distanceFenetre(f, g) {
  return Math.max(0, distance(f.geom, g) - f.elargissement);
}

/**
 * Contexte des règles PRO pour un niveau : { plan, level, status, tier, params, survey, walls, links,
 * entrances, windows, stacks }. plan = { objects, constraints } ; tier = paramètres de la gamme.
 */
export function construireContexte({ plan, level, status, params, tier, survey = {} }) {
  const env = { plan, level, status, tier, params, survey, walls: {}, links: [], entrances: [], windows: [], stacks: [] };
  for (const sid of triCles(plan.objects)) {
    const o = plan.objects[sid];
    if (o.element_type === "WALL") env.walls[sid] = { footprint: empriseMur(o), locked: Boolean(o.locked), status: wallStatus(plan, sid) };
  }
  const polys = piecesSource(plan);
  const cons = plan.constraints;
  for (const csid of triCles(cons)) {
    const c = cons[csid];
    if (!(c.type === "INTERIOR_DOOR" || ACCESS_TYPES.includes(c.type)) || !c.geometry) continue;
    const g = c.geometry;
    const known = c.existence === "EXISTING" && c.confirmation === "CONFIRMED";
    const planned = c.existence === "PLANNED";
    if (c.type === "INTERIOR_DOOR") {
      if (nbPiecesProches(g, polys) < 2) continue;
      if (known) env.links.push({ id: csid, geom: g, kind: "KNOWN", verdict: null, wall: null });
      else if (planned) {
        const wall = murTraverse(plan, g);
        const res = wall ? evaluerAction(plan, { action: "OPEN_WALL", target_stable_id: wall, geometry: g }, tier) : null;
        const verdict = res ? res.verdict : "UNKNOWN";
        if (verdict !== "FAIL") env.links.push({ id: csid, geom: g, kind: "PLANNED", verdict, wall });
      }
    } else if (nbPiecesProches(g, polys) >= 1 && (known || (c.type === "PRESERVED_ACCESS" && c.confirmation === "CONFIRMED"))) {
      env.entrances.push({ id: csid, geom: g });
    }
  }
  for (const sid of triCles(plan.objects)) { // portes identifiées (blocs DXF confirmés)
    const o = plan.objects[sid];
    if (o.element_type !== "DOOR" || o.classification !== "IDENTIFIED") continue;
    const g = tampon(o.geometry, 0.05);
    const n = nbPiecesProches(g, polys);
    if (n >= 2) env.links.push({ id: sid, geom: g, kind: "KNOWN", verdict: null, wall: null });
    else if (n === 1) env.entrances.push({ id: sid, geom: o.geometry });
  }
  env.windows = fenetres(plan);
  env.stacks = triCles(cons).filter((k) => cons[k].type === "SOIL_STACK" && cons[k].existence === "EXISTING"
    && cons[k].confirmation === "CONFIRMED").map((k) => [k, cons[k].geometry]);
  return env;
}
