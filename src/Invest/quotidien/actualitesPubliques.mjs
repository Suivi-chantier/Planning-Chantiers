// src/Invest/quotidien/actualitesPubliques.mjs — logique PURE de la source publique des « Actualités »
// du site www.groupe-profero.com (tâche 17b du projet portail-client-invest).
//
// La route serveur (api/_lib/actualitesPubliquesRoute.js, servie par api/opportunite-publique.js?actualites=1)
// lit avec la clé de service, côté serveur seulement :
//   1. l'interrupteur planning_config « site_actualites_public » ;
//   2. SEULEMENT s'il est ouvert, les articles du quotidien au statut « valide » (colonnes COLONNES_LUES).
// Ce module transforme ces lectures en réponse publique (liste blanche). Aucun accès Supabase, aucune horloge,
// aucun effet de bord : les données arrivent en paramètre.
//
// Règles (décision de Matthieu : rien n'est publié sans validation humaine ; page publique = arrêt obligatoire) :
//   - interrupteur FERMÉ par défaut : ouvert seulement si la valeur vaut EXACTEMENT {"visible_public": true}
//     (une seule clé, valeur booléenne vraie). Ligne absente, valeur illisible ou toute autre forme : fermé,
//     et la réponse ne contient aucun article ;
//   - double filet : seul un article au statut « valide » est servi, même si la lecture en renvoyait un autre ;
//   - colonnes publiables seulement, recopiées une par une (jamais l'objet lu tel quel) : jamais
//     decide_par_email, motif_refus, alertes, element_ids, rubriques, valideur_requis, redaction_id, cree_le,
//     ni le statut ; sources réduites à nom / lien (http/https seulement) / date de publication ;
//   - mention « Information générale, ne constitue pas un conseil personnalisé. » imposée sur chaque article ;
//   - une donnée manquante reste visible : source sans lien sûr → lien null (le site écrit « lien indisponible »),
//     sans date → date null (le site écrit « date de publication non indiquée par la source »).

import { MENTION_ACTUALITES, libelleRubrique, lienSourceSur, paragraphes } from "../../Portail/actualitesVue.mjs";

/** Clé planning_config de l'interrupteur du site public (distincte de celle du portail client). */
export const CLE_INTERRUPTEUR_SITE = "site_actualites_public";
/** Mention obligatoire, identique à celle du portail et de la contrainte de la table. */
export const MENTION_PUBLIQUE = MENTION_ACTUALITES;
/** Nombre d'articles servis au plus (les plus récents). */
export const ARTICLES_PUBLICS_MAX = 200;
/** Colonnes lues dans invest_quotidien_articles (statut : seulement pour le double filet, jamais servi). */
export const COLONNES_LUES = "id, edition, sujet, titre, chapo, corps, impact, mention, sources, decide_le, statut";
/** Colonnes qui ne doivent JAMAIS sortir de la base vers le public (contrôlé par verif-actualites-publiques). */
export const COLONNES_PRIVEES = Object.freeze([
  "decide_par_email", "motif_refus", "alertes", "element_ids", "rubriques", "valideur_requis", "redaction_id", "cree_le",
]);

/**
 * Interrupteur du site : ouvert seulement pour EXACTEMENT {"visible_public": true}.
 * @param {unknown} valeur colonne value de planning_config (null/undefined si aucune ligne)
 */
export function interrupteurSiteOuvert(valeur) {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return false;
  const cles = Object.keys(valeur);
  return cles.length === 1 && cles[0] === "visible_public" && valeur.visible_public === true;
}

const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})/;
/** "2026-12-14…" → "2026-12-14" si la date existe au calendrier ; sinon null. */
export function dateIso(v) {
  const m = DATE_ISO.exec(String(v ?? ""));
  if (!m) return null;
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, mo - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === mo - 1 && d.getUTCDate() === j ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Horodatage ISO lisible (decide_le) ou null. Pas d'horloge : on ne fait que relire la valeur. */
function horodatageIso(v) {
  const t = String(v ?? "").trim();
  if (!dateIso(t)) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Texte → morceau d'adresse : minuscules, sans accents, tirets ; 70 caractères au plus, coupé entre deux mots. */
export function slugTexte(texte) {
  const s = String(texte ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u0153\u0152]/g, "oe").replace(/[\u00e6\u00c6]/g, "ae")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (s.length <= 70) return s;
  const coupe = s.slice(0, 71);
  const i = coupe.lastIndexOf("-");
  return (i >= 30 ? coupe.slice(0, i) : s.slice(0, 70)).replace(/-+$/g, "");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Adresse stable d'un article : date d'édition, titre, 8 premiers caractères de l'identifiant (unicité). */
export function slugArticle({ id, edition, titre }) {
  const e = dateIso(edition);
  const i = String(id ?? "");
  if (!e || !UUID.test(i)) return null;
  const t = slugTexte(titre) || "article";
  return `${e}-${t}-${i.slice(0, 8).toLowerCase()}`;
}
/** Forme acceptée d'une adresse d'article (le site refuse toute autre forme avant même de chercher). */
export const FORME_SLUG = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,80}-[0-9a-f]{8}$/;

/** Source publique : nom, lien sûr ou null, date de publication ou null. */
export function sourcePublique(s) {
  const o = s && typeof s === "object" && !Array.isArray(s) ? s : {};
  return {
    nom: String(o.nom ?? "").trim() || "Source",
    lien: lienSourceSur(o.lien),
    date_publication: dateIso(o.date_publication),
  };
}

/**
 * Article publiable (liste blanche), ou null s'il ne doit pas être servi
 * (statut autre que « valide », titre absent, identifiant ou édition illisible).
 */
export function articlePublic(a) {
  if (!a || typeof a !== "object" || a.statut !== "valide") return null;
  const titre = String(a.titre ?? "").trim();
  const slug = slugArticle({ id: a.id, edition: a.edition, titre });
  if (!titre || !slug) return null;
  return {
    slug,
    edition: dateIso(a.edition),
    publie_le: horodatageIso(a.decide_le),
    sujet: typeof a.sujet === "string" && /^[a-z_]{1,40}$/.test(a.sujet) ? a.sujet : null,
    rubrique: libelleRubrique(a.sujet),
    titre,
    chapo: String(a.chapo ?? "").trim(),
    corps: paragraphes(a.corps),
    impact: String(a.impact ?? "").trim(),
    mention: MENTION_PUBLIQUE,
    sources: (Array.isArray(a.sources) ? a.sources : []).filter((s) => s && typeof s === "object").map(sourcePublique),
  };
}

/** Réponse quand l'interrupteur est fermé : aucun article, aucun compte. */
export const reponseFermee = () => ({ ouvert: false, articles: [] });

/**
 * Réponse publique complète.
 * @param {{ reglage: unknown, lignes: unknown }} p  reglage = value de planning_config ; lignes = articles lus
 */
export function reponsePublique({ reglage, lignes } = {}) {
  if (!interrupteurSiteOuvert(reglage)) return reponseFermee();
  const vus = new Set();
  const articles = [];
  for (const l of Array.isArray(lignes) ? lignes : []) {
    const a = articlePublic(l);
    if (!a || vus.has(a.slug)) continue;
    vus.add(a.slug);
    articles.push(a);
    if (articles.length >= ARTICLES_PUBLICS_MAX) break;
  }
  return { ouvert: true, articles };
}
