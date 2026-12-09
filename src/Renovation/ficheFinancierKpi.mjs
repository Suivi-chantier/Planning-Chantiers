// src/Renovation/ficheFinancierKpi.mjs — Organisation de l'onglet Financier
// de la fiche chantier (tâche 8 du projet « Refonte de la page Opération et de
// la fiche chantier », 05/12/2026).
//
// Module PUR : aucune donnée, aucun calcul financier. Il dit seulement OÙ
// chaque chiffre s'affiche (rangée principale ou famille du détail), sur le
// modèle de la page Opération (operationFinancierKpi.mjs, tâche 4) et du
// Phasage (phasageKpi.mjs, tâche 9), et rédige les avertissements du
// diagramme financier. Les montants restent ceux que la fiche affichait déjà
// (calcFinances → computeChantierFinance, budget prévisionnel, heures par
// ouvrage), lus tels quels par PageChantiers.jsx.

export { lireDetailOuvert, ecartMarges, santeEcartMarges } from "./phasageKpi.mjs";

// Chiffres de l'onglet avant la tâche 8 (clé interne → libellé d'origine).
// Cartes « Finances du chantier », totaux du budget prévisionnel et total des
// heures par ouvrage.
export const CHIFFRES_FICHE = Object.freeze({
  venduHT:         "Vendu HT",
  coutMO:          "Coût main d'œuvre",
  coutMat:         "Coût matériaux",
  fg:              "Frais généraux",
  margeAvancement: "Marge à l'avancement",
  margeProbable:   "Marge probable",
  budgetRestant:   "Budget restant",
  margePrev:       "Marge prévisionnelle",
  heures:          "Total chantier (heures)",
});

// Rangée principale : 4 cartes, comme sur l'opération et le Phasage.
export const CARTES_PRINCIPALES = Object.freeze([
  Object.freeze({ cle: "vendu",   titre: "Vendu HT",                      reprend: Object.freeze(["venduHT"]) }),
  Object.freeze({ cle: "depense", titre: "Budget restant",                reprend: Object.freeze(["budgetRestant"]) }),
  Object.freeze({ cle: "marges",  titre: "Marge prévue → marge probable", reprend: Object.freeze(["margePrev", "margeProbable"]) }),
  Object.freeze({ cle: "heures",  titre: "Heures",                        reprend: Object.freeze(["heures"]) }),
]);

// Dépliant « Voir le détail des chiffres » : mêmes familles que l'opération.
export const FAMILLES_DETAIL = Object.freeze([
  Object.freeze({ cle: "prevu",   titre: "Prévu au devis", cartes: Object.freeze(["venduHT", "margePrev"]) }),
  Object.freeze({ cle: "depense", titre: "Dépensé",        cartes: Object.freeze(["coutMO", "coutMat", "fg", "budgetRestant"]) }),
  Object.freeze({ cle: "marges",  titre: "Marges",         cartes: Object.freeze(["margeAvancement", "margeProbable"]) }),
  Object.freeze({ cle: "heures",  titre: "Heures",         cartes: Object.freeze(["heures"]) }),
]);

// Clé localStorage du dépliant (fermé par défaut), propre à la fiche chantier
// (Phasage : p2_kpi_detail_ouvert ; Opération : pops_kpi_detail_ouvert).
export const CLE_DETAIL_OUVERT = "pchan_kpi_detail_ouvert";

// Ordre de lecture de l'onglet, de haut en bas.
export const ORDRE_ONGLET_FINANCIER = Object.freeze(["chiffres-cles", "diagramme", "details", "reference-figee"]);

// Tous les chiffres d'avant doivent rester accessibles dans le détail.
export function cartesManquantes() {
  const vues = new Set(FAMILLES_DETAIL.flatMap((f) => f.cartes));
  return Object.keys(CHIFFRES_FICHE).filter((c) => !vues.has(c));
}

// Avertissements du diagramme financier de la fiche, en phrases courtes avec
// ce qu'il faut faire — même style que l'opération. Rien n'est retiré :
// chaque impossibilité d'avant reste dite.
//   referenceErreur : message si la référence figée est illisible
//   aReference      : une référence figée existe
//   recettes        : { renseigne, statut, raison } (seriesReellesChantier)
//   erreurDonnees   : message si pointages / commandes / États financiers illisibles
// Retourne [{ cle, ton: "info" | "alerte" | "erreur", texte, action }].
export function avertissementsDiagrammeChantier({ referenceErreur = null, aReference = false, recettes = null, erreurDonnees = null } = {}) {
  const res = [];
  if (referenceErreur) {
    res.push({
      cle: "reference-illisible", ton: "erreur",
      texte: "Référence figée illisible : les courbes prévues (pointillés) ne peuvent pas être affichées.",
      action: `Détail : ${referenceErreur}.`,
    });
  } else if (!aReference) {
    res.push({
      cle: "sans-reference", ton: "info",
      texte: "Sans référence figée : aucune courbe prévue (pointillés) n'est affichée.",
      action: "La prendre en bas de cet onglet (bloc « Référence figée »).",
    });
  }
  if (recettes && recettes.renseigne === false) {
    res.push(recettes.statut === "non_apparie"
      ? {
          cle: "non-apparie", ton: "alerte",
          texte: "Recettes : ce chantier n'est pas relié aux États financiers ; ses recettes et sa valeur générée n'apparaissent pas.",
          action: "Pour le relier, le nom du chantier doit être écrit comme dans les États financiers.",
        }
      : {
          cle: "recettes-indisponibles", ton: "alerte",
          texte: "Recettes indisponibles.",
          action: recettes.raison ? String(recettes.raison) : "",
        });
  }
  if (erreurDonnees) {
    res.push({
      cle: "donnees-illisibles", ton: "erreur",
      texte: "Données du diagramme illisibles : des courbes peuvent manquer.",
      action: `Détail : ${erreurDonnees}.`,
    });
  }
  return res;
}
