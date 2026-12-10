// src/Invest/opportunites/supports/hashtagsReseaux.mjs — bibliothèque de
// hashtags des textes de publication (projet « Opportunités — réseaux
// sociaux », tâche 5 ; décision de Matthieu du 09/12/2026 : « liste fixe de
// hashtags réglée par l'admin », pas de hashtags libres par opportunité).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `hashtagsReseaux.js`.
//
// Stockage : `planning_config`, clé « opportunites_hashtags » (table de
// configuration clé / valeur déjà en place, mêmes droits que les autres
// réglages des modèles : aucune migration, aucune policy nouvelle) :
//   {
//     liste: ["#investissementimmobilier", …],  // liste commune, dans l'ordre de priorité
//     ville: true,                              // ajouter la ville de l'opportunité (#SabléSurSarthe)
//     max: { linkedin: 5, facebook: 3, instagram: 15 },  // nombre maximal par réseau
//   }
// Clé absente ou illisible : valeurs par défaut ci-dessous.
//
// Règles :
//  - un hashtag commence par « # », sans espace, uniquement lettres (accents
//    compris), chiffres et « _ », au moins une lettre ; 60 caractères au plus ;
//  - doublons écartés sans tenir compte de la casse ;
//  - AUCUN hashtag n'est fabriqué à partir du titre, de l'accroche ou d'un
//    texte libre de l'opportunité : seule la liste réglée est utilisée, plus,
//    si l'administrateur l'a activée, la ville publique de la version (donnée
//    déjà publiée sur tous les supports, absente si la localisation est retirée) ;
//  - la ville passe en premier (le hashtag le plus distinctif), puis la liste
//    dans l'ordre réglé, jusqu'au nombre maximal du réseau.

import { majusculesCommune } from "./lieuPublic.mjs";

export const CLE_HASHTAGS = "opportunites_hashtags";
/** Date du relevé des usages conseillés par réseau (nombre de hashtags). */
export const RELEVE_HASHTAGS = "10/12/2026";
export const HASHTAGS_LISTE_MAX = 30;
export const HASHTAG_LONGUEUR_MAX = 60;

/**
 * Liste par défaut (choix de Claude, à ajuster par l'administrateur) : thèmes
 * génériques de l'investissement locatif, plus la marque. Aucun nom de ville
 * en dur : la ville vient de l'opportunité (option « ville »).
 */
export const HASHTAGS_DEFAUT = Object.freeze([
  "#investissementimmobilier", "#immobilier", "#rendementlocatif", "#investissementlocatif", "#ProferoInvest",
  "#immeublederapport", "#cashflow", "#patrimoine",
]);

/**
 * Réseaux qui portent des hashtags : bornes et valeur par défaut du nombre
 * maximal (relevé du 10/12/2026) — LinkedIn 3 à 5 conseillés ; Facebook 0 à 3
 * (les hashtags y portent peu) ; Instagram jusqu'à ~15 utiles, 30 au plus
 * (au-delà Instagram refuse la publication). Story, WhatsApp, e-mail : aucun.
 */
export const HASHTAGS_PAR_RESEAU = Object.freeze({
  linkedin: Object.freeze({ libelle: "LinkedIn", min: 0, max: 5, defaut: 5, conseil: "3 à 5 conseillés" }),
  facebook: Object.freeze({ libelle: "Facebook", min: 0, max: 3, defaut: 3, conseil: "0 à 3 conseillés" }),
  instagram: Object.freeze({ libelle: "Instagram", min: 0, max: 30, defaut: 15, conseil: "jusqu'à 15 conseillés, 30 au plus" }),
});

const RE_HASHTAG = /^#[\p{L}\p{N}_]+$/u;
const txt = (v) => (typeof v === "string" ? v.trim() : "");
const cle = (h) => h.toLowerCase();

/** Raison du refus d'un hashtag, ou null s'il est valable. */
export function erreurHashtag(h) {
  const t = txt(h);
  if (!t) return "vide";
  if (!t.startsWith("#")) return "doit commencer par #";
  if (/\s/.test(t)) return "sans espace";
  if (t.length > HASHTAG_LONGUEUR_MAX) return `${HASHTAG_LONGUEUR_MAX} caractères au plus`;
  if (!RE_HASHTAG.test(t)) return "lettres, chiffres et _ seulement (pas de tiret, de point ni de ponctuation)";
  if (!/\p{L}/u.test(t)) return "au moins une lettre";
  return null;
}
export const hashtagValide = (h) => erreurHashtag(h) === null;

/** Découpe une saisie libre (espaces, virgules, retours à la ligne) en hashtags bruts. */
export const decouperSaisieHashtags = (saisie) => (typeof saisie === "string" ? saisie.split(/[\s,;]+/).map(txt).filter(Boolean) : []);

