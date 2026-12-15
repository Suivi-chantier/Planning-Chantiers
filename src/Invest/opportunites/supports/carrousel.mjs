// src/Invest/opportunites/supports/carrousel.mjs — carrousel de 3 à 6 visuels
// enchaînés (projet « Opportunités — réseaux sociaux », étape 3, tâche 4).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `carrousel.js`. Conversion en PNG : `imagePng.js` (option
// `construire`, comme le plan des lots) ; PDF « document LinkedIn » :
// `carrouselPdf.js` (une page par visuel).
//
// Données : l'objet de `construireDonneesPlanLots` (données publiques de la
// version, plus le total des loyers lu dans le moteur). Rien d'autre n'est lu :
// jamais d'adresse, de vendeur, d'agence, de prix négocié ni de note (ils ne sont
// pas dans les données publiques, et aucun champ n'est copié en bloc).
//
// Visuels possibles, dans cet ordre, chacun SEULEMENT si ses données existent
// (et si le bloc des « Informations publiées » correspondant est coché, ce que les
// données publiques appliquent déjà) — jamais de visuel vide :
//   1. couverture      : photo principale (réelle ou visuel de projection, alors
//                        mention incrustée), titre, ville, référence du bien ;
//   2. chiffres clés   : les indicateurs de l'image de diffusion, mêmes textes
//                        (lus dans les données figées, jamais recalculés ;
//                        « à confirmer » jamais affiché comme un chiffre) ;
//   3. plan des lots   : le rendu de la tâche P1 (`construirePlanLots`), tel quel ;
//   4. rendu           : un visuel de projection de la sélection AUTRE que la
//                        couverture (si la couverture est le seul rendu, il n'est
//                        pas répété), mention incrustée ;
//   5. points forts    : 3 à 6, s'ils sont publiés ;
//   6. appel à l'action: « Recevoir le dossier complet », carte du conseiller ou
//                        coordonnées générales, validité, mentions complètes.
// Moins de 3 visuels : carrousel non proposé (raison visible). 6 au plus.
// Mention prévisionnelle sur CHAQUE visuel (en entier, non retirable) ;
// filigrane « BROUILLON » sur chaque visuel si la version n'est pas diffusable.

import { htmlLogoGroupe } from "../../logoGroupe.mjs";
import { CHARTE_FICHE as C, LOGO_FICHE_DEFAUT, esc, urlSure, documentHtml, texteValidite, htmlFiligrane, cssFiligrane, suffixeReferenceBien, estContactConseiller } from "./commun.mjs";
import { couper, mentionsImage, htmlCoordonneesImage, indicateursDuFormat } from "./imageDiffusion.mjs";
import { construirePlanLots, disponibilitePlanLots, FORMATS_PLAN_LOTS, formatPlanLots } from "./planLots.mjs";
import { villeOuSecteur } from "./lieuPublic.mjs";
import { coordonneesPropres, telephoneLisible, whatsappLisible, photoValide, initiales, ROLE_PUBLIC } from "./carteConseiller.mjs";
import { MENTION_PROJECTION, htmlMentionPleinCadre, cssVisuel, pleinDansLeFlux } from "../natureVisuel.mjs";
import { POINTS_FORTS_MIN, POINTS_FORTS_MAX } from "./presentation.mjs";
import { varianteCarrousel, CARROUSEL_MAX_VISUELS } from "../registre.mjs";

export const CARROUSEL_MIN = 3;
export const CARROUSEL_MAX = CARROUSEL_MAX_VISUELS; // 6

/** Types de visuels, dans l'ordre du carrousel. */
export const TYPES_VISUELS = Object.freeze([
  Object.freeze({ id: "couverture", libelle: "Couverture" }),
  Object.freeze({ id: "chiffres", libelle: "Chiffres clés" }),
  Object.freeze({ id: "plan", libelle: "Plan des lots" }),
  Object.freeze({ id: "rendu", libelle: "Rendu après travaux" }),
  Object.freeze({ id: "points_forts", libelle: "Points forts" }),
  Object.freeze({ id: "appel", libelle: "Recevoir le dossier complet" }),
]);
const LIBELLES = Object.fromEntries(TYPES_VISUELS.map((t) => [t.id, t.libelle]));

