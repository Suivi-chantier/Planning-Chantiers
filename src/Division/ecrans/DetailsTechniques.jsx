// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — bloc replié « Détails techniques » (projet design, tâche 6) :
// codes des règles et des générations, numéros de version des moteurs,
// durées de calcul, consommation de l'assistant. Fermé par défaut ; c'est le
// seul endroit de l'écran où ces codes s'affichent (verif-plan-design-vocabulaire).
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { DETAILS_TECHNIQUES } from "./vocabulaire.js";

export default function DetailsTechniques({ T, children, ...attrs }) {
  return (
    <details data-plan-details-techniques="" style={{ fontSize: 11.5, color: T?.textMuted, marginTop: 4 }} {...attrs}>
      <summary style={{ cursor: "pointer" }}>{DETAILS_TECHNIQUES}</summary>
      <div style={{ marginTop: 3, display: "flex", flexDirection: "column", gap: 2 }}>{children}</div>
    </details>
  );
}
