// src/Invest/logoGroupe.mjs — logo du Groupe Profero pour les documents Invest.
//
// Module PUR : aucune horloge, aucun accès extérieur. Le symbole « P » est une
// image haute définition (`public/logos/groupe-profero-symbole.png`) ; les trois
// lignes de texte sont du HTML, donc nettes à toute taille. Tous les styles sont
// en ligne (aucune feuille de style à charger) pour que l'impression, l'export PNG
// (html2canvas) et le PDF figé (html2pdf) rendent la même chose.
//
// Deux variantes : `fonce` (sur fond bleu nuit) et `clair` (sur fond clair).
// Sous HAUTEUR_MIN_COMPLET pixels, les trois lignes seraient illisibles : la
// variante compacte n'affiche que le symbole + « PROFERO GROUPE » sur une ligne.

export const LOGO_SYMBOLE_DEFAUT = "/logos/groupe-profero-symbole.png";
export const HAUTEUR_MIN_COMPLET = 44;
/** Proportions du symbole (241 × 220 px). */
export const RATIO_SYMBOLE = 241 / 220;

export const COULEURS_LOGO = {
  fonce: { profero: "#ffffff", groupe: "#d6a84c", ligne3: "#b9c2d3" },
  clair: { profero: "#071426", groupe: "#b8872c", ligne3: "#667085" },
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlSure = (u) => (typeof u === "string" && /^(https?:\/\/|data:image\/|\/[^/])/i.test(u.trim()) ? u.trim() : "");
const arrondi = (n) => Math.round(n * 100) / 100;
const POLICE = "Inter,Arial,sans-serif";

/**
 * @param {object} o
 *   symboleUrl : URL absolue du symbole, ou data URI (export PNG / PDF figé)
 *   variante   : "fonce" | "clair"
 *   hauteur    : hauteur du logo en pixels (défaut 56)
 *   compact    : true / false ; par défaut automatique selon la hauteur
 * @returns {string} HTML du logo (un seul bloc en ligne)
 */
export function htmlLogoGroupe({ symboleUrl = LOGO_SYMBOLE_DEFAUT, variante = "fonce", hauteur = 56, compact } = {}) {
  const c = COULEURS_LOGO[variante] || COULEURS_LOGO.fonce;
  const H = Number(hauteur) > 0 ? Number(hauteur) : 56;
  const court = compact === undefined ? H < HAUTEUR_MIN_COMPLET : !!compact;
  const src = urlSure(symboleUrl) || LOGO_SYMBOLE_DEFAUT;
  const img = `<img src="${esc(src)}" alt="" style="height:${arrondi(H)}px;width:${arrondi(H * RATIO_SYMBOLE)}px;display:block;flex:none;object-fit:contain">`;
  const boite = `display:inline-flex;align-items:center;gap:${arrondi(H * (court ? 0.28 : 0.2))}px;line-height:1;white-space:nowrap;font-family:${POLICE}`;
  const texte = court
    ? `<span style="display:block;font:800 ${arrondi(H * 0.46)}px/1 ${POLICE};letter-spacing:.04em;color:${c.profero}">PROFERO <span style="color:${c.groupe};font-weight:700;letter-spacing:.14em">GROUPE</span></span>`
    : `<span style="display:flex;flex-direction:column;justify-content:center;gap:${arrondi(H * 0.09)}px">`
      + `<span style="display:block;font:800 ${arrondi(H * 0.34)}px/1 ${POLICE};letter-spacing:.05em;color:${c.profero}">PROFERO</span>`
      + `<span style="display:block;font:700 ${arrondi(H * 0.22)}px/1 ${POLICE};letter-spacing:.3em;color:${c.groupe}">GROUPE</span>`
      + `<span style="display:block;font:600 ${arrondi(H * 0.155)}px/1 ${POLICE};letter-spacing:.14em;text-transform:uppercase;color:${c.ligne3}">Invest &amp; Rénovation</span>`
      + `</span>`;
  return `<span class="pf-logo-groupe" role="img" aria-label="Groupe Profero" style="${boite}">${img}${texte}</span>`;
}
