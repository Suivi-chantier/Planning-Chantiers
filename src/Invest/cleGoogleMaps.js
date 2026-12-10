// src/Invest/cleGoogleMaps.js — seule source de la clé Google Maps d'Invest.
//
// Utilisée par la carte du Stock de biens (Biens.jsx) et par la carte de la
// ville des supports d'opportunité (fiche commerciale, mémorandum, page
// publique) via carteVille.js. Le projet Google de cette clé a la facturation.
// Rénovation garde sa propre clé (CarteLocalisation.jsx, VITE_GOOGLE_MAPS_KEY).
//
// Ordre : VITE_GOOGLE_MAPS_API_KEY, puis REACT_APP_GOOGLE_MAPS_API_KEY, puis la
// valeur ci-dessous (reprise telle quelle de Biens.jsx). N'importe rien.

export const CLE_GOOGLE_MAPS_INVEST = (
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_GOOGLE_MAPS_API_KEY)
  || (typeof process !== "undefined" && process.env && process.env.REACT_APP_GOOGLE_MAPS_API_KEY)
  || "AIzaSyB9LLndlvqmpaxGg4zZoZzu5lzQYs4QQRg"
);

/** La clé, sans espaces autour ; chaîne vide si elle n'est pas une chaîne. */
export function cleGoogleMapsInvest() {
  return typeof CLE_GOOGLE_MAPS_INVEST === "string" ? CLE_GOOGLE_MAPS_INVEST.trim() : "";
}
