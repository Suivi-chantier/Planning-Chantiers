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
// référence interne, chemins de stockage, alertes de confidentialité.

import { MENTION_PREVISIONNELLE } from "../ficheClientInvestisseur.mjs";
import { cheminValide } from "./photosOpportunite.mjs";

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
  const photos = liste(c.photos, MAX_PHOTOS_PUBLIQUES)
    .filter((p) => cheminValide(opportuniteId, p?.chemin) && typeof urlsParChemin?.[p.chemin] === "string" && /^https:\/\//.test(urlsParChemin[p.chemin]))
    .map((p, i) => ({ url: urlsParChemin[p.chemin], principale: i === 0 }));
  const mentions = texteSimple(c.mentions, 10).filter((m) => m !== MENTION_PREVISIONNELLE);
  const co = c.coordonnees && typeof c.coordonnees === "object" ? c.coordonnees : {};
  return {
    titre: txt(c.titre, 200),
    accroche: txt(c.accroche, 400),
    description: txt(c.description, 3000),
    strategie: txt(c.strategie, 80),
    ville: txt(c.ville, 120),
    secteur: txt(c.secteur, 120),
    points_forts: texteSimple(c.points_forts, 6),
    risques: texteSimple(c.risques, 10),
    indicateurs: liste(c.indicateurs, 6).map((i) => ({ libelle: txt(i?.libelle, 120), texte: txt(i?.texte, 80), nature: txt(i?.nature, 40) })).filter((i) => i.libelle && i.texte),
    financement: liste(c.financement, 8).map((l) => ({ libelle: txt(l?.libelle, 120), texte: txt(l?.texte, 80), aConfirmer: bool(l?.aConfirmer), nature: txt(l?.nature, 40) })).filter((l) => l.libelle && l.texte),
    logements: liste(c.logements, 30).map((l) => ({ libelle: txt(l?.libelle, 60), type: txt(l?.type, 60), loyer: txt(l?.loyer, 60), aConfirmer: bool(l?.aConfirmer), nature: txt(l?.nature, 40) })).filter((l) => l.libelle),
    photos,
    mentions: [MENTION_PREVISIONNELLE, ...mentions], // la mention prévisionnelle ne se retire pas
    coordonnees: { nom: txt(co.nom, 120), telephone: txt(co.telephone, 40), email: txt(co.email, 160) },
    validite: { jusquau: txt(c.validite?.jusquau, 10) || null },
  };
}

// ─── Aperçu de lien (Open Graph) ─────────────────────────────────────────────
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

/** Titre et description de l'aperçu : ville / secteur seulement, jamais d'adresse. */
export function textesApercu(rep) {
  const lieu = [rep?.ville, rep?.secteur].filter(Boolean).join(" · ");
  const titre = [rep?.titre || "Opportunité d'investissement", lieu].filter(Boolean).join(" — ");
  const description = rep?.accroche || "Opportunité d'investissement immobilier — Profero Invest.";
  return { titre: titre.slice(0, 120), description: description.slice(0, 200) };
}

/** Balises <meta> de l'aperçu (WhatsApp, Facebook, LinkedIn, X). Valeurs échappées. */
export function balisesOpenGraph(rep, { urlPage = "" } = {}) {
  const { titre, description } = textesApercu(rep);
  const image = (rep?.photos || []).find((p) => p.principale)?.url || "";
  const m = [
    `<title>${esc(titre)}</title>`,
    `<meta name="robots" content="noindex, nofollow">`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Profero Invest">`,
    `<meta property="og:title" content="${esc(titre)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    ...(urlPage ? [`<meta property="og:url" content="${esc(urlPage)}">`] : []),
    ...(image ? [`<meta property="og:image" content="${esc(image)}">`, `<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:image" content="${esc(image)}">`] : [`<meta name="twitter:card" content="summary">`]),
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
