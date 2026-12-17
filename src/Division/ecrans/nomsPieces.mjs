// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — noms lisibles des pièces et des éléments du plan (projet
// plan-decoupe-premiers-retours, tâche 1 ; demande de François du 17/12/2026 :
// « Les pièces ne gardent pas les noms des calques, ils ne veulent rien dire,
// si on n'a rien défini tu peux les appeler pièces à définir »).
// Module PUR (aucune base, aucune horloge) ; façade nomsPieces.js.
//
// UN seul endroit où une pièce reçoit son nom, utilisé partout où elle est
// nommée : colonne de droite et fiche du plan, étiquettes du plan, tableau
// « Hauteurs par pièce », messages de blocage, aperçu des actions de
// l'assistant. Le calque et l'identifiant restent visibles dans « Détails
// techniques » seulement.
//
// Ordre des sources du nom :
//   1. `noms` fourni par l'appelant ({ [identifiant]: "Pièce 2" }) — prévu pour
//      la tâche 2 (noms lus dans le PDF iMapper) ;
//   2. nom ou usage enregistré sur la pièce (properties.nom, name, usage) ;
//   3. convention des plans de test Profero Plan : calque « Piece__3 » → « Pièce 3 » ;
//   4. sinon « Pièce à définir N ».
// N est STABLE : rang de la pièce parmi TOUTES les pièces du plan, triées par
// identifiant (ordre numérique : obj-0045 avant obj-0102). Il ne dépend ni de
// la sélection, ni d'un filtre, ni de l'ordre d'affichage. Sur un relevé
// iMapper, cet ordre est celui des pièces dans le fichier (pièce 1, 2, 3…).
// ─────────────────────────────────────────────────────────────────────────────
import { TYPES_PLAN, USAGES_PIECES } from "./vocabulaire.mjs";

export const PIECE_A_DEFINIR = "Pièce à définir";
/** « Ce n'est pas une pièce » (fiche d'une pièce) : ce que fait le bouton. */
export const RETIRER_PIECE = "Ce n'est pas une pièce";
export const AIDE_RETIRER_PIECE = "Ce contour sort de la liste des pièces (relevé en double, pièce en trop). Annulable dans Plan › Contraintes, « Annuler ».";

const estPiece = (o) => o?.element_type === "ROOM" && o?.kind === "POLYGON";
const objetsDe = (etat) => etat?.objects || {};
/** Comparaison des identifiants : numérique (« obj-0045 » < « obj-0102 »), puis texte. */
export const compareIdentifiants = (a, b) => String(a).localeCompare(String(b), "fr", { numeric: true });

/** Numéro lisible d'un identifiant « obj-0027 » → 27 ; autre forme → null. */
export function numeroIdentifiant(id) {
  const m = /^obj-0*(\d+)$/i.exec(String(id ?? ""));
  return m ? Number(m[1]) : null;
}

function nomEnregistre(o) {
  const p = o?.properties || {};
  for (const k of ["nom", "name", "label"]) if (typeof p[k] === "string" && p[k].trim()) return { nom: p[k].trim(), source: "propriete" };
  const u = p.usage ?? p.use;
  if (u && USAGES_PIECES[u]) return { nom: USAGES_PIECES[u], source: "usage" };
  const c = /^Piece__(.+)$/i.exec(String(o?.layer || ""));
  if (c) return { nom: `Pièce ${c[1]}`, source: "calque" };
  return null;
}

/**
 * Noms de toutes les pièces d'un état de plan.
 * → { [id]: { id, numero, nom, aDefinir, source: "fourni" | "propriete" | "usage" | "calque" | "a_definir" } }
 */
export function nomsPieces(etat, { noms = null } = {}) {
  const objets = objetsDe(etat);
  const ids = Object.keys(objets).filter((id) => estPiece(objets[id])).sort(compareIdentifiants);
  const out = {};
  ids.forEach((id, i) => {
    const numero = i + 1;
    const fourni = noms && typeof noms[id] === "string" && noms[id].trim() ? { nom: noms[id].trim(), source: "fourni" } : null;
    const n = fourni || nomEnregistre(objets[id]);
    out[id] = n ? { id, numero, nom: n.nom, aDefinir: false, source: n.source }
      : { id, numero, nom: `${PIECE_A_DEFINIR} ${numero}`, aDefinir: true, source: "a_definir" };
  });
  return out;
}

/** Identifiants des pièces dans l'ordre stable des numéros. */
export const ordrePieces = (etat, options) => Object.values(nomsPieces(etat, options)).sort((a, b) => a.numero - b.numero).map((p) => p.id);

/** Nom d'une pièce (null si l'identifiant n'est pas une pièce du plan). */
export function nomPiece(etat, id, options) {
  return nomsPieces(etat, options)[id]?.nom ?? null;
}

const OUVERTURES = ["OPENING", "DOOR", "WINDOW"];

/**
 * Nom lisible de n'importe quel élément du plan : pièce (nomsPieces), « Mur 27 »,
 * « Porte 12 », « Enveloppe », « Contour 121 » (contour fermé non reconnu), « Élément 12 ».
 * `pieces` : résultat de nomsPieces déjà calculé (facultatif, évite de le recalculer).
 */
export function nomElement(etat, id, { noms = null, pieces = null } = {}) {
  const o = objetsDe(etat)[id];
  if (!o) return null;
  if (estPiece(o)) return (pieces || nomsPieces(etat, { noms }))[id]?.nom ?? PIECE_A_DEFINIR;
  const n = numeroIdentifiant(id);
  const suffixe = n === null ? "" : ` ${n}`;
  if (o.properties?.role === "ENVELOPE") return "Enveloppe";
  if (o.element_type === "WALL" || OUVERTURES.includes(o.element_type) || o.element_type === "ROOM") return `${TYPES_PLAN[o.element_type]}${suffixe}`;
  if (o.kind === "POLYGON") return `Contour${suffixe}`;
  if (o.kind === "TEXT") return `Texte${suffixe}`;
  return `Élément${suffixe}`;
}
