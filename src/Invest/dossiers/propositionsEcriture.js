// src/Invest/dossiers/propositionsEcriture.js — SEULE écriture des biens proposés aux clients (invest_propositions),
// partagée par l'onglet « Recherche & biens » de la mission (MissionBiens.jsx) et l'onglet « Biens » de la fiche client
// (OngletBiensFiche.jsx, projet fiche-client-salesforce, tâche 5). Aucune règle ici : les valeurs arrivent préparées
// (valeursStatutProposition, preparerAvisClient, preparerRaisonRefus — ficheBiensVue.mjs ; clicMontrer, valeursMotif —
// biensMontresVue.mjs). Jamais de suppression (pas de .delete()). Les erreurs de la base sont traduites par
// messageErreurProposition (motif exigé pour un bien montré au client et refusé, etc.).
import { supabase } from "../../supabase";
import { VALEUR_PROPOSITION } from "./offre2Vue";
import { messageErreurProposition } from "./biensMontresVue";

const REFUS = "Modification refusée : droits insuffisants.";
const lire = ({ data, error }) => (error ? messageErreurProposition(error) : data && !data.length ? REFUS : null);

/**
 * Met à jour une proposition. Un bien « retenu » à la place d'un autre : l'ancien repasse d'abord « à analyser »
 * (un seul bien principal, il reste dans la recherche).
 * @returns message d'erreur, ou null si tout est enregistré
 */
export async function ecrireProposition({ propositionId, valeurs, retenuPrecedentId = null }) {
  if (!propositionId || !valeurs || !Object.keys(valeurs).length) return "Rien à enregistrer.";
  if (retenuPrecedentId && retenuPrecedentId !== propositionId) {
    const e = lire(await supabase.from("invest_propositions").update({ statut: VALEUR_PROPOSITION.a_analyser }).eq("id", retenuPrecedentId).select("id"));
    if (e) return e;
  }
  return lire(await supabase.from("invest_propositions").update(valeurs).eq("id", propositionId).select("id"));
}

/** Ajoute un bien du Stock à la recherche du client (statut « en analyse »). @returns erreur ou null */
export async function ajouterProposition({ clientId, bienId, jour }) {
  if (!clientId || !bienId) return "Choisissez un bien.";
  return lire(await supabase.from("invest_propositions").insert({ client_id: clientId, bien_id: bienId, statut: VALEUR_PROPOSITION.a_analyser, commentaire: "", lien_dossier: "", date_proposition: jour }).select("id"));
}
