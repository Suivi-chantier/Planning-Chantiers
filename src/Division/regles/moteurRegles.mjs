// Moteur de règles contextuel — réécriture de app/constraints/rules.py de Profero Plan.
//
// Évalue une ACTION PROPOSÉE dans son CONTEXTE (état du plan + gamme).
// Niveaux : BLOCKING (règle obligatoire violée ou impossibilité démontrée), CONDITIONAL (étudiable sous
// réserve d'études / autorisations), OPTIMIZABLE (possible mais pénalisée au classement).
// Statuts : PASS | FAIL | CONDITIONAL | UNKNOWN. UNKNOWN n'est JAMAIS converti en PASS.
//
// Règles internes de préfaisabilité (version RULESET_VERSION), pas des textes réglementaires : aucune
// n'atteste une conformité. Module pur : l'état du plan { objects, constraints } et la gamme arrivent
// en paramètre (gamme = paramètres d'une gamme, ou null).

import { contientAvecTolerance, distance, intersecte, longueur, touche } from "../geometrie/geometrie.mjs";
import { forme, polygone } from "./formes.mjs";
import { pyFixed, pyFloatRepr, pySum } from "./pyCompat.mjs";

export const RULESET_VERSION = "2026.11-p2";
export const ACTIONS = ["KEEP_WALL", "OPEN_WALL", "REMOVE_WALL", "ADD_PARTITION", "NEW_FACADE_OPENING",
  "RELOCATE_WET_ROOM", "NEW_DRAIN", "USE_AS_HABITABLE"];
const RANK = { PASS: 0, UNKNOWN: 1, CONDITIONAL: 2, FAIL: 3 };

// ------------------------------------------------------------------ lecture de l'état du plan

/** Contraintes rattachées à une cible (ordre de l'état), filtrées par type. */
export function constraintsOf(st, target, ctype = null) {
  return Object.entries(st.constraints).filter(([, c]) => c.target_stable_id === target
    && (ctype === null || c.type === ctype));
}

/**
 * Statut structurel EFFECTIF d'un mur : uniquement issu d'une contrainte CONFIRMÉE ; sinon UNKNOWN
 * (une qualification observée ou proposée n'est jamais une certitude, ni dans un sens ni dans l'autre).
 */
export function wallStatus(st, wallSid) {
  const cs = constraintsOf(st, wallSid, "WALL_STRUCTURE");
  if (!cs.length || cs[0][1].confirmation !== "CONFIRMED") return "UNKNOWN";
  return cs[0][1].values?.status || "UNKNOWN";
}

/** Emprise d'un objet : polygone footprint_m s'il existe, sinon sa géométrie. */
function targetGeom(st, sid) {
  if (sid && sid in st.objects) {
    const o = st.objects[sid];
    const fp = o.properties?.footprint_m;
    return fp ? polygone(fp) : forme(o.geometry);
  }
  return null;
}

// ------------------------------------------------------------------ évaluations

function ev(rule_id, status, severity, explanation, required_validation = null, refs = [], penalty = 0.0, evidence = {}) {
  return { rule_id, status, severity, explanation, required_validation, refs, penalty, evidence };
}

/**
 * Évalue une action { action, target_stable_id, geometry, params } sur l'état du plan, avec la gamme
 * donnée (ou null). Renvoie le verdict au format de Profero Plan.
 */
export function evaluate(st, action, tier = null) {
  const act = { action: action.action, target_stable_id: action.target_stable_id ?? null,
    geometry: action.geometry ?? null, params: action.params ?? {} };
  const evs = [];
  const tgt = act.target_stable_id ? st.objects[act.target_stable_id] : undefined;
  if (act.target_stable_id && tgt === undefined) {
    evs.push(ev("R00_TARGET", "FAIL", "BLOCKING", "Objet cible introuvable dans cette version.", null,
      [act.target_stable_id]));
    return verdict(act, evs);
  }
  const g = act.geometry ? forme(act.geometry) : targetGeom(st, act.target_stable_id);

  // R16 — verrouillage : un élément verrouillé ne peut être modifié par aucune action.
  if (tgt !== undefined && tgt.locked && act.action !== "KEEP_WALL") {
    evs.push(ev("R16_LOCKED", "FAIL", "BLOCKING", "Élément verrouillé par l'utilisateur.", null, [act.target_stable_id]));
  }
  if (g && act.action !== "KEEP_WALL") {
    for (const [sid, c] of Object.entries(st.constraints)) {
      const cg = c.geometry ? forme(c.geometry) : targetGeom(st, c.target_stable_id);
      if (c.locked && cg && intersecte(cg, g)) {
        evs.push(ev("R16_LOCKED", "FAIL", "BLOCKING", `Intersecte une contrainte verrouillée (${c.type}).`, null, [sid]));
      }
    }
  }

  if (["KEEP_WALL", "OPEN_WALL", "REMOVE_WALL"].includes(act.action)) evs.push(...structure(st, act, tier));
  if (act.action === "NEW_FACADE_OPENING") evs.push(...facade(st, act, tier));
  if (act.action === "RELOCATE_WET_ROOM" || act.action === "NEW_DRAIN") evs.push(...networks(st, act, tier, g));
  if (act.action === "USE_AS_HABITABLE") evs.push(...height(st, act, g));
  if (g && act.action !== "KEEP_WALL" && act.action !== "USE_AS_HABITABLE") evs.push(...zones(st, act, g));
  if (act.action === "ADD_PARTITION") {
    evs.push(...insideEnvelope(st, g));
    if (tier && !tier.allow_partition_changes) {
      evs.push(ev("T_PARTITIONS", "FAIL", "BLOCKING", "Cloisons non modifiables dans cette gamme."));
    }
  }
  if (!evs.length) evs.push(ev("R00_NONE", "PASS", "INFO", "Aucune règle applicable à cette action."));
  return verdict(act, evs);
}

