// ─────────────────────────────────────────────────────────────────────────────
// Assistant IA — une réponse : texte rédigé (rubriques Faits vérifiés /
// Hypothèses / Recommandations / Limites), consommation, données manquantes,
// avertissements, actions proposées, données calculées par l'application
// (résultats des outils), toujours SÉPARÉS comme dans Profero Plan.
// Pièces : tout identifiant resté dans le texte (obj-0028…) est remplacé par le
// nom lisible du plan (remplacerNomsPieces), pour le niveau de la question.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { blocsTexte, ligneUsage, remplacerNomsPieces } from "../../assistant/assistant.js";
import { Alerte, Pastille, Repli } from "../decoupes/elements.jsx";
import CarteAction from "./CarteAction.jsx";
import DetailsTechniques from "../DetailsTechniques.jsx";

function Texte({ T, texte }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
      {blocsTexte(texte).map((b, i) => (b.genre === "rubrique"
        ? <div key={i} style={{ marginTop: 8 }}>{b.pastille ? <Pastille genre={b.pastille}>{b.titre}</Pastille> : <b>{b.titre}</b>}<span style={{ fontSize: 12, color: T.textSub }}>{b.suite}</span></div>
        : b.genre === "puce" ? <div key={i} style={{ paddingLeft: b.sous ? 24 : 12 }}>• {b.texte}</div>
          : <p key={i} style={{ margin: 0 }}>{b.texte}</p>))}
    </div>
  );
}

export default function MessageAssistant({ T, s, m, actions, occupe, lectureSeule, onDecider, niveauId = null, nomsPour = () => null }) {
  if (m.role === "user") {
    return <div style={{ alignSelf: "flex-end", maxWidth: "85%", background: s.accent.fond10, borderRadius: 12, padding: "8px 12px", fontSize: 13 }}>{m.text}</div>;
  }
  const props = (m.proposals || []).map((id) => actions.find((a) => a.id === id)).filter(Boolean);
  return (
    <div data-plan-v2-reponse-assistant="" style={{ display: "flex", flexDirection: "column", gap: 8, borderLeft: `3px solid ${T.border}`, paddingLeft: 8 }}>
      {m.simulated
        ? <div style={{ fontSize: 12, fontWeight: 700, color: s.etats.reserve.texte }} data-plan-v2-simule="">Exemple, réponse simulée (aucun appel au modèle)</div>
        : <div data-plan-v2-usage=""><DetailsTechniques T={T}><div>{ligneUsage(m)}</div></DetailsTechniques></div>}
      <Texte T={T} texte={remplacerNomsPieces(m.text, nomsPour(niveauId))}/>
      {m.missing_data?.length > 0 && <Repli T={T} titre={`Données manquantes (${m.missing_data.length})`}>
        <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>{m.missing_data.map((x) => <li key={x}>{x}</li>)}</ul></Repli>}
      {(m.warnings || []).map((w) => <Alerte key={w} genre="conditionnel">{w}</Alerte>)}
      {props.map((a) => <CarteAction key={a.id} T={T} s={s} action={a} occupe={occupe} lectureSeule={lectureSeule} onDecider={onDecider}
        noms={nomsPour(a.contenu?.level_id || niveauId)}/>)}
      {m.computed?.length > 0 && <Repli T={T} titre={`Données calculées par l'application (${m.computed.length})`}>
        {m.computed.map((c, i) => (
          <div key={i} style={{ fontSize: 12 }}>
            <Pastille genre={c.ok ? (c.kind === "PROPOSITION" ? "info" : "valide") : "bloquant"}>{c.label || c.tool}</Pastille>
            {!c.ok && <span> refusé : {String(c.error?.error ?? "")}</span>}
            <details><summary>Arguments et résultat</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: 0 }}>{JSON.stringify({ arguments: c.arguments, result: c.result ?? c.error }, null, 1).slice(0, 6000)}</pre></details>
          </div>))}
      </Repli>}
    </div>
  );
}
