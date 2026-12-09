// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — écran mode B (tâche 15) : CALCULS d'une variante,
// réécriture pure de la partie « service » de Profero Plan
// (services/api/app/persistence/redistribution.py : _env, create_from_scenario,
// generate_variants, preview, apply, _rebase_plan, rebase_apply ; et
// api/prorules.py : evaluate_variant, verdicts des règles PRO).
//
// Module pur : les données lues en base arrivent en paramètre (plan à la bonne
// version, niveau, statut, réglages des gammes, relevé technique, base de
// calcul) ; rien n'est écrit ici. Lancé dans un Web Worker
// (travailleurModeB.mjs) : la page n'est jamais figée.
// Les refus sont renvoyés { ok: false, erreur: { code, message, refs } } avec
// les codes et messages de Profero Plan.
// ─────────────────────────────────────────────────────────────────────────────
import {
  ErreurOperation, ErreurRevision, ParametresRedecoupageInvalides, apercu, apercuPublic, appliquerRebasage, appliquerRevision,
  comparer, construireEnvironnement, etatInitial, evaluer, genererVariantes, normaliserParametresB, nouvelleVariante,
  parametresBEnregistres, planPublic, planRebasage,
} from "../../redecoupage/redecoupage.mjs";
import { archNote, combine, evaluate as evaluerPro } from "../../regles/proEvaluation.mjs";
import { effective } from "../../regles/proReferentiel.mjs";
import { gammeEtPoids } from "../decoupes/decoupes.mjs";

export const MSG_GEOMETRIE_NON_VALIDEE = "La géométrie du niveau doit être validée sur sa version courante avant le redécoupage.";

/** Refus au format de l'API d'origine (ApiError : code, message, geometry_refs). */
export function erreurDe(e) {
  if (e instanceof ErreurOperation || e instanceof ErreurRevision) return { code: e.code, message: e.message, refs: e.refs?.length ? e.refs : null };
  if (e instanceof ParametresRedecoupageInvalides) return { code: "VALIDATION_ERROR", message: `Paramètres refusés : ${e.messages.join(" ; ")}`, refs: null };
  throw e;
}

/**
 * Environnement d'une variante (_env) : plan à la version voulue, niveau
 * (format du générateur, plan_version = cette version), statut du niveau,
 * réglages des gammes de l'étude (null = défauts), relevé technique
 * (contexteNiveau), paramètres de redécoupage → { env, poids, rp }.
 */
export function environnement({ plan, level, statut, configGammes = null, survey = {}, params = {} }) {
  const rp = normaliserParametresB(params ?? {});
  const { gamme, poids } = gammeEtPoids(configGammes, rp.generation);
  return { env: construireEnvironnement(plan, level, statut, rp.generation, gamme, survey ?? {}), poids, rp };
}

/** Lots d'un scénario 3A pour la copie de travail (_scenario_base). */
const lotsDe = (sc) => sc.units.map((u) => ({ label: u.label, rooms: u.rooms }));

/**
 * « Modifier la distribution » (create_from_scenario) : copie de travail d'un
 * scénario 3A (le scénario reste inchangé). Paramètres = ceux de la recherche
 * 3A (generation) sauf paramètres explicites. Le plan est celui de la version
 * de la recherche.
 */