function structure(st, act, tier) {
  const sid = act.target_stable_id;
  const o = st.objects[sid ?? ""];
  if (!o || o.element_type !== "WALL") {
    return [ev("R04_STRUCTURE", "FAIL", "BLOCKING", "La cible n'est pas un mur.", null, [sid ?? ""])];
  }
  if (act.action === "KEEP_WALL") return [ev("R04_STRUCTURE", "PASS", "INFO", "Mur conservé : aucune violation.", null, [sid])];
  const status = wallStatus(st, sid);
  const out = [];
  if (o.classification !== "IDENTIFIED") {
    out.push(ev("R05_UNCONFIRMED_WALL", "UNKNOWN", "CONDITIONAL",
      "Mur proposé par l'import, non confirmé : géométrie à confirmer.", null, [sid]));
  }
  const length = Number(o.properties?.length_m || longueur(forme(o.geometry)));
  if (status === "UNKNOWN") {
    out.push(ev("R05_UNKNOWN_STRUCTURE", "UNKNOWN", "CONDITIONAL",
      "Nature structurelle inconnue : classification ou diagnostic requis.", "Diagnostic structure", [sid]));
  } else if (status === "BEARING") {
    out.push(ev("R04_BEARING", "CONDITIONAL", "CONDITIONAL", "Intervention sur mur porteur : jamais autorisée d'office.",
      "Étude structure (BET) et, en copropriété, accord de l'assemblée générale", [sid]));
    if (tier && (!tier.allow_structural_openings || tier.max_structural_openings === 0)) {
      out.push(ev("T_STRUCTURE", "FAIL", "BLOCKING", `Gamme ${tier.label} : aucune ouverture structurelle admise.`, null, [sid]));
    } else if (tier) {
      out.push(ev("T_STRUCTURE", "PASS", "OPTIMIZABLE", "Intervention lourde pénalisée.", null, [sid],
        tier.penalty_structural_opening));
    }
  } else { // NON_BEARING
    const modifiable = constraintsOf(st, sid, "WALL_STRUCTURE")[0][1].values?.modifiable;
    if (modifiable === false) {
      out.push(ev("R04_NOT_MODIFIABLE", "FAIL", "BLOCKING", "Cloison déclarée non modifiable par l'utilisateur.", null, [sid]));
    } else {
      out.push(ev("R04_PARTITION", "PASS", "OPTIMIZABLE", "Cloison non porteuse : démolition possible.", null, [sid],
        (tier ? tier.penalty_partition_m : 1.0) * length, { length_m: length }));
      if (tier && !tier.allow_partition_changes) {
        out.push(ev("T_PARTITIONS", "FAIL", "BLOCKING", "Cloisons non modifiables dans cette gamme."));
      }
    }
  }
  return out;
}

/** Mur extérieur ? true / false, ou null si aucune enveloppe n'est connue sur son plan. */
export function isExterior(st, sid) {
  if (constraintsOf(st, sid, "EXTERIOR_WALL").length) return true;
  const o = st.objects[sid];
  const env = Object.values(st.objects).filter((x) => x.properties?.role === "ENVELOPE"
    && (x.properties?.plan_group ?? null) === (o.properties?.plan_group ?? null));
  if (!env.length) return null;
  const t = o.properties?.thickness_m || 0.3;
  const anneau = { type: "LineString", coordinates: polygone(env[0].geometry.coordinates[0]).coordinates[0] }; // exterior
  return distance(forme(o.geometry), anneau) <= t * 0.6;
}

