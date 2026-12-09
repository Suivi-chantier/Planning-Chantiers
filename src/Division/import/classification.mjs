// Classification des éléments DXF : IDENTIFIED / PROPOSED / UNKNOWN (module pur).
// Réécriture de `importers/classify.py` de Profero Plan (version 0.2.0) :
// - IDENTIFIED uniquement par une correspondance EXPLICITE fournie par l'utilisateur
//   (calque -> type) ;
// - PROPOSED : nom de calque ou de bloc reconnu par JETONS exacts (jamais par sous-chaîne :
//   « PORTEUR » ne désigne pas une porte), à confirmer par l'utilisateur ;
// - UNKNOWN : tout le reste. Le caractère porteur n'est JAMAIS déduit d'un nom de calque.

import { reprPython } from "./python.mjs";

export const VERSION_CLASSIFIEUR = "0.2.0";
export const TYPES_ELEMENTS = ["DOOR", "OPENING", "ROOM", "WALL", "WINDOW"];

const MOTS_CLES = {
  WALL: ["MUR", "MURS", "WALL", "WALLS", "CLOISON", "CLOISONS"],
  DOOR: ["PORTE", "PORTES", "DOOR", "DOORS"],
  WINDOW: ["FENETRE", "FENETRES", "WINDOW", "WINDOWS", "BAIE", "BAIES"],
  ROOM: ["PIECE", "PIECES", "ROOM", "ROOMS"],
};

/** Jetons d'un nom : sans accents (NFKD, caractères non ASCII retirés), en majuscules. */
export function jetons(nom) {
  const s = String(nom).normalize("NFKD").replace(/[^\x00-\x7F]/g, "").toUpperCase();
  return new Set(s.split(/[^A-Z0-9]+/).filter(Boolean));
}

/** [type, état, source] à partir d'un nom, par jetons exacts. */
export function classerNom(nom, source) {
  const t = jetons(nom);
  const touches = Object.entries(MOTS_CLES).filter(([, mots]) => mots.some((m) => t.has(m))).map(([k]) => k);
  if (touches.length === 1) return [touches[0], "PROPOSED", source];
  return [null, "UNKNOWN", touches.length > 1 ? "AMBIGUOUS_NAME" : "NONE"];
}

/** Classification d'un calque, avec la correspondance explicite éventuelle (calque -> type). */
export function classerCalque(calque, correspondance = null) {
  if (correspondance && Object.keys(correspondance).length) {
    const norm = {};
    for (const [k, v] of Object.entries(correspondance)) norm[k.toUpperCase()] = v;
    if (Object.prototype.hasOwnProperty.call(norm, calque.toUpperCase())) return [norm[calque.toUpperCase()], "IDENTIFIED", "USER_MAPPING"];
  }
  return classerNom(calque, "LAYER_NAME_HEURISTIC");
}

export const classerBloc = (nom) => classerNom(nom, "BLOCK_NAME_HEURISTIC");

/** Vérifie une correspondance calque -> type ; renvoie le message d'erreur ou null. */
export function verifierCorrespondance(correspondance) {
  const mauvais = Object.fromEntries(Object.entries(correspondance).filter(([, v]) => !TYPES_ELEMENTS.includes(v)));
  if (!Object.keys(mauvais).length) return null;
  return `types inconnus dans la correspondance : ${reprPython(mauvais)} (autorisés : ${reprPython(TYPES_ELEMENTS)})`;
}
