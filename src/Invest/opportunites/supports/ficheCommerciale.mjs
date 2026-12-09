// src/Invest/opportunites/supports/ficheCommerciale.mjs — fiche commerciale
// d'une opportunité, rendue en HTML (tâche 10 : aperçu ; tâche 11 : impression).
//
// Module PUR. Reçoit l'objet de `construireDonneesPubliques` (jamais
// l'opportunité, le bien ou la version) et renvoie du HTML. Deux variantes :
//   A « Prestige » : grande photo, bandeau d'indicateurs bleu nuit et or ;
//   C « Analyste » : page claire, indicateurs en tuiles, tableaux.
// Charte : celle de `ficheClientInvestisseur.mjs` (bleu nuit, bleu, or, crème ;
// Barlow Condensed et Inter ; vrai logo). Format A4 portrait, 794 × 1123 px.
// Les rentabilités sont toujours accompagnées de la mention prévisionnelle.

import { htmlLogoGroupe } from "../../logoGroupe.mjs";
import {
  CHARTE_FICHE as C, LOGO_FICHE_DEFAUT, esc, urlSure, documentHtml, FICHE_LARGEUR, FICHE_HAUTEUR,
  htmlIndicateurs, htmlPointsForts, htmlFinancement, htmlLogements, htmlRisques, htmlLocalisation, htmlMentions, htmlCoordonnees, texteValidite,
  typologie, htmlAppelAction, cssAppelAction, htmlFiligrane, cssFiligrane, suffixeReferenceBien,
} from "./commun.mjs";
import { htmlCarteVille, cssCarteVille } from "./carteVille.mjs";

export const VARIANTES = Object.freeze({ A: "fiche-a", C: "fiche-c" });

// ─── Feuilles de style (portée limitée à la racine pour pouvoir les mêler à une page) ───
const base = (R) => `
${R}{width:${FICHE_LARGEUR}px;min-height:${FICHE_HAUTEUR}px;background:#fff;color:${C.encre};font:11px/1.4 Inter,Arial,sans-serif;position:relative;display:flex;flex-direction:column;box-shadow:0 2px 14px rgba(7,20,38,.18);overflow:hidden}
${R} *{box-sizing:border-box;min-width:0}
${R} .nr{color:${C.discret};font-style:italic;font-weight:400}
${R} .mu{color:${C.discret};font-size:9.5px}
${R} h1,${R} h2,${R} h3{margin:0}
${R} .pts{margin:0;padding:0;list-style:none}
${R} .pts li{position:relative;padding:0 0 5px 16px;font-size:10.5px;color:#344054}
${R} .pts li::before{content:"";position:absolute;left:2px;top:4px;width:6px;height:6px;background:${C.or500};transform:rotate(45deg)}
${R} .pts.ris li::before{background:${C.bleu700}}
${R} .tb{width:100%;border-collapse:collapse;font-size:10.5px}
${R} .tb td{padding:5px 0;border-bottom:1px solid #eceff4}
${R} .tb td.r{text-align:right;font-weight:600;color:${C.marine900};white-space:nowrap;font-variant-numeric:tabular-nums}
${R} .loc b{font:700 17px "Barlow Condensed",Arial,sans-serif;color:${C.bleu700};display:block}
${R} .loc span{display:block;font-size:10.5px;color:#344054}
${R} .loc em{display:block;margin-top:4px;font-size:9px;color:${C.discret}}
${R} .bas{margin-top:auto;padding:12px 30px 14px}
${R} .mo{margin:0 0 4px;font-size:8.8px;line-height:1.35;color:#344054;font-weight:500}
${R} .mc{margin:0 0 3px;font-size:8.5px;line-height:1.35;color:${C.discret}}
${R} .pied{display:flex;justify-content:space-between;gap:12px;border-top:1px solid ${C.marine900};margin-top:8px;padding-top:7px;font-size:9px;color:${C.discret}}
${R} .pied b{color:${C.marine900}}
${R} .typo{margin:0 0 8px;font-size:10.5px;color:${C.bleu700};font-weight:600}
${cssAppelAction(R, C)}${cssFiligrane(R)}`;

