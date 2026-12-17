// Évaluation des règles Profero PRO-001 à PRO-010 sur une variante (3B) ou un scénario (3A converti en
// état 3B) — réécriture de app/prorules/evaluate.py de Profero Plan.
//
// Statut commun (finish) :
// - NOT_EVALUABLE si aucun élément n'est mesurable (données manquantes listées), ou si la mesure est
//   incomplète (couverture < 1) sans échec établi — une donnée inconnue n'est jamais comptée comme
//   satisfaite ni comme échec ;
// - NOT_SATISFIED si la note des éléments mesurés est inférieure à pass_score (échec établi) ;
// - PASS seulement si tout est mesuré et la note ≥ pass_score.
// La note (0–100) porte sur les éléments mesurés ; la couverture est exposée à part. Aucune note globale.
//
// Module pur. Contexte : { state, evaluation, env, others } (env : voir proContexte.mjs).

import {
  aire, centroide, croise, difference, distance, enveloppeConvexe, estAntihoraire, estVide, intersecte, intersection,
  longueur, plusProches, tampon, tourner, unionMultiple,
} from "../geometrie/geometrie.mjs";
import { forme, polygone } from "./formes.mjs";
import { axeDecoupe, grandCote, longueurParoiCommune, placerRectangles } from "./proGeometrie.mjs";
import {
  BATH, BEDROOM, KITCHEN, LIVING_LIKE, PRINCIPAL, PRIVATE_CIRCULATION, WET_USES,
} from "./proReferentiel.mjs";
import {
  CONNECT_M, DISABLED, finish, frame, maxMatching, NOT_EVALUABLE, NOT_SATISFIED, ORDER, PASS, res, spacesOf,
  surveyFlag, Tas, toFrame, uniquesOrdre, uniquesTries, usesOf,
} from "./proOutils.mjs";
import { pyFloatRepr, pyG, pyRound, pySum } from "./pyCompat.mjs";

export { DISABLED, NOT_EVALUABLE, NOT_SATISFIED, PASS };

// ------------------------------------------------------------------ règles

function pro001(rule, c) {
  const v = rule.values;
  const st = c.state;
  const uses = usesOf(st);
  const g = spacesOf(st);
  const wet = Object.keys(uses).filter((k) => WET_USES.has(uses[k]) && k in g);
  if (wet.length < 2) {
    return res(rule, NOT_EVALUABLE, null, 0.0, null, ["usages des pièces humides (au moins deux)"],
      ["Moins de deux pièces humides renseignées."]);
  }
  const lot = st.assignments;
  const envEdges = new Map();
  const realEdges = new Map();
  const pairs = [];
  const tries = [...wet].sort();
  const cle = (a, b) => `${a}\u0000${b}`;
  for (let i = 0; i < tries.length; i += 1) {
    for (let j = i + 1; j < tries.length; j += 1) {
      const a = tries[i];
      const b = tries[j];
      const d = distance(g[a], g[b]);
      const sh = d <= v.max_wall_m ? longueurParoiCommune(g[a], g[b], v.max_wall_m) : 0.0;
      const same = lot[a] !== undefined && lot[a] !== null && lot[a] === lot[b];
      const duo = [uses[a], uses[b]];
      const kb = duo.some((u) => KITCHEN.has(u)) && duo.some((u) => BATH.has(u));
      const weight = kb ? v.kitchen_bath_weight : v.other_pair_weight;
      const envisageable = same || sh > 0;
      const realized = sh >= v.min_shared_m && d <= v.max_wall_m;
      if (envisageable) envEdges.set(cle(a, b), 1.0);
      if (realized) realEdges.set(cle(a, b), weight);
      pairs.push({ id: `${a}|${b}`, uses: [uses[a], uses[b]], same_lot: same, separation_m: pyRound(d, 3),
        shared_m: pyRound(sh, 3), envisageable, realized, kitchen_bath: kb, weight });
    }
  }
  const nEnv = maxMatching(tries, envEdges);
  if (nEnv === 0) {
    return res(rule, NOT_EVALUABLE, null, 1.0, pairs, [], ["Aucune paire de pièces humides envisageable (ni même lot, "
      + "ni paroi commune) : aucune mutualisation à mesurer ; les pièces sans partenaire ne sont pas pénalisées."]);
  }
  const wReal = maxMatching(tries, realEdges);
  const item = { id: "mutualisation", score: 100 * Math.min(1.0, wReal / (nEnv * Math.max(v.kitchen_bath_weight, 1e-9))),
    pairs_possible: nEnv, weight_realized: wReal };
  return finish(rule, [item], [], [`${pairs.filter((p) => p.realized).length} paire(s) adossée(s) ; appariement `
    + `réalisé ${pyG(wReal)} pour ${pyG(nEnv)} paire(s) envisageable(s).`],
  ["Position des équipements inconnue : potentiel d'adjacence seulement ; une paroi commune ne prouve "
    + "pas un raccordement réalisable."], 1.0, null, { pairs });
}

