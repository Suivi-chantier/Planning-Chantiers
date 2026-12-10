// src/Invest/opportunites/supports/memorandum.mjs — mémorandum d'investissement,
// 4 à 6 pages A4, variante C « Analyste » (tâche 11).
//
// Module PUR. Reçoit l'objet de `construireDonneesMemorandum` (jamais
// l'opportunité, le bien ou la version) et renvoie du HTML imprimable.
//
// Pages (les pages 2 et 3 sont omises si elles n'ont aucun contenu : 4 à 6 pages) :
//   1 Synthèse de l'opération          4 Analyse financière
//   2 Le bien et son environnement     5 Analyse patrimoniale, hypothèses et risques
//   3 Stratégie de transformation      6 L'accompagnement Profero Invest
// Sur chaque page : logo, référence, mention prévisionnelle OBLIGATOIRE en pied,
// date de version et « Page n / N ». Sauts de page : `break-before: page`.
// Une donnée absente s'affiche « à confirmer », jamais un faux chiffre ; chaque
// chiffre porte sa nature (réel, estimé, calculé).
// Jamais l'adresse : seules la ville et le secteur public sont repris.

import { htmlLogoGroupe } from "../../logoGroupe.mjs";
import {
  CHARTE_FICHE as C, LOGO_FICHE_DEFAUT, esc, urlSure, documentHtml, FICHE_LARGEUR,
  htmlIndicateurs, htmlPointsForts, htmlRisques, htmlLocalisation, htmlMentions, htmlCoordonnees, texteValidite, typologie,
  htmlFiligrane, cssFiligrane, suffixeReferenceBien, estContactConseiller, htmlContactConseiller, cssContactConseiller,
} from "./commun.mjs";
import { htmlCarteVille, cssCarteVille, TAILLE_CARTE_MEMO } from "./carteVille.mjs";
import { A_CONFIRMER_PUBLIC } from "./indicateursPublics.mjs";
import { htmlImageVisuel, cssVisuel, aProjection } from "../natureVisuel.mjs";
import { villeOuSecteur } from "./lieuPublic.mjs";

export const PAGES_MIN = 4;
export const PAGES_MAX = 6;
export const MEMO_HAUTEUR_PAGE = 1118; // 297 mm moins l'arrondi : évite une page blanche à l'impression
export const LONGUEUR_MAX_TEXTE = 1200;

const R = ".pf-memo";
const dateFr = (iso) => String(iso || "").slice(0, 10).split("-").reverse().join("/");

