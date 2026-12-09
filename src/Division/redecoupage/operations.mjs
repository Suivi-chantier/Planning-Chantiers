// Transformations géométriques TRANSACTIONNELLES du redécoupage (mode B) — réécriture de
// app/redistribution/ops.py de Profero Plan.
//
// `appliquerOperation(etat, op, ctx)` renvoie un NOUVEL état (l'état d'entrée n'est jamais modifié) ou lève
// `ErreurOperation` : une opération refusée ne modifie ni l'état ni l'historique.
// Chaque transformation est contrôlée : validité des polygones, absence de chevauchement, conservation des
// surfaces, éléments verrouillés, et moteur de règles (ctx.regles) : un verdict FAIL est refusé ; pour une
// intervention sur un mur EXISTANT, un verdict UNKNOWN est aussi refusé (l'absence d'information n'est
// pas une autorisation). Module pur.

import {
  aire, centroide, decouper, difference, distance, enveloppeConvexe, estValide, estVide, intersecte, intersection,
  longueur, rectangleMinimal, tampon, translater, unionMultiple, contientAvecTolerance,
} from "../geometrie/geometrie.mjs";
import { pyFixed } from "../regles/pyCompat.mjs";
import { USE_LABELS, USE_STATUSES } from "../regles/proReferentiel.mjs";
import {
  AREA_EPS, MIN_SPACE_M2, NARROW_M, ajouterCirculation, ajouterEspace, bande, cloner, geometriesParId, gj, largeurMin,
  poly, polygoneDe, rid, surfaces,
} from "./etat.mjs";

export const CONNECT_M = 0.35;

export class ErreurOperation extends Error {
  constructor(code, message, refs = null, details = null) {
    super(message);
    this.name = "ErreurOperation";
    this.code = code;
    this.refs = refs ?? [];
    this.details = details ?? null;
  }
}

const erreur = (code, message, refs = null, details = null) => {
  throw new ErreurOperation(code, message, refs, details);
};
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const trie = (l) => [...l].sort(cmp);
const ligne = (coords) => ({ type: "LineString", coordinates: coords });
const point = (x, y) => ({ type: "Point", coordinates: [x, y] });
/** Composantes d'une géométrie (`getattr(g, "geoms", [g])`). */
function composantes(g) {
  if (g.type === "GeometryCollection") return g.geometries;
  if (g.type.startsWith("Multi")) return g.coordinates.map((c) => ({ type: g.type.slice(5), coordinates: c }));
  return [g];
}
const ensemble = (x) => (x instanceof Set ? x : new Set(x ?? []));
const croise = (a, b) => a.some((x) => b.has(x));

/**
 * Contexte : { regles(action) -> verdict du moteur de règles, walls { id: { footprint, locked } },
 * locked_sources (Set), allow_partitions }.
 */
export function contexteOperation({ regles, walls = {}, locked_sources = new Set(), allow_partitions = true }) {
  return { regles, walls, locked_sources: ensemble(locked_sources), allow_partitions };
}

// ------------------------------------------------------------------------------------------ outils

/** Corde de `p` portée par la droite (a, b) et contenant le milieu du tracé (prolongement aux parois). */
function corde(p, a, b) {
  if (a[0] === b[0] && a[1] === b[1] && a.length === b.length) erreur("PARTITION_DEGENERATE", "Tracé de cloison de longueur nulle.");
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  const k = 1000.0 / Math.max((dx * dx + dy * dy) ** 0.5, 1e-9);
  const mid = [(ax + bx) / 2, (ay + by) / 2];
  const long = ligne([[mid[0] - dx * k, mid[1] - dy * k], [mid[0] + dx * k, mid[1] + dy * k]]);
  const inter = intersection(p, long);
  const parts = composantes(inter).filter((g) => g.type === "LineString" && longueur(g) > 0);
  if (!parts.length) erreur("PARTITION_OUTSIDE", "La cloison ne traverse pas l'espace choisi.");
  let meilleur = parts[0];
  let dMin = distance(meilleur, point(...mid));
  for (const g of parts.slice(1)) {
    const d = distance(g, point(...mid));
    if (d < dMin) {
      dMin = d;
      meilleur = g;
    }
  }
  return meilleur;
}

