// Évaluation d'une variante redécoupée (mode B) — réécriture de app/redistribution/evaluate.py de Profero
// Plan, recalculée INTÉGRALEMENT à partir de l'état. Trois niveaux de constat, jamais confondus :
// - BLOCKING (variante INVALIDE) : chevauchement, polygone invalide, surfaces non conservées, lot non relié,
//   lot sans accès, espace interdit / réservé / commun affecté, verdict FAIL des règles, volume < 33 m³ ;
// - réserves CONDITIONAL / UNKNOWN : murs ouverts ou supprimés, passages projetés, largeur de circulation,
//   hauteurs, éclairement, réseaux ;
// - OPTIMIZABLE : surfaces perdues, espaces étroits, circulations inutiles, lots sous le seuil de confort.
// Les liaisons sont EXPLICITES : une simple proximité entre deux espaces n'est jamais un passage. Module pur.

import { aire, centroide, distance, estValide, intersection, tampon, unionMultiple } from "../geometrie/geometrie.mjs";
import { constatsHauteurs, hauteurPiece } from "../generateur/hauteurs.mjs";
import { confortDe, normaliserPoids } from "../generateur/modele.mjs";
import { geometrieUnion } from "../generateur/preparation.mjs";
import { typologie } from "../generateur/recherche.mjs";
import { noter } from "../generateur/score.mjs";
import { sha256Hex } from "../generateur/hachage.mjs";
import { pyFixed, pyRound, pyStr, pySum } from "../regles/pyCompat.mjs";
import { AREA_EPS, NARROW_M, largeurMin, poly, surfaces as bilanSurfaces } from "./etat.mjs";
import { ErreurOperation, sansChevauchement } from "./operations.mjs";

export const CONNECT_M = 0.35;
export const EVALUATOR_VERSION = "3b.1.0";
export const PARTITION_PENALTY_PER_M = 1.0; // ajustement 3B de la simplicité des travaux

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const trie = (l) => [...l].sort(cmp);

function constat(code, severity, message, refs = null, rule = null, req = null) {
  return { code, severity, message, refs: refs ?? [], rule_id: rule, required_validation: req };
}

