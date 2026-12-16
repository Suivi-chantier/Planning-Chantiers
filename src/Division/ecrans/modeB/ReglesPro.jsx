// Écran mode B — verdicts des règles architecturales PRO sur la révision
// courante de la variante (RulesInspection de Profero Plan) : satisfaites,
// non satisfaites, non évaluables (données manquantes), désactivées, réserves.
// Calcul dans le Web Worker ; lecture seule. La note architecturale est
// provisoire et toujours affichée à part du score géométrique.
import React, { useEffect, useState } from "react";
import { Pastille, Repli } from "../decoupes/elements.jsx";
import { STATUTS_REGLE, detailRegle, scoreTexteVariante, statutVariante, syntheseRegles } from "./modeB.js";
import { traduireTexte } from "../vocabulaire.js";
import DetailsTechniques from "../DetailsTechniques.jsx";
import { VAR } from "../couleursPlan.js";

export default function ReglesPro({ T, vue, evaluerRegles }) {
  const [etat, setEtat] = useState({ ev: null, erreur: null });
  const cle = `${vue.id}:${vue.version}:${vue.current_revision}`;
  useEffect(() => {
    let vivant = true;
    setEtat({ ev: null, erreur: null });
    evaluerRegles().then((r) => { if (vivant) setEtat({ ev: r.evaluation ?? null, erreur: r.erreur ?? null }); });
    return () => { vivant = false; };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  if (etat.erreur) return <div style={{ fontSize: 12, color: VAR.etat.bloquant.texte }}>Règles non évaluées : {etat.erreur}</div>;
  if (!etat.ev) return <div style={{ fontSize: 12, color: T.textMuted }}>Évaluation des règles…</div>;
  const s = syntheseRegles(etat.ev);
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 6 }} data-plan-v2-regles-pro={etat.ev.revision}>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {s.compteurs.map((c) => <Pastille key={c.statut} genre={STATUTS_REGLE[c.statut].genre}>{c.texte}</Pastille>)}
      </div>
      {s.note && <div style={{ fontSize: 12 }} data-plan-v2-note-architecturale="">{s.note}</div>}
      <div style={{ fontSize: 11.5, color: T.textMuted }}>
        Score géométrique (séparé) : {scoreTexteVariante(vue.evaluation)} · statut technique {statutVariante(s.statutTechnique).texte.toLowerCase()} (jamais assoupli par les règles d'aménagement)
      </div>
      {s.groupes.map((g) => (
        <Repli key={g.statut} T={T} titre={`${g.titre} (${g.regles.length})`} ouvert={g.ouvert}>
          <ul style={{ margin: 0, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
            {g.regles.map((r) => (
              <li key={r.rule_id} style={{ fontSize: 12 }} data-plan-v2-regle={r.rule_id}>
                <Pastille genre={STATUTS_REGLE[r.status].genre}>{STATUTS_REGLE[r.status].texte}</Pastille> <b>{r.title}</b>{detailRegle(r)}
                {r.missing_data?.length > 0 && <div style={{ fontSize: 11, color: T.textMuted }}>Données nécessaires : {r.missing_data.join(" ; ")}</div>}
                {(r.explanations || []).slice(0, 2).map((x, i) => <div key={i} style={{ fontSize: 11.5 }}>{traduireTexte(x)}</div>)}
              </li>
            ))}
          </ul>
        </Repli>
      ))}
      {s.reserves.length > 0 && (
        <Repli T={T} titre={`Réserves techniques (${s.reserves.length})`}>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5 }}>{s.reserves.map((r) => <li key={r}>{traduireTexte(r)}</li>)}</ul>
        </Repli>
      )}
      <DetailsTechniques T={T}>{etat.ev.results.map((r) => <div key={r.rule_id}>{r.rule_id} — {r.title}</div>)}</DetailsTechniques>
    </section>
  );
}