function networkReserves(env) {
  const cons = Object.values(env.plan.constraints);
  const out = [];
  const obs = cons.filter((x) => x.type === "SOIL_STACK" && x.existence !== "PLANNED" && x.confirmation !== "CONFIRMED").length;
  if (obs) out.push(`${obs} chute(s) EU/EV observée(s) ou supposée(s), non confirmée(s) : non exploitée(s).`);
  if (!cons.some((x) => x.type === "WATER_SUPPLY" && x.confirmation === "CONFIRMED" && x.existence === "EXISTING")) {
    out.push("Alimentation en eau froide non localisée (arrivée EF non confirmée) : desserte des pièces humides à vérifier.");
  }
  return out;
}

function pro002(rule, c) {
  const v = rule.values;
  const st = c.state;
  const env = c.env;
  const uses = usesOf(st);
  const g = spacesOf(st);
  const wet = Object.keys(uses).filter((k) => WET_USES.has(uses[k]) && k in g);
  const complete = surveyFlag(env, "stacks_survey_complete");
  const missing = [...(wet.length ? [] : ["usages des pièces humides"]),
    ...(env.stacks.length || complete ? [] : ["chute EU/EV existante confirmée"])];
  if (wet.length && !env.stacks.length && complete) {
    const items = [...wet].sort().map((k) => ({ id: k, use: uses[k], stack: null, distance_m: null, known_obstacles: [], score: 0.0 }));
    return finish(rule, items, [], ["Relevé technique : chutes EU/EV déclarées toutes relevées ; aucune sur ce niveau."],
      ["Raccordement à créer : étude des réseaux nécessaire.", ...networkReserves(env)]);
  }
  if (missing.length) return res(rule, NOT_EVALUABLE, null, 0.0, null, missing, ["Aucun réseau ou aucune pièce humide."]);
  const removed = new Set(st.removed_walls || []);
  const bearing = Object.entries(env.walls).filter(([k, w]) => w.status === "BEARING" && !removed.has(k))
    .map(([k, w]) => [k, w.footprint]);
  const items = [];
  for (const k of [...wet].sort()) {
    const sp = g[k];
    let best = null;
    for (const [sid, sg] of env.stacks) {
      const d = distance(sp, sg);
      if (best === null || d < best.d || (d === best.d && sid < best.sid)) best = { sid, sg, d };
    }
    const { sid, sg, d } = best;
    const seg = d > 0 ? { type: "LineString", coordinates: plusProches(sp, sg).points } : null;
    const obst = bearing.filter(([, fp]) => seg !== null && croise(seg, fp)).map(([w]) => w);
    const ok = d <= v.max_distance_m && !obst.length;
    items.push({ id: k, use: uses[k], stack: sid, distance_m: pyRound(d, 3), known_obstacles: obst, score: ok ? 100.0 : 0.0 });
  }
  const valeurs = (s) => (env.plan.constraints[s] || {}).values || {};
  const vals = env.stacks.map(([s]) => valeurs(s));
  for (const it of items) it.served_levels = valeurs(it.stack).served_levels ?? null;
  const reserves = ["Cheminement réel non vérifié (distance à vol d'oiseau)."];
  reserves.push(vals.some((x) => x.z_m === null || x.z_m === undefined)
    ? "Pente non vérifiable : altitude de chute inconnue." : "Pente non vérifiée (altitude des appareils inconnue).");
  if (vals.some((x) => x.diameter_mm === null || x.diameter_mm === undefined)) reserves.push("Diamètre des chutes inconnu.");
  return finish(rule, items, [], [`Distance cible ${pyFloatRepr(v.max_distance_m)} m ; obstacle connu = mur porteur confirmé `
    + "traversé."], [...reserves, ...networkReserves(env)]);
}

