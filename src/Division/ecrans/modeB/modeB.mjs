// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — écran mode B (tâche 15) : règles PURES d'affichage
// et de passage à la base (aucun accès Supabase, aucune horloge, aucun effet
// de bord). Façade : modeB.js. Vérifié par scripts/verif-division-ecran-mode-b.mjs.
//
// Repris de Profero Plan :
//   - apps/web/src/features/redistribution/variant.ts (calque d'une variante,
//     désignation sur le plan, écart de cloisons) ;
//   - VariantEditor.tsx (outils, parcours guidé, surfaces, lots, alertes,
//     aperçu, cartes et comparateur des variantes) ; RebasePanel.tsx ;
//   - apps/web/src/features/editor/drawing.ts (saisie, accrochage) ;
//   - services/api/app/persistence/redistribution.py (basis, ligne de variante).
// Aucune surface n'est calculée ici : tout vient de l'évaluation du moteur.
// ─────────────────────────────────────────────────────────────────────────────
import { baseDeCalcul, vue } from "../../redecoupage/redecoupage.mjs";
import { contexteNiveau } from "../../releve/rattachement.mjs";
import { niveauGenerateur, PALETTE, TIRETS, fmt } from "../decoupes/decoupes.mjs";
import { DESSIN } from "../couleursPlan.mjs";

// ── Libellés ────────────────────────────────────────────────────────────────
export const STATUTS_VARIANTE = Object.freeze({
  CONDITIONNEL: { genre: "conditionnel", texte: "Conditionnel" },
  PREFAISABLE_A_CONFIRMER: { genre: "valide", texte: "Préfaisable — à confirmer" },
  INVALIDE: { genre: "bloquant", texte: "Invalide" },
});
export const statutVariante = (s) => STATUTS_VARIANTE[s] || { genre: "inconnu", texte: `Statut inconnu (${s})` };

/** Vocabulaire des usages (miroir du catalogue). « Inconnu » = aucun usage. */
export const USAGES = Object.freeze({
  ENTRY: "Entrée", LIVING: "Séjour", KITCHEN: "Cuisine", LIVING_KITCHEN: "Séjour-cuisine", BEDROOM: "Chambre",
  SHOWER_ROOM: "Salle d’eau", BATHROOM: "Salle de bains", WC: "WC", LAUNDRY: "Buanderie", STORAGE: "Rangement",
  PRIVATE_CIRCULATION: "Dégagement", CIRCULATION: "Circulation commune",
});

/** Outils (PlanStage.tsx, TOOL_META) : libellé et aide affichée sous le plan. */
export const OUTILS = Object.freeze({
  selection: { libelle: "Sélection", aide: "Glissez pour déplacer la vue ; molette pour zoomer." },
  mesure: { libelle: "Mesure", aide: "Deux clics pour mesurer (accrochage aux sommets)." },
  rd_pick: { libelle: "Choisir un espace", aide: "Cliquez l’espace à modifier sur le plan." },
  rd_partition: { libelle: "Cloison", aide: "Deux clics dans un espace : la cloison est prolongée jusqu’aux parois ; aperçu avant validation." },
  rd_move: { libelle: "Déplacer", aide: "Cliquez une cloison créée, puis réglez son décalage à côté du plan (aperçu avant validation)." },
  rd_erase: { libelle: "Supprimer", aide: "Cliquez une cloison créée ou une porte projetée ; un mur existant passe par « Fusionner » (règles)." },
  rd_split: { libelle: "Scinder", aide: "Cliquez un espace, puis choisissez le nombre de parts égales à côté du plan." },
  rd_merge: { libelle: "Fusionner", aide: "Cliquez deux espaces voisins : la séparation est supprimée si les règles l’autorisent." },
  rd_circulation: { libelle: "Circulation", aide: "Dessinez le couloir commun (sommets ; double-clic ou Entrée pour fermer) à l’intérieur des espaces." },
  rd_door: { libelle: "Porte", aide: "Deux clics de part et d’autre d’une cloison ou d’un mur : porte projetée, évaluée par les règles." },
  rd_assign: { libelle: "Réaffecter", aide: "Choisissez le lot à côté du plan, puis cliquez les espaces à lui affecter." },
});
/** Outils proposés : parcours guidé (« étude ») ou tous les outils (« expert »), comme l'original. */
export const outilsDuMode = (mode) => (mode === "expert"
  ? ["selection", "mesure", "rd_pick", "rd_partition", "rd_move", "rd_erase", "rd_split", "rd_merge", "rd_circulation", "rd_door", "rd_assign"]
  : ["selection", "rd_pick", "mesure"]);