export const cssMemorandum = () => `
${R}{color:${C.encre};font:11px/1.45 Inter,Arial,sans-serif}
${R} *{box-sizing:border-box;min-width:0}
${R} h1,${R} h2,${R} h3,${R} p{margin:0}
${R} .pg{position:relative;width:${FICHE_LARGEUR}px;min-height:${MEMO_HAUTEUR_PAGE}px;margin:0 auto 18px;background:#fff;display:flex;flex-direction:column;box-shadow:0 2px 14px rgba(7,20,38,.18);overflow:hidden;break-before:page;page-break-before:always}
${R} .pg:first-child{break-before:auto;page-break-before:auto}
${R} .ph{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:22px 34px 12px;border-bottom:2px solid ${C.marine900};position:relative}
${R} .ph::after{content:"";position:absolute;left:34px;bottom:-5px;width:110px;height:2px;background:${C.or500}}
${R} .ph .doc{text-align:right;font-size:9.5px;color:${C.discret}}
${R} .ph .doc b{display:block;font:600 11px Inter,Arial,sans-serif;color:${C.or600};letter-spacing:.06em;text-transform:uppercase}
${R} .pt{display:flex;align-items:baseline;gap:12px;padding:22px 34px 4px}
${R} .pt span{font:700 34px/1 "Barlow Condensed",Arial,sans-serif;color:${C.or500}}
${R} .pt h2{font:700 27px/1.05 "Barlow Condensed",Arial,sans-serif;color:${C.marine900}}
${R} .kick{padding:14px 34px 0;font:600 10px Inter,Arial,sans-serif;color:${C.or600};letter-spacing:.08em;text-transform:uppercase}
${R} .kick+.pt{padding-top:4px}
${R} .pc{padding:10px 34px 0}
${R} .pb{margin-top:auto;padding:12px 34px 16px}
${R} .mo{margin:0 0 4px;font-size:9px;line-height:1.35;color:#344054;font-weight:500}
${R} .mc{margin:0 0 3px;font-size:8.5px;line-height:1.35;color:${C.discret}}
${R} .pied{display:flex;justify-content:space-between;gap:12px;border-top:1px solid ${C.marine900};margin-top:8px;padding-top:7px;font-size:9px;color:${C.discret}}
${R} .pied b{color:${C.marine900}}
${R} .nr{color:#b45309;font-style:italic;font-weight:600}
${R} .mu{color:${C.discret};font-size:9.5px}
${R} h3{font:600 15px "Barlow Condensed",Arial,sans-serif;color:${C.marine900};padding-bottom:4px;margin:14px 0 8px;border-bottom:1px solid #e4dccb}
${R} h3:first-child{margin-top:0}
${R} .acc{font-size:13px;color:${C.bleu700};font-weight:500;margin:6px 0 10px}
${R} .tx{font-size:11px;color:#344054;white-space:pre-line}
${R} .tuiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:8px 0 4px}
${R} .tuiles .k{border:1px solid #dfe3ea;border-top:3px solid ${C.bleu700};border-radius:6px;padding:10px 12px 9px;background:#fbfcfe}
${R} .tuiles .k b{display:block;font:700 24px/1 "Barlow Condensed",Arial,sans-serif;color:${C.marine900};white-space:nowrap}
${R} .tuiles .k i{display:block;font-style:normal;font-size:9.5px;color:${C.discret};margin-top:5px}
${R} .tuiles .k small{display:block;font-size:8.5px;color:${C.or600};margin-top:2px;text-transform:uppercase;letter-spacing:.04em}
${R} .deux{display:grid;grid-template-columns:1fr 1fr;gap:22px}
${R} .photo{width:100%;height:230px;object-fit:cover;border-radius:6px;display:block;background:${C.marine900}}
${R} .gal{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
${R} .gal img{width:100%;height:150px;object-fit:cover;border-radius:6px;display:block}
${R} .pts{margin:0;padding:0;list-style:none}
${R} .pts li{position:relative;padding:0 0 5px 16px;font-size:11px;color:#344054}
${R} .pts li::before{content:"";position:absolute;left:2px;top:5px;width:6px;height:6px;background:${C.or500};transform:rotate(45deg)}
${R} .pts.ris li::before{background:${C.bleu700}}
${R} .tb{width:100%;border-collapse:collapse;font-size:10.5px}
${R} .tb th{text-align:left;font-size:9px;font-weight:600;color:${C.discret};text-transform:uppercase;letter-spacing:.04em;padding:0 0 4px;border-bottom:1px solid ${C.marine900}}
${R} .tb th.r,${R} .tb td.r{text-align:right}
${R} .tb td{padding:6px 0;border-bottom:1px solid #eceff4;vertical-align:top}
${R} .tb td.r{font-weight:600;color:${C.marine900};white-space:nowrap;font-variant-numeric:tabular-nums}
${R} .tb td.n{width:70px;text-align:right;font-size:9px;color:${C.discret};text-transform:uppercase;letter-spacing:.03em}
${R} .tb tr.sous td:first-child{padding-left:14px;color:#475467}
${R} .encart{background:${C.creme};border-left:3px solid ${C.or500};border-radius:0 6px 6px 0;padding:10px 12px;font-size:10.5px;color:#344054}
${R} .loc b{font:700 20px "Barlow Condensed",Arial,sans-serif;color:${C.bleu700};display:block}
${R} .loc span{display:block;font-size:11px;color:#344054}
${R} .loc em{display:block;margin-top:4px;font-size:9.5px;color:${C.discret}}
${R} .appel{margin-top:16px;padding:14px 16px;border:1px solid ${C.or500};border-radius:8px;background:${C.creme}}
${R} .appel b{display:block;font:600 17px "Barlow Condensed",Arial,sans-serif;color:${C.marine900};margin-bottom:4px}
${R} .sans-contenu{font-size:10.5px;color:#b45309;font-style:italic}
${cssCarteVille(R)}${cssFiligrane(R + " .pg")}
${R} .fil span{font-size:64px}
@media print{${R} .pg{margin:0;box-shadow:none}body{background:#fff!important;padding:0!important}}
@page{size:A4 portrait;margin:0}
`;

