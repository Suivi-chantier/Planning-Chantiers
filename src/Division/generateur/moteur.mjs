// Générateur de découpes 3A (regroupement de pièces existantes) — réécriture de app/generator/engine.py
// de Profero Plan : préparation → candidats → sélection (solveur exact) → scénarios contrôlés → classement.
// Module pur : aucun accès au DOM, au réseau ni à la base ; utilisable dans un Web Worker.
//
// Statuts : INVALIDE (au moins un bloquant, écarté et listé dans les diagnostics), CONDITIONNEL, au mieux
// PREFAISABLE_A_CONFIRMER. UNKNOWN n'est jamais PASS. Le plan source n'est jamais modifié.

import { aire, centroide, distance, intersection, polygonesDe, unionMultiple } from "../geometrie/geometrie.mjs";
import { wallStatus } from "../regles/moteurRegles.mjs";
import { pyFixed, pyRound, pyStr, pySum } from "../regles/pyCompat.mjs";
import { sha256Hex, uuid5 } from "./hachage.mjs";
import { constatsHauteurs } from "./hauteurs.mjs";
import { confortDe, constat, GENERATOR_VERSION, normaliserParametres, normaliserPoids } from "./modele.mjs";
import { preparer } from "./preparation.mjs";
import { candidats } from "./recherche.mjs";
import { noter } from "./score.mjs";
import { NOEUDS_PAR_SECONDE, resoudre } from "./solveur.mjs";

export const NS = "6f1c2b1e-7c3e-4c55-9a51-2f0f6b0d3a10";
export const AREA_EPS = 1e-6;

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Empreinte d'un scénario : sha256 des ensembles de pièces triés + communs, 24 caractères. */
export function empreinte(units, commons) {
  const cle = `${units.map((c) => c.rooms.join(",")).sort(cmp).join("|")}#${[...commons].sort(cmp).join(",")}`;
  return sha256Hex(cle).slice(0, 24);
}

/** Pénalités des passages projetés (indice de liaison → pénalité). */
function penalitesLiaisons(inp) {
  const m = new Map();
  inp.connections.forEach((c, i) => {
    if (c.kind === "PLANNED") m.set(i, { FAIL: 10 ** 6, CONDITIONAL: 1500, UNKNOWN: 2000 }[c.rule_verdict ?? ""] ?? 800);
  });
  return m;
}

// Données d'un lot candidat qui ne dépendent pas du scénario (union des pièces, contrôles, réserves) :
// calculées une fois par candidat (départage des égalités : de nombreux scénarios partagent leurs lots).
const CACHE_LOTS = new WeakMap();
const CACHE_PAIRES = new WeakMap();