/** Nature de la saisie (drawKind) : ligne à deux points, polygone, ou désignation. */
export function natureSaisie(outil) {
  if (outil === "rd_partition" || outil === "rd_door") return "ligne2";
  if (outil === "rd_circulation") return "polygone";
  if (outil.startsWith("rd_")) return "designation";
  return outil;
}

// ── Saisie sur le plan (drawing.ts) ─────────────────────────────────────────
// Accrochage aux sommets : même service que l'outil « Mesure » (niveaux/mesure.mjs : accrocher, 10 px).
export const TOLERANCE_DESIGNATION_PX = 6;

/** Géométrie saisie (buildGeometry) ; null si la saisie est insuffisante (rien n'est « deviné »). */
export function construireGeometrie(outil, pts) {
  const net = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  const k = natureSaisie(outil);
  if (k === "ligne2") return net.length >= 2 ? { type: "LineString", coordinates: [net[0], net[1]] } : null;
  if (k === "polygone") {
    if (net.length < 3) return null;
    const anneau = [...net];
    const [f, l] = [anneau[0], anneau[anneau.length - 1]];
    if (f[0] !== l[0] || f[1] !== l[1]) anneau.push(f);
    return { type: "Polygon", coordinates: [anneau] };
  }
  return null;
}

/** Opération demandée par un dessin (onGeometry de useVariantStage) → { op, titre } ou null. */
export function operationDepuisDessin(outil, g) {
  if (outil === "rd_partition" && g?.type === "LineString") return { op: { op: "split_space", line: g.coordinates }, titre: "Nouvelle cloison" };
  if (outil === "rd_door" && g?.type === "LineString") return { op: { op: "add_door", line: g.coordinates }, titre: "Porte projetée" };
  if (outil === "rd_circulation" && g?.type === "Polygon") return { op: { op: "create_circulation", polygon: g.coordinates[0] }, titre: "Circulation commune" };
  return null;
}

// ── Géométries de la variante (variant.ts) ──────────────────────────────────
/** Anneaux extérieurs d'un Polygon ou MultiPolygon GeoJSON. */
export function anneaux(g) {
  if (g?.type === "Polygon") return [g.coordinates[0]];
  if (g?.type === "MultiPolygon") return g.coordinates.map((p) => p[0]);
  return [];
}
const centre = (r) => {
  const pts = r.slice(0, -1);
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
};
export function dansAnneau(p, r) {
  let dedans = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}
function distSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
/** Bande d'affichage d'une porte projetée (ligne → 12 cm), pour la rendre visible et cliquable. */
export function anneauPorte([a, b], w = 0.12) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = (-(b[1] - a[1]) / L) * (w / 2), ny = ((b[0] - a[0]) / L) * (w / 2);
  return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny], [a[0] + nx, a[1] + ny]];
}

