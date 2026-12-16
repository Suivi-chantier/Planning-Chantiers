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

// ── Rattrapage et fusion (correctif du 16/12/2026) ─────────────────────────
// Constat : des photos étaient bien déposées dans le dossier du bien mais
// absentes de la liste de la visite (liste écrasée par une sauvegarde faite
// depuis un écran qui ne les connaissait pas encore). Deux garde-fous :
//  1. une photo déposée dans le dossier sous le nom `visite_{point}_{h}.jpg`
//     est retrouvée et rattachée à la visite (le nom porte le point) ;
//  2. à chaque sauvegarde, la liste écrite réunit les photos de l'écran et
//     celles déjà enregistrées, sauf celles supprimées depuis l'écran.

const RE_NOM_VISITE = /^visite_([a-z][a-z0-9_]{0,40})_(\d{13})\.jpg$/;

/**
 * Entrée de photo reconstituée à partir d'un nom de fichier du dossier
 * photos du bien (`visite_toiture_1797411092356.jpg`), sinon null.
 * Date et auteur d'ajout inconnus (null / "") : le module n'utilise pas
 * d'horloge ; l'ordre suit l'horodatage du nom.
 */
export function entreeDepuisNomFichier(bienId, nom) {
  if (!RE_UUID.test(String(bienId ?? ""))) return null;
  const m = RE_NOM_VISITE.exec(String(nom ?? "").trim());
  if (!m) return null;
  const h = Number(m[2]);
  if (!(h >= 1e12 && h < 1e13)) return null;
  return {
    chemin: `biens/${String(bienId)}/photos/${m[0]}`,
    point: pointValide(m[1]),
    ajoute_le: null,
    ajoute_par: "",
  };
}

const horodatageDuChemin = (chemin) => Number((/_(\d{13})\.jpg$/.exec(chemin) || [])[1] || 0);

/**
 * Photos du dossier absentes de la liste : entrées à rattacher.
 * `noms` : noms de fichiers du dossier `biens/{id}/photos/`.
 */
export function photosOrphelines(bienId, liste, noms) {
  const connus = new Set(normaliserPhotosVisite(liste).map((e) => e.chemin));
  return (Array.isArray(noms) ? noms : [])
    .map((n) => entreeDepuisNomFichier(bienId, n))
    .filter((e) => e && !connus.has(e.chemin))
    .sort((a, b) => horodatageDuChemin(a.chemin) - horodatageDuChemin(b.chemin));
}

/**
 * Liste à écrire : photos de l'écran, puis photos déjà enregistrées que
 * l'écran ne connaît pas, moins les chemins supprimés depuis l'écran.
 */
export function fusionnerPhotosVisite(locales, enregistrees, supprimees = []) {
  const retirees = new Set(Array.isArray(supprimees) ? supprimees : []);
  return normaliserPhotosVisite([
    ...normaliserPhotosVisite(locales),
    ...normaliserPhotosVisite(enregistrees),
  ]).filter((e) => !retirees.has(e.chemin)).slice(0, MAX_PHOTOS_VISITE);
}

// ── Photos des éléments techniques (projet visite → Plan et Découpe, tâche 3) ─
// Points photo dédiés aux éléments dont la découpe dépend. Ce ne sont PAS des
// points de la checklist : ils n'ont pas de statut et ne comptent pas dans
// l'avancement de la visite. Une photo prise ici est une photo de visite
// ordinaire (même dossier, même liste) dont le `point` vaut la clé `tech_…`.
// `contrainte_plan` : type de contrainte de Profero Plan correspondant
// (src/Division/regles/catalogue.mjs), null quand il n'y en a pas.
// Liste unique : l'écran, les libellés de la galerie et les vérifications la
// lisent ici.
export const POINTS_PHOTO_TECHNIQUES = Object.freeze([
  { cle: "tech_entree", libelle: "Entrée (accès principal)", aide: "Porte d'entrée, hall, accès depuis la rue.", contrainte_plan: "ENTRANCE" },
  { cle: "tech_chutes_eu_ev", libelle: "Chutes EU / EV (évacuations)", aide: "Colonnes d'évacuation, WC et descentes visibles.", contrainte_plan: "SOIL_STACK" },
  { cle: "tech_arrivee_eau", libelle: "Arrivée d'eau", aide: "Arrivée générale, vanne d'arrêt, canalisation principale.", contrainte_plan: "WATER_SUPPLY" },
  { cle: "tech_compteur_eau", libelle: "Compteur d'eau", aide: "Compteur(s) d'eau, avec le numéro lisible si possible.", contrainte_plan: "WATER_METER" },
  { cle: "tech_compteur_electrique", libelle: "Compteur électrique", aide: "Compteur(s) et disjoncteur de branchement.", contrainte_plan: "ELECTRICAL" },
  { cle: "tech_tableau_electrique", libelle: "Tableau électrique", aide: "Tableau ouvert, étiquettes des circuits visibles.", contrainte_plan: "ELECTRICAL" },
  { cle: "tech_compteur_gaz", libelle: "Compteur gaz", aide: "Compteur et coupure gaz, ou absence de gaz.", contrainte_plan: null },
  { cle: "tech_ventilation", libelle: "Ventilation (bouches / VMC)", aide: "Bouches d'extraction, caisson VMC, sorties en toiture.", contrainte_plan: "VENTILATION" },
  { cle: "tech_escalier", libelle: "Escalier / circulations", aide: "Escalier, paliers, couloirs communs.", contrainte_plan: "STAIR" },
  { cle: "tech_murs_porteurs", libelle: "Murs porteurs supposés", aide: "Murs épais, refends : à confirmer par une étude.", contrainte_plan: "WALL_STRUCTURE" },
  { cle: "tech_plancher", libelle: "Plancher (structure visible)", aide: "Solives, voûtains ou dalle vus en cave, combles ou trémie.", contrainte_plan: "FLOOR" },
  { cle: "tech_facades_fenetres", libelle: "Façades / fenêtres", aide: "Chaque façade et ses fenêtres, pour les ouvertures des futurs lots.", contrainte_plan: "WINDOW" },
]);

/** Libellé d'un point photo technique, sinon null. */
export function libellePointTechnique(point) {
  return POINTS_PHOTO_TECHNIQUES.find((p) => p.cle === point)?.libelle ?? null;
}
