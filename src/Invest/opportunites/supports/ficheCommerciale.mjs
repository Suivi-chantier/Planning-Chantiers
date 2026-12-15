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
//
// Mise en page A4 (tâche 3f réseaux) : la fiche est faite de « rangées »
// (photo, indicateurs, colonnes, tableaux, appel à l'action) composées de blocs
// qu'on ne coupe jamais. Sans plan, elle tient sur une page comme avant ; avec
// le plan de `paginationFiche.mjs` (calculé sur des hauteurs mesurées par le
// navigateur, `mesureFiche.js`), elle est rendue en pages A4 explicites
// (`section.pg`, hauteur fixe, saut de page CSS) : une page, une page resserrée,
// ou N pages avec un petit en-tête dès la page 2 et, sur CHAQUE page, le pied
// complet (mention prévisionnelle obligatoire, mentions, coordonnées) et
// « Page n / N ». Aperçu, impression et PDF reçoivent ce même HTML.

import { htmlLogoGroupe } from "../../logoGroupe.mjs";
import {
  CHARTE_FICHE as C, LOGO_FICHE_DEFAUT, esc, urlSure, documentHtml, FICHE_LARGEUR, FICHE_HAUTEUR,
  htmlIndicateurs, htmlPointsForts, htmlFinancement, htmlLogements, htmlRisques, htmlLocalisation, htmlMentions, htmlCoordonnees, texteValidite,
  typologie, htmlAppelAction, cssAppelAction, htmlFiligrane, cssFiligrane, suffixeReferenceBien,
  estContactConseiller, cssContactConseiller,
} from "./commun.mjs";
import { htmlCarteVille, cssCarteVille, TAILLE_CARTE_FICHE } from "./carteVille.mjs";
import { HAUTEUR_PAGE_FICHE, planUnePage, planCouvre } from "./paginationFiche.mjs";
import { htmlImageVisuel, htmlMentionPleinCadre, cssVisuel, aProjection, pleinDansLeFlux } from "../natureVisuel.mjs";
import { villeOuSecteur } from "./lieuPublic.mjs";

export const VARIANTES = Object.freeze({ A: "fiche-a", C: "fiche-c" });

