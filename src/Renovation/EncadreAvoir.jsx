// EncadreAvoir — encadré rouge en tête de l'écran de vérification d'une
// facture quand le document lu est un AVOIR (detectionAvoir.mjs, tâche 4 du
// projet import-factures-groupe). Partagé par « Nouvelle facture » (chantier
// et frais généraux, Rapprochement factures) et « Scanner un document ».
//
// L'enregistrement comme facture est bloqué par l'écran ET par la couche
// données (refusEnregistrementAvoir). Aucune option « enregistrer quand
// même » : seul le lien discret « Ce n'est pas un avoir » débloque, et
// seulement quand la détection vient UNIQUEMENT d'une remarque de la lecture
// (`av.debloquable`) — jamais si un montant lu est négatif.
import React from "react";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { AlertTriangle, Undo2 } from "lucide-react";
import { TITRE_ENCADRE_AVOIR, texteMotifAvoir, montantAvoirAffiche, texteBlocageAvoir } from "./detectionAvoir.js";

export default function EncadreAvoir({ T, av, montantHt, onOuvrirAvoir = null, onPasUnAvoir = null }) {
  if (!av?.avoir) return null;
  return (
    <div role="alert" data-encadre-avoir style={{
      background: SEMANTIC.danger.bg, border: `2px solid ${SEMANTIC.danger.color}`, borderRadius: 14,
      padding: SPACING.lg, marginBottom: SPACING.md, color: T.text,
    }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Icon as={AlertTriangle} size={22} color={SEMANTIC.danger.color} style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size }}>
          <div data-encadre-avoir-titre style={{ fontWeight: 800, fontSize: FONT.md.size, color: SEMANTIC.danger.color }}>{TITRE_ENCADRE_AVOIR}</div>
          <div style={{ marginTop: 4 }}>{texteMotifAvoir(av)}</div>
          <div style={{ marginTop: 6 }}>Montant : <strong data-encadre-avoir-montant style={{ color: SEMANTIC.danger.color }}>{montantAvoirAffiche(montantHt)}</strong></div>
          <div data-encadre-avoir-renvoi style={{ marginTop: 6, fontWeight: 700 }}>{texteBlocageAvoir(av, { contexte: "saisie" })}</div>
        </div>
      </div>
      {onOuvrirAvoir && (
        <button data-encadre-avoir-ouvrir onClick={onOuvrirAvoir} style={{
          marginTop: SPACING.sm, width: "100%", padding: "10px", borderRadius: RADIUS.md, cursor: "pointer",
          border: `1px solid ${SEMANTIC.danger.border}`, background: T.surface, color: SEMANTIC.danger.color,
          fontFamily: "inherit", fontWeight: 700, fontSize: 14,
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
        }}>
          <Icon as={Undo2} size={16} /> Ouvrir « Créer un avoir fournisseur »
        </button>
      )}
      {av.debloquable && onPasUnAvoir && (
        <button data-encadre-avoir-pas-un-avoir onClick={onPasUnAvoir} style={{
          marginTop: SPACING.sm, background: "transparent", border: "none", padding: 0, color: T.textSub,
          fontFamily: "inherit", fontSize: FONT.xs.size, cursor: "pointer", textDecoration: "underline",
        }}>
          Ce n'est pas un avoir (la lecture s'est trompée)
        </button>
      )}
    </div>
  );
}