function facade(st, act, tier) {
  const sid = act.target_stable_id;
  const out = [];
  if (sid === null || st.objects[sid].element_type !== "WALL") {
    return [ev("R06_FACADE", "FAIL", "BLOCKING", "Une baie se crée dans un mur (cible requise).")];
  }
  const ext = isExterior(st, sid);
  if (ext === null) {
    out.push(ev("R06_FACADE", "UNKNOWN", "CONDITIONAL", "Caractère extérieur du mur inconnu.", null, [sid]));
  } else if (ext) {
    out.push(ev("R06_FACADE", "CONDITIONAL", "CONDITIONAL",
      "Création de baie en façade : soumise à autorisation et faisabilité technique.",
      "Déclaration préalable / PLU, copropriété, étude structure", [sid]));
    if (tier && !tier.allow_new_facade_openings) {
      out.push(ev("T_FACADE", "FAIL", "BLOCKING", `Gamme ${tier.label} : pas de nouvelle baie.`, null, [sid]));
    } else if (tier) {
      out.push(ev("T_FACADE", "PASS", "OPTIMIZABLE", "Baie nouvelle pénalisée.", null, [sid], tier.penalty_facade_opening));
    }
  }
  const status = wallStatus(st, sid);
  if (status === "BEARING") {
    out.push(ev("R04_BEARING", "CONDITIONAL", "CONDITIONAL", "Baie dans un mur porteur.", "Étude structure (BET)", [sid]));
  } else if (status === "UNKNOWN") {
    out.push(ev("R05_UNKNOWN_STRUCTURE", "UNKNOWN", "CONDITIONAL", "Nature structurelle du mur inconnue.",
      "Diagnostic structure", [sid]));
  }
  return out;
}

function networks(st, act, tier, g) {
  const out = [];
  if (act.action === "NEW_DRAIN") {
    out.push(ev("R08_NEW_DRAIN", "CONDITIONAL", "CONDITIONAL", "Nouvelle évacuation : raccordement à confirmer.",
      "Plombier / BET fluides ; parties communes : accord copropriété"));
    if (tier && !tier.allow_new_drains) {
      out.push(ev("T_NETWORKS", "FAIL", "BLOCKING", `Gamme ${tier.label} : pas de nouvelle évacuation.`));
    }
    return out;
  }
  if (!g) return [ev("R07_WET_ROOM", "UNKNOWN", "CONDITIONAL", "Position de la pièce d'eau non fournie.")];
  if (tier && !tier.allow_wet_room_relocation) {
    out.push(ev("T_WET", "FAIL", "BLOCKING", `Gamme ${tier.label} : pièces d'eau non déplaçables.`));
  }
  const stacks = Object.entries(st.constraints).filter(([, c]) => c.type === "SOIL_STACK" && c.existence === "EXISTING"
    && c.confirmation === "CONFIRMED");
  if (!stacks.length) {
    const observed = Object.entries(st.constraints)
      .filter(([, c]) => c.type === "SOIL_STACK" && c.existence !== "PLANNED").map(([k]) => k).sort();
    out.push(ev("R07_WET_ROOM", "UNKNOWN", "CONDITIONAL", observed.length
      ? "Chute(s) EU/EV relevée(s) mais non confirmée(s) : raccordement indéterminé tant qu'elles ne sont pas confirmées."
      : "Aucune chute EU/EV existante connue : raccordement indéterminé.", "Repérage des réseaux", observed));
    return out;
  }
  let best = null;
  for (const [sid, c] of stacks) { // min() de Python : premier minimum rencontré
    const d = distance(g, forme(c.geometry));
    if (best === null || d < best.d) best = { sid, c, d };
  }
  const { sid, c, d } = best;
  const evidence = { distance_m: d, stack: sid };
  const pen = (tier ? tier.penalty_wet_room_relocation : 1.0) * (1 + d);
  if (tier && d > tier.max_drain_distance_m) {
    out.push(ev("R07_WET_ROOM", "CONDITIONAL", "CONDITIONAL",
      `Pièce d'eau à ${pyFixed(d, 2)} m de la chute (> ${pyFloatRepr(tier.max_drain_distance_m)} m) : `
      + "nouvelle évacuation à étudier.", "Étude du cheminement et des pentes", [sid], pen, evidence));
  } else {
    out.push(ev("R07_WET_ROOM", "PASS", "OPTIMIZABLE", `Distance à la chute : ${pyFixed(d, 2)} m.`, null, [sid], pen, evidence));
  }
  if (c.values?.z_m === null || c.values?.z_m === undefined) {
    out.push(ev("R07_SLOPE", "UNKNOWN", "CONDITIONAL", "Altitude de la chute inconnue : pente d'évacuation non vérifiable.",
      "Relevé altimétrique", [sid]));
  }
  return out;
}

