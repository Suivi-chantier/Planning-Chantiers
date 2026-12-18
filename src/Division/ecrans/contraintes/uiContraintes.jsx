// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : petits éléments d'interface communs
// (pastille de statut, section repliable, champ libellé), sur le modèle de
// design/ui.tsx de Profero Plan.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { VAR, LIEN, tonStatut } from "../couleursPlan.js";
import { cibleAction, useOuvrirSiCible } from "../etude/atteindreCible.js";

// Couleurs d'état : couleursPlan.mjs (texte lisible en clair et en sombre).
export const COULEURS = Object.freeze(Object.fromEntries(
  ["validated", "blocking", "conditional", "unknown", "info", "neutral"].map((g) => [g, VAR.etat[tonStatut(g)].texte])));

export function Pastille({ genre = "neutral", children, ...p }) {
  const c = VAR.etat[tonStatut(genre)];
  return (
    <span {...p} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "1px 8px", borderRadius: 999, fontSize: 12, fontWeight: 700,
      color: c.texte, border: `1px solid ${c.bord}`, background: c.fond, whiteSpace: "nowrap" }}>{children}</span>
  );
}

// `cible` : nom d'élément d'action (etude/ciblesAction.mjs) — la section repliée s'ouvre quand la barre d'avancement la vise.
export function Section({ T, titre, compte = null, ouverte = true, cible = null, children, ...p }) {
  const [ouv, setOuv] = useState(ouverte);
  useOuvrirSiCible(cible, () => setOuv(true));
  return (
    <div {...p} {...(cible ? cibleAction(cible) : null)} style={{ borderTop: `1px solid ${T.border}`, padding: "8px 0" }}>
      <button type="button" onClick={() => setOuv(!ouv)} aria-expanded={ouv}
        style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 8, background: "none", border: 0,
          color: T.text, fontWeight: 800, fontSize: 13, cursor: "pointer", padding: "4px 0", fontFamily: "inherit", textAlign: "left" }}>
        <span>{ouv ? "▾" : "▸"} {titre}</span>{compte}
      </button>
      {ouv && <div style={{ paddingTop: 4 }}>{children}</div>}
    </div>
  );
}

export function Champ({ T, libelle, children }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: T.textSub, marginBottom: 8 }}>
      <span style={{ fontWeight: 700 }}>{libelle}</span>{children}
    </label>
  );
}

export const champStyle = (T) => ({ width: "100%", boxSizing: "border-box", padding: "8px 8px", background: T.bg, border: `1px solid ${T.border}`,
  borderRadius: 8, color: T.text, fontSize: 13, fontFamily: "inherit" });

export function Ligne({ T, libelle, children }) {
  return (
    <div style={{ display: "flex", gap: 8, fontSize: 13, padding: "2px 0" }}>
      <span style={{ color: T.textSub, minWidth: 130 }}>{libelle}</span><span>{children}</span>
    </div>
  );
}

export const lienStyle = LIEN;
