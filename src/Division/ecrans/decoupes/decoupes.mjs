// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — écran « Découpes » mode A (tâche 13) : règles PURES
// (aucun accès Supabase, aucune horloge, aucun effet de bord). Façade :
// decoupes.js. Vérifié par scripts/verif-division-ecran-decoupes.mjs.
//
// Repris de Profero Plan :
//   - apps/web/src/spaces/CutsSpace.tsx (paramètres, statut de préparation,
//     cartes, comparateur) ;
//   - apps/web/src/features/generation/overlay.ts (superposition des lots) ;
//   - services/api/app/persistence/generation.py (contexte du générateur :
//     gamme et poids de l'étude, enregistrement génération / scénarios / lots)
//     et persistence/validation.py (level_status).
// Aucun calcul de surface ni de score ici : tout vient du générateur
// (src/Division/generateur/), lancé dans un Web Worker (lancerGenerateur.js).
// ─────────────────────────────────────────────────────────────────────────────
import { defaultConfig, TIER_KEYS } from "../../regles/gammes.mjs";

export const TYPOLOGIES = Object.freeze(["T1", "T2", "T3", "T4+"]);
export const GAMMES = Object.freeze([
  { valeur: "ECONOMIQUE", libelle: "Économique" },
  { valeur: "EQUILIBREE", libelle: "Équilibrée" },
  { valeur: "AMBITIEUSE", libelle: "Ambitieuse" },
]);
export const CRITERES = Object.freeze([
  ["quality", "Qualité"], ["work_simplicity", "Simplicité des travaux"], ["area_efficiency", "Optimisation des surfaces"],
  ["technical_feasibility", "Faisabilité technique"], ["flexibility", "Flexibilité"],
]);
/** Statut d'un scénario (CutsSpace.tsx, STATUS). */
export const STATUTS_SCENARIO = Object.freeze({
  CONDITIONNEL: { genre: "conditionnel", texte: "Conditionnel" },
  PREFAISABLE_A_CONFIRMER: { genre: "valide", texte: "Préfaisable — à confirmer" },
  INVALIDE: { genre: "bloquant", texte: "Invalide" },
});
export const statutScenario = (s) => STATUTS_SCENARIO[s] || { genre: "inconnu", texte: `Statut inconnu (${s})` };

/** Nombre au format français : 12,50 (null → null : l'écran écrit « inconnu »). */
export function fmt(v, d = 2) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
  return Number(v).toFixed(d).replace(".", ",");
}

// ── Paramètres (formulaire de CutsInspector) ─────────────────────────────────

/** Valeurs du formulaire à l'ouverture (mêmes défauts que l'original). */
export const SAISIE_PAR_DEFAUT = Object.freeze({
  mode: "exact", n: "3", nMax: "6", typologies: [...TYPOLOGIES], gamme: "EQUILIBREE",
  confort: { T1: "18", T2: "30", T3: "45", "T4+": "60", principal_room_m2: "9" }, circulationAuto: true, graine: "0",
});

const nombre = (s) => Number(String(s ?? "").trim().replace(",", "."));

/**
 * Paramètres du générateur depuis le formulaire (construction de `params`
 * dans CutsInspector) : nombre exact ou exploration de 2 à N, typologies,
 * gamme, seuils de confort, circulation automatique, graine. Limite de temps
 * 10 s, 5 scénarios, 8 pièces par lot, poids de l'étude (weights null).
 * Une saisie illisible donne NaN : le générateur la refuse avec un message.
 */
export function parametresDepuisSaisie(saisie) {
  const s = { ...SAISIE_PAR_DEFAUT, ...saisie };
  const c = { ...SAISIE_PAR_DEFAUT.confort, ...(saisie?.confort || {}) };
  return {
    n_units: s.mode === "exact" ? nombre(s.n) : null, n_min: 2, n_max: s.mode === "auto" ? nombre(s.nMax) : 8,
    typologies: [...s.typologies], tier: s.gamme, allow_auto_circulation: !!s.circulationAuto,
    comfort: { T1: nombre(c.T1), T2: nombre(c.T2), T3: nombre(c.T3), "T4+": nombre(c["T4+"]), principal_room_m2: nombre(c.principal_room_m2) },
    preserve: [], max_scenarios: 5, seed: nombre(s.graine), time_limit_s: 10, weights: null, max_rooms_per_unit: 8,
  };
}

