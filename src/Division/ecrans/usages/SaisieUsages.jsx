// Écran « Usages » — saisie et statuts de l'usage de chaque pièce de la variante (SpaceUse et
// « Confirmer les usages proposés » de UsagePanel.tsx de Profero Plan). Une pièce sans usage reste
// « Inconnu » ; un usage verrouillé n'est modifiable qu'après déverrouillage (refus du moteur sinon).
import React from "react";
import { bilanSaisie, opConfirmerProposes, opUsage, opVerrou, usagesDesEspaces } from "../../usages/usages.js";
import { Pastille } from "../decoupes/elements.jsx";
import { OPTIONS_USAGE, fmt, libelleStatut } from "./usagesEcran.js";
import { DESSIN } from "../couleursPlan.js";

const GENRE_STATUT = { EXISTING_CONFIRMED: "valide", PROJECTED_CONFIRMED: "valide", PROPOSED: "conditionnel" };

function LignePiece({ T, s, x, choisie, occupe, lectureSeule, onChoisir, onOp }) {
  const bloque = occupe || lectureSeule;
  const cell = { padding: "4px 6px", borderTop: `1px solid ${T.border}`, fontSize: 12.5, verticalAlign: "middle" };
  return (
    <tr data-plan-v2-usage-piece={x.id} onClick={() => onChoisir(x.id)}
      style={{ background: choisie ? DESSIN.usageChoisiFond : undefined, cursor: "pointer" }}>
      <td style={cell}>{x.lot ?? <span style={{ color: T.textMuted }}>sans lot</span>}</td>
      <td style={{ ...cell, textAlign: "right" }}>{fmt(x.surface_m2)} m²</td>
      <td style={cell}>
        <select aria-label={`Usage de la pièce ${x.id}`} value={x.usage ?? ""} disabled={bloque || x.verrouille}
          onChange={(e) => onOp(opUsage(x.id, e.target.value, "PROJECTED_CONFIRMED"))} onClick={(e) => e.stopPropagation()}
          style={{ ...s.input, width: "auto", padding: "3px 6px", fontSize: 12.5 }}>
          <option value="">Inconnu</option>
          {OPTIONS_USAGE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </td>
      <td style={cell}>
        {x.statut ? <Pastille genre={GENRE_STATUT[x.statut]}>{libelleStatut(x)}</Pastille> : <span style={{ color: T.textMuted, fontSize: 11.5 }}>{libelleStatut(x)}</span>}
        {x.verrouille && <span style={{ marginLeft: 4 }}><Pastille genre="info">verrouillé</Pastille></span>}
        {x.a_revoir && <span style={{ marginLeft: 4 }} title={x.a_revoir.reason ?? ""}><Pastille genre="bloquant">à revoir</Pastille></span>}
      </td>
      <td style={{ ...cell, whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
        {x.statut === "PROPOSED" && !x.verrouille && (
          <button type="button" disabled={bloque} onClick={() => onOp(opUsage(x.id, x.usage, "PROJECTED_CONFIRMED"))} style={s.boutonDiscret}>Confirmer</button>)}
        {x.usage && x.statut !== "EXISTING_CONFIRMED" && !x.verrouille && (
          <button type="button" disabled={bloque} onClick={() => onOp(opUsage(x.id, x.usage, "EXISTING_CONFIRMED"))} style={s.boutonDiscret}>Existant</button>)}
        {x.usage && (
          <button type="button" disabled={bloque} onClick={() => onOp(opVerrou(x.id, !x.verrouille))} style={s.boutonDiscret}>
            {x.verrouille ? "Déverrouiller" : "Verrouiller"}</button>)}
      </td>
    </tr>
  );
}

export default function SaisieUsages({ T, s, variante, choisie, occupe, lectureSeule, onChoisir, onOp, onEnregistrer }) {
  const st = variante.revisions[0].state;
  const liste = usagesDesEspaces(st);
  const b = bilanSaisie(st);
  const enregistree = variante.saved_revision === variante.current_revision;
  const th = { textAlign: "left", fontSize: 11.5, color: T.textMuted, padding: "2px 6px", fontWeight: 700 };
  return (
    <div data-plan-v2-saisie-usages="" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 12 }} data-plan-v2-bilan-usages={JSON.stringify(b)}>
        <Pastille genre="inconnu">{b.inconnus} inconnu(s)</Pastille>
        <Pastille genre="conditionnel">{b.proposes} proposé(s)</Pastille>
        <Pastille genre="valide">{b.confirmes} projeté(s) confirmé(s)</Pastille>
        <Pastille genre="valide">{b.existants} existant(s) confirmé(s)</Pastille>
        {b.a_revoir > 0 && <Pastille genre="bloquant">{b.a_revoir} à revoir</Pastille>}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr><th style={th}>Lot</th><th style={{ ...th, textAlign: "right" }}>Surface</th><th style={th}>Usage</th><th style={th}>Statut</th><th style={th}/></tr></thead>
          <tbody>{liste.map((x) => (
            <LignePiece key={x.id} T={T} s={s} x={x} choisie={x.id === choisie} occupe={occupe} lectureSeule={lectureSeule} onChoisir={onChoisir} onOp={onOp}/>
          ))}</tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {b.proposes > 0 && (
          <button type="button" data-plan-v2-confirmer-usages="" disabled={occupe || lectureSeule} onClick={() => onOp(opConfirmerProposes())}
            style={s.bouton(!occupe && !lectureSeule)}>Confirmer les {b.proposes} usage(s) proposé(s)</button>)}
        <button type="button" data-plan-v2-enregistrer-usages="" disabled={enregistree || occupe || lectureSeule} onClick={onEnregistrer}
          style={s.boutonPrincipal(!enregistree && !occupe && !lectureSeule)}>{enregistree ? "Variante enregistrée" : "Enregistrer cette variante"}</button>
      </div>
    </div>
  );
}
