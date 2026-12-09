// Propositions d'affectations enregistrées comme NOUVELLES variantes (origine USAGES) — réécriture pure de
// generate_usage_variants (app/persistence/redistribution.py de Profero Plan).
//
// Le générateur tourne sur la révision COURANTE de la variante de départ ; chaque proposition devient une
// variante neuve (révision 1, opération « apply_uses », statut PROPOSED). La variante de départ, le scénario
// et le plan source restent intacts. Ce que Profero Plan lit en base (environnement du niveau, poids, réglages
// PRO, base de calcul) et les identifiants qu'il tire au hasard sont fournis par l'appelant. Module pur.

import { effective } from "../regles/proReferentiel.mjs";
import { evaluer } from "../redecoupage/evaluation.mjs";
import { normaliserParametresB, parametresBEnregistres } from "../redecoupage/generateurB.mjs";
import { nouvelleVariante, revision } from "../redecoupage/revisions.mjs";
import { genererUsages, normaliserParametresUsages } from "./generateurUsages.mjs";

/** Nom de la découpe d'origine (pas d'empilement « — affectation 1 — affectation 2 »). */
export const racineLibelle = (libelle) => String(libelle ?? "").split(" — affectation ")[0];

/**
 * → { batch_id, status, generator_version, diagnostics, variants: [variante JS (revisions incluses)] }.
 * options : { env, poids, reglagesPro (réglages enregistrés, {} = recommandés), parametres (UsageParams),
 *   base (base de calcul à la version du plan de la variante), versionPlan : { version, state_version },
 *   batchId, ids : identifiants des nouvelles variantes (dans l'ordre des rangs) }.
 * Lève ErreurParametresUsages (paramètres refusés) avant tout calcul.
 */
export function proposerAffectations(depart, { env, poids = {}, reglagesPro = {}, parametres = {}, base = null, versionPlan = null,
  batchId = null, ids = [] }) {
  const prm = normaliserParametresUsages(parametres);
  const cur = revision(depart);
  const res = genererUsages(cur.state, cur.evaluation, env, effective(reglagesPro), prm);
  const pv = versionPlan ?? { version: depart.plan_version, state_version: depart.state_version };
  const params = parametresBEnregistres(normaliserParametresB(depart.params ?? {}));
  const root = racineLibelle(depart.label);
  const variants = res.variants.map((x, i) => nouvelleVariante({
    id: ids[i] ?? null, level_id: depart.level_id, source_scenario_id: depart.source_scenario_id ?? null,
    plan_version: pv.version, state_version: pv.state_version || pv.version, label: `${root} — affectation ${x.rank}`,
    origin: "USAGES", batch_id: batchId, rank: x.rank,
    template: { kind: "USAGES", base_variant_id: depart.id, base_revision: cur.revision, typologies: x.typologies,
      architecture: x.architecture, why: x.why, rules: x.rules, key: x.key },
    params, state: x.state, evaluation: evaluer(x.state, env, poids),
    operation: { op: "apply_uses", uses: x.uses, status: "PROPOSED" }, base,
  }));
  return { batch_id: batchId, status: res.status, generator_version: res.diagnostics.generator_version,
    diagnostics: res.diagnostics, variants };
}
