// src/Invest/opportunites/supports/imageDiffusion.mjs — image de diffusion
// 1080 × 1350 px, variante A « Prestige » (tâche 10 : rendu HTML ; tâche 12 :
// filigrane « BROUILLON » si non diffusable ; la conversion en PNG est dans
// `imagePng.js`, côté navigateur).
//
// Réseaux sociaux, tâche 1 (09/12/2026) : trois formats de plus, même charte et
// mêmes données — story 1080 × 1920, carré 1080 × 1080, paysage 1200 × 627
// (voir FORMATS_IMAGE et `construireImage(pub, { format })`). Le format
// « portrait » (1080 × 1350, par défaut) garde EXACTEMENT son rendu d'origine.
//
// Module PUR. Reçoit l'objet de `construireDonneesPubliques` et renvoie du
// HTML. Photo principale plein cadre fondue dans le bleu nuit, titre, ville,
// 4 à 6 indicateurs en cartes or sur bleu nuit, mention prévisionnelle
// obligatoire (toujours présente), coordonnées commerciales.

import { htmlLogoGroupe } from "../../logoGroupe.mjs";
import { MENTION_PREVISIONNELLE } from "../../ficheClientInvestisseur.mjs";
import { estMentionObligatoire } from "./reglagesModeles.mjs";
import {
  CHARTE_FICHE as C, LOGO_FICHE_DEFAUT, esc, urlSure, documentHtml, IMAGE_LARGEUR, IMAGE_HAUTEUR, texteValidite, htmlCoordonnees, htmlFiligrane, cssFiligrane, suffixeReferenceBien,
  estContactConseiller,
} from "./commun.mjs";
import { photoValide, telephoneLisible } from "./carteConseiller.mjs";
import { htmlMentionPleinCadre, cssVisuel, pleinDansLeFlux, pleinAuDessusDuTitre } from "../natureVisuel.mjs";
import { villeOuSecteur } from "./lieuPublic.mjs"; // ville mise en forme (tâche P2c réseaux)

// Tâches P2 / P2b réseaux : la photo de fond est la photo principale du support, réelle ou
// visuel de projection (décision de Matthieu du 10/12/2026). Pour un rendu, la mention
// « Visuel de projection, non contractuel » est incrustée sur la photo (cartouche sombre au
// contour or, au-dessus du dégradé), à l'écart du logo, de la ville et du titre ; non retirable.
// Tâche 3n réseaux : à droite, juste au-dessus du bloc titre (portrait : posée sur le bloc titre ;
// story et carré : dans la colonne, juste avant le titre ; paysage : coin bas-droit de la photo,
// qui ne porte pas de titre). Jamais une position fixe qui pourrait tomber sur le logo.
const cssProjectionFond = (R, pub, taille, plein) => (pub?.photos?.[0]?.projection === true ? cssVisuel(R, { taille, plein }) : "");

// ─── Tâche 3h réseaux : carte du conseiller, en version sobre ────────────────
// Sur l'image : nom et téléphone du conseiller (pas d'e-mail, pas de lien : une
// image ne se clique pas), photo ronde seulement là où la place le permet
// (portrait et story). Coordonnées générales : rendu EXACTEMENT inchangé.
/** Coordonnées affichées sur une image. `photo` : afficher la photo ronde si la carte en a une. */
export function htmlCoordonneesImage(pub, { photo = false } = {}) {
  if (!estContactConseiller(pub)) return htmlCoordonnees(pub || { coordonnees: {} });
  const c = pub.coordonnees;
  const p = photo ? photoValide(c.photo) : "";
  const nom = typeof c.nom === "string" ? c.nom.trim() : "";
  const tel = telephoneLisible(c.telephone);
  return `${p ? `<img class="cph" src="${esc(p)}" alt="">` : ""}${[nom ? `<b>${esc(nom)}</b>` : "", tel ? esc(tel) : ""].filter(Boolean).join(" · ")}`;
}
const cssPhotoConseiller = (R, taille) => `
${R} .cph{display:inline-block;width:${taille}px;height:${taille}px;border-radius:50%;object-fit:cover;border:2px solid ${C.or500};vertical-align:middle;margin-right:${Math.round(taille / 4)}px}
`;

