// src/Invest/opportunites/ParcoursOpportunite.jsx — parcours guidé en tête de
// l'écran détail d'une opportunité (tâche 12b) : six étapes, chacune « faite »,
// « en cours » ou « à faire » avec ce qui manque, et un seul bouton « Étape
// suivante » qui fait défiler vers la section concernée (ou ouvre l'éditeur de
// supports). Les règles sont dans parcours.mjs ; ici, uniquement l'affichage.
import React, { useMemo } from "react";
import { evaluerParcours, resumeParcours, LIBELLE_ETAPE_SUIVANTE, LIBELLES_ETATS } from "./parcours.js";

const VERT = "#16a34a", ORANGE = "#d97706";

// Section de l'écran détail (attribut data-section) vers laquelle défiler.
const SECTIONS_CIBLES = {
  source: ["Compléter les postes manquants", "Statut et actions"],
  chiffres: ["Compléter les postes manquants", "Statut et actions"],
  photos: ["photos"],
  textes: ["Textes de l'opportunité", "Checklist de validation"],
  validation: ["Statut et actions"],
};

function defilerVers(cible) {
  for (const nom of SECTIONS_CIBLES[cible] || []) {
    const el = Array.from(document.querySelectorAll("[data-section]")).find((n) => n.getAttribute("data-section") === nom);
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); return true; }
  }
  return false;
}

export default function ParcoursOpportunite({ T, opp, donnees, evaluation, onOuvrirSupports }) {
  const parcours = useMemo(() => evaluerParcours({ opportunite: opp, donnees, checklist: evaluation }), [opp, donnees, evaluation]);
  const { suivante } = parcours;

  const aller = () => {
    if (!suivante) return;
    if (suivante.cible === "supports") { onOuvrirSupports?.(); return; }
    defilerVers(suivante.cible);
  };

  const couleur = (etat) => (etat === "faite" ? VERT : etat === "en_cours" ? ORANGE : T.textMuted);
  const pastille = (e) => (e.etat === "faite" ? "✓" : String(e.numero));

  return (
    <div data-section="parcours" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text }}>Parcours : de la source aux supports</div>
        <span style={{ fontSize: 12, fontWeight: 800, color: parcours.terminee ? VERT : T.textMuted }}>{resumeParcours(parcours)}</span>
      </div>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
        {parcours.etapes.map((e) => (
          <li key={e.cle} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <span aria-hidden style={{ width: 22, height: 22, borderRadius: 999, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center",
              fontSize: 12, fontWeight: 900, color: e.etat === "a_faire" ? T.textMuted : "#fff", background: e.etat === "a_faire" ? "transparent" : couleur(e.etat),
              border: `1px solid ${couleur(e.etat)}` }}>{pastille(e)}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>
                {e.libelle} <span style={{ fontWeight: 700, color: couleur(e.etat) }}>· {LIBELLES_ETATS[e.etat]}</span>
              </div>
              {e.manquants.length > 0 && (
                <ul style={{ margin: "2px 0 0", paddingLeft: 16, fontSize: 12, color: T.textMuted }}>
                  {e.manquants.map((x) => <li key={x}>{x}</li>)}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
        {suivante ? (
          <button className="inv-btn inv-btn-gold" onClick={aller}>{LIBELLE_ETAPE_SUIVANTE}</button>
        ) : (
          <span style={{ fontSize: 13, fontWeight: 700, color: VERT }}>Parcours terminé : les supports sont prêts à être diffusés.</span>
        )}
      </div>
    </div>
  );
}
