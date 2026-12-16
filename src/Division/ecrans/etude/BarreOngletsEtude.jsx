// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — barre d'onglets d'une étude (projet design-profero-plan,
// tâche 3) : Niveaux, Plan, Relevé technique, Découpes, Usages, Exports
// (ongletsEtude.mjs) et bouton « Assistant » qui ouvre ou replie le panneau
// latéral de l'assistant IA.
// Style des onglets de Rénovation (s.onglet : onglet ouvert souligné et
// surligné). La barre reste visible en haut quand on fait défiler l'étude ;
// sur téléphone, elle défile horizontalement (la page, elle, ne déborde pas).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";
import { Icon } from "../../../ui";
import { ONGLETS_ETUDE } from "./ongletsEtude.js";

export default function BarreOngletsEtude({ T, s, onglet, onChoisir, assistantOuvert = false, onAssistant }) {
  const liste = useRef(null);
  // Sur téléphone, l'onglet ouvert reste visible dans la barre qui défile.
  useEffect(() => {
    const el = liste.current?.querySelector?.('[aria-selected="true"]');
    if (el && liste.current.scrollWidth > liste.current.clientWidth) el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [onglet]);
  return (
    <div data-plan-etude-barre="" style={{ position: "sticky", top: 0, zIndex: 5, background: T.bg, display: "flex", alignItems: "flex-end", gap: 8,
      borderBottom: `1px solid ${T.border}`, marginBottom: 10, paddingTop: 4 }}>
      <div ref={liste} role="tablist" aria-label="Onglets de l'étude"
        style={{ display: "flex", gap: 2, flex: 1, minWidth: 0, overflowX: "auto", overflowY: "hidden", scrollbarWidth: "thin" }}>
        {ONGLETS_ETUDE.map((o) => (
          <button key={o.cle} type="button" role="tab" aria-selected={onglet === o.cle} data-plan-etude-onglet={o.cle}
            onClick={() => onChoisir(o.cle)} style={{ ...s.onglet(onglet === o.cle), whiteSpace: "nowrap", flexShrink: 0 }}>{o.libelle}</button>
        ))}
      </div>
      <button type="button" onClick={onAssistant} aria-expanded={assistantOuvert} data-plan-etude-assistant-bouton=""
        title={assistantOuvert ? "Replier l'assistant IA" : "Ouvrir l'assistant IA"}
        style={{ ...s.choix(assistantOuvert), flexShrink: 0, minHeight: 32, padding: "5px 10px", marginBottom: 4 }}>
        <Icon as={Sparkles} size={14}/> Assistant
      </button>
    </div>
  );
}
