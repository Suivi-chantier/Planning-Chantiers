// src/Invest/opportunites/importPhotos.mjs — ajout de photos à une opportunité
// depuis l'ordinateur / le téléphone ou depuis Google Drive (tâche 3b du projet
// « Opportunités — réseaux sociaux », demande de Matthieu du 09/12/2026).
//
// Module PUR : aucun accès Supabase ni Drive, aucune horloge (l'horodatage
// arrive en paramètre), aucun effet de bord. Façade front : `importPhotos.js`.
//
// Règles :
//  - seules les images JPEG, PNG et WebP sont acceptées : le type déclaré
//    (MIME) ET la signature des premiers octets doivent concorder ;
//  - HEIC / HEIF refusé avec un message clair (la copie de l'opportunité
//    réencode en JPEG par le navigateur, qui ne sait pas lire le HEIC hors Safari) ;
//  - 20 Mo au plus par fichier ;
//  - destination : le dossier Photos du bien, bucket `invest-documents`,
//    `biens/{bienId}/photos/{nom-sûr}_{horodatage}.{ext}` — même convention de
//    nommage que le dépôt de photos des documents du bien (`DocumentsSection`) ;
//  - rien n'est ajouté quand la sélection est verrouillée (version validée) ;
//  - tâche P2 réseaux sociaux : la NATURE est choisie à l'import (photo réelle
//    par défaut, ou visuel de projection). Un visuel de projection est rangé
//    dans `biens/{bienId}/projections/` (même bucket) et porte `nature:
//    "projection"` dans la sélection : il ne pourra jamais être repris comme
//    photo réelle (natureVisuel.mjs).
import { MAX_PHOTOS, normaliser } from "./photosOpportunite.mjs";
import { natureImport, avecNature, DOSSIER_PROJECTIONS, NATURE_PROJECTION } from "./natureVisuel.mjs";

export const BUCKET_BIENS = "invest-documents";
export const TAILLE_MAX_IMPORT = 20 * 1024 * 1024; // 20 Mo
export const OCTETS_SIGNATURE = 16; // octets lus pour reconnaître le format

export const FORMATS_ACCEPTES = Object.freeze({
  jpeg: { extension: "jpg", mimes: ["image/jpeg", "image/jpg", "image/pjpeg"] },
  png: { extension: "png", mimes: ["image/png"] },
  webp: { extension: "webp", mimes: ["image/webp"] },
});
/** Valeur de l'attribut `accept` du champ fichier (sur mobile : galerie et appareil photo). */
export const ACCEPT_INPUT = "image/*";

export const MESSAGE_HEIC = "format HEIC : exportez la photo en JPEG";
export const MESSAGE_VERROUILLE = "La sélection est verrouillée à ce statut : aucune photo ne peut être ajoutée.";

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_NOM_SUR = /^[A-Za-z0-9_-]{1,40}_\d{13}\.(jpg|png|webp)$/;
const MARQUES_HEIF = ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"];

const octetsDe = (o) => (o instanceof Uint8Array ? o : Array.isArray(o) ? Uint8Array.from(o) : o && o.buffer instanceof ArrayBuffer ? new Uint8Array(o.buffer, o.byteOffset || 0, o.byteLength) : o instanceof ArrayBuffer ? new Uint8Array(o) : new Uint8Array(0));
const ascii = (u, debut, fin) => String.fromCharCode(...u.slice(debut, fin));

/**
 * Format réel d'après les premiers octets : "jpeg" | "png" | "webp" | "heic" | null.
 */