// ─── Briques ─────────────────────────────────────────────────────────────────
const valeur = (l) => (l.aConfirmer ? `<span class="nr">${esc(A_CONFIRMER_PUBLIC)}</span>` : esc(l.texte));
const nature = (l) => (l.aConfirmer ? `<span class="nr">à confirmer</span>` : esc(l.nature || ""));
const tableau = (lignes, { sous = [] } = {}) => `<table class="tb"><thead><tr><th>Poste</th><th class="r">Valeur</th><th class="r">Nature</th></tr></thead><tbody>${lignes.map((l) => `<tr${sous.includes(l.libelle) || /^dont /.test(l.libelle) ? ' class="sous"' : ""}><td>${esc(l.libelle)}</td><td class="r">${valeur(l)}</td><td class="n">${nature(l)}</td></tr>`).join("")}</tbody></table>`;
const texte = (t) => (t ? `<p class="tx">${esc(t)}</p>` : "");
const absent = (t) => `<p class="sans-contenu">${esc(t)}</p>`;

function lieu(m) { return villeOuSecteur(m.localisation?.ville || m.ville, m.secteur); } // ville mise en forme (tâche P2c réseaux)

// ─── Contenu des pages ───────────────────────────────────────────────────────
function pageSynthese(m) {
  const photo = urlSure(m.photos[0]?.url);
  const global = m.financement.find((l) => l.libelle === "Investissement global");
  const t = typologie(m);
  const bref = [
    { libelle: "Stratégie", texte: m.strategie },
    lieu(m) ? { libelle: "Localisation", texte: lieu(m) } : null,
    t ? { libelle: "Typologie", texte: t } : null,
    global ? { libelle: "Investissement global (honoraires inclus)", texte: global.texte, aConfirmer: global.aConfirmer } : null,
  ].filter(Boolean);
  return `<h3>Synthèse de l'opération</h3>
${m.accroche ? `<p class="acc">${esc(m.accroche)}</p>` : ""}
${photo ? (m.photos[0]?.projection ? htmlImageVisuel(photo, m.photos[0], { classe: "photo" }) : `<img class="photo" src="${esc(photo)}" alt="">`) : ""}
<div class="tuiles">${htmlIndicateurs(m)}</div>
<div class="deux" style="margin-top:6px"><div><h3>L'opération en bref</h3><table class="tb"><tbody>${bref.map((l) => `<tr><td>${esc(l.libelle)}</td><td class="r">${l.aConfirmer ? `<span class="nr">${esc(A_CONFIRMER_PUBLIC)}</span>` : esc(l.texte)}</td></tr>`).join("")}</tbody></table></div>
${m.informations?.points_forts === false ? "" : `<div><h3>Points forts</h3>${htmlPointsForts(m) || absent("Points forts à compléter.")}</div>`}</div>`;
}

