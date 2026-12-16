// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : règles Profero PRO-001 à 010 et données
// que ces règles liront sur ce plan (contexte construit depuis la préparation
// 3A : passages connus ou projetés avec le verdict du moteur de règles, entrées,
// fenêtres exploitables, chutes EU/EV confirmées). Les règles PRO jugent un
// découpage (lots, usages) : sur le plan seul elles sont « non évaluées »,
// jamais « satisfaites » ; elles s'appliquent aux scénarios et variantes.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { LIBELLE_CATEGORIE_PRO, LIBELLE_STATUT_PRO, LIBELLE_VERDICT, reglesProSurPlan } from "../../contraintes/analyseContraintes.js";
import { Pastille, Section, lienStyle } from "./uiContraintes.jsx";
import { VAR } from "../couleursPlan.js";
import DetailsTechniques from "../DetailsTechniques.jsx";

export default function ReglesPro({ T, analyse, reglagesPro, localiser }) {
  let regles = [];
  let erreur = null;
  try { regles = reglesProSurPlan(reglagesPro || {}); } catch (e) { erreur = String(e?.message || e); }
  const c = analyse.contexte;
  return (
    <Section T={T} titre={`Règles d'aménagement Profero (${regles.length})`} ouverte={false} data-plan-v2-regles-pro={regles.length}>
      {erreur && <div style={{ color: VAR.etat.bloquant.texte, fontSize: 12 }}>Réglages illisibles : {erreur}</div>}
      <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 4 }}>
        Ces règles jugent un découpage (logements, usages des pièces) : elles seront évaluées sur chaque scénario. Sur le plan seul, elles restent « non évaluées ».
      </div>
      <div style={{ fontWeight: 700, fontSize: 12, margin: "4px 0 2px" }}>Ce que les règles liront sur ce plan</div>
      {!c ? <div style={{ fontSize: 12, fontStyle: "italic", color: T.textMuted }}>inconnu (rapport de préparation non calculé)</div> : (
        <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5 }} data-plan-v2-contexte-pro="">
          <li>{c.liaisons.length} passage(s) utilisable(s){c.liaisons.length ? " : " : ""}
            {c.liaisons.map((l, i) => (
              <span key={l.id}>{i ? ", " : ""}<button type="button" style={lienStyle} onClick={() => localiser(l.id)}>{l.kind === "KNOWN" ? "connu" : "projeté"}</button>
                {l.kind === "PLANNED" ? ` (règles : ${LIBELLE_VERDICT[l.verdict] ?? "inconnu"})` : ""}</span>
            ))}</li>
          <li>{c.entrees.length} entrée(s) du niveau</li>
          <li>{c.fenetres} fenêtre(s) exploitable(s)</li>
          <li>{c.chutes.length} chute(s) EU/EV existante(s) confirmée(s)</li>
        </ul>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 6 }}><tbody>
        {regles.map((r) => (
          <tr key={r.id} style={{ borderBottom: `1px solid ${T.border}` }} data-plan-v2-regle-pro={r.id}>
            <td style={{ padding: "3px 4px" }}><b>{r.titre}</b><div style={{ fontSize: 11, color: T.textMuted }}>{LIBELLE_CATEGORIE_PRO[r.categorie]} · données : {r.donnees.join(" ; ")}</div></td>
            <td style={{ padding: "3px 4px", verticalAlign: "top" }}><Pastille genre={r.statut === "DISABLED" ? "neutral" : "unknown"}>{LIBELLE_STATUT_PRO[r.statut]}</Pastille></td>
          </tr>
        ))}
      </tbody></table>
      <DetailsTechniques T={T}>{regles.map((r) => <div key={r.id}>{r.id} — {r.titre}</div>)}</DetailsTechniques>
    </Section>
  );
}
