// ─────────────────────────────────────────────────────────────────────────────
// Présentation « en branche » d'un avenant (projet « Avenants rattachés à leur
// chantier initial », tâche 3, docs/projets/avenants-en-branche.md).
// AFFICHAGE SEULEMENT : la ligne de branche vient d'ordonnerEnBranches
// (avenants.mjs). Le chantier initial ne change pas d'aspect ; un avenant est
// décalé, relié par un trait, avec la mention « Avenant n » ; un avenant dont
// le chantier initial n'est pas dans la liste garde sa place, avec sa mention
// en orange (« Avenant — chantier initial archivé ou introuvable »).
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { FONT, RADIUS } from "../constants";
import { ROLES_BRANCHE } from "./avenants.js";

const ORANGE = "#f5a623";

/** Petite mention « Avenant 1 » (ou la mention d'orphelin, en orange). */
export function MentionAvenant({ branche, T }) {
  if (!branche || branche.role === ROLES_BRANCHE.LOGEMENT || !branche.mention) return null;
  const orphelin = branche.role === ROLES_BRANCHE.AVENANT_ORPHELIN;
  const couleur = orphelin ? ORANGE : (T?.textSub || "#9aa5c0");
  return (
    <span data-mention-avenant={orphelin ? "orphelin" : "avenant"}
      title={orphelin ? "Cet avenant est affiché en tête de branche : son chantier initial n'est pas dans cette liste" : "Avenant du chantier initial affiché juste au-dessus"}
      style={{
        fontSize: FONT.xs.size - 0.5, fontWeight: 700, color: couleur, whiteSpace: orphelin ? "normal" : "nowrap",
        border: `1px solid ${couleur}66`, borderRadius: RADIUS.pill, padding: "0 7px", lineHeight: 1.6, flexShrink: 0,
      }}>{branche.mention}</span>
  );
}

/** Trait de branche (└) devant un avenant ; rien pour un logement. */
export function TraitBranche({ branche, T }) {
  if (!branche || branche.niveau !== 1) return null;
  const c = T?.border || "rgba(128,128,128,0.45)";
  return (
    <span aria-hidden="true" data-trait-branche style={{
      display: "inline-block", width: 12, height: 10, marginLeft: 4, marginTop: -8, flexShrink: 0,
      borderLeft: `2px solid ${c}`, borderBottom: `2px solid ${c}`, borderBottomLeftRadius: 4,
    }}/>
  );
}

/**
 * Nom d'un chantier dans une liste de l'opération : trait + nom + mention.
 * `children` : le nom tel que la liste l'écrit déjà (lien, souligné…).
 */
export function NomEnBranche({ branche, T, children, style = null }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, flexWrap: "wrap", ...(style || {}) }}>
      <TraitBranche branche={branche} T={T}/>
      {children}
      <MentionAvenant branche={branche} T={T}/>
    </span>
  );
}
