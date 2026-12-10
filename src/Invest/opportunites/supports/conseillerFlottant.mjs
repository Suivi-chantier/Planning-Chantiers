// src/Invest/opportunites/supports/conseillerFlottant.mjs — carte du conseiller
// flottante sur la page publique d'une opportunité (`/o/:jeton`, tâche 3m
// réseaux, validée par Matthieu le 10/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `conseillerFlottant.js`. Le composant d'affichage est
// `src/PagePublique/ConseillerFlottant.jsx` : il ne décide de rien, il applique
// ce qui est calculé ici.
//
// 1. DONNÉES. Uniquement le bloc `coordonnees` déjà renvoyé par la route serveur
//    (liste blanche `reponsePublique`) : { nom, telephone, email, whatsapp,
//    lien_rdv, photo, source }. Aucun autre champ n'est lu, aucun n'est ajouté.
//    Jamais d'adresse du bien (elle n'est pas dans la réponse, et ce module ne
//    lit que les coordonnées de contact).
// 2. CARTE PUBLIÉE (source « conseiller ») : photo (ou initiales), nom,
//    « Votre conseiller Profero Invest », et les boutons Appeler / WhatsApp /
//    Rendez-vous — chacun SEULEMENT si sa valeur est valable (mêmes règles que le
//    bloc « Votre conseiller » de la page : `lienTelephone`, `lienWhatsappPublic`,
//    `lienRdvValide`, `photoValide`). Téléphone affiché avec `telephoneLisible`.
// 3. CARTE NON PUBLIÉE (bloc « Carte du conseiller » décoché, ou coordonnées en
//    repli, source ≠ « conseiller ») : logo Profero et coordonnées générales
//    (nom, téléphone, e-mail) — jamais de photo, de WhatsApp ni de rendez-vous,
//    même si la réponse en contenait par erreur.
// 4. AFFICHAGE : barre fixe en bas sur téléphone (largeur < 700 px, même seuil que
//    la mise en page de la page), bulle en bas à droite sur ordinateur. Visible
//    seulement après le premier écran ; cachée quand le formulaire « Je suis
//    intéressé » est ouvert, ou quand l'encart du formulaire ou le bloc « Votre
//    conseiller » est à l'écran (rien ne masque le formulaire ni son bouton).

import {
  lienTelephone, lienWhatsappPublic, lienRdvValide, photoValide, initiales,
  telephoneLisible, emailValide, ROLE_PUBLIC,
} from "./carteConseiller.mjs";

/** Largeur (px) à partir de laquelle la page est en mise en page « ordinateur ». */
export const LARGEUR_ORDINATEUR = 700;
/** Part de la hauteur d'écran à faire défiler avant d'afficher la carte (premier écran passé). */
export const SEUIL_PREMIER_ECRAN = 0.8;
export const NOM_GENERAL = "Profero Invest";
export const ROLE_GENERAL = "Une question ? Contactez-nous";
/** Libellés courts de la barre téléphone (place comptée). */
export const ROLE_COURT_CONSEILLER = "Votre conseiller";
export const ROLE_COURT_GENERAL = "Contactez-nous";
/** Seules clés lues dans la réponse publique. */
export const CHAMPS_LUS = Object.freeze(["nom", "telephone", "email", "whatsapp", "lien_rdv", "photo", "source"]);

const texte = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/**
 * Contenu de la carte flottante, décidé depuis les coordonnées publiques.
 * @param {object} coordonnees  `rep.coordonnees` (réponse de la route serveur)
 * @returns {{
 *   mode: "conseiller"|"general"|"aucun",
 *   nom: string, role: string, roleCourt: string, photo: string, initiales: string, logo: boolean,
 *   telephone: { lien: string|null, lisible: string } | null,
 *   email: { lien: string, texte: string } | null,
 *   boutons: Array<{ cle: "appeler"|"whatsapp"|"rdv"|"email", libelle: string, href: string, externe: boolean }>
 * }}
 */
export function contactFlottant(coordonnees) {
  const brut = coordonnees && typeof coordonnees === "object" ? coordonnees : {};
  // Liste blanche : rien d'autre que ces sept champs n'est lu.
  const c = Object.fromEntries(CHAMPS_LUS.map((k) => [k, brut[k]]));
  const conseiller = c.source === "conseiller";
  const lisible = telephoneLisible(c.telephone);
  const tel = lisible ? { lien: lienTelephone(c.telephone), lisible } : null;
  const mail = emailValide(c.email);
  const email = mail ? { lien: `mailto:${mail}`, texte: mail } : null;
  const wa = conseiller ? lienWhatsappPublic(c.whatsapp) : "";
  const rdv = conseiller ? lienRdvValide(c.lien_rdv) : "";

  const boutons = [];
  if (tel?.lien) boutons.push({ cle: "appeler", libelle: "Appeler", href: tel.lien, externe: false });
  if (wa) boutons.push({ cle: "whatsapp", libelle: "WhatsApp", href: wa, externe: true });
  if (rdv) boutons.push({ cle: "rdv", libelle: "Rendez-vous", href: rdv, externe: true });
  // Coordonnées générales : l'e-mail remplace WhatsApp et le rendez-vous (qui n'existent pas).
  if (!conseiller && email) boutons.push({ cle: "email", libelle: "E-mail", href: email.lien, externe: false });

  const nom = texte(c.nom);
  const rien = !tel && !email && !boutons.length;
  if (conseiller) {
    return {
      mode: rien ? "aucun" : "conseiller",
      nom: nom || NOM_GENERAL, role: ROLE_PUBLIC, roleCourt: ROLE_COURT_CONSEILLER,
      photo: photoValide(c.photo), initiales: initiales(nom), logo: false,
      telephone: tel, email, boutons,
    };
  }
  return {
    mode: rien ? "aucun" : "general",
    nom: nom || NOM_GENERAL, role: ROLE_GENERAL, roleCourt: ROLE_COURT_GENERAL,
    photo: "", initiales: "", logo: true,
    telephone: tel, email, boutons,
  };
}

/** « barre » (téléphone) ou « bulle » (ordinateur), selon la largeur de la fenêtre. */
export function modeAffichage(largeur) {
  return Number(largeur) >= LARGEUR_ORDINATEUR ? "bulle" : "barre";
}

/**
 * La carte flottante doit-elle être affichée ?
 * @param {object} e
 * @param {number} e.defilement            défilement vertical (px)
 * @param {number} e.hauteurEcran          hauteur de la fenêtre (px)
 * @param {boolean} e.formulaireOuvert     le formulaire « Je suis intéressé » est ouvert
 * @param {boolean} e.encartInteretVisible l'encart « Cette opportunité vous intéresse ? » est à l'écran
 * @param {boolean} e.carteContactVisible  le bloc « Votre conseiller » de la page est à l'écran
 * @param {string}  e.mode                 mode de `contactFlottant`
 */
export function flottantVisible({ defilement = 0, hauteurEcran = 0, formulaireOuvert = false, encartInteretVisible = false, carteContactVisible = false, mode = "aucun" } = {}) {
  if (mode !== "conseiller" && mode !== "general") return false;
  if (formulaireOuvert || encartInteretVisible || carteContactVisible) return false;
  const h = Number(hauteurEcran) || 0;
  return h > 0 && Number(defilement) >= h * SEUIL_PREMIER_ECRAN;
}

/** Libellé accessible de la bulle (ordinateur). */
export function libelleBulle(contact, ouverte) {
  const qui = contact?.mode === "conseiller" ? `votre conseiller, ${contact.nom}` : "Profero Invest";
  return `${ouverte ? "Fermer" : "Contacter"} ${qui}`;
}