function pro003(rule, c) {
  const v = rule.values;
  const uses = usesOf(c.state);
  const g = spacesOf(c.state);
  const rooms = Object.keys(uses).filter((k) => PRINCIPAL.has(uses[k]) && k in g);
  if (!rooms.length) return res(rule, NOT_EVALUABLE, null, 0.0, null, ["usages LIVING / BEDROOM"]);
  const wins = c.env.windows;
  const complete = v.windows_survey_complete >= 0.5 || surveyFlag(c.env, "windows_survey_complete");
  const items = [];
  const reserves = ["Masques et obstacles extérieurs non renseignés ; la luminosité réelle n'est pas "
    + "déduite de la présence d'une fenêtre ; aucune conformité réglementaire."];
  const missing = [];
  for (const k of [...rooms].sort()) {
    const att = wins.filter((w) => distance(w.geom, g[k]) <= v.attach_distance_m);
    let sc;
    if (att.length) {
      sc = 100.0;
      if (att.some((w) => w.width_m === null || w.height_m === null)) reserves.push(`Dimensions inconnues pour une fenêtre de ${k}.`);
    } else sc = complete ? 0.0 : null;
    if (sc === null) missing.push("fenêtres de la pièce (relevé non confirmé exhaustif)");
    items.push({ id: k, use: uses[k], windows: att.map((w) => w.id), score: sc });
  }
  return finish(rule, items, missing, complete ? []
    : ["Relevé des fenêtres non confirmé exhaustif : une pièce sans fenêtre relevée est « inconnue »."], uniquesOrdre(reserves));
}

function pro004(rule, c) {
  const v = rule.values;
  const s = c.evaluation.surfaces;
  const ref = s.total_m2 - s.partitions_m2;
  const uses = usesOf(c.state);
  const g = spacesOf(c.state);
  const lotSpaces = Object.keys(c.state.assignments).filter((k) => k in g);
  const private_ = pySum(lotSpaces.filter((k) => PRIVATE_CIRCULATION.has(uses[k])).map((k) => aire(g[k])));
  const knownArea = pySum(lotSpaces.filter((k) => k in uses).map((k) => aire(g[k])));
  const lotArea = pySum(lotSpaces.map((k) => aire(g[k])));
  const cov = 0.5 + 0.5 * (lotArea ? knownArea / lotArea : 1.0);
  const ratio = ref > 0 ? (s.common_m2 + private_) / ref : 0.0;
  const sc = ratio <= v.target_ratio ? 100.0
    : Math.max(0.0, 100 * (v.max_ratio - ratio) / Math.max(v.max_ratio - v.target_ratio, 1e-9));
  const item = { id: "circulations", score: sc, ratio: pyRound(ratio, 4), reference_m2: pyRound(ref, 3),
    common_m2: pyRound(s.common_m2, 3), private_m2: pyRound(private_, 3) };
  const missing = cov >= 1 ? [] : ["usages des espaces privatifs (circulations privatives ENTRY / PRIVATE_CIRCULATION)"];
  return finish(rule, [item], missing, ["Surface de référence = espaces + circulations de la variante (périmètre "
    + "comparable entre variantes du même niveau). Une circulation indispensable n'est pas supprimable : mesure "
    + "indicative."], null, cov);
}

