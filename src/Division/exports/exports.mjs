// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — exports de données (module pur, tâche 18).
//
// Repris de l'espace « Exports » de Profero Plan (apps/web/src/spaces/
// ExportsSpace.tsx ; le module Python app/exporters est vide) : trois
// fichiers JSON, écrits comme le navigateur de l'original
// (JSON.stringify(données, null, 2)), avec les mêmes noms :
//   - scenario_<libellé>.json   : données du scénario (réponse ScenarioOut) ;
//   - parametrique_<niveau>.json : modèle paramétrique du niveau (préparation
//     3D) — même service que la tâche 7 (sortieParametrique du moteur,
//     nomFichierParametrique / contenuParametrique) ;
//   - rapport_import.json        : enregistrement de l'import (ImportRecordOut).
// Les exports PDF et DXF étaient affichés « À venir » et désactivés dans
// l'original : ils restent non disponibles (hors périmètre du projet).
//
// Les données arrivent en paramètre, déjà lues par src/Division/donnees/ :
// aucun accès à la base, aucune horloge, aucun effet de bord.
// ─────────────────────────────────────────────────────────────────────────────
import { nomFichierParametrique, contenuParametrique } from "../niveaux/parametrique.mjs";

/** Nettoyage des noms de fichiers de l'original : tout ce qui n'est ni lettre, ni chiffre, ni _ ou - devient « _ ». */
export const nomSur = (texte) => String(texte).replace(/[^\p{L}\p{N}_-]+/gu, "_");

/** Contenu d'un fichier exporté, comme l'original : JSON indenté de 2 espaces. */
export const texteJson = (donnees) => JSON.stringify(donnees, null, 2);

const CHAMPS_SCENARIO = ["id", "run_id", "level_id", "rank", "label", "fingerprint", "status", "provisional", "n_units",
  "surfaces", "score", "circulations", "unassigned", "modifications", "issues", "blocking", "reserves"];
const CHAMPS_LOT = ["stable_id", "label", "typology", "geometry", "area_m2", "rooms", "access", "constraint_refs",
  "modifications", "issues", "validation_state"];
const prendre = (objet, champs) => Object.fromEntries(champs.map((k) => [k, objet[k] === undefined ? null : objet[k]]));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Scénario au format de l'écran Découpes (decoupes.depuisEnregistrement, relu
 * en base) → réponse ScenarioOut de l'original : mêmes champs, même ordre,
 * lots triés par libellé (ordre de la base d'origine), sans leur identifiant
 * de ligne (absent de ProposedUnitOut).
 */
export function scenarioExporte(sc) {
  return {
    ...prendre(sc, CHAMPS_SCENARIO),
    units: [...(sc.units || [])].sort((a, b) => cmp(a.label, b.label)).map((u) => prendre(u, CHAMPS_LOT)),
  };
}

/** Ligne division_imports → réponse ImportRecordOut de l'original (champ import_record du plan). */
export function importExporte(ligne) {
  return {
    id: ligne.id, source_file_id: ligne.fichier_source_id, status: ligne.statut,
    units_original: ligne.unites_origine ?? null, scale_factor: ligne.facteur_echelle ?? null,
    transform: ligne.transformation ?? null, parse_status: ligne.statut_lecture ?? null,
    error: ligne.erreur ?? null, report: ligne.rapport ?? null, created_at: ligne.created_at ?? null,
  };
}

export const fichierScenario = (sc) => ({ nom: `scenario_${nomSur(sc.label)}.json`, contenu: texteJson(scenarioExporte(sc)) });
export const fichierParametrique = (parametrique, libelleNiveau) => ({ nom: nomFichierParametrique(libelleNiveau), contenu: contenuParametrique(parametrique) });
export const fichierRapportImport = (ligne) => ({ nom: "rapport_import.json", contenu: texteJson(importExporte(ligne)) });

/**
 * Cartes de l'écran Exports, dans l'ordre et avec les textes de l'original.
 * `scenario` : scénario choisi (format de l'écran Découpes) ou null ;
 * `parametrique` : sortie du moteur ou null ; `importLigne` : ligne
 * division_imports ou null ; `libelleNiveau` : libellé du niveau.
 * Chaque carte : { cle, titre, texte, disponible, fichier (null = rien à télécharger) }.
 */
export function cartesExports({ scenario = null, parametrique = null, importLigne = null, libelleNiveau = null } = {}) {
  return [
    { cle: "pdf", titre: "Rapport PDF de préfaisabilité", disponible: false, fichier: null,
      texte: "Plan annoté, tableau des lots et surfaces, réserves et hypothèses. Non disponible (Profero Plan ne le faisait pas encore)." },
    { cle: "dxf", titre: "DXF du scénario (calques séparés)", disponible: false, fichier: null,
      texte: "Export multicalque avec test de réimport. Non disponible (Profero Plan ne le faisait pas encore)." },
    { cle: "scenario", titre: "Données du scénario affiché (JSON)", disponible: !!scenario,
      fichier: scenario ? fichierScenario(scenario) : null,
      texte: scenario ? `${scenario.label} : lots, surfaces, réserves et score, tels que calculés par le moteur.`
        : "Lancez une recherche de scénarios dans l'onglet Découpes pour l'exporter." },
    { cle: "parametrique", titre: "Modèle paramétrique du niveau (JSON)", disponible: !!parametrique,
      fichier: parametrique ? fichierParametrique(parametrique, libelleNiveau) : null,
      texte: parametrique ? "Préparation 3D : murs, ouvertures, pièces, altitudes ; les valeurs inconnues restent nulles et sont listées."
        : "Modèle paramétrique inconnu : le plan n'a pas pu être analysé." },
    { cle: "import", titre: "Rapport d'import (JSON)", disponible: !!importLigne,
      fichier: importLigne ? fichierRapportImport(importLigne) : null,
      texte: importLigne ? "Unités, plans détectés, éléments reconnus, absorbés, écartés et non reconnus."
        : "Aucun rapport d'import pour la version affichée." },
  ];
}

/**
 * Scénario proposé à l'export : celui retenu pour édition s'il fait partie de
 * la génération affichée, sinon le premier ; null sans scénario.
 */
export function scenarioParDefaut(run, selection) {
  const liste = run?.scenarios || [];
  return liste.find((sc) => selection && sc.id === selection.scenario_id) || liste[0] || null;
}