/** Prolonge un segment de `e` à chaque extrémité (paroi oblique : extrémité un peu à l'intérieur). */
function prolonger(ln, e) {
  const c = ln.coordinates;
  const [x1, y1] = c[0];
  const [x2, y2] = c[c.length - 1];
  const n = Math.max(longueur(ln), 1e-12);
  const dx = ((x2 - x1) / n) * e;
  const dy = ((y2 - y1) / n) * e;
  return ligne([[x1 - dx, y1 - dy], [x2 + dx, y2 + dy]]);
}

function espaceSous(st, pt) {
  for (const [sid, s] of Object.entries(st.spaces)) if (contientAvecTolerance(poly(s.polygon), point(...pt))) return sid;
  return null;
}

function controlerEspace(p, quoi) {
  if (estVide(p) || aire(p) < MIN_SPACE_M2) {
    erreur("RESIDUAL_SPACE", `${quoi} : espace résiduel de ${pyFixed(aire(p), 2)} m² (< ${MIN_SPACE_M2} m²) refusé.`);
  }
  if (p.type !== "Polygon" || !estValide(p)) erreur("GEOMETRY_INVALID", `${quoi} : géométrie invalide ou fragmentée.`);
  const w = largeurMin(p);
  if (w < NARROW_M) {
    return [{ code: "NARROW_SPACE", severity: "OPTIMIZABLE", message: `${quoi} : espace étroit (${pyFixed(w, 2)} m) — usage à vérifier.` }];
  }
  return [];
}

function regles(ctx, action, geometry = null, target = null, structurel = false) {
  const res = ctx.regles({ action, geometry, target_stable_id: target });
  if (res.verdict === "FAIL") {
    erreur("RULE_BLOCKING", res.blocking.map((e) => e.explanation).join("; "), res.blocking.flatMap((e) => e.refs ?? []), res);
  }
  if (structurel && res.verdict === "UNKNOWN") {
    erreur("RULE_UNKNOWN", `Information insuffisante : ${res.unknowns.map((e) => e.explanation).join("; ")} (l'absence d'information n'est pas une autorisation).`, [], res);
  }
  return res.evaluations.filter((e) => e.status === "CONDITIONAL" || e.status === "UNKNOWN").map((e) => ({
    code: e.rule_id, severity: e.status, message: e.explanation, required_validation: e.required_validation ?? null,
  }));
}

/** Espaces adjacents de chaque cloison recalculés ; porte d'une cloison disparue retirée et signalée. */
function rafraichir(st) {
  const geoms = geometriesParId(st);
  for (const p of Object.values(st.partitions)) {
    const fp = poly(p.footprint);
    p.adjacent = trie(Object.keys(geoms).filter((k) => distance(geoms[k], fp) <= 1e-6));
  }
  const out = [];
  for (const did of trie(Object.keys(st.doors))) {
    const d = st.doors[did];
    if (d.kind !== "IN_NEW_PARTITION") continue;
    const l = ligne(d.line);
    const host = trie(Object.keys(st.partitions)).find((k) => intersecte(poly(st.partitions[k].footprint), l)) ?? null;
    if (host === null) {
      delete st.doors[did];
      out.push({ code: "DOOR_REMOVED", severity: "OPTIMIZABLE", refs: [did],
        message: "Porte projetée retirée : la cloison qui la portait a été déplacée ou supprimée." });
    } else d.wall_ref = host;
  }
  return out;
}