export function creerDepuisScenario({ ctx, scenario, parametresRecherche, params = null, label = null, base }) {
  try {
    const { env, poids, rp } = environnement({ ...ctx, params: params ?? { generation: parametresRecherche } });
    const st = etatInitial(env, lotsDe(scenario), scenario.circulations, rp.partition_thickness_m);
    const variante = nouvelleVariante({
      id: null, level_id: ctx.level.level_id, source_scenario_id: scenario.id, plan_version: ctx.level.plan_version,
      state_version: ctx.level.state_version, label: label || `Variante de ${scenario.label}`, origin: "MANUAL",
      params: parametresBEnregistres(rp), state: st, evaluation: evaluer(st, env, poids),
      operation: { op: "copy_scenario", scenario_id: scenario.id }, base,
    });
    return { ok: true, variante };
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
}

/**
 * Générateur mode B (generate_variants) : variantes redécoupées d'un même lot,
 * à partir d'un scénario 3A (plan de sa recherche) ou du plan sans affectation.
 * Refus si la géométrie du niveau n'est pas validée sur sa version courante
 * (rien n'est créé). Seules les variantes admissibles sont renvoyées.
 */
export function genererLot({ ctx, scenario = null, params = {}, base, lotId = null }) {
  let rp, env, poids, depart;
  try {
    ({ env, poids, rp } = environnement({ ...ctx, params }));
    depart = etatInitial(env, scenario ? lotsDe(scenario) : null, scenario ? scenario.circulations : null, rp.partition_thickness_m);
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
  if (!env.status?.available_for_generator) return { ok: false, erreur: { code: "GENERATION_REFUSED", message: MSG_GEOMETRIE_NON_VALIDEE, refs: null } };
  const res = genererVariantes(depart, env, rp, poids);
  const variantes = res.variants.map((x) => nouvelleVariante({
    id: null, level_id: ctx.level.level_id, source_scenario_id: scenario?.id ?? null, plan_version: ctx.level.plan_version,
    state_version: ctx.level.state_version, label: `Redécoupage ${x.rank}`, origin: "GENERATED", batch_id: lotId, rank: x.rank,
    template: x.template, params: parametresBEnregistres(rp), state: x.state, evaluation: x.evaluation,
    operation: { op: "generate", template: x.template }, base,
  }));
  return { ok: true, status: res.status, generator_version: res.generator_version, diagnostics: res.diagnostics, variantes };
}

/** Aperçu avant validation (preview) : rien n'est écrit ; un refus est renvoyé avec sa raison. */
export function apercuOperation({ ctx, variante, op }) {
  try {
    const { env, poids } = environnement({ ...ctx, params: variante.params });
    return { ok: true, apercu: apercuPublic(apercu(variante, op, env, poids)) };
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
}

/**
 * Opération validée (apply) : nouvelle révision (tête + 1), pile « rétablir »
 * vidée. `base` : base de calcul sur la version de plan de la variante ;
 * `baseVersion` : version de la variante sur laquelle l'action est basée.
 * → { ok, variante } (la révision ajoutée est la dernière) ou { ok: false, erreur }.
 */
export function appliquerOperation({ ctx, variante, op, base, baseVersion = variante.version }) {
  try {
    const { env, poids } = environnement({ ...ctx, params: variante.params });
    return { ok: true, variante: appliquerRevision(variante, op, baseVersion, env, poids, base) };
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
}

/** Options du rebasage (_rebase_plan) : comparaison, environnements ancien et nouveau, réglages PRO. */
function optionsRebasage({ ctxAncien, ctxNouveau, variante, planAncien, planNouveau, baseActuelle, fiches = [], reglagesPro = {}, resolutions = {} }) {
  const lireFiche = (scope, version) => fiches.find((f) => f.scope === scope && f.version === version) ?? { data: {}, alignment: null };
  const ancien = environnement({ ...ctxAncien, params: variante.params });
  const nouveau = environnement({ ...ctxNouveau, params: variante.params });
  return {
    comparaison: comparer(variante, { planAncien, planNouveau, baseActuelle, fiches: lireFiche }),
    envAncien: ancien.env, envNouveau: nouveau.env, poidsNouveau: nouveau.poids, reglagesPro: reglagesPro ?? {}, resolutions: resolutions ?? {},
  };
}

/** Comparaison avec le dernier relevé (rebase_preview) : conflits, correspondances, réévaluation. Rien n'est écrit. */
export function apercuRebasage(args) {
  try {
    return { ok: true, plan: planPublic(planRebasage(args.variante, optionsRebasage(args))) };
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
}

/** Actualisation (rebase_apply) : nouvelle révision annulable, ou refus sans écriture. */
export function rebaser(args) {
  try {
    return { ok: true, variante: appliquerRebasage(args.variante, args.baseVersion ?? args.variante.version, args.token, args.confirm === true, optionsRebasage(args)) };
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
}

/**
 * Verdicts des règles PRO sur la révision courante (evaluate_variant) : lecture
 * seule ; réglages PRO de l'étude ; le statut technique n'est jamais assoupli.
 * → { ok, evaluation: { results, summary } } ou { ok: false, erreur }.
 */
export function reglesPro({ ctx, variante, reglagesPro = {} }) {
  try {
    const { env } = environnement({ ...ctx, params: variante.params });
    const cur = variante.revisions.find((r) => r.revision === variante.current_revision);
    const results = evaluerPro({ state: cur.state, evaluation: cur.evaluation, env, others: [] }, effective(reglagesPro ?? {}));
    return { ok: true, evaluation: { revision: cur.revision, results, summary: { ...combine(cur.evaluation.status, results), architecture: archNote(results) } } };
  } catch (e) {
    if (e instanceof Error && !(e instanceof ErreurOperation) && !(e instanceof ErreurRevision) && !(e instanceof ParametresRedecoupageInvalides)) {
      return { ok: false, erreur: { code: "INVALID_PARAMETER", message: e.message, refs: null } };
    }
    return { ok: false, erreur: erreurDe(e) };
  }
}
