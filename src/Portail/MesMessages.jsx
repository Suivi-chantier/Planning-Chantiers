// src/Portail/MesMessages.jsx — ÉCRITURE du fil de messages par le client (tâche 12 du projet portail-client-invest).
// Deux actions, chacune par une fonction de la base appelée avec le jeton du client (la base retrouve elle-même le
// client connecté : aucun identifiant de client n'est envoyé) :
//   - envoyerMessage(texte) : portail_envoyer_message — la base contrôle le texte (vide, longueur, balise, caractère
//     invisible, e-mail, lien), la limite de 30 messages par heure, et n'écrit que dans le fil du client ;
//   - marquerMessagesLus() : portail_marquer_messages_lus — messages du conseiller vus par le client.
// Aucun accès direct aux tables. L'affichage est dans MessagesEcran.jsx (aucun appel à la base), jamais rendu avec
// ces actions dans l'aperçu admin.
import { useMemo } from "react";
import { supabase } from "../supabase";

/** @param recharger  relit le fil après un message enregistré (état lu dans la base). */
export function useMesMessages(recharger) {
  return useMemo(() => ({
    envoyerMessage: async (texte) => {
      const { error } = await supabase.rpc("portail_envoyer_message", { p_texte: texte });
      if (error) return { ok: false, erreur: error };
      if (typeof recharger === "function") await recharger();
      return { ok: true };
    },
    marquerMessagesLus: async () => {
      const { error } = await supabase.rpc("portail_marquer_messages_lus");
      return { ok: !error, erreur: error || null };
    },
  }), [recharger]);
}