function donneesLot(inp, plan, params, tier, c) {
  let d = CACHE_LOTS.get(c);
  if (d) return d;
  const rooms = inp.rooms;
  const g = unionMultiple(c.rooms.map((r) => inp.polygons[r]));
  const ct = centroide(g);
  const issues = [];
  const mods = [];
  const penaltyKeys = [];
  for (const k of c.planned) {
    const conn = inp.connections[k];
    const ws = conn.wall_stable_id ? wallStatus(plan, conn.wall_stable_id) : "UNKNOWN";
    const sev = conn.rule_verdict === "CONDITIONAL" ? "CONDITIONAL" : "UNKNOWN";
    const iss = [constat("PASSAGE_TO_CREATE", sev, `Passage à créer entre pièces (mur ${ws.toLowerCase()}) : verdict des règles ${pyStr(conn.rule_verdict)}.`,
      conn.ref ? [conn.ref.stable_id] : [], "R04/R05", "Étude structure si mur porteur ou inconnu")];
    mods.push({ kind: "CREATE_PASSAGE", target_stable_id: conn.wall_stable_id, connection_ref: conn.ref ? conn.ref.stable_id : null,
      verdict: conn.rule_verdict || "UNKNOWN", issues: iss });
    penaltyKeys.push({ penalty_key: ws === "BEARING" || ws === "NON_BEARING" ? ws : "UNKNOWN" });
    issues.push(...iss);
  }
  const apres = []; // réserves écrites après l'accès
  const unconf = c.rooms.filter((r) => !rooms[r].confirmed);
  if (unconf.length) apres.push(constat("ROOM_UNCONFIRMED", "UNKNOWN", `${unconf.length} pièce(s) non confirmée(s).`, unconf));
  const heights = c.rooms.map((r) => rooms[r].ceiling_height_m);
  const knownH = !heights.some((h) => h === null);
  const vol = knownH ? pySum(c.rooms.map((r) => rooms[r].area_m2 * rooms[r].ceiling_height_m)) : null;
  for (const x of constatsHauteurs(plan, g, c.area, vol, knownH ? Math.min(...heights) : null)) {
    apres.push(constat(x.code, x.severity, x.message, x.refs, x.rule_id, x.required_validation));
  }
  const principal = c.rooms.filter((r) => rooms[r].area_m2 >= params.comfort.principal_room_m2);
  const lights = principal.map((r) => rooms[r].has_window);
  const light = lights.every((x) => x === null) ? null : lights.filter((x) => x).length / lights.length;
  if (light === null) apres.push(constat("LIGHT_UNKNOWN", "UNKNOWN", "Éclairement naturel des pièces principales inconnu.", principal, "R09"));
  else if (light === 0) {
    apres.push(constat("NO_KNOWN_WINDOW", "CONDITIONAL", "Aucune fenêtre connue dans les pièces principales.", principal, "R09", "Vérifier les baies existantes"));
  }
  let dist;
  if (inp.stacks.length) {
    dist = Math.min(...inp.stacks.map(([, sg]) => distance(g, sg)));
    if (dist > tier.max_drain_distance_m) {
      apres.push(constat("STACK_FAR", "CONDITIONAL", `Chute EU/EV à ${pyFixed(dist, 1)} m (> ${pyStr(tier.max_drain_distance_m)} m) : évacuation à étudier.`,
        null, "R07", "Étude du cheminement et des pentes"));
    }
    const ids = new Set(inp.stacks.map(([k]) => k));
    const zs = Object.entries(plan.constraints).filter(([k]) => ids.has(k)).map(([, c2]) => c2.values?.z_m ?? null);
    if (zs.every((z) => z === null)) apres.push(constat("SLOPE_UNKNOWN", "UNKNOWN", "Altitude des chutes inconnue : pente non vérifiable.", null, "R07"));
  } else {
    dist = Infinity;
    apres.push(constat("STACK_UNKNOWN", "UNKNOWN", "Aucune chute EU/EV connue : raccordement indéterminé.", null, "R07"));
  }
  d = {
    g, cle: [pyRound(ct[0], 3), pyRound(ct[1], 3)], geometry: geometrieDe(g), issues, apres, mods, penaltyKeys,
    metric: { area: c.area, comfort: confortDe(params.comfort, c.typology), light, typology: c.typology, principal: c.principal, stack_d: dist },
  };
  CACHE_LOTS.set(c, d);
  return d;
}

/** MultiPolygon d'une union déjà calculée (union_geometry). */
function geometrieDe(u) {
  return { type: "MultiPolygon", coordinates: polygonesDe(u).map((anneaux) => [anneaux[0].map((x) => [x[0], x[1]])]) };
}

/** Deux lots se chevauchent-ils de plus de AREA_EPS ? (calcul exact seulement si deux pièces se recouvrent) */
function chevauchement(inp, a, b, ga, gb) {
  let paires = CACHE_PAIRES.get(inp);
  if (!paires) CACHE_PAIRES.set(inp, (paires = new Map()));
  let recouvre = false;
  for (const r of a.rooms) {
    for (const q of b.rooms) {
      const k = r < q ? `${r}|${q}` : `${q}|${r}`;
      if (!paires.has(k)) paires.set(k, aire(intersection(inp.polygons[r], inp.polygons[q])) > 0);
      if (paires.get(k)) recouvre = true;
    }
  }
  return recouvre && aire(intersection(ga, gb)) > AREA_EPS;
}

