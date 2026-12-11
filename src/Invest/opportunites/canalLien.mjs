// src/Invest/opportunites/canalLien.mjs — lien de la page publique décliné par
// réseau et provenance d'une demande « Je suis intéressé » (projet
// « Opportunités — réseaux sociaux », tâche 7).
//
// Le lien publié sur un réseau porte `?c=<canal>` (ex. /o/<jeton>?c=linkedin).
// La page publique lit ce paramètre, la route serveur le REVALIDE contre la même
// liste fermée et l'enregistre sur la demande (colonne
// invest_opportunite_demandes.canal, contrainte
// invest_opportunite_demandes_canal_check). Valeur absente, inconnue ou mal
// formée → « page » (lien simple) : jamais d'erreur pour ça, jamais deviné.
//
// Identifiants : les MÊMES que les canaux de registre.mjs (CANAUX) et que les
// textes par réseau (textesReseaux.mjs) ; « page » est celui des intérêts
// arrivés par la page (interets.mjs). Pas de TikTok (hors périmètre).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord, aucun
// import (il est aussi chargé par la page publique). Façade : `canalLien.js`.

/** Provenance par défaut : lien simple, sans paramètre (et toutes les demandes antérieures). */
export const CANAL_PAGE = "page";
/**
 * Tâche 9 réseaux : la provenance des demandes est suivie depuis la mise en ligne
 * de la tâche 7 (migration du 11/12/2026). Avant, toutes les demandes valent
 * « page » par défaut : on ne sait pas de quel réseau elles venaient.
 */
export const DATE_SUIVI_PROVENANCE = "2026-12-11";
export const TEXTE_SUIVI_PROVENANCE = "Provenance suivie depuis le 11/12/2026";
/** Nom du paramètre d'URL. */
export const PARAM_CANAL = "c";
/** Réseaux qui ont leur propre lien, dans l'ordre d'affichage. */
export const CANAUX_LIEN = Object.freeze(["linkedin", "facebook", "instagram", "whatsapp", "email"]);
/** Liste fermée des provenances d'une demande = contrainte en base. */
export const CANAUX_DEMANDE = Object.freeze([CANAL_PAGE, ...CANAUX_LIEN]);
/** Libellés (mêmes que LIBELLES_CANAUX de registre.mjs pour les réseaux). */
export const LIBELLES_CANAUX_DEMANDE = Object.freeze({
  page: "Page", linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp", email: "E-mail",
});

/**
 * Canal reconnu, sinon « page ». Tolère les majuscules et les espaces autour
 * (lien retapé à la main) ; tout le reste (type, longueur, valeur inconnue) → « page ».
 */
export function canalValide(valeur) {
  if (typeof valeur !== "string" || valeur.length > 30) return CANAL_PAGE;
  const v = valeur.trim().toLowerCase();
  return CANAUX_LIEN.includes(v) ? v : CANAL_PAGE;
}

/** Canal lu dans la partie « ?… » d'une adresse (`window.location.search`). */
export function canalDepuisRecherche(recherche) {
  if (typeof recherche !== "string" || !recherche) return CANAL_PAGE;
  try { return canalValide(new URLSearchParams(recherche).get(PARAM_CANAL)); } catch { return CANAL_PAGE; }
}

/** Libellé de la provenance d'une demande ; colonne absente ou vide (demande antérieure) → « Page ». */
export const libelleCanalDemande = (canal) => LIBELLES_CANAUX_DEMANDE[canalValide(canal)];

/**
 * Provenance affichée pour une ligne de « Demandes reçues ». Colonne `canal`
 * présente : son libellé (les demandes antérieures valent « page » → « Page »).
 * Colonne absente de la ligne (migration pas encore appliquée) : on ne sait pas,
 * et on le dit — « Page (provenance non suivie) ».
 */
export function provenanceDemande(ligne) {
  if (!ligne || typeof ligne !== "object" || !("canal" in ligne)) return `${LIBELLES_CANAUX_DEMANDE.page} (provenance non suivie)`;
  return libelleCanalDemande(ligne.canal);
}

/** Lien de la page pour un réseau ; canal inconnu ou « page » → lien simple. Lien de base vide → "". */
export function lienParCanal(lienBase, canal) {
  const base = typeof lienBase === "string" ? lienBase.trim() : "";
  if (!base) return "";
  return CANAUX_LIEN.includes(canal) ? `${base}?${PARAM_CANAL}=${canal}` : base;
}

/** Lien simple puis un lien par réseau : [{ canal, libelle, lien }]. */
export function liensParCanal(lienBase) {
  if (!lienPlein(lienBase)) return [];
  return [
    { canal: CANAL_PAGE, libelle: "Lien simple", lien: lienParCanal(lienBase, CANAL_PAGE) },
    ...CANAUX_LIEN.map((c) => ({ canal: c, libelle: LIBELLES_CANAUX_DEMANDE[c], lien: lienParCanal(lienBase, c) })),
  ];
}
const lienPlein = (l) => typeof l === "string" && l.trim() !== "";

/**
 * Canal du lien à écrire dans le texte d'un réseau (textesReseaux.mjs) :
 * LinkedIn, Facebook, WhatsApp, e-mail. Instagram et story : null (aucun lien,
 * rien n'est cliquable dans une légende).
 */
export function canalDuTexte(reseau) {
  return ["linkedin", "facebook", "whatsapp", "email"].includes(reseau) ? reseau : null;
}
