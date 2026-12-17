// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClimEtiquetteRendu — rendu dans le navigateur de l'étiquette
// fluide d'une fiche de mise en service clim signée (Pôle Énergie, tâche 2.2).
//
// Le HTML à la charte (module pur miseEnServiceClimEtiquette.mjs) contient une
// div .etiquette de 397 × 280 px par étiquette. Chacune est capturée
// (html2canvas) puis posée sur sa propre page de 105 × 74 mm (jsPDF) : une
// étiquette par page, prête pour une imprimante d'étiquettes ou une planche
// A4 de 8. Le PDF n'est pas stocké : il est refait à la demande à partir du
// contenu figé de la fiche, qui ne peut plus changer.
// ─────────────────────────────────────────────────────────────────────────────
import { LOGO_RENO_H } from "../constants";
import { modeleEtiquettesFluide, htmlEtiquettesFluide, nomFichierEtiquettes, FORMAT_ETIQUETTE } from "./miseEnServiceClimEtiquette.js";

/** Télécharge le PDF des étiquettes fluide d'une fiche signée. → { erreur, nombre } */
export async function telechargerEtiquettesFluide(ligne) {
  const conteneur = document.createElement("div");
  try {
    const m = modeleEtiquettesFluide({ ligne });
    if (!m.ok) return { erreur: m.erreur, nombre: 0 };
    Object.assign(conteneur.style, { position: "absolute", left: "-99999px", top: "0", width: `${FORMAT_ETIQUETTE.largeurPx}px`, background: "#fff" });
    conteneur.innerHTML = htmlEtiquettesFluide(m.modele, { logoUrl: `${window.location.origin}${LOGO_RENO_H}` });
    document.body.appendChild(conteneur);
    try {
      await Promise.all(["400 11px Barlow", "600 11px Barlow", "700 11px Barlow", "800 20px 'Barlow Condensed'"].map((f) => document.fonts.load(f)));
    } catch { /* repli Arial */ }
    await Promise.all([...conteneur.querySelectorAll("img")].map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())));

    const [{ jsPDF }, html2canvas] = await Promise.all([import("jspdf"), import("html2canvas").then((x) => x.default)]);
    const { largeurMm: W, hauteurMm: H } = FORMAT_ETIQUETTE;
    const pdf = new jsPDF({ unit: "mm", format: [W, H], orientation: "landscape" });
    const etiquettes = [...conteneur.querySelectorAll(".etiquette")];
    for (let i = 0; i < etiquettes.length; i += 1) {
      const canvas = await html2canvas(etiquettes[i], { scale: 4, useCORS: true, backgroundColor: "#ffffff", logging: false });
      if (i > 0) pdf.addPage([W, H], "landscape");
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, W, H, undefined, "FAST");
    }
    const blob = pdf.output("blob");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomFichierEtiquettes({ chantierNom: ligne?.contenu_signe?.chantier?.nom, dateIntervention: ligne?.contenu_signe?.date_intervention });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { erreur: null, nombre: etiquettes.length };
  } catch (e) {
    return { erreur: e?.message || String(e), nombre: 0 };
  } finally {
    if (conteneur.parentNode) conteneur.parentNode.removeChild(conteneur);
  }
}
