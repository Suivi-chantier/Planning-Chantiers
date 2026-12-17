// Profil iMapper : reconnaissance DÉTERMINISTE d'un relevé exporté par iMapper
// (« pour AutoCAD, plan éditable ») à partir des noms de calques du fichier, et
// correspondance des calques connue pour ce format (module pur : aucun accès à
// la base, aucune horloge, aucune IA — demande de François du 17/12/2026).
//
// Signature : un ENSEMBLE de calques caractéristiques, jamais un seul nom —
// le calque des pièces (A-AREA-ONE-POLYLINE) ET celui des murs (A-WALL), plus
// au moins deux des calques compagnons qu'iMapper exporte toujours avec eux
// (A-AREA, A-AREA-IDEN, A-WALL-CNTR, A-WALL-MERGED, A-ANNO-DIMS).
//
// Correspondance retenue (vérifiée sur le relevé iMapper réel du dépôt,
// scripts/fixtures/releve-imapper-reference.dxf) :
//   A-AREA-ONE-POLYLINE → pièce : un contour fermé par pièce (6 contours,
//     56,72 m², mêmes surfaces que les étiquettes iMapper) ;
//   A-WALL → mur : emprise de chaque pan de mur (polygones fins).
// Non déclarés (le moteur garde son classement habituel) :
//   A-AREA : mêmes contours que A-AREA-ONE-POLYLINE — déclarés tous les deux,
//     chaque pièce serait en double ;
//   A-WALL-MERGED : emprises fusionnées (enveloppe + contours intérieurs),
//     doublon de A-WALL et des pièces ; A-WALL-CNTR : axes des murs, doublon ;
//   A-AREA-IDEN (étiquettes « Surface : … m² »), A-ANNO-DIMS (cotes),
//     V-SURV-* (points et positions des scans) : annotations, ignorées.
// iMapper n'exporte pas de calque de portes ni de fenêtres : aucune ouverture
// n'est déclarée. Le caractère porteur d'un mur n'est jamais déduit d'un nom
// de calque : il reste « inconnu » jusqu'à la saisie d'une contrainte.
//
// Les noms des deux calques viennent du module du relevé iMapper de la
// Rénovation (même source que la page « Plans »).
import { CALQUE_PIECES_IMAPPER, CALQUE_MURS_IMAPPER } from "../../Renovation/releveImapper.mjs";

export { CALQUE_PIECES_IMAPPER, CALQUE_MURS_IMAPPER };

/** Calques qu'iMapper exporte avec les pièces et les murs (au moins 2 exigés). */
export const CALQUES_COMPAGNONS_IMAPPER = Object.freeze(["A-AREA", "A-AREA-IDEN", "A-WALL-CNTR", "A-WALL-MERGED", "A-ANNO-DIMS"]);
export const COMPAGNONS_MINIMUM = 2;

/**
 * Calques qui répètent, en contours fermés, les pièces ou les murs déjà importés
 * (A-AREA : mêmes contours que A-AREA-ONE-POLYLINE ; A-WALL-MERGED : emprises
 * fusionnées). Quand le profil iMapper est appliqué, l'écran ne les présente pas
 * comme « contours fermés non reconnus » mais comme doublons ignorés (affichage
 * seulement : l'import et le moteur n'en changent pas).
 */
export const CALQUES_DOUBLONS_IMAPPER = Object.freeze(["A-AREA", "A-WALL-MERGED"]);

/** Correspondance iMapper (calque → type du moteur), un seul calque de contour de pièces. */
export const CORRESPONDANCE_IMAPPER = Object.freeze({ [CALQUE_PIECES_IMAPPER]: "ROOM", [CALQUE_MURS_IMAPPER]: "WALL" });

const maj = (n) => String(n ?? "").trim().toUpperCase();

/**
 * calquesDuFichier : noms des calques (tableau ou ensemble). Renvoie null si
 * la signature iMapper est absente, sinon
 * { format: "IMAPPER", correspondance, compagnons: [calques compagnons trouvés] }.
 */
export function profilImapper(calquesDuFichier) {
  const presents = new Set([...(calquesDuFichier || [])].map(maj));
  if (!presents.has(CALQUE_PIECES_IMAPPER) || !presents.has(CALQUE_MURS_IMAPPER)) return null;
  const compagnons = CALQUES_COMPAGNONS_IMAPPER.filter((c) => presents.has(c));
  if (compagnons.length < COMPAGNONS_MINIMUM) return null;
  return { format: "IMAPPER", correspondance: { ...CORRESPONDANCE_IMAPPER }, compagnons };
}

/**
 * Vrai si le réglage iMapper a été appliqué à cet état de plan : au moins une
 * pièce sur le calque des pièces iMapper et la signature iMapper présente dans
 * les calques des objets.
 */
export function profilImapperApplique(objets) {
  const liste = Array.isArray(objets) ? objets : Object.values(objets || {});
  const pieceImapper = liste.some((o) => o?.element_type === "ROOM" && maj(o.layer) === CALQUE_PIECES_IMAPPER);
  return pieceImapper && profilImapper(liste.map((o) => o?.layer)) !== null;
}

/** Vrai si la correspondance est exactement celle du profil iMapper (casse des calques indifférente). */
export function estCorrespondanceImapper(c) {
  if (!c || typeof c !== "object") return false;
  const e = Object.entries(c).filter(([, v]) => v);
  const ref = Object.entries(CORRESPONDANCE_IMAPPER);
  return e.length === ref.length && ref.every(([k, v]) => e.some(([k2, v2]) => maj(k2) === k && v2 === v));
}