/** Comparaison de tuples Python (nombres puis chaînes). */
function cmpTuples(a, b) {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

function plusProches(geom, noeuds, k) {
  const zone = tampon(geom, CONNECT_M);
  const pres = [];
  for (const [n, g] of Object.entries(noeuds)) {
    const d = distance(g, geom);
    if (d <= CONNECT_M) pres.push([d, -aire(intersection(g, zone)), n]);
  }
  return pres.sort(cmpTuples).slice(0, k).map((x) => x[2]);
}

/** Arêtes EXPLICITES [a, b, { source, kind, ... }] et entrées par espace. */
function graphe(state, env, noeuds) {
  const aretes = [];
  for (const lk of env.links) {
    const n = plusProches(lk.geom, noeuds, 2);
    if (n.length === 2) aretes.push([n[0], n[1], { source: lk.id, kind: lk.kind, verdict: lk.verdict, wall: lk.wall }]);
  }
  for (const did of trie(Object.keys(state.doors))) {
    const d = state.doors[did];
    const n = plusProches({ type: "LineString", coordinates: d.line }, noeuds, 2);
    if (n.length === 2) aretes.push([n[0], n[1], { source: did, kind: `PROJECTED_${d.kind}`, wall: d.wall_ref }]);
  }
  const entr = {};
  for (const e of env.entrances) {
    const n = plusProches(e.geom, noeuds, 1);
    if (n.length) (entr[n[0]] ??= []).push(e.id);
  }
  return { aretes, entr };
}

/** Empreinte d'une variante (lots, espaces, circulations, communs, portes, murs supprimés), 24 caractères. */
export function empreinteVariante(state) {
  const lots = new Map();
  for (const [sid, lot] of Object.entries(state.assignments)) {
    if (!lots.has(lot)) lots.set(lot, []);
    lots.get(lot).push(sid);
  }
  let cle = trie([...lots.values()].map((v) => trie(v).join(","))).join("|");
  cle += `#${trie(Object.keys(state.spaces)).join(",")}#${trie(Object.keys(state.circulations)).join(",")}`;
  cle += `#${trie(Object.keys(state.uses).filter((k) => state.uses[k] === "CIRCULATION")).join(",")}`;
  cle += `#${trie(Object.keys(state.doors)).join(",")}#${trie(state.removed_walls).join(",")}`;
  return sha256Hex(cle).slice(0, 24);
}

function hauteur(env, sources) {
  const hs = sources.map((s) => hauteurPiece(env.plan, s, env.level.ceiling_height_m ?? null));
  return !hs.length || hs.some((h) => h === null || h === undefined) ? null : Math.min(...hs);
}

function classer(res, ref, quoi, bloquants, reserves, structurel) {
  if (res.verdict === "FAIL") {
    for (const e of res.blocking) bloquants.push(constat(e.rule_id, "BLOCKING", `${quoi} : ${e.explanation}`, [ref], e.rule_id));
    return;
  }
  if (structurel && res.verdict === "UNKNOWN") {
    bloquants.push(constat("RULE_UNKNOWN", "BLOCKING", `${quoi} : information insuffisante (l'absence d'information n'est pas une autorisation).`, [ref]));
  }
  for (const e of res.evaluations) {
    if (e.status === "CONDITIONAL" || e.status === "UNKNOWN") {
      reserves.push(constat(e.rule_id, e.status, `${quoi} : ${e.explanation}`, [ref], e.rule_id, e.required_validation ?? null));
    }
  }
}

function ajuster(sc, longueurCloisons, poids) {
  if (sc.work_simplicity !== null) sc.work_simplicity = pyRound(Math.max(0.0, sc.work_simplicity - PARTITION_PENALTY_PER_M * longueurCloisons), 2);
  const cles = Object.keys(poids);
  const tw = pySum(cles.map((k) => poids[k]));
  sc.total = pyRound(pySum(cles.map((k) => poids[k] * (sc[k] || 0.0))) / tw, 2);
  sc.details.partition_penalty = { per_m: PARTITION_PENALTY_PER_M, length_m: pyRound(longueurCloisons, 3) };
  sc.details.method = "docs/redistribution.md#score";
  return sc;
}

/** Constats identiques (même code, même message) fusionnés : références réunies. */
function dedoublonner(items) {
  const out = new Map();
  for (const i of items) {
    const k = `${i.code}\u0000${i.message}`;
    if (out.has(k)) out.get(k).refs = trie(new Set([...out.get(k).refs, ...i.refs]));
    else out.set(k, { ...i, refs: [...i.refs] });
  }
  return [...out.values()];
}

/** Évaluation complète d'un état (evaluate). poids : poids du score (ScoreWeightsIn). */
export function evaluer(state, env, poidsBruts = {}) {
  const poids = normaliserPoids(poidsBruts ?? {});
  const params = env.params;
  const tier = env.tier;
  const bloquants = [];
  const reserves = [];
  const optim = [];
  const espaces = {};
  for (const [k, s] of Object.entries(state.spaces)) espaces[k] = poly(s.polygon);
  const circIds = [...trie(Object.keys(state.circulations)), ...trie(Object.keys(espaces).filter((k) => state.uses[k] === "CIRCULATION"))];
  const noeuds = { ...espaces };
  for (const [k, c] of Object.entries(state.circulations)) noeuds[k] = poly(c.polygon);

  // ---------- intégrité géométrique
  for (const [k, g] of Object.entries(noeuds)) {
    if (g.type !== "Polygon" || !estValide(g) || aire(g) <= AREA_EPS) bloquants.push(constat("GEOMETRY_INVALID", "BLOCKING", "Polygone invalide.", [k]));
  }
  try {
    sansChevauchement(state);
  } catch (e) {
    if (!(e instanceof ErreurOperation)) throw e;
    bloquants.push(constat("OVERLAP", "BLOCKING", e.message, e.refs));
  }
  const a = bilanSurfaces(state);
  const attendu = (state.params.source_total_m2 ?? a.total_m2) + (state.params.added_m2 ?? 0.0);
  if (Math.abs(a.total_m2 - attendu) > 1e-6 * Math.max(1.0, attendu) * 10) {
    bloquants.push(constat("AREA_NOT_CONSERVED", "BLOCKING", `Bilan de surfaces non conservé (${pyFixed(a.total_m2, 4)} ≠ ${pyFixed(attendu, 4)} m²).`));
  }

  // ---------- règles sur les modifications (recalculées, jamais supposées)
  const mods = [];
  const penalites = [];
  const cleP = (ws) => (ws === "BEARING" || ws === "NON_BEARING" ? ws : "UNKNOWN");
  for (const wid of state.removed_walls) {
    const res = env.reglesFn({ action: "REMOVE_WALL", target_stable_id: wid });
    const ws = env.walls[wid]?.status ?? "UNKNOWN";
    mods.push({ kind: "REMOVE_WALL", target: wid, verdict: res.verdict, wall_status: ws });
    penalites.push({ penalty_key: cleP(ws) });
    classer(res, wid, "Suppression du mur", bloquants, reserves, true);
  }
  for (const did of trie(Object.keys(state.doors))) {
    const d = state.doors[did];
    if (d.kind === "IN_EXISTING_WALL") {
      const res = env.reglesFn({ action: "OPEN_WALL", target_stable_id: d.wall_ref, geometry: { type: "LineString", coordinates: d.line } });
      const ws = env.walls[d.wall_ref]?.status ?? "UNKNOWN";
      mods.push({ kind: "OPEN_WALL", target: d.wall_ref, door: did, verdict: res.verdict, wall_status: ws });
      penalites.push({ penalty_key: cleP(ws) });
      classer(res, did, "Ouverture dans un mur existant", bloquants, reserves, true);
    } else mods.push({ kind: "DOOR_IN_NEW_PARTITION", target: d.wall_ref, door: did, verdict: "PASS" });
  }
  let longueurCloisons = 0.0;
  for (const pid of trie(Object.keys(state.partitions))) {
    const p = state.partitions[pid];
    const fp = poly(p.footprint);
    const geom = p.axis ? { type: "LineString", coordinates: p.axis } : { type: "LineString", coordinates: fp.coordinates[0].map((c) => [c[0], c[1]]) };
    const res = env.reglesFn({ action: "ADD_PARTITION", geometry: geom });
    classer(res, pid, "Cloison créée", bloquants, reserves, false);
    const lg = aire(fp) / Math.max(p.thickness_m, 1e-6);
    longueurCloisons += lg;
    mods.push({ kind: "ADD_PARTITION", target: pid, verdict: res.verdict, length_m: pyRound(lg, 3), status: p.status });
  }
  if (Object.keys(state.partitions).length) {
    reserves.push(constat("PARTITION_HEIGHT_UNKNOWN", "UNKNOWN", "Hauteur et composition des cloisons créées non définies (acoustique, sécurité incendie entre lots à vérifier).",
      trie(Object.keys(state.partitions)), null, "Note technique cloisons / séparatifs"));
  }

  // ---------- graphe d'accès explicite
  const { aretes, entr } = graphe(state, env, noeuds);
  const adj = {};
  for (const k of Object.keys(noeuds)) adj[k] = new Set();
  for (const [x, y] of aretes) {
    adj[x].add(y);
    adj[y].add(x);
  }
  const circ = new Set(circIds);
  const desservies = new Set();
  const frontiere = trie(circIds.filter((c) => c in entr));
  const frontiereSet = frontiere; // pile
  while (frontiereSet.length) {
    const x = frontiereSet.pop();
    if (desservies.has(x)) continue;
    desservies.add(x);
    frontiereSet.push(...trie([...adj[x]].filter((y) => circ.has(y) && !desservies.has(y))));
  }
  for (const [, , e] of aretes) { // passages projetés du plan source utilisés
    if (e.kind === "PLANNED") {
      const sev = e.verdict === "CONDITIONAL" ? "CONDITIONAL" : "UNKNOWN";
      reserves.push(constat("PASSAGE_TO_CREATE", sev, `Passage projeté (verdict des règles ${pyStr(e.verdict)}).`, [e.source], "R04/R05", "Étude structure si mur porteur ou inconnu"));
    }
  }

  // ---------- lots
  const lots = new Map();
  for (const [sid, lot] of Object.entries(state.assignments)) {
    if (!(sid in espaces)) continue;
    if (!lots.has(lot)) lots.set(lot, []);
    lots.get(lot).push(sid);
  }
  const units = [];
  const metriques = [];
  const sert = {};
  for (const c of circIds) sert[c] = [];
  for (const lot of trie([...lots.keys()])) {
    const membres = trie(lots.get(lot));
    const iss = [];
    for (const m of membres) {
      const srcs = state.spaces[m].source_ids;
      if (srcs.some((s) => env.room_status[s] === "FORBIDDEN" || env.room_status[s] === "RESERVED")) {
        iss.push(constat("FORBIDDEN_ASSIGNED", "BLOCKING", "Espace situé en zone interdite ou réservée affecté à un lot.", [m]));
      }
      if (state.uses[m] === "CIRCULATION") iss.push(constat("COMMON_ASSIGNED", "BLOCKING", "Une circulation commune ne peut pas être privative.", [m]));
    }
    const ens = new Set(membres);
    const vus = new Set();
    const todo = [membres[0]];
    while (todo.length) {
      const x = todo.pop();
      if (vus.has(x)) continue;
      vus.add(x);
      todo.push(...trie([...adj[x]].filter((y) => ens.has(y) && !vus.has(y))));
    }
    if (vus.size !== ens.size) {
      iss.push(constat("LOT_NOT_CONNECTED", "BLOCKING", `Lot ${lot} : espaces non reliés par un passage (porte connue ou projetée) — la proximité n'est pas un passage.`,
        trie(membres.filter((m) => !vus.has(m)))));
    }
    const direct = trie(new Set(membres.flatMap((m) => entr[m] ?? [])));
    const via = trie(new Set(membres.flatMap((m) => [...adj[m]].filter((c) => desservies.has(c)))));
    let acces;
    if (direct.length) acces = { mode: "DIRECT", via: [], refs: direct };
    else if (via.length) {
      acces = { mode: "VIA_COMMON", via: via.slice(0, 1), refs: [] };
      sert[via[0]].push(lot);
    } else {
      acces = { mode: "NONE", via: [], refs: [] };
      iss.push(constat("NO_ACCESS", "BLOCKING", `Lot ${lot} sans accès : ni entrée, ni porte vers une circulation commune desservie.`, membres));
    }
    const g = unionMultiple(membres.map((m) => espaces[m]));
    const surface = pySum(membres.map((m) => aire(espaces[m])));
    const principal = membres.filter((m) => aire(espaces[m]) >= params.comfort.principal_room_m2).length;
    const [typo, pourquoi] = typologie(surface, principal, params);
    if (typo === null) {
      optim.push(constat("LOT_BELOW_COMFORT", "OPTIMIZABLE", `Lot ${lot} : ${pourquoi} (seuils de confort du projet, pas des minima légaux).`, membres));
    }
    const h = hauteur(env, trie(new Set(membres.flatMap((m) => state.spaces[m].source_ids))));
    for (const x of constatsHauteurs(env.plan, g, surface, h === null ? null : surface * h, h)) iss.push(x);
    const nonConf = membres.filter((m) => !state.spaces[m].confirmed);
    if (nonConf.length) iss.push(constat("ROOM_UNCONFIRMED", "UNKNOWN", `${nonConf.length} espace(s) issus de pièces non confirmées.`, nonConf));
    const princ = membres.filter((m) => aire(espaces[m]) >= params.comfort.principal_room_m2);
    const lumieres = princ.map((m) => (!env.windows.length ? null : env.windows.some((w) => distance(w.geom, espaces[m]) <= CONNECT_M)));
    const lumiere = !lumieres.length || lumieres.every((x) => x === null) ? null : lumieres.filter((x) => x).length / lumieres.length;
    if (lumiere === null) iss.push(constat("LIGHT_UNKNOWN", "UNKNOWN", "Éclairement naturel des pièces principales inconnu.", princ, "R09"));
    else if (lumiere < 1) {
      const sombres = princ.filter((m, i) => !lumieres[i]);
      iss.push(constat("NO_KNOWN_WINDOW", "CONDITIONAL", `${sombres.length} pièce(s) principale(s) sans fenêtre connue (pièce aveugle possible après redécoupage).`,
        sombres, "R09", "Vérifier les baies existantes"));
    }
    let d;
    if (env.stacks.length) {
      d = Math.min(...env.stacks.map(([, sg]) => distance(g, sg)));
      if (d > tier.max_drain_distance_m) {
        iss.push(constat("STACK_FAR", "CONDITIONAL", `Chute EU/EV à ${pyFixed(d, 1)} m (> ${pyStr(tier.max_drain_distance_m)} m).`, null, "R07", "Étude du cheminement et des pentes"));
      }
    } else {
      d = Infinity;
      iss.push(constat("STACK_UNKNOWN", "UNKNOWN", "Aucune chute EU/EV connue : raccordement indéterminé.", null, "R07"));
    }
    const sev = new Set(iss.map((i) => i.severity));
    const vstate = sev.has("BLOCKING") ? "INVALID" : sev.has("CONDITIONAL") ? "CONDITIONAL" : sev.has("UNKNOWN") ? "PROVISIONAL" : "PREFEASIBLE_TO_CONFIRM";
    const ct = centroide(g);
    units.push({ lot, label: `Lot ${lot}`, space_ids: membres, area_m2: pyRound(surface, 6), typology: typo, principal, access: acces,
      geometry: geometrieUnion(membres.map((m) => espaces[m])), centroid: [pyRound(ct[0], 3), pyRound(ct[1], 3)], issues: iss,
      validation_state: vstate });
    metriques.push({ area: surface, comfort: confortDe(params.comfort, typo || "T1"), light: lumiere, typology: typo || "—", principal, stack_d: d });
    bloquants.push(...iss.filter((i) => i.severity === "BLOCKING"));
    reserves.push(...iss.filter((i) => i.severity === "CONDITIONAL" || i.severity === "UNKNOWN"));
  }

  // ---------- circulations, surfaces perdues, espaces étroits
  const circulations = [];
  for (const c of circIds) {
    const g = noeuds[c];
    const creee = c in state.circulations;
    const w = creee ? state.circulations[c].width_m : largeurMin(g);
    circulations.push({ id: c, area_m2: pyRound(aire(g), 6), width_m: pyRound(w, 3),
      origin: creee ? "CREATED" : env.room_status[c] === "COMMON" ? "DESIGNATED" : "CONVERTED",
      served: desservies.has(c), serves: trie(new Set(sert[c])), polygon: creee ? state.circulations[c].polygon : state.spaces[c].polygon });
    if (creee && w < 0.9) {
      reserves.push(constat("CIRCULATION_WIDTH", "CONDITIONAL", `Largeur de circulation ${pyFixed(w, 2)} m (< 0,90 m) : à vérifier (accessibilité, sécurité incendie).`,
        [c], null, "Vérification réglementaire"));
    } else if (creee) {
      reserves.push(constat("CIRCULATION_WIDTH_UNVERIFIED", "UNKNOWN", "Largeur réglementaire de la circulation non vérifiée (selon usage et effectif).", [c]));
    }
    if (creee) mods.push({ kind: "CREATE_CIRCULATION", target: c, verdict: "PASS" });
    if (!desservies.has(c)) optim.push(constat("CIRCULATION_UNSERVED", "OPTIMIZABLE", "Circulation non reliée à une entrée.", [c]));
    else if (!sert[c].length && !(entr[c] ?? []).length && creee) optim.push(constat("CIRCULATION_UNUSED", "OPTIMIZABLE", "Circulation créée desservant aucun lot.", [c]));
  }
  if (mods.some((m) => m.kind === "CREATE_CIRCULATION")
    || Object.keys(espaces).some((k) => state.uses[k] === "CIRCULATION" && env.room_status[k] !== "COMMON")) {
    reserves.push(constat("CHANGE_USE_TO_COMMON", "CONDITIONAL", "Création ou extension de parties communes.", null, null,
      "Règlement de copropriété / répartition des parties communes"));
    penalites.push({ penalty_key: "COMMON" });
  }
  const affectes = new Set([...lots.values()].flat());
  const nonAffectes = trie(Object.keys(espaces)).filter((k) => !affectes.has(k) && !circ.has(k))
    .map((k) => ({ space_id: k, area_m2: pyRound(aire(espaces[k]), 6), reason: "espace non affecté (surface perdue)" }));
  if (nonAffectes.length) {
    optim.push(constat("LOST_AREA", "OPTIMIZABLE", `${nonAffectes.length} espace(s) non affecté(s) : ${pyFixed(pySum(nonAffectes.map((u) => u.area_m2)), 2)} m².`,
      nonAffectes.map((u) => u.space_id)));
  }
  for (const k of trie(Object.keys(espaces))) {
    const g = espaces[k];
    if (g.type === "Polygon" && aire(g) > AREA_EPS && largeurMin(g) < NARROW_M) {
      optim.push(constat("NARROW_SPACE", "OPTIMIZABLE", `Espace étroit (${pyFixed(largeurMin(g), 2)} m).`, [k]));
    }
  }
  if (env.preparation?.launch?.mode === "PROVISIONAL") {
    reserves.unshift(constat("PROVISIONAL", "UNKNOWN", "Données du plan source manquantes ou non confirmées : résultats provisoires, aucune conclusion de faisabilité définitive."));
  }

  const privee = pySum(units.map((u) => u.area_m2));
  const commune = pySum(circulations.map((c) => c.area_m2));
  const perdue = pySum(nonAffectes.map((u) => u.area_m2));
  const surf = { total_m2: pyRound(a.total_m2, 6), private_m2: pyRound(privee, 6), common_m2: pyRound(commune, 6),
    partitions_m2: pyRound(a.partitions_m2, 6), unassigned_m2: pyRound(perdue, 6),
    source_total_m2: pyRound(state.params.source_total_m2 ?? a.total_m2, 6), added_from_walls_m2: pyRound(state.params.added_m2 ?? 0.0, 6) };
  const status = bloquants.length ? "INVALIDE" : reserves.length ? "CONDITIONNEL" : "PREFAISABLE_A_CONFIRMER";
  let score = null;
  if (units.length) {
    const total = a.spaces_m2 + a.circulations_m2;
    const sc = noter(metriques, total, privee, env.stacks.length > 0, tier.max_drain_distance_m, penalites,
      reserves.filter((i) => i.severity === "CONDITIONAL").length, poids);
    score = ajuster(sc, longueurCloisons, poids);
  }
  const parts = Object.values(state.partitions);
  const counts = { partitions_created: parts.filter((p) => p.status === "CREATED").length,
    partitions_moved: parts.filter((p) => p.status === "MOVED").length, partitions_length_m: pyRound(longueurCloisons, 3),
    walls_removed: state.removed_walls.length, doors_projected: Object.keys(state.doors).length,
    circulations_created: Object.keys(state.circulations).length, spaces: Object.keys(espaces).length };
  const entrees = {};
  for (const k of trie(Object.keys(entr))) entrees[k] = entr[k];
  return { evaluator_version: EVALUATOR_VERSION, fingerprint: empreinteVariante(state), status, n_units: units.length, units,
    circulations, unassigned: nonAffectes, surfaces: surf, counts, modifications: mods, blocking: dedoublonner(bloquants),
    reserves: dedoublonner(reserves), optimizable: dedoublonner(optim), score,
    links: aretes.map(([x, y, e]) => ({ a: x, b: y, ...e })), entrances: entrees };
}