export function detecterFormat(octets) {
  const u = octetsDe(octets);
  if (u.length >= 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return "jpeg";
  if (u.length >= 8 && u[0] === 0x89 && ascii(u, 1, 4) === "PNG" && u[4] === 0x0d && u[5] === 0x0a && u[6] === 0x1a && u[7] === 0x0a) return "png";
  if (u.length >= 12 && ascii(u, 0, 4) === "RIFF" && ascii(u, 8, 12) === "WEBP") return "webp";
  if (u.length >= 12 && ascii(u, 4, 8) === "ftyp" && MARQUES_HEIF.includes(ascii(u, 8, 12).toLowerCase())) return "heic";
  return null;
}

const estHeicDeclare = (type, nom) => /^image\/hei[cf](-sequence)?$/i.test(String(type || "")) || /\.(heic|heif)$/i.test(String(nom || ""));

/**
 * Vérifie un fichier avant tout envoi.
 * Entrée : { nom, type (MIME déclaré), taille (octets), octets (premiers octets) }.
 * Sortie : { ok: true, format, extension, mime } ou { ok: false, erreur }.
 */
export function verifierImage({ nom, type, taille, octets } = {}) {
  const libelle = String(nom || "fichier");
  const t = Number(taille);
  if (!Number.isFinite(t) || t <= 0) return { ok: false, erreur: `${libelle} : fichier vide ou illisible.` };
  if (t > TAILLE_MAX_IMPORT) return { ok: false, erreur: `${libelle} : ${Math.round(t / 1024 / 1024)} Mo, au-delà de la limite de 20 Mo par photo.` };
  const format = detecterFormat(octets);
  if (format === "heic" || (format === null && estHeicDeclare(type, nom))) return { ok: false, erreur: `${libelle} : ${MESSAGE_HEIC}.` };
  if (!format) return { ok: false, erreur: `${libelle} : ce n'est pas une image JPEG, PNG ou WebP.` };
  const mime = String(type || "").toLowerCase().trim();
  if (!FORMATS_ACCEPTES[format].mimes.includes(mime)) {
    return { ok: false, erreur: `${libelle} : le type déclaré (${mime || "inconnu"}) ne correspond pas au contenu du fichier.` };
  }
  return { ok: true, format, extension: FORMATS_ACCEPTES[format].extension, mime: FORMATS_ACCEPTES[format].mimes[0] };
}

/**
 * Nom sûr dans le dossier du bien, comme `DocumentsSection` :
 * `{nom sans extension, caractères hors [A-Za-z0-9_-] remplacés par _, 40 au plus}_{horodatage}.{ext}`.
 * L'extension vient du format reconnu (jamais du nom fourni). null si l'entrée est invalide.
 */
export function nomSurPhoto(nomOrigine, format, horodatage) {
  const fmt = FORMATS_ACCEPTES[format];
  const h = Number(horodatage);
  if (!fmt || !Number.isInteger(h) || h < 1e12 || h >= 1e13) return null;
  const base = String(nomOrigine || "").split(/[\\/]/).pop().replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 40) || "photo";
  return `${base}_${h}.${fmt.extension}`;
}

/** Dossier du bien selon la nature : `photos` (réelle) ou `projections` (visuel de projection, tâche P2). */
export const dossierImport = (nature) => (natureImport(nature) === NATURE_PROJECTION ? DOSSIER_PROJECTIONS : "photos");

/**
 * Chemin complet dans `invest-documents` : `biens/{bienId}/photos/{nom}`, ou
 * `biens/{bienId}/projections/{nom}` pour un visuel de projection. null si le bien ou le nom est invalide.
 */
export function cheminPhotoBien(bienId, nomSur, nature = null) {
  if (!RE_UUID.test(String(bienId ?? "")) || typeof nomSur !== "string" || !RE_NOM_SUR.test(nomSur)) return null;
  return `biens/${String(bienId)}/${dossierImport(nature)}/${nomSur}`;
}

/** Photo déposée vue comme une « candidate » du bien (même clé et même nature que `photosCandidates`). */
export const candidateImportee = (nomSur, nature = null) => {
  const dossier = dossierImport(nature);
  return avecNature({
    cle: `fichier:${dossier}/${nomSur}`, origine_bien: "fichier", type: "photo",
    libelle: nomSur.replace(/_\d{13}(\.\w+)$/, "$1"), fichier: `${dossier}/${nomSur}`,
  }, natureImport(nature));
};

/**
 * L'ajout est-il possible ? Mêmes conditions que la sélection de photos :
 * verrouillée hors des statuts modifiables, et au plus MAX_PHOTOS photos.
 * Sortie : { ok, raison, places }.
 */
export function importPossible({ modifiable, photos } = {}) {
  const places = Math.max(0, MAX_PHOTOS - normaliser(photos).length);
  if (modifiable !== true) return { ok: false, raison: MESSAGE_VERROUILLE, places: 0 };
  if (places === 0) return { ok: false, raison: `Au plus ${MAX_PHOTOS} photos.`, places: 0 };
  return { ok: true, raison: null, places };
}

/** Horodatages croissants et distincts pour n fichiers déposés à `maintenant` (ms). */
export const horodatages = (maintenant, n) => Array.from({ length: Math.max(0, n) }, (_, i) => Math.trunc(Number(maintenant)) + i);
