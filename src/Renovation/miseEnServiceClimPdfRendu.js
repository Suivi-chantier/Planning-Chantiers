// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClimPdfRendu — rendu dans le navigateur du PDF de la fiche de
// mise en service clim signée (projet Profero Énergie, tâche 5).
//
// Même technique que la fiche sécurité : le HTML à la charte (module pur
// miseEnServiceClimPdf.mjs) est rendu par html2pdf (rendrePdfBlob de
// securitePdfRendu.js), puis téléchargé. Le PDF n'est pas stocké : il est
// refait à la demande à partir du contenu figé et des signatures de la ligne,
// qui ne peuvent plus changer. Pôle Énergie, tâche 2.1 : les vignettes des 4
// photos sont lues dans le bucket securite-preuves au moment du rendu
// (miseEnServiceClimPhotos.js) ; une photo illisible reste nommée dans le PDF
// (« vignette indisponible »).
// ─────────────────────────────────────────────────────────────────────────────
import { LOGO_RENO_H } from "../constants";
import { modelePdfMiseEnService, htmlMiseEnServicePdf, nomFichierPdfMiseEnService } from "./miseEnServiceClimPdf.js";
import { rendrePdfBlob } from "./securitePdfRendu.js";
import { vignettesPhotosMiseEnService } from "./miseEnServiceClimPhotos.js";

/** Télécharge le PDF d'une fiche signée. → { erreur } */
export async function telechargerPdfMiseEnService(ligne) {
  try {
    const verif = modelePdfMiseEnService({ ligne });
    if (!verif.ok) return { erreur: verif.erreur };
    const vignettes = await vignettesPhotosMiseEnService(ligne?.contenu_signe?.photos);
    const m = modelePdfMiseEnService({ ligne, vignettes });
    if (!m.ok) return { erreur: m.erreur };
    const blob = await rendrePdfBlob(htmlMiseEnServicePdf(m.modele, { logoUrl: `${window.location.origin}${LOGO_RENO_H}` }));
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomFichierPdfMiseEnService({ chantierNom: ligne?.contenu_signe?.chantier?.nom, dateIntervention: ligne?.contenu_signe?.date_intervention });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { erreur: null };
  } catch (e) {
    return { erreur: e?.message || String(e) };
  }
}
