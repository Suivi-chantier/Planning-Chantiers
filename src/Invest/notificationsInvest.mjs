// src/Invest/notificationsInvest.mjs — notifications sur téléphone dans la
// partie Invest (projet crm-rigueur-commerciaux, tâche 5b).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// L'état de l'appareil vient du module partagé src/notificationsPush.mjs
// (etatNotifications), calculé par le même mécanisme que « Mon profil » côté
// Rénovation (useNotificationsAppareil, fonction Edge push-abonnement). Ce
// module décide seulement QUOI MONTRER dans Invest :
//  - le texte d'explication du panneau « Notifications sur ce téléphone » ;
//  - la bannière de « Ma journée » qui invite un commercial à activer les
//    notifications pour recevoir son rappel du matin (invest-rappel-matin).
// Testé par scripts/verif-invest-notifications.mjs. Façade front :
// notificationsInvest.js.
//
// Invariant « une impossibilité doit rester visible » : chaque cas où le
// rappel ne pourra PAS arriver (iPhone sans installation, navigateur
// incompatible, autorisation refusée, serveur injoignable ou non configuré)
// a son propre message ; seuls « activées » et « vérification en cours »
// n'affichent rien, et « vérification » ne ressemble jamais à « activées ».

import { roleConcerne, phraseRole } from "../notificationsPush.mjs";

/** Seul ce rôle reçoit le rappel du matin (invest-rappel-matin). */
export const ROLE_RAPPEL_MATIN = "commercial";

/** Mémoire « ne plus afficher la bannière sur cet appareil » (localStorage). */
export const CLE_BANNIERE_MASQUEE = "invest_banniere_notifications_masquee";

export function recoitRappelMatin(role) {
  return String(role || "").trim().toLowerCase() === ROLE_RAPPEL_MATIN;
}

/** Paragraphe d'explication du panneau, selon le rôle. */
export function introNotificationsInvest(role) {
  if (recoitRappelMatin(role)) {
    return "Chaque jour ouvré vers 7h30, tu reçois ton rappel du matin : le nombre d'actions prévues aujourd'hui et de prospects en retard (les mêmes chiffres que « Ma journée »). Rien n'est envoyé s'il n'y a ni action ni retard. Les notifications s'activent appareil par appareil : active-les sur chaque téléphone où tu veux le recevoir.";
  }
  return phraseRole(role);
}

/** Le bouton permanent « Notifications sur ce téléphone » est-il proposé ? (jamais l'ouvrier) */
export function boutonNotificationsVisible(role) {
  return roleConcerne(role);
}

const SANS_BANNIERE = new Set(["activees", "verification", "non_concerne"]);

/**
 * Bannière de « Ma journée ».
 * @param {{ role: string, etat: {code:string, ton:string, detail:string, actions:{activer:boolean}}|null, masquee?: boolean, autrePersonne?: boolean }} p
 * @returns {null | { code: string, ton: string, titre: string, detail: string, activer: boolean, masquable: true }}
 */
export function banniereNotifications({ role, etat, masquee = false, autrePersonne = false } = {}) {
  if (!recoitRappelMatin(role) || autrePersonne || masquee) return null;
  if (!etat || SANS_BANNIERE.has(etat.code)) return null;
  const b = (ton, titre, detail, activer = false) => ({ code: etat.code, ton, titre, detail, activer, masquable: true });
  switch (etat.code) {
    case "non_activees":
      return b("neutre", "Active les notifications pour recevoir ton rappel du matin",
        "Chaque jour ouvré vers 7h30, ton téléphone t'indiquera tes actions du jour et tes prospects en retard. Ton appareil va te demander l'autorisation.", true);
    case "a_reenregistrer":
      return b("attention", "Cet appareil ne reçoit plus ton rappel du matin",
        "Il n'est plus enregistré auprès du serveur (abonnement expiré ou remplacé). Touche « Activer les notifications » pour le réenregistrer.", true);
    case "ios_installer":
      return b("attention", "Sur iPhone, installe d'abord l'application pour recevoir ton rappel du matin",
        "Dans Safari : bouton Partager › « Sur l'écran d'accueil » (iOS 16.4 minimum). Ouvre ensuite Profero depuis l'icône de l'écran d'accueil et reviens ici pour activer les notifications.");
    case "non_pris_en_charge":
      return b("erreur", "Ce navigateur ne peut pas recevoir ton rappel du matin", etat.detail);
    case "refusees":
      return b("erreur", "Notifications refusées sur cet appareil : ton rappel du matin ne peut pas arriver", etat.detail);
    case "serveur_non_configure":
      return b("attention", "Rappel du matin sur téléphone : pas encore configuré sur le serveur", etat.detail);
    case "serveur_injoignable":
      return b("attention", "Rappel du matin sur téléphone : état inconnu", etat.detail);
    case "sans_service_worker":
      return b("neutre", "Rappel du matin sur téléphone : indisponible ici", etat.detail);
    case "apercu_vercel":
      return b("neutre", "Rappel du matin sur téléphone : indisponible sur cet aperçu", etat.detail);
    default:
      // Code inconnu : on ne le fait pas passer pour « activées ».
      return b("attention", "Rappel du matin sur téléphone : état inconnu", etat.detail || "Impossible de savoir si cet appareil recevra le rappel du matin.");
  }
}
