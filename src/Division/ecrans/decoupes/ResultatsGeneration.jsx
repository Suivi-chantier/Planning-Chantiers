// Écran « Découpes » (mode A) — onglet « Résultats » (CutsInspector) :
// ligne de résumé (nombre de scénarios, « recherche non exhaustive » si la
// limite a coupé la recherche ; versions et durée dans « Détails techniques »), raisons d'une absence de
// solution (recherche allée au bout ou coupée par sa limite, raisons du générateur)
// avec « Relancer en exploration » si la recherche visait un nombre exact,
// bouton « Comparer (n/3) », cartes des scénarios.
import React from "react";
import { aucunScenario, basculerComparaison, detailsGeneration, resumeGeneration } from "./decoupes.js";
import DetailsTechniques from "../DetailsTechniques.jsx";
import { traduireTexte } from "../vocabulaire.js";
import { Alerte } from "./elements.jsx";
import CarteScenario from "./CarteScenario.jsx";

export default function ResultatsGeneration({ T, s, run, objets, versionPlan, affiche, onAfficher, comparaison, onComparaison, onComparer,
  selection, onRetenir, onModifier, modifierOccupe, lectureSeule, avant = null, onRelancerExploration = null, relanceEnCours = false }) {
  if (!run) return <>{avant}<div style={s.vide}>Aucune recherche lancée sur ce niveau.</div></>;
  const nbCompare = comparaison.length;
  const aucun = aucunScenario(run);
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-run={run.status} data-plan-v2-exhaustive={String(run.exhaustive)} data-plan-cible-action="resultats-recherche">
      {avant}
      <div style={{ fontSize: 12, color: T.textSub }} data-plan-v2-resume-run="">{resumeGeneration(run)}
        <DetailsTechniques T={T}>{detailsGeneration(run).map((x) => <div key={x}>{x}</div>)}</DetailsTechniques></div>
      {!run.exhaustive && !aucun && (
        <Alerte genre="conditionnel">Recherche non exhaustive : la limite de temps a coupé l'exploration. D'autres découpes, éventuellement meilleures, peuvent exister.</Alerte>
      )}
      {versionPlan != null && run.plan_version !== versionPlan && (
        <Alerte genre="conditionnel">Recherche faite sur la version {run.plan_version} du plan ; le plan est maintenant en version {versionPlan} : relancez pour en tenir compte.</Alerte>
      )}
      {aucun && (
        <Alerte genre="conditionnel" titre={aucun.titre} data-plan-v2-aucune-solution="" data-plan-v2-coupee={String(aucun.coupee)}>
          <ul style={{ margin: 0, paddingLeft: 16 }}>{aucun.raisons.map((r, i) => <li key={i}>{traduireTexte(r)}</li>)}</ul>
          {aucun.relancerExploration && onRelancerExploration && (<>
            <div style={{ marginTop: 8 }}>Le plus simple : laisser le générateur proposer plusieurs nombres de logements.</div>
            <button type="button" disabled={relanceEnCours} onClick={onRelancerExploration} data-plan-v2-relancer-exploration=""
              style={{ ...s.boutonPrincipal(!relanceEnCours), marginTop: 8 }}>{relanceEnCours ? "Recherche en cours…" : "Relancer en exploration"}</button>
          </>)}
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
