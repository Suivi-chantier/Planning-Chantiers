// src/Invest/crm/emailPieces.mjs — e-mail « pièces à nous transmettre » envoyé au
// client depuis la fiche client → Documents (projet « Portail client Invest »,
// tâche 14b : passage au modèle unique des e-mails clients).
//
// Module PUR (aucun accès Supabase, aucune horloge, aucun effet de bord) ; façade
// front `emailPieces.js`. Même contenu qu'avant la tâche 14b (liste des pièces,
// réponse possible par e-mail, signature du collaborateur) ; seule la mise en
// forme passe par le modèle unique. Pas de bouton : le lien de l'espace client
// n'est pas connu au moment de l'envoi (le client peut ne pas avoir d'accès).
// Une liste vide ou un contenu refusé lève ErreurModeleEmail : rien ne part.

import { construireEmailClient } from "../../../supabase/functions/_partage/emailClientModele.mjs";

/**
 * @param {object} p
 * @param {string} [p.prenom]     prénom du client
 * @param {string[]} p.pieces     libellés des pièces demandées
 * @param {string} [p.signataire] nom du collaborateur qui envoie (défaut : « L'équipe Profero Invest »)
 * @returns {{ sujet, html, texte, version }}
 */
export function construireEmailPieces({ prenom = "", pieces = [], signataire = "" } = {}) {
  const appel = String(prenom ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  const liste = (Array.isArray(pieces) ? pieces : []).map((l) => String(l ?? "").trim()).filter(Boolean);
  const n = liste.length;
  const signature = String(signataire ?? "").trim() || "L'équipe Profero Invest";
  return construireEmailClient({
    sujet: "Profero Invest — pièces à nous transmettre",
    surtitre: "Votre dossier",
    titre: "Quelques pièces pour avancer",
    apercu: n ? `${n} pièce${n > 1 ? "s" : ""} à nous transmettre pour faire avancer votre dossier.` : "",
    salutation: appel ? `Bonjour ${appel},` : "Bonjour,",
    paragraphes: [
      "Pour faire avancer votre dossier, pourriez-vous nous transmettre les pièces suivantes :",
      { liste },
      "Vous pouvez simplement répondre à ce message avec les documents en pièce jointe.",
    ],
    signature: ["Merci d'avance,", signature, "Profero Invest"],
    raisonEnvoi: "Vous recevez cet e-mail parce que votre conseiller Profero Invest prépare votre dossier et a besoin de ces pièces.",
  });
}
