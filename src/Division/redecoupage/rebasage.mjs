// Actualisation (« rebasage ») d'une variante 3B sur un relevé modifié — réécriture de
// app/redistribution/rebase.py de Profero Plan (Phase RT.2). Module pur.
//
// - un changement est classé INFO (n'agit sur aucun moteur), VALIDITY (peut changer l'évaluation) ou
//   GEOMETRY (géométrie source des pièces ou des murs) ;
// - la variante référence explicitement ses objets source (pièces : `source_ids` ; murs : murs supprimés,
//   portes percées dans un mur existant) ;
// - un changement de géométrie d'un objet référencé est un conflit NON résoluble : rien n'est repositionné ;
// - une pièce ajoutée ou un mur non référencé modifié sont des conflits résolubles par un choix explicite.

import { aire, differenceSymetrique, distanceHausdorff } from "../geometrie/geometrie.mjs";
import { BY_TYPE } from "../regles/catalogue.mjs";
import { PRINCIPAL, WET_USES } from "../regles/proReferentiel.mjs";
import { pyFloatRepr, pyStr } from "../regles/pyCompat.mjs";
import { ajouterEspace, cloner, poly } from "./etat.mjs";
import { intersection } from "../geometrie/geometrie.mjs";

export const ACCESS = new Set(["ENTRANCE", "EXTERIOR_DOOR", "PRESERVED_ACCESS", "INTERIOR_DOOR"]);
export const OPENINGS = new Set(["WINDOW", "BLOCKED_OPENING", "OPENING", "MODIFIABLE_FACADE"]);
export const STRUCTURE = new Set(["WALL_STRUCTURE", "COLUMN", "BEAM", "FLOOR_OPENING", "STAIR", "EXTERIOR_WALL", "FLOOR"]);
export const HEIGHTS = new Set(["CEILING_HEIGHT", "SLOPED_CEILING", "HEIGHT_POINT", "HEIGHT_ZONE", "LEVEL_DIFFERENCE",
  "SURFACE_REFERENCE"]);
export const ZONES = new Set(["FORBIDDEN_ZONE", "RESERVED_ZONE", "INACCESSIBLE_ZONE", "CORRIDOR", "LANDING",
  "MANDATORY_CIRCULATION_ZONE"]);
/** Types lus par au moins un moteur ; les autres sont informatifs. */
export const CONSUMED = new Set([...ACCESS, "WINDOW", "EXTERIOR_WALL", "MODIFIABLE_FACADE",
  ...[...STRUCTURE].filter((t) => t !== "FLOOR"), ...[...HEIGHTS].filter((t) => t !== "SURFACE_REFERENCE"),
  ...ZONES, "SOIL_STACK", "WATER_SUPPLY"]);
export const GROUP_LABEL = { ACCESS: "Entrées et portes", OPENINGS: "Fenêtres et ouvertures", STRUCTURE: "Structure",
  HEIGHTS: "Hauteurs et altimétries", NETWORK: "Équipements techniques", ZONES: "Zones et circulations",
  GEOMETRY: "Géométrie", LEVEL: "Niveau", SURVEY: "Fiche de relevé", PARAMS: "Paramètres du projet", OTHER: "Autres" };
export const SURVEY_ENGINE_FIELDS = new Set(["windows_survey_complete", "stacks_survey_complete"]); // PRO-003 / PRO-002
export const GEOM_TOL = 1e-6;
export const CONF_LABEL = { CONFIRMED: "confirmé", OBSERVED: "observé", PROPOSED: "supposé", UNKNOWN: "inconnu" };

// ------------------------------------------------------------------------------ égalité « à la Python »

