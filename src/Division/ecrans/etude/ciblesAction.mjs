// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — cibles d'action de la barre d'avancement (correctif du
// 18/12/2026, écran de François sur téléphone : « j'ai beau appuyer sur Étape
// suivante, il ne se passe rien »). Module PUR (aucune base, aucune horloge,
// aucun DOM) ; façade ciblesAction.js. Le mouvement à l'écran (défiler, ouvrir,
// focus, mise en évidence) est dans atteindreCible.js.
//
// Règle : un clic sur « Étape suivante », sur une étape de la barre ou sur le
// bouton d'un blocage ne doit jamais sembler sans effet. Chaque destination
// nomme l'ÉLÉMENT D'ACTION à atteindre (bouton, section) : après la navigation
// (onglet, sous-onglet, niveau), la page défile jusqu'à lui, l'ouvre s'il est
// replié, lui donne le focus et le met en évidence ~1,5 s — même s'il est déjà
// à l'écran. Un élément d'action porte l'attribut ATTRIBUT_CIBLE = son nom.
// Une liste de noms se lit par ordre de préférence (le premier présent ; un
// nom de repli n'est pris qu'après DELAI_REPLI_MS, le temps que l'écran lise
// ses données).
// ─────────────────────────────────────────────────────────────────────────────

export const ATTRIBUT_CIBLE = "data-plan-cible-action";
export const ATTRIBUT_FOCUS = "data-plan-cible-focus"; // dans une cible : l'élément qui reçoit le focus
export const ATTRIBUT_ATTEINTE = "data-plan-cible-atteinte"; // posé ~1,5 s : mise en évidence
export const DUREE_MISE_EN_EVIDENCE_MS = 1500;
export const DELAI_REPLI_MS = 1200;
export const DELAI_ABANDON_MS = 8000;

export const CIBLES_ACTION = Object.freeze({
  ajouterNiveau: "ajouter-niveau",
  ajouterBatiment: "ajouter-batiment",
  importerReleve: "importer-releve",
  validerGeometrie: "valider-geometrie",
  validationTechnique: "validation-technique",
  revueContraintes: "revue-contraintes",
  placerEntree: "placer-entree",
  corrigerRecouvrement: "corriger-recouvrement",
  planRecouvrement: "plan-recouvrement",
  lancerRecherche: "lancer-recherche",
  retenirScenario: "retenir-scenario",
  resultatsRecherche: "resultats-recherche",
  copieTravail: "copie-travail",
  affecterUsages: "affecter-usages",
  exporter: "exporter",
});
const C = CIBLES_ACTION;

/**
 * Élément(s) d'action d'une étape, par ordre de préférence.
 *  cle : étape (avancementEtude.mjs) ; etat : son état ; manque : ce qui manque, déjà déduit
 *  (« validation_jamais_faite », « validation_a_refaire », « validation_refusee », « sans_variante »).
 */
export function ciblesEtape(cle, etat = null, manque = null) {
  switch (cle) {
    case "niveaux": return [C.ajouterNiveau, C.ajouterBatiment];
    case "plan": return [C.importerReleve];
    case "geometrie": return [C.validerGeometrie];
    case "releve": return etat === "bloque" && manque !== "validation_refusee" ? [C.revueContraintes, C.validationTechnique] : [C.validationTechnique];
    case "decoupe": return etat === "en_cours" ? [C.retenirScenario, C.resultatsRecherche] : [C.lancerRecherche];
    case "usages": return manque === "sans_variante" ? [C.copieTravail] : [C.affecterUsages, C.copieTravail];
    case "export": return [C.exporter];
    default: return [];
  }
}

/** Sélecteur CSS d'une cible nommée. */
export const selecteurCible = (nom) => `[${ATTRIBUT_CIBLE}="${nom}"]`;

/**
 * Quelle cible prendre maintenant ? presentes[i] : la cible i est à l'écran ; ecouleMs : temps depuis la demande.
 * → { index } (cible à atteindre), { attendre: true }, ou { abandon: true } (rien trouvé à temps).
 */
export function choisirCible(presentes, ecouleMs) {
  if (presentes[0]) return { index: 0 };
  const repli = presentes.findIndex(Boolean);
  if (repli > 0 && ecouleMs >= DELAI_REPLI_MS) return { index: repli };
  return ecouleMs >= DELAI_ABANDON_MS ? { abandon: true } : { attendre: true };
}