const cssA = (R) => base(R) + `
${R} .hero{position:relative;height:330px;background:linear-gradient(135deg,${C.marine900},#0c2247) center/cover no-repeat;color:#fff}
${R} .hero::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(7,20,38,.25) 0%,rgba(7,20,38,.45) 45%,rgba(7,20,38,.94) 100%)}
${R} .hero>*{position:relative;z-index:1}
${R} .hero>.fond{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0}
${R} .hero .haut{display:flex;justify-content:space-between;align-items:flex-start;padding:22px 30px}
${R} .hero .logo{display:block}
${R} .hero .ville{font:600 10px Inter,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:${C.or500};background:rgba(7,20,38,.72);border:1px solid rgba(214,168,76,.5);border-radius:99px;padding:5px 12px}
${R} .hero .bloc{position:absolute;left:0;right:0;bottom:0;padding:0 30px 22px}
${R} .hero .kick{font:600 10px Inter,Arial,sans-serif;color:${C.or500};letter-spacing:.1em;text-transform:uppercase}
${R} .hero h1{font:700 38px/1 "Barlow Condensed",Arial,sans-serif;margin:6px 0 6px;color:#fff}
${R} .hero .acc{font-size:12.5px;color:#e5eaf3;max-width:560px}
${R} .kpis{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;background:${C.marine900};border-top:2px solid ${C.or500}}
${R} .kpis .k{padding:14px 12px 12px;border-left:1px solid rgba(214,168,76,.25)}
${R} .kpis .k:first-child{border-left:0}
${R} .kpis .k b{display:block;font:700 24px/1 "Barlow Condensed",Arial,sans-serif;color:${C.or500};white-space:nowrap}
${R} .kpis .k i{display:block;font-style:normal;font-size:9.5px;color:#d3dbe9;margin-top:5px}
${R} .kpis .k small{display:block;font-size:8.5px;color:#8e9bb3;margin-top:2px}
${R} .corps{padding:20px 30px 0;display:grid;grid-template-columns:1.25fr 1fr;gap:22px}
${R} .sec{break-inside:avoid;margin-bottom:14px}
${R} .sec h3{font:600 14px "Barlow Condensed",Arial,sans-serif;color:${C.marine900};padding-bottom:4px;margin-bottom:8px;border-bottom:1px solid #e4dccb;letter-spacing:.01em}
${R} .desc{margin:0;font-size:10.8px;color:#344054;white-space:pre-line}
${R} .gal{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:14px}
${R} .gal img{width:100%;height:92px;object-fit:cover;border-radius:6px;display:block}
${R} .gal img:first-child:nth-last-child(odd){grid-column:1/-1;height:130px}
${R} .tables{padding:0 30px;display:grid;grid-template-columns:1fr 1fr;gap:22px}
${R} .fin{background:${C.creme};border-left:3px solid ${C.or500};border-radius:0 6px 6px 0;padding:10px 12px}
${cssCarteVille(R)}`;

const cssC = (R) => base(R) + `
${R} .tete{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;padding:26px 30px 14px;border-bottom:2px solid ${C.marine900};position:relative;margin:0}
${R} .tete::after{content:"";position:absolute;left:30px;bottom:-5px;width:120px;height:2px;background:${C.or500}}
${R} .tete .ti{text-align:right}
${R} .tete .kick{font:600 10px Inter,Arial,sans-serif;color:${C.or600};letter-spacing:.06em;text-transform:uppercase}
${R} .tete h1{font:700 29px/1.02 "Barlow Condensed",Arial,sans-serif;color:${C.marine900};margin:3px 0 2px}
${R} .tete .meta{color:${C.discret};font-size:10.5px}
${R} .acc{margin:16px 30px 0;font-size:12px;color:${C.bleu700};font-weight:500}
${R} .tuiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 30px 0}
${R} .tuiles .k{border:1px solid #dfe3ea;border-top:3px solid ${C.bleu700};border-radius:6px;padding:10px 12px 9px;background:#fbfcfe}
${R} .tuiles .k b{display:block;font:700 22px/1 "Barlow Condensed",Arial,sans-serif;color:${C.marine900};white-space:nowrap}
${R} .tuiles .k i{display:block;font-style:normal;font-size:9.5px;color:${C.discret};margin-top:5px}
${R} .tuiles .k small{display:block;font-size:8.5px;color:${C.or600};margin-top:2px;text-transform:uppercase;letter-spacing:.04em}
${R} .l2{display:grid;grid-template-columns:1fr 1fr;gap:22px;padding:16px 30px 0}
${R} .sec{break-inside:avoid;margin-bottom:12px}
${R} .sec h3{font:600 14px "Barlow Condensed",Arial,sans-serif;color:${C.marine900};padding-bottom:4px;margin-bottom:8px;border-bottom:1px solid #e4dccb}
${R} .desc{margin:0;font-size:10.8px;color:#344054;white-space:pre-line}
${R} .bande{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px;padding:4px 30px 0}
${R} .bande img{width:100%;height:105px;object-fit:cover;border-radius:5px;display:block}
${R} .fin{background:${C.creme};border-left:3px solid ${C.or500};border-radius:0 6px 6px 0;padding:10px 12px}
`;

