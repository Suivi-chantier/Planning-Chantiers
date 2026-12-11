// supabase/functions/portail-inviter-client/invitation.mjs — logique PURE de l'invitation
// d'un client au portail (aucun réseau, aucune base, aucune horloge). Testée dans Node
// par scripts/verif-portail-invitation.mjs ; importée par index.ts. Seul import : le
// modèle unique des e-mails clients (module pur partagé, déployé avec la fonction).

import { construireEmailClient, ErreurModeleEmail } from "../_partage/emailClientModele.mjs";

export { ErreurModeleEmail };

const COURRIEL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const estUuid = (v) => UUID.test(String(v || ""));

/** Adresse du client utilisable pour une invitation, ou le motif du refus. */
export function adresseInvitable(brut) {
  const email = String(brut || "").trim().toLowerCase();
  if (!email) return { ok: false, motif: "Le client n'a pas d'adresse e-mail. Renseignez-la sur sa fiche." };
  if (!COURRIEL.test(email)) return { ok: false, motif: "L'adresse e-mail du client n'est pas valide." };
  if (email.endsWith("@profero.local")) return { ok: false, motif: "Cette adresse interne ne peut pas recevoir d'invitation." };
  return { ok: true, email };
}

/**
 * Que faire de ce compte de connexion ? Aucune adresse déjà utilisée n'est jamais « reprise ».
 *  - compte inexistant                                  -> creer
 *  - compte déjà lié à CE client                        -> renvoyer
 *  - compte lié à un AUTRE client                       -> refuser
 *  - compte existant, jamais connecté, sans lien        -> adopter (reste d'un essai interrompu)
 *  - tout autre compte existant (collaborateur, etc.)   -> refuser
 */
export function decisionCompte({ compte, lienExistant, clientId }) {
  if (!compte) return { action: "creer" };
  if (lienExistant) {
    return lienExistant.client_id === clientId
      ? { action: "renvoyer" }
      : { action: "refuser", motif: "Cette adresse est déjà utilisée par un autre client." };
  }
  if (!compte.last_sign_in_at) return { action: "adopter" };
  return { action: "refuser", motif: "Cette adresse correspond déjà à un compte existant. Utilisez une autre adresse." };
}

/** Lien envoyé au client : le portail valide lui-même le jeton (pas de redirection Supabase). */
export function lienPortail(site, tokenHash, type) {
  const base = String(site || "").replace(/\/+$/, "");
  const t = type === "recovery" ? "recovery" : "invite";
  return `${base}/espace-client?token_hash=${encodeURIComponent(tokenHash)}&type=${t}`;
}

/**
 * Courriel en français, au MODÈLE UNIQUE des e-mails clients (tâche 14b du portail :
 * ../_partage/emailClientModele.mjs). Même contenu qu'avant (salutation, présentation de
 * l'espace, consigne, bouton « Choisir mon mot de passe », mention d'ignorer).
 * `lien` n'apparaît que dans le corps du message. Un lien refusé par le modèle (autre
 * domaine que l'application, pas https) lève ErreurModeleEmail : aucun courriel ne part.
 */
export function construireCourriel({ prenom, nom, lien, renvoi }) {
  const appel = String(prenom || "").trim() || String(nom || "").trim();
  const bonjour = appel ? `Bonjour ${appel},` : "Bonjour,";
  const sujet = renvoi ? "Votre accès à l'espace client Profero Invest" : "Votre espace client Profero Invest";
  const intro = renvoi
    ? "Voici un nouveau lien pour accéder à votre espace client Profero Invest."
    : "Votre conseiller Profero Invest vous ouvre votre espace client : vous y suivrez l'avancement de votre accompagnement et retrouverez les documents qu'il partage avec vous.";
  const consigne = "Cliquez sur le bouton ci-dessous pour choisir votre mot de passe. Ce lien est à usage unique et valable peu de temps ; s'il a expiré, demandez simplement un nouvel envoi à votre conseiller.";
  const e = construireEmailClient({
    sujet,
    surtitre: "Votre espace client",
    titre: renvoi ? "Votre nouveau lien d'accès" : "Bienvenue dans votre espace client",
    apercu: renvoi ? "Un nouveau lien pour accéder à votre espace client." : "Choisissez votre mot de passe pour suivre votre projet.",
    salutation: bonjour,
    paragraphes: [intro, consigne],
    bouton: { libelle: "Choisir mon mot de passe", lien },
    signature: ["L'équipe Profero Invest"],
    raisonEnvoi: "Vous recevez cet e-mail parce que vous êtes accompagné par Profero Invest et que votre conseiller vous a ouvert un espace client.",
    mentions: ["Si vous n'êtes pas à l'origine de cette demande, ignorez ce message."],
  });
  return { sujet: e.sujet, texte: e.texte, html: e.html };
}
