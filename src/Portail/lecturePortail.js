// src/Portail/lecturePortail.js — lectures SANS ÉCRITURE de la carte « Vos propositions » (tâche 9b), partagées par
// l'espace du client (PortailClient.jsx) et l'aperçu « Voir comme le client » du bureau (ApercuClient.jsx).
//
//   - photos(envoiId) : liens temporaires (30 minutes) des photos présentables d'une proposition, signés par la
//     fonction portail-proposition-photos après contrôle par la base (client propriétaire de l'envoi actif, ou
//     administrateur pour l'aperçu). Jamais un chemin de stockage. Rend { data, error } tel quel : l'écran
//     distingue chargement, erreur, aucune photo et « non disponibles » (memorandumVue.mjs).
//   - memorandum(donnees, { adresse }) : HTML du mémorandum mis en page par le MÊME module que le bureau
//     (supports/memorandum.mjs, option client) à partir des lignes figées : aucun recalcul.
import { supabase } from "../supabase";

async function photos(envoiId) {
  const { data, error } = await supabase.functions.invoke("portail-proposition-photos", { body: { envoiId } });
  return { data, error };
}

async function memorandum(donnees, { adresse = "" } = {}) {
  const { construireHtmlMemorandum } = await import("../Invest/opportunites/supports/memorandum.mjs");
  return construireHtmlMemorandum(donnees, { client: true, adresse });
}

export const LECTURE_PORTAIL = Object.freeze({ photos, memorandum });
