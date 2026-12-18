// src/Portail/conseillerVue.mjs — logique PURE de la carte « Votre conseiller » de l'espace client.
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord. La ligne arrive de la vue
// portail_conseiller (colonnes publiques seulement : nom_complet, photo, telephone, whatsapp,
// lien_rdv), lue par PortailClient.jsx pour le client, ou par portail_apercu_client pour
// l'aperçu du bureau ; elle est passée par etatSection() (portailVue.mjs).
//
// Règles (projet portail-client-invest, tâches 6 et 6b) :
//   - conseiller sans photo (ou photo illisible) : ses initiales dans un rond, jamais une image cassée ;
//   - sans téléphone, sans WhatsApp, sans lien de réservation : le bouton correspondant n'existe pas,
//     et un message clair dit ce qui manque — jamais un bouton mort ;
//   - aucun conseiller attribué : texte neutre ;
//   - erreur de lecture : affichée comme une erreur, jamais comme « aucun conseiller » ;
//   - rendez-vous : page de réservation GOOGLE AGENDA uniquement (jamais le calendrier iPhone),
//     rendez-vous téléphonique par défaut.

/** Colonnes lues dans la vue portail_conseiller : les seules que le client peut recevoir. */
export const COLONNES_CONSEILLER = Object.freeze(["nom_complet", "photo", "telephone", "whatsapp", "lien_rdv"]);

