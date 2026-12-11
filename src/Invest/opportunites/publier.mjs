// src/Invest/opportunites/publier.mjs — écran « Publier » du détail d'une
// opportunité (projet « Opportunités — réseaux sociaux », tâche 8).
//
// Pour chaque réseau (LinkedIn, Facebook, Instagram, story, WhatsApp, e-mail) :
// quel visuel conseiller (formats et carrousel DÉJÀ existants, aucun nouveau
// rendu), quel texte (textesReseaux.mjs, avec le lien du réseau de la tâche 7),
// quand la publication est possible (version diffusable) et comment pré-remplir
// la déclaration « J'ai publié » du registre des diffusions (registre.mjs).
//
// Aucune nouvelle valeur de canal : chaque réseau se déclare sur un canal de
// CANAUX (registre.mjs). La story n'a pas de canal à elle : on propose Instagram
// (par défaut), Facebook ou WhatsApp (statut), au choix de la personne.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données (date du jour, navigateur à tester, registre) arrivent en paramètre.
// Façade front : `publier.js`.

import { CANAUX, LIBELLES_CANAUX, LIBELLES_TYPES, STATUTS_DIFFUSION_POSSIBLE, VARIANTES_IMAGE, varianteCarrousel, supportsDiffusables } from "./registre.mjs";
import { controlerDiffusabilite } from "./supports/diffusabilite.mjs";
import { formatImage } from "./supports/imageDiffusion.mjs";
import { reseauTexte } from "./supports/textesReseaux.mjs";
import { peutActiverPagePublique } from "./pagePubliqueFigee.mjs";
import { lienPublic } from "./pagePublique.mjs";
import { lienParCanal } from "./canalLien.mjs";

/**
 * Réseaux de l'écran, dans l'ordre des textes par réseau (RESEAUX_TEXTE).
 *  - `texte`     : identifiant du texte (textesReseaux.mjs) ;
 *  - `format`    : format de l'image de diffusion conseillé (imageDiffusion.mjs) ;
 *  - `carrousel` : "pdf" (document LinkedIn), "png" (carrousel Instagram) ou null ;
 *  - `canaux`    : canaux du registre proposés à la déclaration (le premier par défaut) ;
 *  - `cibles`    : « Nom du groupe / destinataire » pré-rempli, par canal (modifiable).
 */
export const RESEAUX_PUBLIER = Object.freeze([
  Object.freeze({ id: "linkedin", libelle: "LinkedIn", texte: "linkedin", format: "portrait", carrousel: "pdf", canaux: Object.freeze(["linkedin"]),
    cibles: Object.freeze({ linkedin: "Publication LinkedIn" }),
    conseil: "Image portrait dans le fil, ou carrousel en PDF (« document » LinkedIn). Les deux premières lignes du texte s'affichent avant « voir plus »." }),
  Object.freeze({ id: "facebook", libelle: "Facebook", texte: "facebook", format: "portrait", carrousel: null, canaux: Object.freeze(["facebook"]),
    cibles: Object.freeze({ facebook: "Publication Facebook" }),
    conseil: "Image portrait sur la page ou dans un groupe d'investisseurs. Indiquez le nom du groupe à la déclaration." }),
  Object.freeze({ id: "instagram", libelle: "Instagram", texte: "instagram", format: "portrait", carrousel: "png", canaux: Object.freeze(["instagram"]),
    cibles: Object.freeze({ instagram: "Publication Instagram" }),
    conseil: "Image portrait ou carrousel (plusieurs images). Aucun lien n'est cliquable dans une légende : le lien Instagram se met dans la bio." }),
  Object.freeze({ id: "story", libelle: "Story", texte: "story", format: "story", carrousel: null, canaux: Object.freeze(["instagram", "facebook", "whatsapp"]),
    cibles: Object.freeze({ instagram: "Story Instagram", facebook: "Story Facebook", whatsapp: "Statut WhatsApp" }),
    conseil: "Visuel vertical 1080 × 1920 pour une story Instagram ou Facebook, ou un statut WhatsApp. Texte court, sans lien." }),
  Object.freeze({ id: "whatsapp", libelle: "WhatsApp", texte: "whatsapp", format: "portrait", carrousel: null, canaux: Object.freeze(["whatsapp"]),
    cibles: Object.freeze({ whatsapp: "Message WhatsApp" }),
    conseil: "Image portrait puis texte, dans une conversation ou un groupe. Indiquez le nom du groupe ou du destinataire à la déclaration." }),
  Object.freeze({ id: "email", libelle: "E-mail", texte: "email", format: "paysage", carrousel: null, canaux: Object.freeze(["email"]),
    cibles: Object.freeze({ email: "Envoi par e-mail" }),
    conseil: "Image paysage 1200 × 627 en tête du message (elle tient dans la largeur d'un e-mail), puis le texte." }),
]);

export const reseauPublier = (id) => RESEAUX_PUBLIER.find((r) => r.id === id) || RESEAUX_PUBLIER[0];