/** Formats : ceux du plan des lots et des images (portrait 1080 × 1350, carré 1080 × 1080). */
export const FORMATS_CARROUSEL = FORMATS_PLAN_LOTS.map((f) => Object.freeze({ id: f.id, libelle: f.libelle, largeur: f.largeur, hauteur: f.hauteur }));
export const formatCarrousel = (id) => FORMATS_CARROUSEL.find((f) => f.id === id) || FORMATS_CARROUSEL[0];

const refPropre = (reference) => String(reference || "OPP").replace(/[^A-Za-z0-9_-]/g, "") || "OPP";
/** Nom du fichier d'un visuel : `OPP-AAAA-NNNN-carrousel-1.png` (portrait), `…-carrousel-carre-1.png` (carré). */
export const nomFichierVisuelCarrousel = (reference, format, rang) => `${refPropre(reference)}-${varianteCarrousel(formatCarrousel(format).id, rang)}.png`;
/** Nom du PDF : `OPP-AAAA-NNNN-carrousel.pdf` (portrait), `…-carrousel-carre.pdf` (carré). */
export const nomFichierPdfCarrousel = (reference, format) => `${refPropre(reference)}-${varianteCarrousel(formatCarrousel(format).id, "pdf").replace(/-pdf$/, "")}.pdf`;

export const RAISONS_ABSENCE = Object.freeze({
  couverture: "aucune photo choisie pour les supports",
  chiffres: "aucun indicateur chiffré (un indicateur « à confirmer » n'est jamais affiché)",
  rendu: "aucun visuel de projection dans la sélection, en dehors de la photo de couverture",
  points_forts_decoches: "« Points forts » décoché dans « Informations publiées »",
  points_forts_nombre: `moins de ${POINTS_FORTS_MIN} points forts`,
});

const txt = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const photosPubliques = (pub) => (Array.isArray(pub?.photos) ? pub.photos : []).filter((p) => p && urlSure(p.url));

/**
 * Composition du carrousel (sans HTML) : quels visuels, dans quel ordre.
 * @returns {{ disponible, raison, visuels: [{ rang, id, libelle, photo?, indicateurs?, points? }], absents: [{ id, libelle, raison }] }}
 */
export function modeleCarrousel(pub) {
  const p = pub || {};
  const photos = photosPubliques(p);
  const candidats = [];
  const absents = [];
  const absent = (id, raison) => absents.push({ id, libelle: LIBELLES[id], raison });

  // 1. Couverture : la photo principale du support (première choisie), réelle ou projection.
  const couverture = photos[0] || null;
  if (couverture) candidats.push({ id: "couverture", photo: { url: couverture.url, projection: couverture.projection === true } });
  else absent("couverture", RAISONS_ABSENCE.couverture);

  // 2. Chiffres clés : exactement les indicateurs de l'image de diffusion (portrait).
  const indicateurs = indicateursDuFormat(p, "portrait").map((i) => ({ libelle: txt(i.libelle), texte: txt(i.texte), nature: txt(i.nature) || null }));
  if (indicateurs.length) candidats.push({ id: "chiffres", indicateurs });
  else absent("chiffres", RAISONS_ABSENCE.chiffres);

  // 3. Plan des lots : mêmes conditions que le bouton « Plan des lots » (tâche P1).
  const plan = disponibilitePlanLots(p);
  if (plan.ok) candidats.push({ id: "plan" });
  else absent("plan", plan.raison);

  // 4. Rendu après travaux : un visuel de projection autre que la couverture.
  const rendu = photos.find((ph) => ph !== couverture && ph.projection === true) || null;
  if (rendu) candidats.push({ id: "rendu", photo: { url: rendu.url, projection: true } });
  else absent("rendu", RAISONS_ABSENCE.rendu);

  // 5. Points forts : publiés et au moins 3 (6 au plus).
  const points = (Array.isArray(p.points_forts) ? p.points_forts : []).map(txt).filter(Boolean).slice(0, POINTS_FORTS_MAX);
  if (p.informations && p.informations.points_forts === false) absent("points_forts", RAISONS_ABSENCE.points_forts_decoches);
  else if (points.length < POINTS_FORTS_MIN) absent("points_forts", RAISONS_ABSENCE.points_forts_nombre);
  else candidats.push({ id: "points_forts", points });

  // 6. Appel à l'action : toujours (coordonnées du conseiller ou générales, validité, mentions).
  candidats.push({ id: "appel" });

  const visuels = candidats.slice(0, CARROUSEL_MAX).map((v, i) => ({ rang: i + 1, libelle: LIBELLES[v.id], ...v }));
  const disponible = visuels.length >= CARROUSEL_MIN;
  const raison = disponible ? null
    : `Carrousel indisponible : ${visuels.length} visuel${visuels.length > 1 ? "s" : ""} possible${visuels.length > 1 ? "s" : ""}, il en faut au moins ${CARROUSEL_MIN}. Manquent : ${absents.map((a) => `${a.libelle} (${a.raison})`).join(" ; ")}.`;
  return { disponible, raison, visuels: disponible ? visuels : [], absents };
}

