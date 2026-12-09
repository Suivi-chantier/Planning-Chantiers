// Préparation des données d'entrée du générateur 3A et RAPPORT DE PRÉPARATION — réécriture de
// app/generator/preparation.py de Profero Plan. Module pur (aucun accès au DOM ni à la base).
//
// Principes :
// - prérequis bloquant : géométrie du niveau validée sur l'état COURANT ; pièces valides, sans chevauchement ;
// - une liaison entre pièces n'existe que si elle est EXPLICITE (porte intérieure / passage, porte
//   extérieure, entrée, porte identifiée). Un contact entre pièces n'est jamais un passage ;
// - une liaison PROJETÉE est une modification soumise au moteur de règles (ouverture du mur traversé) ;
// - les inconnues restent inconnues : elles rendent l'exploration PROVISOIRE, sans la bloquer.

import { aire, distance, estValide, intersecte, intersection, longueur, tampon, unionMultiple, polygonesDe } from "../geometrie/geometrie.mjs";
import { forme, polygone } from "../regles/formes.mjs";
import { evaluate as evaluerAction, wallStatus } from "../regles/moteurRegles.mjs";
import { pySum } from "../regles/pyCompat.mjs";

export const CONNECT_DISTANCE_M = 0.35; // distance max entre une liaison tracée et une pièce qu'elle dessert
export const OVERLAP_TOLERANCE_M2 = 1e-4;
export const CIRCULATION_TYPES = ["CORRIDOR", "LANDING", "MANDATORY_CIRCULATION_ZONE", "STAIR"];
export const ACCESS_TYPES = ["ENTRANCE", "EXTERIOR_DOOR", "PRESERVED_ACCESS"];

const triCles = (obj) => Object.keys(obj).sort();
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Emprise d'un mur : footprint_m, sinon axe élargi de l'épaisseur (0,20 m par défaut). */
export function empriseMur(o) {
  const fp = o.properties?.footprint_m;
  return fp ? polygone(fp) : tampon(forme(o.geometry), (o.properties?.thickness_m || 0.2) / 2);
}

/**
 * Fenêtres exploitables (window_geoms) : contraintes WINDOW existantes CONFIRMÉES et fenêtres identifiées
 * du plan. Une fenêtre posée dans un mur plus épais est élargie de (épaisseur / 2 + 5 cm − 0,35 m).
 * Renvoie [{ id, geom, width_m, height_m }].
 */
export function fenetres(plan) {
  const raw = [];
  for (const k of triCles(plan.constraints)) {
    const c = plan.constraints[k];
    if (c.type === "WINDOW" && c.geometry && c.existence === "EXISTING" && c.confirmation === "CONFIRMED") {
      raw.push([k, forme(c.geometry), c.values?.width_m ?? null, c.values?.height_m ?? null]);
    }
  }
  for (const k of triCles(plan.objects)) {
    const o = plan.objects[k];
    if (o.element_type === "WINDOW" && o.classification === "IDENTIFIED") raw.push([k, forme(o.geometry), null, null]);
  }
  const murs = Object.values(plan.objects).filter((o) => o.element_type === "WALL" && o.properties?.footprint_m)
    .map((o) => [o.properties.thickness_m, polygone(o.properties.footprint_m)]);
  return raw.map(([id, g, w, h]) => {
    const t = Math.max(0.0, ...murs.filter(([, fp]) => intersecte(fp, g)).map(([th]) => th || 0.0));
    const extra = t / 2 + 0.05 - CONNECT_DISTANCE_M;
    return { id, geom: extra > 0 ? tampon(g, extra) : g, width_m: w, height_m: h };
  });
}

/** Pièces à CONNECT_DISTANCE_M au plus d'une liaison : distance, puis surface recouverte, puis identifiant. */
function piecesProches(g, polygons, k) {
  const zone = tampon(g, CONNECT_DISTANCE_M);
  const near = [];
  for (const [sid, p] of Object.entries(polygons)) {
    const d = distance(p, g);
    if (d <= CONNECT_DISTANCE_M) near.push([d, -aire(intersection(p, zone)), sid]);
  }
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1] || cmp(a[2], b[2]));
  return near.slice(0, k).map((x) => x[2]);
}

