// Bouton « Afficher les suivants (N restants) » des listes de « Rapprochement
// factures » (Factures de chantier, Frais généraux, Tickets de caisse). Le
// découpage est fait par trancherGroupes (accueilRapprochement.mjs) : les
// totaux restent calculés sur toutes les lignes filtrées. Rien si tout est affiché.
import React from "react";
import { ChevronDown } from "lucide-react";
import { Icon } from "../ui";
import { CARD_SHADOW } from "../mobileUI";

export default function BoutonAfficherSuivants({ T, restants, onClick }) {
  if (!(restants > 0)) return null;
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: "6px 0 14px" }}>
      <button type="button" onClick={onClick} data-afficher-suivants style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44,
        padding: "0 18px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text,
        fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", boxShadow: CARD_SHADOW,
      }}>
        <Icon as={ChevronDown} size={16} /> Afficher les suivants ({restants} restant{restants > 1 ? "s" : ""})
      </button>
    </div>
  );
}