function pro005(rule, c) {
  const v = rule.values;
  const st = c.state;
  const env = c.env;
  const uses = usesOf(st);
  const g = spacesOf(st);
  const rooms = Object.keys(uses).filter((k) => uses[k] === BEDROOM && k in g);
  if (!rooms.length) return res(rule, NOT_EVALUABLE, null, 0.0, null, ["usages BEDROOM"]);
  const doors = Object.values(st.doors).map((d) => [{ type: "LineString", coordinates: d.line }, d.width_m]);
  for (const lk of env.links) {
    const w = ((env.plan.constraints[lk.id] || {}).values || {}).width_m;
    doors.push([lk.geom, w || 0.9]);
  }
  for (const e of env.entrances) doors.push([e.geom, 0.9]);
  const cols = [];
  for (const x of Object.values(env.plan.constraints)) {
    if (x.type === "COLUMN" && x.geometry && x.confirmation === "CONFIRMED") {
      const gg = forme(x.geometry);
      cols.push(gg.type === "Polygon" ? gg : tampon(gg, (x.values?.section_m || 0.3) / 2));
    }
  }
  const wd = v.wardrobe_depth_m;
  const wl = v.wardrobe_length_m;
  const cl = v.clearance_m;
  const items = [];
  const missing = [];
  for (const k of [...rooms].sort()) {
    const sp = g[k];
    const mine = doors.filter(([dg]) => distance(dg, sp) <= CONNECT_M);
    const obst = [...mine.map(([dg, w]) => tampon({ type: "Point", coordinates: centroide(dg) }, w)),
      ...cols.filter((cg) => intersecte(cg, sp))];
    const free = obst.length ? difference(sp, unionMultiple(obst)) : sp;
    const [ux, uy] = axeDecoupe(sp);
    const ang = Math.atan2(uy, ux) * (180.0 / Math.PI); // math.degrees de Python
    const freeR = tourner(free, -ang, [0, 0]);
    const wardrobe = [wl, wd + cl];
    let sc;
    if (placerRectangles(freeR, [[v.double_bed_l_m, v.double_bed_w_m + cl], wardrobe])) sc = 100.0;
    else if (placerRectangles(freeR, [[v.single_bed_l_m, v.single_bed_w_m + cl], wardrobe])) sc = v.single_score;
    else sc = 0.0;
    const certified = mine.length > 0 || sc === 0.0; // sans porte connue : un échec reste un échec
    if (!certified) missing.push("porte(s) de la chambre");
    items.push({ id: k, doors_known: mine.length, fit_score: sc, score: certified ? sc : null });
  }
  return finish(rule, items, missing, ["Gabarits de conception (modifiables) ; lit contre une paroi avec dégagement sur un "
    + "grand côté ; armoire avec dégagement frontal."], ["Obstacles non relevés (radiateurs, gaines, allèges) non pris en compte."]);
}

function pro006(rule, c) {
  const v = rule.values;
  const st = c.state;
  const g = spacesOf(st);
  const uses = usesOf(st);
  let keys = Object.keys(st.assignments).filter((k) => k in g);
  if (!keys.length) keys = Object.keys(g).filter((k) => uses[k] !== "CIRCULATION");
  keys = [...keys].sort().filter((k) => uses[k] !== "CIRCULATION");
  if (!keys.length) return res(rule, NOT_EVALUABLE, null, 0.0, null, ["espaces privatifs"]);
  const r = v.min_useful_width_m / 2;
  const items = [];
  const weights = {};
  for (const k of keys) {
    const p = g[k];
    const A = aire(p);
    const P = longueur(p);
    const comp = 16 * A / P ** 2;
    const conv = A / aire(enveloppeConvexe(p));
    const opened = tampon(tampon(p, -r, { jointure: "mitre" }), r, { jointure: "mitre" });
    const narrow = Math.max(0.0, (A - aire(intersection(opened, p))) / A);
    if (p.type !== "Polygon") throw new Error(`PRO-006 : espace ${k} en plusieurs morceaux (${p.type}), contour extérieur indéfini`);
    const ring = p.coordinates[0].slice(0, -1);
    const n = ring.length;
    const sign = estAntihoraire(polygone(ring).coordinates[0]) ? 1 : -1;
    let reflex = 0;
    for (let i = 0; i < n; i += 1) {
      const a = ring[(i - 1 + n) % n];
      const b = ring[i];
      const d = ring[(i + 1) % n];
      if (sign * ((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0])) < -1e-9) reflex += 1;
    }
    const sc = 100 * (0.4 * Math.min(1.0, comp / v.target_compactness) + 0.3 * conv + 0.3 * (1 - narrow));
    items.push({ id: k, score: sc, compactness: pyRound(comp, 4), convexity: pyRound(conv, 4),
      narrow_share: pyRound(narrow, 4), reflex_angles: reflex });
    weights[k] = A;
  }
  return finish(rule, items, [], ["Indicateurs indépendants de l'orientation ; note pondérée par la surface. Une forme "
    + "irrégulière n'est pas déclarée mauvaise : elle est seulement moins bien notée."], null, null, weights);
}

