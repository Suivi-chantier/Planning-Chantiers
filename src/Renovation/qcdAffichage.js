// ─────────────────────────────────────────────────────────────────────────────
// qcdAffichage — le LANGAGE VISUEL du QCD (couleurs et libellés des statuts),
// partagé par le bandeau QCD de la fiche chantier et par les voyants de la
// page Opération : un même statut se lit pareil partout. Affichage seulement :
// les calculs restent dans qcd.mjs / qcdOperation.mjs.
// ─────────────────────────────────────────────────────────────────────────────
export const QCD_COULEURS = {
  vert:   { color: "#22c55e", bg: "rgba(34,197,94,0.12)"   },
  orange: { color: "#f5a623", bg: "rgba(245,166,35,0.12)"  },
  rouge:  { color: "#e15a5a", bg: "rgba(225,90,90,0.12)"   },
  gris:   { color: "#94a3b8", bg: "rgba(148,163,184,0.10)" },
};

// Libellé du statut, contextualisé par axe pour les cas gris (le gris du Délai
// en démarrage n'est pas le gris de la Qualité non contrôlée).
export const qcdStatutLabel = (axeId, s) => {
  if (s.statut === "vert")   return "OK";
  if (s.statut === "orange") return "À surveiller";
  if (s.statut === "rouge")  return "Alerte";
  if (axeId === "qualite")   return "Non évalué";
  if (axeId === "delai")     return s.demarrage ? "Trop tôt pour juger" : "Non calculable";
  return "Non évaluable";
};
