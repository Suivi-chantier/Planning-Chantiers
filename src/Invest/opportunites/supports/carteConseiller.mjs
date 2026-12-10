// src/Invest/opportunites/supports/carteConseiller.mjs — carte du conseiller du
// bien sur les supports d'une opportunité (tâche 3h réseaux, décision de
// Matthieu du 10/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `carteConseiller.js`. Les lectures en base sont dans
// `carteConseillerSupabase.js`.
//
// 1. RAPPROCHEMENT. Le conseiller du bien est un TEXTE LIBRE
//    (`invest_biens.conseiller_profero`). Il est reconnu seulement si, une fois
//    normalisé (casse, accents, tirets, apostrophes, espaces), il est
//    EXACTEMENT le nom complet (« Prénom Nom ») d'UN SEUL collaborateur actif.
//    Un prénom seul (« Matthieu », « TOM ») n'est jamais reconnu : pas de
//    devinette. Plusieurs collaborateurs actifs du même nom : aucun. Un
//    collaborateur désactivé : aucun.
//
// 2. REPLI (sur les coordonnées générales des Réglages des modèles) :
//    - conseiller non reconnu, ou carte vide (ni téléphone pro, ni WhatsApp, ni
//      lien de rendez-vous, ni photo valables) → coordonnées générales en entier
//      (source « general ») ;
//    - carte remplie → nom du conseiller, son e-mail (fiche collaborateur), et
//      sa carte ; champ par champ : sans téléphone pro sur la carte, le téléphone
//      général ; sans e-mail sur la fiche, l'e-mail général. WhatsApp, lien de
//      rendez-vous et photo ne viennent QUE de la carte (jamais inventés).
//
// 3. VALIDATIONS (mêmes règles que les contraintes de la table
//    invest_conseiller_cartes et que l'espace client, `Portail/conseillerVue.mjs`) :
//    photo `data:image/(jpeg|png|webp);base64,…` de 300 000 caractères au plus ;
//    lien de rendez-vous https://calendar.app.google/… ou
//    https://calendar.google.com/… seulement ; WhatsApp : chiffres
//    internationaux → https://wa.me/<chiffres>. Tout autre contenu est écarté.
//
// 4. QUI LIT LA CARTE EN DIRECT. Il faut lire la fiche collaborateur (nom,
//    e-mail, actif : policy `utilisateurs_select`, administrateurs seulement) ET
//    la carte (`invest_conseiller_cartes` : administrateurs, et direction après
//    la migration 20261210120000). Un autre rôle voit, sur un brouillon, les
//    coordonnées générales avec la note « carte du conseiller ajoutée à la
//    validation ». La sécurité réelle est en base ; ces listes servent à dire
//    clairement à l'écran ce qui ne peut pas être lu (une lecture refusée par
//    la base rend une liste vide, qu'on ne doit pas prendre pour « pas de carte »).

import { lienWhatsApp, lienRendezVous, lienTelephone, initiales, PHOTO_MAX } from "../../../Portail/conseillerVue.mjs";

export { initiales, lienTelephone };

export const SOURCES_CONTACT = Object.freeze(["conseiller", "general"]);
/** Rôles qui lisent la carte (`invest_conseiller_cartes`) : is_admin() + policy direction (tâche 3h). */
export const ROLES_LECTURE_CARTES = Object.freeze(["admin", "direction"]);
/** Rôles qui lisent les fiches des AUTRES collaborateurs (policy `utilisateurs_select` : is_admin()). */
export const ROLES_LECTURE_FICHES = Object.freeze(["admin"]);
export const PHOTO_MAX_CARACTERES = PHOTO_MAX; // 300 000, comme la contrainte de la table
export const LIEN_RDV_MAX = 500;
export const ROLE_PUBLIC = "Votre conseiller Profero Invest";

const RE_PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const RE_EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const texte = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const borne = (v, max) => texte(v).slice(0, max);
const normaliserRole = (role) => String(role ?? "").trim().toLowerCase().replace(/\s+/g, "_");