function pro007(rule, c) {
  const v = rule.values;
  const st = c.state;
  const env = c.env;
  const inter = [...(st.removed_walls || []).map((w) => ["REMOVAL", w]),
    ...Object.values(st.doors).filter((d) => d.kind === "IN_EXISTING_WALL").map((d) => ["OPENING", d.wall_ref]),
    ...(c.evaluation.links || []).filter((e) => e.kind === "PLANNED" && e.wall).map((e) => ["OPENING", e.wall])];
  const items = [];
  let penalty = 0.0;
  let unknown = 0;
  for (const [kind, w] of inter) {
    const status = (env.walls[w] || {}).status ?? "UNKNOWN";
    const fp = (env.walls[w] || {}).footprint;
    const size = fp && kind === "REMOVAL" ? pyRound(grandCote(fp), 3) : null;
    if (status === "BEARING") penalty += kind === "REMOVAL" ? v.penalty_bearing_removal : v.penalty_bearing_opening;
    else if (status === "NON_BEARING") penalty += v.penalty_non_bearing;
    else unknown += 1;
    items.push({ id: `${kind}:${w}`, kind, wall: w, wall_status: status, removed_length_m: size });
  }
  const cov = inter.length ? (inter.length - unknown) / inter.length : 1.0;
  const score = Math.max(0.0, 100 - penalty);
  const item = [{ id: "structure", score: cov > 0 ? score : null }];
  const expl = [`${inter.length} intervention(s) sur murs existants, dont ${unknown} de nature inconnue (incertitude, jamais une `
    + "autorisation). Les interdictions restent gérées par le moteur de contraintes."];
  return finish(rule, item, unknown ? ["nature structurelle des murs concernés"] : [], expl, null, cov, null,
    { interventions: items });
}