export const MESSAGE_KIT_AVANT_DECLARATION = "Aucun support de ce réseau n'a encore été préparé pour la version en cours : téléchargez ou partagez d'abord le kit (ou copiez le texte). La diffusion est rattachée au support réellement utilisé.";
export const MESSAGE_REPLI_PARTAGE = "Partage direct indisponible sur cet appareil : le texte est copié et les fichiers sont téléchargés. Ouvrez le réseau, ajoutez les fichiers et collez le texte.";
export const MESSAGE_PAGE_INACTIVE = "Page publique désactivée : les textes sont publiés sans lien (activez-la dans « Page publique » pour savoir de quel réseau vient chaque demande).";

const plein = (s) => typeof s === "string" && s.trim() !== "";

/**
 * Visuel conseillé pour un réseau.
 * @param {object|string} reseau  réseau (ou son identifiant)
 * @param {object} [o]
 * @param {boolean} [o.carrousel]        la personne a choisi le carrousel
 * @param {object}  [o.disponibilite]    `disponibiliteCarrousel(pub)` : { ok, raison, nombre }
 * @returns {{ mode, type, format, variante, largeur, hauteur, libelle, sortie?, nombre?, carrousel: { propose, ok, raison, nombre } }}
 *   `type` et `variante` : ceux du registre des supports (image : A, A-story, A-paysage… ; carrousel : carrousel-1 / carrousel-pdf).
 */
export function visuelDuReseau(reseau, { carrousel = false, disponibilite = null } = {}) {
  const r = typeof reseau === "string" ? reseauPublier(reseau) : reseau || RESEAUX_PUBLIER[0];
  const propose = !!r.carrousel;
  const okCar = propose && disponibilite?.ok === true;
  const infoCar = { propose, ok: okCar, raison: propose && !okCar ? (disponibilite?.raison || "Carrousel indisponible.") : null, nombre: okCar ? disponibilite.nombre || 0 : 0 };
  if (carrousel && okCar) {
    const pdf = r.carrousel === "pdf";
    const f = formatImage("portrait");
    return {
      mode: "carrousel", sortie: r.carrousel, type: pdf ? "fiche" : "image", format: "portrait",
      variante: varianteCarrousel("portrait", pdf ? "pdf" : 1), largeur: f.largeur, hauteur: f.hauteur, nombre: infoCar.nombre,
      libelle: pdf ? `Carrousel en PDF, ${infoCar.nombre} pages portrait ${f.largeur} × ${f.hauteur} (document LinkedIn)` : `Carrousel de ${infoCar.nombre} images portrait ${f.largeur} × ${f.hauteur}`,
      carrousel: infoCar,
    };
  }
  const f = formatImage(r.format);
  return {
    mode: "image", type: "image", format: f.id, variante: VARIANTES_IMAGE[f.id], largeur: f.largeur, hauteur: f.hauteur,
    libelle: `Image ${f.libelle.toLowerCase()} ${f.largeur} × ${f.hauteur}`, carrousel: infoCar,
  };
}

/**
 * La publication est-elle possible ? Mêmes règles que la diffusion (registre.mjs : statut) et
 * que les supports diffusables (diffusabilite.mjs : version validée, non expirée, sans écart,
 * contenu complet, aucune donnée confidentielle). Une impossibilité reste visible avec sa raison.
 * @param {object} p  { opportunite, version (version en cours), pub (données publiques des supports), aujourdhui }
 */
export function disponibilitePublier({ opportunite = null, version = null, pub = null, aujourdhui } = {}) {
  const raisons = [];
  if (!opportunite || !STATUTS_DIFFUSION_POSSIBLE.includes(opportunite.statut)) raisons.push("Seule une opportunité validée ou en commercialisation se publie.");
  if (!version) raisons.push("Aucune version validée.");
  else if (opportunite && opportunite.version_courante_id && version.id !== opportunite.version_courante_id) raisons.push("Seule la version en cours se publie.");
  if (version) raisons.push(...controlerDiffusabilite({ opportunite, version, pub, aujourdhui }).raisons);
  return { ok: raisons.length === 0, raisons: [...new Set(raisons)] };
}

/**
 * Lien de la page publique à mettre dans les textes : seulement si la page est activée ET
 * réellement visible du public (mêmes règles que la page : peutActiverPagePublique). Sinon
 * aucun lien (jamais un lien qui mènerait à « page non disponible »), avec la raison.
 * @returns {{ lien: string, raison: string|null }}
 */
export function lienDePublication({ opportunite = null, version = null, aujourdhui, origine = "" } = {}) {
  if (opportunite?.page_active !== true) return { lien: "", raison: MESSAGE_PAGE_INACTIVE };
  const g = peutActiverPagePublique({ opportunite, version, aujourdhui });
  if (!g.ok) return { lien: "", raison: `La page publique est activée mais n'est pas visible du public (${g.raisons.join(" ")}) : les textes sont publiés sans lien.` };
  const lien = lienPublic(origine, opportunite.page_jeton);
  return lien ? { lien, raison: null } : { lien: "", raison: "Le lien de la page publique est invalide : régénérez-le dans « Page publique ». Les textes sont publiés sans lien." };
}

