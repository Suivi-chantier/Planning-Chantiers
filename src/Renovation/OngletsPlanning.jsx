// Onglets « Semaine · Mois » en tête du Planning (12/12/2026, demande de
// François) : le Planning mensuel n'est plus dans le menu, il s'ouvre par
// l'onglet « Mois » du Planning semaine. Les deux pages gardent leur
// identifiant et leur droit d'accès (« planning », « planning-mensuel ») :
// un onglet n'apparaît que si le rôle a la page correspondante, et la barre
// ne s'affiche que s'il y a au moins deux onglets.
import React from "react";
import { Calendar, CalendarDays } from "lucide-react";
import MenuOngletsHorizontal from "./MenuOngletsHorizontal.jsx";

export default function OngletsPlanning({ T, acc, page, setPage, peutOuvrir = () => true }) {
  const onglets = [
    ...(peutOuvrir("planning") ? [{ id: "planning", label: "Semaine", icone: Calendar }] : []),
    ...(peutOuvrir("planning-mensuel") ? [{ id: "planning-mensuel", label: "Mois", icone: CalendarDays }] : []),
  ];
  if (onglets.length < 2) return null;
  return (
    <MenuOngletsHorizontal T={T} acc={acc} actif={page} onChange={setPage}
      ariaLabel="Vue du planning" onglets={onglets} style={{ marginBottom: 14 }}/>
  );
}