const piedDroit = (pub, ref) => esc([ref ? `Réf. ${ref}` : "", texteValidite(pub.validite)].filter(Boolean).join(" · "));
const ligneTypo = (pub) => { const t = typologie(pub); return `<p class="typo">${esc(pub.strategie)}${t ? ` · ${esc(t)}` : ""}</p>`; };

function corpsA(pub, logo, ref, cleCarte) {
  const hero = urlSure(pub.photos[0]?.url);
  const autres = pub.photos.slice(1, 5).map((p) => urlSure(p.url)).filter(Boolean);
  const lieu = pub.localisation?.ville || pub.ville || pub.secteur;
  const gauche = [
    (pub.description || typologie(pub)) ? `<div class="sec"><h3>Le projet</h3>${ligneTypo(pub)}${pub.description ? `<p class="desc">${esc(pub.description)}</p>` : ""}</div>` : "",
    pub.points_forts.length ? `<div class="sec"><h3>Points forts</h3>${htmlPointsForts(pub)}</div>` : "",
    pub.risques.length ? `<div class="sec"><h3>Risques identifiés</h3>${htmlRisques(pub)}</div>` : "",
  ].join("");
  const droite = [
    autres.length ? `<div class="gal">${autres.map((u) => `<img src="${esc(u)}" alt="">`).join("")}</div>` : "",
    // Carte Google de la VILLE seulement (jamais l'adresse ni des coordonnées), sous la mention ; sans clé : rien.
    pub.localisation && htmlLocalisation(pub) ? `<div class="sec"><h3>Localisation</h3>${htmlLocalisation(pub)}${htmlCarteVille(pub.localisation.ville, { cle: cleCarte, largeur: 320, hauteur: 260 })}</div>` : "",
  ].join("");
  const tables = (pub.financement.length || pub.logements.length)
    ? `<div class="tables">${pub.financement.length ? `<div class="sec"><h3>Financement et investissement</h3><div class="fin">${htmlFinancement(pub)}</div></div>` : "<div></div>"}${pub.logements.length ? `<div class="sec"><h3>Les logements</h3>${htmlLogements(pub)}</div>` : "<div></div>"}</div>` : "";
  return `<div class="hero">${hero ? `<img class="fond" src="${esc(hero)}" alt="">` : ""}
 <div class="haut"><div class="logo">${htmlLogoGroupe({ symboleUrl: logo, variante: "fonce", hauteur: 56 })}</div>${lieu ? `<div class="ville">${esc(lieu)}</div>` : ""}</div>
 <div class="bloc"><div class="kick">${esc(pub.strategie)} · Opportunité investisseur${suffixeReferenceBien(pub)}</div><h1>${esc(pub.titre || "Opportunité d'investissement")}</h1>${pub.accroche ? `<div class="acc">${esc(pub.accroche)}</div>` : ""}</div>
</div>
<div class="kpis">${htmlIndicateurs(pub)}</div>
<div class="corps"><div>${gauche}</div><div>${droite}</div></div>
${tables}
${htmlAppelAction(pub)}
<div class="bas">${htmlMentions(pub)}<div class="pied"><span>${htmlCoordonnees(pub) || "<b>Profero Invest</b>"}</span><span>${piedDroit(pub, ref)}</span></div></div>`;
}

function corpsC(pub, logo, ref) {
  const bande = pub.photos.slice(0, 4).map((p) => urlSure(p.url)).filter(Boolean);
  const lieu = pub.localisation?.ville || pub.ville || pub.secteur;
  const col1 = [
    (pub.description || typologie(pub)) ? `<div class="sec"><h3>Le projet</h3>${ligneTypo(pub)}${pub.description ? `<p class="desc">${esc(pub.description)}</p>` : ""}</div>` : "",
    pub.points_forts.length ? `<div class="sec"><h3>Points forts</h3>${htmlPointsForts(pub)}</div>` : "",
  ].join("");
  const col2 = [
    pub.financement.length ? `<div class="sec"><h3>Financement et investissement</h3><div class="fin">${htmlFinancement(pub)}</div></div>` : "",
    pub.logements.length ? `<div class="sec"><h3>Les logements</h3>${htmlLogements(pub)}</div>` : "",
    pub.localisation && htmlLocalisation(pub) ? `<div class="sec"><h3>Localisation</h3>${htmlLocalisation(pub)}</div>` : "",
    pub.risques.length ? `<div class="sec"><h3>Risques identifiés</h3>${htmlRisques(pub)}</div>` : "",
  ].join("");
  return `<div class="tete">${htmlLogoGroupe({ symboleUrl: logo, variante: "clair", hauteur: 52 })}<div class="ti"><div class="kick">${esc(pub.strategie)} · Fiche d'analyse${suffixeReferenceBien(pub)}</div><h1>${esc(pub.titre || "Opportunité d'investissement")}</h1>${lieu ? `<div class="meta">${esc(lieu)}</div>` : ""}</div></div>
${pub.accroche ? `<div class="acc">${esc(pub.accroche)}</div>` : ""}
<div class="tuiles">${htmlIndicateurs(pub)}</div>
<div class="l2"><div>${col1}</div><div>${col2}</div></div>
${bande.length ? `<div class="bande">${bande.map((u) => `<img src="${esc(u)}" alt="">`).join("")}</div>` : ""}
${htmlAppelAction(pub)}
<div class="bas">${htmlMentions(pub)}<div class="pied"><span>${htmlCoordonnees(pub) || "<b>Profero Invest</b>"}</span><span>${piedDroit(pub, ref)}</span></div></div>`;
}