/** Le carrousel peut-il être proposé ? `{ ok, raison, nombre }`. */
export function disponibiliteCarrousel(pub) {
  const m = modeleCarrousel(pub);
  return { ok: m.disponible, raison: m.raison, nombre: m.visuels.length };
}

// ─── Rendu ───────────────────────────────────────────────────────────────────
const GABARITS = {
  portrait: { pad: 56, logo: 92, ville: 22, kick: 21, h1: 84, h1Lignes: 3, titreMax: 70, acc: 28, accMax: 120, txt: 30, mo: 16, mc: 14, pied: 18, photo: 880, photoRendu: 1010, carteVal: 64, carteLib: 22, cols: 2, pt: 34, cc: 112 },
  carre: { pad: 46, logo: 72, ville: 18, kick: 17, h1: 62, h1Lignes: 2, titreMax: 50, acc: 22, accMax: 80, txt: 24, mo: 14, mc: 12.5, pied: 15.5, photo: 640, photoRendu: 760, carteVal: 50, carteLib: 18, cols: 3, pt: 27, cc: 88 },
};

function cssCarrousel(f) {
  const g = GABARITS[f.id];
  const R = `.pf-car-${f.id}`;
  return `
${R}{position:relative;width:${f.largeur}px;height:${f.hauteur}px;background:${C.marine900};color:#fff;font:400 ${g.txt}px/1.35 Inter,Arial,sans-serif;overflow:hidden}
${R} *{box-sizing:border-box;min-width:0}
${R} .fond{position:absolute;left:0;top:0;width:100%;height:${g.photo}px;object-fit:cover}
${R}[data-visuel="rendu"] .fond{height:${g.photoRendu}px}
${R} .voile{position:absolute;left:0;top:0;width:100%;height:${g.photo}px;background:linear-gradient(180deg,rgba(7,20,38,.4) 0%,rgba(7,20,38,.1) 28%,rgba(7,20,38,.78) 78%,${C.marine900} 100%)}
${R}[data-visuel="rendu"] .voile{height:${g.photoRendu}px}
${R} .col{position:absolute;inset:0;padding:${g.pad}px ${g.pad}px ${Math.round(g.pad * 0.6)}px;display:flex;flex-direction:column;gap:${Math.round(g.pad * 0.36)}px}
${R} .haut{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-shrink:0}
${R} .ville{font:600 ${g.ville}px Inter,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:${C.or500};background:rgba(7,20,38,.78);border:2px solid rgba(214,168,76,.6);border-radius:99px;padding:${Math.round(g.ville * 0.5)}px ${Math.round(g.ville * 1.2)}px;white-space:nowrap;overflow:hidden;max-width:60%}
${R} .vide{flex:1 1 auto;min-height:0}
${R} .titre{flex-shrink:0}
${R} .kick{font:600 ${g.kick}px Inter,Arial,sans-serif;color:${C.or500};letter-spacing:.14em;text-transform:uppercase;white-space:nowrap;overflow:hidden}
${R} h1{margin:${Math.round(g.h1 * 0.12)}px 0 ${Math.round(g.h1 * 0.12)}px;font:700 ${g.h1}px/0.98 "Barlow Condensed",Arial,sans-serif;color:#fff;max-height:${Math.ceil(g.h1 * 0.98 * g.h1Lignes) + 2}px;overflow:hidden}
${R} h2{margin:${Math.round(g.h1 * 0.08)}px 0 0;font:700 ${Math.round(g.h1 * 0.72)}px/1 "Barlow Condensed",Arial,sans-serif;color:#fff;max-height:${Math.ceil(g.h1 * 0.72 * 2) + 2}px;overflow:hidden}
${R} .acc{font-size:${g.acc}px;line-height:1.3;color:#e5eaf3;max-height:${Math.ceil(g.acc * 1.3 * 2) + 2}px;overflow:hidden}
${R} .or{width:${Math.round(g.h1 * 1.5)}px;height:5px;background:${C.or500};margin:${Math.round(g.h1 * 0.2)}px 0 0}
${R} .suite{font:600 ${g.kick}px Inter,Arial,sans-serif;color:${C.or500};letter-spacing:.08em;text-transform:uppercase;margin-top:${Math.round(g.h1 * 0.2)}px}
${R} .cartes{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:repeat(var(--cols,${g.cols}),1fr);grid-auto-rows:1fr;gap:${Math.round(g.pad * 0.36)}px;align-content:stretch}
${R} .k{border:2px solid rgba(214,168,76,.45);background:rgba(19,52,119,.3);border-radius:18px;padding:${Math.round(g.carteVal * 0.3)}px ${Math.round(g.carteVal * 0.36)}px;display:flex;flex-direction:column;justify-content:center;overflow:hidden}
${R} .k b{display:block;font:700 ${g.carteVal}px/1 "Barlow Condensed",Arial,sans-serif;color:${C.or500};white-space:nowrap;overflow:hidden}
${R} .k i{display:block;font-style:normal;font-size:${g.carteLib}px;color:#d3dbe9;margin-top:${Math.round(g.carteLib * 0.45)}px;line-height:1.25;max-height:${Math.ceil(g.carteLib * 1.25 * 2) + 1}px;overflow:hidden}
${R} .k small{display:block;font-size:${Math.round(g.carteLib * 0.75)}px;color:#8e9bb3;margin-top:4px}
${R} .pts{flex:1 1 auto;min-height:0;margin:0;padding:0;list-style:none;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(g.pt * 0.55)}px}
${R} .pts li{display:flex;align-items:center;gap:${Math.round(g.pt * 0.6)}px;font:600 ${g.pt}px/1.2 Inter,Arial,sans-serif;color:#fff;border-bottom:1px solid rgba(214,168,76,.25);padding-bottom:${Math.round(g.pt * 0.45)}px;max-height:${Math.ceil(g.pt * 1.2 * 2) + Math.round(g.pt * 0.45) + 2}px;overflow:hidden}
${R} .pts li b{flex:none;display:inline-flex;align-items:center;justify-content:center;width:${Math.round(g.pt * 1.5)}px;height:${Math.round(g.pt * 1.5)}px;border-radius:50%;background:${C.or500};color:${C.marine900};font:700 ${Math.round(g.pt * 0.85)}px "Barlow Condensed",Arial,sans-serif}
${R} .appel{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(g.pad * 0.45)}px}
${R} .appel .bouton{align-self:flex-start;font:700 ${Math.round(g.h1 * 0.5)}px "Barlow Condensed",Arial,sans-serif;letter-spacing:.04em;color:${C.marine900};background:${C.or500};border-radius:99px;padding:${Math.round(g.h1 * 0.16)}px ${Math.round(g.h1 * 0.5)}px}
${R} .appel p{margin:0;font-size:${g.txt}px;line-height:1.35;color:#e5eaf3}
${R} .contact{display:flex;align-items:center;gap:${Math.round(g.cc * 0.25)}px;border:2px solid rgba(214,168,76,.55);border-radius:20px;background:rgba(19,52,119,.3);padding:${Math.round(g.cc * 0.22)}px ${Math.round(g.cc * 0.26)}px}
${R} .contact .ph{flex:none;width:${g.cc}px;height:${g.cc}px;border-radius:50%;object-fit:cover;border:3px solid ${C.or500};display:flex;align-items:center;justify-content:center;background:${C.marine900};color:${C.or500};font:700 ${Math.round(g.cc * 0.38)}px "Barlow Condensed",Arial,sans-serif}
${R} .contact .tx{display:flex;flex-direction:column;gap:4px;min-width:0}
${R} .contact .nom{font:700 ${Math.round(g.txt * 1.35)}px/1.05 "Barlow Condensed",Arial,sans-serif;color:#fff}
${R} .contact .role{font-size:${Math.round(g.txt * 0.55)}px;letter-spacing:.08em;text-transform:uppercase;color:${C.or500};font-weight:600}
${R} .contact .l{font-size:${Math.round(g.txt * 0.8)}px;color:#e5eaf3;overflow-wrap:anywhere}
${R} .validite{font:600 ${Math.round(g.txt * 0.8)}px Inter,Arial,sans-serif;color:${C.or500}}
${R} .bas{flex-shrink:0}
${R} .mo{margin:0 0 4px;font-size:${g.mo}px;line-height:1.3;color:#c9d2e2}
${R} .mc{margin:0 0 4px;font-size:${g.mc}px;line-height:1.3;color:#9aa6bd}
${R}[data-visuel="appel"] .mo{font-size:${Math.round(g.mo * 1.15)}px;color:#f3d9a0}
${R} .pied{display:flex;justify-content:space-between;gap:16px;border-top:2px solid ${C.or500};margin-top:8px;padding-top:10px;font-size:${g.pied}px;color:#e5eaf3}
${R} .pied span{overflow:hidden;white-space:nowrap}
${R} .pied span:last-child{flex-shrink:0}
${R} .pied b{color:#fff}
${cssVisuel(R, { taille: Math.round(g.pied), plein: pleinDansLeFlux(0), taillePlein: Math.round(g.kick * 1.15) })}
${cssFiligrane(R)}${R} .fil span{font-size:${Math.round(Math.min(f.largeur, f.hauteur) / 15)}px;border-width:6px;padding:10px 34px;border-radius:16px;color:rgba(230,60,60,.42);border-color:rgba(230,60,60,.42)}
`;
}