/** Construction et contrôle d'un scénario (engine._build). */
export function construireScenario(inp, plan, params, tier, weights, fp, s) {
  const rooms = inp.rooms;
  const lots = new Map(s.units.map((c) => [c, donneesLot(inp, plan, params, tier, c)]));
  const unitsC = [...s.units].sort((a, b) => lots.get(a).cle[0] - lots.get(b).cle[0] || lots.get(a).cle[1] - lots.get(b).cle[1]);
  const autoCommon = s.auto_common;
  const designated = Object.keys(rooms).filter((k) => rooms[k].status === "COMMON").sort(cmp);
  // ----- contrôles géométriques : pas de pièce partagée, pas de chevauchement
  const vu = new Set();
  for (const c of unitsC) {
    if (c.rooms.some((r) => vu.has(r))) throw new Error("pièce affectée à deux lots");
    c.rooms.forEach((r) => vu.add(r));
  }
  for (let i = 0; i < unitsC.length; i += 1) {
    for (let j = i + 1; j < unitsC.length; j += 1) {
      if (chevauchement(inp, unitsC[i], unitsC[j], lots.get(unitsC[i]).g, lots.get(unitsC[j]).g)) throw new Error("lots chevauchants");
    }
  }
  const scenIssues = [];
  if (inp.report.launch.mode === "PROVISIONAL") {
    scenIssues.push(constat("PROVISIONAL", "UNKNOWN", "Exploration provisoire : données manquantes ou non confirmées (voir rapport de préparation) ; aucune conclusion de faisabilité définitive."));
  }
  const allMods = [];
  const penaltyKeys = [];
  const units = [];
  const metrics = [];
  const serves = {};
  for (const r of [...designated, ...autoCommon]) serves[r] = [];
  unitsC.forEach((c, idx) => {
    const d = lots.get(c);
    const label = idx < 26 ? String.fromCharCode(65 + idx) : `L${idx + 1}`;
    const sid = uuid5(NS, `${fp}:${c.rooms.join(",")}`);
    const mods = structuredClone(d.mods);
    const issues = [...structuredClone(d.issues)];
    penaltyKeys.push(...d.penaltyKeys);
    let access;
    if (c.direct) {
      const ents = inp.entrances.filter((e) => c.rooms.includes(e.room_stable_id));
      access = { mode: "DIRECT", via: [], refs: ents.map((e) => e.constraint_ref.stable_id) };
    } else {
      const via = c.via_designated.length ? [...c.via_designated] : c.via_auto.filter((r) => autoCommon.includes(r));
      access = { mode: "VIA_COMMON", via: via.slice(0, 1), refs: [] };
      for (const r of via.slice(0, 1)) (serves[r] ??= []).push(sid);
    }
    if (!access.refs.length && !access.via.length) throw new Error("lot sans accès");
    issues.push(...structuredClone(d.apres));
    const sev = new Set(issues.map((i) => i.severity));
    const state = sev.has("BLOCKING") ? "INVALID" : sev.has("CONDITIONAL") ? "CONDITIONAL" : sev.has("UNKNOWN") ? "PROVISIONAL" : "PREFEASIBLE_TO_CONFIRM";
    units.push({
      stable_id: sid, label: `Lot ${label}`, level_id: inp.level.level_id, typology: c.typology,
      geometry: structuredClone(d.geometry), area_m2: pyRound(c.area, 6),
      rooms: c.rooms.map((r) => ({ existing_room_stable_id: r, area_m2: rooms[r].area_m2, principal_candidate: rooms[r].area_m2 >= params.comfort.principal_room_m2 })),
      access, constraint_refs: c.rooms.map((r) => ({ stable_id: r, type: "ROOM", role: "ROOM" })), modifications: mods, issues, validation_state: state,
    });
    allMods.push(...mods);
    metrics.push(d.metric);
  });
  const circulations = [];
  for (const r of [...designated, ...autoCommon]) {
    const isAuto = autoCommon.includes(r);
    if (isAuto) {
      const m = { kind: "CHANGE_USE_TO_COMMON", target_stable_id: r, connection_ref: null, verdict: "CONDITIONAL", issues: [
        constat("CHANGE_USE_TO_COMMON", "CONDITIONAL", "Pièce transformée en circulation commune.", [r], null, "Règlement de copropriété / répartition des parties communes")] };
      allMods.push(m);
      scenIssues.push(...m.issues);
      penaltyKeys.push({ penalty_key: "COMMON" });
    }
    circulations.push({ room_stable_id: r, area_m2: rooms[r].area_m2, origin: isAuto ? "AUTO" : "DESIGNATED", serves: serves[r] ?? [] });
  }
  const used = new Set([...unitsC.flatMap((c) => c.rooms), ...designated, ...autoCommon]);
  const unassigned = Object.keys(rooms).sort(cmp).filter((k) => !used.has(k)).map((k) => ({
    room_stable_id: k, area_m2: rooms[k].area_m2,
    reason: rooms[k].reason || (rooms[k].status === "ASSIGNABLE" ? "aucun lot accessible et conforme aux paramètres" : rooms[k].status),
  }));
  // Bilan sur les surfaces EXACTES (les surfaces affichées des lots sont arrondies à 6 décimales).
  const privee = pySum(unitsC.map((c) => c.area));
  const commune = pySum(circulations.map((c) => c.area_m2));
  const unas = pySum(unassigned.map((u) => u.area_m2));
  if (Math.abs(privee + commune + unas - inp.total_rooms_area) > Math.max(AREA_EPS, 1e-9 * inp.total_rooms_area)) {
    throw new Error("bilan de surfaces non conservé");
  }
  const surfaces = { rooms_total_m2: pyRound(inp.total_rooms_area, 6), private_m2: pyRound(privee, 6),
    common_m2: pyRound(commune, 6), unassigned_m2: pyRound(unas, 6) };
  if (inp.envelope_area) {
    surfaces.envelope_m2 = pyRound(inp.envelope_area, 6);
    surfaces.outside_rooms_m2 = pyRound(inp.envelope_area - inp.total_rooms_area, 6);
  }
  const every = [...scenIssues, ...units.flatMap((u) => u.issues)];
  const blocking = every.filter((i) => i.severity === "BLOCKING");
  const reserves = every.filter((i) => i.severity === "CONDITIONAL" || i.severity === "UNKNOWN");
  const status = blocking.length ? "INVALIDE" : reserves.length ? "CONDITIONNEL" : "PREFAISABLE_A_CONFIRMER";
  const score = noter(metrics, inp.total_rooms_area, privee, inp.stacks.length > 0, tier.max_drain_distance_m, penaltyKeys,
    reserves.filter((i) => i.severity === "CONDITIONAL").length, weights);
  return {
    fingerprint: fp, rank: 0, label: "", status, provisional: Boolean(scenIssues.length && scenIssues[0].code === "PROVISIONAL"),
    n_units: units.length, units, circulations, unassigned, surfaces, modifications: allMods, issues: scenIssues, blocking, reserves, score,
  };
}