function conserver(avant, apres, ajout = 0.0) {
  if (Math.abs(apres.total_m2 - (avant.total_m2 + ajout)) > Math.max(AREA_EPS, 1e-9 * avant.total_m2) * 10) {
    erreur("AREA_NOT_CONSERVED", `Bilan de surfaces non conservé (${pyFixed(apres.total_m2, 6)} ≠ ${pyFixed(avant.total_m2 + ajout, 6)} m²).`);
  }
}

/** Aucun chevauchement entre espaces, circulations et cloisons (_no_overlap). */
export function sansChevauchement(st) {
  const items = [...Object.entries(geometriesParId(st)),
    ...Object.entries(st.partitions).map(([k, p]) => [k, poly(p.footprint)])];
  for (let i = 0; i < items.length; i += 1) {
    const [a, ga] = items[i];
    for (let j = i + 1; j < items.length; j += 1) {
      const [b, gb] = items[j];
      if (intersecte(ga, gb) && aire(intersection(ga, gb)) > AREA_EPS) erreur("OVERLAP", `Chevauchement entre ${a} et ${b}.`, [a, b]);
    }
  }
}

// ------------------------------------------------------------------------------------------ opérations

function scinder(st, ctx, sid, a, b, epaisseur, origine = "SPLIT") {
  const s = st.spaces[sid] ?? erreur("NOT_FOUND", `Espace ${sid} introuvable.`);
  if (croise(s.source_ids, ctx.locked_sources) || (st.use_locked ?? []).includes(sid)) {
    erreur("LOCKED", "Espace verrouillé (élément ou usage) : découpe interdite.", [sid]);
  }
  if (!ctx.allow_partitions) erreur("TIER_FORBIDS", "La gamme de travaux choisie n'autorise pas de nouvelles cloisons.");
  const p = poly(s.polygon);
  const ch = corde(p, a, b);
  const axe = ch.coordinates.map((c) => [c[0], c[1]]);
  const issues = regles(ctx, "ADD_PARTITION", { type: "LineString", coordinates: axe });
  const morceaux = decouper(p, prolonger(ch, 1e-3)).geometries.filter((g) => aire(g) > AREA_EPS);
  if (morceaux.length !== 2) erreur("SPLIT_FAILED", "La cloison ne sépare pas l'espace en deux parties.");
  const fp = intersection(bande(axe, epaisseur), p);
  const moities = morceaux.map((g) => difference(g, fp));
  for (const h of moities) issues.push(...controlerEspace(h, "Nouvel espace"));
  delete st.spaces[sid];
  const nouveaux = moities.map((h) => ajouterEspace(st, h, origine, [...s.source_ids], s.confirmed));
  const lot = st.assignments[sid] ?? null;
  delete st.assignments[sid];
  const usage = st.uses[sid] ?? null;
  delete st.uses[sid];
  if (st.use_status) delete st.use_status[sid];
  for (const n of nouveaux) {
    if (lot) st.assignments[n] = lot;
    if (usage) {
      st.uses[n] = usage;
      (st.use_status ??= {})[n] = "PROPOSED"; // nouvelle pièce : usage à reconfirmer
    }
  }
  const pid = rid("pa", ch);
  st.partitions[pid] = { axis: axe, footprint: gj(fp), area_m2: aire(fp), thickness_m: epaisseur, height_m: null,
    status: "CREATED", kind: "SPLIT", adjacent: [], locked: false };
  return { issues, nouveaux, retires: [sid], pid };
}

const projeter = (pt, ux, uy) => pt[0] * ux + pt[1] * uy;

