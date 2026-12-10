// src/Invest/opportunites/supports/carrouselPdf.js — PDF « document LinkedIn »
// du carrousel (réseaux sociaux, tâche 4), côté navigateur.
//
// Une page par visuel, au format du visuel (portrait 1080 × 1350 ou carré
// 1080 × 1080, exprimés en points : 1 px = 0,75 pt), chaque page étant le PNG
// déjà produit pour ce visuel (`genererImagePng`, même rendu que les images
// téléchargées : aucune différence possible entre le PDF et les images).
// Même bibliothèque que les autres PDF des supports (html2pdf.js, chargé à la
// demande) : son moteur jsPDF assemble les pages.

const PT_PAR_PX = 0.75;

const enDataUrl = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(r.error); r.readAsDataURL(blob); });

/**
 * @param {Blob[]} images  PNG des visuels, dans l'ordre du carrousel
 * @param {object} o       { largeur, hauteur, nom }
 * @returns {Promise<{ ok: boolean, blob?: Blob, pages?: number, erreur?: string }>}
 */
export async function genererPdfCarrousel(images, { largeur, hauteur, nom = "carrousel.pdf" } = {}) {
  if (!Array.isArray(images) || images.length === 0) return { ok: false, erreur: "Aucun visuel à assembler." };
  const L = largeur * PT_PAR_PX, H = hauteur * PT_PAR_PX;
  const hote = document.createElement("div");
  hote.setAttribute("aria-hidden", "true");
  hote.style.cssText = "position:absolute;left:-99999px;top:0;width:8px;height:8px;background:#fff";
  document.body.appendChild(hote);
  try {
    const html2pdf = (await import("html2pdf.js")).default; // chargé à la demande
    const pdf = await html2pdf().set({ margin: 0, filename: nom, html2canvas: { scale: 1, logging: false }, jsPDF: { unit: "pt", format: [L, H], orientation: "portrait" } })
      .from(hote).toPdf().get("pdf");
    const pagesVides = pdf.getNumberOfPages();
    for (const image of images) {
      pdf.addPage([L, H], "portrait");
      pdf.addImage(await enDataUrl(image), "PNG", 0, 0, L, H, undefined, "FAST"); // compressé : sinon ~4 Mo par page (limite du fichier figé : 15 Mo)
    }
    for (let i = 0; i < pagesVides; i += 1) pdf.deletePage(1);
    return { ok: true, blob: pdf.output("blob"), pages: pdf.getNumberOfPages() };
  } catch (e) {
    return { ok: false, erreur: `Le PDF du carrousel n'a pas pu être produit : ${e?.message || e}` };
  } finally {
    if (hote.parentNode) hote.parentNode.removeChild(hote);
  }
}
