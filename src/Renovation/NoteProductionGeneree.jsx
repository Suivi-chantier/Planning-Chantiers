// NoteProductionGeneree — phrase d'explication sous le diagramme financier
// (fiche chantier et page Opération) pour la courbe « Production générée
// (relevés) », avec ses limites dites en clair : mois sans relevé (trou),
// logements sans relevé, relevés reconstitués, lecture impossible.
// Affichage seul : les données viennent de productionGeneree.mjs.
import React from "react";
import { labelMois } from "./diagrammeFinancier";
import { texteMoisIncomplets, COULEUR_PRODUCTION, limiterAuxMoisVisibles } from "./productionGeneree";

const ORANGE = "#b97a10";

// moisVisibles (facultatif) : mois affichés par le graphe ; les mois cités
// dans la phrase sont limités à ceux-là (fenêtre « 12 derniers mois »).
export default function NoteProductionGeneree({ T, production: productionBrute, erreur = null, operation = false, moisVisibles = null }) {
  const production = limiterAuxMoisVisibles(productionBrute, moisVisibles);
  const trous = production?.trous || [];
  const incomplets = production?.moisIncomplets || [];
  const sansReleve = production?.sansReleve || [];
  return (
    <div style={{ fontSize: 11.5, color: T.textMuted, textAlign: "center", margin: "4px 0 6px", lineHeight: 1.45 }}>
      <strong style={{ color: COULEUR_PRODUCTION }}>Production générée (relevés)</strong> : prix de chaque ouvrage × son
      avancement, lu dans le dernier relevé journalier du mois{operation ? " et additionné sur les logements" : ""} — même
      chiffre que la production de la marge à l'avancement. La « valeur générée » vient, elle, des États financiers.
      {erreur
        ? <span style={{ color: "#e15a5a" }}> Relevés illisibles ({erreur}) : courbe absente.</span>
        : production && !production.renseigne && production.raison
          ? <span> Pas de courbe : {production.raison}</span>
          : null}
      {trous.length > 0 && (
        <span style={{ color: ORANGE }}> Mois sans relevé (trou dans la courbe) : {trous.map(labelMois).join(", ")}.</span>
      )}
      {incomplets.length > 0 && (
        <span style={{ color: ORANGE }}> Total non calculé (trou) : {texteMoisIncomplets(incomplets)}.</span>
      )}
      {sansReleve.length > 0 && production?.renseigne && (
        <span style={{ color: ORANGE }}> Hors courbe, aucun relevé : {sansReleve.map((c) => c.nom).join(", ")}.</span>
      )}
      {production?.reconstitue && (
        <span style={{ color: ORANGE }}> Certains relevés ont été reconstitués après coup.</span>
      )}
    </div>
  );
}