/** Axe de découpe : 'x', 'y', ou 'auto' = grand côté du rectangle englobant minimal (_cut_axis). */
export function axeDeCoupe(p, orientation) {
  if (orientation === "x") return [1.0, 0.0];
  if (orientation === "y") return [0.0, 1.0];
  const c = rectangleMinimal(p).coordinates[0];
  const e1 = [c[1][0] - c[0][0], c[1][1] - c[0][1]];
  const e2 = [c[2][0] - c[1][0], c[2][1] - c[1][1]];
  const e = e1[0] ** 2 + e1[1] ** 2 >= e2[0] ** 2 + e2[1] ** 2 ? e1 : e2;
  const n = (e[0] ** 2 + e[1] ** 2) ** 0.5;
  let ux = e[0] / n;
  let uy = e[1] / n;
  if (ux < -1e-12 || (Math.abs(ux) <= 1e-12 && uy < 0)) { // sens déterministe
    ux = -ux;
    uy = -uy;
  }
  return [ux, uy];
}

/** Position m de la droite {x·u = m} telle que la partie {x·u ≤ m} ait l'aire `cible` (dichotomie). */
function coupeEgaleSurface(p, ux, uy, cible) {
  const proj = p.coordinates[0].map(([x, y]) => x * ux + y * uy);
  let lo = Math.min(...proj);
  let hi = Math.max(...proj);
  const base = lo - 1.0;
  for (let i = 0; i < 80; i += 1) {
    const m = (lo + hi) / 2;
    const moitie = polygoneDe([[ux * base - uy * 1e4, uy * base + ux * 1e4], [ux * m - uy * 1e4, uy * m + ux * 1e4],
      [ux * m + uy * 1e4, uy * m - ux * 1e4], [ux * base + uy * 1e4, uy * base - ux * 1e4]]);
    if (aire(intersection(p, moitie)) < cible) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

function fusionnerDeChaqueCote(st, ctx, pid) {
  const p = st.partitions[pid] ?? erreur("NOT_FOUND", `Cloison ${pid} introuvable.`);
  if (p.locked) erreur("LOCKED", "Cloison verrouillée.", [pid]);
  if (p.kind !== "SPLIT") erreur("NOT_SUPPORTED", "Cloison de circulation : annulez la création de la circulation.", [pid]);
  const fp = poly(p.footprint);
  const adj = p.adjacent.filter((k) => k in st.spaces);
  if (adj.length !== 2) erreur("TOPOLOGY", "Cette cloison ne sépare pas exactement deux espaces.", [pid]);
  const [a, b] = adj.map((k) => st.spaces[k]);
  const fusion = unionMultiple([poly(a.polygon), poly(b.polygon), fp]);
  if (fusion.type !== "Polygon") erreur("TOPOLOGY", "Fusion impossible : espaces non contigus.", adj);
  if (croise(adj, new Set(st.use_locked ?? []))) erreur("LOCKED", "Usage verrouillé : fusion interdite.", adj);
  const lots = new Set(adj.map((k) => st.assignments[k] ?? null));
  lots.delete(null);
  const usages = new Set(adj.map((k) => st.uses[k] ?? null));
  for (const k of adj) if (st.use_status) delete st.use_status[k];
  for (const k of adj) {
    delete st.spaces[k];
    delete st.assignments[k];
    delete st.uses[k];
  }
  delete st.partitions[pid];
  const nid = ajouterEspace(st, fusion, "MERGE", trie(new Set([...a.source_ids, ...b.source_ids])), a.confirmed && b.confirmed);
  if (lots.size === 1) st.assignments[nid] = [...lots][0];
  if (usages.size === 1 && !usages.has(null)) st.uses[nid] = [...usages][0];
  return { fusion, nid, adj };
}

/**
 * Applique une opération (split_space, split_even, move_partition, delete_partition, remove_wall,
 * merge_spaces, create_circulation, add_door, delete_door, assign, set_use, lock_use, review_uses,
 * confirm_uses, apply_uses). Renvoie { state, issues, created, removed } ou lève ErreurOperation.
 */
export function appliquerOperation(etat, op, ctx) {
  const st = cloner(etat);
  const avant = surfaces(st);
  const t = Number(op.thickness_m || st.params.partition_thickness_m);
  const kind = op.op ?? null;
  let issues = [];
  let created = [];
  let removed = [];
  let ajout = 0.0;

  if (kind === "split_space") {
    const [a, b] = op.line;
    const sid = op.space_id || espaceSous(st, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
      || erreur("NOT_FOUND", "Aucun espace sous le tracé de la cloison.");
    const r = scinder(st, ctx, sid, a, b, t);
    issues = r.issues;
    created = [...r.nouveaux, r.pid];
    removed = r.retires;
  } else if (kind === "split_even") {
    const sid = op.space_id;
    const k = Math.trunc(Number(op.parts ?? 2));
    if (![2, 3, 4].includes(k)) erreur("BAD_OPERATION", "Nombre de parts : 2 à 4.");
    const s = st.spaces[sid] ?? erreur("NOT_FOUND", `Espace ${sid} introuvable.`);
    const [ux, uy] = axeDeCoupe(poly(s.polygon), op.orientation ?? "auto");
    let cur = sid;
    for (let i = 1; i < k; i += 1) {
      const rem = poly(st.spaces[cur].polygon);
      const m = coupeEgaleSurface(rem, ux, uy, aire(rem) / (k - i + 1));
      const a = [ux * m + uy, uy * m - ux];
      const b = [ux * m - uy, uy * m + ux];
      const r = scinder(st, ctx, cur, a, b, t);
      issues.push(...r.issues);
      created.push(r.pid);
      const [pres, loin] = [...r.nouveaux].sort((x, y) => projeter(centroide(poly(st.spaces[x].polygon)), ux, uy)
        - projeter(centroide(poly(st.spaces[y].polygon)), ux, uy));
      created.push(pres);
      cur = loin;
    }
    created.push(cur);
    removed = [sid];
  } else if (kind === "move_partition") {
    const pid = op.partition_id;
    const p = st.partitions[pid] ?? erreur("NOT_FOUND", `Cloison ${pid} introuvable.`);
    const d = Number(op.offset_m);
    const [[x1, y1], [x2, y2]] = p.axis;
    const ln = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5;
    let nx = -(y2 - y1) / ln;
    let ny = (x2 - x1) / ln;
    if (nx < -1e-12 || (Math.abs(nx) <= 1e-12 && ny < 0)) { // convention : décalage positif vers +x (ou +y)
      nx = -nx;
      ny = -ny;
    }
    const axeDeplace = translater(ligne(p.axis), nx * d, ny * d);
    const lots = Object.fromEntries(p.adjacent.map((k) => [k, st.assignments[k] ?? null]));
    const cote = [];
    for (const k of p.adjacent) {
      if (!(k in st.spaces)) continue;
      const c = centroide(poly(st.spaces[k].polygon));
      cote.push([k, (c[0] - x1) * nx + (c[1] - y1) * ny]);
    }
    const { nid, adj } = fusionnerDeChaqueCote(st, ctx, pid);
    const [a, b] = axeDeplace.coordinates.map((c) => [c[0], c[1]]);
    const r = scinder(st, ctx, nid, a, b, t, "SPLIT");
    st.partitions[r.pid].status = "MOVED";
    for (const porte of Object.values(st.doors)) { // les portes portées par la cloison la suivent
      if (porte.wall_ref === pid) {
        porte.line = porte.line.map(([x, y]) => [x + nx * d, y + ny * d]);
        porte.wall_ref = r.pid;
      }
    }
    for (const n of r.nouveaux) { // chaque côté garde son lot
      const g = centroide(poly(st.spaces[n].polygon));
      const sgn = (g[0] - x1) * nx + (g[1] - y1) * ny;
      const src = cote.find(([, v]) => (v > 0) === (sgn > 0))?.[0] ?? null;
      delete st.assignments[n];
      if (src && lots[src]) st.assignments[n] = lots[src];
    }
    issues = r.issues;
    created = [...r.nouveaux, r.pid];
    removed = [pid, ...adj];
  } else if (kind === "delete_partition") {
    const { nid, adj } = fusionnerDeChaqueCote(st, ctx, op.partition_id);
    created = [nid];
    removed = [op.partition_id, ...adj];
  } else if (kind === "remove_wall") {
    const wid = op.wall_id;
    const w = ctx.walls[wid] ?? erreur("NOT_FOUND", `Mur ${wid} introuvable.`);
    if (st.removed_walls.includes(wid)) erreur("ALREADY_REMOVED", "Mur déjà supprimé dans cette variante.");
    issues = regles(ctx, "REMOVE_WALL", null, wid, true);
    const fp = w.footprint;
    const pres = Object.keys(st.spaces).filter((k) => distance(poly(st.spaces[k].polygon), fp) <= 1e-3);
    if (pres.length !== 2) erreur("TOPOLOGY", `Le mur doit séparer exactement deux espaces (${pres.length} trouvé(s)).`, pres);
    if (croise(pres, new Set(st.use_locked ?? []))) erreur("LOCKED", "Usage verrouillé : fusion interdite.", pres);
    const [sa, sb] = pres.map((k) => st.spaces[k]);
    const ga = poly(sa.polygon);
    const gb = poly(sb.polygon);
    const entre = intersection(fp, enveloppeConvexe(unionMultiple([ga, gb])));
    const fusion = tampon(unionMultiple([ga, gb, entre]), 0);
    if (fusion.type !== "Polygon") erreur("TOPOLOGY", "Fusion impossible au travers de ce mur.", pres);
    ajout = aire(fusion) - aire(ga) - aire(gb);
    const lots = new Set(pres.map((k) => st.assignments[k] ?? null));
    lots.delete(null);
    for (const k of pres) {
      delete st.spaces[k];
      delete st.assignments[k];
      delete st.uses[k];
      if (st.use_status) delete st.use_status[k];
    }
    const nid = ajouterEspace(st, fusion, "MERGE", trie(new Set([...sa.source_ids, ...sb.source_ids])), sa.confirmed && sb.confirmed);
    if (lots.size === 1) st.assignments[nid] = [...lots][0];
    st.removed_walls.push(wid);
    st.params.added_m2 = (st.params.added_m2 ?? 0.0) + ajout;
    created = [nid];
    removed = [wid, ...pres];
  } else if (kind === "merge_spaces") {
    if ((op.space_ids ?? []).length !== 2) erreur("BAD_OPERATION", "Fusion : exactement deux espaces.");
    const [a, b] = op.space_ids;
    const partagee = Object.keys(st.partitions).filter((k) => st.partitions[k].adjacent.includes(a) && st.partitions[k].adjacent.includes(b));
    if (partagee.length) return appliquerOperation(etat, { op: "delete_partition", partition_id: partagee[0] }, ctx);
    for (const [wid, w] of Object.entries(ctx.walls)) {
      if (st.removed_walls.includes(wid)) continue;
      const ga = poly(st.spaces[a].polygon);
      const gb = poly(st.spaces[b].polygon);
      if (distance(ga, w.footprint) <= 1e-3 && distance(gb, w.footprint) <= 1e-3) {
        return appliquerOperation(etat, { op: "remove_wall", wall_id: wid }, ctx);
      }
    }
    erreur("NO_SEPARATION", "Aucune cloison ni mur identifié entre ces deux espaces : fusion impossible.", [a, b]);
  } else if (kind === "create_circulation") {
    const c = polygoneDe(op.polygon && !Array.isArray(op.polygon) ? op.polygon.coordinates[0] : op.polygon);
    if (!estValide(c) || aire(c) < MIN_SPACE_M2) erreur("GEOMETRY_INVALID", "Circulation invalide ou trop petite.");
    const hotes = {};
    for (const [k, s] of Object.entries(st.spaces)) {
      const g = poly(s.polygon);
      if (aire(intersection(g, c)) > AREA_EPS) hotes[k] = g;
    }
    const cles = Object.keys(hotes);
    if (!cles.length) erreur("OUTSIDE", "La circulation doit être tracée dans des espaces existants.");
    if (aire(difference(c, unionMultiple(Object.values(hotes)))) > 1e-4) {
      erreur("CROSSES_WALL", "La circulation déborde des espaces (elle traverserait un mur) : refusée.");
    }
    if (cles.some((k) => croise(st.spaces[k].source_ids, ctx.locked_sources) || (st.use_locked ?? []).includes(k))) {
      erreur("LOCKED", "Espace verrouillé : création de circulation interdite.", cles);
    }
    issues.push(...regles(ctx, "ADD_PARTITION", { type: "LineString", coordinates: c.coordinates[0].map((x) => [x[0], x[1]]) }));
    const sep = tampon(c, t, { jointure: "mitre" }); // cloisons de séparation, prises côté privatif
    for (const k of cles) {
      const g = hotes[k];
      const s = st.spaces[k];
      delete st.spaces[k];
      const lot = st.assignments[k] ?? null;
      delete st.assignments[k];
      delete st.uses[k];
      if (st.use_status) delete st.use_status[k];
      const reste = difference(g, sep);
      const mur = difference(intersection(g, sep), c);
      const parts = composantes(reste).filter((x) => aire(x) > AREA_EPS);
      for (const x of parts) {
        issues.push(...controlerEspace(x, "Espace restant"));
        const nid = ajouterEspace(st, x, "CIRCULATION_REMAINDER", s.source_ids, s.confirmed);
        created.push(nid);
        if (lot) st.assignments[nid] = lot;
      }
      if (aire(mur) > AREA_EPS) {
        const pid = rid("pc", mur);
        st.partitions[pid] = { axis: null, footprint: gj(mur), area_m2: aire(mur), thickness_m: t, height_m: null,
          status: "CREATED", kind: "CIRCULATION_BOUNDARY", adjacent: [], locked: false };
        created.push(pid);
      }
      removed.push(k);
    }
    const cid = ajouterCirculation(st, c, op.origin ?? "USER", trie(cles));
    created.push(cid);
    const w = st.circulations[cid].width_m;
    if (w < 0.9) {
      issues.push({ code: "CIRCULATION_WIDTH", severity: "CONDITIONAL",
        message: `Largeur de circulation ${pyFixed(w, 2)} m (< 0,90 m) : à vérifier (accessibilité, sécurité incendie).` });
    } else {
      issues.push({ code: "CIRCULATION_WIDTH_UNVERIFIED", severity: "UNKNOWN",
        message: "Largeur réglementaire de la circulation non vérifiée (selon usage et effectif)." });
    }
  } else if (kind === "add_door") {
    const l = ligne(op.line);
    const geoms = geometriesParId(st);
    const bouts = Object.keys(geoms).filter((k) => distance(geoms[k], l) <= CONNECT_M);
    const traversees = Object.keys(st.partitions).filter((k) => intersecte(poly(st.partitions[k].footprint), l));
    let kindPorte;
    let wallRef;
    if (traversees.length) {
      kindPorte = "IN_NEW_PARTITION";
      wallRef = traversees[0];
      issues.push({ code: "DOOR_IN_NEW_PARTITION", severity: "OPTIMIZABLE", message: "Porte intégrée à une cloison créée." });
    } else {
      wallRef = Object.keys(ctx.walls).find((wid) => !st.removed_walls.includes(wid) && intersecte(ctx.walls[wid].footprint, l)) ?? null;
      if (!wallRef) erreur("NO_SEPARATION", "La porte ne traverse ni cloison créée ni mur identifié.");
      issues.push(...regles(ctx, "OPEN_WALL", { type: "LineString", coordinates: op.line }, wallRef, true));
      kindPorte = "IN_EXISTING_WALL";
    }
    if (bouts.length < 2) erreur("DOOR_NOT_CONNECTING", "La porte doit relier deux espaces.");
    const did = rid("do", l);
    st.doors[did] = { line: op.line, kind: kindPorte, wall_ref: wallRef, width_m: Number(op.width_m || 0.9) };
    created = [did];
  } else if (kind === "delete_door") {
    const did = op.door_id || "";
    if (!(did in st.doors)) erreur("NOT_FOUND", "Porte projetée introuvable.");
    delete st.doors[did];
    removed = [did];
  } else if (kind === "assign") {
    const sid = op.space_id;
    if (!(sid in st.spaces)) erreur("NOT_FOUND", `Espace ${sid} introuvable.`);
    if (op.lot) st.assignments[sid] = String(op.lot).slice(0, 20);
    else delete st.assignments[sid];
  } else if (kind === "set_use") {
    const sid = op.space_id || "";
    if (!(sid in st.spaces)) erreur("NOT_FOUND", "Espace introuvable.");
    if ((st.use_locked ?? []).includes(sid)) erreur("LOCKED", "Usage verrouillé : déverrouillez-le avant de le modifier.", [sid]);
    const usage = String(op.use || "").toUpperCase() || null;
    const statut = op.status || "PROJECTED_CONFIRMED";
    if (usage !== null && !(usage in USE_LABELS)) erreur("BAD_OPERATION", `Usage inconnu : ${usage}.`);
    if (!USE_STATUSES.includes(statut)) erreur("BAD_OPERATION", `Statut d'usage inconnu : ${statut}.`);
    if (st.use_review) delete st.use_review[sid];
    if (usage) {
      st.uses[sid] = usage;
      (st.use_status ??= {})[sid] = statut;
    } else { // « Inconnu » : aucun usage enregistré
      delete st.uses[sid];
      if (st.use_status) delete st.use_status[sid];
    }
  } else if (kind === "lock_use") {
    const sid = op.space_id || "";
    if (!(sid in st.spaces)) erreur("NOT_FOUND", "Espace introuvable.");
    const verrous = new Set(st.use_locked ?? []);
    if (op.locked ?? true) {
      if (!st.uses[sid]) erreur("BAD_OPERATION", "Aucun usage à verrouiller.", [sid]);
      verrous.add(sid);
    } else verrous.delete(sid);
    st.use_locked = trie(verrous);
  } else if (kind === "review_uses") {
    const ids = op.space_ids?.length ? op.space_ids : trie(Object.keys(st.use_review ?? {}));
    for (const sid of ids) if (st.use_review) delete st.use_review[sid];
  } else if (kind === "confirm_uses") {
    const ids = op.space_ids?.length ? op.space_ids : trie(Object.keys(st.uses));
    for (const sid of ids) if ((st.use_status ?? {})[sid] === "PROPOSED") st.use_status[sid] = "PROJECTED_CONFIRMED";
  } else if (kind === "apply_uses") {
    for (const [sid, usage] of Object.entries(op.uses ?? {}).sort((x, y) => cmp(x[0], y[0]))) {
      if (!(sid in st.spaces) || (st.use_locked ?? []).includes(sid)) continue;
      if (usage && !(String(usage).toUpperCase() in USE_LABELS)) erreur("BAD_OPERATION", `Usage inconnu : ${usage}.`);
      if (usage) {
        st.uses[sid] = String(usage).toUpperCase();
        (st.use_status ??= {})[sid] = op.status || "PROPOSED";
      } else {
        delete st.uses[sid];
        if (st.use_status) delete st.use_status[sid];
      }
    }
  } else {
    erreur("BAD_OPERATION", `Opération inconnue : ${kind === null ? "None" : kind}`);
  }

  issues.push(...rafraichir(st));
  sansChevauchement(st);
  conserver(avant, surfaces(st), ajout);
  return { state: st, issues, created, removed };
}