const R = ".pf-image";

export const cssImage = () => `
${R}{position:relative;width:${IMAGE_LARGEUR}px;height:${IMAGE_HAUTEUR}px;background:${C.marine900};color:#fff;font:400 22px/1.35 Inter,Arial,sans-serif;overflow:hidden}
${R} *{box-sizing:border-box;min-width:0}
${R} .fond{position:absolute;left:0;top:0;width:100%;height:820px;object-fit:cover}
${R} .voile{position:absolute;inset:0;background:linear-gradient(180deg,rgba(7,20,38,.35) 0%,rgba(7,20,38,.15) 20%,rgba(7,20,38,.82) 52%,${C.marine900} 66%)}
${R} .haut{position:absolute;left:56px;right:56px;top:48px;display:flex;justify-content:space-between;align-items:flex-start}
${R} .logo{display:block}
${R} .ville{font:600 22px Inter,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:${C.or500};background:rgba(7,20,38,.78);border:2px solid rgba(214,168,76,.6);border-radius:99px;padding:12px 28px}
${R} .titre{position:absolute;left:56px;right:56px;top:500px}
${R} .kick{font:600 22px Inter,Arial,sans-serif;color:${C.or500};letter-spacing:.14em;text-transform:uppercase}
${R} h1{margin:12px 0 14px;font:700 92px/0.98 "Barlow Condensed",Arial,sans-serif;color:#fff}
${R} .acc{font-size:28px;color:#e5eaf3;max-width:900px}
${R} .or{width:150px;height:5px;background:${C.or500};margin:22px 0 0}
${R} .cartes{position:absolute;left:56px;right:56px;top:830px;display:grid;grid-template-columns:repeat(var(--cols,3),1fr);gap:18px}
${R} .k{border:2px solid rgba(214,168,76,.4);background:rgba(19,52,119,.28);border-radius:16px;padding:16px 22px 14px}
${R} .k b{display:block;font:700 54px/1 "Barlow Condensed",Arial,sans-serif;color:${C.or500};white-space:nowrap}
${R} .k i{display:block;font-style:normal;font-size:20px;color:#d3dbe9;margin-top:8px;line-height:1.25}
${R} .k small{display:block;font-size:15px;color:#8e9bb3;margin-top:3px}
${R} .bas{position:absolute;left:56px;right:56px;bottom:34px}
${R} .mo{margin:0 0 6px;font-size:15.5px;line-height:1.3;color:#c9d2e2}
${R} .mc{margin:0 0 4px;font-size:14.5px;line-height:1.3;color:#9aa6bd}
${R} .pied{display:flex;justify-content:space-between;gap:20px;border-top:2px solid ${C.or500};margin-top:10px;padding-top:12px;font-size:19px;color:#e5eaf3}
${R} .pied b{color:#fff}
${cssFiligrane(R)}${R} .fil span{font-size:72px;border-width:6px;padding:10px 34px;border-radius:16px;color:rgba(230,60,60,.42);border-color:rgba(230,60,60,.42)}
`;

/** Corps et feuille de style (portée `.pf-image`). Option `filigrane` : texte posé sur toute l'image.
 *  Option `format` : "portrait" (défaut, 1080 × 1350), "story", "carre" ou "paysage" (voir FORMATS_IMAGE). */
