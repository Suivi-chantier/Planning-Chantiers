// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — corrections proposées pour deux pièces qui se recouvrent
// (projet plan-decoupe-premiers-retours, tâche 4). Module PUR (aucune base,
// aucune horloge) ; façade correctionsRecouvrement.js.
//
// Pour une paire de pièces qui se recouvrent (contraintes/chevauchements.mjs),
// liste les corrections dans l'ordre où l'écran les propose :
//   - pièce entièrement (ou presque : ≥ 95 %) dans l'autre : « Retirer la Pièce X de la Pièce Y » en premier ;
//   - « La zone commune appartient à A » (retirée de B), « … à B » ;
//   - « En faire une pièce à part » (nouvelle pièce = zone commune, A et B réduites) ;
//   - « Réunir les deux pièces » ;
//   - « A n'est pas une pièce », « B n'est pas une pièce » (opération classify existante).
// Les pièces gardent dans l'aperçu le nom qu'elles ont à l'écran au moment du
// choix (une pièce retirée renumérote les suivantes après confirmation).
// Chaque correction porte son APERÇU : l'opération est appliquée À BLANC par le
// moteur d'édition du plan (appliquerOperations, sur une copie : le plan n'est
// pas touché) et l'aperçu montre exactement ce que « Confirmer » écrira :
// contours obtenus et surfaces du moteur (area_m2, lues, jamais recalculées).
// Une correction impossible (pièce vide, coupée en morceaux, trouée) est
// listée avec la raison, en clair, et ne peut pas être confirmée.
// Aucun calcul de contour ici : il est fait par l'opération resolve_room_overlap
// (etat/correctionContours.mjs).
// ─────────────────────────────────────────────────────────────────────────────
import { appliquerOperations } from "../../etat/operations.mjs";
import { ECLAT_LARGEUR_MAX_M, ECLAT_SURFACE_MAX_M2, estPieceFermee, pieceContenue } from "../../etat/correctionContours.mjs";
import { chevauchementsPieces } from "../../contraintes/chevauchements.mjs";
import { nomsPieces } from "../nomsPieces.mjs";

const fr2 = (v) => Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\u202f/g, " ");
/** « 23,50 m² » (surface du moteur) ; inconnue → « surface inconnue ». */
export const texteSurfaceM2 = (v) => (Number.isFinite(v) ? `${fr2(v)} m²` : "surface inconnue");
/** Surface recouverte arrondie (« environ 18 m² »), comme la barre d'avancement. */
export function environ(m2) {
  if (!Number.isFinite(m2)) return "une surface inconnue";
  return `environ ${m2 >= 10 ? Math.round(m2) : String(Math.round(m2 * 10) / 10).replace(".", ",")} m²`;
}

export const TITRE_CORRECTION = "Corriger les pièces qui se recouvrent";
export const AIDE_CORRECTION = "Choisissez une correction : l'aperçu s'affiche sur le plan, puis « Confirmer ». Les contours sont calculés par l'application ; le DXF importé n'est pas modifié. Annulable.";

/** Paires de pièces qui se recouvrent, triées (mêmes paires que le blocage de la préparation). */
export const pairesRecouvrement = (etat) => chevauchementsPieces(etat);

/** Recouvrements d'une pièce : [{ autre, surface_m2 }] (fiche de la pièce). */
export function recouvrementsPiece(paires, id) {
  return (paires || []).filter((p) => p.a === id || p.b === id).map((p) => ({ autre: p.a === id ? p.b : p.a, surface_m2: p.surface_m2, a: p.a, b: p.b }));
}

const opCorrection = (a, b, resolution) => ({ op: "resolve_room_overlap", room_a: a, room_b: b, resolution });
const opPasUnePiece = (id) => ({ op: "classify", stable_id: id, element_type: null });

/** Message en clair d'une correction refusée par le moteur d'édition. */
function messageRefus(erreur, n, a, b) {
  const ref = erreur.refs?.length === 1 ? erreur.refs[0] : null;
  const x = ref ? n(ref) : null;
  const y = ref === a ? n(b) : ref === b ? n(a) : null;
  switch (erreur.code) {
    case "CORRECTION_EMPTY":
      return `${x} disparaîtrait entièrement : elle est toute entière dans ${y}. Choisissez plutôt « Retirer ${x} de ${y} », « Réunir les deux pièces » ou « ${x} n'est pas une pièce ».`;
    case "CORRECTION_SPLIT": {
      const m = (erreur.morceaux_m2 || []).map(texteSurfaceM2);
      const detail = m.length ? ` (${m.length} morceaux de ${m.slice(0, -1).join(", ")} et ${m[m.length - 1]})` : "";
      return `${x} serait coupée en plusieurs morceaux séparés${detail} : une pièce du plan doit être d'un seul tenant. Choisissez une autre correction.`;
    }
    case "CORRECTION_HOLE":
      return `${x} aurait un trou au milieu (${y} est entièrement à l'intérieur, sans toucher ses bords) : une pièce du plan ne peut pas être trouée. Choisissez « ${y} n'est pas une pièce » ou « Réunir les deux pièces ».`;
    case "CORRECTION_INVALID":
      return `Le contour obtenu pour ${x || "la nouvelle pièce"} serait invalide : correction impossible.`;
    case "LOCKED":
      return `${x || "Une des pièces"} est verrouillée : déverrouillez-la (Plan › Contraintes) avant de la corriger.`;
    default:
      return erreur.message;
  }
}