function pro008(rule, c) {
  const v = rule.values;
  const missing = [];
  const me = frame(c.env, (c.env.survey || {}).level_id);
  const surveyOk = me !== null && c.others.some((o) => {
    const f = frame(c.env, o.level_id);
    return f !== null && f[0] === me[0];
  });
  if (v.alignment_confirmed < 0.5 && !surveyOk) {
    missing.push("confirmation de l'alignement des niveaux (relevé technique : rattachement spatial)");
  }
  const elev = c.env.level.elevation_m ?? null;
  // Étage (floor_index, entier) : seulement quand l'altitude du niveau est inconnue, et seulement pour
  // ORDONNER les niveaux (choisir le plus proche). Altitude connue : chemin d'origine, inchangé.
  const etage = elev === null && Number.isInteger(c.env.level.floor_index) ? c.env.level.floor_index : null;
  const parEtage = etage !== null;
  if (elev === null && !parEtage) missing.push("altitude du niveau");
  const others = parEtage
    ? c.others.filter((o) => Number.isInteger(o.floor_index) && o.floor_index !== etage)
    : c.others.filter((o) => o.elevation_m !== null && o.elevation_m !== undefined && o.elevation_m !== elev);
  if (!others.length) missing.push(parEtage ? "variante d'un autre niveau, d'étage connu et distinct"
    : "variante d'un autre niveau, d'altitude connue et distincte");
  const humides = (st) => {
    const u = usesOf(st);
    return unionMultiple(Object.entries(spacesOf(st)).filter(([k]) => WET_USES.has(u[k])).map(([, p]) => p));
  };
  let mine = humides(c.state);
  if (estVide(mine)) missing.push("usages humides du niveau");
  if (missing.length) {
    return res(rule, NOT_EVALUABLE, null, 0.0, null, missing, ["Plans non confirmés alignés ou données "
      + "insuffisantes : aucune superposition mesurée."]);
  }
  let o = others[0];
  if (parEtage) { for (const x of others) if (Math.abs(x.floor_index - etage) < Math.abs(o.floor_index - etage)) o = x; }
  else for (const x of others) if (Math.abs(x.elevation_m - elev) < Math.abs(o.elevation_m - elev)) o = x;
  let theirs = humides(o.state);
  if (surveyOk) {
    const fo = frame(c.env, o.level_id);
    if (fo !== null && fo[0] === me[0]) {
      mine = toFrame(mine, me);
      theirs = toFrame(theirs, fo);
    }
  }
  if (estVide(theirs)) return res(rule, NOT_EVALUABLE, null, 0.0, null, ["usages humides de l'autre niveau"]);
  const ratio = aire(intersection(mine, theirs)) / aire(mine);
  const item = { id: "superposition", score: 100 * Math.min(1.0, ratio / Math.max(v.target_overlap, 1e-9)),
    overlap_ratio: pyRound(ratio, 4), other_elevation_m: parEtage ? (o.elevation_m ?? null) : o.elevation_m };
  if (parEtage) item.other_floor_index = o.floor_index; // l'étage n'est jamais présenté comme une altitude
  return finish(rule, [item], [], [], ["La superposition géométrique ne prouve pas la possibilité du raccordement."]);
}

function pro009(rule, c) {
  const v = rule.values;
  const st = c.state;
  const ev = c.evaluation;
  const uses = usesOf(st);
  const adj = {};
  for (const e of ev.links || []) {
    (adj[e.a] ||= new Set()).add(e.b);
    (adj[e.b] ||= new Set()).add(e.a);
  }
  const entr = new Set(Object.keys(ev.entrances || {}));
  const cost = (u) => {
    if (u === undefined) return null;
    if (u === BEDROOM) return v.penalty_bedroom;
    if (LIVING_LIKE.has(u)) return v.penalty_living;
    return WET_USES.has(u) ? v.penalty_wet : 0.0;
  };
  const items = [];
  const missing = [];
  let lotsSeen = 0;
  for (const unit of ev.units) {
    const members = new Set(unit.space_ids);
    if (members.size < 2) continue;
    lotsSeen += 1;
    const via = new Set((unit.access || {}).via || []);
    const start = [...members].filter((m) => entr.has(m) || [...(adj[m] || [])].some((x) => via.has(x))).sort();
    if (!start.length) {
      missing.push(`accès du lot ${unit.lot}`);
      for (const m of [...members].sort()) items.push({ id: m, lot: unit.lot, score: null });
      continue;
    }
    const dist = new Map(start.map((s) => [s, [0.0, false]]));
    const heap = new Tas();
    for (const s of start) heap.push([0.0, s]);
    while (heap.size) {
      const [d, x] = heap.pop();
      if (d > dist.get(x)[0]) continue;
      for (const y of [...(adj[x] || [])].filter((m) => members.has(m)).sort()) {
        // l'espace d'entrée est lui aussi traversé pour rejoindre les autres pièces
        const cx = cost(uses[x]);
        const nd = d + (cx || 0.0);
        const unk = dist.get(x)[1] || cx === null;
        if (!dist.has(y) || nd < dist.get(y)[0]) {
          dist.set(y, [nd, unk]);
          heap.push([nd, y]);
        }
      }
    }
    const startSet = new Set(start);
    for (const m of [...members].filter((x) => !startSet.has(x)).sort()) {
      if (!dist.has(m)) {
        missing.push("passages (ouvertures) du lot");
        items.push({ id: m, lot: unit.lot, score: null, reason: "inaccessible par un passage connu" });
      } else if (dist.get(m)[1] || !(m in uses)) {
        missing.push("usages des pièces du lot");
        items.push({ id: m, lot: unit.lot, score: null, reason: "usage inconnu sur le trajet" });
      } else {
        items.push({ id: m, lot: unit.lot, use: uses[m], traversal_penalty: dist.get(m)[0],
          score: Math.max(0.0, 100 - dist.get(m)[0]) });
      }
    }
  }
  if (!lotsSeen) return res(rule, NOT_EVALUABLE, null, 0.0, null, null, ["Aucun lot de plusieurs espaces : sans objet."]);
  return finish(rule, items, missing, ["Passages EXPLICITES uniquement (adjacence ≠ passage) ; trajet de moindre "
    + "pénalité depuis l'entrée du lot. Mesure la DISTRIBUTION ; la surface des circulations relève de PRO-004."]);
}