// ─── Feuilles de style (portée limitée à la racine pour pouvoir les mêler à une page) ───
const base = (R) => `
${R}{width:${FICHE_LARGEUR}px;min-height:${FICHE_HAUTEUR}px;background:#fff;color:${C.encre};font:11px/1.4 Inter,Arial,sans-serif;position:relative;display:flex;flex-direction:column;box-shadow:0 2px 14px rgba(7,20,38,.18);overflow:hidden}
${R} *{box-sizing:border-box;min-width:0}
${R}.pg{margin:0 auto 18px;break-before:page;page-break-before:always}
${R}.pg:first-child{break-before:auto;page-break-before:auto}
${R}.fixe{height:${HAUTEUR_PAGE_FICHE}px;min-height:0}
${R}.mesure{min-height:0}
${R} .ech{flex:1 0 auto;display:flex;flex-direction:column;transform-origin:top left}
${R} .flux{flex:1 1 auto;display:flex;flex-direction:column;min-height:0}
${R}.fixe .flux{overflow:hidden}
${R} .bas{flex:none}
${R} [data-col]{align-self:start}
${R} .suite{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:18px 30px 10px;border-bottom:2px solid ${C.marine900};position:relative;margin-bottom:14px}
${R} .suite::after{content:"";position:absolute;left:30px;bottom:-5px;width:110px;height:2px;background:${C.or500}}
${R} .suite .st{text-align:right;font-size:9.5px;color:${C.discret}}
${R} .suite .st b{display:block;font:700 16px/1.1 "Barlow Condensed",Arial,sans-serif;color:${C.marine900};margin-bottom:2px}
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
${cssCarteVille(R)}
${R}.serre .hero{height:250px}
${R}.serre .hero .haut{padding:16px 30px}
${R}.serre .hero .bloc{padding-bottom:16px}
${R}.serre .hero h1{font-size:33px}
${R}.serre .kpis .k{padding:10px 12px 9px}
${R}.serre .corps{padding-top:14px;gap:18px}
${R}.serre .tables{gap:18px}
${R}.serre .sec{margin-bottom:9px}
${R}.serre .gal{gap:5px;margin-bottom:9px}
${R}.serre .gal img{height:72px}
${R}.serre .gal img:first-child:nth-last-child(odd){height:100px}
${R}.serre .cta{margin-top:6px;padding:7px 12px}
${R}.serre .bas{padding:8px 30px 10px}`;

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
${R}.serre .tete{padding:18px 30px 10px}
${R}.serre .acc{margin-top:10px}
${R}.serre .tuiles{margin-top:10px;gap:8px}
${R}.serre .tuiles .k{padding:8px 10px 7px}
${R}.serre .l2{padding-top:10px;gap:18px}
${R}.serre .sec{margin-bottom:8px}
${R}.serre .bande img{height:78px}
${R}.serre .cta{margin-top:6px;padding:7px 12px}
${R}.serre .bas{padding:8px 30px 10px}
`;

const piedDroit = (pub, ref, n = 1, total = 1) => esc([ref ? `Réf. ${ref}` : "", texteValidite(pub.validite), total > 1 ? `Page ${n} / ${total}` : ""].filter(Boolean).join(" · "));
const ligneTypo = (pub) => { const t = typologie(pub); return `<p class="typo">${esc(pub.strategie)}${t ? ` · ${esc(t)}` : ""}</p>`; };

// ─── Rangées et blocs ────────────────────────────────────────────────────────
// Rangée simple : un seul bloc (sa clé = celle de la rangée). Rangée à colonnes :
// des blocs `data-bloc` dans des colonnes `data-col`. Un bloc n'est jamais coupé.
const rangSimple = (cle, html) => ({ cle, html, colonnes: [[{ cle, html }]] });
const rangColonnes = (cle, classe, colonnes) => ({ cle, classe, colonnes });
const bloc = (cle, html) => ({ cle, html });
const sec = (cle, titre, contenu) => bloc(cle, `<div class="sec" data-bloc="${cle}"><h3>${titre}</h3>${contenu}</div>`);
// « Le projet » retiré des informations publiées (tâche 3l réseaux) : bloc absent, donc ni rendu ni mesuré (pagination A4).
const blocProjet = (pub) => (pub.informations?.projet !== false && (pub.description || typologie(pub)) ? sec("projet", "Le projet", `${ligneTypo(pub)}${pub.description ? `<p class="desc">${esc(pub.description)}</p>` : ""}`) : null);

/** Carte de la ville : retirée si décochée dans les informations publiées (tâche 3l réseaux). */
const carteAffichee = (pub) => pub?.informations?.carte_ville !== false;

function rangsA(pub, logo, cleCarte) {
  const hero = urlSure(pub.photos[0]?.url);
  // Visuel de projection (tâche P2 réseaux) : mention incrustée sur l'image, non retirable.
  const autres = pub.photos.slice(1, 5).map((p) => ({ u: urlSure(p.url), p })).filter((x) => x.u);
  const lieu = villeOuSecteur(pub.localisation?.ville || pub.ville, pub.secteur); // ville mise en forme (tâche P2c réseaux)
  const gauche = [
    blocProjet(pub),
    pub.points_forts.length ? sec("points", "Points forts", htmlPointsForts(pub)) : null,
    pub.risques.length ? sec("risques", "Risques identifiés", htmlRisques(pub)) : null,
  ].filter(Boolean);
  const droite = [
    autres.length ? bloc("galerie", `<div data-bloc="galerie"><div class="gal">${autres.map(({ u, p }) => htmlImageVisuel(u, p)).join("")}</div></div>`) : null,
    // Carte Google de la VILLE seulement (jamais l'adresse ni des coordonnées), sous la mention ; sans clé : rien.
    pub.localisation && htmlLocalisation(pub) ? sec("localisation", "Localisation", `${htmlLocalisation(pub)}${carteAffichee(pub) ? htmlCarteVille(pub.localisation.ville, { cle: cleCarte, ...TAILLE_CARTE_FICHE }) : ""}`) : null,
  ].filter(Boolean);
  const rangs = [
    // Mention d'un rendu en photo principale (tâche 3n réseaux) : première ligne du bloc titre, à droite.
    // Le bloc est ancré en bas de l'en-tête : la mention le prolonge vers le haut, sans jamais couvrir
    // le logo, la ville, la référence, le titre ni l'accroche (avant : position fixe, sur le logo au téléphone).
    rangSimple("hero", `<div class="hero">${hero ? `<img class="fond" src="${esc(hero)}" alt="">` : ""}
 <div class="haut"><div class="logo">${htmlLogoGroupe({ symboleUrl: logo, variante: "fonce", hauteur: 56 })}</div>${lieu ? `<div class="ville">${esc(lieu)}</div>` : ""}</div>
 <div class="bloc">${hero ? htmlMentionPleinCadre(pub.photos[0]) : ""}<div class="kick">${esc(pub.strategie)} · Opportunité investisseur${suffixeReferenceBien(pub)}</div><h1>${esc(pub.titre || "Opportunité d'investissement")}</h1>${pub.accroche ? `<div class="acc">${esc(pub.accroche)}</div>` : ""}</div>
