// src/Invest/opportunites/supports/indicateursPublics.mjs — indicateurs que le
// consultant peut choisir pour un support (tâche 10).
//
// Module PUR. Les indicateurs viennent de `indicateursParStrategie` (calcul des
// opportunités), recalculés depuis `donnees.resultat` : aucun chiffre n'est
// refait ici. Un indicateur « à confirmer » (valeur absente, ou postes encore à
// confirmer) est VISIBLE mais NON SÉLECTIONNABLE : aucun chiffre incomplet
// n'est diffusé.

import { indicateursParStrategie, LIBELLES } from "../../calcul/calculOpportunite.mjs";

const UNITES = {
  rentabiliteNette: "pct", rentabiliteBrute: "pct", margePct: "pct",
  dureeMois: "mois", lotsCrees: "nombre", surfaceExistante: "m2", prixM2: "euros_m2", cashflowMensuel: "euros_mois",
};
const NATURES = { reel: "réel", estime: "estimé", calcule: "calculé" };

const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const espaces = (s) => s.replace(/[  ]/g, " ");

export const A_CONFIRMER_PUBLIC = "à confirmer";

/** Texte d'une valeur selon son unité. Les rentabilités et marges du moteur sont des ratios (0,072 = 7,2 %). */
export function texteValeur(unite, valeur) {
  if (typeof valeur !== "number" || !Number.isFinite(valeur)) return A_CONFIRMER_PUBLIC;
  switch (unite) {
    case "pct": return espaces(`${nf1.format(valeur * 100)} %`);
    case "mois": return `${nf0.format(valeur)} mois`;
    case "nombre": return espaces(nf0.format(valeur));
    case "m2": return espaces(`${nf0.format(valeur)} m²`);
    case "euros_m2": return espaces(`${nf0.format(valeur)} €/m²`);
    case "euros_mois": return espaces(`${valeur > 0 ? "+" : ""}${nf0.format(valeur)} €/mois`);
    default: return espaces(`${nf0.format(valeur)} €`);
  }
}

export const natureLibelle = (nature) => NATURES[nature] || null;

/** Valeur numérique publiable d'un indicateur du moteur, ou null (à confirmer). */
export function valeurPubliable(i) {
  if (!i || typeof i !== "object") return null;
  if (i.nature === "a_confirmer" || (Array.isArray(i.aConfirmer) && i.aConfirmer.length)) return null;
  return typeof i.valeur === "number" && Number.isFinite(i.valeur) ? i.valeur : null;
}

/**
 * Indicateurs proposés pour une version : [{ cle, libelle, unite, valeur, nature,
 * texte, selectionnable, raison }]. `donnees` : `donnees` d'une version (format 1).
 */
export function indicateursProposes(donnees) {
  if (!donnees || typeof donnees !== "object" || !donnees.resultat || !donnees.strategie) return [];
  let vue;
  try { vue = indicateursParStrategie(donnees.resultat, donnees.strategie); } catch { return []; }
  return [...vue.misEnAvant, ...vue.aConfirmer].map((i) => {
    const unite = UNITES[i.cle] || "euros";
    const valeur = valeurPubliable(i);
    const selectionnable = valeur !== null;
    const reste = (i.aConfirmer || []).map((c) => LIBELLES[c] || c);
    const raison = selectionnable ? null
      : reste.length ? `postes encore à confirmer : ${reste.join(", ")}`
      : (i.manquants || []).length ? `donnée manquante : ${i.manquants.map((c) => LIBELLES[c] || c).join(", ")}` : (i.motif || "à confirmer");
    return {
      cle: i.cle, libelle: i.libelle, unite, valeur, nature: i.nature, texte: texteValeur(unite, valeur),
      selectionnable, raison,
    };
  });
}