function height(st, act, g) {
  const sid = act.target_stable_id;
  const cs = sid ? constraintsOf(st, sid, "CEILING_HEIGHT") : [];
  const h = cs.length && cs[0][1].confirmation === "CONFIRMED" ? (cs[0][1].values?.height_m ?? null) : null;
  const out = [];
  if (h === null) {
    out.push(ev("R13_HEIGHT", "UNKNOWN", "CONDITIONAL", "Hauteur sous plafond inconnue : surface habitable non certifiable.",
      "Relevé des hauteurs", sid ? [sid] : []));
  } else {
    out.push(ev("R13_HEIGHT", "PASS", "INFO", `Hauteur sous plafond renseignée : ${pyFixed(h, 2)} m.`, null,
      sid ? [sid] : [], 0.0, { height_m: h }));
  }
  if (g) {
    for (const [csid, c] of Object.entries(st.constraints)) {
      if ((c.type === "SLOPED_CEILING" || c.type === "HEIGHT_ZONE") && c.geometry && intersecte(forme(c.geometry), g)) {
        out.push(ev("R13_SLOPED", "CONDITIONAL", "CONDITIONAL",
          "Rampant ou hauteur variable : surfaces sous faible hauteur à déduire selon la convention applicable.",
          "Métré des hauteurs", [csid]));
      }
    }
  }
  return out;
}

function zones(st, act, g) {
  const out = [];
  for (const [sid, c] of Object.entries(st.constraints)) {
    const cg = c.geometry ? forme(c.geometry) : null;
    if (!cg || !intersecte(cg, g) || touche(cg, g)) continue;
    const t = c.type;
    if (t === "FORBIDDEN_ZONE") {
      out.push(ev("R_ZONE_FORBIDDEN", "FAIL", "BLOCKING", "Action dans une zone interdite.", null, [sid]));
    } else if (["MANDATORY_CIRCULATION_ZONE", "PRESERVED_ACCESS", "ENTRANCE"].includes(t) && act.action === "ADD_PARTITION") {
      out.push(ev("R03_ACCESS", "FAIL", "BLOCKING", "Cloison obstruant une circulation ou un accès à préserver.", null, [sid]));
    } else if (t === "STAIR" || t === "FLOOR_OPENING") {
      out.push(ev("R15_STAIR", "FAIL", "BLOCKING", "Action sur un escalier ou une trémie : liaison à préserver.", null, [sid]));
    } else if (t === "INACCESSIBLE_ZONE") {
      out.push(ev("R_ZONE_INACCESSIBLE", "CONDITIONAL", "CONDITIONAL",
        "Intervention dans une zone relevée inaccessible : faisabilité à vérifier sur place.", "Visite / sondage", [sid]));
    } else if (t === "RESERVED_ZONE") {
      out.push(ev("R_ZONE_RESERVED", "CONDITIONAL", "CONDITIONAL", "Action dans une zone réservée.",
        "Arbitrage de l'utilisateur", [sid]));
    }
  }
  return out;
}

function insideEnvelope(st, g) {
  const envs = Object.values(st.objects).filter((o) => o.properties?.role === "ENVELOPE" && o.kind === "POLYGON")
    .map((o) => polygone(o.geometry.coordinates[0]));
  if (!envs.length) return [ev("R02_ENVELOPE", "UNKNOWN", "CONDITIONAL", "Enveloppe inconnue : position non vérifiable.")];
  if (envs.some((e) => contientAvecTolerance(e, g))) return [ev("R02_ENVELOPE", "PASS", "INFO", "Dans l'enveloppe.")];
  return [ev("R02_ENVELOPE", "FAIL", "BLOCKING", "Géométrie hors de l'enveloppe du bâtiment.")];
}

function verdict(act, evs) {
  let worst = evs[0];
  for (const e of evs) if (RANK[e.status] > RANK[worst.status]) worst = e; // max() : premier maximum
  const w = worst.status;
  return {
    ruleset_version: RULESET_VERSION,
    action: act,
    verdict: w,
    blocking: evs.filter((e) => e.status === "FAIL"),
    conditions: evs.filter((e) => e.status === "CONDITIONAL"),
    unknowns: evs.filter((e) => e.status === "UNKNOWN"),
    evaluations: evs,
    penalty: pySum(evs.map((e) => e.penalty)),
    feasibility_claim: w !== "PASS" ? "NONE" : "PREFAISABLE_A_CONFIRMER",
  };
}
