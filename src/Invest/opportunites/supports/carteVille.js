export * from "./carteVille.mjs";

/**
 * Clé Google Maps du navigateur : celle de la carte du Stock de biens
 * (`VITE_GOOGLE_MAPS_API_KEY`), sinon celle de Rénovation (`VITE_GOOGLE_MAPS_KEY`).
 * Vide si aucune n'est configurée : les supports s'affichent alors sans carte.
 */
export function cleGoogleMapsNavigateur() {
  const env = (typeof import.meta !== "undefined" && import.meta.env) || {};
  const cle = env.VITE_GOOGLE_MAPS_API_KEY || env.VITE_GOOGLE_MAPS_KEY || "";
  return typeof cle === "string" ? cle.trim() : "";
}
