// Bilan de préparation du relevé technique — réécriture de survey.service.readiness de Profero Plan, isolée
// de la base : tout ce que Profero Plan lit en base arrive ici en paramètre.
//
// Le bilan ne bloque jamais le projet : il distingue données renseignées, inconnues, non confirmées,
// indispensables manquantes, règles non évaluables, réserves, et donne une aptitude PAR type de génération
// (3A, 3B, affectations). Aucune donnée manquante n'est interprétée comme une autorisation.
// Module pur : aucune base, aucune horloge.

import { FIELDS, SECTIONS, estChamp } from "./catalogue.mjs";
import { DEFAULT_ALIGNMENT, pyVrai } from "./rattachement.mjs";
import { pyRound, pySum } from "../regles/pyCompat.mjs";

export const NO_ENTRANCE_MSG = "Aucune entrée confirmée : aucun lot ne peut être déclaré accessible, aucune découpe ne peut aboutir";
export const NOTE_BILAN = "Aucune donnée manquante n'est interprétée comme une autorisation ; seules les données indispensables à une "
  + "génération en conditionnent l'aptitude. Une complétude élevée n'est pas une preuve de faisabilité.";
const ELEMENTS_CLES = ["SOIL_STACK", "WINDOW", "ENTRANCE", "INTERIOR_DOOR", "WALL_STRUCTURE"];

const nul = (v) => (v === undefined ? null : v);
const get = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const comparer = (x, y) => (x < y ? -1 : x > y ? 1 : 0); // ordre des points de code (chaînes du plan BMP)

/** Statut structurel EFFECTIF d'un mur (PlanState.wall_status) : seulement une qualification CONFIRMÉE. */
export function statutMur(contraintes, murId) {
  const cs = Object.values(contraintes || {}).filter((c) => c.target_stable_id === murId && c.type === "WALL_STRUCTURE");
  if (!cs.length || cs[0].confirmation !== "CONFIRMED") return "UNKNOWN";
  return (cs[0].values || {}).status || "UNKNOWN";
}

/**
 * Bilan de préparation d'un niveau.
 * @param {object} p
 * @param {object} p.niveau            { id, label, elevation_m, ceiling_height_m, floor_thickness_m, floor_index? }
 *                                     (floor_index : étage entier, présent seulement s'il est connu)
 * @param {number} p.nbNiveaux         nombre de niveaux de l'étude (tous bâtiments)
 * @param {object|null} p.ficheNiveau  fiche du niveau en vigueur { data, alignment } (null = jamais renseignée)
 * @param {object|null} p.ficheBatiment fiche du bâtiment en vigueur { data }
 * @param {object|null} p.plan         état courant du plan { objects, constraints } (null = aucun plan importé)
 * @param {object|null} p.statutGeometrie { available_for_generator } : géométrie validée sur la version courante
 * @param {object|null} p.preparation  rapport de préparation 3A { missing, blockers, uncertainties } ([{ code, message }])
 * @param {Array} p.reglesNonEvaluables règles PRO non évaluables [{ rule_id, title, missing_data, subject }]
 * @param {boolean} p.aVariante         une découpe (variante 3B) existe pour ce niveau
 */