export function construireImage(pub, { logoUrl = LOGO_FICHE_DEFAUT, filigrane = null, format = "portrait" } = {}) {
  if (format && format !== "portrait") return construireImageReseau(pub, { logoUrl, filigrane, format: formatImage(format) });
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  const photo = urlSure(pub.photos[0]?.url);
  const lieu = villeOuSecteur(pub.localisation?.ville || pub.ville, pub.secteur);
  const cartes = pub.indicateurs.map((i) => `<div class="k"><b>${esc(i.texte)}</b><i>${esc(i.libelle)}</i>${i.nature ? `<small>${esc(i.nature)}</small>` : ""}</div>`).join("");
  const mentions = pub.mentions.map((m, i) => `<p class="${i === 0 ? "mo" : "mc"}">${esc(m)}</p>`).join("");
  const corps = `<div class="pf-image" style="width:${IMAGE_LARGEUR}px;height:${IMAGE_HAUTEUR}px">
 ${photo ? `<img class="fond" src="${esc(photo)}" alt="">` : ""}<div class="voile"></div>
 <div class="haut"><div class="logo">${htmlLogoGroupe({ symboleUrl: logo, variante: "fonce", hauteur: 104 })}</div>${lieu ? `<div class="ville">${esc(lieu)}</div>` : ""}</div>
 <div class="titre">${photo ? htmlMentionPleinCadre(pub.photos[0]) : ""}<div class="kick">${esc(pub.strategie)} · Opportunité investisseur${suffixeReferenceBien(pub)}</div><h1>${esc(pub.titre || "Opportunité d'investissement")}</h1>${pub.accroche ? `<div class="acc">${esc(pub.accroche)}</div>` : ""}<div class="or"></div></div>
 <div class="cartes" style="--cols:${pub.indicateurs.length === 4 ? 2 : 3}">${cartes}</div>
 <div class="bas">${mentions}<div class="pied"><span>${htmlCoordonneesImage(pub, { photo: true }) || "<b>Profero Invest</b>"}</span><span>${esc(texteValidite(pub.validite))}</span></div></div>
 ${htmlFiligrane(filigrane)}</div>`;
  const css = cssImage() + (estContactConseiller(pub) ? cssPhotoConseiller(R, 46) : "") + cssProjectionFond(R, pub, 22, pleinAuDessusDuTitre(16));
  return { css, corps, classe: "pf-image", largeur: IMAGE_LARGEUR, hauteur: IMAGE_HAUTEUR };
}

/** Document HTML complet de l'image (1080 × 1350 par défaut ; option `format`). */
export function construireHtmlImageDiffusion(pub, opts = {}) {
  const { css, corps } = construireImage(pub, opts);
  return documentHtml({ titre: `Image — ${pub?.titre || "Opportunité"}`, css: `${css}body{background:#0a0f1a}`, corps });
}

// ─── Formats réseaux sociaux (projet réseaux sociaux, tâche 1) ───────────────
// Story, carré et paysage : même charte (bleu nuit / or, logo Groupe), mêmes
// données publiques. Différences avec le portrait :
//  - nombre d'indicateurs plafonné par format (les premiers choisis) ;
//  - un indicateur sans vrai chiffre (« à confirmer ») n'est jamais affiché ;
//  - textes coupés au mot (« … ») pour ne jamais sortir du cadre ;
//  - la mention prévisionnelle est TOUJOURS là, en entier, en bas : si elle
//    manquait dans les données, elle est rajoutée (non retirable).

/** Formats d'image proposés. `variante` : valeur enregistrée au registre des supports. */
export const FORMATS_IMAGE = Object.freeze([
  Object.freeze({ id: "portrait", libelle: "Portrait", reseaux: "Instagram, Facebook, LinkedIn (fil)", largeur: IMAGE_LARGEUR, hauteur: IMAGE_HAUTEUR, indicateursMax: 6, variante: "A" }),
  Object.freeze({ id: "story", libelle: "Story", reseaux: "Instagram, Facebook, statut WhatsApp", largeur: 1080, hauteur: 1920, indicateursMax: 4, variante: "A-story" }),
  Object.freeze({ id: "carre", libelle: "Carré", reseaux: "Instagram, Facebook (fil)", largeur: 1080, hauteur: 1080, indicateursMax: 3, variante: "A-carre" }),
  Object.freeze({ id: "paysage", libelle: "Paysage", reseaux: "LinkedIn, Facebook (lien)", largeur: 1200, hauteur: 627, indicateursMax: 3, variante: "A-paysage" }),
]);
export const FORMAT_IMAGE_DEFAUT = "portrait";

/** Format connu, ou le portrait par défaut. */
export const formatImage = (id) => FORMATS_IMAGE.find((f) => f.id === id) || FORMATS_IMAGE[0];

/** Un indicateur n'est affiché que s'il porte un vrai chiffre (jamais « à confirmer »). Même règle que le texte de publication. */
const txt = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
export const indicateurChiffre = (i) => !!i && !!txt(i.texte) && !/à confirmer/i.test(i.texte) && !/à confirmer/i.test(i.nature || "") && /\d/.test(i.texte);

