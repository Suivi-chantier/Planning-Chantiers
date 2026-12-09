// Lots candidats du générateur 3A (regroupement de pièces) — réécriture de la partie « candidats » de
// app/generator/search.py de Profero Plan. Module pur.
//
// 1. Graphe des pièces affectables ; arêtes = liaisons EXPLICITES utilisables (connues, ou projetées si le
//    moteur de règles ne les bloque pas). Aucune arête n'est déduite d'un simple contact.
// 2. Énumération canonique (ESU, Wernicke 2006) des sous-ensembles CONNEXES de pièces (≤ max_rooms_per_unit),
//    déterministe, plafonnée à MAX_CANDIDATES (signalement « enumeration_capped », non exhaustif).
// 3. Filtrage : accès (entrée directe, circulation désignée desservie, ou pièce convertible en circulation),
//    seuils de confort, typologies demandées, minimum légal présumé.

import { pySum } from "../regles/pyCompat.mjs";
import { confortDe, TYPOLOGY_ORDER } from "./modele.mjs";

export const MAX_CANDIDATES = 50000;
export const LEGAL_MIN_AREA_M2 = 14.0; // CCH L126-17 (division) : seuil présumé, À VALIDER JURIDIQUEMENT

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const trie = (it) => [...it].sort(cmp);

/** Graphe : pièces affectables, liaisons connues, liaisons projetées (paire → indice), voisins. */
export function graphe(inp) {
  const assignable = trie(Object.keys(inp.rooms).filter((k) => inp.rooms[k].status === "ASSIGNABLE"));
  const aset = new Set(assignable);
  const known = {};
  for (const r of Object.keys(inp.rooms)) known[r] = new Set();
  const planned = new Map(); // "a|b" (trié) → indice de la première liaison projetée
  inp.connections.forEach((c, i) => {
    if (!c.usable || c.rooms.length !== 2) return;
    const [a, b] = c.rooms;
    if (c.kind === "KNOWN") {
      known[a].add(b);
      known[b].add(a);
    } else {
      const cle = trie([a, b]).join("|");
      if (!planned.has(cle)) planned.set(cle, i);
    }
  });
  const pairs = [...planned.keys()].map((k) => k.split("|"));
  const adj = {};
  for (const r of assignable) {
    const s = new Set(known[r]);
    for (const [a, b] of pairs) {
      if (a === r && b !== r) s.add(b);
      if (b === r && a !== r) s.add(a);
    }
    adj[r] = trie([...s].filter((x) => aset.has(x)));
  }
  return { assignable, known, planned, adj };
}

/** Accès : pièces d'entrée, communs, communs desservis, pièces convertibles en circulation. */
export function acces(inp, known, allowAuto) {
  const entranceRooms = new Set(inp.entrances.map((e) => e.room_stable_id));
  const common = new Set(Object.keys(inp.rooms).filter((k) => inp.rooms[k].status === "COMMON"));
  const served = new Set();
  const frontier = trie([...common].filter((x) => entranceRooms.has(x)));
  while (frontier.length) {
    const x = frontier.pop();
    if (served.has(x)) continue;
    served.add(x);
    frontier.push(...trie([...known[x]].filter((y) => common.has(y) && !served.has(y))));
  }
  const auto = new Set();
  if (allowAuto) {
    for (const [k, r] of Object.entries(inp.rooms)) {
      if (r.status === "ASSIGNABLE" && (entranceRooms.has(k) || [...known[k]].some((y) => served.has(y)))) auto.add(k);
    }
  }
  return { entranceRooms, common, served, auto };
}

/** Énumération ESU des sous-ensembles connexes (chacun une fois, trié), plafonnée. */
export function enumerer(nodes, adj, kmax) {
  const idx = new Map(nodes.map((n, i) => [n, i]));
  const out = [];
  let capped = false;
  const extend = (sub, ext, v) => {
    if (out.length >= MAX_CANDIDATES) {
      capped = true;
      return;
    }
    out.push(trie(sub));
    if (sub.length === kmax) return;
    ext = [...ext].sort((a, b) => idx.get(a) - idx.get(b));
    const nbrSub = new Set(sub);
    for (const s of sub) for (const u of adj[s]) nbrSub.add(u);
    while (ext.length) {
      const w = ext.shift();
      const excl = adj[w].filter((u) => idx.get(u) > idx.get(v) && !nbrSub.has(u) && !ext.includes(u));
      extend([...sub, w], [...ext, ...excl], v);
      if (capped) return;
    }
  };
  for (const v of nodes) {
    extend([v], adj[v].filter((u) => idx.get(u) > idx.get(v)), v);
    if (capped) break;
  }
  return { subsets: out, capped };
}

