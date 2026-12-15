// src/Invest/prospectionSources.mjs — Sources et champs obligatoires d'un prospect (module pur).
//
// Deux règles de la page Prospection (la règle 1 vaut aussi pour la fiche
// client du CRM Clients, qui a sa propre liste : voir SOURCES_CLIENT_PROPOSEES) :
//   1. Sources proposées : les sources arrêtées (Fluidify, prestataire arrêté
//      en décembre 2026) ne sont plus proposées pour un nouveau prospect. Une
//      fiche qui porte déjà une telle source (ou toute autre valeur hors liste,
//      venue d'un import par exemple) la garde, affichée et sélectionnée :
//      jamais effacée en silence.
//   2. Création : conseiller (responsable) et source obligatoires pour un
//      nouveau prospect. La modification d'une fiche existante et l'import en
//      masse ne passent pas par ce contrôle.
//
// Aucun accès Supabase, aucune horloge. Façade front : prospectionSources.js.

/** Sources proposées pour un nouveau prospect ("" = pas encore choisie). */
export const SOURCES_PROPOSEES = [
  "",
  "Site internet",
  "Recommandation",
  "Instagram",
  "LinkedIn",
  "Congrès UPI",
  "Partenaire",
  "Bouche-à-oreille",
  "Prospection directe",
  // Passerelles Invest ↔ Rénovation (lot 1) : prospect créé par « Proposer à Invest » depuis une fiche client Rénovation.
  "Client Rénovation",
  "Autre",
];

/** Sources qui ne sont plus proposées (l'historique reste consultable). */
export const SOURCES_ARRETEES = ["Fluidify"];

/** Liste déroulante de source pour une fiche : la liste proposée, plus la source actuelle si elle n'y figure pas. */
export function sourcesPourFiche(sourceActuelle) {
  const actuelle = String(sourceActuelle ?? "");
  if (!actuelle.trim() || SOURCES_PROPOSEES.includes(actuelle)) return [...SOURCES_PROPOSEES];
  return [...SOURCES_PROPOSEES, actuelle];
}

/** Sources proposées pour un nouveau client du CRM Clients (Fluidify retiré, décembre 2026). */
export const SOURCES_CLIENT_PROPOSEES = ["Réseau personnel", "Cold calling", "Autre"];

/** Liste déroulante de source d'une fiche client : la liste proposée, plus la source actuelle si elle n'y figure pas. */
export function sourcesClientPourFiche(sourceActuelle) {
  const actuelle = String(sourceActuelle ?? "");
  if (!actuelle.trim() || SOURCES_CLIENT_PROPOSEES.includes(actuelle)) return [...SOURCES_CLIENT_PROPOSEES];
  return [...SOURCES_CLIENT_PROPOSEES, actuelle];
}

/**
 * Liste du filtre « source » du CRM Clients : sources proposées, sources
 * arrêtées (pour retrouver les anciens clients Fluidify) et toute source déjà
 * portée par un client. Sans doublon, ordre conservé.
 */
export function sourcesClientPourFiltre(sourcesExistantes = []) {
  const vues = (sourcesExistantes || []).map((s) => String(s ?? "")).filter((s) => s.trim());
  return [...new Set([...SOURCES_CLIENT_PROPOSEES, ...SOURCES_ARRETEES, ...vues])];
}

/** Vrai si la source fait partie des sources arrêtées (casse et espaces ignorés). */
export function estSourceArretee(source) {
  const s = String(source || "").trim().toLowerCase();
  return !!s && SOURCES_ARRETEES.some((x) => s.includes(x.toLowerCase()));
}

/**
 * Contrôle d'un nouveau prospect saisi à la main : conseiller et source exigés.
 * Renvoie { ok, erreur }. L'erreur dit quel champ remplir et dans quel bloc.
 */
export function validerCreation({ responsable, source } = {}) {
  const manque = [];
  if (!String(responsable || "").trim()) manque.push("le conseiller / responsable");
  if (!String(source || "").trim()) manque.push("la source");
  if (!manque.length) return { ok: true, erreur: null };
  return {
    ok: false,
    erreur: `Pour créer un prospect, indique ${manque.join(" et ")} (bloc « Identité & contact » de la fiche).`,
  };
}
