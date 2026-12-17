// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClimPhotos — dépôt et lecture des 4 photos obligatoires de la
// fiche de mise en service clim (pôle Énergie, tâche 2.1 ;
// docs/projets/pole-energie.md).
//
// Stockage : bucket privé EXISTANT « securite-preuves » (celui des preuves de
// la fiche sécurité), sous mises-en-service-clim/{fiche_id}/, par les
// fonctions déjà en place de storageChantier.js (deposerPreuveSecurite,
// urlPreuveSecurite, lirePreuveSecurite). Aucune règle Storage nouvelle : ses
// règles actuelles disent qui peut faire quoi (dépôt et lecture : bureau ;
// ouvriers, comptes sans fiche collaborateur et portail client : rien ;
// personne ne peut modifier ni supprimer un fichier). Chaque dépôt prend un
// chemin NOUVEAU (horodatage) : une photo remplacée reste dans le bucket,
// seule la référence de la fiche change.
//
// La fiche ne garde que la référence (emplacement, chemin, nom, type, taille,
// date du fichier, date de dépôt) : colonne photos, écrite avec le brouillon.
// Règles (emplacements, chemin, photos manquantes) : miseEnServiceClim.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { deposerPreuveSecurite, urlPreuveSecurite, lirePreuveSecurite, derniereErreurDocument } from "./storageChantier.js";
import { cheminPhotoMiseEnService, DOSSIER_PHOTOS_MISE_EN_SERVICE } from "./miseEnServiceClim.js";

const MAX_OCTETS_ORIGINE = 30 * 1024 * 1024;

/** Réduit une photo (1600 px, JPEG 0,8). Tout échec renvoie le fichier d'origine. */
async function reduire(file, maxDim = 1600, qualite = 0.8) {
  try {
    const bitmap = await createImageBitmap(file);
    const echelle = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * echelle), h = Math.round(bitmap.height * echelle);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", qualite));
    if (!blob || (echelle === 1 && blob.size >= file.size)) return file;
    return blob;
  } catch {
    return file;
  }
}

/**
 * Dépose la photo d'un emplacement pour une fiche ENREGISTRÉE (brouillon).
 * → { photo: { emplacement, path, nom, type, taille, prise_le, deposee_le }, erreur }
 * La référence est à enregistrer avec le brouillon.
 */
export async function deposerPhotoMiseEnService({ ficheId, emplacement, file }) {
  try {
    if (!file) return { photo: null, erreur: "aucune photo choisie" };
    if (!String(file.type || "").startsWith("image/")) return { photo: null, erreur: "ce fichier n'est pas une photo" };
    if (file.size > MAX_OCTETS_ORIGINE) return { photo: null, erreur: "photo trop lourde (30 Mo au maximum)" };
    const blob = await reduire(file);
    const type = blob.type || file.type || "image/jpeg";
    const maintenant = new Date();
    const path = cheminPhotoMiseEnService({ ficheId, emplacement, horodatage: String(maintenant.getTime()), type });
    const r = await deposerPreuveSecurite(blob, path, type);
    if (!r) return { photo: null, erreur: derniereErreurDocument() || "envoi refusé" };
    return {
      photo: {
        emplacement, path, nom: file.name || "", type, taille: blob.size,
        // Date du fichier (sur un téléphone : l'heure de la prise de vue).
        prise_le: file.lastModified ? new Date(file.lastModified).toISOString() : null,
        deposee_le: maintenant.toISOString(),
      },
      erreur: null,
    };
  } catch (e) {
    return { photo: null, erreur: e?.message || String(e) };
  }
}

const estPhotoMes = (path) => typeof path === "string" && path.startsWith(`${DOSSIER_PHOTOS_MISE_EN_SERVICE}/`);

/** URL signée temporaire (10 min) d'une photo → { url, erreur }. */
export async function urlPhotoMiseEnService(path) {
  if (!estPhotoMes(path)) return { url: null, erreur: "photo inconnue" };
  const url = await urlPreuveSecurite(path, 600);
  return url ? { url, erreur: null } : { url: null, erreur: derniereErreurDocument() || "lecture refusée" };
}

/** Blob → vignette JPEG en data URL (côté le plus long : 480 px). */
async function vignette(blob, maxDim = 480) {
  const bitmap = await createImageBitmap(blob);
  const echelle = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * echelle); canvas.height = Math.round(bitmap.height * echelle);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.75);
}

/**
 * Vignettes des photos (pour le PDF) → { [path]: dataUrl }. Une photo
 * illisible est simplement absente : le PDF l'écrit « vignette indisponible ».
 */
export async function vignettesPhotosMiseEnService(photos) {
  const res = {};
  for (const p of Array.isArray(photos) ? photos : []) {
    if (!estPhotoMes(p?.path)) continue;
    try {
      const blob = await lirePreuveSecurite(p.path);
      if (blob) res[p.path] = await vignette(blob);
    } catch { /* vignette indisponible */ }
  }
  return res;
}
