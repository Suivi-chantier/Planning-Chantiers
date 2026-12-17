// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — correspondance des calques (option d'import de Profero
// Plan : `layer_mapping`, ex. { "A-AREA": "ROOM" }). Les calques déclarés ici
// sont classés « identifiés » avec le type choisi ; les autres gardent le
// classement automatique du moteur. Profero Plan la saisissait en JSON ; ici,
// un choix par calque, à partir des calques lus dans le fichier (rapport du
// moteur). Seul réglage d'office : un relevé iMapper reconnu à la signature de
// ses calques (profilImapper.mjs, aucune IA) reçoit la correspondance iMapper,
// présentée ici préremplie (`auto`) et modifiable. Une autre correspondance =
// un nouvel import (clé d'options différente).
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { TYPES_CORRESPONDANCE } from "./importPlan.js";

const TYPE = { WALL: "mur", DOOR: "porte", WINDOW: "fenêtre", ROOM: "pièce", OPENING: "ouverture", UNCLASSIFIED: "non classé" };
const CLASSEMENT = { IDENTIFIED: "identifié", PROPOSED: "proposé", UNKNOWN: "inconnu" };

/** « ROOM:IDENTIFIED » × 6 → « pièce identifiée × 6 » (lecture du rapport du moteur). */
function texteClassements(c) {
  return Object.entries(c).map(([k, n]) => {
    const [t, e] = k.split(":");
    return `${TYPE[t] || t}${e ? ` (${CLASSEMENT[e] || e})` : ""} × ${n}`;
  }).join(", ");
}

export default function CorrespondanceCalques({ s, T, calques, valeur, onChange, onRelancer, peutRelancer, enCours, auto = false }) {
  const corr = valeur || {};
  const choisir = (calque, type) => {
    const n = { ...corr };
    if (type) n[calque] = type; else n[calque] = null; // null = retiré à la normalisation
    onChange(Object.fromEntries(Object.entries(n).filter(([, v]) => v)));
  };
  const declares = Object.keys(corr).length;
  return (
    <div data-plan-v2-correspondance={declares} style={{ marginTop: 8, padding: "8px 12px", border: `1px solid ${T.border}`, borderRadius: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 14 }}>Correspondance des calques</div>
      {auto && (
        <div style={{ fontSize: 13, margin: "4px 0 0" }} data-plan-v2-correspondance-auto="">
          Relevé iMapper : les choix ci-dessous ont été préremplis d'après les calques iMapper. Modifiez-les puis relancez si besoin ;
          remettre tous les calques sur « automatique » réapplique le réglage iMapper.
        </div>
      )}
      <div style={{ fontSize: 13, color: T.textSub, margin: "4px 0 8px" }}>
        Si l'import ne reconnaît pas les pièces ou les murs, indiquez ce que contient chaque calque du fichier (ex. « A-AREA » = Pièce),
        puis relancez. Laissez « automatique » pour garder le classement du moteur. N'indiquez qu'un seul calque pour un même contour :
        deux calques qui portent les mêmes contours (ex. A-AREA et A-AREA-ONE-POLYLINE) donneraient chaque pièce en double.
      </div>
      <div style={{ overflowX: "auto", maxHeight: 320, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
          <thead><tr><th style={s.th}>Calque du fichier</th><th style={s.th}>Éléments</th><th style={s.th}>Classement actuel (moteur)</th><th style={s.th}>Contient</th></tr></thead>
          <tbody>{calques.map((c) => (
            <tr key={c.calque}>
              <td style={{ ...s.td, fontFamily: "monospace", fontSize: 13 }}>{c.calque}</td>
              <td style={s.td}>{c.elements}</td>
              <td style={{ ...s.td, fontSize: 12, color: T.textSub }}>{texteClassements(c.classements)}</td>
              <td style={s.td}>
                <select value={corr[c.calque] || ""} onChange={(e) => choisir(c.calque, e.target.value)} disabled={enCours}
                  data-plan-v2-calque-type={c.calque} style={{ ...s.input, padding: "4px 8px", width: "auto" }}>
                  <option value="">automatique</option>
                  {TYPES_CORRESPONDANCE.map((t) => <option key={t.valeur} value={t.valeur}>{t.libelle}</option>)}
                </select>
              </td>
            </tr>))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        <button onClick={onRelancer} disabled={!peutRelancer || enCours} style={s.bouton(peutRelancer && !enCours)} data-plan-v2-relancer-correspondance="">
          Relancer l'import avec cette correspondance{declares ? ` (${declares} calque${declares > 1 ? "s" : ""})` : ""}
        </button>
        {!peutRelancer && <span style={{ fontSize: 12, color: T.textSub }}>Choisissez d'abord le fichier DXF (bouton ci-dessus) pour relancer l'import.</span>}
      </div>
    </div>
  );
}
