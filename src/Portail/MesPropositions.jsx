// src/Portail/MesPropositions.jsx — ÉCRITURE de la réponse du client à une proposition d'investissement (tâche 10 du
// projet portail-client-invest). Une seule action : la fonction de la base portail_repondre_proposition, appelée avec
// le jeton du client (la base retrouve elle-même le client connecté : aucun identifiant de client n'est envoyé).
// La base vérifie la proposition (celle du client, active), le délai de 3 jours, la réponse unique, le motif et le
// message, puis crée la tâche du conseiller. Aucun accès direct aux tables. L'affichage est dans
// ReponsePropositionEcran.jsx (aucun appel à la base), jamais rendu avec cette action dans l'aperçu admin.
import { useMemo } from "react";
import { supabase } from "../supabase";

/** @param recharger  relit la carte des propositions après une réponse enregistrée (état lu dans la base). */
export function useReponsesPropositions(recharger) {
  return useMemo(() => ({
    repondreProposition: async ({ envoiId, reponse, motif = null, texte = null }) => {
      const { error } = await supabase.rpc("portail_repondre_proposition", { p_envoi_id: envoiId, p_reponse: reponse, p_motif: motif, p_texte: texte });
      if (error) return { ok: false, erreur: error };
      if (typeof recharger === "function") await recharger();
      return { ok: true };
    },
  }), [recharger]);
}