/** Liste propre : valables seulement, sans doublon (casse ignorée), 30 au plus. */
export function listeHashtagsPropre(liste) {
  const vus = new Set();
  const sortie = [];
  for (const h of Array.isArray(liste) ? liste : []) {
    const t = txt(h);
    if (!hashtagValide(t) || vus.has(cle(t))) continue;
    vus.add(cle(t));
    sortie.push(t);
  }
  return sortie.slice(0, HASHTAGS_LISTE_MAX);
}

export const hashtagsParDefaut = () => ({
  liste: [...HASHTAGS_DEFAUT],
  ville: true,
  max: Object.fromEntries(Object.entries(HASHTAGS_PAR_RESEAU).map(([id, r]) => [id, r.defaut])),
});

const borne = (v, r) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= r.min && n <= r.max ? n : r.defaut;
};

/** Valeur enregistrée (ou absente) → réglage complet et sûr. Liste absente → liste par défaut ; liste vide enregistrée → aucun hashtag. */
export function normaliserHashtags(brut) {
  const d = hashtagsParDefaut();
  const b = brut && typeof brut === "object" && !Array.isArray(brut) ? brut : null;
  if (!b) return d;
  const m = b.max && typeof b.max === "object" ? b.max : {};
  return {
    liste: Array.isArray(b.liste) ? listeHashtagsPropre(b.liste) : d.liste,
    ville: typeof b.ville === "boolean" ? b.ville : d.ville,
    max: Object.fromEntries(Object.entries(HASHTAGS_PAR_RESEAU).map(([id, r]) => [id, borne(m[id], r)])),
  };
}

/** Contrôle une saisie avant enregistrement : { ok, erreurs, valeur }. `liste` : tableau ou texte libre. */
export function validerHashtags(saisie) {
  const s = saisie && typeof saisie === "object" ? saisie : {};
  const brutes = Array.isArray(s.liste) ? s.liste.map(txt).filter(Boolean) : decouperSaisieHashtags(s.liste);
  const erreurs = [];
  for (const h of brutes) {
    const e = erreurHashtag(h);
    if (e) erreurs.push(`« ${h} » : ${e}.`);
  }
  const vus = new Set();
  for (const h of brutes) {
    if (vus.has(cle(h))) { erreurs.push(`« ${h} » est en double.`); break; }
    vus.add(cle(h));
  }
  if (brutes.length > HASHTAGS_LISTE_MAX) erreurs.push(`${HASHTAGS_LISTE_MAX} hashtags au plus.`);
  const m = s.max && typeof s.max === "object" ? s.max : {};
  for (const [id, r] of Object.entries(HASHTAGS_PAR_RESEAU)) {
    const n = Number(m[id]);
    if (!Number.isInteger(n) || n < r.min || n > r.max) erreurs.push(`${r.libelle} : nombre maximal de hashtags entre ${r.min} et ${r.max}.`);
  }
  if (erreurs.length) return { ok: false, erreurs, valeur: null };
  return { ok: true, erreurs: [], valeur: normaliserHashtags({ liste: brutes, ville: s.ville === true, max: m }) };
}

/** Lecture d'une ligne planning_config : { error, data } → réglage (défaut si absent ou illisible). */
export function lireHashtagsPlanningConfig(error, data) {
  if (error || !data) return { ...hashtagsParDefaut(), disponible: !error };
  return { ...normaliserHashtags(data.value), disponible: true };
}

/**
 * Hashtag de la ville publique (« Sablé-sur-sarthe » → « #SabléSurSarthe ») :
 * majuscules des communes (`majusculesCommune`), chaque élément en capitale,
 * séparateurs retirés. "" si la ville est absente ou ne donne pas un hashtag valable.
 */
export function hashtagVille(ville) {
  const v = majusculesCommune(ville);
  if (!v) return "";
  const corps = v.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join("");
  const h = `#${corps}`;
  return hashtagValide(h) ? h : "";
}

/**
 * Hashtags d'un réseau pour une opportunité : ville publique (si activée et
 * publiée), puis la liste réglée, sans doublon, tronqués au maximum du réseau.
 * Réseau sans hashtags (story, WhatsApp, e-mail) : [].
 * @param {object} reglage  réglage normalisé ou brut
 * @param {string} reseau
 * @param {object} [pub]    données publiques (seules `ville` et `localisation` sont lues)
 */
export function hashtagsPour(reglage, reseau, pub = null) {
  const r = HASHTAGS_PAR_RESEAU[reseau];
  if (!r) return [];
  const n = normaliserHashtags(reglage);
  const max = n.max[reseau];
  const ville = n.ville && pub && pub.localisation !== null ? hashtagVille(pub.ville) : "";
  return listeHashtagsPropre([ville, ...n.liste].filter(Boolean)).slice(0, max);
}
