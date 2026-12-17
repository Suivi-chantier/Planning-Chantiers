// Profero Plan — une carte de résultat de l'écran de recherche « Bien ou
// opération » (tâche 3 des premiers retours) : référence ou nom, adresse, type,
// avis du bien, conseiller / chargé d'affaires, nombre d'études. Un champ vide
// s'affiche « non renseigné », jamais vide. Un clic ouvre le bien ou
// l'opération (ses études), comme l'ancienne liste déroulante.
import React from "react";
import { Building2, Hammer } from "lucide-react";
import { Icon } from "../../../ui";
import { afficherChamp, libelleNbEtudes, TON_AVIS } from "../rechercheRattachement.js";

export default function CarteResultat({ T, s, element: e, onChoisir }) {
  const ton = e.avis ? s.etats[TON_AVIS[e.avis]] || s.etats.inconnu : null;
  return (
    <button type="button" onClick={() => onChoisir(e.valeur)} data-plan-recherche-carte={e.type}
      style={{ textAlign: "left", display: "flex", flexDirection: "column", gap: 4, padding: "12px 12px", borderRadius: 12, minWidth: 0,
        border: `1px solid ${T.border}`, background: T.surface, color: T.text, cursor: "pointer", fontFamily: "inherit" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 800, fontSize: 15, overflowWrap: "anywhere" }}>{e.titre}</span>
        {ton && (
          <span data-plan-recherche-avis={e.avis} style={{ fontSize: 12, fontWeight: 700, padding: "0 8px", borderRadius: 8, color: ton.texte, background: ton.fond, border: `1px solid ${ton.bord}` }}>
            {e.avis}
          </span>
        )}
      </div>
      <div style={{ fontSize: 13, color: T.textSub, overflowWrap: "anywhere" }}>{afficherChamp(e.adresse)}</div>
      <div style={{ fontSize: 13, color: T.textSub, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Icon as={e.type === "bien" ? Building2 : Hammer} size={13}/>{e.type === "bien" ? "Bien Invest" : "Opération Réno"}
        </span>
        <span>· {e.rolePersonne} : <b style={{ color: T.text }}>{afficherChamp(e.personne)}</b></span>
        <span data-plan-recherche-nb-etudes={e.nbEtudes ?? "inconnu"}>· {libelleNbEtudes(e.nbEtudes)}</span>
      </div>
    </button>
  );
}
