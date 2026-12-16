// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — viseur de pose sur téléphone (projet design, tâche 10b).
// Posé par-dessus le plan des contraintes (hors du filtre du thème sombre) :
// viseur fixe au centre du plan (il ne capte aucun toucher : le plan se déplace
// et se pince dessous) et barre collée en bas du plan : « Placer ici » (gros
// bouton) et « Annuler » / « Terminer » pour sortir du mode. Après une pose, la
// confirmation s'affiche dans la barre avec « Annuler la pose » : la même
// annulation que Ctrl+Z ou le bouton « Annuler » de la barre des versions.
// Le point posé est calculé par PlanSaisie (pointViseur, viseur.mjs). À l'entrée
// dans le mode, la page défile juste assez pour montrer la barre (plan en vue).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef } from "react";
import { centreViseur } from "./viseur.js";
import { DESSIN } from "../couleursPlan.js";

const VISEUR_PX = 56;
const BORD_PX = 1; // bordure du cadre du plan : le dessin commence 1 px plus loin (centre du viseur = centre du dessin)

export default function ViseurPlan({ T, s, taille, nom, message = null, peutAnnulerPose = false, desactive = false, onPlacer, onAnnulerPose, onSortir }) {
  const [cx, cy] = centreViseur(taille);
  const barre = useRef(null);
  useEffect(() => { barre.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, []);
  const m = VISEUR_PX / 2;
  const trait = (couleur, l) => (
    <g stroke={couleur} strokeWidth={l} fill="none" strokeLinecap="round">
      <circle cx={m} cy={m} r={m - 8}/><line x1={m} y1={2} x2={m} y2={m - 6}/><line x1={m} y1={m + 6} x2={m} y2={VISEUR_PX - 2}/>
      <line x1={2} y1={m} x2={m - 6} y2={m}/><line x1={m + 6} y1={m} x2={VISEUR_PX - 2} y2={m}/>
    </g>
  );
  return (
    <>
      <svg data-plan-v2-viseur={`${Math.round(cx)},${Math.round(cy)}`} aria-hidden width={VISEUR_PX} height={VISEUR_PX}
        style={{ position: "absolute", left: BORD_PX + cx - m, top: BORD_PX + cy - m, pointerEvents: "none" }}>
        {trait(T.surface, 5)}{trait(DESSIN.selection, 2)}<circle cx={m} cy={m} r={2.5} fill={DESSIN.selection}/>
      </svg>
      <div ref={barre} data-plan-v2-placer-ici-barre="" style={{ position: "absolute", left: 0, right: 0, bottom: 0, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center",
        padding: 8, background: T.surface, borderTop: `1px solid ${T.border}`, borderRadius: "0 0 12px 12px", fontSize: 13 }}>
        {message && (
          <div role={message.genre === "refus" ? "alert" : "status"} data-plan-v2-viseur-message={message.pose ? "pose" : message.genre}
            style={{ flex: "1 1 100%", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", ...(message.genre === "refus" ? s.erreur : s.succes) }}>
            <span style={{ flex: "1 1 160px" }}>{message.genre === "refus" ? "" : "✓ "}{message.texte}</span>
            {message.pose && <button type="button" data-plan-v2-annuler-pose="" disabled={!peutAnnulerPose || desactive} onClick={onAnnulerPose}
              style={s.bouton(peutAnnulerPose && !desactive)}>Annuler la pose</button>}
          </div>
        )}
        <button type="button" data-plan-v2-placer-ici="" disabled={desactive} onClick={onPlacer}
          style={{ ...s.boutonPrincipal(!desactive), flex: "1 1 auto", justifyContent: "center", minHeight: 44, fontSize: 15 }}>Placer ici : {nom}</button>
        <button type="button" data-plan-v2-viseur-sortir="" onClick={onSortir} style={{ ...s.bouton(), minHeight: 44 }}>{message?.pose ? "Terminer" : "Annuler"}</button>
      </div>
    </>
  );
}