</div>`),
    rangSimple("kpis", `<div class="kpis">${htmlIndicateurs(pub)}</div>`),
    rangColonnes("corps", "corps", [gauche, droite]),
  ];
  if (pub.financement.length || pub.logements.length) {
    rangs.push(rangColonnes("tables", "tables", [
      pub.financement.length ? [sec("financement", "Financement et investissement", `<div class="fin">${htmlFinancement(pub)}</div>`)] : [],
      pub.logements.length ? [sec("logements", "Les logements", htmlLogements(pub))] : [],
    ]));
  }
  rangs.push(rangSimple("cta", htmlAppelAction(pub)));
  return rangs;
}

function rangsC(pub, logo) {
  const bande = pub.photos.slice(0, 4).map((p) => ({ u: urlSure(p.url), p })).filter((x) => x.u);
  const lieu = villeOuSecteur(pub.localisation?.ville || pub.ville, pub.secteur); // ville mise en forme (tâche P2c réseaux)
  const col1 = [
    blocProjet(pub),
    pub.points_forts.length ? sec("points", "Points forts", htmlPointsForts(pub)) : null,
  ].filter(Boolean);
  const col2 = [
    pub.financement.length ? sec("financement", "Financement et investissement", `<div class="fin">${htmlFinancement(pub)}</div>`) : null,
    pub.logements.length ? sec("logements", "Les logements", htmlLogements(pub)) : null,
    pub.localisation && htmlLocalisation(pub) ? sec("localisation", "Localisation", htmlLocalisation(pub)) : null,
    pub.risques.length ? sec("risques", "Risques identifiés", htmlRisques(pub)) : null,
  ].filter(Boolean);
  const rangs = [
    rangSimple("tete", `<div class="tete">${htmlLogoGroupe({ symboleUrl: logo, variante: "clair", hauteur: 52 })}<div class="ti"><div class="kick">${esc(pub.strategie)} · Fiche d'analyse${suffixeReferenceBien(pub)}</div><h1>${esc(pub.titre || "Opportunité d'investissement")}</h1>${lieu ? `<div class="meta">${esc(lieu)}</div>` : ""}</div></div>`),
  ];
  if (pub.accroche) rangs.push(rangSimple("acc", `<div class="acc">${esc(pub.accroche)}</div>`));
  rangs.push(rangSimple("tuiles", `<div class="tuiles">${htmlIndicateurs(pub)}</div>`));
  rangs.push(rangColonnes("l2", "l2", [col1, col2]));
  if (bande.length) rangs.push(rangSimple("bande", `<div class="bande">${bande.map(({ u, p }) => htmlImageVisuel(u, p)).join("")}</div>`));
  rangs.push(rangSimple("cta", htmlAppelAction(pub)));
  return rangs;
}

/** Pied de CHAQUE page : mention prévisionnelle obligatoire (toujours première), autres mentions, coordonnées, référence, « Page n / N ». */
const htmlBas = (pub, ref, n, total) => `<div class="bas">${htmlMentions(pub)}<div class="pied"><span>${htmlCoordonnees(pub) || "<b>Profero Invest</b>"}</span><span>${piedDroit(pub, ref, n, total)}</span></div></div>`;

/** Petit en-tête des pages 2 et suivantes : logo, titre, référence de l'opportunité et du bien (déjà présents sur la fiche). */
function htmlEnteteSuite(pub, logo, ref) {
  const refBien = suffixeReferenceBien(pub).replace(/^ · /, "");
  const refs = [ref ? `Réf. ${esc(ref)}` : "", refBien].filter(Boolean).join(" · ");
  return `<div class="suite">${htmlLogoGroupe({ symboleUrl: logo, variante: "clair", hauteur: 30, compact: true })}<div class="st"><b>${esc(pub.titre || "Opportunité d'investissement")}</b>${refs}</div></div>`;
}