function cibleConfort(params, typo) {
  const cf = params.comfort || {};
  const k = typo === "T4+" ? ("T4_PLUS" in cf ? "T4_PLUS" : "T4+") : typo;
  const defauts = { T1: 18, T2: 30, T3: 45, "T4+": 60 };
  return cf[k] ?? defauts[typo];
}

function pro010(rule, c) {
  const v = rule.values;
  const uses = usesOf(c.state);
  const g = spacesOf(c.state);
  const items = [];
  const missing = [];
  const ratios = [];
  for (const unit of c.evaluation.units) {
    const mem = unit.space_ids;
    if (mem.some((m) => !(m in uses))) {
      missing.push(`usages des espaces du lot ${unit.lot}`);
      items.push({ id: unit.lot, score: null, reason: "typologie non déterminable sans usages" });
      continue;
    }
    const beds = mem.filter((m) => uses[m] === BEDROOM).length;
    const living = mem.filter((m) => LIVING_LIKE.has(uses[m])).length;
    if (!living && !beds) {
      items.push({ id: unit.lot, score: 0.0, reason: "aucune pièce principale (séjour ou chambre)" });
      continue;
    }
    const n = living ? 1 + beds : beds;
    const typo = n === 1 ? "T1" : n === 2 ? "T2" : n === 3 ? "T3" : "T4+";
    const target = cibleConfort(c.env.params, typo);
    const area = unit.area_m2;
    const tol = v.tolerance_pct / 100;
    const lotPart = area >= target ? 100.0 : Math.max(0.0, 100 * (1 - (target - area) / Math.max(target * tol, 1e-9)));
    const princ = mem.filter((m) => PRINCIPAL.has(uses[m]));
    const okr = princ.filter((m) => aire(g[m]) >= (uses[m] === BEDROOM ? v.bedroom_min_m2 : v.living_min_m2));
    const roomPart = 100 * okr.length / princ.length;
    ratios.push(area / target);
    items.push({ id: unit.lot, typology_from_uses: typo, typology_from_engine: unit.typology, area_m2: area,
      comfort_target_m2: target, rooms_below_design_min: uniquesTries(princ.filter((m) => !okr.includes(m))),
      score: 0.7 * lotPart + 0.3 * roomPart });
  }
  if (!items.length) return res(rule, NOT_EVALUABLE, null, 0.0, null, ["lots"]);
  let cv = null;
  if (ratios.length > 1) {
    const m = pySum(ratios) / ratios.length;
    cv = pyRound(Math.sqrt(pySum(ratios.map((r) => (r - m) ** 2)) / ratios.length) / m, 4);
  }
  return finish(rule, items, missing, ["Seuils de CONFORT du projet (jamais réglementaires) ; typologie déduite des usages, "
    + "pas de la seule surface."], null, null, null, { distribution_cv: cv });
}