function pourquoiAucun(inp, diag, params) {
  const out = [];
  if (!inp.entrances.length) out.push("Aucune entrée ni porte extérieure confirmée : aucun lot ne peut être accessible.");
  if (!inp.connections.some((c) => c.kind === "KNOWN" && c.usable)) {
    out.push("Aucun passage connu entre pièces : un lot ne peut regrouper plusieurs pièces que par une liaison explicite (porte intérieure confirmée ou passage projeté soumis aux règles).");
  }
  if (diag.candidates_valid === 0) {
    const rej = Object.entries(diag.candidates_rejected).map(([k, v]) => `${k} (${v})`).join(", ");
    out.push(`Aucun lot candidat valide (${diag.candidates_enumerated} ensembles de pièces examinés ; rejets : ${rej || "—"}).`);
  } else {
    const target = params.n_units ? `${params.n_units} lot(s)` : `${params.n_min} à ${params.n_max} lots`;
    out.push(`${diag.candidates_valid} lot(s) candidat(s) valides, mais aucune combinaison de ${target} disjoints et accessibles.`);
  }
  if (diag.designated_common_unserved.length) out.push("Circulation(s) désignée(s) non reliée(s) à une entrée.");
  out.push("Pistes (à consentir explicitement) : réduire le nombre de lots, renseigner les passages et entrées existants, abaisser les seuils de confort, élargir les typologies ou la gamme de travaux.");
  return out;
}

const cleClassement = (x) => [-x.score.total, x.reserves.length, x.fingerprint];
const cmpCles = (a, b) => {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
};

