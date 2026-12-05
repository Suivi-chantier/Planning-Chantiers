// src/Renovation/phasageKpi.mjs — Organisation des cartes de chiffres de la
// page Phasage (tâche 9 du projet « Refonte de la page Opération et de la
// fiche chantier », 05/12/2026).
//
// Module PUR : aucune donnée, aucun calcul financier. Il dit seulement OÙ
// chaque carte s'affiche (rangée principale ou famille du détail). Les
// valeurs restent celles de computeChantierFinance (src/chantierFinance.mjs),
// lues telles quelles par PhasageV2.jsx.
//
// Seule opération : l'écart « marge prévue → marge probable » de la carte
// principale, simple différence de deux valeurs déjà calculées par le module
// financier (fin.brut.margeProbable − fin.brut.margePrevChantier). Si l'une des
// deux n'est pas renseignée, l'écart est inconnu (null), jamais 0.

// Les 16 cartes présentes avant la tâche 9 (clé interne → libellé d'origine).
export const CARTES_PHASAGE = Object.freeze({
  venduHT:           "Vendu HT",
  moPrev:            "MO prévue",
  matPrev:           "Matériaux prévus",
  margePrev:         "Marge prévisionnelle",
  heuresReelles:     "Heures réelles",
  heuresCeMois:      "Heures ce mois",
  moReel:            "MO réelle",
  trajets:           "Trajets",
  indirect:          "Indirect",
  matReel:           "Matériaux réels",
  fg:                "Frais généraux",
  margeAvancement:   "Marge à l'avancement",
  margeATerminaison: "Marge à terminaison",
  margeProbable:     "Marge probable",
  materiauxEnAvance: "Matériaux en avance",
  budgetRestant:     "Budget restant",
});

// Rangée principale : 4 cartes. Chaque entrée liste les cartes d'origine dont
// elle reprend la valeur (mêmes expressions).
export const CARTES_PRINCIPALES = Object.freeze([
  Object.freeze({ cle: "vendu",   titre: "Vendu HT",                      reprend: Object.freeze(["venduHT"]) }),
  // Le module financier n'expose pas de total « dépensé » isolé : la carte
  // reprend le budget restant (vendu − coûts engagés : MO y compris trajets et
  // indirect, matériaux, frais généraux), dont le détail au clic décompose
  // ces coûts.
  Object.freeze({ cle: "depense", titre: "Budget restant",                reprend: Object.freeze(["budgetRestant"]) }),
  Object.freeze({ cle: "marges",  titre: "Marge prévue → marge probable", reprend: Object.freeze(["margePrev", "margeProbable"]) }),
  Object.freeze({ cle: "heures",  titre: "Heures",                        reprend: Object.freeze(["heuresReelles", "heuresCeMois"]) }),
]);

// Dépliant « Voir le détail des chiffres » : familles titrées. Chaque carte
// d'origine y figure avec son clic d'origine.
export const FAMILLES_DETAIL = Object.freeze([
  Object.freeze({ cle: "prevu",   titre: "Prévu au devis",
    cartes: Object.freeze(["venduHT", "moPrev", "matPrev", "margePrev"]) }),
  Object.freeze({ cle: "depense", titre: "Dépensé",
    cartes: Object.freeze(["moReel", "trajets", "indirect", "matReel", "fg", "materiauxEnAvance", "budgetRestant"]) }),
  Object.freeze({ cle: "marges",  titre: "Marges",
    cartes: Object.freeze(["margeAvancement", "margeATerminaison", "margeProbable"]) }),
  Object.freeze({ cle: "heures",  titre: "Heures",
    cartes: Object.freeze(["heuresReelles", "heuresCeMois"]) }),
]);

// Clé localStorage de l'état du dépliant (fermé par défaut).
export const CLE_DETAIL_OUVERT = "p2_kpi_detail_ouvert";

export function lireDetailOuvert(valeurStockee) {
  return valeurStockee === "1";
}

// Toutes les cartes d'origine doivent rester accessibles dans le détail.
export function cartesManquantes() {
  const vues = new Set(FAMILLES_DETAIL.flatMap(f => f.cartes));
  return Object.keys(CARTES_PHASAGE).filter(c => !vues.has(c));
}

// Écart marge probable − marge prévue au devis. null = non calculable
// (une des deux marges non renseignée ou non numérique).
export function ecartMarges({ margePrev, margePrevRenseigne = true, margeProbable, margeProbableRenseigne = true } = {}) {
  if (!margePrevRenseigne || !margeProbableRenseigne) return null;
  if (typeof margePrev !== "number" || !Number.isFinite(margePrev)) return null;
  if (typeof margeProbable !== "number" || !Number.isFinite(margeProbable)) return null;
  return margeProbable - margePrev;
}

// Santé de l'écart : "bon" (marge probable ≥ prévue), "attention" (en
// dessous mais encore positive), "alerte" (marge probable négative),
// "inconnu" (écart non calculable).
export function santeEcartMarges(ecart, margeProbable) {
  if (ecart == null) return "inconnu";
  if (typeof margeProbable === "number" && margeProbable < 0) return "alerte";
  if (ecart >= -0.5) return "bon";
  return "attention";
}