/** Élément sous le point (pickVariant) : portes, cloisons, puis circulations et espaces. */
export function choisirElement(st, p, tol) {
  for (const [id, d] of Object.entries(st.doors)) if (distSegment(p, d.line[0], d.line[1]) <= Math.max(tol, 0.08)) return { genre: "door", id };
  let best = null;
  for (const [id, pa] of Object.entries(st.partitions)) {
    for (const r of anneaux(pa.footprint)) {
      const d = dansAnneau(p, r) ? 0 : Math.min(...r.slice(1).map((q, i) => distSegment(p, r[i], q)));
      if (d <= tol && (!best || d < best.d)) best = { id, d };
    }
  }
  if (best) return { genre: "partition", id: best.id };
  for (const [id, c] of Object.entries(st.circulations)) if (anneaux(c.polygon).some((r) => dansAnneau(p, r))) return { genre: "circulation", id };
  for (const [id, s] of Object.entries(st.spaces)) if (anneaux(s.polygon).some((r) => dansAnneau(p, r))) return { genre: "space", id };
  return null;
}

/** Sommets des espaces (accrochage des outils de dessin). */
export const sommetsEspaces = (st) => Object.values(st.spaces).flatMap((s) => anneaux(s.polygon).flat());

/** Usage affiché sur le plan : usage, « (proposé) » s'il n'est que proposé, cadenas s'il est verrouillé. */
export function etiquetteUsage(st, id) {
  const u = st.uses[id];
  if (!u || u === "CIRCULATION") return "";
  const statut = st.use_status?.[id] ?? "PROPOSED";
  return `${USAGES[u] ?? u}${statut === "PROPOSED" ? " (proposé)" : ""}${st.use_locked?.includes(id) ? " 🔒" : ""}`;
}

export const ROUGE_CLOISON = DESSIN.cloison; // couleurs de dessin : ../couleursPlan.mjs
export const OPACITE_B = Object.freeze({ unassigned: 0.5, common: 0.35, unit: 0.45, partition: 0.95, door: 1, preview: 0.95 });

/**
 * Calque d'une variante (variantOverlay) : lots (couleur + motif + étiquette),
 * circulations, espaces non affectés, cloisons, portes. Surfaces des
 * étiquettes = évaluation du moteur.
 */
export function superpositionVariante(st, ev, { surligne = null, fantome = false } = {}) {
  const out = [];
  const indexLot = new Map(ev.units.map((u, i) => [u.lot, i]));
  const surface = new Map(ev.unassigned.map((u) => [u.space_id, u.area_m2]));
  for (const [id, s] of Object.entries(st.spaces)) {
    const rs = anneaux(s.polygon);
    if (!rs.length) continue;
    const lot = st.assignments[id];
    const i = lot != null ? indexLot.get(lot) : undefined;
    const lg = i != null ? ev.units[i] : undefined;
    const tag = etiquetteUsage(st, id);
    if (st.uses[id] === "CIRCULATION") {
      const c = ev.circulations.find((x) => x.id === id);
      out.push({ cle: `s-${id}`, genre: "common", polygones: rs, remplissage: DESSIN.commun.fond, trait: DESSIN.commun.trait, tirets: [2, 2],
        libelle: `Commun · ${c ? fmt(c.area_m2, 1) : "—"} m²`, point: centre(rs[0]) });
    } else if (lg && i != null) {
      const principal = lg.space_ids[0] === id;
      out.push({ cle: `s-${id}`, genre: "unit", polygones: rs, remplissage: PALETTE[i % PALETTE.length], trait: PALETTE[i % PALETTE.length],
        tirets: TIRETS[i % TIRETS.length], point: centre(rs[0]),
        libelle: (principal ? `${lg.label} · ${lg.typology ?? "—"} · ${fmt(lg.area_m2, 1)} m²` : lg.label) + (tag ? ` · ${tag}` : "") });
    } else {
      out.push({ cle: `s-${id}`, genre: "unassigned", polygones: rs, remplissage: DESSIN.nonAffecte.fond, trait: DESSIN.nonAffecte.trait, tirets: [1, 3], point: centre(rs[0]),
        libelle: `Non affecté${surface.has(id) ? ` · ${fmt(surface.get(id), 1)} m²` : ""}${tag ? ` · ${tag}` : ""}` });
    }
  }
  for (const [id, c] of Object.entries(st.circulations)) {
    const rs = anneaux(c.polygon);
    const ec = ev.circulations.find((x) => x.id === id);
    out.push({ cle: `c-${id}`, genre: "common", polygones: rs, remplissage: DESSIN.communCree.fond, trait: DESSIN.communCree.trait, tirets: [6, 3], point: centre(rs[0]),
      libelle: `Circulation créée · ${ec ? fmt(ec.area_m2, 1) : "—"} m² · ${fmt(c.width_m)} m` });
  }
  for (const [id, p] of Object.entries(st.partitions)) {
    const vif = surligne === id;
    out.push({ cle: `p-${id}`, genre: "partition", polygones: anneaux(p.footprint), remplissage: vif ? DESSIN.selection : ROUGE_CLOISON,
      trait: vif ? DESSIN.selection : DESSIN.cloisonTrait, tirets: p.status === "MOVED" ? [4, 2] : null, libelle: "", point: null });
  }
  for (const [id, d] of Object.entries(st.doors)) {
    out.push({ cle: `d-${id}`, genre: "door", polygones: [anneauPorte(d.line)], remplissage: d.kind === "IN_EXISTING_WALL" ? DESSIN.porteMurExistant : DESSIN.porteNeuve,
      trait: DESSIN.porteTrait, tirets: null, libelle: "", point: null });
  }
  return fantome ? out.map((o) => ({ ...o, genre: "preview", cle: `g-${o.cle}` })) : out;
}

