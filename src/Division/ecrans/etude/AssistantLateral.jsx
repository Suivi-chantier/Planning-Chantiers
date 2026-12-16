// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — assistant IA d'une étude en panneau latéral repliable (tâche 3
// du projet design-profero-plan). Ouvert par le bouton « Assistant » de la barre
// d'onglets : panneau à droite sur grand écran, plein écran sur téléphone.
// Une fois ouvert, il reste monté quand on le replie (la conversation n'est pas
// perdue). Le contexte transmis reste le niveau courant (niveauOuvert).
// Réservé aux administrateurs et conducteurs (peutUtiliserAssistant) : les
// autres rôles lisent pourquoi, sans appel au serveur.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { Lock, X } from "lucide-react";
import { Icon } from "../../../ui";
import { CARD_SHADOW } from "../../../mobileUI";
import PanneauAssistant from "../assistant/PanneauAssistant.jsx";
import { peutUtiliserAssistant } from "../../assistant/protocole.mjs";

export const LARGEUR_ASSISTANT = 440;

export default function AssistantLateral({ T, s, role, etude, niveauOuvert = null, lectureSeule = false, onEtudeModifiee, ouvert, pleinEcran = false, onFermer }) {
  const cadre = pleinEcran ? { inset: 0, width: "100%" } : { top: 0, right: 0, bottom: 0, width: LARGEUR_ASSISTANT, maxWidth: "100%", borderLeft: `1px solid ${T.border}` };
  return (
    <aside data-plan-etude-assistant={ouvert ? "ouvert" : "replie"} aria-label="Assistant IA" aria-hidden={!ouvert}
      style={{ ...cadre, position: "fixed", zIndex: 60, display: ouvert ? "flex" : "none", flexDirection: "column", background: T.surface, color: T.text, boxShadow: CARD_SHADOW, boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "10px 14px", borderBottom: `1px solid ${T.border}` }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...s.titre, marginBottom: 0 }}>Assistant IA</div>
          <div style={{ fontSize: 12, color: T.textSub }}>
            {etude.nom}{niveauOuvert ? ` · niveau ${niveauOuvert.libelle}` : <> · <span style={s.inconnu}>aucun niveau choisi</span></>}
          </div>
        </div>
        <button type="button" onClick={onFermer} style={s.bouton()} data-plan-etude-assistant-fermer=""><Icon as={X} size={14}/> {pleinEcran ? "Fermer" : "Replier"}</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 14px" }}>
        {peutUtiliserAssistant(role)
          ? <PanneauAssistant T={T} s={s} etude={etude} niveauOuvert={niveauOuvert} lectureSeule={lectureSeule} onEtudeModifiee={onEtudeModifiee}/>
          : (
            <div data-plan-v2-assistant-reserve style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", border: `1px dashed ${T.border}`, borderRadius: 12, color: T.textSub, fontSize: 13 }}>
              <Icon as={Lock} size={15} style={{ marginTop: 2, flexShrink: 0 }}/>
              <div>
                <div style={{ fontWeight: 700, color: T.text }}>L'assistant IA est réservé aux administrateurs et conducteurs.</div>
                <div style={{ marginTop: 2 }}>Tout le reste de l'étude reste utilisable. Pour une question à l'assistant, demandez à un conducteur de travaux ou à un administrateur.</div>
              </div>
            </div>
          )}
      </div>
    </aside>
  );
}