/** Mentions de pied : prévisionnelle en entier (toujours), puis les autres (coupées sauf sur l'appel à l'action). */
function htmlMentionsCarrousel(pub, { completes = false } = {}) {
  const { obligatoire, autres } = mentionsImage(pub);
  const reste = autres.join(" ");
  return `<p class="mo" data-mention-previsionnelle>${esc(obligatoire)}</p>${reste ? `<p class="mc">${esc(completes ? reste : couper(reste, 200))}</p>` : ""}`;
}

function htmlPied(pub) {
  const coord = htmlCoordonneesImage(pub, { photo: false });
  return `<div class="pied"><span>${coord ? `Recevoir le dossier : ${coord}` : "Recevoir le dossier : <b>Profero Invest</b>"}</span><span>${esc(texteValidite(pub?.validite))}</span></div>`;
}

/** Carte de contact de l'appel à l'action : conseiller (photo ou initiales, nom, rôle, téléphone, e-mail, WhatsApp) ou coordonnées générales. */
function htmlContactAppel(pub) {
  const c = coordonneesPropres(pub?.coordonnees);
  if (estContactConseiller(pub)) {
    const ph = photoValide(c.photo);
    const portrait = ph ? `<img class="ph" src="${esc(ph)}" alt="">` : `<span class="ph">${esc(initiales(c.nom))}</span>`;
    const lignes = [c.telephone ? esc(telephoneLisible(c.telephone)) : "", c.email ? esc(c.email) : "", c.whatsapp ? `WhatsApp ${esc(whatsappLisible(c.whatsapp))}` : ""].filter(Boolean);
    return `<div class="contact" data-contact="conseiller">${portrait}<div class="tx"><b class="nom">${esc(c.nom || "Profero Invest")}</b><span class="role">${esc(ROLE_PUBLIC)}</span>${lignes.map((l) => `<span class="l">${l}</span>`).join("")}</div></div>`;
  }
  const lignes = [c.telephone ? esc(telephoneLisible(c.telephone)) : "", c.email ? esc(c.email) : ""].filter(Boolean);
  return `<div class="contact" data-contact="general"><div class="tx"><b class="nom">${esc(c.nom || "Profero Invest")}</b>${lignes.map((l) => `<span class="l">${l}</span>`).join("")}</div></div>`;
}

