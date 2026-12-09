// ─────────────────────────────────────────────────────────────────────────────
// Écran « Exports » — lectures seules, toutes par la couche donnees/ (aucune
// écriture) : génération affichée et ses scénarios (comme l'onglet Découpes :
// la plus récente qui n'est pas un refus, relue avec decoupes.depuisEnregistrement)
// et scénario retenu pour édition. Une lecture impossible est renvoyée comme
// telle ({ erreur }), jamais remplacée par « aucun scénario ».
// ─────────────────────────────────────────────────────────────────────────────
import { listerGenerations, lireScenarios, lireSelection } from "../../donnees/scenariosDonnees.js";
import { depuisEnregistrement, generationAffichable } from "../decoupes/decoupes.js";

/** → { run (null = aucune génération), selection, erreur }. */
export async function chargerScenariosExport(client, niveauId) {
  const [g, sel] = await Promise.all([listerGenerations(client, niveauId), lireSelection(client, niveauId)]);
  if (g.erreur) return { run: null, selection: null, erreur: g.erreur };
  const ligne = generationAffichable(g.generations);
  if (!ligne) return { run: null, selection: sel.selection, erreur: sel.erreur };
  const l = await lireScenarios(client, ligne.id);
  if (l.erreur) return { run: null, selection: null, erreur: l.erreur };
  return { run: depuisEnregistrement(ligne, l.scenarios), selection: sel.selection, erreur: sel.erreur };
}
