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
import { coordonneesPropres, lienTelephone, lienWhatsappPublic, whatsappLisible, telephoneLisible, initiales, ROLE_PUBLIC } from "./carteConseiller.mjs";
import { partiesLieu } from "./lieuPublic.mjs";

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

/**
 * Référence du bien (Stock de biens, ex. « PFI-0161 ») ajoutée au bandeau
 * « {Stratégie} · Opportunité investisseur » : « · PFI-0161 » échappé, ou ""
 * si elle est vide (jamais de « · » orphelin). Tâche 3c réseaux.
 */
export function suffixeReferenceBien(pub, max = 40) {
  const r = typeof pub?.reference_bien === "string" ? pub.reference_bien.trim().slice(0, max) : "";
  return r ? ` · ${esc(r)}` : "";
}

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
  // Secteur répétant la ville (casse, accents, espaces) : une seule fois (tâche 3j réseaux).
  const [principal, second] = l ? partiesLieu(l.ville, l.secteur) : [];
  if (!principal) return "";
  return `<div class="loc"><b>${esc(principal)}</b>${second ? `<span>${esc(second)}</span>` : ""}<em>Adresse communiquée aux investisseurs qualifiés</em></div>`;
}

export const htmlMentions = (pub) => pub.mentions.map((m, i) => `<p class="${i === 0 ? "mo" : "mc"}">${esc(m)}</p>`).join("");

export function htmlCoordonnees(pub) {
  const c = pub.coordonnees;
  const morceaux = [c.nom ? `<b>${esc(c.nom)}</b>` : "", c.telephone ? esc(telephoneLisible(c.telephone)) : "", c.email ? esc(c.email) : ""].filter(Boolean);
  return morceaux.join(" · ");
}

/** Habille un corps et sa feuille de style dans un document complet. */
export const documentHtml = ({ titre, css, corps, fond = "#e9ebef", marges = "0" }) => `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(titre)}</title>${POLICES_LIEN}<style>*{box-sizing:border-box}html,body{margin:0}body{background:${fond};padding:${marges};-webkit-print-color-adjust:exact;print-color-adjust:exact}${css}</style></head><body>${corps}</body></html>`;

// ─── Tâche 11 : typologie, appel à l'action, filigrane ───────────────────────
/** « 2 × T2, 1 × Studio » : typologie des logements publics (vide si aucun logement). */
export function typologie(pub) {
  const compte = new Map();
  for (const l of pub.logements || []) if (l.type) compte.set(l.type, (compte.get(l.type) || 0) + 1);
  return [...compte].map(([t, n]) => `${n} × ${t}`).join(", ");
}

// ─── Tâche 3h réseaux : carte du conseiller du bien ─────────────────────────
// Seulement quand les coordonnées viennent de la carte du conseiller (source
// « conseiller ») ; sinon tous les rendus restent EXACTEMENT ceux d'avant.
export const estContactConseiller = (pub) => pub?.coordonnees?.source === "conseiller";

/**
 * Bloc « Votre conseiller » (fiche, mémorandum) : photo ronde (ou initiales), nom,
 * « Votre conseiller Profero Invest », téléphone, e-mail, WhatsApp et prise de
 * rendez-vous. Liens `tel:`, `mailto:`, wa.me et Google Agenda : cliquables à
 * l'écran, à l'impression (PDF du navigateur) et dans le PDF figé (html2pdf).
 * Un lien n'existe que si sa valeur est valable (jamais un lien mort).
 */
