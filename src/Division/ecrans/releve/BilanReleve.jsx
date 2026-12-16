// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — bilan de préparation du relevé technique (ReadinessView
// de Profero Plan) : complétude par rubrique, aptitude par type de découpe,
// compléments prioritaires, indispensables, non confirmés, inventaire.
// Affichage seulement : le bilan est calculé par src/Division/releve/bilan.mjs
// (via ecranReleve.mjs). Une aptitude qu'on ne sait pas encore calculer
// s'affiche « non calculable », jamais « prête ».
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { aptitudesAffichees, largeurBarre, suggestionsAffichees, suggestionsRegroupees, MSG_REGLES } from "./ecranReleve.js";
import { libelleCode, libelleDebloque, libelleRegle, traduireTexte } from "../vocabulaire.js";
import DetailsTechniques from "../DetailsTechniques.jsx";
import { VAR, tonStatut } from "../couleursPlan.js";

const pct = (x) => `${Math.round(x * 100)} %`;

// Pastille d'état : ton de couleursPlan.mjs (succes, reserve, bloquant, inconnu, info).
export function Pastille({ ton = "inconnu", children, titre }) {
  const c = VAR.etat[ton] || VAR.etat.inconnu;
  return (
    <span title={titre} data-plan-v2-pastille={ton} style={{ display: "inline-block", padding: "1px 8px", borderRadius: 999, border: `1px solid ${c.bord}`, color: c.texte, background: c.fond,
      fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{children}</span>
  );
}

function Repli({ T, titre, ouvert = false, children }) {
  const [o, setO] = useState(ouvert);
  return (
    <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 6, marginTop: 6 }}>
      <button type="button" onClick={() => setO(!o)} aria-expanded={o}
        style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: T.text, fontWeight: 700, fontSize: 12.5, fontFamily: "inherit" }}>
        {o ? "▾" : "▸"} {titre}
      </button>
      {o && <div style={{ marginTop: 4 }}>{children}</div>}
    </div>
  );
}

export default function BilanReleve({ T, bilan, erreurPreparation = null, erreurRegles = null, aVariante = false }) {
  const r = bilan;
  const aptitudes = aptitudesAffichees(r, { erreurPreparation, aVariante });
  const suggestions = suggestionsRegroupees(suggestionsAffichees(r, { aVariante }));
  const nonConfirmes = r.to_confirm.length + r.unconfirmed_elements.length;
  const petit = { fontSize: 12, color: T.textSub };
  return (
    <section data-releve-bilan="" style={{ fontSize: 12.5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <b style={{ fontSize: 13.5 }}>Bilan de préparation</b>
        <span>complétude <b data-releve-completude={r.completeness}>{pct(r.completeness)}</b></span>
      </div>
      {r.sections.map((s) => (
        <div key={s.key} title={s.title} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 90px 42px", gap: 8, alignItems: "center", marginTop: 3 }}>
          <span style={petit}>{s.key}. {s.title}</span>
          <span style={{ display: "block", height: 6, borderRadius: 3, background: T.border, overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: largeurBarre(s.completeness), background: VAR.accent.barre }}/>
          </span>
          <span style={{ ...petit, textAlign: "right" }}>{pct(s.completeness)}</span>
        </div>
      ))}
      <div data-releve-aptitudes="" style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
        {aptitudes.map((a) => (
          <div key={a.cle} data-apt={a.cle} data-statut={a.statut}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{a.libelle}</span><Pastille ton={tonStatut(a.statut)} titre={traduireTexte(a.explication)}>{a.etat}</Pastille>
            </div>
            {a.statut !== "READY" && <div style={petit}>{traduireTexte(a.explication)}</div>}
            {a.aide && <div data-apt-aide="" style={petit}>{a.aide}</div>}
          </div>
        ))}
      </div>
      {suggestions.length > 0 && (
        <Repli T={T} titre="À compléter en priorité" ouvert>
          <ol data-releve-suggestions="" style={{ margin: 0, paddingLeft: 18 }}>{suggestions.map((x) => (
            <li key={x.texte}>{x.texte}{x.unlocks.length > 0 && <span style={{ color: T.textMuted }}> — débloque : {x.debloque}</span>}</li>))}</ol>
        </Repli>)}
      {r.essential_missing.length > 0 && (
        <Repli T={T} titre={`Indispensable à compléter (${r.essential_missing.length})`} ouvert>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{r.essential_missing.map((m) => (
            <li key={m.section + m.key}>☐ {m.label} <span style={{ color: T.textMuted }}>(rubrique {m.section} · utile pour : {libelleDebloque(m.essential_for)})</span></li>))}</ul>
        </Repli>)}
      {nonConfirmes > 0 && (
        <Repli T={T} titre={`Non confirmé (${nonConfirmes})`}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{r.to_confirm.map((x) => <li key={x.key}>{x.label}</li>)}
            {r.unconfirmed_elements.map((x) => <li key={x.id}>{libelleCode(x.type)} — {x.confirmation === "OBSERVED" ? "observé" : x.confirmation === "PROPOSED" ? "supposé" : "inconnu"}</li>)}</ul>
        </Repli>)}
      {Object.keys(r.inventory).length > 0 && (
        <Repli T={T} titre="Éléments du plan par statut">
          <table style={{ borderCollapse: "collapse", fontSize: 12 }}><thead><tr>{["Type", "confirmés", "observés", "supposés", "projetés"].map((h) => <th key={h} style={{ textAlign: "left", paddingRight: 10 }}>{h}</th>)}</tr></thead>
            <tbody>{Object.entries(r.inventory).sort().map(([t, n]) => (
              <tr key={t}><td style={{ paddingRight: 10 }}>{libelleCode(t)}</td><td>{n.confirmed}</td><td>{n.observed}</td><td>{n.proposed + n.unknown}</td><td>{n.planned}</td></tr>))}</tbody></table>
        </Repli>)}
      {erreurRegles && <div style={{ ...petit, color: VAR.etat.bloquant.texte }} data-releve-regles-erreur="">{MSG_REGLES} ({erreurRegles}).</div>}
      {r.rules_not_evaluable.length > 0 && (
        <Repli T={T} titre={`Règles d'aménagement Profero non évaluables (${r.rules_not_evaluable.length})`}>
          <div style={petit} data-releve-regles-sujet={r.rules_not_evaluable[0].subject}>Évaluées sur : {traduireTexte(r.rules_not_evaluable[0].subject)}.</div>
          <ul style={{ margin: 0, paddingLeft: 18 }} data-releve-regles={r.rules_not_evaluable.length}>
            {r.rules_not_evaluable.map((x) => <li key={x.rule_id}>{x.title} : {x.missing_data.map(traduireTexte).join(", ")}</li>)}</ul>
          <DetailsTechniques T={T}>{r.rules_not_evaluable.map((x) => <div key={x.rule_id}>{x.rule_id} — {libelleRegle(x.rule_id)}</div>)}</DetailsTechniques>
        </Repli>)}
      {r.reserves.length > 0 && (
        <Repli T={T} titre={`Réserves techniques (${r.reserves.length})`}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{r.reserves.map((x, i) => <li key={i}>{traduireTexte(x)}</li>)}</ul></Repli>)}
      <p style={{ ...petit, marginTop: 8 }}>{r.note}</p>
    </section>
  );
}