function pageBien(m, o = {}) {
  const k = m.memo.caracteristiques;
  // Visuel de projection (tâche P2 réseaux) : mention incrustée sur l'image, non retirable.
  const galerie = m.photos.slice(m.photos.length > 1 ? 1 : 0, 5).map((p) => ({ u: urlSure(p.url), p })).filter((x) => x.u);
  // Carte Google de la VILLE seulement (jamais l'adresse ni des coordonnées) ; sans clé : rien.
  // Carte de la ville ou « Le projet » retirés des informations publiées (tâche 3l réseaux) : absents.
  const carte = htmlLocalisation(m) && m.informations?.carte_ville !== false ? htmlCarteVille(m.localisation?.ville, { cle: o.cleCarte, ...TAILLE_CARTE_MEMO }) : "";
  // Espace client (tâche 9b) : l'adresse exacte n'arrive ici que sous mission signée (vue portail_propositions).
  const adresse = o.client && o.adresse ? `<p class="tx"><b>Adresse :</b> ${esc(o.adresse)}</p>` : "";
  // Sous mission signée, la mention « Adresse communiquée aux investisseurs qualifiés » laisse place à l'adresse.
  const loc = adresse ? htmlLocalisation(m).replace(/<em>[^<]*<\/em>/, "") : htmlLocalisation(m);
  return `<div class="deux"><div><h3>Localisation</h3>${loc || absent("Localisation à confirmer.")}${adresse}${carte}
<h3>Caractéristiques</h3>${tableau(k)}</div>
${m.informations?.projet === false ? "" : `<div><h3>Le bien</h3>${m.description ? texte(m.description) : absent("Description à compléter.")}</div>`}</div>
${m.memo.environnement ? `<h3>Environnement</h3>${texte(m.memo.environnement)}` : ""}
${galerie.length ? `<div class="gal">${galerie.map(({ u, p }) => htmlImageVisuel(u, p)).join("")}</div>` : ""}`;
}

function pageStrategie(m) {
  const aa = m.memo.avant_apres;
  const cellule = (l) => (l.aConfirmer ? `<span class="nr">${esc(A_CONFIRMER_PUBLIC)}</span>` : esc(l.texte));
  const avecAvantApres = aa.some((l) => !l.avant.aConfirmer || !l.apres.aConfirmer);
  return `<h3>Stratégie : ${esc(m.strategie)}</h3>
${m.memo.programme ? texte(m.memo.programme) : absent("Programme de transformation à compléter.")}
${avecAvantApres ? `<h3>Les lots avant / après</h3><table class="tb"><thead><tr><th></th><th class="r">Avant</th><th class="r">Après</th></tr></thead><tbody>${aa.map((l) => `<tr><td>${esc(l.libelle)}</td><td class="r">${cellule(l.avant)}</td><td class="r">${cellule(l.apres)}</td></tr>`).join("")}</tbody></table>` : ""}
${m.logements.length ? `<h3>Les logements prévus</h3><table class="tb"><thead><tr><th>Logement</th><th class="r">Loyer mensuel estimé</th><th class="r">Nature</th></tr></thead><tbody>${m.logements.map((l) => `<tr><td>${esc(l.libelle)}${l.type ? ` <span class="mu">· ${esc(l.type)}</span>` : ""}</td><td class="r">${l.aConfirmer ? `<span class="nr">${esc(A_CONFIRMER_PUBLIC)}</span>` : esc(l.loyer)}</td><td class="n">${nature(l)}</td></tr>`).join("")}</tbody></table>` : ""}
<h3>Les travaux</h3>
<div class="encart">Le budget des travaux n'est pas détaillé poste par poste dans ce document. Son total est compris dans l'investissement global présenté en page d'analyse financière. Le détail est communiqué aux investisseurs qualifiés.</div>`;
}

function pageFinance(m, o = {}) {
  const blocs = [];
  const honoraires = o.client
    ? "L'investissement global comprend l'accompagnement Profero Invest ; ses conditions sont précisées dans la lettre de mission."
    : "Les honoraires Profero Invest sont comptés dans l'investissement global, sur une ligne distincte.";
  // Plan de financement retiré des informations publiées (tâche 3l réseaux) : section absente.
  if (m.informations?.financement !== false) blocs.push(`<h3>Plan de financement</h3>${m.financement.length ? tableau(m.financement) : absent("Plan de financement à confirmer.")}
<p class="mu" style="margin-top:6px">${honoraires}</p>`);
  if (m.memo.exploitation.length) blocs.push(`<h3>Exploitation locative et rentabilités</h3>${tableau(m.memo.exploitation)}`);
  if (m.memo.marge.length) blocs.push(`<h3>Marge de l'opération (achat-revente)</h3>${tableau(m.memo.marge)}`);
  if (m.memo.division.length) blocs.push(`<h3>Division : création de valeur</h3>${tableau(m.memo.division)}`);
  return blocs.join("\n");
}

