// src/Invest/styleRenovation.mjs — Jetons et règles pures du socle « style
// Rénovation » de la partie Invest (projet refonte-invest-audit, tâche 1).
// Module pur : aucun accès base, aucune horloge. Les composants qui l'utilisent
// sont dans styleRenovation.jsx. Les valeurs reprennent celles du tableau de
// bord Rénovation (tuile 16 px de rayon, titre en capitales 1,2 px, etc.).

/** Couleurs des tuiles et des traits : mêmes teintes que SEMANTIC (constants.js) et le tableau de bord Rénovation. */
export const TONS = Object.freeze({
  rouge:  "#e15a5a",
  orange: "#f5a623",
  bleu:   "#5b8af5",
  vert:   "#4caf78",
  violet: "#a855f7",
  gris:   "#8f9bb3",
});

/** Texte affiché quand une valeur ne peut pas être calculée (jamais « 0 »). */
export const TEXTE_NON_DISPONIBLE = "non disponible";

/** Étiquettes par type d'élément : client bleu, bien vert, prospect violet, équipe gris. */
export const TYPES_ETIQUETTE = Object.freeze({
  client:   { label: "Client",   ton: "bleu" },
  bien:     { label: "Bien",     ton: "vert" },
  prospect: { label: "Prospect", ton: "violet" },
  equipe:   { label: "Équipe",   ton: "gris" },
});

/** Urgence -> trait de couleur à gauche d'une ligne : deux niveaux (en retard, aujourd'hui) + neutre. */
export const TONS_URGENCE = Object.freeze({
  retard:     "rouge",
  aujourdhui: "orange",
  normal:     "gris",
});

/** Une valeur est « non disponible » si elle est absente, vide ou non numérique : 0 reste un vrai 0. */
export function estNonDisponible(valeur) {
  if (valeur === null || valeur === undefined) return true;
  if (typeof valeur === "number") return !Number.isFinite(valeur);
  if (typeof valeur === "string") return valeur.trim() === "";
  return false;
}

/** Texte final d'une tuile : la valeur, ou « non disponible » (distinct de 0). */
export function valeurTuile(valeur) {
  return estNonDisponible(valeur) ? TEXTE_NON_DISPONIBLE : String(valeur);
}

/** Couleur hexadécimale d'un ton (rouge, orange, bleu, vert, violet, gris) ; gris si inconnu. */
export function couleurDuTon(ton) {
  return TONS[ton] || TONS.gris;
}

/** Ton d'une étiquette de type ; type inconnu -> gris. */
export function etiquetteDuType(type) {
  return TYPES_ETIQUETTE[type] || { label: String(type || ""), ton: "gris" };
}

/** Ton du trait gauche selon l'urgence ; urgence inconnue -> gris. */
export function tonDeLUrgence(urgence) {
  return TONS_URGENCE[urgence] || TONS_URGENCE.normal;
}

/** Une ligne sur deux est teintée (index 0 = claire). */
export function ligneTeintee(index) {
  return Number.isInteger(index) && index % 2 === 1;
}
