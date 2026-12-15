// src/Invest/opportunites/supports/carteVille.mjs — carte Google de la VILLE
// d'une opportunité (tâche 3c réseaux, décision de Matthieu du 09/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucune lecture de variable
// d'environnement (la clé arrive en paramètre). Façade front : `carteVille.js`.
//
// RÈGLE DE CONFIDENTIALITÉ : la carte est construite à partir du SEUL texte
// public `ville` (+ « France »). Jamais la latitude, la longitude, l'adresse ni
// le code postal du bien : ils révéleraient l'emplacement exact. La fonction ne
// reçoit d'ailleurs qu'une chaîne, jamais le bien.
//
// Image Google Maps Static API : la France entière (zoom 5, centrée sur
// « France ») avec un marqueur or sur la ville. L'image n'est jamais rognée :
// le logo et l'attribution Google restent visibles.
// Page publique (tâche 3n réseaux, défaut vu le 15/12/2026 sur iPhone) : à zoom 5,
// l'image large de la page (600 px) montrait une bonne partie de l'Europe et la
// ville n'y était qu'un point. Option `echelle: "commune"` : carte centrée sur
// la ville elle-même (toujours son seul nom, jamais l'adresse ni des
// coordonnées), zoom ZOOM_COMMUNE, routes visibles pour reconnaître la commune.
// Les supports imprimables gardent la vue France (échelle par défaut).
// Repli : pas de clé, pas de ville ou ville invalide → aucune carte (chaîne
// vide), l'espace reste comme avant. Image qui ne charge pas → retirée
// (`onerror`), sans message à l'écran.

export const HOTE_CARTE = "https://maps.googleapis.com/maps/api/staticmap";
export const COULEUR_MARQUEUR = "0xD6A84C"; // or Profero
export const ZOOM_CARTE = 5;
/** Zoom de la carte centrée sur la commune (page publique) : la ville et ses abords (une quinzaine de km de large). */
export const ZOOM_COMMUNE = 12;
export const ECHELLES_CARTE = Object.freeze(["france", "commune"]);
export const TAILLE_MAX = 640; // limite de l'API (avant scale=2)
// Largeur minimale demandée à Google (tâche 3h réseaux, défaut vu à la démonstration du
// 10/12/2026) : à 320 px, Google dessine son logo (en bas à gauche) PAR-DESSUS le début de
// l'attribution « Map data © … » (en bas à droite), qu'on lisait « lap data ». En dessous de
// 400 px de large, la largeur demandée est relevée ; l'image est ensuite affichée à la
// largeur de sa colonne (réduite, jamais rognée) : logo et attribution restent entiers.
export const LARGEUR_MIN_CARTE = 400;
/** Tailles demandées à Google pour la fiche A (colonne d'environ 316 px) et le mémorandum (environ 352 px). */
export const TAILLE_CARTE_FICHE = Object.freeze({ largeur: 400, hauteur: 300 });
export const TAILLE_CARTE_MEMO = Object.freeze({ largeur: 420, hauteur: 300 });
// Style sobre : ni points d'intérêt, ni transports, ni routes (illisibles à cette échelle).
const STYLES = ["feature:poi|visibility:off", "feature:transit|visibility:off", "feature:road|visibility:off"];
// À l'échelle de la commune, les routes dessinent la ville : seules les adresses de commerces et les transports restent masqués.
const STYLES_COMMUNE = ["feature:poi|visibility:off", "feature:transit|visibility:off"];

/** Ville publiable sur la carte : texte court, sans chiffre (un numéro trahirait une adresse), sans caractère de contrôle. */
export function villeCarte(ville) {
  if (typeof ville !== "string") return "";
  const v = ville.replace(/\s+/g, " ").trim();
  if (!v || v.length > 80) return "";
  if (/[0-9]/.test(v)) return "";
  if (!/^[\p{L}\p{M}' .()-]+$/u.test(v.replace(/[’]/g, "'"))) return "";
  return v;
}

/** Clé Google plausible (lettres, chiffres, - et _), sinon vide. */
export const cleCarteValide = (cle) => (typeof cle === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(cle.trim()) ? cle.trim() : "");

const borne = (n, def) => (Number.isFinite(n) && n > 0 ? Math.min(TAILLE_MAX, Math.round(n)) : def);
const largeurCarte = (n) => Math.max(LARGEUR_MIN_CARTE, borne(n, LARGEUR_MIN_CARTE));

/**
 * URL de l'image Static Maps de la ville, ou "" (repli : pas de carte).
 * @param {string} ville  texte public de la ville (jamais l'adresse ni des coordonnées)
 * @param {object} o      { cle, largeur, hauteur, echelle } — `echelle` : "france" (défaut, supports) ou "commune" (page publique)
 */
export function urlCarteVille(ville, { cle = "", largeur = 320, hauteur = 280, echelle = "france" } = {}) {
  const v = villeCarte(ville);
  const k = cleCarteValide(cle);
  if (!v || !k) return "";
  const lieu = `${v},France`;
  const commune = echelle === "commune";
  const params = [
    ["center", commune ? lieu : "France"],
    ["zoom", String(commune ? ZOOM_COMMUNE : ZOOM_CARTE)],
    ["size", `${largeurCarte(largeur)}x${borne(hauteur, 280)}`],
    ["scale", "2"],
    ["markers", `color:${COULEUR_MARQUEUR}|${lieu}`],
    ...(commune ? STYLES_COMMUNE : STYLES).map((s) => ["style", s]),
    ["language", "fr"],
    ["region", "FR"],
    ["key", k],
  ];
  return `${HOTE_CARTE}?${params.map(([n, val]) => `${n}=${encodeURIComponent(val)}`).join("&")}`;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * Bloc HTML de la carte (pour les supports imprimables) ou "" sans carte.
 * `crossorigin="anonymous"` : l'image peut être convertie pour le PDF sans
 * « salir » la capture ; si elle ne charge pas, le bloc se retire de lui-même.
 * Marqueur `data-carte` : le générateur de PDF la retrouve et peut la retirer.
 */
export function htmlCarteVille(ville, { cle = "", largeur = 320, hauteur = 280 } = {}) {
  const url = urlCarteVille(ville, { cle, largeur, hauteur });
  if (!url) return "";
  const v = villeCarte(ville);
  return `<div class="carte" data-carte="ville"><img src="${esc(url)}" alt="Carte : ${esc(v)}, France" width="${largeurCarte(largeur)}" height="${borne(hauteur, 280)}" crossorigin="anonymous" loading="eager" onerror="var d=this.closest('[data-carte]');if(d)d.remove();"></div>`;
}

/** Feuille de style du bloc (portée `R`) : image entière, jamais rognée ni recouverte (logo et attribution Google visibles). */
export const cssCarteVille = (R) => `
${R} .carte{margin-top:8px;border:1px solid #e4dccb;line-height:0}
${R} .carte img{display:block;width:100%;height:auto;object-fit:contain}
`;