export function htmlContactConseiller(pub) {
  const c = coordonneesPropres(pub?.coordonnees);
  const tel = lienTelephone(c.telephone);
  const wa = lienWhatsappPublic(c.whatsapp);
  const lien = (href, texte, cls = "") => `<a${cls ? ` class="${cls}"` : ""} href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(texte)}</a>`;
  const ligne1 = [
    c.telephone ? (tel ? lien(tel, telephoneLisible(c.telephone)) : esc(telephoneLisible(c.telephone))) : "",
    c.email ? lien(`mailto:${c.email}`, c.email) : "",
  ].filter(Boolean).join(" · ");
  const ligne2 = [
    wa ? lien(wa, `WhatsApp ${whatsappLisible(c.whatsapp)}`, "cc-bt") : "",
    c.lien_rdv ? lien(c.lien_rdv, "Prendre rendez-vous", "cc-bt cc-or") : "",
  ].filter(Boolean).join("");
  const portrait = c.photo ? `<img class="cc-ph" src="${esc(c.photo)}" alt="">` : `<span class="cc-ph cc-in">${esc(initiales(c.nom))}</span>`;
  return `<div class="cc" data-contact="conseiller">${portrait}<div class="cc-tx"><b class="cc-nom">${esc(c.nom || "Profero Invest")}</b><span class="cc-role">${ROLE_PUBLIC}</span>${ligne1 ? `<span class="cc-l">${ligne1}</span>` : ""}${ligne2 ? `<span class="cc-bts">${ligne2}</span>` : ""}</div></div>`;
}
export const cssContactConseiller = (R, C) => `
${R} .cc{display:flex;align-items:center;gap:12px;margin-top:6px}
${R} .cc-ph{flex:none;width:54px;height:54px;border-radius:50%;object-fit:cover;border:2px solid ${C.or500};display:block}
${R} .cc-in{display:flex;align-items:center;justify-content:center;background:${C.marine900};color:${C.or500};font:700 20px "Barlow Condensed",Arial,sans-serif}
${R} .cc-tx{display:flex;flex-direction:column;gap:1px;min-width:0}
${R} .cc-nom{font:700 15px/1.1 "Barlow Condensed",Arial,sans-serif;color:${C.marine900}}
${R} .cc-role{font-size:9px;letter-spacing:.06em;text-transform:uppercase;color:${C.or600};font-weight:600}
${R} .cc-l{font-size:10px;color:#344054}
${R} .cc a{color:${C.bleu700};text-decoration:none}
${R} .cc-bts{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
${R} .cc a.cc-bt{display:inline-block;font-size:9.5px;font-weight:600;border:1px solid ${C.marine900};border-radius:99px;padding:2px 10px;color:${C.marine900}}
${R} .cc a.cc-or{background:${C.or500};border-color:${C.or500}}
`;

/** Appel à l'action sobre : aucun délai, aucune promesse, aucune adresse. */
export function htmlAppelAction(pub) {
  if (estContactConseiller(pub)) {
    return `<div class="cta"><b>Recevoir le dossier complet</b><span>Pour obtenir l'adresse du bien et les documents détaillés, contactez votre conseiller. L'adresse est communiquée aux investisseurs qualifiés, après engagement de confidentialité.</span>${htmlContactConseiller(pub)}</div>`;
  }
  const coord = htmlCoordonnees(pub);
  return `<div class="cta"><b>Recevoir le dossier complet</b><span>Pour obtenir l'adresse du bien et les documents détaillés, contactez Profero Invest${coord ? ` : ${coord}` : ""}. L'adresse est communiquée aux investisseurs qualifiés, après engagement de confidentialité.</span></div>`;
}
export const cssAppelAction = (R, C) => `
${R} .cta{margin:10px 30px 0;padding:9px 12px;border:1px solid ${C.or500};border-radius:6px;background:${C.creme};font-size:10px;color:#344054;display:flex;flex-direction:column;gap:2px}
${R} .cta b{font:600 13px "Barlow Condensed",Arial,sans-serif;color:${C.marine900}}
`;

/** Filigrane sur toute la page (la racine doit être `position:relative`). */
export const htmlFiligrane = (texte) => (texte ? `<div class="fil" aria-hidden="true"><span>${esc(texte)}</span></div>` : "");
export const cssFiligrane = (R) => `
${R} .fil{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:50;overflow:hidden}
${R} .fil span{transform:rotate(-30deg);font:700 54px "Barlow Condensed",Arial,sans-serif;letter-spacing:.06em;color:rgba(190,24,24,.22);border:5px solid rgba(190,24,24,.22);border-radius:12px;padding:8px 28px;white-space:nowrap}
`;
