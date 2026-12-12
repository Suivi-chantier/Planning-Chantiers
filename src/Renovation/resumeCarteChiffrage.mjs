// ─── RÉSUMÉ D'UN CHIFFRAGE POUR SA CARTE (liste de gauche) — RÈGLES PURES ───
// Ce que la carte d'un chiffrage affiche d'un coup d'œil : taux horaire de
// vente, coefficient matériaux, total HT et total TTC.
//
// Aucun recalcul parallèle :
//   - les totaux viennent de totauxDevis (chiffragePricing.mjs), la même
//     fonction que l'en-tête de l'onglet Ouvrages, les PDF et ProGBat ;
//   - taux et coefficient sont ceux FIGÉS sur les lignes du devis
//     (colonnes taux_horaire_vente et coef_vente), c'est-à-dire ceux qui ont
//     réellement fait le prix — pas ceux de la bibliothèque du jour.
//
// Une impossibilité reste visible : un chiffrage sans ligne chiffrée n'a ni
// taux ni total (« — »), une TVA manquante donne « TTC : TVA non choisie »,
// des lignes sans prix rendent le total HT « incomplet ».
//
// Module PUR : aucun accès Supabase, aucune horloge. Façade front :
// resumeCarteChiffrage.js. Testé par scripts/verif-resume-carte-chiffrage.mjs.

import { num, totauxDevis } from "./chiffragePricing.mjs";

/**
 * Valeurs distinctes d'un champ sur les lignes chiffrées.
 * @returns {{ etat: "aucune"|"unique"|"variable", valeur: number|null, min: number|null, max: number|null, nbLignesSans: number }}
 */
export function resumerValeursLignes(lignes = [], champ) {
  const valeurs = [];
  let nbLignesSans = 0;
  (lignes || []).forEach(l => {
    if (num(l?.prix_unitaire) == null) return;          // ligne non chiffrée : rien à dire
    const v = num(l?.[champ]);
    if (v == null) nbLignesSans++; else valeurs.push(v);
  });
  if (valeurs.length === 0) return { etat: "aucune", valeur: null, min: null, max: null, nbLignesSans };
  const min = Math.min(...valeurs), max = Math.max(...valeurs);
  if (min === max) return { etat: "unique", valeur: min, min, max, nbLignesSans };
  return { etat: "variable", valeur: null, min, max, nbLignesSans };
}

/**
 * Résumé d'un chiffrage pour sa carte.
 * @param projet  ligne profero_projets (tva_pct)
 * @param lignes  lignes profero_ouvrages_selectionnes du projet
 * @param multiOuvrages profero_multi_ouvrages du projet ; null = non chargés
 *   (le total serait faux : il est alors déclaré indisponible).
 */
export function resumerCarteChiffrage(projet, lignes = [], multiOuvrages = []) {
  const ls = Array.isArray(lignes) ? lignes : [];
  const nbChiffrees = ls.filter(l => num(l?.prix_unitaire) != null).length;
  const taux = resumerValeursLignes(ls, "taux_horaire_vente");
  const coefficient = resumerValeursLignes(ls, "coef_vente");
  if (nbChiffrees === 0) {
    return { vide: true, nbLignes: ls.length, taux, coefficient, ht: null, ttc: null, htIncomplet: false, tvaManquante: false, multisIndisponibles: false };
  }
  if (multiOuvrages == null && ls.some(l => l?.multi_ouvrage_id != null && String(l.multi_ouvrage_id) !== "")) {
    return { vide: false, nbLignes: ls.length, taux, coefficient, ht: null, ttc: null, htIncomplet: false, tvaManquante: false, multisIndisponibles: true };
  }
  const t = totauxDevis(ls, { tvaPctDefaut: num(projet?.tva_pct), multiOuvrages: multiOuvrages || [] });
  return {
    vide: false,
    nbLignes: ls.length,
    taux,
    coefficient,
    ht: t.venteHT,
    ttc: t.ttc,
    htIncomplet: t.nbLignesSansPrix > 0 || t.nbLignesMultiInconnu > 0,
    tvaManquante: t.ttc == null,
    multisIndisponibles: false,
  };
}

const nombreFr = (v, min, max) => Number(v).toLocaleString("fr-FR", { minimumFractionDigits: min, maximumFractionDigits: max });

/** Texte court d'un résumé de valeurs : « 80 €/h », « 70 à 80 €/h », « — ». */
export function texteValeurs(res, { unite = "", decMin = 0, decMax = 2 } = {}) {
  if (!res || res.etat === "aucune") return "—";
  const u = unite ? ` ${unite}` : "";
  if (res.etat === "unique") return `${nombreFr(res.valeur, decMin, decMax)}${u}`;
  return `${nombreFr(res.min, decMin, decMax)} à ${nombreFr(res.max, decMin, decMax)}${u}`;
}

export const texteTaux = (res) => texteValeurs(res, { unite: "€/h", decMin: 0, decMax: 2 });
export const texteCoefficient = (res) => texteValeurs(res, { decMin: 2, decMax: 4 });

/** « 8 494,77 € » ; null → « — ». */
export function texteMontant(m) {
  return m == null ? "—" : `${nombreFr(m, 2, 2)} €`;
}

/** Regroupe des lignes (ou multi-ouvrages) par projet_id. */
export function grouperParProjet(rows = []) {
  const map = new Map();
  (rows || []).forEach(r => {
    const k = r?.projet_id == null ? null : String(r.projet_id);
    if (k == null) return;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  });
  return map;
}
