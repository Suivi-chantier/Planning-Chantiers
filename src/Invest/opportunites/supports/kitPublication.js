// src/Invest/opportunites/supports/kitPublication.js — fichiers du kit de
// publication d'un réseau (écran « Publier », réseaux sociaux tâche 8), côté
// navigateur. Aucun nouveau rendu : image de diffusion (`genererImagePng`,
// formats de la tâche 1) et carrousel (visuels de la tâche 4, PDF
// `genererPdfCarrousel`), exactement comme « Préparer les supports ».
// Le choix du visuel par réseau est dans publier.mjs (module pur).

import { genererImagePng, nomFichierImage } from "./imagePng.js";
import { construireVisuelCarrousel, nomFichierVisuelCarrousel, nomFichierPdfCarrousel } from "./carrousel.js";
import { genererPdfCarrousel } from "./carrouselPdf.js";
import { varianteDe } from "../registre.js";

/**
 * Produit les fichiers du visuel conseillé.
 * @param {object} visuel  `visuelDuReseau(...)` (publier.mjs)
 * @param {object} p       { pub, pubPlan, modeleCar, logoUrl, filigrane, reference }
 * @returns {Promise<{ ok, fichiers?: [{ blob, nom, type, variante }], avertissements: string[], erreur? }>}
 *   `type` / `variante` : ligne du registre des supports pour chaque fichier.
 */
export async function preparerVisuel(visuel, { pub, pubPlan, modeleCar, logoUrl, filigrane = null, reference }) {
  if (visuel.mode !== "carrousel") {
    const r = await genererImagePng(pub, { logoUrl, filigrane, format: visuel.format });
    if (!r.ok) return { ok: false, erreur: r.erreur, avertissements: r.avertissements || [] };
    return { ok: true, avertissements: r.avertissements, fichiers: [{ blob: r.blob, nom: nomFichierImage(reference, visuel.format), type: "image", variante: visuel.variante }] };
  }
  // Carrousel : un PNG par visuel, même construction que l'éditeur de supports.
  const format = visuel.format;
  const images = [], avertissements = [];
  for (const v of modeleCar.visuels) {
    const donnees = { ...pubPlan, photos: v.photo ? [v.photo] : [] };
    const r = await genererImagePng(donnees, {
      logoUrl, filigrane, format,
      construire: (d, o) => construireVisuelCarrousel({ ...v, photo: v.photo ? d.photos[0] || null : null }, { ...o, pub: pubPlan, total: modeleCar.visuels.length }),
    });
    if (!r.ok) return { ok: false, erreur: `Visuel ${v.rang} (${v.libelle}) : ${r.erreur}`, avertissements };
    avertissements.push(...r.avertissements.map((a) => `Visuel ${v.rang} : ${a}`));
    images.push({ visuel: v, blob: r.blob });
  }
  if (visuel.sortie === "pdf") {
    const nom = nomFichierPdfCarrousel(reference, format);
    const pdf = await genererPdfCarrousel(images.map((i) => i.blob), { largeur: visuel.largeur, hauteur: visuel.hauteur, nom });
    if (!pdf.ok) return { ok: false, erreur: pdf.erreur, avertissements };
    return { ok: true, avertissements, fichiers: [{ blob: pdf.blob, nom, type: "fiche", variante: varianteDe("fiche", { formatImage: format, carrousel: "pdf" }) }] };
  }
  return {
    ok: true, avertissements,
    fichiers: images.map(({ visuel: v, blob }) => ({ blob, nom: nomFichierVisuelCarrousel(reference, format, v.rang), type: "image", variante: varianteDe("image", { formatImage: format, carrousel: v.rang }) })),
  };
}

const MIMES = { png: "image/png", pdf: "application/pdf", txt: "text/plain" };
/** Fichier partageable (`navigator.share`) à partir d'un blob du kit. */
export function enFichier(blob, nom) {
  const ext = String(nom).split(".").pop();
  try { return new File([blob], nom, { type: blob.type || MIMES[ext] || "application/octet-stream" }); } catch { return null; }
}