export function bilanPreparation({ niveau, nbNiveaux = 1, ficheNiveau = null, ficheBatiment = null, plan = null,
  statutGeometrie = null, preparation = null, reglesNonEvaluables = [], aVariante = false }) {
  const data = { ...((ficheBatiment && ficheBatiment.data) || {}), ...((ficheNiveau && ficheNiveau.data) || {}) };
  const hasPlan = Boolean(plan);
  const status = (hasPlan && statutGeometrie) || {};
  const prep = (hasPlan && preparation) || {};
  const cons = plan ? Object.values(plan.constraints || {}) : [];
  const objets = plan ? plan.objects || {} : {};

  const cnt = (t, conf = true, vals = {}) => cons.filter((c) => c.type === t && (!conf || c.confirmation === "CONFIRMED")
    && c.existence !== "PLANNED" && Object.entries(vals).every(([k, v]) => nul(get(c.values || {}, k)) === v)).length;
  // présent et confirmé → true ; présent mais seulement observé / proposé → « TO_CONFIRM » ; absent → false
  const has = (t, vals = {}) => (cnt(t, true, vals) ? true : (cnt(t, false, vals) ? "TO_CONFIRM" : false));
  const walls = Object.keys(objets).filter((k) => objets[k].element_type === "WALL");
  const unknownWalls = plan ? walls.filter((w) => statutMur(plan.constraints, w) === "UNKNOWN") : [];
  const al = (ficheNiveau && pyVrai(ficheNiveau.alignment) ? ficheNiveau.alignment : null) || DEFAULT_ALIGNMENT;
  const entrees = (conf) => cnt("ENTRANCE", conf) + cnt("PRESERVED_ACCESS", conf) + cnt("EXTERIOR_DOOR", conf);
  // contrôles dérivés du plan et du niveau : [rubrique, clé, libellé, satisfait ?, indispensable pour]
  const checks = [
    ["B", "plan", "Plan importé", hasPlan, ["3A", "3B", "USAGES"]],
    ["B", "geometry_validated", "Géométrie validée sur la version courante", Boolean(status.available_for_generator), ["3A", "3B"]],
    // Étage connu (floor_index) : la mutualisation verticale (PRO-008) ordonne les niveaux par l'étage,
    // l'altitude reste demandée pour la 3D seulement. Sans étage : comme Profero Plan.
    ["B", "elevation", "Altitude du niveau", nul(niveau.elevation_m) !== null,
      nul(niveau.elevation_m) === null && Number.isInteger(niveau.floor_index) ? ["3D"] : ["PRO-008", "3D"]],
    ["B", "ceiling", "Hauteur sous plafond du niveau", nul(niveau.ceiling_height_m) !== null, ["3B"]],
    ["B", "floor_thickness", "Épaisseur de plancher", nul(niveau.floor_thickness_m) !== null, ["3D"]],
    ["B", "alignment", "Rattachement spatial confirmé", nbNiveaux > 1 ? Boolean(al.confirmed) : null, ["PRO-008"]],
    ["C", "walls", `Nature structurelle des murs (${walls.length - unknownWalls.length}/${walls.length})`,
      walls.length ? !unknownWalls.length : null, ["3B"]],
    ["C", "entrance", "Entrée du niveau confirmée", entrees(true) ? true : (entrees(false) ? "TO_CONFIRM" : false), ["3A", "3B"]],
    ["C", "doors", "Passages intérieurs confirmés", has("INTERIOR_DOOR"), ["3A"]],
    ["C", "windows", "Fenêtres confirmées", has("WINDOW"), ["PRO-003"]],
    ["D", "stacks", "Chute EU/EV confirmée", has("SOIL_STACK"), ["PRO-002"]],
    ["D", "water_main", "Arrivée générale EF confirmée", has("WATER_SUPPLY", { kind: "ARRIVEE_GENERALE_EF" }), []],
    ["D", "stack_altitude", "Altitude des chutes renseignée", cnt("SOIL_STACK", false)
      ? cons.some((c) => c.type === "SOIL_STACK" && nul(get(c.values || {}, "z_m")) !== null) : null, []],
    ["E", "panel", "Tableau électrique localisé", has("ELECTRICAL", { kind: "TABLEAU" }), []],
    ["E", "ventilation", "Ventilation localisée", has("VENTILATION"), []],
  ];
  const sections = [];
  const essentialMissing = [];
  for (const sec of SECTIONS) {
    const items = [];
    for (const f of sec.fields) {
      const e = get(data, f.key) || {};
      const stt = nul(get(e, "value")) !== null || pyVrai(get(e, "status"))
        ? (Object.prototype.hasOwnProperty.call(e, "status") ? e.status : "UNKNOWN") : "UNKNOWN";
      items.push({ key: f.key, label: f.label, kind: "field", status: stt, value: nul(get(e, "value")), essential_for: [...f.essential_for] });
    }
    for (const [kSec, key, label, ok, ess] of checks) {
      if (kSec === sec.key && ok !== null) {
        items.push({ key, label, kind: "plan", status: ok === true ? "KNOWN" : ok ? "TO_CONFIRM" : "UNKNOWN", value: ok === true,
          essential_for: [...ess] });
      }
    }
    const known = items.filter((i) => i.status === "KNOWN").length;
    for (const i of items) {
      if (i.status !== "KNOWN" && i.essential_for.length) {
        essentialMissing.push({ section: sec.key, key: i.key, label: i.label, essential_for: i.essential_for });
      }
    }
    sections.push({ key: sec.key, title: sec.title, items, completeness: items.length ? pyRound(known / items.length, 3) : 1.0 });
  }
  const unconfirmed = Object.entries((plan && plan.constraints) || {}).sort(([a], [b]) => comparer(a, b))
    .filter(([, c]) => c.confirmation !== "CONFIRMED").map(([k, c]) => ({ id: k, type: c.type, confirmation: c.confirmation }));
  const toConfirm = Object.entries(data).filter(([k, e]) => estChamp(k) && get(e || {}, "status") === "TO_CONFIRM")
    .map(([k]) => ({ key: k, label: FIELDS[k].label }));
  const rulesNe = hasPlan ? reglesNonEvaluables || [] : [];

  const prepMissing = new Set((prep.missing || []).map((m) => m.code));
  const geoOk = Boolean(status.available_for_generator);
  const genBlock = [[hasPlan, "Plan importé"], [geoOk, "Géométrie validée sur la version courante"]];
  for (const b of prep.blockers || []) if (b.code !== "GEOMETRY_NOT_VALIDATED") genBlock.push([false, b.message]);
  const noEntrance = hasPlan && prepMissing.has("NO_ENTRANCE");
  genBlock.push([!noEntrance, NO_ENTRANCE_MSG]);
  const genLimits = hasPlan && prepMissing.has("NO_KNOWN_CONNECTION")
    ? ["Aucun passage intérieur connu : chaque lot est limité à une pièce desservie directement"] : [];
  const wallLimit = walls.length && unknownWalls.length === walls.length
    ? ["Aucun mur qualifié (porteur / non porteur) : toute ouverture ou suppression de mur sera bloquée"] : [];
  const hasVariant = Boolean(hasPlan && aVariante);
  const useLimits = [];
  if (!cnt("SOIL_STACK")) useLimits.push("Aucune chute EU/EV confirmée : implantation des pièces humides non guidée, PRO-002 non évaluable");
  if (!cnt("WINDOW") && !Object.values(objets).some((o) => o.element_type === "WINDOW" && o.classification === "IDENTIFIED")) {
    useLimits.push("Aucune fenêtre confirmée : éclairement des pièces principales inconnu (PRO-003)");
  }

  const apt = (kind, prereq, limits) => {
    const blockers = prereq.filter(([ok]) => !ok).map(([, msg]) => msg);
    const reserves = essentialMissing.filter((m) => m.essential_for.includes(kind)).map((m) => `${m.label} (rubrique ${m.section})`);
    const state = blockers.length ? "NOT_READY" : limits.length ? "LIMITED" : reserves.length ? "READY_WITH_RESERVES" : "READY";
    const why = blockers.length ? blockers : limits.length ? limits : reserves;
    return { status: state, blockers, limits, reserves,
      explanation: (blockers.length ? "Ne peut pas aboutir : " : limits.length ? "Possible avec limitations : "
        : reserves.length ? "Possible avec réserves : " : "Possible : ") + (why.length ? why.join("; ") : "aucune donnée indispensable manquante") };
  };
  const aptitude = {
    "3A": apt("3A", genBlock, genLimits),
    "3B": apt("3B", genBlock, [...genLimits, ...wallLimit]),
    USAGES: apt("USAGES", [[hasVariant, "Une découpe (variante) du niveau"]], useLimits),
  };
  // inventaire des éléments du plan par statut (présent ≠ confirmé)
  const inventory = {};
  const ETATS = { CONFIRMED: "confirmed", OBSERVED: "observed", PROPOSED: "proposed" };
  for (const c of cons) {
    inventory[c.type] ||= { confirmed: 0, observed: 0, proposed: 0, unknown: 0, planned: 0 };
    if (c.existence === "PLANNED") inventory[c.type].planned += 1;
    else inventory[c.type][ETATS[c.confirmation] || "unknown"] += 1;
  }
  // suggestions : les compléments qui débloquent le plus (pondération : blocage 10, limitation 5, donnée
  // indispensable 2 par usage, règle non évaluable 2, élément clé à confirmer 4, autre 1)
  const sugg = new Map();
  const add = (text, weight, unlocks) => {
    const morceaux = text.split(" : ");
    const key = (morceaux.length > 1 ? morceaux.slice(1).join(" : ") : text).trim().toLowerCase(); // « Renseigner : X » et « Compléter : x »
    if (!sugg.has(key)) sugg.set(key, { action: text, weight: 0, unlocks: [] });
    const cur = sugg.get(key);
    cur.weight += weight;
    cur.unlocks = [...new Set([...cur.unlocks, ...unlocks])].sort(comparer);
  };
  for (const [k, a] of Object.entries(aptitude)) {
    for (const b of a.blockers) add(b !== NO_ENTRANCE_MSG ? b : "Placer et confirmer l'entrée du niveau", 10, [k]);
    for (const l of a.limits) add(l.split(" : ")[0].replaceAll("Aucun", "Renseigner :").replaceAll("Aucune", "Renseigner :"), 5, [k]);
  }
  for (const m of essentialMissing) add(`Renseigner : ${m.label}`, 2 * m.essential_for.length, m.essential_for);
  for (const r of rulesNe) for (const md of r.missing_data) add(`Compléter : ${md}`, 2, [r.rule_id]);
  for (const t of Object.keys(inventory).sort(comparer)) {
    const row = inventory[t];
    const n = row.observed + row.proposed + row.unknown;
    if (n) add(`Confirmer ${n} élément(s) relevé(s) non confirmé(s) : ${t}`, ELEMENTS_CLES.includes(t) ? 4 : 1, []);
  }
  const suggestions = [...sugg.values()].sort((x, y) => (y.weight - x.weight) || comparer(x.action, y.action)).slice(0, 8);
  const tous = sections.flatMap((s) => s.items);
  return {
    level_id: niveau.id, level: niveau.label, sections,
    completeness: pyRound(pySum(sections.map((x) => x.completeness)) / sections.length, 3),
    filled: tous.filter((i) => i.status === "KNOWN").map((i) => i.label),
    unknown: tous.filter((i) => i.status === "UNKNOWN").map((i) => i.label),
    to_confirm: toConfirm, unconfirmed_elements: unconfirmed, essential_missing: essentialMissing,
    rules_not_evaluable: rulesNe,
    reserves: [...(prep.missing || []), ...(prep.uncertainties || [])].map((m) => nul(m.message)),
    aptitude, inventory, suggestions, note: NOTE_BILAN,
  };
}