function entete(pub, g, logo) {
  const lieu = couper(villeOuSecteur(pub?.localisation?.ville || pub?.ville, pub?.localisation?.secteur || pub?.secteur), 34);
  return `<div class="haut"><div class="logo">${htmlLogoGroupe({ symboleUrl: logo, variante: "fonce", hauteur: g.logo })}</div>${lieu ? `<div class="ville">${esc(lieu)}</div>` : ""}</div>`;
}

const kicker = (pub, libelle) => `<div class="kick">${esc(libelle)}${suffixeReferenceBien(pub, 20)}</div>`;
const titreCourt = (pub, g) => esc(couper(pub?.titre, g.titreMax) || "Opportunité d'investissement");

/**
 * Corps et feuille de style d'UN visuel du carrousel.
 * @param {object} visuel  un élément de `modeleCarrousel(pub).visuels` (sa `photo` peut être remplacée par une version locale)
 * @param {object} o       { pub, logoUrl, filigrane, format, total }
 */
export function construireVisuelCarrousel(visuel, { pub, logoUrl = LOGO_FICHE_DEFAUT, filigrane = null, format = "portrait", total = null } = {}) {
  const f = formatCarrousel(format);
  // Plan des lots : le rendu de la tâche P1, tel quel (mêmes mentions, même récapitulatif).
  if (visuel?.id === "plan") {
    const r = construirePlanLots({ ...pub, photos: [] }, { logoUrl, filigrane, format: f.id });
    return { ...r, corps: r.corps.replace('data-support="plan-lots"', `data-support="plan-lots" data-visuel="plan" data-rang="${visuel.rang}"`) };
  }
  const g = GABARITS[f.id];
  const classe = `pf-car-${f.id}`;
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  const haut = entete(pub, g, logo);
  const bas = (completes = false, pied = true) => `<div class="bas">${htmlMentionsCarrousel(pub, { completes })}${pied ? htmlPied(pub) : ""}</div>`;
  const photo = urlSure(visuel?.photo?.url);
  const fondPhoto = photo ? `<img class="fond" src="${esc(photo)}" alt=""><div class="voile"></div>` : "";
  // Mention d'un rendu (tâche 3n réseaux) : dans la colonne, juste avant le bloc titre, à droite :
  // jamais sur le logo, la ville, le sur-titre, le titre ni l'accroche.
  const mention = photo ? htmlMentionPleinCadre(visuel.photo) : "";
  let contenu;
  switch (visuel?.id) {
    case "couverture": {
      const acc = txt(pub?.accroche);
      contenu = `${fondPhoto}<div class="col">${haut}<div class="vide"></div>${mention}<div class="titre">${kicker(pub, `${couper(pub?.strategie, 30)}${pub?.strategie ? " · " : ""}Opportunité investisseur`)}<h1>${titreCourt(pub, g)}</h1>${acc ? `<div class="acc">${esc(couper(acc, g.accMax))}</div>` : ""}<div class="or"></div>${total > 1 ? `<div class="suite">Faites glisser →</div>` : ""}</div>${bas()}</div>`;
      break;
    }
    case "chiffres": {
      const ind = (visuel.indicateurs || []).slice(0, 6);
      const cols = f.id === "carre" ? Math.min(3, ind.length) : (ind.length <= 3 ? 1 : 2);
      const cartes = ind.map((i) => `<div class="k"><b>${esc(i.texte)}</b><i>${esc(couper(i.libelle, 44))}</i>${i.nature ? `<small>${esc(i.nature)}</small>` : ""}</div>`).join("");
      contenu = `<div class="col">${haut}<div class="titre">${kicker(pub, "Chiffres clés")}<h2>${titreCourt(pub, g)}</h2></div><div class="cartes" style="--cols:${cols}">${cartes}</div>${bas()}</div>`;
      break;
    }
    case "rendu": {
      contenu = `${fondPhoto}<div class="col">${haut}<div class="vide"></div>${mention}<div class="titre">${kicker(pub, "Projection après travaux")}<h2>${titreCourt(pub, g)}</h2></div>${bas()}</div>`;
      break;
    }
    case "points_forts": {
      const pts = (visuel.points || []).slice(0, POINTS_FORTS_MAX).map((p, i) => `<li><b>${i + 1}</b><span>${esc(couper(p, 90))}</span></li>`).join("");
      contenu = `<div class="col">${haut}<div class="titre">${kicker(pub, "Points forts")}<h2>${titreCourt(pub, g)}</h2></div><ul class="pts">${pts}</ul>${bas()}</div>`;
      break;
    }
    default: { // appel à l'action
      const qui = estContactConseiller(pub) ? "votre conseiller" : "Profero Invest";
      const validite = texteValidite(pub?.validite);
      contenu = `<div class="col">${haut}<div class="appel"><div class="bouton">Recevoir le dossier complet</div><p>Pour obtenir l'adresse du bien et les documents détaillés, contactez ${qui}. Adresse communiquée aux investisseurs qualifiés, après engagement de confidentialité.</p>${htmlContactAppel(pub)}${validite ? `<div class="validite">${esc(validite)}</div>` : ""}</div>${bas(true, false)}</div>`;
    }
  }
  const id = TYPES_VISUELS.some((t) => t.id === visuel?.id) ? visuel.id : "appel";
  const corps = `<div class="${classe}" data-format="${f.id}" data-support="carrousel" data-visuel="${id}" data-rang="${Number(visuel?.rang) || 0}" style="width:${f.largeur}px;height:${f.hauteur}px">
 ${contenu}
 ${htmlFiligrane(filigrane)}</div>`;
  return { css: cssCarrousel(f), corps, classe, largeur: f.largeur, hauteur: f.hauteur, format: f.id };
}