/** Calque d'un aperçu accepté : variante après l'opération + contours roses des éléments créés. */
export function superpositionApercu(r) {
  const base = superpositionVariante(r.state, r.evaluation);
  const crees = new Set(r.created ?? []);
  return [...base, ...base.filter((g) => crees.has(g.cle.slice(2))).map((g) => ({ ...g, genre: "preview", cle: `pv-${g.cle}`, libelle: "" }))];
}

/** Calque du scénario 3A de départ (scenarioOverlayLite). */
export function superpositionScenarioInitial(sc) {
  return sc.units.map((u, i) => {
    const polys = (u.geometry?.coordinates ?? []).map((p) => p[0]);
    return { cle: u.stable_id, genre: "unit", polygones: polys, remplissage: PALETTE[i % PALETTE.length], trait: PALETTE[i % PALETTE.length],
      tirets: null, libelle: `${u.label} · ${u.typology} · ${fmt(u.area_m2, 1)} m²`, point: polys[0] ? centre(polys[0]) : null };
  });
}

/** Écart de cloisons (partitionDiff) entre une référence et une variante (identifiants stables issus de la géométrie). */
export function ecartCloisons(ref, v) {
  const a = new Set(Object.keys(ref?.partitions ?? {})), b = new Set(Object.keys(v.partitions));
  return { ajoutees: [...b].filter((x) => !a.has(x)), retirees: [...a].filter((x) => !b.has(x)),
    mursSupprimes: v.removed_walls.filter((w) => !(ref?.removed_walls ?? []).includes(w)) };
}
export function texteEcartCloisons(ref, v) {
  const d = ecartCloisons(ref, v);
  return `+${d.ajoutees.length} / −${d.retirees.length}${d.mursSupprimes.length ? ` · ${d.mursSupprimes.length} mur(s) supprimé(s)` : ""}`;
}

// ── Chiffres affichés ────────────────────────────────────────────────────────
const m2 = (v, d = 2) => (fmt(v, d) == null ? "inconnu" : `${fmt(v, d)} m²`);
export const scoreTexteVariante = (ev) => (ev.score ? `${fmt(ev.score.total, 1)}/100` : "—");
const scoreTexte = scoreTexteVariante;
const cloisonsCreees = (ev) => ev.counts.partitions_created + ev.counts.partitions_moved;