/** Indicateurs affichés pour un format : vrais chiffres seulement, plafonnés. */
export const indicateursDuFormat = (pub, format) => (pub?.indicateurs || []).filter(indicateurChiffre).slice(0, formatImage(format).indicateursMax);

/** Coupe au mot, avec « … » : un texte long ne déborde jamais du cadre. */
export function couper(texte, max) {
  const t = txt(texte);
  if (t.length <= max) return t;
  const c = t.slice(0, max - 1);
  const i = c.lastIndexOf(" ");
  return `${(i > max * 0.6 ? c.slice(0, i) : c).replace(/[ ,;:.·–-]+$/, "")}…`;
}

/** Mentions de l'image : la mention prévisionnelle d'abord et en entier (rajoutée si absente), puis les autres. */
export function mentionsImage(pub) {
  const liste = (pub?.mentions || []).map(txt).filter(Boolean);
  const obligatoire = liste.find(estMentionObligatoire) || MENTION_PREVISIONNELLE;
  return { obligatoire, autres: liste.filter((m) => !estMentionObligatoire(m)) };
}

// Gabarit de chaque format : tailles de police (px) et longueurs maximales (caractères).
const GABARITS = {
  story: { pad: 64, logo: 104, ville: 24, kick: 24, h1: 96, h1Lignes: 3, acc: 32, carteVal: 62, carteLib: 22, cols: 2, mo: 19, mc: 16, pied: 21, titreMax: 70, accMax: 120, libMax: 40, autresMax: 280, villeMax: 32, photo: 1120, cta: true },
  carre: { pad: 48, logo: 84, ville: 20, kick: 20, h1: 74, h1Lignes: 2, acc: 26, carteVal: 46, carteLib: 18, cols: 3, mo: 15.5, mc: 13.5, pied: 17, titreMax: 46, accMax: 80, libMax: 32, autresMax: 160, villeMax: 28, photo: 640, cta: false },
  paysage: { pad: 36, logo: 64, ville: 15, kick: 15, h1: 50, h1Lignes: 2, acc: 19, carteVal: 31, carteLib: 14, cols: 3, mo: 12, mc: 11, pied: 13.5, titreMax: 44, accMax: 90, libMax: 30, autresMax: 140, villeMax: 24, photo: 470, cta: false },
};