/**
 * Corps de la fiche et sa feuille de style (portée : `.pf-fiche-a` ou `.pf-fiche-c`).
 * Permet d'insérer la fiche dans une page sans cadre.
 * Options : `reference` (référence de l'opportunité, en pied), `filigrane` (texte posé sur la page),
 * `cleCarte` (clé Google Maps : carte de la ville sur la fiche A ; absente → pas de carte).
 * @returns {{ css: string, corps: string, classe: string }}
 */
export function construireFiche(pub, { logoUrl = LOGO_FICHE_DEFAUT, reference = "", filigrane = null, cleCarte = "" } = {}) {
  const variante = pub?.variante === "C" ? "C" : "A";
  const classe = `pf-fiche-${variante.toLowerCase()}`;
  const R = `.${classe}`;
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  const css = variante === "C" ? cssC(R) : cssA(R);
  const ref = typeof reference === "string" ? reference.trim() : "";
  const corps = `<div class="${classe}">${variante === "C" ? corpsC(pub, logo, ref) : corpsA(pub, logo, ref, cleCarte)}${htmlFiligrane(filigrane)}</div>`;
  return { css, corps, classe };
}

// Lecture sur smartphone (hors impression) : la fiche prend la largeur de l'écran,
// les colonnes passent l'une sous l'autre. Seuil 700 px : l'aperçu de l'éditeur (794 px) n'est pas touché.
const CSS_MOBILE = `@media screen and (max-width:700px){body{padding:0!important}
.pf-fiche-a,.pf-fiche-c{width:100%!important;min-height:0!important;box-shadow:none}
.pf-fiche-a .corps,.pf-fiche-a .tables,.pf-fiche-c .l2{grid-template-columns:1fr!important;gap:0!important}
.pf-fiche-a .kpis{grid-auto-flow:row!important;grid-template-columns:1fr 1fr!important}
.pf-fiche-a .kpis .k{border-left:0!important;border-top:1px solid rgba(214,168,76,.25)}
.pf-fiche-a .hero{height:300px}.pf-fiche-a .hero h1{font-size:30px}.pf-fiche-a .hero .haut,.pf-fiche-a .hero .bloc{padding-left:16px!important;padding-right:16px!important}
.pf-fiche-a .corps,.pf-fiche-a .tables{padding-left:16px!important;padding-right:16px!important}
.pf-fiche-c .tete{flex-direction:column;align-items:flex-start;padding:18px 16px 14px!important}.pf-fiche-c .tete .ti{text-align:left}.pf-fiche-c .tete::after{left:16px}
.pf-fiche-c .acc,.pf-fiche-c .tuiles,.pf-fiche-c .l2,.pf-fiche-c .bande{margin-left:16px!important;margin-right:16px!important;padding-left:0!important;padding-right:0!important}
.pf-fiche-c .tuiles{grid-template-columns:1fr 1fr!important}.pf-fiche-c .bande{grid-auto-flow:row!important;grid-template-columns:1fr 1fr!important}
.pf-fiche-a .cta,.pf-fiche-c .cta{margin-left:16px!important;margin-right:16px!important}
.pf-fiche-a .bas,.pf-fiche-c .bas{padding-left:16px!important;padding-right:16px!important}
.pf-fiche-a .pied,.pf-fiche-c .pied{flex-direction:column}}`;

/** Document HTML complet de la fiche (aperçu dans un cadre, ou impression en tâche 11). */
export function construireHtmlFicheCommerciale(pub, opts = {}) {
  const { css, corps } = construireFiche(pub, opts);
  return documentHtml({ titre: `Fiche — ${pub?.titre || "Opportunité"}`, css, corps, marges: "24px 0", fond: "#e9ebef" })
    .replace("</style>", `.pf-fiche-a,.pf-fiche-c{margin:0 auto}@page{size:A4 portrait;margin:0}@media print{body{background:#fff;padding:0}.pf-fiche-a,.pf-fiche-c{box-shadow:none}}${CSS_MOBILE}</style>`);
}