/** Surfaces et comptes de la variante (Surfaces), tous calculés par le moteur. */
export function mesuresVariante(ev) {
  const s = ev.surfaces, c = ev.counts;
  return [["Privatif", m2(s.private_m2)], ["Commun", m2(s.common_m2)], ["Non affecté", m2(s.unassigned_m2)], ["Cloisons", m2(s.partitions_m2)],
    ["Total", m2(s.total_m2)], ["Score", scoreTexte(ev)], ["Cloisons créées", String(cloisonsCreees(ev))], ["Murs supprimés", String(c.walls_removed)],
    ["Couverture", ev.score ? `${Math.round(ev.score.coverage * 100)} %` : "—"]];
}

/** Lots (tableau) : lot, typologie, surface, accès (« aucun » = blocage). */
export const lignesLots = (ev) => ev.units.map((u) => ({ lot: u.lot, libelle: u.label, typologie: u.typology ?? "—", surface: m2(u.area_m2, 1),
  acces: u.access.mode === "DIRECT" ? "entrée" : u.access.mode === "VIA_COMMON" ? "par circulation" : "aucun" }));

/** Synthèse des alertes (WarningsSummary) : blocages toujours visibles, le reste dépliable. */
export function syntheseAlertes(ev) {
  const cond = ev.reserves.filter((r) => r.severity === "CONDITIONAL"), inc = ev.reserves.filter((r) => r.severity !== "CONDITIONAL");
  const n = (k, mot) => `${k} ${mot}${k > 1 ? "s" : ""}`;
  return { bloquants: ev.blocking, conditionnelles: cond, inconnues: inc, optimisables: ev.optimizable,
    comptes: [["bloquant", n(ev.blocking.length, "bloquant")], ["conditionnel", n(cond.length, "conditionnelle")],
      ["inconnu", n(inc.length, "inconnue")], ["info", n(ev.optimizable.length, "optimisable")]] };
}

/** Circulations de la variante (section « Circulations »). */
export const lignesCirculations = (ev) => ev.circulations.map((c) => `${c.origin === "CREATED" ? "Créée" : c.origin === "DESIGNATED" ? "Désignée" : "Convertie"}`
  + ` · ${m2(c.area_m2)} · largeur ${fmt(c.width_m) ?? "inconnue"} m · ${c.served ? `dessert ${c.serves.join(", ") || "aucun lot"}` : "non reliée à une entrée"}`);

/** Écarts d'un aperçu (PendingPanel) : privatif, commun, non affecté ; blocages ajoutés. */
export function deltasApercu(ev, nev) {
  const d = (a, b) => `${b - a >= 0 ? "+" : ""}${fmt(b - a)} m²`;
  return { ecarts: [["Privatif", d(ev.surfaces.private_m2, nev.surfaces.private_m2)], ["Commun", d(ev.surfaces.common_m2, nev.surfaces.common_m2)],
    ["Non affecté", d(ev.surfaces.unassigned_m2, nev.surfaces.unassigned_m2)]],
  nouveauxBlocages: nev.blocking.length > ev.blocking.length ? `Après cette opération : ${nev.blocking.length} blocage(s) dans la variante (ex. ${nev.blocking[0].message})` : null };
}

/** Lots proposés à la réaffectation (AssignPanel) : lots existants + lettre suivante + « non affecté ». */
export function lotsReaffectation(ev) {
  const lots = [...new Set(ev.units.map((u) => u.lot))];
  const suivant = String.fromCharCode(65 + Math.min(25, lots.length));
  return [...lots.map((l) => ({ valeur: l, libelle: `Lot ${l}` })), ...(lots.includes(suivant) ? [] : [{ valeur: suivant, libelle: `Lot ${suivant} (nouveau)` }]),
    { valeur: "", libelle: "Retirer du lot (non affecté)" }];
}

