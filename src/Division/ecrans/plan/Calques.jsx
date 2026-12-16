// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — calques et légende du plan (projet design, tâche 8,
// constat E2 de l'audit : 13 cases sous chaque plan).
//   - BoutonCalques : bouton « Calques » de la barre d'outils, qui ouvre un
//     panneau (cases par catégorie, nombre d'éléments, « Calques utiles
//     seulement ») ;
//   - LegendeCourte : une ligne toujours visible sous le plan — Identifié /
//     Proposé, à confirmer / Inconnu — et, si des calques masqués contiennent
//     des éléments, combien (une donnée masquée n'est jamais présentée comme
//     absente).
// Affichage seulement.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { Layers } from "lucide-react";
import { Icon } from "../../../ui";
import { CALQUES, CATEGORIES_CALQUES, STYLE_CLASSIFICATION } from "./affichagePlan.js";
import { LIEN, VAR } from "../couleursPlan.js";

const titreCategorie = (T) => ({ fontWeight: 700, color: T.textMuted, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 });

/** Bouton « Calques » et son panneau (replié par défaut). */
export function BoutonCalques({ T, visibles, parCalque, basculer, parDefaut }) {
  const [ouvert, setOuvert] = useState(false);
  const affiches = CALQUES.filter((c) => visibles.has(c.cle)).length;
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <button type="button" aria-expanded={ouvert} aria-haspopup="true" data-plan-v2-bouton-calques={affiches} onClick={() => setOuvert(!ouvert)}
        title="Choisir les calques affichés sur le plan"
        style={{ display: "inline-flex", alignItems: "center", gap: 4, height: 32, padding: "0 8px", borderRadius: 8, fontFamily: "inherit", fontSize: 12, cursor: "pointer",
          border: `1px solid ${ouvert ? VAR.accent.texte : T.border}`, background: ouvert ? VAR.accent.fond20 : "transparent", color: T.text }}>
        <Icon as={Layers} size={15}/>&nbsp;Calques ({affiches}/{CALQUES.length})
      </button>
      {ouvert && (
        <div data-plan-v2-panneau-calques="" style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 20, minWidth: 250, padding: 10,
          display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 10,
          boxShadow: `0 8px 22px ${VAR.accent.fond20}` }}>
          {CATEGORIES_CALQUES.map((cat) => (
            <div key={cat}>
              <div style={titreCategorie(T)}>{cat}</div>
              {CALQUES.filter((c) => c.categorie === cat).map((c) => (
                <label key={c.cle} style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer", color: parCalque[c.cle] ? T.text : T.textMuted }}>
                  <input type="checkbox" checked={visibles.has(c.cle)} onChange={() => basculer(c.cle)} data-plan-v2-calque={c.cle}/>
                  {c.libelle} <span style={{ color: T.textMuted }}>({parCalque[c.cle] || 0})</span>
                </label>
              ))}
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <button type="button" onClick={parDefaut} style={LIEN}>Calques utiles seulement</button>
            <button type="button" onClick={() => setOuvert(false)} style={LIEN}>Fermer</button>
          </div>
        </div>
      )}
    </span>
  );
}

/** Légende courte, toujours visible : style de trait par classement, calques masqués non vides. */
export function LegendeCourte({ T, masques = [] }) {
  const total = masques.reduce((n, m) => n + m.nombre, 0);
  return (
    <div data-plan-v2-legende="" style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", marginTop: 6, fontSize: 12, color: T.textSub }}>
      {Object.entries(STYLE_CLASSIFICATION).map(([k, v]) => (
        <span key={k} data-plan-v2-legende-ligne={k} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          <svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke={T.text} strokeWidth="2" strokeDasharray={v.tirets ? v.tirets.join(" ") : undefined}/></svg>
          {v.libelle}
        </span>
      ))}
      {total > 0 && (
        <span data-plan-v2-calques-masques={total} style={{ color: T.textMuted }}>
          · Masqués : {masques.map((m) => `${m.libelle} (${m.nombre})`).join(", ")} — bouton « Calques »
        </span>
      )}
    </div>
  );
}