/** Page de réservation Google Agenda (même règle que la contrainte de la table). */
export const RE_LIEN_GOOGLE = /^https:\/\/(calendar\.app\.google|calendar\.google\.com)\/[^\s<>"']+$/;
const RE_PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export const TEXTES_CONSEILLER = Object.freeze({
  titre: "Votre conseiller",
  chargement: "Chargement de votre conseiller…",
  erreur: "Impossible d'afficher votre conseiller pour le moment. Réessayez dans quelques instants.",
  aucun: "Votre conseiller Profero vous sera présenté très bientôt.",
  role: "Votre conseiller Profero Invest",
  sansContact: "Ses coordonnées seront bientôt disponibles ici.",
  sansRdv: "La prise de rendez-vous en ligne sera bientôt disponible.",
  rdv: "Choisissez vous-même votre créneau : rendez-vous par téléphone.",
  appeler: "Appeler",
  whatsapp: "WhatsApp",
  prendreRdv: "Prendre rendez-vous",
  ecrire: "Écrire",
});

const texte = (v) => (typeof v === "string" ? v.trim() : "");

/** Initiales (2 lettres au plus) d'un nom « Prénom Nom » ; « P » (Profero) si le nom est vide. */
export function initiales(nom) {
  const mots = texte(nom).split(/[\s-]+/).filter((m) => /\p{L}/u.test(m));
  if (!mots.length) return "P";
  const lettre = (m) => (m.match(/\p{L}/u) || [""])[0].toUpperCase();
  return mots.length === 1 ? lettre(mots[0]) : lettre(mots[0]) + lettre(mots[mots.length - 1]);
}

/** Lien « tel: » au format international (+33 pour un numéro français à 10 chiffres) ; null si illisible. */
export function lienTelephone(tel) {
  const brut = texte(tel);
  if (!brut) return null;
  const chiffres = brut.replace(/[\s.()-]/g, "");
  if (/^0[1-9]\d{8}$/.test(chiffres)) return `tel:+33${chiffres.slice(1)}`;
  if (/^\+[1-9]\d{7,14}$/.test(chiffres)) return `tel:${chiffres}`;
  return null;
}

/**
 * Numéro affiché, lisible : « 0687634856 » → « 06 87 63 48 56 », « +33687634856 » → « +33 6 87 63 48 56 ».
 * Seuls ces deux formats français sont regroupés ; tout autre format (étranger, poste, texte inattendu)
 * est affiché tel que saisi, espaces superflus retirés : jamais vidé ni tronqué. Le lien d'appel
 * (lienTelephone) n'en dépend pas.
 */
export function telephoneLisible(tel) {
  const brut = texte(tel).replace(/\s+/g, " ");
  const chiffres = brut.replace(/[\s.()-]/g, "");
  const paires = (s) => s.match(/\d{2}/g).join(" ");
  if (/^0[1-9]\d{8}$/.test(chiffres)) return paires(chiffres);
  if (/^\+33[1-9]\d{8}$/.test(chiffres)) return `+33 ${chiffres.charAt(3)} ${paires(chiffres.slice(4))}`;
  return brut;
}

/** Lien WhatsApp https://wa.me/<numéro international sans +> ; null si le numéro n'est pas international. */
export function lienWhatsApp(numero) {
  const chiffres = texte(numero).replace(/[\s.()+-]/g, "");
  return /^[1-9]\d{7,14}$/.test(chiffres) ? `https://wa.me/${chiffres}` : null;
}

/** Lien de réservation : uniquement une page Google Agenda, sinon null (aucun bouton). */
export const lienRendezVous = (url) => (RE_LIEN_GOOGLE.test(texte(url)) ? texte(url) : null);

/** Photo : seulement une petite image intégrée (data:image/…) ; sinon null → initiales. */
export const photoSure = (photo) => (RE_PHOTO.test(texte(photo)) ? texte(photo) : null);

/**
 * Carte du conseiller à afficher.
 * @param section  résultat d'etatSection() sur la vue portail_conseiller ; undefined = encore en chargement.
 * @returns { etat: "chargement" | "erreur" | "aucun" } avec `texte`,
 *        | { etat: "pret", nom, initiales, photo, telephone: {texte, href}|null, whatsapp: href|null,
 *            rdv: href|null, messages: [texte…] }   — un bouton n'existe que si son lien est valable.
 */
export function carteConseiller(section) {
  if (section === undefined || section === null || section.etat === "chargement") return { etat: "chargement", texte: TEXTES_CONSEILLER.chargement };
  if (section.etat === "erreur" || !Array.isArray(section.lignes)) return { etat: "erreur", texte: TEXTES_CONSEILLER.erreur };
  const ligne = section.lignes[0];
  if (section.etat === "vide" || !ligne) return { etat: "aucun", texte: TEXTES_CONSEILLER.aucun };
  const nom = texte(ligne.nom_complet) || TEXTES_CONSEILLER.role;
  const telHref = lienTelephone(ligne.telephone);
  const telephone = telHref ? { texte: telephoneLisible(ligne.telephone), href: telHref } : null;
  const whatsapp = lienWhatsApp(ligne.whatsapp);
  const rdv = lienRendezVous(ligne.lien_rdv);
  const messages = [];
  if (!telephone && !whatsapp && !rdv) messages.push(TEXTES_CONSEILLER.sansContact);
  else if (!rdv) messages.push(TEXTES_CONSEILLER.sansRdv);
  return { etat: "pret", nom, initiales: initiales(ligne.nom_complet), photo: photoSure(ligne.photo), telephone, whatsapp, rdv, messages };
}

// ── Saisie dans la fiche collaborateur (bureau) : mêmes règles que les contraintes de la table ──
const RE_TEL_BASE = /^\+?[0-9][0-9 .]{8,18}[0-9]$/;
export const PHOTO_MAX = 300000;

/**
 * Contrôle et nettoie la saisie de la carte (Réglages Invest → Utilisateurs).
 * @param saisie  { photo, telephone_pro, whatsapp, lien_rdv } (textes libres, vides permis)
 * @returns { valeurs: { photo, telephone_pro, whatsapp, lien_rdv } (null si vide), erreurs: [texte…] }
 */
export function validerCarteConseiller(saisie = {}) {
  const erreurs = [];
  const photo = texte(saisie.photo) || null;
  if (photo && (photo.length > PHOTO_MAX || !RE_PHOTO.test(photo))) erreurs.push("Photo illisible ou trop lourde : choisissez une autre image.");
  const telephone_pro = texte(saisie.telephone_pro).replace(/[()-]/g, " ").replace(/\s+/g, " ").trim() || null;
  if (telephone_pro && (!RE_TEL_BASE.test(telephone_pro) || !lienTelephone(telephone_pro))) erreurs.push("Téléphone : 10 chiffres (06 12 34 56 78) ou format international (+33 6 12 34 56 78).");
  const wa = texte(saisie.whatsapp).replace(/[\s.()+-]/g, "");
  const whatsapp = wa || null;
  if (whatsapp && !lienWhatsApp(whatsapp)) erreurs.push(/^0/.test(whatsapp) ? "WhatsApp : commencez par l'indicatif du pays, sans le 0 (33612345678)." : "WhatsApp : numéro international de 8 à 15 chiffres (33612345678).");
  const lien_rdv = texte(saisie.lien_rdv) || null;
  if (lien_rdv && (lien_rdv.length > 500 || !lienRendezVous(lien_rdv))) erreurs.push("Rendez-vous : collez le lien de la page de réservation Google Agenda (https://calendar.app.google/… ou https://calendar.google.com/…).");
  return { valeurs: { photo, telephone_pro, whatsapp, lien_rdv }, erreurs };
}