/** Cloison sélectionnée (MovePanel) : description et sens du décalage. */
export function descriptionCloison(p) {
  const horizontale = p.axis ? Math.abs(p.axis[1][1] - p.axis[0][1]) < Math.abs(p.axis[1][0] - p.axis[0][0]) : false;
  return { texte: `Cloison ${p.status === "MOVED" ? "déplacée" : "créée"} · ${fmt(p.thickness_m * 100, 0)} cm · hauteur ${p.height_m == null ? "inconnue" : `${fmt(p.height_m)} m`}`,
    sens: horizontale ? "+y" : "+x", deplacable: p.kind === "SPLIT" };
}
/** Nombre affiché dans un champ (« 0,40 ») ; illisible → champ vide. */
export const fmtNombre = (n) => fmt(n) ?? "";
/** Décalage saisi (« 0,50 ») → nombre, NaN si illisible (rien n'est deviné). */
export const lireDecalage = (s) => (String(s ?? "").trim() === "" ? NaN : Number(String(s).trim().replace(",", ".")));

/** Carte d'une variante (VariantCard). */
export function carteVariante(v) {
  const ev = v.evaluation;
  return { titre: `${v.label} · ${ev.n_units} lot${ev.n_units > 1 ? "s" : ""}`, statut: statutVariante(ev.status),
    mesures: [["Privatif", m2(ev.surfaces.private_m2)], ["Commun", m2(ev.surfaces.common_m2)], ["Non affecté", m2(ev.surfaces.unassigned_m2)],
      ["Cloisons créées", String(cloisonsCreees(ev))], ["Murs supprimés", String(ev.counts.walls_removed)], ["Score", scoreTexte(ev)]],
    lots: `${ev.units.map((u) => `${u.lot} ${u.typology ?? "—"} ${fmt(u.area_m2, 1)} m²`).join(" · ")} · ${ev.reserves.length} réserve(s)` };
}

/** Lignes du comparateur de variantes (VariantComparator), avec l'écart de cloisons à la première. */
export function lignesComparateurVariantes(liste) {
  const ref = liste[0];
  const E = (v) => v.evaluation;
  const lignes = [
    ["Statut", (v) => statutVariante(E(v).status).texte], ["Nombre de logements", (v) => String(E(v).n_units)],
    ["Typologies", (v) => E(v).units.map((u) => u.typology ?? "—").join(", ")],
    ["Surface privative", (v) => m2(E(v).surfaces.private_m2)], ["Surface commune", (v) => m2(E(v).surfaces.common_m2)],
    ["Surface non affectée", (v) => m2(E(v).surfaces.unassigned_m2)], ["Surface totale des espaces", (v) => m2(E(v).surfaces.total_m2)],
    ["Cloisons créées", (v) => String(cloisonsCreees(E(v)))], ["Cloisons / murs supprimés", (v) => String(E(v).counts.walls_removed)],
    [`Écart de cloisons vs ${ref.label}`, (v) => (v.id === ref.id ? "référence" : texteEcartCloisons(ref.state, v.state))],
    ["Réserves techniques", (v) => String(E(v).reserves.length)], ["Blocages", (v) => String(E(v).blocking.length)],
    ["Score d’optimisation", (v) => scoreTexte(E(v))], ["Couverture des données", (v) => (E(v).score ? `${Math.round(E(v).score.coverage * 100)} %` : "—")],
  ];
  const arch = (v) => v.template?.architecture;
  if (liste.some(arch)) {
    lignes.push(["Note architecturale (provisoire)", (v) => (arch(v)?.note != null ? `${fmt(arch(v).note, 1)}/100` : "—")],
      ["Couverture des règles", (v) => (arch(v) ? `${Math.round(arch(v).coverage * 100)} %` : "—")],
      ["Règles satisfaites", (v) => arch(v)?.passed.join(", ") || "—"], ["Règles non satisfaites", (v) => arch(v)?.failed.join(", ") || "—"],
      ["Règles non évaluables", (v) => arch(v)?.not_evaluable.join(", ") || "—"],
      ["Usages", (v) => Object.values(v.state.uses).filter((u) => u && u !== "CIRCULATION").map((u) => USAGES[u] ?? u).join(", ")]);
  }
  return lignes.map(([libelle, f]) => ({ libelle, valeurs: liste.map(f) }));
}