function cssReseau(f) {
  const g = GABARITS[f.id];
  const R = `.pf-image-${f.id}`;
  const paysage = f.id === "paysage";
  return `
${R}{position:relative;width:${f.largeur}px;height:${f.hauteur}px;background:${C.marine900};color:#fff;font:400 ${g.acc}px/1.35 Inter,Arial,sans-serif;overflow:hidden}
${R} *{box-sizing:border-box;min-width:0}
${paysage
    ? `${R} .fond{position:absolute;left:0;top:0;width:${g.photo}px;height:100%;object-fit:cover}
${R} .voile{position:absolute;left:0;top:0;width:${g.photo}px;height:100%;background:linear-gradient(90deg,rgba(7,20,38,.25) 0%,rgba(7,20,38,.1) 55%,${C.marine900} 100%)}
${R} .haut{position:absolute;left:${g.pad}px;top:${g.pad}px;width:${g.photo - 2 * g.pad}px;display:flex;flex-direction:column;align-items:flex-start;gap:14px}
${R} .col{position:absolute;left:${g.photo}px;right:0;top:0;bottom:0;padding:${g.pad}px ${g.pad}px ${g.pad - 8}px;display:flex;flex-direction:column;gap:14px}`
    : `${R} .fond{position:absolute;left:0;top:0;width:100%;height:${g.photo}px;object-fit:cover}
${R} .voile{position:absolute;left:0;top:0;width:100%;height:${g.photo}px;background:linear-gradient(180deg,rgba(7,20,38,.35) 0%,rgba(7,20,38,.12) 30%,rgba(7,20,38,.8) 72%,${C.marine900} 100%)}
${R} .col{position:absolute;inset:0;padding:${g.pad}px ${g.pad}px ${Math.round(g.pad * 0.7)}px;display:flex;flex-direction:column;gap:${Math.round(g.pad * 0.36)}px}
${R} .haut{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-shrink:0}
${R} .vide{flex:1 1 auto;min-height:0}`}
${R} .ville{font:600 ${g.ville}px Inter,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:${C.or500};background:rgba(7,20,38,.78);border:2px solid rgba(214,168,76,.6);border-radius:99px;padding:${Math.round(g.ville * 0.5)}px ${Math.round(g.ville * 1.2)}px;white-space:nowrap;overflow:hidden;max-width:100%}
${R} .titre{flex:0 1 auto;min-height:0;overflow:hidden}
${R} .kick{font:600 ${g.kick}px Inter,Arial,sans-serif;color:${C.or500};letter-spacing:.14em;text-transform:uppercase;white-space:nowrap;overflow:hidden}
${R} h1{margin:${Math.round(g.h1 * 0.12)}px 0 ${Math.round(g.h1 * 0.14)}px;font:700 ${g.h1}px/0.98 "Barlow Condensed",Arial,sans-serif;color:#fff;max-height:${Math.ceil(g.h1 * 0.98 * g.h1Lignes) + 2}px;overflow:hidden}
${R} .acc{font-size:${g.acc}px;line-height:1.3;color:#e5eaf3;max-height:${Math.ceil(g.acc * 1.3 * 2) + 2}px;overflow:hidden}
${R} .or{width:${Math.round(g.h1 * 1.5)}px;height:${paysage ? 3 : 5}px;background:${C.or500};margin:${Math.round(g.h1 * 0.22)}px 0 0}
${R} .cartes{display:grid;grid-template-columns:repeat(var(--cols,${g.cols}),1fr);gap:${Math.round(g.pad * 0.3)}px;flex-shrink:0}
${R} .k{border:2px solid rgba(214,168,76,.4);background:rgba(19,52,119,.28);border-radius:${paysage ? 10 : 16}px;padding:${Math.round(g.carteVal * 0.3)}px ${Math.round(g.carteVal * 0.36)}px ${Math.round(g.carteVal * 0.26)}px;overflow:hidden}
${R} .k b{display:block;font:700 ${g.carteVal}px/1 "Barlow Condensed",Arial,sans-serif;color:${C.or500};white-space:nowrap}
${R} .k i{display:block;font-style:normal;font-size:${g.carteLib}px;color:#d3dbe9;margin-top:${Math.round(g.carteLib * 0.4)}px;line-height:1.25;max-height:${Math.ceil(g.carteLib * 1.25 * 2) + 1}px;overflow:hidden}
${R} .k small{display:block;font-size:${Math.round(g.carteLib * 0.75)}px;color:#8e9bb3;margin-top:3px}
${R} .cta{flex-shrink:0;display:flex;flex-direction:column;align-items:flex-start;gap:12px}
${R} .cta .bouton{display:inline-block;font:700 ${Math.round(g.h1 * 0.42)}px "Barlow Condensed",Arial,sans-serif;letter-spacing:.04em;color:${C.marine900};background:${C.or500};border-radius:99px;padding:14px 40px}
${R} .cta span{font-size:${g.pied}px;color:#e5eaf3}
${R} .bas{flex-shrink:0${paysage ? ";margin-top:auto" : ""}}
${R} .mo{margin:0 0 ${paysage ? 3 : 6}px;font-size:${g.mo}px;line-height:1.3;color:#c9d2e2}
${R} .mc{margin:0 0 4px;font-size:${g.mc}px;line-height:1.3;color:#9aa6bd}
${R} .pied{display:flex;justify-content:space-between;gap:16px;border-top:2px solid ${C.or500};margin-top:${paysage ? 6 : 10}px;padding-top:${paysage ? 7 : 12}px;font-size:${g.pied}px;color:#e5eaf3}
${R} .pied span{overflow:hidden}
${R} .pied span:last-child{white-space:nowrap;flex-shrink:0}
${R} .pied b{color:#fff}
${cssFiligrane(R)}${R} .fil span{font-size:${Math.round(Math.min(f.largeur, f.hauteur) / 15)}px;border-width:6px;padding:10px 34px;border-radius:16px;color:rgba(230,60,60,.42);border-color:rgba(230,60,60,.42)}
`;
}