// ── Contexte du générateur (generation._context) ─────────────────────────────

const valeur = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
const numeroEtat = (v) => v.version_etat ?? v.version;

/** Niveau au format du générateur (BuildingLevel). Valeur vide → null (inconnue), jamais 0. */
export function niveauGenerateur(niveau, version) {
  return {
    level_id: niveau?.id ?? null, label: niveau?.libelle ?? null, elevation_m: valeur(niveau?.altitude_m),
    ceiling_height_m: valeur(niveau?.hsp_m), plan_version: version.version, state_version: numeroEtat(version),
  };
}

/** Dernière validation d'un type (la plus récente ; à égalité de date, identifiant croissant). */
function derniere(validations, type) {
  const l = (validations || []).filter((v) => v.type === type);
  l.sort((x, y) => (String(y.created_at) > String(x.created_at) ? 1 : String(y.created_at) < String(x.created_at) ? -1
    : String(x.id) < String(y.id) ? -1 : String(x.id) > String(y.id) ? 1 : 0));
  return l[0] || null;
}
const courante = (v, version) => !!v && v.statut !== "REFUSED" && v.version_etat === numeroEtat(version);
function etatValidation(v, version) {
  const ok = courante(v, version);
  return { status: ok ? v.statut : v && v.statut !== "REFUSED" ? "STALE" : v ? v.statut : "NONE", validated_version: v ? v.version_plan : null };
}

/**
 * Statut du niveau pour le générateur (validation.level_status) : la
 * géométrie doit être validée sur l'état courant du plan
 * (division_validations_niveau, type GEOMETRY).
 */
export function statutNiveauGenerateur(version, validations) {
  const g = derniere(validations, "GEOMETRY");
  const t = derniere(validations, "TECHNICAL");
  return {
    plan_version: version.version, state_version: numeroEtat(version),
    geometry: etatValidation(g, version), technical: etatValidation(t, version),
    available_for_generator: courante(g, version), technically_validated: courante(t, version),
  };
}

/**
 * Gamme et poids (generation._context) : réglages des gammes de l'étude
 * (division_reglages_gammes, sinon réglages par défaut du moteur) ; poids =
 * params.weights, sinon poids du score des réglages.
 */
export function gammeEtPoids(configGammes, params) {
  const cfg = configGammes || defaultConfig();
  const cle = TIER_KEYS.includes(params?.tier) ? params.tier : "EQUILIBREE";
  const sw = cfg.score_weights || {};
  const poids = params?.weights || {
    quality: sw.quality, work_simplicity: sw.work_simplicity, area_efficiency: sw.area_efficiency,
    technical_feasibility: sw.technical_feasibility, flexibility: sw.flexibility,
  };
  return { gamme: cfg[cle], poids };
}

/**
 * Arguments du Web Worker (travailleur.mjs) : type « preparation » (rapport
 * seul, paramètres par défaut comme l'original) ou « generer ».
 */
export function argumentsGenerateur(type, { etat, niveau, version, validations, configGammes, params = {} }) {
  const n = niveauGenerateur(niveau, version);
  const statut = statutNiveauGenerateur(version, validations);
  const { gamme, poids } = gammeEtPoids(configGammes, params);
  return type === "preparation" ? [etat, n, statut, params, gamme] : [etat, n, statut, params, gamme, poids];
}

/** Statut de préparation SANS l'embellir (preparationStatus) : il reflète exactement le rapport. */
export function statutPreparation(p) {
  if (!p) return null;
  if (!p.launch?.can_launch) return { genre: "bloquant", texte: "Bloqué" };
  return p.launch.mode === "PROVISIONAL" ? { genre: "inconnu", texte: "Exploration provisoire" } : { genre: "valide", texte: "Prêt pour exploration" };
}

/** Message d'un refus (l'API d'origine répond GENERATION_REFUSED avec les raisons jointes par « ; »). */
export const messageRefus = (run) => `${(run?.diagnostics?.reasons || []).join("; ")} [GENERATION_REFUSED]`;

// ── Enregistrement (generation.run) et relecture ─────────────────────────────

