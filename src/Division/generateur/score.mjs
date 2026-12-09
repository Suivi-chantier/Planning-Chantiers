// Score d'optimisation des scénarios 3A (0–100, 5 critères pondérés) — réécriture de
// app/generator/scoring.py de Profero Plan (méthode : docs/generator.md#classement).
// Trois éléments SÉPARÉS : bloquants (scénario INVALIDE), réserves (comptées), score. Un critère sans
// information compte 0 et réduit la couverture : jamais une bonne note par défaut. Module pur.

import { pyRound, pySum } from "../regles/pyCompat.mjs";

export const PENALITES = { NON_BEARING: 10.0, UNKNOWN: 20.0, BEARING: 35.0, COMMON: 10.0 };
const CRITERES = ["quality", "work_simplicity", "area_efficiency", "technical_feasibility", "flexibility"];

/**
 * units : [{ area, comfort, light (null = inconnu), typology, principal, stack_d }] ;
 * modifications : [{ penalty_key }] ; weights : poids des 5 critères.
 */
export function noter(units, totalArea, privateArea, stacksKnown, maxDrainM, modifications, conditionalCount, weights) {
  const n = units.length;
  const known = {};
  const areaPart = pySum(units.map((u) => Math.min(1.0, u.area / (u.comfort * 1.25)))) / n;
  const lightKnown = units.map((u) => u.light).filter((x) => x !== null);
  const lightPart = lightKnown.length ? pySum(lightKnown) / n : 0.0;
  const quality = 100 * (0.5 * areaPart + 0.5 * lightPart);
  known.quality = 0.5 + 0.5 * (lightKnown.length / n);

  const simplicity = Math.max(0.0, 100 - pySum(modifications.map((m) => PENALITES[m.penalty_key])));
  known.work_simplicity = 1.0;

  const efficiency = totalArea ? (100 * privateArea) / totalArea : 0.0;
  known.area_efficiency = 1.0;

  let technical = null;
  if (stacksKnown) {
    const per = units.map((u) => (u.stack_d <= maxDrainM ? 100.0 : Math.max(0.0, 100 - 20 * (u.stack_d - maxDrainM))));
    technical = Math.max(0.0, pySum(per) / n - 10 * conditionalCount);
    known.technical_feasibility = 1.0;
  } else known.technical_feasibility = 0.0;

  const flexibility = (50 * new Set(units.map((u) => u.typology)).size) / n + (50 * units.filter((u) => u.principal >= 2).length) / n;
  known.flexibility = 1.0;

  const values = { quality, work_simplicity: simplicity, area_efficiency: efficiency, technical_feasibility: technical, flexibility };
  const tw = pySum(CRITERES.map((k) => weights[k]));
  const total = pySum(CRITERES.map((k) => weights[k] * (values[k] || 0.0))) / tw;
  const coverage = pySum(CRITERES.map((k) => weights[k] * known[k])) / tw;
  const out = {};
  for (const k of CRITERES) out[k] = values[k] !== null ? pyRound(values[k], 2) : null;
  return {
    ...out, total: pyRound(total, 2), coverage: pyRound(coverage, 3), weights: { ...weights },
    details: { light_known_units: lightKnown.length, units: n, quality_partial: lightKnown.length < n, method: "docs/generator.md#classement" },
  };
}
