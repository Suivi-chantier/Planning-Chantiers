// src/Renovation/operationFinancierKpi.mjs — Organisation de l'onglet
// Financier de la page Opération (tâche 4 du projet « Refonte de la page
// Opération et de la fiche chantier », 05/12/2026).
//
// Module PUR : aucune donnée, aucun calcul financier. Il dit seulement OÙ
// chaque carte s'affiche (rangée principale ou famille du détail), sur le
// modèle de la page Phasage (phasageKpi.mjs, tâche 9), et rédige les
// avertissements du diagramme financier. Les montants restent ceux de
// agregerOperation (somme des computeChantierFinance des logements), lus tels
// quels par PageOperations.jsx.

export { lireDetailOuvert, ecartMarges, santeEcartMarges } from "./phasageKpi.mjs";

// Les 10 cartes présentes avant la tâche 4 (clé interne → libellé d'origine).
export const CARTES_OPERATION = Object.freeze({
  venduHT:           "Vendu HT",
  coutMO:            "Coût MO réel",
  derive:            "Dérive heures prévues",
  matReel:           "Matériaux réels",
  fg:                "Frais généraux",
  margeAvancement:   "Marge à l'avancement",
  margeATerminaison: "Marge à terminaison",
  margeProbable:     "Marge probable",
  budgetRestant:     "Budget restant",
  margePrev:         "Marge prévisionnelle",
});

// Rangée principale : 4 cartes, comme sur la page Phasage. Chaque entrée
// liste les cartes d'origine dont elle reprend la valeur (mêmes expressions).
export const CARTES_PRINCIPALES = Object.freeze([
  Object.freeze({ cle: "vendu",   titre: "Vendu HT",                      reprend: Object.freeze(["venduHT"]) }),
  // Pas de total « dépensé » tout fait dans le module financier : la carte
  // reprend le budget restant (vendu − coûts engagés), comme sur le Phasage.
  Object.freeze({ cle: "depense", titre: "Budget restant",                reprend: Object.freeze(["budgetRestant"]) }),
  Object.freeze({ cle: "marges",  titre: "Marge prévue → marge probable", reprend: Object.freeze(["margePrev", "margeProbable"]) }),
  // Valeur et couleur = carte « Dérive heures prévues » ; sous-titre = heures
  // réelles / prévues de la carte « Coût MO réel ».
  Object.freeze({ cle: "heures",  titre: "Heures",                        reprend: Object.freeze(["derive", "coutMO"]) }),
]);

// Dépliant « Voir le détail des chiffres » : familles titrées, mêmes titres
// que sur la page Phasage. Chaque carte d'origine y figure avec son clic.
export const FAMILLES_DETAIL = Object.freeze([
  Object.freeze({ cle: "prevu",   titre: "Prévu au devis",
    cartes: Object.freeze(["venduHT", "margePrev"]) }),
  Object.freeze({ cle: "depense", titre: "Dépensé",
    cartes: Object.freeze(["coutMO", "matReel", "fg", "budgetRestant"]) }),
  Object.freeze({ cle: "marges",  titre: "Marges",
    cartes: Object.freeze(["margeAvancement", "margeATerminaison", "margeProbable"]) }),
  Object.freeze({ cle: "heures",  titre: "Heures",
    cartes: Object.freeze(["derive"]) }),
]);

// Clé localStorage de l'état du dépliant (fermé par défaut), propre à la page
// Opération (le Phasage a la sienne : p2_kpi_detail_ouvert).
export const CLE_DETAIL_OUVERT = "pops_kpi_detail_ouvert";

// Toutes les cartes d'origine doivent rester accessibles dans le détail.
export function cartesManquantes() {
  const vues = new Set(FAMILLES_DETAIL.flatMap((f) => f.cartes));
  return Object.keys(CARTES_OPERATION).filter((c) => !vues.has(c));
}

const pluriel = (n, mot, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`;

// Avertissements du diagramme financier de l'opération, en phrases courtes
// avec ce qu'il faut faire. `stats` = consoliderSeries(...).stats.
// Rien n'est retiré : chaque logement concerné reste nommé (`noms`).
// Retourne [{ cle, ton: "info" | "alerte", texte, action, noms: string[] }].
export function avertissementsDiagramme(stats) {
  const s = stats || {};
  const sansRef = Array.isArray(s.sansReference) ? s.sansReference : [];
  const nonApp = Array.isArray(s.nonApparies) ? s.nonApparies : [];
  const nom = (c) => (c && c.nom) || String((c && c.id) || "?");
  const res = [];
  if (sansRef.length > 0) {
    const n = sansRef.length;
    const aucuneRef = !(s.nbAvecReference > 0);
    res.push({
      cle: "sans-reference",
      ton: "info",
      texte: aucuneRef
        ? `${pluriel(n, "logement")} sans référence figée : aucune courbe prévue (pointillés) n'est affichée.`
        : `${pluriel(n, "logement")} sans référence figée : ${n > 1 ? "ils ne sont pas comptés" : "il n'est pas compté"} dans les courbes prévues (pointillés).`,
      action: n > 1
        ? "La figer depuis la fiche de chaque logement (bloc Diagramme financier)."
        : "La figer depuis la fiche du logement (bloc Diagramme financier).",
      noms: sansRef.map(nom),
    });
  }
  if (nonApp.length > 0) {
    const n = nonApp.length;
    res.push({
      cle: "non-apparies",
      ton: "alerte",
      texte: `Recettes : ${pluriel(n, "logement")} ${n > 1 ? "ne sont pas reliés" : "n'est pas relié"} aux États financiers ; ${n > 1 ? "leurs" : "ses"} recettes et ${n > 1 ? "leur" : "sa"} valeur générée n'apparaissent pas.`,
      action: "Pour les relier, le nom du logement doit être écrit comme dans les États financiers.",
      noms: nonApp.map(nom),
    });
  }
  return res;
}
