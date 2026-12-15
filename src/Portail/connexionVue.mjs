// src/Portail/connexionVue.mjs — page de connexion de l'espace client Profero Invest
// (/espace-client). Lancement du portail, tâche 4e (U3, C3).
//
// U3 : un client qui n'arrive pas à se connecter trouve un moyen de joindre Profero
//      directement sur la page de connexion. Aucun envoi d'e-mail : pas de bouton
//      « mot de passe oublié » qui déclenche un message ; c'est le client qui écrit.
//      La page ne connaît pas encore le client : aucune donnée de dossier, aucun
//      conseiller nommé, seulement l'adresse générique.
// C3 : bouton « Afficher / Masquer » sur les champs mot de passe (lisible par un
//      lecteur d'écran, cible tactile d'au moins 44 px).
//
// Module PUR : aucun accès réseau, aucune horloge, aucun effet de bord.
// Façade front : connexionVue.js.

/**
 * Adresse générique de Profero Invest affichée sur la page de connexion.
 * C'est la boîte qui reçoit déjà les demandes des prospects Invest
 * (ADRESSE_COPIE_DEMANDES, src/Invest/opportunites/emailsDemande.mjs) : on ne
 * l'importe pas pour ne pas charger de module du bureau dans l'espace client ;
 * scripts/verif-portail-connexion.mjs vérifie que les deux restent identiques.
 * Aucun numéro de téléphone générique Profero Invest n'existe dans l'application :
 * aucun n'est inventé ici.
 */
export const EMAIL_CONTACT_PROFERO_INVEST = "contact@groupe-profero.com";

/** Objet proposé dans le message (le client peut le changer ; rien ne part tout seul). */
export const OBJET_AIDE_CONNEXION = "Espace client : difficulté pour me connecter";

/** Lien « mailto: » qui ouvre la messagerie du client avec l'adresse et l'objet pré-remplis. */
export function lienEmailAide(email = EMAIL_CONTACT_PROFERO_INVEST, objet = OBJET_AIDE_CONNEXION) {
  return `mailto:${email}?subject=${encodeURIComponent(objet)}`;
}

/** Textes du bloc d'aide de la page de connexion (vouvoiement, aucun jargon). */
export const AIDE_CONNEXION = Object.freeze({
  titre: "Un souci pour vous connecter ?",
  texte: "Mot de passe oublié ou lien expiré : contactez votre conseiller Profero, il vous enverra un nouveau lien. Vous pouvez aussi écrire à Profero Invest :",
  email: EMAIL_CONTACT_PROFERO_INVEST,
  lien: lienEmailAide(),
});

/**
 * Libellés du bouton qui montre ou cache le mot de passe.
 * `texte` est écrit sur le bouton ; `aria` est lu par un lecteur d'écran (il précise quel champ).
 * @param {boolean} visible  le mot de passe est-il affiché en clair ?
 * @param {string} [champ]   nom du champ, en minuscules (« le mot de passe », « la confirmation »)
 */
export function libelleVoirMotDePasse(visible, champ = "le mot de passe") {
  return visible
    ? { texte: "Masquer", aria: `Masquer ${champ}` }
    : { texte: "Afficher", aria: `Afficher ${champ}` };
}

/** Type du champ selon l'état : jamais autre chose que « password » ou « text ». */
export const typeChampMotDePasse = (visible) => (visible ? "text" : "password");

/** Taille minimale d'une cible tactile (px), comme le reste de l'espace client. */
export const CIBLE_TACTILE_MIN = 44;
