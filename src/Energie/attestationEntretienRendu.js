// ─────────────────────────────────────────────────────────────────────────────
// attestationEntretienRendu — rendu dans le navigateur du PDF de l'attestation
// d'entretien (projet Pôle Énergie, tâche 4.2).
//
// Même technique que la fiche de mise en service : HTML à la charte Profero
// (module pur attestationEntretien.mjs) rendu par html2pdf (rendrePdfBlob de
// securitePdfRendu.js). Le PDF n'est pas stocké : il est refait à la demande à
// partir de l'intervention validée, qui ne peut plus changer.
// ─────────────────────────────────────────────────────────────────────────────
import { LOGO_RENO_H } from "../constants";
import { htmlAttestation, modeleAttestation, nomFichierAttestation } from "./attestationEntretien.js";
import { rendrePdfBlob } from "../Renovation/securitePdfRendu.js";

const logo = () => `${window.location.origin}${LOGO_RENO_H}`;

/** Modèle → Blob PDF. */
export function pdfAttestationBlob(modele) {
  return rendrePdfBlob(htmlAttestation(modele, { logoUrl: logo() }));
}

/** Modèle → PDF en base64 (pièce jointe de l'e-mail). */
export async function pdfAttestationBase64(modele) {
  const blob = await pdfAttestationBlob(modele);
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
    fr.onerror = () => reject(fr.error || new Error("lecture du PDF impossible"));
    fr.readAsDataURL(blob);
  });
}

/** Télécharge le PDF de l'attestation. → { erreur } */
export async function telechargerAttestation({ intervention, equipement, client, documentsCoffre }) {
  try {
    const m = modeleAttestation({ intervention, equipement, client, documentsCoffre });
    if (!m.ok) return { erreur: m.erreur };
    const blob = await pdfAttestationBlob(m.modele);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomFichierAttestation({ clientNom: m.modele.clientNom, dateIntervention: intervention?.date_intervention });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { erreur: null };
  } catch (e) {
    return { erreur: e?.message || String(e) };
  }
}
