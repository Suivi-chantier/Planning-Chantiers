// src/Portail/apercuVue.mjs — logique PURE de l'aperçu « Voir comme le client » (bureau, admin).
//
// La fonction de base portail_apercu_client(p_client_id) (réservée aux administrateurs) lit les
// MÊMES vues portail_* et fonctions que l'écran du client, sous l'identité du compte portail du
// client. Ce module transforme sa réponse ({ data, error } de supabase-js) en propriétés de
// l'écran du client (EspaceClientEcran), exactement comme PortailClient.jsx, MonDossier.jsx et
// MesPieces.jsx le font pour le client : mêmes sections, même etatSection().
// Aucun accès Supabase, aucune horloge, aucun effet de bord.
import { etatSection } from "./portailVue.mjs";

// « conseiller » : carte « Votre conseiller » (vue portail_conseiller) ; « recherche » : carte « Votre
// recherche » (vue portail_recherche, tâche 7) ; « biens » : carte « Les biens sélectionnés pour vous »
// (vue portail_biens, tâche 8). Absente de la réponse (fonction pas encore à jour) = erreur affichée,
// jamais « aucun conseiller », « aucun critère » ni « aucun bien ».
const SECTIONS = ["dossiers", "etapes", "taches", "documents", "evenements", "conseiller", "recherche", "propositions", "biens"];

/**
 * @param reponse  { data, error } de supabase.rpc("portail_apercu_client", { p_client_id }).
 * @returns { etat: "erreur", refuse, message }      lecture impossible (jamais présentée comme « rien »)
 *        | { etat: "sans_compte" }                   le client n'a pas d'accès actif : il ne voit rien
 *        | { etat: "pret", espace, infos, pieces }   propriétés d'EspaceClientEcran
 */
export function propsApercu(reponse) {
  if (!reponse || reponse.error || !reponse.data || typeof reponse.data !== "object") {
    const code = reponse?.error?.code;
    return { etat: "erreur", refuse: code === "42501", message: reponse?.error?.message || "réponse vide" };
  }
  const d = reponse.data;
  if (d.compte_portail !== true) return { etat: "sans_compte" };
  const espace = { client: d.client ?? null };
  for (const s of SECTIONS) espace[s] = etatSection({ data: d[s], error: Array.isArray(d[s]) ? null : { message: `${s} illisible` } });
  // « memorandums » (tâche 9b) : mémorandums figés des propositions, lus par memorandumVue.mjs comme pour le client.
  // Absent de la réponse (fonction pas encore à jour) : « mémorandum non disponible » ; présent mais illisible : erreur.
  espace.memorandums = !("memorandums" in d) ? null : Array.isArray(d.memorandums) ? d.memorandums : { error: { message: "memorandums illisible" } };
  // « messages » (tâche 12) : fil de messages du client, en lecture seule. Absent de la réponse (fonction pas encore à
  // jour) : « la messagerie arrive très bientôt », comme pour le client ; présent mais illisible : erreur.
  espace.messages = !("messages" in d) ? { etat: "indisponible", lignes: [] }
    : etatSection({ data: d.messages, error: Array.isArray(d.messages) ? null : { message: "messages illisible" } });
  const reponses = Array.isArray(d.reponses) ? d.reponses : null;
  const infos = reponses
    ? { etat: "pret", reponses: Object.fromEntries(reponses.map((x) => [x.section, x])), connu: d.donnees_dossier || {}, telephone: d.client?.telephone || "" }
    : { etat: "erreur" };
  const pieces = Array.isArray(d.pieces_demandees) && Array.isArray(d.depots)
    ? { etat: "pret", demandees: d.pieces_demandees, depots: d.depots }
    : { etat: "erreur" };
  return { etat: "pret", espace, infos, pieces };
}

/** Bandeau de l'aperçu : prénom du client (sinon nom, sinon « ce client »). */
export function bandeauApercu(client) {
  const qui = String(client?.prenom || "").trim() || String(client?.nom || "").trim() || "ce client";
  return `Aperçu — vous voyez l'écran de ${qui} tel qu'il le voit ; lecture seule`;
}

/** Seuls les administrateurs voient le bouton (la base refuse de toute façon les autres rôles). */
export const peutVoirCommeClient = (profil) => profil?.role === "admin";
