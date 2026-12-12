// src/SousTraitant/routageSousTraitant.js — à la connexion, où va un compte externe ?
// (projet « Chantiers sous-traités », tâche 12).
//
// Seule question posée à la base : sous_traitant_moi(). Elle n'est posée que pour
// un jeton étiqueté « client_invest » (client du portail OU sous-traitant) : un
// collaborateur ne passe jamais par ici et son parcours ne change pas.
// La décision elle-même est dans le module pur espaceSousTraitantVue.mjs.
import { supabase } from "../supabase";
import { populationDuJeton } from "../Portail/portailVue.mjs";
import { estCompteExterne, lectureSousTraitantMoi, destinationCompte } from "./espaceSousTraitantVue.mjs";

/**
 * @returns null (collaborateur : rien ne change) | "/espace-sous-traitant" | "/espace-client" | "indetermine"
 */
export async function destinationExterne(session) {
  const population = populationDuJeton(session?.access_token);
  if (!estCompteExterne(population)) return null;
  let reponse;
  try { reponse = await supabase.rpc("sous_traitant_moi"); } catch { reponse = null; }
  return destinationCompte(population, lectureSousTraitantMoi(reponse));
}
