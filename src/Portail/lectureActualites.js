// src/Portail/lectureActualites.js — LECTURE SEULE de la rubrique « Actualités immobilières » (tâche 17 du projet
// portail-client-invest), partagée par l'espace du client (PortailClient.jsx) et l'aperçu « Voir comme le client »
// du bureau (ApercuClient.jsx).
//
// Une seule fonction de la base, portail_actualites, qui ne fait que lire : articles du quotidien au statut
// « valide » seulement, colonnes publiables seulement, et pour un client seulement si l'interrupteur
// « portail_actualites_clients » est ouvert. Aucun identifiant n'est envoyé : la base reconnaît elle-même le client
// connecté, ou l'administrateur pour l'aperçu (p_apercu, refusé à tout autre). Rend { data, error } tel quel :
// la mise en forme et les états sont dans actualitesVue.mjs.
import { supabase } from "../supabase";

export async function lireActualites({ apercu = false } = {}) {
  const { data, error } = await supabase.rpc("portail_actualites", apercu ? { p_apercu: true } : {});
  return { data, error };
}