export const ECART_APERCU = 24;

/**
 * Document HTML de tous les visuels, les uns sous les autres (aperçu de l'éditeur, contrôles).
 * @returns {string}
 */
export function construireHtmlCarrousel(pub, { logoUrl = LOGO_FICHE_DEFAUT, filigrane = null, format = "portrait" } = {}) {
  const f = formatCarrousel(format);
  const m = modeleCarrousel(pub);
  const rendus = m.visuels.map((v) => construireVisuelCarrousel(v, { pub, logoUrl, filigrane, format: f.id, total: m.visuels.length }));
  const css = [...new Set(rendus.map((r) => r.css))].join("\n");
  const corps = m.disponible
    ? rendus.map((r) => `<div class="pf-car-cadre" style="width:${f.largeur}px;height:${f.hauteur}px;margin:0 0 ${ECART_APERCU}px">${r.corps}</div>`).join("")
    : `<div class="pf-car-indispo" data-indisponible style="width:${f.largeur}px;padding:60px;font:400 28px/1.4 Inter,Arial,sans-serif;color:#f3d9a0">${esc(m.raison)}</div>`;
  return documentHtml({ titre: `Carrousel — ${pub?.titre || "Opportunité"}`, css: `${css}body{background:#0a0f1a}`, corps });
}

/** Hauteur de l'aperçu (tous les visuels empilés). */
export const hauteurApercuCarrousel = (nombre, format) => Math.max(1, nombre) * (formatCarrousel(format).hauteur + ECART_APERCU);

export { MENTION_PROJECTION };