/** `a == b` de Python sur des données JSON (dictionnaires sans ordre, absent = None). */
export function egal(a, b) {
  const na = a === undefined ? null : a, nb = b === undefined ? null : b;
  if (na === nb) return true;
  if (na === null || nb === null || typeof na !== "object" || typeof nb !== "object") return false;
  if (Array.isArray(na) !== Array.isArray(nb)) return false;
  if (Array.isArray(na)) return na.length === nb.length && na.every((x, i) => egal(x, nb[i]));
  const ka = Object.keys(na).filter((k) => na[k] !== undefined), kb = Object.keys(nb).filter((k) => nb[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(nb, k) && egal(na[k], nb[k]));
}
const veritable = (x) => !(x === null || x === undefined || x === false || x === 0 || x === ""
  || (Array.isArray(x) && !x.length) || (typeof x === "object" && !Array.isArray(x) && !Object.keys(x).length));
const tri = (l) => [...l].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

// ------------------------------------------------------------------------------ classement des changements

export function groupeDe(t) {
  if (ACCESS.has(t)) return "ACCESS";
  if (OPENINGS.has(t)) return "OPENINGS";
  if (STRUCTURE.has(t)) return "STRUCTURE";
  if (HEIGHTS.has(t)) return "HEIGHTS";
  if (ZONES.has(t)) return "ZONES";
  return BY_TYPE[t]?.category === "NETWORK" ? "NETWORK" : "OTHER";
}

const surfacique = (g) => g.type === "Polygon" || g.type === "MultiPolygon";

/** Même géométrie à la tolérance près (_same_geom : différence symétrique ≤ 1e-6 m², Hausdorff ≤ 1e-4 m). */
export function memeGeometrie(a, b) {
  if (egal(a, b)) return true;
  if (!veritable(a) || !veritable(b)) return false;
  const ga = poly(a), gb = poly(b);
  if (ga.type !== gb.type) return false;
  // la différence symétrique de deux lignes ou de deux points n'a pas de surface
  const d = surfacique(ga) ? aire(differenceSymetrique(ga, gb)) : 0;
  return d <= GEOM_TOL && distanceHausdorff(ga, gb) <= 1e-4;
}

const libelle = (t) => BY_TYPE[t]?.label ?? t;
const choisir = (o, cles) => Object.fromEntries(cles.map((k) => [k, o[k] ?? null]));
/** Valeur d'un champ dans un libellé : les champs « nombre » du référentiel sont des flottants (validate_values). */
function valeur(t, champ, v) {
  const f = BY_TYPE[t]?.fields?.find((x) => x.name === champ);
  if (typeof v === "number" && f?.kind === "number") return pyFloatRepr(v);
  return pyStr(v, true);
}

/** Changements entre deux états de plan ({ objects, constraints }), par identifiant stable (plan_changes). */
export function changementsPlan(ancien, nouveau) {
  const out = [];
  for (const sid of tri(new Set([...Object.keys(ancien.objects), ...Object.keys(nouveau.objects)]))) {
    const a = ancien.objects[sid] ?? null, b = nouveau.objects[sid] ?? null;
    const types = new Set([a, b].filter(Boolean).map((x) => x.element_type));
    const et = ["ROOM", "WALL"].find((t) => types.has(t)) ?? (b ?? a).element_type;
    const geo = et === "ROOM" || et === "WALL";
    const nom = et || "Objet";
    if (a === null || b === null) {
      out.push({ id: sid, object: "OBJECT", type: et || "?", group: "GEOMETRY", change: a === null ? "ADDED" : "REMOVED",
        fields: ["geometry"], impact: geo ? "GEOMETRY" : "VALIDITY",
        label: `${nom} ${a === null ? "ajouté" : "supprimé"} dans le plan source` });
      continue;
    }
    const fields = [];
    if (a.element_type !== b.element_type) fields.push("element_type");
    if (!memeGeometrie(a.geometry, b.geometry)
      || (et === "WALL" && !egal(a.properties?.footprint_m, b.properties?.footprint_m))) fields.push("geometry");
    if (!egal(a.classification, b.classification)) fields.push("classification");
    if (Boolean(a.locked) !== Boolean(b.locked)) fields.push("locked");
    if (!fields.length) continue;
    const impact = geo && (fields.includes("geometry") || fields.includes("element_type")) ? "GEOMETRY"
      : ["ROOM", "WALL", "DOOR", "WINDOW", "OPENING"].includes(et) || fields.includes("locked") ? "VALIDITY" : "INFO";
    const cles = ["element_type", "classification", "locked"];
    out.push({ id: sid, object: "OBJECT", type: et || "?", group: "GEOMETRY", change: "MODIFIED", fields, impact,
      before: choisir(a, cles), after: choisir(b, cles), label: `${nom} modifié (${fields.join(", ")})` });
  }
  for (const sid of tri(new Set([...Object.keys(ancien.constraints), ...Object.keys(nouveau.constraints)]))) {
    const a = ancien.constraints[sid] ?? null, b = nouveau.constraints[sid] ?? null;
    const t = (b ?? a).type;
    const grp = groupeDe(t);
    const lu = CONSUMED.has(t);
    if (a === null || b === null) {
      const c = b ?? a;
      out.push({ id: sid, object: "CONSTRAINT", type: t, group: grp, change: a === null ? "ADDED" : "REMOVED", fields: [],
        impact: lu ? "VALIDITY" : "INFO",
        [a === null ? "after" : "before"]: { confirmation: c.confirmation, existence: c.existence, values: c.values },
        label: `${libelle(t)} ${a === null ? "ajouté(e)" : "supprimé(e)"} (${CONF_LABEL[c.confirmation] ?? c.confirmation})` });
      continue;
    }
    const fields = ["geometry", "target_stable_id", "values", "existence", "confirmation", "locked", "comment"]
      .filter((k) => (k === "geometry" ? !memeGeometrie(a[k], b[k]) : !egal(a[k], b[k])));
    if (!fields.length) continue;
    const impact = (fields.length === 1 && fields[0] === "comment") || !lu ? "INFO" : "VALIDITY";
    const detail = [];
    if (fields.includes("confirmation")) detail.push(`${pyStr(CONF_LABEL[a.confirmation])} → ${pyStr(CONF_LABEL[b.confirmation])}`);
    if (fields.includes("values")) {
      for (const k of tri(new Set([...Object.keys(a.values), ...Object.keys(b.values)]))) {
        if (!egal(a.values[k], b.values[k])) detail.push(`${k} : ${valeur(t, k, a.values[k])} → ${valeur(t, k, b.values[k])}`);
      }
    }
    if (fields.includes("geometry")) detail.push("position / géométrie");
    if (fields.includes("existence")) detail.push(`${a.existence} → ${b.existence}`);
    if (fields.includes("locked")) detail.push(b.locked ? "verrouillé" : "déverrouillé");
    const cles = ["confirmation", "existence", "values", "locked"];
    out.push({ id: sid, object: "CONSTRAINT", type: t, group: grp, change: "MODIFIED", fields, impact,
      before: choisir(a, cles), after: choisir(b, cles),
      label: `${libelle(t)} modifié(e) : ${detail.join("; ") || fields.join(", ")}` });
  }
  return out;
}

// ------------------------------------------------------------------------------ références et conflits

/** Objets source référencés par la variante (correspondances vérifiables). */
export function references(state) {
  const rooms = {};
  for (const kind of ["spaces", "circulations"]) {
    for (const [k, sp] of Object.entries(state[kind] ?? {})) {
      for (const src of sp.source_ids ?? []) (rooms[src] ??= []).push(k);
    }
  }
  const walls = {};
  for (const w of state.removed_walls ?? []) (walls[w] ??= []).push("removed_walls");
  for (const [did, d] of Object.entries(state.doors ?? {})) {
    if (d.kind === "IN_EXISTING_WALL" && veritable(d.wall_ref)) (walls[d.wall_ref] ??= []).push(did);
  }
  return { rooms, walls };
}

export function conflits(state, changements, nouveau) {
  const refs = references(state);
  const out = [];
  for (const ch of changements) {
    if (ch.object !== "OBJECT" || ch.impact !== "GEOMETRY") continue;
    const sid = ch.id, t = ch.type;
    if (t === "ROOM" && sid in refs.rooms) {
      out.push({ id: `room:${sid}`, code: ch.change === "REMOVED" ? "ROOM_REMOVED" : "ROOM_GEOMETRY_CHANGED",
        refs: [sid, ...refs.rooms[sid]], resolvable: false, resolutions: [],
        message: (ch.change === "REMOVED" ? "Pièce source supprimée" : "Géométrie de la pièce source modifiée")
          + " : les espaces, cloisons et affectations qui en dérivent ne sont pas repositionnés automatiquement. "
          + "Relancez une génération sur le nouveau relevé." });
    } else if (t === "ROOM" && ch.change === "ADDED") {
      const g = poly(nouveau.objects[sid].geometry);
      const chevauche = ["spaces", "circulations"].some((kind) => Object.values(state[kind] ?? {})
        .some((sp) => aire(intersection(poly(sp.polygon), g)) > 1e-4));
      out.push({ id: `room:${sid}`, code: "ROOM_ADDED", refs: [sid], resolvable: !chevauche,
        resolutions: chevauche ? [] : ["ADD_AS_UNASSIGNED"],
        message: "Nouvelle pièce dans le relevé" + (chevauche
          ? " qui chevauche des espaces de la variante : non résoluble sans nouvelle génération."
          : " : l'ajouter à la variante comme espace non affecté (à décider explicitement).") });
    } else if (t === "WALL" && sid in refs.walls) {
      out.push({ id: `wall:${sid}`, code: "WALL_CHANGED", refs: [sid, ...refs.walls[sid]], resolvable: false, resolutions: [],
        message: "Mur modifié ou supprimé alors que la variante l'ouvre ou le supprime : "
          + "intervention non transposable automatiquement." });
    } else if (t === "WALL") {
      out.push({ id: `wall:${sid}`, code: "WALL_GEOMETRY_CHANGED", refs: [sid], resolvable: true, resolutions: ["ACCEPT"],
        message: "Mur non utilisé par la variante, modifié dans le relevé : "
          + "à accepter explicitement (la réévaluation en tiendra compte)." });
    } else if (t === "ROOM") {
      out.push({ id: `room:${sid}`, code: "ROOM_GEOMETRY_CHANGED", refs: [sid], resolvable: false, resolutions: [],
        message: "Pièce source modifiée : non transposable automatiquement." });
    }
  }
  return out;
}

/**
 * Mises à jour SANS géométrie (apply_attribute_updates) : statut confirmé des espaces, pièces ajoutées
 * acceptées comme espaces non affectés. Rien n'est repositionné. L'état d'entrée n'est pas modifié.
 */
export function appliquerMisesAJour(state, nouveau, resolutions, conflitsListe) {
  const st = cloner(state);
  for (const sp of Object.values(st.spaces)) {
    const srcs = (sp.source_ids ?? []).filter((s) => s in nouveau.objects);
    if (srcs.length) sp.confirmed = srcs.every((s) => nouveau.objects[s].classification === "IDENTIFIED");
  }
  for (const c of conflitsListe) {
    if (c.code === "ROOM_ADDED" && resolutions[c.id] === "ADD_AS_UNASSIGNED") {
      const sid = c.refs[0];
      const o = nouveau.objects[sid];
      ajouterEspace(st, poly(o.geometry), "SOURCE", [sid], o.classification === "IDENTIFIED");
      st.params.source_total_m2 = (st.params.source_total_m2 ?? 0.0) + aire(poly(o.geometry));
    }
  }
  return st;
}

function bloquantsParLot(ev) {
  return Object.fromEntries((ev.units ?? []).map((u) => [u.lot,
    new Set(u.issues.filter((i) => i.severity === "BLOCKING").map((i) => i.code))]));
}

/** Affectations devenues incompatibles avec le nouveau relevé (uses_to_review) : signalées, jamais supprimées. */
export function usagesAReexaminer(state, evAvant, evApres, reglesAvant, reglesApres, statutPieces) {
  const out = {};
  const lotDe = state.assignments ?? {};
  const bb = bloquantsParLot(evAvant), ba = bloquantsParLot(evApres);
  const parId = (r, id) => Object.fromEntries((r[id]?.evaluated ?? []).map((x) => [x.id, x]));
  const p2b = parId(reglesAvant, "PRO-002"), p2a = parId(reglesApres, "PRO-002");
  const p3b = parId(reglesAvant, "PRO-003"), p3a = parId(reglesApres, "PRO-003");
  const usages = Object.entries(state.uses ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [sid, use] of usages) {
    if (!veritable(use) || !(sid in state.spaces)) continue;
    const pourquoi = [];
    if ((state.spaces[sid].source_ids ?? []).some((s) => ["FORBIDDEN", "RESERVED"].includes(statutPieces[s]))) {
      pourquoi.push("espace désormais en zone interdite, réservée ou inaccessible");
    }
    const lot = lotDe[sid];
    const nouveaux = veritable(lot) ? [...(ba[lot] ?? new Set())].filter((c) => !(bb[lot] ?? new Set()).has(c)) : [];
    if (nouveaux.length) pourquoi.push(`lot ${lot} devenu invalide (${tri(nouveaux).join(", ")})`);
    if (WET_USES.has(use) && ((p2b[sid]?.score ?? null) === 100 || (sid in p2b && !(sid in p2a)))
      && (p2a[sid]?.score ?? null) !== 100) {
      pourquoi.push("pièce humide : raccordement à la chute plus satisfait (PRO-002)");
    }
    if (PRINCIPAL.has(use) && veritable(p3b[sid]?.windows) && !veritable(p3a[sid]?.windows)) {
      pourquoi.push("pièce principale : plus de fenêtre confirmée (PRO-003)");
    }
    if (pourquoi.length) out[sid] = pourquoi;
  }
  return out;
}
