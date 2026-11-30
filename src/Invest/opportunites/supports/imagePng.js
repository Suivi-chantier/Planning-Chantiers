// src/Invest/opportunites/supports/imagePng.js — image de diffusion en PNG
// 1080 × 1350 (tâche 12). Côté navigateur uniquement (le rendu du HTML reste
// dans `imageDiffusion.mjs`, module pur).
//
// Méthode : le HTML de l'image est monté hors écran, les polices et les images
// sont attendues, puis html2canvas (chargé à la demande, comme html2pdf dans
// Rénovation) en fait un canevas à l'échelle 1, donc exactement 1080 × 1350.
// Les photos viennent d'URL signées du stockage, dont l'origine n'est pas celle
// de l'application : elles sont d'abord converties en données locales (data URL)
// pour que la capture ne soit pas bloquée. Si une photo ne peut pas être lue,
// l'image est produite sans elle et l'appelant en est informé (jamais en silence).

import { construireImage } from "./imageDiffusion.js";
import { IMAGE_LARGEUR, IMAGE_HAUTEUR } from "./commun.js";

const LIEN_POLICES = "pf-polices-image";
const POLICES = ['700 92px "Barlow Condensed"', '600 22px Inter', '400 22px Inter'];

/** Nom du fichier : `OPP-AAAA-NNNN-image.png` (référence nettoyée). */
export const nomFichierImage = (reference) => `${String(reference || "OPP").replace(/[^A-Za-z0-9_-]/g, "") || "OPP"}-image.png`;

function lireEnDataUrl(blob) {
  return new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(r.error); r.readAsDataURL(blob); });
}

/** URL distante → data URL, ou null si la lecture est refusée. */
async function enDataUrl(url) {
  if (!url || /^data:/i.test(url)) return url || null;
  try {
    const rep = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!rep.ok) return null;
    return await lireEnDataUrl(await rep.blob());
  } catch { return null; }
}

function chargerPolices() {
  if (!document.getElementById(LIEN_POLICES)) {
    const l = document.createElement("link");
    l.id = LIEN_POLICES; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap";
    document.head.appendChild(l);
  }
  const attente = Promise.all(POLICES.map((f) => document.fonts.load(f).catch(() => null))).then(() => document.fonts.ready);
  return Promise.race([attente, new Promise((ok) => setTimeout(ok, 8000))]);
}

const imageChargee = (img) => (img.complete && img.naturalWidth > 0 ? Promise.resolve(true)
  : new Promise((ok) => { img.onload = () => ok(true); img.onerror = () => ok(false); }));

/**
 * @param {object} pub    données publiques (photos[0].url = lien signé)
 * @param {object} o      { logoUrl, filigrane }
 * @returns {Promise<{ ok: boolean, blob?: Blob, largeur?: number, hauteur?: number, avertissements: string[], erreur?: string }>}
 */
export async function genererImagePng(pub, { logoUrl, filigrane = null } = {}) {
  const avertissements = [];
  let hote = null;
  try {
    const photo = pub?.photos?.[0]?.url;
    let donnees = pub;
    if (photo) {
      const local = await enDataUrl(photo);
      if (local) donnees = { ...pub, photos: [{ ...pub.photos[0], url: local }, ...pub.photos.slice(1)] };
      else { donnees = { ...pub, photos: [] }; avertissements.push("La photo principale n'a pas pu être lue : l'image est produite sans photo."); }
    }
    const { css, corps } = construireImage(donnees, { logoUrl, filigrane });
    await chargerPolices();
    hote = document.createElement("div");
    hote.setAttribute("aria-hidden", "true");
    hote.style.cssText = `position:fixed;left:0;top:0;width:${IMAGE_LARGEUR}px;height:${IMAGE_HAUTEUR}px;z-index:-1;pointer-events:none;overflow:hidden`;
    hote.innerHTML = `<style>${css}</style>${corps}`;
    document.body.appendChild(hote);
    const racine = hote.querySelector(".pf-image");
    const imgs = [...racine.querySelectorAll("img")];
    const etats = await Promise.all(imgs.map(imageChargee));
    if (etats.some((e) => !e)) avertissements.push("Une image (logo ou photo) n'a pas pu être chargée : vérifiez le résultat.");
    await document.fonts.ready;
    const html2canvas = (await import("html2canvas")).default; // chargé à la demande
    let canevas = await html2canvas(racine, {
      scale: 1, width: IMAGE_LARGEUR, height: IMAGE_HAUTEUR, windowWidth: IMAGE_LARGEUR, windowHeight: IMAGE_HAUTEUR,
      x: 0, y: 0, scrollX: 0, scrollY: 0, useCORS: true, allowTaint: false, backgroundColor: "#071426", logging: false,
    });
    if (canevas.width !== IMAGE_LARGEUR || canevas.height !== IMAGE_HAUTEUR) {
      const fixe = document.createElement("canvas");
      fixe.width = IMAGE_LARGEUR; fixe.height = IMAGE_HAUTEUR;
      fixe.getContext("2d").drawImage(canevas, 0, 0, IMAGE_LARGEUR, IMAGE_HAUTEUR);
      canevas = fixe;
    }
    const blob = await new Promise((ok) => canevas.toBlob(ok, "image/png"));
    if (!blob) return { ok: false, erreur: "Le navigateur n'a pas pu produire l'image.", avertissements };
    return { ok: true, blob, largeur: canevas.width, hauteur: canevas.height, avertissements };
  } catch (e) {
    return { ok: false, erreur: `L'image n'a pas pu être produite : ${e?.message || e}`, avertissements };
  } finally {
    if (hote?.parentNode) hote.parentNode.removeChild(hote);
  }
}

/** Télécharge un blob sous le nom donné. */
export function telechargerBlob(blob, nom) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Copie un texte ; repli : sélection du champ de texte fourni (copie manuelle). */
export async function copierTexte(texte, champ) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(texte); return { ok: true }; }
  } catch { /* repli ci-dessous */ }
  try {
    if (champ) {
      champ.focus(); champ.select();
      if (document.execCommand && document.execCommand("copy")) return { ok: true };
    }
  } catch { /* texte laissé sélectionné */ }
  return { ok: false, selectionne: !!champ };
}
