export * from "./carteVille.mjs";
import { cleGoogleMapsInvest } from "../../cleGoogleMaps.js";

/**
 * Clé Google Maps du navigateur pour la carte de la ville (fiche commerciale,
 * mémorandum, page publique) : la MÊME que la carte du Stock de biens, lue dans
 * le module partagé src/Invest/cleGoogleMaps.js (tâche 3g). La clé Rénovation
 * (`VITE_GOOGLE_MAPS_KEY`) n'est qu'un dernier recours. Vide si aucune n'est
 * configurée : les supports s'affichent alors sans carte.
 */
export function cleGoogleMapsNavigateur() {
  const cle = cleGoogleMapsInvest();
  if (cle) return cle;
  const env = (typeof import.meta !== "undefined" && import.meta.env) || {};
  const repli = env.VITE_GOOGLE_MAPS_KEY || "";
  return typeof repli === "string" ? repli.trim() : "";
}
