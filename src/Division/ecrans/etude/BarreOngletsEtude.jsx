// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — barre d'onglets d'une étude (projet design-profero-plan,
// tâche 3) : Niveaux, Plan, Relevé technique, Découpes, Usages, Exports
// (ongletsEtude.mjs) et bouton « Assistant » qui ouvre ou replie le panneau
// latéral de l'assistant IA.
// Style des onglets de Rénovation (s.onglet : onglet ouvert souligné et
// surligné). La barre reste visible en haut quand on fait défiler l'étude ;
// sur téléphone (écran étroit, tâche 10a), les 6 onglets et « Assistant »
// tiennent sur deux lignes de 4 cases (aucun onglet caché hors de l'écran :
// chacun s'atteint en un geste) ; entre 600 et 760 px, la barre défile de côté.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";
import { Icon } from "../../../ui";
import { ONGLETS_ETUDE } from "./ongletsEtude.js";
import { useEcranEtroit } from "../useEcranEtroit.js";

export default function BarreOngletsEtude({ T, s, onglet, onChoisir, assistantOuvert = false, onAssistant }) {
  const liste = useRef(null);
  const etroit = useEcranEtroit();
  // Sur téléphone, l'onglet ouvert reste visible dans la barre qui défile.
  useEffect(() => {
    const el = liste.current?.querySelector?.('[aria-selected="true"]');
    if (el && liste.current.scrollWidth > liste.current.clientWidth) el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [onglet]);
  return (
    <div data-plan-etude-barre={etroit ? "etroit" : ""} style={{ position: "sticky", top: 0, zIndex: 5, background: T.bg, borderBottom: `1px solid ${T.border}`, marginBottom: 8, paddingTop: 4,
      ...(etroit ? { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 2 } : { display: "flex", alignItems: "flex-end", gap: 8 }) }}>
      <div ref={liste} role="tablist" aria-label="Onglets de l'étude"
        style={etroit ? { display: "contents" } : { display: "flex", gap: 2, flex: 1, minWidth: 0, overflowX: "auto", overflowY: "hidden", scrollbarWidth: "thin" }}>
        {ONGLETS_ETUDE.map((o) => (
          <button key={o.cle} type="button" role="tab" aria-selected={onglet === o.cle} data-plan-etude-onglet={o.cle} onClick={() => onChoisir(o.cle)}
            style={{ ...s.onglet(onglet === o.cle), ...(etroit ? { minWidth: 0, padding: "4px 4px", whiteSpace: "normal", lineHeight: 1.1 } : { whiteSpace: "nowrap", flexShrink: 0 }) }}>{o.libelle}</button>
        ))}
      </div>
      <button type="button" onClick={onAssistant} aria-expanded={assistantOuvert} data-plan-etude-assistant-bouton=""
        title={assistantOuvert ? "Replier l'assistant IA" : "Ouvrir l'assistant IA"}
        style={{ ...s.choix(assistantOuvert), flexShrink: 0, minHeight: 32, padding: "4px 8px", marginBottom: 4, ...(etroit ? { gridColumn: "span 2", justifyContent: "center" } : null) }}>
        <Icon as={Sparkles} size={14}/> Assistant
      </button>
    </div>
  );
}
