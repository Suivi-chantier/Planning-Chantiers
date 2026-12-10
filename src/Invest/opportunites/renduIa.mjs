// src/Invest/opportunites/renduIa.mjs — essai de rendu « après travaux » généré
// par un service d'images (Google Gemini) à partir d'une photo RÉELLE
// INTÉRIEURE d'une opportunité (projet « Opportunités — réseaux sociaux »,
// tâche P3, décision de Matthieu du 10/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge (la date arrive en
// paramètre), aucun effet de bord. Façade front : `renduIa.js`. Lu aussi par la
// route serveur (api/_lib/renduIaRoute.js) : mêmes règles des deux côtés.
//
// Règles :
//  - réservé au rôle admin (et super_admin) ; refusé aussi côté serveur ;
//  - proposé seulement sur une photo RÉELLE déjà retenue, jamais sur un rendu ;
//  - confirmation obligatoire « Photo intérieure, sans façade, sans personne ni
//    plaque/adresse visible » : aucune photo extérieure ne doit partir ;
//  - style choisi dans une liste fixe ; consigne libre courte (facultative) ;
//  - coût estimé affiché AVANT l'envoi (TARIF_RENDU_IA, relevé du 10/12/2026) ;
//  - un rendu gardé est un « Visuel de projection » comme un import (dossier
//    `projections/`, nature `projection`, mention incrustée), qui peut être
//    désigné photo principale (tâche P2b), avec une note `generation` (service, modèle, style, date)
//    qui ne sort jamais dans les données publiques (liste blanche).
import { estProjection } from "./natureVisuel.mjs";

/** Identifiant de la demande auprès de la route `/api/ai` (aiguillage serveur). */
export const TACHE_RENDU_IA = "invest_rendu_apres_travaux";
export const SERVICE_RENDU_IA = "gemini";
export const MODELE_RENDU_IA_DEFAUT = "gemini-nano-banana-3";
export const LIBELLE_BOUTON_RENDU_IA = "Générer un rendu après travaux (essai IA)";

/** Coût par image relevé sur la grille Google le 10/12/2026 (à confirmer avant le premier essai). */
export const TARIF_RENDU_IA = Object.freeze({
  modele: MODELE_RENDU_IA_DEFAUT,
  usd_par_image: 0.034,
  taille: "1K",
  releve_le: "2026-12-10",
  source: "tarif Google à confirmer",
});

/** Texte du coût affiché avant l'envoi. */
export function texteCoutRendu(tarif = TARIF_RENDU_IA) {
  const montant = Number(tarif?.usd_par_image);
  if (!Number.isFinite(montant) || montant <= 0) return "Coût par image inconnu : tarif Google à vérifier avant l'envoi.";
  const [a, m, j] = String(tarif.releve_le || "").split("-");
  const date = a && m && j ? `${j}/${m}/${a}` : "date inconnue";
  return `Coût estimé : ≈ ${montant.toFixed(3).replace(".", ",")} $ par image (${tarif.taille || "1K"}, modèle ${tarif.modele}), relevé le ${date}, ${tarif.source || "tarif Google à confirmer"}.`;
}

export const LIBELLE_CONFIRMATION_RENDU = "Photo intérieure, sans façade, sans personne ni plaque/adresse visible";

/** Styles proposés (liste fixe). `consigne` : ce qui est demandé au service, en anglais simple pour le modèle. */
export const STYLES_RENDU_IA = Object.freeze([
  Object.freeze({ valeur: "sobre_locatif", libelle: "Rénovation sobre locatif", consigne: "a sober, durable rental renovation: light neutral walls, light grey or oak-look laminate or vinyl floor, simple white or light kitchen and bathroom fittings, recessed or simple modern lighting, minimal tasteful furniture" }),
  Object.freeze({ valeur: "bois_clair", libelle: "Chaleureux bois clair", consigne: "a warm Scandinavian-inspired renovation: light natural wood floor and accents, warm white walls, soft textiles, natural materials, warm lighting, cosy but uncluttered furniture" }),
  Object.freeze({ valeur: "contemporain", libelle: "Contemporain", consigne: "a contemporary renovation: clean lines, matte finishes, a restrained palette of white, grey and black with one subtle accent, large-format floor tiles or wide-plank floor, modern lighting, contemporary furniture" }),
]);
export const styleRendu = (valeur) => STYLES_RENDU_IA.find((s) => s.valeur === valeur) || null;

export const CONSIGNE_MAX = 300;
/** Côté le plus long de l'image envoyée (redimensionnée dans le navigateur). */
export const DIMENSION_ENVOI = 1600;
/** Taille maximale de l'image envoyée, en caractères base64 (≈ 2,2 Mo d'image). */
export const TAILLE_MAX_BASE64 = 3_000_000;
export const MIME_ENVOI = "image/jpeg";

export const MESSAGE_CLE_ABSENTE = "Clé Gemini non configurée : l'essai de rendu IA n'est pas disponible (aucun envoi n'a été fait).";
export const MESSAGE_RESERVE_ADMIN = "Réservé à l'administrateur.";
export const MESSAGE_CONFIRMATION = `Cochez « ${LIBELLE_CONFIRMATION_RENDU} » : aucune photo extérieure ne doit être envoyée.`;

const ROLES_RENDU_IA = Object.freeze(["admin", "super_admin"]);
const normaliserRole = (role) => String(role ?? "").trim().toLowerCase().replace(/\s+/g, "_");
/** Le rôle peut-il lancer un rendu IA ? (admin, super_admin) */
export const peutGenererRendu = (role) => ROLES_RENDU_IA.includes(normaliserRole(role));