/** JSON pur (aucune valeur non représentable en base : un infini devient « Infinity », comme Python). */
const jsonPur = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : v)));

/**
 * Génération → lignes de division_enregistrer_generation (même découpage que
 * GenerationRunRow / ScenarioRow / ProposedUnitRow). Les générations
 * refusées sont enregistrées aussi, comme dans l'original.
 */
export function versEnregistrement(run, { etudeId, niveauId, dureeMs }) {
  const generation = {
    etude_id: etudeId, niveau_id: niveauId, version_plan: run.level.plan_version, version_etat: run.level.state_version,
    version_generateur: run.generator_version, parametres: jsonPur(run.params), statut: run.status, exhaustive: !!run.exhaustive,
    preparation: jsonPur(run.preparation), diagnostics: jsonPur(run.diagnostics), duree_ms: Math.max(0, Math.round(dureeMs || 0)),
  };
  const scenarios = (run.scenarios || []).map((sc) => ({
    rang: sc.rank, libelle: sc.label, empreinte: sc.fingerprint, statut: sc.status, provisoire: sc.provisional, nb_logements: sc.n_units,
    surfaces: jsonPur(sc.surfaces), score: jsonPur(sc.score), circulations: jsonPur(sc.circulations), non_affectes: jsonPur(sc.unassigned),
    modifications: jsonPur(sc.modifications), problemes: jsonPur(sc.issues), bloquants: jsonPur(sc.blocking), reserves: jsonPur(sc.reserves),
    lots: sc.units.map((u) => ({
      stable_id: u.stable_id, libelle: u.label, typologie: u.typology, geometrie: jsonPur(u.geometry), surface_m2: u.area_m2,
      pieces: jsonPur(u.rooms), acces: jsonPur(u.access), refs_contraintes: jsonPur(u.constraint_refs),
      modifications: jsonPur(u.modifications), problemes: jsonPur(u.issues), etat_validation: u.validation_state,
    })),
  }));
  return { generation, scenarios };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Lignes relues (division_generations + division_scenarios avec lots) → génération au format de l'écran. */
export function depuisEnregistrement(g, scenarios) {
  return {
    id: g.id, level_id: g.niveau_id, plan_version: g.version_plan, state_version: g.version_etat, generator_version: g.version_generateur,
    params: g.parametres, status: g.statut, exhaustive: g.exhaustive, preparation: g.preparation, diagnostics: g.diagnostics,
    duration_ms: g.duree_ms, created_at: g.created_at,
    scenarios: [...(scenarios || [])].sort((a, b) => a.rang - b.rang).map((s) => ({
      id: s.id, run_id: s.generation_id, level_id: s.niveau_id, rank: s.rang, label: s.libelle, fingerprint: s.empreinte, status: s.statut,
      provisional: s.provisoire, n_units: s.nb_logements, surfaces: s.surfaces, score: s.score, circulations: s.circulations,
      unassigned: s.non_affectes, modifications: s.modifications, issues: s.problemes, blocking: s.bloquants, reserves: s.reserves,
      units: [...(s.lots || [])].sort((a, b) => cmp(a.libelle, b.libelle)).map((l) => ({
        id: l.id, stable_id: l.stable_id, label: l.libelle, typology: l.typologie, geometry: l.geometrie, area_m2: l.surface_m2,
        rooms: l.pieces, access: l.acces, constraint_refs: l.refs_contraintes, modifications: l.modifications, issues: l.problemes,
        validation_state: l.etat_validation,
      })),
    })),
  };
}

/** Génération affichée à l'ouverture : la plus récente qui n'est pas un refus (comme l'original). */
export const generationAffichable = (generations) => (generations || []).find((g) => g.statut !== "REFUSED") || null;

/** Ligne de résumé d'une génération (statut, exhaustivité, versions, durée). */
export function resumeGeneration(run) {
  const debut = run.status === "COMPLETED" ? `${run.scenarios.length} scénario(s)` : "Aucune solution";
  return `${debut}${run.exhaustive ? "" : " · recherche non exhaustive"} · générateur v${run.generator_version} · plan v${run.plan_version} · ${run.duration_ms} ms`;
}

// ── Cartes et comparateur ────────────────────────────────────────────────────

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Chiffres d'une carte de scénario (ScenarioCard). Score de critère null → « inconnu (compte 0) ». */
export function carteScenario(sc) {
  const s = sc.surfaces || {};
  const score = sc.score || {};
  return {
    titre: `${sc.label} · ${pluriel(sc.n_units, "lot")}`,
    statut: statutScenario(sc.status),
    provisoire: !!sc.provisional,
    mesures: [
      ["Privatif", `${fmt(s.private_m2)} m²`], ["Commun", `${fmt(s.common_m2)} m²`], ["Non affecté", `${fmt(s.unassigned_m2)} m²`],
      ["Score estimé", `${fmt(score.total, 1)}/100`], ["Couverture", `${Math.round(score.coverage * 100)} %`], ["Réserves", String(sc.reserves.length)],
    ],
    lots: sc.units.map((u) => `${u.label.replace("Lot ", "")} ${u.typology} ${fmt(u.area_m2, 1)} m²`).join(" · "),
    criteres: CRITERES.map(([k, l]) => [l, score[k] == null ? "inconnu (compte 0)" : fmt(score[k], 1)]),
  };
}

const compter = (l, sev) => l.filter((r) => r.severity === sev).length;

/** Lignes du comparateur (Comparator) : [libellé, valeur de chaque scénario]. */
export function lignesComparateur(liste) {
  const lignes = [
    ["Statut", (s) => `${statutScenario(s.status).texte}${s.provisional ? " · provisoire" : ""}`],
    ["Nombre de lots", (s) => String(s.n_units)],
    ["Typologies", (s) => s.units.map((u) => u.typology).join(", ")],
    ["Surface privative", (s) => `${fmt(s.surfaces.private_m2)} m²`],
    ["Surface commune", (s) => `${fmt(s.surfaces.common_m2)} m²`],
    ["Surface non affectée", (s) => `${fmt(s.surfaces.unassigned_m2)} m²`],
    ["Surface totale des pièces", (s) => `${fmt(s.surfaces.rooms_total_m2)} m²`],
    ["Score d’optimisation", (s) => `${fmt(s.score.total, 1)}/100`],
    ...CRITERES.map(([k, l]) => [`  ${l}`, (s) => (s.score[k] == null ? "inconnu (compte 0)" : fmt(Number(s.score[k]), 1))]),
    ["Couverture des données", (s) => `${Math.round(s.score.coverage * 100)} %`],
    ["Réserves", (s) => `${s.reserves.length} (${compter(s.reserves, "CONDITIONAL")} conditionnelles, ${compter(s.reserves, "UNKNOWN")} inconnues)`],
    ["Blocages", (s) => String(s.blocking.length)],
    ["Modifications proposées", (s) => (s.modifications.length ? String(s.modifications.length) : "aucune")],
  ];
  return lignes.map(([libelle, f]) => ({ libelle, valeurs: liste.map(f) }));
}

/** Lots d'un scénario pour le comparateur. */
export const lotsComparateur = (s) => s.units.map((u) => `${u.label} · ${u.typology} · ${fmt(u.area_m2)} m² · ${u.rooms.length} pièce(s)`);

/** Cases « Comparer » : au plus 3 scénarios cochés. */
export function basculerComparaison(liste, id, coche) {
  if (coche) return liste.includes(id) || liste.length >= 3 ? liste : [...liste, id];
  return liste.filter((x) => x !== id);
}

// ── Superposition des lots (overlay.ts) ──────────────────────────────────────

/** Couleurs ET motifs distincts par lot (jamais la couleur seule) ; étiquette texte sur chaque lot. */
export const PALETTE = Object.freeze(["#2563eb", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#65a30d", "#db2777"]);
export const TIRETS = Object.freeze([null, [10, 4], [3, 3], [12, 3, 3, 3], [6, 6], [1, 4], [16, 4], [4, 2, 1, 2]]);
export const OPACITE = Object.freeze({ unassigned: 0.5, common: 0.35, unit: 0.45 });

// Point d'étiquette : moyenne des sommets de l'anneau (placement à l'écran seulement).
const centre = (anneau) => {
  const pts = anneau.slice(0, -1);
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
};

/**
 * Éléments à superposer au plan pour un scénario : lots (géométrie du
 * générateur), circulations communes et pièces non affectées (contour de la
 * pièce du plan). `objets` : objets du plan par identifiant (etat.objects).
 * Surfaces des étiquettes : celles du générateur, jamais recalculées.
 */
export function superpositionScenario(sc, objets) {
  const anneauDe = (id) => objets?.[id]?.geometry?.coordinates?.[0];
  const out = sc.units.map((u, i) => {
    const polys = (u.geometry?.coordinates || []).map((p) => p[0]);
    const plusGrand = [...polys].sort((a, b) => b.length - a.length)[0];
    const principale = u.rooms.reduce((a, b) => (b.area_m2 > a.area_m2 ? b : a), u.rooms[0]);
    const ap = (principale && anneauDe(principale.existing_room_stable_id)) || plusGrand;
    return {
      cle: u.stable_id, genre: "unit", polygones: polys, remplissage: PALETTE[i % PALETTE.length], trait: PALETTE[i % PALETTE.length],
      tirets: TIRETS[i % TIRETS.length], libelle: `${u.label} · ${u.typology} · ${fmt(u.area_m2, 1)} m²`, point: ap ? centre(ap) : null,
    };
  });
  for (const c of sc.circulations || []) {
    const r = anneauDe(c.room_stable_id);
    if (r) out.push({ cle: `c-${c.room_stable_id}`, genre: "common", polygones: [r], remplissage: "#64748b", trait: "#334155", tirets: [2, 2],
      libelle: `Commun${c.origin === "AUTO" ? " (proposé)" : ""} · ${fmt(c.area_m2, 1)} m²`, point: centre(r) });
  }
  for (const u of sc.unassigned || []) {
    const r = anneauDe(u.room_stable_id);
    if (r) out.push({ cle: `u-${u.room_stable_id}`, genre: "unassigned", polygones: [r], remplissage: "#ffffff", trait: "#9ca3af", tirets: [1, 3],
      libelle: `Non affecté · ${fmt(u.area_m2, 1)} m²`, point: centre(r) });
  }
  return out;
}

/**
 * Étiquettes de la superposition à l'écran (overlayLabels de PlanCanvas) :
 * celles des lots toujours, les autres seulement sans chevauchement.
 * `versEcran(point)` → [x, y] en pixels.
 */
export function etiquettesSuperposition(items, versEcran) {
  const places = [];
  const out = [];
  const tries = [...items].filter((o) => o.libelle && o.point).sort((a, b) => (a.genre === "unit" ? 0 : 1) - (b.genre === "unit" ? 0 : 1));
  for (const it of tries) {
    const [sx, sy] = versEcran(it.point);
    const w = it.libelle.length * 6.6 + 8;
    const b = { x0: sx - w / 2, x1: sx + w / 2, y0: sy - 8, y1: sy + 8 };
    if (it.genre !== "unit" && places.some((p) => b.x0 < p.x1 && p.x0 < b.x1 && b.y0 < p.y1 && p.y0 < b.y1)) continue;
    places.push(b);
    out.push({ cle: it.cle, x: b.x0, y: b.y0, w, texte: it.libelle, lot: it.genre === "unit" });
  }
  return out;
}

/** Miniature (Thumb) : chemins SVG des géométries réelles du scénario, axe Y retourné. */
export function miniature(items) {
  const anneaux = items.flatMap((i) => i.polygones);
  if (!anneaux.length) return null;
  const xs = anneaux.flat().map((p) => p[0]);
  const ys = anneaux.flat().map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const taille = Math.max(x1 - x0, y1 - y0);
  const pad = taille * 0.04;
  const chemin = (r) => `${r.map((p, i) => `${i ? "L" : "M"}${(p[0] - x0).toFixed(3)},${(y1 - p[1]).toFixed(3)}`).join("")}Z`;
  return {
    viewBox: `${-pad} ${-pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`, epaisseur: taille / 220,
    formes: items.flatMap((it) => it.polygones.map((r, j) => ({
      cle: `${it.cle}-${j}`, d: chemin(r), remplissage: it.genre === "unassigned" ? "#fff" : it.remplissage,
      opacite: it.genre === "unit" ? 0.55 : 0.3, trait: it.trait, tirets: it.tirets ? it.tirets.map((d) => (d * (x1 - x0)) / 400).join(" ") : undefined,
    }))),
  };
}
