// Profero Plan — indication affichée sur téléphone à la place des outils de
// tracé (zones, lignes) : ils restent sur ordinateur (tâche 10a).
import React from "react";
import { Monitor } from "lucide-react";
import { Icon } from "../../ui";
import { INDICATION_TRACE_ORDINATEUR } from "./telephone.js";

export default function AvisOrdinateur({ T, complement = null }) {
  return (
    <div role="note" data-plan-avis-ordinateur="" style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, padding: "8px 12px", marginBottom: 8,
      border: `1px dashed ${T.border}`, borderRadius: 10, color: T.text }}>
      <Icon as={Monitor} size={16} style={{ flexShrink: 0, marginTop: 1, color: T.textSub }}/>
      <span><b>{INDICATION_TRACE_ORDINATEUR}</b>{complement ? <span style={{ color: T.textSub }}> {complement}</span> : null}</span>
    </div>
  );
}
