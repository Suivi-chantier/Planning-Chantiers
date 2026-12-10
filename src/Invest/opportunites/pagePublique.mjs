// src/Invest/opportunites/pagePublique.mjs — page publique d'une opportunité
// (`/o/:jeton`, tâche 17).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun hasard (les octets
// aléatoires arrivent en paramètre). Façade front : `pagePublique.js`.
//
// DEUX LISTES BLANCHES, volontairement séparées :
//   1. à la validation (`pagePubliqueFigee.mjs`) : la sortie de
//      `construireDonneesPubliques` est figée dans la colonne `donnees_publiques` ;
//   2. à la lecture (ici, `reponsePublique`) : la réponse de la route serveur est
//      RECONSTRUITE champ par champ depuis cette colonne. Même si la colonne
//      contenait un jour plus (champ ajouté par erreur, ligne modifiée à la
//      main), seul ce qui est écrit ci-dessous peut sortir.
// Jamais présents : adresse, vendeur, agence, lien d'annonce, prix négocié ou
// d'acquisition, ligne de coût par poste, notes, identifiants de la base,
// référence de l'opportunité, chemins de stockage, alertes de confidentialité.
// Seule référence publique, décision explicite de Matthieu du 09/12/2026 (tâche
// 3c réseaux) : `reference_bien`, la référence du bien dans le Stock de biens
// (ex. « PFI-0161 »), affichée dans l'en-tête pour repérer le bien lors d'un
// appel. Les versions validées avant cette décision ne la contiennent pas :
// chaîne vide, rien n'est affiché.
// Carte du conseiller (tâche 3h réseaux, décision de Matthieu du 10/12/2026) :
// `coordonnees` = { nom, telephone, email, whatsapp, lien_rdv, photo, source },
// reconstruit par `coordonneesPropres` (carteConseiller.mjs) : photo seulement
// data:image/(jpeg|png|webp) en base64 de taille bornée, lien de rendez-vous
// seulement https://calendar.app.google/… ou https://calendar.google.com/…,
// WhatsApp seulement des chiffres internationaux. Jamais d'autre champ du
// collaborateur (identifiant, rôle, droits). Source « general » : ni photo, ni
// WhatsApp, ni lien de rendez-vous.
// Informations publiées (tâche 3l réseaux) : `informations`, figée avec le
// contenu public, est RÉAPPLIQUÉE ici (`visibiliteFigee`) : un bloc retiré
// (plan de financement, logements, points forts, « Le projet », carte du
// conseiller) ne sort pas de la route serveur, même si la colonne le contenait.
// `carte_ville` (booléen) dit si la page peut montrer la carte de la ville.
// Colonne sans `informations` (version validée avant la tâche 3l) : tout ce qui
// a été figé sort, comme avant. Les points d'attention, la mention, la validité
// et la référence ne sont jamais retirables.
// Visuels de projection (tâche P2 réseaux) : chaque photo porte `projection:
// true` si elle est un rendu (clé absente sinon) ; la page incruste alors
// « Visuel de projection, non contractuel ». Tâche P2b : un rendu peut être la
// photo principale (page et aperçu de lien), sa mention reste incrustée.

import { MENTION_PREVISIONNELLE } from "../ficheClientInvestisseur.mjs";
import { cheminValide } from "./photosOpportunite.mjs";
import { cheminSupport } from "./supports/fichiersSupports.mjs";
import { formatImage } from "./supports/imageDiffusion.mjs";
import { coordonneesPropres } from "./supports/carteConseiller.mjs";
import { lieuPublic } from "./supports/lieuPublic.mjs";
import { visibiliteFigee } from "./supports/informationsPubliees.mjs";
import { apercuMontreProjection, descriptionApercu } from "./apercuProjection.mjs";