/**
 * Lance le générateur 3A (engine.run). Entrées : plan = { objects, constraints } (jamais modifié),
 * level (BuildingLevel), status ({ available_for_generator, technically_validated }), params (paramètres,
 * valeurs par défaut appliquées), tier (paramètres de la gamme), weights (poids du score).
 * Renvoie le GenerationRun de Profero Plan : { generator_version, params, level, status
 * (COMPLETED | NO_SOLUTION | REFUSED), exhaustive, scenarios, diagnostics, preparation }.
 */
export function generer(plan, level, status, paramsBruts, tier, weightsBruts) {
  const params = normaliserParametres(paramsBruts);
  const weights = normaliserPoids(weightsBruts ?? {});
  const inp = preparer(plan, level, status, params, tier);
  const base = { generator_version: GENERATOR_VERSION, params, level };
  if (inp.report.blockers.length) {
    return { ...base, status: "REFUSED", exhaustive: true, scenarios: [],
      diagnostics: { reasons: inp.report.blockers.map((b) => b.message) }, preparation: inp.report };
  }
  const { cands, auto, diag, capped } = candidats(inp, params);
  const connPenalty = penalitesLiaisons(inp);
  const assignable = diag.assignable_rooms;
  const ns = params.n_units ? [params.n_units] : [];
  if (!params.n_units) for (let n = params.n_min; n <= Math.min(params.n_max, Math.max(assignable, 1)); n += 1) ns.push(n);
  let exhaustive = !capped;
  const pool = new Map();
  const perN = {};
  const construire = (fp, s) => construireScenario(inp, plan, params, tier, weights, fp, s);
  // départage d'un groupe à égalité : clé du classement final (décision de François du 09/12/2026)
  const classer = (s) => {
    const fp = empreinte(s.units, s.auto_common);
    const sc = construire(fp, s);
    return [sc.blocking.length ? 1 : 0, -sc.score.total, sc.reserves.length, fp];
  };
  let noeuds = 0;
  // limite déterministe : time_limit_s × NOEUDS_PAR_SECONDE unités de travail, partagées entre les nombres de lots
  const budget = Math.max(1, Math.round((params.time_limit_s * NOEUDS_PAR_SECONDE) / Math.max(1, ns.length)));
  for (const n of ns) {
    const r = resoudre(inp, params, cands, auto, n, params.max_scenarios, connPenalty, classer, budget);
    noeuds += r.noeuds;
    exhaustive = exhaustive && r.exhaustive;
    perN[n] = r.solutions.length;
    for (const s of r.solutions) {
      const fp = empreinte(s.units, s.auto_common);
      if (!pool.has(fp)) pool.set(fp, s);
    }
  }
  let built = [];
  const rejected = [];
  for (const fp of [...pool.keys()].sort(cmp)) {
    const sc = construire(fp, pool.get(fp));
    (sc.blocking.length ? rejected : built).push(sc);
  }
  built.sort((a, b) => cmpCles(cleClassement(a), cleClassement(b)));
  if (!params.n_units) { // exploration auto : d'abord le meilleur de chaque nombre de lots (diversité)
    const firsts = new Map();
    for (const sc of built) if (!firsts.has(sc.n_units)) firsts.set(sc.n_units, sc);
    const lead = [...firsts.values()].sort((a, b) => cmpCles(cleClassement(a), cleClassement(b)));
    built = [...lead, ...built.filter((sc) => !lead.includes(sc))];
  }
  built = built.slice(0, params.max_scenarios);
  built.forEach((sc, i) => { sc.rank = i + 1; sc.label = `Scénario ${i + 1}`; });
  Object.assign(diag, {
    solutions_per_n: perN, explored_n: ns, scenarios_found: pool.size,
    scenarios_rejected_blocking: rejected.map((r) => ({ fingerprint: r.fingerprint, blocking: r.blocking.map((b) => b.message) })),
  });
  if (!built.length) diag.reasons = pourquoiAucun(inp, diag, params);
  return { ...base, status: built.length ? "COMPLETED" : "NO_SOLUTION", exhaustive, scenarios: built, diagnostics: diag,
    preparation: inp.report, mesures: { noeuds_explores: noeuds } };
}

/** Rapport de préparation seul (écran et bilan du relevé technique) : { level, status, ...rapport }. */
export function rapportPreparation(plan, level, status, paramsBruts, tier) {
  const params = normaliserParametres(paramsBruts);
  return { level, status, ...preparer(plan, level, status, params, tier).report };
}
