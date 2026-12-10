// src/Invest/opportunites/supports/pdfSupport.js — vrai fichier PDF d'un support
// (tâche 13b), côté navigateur. Même HTML que l'impression ; html2pdf.js est
// chargé à la demande (comme dans Rénovation). Réglages : échelle 2, A4,
// polices et images attendues. L'impression du navigateur reste proposée : elle
// donne la meilleure netteté (texte vectoriel) ; ce fichier est une image fidèle
// du rendu, conservée telle quelle avec la diffusion.
// Fiche commerciale : le HTML reçu est déjà découpé en pages A4 (une `section.pg`
// par page, saut de page CSS) : html2pdf ne coupe donc jamais au milieu d'un bloc.
import { FICHE_LARGEUR } from "./commun.js";

const attendreImages = (images) => Promise.all(images.map((img) =>
  (img.complete && img.naturalWidth > 0 ? Promise.resolve(true)
    : new Promise((ok) => { img.onload = () => ok(true); img.onerror = () => ok(false); setTimeout(() => ok(false), 8000); }))));

// Carte Google de la ville (tâche 3c réseaux) : bloc `[data-carte]`. Si elle ne peut pas être lue
// ou chargée, ou si elle empêche la capture, elle est retirée et le PDF est produit sans elle.
const AVERT_CARTE = "Carte non incluse : l'image Google Maps n'a pas pu être lue, le PDF est produit sans elle.";
const retirerCartes = (racine) => { let n = 0; racine.querySelectorAll("[data-carte]").forEach((d) => { d.remove(); n += 1; }); return n; };

// Les photos viennent d'URL signées d'une autre origine : converties en données locales pour que la capture ne soit pas bloquée.
async function localiserImages(racine, avertissements) {
  let echec = false, echecCarte = false;
  await Promise.all([...racine.querySelectorAll("img")].map(async (img) => {
    const src = img.getAttribute("src") || "";
    if (!/^https?:/i.test(src)) return;
    const carte = img.closest("[data-carte]");
    try {
      const rep = await fetch(src, { mode: "cors", credentials: "omit" });
      if (!rep.ok) throw new Error("lecture refusée");
      const blob = await rep.blob();
      if (carte && !/^image\//i.test(blob.type || "")) throw new Error("pas une image");
      img.setAttribute("src", await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(r.error); r.readAsDataURL(blob); }));
    } catch {
      if (carte) { echecCarte = true; carte.remove(); } else { echec = true; img.removeAttribute("src"); }
    }
  }));
  if (echec) avertissements.push("Une image n'a pas pu être lue : le PDF est produit sans elle.");
  if (echecCarte) avertissements.push(AVERT_CARTE);
}

/** Document HTML complet → { blob, avertissements } ; lève une erreur si le PDF ne peut pas être produit. */
export async function genererPdfBlob(html, { nom = "support.pdf" } = {}) {
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  const css = [...doc.querySelectorAll("style")].map((s) => s.textContent).join("\n");
  const hote = document.createElement("div");
  hote.setAttribute("aria-hidden", "true");
  hote.style.cssText = `position:absolute;left:-99999px;top:0;width:${FICHE_LARGEUR}px;background:#fff`;
  // Pas d'ombre ni de marge entre les pages : une page du document = une page A4 du fichier.
  // Pages mesurées de la fiche commerciale (tâche 3f réseaux, plan de `paginationFiche`) : 1122 px, juste
  // sous la hauteur A4 (1122,5 px à 794 px de large), sans saut de page CSS : html2pdf découpe l'image
  // tous les 297 mm, donc entre deux pages (avec le saut CSS, il ajouterait une page blanche entre chaque
  // page ; à 1122,5 px, l'arrondi de la capture ajoutait une page blanche à la fin).
  const surcharge = ".pf-memo .pg{margin:0 !important;box-shadow:none !important;height:1123px !important;min-height:1123px !important}.pg.fixe{margin:0 !important;box-shadow:none !important;height:1122px !important;min-height:1122px !important;break-before:auto !important;page-break-before:auto !important}.pf-fiche-a,.pf-fiche-c{margin:0 !important;box-shadow:none !important}@media print{.barre-impression{display:none}}";
  hote.innerHTML = `<style>${css}${surcharge}</style>${doc.body.innerHTML}`;
  document.body.appendChild(hote);
  const avertissements = [];
  try {
    const avaitCarte = !!hote.querySelector("[data-carte]");
    await localiserImages(hote, avertissements);
    // Carte convertie mais qui ne s'affiche pas : retirée (pas de cadre vide dans le PDF).
    const cartes = [...hote.querySelectorAll("[data-carte] img[src]")];
    const etatsCartes = await attendreImages(cartes);
    if (etatsCartes.some((e) => !e)) { retirerCartes(hote); if (!avertissements.includes(AVERT_CARTE)) avertissements.push(AVERT_CARTE); }
    // (une carte peut aussi s'être retirée d'elle-même : `onerror` du bloc)
    if (avaitCarte && !hote.querySelector("[data-carte]") && !avertissements.includes(AVERT_CARTE)) avertissements.push(AVERT_CARTE);
    const etats = await attendreImages([...hote.querySelectorAll("img[src]")]);
    if (etats.some((e) => !e)) avertissements.push("Une image n'a pas pu être chargée dans le PDF.");
    if (document.fonts?.ready) await document.fonts.ready;
    const html2pdf = (await import("html2pdf.js")).default; // chargé à la demande
    const produire = () => html2pdf().set({
      margin: 0,
      filename: nom,
      image: { type: "jpeg", quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", windowWidth: FICHE_LARGEUR },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      pagebreak: { mode: ["css"] },
      // Liens cliquables dans le PDF (tâche 3h réseaux : téléphone, e-mail, WhatsApp et prise de
      // rendez-vous de la carte du conseiller) : html2pdf pose un lien sur chaque balise <a>.
      enableLinks: true,
    }).from(hote).outputPdf("blob");
    try {
      return { blob: await produire(), avertissements };
    } catch (e) {
      // La capture a échoué alors qu'une carte est présente : on la retire et on réessaie une fois.
      if (!retirerCartes(hote)) throw e;
      if (!avertissements.includes(AVERT_CARTE)) avertissements.push(AVERT_CARTE);
      return { blob: await produire(), avertissements };
    }
  } finally {
    if (hote.parentNode) hote.parentNode.removeChild(hote);
  }
}