/** Typologie prévisionnelle : min(T<pièces principales>, T<plus grand seuil de confort atteint>). */
export function typologie(area, principal, params) {
  if (principal === 0) return [null, "aucune pièce principale potentielle"];
  if (area < params.comfort.T1) return [null, "sous le seuil de confort T1"];
  const byRooms = TYPOLOGY_ORDER[Math.min(principal, 4) - 1];
  const atteints = TYPOLOGY_ORDER.filter((t) => confortDe(params.comfort, t) <= area);
  const byArea = atteints[atteints.length - 1];
  const t = TYPOLOGY_ORDER.indexOf(byArea) < TYPOLOGY_ORDER.indexOf(byRooms) ? byArea : byRooms;
  if (!params.typologies.includes(t)) return [null, `typologie ${t} non demandée`];
  return [t, null];
}

/** Connexité interne : liaisons connues d'abord, puis projetées (Kruskal déterministe). */
function liaisonsInternes(rooms, known, planned) {
  const parent = {};
  for (const r of rooms) parent[r] = r;
  const f = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const rs = new Set(rooms);
  for (const a of rooms) for (const b of trie([...known[a]].filter((x) => rs.has(x)))) parent[f(a)] = f(b);
  const used = [];
  for (const [cle, i] of [...planned.entries()].sort((x, y) => x[1] - y[1])) {
    const [a, b] = cle.split("|");
    if (rs.has(a) && rs.has(b) && f(a) !== f(b)) {
      parent[f(a)] = f(b);
      used.push(i);
    }
  }
  return new Set(rooms.map(f)).size === 1 ? used : null;
}

/** Lots candidats valides + diagnostics (search.candidates). */
export function candidats(inp, params) {
  const { assignable, known, planned, adj } = graphe(inp);
  const { entranceRooms, common, served, auto } = acces(inp, known, params.allow_auto_circulation);
  const { subsets, capped } = enumerer(assignable, adj, params.max_rooms_per_unit);
  const rejected = {};
  const rejeter = (why) => { rejected[why] = (rejected[why] ?? 0) + 1; };
  const out = [];
  for (const rooms of subsets) {
    const area = pySum(rooms.map((r) => inp.rooms[r].area_m2));
    const principal = rooms.filter((r) => inp.rooms[r].area_m2 >= params.comfort.principal_room_m2).length;
    if (area < LEGAL_MIN_AREA_M2) {
      rejeter("minimum légal présumé (14 m², à valider)");
      continue;
    }
    const [t, why] = typologie(area, principal, params);
    if (t === null) {
      rejeter(why);
      continue;
    }
    const plannedUsed = liaisonsInternes(rooms, known, planned);
    if (plannedUsed === null) {
      rejeter("non connexe");
      continue;
    }
    const rs = new Set(rooms);
    const direct = rooms.some((r) => entranceRooms.has(r));
    const neigh = new Set();
    for (const r of rooms) for (const n of known[r]) if (!rs.has(n)) neigh.add(n);
    const viaD = trie([...neigh].filter((x) => served.has(x)));
    const viaA = trie([...neigh].filter((x) => auto.has(x) && !rs.has(x)));
    if (!(direct || viaD.length || viaA.length)) {
      rejeter("sans accès connu");
      continue;
    }
    out.push({ rooms, area, principal, typology: t, direct, via_designated: viaD, via_auto: viaA, planned: plannedUsed });
  }
  const reach = new Set(out.flatMap((c) => c.rooms));
  const diag = {
    assignable_rooms: assignable.length,
    candidates_enumerated: subsets.length,
    candidates_valid: out.length,
    candidates_rejected: Object.fromEntries(trie(Object.keys(rejected)).map((k) => [k, rejected[k]])),
    enumeration_capped: capped,
    rooms_never_in_valid_unit: assignable.filter((r) => !reach.has(r)),
    designated_common_unserved: trie([...common].filter((x) => !served.has(x))),
    auto_circulation_eligible: trie(auto),
  };
  return { cands: out, auto: trie(auto), diag, capped };
}
