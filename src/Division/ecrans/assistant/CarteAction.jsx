// ─────────────────────────────────────────────────────────────────────────────
// Assistant IA — carte d'une action proposée (ActionCard de Profero Plan) :
// résumé, motif, tableau avant / après, paramètres exacts, effet, et les deux
// seuls boutons qui peuvent déclencher une écriture : Confirmer / Refuser.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { statutAction, texteChangement, texteResultat } from "../../assistant/assistant.js";
import { Pastille } from "../decoupes/elements.jsx";
import { TITRES_REGLES, traduireTexte } from "../vocabulaire.js";
import DetailsTechniques from "../DetailsTechniques.jsx";

export default function CarteAction({ T, s, action, occupe, lectureSeule, onDecider }) {
  const st = statutAction(action.statut);
  const p = action.apercu || {};
  const resultat = action.statut !== "PENDING" ? texteResultat(action.type, action.resultat) : null;
  return (
    <div data-plan-v2-action={action.statut} style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", background: T.bg, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
        <b style={{ fontSize: 13 }}>{traduireTexte(p.summary)}</b><Pastille genre={st.genre}>{st.texte}</Pastille>
      </div>
      {p.rationale ? <div style={{ fontSize: 12, color: T.textSub }}>Motif : {traduireTexte(p.rationale)}</div> : null}
      {p.changes?.length > 0 && (
        <table style={{ borderCollapse: "collapse", fontSize: 12 }} data-plan-v2-action-changements="">
          <thead><tr><th style={s.th}>Élément</th><th style={s.th}>Avant</th><th style={s.th}>Après</th></tr></thead>
          <tbody>{p.changes.map((c, i) => (
            <tr key={i}><td style={s.td}>{c.element != null ? traduireTexte(String(c.element)) : c.rule_id != null ? (TITRES_REGLES[c.rule_id] ?? String(c.rule_id)) : ""}</td><td style={s.td}>{c.before_text ?? texteChangement(c.before)}</td>
              <td style={{ ...s.td, fontWeight: 700 }}>{c.after_text ?? texteChangement(c.after)}</td></tr>))}</tbody>
        </table>
      )}
      {p.params && (
        <DetailsTechniques T={T}><div>Paramètres exacts :</div>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, margin: 0 }}>{JSON.stringify(p.params, null, 1)}</pre></DetailsTechniques>
      )}
      {p.effect ? <div style={{ fontSize: 12 }}>{traduireTexte(p.effect)}</div> : null}
      {action.statut === "PENDING" && !lectureSeule && (
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" disabled={occupe} onClick={() => onDecider(action, true)} style={s.boutonPrincipal(!occupe)} data-plan-v2-confirmer={action.id}>Confirmer</button>
          <button type="button" disabled={occupe} onClick={() => onDecider(action, false)} style={s.boutonDiscret} data-plan-v2-refuser={action.id}>Refuser</button>
        </div>
      )}
      {resultat && <div style={{ fontSize: 12, color: T.textSub }} data-plan-v2-action-resultat="">Résultat : {resultat}</div>}
    </div>
  );
}