export const EVALUATORS = {
  "PRO-001": pro001, "PRO-002": pro002, "PRO-003": pro003, "PRO-004": pro004, "PRO-005": pro005,
  "PRO-006": pro006, "PRO-007": pro007, "PRO-008": pro008, "PRO-009": pro009, "PRO-010": pro010,
};

/**
 * Évalue les règles (issues de effective()) dans le contexte { state, evaluation, env, others }.
 * Ordre du résultat : priorité puis identifiant.
 */
export function evaluate(ctx, rules) {
  const c = { others: [], ...ctx };
  const tri = [...rules].sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return tri.map((r) => {
    if (!r.enabled) return res(r, DISABLED, null, 0.0, null, null, ["Règle désactivée pour ce projet."]);
    if (r.implementation !== "OPERATIONAL" || !(r.id in EVALUATORS)) {
      return res(r, NOT_EVALUABLE, null, 0.0, null, ["définition de la règle"]);
    }
    return EVALUATORS[r.id](r, c);
  });
}

/**
 * Statut final = le plus SÉVÈRE du statut technique et des règles de catégorie BLOCKING / CONDITIONAL
 * non satisfaites. Les préférences ne changent jamais le statut ; aucune note globale n'est calculée.
 */
export function combine(technicalStatus, results) {
  const unmet = results.filter((r) => r.status === NOT_SATISFIED);
  const pro = unmet.some((r) => r.category === "BLOCKING") ? "INVALIDE"
    : unmet.some((r) => r.category === "CONDITIONAL") ? "CONDITIONNEL" : "PREFAISABLE_A_CONFIRMER";
  if (!(technicalStatus in ORDER)) throw new Error(`Statut technique inconnu : ${technicalStatus}`);
  const enabled = results.filter((r) => r.status !== DISABLED);
  const counts = Object.fromEntries([PASS, NOT_SATISFIED, NOT_EVALUABLE, DISABLED]
    .map((s) => [s, results.filter((r) => r.status === s).length]));
  return {
    status: ORDER[pro] > ORDER[technicalStatus] ? pro : technicalStatus, technical_status: technicalStatus,
    pro_status: pro, counts,
    unmet_blocking: unmet.filter((r) => r.category === "BLOCKING").map((r) => r.rule_id),
    unmet_conditional: unmet.filter((r) => r.category === "CONDITIONAL").map((r) => r.rule_id),
    unmet_preferences: unmet.filter((r) => r.category === "STRONG_PREFERENCE" || r.category === "PREFERENCE").map((r) => r.rule_id),
    coverage: enabled.length ? pyRound(pySum(enabled.map((r) => r.coverage)) / enabled.length, 4) : 0.0,
    global_score: null, note: "Aucune note globale : méthode de combinaison non validée ; score du générateur inchangé.",
  };
}

/**
 * Note architecturale PROVISOIRE (arch_note de Profero Plan) : moyenne des notes évaluées pondérée par
 * (11 − priorité) ; couverture = part pondérée des règles actives réellement évaluées.
 */
export function archNote(results) {
  const act = results.filter((r) => r.status !== DISABLED);
  const ev = act.filter((r) => r.score !== null);
  const w = (r) => 11 - r.priority;
  const sw = (l) => l.reduce((s, r) => s + w(r), 0);
  const note = ev.length ? pyRound(pySum(ev.map((r) => w(r) * r.score)) / sw(ev), 2) : null;
  const cov = act.length ? pyRound(pySum(act.map((r) => w(r) * r.coverage)) / sw(act), 4) : 0.0;
  return {
    note, coverage: cov, provisional: true,
    passed: act.filter((r) => r.status === PASS).map((r) => r.rule_id),
    failed: act.filter((r) => r.status === NOT_SATISFIED).map((r) => r.rule_id),
    not_evaluable: act.filter((r) => r.status === NOT_EVALUABLE).map((r) => r.rule_id),
    method: "moyenne pondérée (11 − priorité) des règles évaluées — provisoire, distincte du score géométrique",
  };
}