/** Bandeau au-dessus du plan (variant-banner). */
export function texteBandeau(v, scenario, apercu) {
  const base = scenario ? `base : ${scenario.label}` : v.source_scenario_id ? "base : scénario 3A" : "base : plan source";
  return `révision ${v.current_revision}/${v.head_revision} · ${v.dirty ? "modifications non enregistrées" : "enregistrée"} — ${base}`
    + ` · relevé de référence : plan v${v.plan_version}${v.survey_outdated ? " (relevé modifié depuis)" : ""}${apercu ? " · APERÇU" : ""}`;
}

/** Historique (RevisionList) : r<n> · opération · « enregistrée ». */
export const historiqueRevisions = (v) => [...v.revisions].sort((a, b) => a.revision - b.revision).map((r) => ({
  revision: r.revision, courante: r.revision === v.current_revision,
  texte: `r${r.revision} · ${String(r.operation?.op ?? "—")}${r.revision === v.saved_revision ? " · enregistrée" : ""}` }));

/** Étapes du parcours guidé (mode « étude » de l'original). */
export function etapesParcours(v, espaceChoisi) {
  return [
    { n: 1, titre: "Choisir un scénario", fait: true }, { n: 2, titre: "Modifier la distribution", fait: true },
    { n: 3, titre: "Choisir l’espace à modifier", fait: !!espaceChoisi }, { n: 4, titre: "Appliquer une transformation", fait: v.head_revision > 1 },
    { n: 5, titre: "Vérifier les surfaces et les réserves", fait: v.head_revision > 1 }, { n: 6, titre: "Enregistrer la variante", fait: !v.dirty },
  ];
}

// ── Actualisation sur le dernier relevé (RebasePanel.tsx) ───────────────────
export const IMPACTS = Object.freeze({ GEOMETRY: ["Géométrie source", "bloquant"], VALIDITY: ["Peut changer l’évaluation", "conditionnel"], INFO: ["Informatif", "inconnu"] });
export const RESOLUTIONS = Object.freeze({ ADD_AS_UNASSIGNED: "Ajouter comme espace non affecté", ACCEPT: "Accepter (mur non utilisé)" });
export const n1 = (x) => (x == null ? "—" : fmt(x, 1));
/** Règles dont le verdict change à l'actualisation. */
export const reglesChangees = (p) => Object.entries(p?.rules ?? {}).filter(([, r]) => JSON.stringify(r.before) !== JSON.stringify(r.after));

// ── Paramètres du redécoupage (onglet Paramètres, mode B) ───────────────────
export const SAISIE_B_PAR_DEFAUT = Object.freeze({ largeur: "1,20", cellules: [2, 3] });
/** RedistributionParams envoyés par l'original : génération du formulaire + gabarits, 5 variantes au plus. */
export const parametresBDepuisSaisie = (generation, saisieB) => ({
  generation, corridor_width_m: Number(String(saisieB.largeur ?? "").trim().replace(",", ".")), cells: [...saisieB.cellules], max_variants: 5,
});

// ── Base de calcul, relevé et passage à la base ─────────────────────────────
const nombreOuNul = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Niveau du moteur pour une version de plan donnée (même service que le mode A). */
export const niveauPourVersion = (niveau, versionPlan) => niveauGenerateur(niveau, versionPlan);

/**
 * Relevé technique du niveau (level_context) : fiches en vigueur du niveau et
 * du bâtiment, rattachements de tous les niveaux de l'étude.
 * fiche : ligne division_fiches_releve (donnees, rattachement, version) ou null.
 */
export function releveDuNiveau({ niveau, ficheNiveau = null, ficheBatiment = null, niveaux = [] }) {
  const f = (l) => (l ? { data: l.donnees || {}, alignment: l.rattachement ?? null } : null);
  return contexteNiveau({ levelId: niveau.id, ficheNiveau: f(ficheNiveau), ficheBatiment: f(ficheBatiment),
    niveaux: niveaux.map((n) => ({ id: n.id, elevation_m: nombreOuNul(n.altitude_m), alignment: n.fiche?.rattachement ?? null })) });
}