const htmlRang = (rang, colonnes) => (rang.html !== undefined
  ? `<div class="rg" data-rang="${rang.cle}">${rang.html}</div>`
  : `<div class="rg" data-rang="${rang.cle}"><div class="${rang.classe}">${colonnes.map((c) => `<div data-col>${c.map((cle) => rang.colonnes.flat().find((b) => b.cle === cle).html).join("")}</div>`).join("")}</div></div>`);

/** Le plan correspond-il à ces rangées (mêmes rangées, mêmes colonnes, chaque bloc une fois) ? */
function planCompatible(plan, rangs) {
  if (!plan || !Array.isArray(plan.pages) || !plan.pages.length) return false;
  const cles = rangs.flatMap((r) => r.colonnes.flat().map((b) => b.cle));
  if (!planCouvre(plan, cles)) return false;
  return plan.pages.every((p) => Array.isArray(p?.rangs) && p.rangs.every((pr) => {
    const r = rangs.find((x) => x.cle === pr.cle);
    return r && Array.isArray(pr.colonnes) && pr.colonnes.length === r.colonnes.length
      && pr.colonnes.every((c, i) => Array.isArray(c) && c.every((k) => r.colonnes[i].some((b) => b.cle === k)));
  }));
}

const deux = (n) => Math.round(n * 100) / 100;

/**
 * Corps de la fiche et sa feuille de style (portée : `.pf-fiche-a` ou `.pf-fiche-c`, portée par chaque page).
 * Options : `reference` (référence de l'opportunité, en pied), `filigrane` (texte posé sur chaque page),
 * `cleCarte` (clé Google Maps : carte de la ville sur la fiche A ; absente → pas de carte),
 * `plan` (plan de `paginationFiche.mjs` ; absent ou périmé → une page, comme avant),
 * `mesure` (document de mesure pour le navigateur : une page sans hauteur imposée + l'en-tête des pages suivantes).
 * @returns {{ css: string, corps: string, classe: string, plan: object }}
 */
export function construireFiche(pub, { logoUrl = LOGO_FICHE_DEFAUT, reference = "", filigrane = null, cleCarte = "", plan = null, mesure = false } = {}) {
  const variante = pub?.variante === "C" ? "C" : "A";
  const classe = `pf-fiche-${variante.toLowerCase()}`;
  const R = `.${classe}`;
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  // Carte du conseiller (tâche 3h réseaux) : feuille de style ajoutée seulement si elle est affichée.
  const css = (variante === "C" ? cssC(R) : cssA(R)) + (estContactConseiller(pub) ? cssContactConseiller(R, C) : "")
    // Visuels de projection (tâche P2 réseaux) : feuille de style de la mention seulement s'il y en a un.
    + (aProjection(pub) ? cssVisuel(R, { taille: 8.5, galerie: ".gal", hauteurSeule: 130, plein: pleinDansLeFlux(8), taillePlein: 11 }) : "");
  const ref = typeof reference === "string" ? reference.trim() : "";
  const rangs = variante === "C" ? rangsC(pub, logo) : rangsA(pub, logo, cleCarte);
  const mesure_ = !!mesure;
  const fixe = !mesure_ && planCompatible(plan, rangs);
  const p = fixe ? plan : planUnePage(rangs);
  const total = p.pages.length;
  const serre = fixe && p.mode === "serre" ? " serre" : "";
  const entete = htmlEnteteSuite(pub, logo, ref);
  const pages = p.pages.map((page, i) => {
    const n = i + 1;
    const f = fixe && Number(page.facteur) > 0 && Number(page.facteur) < 1 ? Number(page.facteur) : 1;
    const style = f < 1 ? ` style="flex:none;width:${deux(FICHE_LARGEUR / f)}px;height:${deux(HAUTEUR_PAGE_FICHE / f)}px;transform:scale(${f})"` : "";
    const lignes = page.rangs.map((pr) => htmlRang(rangs.find((r) => r.cle === pr.cle), pr.colonnes)).join("\n");
    // Document de mesure : le pied porte « Page n / N » pour avoir la hauteur des pages multiples.
    const bas = htmlBas(pub, ref, n, mesure_ ? 2 : total);
    return `<section class="pg ${classe}${serre}${fixe ? " fixe" : ""}${mesure_ ? " mesure" : ""}" data-page="${n}" data-pages="${total}"${mesure_ ? ' data-mesure="page"' : ""}><div class="ech"${style}>${n > 1 ? entete : ""}<div class="flux">${lignes}</div>${bas}</div>${htmlFiligrane(filigrane)}</section>`;
  }).join("\n");
  const enteteMesure = mesure_ ? `<div class="${classe} mesure" data-mesure="suite" style="min-height:0;margin:24px auto 0">${entete}</div>` : "";
  const corps = `<div class="pf-fiche-pages">${pages}</div>${enteteMesure}`;
  return { css, corps, classe, plan: { ...p, mesure: fixe } };
}