/** Aperçu d'une correction : opérations appliquées à blanc → pièces avant / après, ou refus en clair. */
function apercu(etat, operations, { niveauId, noms, a, b }) {
  const avant = nomsPieces(etat, { noms });
  const n = (id) => avant[id]?.nom ?? "la nouvelle pièce";
  const r = appliquerOperations(etat, operations, niveauId);
  if (!r.ok) return { ok: false, message: messageRefus(r.erreur, n, a, b), code: r.erreur.code };
  const apres = nomsPieces(r.etat, { noms });
  const nouvelles = Object.keys(r.etat.objects).filter((id) => !etat.objects[id]);
  const pieces = [a, b, ...nouvelles].map((id) => {
    const o0 = etat.objects[id], o1 = r.etat.objects[id];
    const estPiece = o1?.element_type === "ROOM";
    const role = !o0 ? "nouvelle" : !estPiece ? "retiree" : o1.area_m2 === o0.area_m2 ? "inchangee" : o1.area_m2 > o0.area_m2 ? "agrandie" : "reduite";
    // Éclats de tracé retirés par CETTE correction (lus dans la trace écrite par l'opération).
    const eclats = estPiece && role !== "inchangee" ? o1.properties?.correction_contour?.eclats_retires ?? null : null;
    return { id, role, nom: o0 ? avant[id]?.nom : apres[id]?.nom, avant_m2: o0?.area_m2 ?? null, apres_m2: estPiece ? o1.area_m2 : null,
      geometry: estPiece ? o1.geometry : null, label_point: estPiece ? o1.label_point : null, eclats };
  });
  const restants = pairesRecouvrement(r.etat).filter((p) => [p.a, p.b].some((id) => pieces.some((q) => q.id === id && q.role !== "retiree")));
  const avecEclats = pieces.filter((p) => p.eclats);
  const eclats = avecEclats.length ? { nombre: avecEclats.reduce((t, p) => t + p.eclats.nombre, 0), surface_m2: avecEclats.reduce((t, p) => t + p.eclats.surface_m2, 0) } : null;
  return { ok: true, pieces, etat: r.etat, recouvrementsRestants: restants, eclats, texteEclats: texteEclats(eclats) };
}

const cm = Math.round(ECLAT_LARGEUR_MAX_M * 100);
const m2Seuil = String(ECLAT_SURFACE_MAX_M2).replace(".", ",");
/**
 * Éclats de tracé retirés (une impossibilité reste visible : on dit ce qui a été enlevé) →
 * « 3 petits éclats de tracé retirés (0,42 m² au total) : … » ; aucun → null.
 */
export function texteEclats(eclats) {
  if (!eclats?.nombre) return null;
  const n = eclats.nombre;
  return `${n === 1 ? "1 petit éclat de tracé retiré" : `${n} petits éclats de tracé retirés`} (${texteSurfaceM2(eclats.surface_m2)} au total) : `
    + `morceaux de moins de ${m2Seuil} m² ou de moins de ${cm} cm de large, laissés par des contours qui ne coïncident pas exactement.`;
}

/** Une ligne d'aperçu en clair : « Pièce 3 : 23,50 m² → 5,54 m² ». */
export function texteLigneApercu(p) {
  if (p.role === "nouvelle") return `${p.nom} (nouvelle pièce) : ${texteSurfaceM2(p.apres_m2)}`;
  if (p.role === "retiree") return `${p.nom} : sort de la liste des pièces`;
  if (p.role === "inchangee") return `${p.nom} : ${texteSurfaceM2(p.apres_m2)}, inchangée`;
  return `${p.nom} : ${texteSurfaceM2(p.avant_m2)} → ${texteSurfaceM2(p.apres_m2)}`;
}

/**
 * Corrections proposées pour la paire (a, b) → { a, b, surface_m2, contenue, titre, options }.
 * options : [{ cle, libelle, detail, operations, apercu: { ok, pieces, message } }] dans l'ordre de l'écran.
 * `noms` : noms fournis (PDF iMapper) ; `niveauId` : niveau (identifiants des contraintes, inutilisé ici).
 */