export const LONGUEUR_JETON = 32;
export const DUREE_URL_PHOTO_SECONDES = 1800; // ≤ 1 h
export const MAX_PHOTOS_PUBLIQUES = 20;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Un jeton valide : 32 caractères parmi A-Z a-z 0-9 - _ (rien d'autre n'atteint la base). */
export const jetonValide = (j) => typeof j === "string" && /^[A-Za-z0-9_-]{32}$/.test(j);

/** 32 caractères tirés de 64 symboles (6 bits chacun, sans biais) : 192 bits. `octets` vient de crypto. */
export function genererJeton(octets) {
  if (!octets || octets.length < LONGUEUR_JETON) throw new Error(`Il faut au moins ${LONGUEUR_JETON} octets aléatoires.`);
  let j = "";
  for (let i = 0; i < LONGUEUR_JETON; i++) j += ALPHABET[octets[i] & 63];
  return j;
}

const txt = (v, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const bool = (v) => v === true;
const liste = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const texteSimple = (v, max) => liste(v, max).map((x) => txt(x, 600)).filter(Boolean);

/** Chemins de photos de la colonne, valides pour CETTE opportunité (jamais ceux d'une autre). */
export function cheminsPhotosPubliques(colonne, opportuniteId) {
  const vus = new Set();
  for (const p of liste(colonne?.photos, MAX_PHOTOS_PUBLIQUES)) {
    const c = typeof p?.chemin === "string" ? p.chemin : "";
    if (cheminValide(opportuniteId, c)) vus.add(c);
  }
  return [...vus];
}

/**
 * Réponse publique, construite CHAMP PAR CHAMP.
 * @param {object} colonne        contenu de `donnees_publiques`
 * @param {object} p
 * @param {object} p.urlsParChemin { chemin: lien signé court }
 * @param {string} p.opportuniteId
 */
export function reponsePublique(colonne, { urlsParChemin = {}, opportuniteId } = {}) {
  const c = colonne && typeof colonne === "object" ? colonne : {};
  // Tâche P2 réseaux sociaux : `projection` (booléen) suit chaque visuel de projection figé.
  // Tâche P2b : la principale est celle figée (réelle ou rendu), sinon la première photo restante.
  const valides = liste(c.photos, MAX_PHOTOS_PUBLIQUES)
    .filter((p) => cheminValide(opportuniteId, p?.chemin) && typeof urlsParChemin?.[p.chemin] === "string" && /^https:\/\//.test(urlsParChemin[p.chemin]));
  const iFigee = valides.findIndex((p) => p?.principale === true);
  const iPrincipale = valides.length ? Math.max(iFigee, 0) : -1;
  const photos = valides.map((p, i) => ({ url: urlsParChemin[p.chemin], principale: i === iPrincipale, ...(p?.projection === true ? { projection: true } : {}) }));
  const mentions = texteSimple(c.mentions, 10).filter((m) => m !== MENTION_PREVISIONNELLE);
  const vis = visibiliteFigee(c);
  const coord = coordonneesPropres(c.coordonnees);
  return {
    titre: txt(c.titre, 200),
    accroche: txt(c.accroche, 400),
    description: vis.projet ? txt(c.description, 3000) : "",
    strategie: txt(c.strategie, 80),
    reference_bien: txt(c.reference_bien, 40),
    ville: txt(c.ville, 120),
    secteur: txt(c.secteur, 120),
    points_forts: vis.points_forts ? texteSimple(c.points_forts, 6) : [],
    risques: texteSimple(c.risques, 10),
    indicateurs: liste(c.indicateurs, 6).map((i) => ({ libelle: txt(i?.libelle, 120), texte: txt(i?.texte, 80), nature: txt(i?.nature, 40) })).filter((i) => i.libelle && i.texte),
    financement: (vis.financement ? liste(c.financement, 8) : []).map((l) => ({ libelle: txt(l?.libelle, 120), texte: txt(l?.texte, 80), aConfirmer: bool(l?.aConfirmer), nature: txt(l?.nature, 40) })).filter((l) => l.libelle && l.texte),
    logements: (vis.logements ? liste(c.logements, 30) : []).map((l) => ({ libelle: txt(l?.libelle, 60), type: txt(l?.type, 60), loyer: txt(l?.loyer, 60), aConfirmer: bool(l?.aConfirmer), nature: txt(l?.nature, 40) })).filter((l) => l.libelle),
    photos,
    mentions: [MENTION_PREVISIONNELLE, ...mentions], // la mention prévisionnelle ne se retire pas
    // Carte du conseiller retirée : le contenu figé porte déjà les coordonnées générales ;
    // une colonne incohérente perd ici tout ce qui est propre à la carte (photo, WhatsApp, rendez-vous).
    coordonnees: vis.conseiller || coord.source !== "conseiller" ? coord : coordonneesPropres({ nom: coord.nom, telephone: coord.telephone, email: coord.email, source: "general" }),
    carte_ville: vis.carte_ville,
    validite: { jusquau: txt(c.validite?.jusquau, 10) || null },
  };
}

// ─── Aperçu de lien (Open Graph) ─────────────────────────────────────────────
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

/**
 * Titre et description de l'aperçu : ville / secteur seulement, jamais d'adresse.
 * `projection` (tâche P2c réseaux) : l'image d'aperçu est un rendu → la description
 * commence par « Visuel de projection non contractuel · » (apercuProjection.mjs).
 */
export function textesApercu(rep, { projection = false } = {}) {
  const lieu = lieuPublic(rep?.ville, rep?.secteur); // secteur = ville : une seule fois (tâche 3j réseaux)
  const titre = [rep?.titre || "Opportunité d'investissement", lieu].filter(Boolean).join(" — ");
  const description = rep?.accroche || "Opportunité d'investissement immobilier — Profero Invest.";
  return { titre: titre.slice(0, 120), description: descriptionApercu(description, { projection }) };
}

// ─── Image d'aperçu « paysage » (réseaux sociaux, tâche 2) ──────────────────
// L'aperçu de lien montre l'image de diffusion PAYSAGE (1200 × 627) quand elle
// existe : fichier PNG FIGÉ d'un support du registre, diffusable, généré pour la
// VERSION COURANTE. Ce fichier ne contient que des données publiques (il est
// construit depuis `construireDonneesPubliques`). Sinon : photo principale.
// Le chemin du fichier n'est JAMAIS pris de la requête : il est relu au registre
// et doit être exactement `{opportunite}/supports/{support}.png`.

/** Format paysage (dimensions et variante au registre) : une seule définition, celle de l'image de diffusion. */
export const FORMAT_APERCU = formatImage("paysage");
export const VARIANTE_APERCU = FORMAT_APERCU.variante; // « A-paysage »
/** Valeur du paramètre `image` de la route serveur qui sert l'image d'aperçu. */
export const PARAM_IMAGE_APERCU = "apercu";

/**
 * Support d'aperçu à servir : le plus récent `image` / `A-paysage` / diffusable,
 * de la version courante, avec un fichier figé au chemin attendu. null sinon.
 * @param {Array} supports      lignes du registre (n'importe lesquelles : tout est revérifié ici)
 * @param {object} p
 * @param {string} p.opportuniteId
 * @param {string} p.versionCouranteId
 */
export function choisirSupportApercu(supports, { opportuniteId, versionCouranteId } = {}) {
  if (!opportuniteId || !versionCouranteId) return null;
  const bons = (Array.isArray(supports) ? supports : []).filter((s) => s && typeof s === "object"
    && s.opportunite_id === opportuniteId && s.version_id === versionCouranteId
    && s.type === "image" && s.variante === VARIANTE_APERCU && s.diffusable === true
    && typeof s.chemin === "string" && s.chemin !== "" && s.chemin === cheminSupport(opportuniteId, s.id, "image"));
  bons.sort((a, b) => String(b.genere_le || "").localeCompare(String(a.genere_le || "")));
  return bons[0] || null;
}

/** Empreinte courte (FNV-1a 32 bits) : change quand le fichier change, sans exposer d'identifiant. */
const empreinteCourte = (s) => {
  let h = 0x811c9dc5;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
};

/** Adresse absolue de l'image d'aperçu (`origine` = https://hôte). Vide si le jeton ou l'origine est invalide. */
export function urlImageApercu(origine, jeton, support) {
  const o = String(origine || "").replace(/\/+$/, "");
  if (!jetonValide(jeton) || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)) return "";
  const v = support?.id ? `&v=${empreinteCourte(support.id)}` : "";
  return `${o}/api/opportunite-publique?jeton=${jeton}&image=${PARAM_IMAGE_APERCU}${v}`;
}

/** Le fichier lu est-il bien un PNG ? (signature des 8 premiers octets) */
export const estPng = (octets) => !!octets && octets.length > 8
  && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => octets[i] === b);

