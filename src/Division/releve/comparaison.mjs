// Comparaison des pièces reconstituées à un rapport de métrés de référence (ex. PDF iMapper), sans supposer
// que les identifiants correspondent — réécriture de app/importers/survey_compare.py de Profero Plan.
//
// Association : par la GÉOMÉTRIE seule (périmètre + longueurs des côtés), jamais par la surface comparée,
// par affectation optimale (coût entier, même algorithme et même départage des ex æquo qu'OR-Tools :
// affectation.mjs). La correspondance des plans est DÉDUITE des pièces associées puis contrôlée
// (bijection, cohérence). Aucun ajustement des valeurs calculées.
// Module pur : aucune base, aucune horloge.

import { distance } from "../geometrie/geometrie.mjs";
import { pyRound, pyStr, pyStrRepr, pySum } from "../regles/pyCompat.mjs";
import { affectationOptimale } from "./affectation.mjs";

export const AREA_TOL_M2 = 0.02;
export const TOTAL_TOL_M2 = 0.10;
export const LENGTH_TOL_MM = 5.0;
export const COUNT_PENALTY_MM = 10000.0;
const DUMMY = 10n ** 12n;

const memePoint = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Périmètre et longueurs des côtés (mm) d'un contour en mètres (fermé ou non). */
export function mesurer(ring) {
  const pts = memePoint(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring;
  const edges = pts.map((p, i) => distance({ type: "Point", coordinates: p }, { type: "Point", coordinates: pts[(i + 1) % pts.length] }) * 1000);
  return [pySum(edges), edges];
}

/** Appariement optimal 1D (tri) : [somme des écarts, écart max] en mm ; + pénalité d'effectif. */
function ecartCotes(a, b) {
  const sa = [...a].sort((x, y) => y - x);
  const sb = [...b].sort((x, y) => y - x);
  const n = Math.min(sa.length, sb.length);
  const diffs = [];
  for (let i = 0; i < n; i += 1) diffs.push(Math.abs(sa[i] - sb[i]));
  return [pySum(diffs) + COUNT_PENALTY_MM * Math.abs(sa.length - sb.length), diffs.length ? Math.max(...diffs) : 0.0];
}

/** Coût de signature d'une pièce mesurée m ({ perimeter_mm, edges_mm }) face à une pièce de référence r. */
export const coutSignature = (m, r) => Math.abs(m.perimeter_mm - r.perimeter_mm) + ecartCotes(m.edges_mm, r.walls_mm)[0];

const cleGroupe = (g) => (g === null || g === undefined ? "None" : String(g));
/** repr() Python d'un identifiant de plan : entier (« 13 ») ou chaîne (« 'Plan A' »). */
const reprValeur = (v) => (typeof v === "string" ? pyStrRepr(v) : pyStr(v, true));
const comparerPy = (x, y) => (x < y ? -1 : x > y ? 1 : 0);

/**
 * Comparaison. `measured` : [{ ref, group, area_m2, perimeter_mm, edges_mm }] (pièces Profero) ;
 * `reference` : [{ plan, room, area_m2, perimeter_mm, walls_mm }] (rapport de métrés).
 * Clés de plan_map : groupe Profero (« None » pour une pièce sans plan détecté, comme Profero Plan l'écrit).
 */
export function comparer(measured, reference) {
  const n = measured.length;
  const k = reference.length;
  const cost = measured.map((m) => reference.map((r) => coutSignature(m, r)));
  // matrice carrée : nœuds fictifs (coût prohibitif) pour les pièces sans correspondant
  const size = Math.max(n, k);
  const mat = [];
  for (let i = 0; i < size; i += 1) {
    const ligne = [];
    for (let j = 0; j < size; j += 1) ligne.push(i < n && j < k ? BigInt(pyRound(cost[i][j] * 10)) : DUMMY);
    mat.push(ligne);
  }
  const sol = affectationOptimale(mat);
  if (sol.statut !== "OPTIMAL") throw new Error("affectation impossible");
  const pairs = [];
  for (let i = 0; i < n; i += 1) if (sol.affectation[i] < k) pairs.push([sol.affectation[i], i]);
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const rows = [];
  for (const [j, i] of pairs) {
    const m = measured[i];
    const r = reference[j];
    const others = [];
    for (let jj = 0; jj < k; jj += 1) if (jj !== j) others.push(cost[i][jj]);
    others.sort((x, y) => x - y);
    const ad = m.area_m2 - r.area_m2;
    const edgeMax = ecartCotes(m.edges_mm, r.walls_mm)[1];
    const pd = m.perimeter_mm - r.perimeter_mm;
    const ok = Math.abs(ad) <= AREA_TOL_M2 + 1e-9 && Math.abs(pd) <= LENGTH_TOL_MM && edgeMax <= LENGTH_TOL_MM
      && m.edges_mm.length === r.walls_mm.length;
    rows.push({
      plan: r.plan, room: r.room, profero_ref: m.ref, profero_group: m.group ?? null,
      area_ref_m2: r.area_m2, area_profero_m2: m.area_m2, area_diff_m2: ad,
      area_diff_pct: (100 * ad) / r.area_m2, rounds_to_ref: pyRound(m.area_m2 + 1e-12, 2) === r.area_m2,
      perimeter_ref_mm: r.perimeter_mm, perimeter_profero_mm: m.perimeter_mm, perimeter_diff_mm: pd,
      edges_ref: r.walls_mm.length, edges_profero: m.edges_mm.length, edge_max_diff_mm: edgeMax,
      match_cost_mm: cost[i][j], next_best_cost_mm: others.length ? others[0] : null,
      status: ok ? "VALIDÉ" : "ÉCART",
    });
  }

  // correspondance des plans, déduite puis contrôlée
  const parGroupe = new Map(); // groupe -> Map(plan -> nombre), ordre d'apparition
  for (const row of rows) {
    const g = cleGroupe(row.profero_group);
    if (!parGroupe.has(g)) parGroupe.set(g, new Map());
    const c = parGroupe.get(g);
    c.set(row.plan, (c.get(row.plan) || 0) + 1);
  }
  const planMap = {};
  const planIssues = [];
  for (const g of [...parGroupe.keys()].sort(comparerPy)) {
    const c = parGroupe.get(g);
    if (c.size !== 1) {
      const repr = `{${[...c.entries()].map(([p, v]) => `${reprValeur(p)}: ${v}`).join(", ")}}`;
      planIssues.push(`Plan Profero ${g} associé à plusieurs plans de référence : ${repr}`);
    }
    let best = null;
    for (const [p, v] of c) if (best === null || v > best[1]) best = [p, v]; // most_common(1) : premier des ex æquo
    planMap[g] = best[0];
  }
  const valeurs = Object.values(planMap);
  if (new Set(valeurs).size !== valeurs.length) planIssues.push("Deux plans Profero associés au même plan de référence");
  const refPlans = [...new Set(reference.map((r) => r.plan))];
  const couverts = new Set(valeurs);
  const nonCouverts = refPlans.filter((p) => !couverts.has(p)).sort(triPlans);
  if (nonCouverts.length || [...couverts].some((p) => !refPlans.includes(p))) {
    planIssues.push(`Plans de référence non couverts : [${nonCouverts.map(reprValeur).join(", ")}]`);
  }

  const totals = [];
  for (const p of [...refPlans].sort(triPlans)) {
    const pr = rows.filter((x) => x.plan === p);
    const refSum = pySum(pr.map((x) => x.area_ref_m2));
    const pro = pySum(pr.map((x) => x.area_profero_m2));
    const g = Object.entries(planMap).find(([, v]) => v === p);
    totals.push({ plan: p, profero_group: g ? groupeDepuisCle(g[0]) : null, rooms: pr.length, area_ref_m2: refSum,
      area_profero_m2: pro, diff_m2: pro - refSum });
  }
  const refTotal = pySum(reference.map((r) => r.area_m2));
  const proTotal = pySum(measured.map((m) => m.area_m2));
  const matchedI = new Set(pairs.map(([, i]) => i));
  const matchedJ = new Set(pairs.map(([j]) => j));
  const compte = new Map();
  for (const m of measured) compte.set(m.ref, (compte.get(m.ref) || 0) + 1);
  return {
    rows, plan_map: planMap, plan_issues: planIssues, totals,
    total: { area_ref_m2: refTotal, area_profero_m2: proTotal, diff_m2: proTotal - refTotal },
    unmatched_profero: measured.filter((_, i) => !matchedI.has(i)).map((m) => m.ref),
    unmatched_reference: reference.filter((_, j) => !matchedJ.has(j)).map((r) => [r.plan, r.room]),
    duplicates_profero: [...compte.entries()].filter(([, c]) => c > 1).map(([ref]) => ref),
    criteria: { area_room_m2: AREA_TOL_M2, area_total_m2: TOTAL_TOL_M2, length_mm: LENGTH_TOL_MM },
  };
}

function triPlans(a, b) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return comparerPy(String(a), String(b));
}
const groupeDepuisCle = (g) => (g === "None" ? null : g);

/** Verdict global → [réussi ?, raisons]. */
export function verdict(res, expectedRooms, expectedPlans) {
  const reasons = [];
  if (res.rows.length !== expectedRooms || res.unmatched_profero.length || res.unmatched_reference.length) {
    reasons.push("pièces non toutes associées");
  }
  if (res.duplicates_profero.length) reasons.push("pièces dupliquées");
  if (res.plan_issues.length || Object.keys(res.plan_map).length !== expectedPlans) {
    reasons.push(`plans mal identifiés : ${res.plan_issues.join("; ")}`);
  }
  const bad = res.rows.filter((r) => r.status !== "VALIDÉ");
  if (bad.length) reasons.push(`${bad.length} pièce(s) hors tolérance`);
  if (Math.abs(res.total.diff_m2) > TOTAL_TOL_M2) reasons.push("écart global hors tolérance");
  return [!reasons.length, reasons];
}
