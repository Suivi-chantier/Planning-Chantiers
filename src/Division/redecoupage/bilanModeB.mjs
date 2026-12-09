// Entrées « mode B » du bilan de préparation du relevé technique (releve/bilan.mjs) — réécriture pure de
// survey.service._latest_variant et survey.service._rules_not_evaluable de Profero Plan.
//
// Le bilan de préparation reçoit deux entrées qui dépendent des variantes 3B du niveau :
// - `aVariante` : une découpe (variante) existe pour ce niveau → aptitude « affectations » (USAGES) ;
// - `reglesNonEvaluables` : règles PRO non évaluables sur la DERNIÈRE variante du niveau (révision
//   courante), sinon sur le plan sans affectation (copie de travail initiale, paramètres par défaut).
// Module pur : la liste des variantes, leur révision courante et les environnements sont fournis.

import { evaluate as evaluerPro, NOT_EVALUABLE } from "../regles/proEvaluation.mjs";
import { effective } from "../regles/proReferentiel.mjs";
import { etatInitial } from "./contexte.mjs";
import { evaluer } from "./evaluation.mjs";

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Dernière variante d'un niveau (list_variants()[0]) : date de création décroissante, puis rang croissant
 * (sans rang en dernier, comme PostgreSQL), puis identifiant. `variantes` : [{ id, created_at, rank, … }].
 */
export function derniereVariante(variantes) {
  if (!variantes?.length) return null;
  const t = (v) => (v.created_at instanceof Date ? v.created_at.getTime() : Date.parse(v.created_at ?? 0) || 0);
  return [...variantes].sort((a, b) => t(b) - t(a)
    || (a.rank === null || a.rank === undefined ? 1 : 0) - (b.rank === null || b.rank === undefined ? 1 : 0)
    || (a.rank ?? 0) - (b.rank ?? 0) || cmp(a.id, b.id))[0];
}

/**
 * Règles PRO non évaluables pour le bilan (_rules_not_evaluable).
 * @param {object} p
 * @param {object|null} p.variante  dernière variante du niveau : { label, state, evaluation } (révision courante),
 *                                  ou null (aucune variante)
 * @param {object} p.env            environnement : celui de la variante, sinon celui du niveau avec les paramètres
 *                                  de redécoupage par défaut (construireEnvironnement(plan, niveau, statut, {}, gamme))
 * @param {object} p.poids          poids du score (sans variante seulement : évaluation du plan sans affectation)
 * @param {object} p.reglagesPro    réglages enregistrés des règles PRO ({} si aucun)
 * @param {Array}  p.autres         dernières variantes des AUTRES niveaux : [{ elevation_m, state, level_id }]
 * @returns {Array} [{ rule_id, title, missing_data, subject }]
 */
export function reglesNonEvaluables({ variante = null, env, poids = {}, reglagesPro = {}, autres = [] }) {
  let state, evaluation, subject;
  if (variante) {
    ({ state, evaluation } = variante);
    subject = variante.label;
  } else {
    state = etatInitial(env);
    evaluation = evaluer(state, env, poids);
    subject = "plan sans affectation";
  }
  const res = evaluerPro({ state, evaluation, env, others: autres }, effective(reglagesPro ?? {}));
  return res.filter((r) => r.status === NOT_EVALUABLE)
    .map((r) => ({ rule_id: r.rule_id, title: r.title, missing_data: r.missing_data, subject }));
}

/**
 * Les deux entrées du bilan de préparation qui viennent du mode B :
 * { aVariante, reglesNonEvaluables } (à passer telles quelles à bilanPreparation, avec les autres entrées).
 * Sans plan importé, Profero Plan ne calcule pas les règles (liste vide).
 */
export function entreesBilanModeB({ aPlan = true, variantes = [], revisionCourante = null, env, poids = {}, reglagesPro = {},
  autres = [] }) {
  if (!aPlan) return { aVariante: false, reglesNonEvaluables: [] };
  const v = derniereVariante(variantes);
  const variante = v ? { label: v.label, ...(revisionCourante ?? {}) } : null;
  return { aVariante: v !== null, reglesNonEvaluables: reglesNonEvaluables({ variante, env, poids, reglagesPro, autres }) };
}