// ─── Rapprochement ───────────────────────────────────────────────────────────
/** « Benjamin  SUAUDEAU » → « benjamin suaudeau » ; « Maëlie » → « maelie » ; tirets et apostrophes = espaces. */
export function normaliserNom(v) {
  if (typeof v !== "string") return "";
  return v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[-'’.,_]/g, " ").replace(/\s+/g, " ").trim();
}

/** Nature du texte saisi sur le bien : « vide », « incomplet » (un seul mot) ou « a_rapprocher ». */
export function classerTexteConseiller(t) {
  const n = normaliserNom(t);
  if (!n) return "vide";
  return n.split(" ").length < 2 ? "incomplet" : "a_rapprocher";
}

/**
 * Conseiller du bien parmi les collaborateurs.
 * @param {string} texteBien  invest_biens.conseiller_profero
 * @param {Array<{id,nom,email,actif}>} utilisateurs
 * @returns {{ statut: "vide"|"incomplet"|"inconnu"|"inactif"|"ambigu"|"trouve", texte: string, utilisateur?: {id,nom,email} }}
 */
export function rapprocherConseiller(texteBien, utilisateurs) {
  const t = texte(texteBien);
  const classe = classerTexteConseiller(t);
  if (classe !== "a_rapprocher") return { statut: classe, texte: t };
  const cle = normaliserNom(t);
  const memes = (Array.isArray(utilisateurs) ? utilisateurs : []).filter((u) => u && typeof u === "object" && normaliserNom(u.nom) === cle);
  const actifs = memes.filter((u) => u.actif === true);
  if (actifs.length === 1) {
    const u = actifs[0];
    return { statut: "trouve", texte: t, utilisateur: { id: u.id, nom: texte(u.nom), email: texte(u.email) } };
  }
  if (actifs.length > 1) return { statut: "ambigu", texte: t };
  return { statut: memes.length ? "inactif" : "inconnu", texte: t };
}

// ─── Validations (liste blanche) ─────────────────────────────────────────────
/** Photo intégrée valable (JPEG, PNG, WebP en base64, taille bornée), sinon "". */
export function photoValide(v) {
  if (typeof v !== "string") return "";
  const p = v.trim();
  return p.length <= PHOTO_MAX_CARACTERES && RE_PHOTO.test(p) ? p : "";
}
/** Lien de réservation Google Agenda valable, sinon "". */
export function lienRdvValide(v) {
  if (typeof v !== "string") return "";
  const l = v.trim();
  return l.length <= LIEN_RDV_MAX && lienRendezVous(l) ? l : "";
}
/** Numéro WhatsApp : chiffres internationaux (8 à 15, sans 0 initial), sinon "". */
export function whatsappValide(v) {
  if (typeof v !== "string" && typeof v !== "number") return "";
  const l = lienWhatsApp(String(v));
  return l ? l.slice("https://wa.me/".length) : "";
}
/** Lien https://wa.me/<chiffres>, ou "" si le numéro n'est pas valable. */
export const lienWhatsappPublic = (v) => { const d = whatsappValide(v); return d ? `https://wa.me/${d}` : ""; };
/**
 * Téléphone lisible (tâche 3i réseaux, démonstration du 10/12/2026 : « 0637350262 » affiché brut).
 * Numéro français : « 06 37 35 02 62 » ; au format international : « +33 6 37 35 02 62 »
 * (« 0033… » compris). Tout autre texte (numéro étranger, saisie inhabituelle) est rendu
 * tel quel, espaces superflus retirés : jamais de numéro inventé ni tronqué. Vide → "".
 * Affichage seulement : la valeur stockée ne change pas, et le lien `tel:` garde les
 * chiffres (`lienTelephone`).
 */
export function telephoneLisible(v) {
  if (typeof v !== "string" && typeof v !== "number") return "";
  const brut = String(v).replace(/\s+/g, " ").trim();
  if (!brut) return "";
  const chiffres = brut.replace(/[\s.()-]/g, "");
  if (/^0[1-9]\d{8}$/.test(chiffres)) return chiffres.replace(/(\d{2})(?=\d)/g, "$1 ");
  const fr = /^(?:\+|00)33([1-9]\d{8})$/.exec(chiffres);
  if (fr) return `+33 ${fr[1].slice(0, 1)} ${fr[1].slice(1).replace(/(\d{2})(?=\d)/g, "$1 ")}`;
  return brut;
}
/** Numéro WhatsApp lisible : « +33 6 12 34 56 78 » pour un numéro français, « +<chiffres> » sinon. */
export function whatsappLisible(v) {
  const d = whatsappValide(v);
  return d ? telephoneLisible(`+${d}`) : "";
}
/** E-mail de contact valable (borné à 160 caractères), sinon "". */
export const emailValide = (v) => { const e = borne(v, 160); return RE_EMAIL.test(e) ? e : ""; };

/** La carte n'a aucun champ utilisable. */
export function carteVide(carte) {
  const k = carte && typeof carte === "object" ? carte : {};
  return !lienTelephone(k.telephone_pro) && !whatsappValide(k.whatsapp) && !lienRdvValide(k.lien_rdv) && !photoValide(k.photo);
}

/** Coordonnées générales (Réglages des modèles), au format du bloc contact. */
export function coordonneesGenerales(general) {
  const g = general && typeof general === "object" ? general : {};
  return { nom: texte(g.nom), telephone: texte(g.telephone), email: texte(g.email), whatsapp: "", lien_rdv: "", photo: "", source: "general" };
}

/**
 * Coordonnées propres, CHAMP PAR CHAMP (rien d'autre ne passe : ni rôle, ni identifiant, ni droit).
 * Source « general » : jamais de WhatsApp, de lien de rendez-vous ni de photo.
 * Sert au gel, aux rendus et à la liste blanche de la page publique.
 */
export function coordonneesPropres(c) {
  const x = c && typeof c === "object" ? c : {};
  const conseiller = x.source === "conseiller";
  return {
    nom: borne(x.nom, 120),
    telephone: borne(x.telephone, 40),
    email: borne(x.email, 160),
    whatsapp: conseiller ? whatsappValide(x.whatsapp) : "",
    lien_rdv: conseiller ? lienRdvValide(x.lien_rdv) : "",
    photo: conseiller ? photoValide(x.photo) : "",
    source: conseiller ? "conseiller" : "general",
  };
}

/**
 * Coordonnées du support (à figer à la validation, ou à montrer dans l'aperçu d'un brouillon).
 * @param {object} p
 * @param {object|null} p.lecture  résultat de `lireConseillerDuBien` (ok: true) — statut, utilisateur, carte
 * @param {object} p.general       réglages.coordonnees { nom, telephone, email }
 */
export function contactAFiger({ lecture = null, general = null } = {}) {
  const g = coordonneesGenerales(general);
  const l = lecture && typeof lecture === "object" ? lecture : {};
  if (l.statut !== "trouve" || !l.utilisateur || carteVide(l.carte)) return g;
  const k = l.carte;
  const tel = lienTelephone(k.telephone_pro) ? texte(k.telephone_pro) : "";
  return coordonneesPropres({
    nom: texte(l.utilisateur.nom) || g.nom,
    telephone: tel || g.telephone,
    email: emailValide(l.utilisateur.email) || g.email,
    whatsapp: k.whatsapp, lien_rdv: k.lien_rdv, photo: k.photo,
    source: "conseiller",
  });
}

// ─── Droits et messages de l'éditeur ─────────────────────────────────────────
/** Le rôle peut-il reconnaître le conseiller ET lire sa carte en direct ? */
export function peutLireCarteConseiller(role) {
  const r = normaliserRole(role);
  return ROLES_LECTURE_CARTES.includes(r) && ROLES_LECTURE_FICHES.includes(r);
}

export const MESSAGE_NOTE_VALIDATION = "Carte du conseiller ajoutée à la validation : l'aperçu montre les coordonnées générales.";

/** Refus de validation quand le conseiller doit être lu et que le rôle ne le peut pas (sinon null). */
export function refusValidationContact({ role, texteConseiller }) {
  if (classerTexteConseiller(texteConseiller) !== "a_rapprocher" || peutLireCarteConseiller(role)) return null;
  return `Le bien a un conseiller (« ${texte(texteConseiller)} ») dont la carte doit figurer sur les supports, mais votre compte ne peut pas lire les fiches collaborateurs : la validation doit être faite par un administrateur.`;
}

/**
 * Message de l'éditeur sur le contact du support (jamais silencieux).
 * @param {object|null} lecture  résultat de `lireConseillerDuBien` ; null = lecture en cours
 * @param {object} contact       coordonnées obtenues (contactAFiger)
 * @returns {{ ton: "info"|"ok"|"note"|"erreur", texte: string }}
 */
export function messageContact(lecture, contact = null) {
  if (!lecture) return { ton: "info", texte: "Lecture de la carte du conseiller…" };
  if (!lecture.ok) {
    if (lecture.code === "droits") return { ton: "note", texte: MESSAGE_NOTE_VALIDATION };
    return { ton: "erreur", texte: `Impossible de lire la carte du conseiller (${lecture.erreur || "erreur inconnue"}). L'aperçu montre les coordonnées générales ; la validation relira la carte, ou sera refusée si elle reste illisible.` };
  }
  const t = texte(lecture.texte);
  switch (lecture.statut) {
    case "vide": return { ton: "info", texte: "Aucun conseiller renseigné sur le bien : coordonnées générales des Réglages." };
    case "incomplet": return { ton: "info", texte: `Conseiller du bien « ${t} » : prénom seul, non reconnu (prénom et nom attendus dans le Stock de biens) : coordonnées générales.` };
    case "inconnu": return { ton: "info", texte: `« ${t} » ne correspond à aucun collaborateur actif : coordonnées générales.` };
    case "inactif": return { ton: "info", texte: `« ${t} » correspond à un collaborateur désactivé : coordonnées générales.` };
    case "ambigu": return { ton: "info", texte: `« ${t} » correspond à plusieurs collaborateurs actifs : coordonnées générales.` };
    case "trouve": {
      const nom = texte(lecture.utilisateur?.nom) || t;
      if (!contact || contact.source !== "conseiller") return { ton: "info", texte: `Carte de ${nom} vide : coordonnées générales (à remplir dans Réglages Invest → Utilisateurs).` };
      const manque = [!lienTelephone(lecture.carte?.telephone_pro) ? "téléphone général (pas de téléphone pro sur sa carte)" : ""].filter(Boolean);
      return { ton: "ok", texte: `Carte de ${nom} utilisée${manque.length ? ` ; ${manque.join(", ")}` : ""}. Elle sera figée à la validation.` };
    }
    default: return { ton: "info", texte: "Coordonnées générales." };
  }
}
