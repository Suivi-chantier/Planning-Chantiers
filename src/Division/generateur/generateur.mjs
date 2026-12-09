// Générateur de découpes mode A (regroupement de pièces, Phase 3A de Profero Plan) — point d'entrée.
// Modules purs : aucun accès au DOM, au réseau ni à la base ; le calcul peut tourner dans un Web Worker
// (voir travailleur.mjs). Voir README.md pour l'API et les choix (solveur exact, règle de départage).

export { generer, rapportPreparation, empreinte, construireScenario, NS } from "./moteur.mjs";
export { preparer, fenetres, empriseMur, murTraverse, polygonesPieces, geometrieUnion, CONNECT_DISTANCE_M } from "./preparation.mjs";
export { candidats, enumerer, typologie, MAX_CANDIDATES, LEGAL_MIN_AREA_M2 } from "./recherche.mjs";
export { resoudre, NOEUDS_PAR_SECONDE } from "./solveur.mjs";
export { noter, PENALITES } from "./score.mjs";
export { constatsHauteurs, hauteurPiece, MIN_VOLUME_M3, HABITABLE_MIN_HEIGHT_M } from "./hauteurs.mjs";
export { GENERATOR_VERSION, TYPOLOGY_ORDER, POIDS_PAR_DEFAUT, CONFORT_PAR_DEFAUT, normaliserParametres, normaliserPoids, ParametresInvalides } from "./modele.mjs";
export { sha256Hex, uuid5 } from "./hachage.mjs";
