// EncadreDevise — encadré orange en tête de l'écran de vérification d'une
// facture lue dans une AUTRE MONNAIE que l'euro (detectionDevise.mjs, tâche 6
// du projet import-factures-groupe). Même famille que EncadreAvoir ; partagé
// par « Nouvelle facture » (chantier et frais généraux, Rapprochement
// factures, y compris l'attribution depuis « À attribuer ») et « Scanner un
// document ».
//
// NON bloquant (contrairement à l'avoir) : l'enregistrement reste possible,
// mais seulement une fois la case « J'ai saisi les montants en euros » cochée
// — vérifié par l'écran ET par la couche données (refusEnregistrementDevise).
// Aucune conversion, aucun taux : le montant en euros est celui du relevé
// bancaire, saisi à la main.
import React from "react";
import { FONT, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { AlertTriangle } from "lucide-react";
import { texteEncadreDevise, texteIndiceDevise, LIBELLE_CASE_EUROS } from "./detectionDevise.js";

// `complement` : précision propre à l'écran (ex. TVA / TTC non repris).
export default function EncadreDevise({ T, dev, confirme = false, onConfirmer, complement = "" }) {
  if (!dev?.etrangere) return null;
  return (
    <div role="alert" data-encadre-devise={dev.devise} style={{
      background: SEMANTIC.warning.bg, border: `2px solid ${SEMANTIC.warning.color}`, borderRadius: 14,
      padding: SPACING.lg, marginBottom: SPACING.md, color: T.text,
    }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Icon as={AlertTriangle} size={22} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size }}>
          <div data-encadre-devise-texte style={{ fontWeight: 800 }}>{texteEncadreDevise(dev)}</div>
          <div style={{ marginTop: 4, color: T.textSub }}>{texteIndiceDevise(dev)}</div>
          {complement && <div data-encadre-devise-complement style={{ marginTop: 4 }}>{complement}</div>}
          <label data-encadre-devise-case style={{ marginTop: SPACING.sm, display: "flex", gap: 8, alignItems: "center", fontWeight: 700, cursor: "pointer" }}>
            <input type="checkbox" checked={!!confirme} onChange={(e) => onConfirmer?.(e.target.checked)}
              style={{ width: 18, height: 18, flexShrink: 0, cursor: "pointer" }} />
            {LIBELLE_CASE_EUROS}
          </label>
        </div>
      </div>
    </div>
  );
}