/** Lien à placer dans la bio Instagram (le texte Instagram n'en contient jamais) ; "" sans page visible. */
export const lienBioInstagram = (lienBase) => (plein(lienBase) ? lienParCanal(lienBase, "instagram") : "");

/**
 * Support à rattacher à la déclaration : le plus récent support DIFFUSABLE de la version en cours
 * qui correspond au visuel du réseau (même type, même variante), sinon le texte de ce réseau
 * (type texte, variante = réseau). Aucun autre support n'est proposé à sa place.
 * @returns {{ support: object|null, nature: "visuel"|"texte"|null }}
 */
export function supportDuReseau({ supports, versionCouranteId, reseau, visuel }) {
  const r = typeof reseau === "string" ? reseauPublier(reseau) : reseau;
  const v = visuel || visuelDuReseau(r);
  const recents = [...supportsDiffusables(supports, versionCouranteId)].sort((a, b) => String(b.genere_le || "").localeCompare(String(a.genere_le || "")));
  const image = recents.find((s) => s.type === v.type && s.variante === v.variante);
  if (image) return { support: image, nature: "visuel" };
  const texte = recents.find((s) => s.type === "texte" && s.variante === r.texte);
  if (texte) return { support: texte, nature: "texte" };
  return { support: null, nature: null };
}

/** Libellé d'un support du registre (même forme que la section « Diffusions »). */
export const libelleSupport = (s) => (s ? `${LIBELLES_TYPES[s.type] || s.type} (${s.variante})` : "—");

/**
 * Saisie « J'ai publié » pré-remplie, à passer telle quelle à `ligneDiffusion` (registre.mjs).
 * @param {object} p  { reseau, canal (facultatif : premier canal du réseau), supports, versionCouranteId, visuel, aujourdhui, versionNumero }
 * @returns {{ ok, raisons, saisie?, support?, canaux, canalAmbigu }}
 */
export function preRemplirDeclaration({ reseau, canal = null, supports, versionCouranteId, visuel = null, aujourdhui, versionNumero = null } = {}) {
  const r = typeof reseau === "string" ? reseauPublier(reseau) : reseau;
  const canaux = r.canaux.filter((c) => CANAUX.includes(c));
  const choisi = canal || canaux[0];
  const base = { canaux, canalAmbigu: canaux.length > 1 };
  const raisons = [];
  if (!CANAUX.includes(choisi)) raisons.push("Canal inconnu du registre des diffusions.");
  else if (!canaux.includes(choisi)) raisons.push(`Le canal ${LIBELLES_CANAUX[choisi]} n'est pas proposé pour ${r.libelle}.`);
  const { support } = supportDuReseau({ supports, versionCouranteId, reseau: r, visuel });
  if (!support) raisons.push(MESSAGE_KIT_AVANT_DECLARATION);
  if (raisons.length) return { ok: false, raisons, ...base };
  const date = String(aujourdhui || "").slice(0, 10);
  return {
    ok: true, raisons: [], ...base, support,
    saisie: {
      canal: choisi, cible: r.cibles[choisi] || r.libelle, date, support_id: support.id,
      commentaire: `Déclaré depuis l'écran Publier (${r.libelle}${versionNumero ? `, version ${versionNumero}` : ""}).`,
    },
  };
}

/**
 * Partage depuis le téléphone : "fichiers" si le navigateur sait partager ces fichiers
 * (`navigator.share` + `navigator.canShare({ files })`), sinon "repli" (copier le texte et
 * télécharger les fichiers). Ne lève jamais d'erreur, quel que soit le navigateur.
 */
export function modePartage(nav, fichiers = []) {
  try {
    if (!nav || typeof nav.share !== "function" || typeof nav.canShare !== "function") return "repli";
    if (!Array.isArray(fichiers) || fichiers.length === 0) return "repli";
    return nav.canShare({ files: fichiers }) === true ? "fichiers" : "repli";
  } catch { return "repli"; }
}

/** Après un échec de `navigator.share` : la personne a annulé (rien à faire) ou il faut le repli. */
export const issuePartage = (erreur) => (erreur && erreur.name === "AbortError" ? "annule" : "repli");

/** Nom du fichier texte du kit : `OPP-AAAA-NNNN-texte-linkedin.txt`. */
export function nomFichierTexte(reference, reseau) {
  const ref = String(reference || "OPP").replace(/[^A-Za-z0-9_-]/g, "") || "OPP";
  const id = reseauTexte(typeof reseau === "string" ? reseau : reseau?.texte).id;
  return `${ref}-texte-${id}.txt`;
}

/** Contenu du fichier texte du kit : le texte du réseau, tel quel, terminé par un saut de ligne. */
export const contenuFichierTexte = (texte) => `${String(texte || "").replace(/\s+$/, "")}\n`;

/** Ce que contient le kit, en clair (affiché sous le bouton). */
export function contenuKit(visuel) {
  if (!visuel) return "";
  if (visuel.mode === "carrousel") return visuel.sortie === "pdf" ? "1 PDF (carrousel) + 1 fichier texte" : `${visuel.nombre} images (carrousel) + 1 fichier texte`;
  return "1 image + 1 fichier texte";
}
