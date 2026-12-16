// Écran « Découpes » (mode A) — comparateur de 2 ou 3 scénarios
// (Comparator de CutsSpace.tsx) : miniatures, lots, statut, surfaces, score
// et ses 5 critères, couverture, réserves, blocages, modifications.
import React from "react";
import { lignesComparateur, lotsComparateur } from "./decoupes.js";
import { Miniature } from "./CarteScenario.jsx";
import { OMBRE_MODALE, VOILE_MODALE } from "../couleursPlan.js";

export default function ComparateurScenarios({ T, s, liste, objets, onFermer }) {
  const lignes = lignesComparateur(liste);
  const cel = { ...s.td, fontSize: 12.5 };
  return (
    <div role="dialog" aria-modal="true" aria-label={`Comparer ${liste.length} scénarios`} data-plan-v2-comparateur={liste.length}
      style={{ position: "fixed", inset: 0, background: VOILE_MODALE, zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 24, overflowY: "auto" }}
      onClick={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div style={{ background: T.surface, color: T.text, borderRadius: 14, padding: 16, maxWidth: 980, width: "100%", boxShadow: OMBRE_MODALE }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={s.titre}>Comparer {liste.length} scénarios</div>
          <button type="button" onClick={onFermer} style={s.boutonDiscret}>Fermer</button>
        </div>
        <p style={{ fontSize: 12, color: T.textSub, margin: "0 0 10px" }}>
          Le score d’optimisation classe des propositions : il ne certifie ni la faisabilité ni la conformité. Couverture, réserves et blocages sont
          présentés séparément. Aucun coût de travaux, loyer ou rentabilité n’est calculé.
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr><th style={s.th}/>{liste.map((sc) => <th key={sc.id || sc.rank} style={s.th}>{sc.label}</th>)}</tr></thead>
            <tbody>
              <tr><td style={cel}>Plan</td>{liste.map((sc) => <td key={sc.id || sc.rank} style={cel}><Miniature sc={sc} objets={objets} hauteur={140}/></td>)}</tr>
              <tr><td style={cel}>Lots</td>{liste.map((sc) => <td key={sc.id || sc.rank} style={cel}>{lotsComparateur(sc).map((l) => <div key={l}>{l}</div>)}</td>)}</tr>
              {lignes.map((l) => (
                <tr key={l.libelle} data-plan-v2-ligne-comparateur={l.libelle.trim()}>
                  <td style={{ ...cel, whiteSpace: "pre", color: l.libelle.startsWith("  ") ? T.textSub : T.text }}>{l.libelle}</td>
                  {l.valeurs.map((v, i) => <td key={i} style={{ ...cel, fontWeight: l.libelle.startsWith("Score") ? 800 : 400, ...(v.startsWith("inconnu") ? s.inconnu : {}) }}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