/** Base de calcul (basis) d'une révision : version du plan + données lues au moment du calcul. */
export function baseEtude({ versionPlan, niveau, ficheNiveau = null, ficheBatiment = null, niveaux = [], reglagesGammes = null, reglagesPro = null }) {
  const autres = Object.fromEntries(niveaux.filter((n) => n.id !== niveau.id)
    .map((n) => [n.id, { sheet_version: n.fiche?.version ?? 0, elevation_m: nombreOuNul(n.altitude_m) }]));
  return baseDeCalcul({ plan_version: versionPlan,
    niveau: { elevation_m: nombreOuNul(niveau.altitude_m), ceiling_height_m: nombreOuNul(niveau.hsp_m), floor_thickness_m: nombreOuNul(niveau.epaisseur_plancher_m) },
    fiche_niveau: ficheNiveau?.version ?? 0, fiche_batiment: ficheBatiment?.version ?? 0, autres_niveaux: autres,
    version_gammes: reglagesGammes?.version ?? 0, version_regles_pro: reglagesPro?.version ?? 0 });
}

/** Versions de plan (pour annuler / rétablir) : n → { version, state_version }. */
export const versionsPlanDe = (versions) => (n) => {
  const v = versions.find((x) => x.version === n);
  return { version: n, state_version: v?.version_etat ?? n };
};

// Passage variante ↔ lignes en base (ordre des clés conservé malgré jsonb) : module commun.
export {
  CLE_ORDRE, champsPointeur, derniereRevision, etatDepuisBase, etatPourBase, ligneRevision, lignesNouvelleVariante, varianteDepuisLignes,
} from "../../redecoupage/etatBase.mjs";

/** Vue affichée (même calcul que l'API d'origine) : révision courante, « non enregistrée », relevé modifié depuis. */
export const vueVariante = (v, baseActuelle) => ({ ...vue(v, baseActuelle, true), revisions: v.revisions, created_at: v.created_at });

// ── Verdicts des règles PRO (RulesInspection) ───────────────────────────────
export const STATUTS_REGLE = Object.freeze({
  PASS: { texte: "satisfaite", genre: "valide" }, NOT_SATISFIED: { texte: "non satisfaite", genre: "conditionnel" },
  NOT_EVALUABLE: { texte: "non évaluable", genre: "inconnu" }, DISABLED: { texte: "désactivée", genre: "inconnu" },
});
/** Règles regroupées (non satisfaites ouvertes d'abord), réserves sans doublon, note architecturale provisoire. */
export function syntheseRegles(ev) {
  const groupes = [["NOT_SATISFIED", true], ["PASS", false], ["NOT_EVALUABLE", false], ["DISABLED", false]]
    .map(([statut, ouvert]) => ({ statut, ouvert, titre: `Règles ${STATUTS_REGLE[statut].texte}s`, regles: ev.results.filter((r) => r.status === statut) }))
    .filter((g) => g.regles.length);
  const a = ev.summary.architecture;
  return {
    compteurs: ["PASS", "NOT_SATISFIED", "NOT_EVALUABLE"].map((k) => ({ statut: k, texte: `${ev.results.filter((r) => r.status === k).length} ${STATUTS_REGLE[k].texte}(s)` })),
    note: a ? `Note architecturale (provisoire) : ${a.note == null ? "—" : `${fmt(a.note, 1)}/100`} · couverture ${Math.round(a.coverage * 100)} %` : null,
    statutTechnique: ev.summary.technical_status, groupes, reserves: [...new Set(ev.results.flatMap((r) => r.reserves ?? []))],
  };
}
/** Ligne de détail d'une règle : note, couverture partielle. */
export const detailRegle = (r) => `${r.score != null ? ` · ${fmt(r.score, 0)}/100` : ""}${r.coverage < 1 && r.status !== "DISABLED" ? ` · couverture ${Math.round(r.coverage * 100)} %` : ""}`;
