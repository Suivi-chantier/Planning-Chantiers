// Écran « Usages » — carte d'une proposition d'affectation (ProposalCard de Profero Plan) : typologies,
// note architecturale PROVISOIRE à part du score géométrique, règles satisfaites / non satisfaites /
// non évaluables, usages proposés, explications.
import React, { useState } from "react";
import { Pastille } from "../decoupes/elements.jsx";
import { fmt, resumeProposition } from "./usagesEcran.js";
import { traduireTexte } from "../vocabulaire.js";

export default function CarteAffectation({ T, s, p, enregistree, onOuvrir }) {
  const [details, setDetails] = useState(p.rank === 1);
  const r = resumeProposition(p);
  const a = r.architecture;
  return (
    <article data-plan-v2-carte-affectation={p.rank} style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: "8px 10px",
      display: "flex", flexDirection: "column", gap: 5, background: T.surface }}>
      <div style={{ fontWeight: 800, fontSize: 13.5 }}>Affectation {p.rank} · {r.typologies || "typologie inconnue"}</div>
      <div style={{ fontSize: 12.5 }}>
        Note architecturale (provisoire) : <b data-plan-v2-note-archi="">{a?.note == null ? "non calculable" : `${fmt(a.note)}/100`}</b>
        {a && ` · couverture ${Math.round(a.coverage * 100)} %`}
      </div>
      <div style={{ fontSize: 12, color: T.textSub }}>Score géométrique (séparé) : {r.score == null ? "inconnu" : `${fmt(r.score)}/100`}</div>
      {a && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Pastille genre="valide">{a.passed.length} satisfaite(s)</Pastille>
          <Pastille genre="conditionnel">{a.failed.length} non satisfaite(s)</Pastille>
          <Pastille genre="inconnu">{a.not_evaluable.length} non évaluable(s)</Pastille>
        </div>
      )}
      <div style={{ fontSize: 12 }}>{r.usages.join(" · ")}</div>
      <button type="button" onClick={() => setDetails(!details)} aria-expanded={details} style={{ ...s.boutonDiscret, alignSelf: "flex-start" }}>
        {details ? "▾" : "▸"} Pourquoi cette proposition</button>
      {details && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11.5 }}>{r.why.map((w, i) => <li key={i}>{traduireTexte(w)}</li>)}</ul>}
      <div>
        {enregistree
          ? <button type="button" onClick={onOuvrir} style={s.bouton(true)}>Ouvrir</button>
          : <span style={{ fontSize: 12, color: T.textMuted }}>Non enregistrée : ne peut pas être ouverte.</span>}
      </div>
    </article>
  );
}
