// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — liste des contours invalides à corriger (identifiant,
// calque, type, « Localiser » sur le plan) et la consigne : corriger le DXF
// puis réimporter. Utilisée sous « Valider la géométrie » (tâche 7) et dans la
// revue guidée de l'écran Contraintes. Calcul : niveaux/contoursInvalides.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { CONSIGNE_CONTOURS_INVALIDES } from "../../niveaux/niveaux.js";

const TYPE = { WALL: "mur", DOOR: "porte", WINDOW: "fenêtre", ROOM: "pièce", OPENING: "ouverture" };
const lien = { border: 0, background: "none", padding: 0, color: "#2563eb", cursor: "pointer", fontFamily: "inherit", fontSize: "inherit", textDecoration: "underline" };

export default function ContoursInvalides({ contours, localiser = null }) {
  if (!contours?.length) return null;
  return (
    <div data-plan-v2-contours-invalides={contours.map((c) => c.id).join(",")} style={{ fontSize: 12.5, marginTop: 2 }}>
      <ul style={{ margin: "2px 0", paddingLeft: 16 }}>
        {contours.map((c) => (
          <li key={c.id} data-plan-v2-contour-invalide={c.id}>
            <b>{c.id}</b> · calque {c.calque ?? <i>inconnu</i>} · {c.type ? TYPE[c.type] ?? c.type : "sans type"}
            {localiser && <> · <button type="button" style={lien} onClick={() => localiser(c.id)}>Localiser</button></>}
          </li>
        ))}
      </ul>
      <div style={{ fontWeight: 700 }}>{CONSIGNE_CONTOURS_INVALIDES}</div>
    </div>
  );
}