function pagePatrimoine(m) {
  const risques = htmlRisques(m);
  return `<h3>Analyse patrimoniale</h3>${tableau(m.memo.patrimoine)}
<h3>Hypothèses retenues</h3>${tableau(m.memo.hypotheses)}
${m.memo.hypotheses_texte ? texte(m.memo.hypotheses_texte) : ""}
<h3>Risques identifiés</h3>${risques || absent("Risques à compléter avant diffusion.")}
<div class="encart" style="margin-top:10px">Loyers, charges, rentabilités, marges et cash-flows sont des estimations prévisionnelles : ils dépendent du marché, du coût réel des travaux, des délais et du financement obtenu. Ils ne sont pas garantis.</div>`;
}

function pageAccompagnement(m, o = {}) {
  // Espace client (tâche 9b) : le client écrit à son conseiller depuis son espace.
  if (o.client) {
    return `<h3>L'accompagnement Profero Invest</h3>${texte(m.memo.accompagnement)}
<div class="appel"><b>Une question ?</b>${texte("Votre conseiller Profero Invest vous répond depuis votre espace client.")}</div>`;
  }
  // Carte du conseiller du bien (tâche 3h réseaux) ; sans elle, page inchangée.
  if (estContactConseiller(m)) {
    return `<h3>L'accompagnement Profero Invest</h3>${texte(m.memo.accompagnement)}
<div class="appel"><b>Pour aller plus loin</b>${texte("Pour recevoir le dossier complet, l'adresse du bien et les documents détaillés, contactez votre conseiller.")}${htmlContactConseiller(m)}</div>`;
  }
  const coord = htmlCoordonnees(m);
  return `<h3>L'accompagnement Profero Invest</h3>${texte(m.memo.accompagnement)}
<div class="appel"><b>Pour aller plus loin</b>${texte(`Pour recevoir le dossier complet, l'adresse du bien et les documents détaillés, contactez Profero Invest${coord ? "." : " (coordonnées à renseigner dans les réglages)."}`)}${coord ? `<p class="tx" style="margin-top:4px">${coord}</p>` : ""}</div>`;
}

/** Plan du mémorandum : les pages 2 et 3 n'existent que si elles ont un contenu. */
function planDesPages(m) {
  const aBien = !!(m.description || m.memo.environnement || htmlLocalisation(m) || m.photos.length > 1);
  const aStrategie = !!(m.memo.programme || m.logements.length || m.memo.avant_apres.some((l) => !l.avant.aConfirmer || !l.apres.aConfirmer));
  return [
    { cle: "synthese", titre: "Synthèse de l'opération", rendu: pageSynthese },
    aBien ? { cle: "bien", titre: "Le bien et son environnement", rendu: pageBien } : null,
    aStrategie ? { cle: "strategie", titre: "Stratégie de transformation", rendu: pageStrategie } : null,
    { cle: "finance", titre: "Analyse financière", rendu: pageFinance },
    { cle: "patrimoine", titre: "Analyse patrimoniale, hypothèses et risques", rendu: pagePatrimoine },
    { cle: "accompagnement", titre: "L'accompagnement Profero Invest", rendu: pageAccompagnement },
  ].filter(Boolean);
}

/** Textes trop longs pour tenir sur leur page (le contenu déborderait sur une page de plus). */
export function avertissementsMemorandum(m) {
  const trop = [["La description", m.description], ["L'environnement", m.memo.environnement], ["Le programme", m.memo.programme], ["Le texte des hypothèses", m.memo.hypotheses_texte]]
    .filter(([, t]) => String(t || "").length > LONGUEUR_MAX_TEXTE);
  return trop.map(([n]) => `${n} dépasse ${LONGUEUR_MAX_TEXTE} caractères : la page risque de déborder.`);
}

