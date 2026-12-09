// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — copie de travail d'un scénario 3A retenu
// (create_from_scenario de Profero Plan) : pièces du plan, lots et
// circulations du scénario, paramètres de la recherche 3A. Le scénario et le
// plan source restent inchangés. Module pur, partagé par les écrans Usages
// (tâche 16) et Découpes mode B (tâche 15, « Modifier la distribution »).
// ─────────────────────────────────────────────────────────────────────────────
import { etatInitial } from "./contexte.mjs";
import { evaluer } from "./evaluation.mjs";
import { nouvelleVariante } from "./revisions.mjs";
import { normaliserParametresB, parametresBEnregistres } from "./generateurB.mjs";

/**
 * scenario : ligne division_scenarios avec ses lots ; generation : sa ligne division_generations.
 * `params` (facultatif) : paramètres de redécoupage explicites, sinon ceux de la recherche 3A
 * (generation) ; `label` (facultatif) : nom, sinon « Variante de <scénario> ».
 */
export function copieDeTravail({ env, poids, base, scenario, generation, niveauId, params = null, label = null }) {
  const rp = normaliserParametresB(params ?? { generation: generation.parametres });
  const units = (scenario.lots ?? []).map((l) => ({ label: l.libelle, rooms: l.pieces }));
  const st = etatInitial(env, units, scenario.circulations ?? [], rp.partition_thickness_m);
  return nouvelleVariante({ id: null, level_id: niveauId, source_scenario_id: scenario.id, plan_version: env.level.plan_version,
    state_version: env.level.state_version, label: label || `Variante de ${scenario.libelle}`, origin: "MANUAL",
    params: parametresBEnregistres(rp), state: st, evaluation: evaluer(st, env, poids),
    operation: { op: "copy_scenario", scenario_id: scenario.id }, base });
}
