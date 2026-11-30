// src/Invest/opportunites/supports/commun.mjs — briques communes des rendus
// HTML des supports (tâche 10) : échappement, polices, blocs de contenu.
//
// Module PUR. La charte est celle de la fiche client du Simulateur
// (`ficheClientInvestisseur.mjs`, tâche 4c) : mêmes couleurs (CHARTE_FICHE),
// mêmes polices (Barlow Condensed et Inter), même logo. Les consultants ne
// changent ni les couleurs, ni la typographie, ni la structure.
//
// Les rendus ne reçoivent QUE l'objet de `construireDonneesPubliques` : ils ne
// peuvent rien afficher d'autre.

import { CHARTE_FICHE, LOGO_FICHE_DEFAUT } from "../../ficheClientInvestisseur.mjs";

export { CHARTE_FICHE, LOGO_FICHE_DEFAUT };
export const FICHE_LARGEUR = 794;
export const FICHE_HAUTEUR = 1123;
export const IMAGE_LARGEUR = 1080;
export const IMAGE_HAUTEUR = 1350;

export const POLICES_LIEN = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">`;

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Une URL d'image n'est reprise que si elle est http(s), data:image ou locale (`/…`). */
export const urlSure = (u) => (typeof u === "string" && /^(https?:\/\/|data:image\/|\/[^/])/i.test(u.trim()) ? u.trim() : "");

const dateFr = (iso) => String(iso || "").slice(0, 10).split("-").reverse().join("/");

export function texteValidite(v) {
  if (!v) return "";
  if (v.validee) return v.jusquau ? `Valable jusqu'au ${dateFr(v.jusquau)}` : "";
  return v.jours ? `Valable ${v.jours} jours à compter de la validation` : "";
}

const nr = (t) => `<span class="nr">${esc(t)}</span>`;
const valeur = (texte, aConfirmer) => (aConfirmer ? nr(texte) : esc(texte));

export const htmlIndicateurs = (pub, cls = "k") => pub.indicateurs
  .map((i) => `<div class="${cls}"><b>${esc(i.texte)}</b><i>${esc(i.libelle)}</i>${i.nature ? `<small>${esc(i.nature)}</small>` : ""}</div>`).join("");

export const htmlPointsForts = (pub) => (pub.points_forts.length
  ? `<ul class="pts">${pub.points_forts.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "");

export const htmlFinancement = (pub) => (pub.financement.length
  ? `<table class="tb"><tbody>${pub.financement.map((l) => `<tr><td>${esc(l.libelle)}</td><td class="r">${valeur(l.texte, l.aConfirmer)}</td></tr>`).join("")}</tbody></table>` : "");

export const htmlLogements = (pub) => (pub.logements.length
  ? `<table class="tb"><tbody>${pub.logements.map((l) => `<tr><td>${esc(l.libelle)}${l.type ? ` <span class="mu">· ${esc(l.type)}</span>` : ""}</td><td class="r">${valeur(l.loyer, l.aConfirmer)}</td></tr>`).join("")}</tbody></table>`
  : "");

export const htmlRisques = (pub) => (pub.risques.length ? `<ul class="pts ris">${pub.risques.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "");

export function htmlLocalisation(pub) {
  const l = pub.localisation;
  if (!l || (!l.ville && !l.secteur)) return "";
  return `<div class="loc"><b>${esc(l.ville || l.secteur)}</b>${l.ville && l.secteur && l.secteur !== l.ville ? `<span>${esc(l.secteur)}</span>` : ""}<em>Adresse communiquée aux investisseurs qualifiés</em></div>`;
}

export const htmlMentions = (pub) => pub.mentions.map((m, i) => `<p class="${i === 0 ? "mo" : "mc"}">${esc(m)}</p>`).join("");

export function htmlCoordonnees(pub) {
  const c = pub.coordonnees;
  const morceaux = [c.nom ? `<b>${esc(c.nom)}</b>` : "", c.telephone ? esc(c.telephone) : "", c.email ? esc(c.email) : ""].filter(Boolean);
  return morceaux.join(" · ");
}

/** Habille un corps et sa feuille de style dans un document complet. */
export const documentHtml = ({ titre, css, corps, fond = "#e9ebef", marges = "0" }) => `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(titre)}</title>${POLICES_LIEN}<style>*{box-sizing:border-box}html,body{margin:0}body{background:${fond};padding:${marges};-webkit-print-color-adjust:exact;print-color-adjust:exact}${css}</style></head><body>${corps}</body></html>`;