/** Mur traversé par une liaison (plus grande longueur ou surface d'intersection ; premier à égalité). */
export function murTraverse(plan, g) {
  let best = null;
  for (const [sid, o] of Object.entries(plan.objects)) {
    if (o.element_type !== "WALL") continue;
    const wg = empriseMur(o);
    if (intersecte(wg, g)) {
      const inter = g.type === "LineString" ? longueur(intersection(wg, g)) : aire(intersection(wg, g));
      if (best === null || inter > best[0]) best = [inter, sid];
    }
  }
  return best ? best[1] : null;
}

const ref = (stable_id, type, role) => ({ stable_id, type, role });

/** Pièces fermées du plan : { id: polygone }. */
export function polygonesPieces(plan) {
  const out = {};
  for (const [k, o] of Object.entries(plan.objects)) {
    if (o.element_type === "ROOM" && o.kind === "POLYGON") out[k] = polygone(o.geometry.coordinates[0]);
  }
  return out;
}

/**
 * Préparation (prepare) : entrée du générateur + rapport de préparation.
 * plan = { objects, constraints } (état COURANT, jamais modifié) ; level = niveau (BuildingLevel) ;
 * status = { available_for_generator, technically_validated } ; params = paramètres normalisés ;
 * tier = paramètres de la gamme. Renvoie { level, rooms, polygons, connections, entrances, stacks,
 * total_rooms_area, envelope_area, report }.
 */