/** Corps et feuille de style d'un format réseau (story, carré, paysage). */
function construireImageReseau(pub, { logoUrl, filigrane, format: f }) {
  const g = GABARITS[f.id];
  const classe = `pf-image-${f.id}`;
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  const photo = urlSure(pub?.photos?.[0]?.url);
  const lieu = couper(villeOuSecteur(pub?.localisation?.ville || pub?.ville, pub?.secteur), g.villeMax);
  const indics = indicateursDuFormat(pub, f.id);
  const cartes = indics.map((i) => `<div class="k"><b>${esc(txt(i.texte))}</b><i>${esc(couper(i.libelle, g.libMax))}</i>${i.nature ? `<small>${esc(couper(i.nature, 20))}</small>` : ""}</div>`).join("");
  const cols = f.id === "story" ? 2 : Math.max(1, Math.min(g.cols, indics.length));
  const { obligatoire, autres } = mentionsImage(pub);
  const mentions = `<p class="mo">${esc(obligatoire)}</p>${autres.length ? `<p class="mc">${esc(couper(autres.join(" "), g.autresMax))}</p>` : ""}`;
  const coord = htmlCoordonneesImage(pub, { photo: false });
  const coordCta = htmlCoordonneesImage(pub, { photo: f.id === "story" });
  const titre = `<div class="titre"><div class="kick">${esc(couper(pub?.strategie, 40))}${pub?.strategie ? " · " : ""}Opportunité investisseur${suffixeReferenceBien(pub, 20)}</div><h1>${esc(couper(pub?.titre, g.titreMax) || "Opportunité d'investissement")}</h1>${txt(pub?.accroche) ? `<div class="acc">${esc(couper(pub.accroche, g.accMax))}</div>` : ""}<div class="or"></div></div>`;
  const cta = g.cta ? `<div class="cta"><div class="bouton">Recevoir le dossier</div><span>${coordCta || "<b>Profero Invest</b>"}</span></div>` : "";
  const pied = `<div class="pied"><span>${g.cta ? "Adresse communiquée aux investisseurs qualifiés" : (coord ? `Recevoir le dossier : ${coord}` : "Recevoir le dossier : <b>Profero Invest</b>")}</span><span>${esc(texteValidite(pub?.validite))}</span></div>`;
  const bas = `<div class="bas">${mentions}${pied}</div>`;
  const logoHtml = `<div class="logo">${htmlLogoGroupe({ symboleUrl: logo, variante: "fonce", hauteur: g.logo })}</div>`;
  const villeHtml = lieu ? `<div class="ville">${esc(lieu)}</div>` : "";
  const mention = photo ? htmlMentionPleinCadre(pub.photos[0]) : "";
  const cartesHtml = cartes ? `<div class="cartes" style="--cols:${cols}">${cartes}</div>` : "";
  const contenu = f.id === "paysage"
    ? `<div class="haut">${logoHtml}${villeHtml}</div><div class="col">${titre}${cartesHtml}${bas}</div>`
    : `<div class="col"><div class="haut">${logoHtml}${villeHtml}</div><div class="vide"></div>${mention}${titre}${cartesHtml}${cta}${bas}</div>`;
  const corps = `<div class="${classe}" data-format="${f.id}" style="width:${f.largeur}px;height:${f.hauteur}px">
 ${photo ? `<img class="fond" src="${esc(photo)}" alt="">` : ""}<div class="voile"></div>${f.id === "paysage" ? mention : ""}
 ${contenu}
 ${htmlFiligrane(filigrane)}</div>`;
  const css = cssReseau(f) + (f.id === "story" && estContactConseiller(pub) ? cssPhotoConseiller(`.${classe}`, 64) : "") + cssProjectionFond(`.${classe}`, pub, f.id === "paysage" ? 16 : 20, f.id === "paysage" ? `left:auto;top:auto;right:${f.largeur - g.photo + 28}px;bottom:28px;max-width:${g.photo - 56}px` : pleinDansLeFlux(0));
  return { css, corps, classe, largeur: f.largeur, hauteur: f.hauteur, format: f.id };
}
