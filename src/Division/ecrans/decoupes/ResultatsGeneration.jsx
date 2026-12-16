// Écran « Découpes » (mode A) — onglet « Résultats » (CutsInspector) :
// ligne de résumé (nombre de scénarios, « recherche non exhaustive » si la
// limite a coupé la recherche ; versions et durée dans « Détails techniques »), raisons d'une absence de
// solution, bouton « Comparer (n/3) », cartes des scénarios.
import React from "react";
import { basculerComparaison, detailsGeneration, resumeGeneration } from "./decoupes.js";
import DetailsTechniques from "../DetailsTechniques.jsx";
import { traduireTexte } from "../vocabulaire.js";
import { Alerte } from "./elements.jsx";
import CarteScenario from "./CarteScenario.jsx";

export default function ResultatsGeneration({ T, s, run, objets, versionPlan, affiche, onAfficher, comparaison, onComparaison, onComparer,
  selection, onRetenir, onModifier, modifierOccupe, lectureSeule, avant = null }) {
  if (!run) return <>{avant}<div style={s.vide}>Aucune recherche lancée sur ce niveau.</div></>;
  const nbCompare = comparaison.length;
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-run={run.status} data-plan-v2-exhaustive={String(run.exhaustive)}>
      {avant}
      <div style={{ fontSize: 11.5, color: T.textMuted }} data-plan-v2-resume-run="">{resumeGeneration(run)}
        <DetailsTechniques T={T}>{detailsGeneration(run).map((x) => <div key={x}>{x}</div>)}</DetailsTechniques></div>
      {!run.exhaustive && (
        <Alerte genre="conditionnel">Recherche non exhaustive : la limite de temps a coupé l'exploration. D'autres découpes, éventuellement meilleures, peuvent exister.</Alerte>
      )}
      {versionPlan != null && run.plan_version !== versionPlan && (
        <Alerte genre="conditionnel">Recherche faite sur la version {run.plan_version} du plan ; le plan est maintenant en version {versionPlan} : relancez pour en tenir compte.</Alerte>
      )}
      {run.status === "NO_SOLUTION" && (
        <Alerte genre="conditionnel" titre="Aucune découpe ne respecte les paramètres et les données" data-plan-v2-aucune-solution="">
          <ul style={{ margin: 0, paddingLeft: 16 }}>{(run.diagnostics?.reasons || []).map((r, i) => <li key={i}>{traduireTexte(r)}</li>)}</ul>
        </Alerte>
      )}
      {run.scenarios.length > 1 && (
        <button type="button" disabled={nbCompare < 2} onClick={onComparer} style={s.bouton(nbCompare >= 2)} data-plan-v2-ouvrir-comparateur="">
          Comparer ({nbCompare}/3)
        </button>
      )}
      {run.scenarios.map((sc) => (
        <CarteScenario key={sc.id || sc.rank} T={T} s={s} sc={sc} objets={objets} affiche={affiche === sc.rank}
          onAfficher={() => onAfficher(affiche === sc.rank ? null : sc.rank)}
          compare={comparaison.includes(sc.rank)} compareDesactive={nbCompare >= 3}
          onComparer={(coche) => onComparaison(basculerComparaison(comparaison, sc.rank, coche))}
          retenu={!!sc.id && selection?.scenario_id === sc.id} onRetenir={() => onRetenir(sc)}
          onModifier={onModifier ? () => onModifier(sc) : null} modifierOccupe={modifierOccupe} lectureSeule={lectureSeule}/>
      ))}
    </section>
  );
}