/** État de l'aperçu de lien, pour l'écran collaborateur (même choix que le serveur). */
export function etatApercuLien(supports, { opportuniteId, versionCouranteId } = {}) {
  const s = choisirSupportApercu(supports, { opportuniteId, versionCouranteId });
  return s
    ? { paysage: true, texte: "Aperçu du lien : image paysage" }
    : { paysage: false, texte: "Aperçu du lien : photo principale — générez l'image Paysage pour un aperçu aux couleurs Profero" };
}

/**
 * Balises <meta> de l'aperçu (WhatsApp, Facebook, LinkedIn, X). Valeurs échappées.
 * `urlApercu` (tâche 2 réseaux) : adresse de l'image paysage figée ; absente → photo principale.
 */
export function balisesOpenGraph(rep, { urlPage = "", urlApercu = "" } = {}) {
  const paysage = typeof urlApercu === "string" && /^https:\/\//.test(urlApercu) ? urlApercu : "";
  // Tâche P2c : image d'aperçu = rendu (photo principale, ou fond de l'image paysage) → mention écrite en tête.
  const { titre, description } = textesApercu(rep, { projection: apercuMontreProjection(rep, { paysage: !!paysage }) });
  // Tâche P2b : la photo principale, même un visuel de projection. Son fichier (copie de
  // l'opportunité) porte la mention dessinée dans l'image (photosSupabase.js, bandeau en bas).
  const image = paysage || (rep?.photos || []).find((p) => p.principale)?.url || "";
  const dimensions = paysage ? [
    `<meta property="og:image:type" content="image/png">`,
    `<meta property="og:image:width" content="${FORMAT_APERCU.largeur}">`,
    `<meta property="og:image:height" content="${FORMAT_APERCU.hauteur}">`,
  ] : [];
  const m = [
    `<title>${esc(titre)}</title>`,
    `<meta name="robots" content="noindex, nofollow">`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Profero Invest">`,
    `<meta property="og:title" content="${esc(titre)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    ...(urlPage ? [`<meta property="og:url" content="${esc(urlPage)}">`] : []),
    ...(image ? [`<meta property="og:image" content="${esc(image)}">`, ...dimensions, `<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:image" content="${esc(image)}">`] : [`<meta name="twitter:card" content="summary">`]),
    `<meta name="twitter:title" content="${esc(titre)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
  ];
  return m.join("\n    ");
}

/** HTML de l'application avec les balises d'aperçu : remplace le <title> et ajoute les <meta> en fin de <head>. */
export function injecterBalises(htmlApp, balises) {
  const html = String(htmlApp || "");
  if (!/<\/head>/i.test(html)) return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">${balises}</head><body></body></html>`;
  return html.replace(/<title>[\s\S]*?<\/title>/i, "").replace(/<\/head>/i, () => `    ${balises}\n  </head>`);
}

/** Adresse publique de la page : `{origine}/o/{jeton}` (origine sans barre finale). */
export const lienPublic = (origine, jeton) => (jetonValide(jeton) ? `${String(origine || "").replace(/\/+$/, "")}/o/${jeton}` : "");