/**
 * Corps du mémorandum et sa feuille de style (portée `.pf-memo`).
 * Options : `logoUrl`, `filigrane` (texte posé sur CHAQUE page), `cleCarte` (clé Google
 * Maps : carte de la ville en page « Le bien » ; absente → pas de carte).
 * `client` (espace client, tâche 9b) : pas de phrase sur la ligne d'honoraires, page
 * « Accompagnement » tournée vers le conseiller ; `adresse` n'est affichée qu'avec `client`.
 * Couverture (page 1) : bandeau « {Stratégie} · Opportunité investisseur · {référence du bien} ».
 * @returns {{ css: string, corps: string, classe: string, pages: number, avertissements: string[] }}
 */
export function construireMemorandum(m, { logoUrl = LOGO_FICHE_DEFAUT, filigrane = null, cleCarte = "", client = false, adresse = "" } = {}) {
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  const plan = planDesPages(m);
  const total = plan.length;
  const ref = String(m.reference || "").trim();
  const version = m.version?.numero ? `version ${m.version.numero}` : "brouillon";
  const date = m.date_version ? `validée le ${dateFr(m.date_version)}` : "non validée";
  const pages = plan.map((p, i) => `<section class="pg" data-page="${i + 1}">
<div class="ph">${htmlLogoGroupe({ symboleUrl: logo, variante: "clair", hauteur: 30, compact: true })}<div class="doc"><b>Mémorandum d'investissement</b>${ref ? `Réf. ${esc(ref)}` : ""}${lieu(m) ? `${ref ? " · " : ""}${esc(lieu(m))}` : ""}</div></div>
${i === 0 ? `<div class="kick">${esc(m.strategie)}${m.strategie ? " · " : ""}Opportunité investisseur${suffixeReferenceBien(m)}</div>` : ""}<div class="pt"><span>${i + 1}</span><h2>${i === 0 && m.titre ? esc(m.titre) : esc(p.titre)}</h2></div>
<div class="pc">${p.rendu(m, { cleCarte, client, adresse })}</div>
<div class="pb">${htmlMentions(m)}<div class="pied"><span><b>Profero Invest</b>${ref ? ` · Réf. ${esc(ref)}` : ""} · ${esc(version)}, ${esc(date)}${texteValidite(m.validite) ? ` · ${esc(texteValidite(m.validite))}` : ""}</span><span>Page ${i + 1} / ${total}</span></div></div>
${htmlFiligrane(filigrane)}</section>`).join("\n");
  const css = cssMemorandum() + (estContactConseiller(m) ? cssContactConseiller(R, C) : "")
    + (aProjection(m) ? cssVisuel(R, { taille: 10 }) : ""); // visuels de projection (tâche P2 réseaux)
  return { css, corps: `<div class="pf-memo">${pages}</div>`, classe: "pf-memo", pages: total, avertissements: avertissementsMemorandum(m) };
}

/** Document HTML complet du mémorandum (aperçu dans un cadre, ou impression via `impression.mjs`). */
export function construireHtmlMemorandum(m, opts = {}) {
  const { css, corps } = construireMemorandum(m, opts);
  const mobile = `@media screen and (max-width:700px){body{padding:0!important}${R} .pg{width:100%!important;min-height:0!important;margin-bottom:10px;box-shadow:none}${R} .ph,${R} .pt,${R} .pc,${R} .pb{padding-left:16px!important;padding-right:16px!important}${R} .ph::after{left:16px}${R} .deux{grid-template-columns:1fr!important;gap:0!important}${R} .tuiles{grid-template-columns:1fr 1fr!important}${R} .gal{grid-template-columns:1fr!important}${R} .pied{flex-direction:column}}`;
  return documentHtml({ titre: `Mémorandum — ${m?.titre || "Opportunité"}`, css: `${css}${mobile}`, corps, marges: "24px 0", fond: "#e9ebef" });
}
