// Profero Plan — PDF iMapper du niveau ouvert, partagé par les écrans du plan
// (projet plan-decoupe-premiers-retours, tâche 2). Fourni par PanneauPlan.jsx :
// { fiche, rapprochement (pdfImapperPlan.mjs), charge, erreur }. Hors de ce
// fournisseur (page de démonstration, tests) : null, et rien ne change.
// Les noms « Pièce N » du PDF arrivent ainsi partout où une pièce est nommée
// (liste et fiche du plan, étiquettes, Contraintes, hauteurs par pièce).
import { createContext, useContext } from "react";

export const PdfPlanContexte = createContext(null);
/** Rapprochement PDF ↔ plan du niveau ouvert (null = pas de PDF ou hors fournisseur). */
export const useRapprochementPdf = () => useContext(PdfPlanContexte)?.rapprochement ?? null;
/** Noms « Pièce N » lus dans le PDF ({ [id]: nom }), à passer à nomsPieces / nomElement ; null sans PDF. */
export const useNomsPdf = () => {
  const r = useRapprochementPdf();
  return r?.avecPdf ? r.noms : null;
};
