// src/Invest/visiteTerrainPhotos.mjs — photos prises pendant la visite terrain
// d'un bien (onglet « Visite terrain » de la fiche bien).
//
// Module pur : aucun accès Supabase, aucune horloge. L'horodatage et l'auteur
// arrivent en paramètre ; le chargement des fichiers vit dans Biens.jsx.
//
// Où sont les fichiers : bucket privé `invest-documents`, dossier
// `biens/{bienId}/photos/`, le même que le dossier « Photos » de l'écran
// Documents du bien. Une photo de visite est donc aussi visible dans les
// Documents et proposée pour une opportunité, sans copie.
//
// Où est la liste : `visite_data.mode_visite_terrain.photos`, un tableau
// d'entrées { chemin, point, ajoute_le, ajoute_par }. `point` est la clé d'un
// point de la checklist (« toiture », « humidite »…) ou "general" pour une
// photo qui ne se rattache à aucun point.

export const POINT_GENERAL = "general";
export const MAX_PHOTOS_VISITE = 60;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_POINT = /^[a-z][a-z0-9_]{0,40}$/;

/** Clé de point valide, sinon "general". */
export function pointValide(point) {
  const p = String(point ?? "").trim();
  return RE_POINT.test(p) ? p : POINT_GENERAL;
}

/**
 * Chemin Storage d'une nouvelle photo : `biens/{bienId}/photos/visite_{point}_{horodatage}.jpg`.
 * null si l'identifiant du bien ou l'horodatage (ms) est invalide.
 */
export function cheminPhotoVisite(bienId, point, horodatage) {
  const h = Math.trunc(Number(horodatage));
  if (!RE_UUID.test(String(bienId ?? "")) || !Number.isFinite(h) || h < 1e12 || h >= 1e13) return null;
  return `biens/${String(bienId)}/photos/visite_${pointValide(point)}_${h}.jpg`;
}

/** Le chemin appartient-il bien au dossier photos de CE bien ? (défense avant suppression) */
export function cheminDuBien(bienId, chemin) {
  const prefixe = `biens/${String(bienId ?? "")}/photos/`;
  return RE_UUID.test(String(bienId ?? "")) && typeof chemin === "string" && chemin.startsWith(prefixe) && !chemin.slice(prefixe.length).includes("/");
}

/** Liste propre : entrées sans chemin écartées, doublons de chemin retirés, point normalisé. */
export function normaliserPhotosVisite(liste) {
  if (!Array.isArray(liste)) return [];
  const vus = new Set();
  const sortie = [];
  for (const e of liste) {
    const chemin = typeof e?.chemin === "string" ? e.chemin.trim() : "";
    if (!chemin || vus.has(chemin)) continue;
    vus.add(chemin);
    sortie.push({
      chemin,
      point: pointValide(e.point),
      ajoute_le: typeof e.ajoute_le === "string" ? e.ajoute_le : null,
      ajoute_par: typeof e.ajoute_par === "string" ? e.ajoute_par : "",
    });
  }
  return sortie;
}

/** Photos rattachées à un point (ou "general"). */
export function photosDuPoint(liste, point) {
  const p = pointValide(point);
  return normaliserPhotosVisite(liste).filter((e) => e.point === p);
}

/** Nombre de photos par point : { toiture: 2, general: 1 }. */
export function comptePhotosParPoint(liste) {
  const compte = {};
  for (const e of normaliserPhotosVisite(liste)) compte[e.point] = (compte[e.point] || 0) + 1;
  return compte;
}

/** Combien de photos peut-on encore ajouter ? */
export function placesRestantes(liste) {
  return Math.max(0, MAX_PHOTOS_VISITE - normaliserPhotosVisite(liste).length);
}

/** Ajoute des entrées (déjà envoyées dans Storage) en fin de liste. */
export function ajouterPhotos(liste, entrees) {
  return normaliserPhotosVisite([...(Array.isArray(liste) ? liste : []), ...(Array.isArray(entrees) ? entrees : [])]);
}

/** Retire l'entrée de ce chemin. */
export function retirerPhoto(liste, chemin) {
  return normaliserPhotosVisite(liste).filter((e) => e.chemin !== chemin);
}