export function preparer(plan, level, status, params, tier) {
  const blockers = [];
  const uncertainties = [];
  if (!status?.available_for_generator) {
    blockers.push({ code: "GEOMETRY_NOT_VALIDATED", message: "La géométrie du niveau doit être validée sur sa version courante." });
  }
  const polygons = polygonesPieces(plan);
  const roomIds = Object.keys(polygons);
  const invalid = roomIds.filter((k) => !estValide(polygons[k]) || aire(polygons[k]) <= 0);
  if (!roomIds.length) blockers.push({ code: "NO_ROOMS", message: "Aucune pièce fermée sur ce niveau." });
  if (invalid.length) blockers.push({ code: "ROOM_INVALID", message: `${invalid.length} pièce(s) invalide(s).`, refs: invalid });
  const keys = [...roomIds].sort();
  const overlaps = [];
  for (let i = 0; i < keys.length; i += 1) {
    for (let j = i + 1; j < keys.length; j += 1) {
      const a = polygons[keys[i]];
      const b = polygons[keys[j]];
      if (intersecte(a, b) && aire(intersection(a, b)) > OVERLAP_TOLERANCE_M2) overlaps.push([keys[i], keys[j]]);
    }
  }
  if (overlaps.length) {
    blockers.push({ code: "ROOMS_OVERLAP", message: `${overlaps.length} paire(s) de pièces se chevauchent.`,
      refs: [...new Set(overlaps.flat())].sort() });
  }

  // ---------- statut des pièces (circulations désignées, zones interdites/réservées, verrous, conservées)
  const rooms = {};
  const cons = plan.constraints;
  const consTries = triCles(cons);
  const windows = fenetres(plan).map((w) => w.geom);
  for (const sid of keys) {
    const o = plan.objects[sid];
    const p = polygons[sid];
    const ap = aire(p);
    let statusR = "ASSIGNABLE";
    let reason = null;
    for (const csid of consTries) {
      const c = cons[csid];
      if (!c.geometry || c.geometry.type !== "Polygon") continue;
      const pertinent = c.type === "FORBIDDEN_ZONE" || c.type === "RESERVED_ZONE" || c.type === "INACCESSIBLE_ZONE"
        || CIRCULATION_TYPES.includes(c.type);
      if (!pertinent) continue;
      const share = ap ? aire(intersection(p, forme(c.geometry))) / ap : 0;
      if (c.type === "FORBIDDEN_ZONE" && share > 0.01) {
        statusR = "FORBIDDEN";
        reason = `zone interdite ${csid.slice(0, 8)}`;
        break;
      }
      if (c.type === "RESERVED_ZONE" && share > 0.5) {
        statusR = "RESERVED";
        reason = `zone réservée ${csid.slice(0, 8)}`;
      } else if (c.type === "INACCESSIBLE_ZONE" && c.confirmation === "CONFIRMED" && share > 0.5) {
        statusR = "RESERVED";
        reason = `zone relevée inaccessible ${csid.slice(0, 8)}`;
      } else if (CIRCULATION_TYPES.includes(c.type) && share > 0.5 && statusR === "ASSIGNABLE") {
        statusR = "COMMON";
        reason = `circulation désignée (${c.type})`;
      }
    }
    if (statusR === "ASSIGNABLE" && o.locked) {
      statusR = "LOCKED";
      reason = "pièce verrouillée : conservée en l'état";
    }
    if (statusR === "ASSIGNABLE" && params.preserve.includes(sid)) {
      statusR = "PRESERVED";
      reason = "à conserver (demande utilisateur)";
    }
    const hc = Object.values(cons).find((c) => c.type === "CEILING_HEIGHT" && c.target_stable_id === sid && c.confirmation === "CONFIRMED");
    const h = hc ? (hc.values?.height_m ?? null) : null;
    const hasWin = windows.some((w) => distance(w, p) <= CONNECT_DISTANCE_M) ? true : (windows.length ? false : null);
    rooms[sid] = {
      stable_id: sid, layer: o.layer, area_m2: o.area_m2, confirmed: o.classification === "IDENTIFIED", status: statusR,
      reason, has_window: hasWin, ceiling_height_m: h !== null ? h : (level.ceiling_height_m ?? null),
    };
  }

  // ---------- liaisons explicites
  const connections = [];
  const entrances = [];
  const ignored = [];
  for (const csid of consTries) {
    const c = cons[csid];
    if (!(c.type === "INTERIOR_DOOR" || ACCESS_TYPES.includes(c.type)) || !c.geometry) continue;
    const g = forme(c.geometry);
    const known = c.existence === "EXISTING" && c.confirmation === "CONFIRMED";
    const planned = c.existence === "PLANNED";
    if (c.type === "INTERIOR_DOOR") {
      const near = piecesProches(g, polygons, 2);
      if (near.length < 2) {
        ignored.push({ ref: csid, reason: "passage ne reliant pas deux pièces" });
        continue;
      }
      const r = ref(csid, c.type, "ACCESS");
      if (known) {
        connections.push({ ref: r, object_stable_id: null, rooms: [...near].sort(), kind: "KNOWN", wall_stable_id: null,
          rule_verdict: null, usable: true, reason: null });
      } else if (planned) {
        const wall = murTraverse(plan, g);
        const res = wall ? evaluerAction(plan, { action: "OPEN_WALL", target_stable_id: wall, geometry: c.geometry }, tier) : null;
        const verdict = res ? res.verdict : "UNKNOWN";
        connections.push({ ref: r, object_stable_id: null, rooms: [...near].sort(), kind: "PLANNED", wall_stable_id: wall,
          rule_verdict: verdict, usable: verdict !== "FAIL",
          reason: verdict !== "FAIL" ? null : (res ? res.blocking.map((b) => b.explanation).join("; ") : null) });
      } else {
        ignored.push({ ref: csid, reason: "passage d'existence inconnue ou non confirmé : non utilisé" });
      }
    } else {
      const near = piecesProches(g, polygons, 1);
      if (!near.length) ignored.push({ ref: csid, reason: "accès éloigné de toute pièce" });
      else if (known || (c.type === "PRESERVED_ACCESS" && c.confirmation === "CONFIRMED")) {
        entrances.push({ constraint_ref: ref(csid, c.type, "ACCESS"), room_stable_id: near[0] });
      } else ignored.push({ ref: csid, reason: "accès projeté ou non confirmé : non exploité en 3A" });
    }
  }
  for (const sid of triCles(plan.objects)) { // portes identifiées (blocs DXF confirmés)
    const o = plan.objects[sid];
    if (o.element_type !== "DOOR" || o.classification !== "IDENTIFIED") continue;
    const near = piecesProches(tampon(forme(o.geometry), 0.05), polygons, 2);
    if (near.length === 2) {
      connections.push({ ref: null, object_stable_id: sid, rooms: [...near].sort(), kind: "KNOWN", wall_stable_id: null,
        rule_verdict: null, usable: true, reason: null });
    } else if (near.length === 1) {
      entrances.push({ constraint_ref: ref(sid, "DOOR", "ACCESS"), room_stable_id: near[0] });
    }
  }
  const stacks = consTries.filter((k) => cons[k].type === "SOIL_STACK" && cons[k].existence === "EXISTING"
    && cons[k].confirmation === "CONFIRMED").map((k) => [k, forme(cons[k].geometry)]);
  const env = Object.values(plan.objects).filter((o) => o.properties?.role === "ENVELOPE" && o.area_m2).map((o) => o.area_m2);

  // ---------- rapport
  const walls = Object.keys(plan.objects).filter((k) => plan.objects[k].element_type === "WALL");
  const ws = walls.map((k) => wallStatus(plan, k));
  const roomList = Object.values(rooms);
  const confirmed = {
    rooms_confirmed: roomList.filter((r) => r.confirmed).length,
    rooms_total: roomList.length,
    walls: Object.fromEntries(["BEARING", "NON_BEARING", "UNKNOWN"].map((s) => [s, ws.filter((v) => v === s).length])),
    known_connections: connections.filter((c) => c.kind === "KNOWN").length,
    planned_connections: connections.filter((c) => c.kind === "PLANNED").length,
    entrances: entrances.length,
    soil_stacks_known: stacks.length,
    common_rooms: roomList.filter((r) => r.status === "COMMON").map((r) => r.stable_id),
    locked_elements: Object.entries({ ...plan.objects, ...cons }).filter(([, o]) => o.locked).map(([k]) => k).sort(),
    stairs: Object.keys(cons).filter((k) => cons[k].type === "STAIR"),
    windows_known: windows.length,
  };
  const missing = [];
  if (!entrances.length) {
    missing.push({ code: "NO_ENTRANCE", message: "Aucune entrée ni porte extérieure confirmée : aucun lot ne peut être déclaré accessible." });
  }
  if (!connections.some((c) => c.kind === "KNOWN")) {
    missing.push({ code: "NO_KNOWN_CONNECTION", message: "Aucun passage entre pièces connu : chaque lot sera limité à une pièce desservie directement." });
  }
  if (!stacks.length) missing.push({ code: "NO_SOIL_STACK", message: "Aucune chute EU/EV existante confirmée : raccordements indéterminés." });
  if (!windows.length) missing.push({ code: "NO_WINDOW", message: "Aucune fenêtre confirmée : éclairement des pièces inconnu." });
  if (roomList.some((r) => r.ceiling_height_m === null)) {
    missing.push({ code: "HEIGHTS_UNKNOWN", message: "Hauteurs sous plafond inconnues : surfaces habitables et volumes non certifiables." });
  }
  const unconf = roomList.filter((r) => !r.confirmed).map((r) => r.stable_id);
  if (unconf.length) uncertainties.push({ code: "ROOMS_UNCONFIRMED", message: `${unconf.length} pièce(s) non confirmée(s).`, refs: unconf });
  if (confirmed.walls.UNKNOWN) uncertainties.push({ code: "WALLS_UNKNOWN", message: `${confirmed.walls.UNKNOWN} mur(s) de nature inconnue.` });
  const openings = Object.keys(plan.objects).filter((k) => plan.objects[k].element_type === "OPENING");
  if (openings.length) {
    uncertainties.push({ code: "OPENINGS_UNTYPED", message: `${openings.length} ouverture(s) de nature inconnue (non utilisées comme passages).`, refs: openings });
  }
  if (ignored.length) uncertainties.push({ code: "CONNECTIONS_IGNORED", message: `${ignored.length} liaison(s) non exploitable(s).`, details: ignored });
  if (!status?.technically_validated) {
    uncertainties.push({ code: "NOT_TECHNICALLY_VALIDATED", message: "Niveau non validé techniquement : résultats provisoires." });
  }
  const provisional = Boolean(missing.length || uncertainties.length);
  const report = {
    confirmed,
    missing,
    uncertainties,
    blockers,
    launch: {
      can_launch: !blockers.length,
      mode: provisional ? "PROVISIONAL" : "STANDARD",
      conditions: ["Géométrie validée sur la version courante (obligatoire)",
        "Pièces fermées, valides et sans chevauchement (obligatoire)",
        "Sans entrée ni passage connus, aucun lot accessible ne peut être proposé",
        "Inconnues (ouvertures, réseaux, hauteurs) : exploration étiquetée provisoire, aucune conclusion de faisabilité définitive"],
    },
    rooms: roomList.map((r) => ({ ...r })),
    connections: connections.map((c) => ({ ...c, rooms: [...c.rooms] })),
    entrances: entrances.map((e) => ({ ...e })),
  };
  const total = pySum(roomList.map((r) => r.area_m2));
  return { level, rooms, polygons, connections, entrances, stacks, total_rooms_area: total,
    envelope_area: env.length ? Math.max(...env) : null, report };
}

/** Géométrie d'un lot : MultiPolygon de l'union des pièces (union_geometry). */
export function geometrieUnion(polys) {
  const u = unionMultiple(polys);
  return { type: "MultiPolygon", coordinates: polygonesDe(u).map((anneaux) => [anneaux[0].map((c) => [c[0], c[1]])]) };
}
