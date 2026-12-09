// Écran « Découpes » (mode A) — petits éléments d'affichage communs :
// pastille de statut, encadré d'alerte, section repliable (repris des
// StatusBadge / Alert / Section de Profero Plan).
import React, { useState } from "react";

export const COULEURS = {
  bloquant: { fond: "rgba(225,90,90,0.12)", texte: "#b42323", bord: "#e15a5a" },
  conditionnel: { fond: "rgba(217,119,6,0.12)", texte: "#92400e", bord: "#d97706" },
  inconnu: { fond: "rgba(100,116,139,0.14)", texte: "#475569", bord: "#94a3b8" },
  valide: { fond: "rgba(22,163,74,0.12)", texte: "#166534", bord: "#16a34a" },
  info: { fond: "rgba(37,99,235,0.10)", texte: "#1e40af", bord: "#3b82f6" },
};

export function Pastille({ genre = "inconnu", children }) {
  const c = COULEURS[genre] || COULEURS.inconnu;
  return (
    <span data-plan-v2-pastille={genre} style={{ display: "inline-block", padding: "1px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 700,
      background: c.fond, color: c.texte, border: `1px solid ${c.bord}`, whiteSpace: "nowrap" }}>{children}</span>
  );
}

export function Alerte({ genre = "info", titre, children, ...reste }) {
  const c = COULEURS[genre] || COULEURS.info;
  return (
    <div {...reste} style={{ borderLeft: `3px solid ${c.bord}`, background: c.fond, color: c.texte, borderRadius: 8, padding: "7px 10px", fontSize: 12.5 }}>
      {titre && <div style={{ fontWeight: 800, marginBottom: 2 }}>{titre}</div>}
      {children}
    </div>
  );
}

export function Repli({ T, titre, ouvert = false, children }) {
  const [o, setO] = useState(ouvert);
  return (
    <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 6 }}>
      <button type="button" onClick={() => setO(!o)} aria-expanded={o}
        style={{ background: "none", border: "none", padding: "2px 0", cursor: "pointer", color: T.text, fontWeight: 700, fontSize: 12.5, fontFamily: "inherit" }}>
        {o ? "▾" : "▸"} {titre}
      </button>
      {o && <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>{children}</div>}
    </div>
  );
}
