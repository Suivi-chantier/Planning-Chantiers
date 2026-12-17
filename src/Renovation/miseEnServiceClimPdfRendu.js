// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClimPdfRendu — rendu dans le navigateur du PDF de la fiche de
// mise en service clim signée (projet Profero Énergie, tâche 5).
//
// Même technique que la fiche sécurité : le HTML à la charte (module pur
// miseEnServiceClimPdf.mjs) est rendu par html2pdf (rendrePdfBlob de
// securitePdfRendu.js), puis téléchargé. Le PDF n'est pas stocké : il est
// refait à la demande à partir du contenu figé et des signatures de la ligne,
// qui ne peuvent plus changer (aucun bucket nécessaire).
// ─────────────────────────────────────────────────────────────────────────────
import { LOGO_RENO_H } from "../constants";
import { modelePdfMiseEnService, htmlMiseEnServicePdf, nomFichierPdfMiseEnService } from "./miseEnServiceClimPdf.js";
import { rendrePdfBlob } from "./securitePdfRendu.js";

/** Télécharge le PDF d'une fiche signée. → { erreur } */
export async function telechargerPdfMiseEnService(ligne) {
  try {
    const m = modelePdfMiseEnService({ ligne });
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