// Lecture sur smartphone (hors impression) : la fiche prend la largeur de l'écran,
// les colonnes passent l'une sous l'autre. En-tête (tâche 3n réseaux) : au moins 300 px, et il
// s'agrandit si le titre est long, pour que le bloc titre (et la mention d'un rendu) ne remonte
// jamais sur le logo ni la ville. Seuil 700 px : l'aperçu de l'éditeur (794 px) n'est pas touché.
const CSS_MOBILE = `@media screen and (max-width:700px){body{padding:0!important}
.pf-fiche-a,.pf-fiche-c{width:100%!important;min-height:0!important;height:auto!important;box-shadow:none}
.pf-fiche-a .ech,.pf-fiche-c .ech{width:100%!important;height:auto!important;transform:none!important}
.pf-fiche-a .flux,.pf-fiche-c .flux{overflow:visible!important}
.pf-fiche-a .suite,.pf-fiche-c .suite{padding-left:16px!important;padding-right:16px!important}
.pf-fiche-a .corps,.pf-fiche-a .tables,.pf-fiche-c .l2{grid-template-columns:1fr!important;gap:0!important}
.pf-fiche-a .kpis{grid-auto-flow:row!important;grid-template-columns:1fr 1fr!important}
.pf-fiche-a .kpis .k{border-left:0!important;border-top:1px solid rgba(214,168,76,.25)}
.pf-fiche-a .hero{height:auto;min-height:300px;display:flex;flex-direction:column}.pf-fiche-a .hero .bloc{position:relative;margin-top:auto}.pf-fiche-a .hero h1{font-size:30px}.pf-fiche-a .hero .haut,.pf-fiche-a .hero .bloc{padding-left:16px!important;padding-right:16px!important}
.pf-fiche-a .corps,.pf-fiche-a .tables{padding-left:16px!important;padding-right:16px!important}
.pf-fiche-c .tete{flex-direction:column;align-items:flex-start;padding:18px 16px 14px!important}.pf-fiche-c .tete .ti{text-align:left}.pf-fiche-c .tete::after{left:16px}
.pf-fiche-c .acc,.pf-fiche-c .tuiles,.pf-fiche-c .l2,.pf-fiche-c .bande{margin-left:16px!important;margin-right:16px!important;padding-left:0!important;padding-right:0!important}
.pf-fiche-c .tuiles{grid-template-columns:1fr 1fr!important}.pf-fiche-c .bande{grid-auto-flow:row!important;grid-template-columns:1fr 1fr!important}
.pf-fiche-a .cta,.pf-fiche-c .cta{margin-left:16px!important;margin-right:16px!important}
.pf-fiche-a .bas,.pf-fiche-c .bas{padding-left:16px!important;padding-right:16px!important}
.pf-fiche-a .pied,.pf-fiche-c .pied{flex-direction:column}}`;

/** Document HTML complet de la fiche (aperçu dans un cadre, impression, PDF) ; mêmes options que `construireFiche`. */
export function construireHtmlFicheCommerciale(pub, opts = {}) {
  const { css, corps } = construireFiche(pub, opts);
  return documentHtml({ titre: `Fiche — ${pub?.titre || "Opportunité"}`, css, corps, marges: "24px 0", fond: "#e9ebef" })
    .replace("</style>", `.pf-fiche-a,.pf-fiche-c{margin:0 auto}@page{size:A4 portrait;margin:0}@media print{body{background:#fff;padding:0}.pf-fiche-a,.pf-fiche-c,.pf-fiche-a.pg,.pf-fiche-c.pg{box-shadow:none;margin:0}}${CSS_MOBILE}</style>`);
}