/**
 * Le bouton est-il proposé sur cette photo ?
 * Entrée : { role, photo, modifiable, places } (places = photos encore ajoutables).
 * Sortie : { ok, raison }. Non admin → pas de bouton du tout (raison donnée pour les contrôles).
 */
export function renduProposable({ role, photo, modifiable, places } = {}) {
  if (!peutGenererRendu(role)) return { ok: false, raison: MESSAGE_RESERVE_ADMIN };
  if (!photo || typeof photo.chemin !== "string" || !photo.chemin) return { ok: false, raison: "Photo introuvable." };
  if (estProjection(photo)) return { ok: false, raison: "Un rendu se génère à partir d'une photo réelle, jamais d'un visuel de projection." };
  if (modifiable !== true) return { ok: false, raison: "La sélection est verrouillée à ce statut." };
  if (!(Number(places) > 0)) return { ok: false, raison: "Plus de place pour un visuel supplémentaire." };
  return { ok: true, raison: null };
}

const nettoyerConsigne = (c) => String(c ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Vérifie une demande (navigateur avant l'envoi, serveur à la réception).
 * Entrée : { style, consigne, confirmation, image_base64?, exigerImage? }.
 * Sortie : { ok, erreurs: [texte], valeurs: { style, consigne } }.
 */
export function verifierDemandeRendu({ style, consigne, confirmation, image_base64, exigerImage = false } = {}) {
  const erreurs = [];
  if (confirmation !== true) erreurs.push(MESSAGE_CONFIRMATION);
  const s = styleRendu(style);
  if (!s) erreurs.push("Choisissez un style dans la liste.");
  const c = nettoyerConsigne(consigne);
  if (c.length > CONSIGNE_MAX) erreurs.push(`Consigne trop longue : ${CONSIGNE_MAX} caractères au plus.`);
  if (exigerImage) {
    const b = typeof image_base64 === "string" ? image_base64 : "";
    if (!b) erreurs.push("Image absente.");
    else if (b.length > TAILLE_MAX_BASE64) erreurs.push("Image trop lourde : elle doit être réduite à 1600 px avant l'envoi.");
    else if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b) || !b.startsWith("/9j/")) erreurs.push("L'image envoyée doit être un JPEG.");
  }
  return { ok: erreurs.length === 0, erreurs, valeurs: { style: s ? s.valeur : null, consigne: c } };
}

/**
 * Consigne envoyée au service d'images : même pièce, même cadrage, mêmes volumes
 * et ouvertures ; seules les finitions changent selon le style ; photoréaliste ;
 * aucun texte, logo ni personne.
 */
export function construirePromptRendu({ style, consigne } = {}) {
  const s = styleRendu(style) || STYLES_RENDU_IA[0];
  const c = nettoyerConsigne(consigne).slice(0, CONSIGNE_MAX);
  return [
    "Edit this interior photo to show the SAME room after renovation works.",
    "Keep exactly the same room, the same camera position, framing, perspective and lens.",
    "Keep the same volumes and openings: windows, doors, load-bearing walls, ceiling height, beams and room layout must stay unchanged, at the same place and size.",
    `Renovate only the finishes (walls, floor, ceiling, lighting, fittings, furniture) in this style: ${s.consigne}.`,
    "Photorealistic result, natural daylight, realistic materials and proportions, like a real estate photograph.",
    "No text, no letters, no logo, no watermark, no signage. No people, no animals. Do not add any exterior view detail that could identify the address.",
    c ? `Additional instruction from the user (apply only if compatible with all rules above): ${c}` : "",
  ].filter(Boolean).join("\n");
}

/** Dimensions de l'image envoyée : côté le plus long ≤ DIMENSION_ENVOI, jamais d'agrandissement. */
export function dimensionsEnvoi(largeur, hauteur, max = DIMENSION_ENVOI) {
  const l = Number(largeur), h = Number(hauteur);
  if (!Number.isFinite(l) || !Number.isFinite(h) || l <= 0 || h <= 0) return null;
  const r = Math.min(max / l, max / h, 1);
  return { largeur: Math.max(1, Math.round(l * r)), hauteur: Math.max(1, Math.round(h * r)) };
}

const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_MODELE = /^[A-Za-z0-9._-]{1,80}$/;

/** Note de traçabilité d'un rendu gardé : { service, modele, style, le }. `le` : date AAAA-MM-JJ passée en paramètre. */
export function noteGeneration({ modele, style, le } = {}) {
  return normaliserGeneration({ service: SERVICE_RENDU_IA, modele, style, le });
}

/** Note `generation` d'une photo, nettoyée ; null si invalide (la clé est alors omise). */
export function normaliserGeneration(g) {
  if (!g || typeof g !== "object") return null;
  if (g.service !== SERVICE_RENDU_IA) return null;
  if (typeof g.modele !== "string" || !RE_MODELE.test(g.modele)) return null;
  if (!styleRendu(g.style)) return null;
  if (typeof g.le !== "string" || !RE_DATE.test(g.le)) return null;
  return { service: g.service, modele: g.modele, style: g.style, le: g.le };
}

/** Nom du fichier du rendu gardé (le dépôt ajoute l'horodatage et range dans `projections/`). */
export const nomFichierRendu = (style) => `rendu-ia-${styleRendu(style)?.valeur || "style"}.jpg`;