export function correctionsPaire(etat, a, b, { noms = null, niveauId = null, surface_m2 = null } = {}) {
  const pieces = nomsPieces(etat, { noms });
  const n = (id) => pieces[id]?.nom ?? "une pièce";
  const ctx = { niveauId, noms, a, b };
  const essai = (cle, operations, libelle, detail) => ({ cle, libelle, detail, operations, apercu: apercu(etat, operations, ctx) });
  const options = [
    essai("COMMON_TO_A", [opCorrection(a, b, "COMMON_TO_A")], `La zone commune appartient à ${n(a)}`, `Elle est retirée de ${n(b)}.`),
    essai("COMMON_TO_B", [opCorrection(a, b, "COMMON_TO_B")], `La zone commune appartient à ${n(b)}`, `Elle est retirée de ${n(a)}.`),
    essai("SEPARATE_ROOM", [opCorrection(a, b, "SEPARATE_ROOM")], "En faire une pièce à part", `Nouvelle pièce ; ${n(a)} et ${n(b)} sont réduites.`),
    essai("MERGE", [opCorrection(a, b, "MERGE")], "Réunir les deux pièces", `${n(a)} prend tout le contour ; ${n(b)} sort de la liste des pièces.`),
    essai("PAS_PIECE_A", [opPasUnePiece(a)], `${n(a)} n'est pas une pièce`, "Relevé en double ou pièce en trop : elle sort de la liste des pièces."),
    essai("PAS_PIECE_B", [opPasUnePiece(b)], `${n(b)} n'est pas une pièce`, "Relevé en double ou pièce en trop : elle sort de la liste des pièces."),
  ];
  // Pièce entièrement, ou presque (≥ 95 % de sa surface, PART_PRESQUE_CONTENUE), dans l'autre :
  // « Retirer X de Y » en premier. Libellé honnête : la part réelle est dite quand ce n'est pas 100 %.
  const oa = etat.objects?.[a], ob = etat.objects?.[b];
  const pc = estPieceFermee(oa) && estPieceFermee(ob) ? pieceContenue(oa, ob) : null;
  const contenue = pc ? (pc.contenue === "a" ? a : b) : null;
  if (contenue) {
    const autre = contenue === a ? b : a;
    const cle = contenue === a ? "COMMON_TO_A" : "COMMON_TO_B";
    const o = options.find((x) => x.cle === cle);
    const pct = Math.min(99, Math.round(pc.part * 100));
    const dans = pc.entiere ? `est entièrement dans ${n(autre)}` : `est presque entièrement dans ${n(autre)} (${pct} %)`;
    Object.assign(o, { libelle: `Retirer ${n(contenue)} de ${n(autre)}`, detail: `${n(contenue)} ${dans} : ${n(autre)} garde seulement la partie hors de ${n(contenue)}.` });
    options.splice(options.indexOf(o), 1);
    options.unshift(o);
  }
  const s = surface_m2 ?? pairesRecouvrement(etat).find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))?.surface_m2 ?? null;
  return { a, b, surface_m2: s, contenue, part_contenue: pc?.part ?? null, titre: `${n(a)} et ${n(b)} se recouvrent sur ${environ(s)}`, options };
}

/**
 * Trace d'une correction sur un objet du plan (properties.correction_contour) → texte de la fiche, ou null.
 * Surface d'origine = celle de l'import (du DXF), gardée pour le rapprochement avec le PDF iMapper.
 */
export function texteCorrectionContour(o) {
  const c = o?.properties?.correction_contour;
  if (!c) return null;
  if (c.creee) return "pièce créée dans l'application (zone commune de deux pièces qui se recouvraient)";
  if (c.reunie_dans) return "réunie à une autre pièce dans l'application";
  const e = c.eclats_retires?.nombre ? ` ; ${c.eclats_retires.nombre === 1 ? "1 éclat de tracé retiré" : `${c.eclats_retires.nombre} éclats de tracé retirés`} (${texteSurfaceM2(c.eclats_retires.surface_m2)})` : "";
  return `modifié dans l'application (surface à l'import : ${texteSurfaceM2(c.surface_origine_m2)}${e})`;
}

/** Message après confirmation : « Correction appliquée : Pièce 3 : 23,50 m² → 5,54 m² ; … ». */
export function texteCorrectionAppliquee(option) {
  const lignes = (option?.apercu?.pieces || []).filter((p) => p.role !== "inchangee").map(texteLigneApercu);
  const e = option?.apercu?.eclats?.nombre ? ` ${texteEclats(option.apercu.eclats).split(" : ")[0]}.` : "";
  return `Correction appliquée (${option?.libelle}) : ${lignes.join(" ; ")}.${e}`;
}
