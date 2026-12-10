// src/Invest/opportunites/supports/planLots.mjs — « Plan de répartition des
// lots » (projet réseaux sociaux, étape 2 « Visuels de projection », tâche P1).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `planLots.js`. La conversion en PNG est celle des images de
// diffusion (`imagePng.js`, option `construire`).
//
// Le visuel est construit UNIQUEMENT à partir des logements des données
// publiques (`construireDonneesPlanLots`, donc de la version validée quand elle
// l'est) : une tuile par logement, jamais une de plus ni de moins.
//  - Surface : affichée seulement si le logement en porte une (nombre > 0) ;
//    sinon « surface à confirmer ». Jamais de surface inventée. Tuiles
//    proportionnelles à la surface seulement si TOUS les logements en ont une.
//  - Niveau (RDC, R+1…) : regroupement par niveau seulement si TOUS les
//    logements en ont un ; sinon un seul bloc « Répartition des logements ».
//    Jamais d'étage inventé.
//  - Loyer : texte public déjà formaté (« 450 €/mois ») avec sa nature ; un
//    loyer « à confirmer » n'est jamais présenté comme un chiffre.
//  - Récapitulatif : nombre de logements, typologies (« 1 Studio · 3 T2 »),
//    loyers mensuels estimés = total LU dans le résultat du moteur
//    (`loyers_total`), jamais additionné ici ; « à confirmer » s'il manque un
//    loyer ou si le total n'est pas connu.
//  - Mentions incrustées, non retirables (aucune option ne les enlève) :
//    « Plan indicatif, surfaces estimées », « Visuel de projection, non
//    contractuel » (règle de l'étape 2) et la mention prévisionnelle.
//  - En-tête : logo, titre commercial, ville (lieu public), référence du bien.
//    Jamais l'adresse (elle n'est pas dans les données publiques).
//  - Proposé seulement si « Logements et loyers » est publié et s'il y a au
//    moins un logement (`disponibilitePlanLots`).

import { htmlLogoGroupe } from "../../logoGroupe.mjs";
import { CHARTE_FICHE as C, LOGO_FICHE_DEFAUT, esc, urlSure, documentHtml, texteValidite, htmlFiligrane, cssFiligrane, suffixeReferenceBien } from "./commun.mjs";
import { formatImage, couper, mentionsImage, htmlCoordonneesImage } from "./imageDiffusion.mjs";
import { lieuPublic } from "./lieuPublic.mjs";
import { VARIANTES_PLAN_LOTS } from "../registre.mjs";

export const MENTION_PLAN = "Plan indicatif, surfaces estimées";
// Même mention que les rendus importés (tâche P2) : une seule définition, natureVisuel.mjs.
export { MENTION_PROJECTION } from "../natureVisuel.mjs";
import { MENTION_PROJECTION } from "../natureVisuel.mjs";
export const SURFACE_A_CONFIRMER = "surface à confirmer";
export const LOYER_A_CONFIRMER = "loyer à confirmer";
export const TITRE_BLOC_UNIQUE = "Répartition des logements";

/** Formats proposés : ceux des images de diffusion (tâche 1), portrait 1080 × 1350 et carré 1080 × 1080. */
export const FORMATS_PLAN_LOTS = Object.freeze(["portrait", "carre"].map((id) => {
  const f = formatImage(id);
  return Object.freeze({ id: f.id, libelle: f.libelle, largeur: f.largeur, hauteur: f.hauteur, variante: VARIANTES_PLAN_LOTS[id] });
}));
export const formatPlanLots = (id) => FORMATS_PLAN_LOTS.find((f) => f.id === id) || FORMATS_PLAN_LOTS[0];

/** Nom du fichier : `OPP-AAAA-NNNN-plan-lots.png` (portrait) ou `…-plan-lots-carre.png`. */
export const nomFichierPlanLots = (reference, format = "portrait") => {
  const ref = String(reference || "OPP").replace(/[^A-Za-z0-9_-]/g, "") || "OPP";
  return `${ref}-${formatPlanLots(format).variante}.png`;
};

export const RAISON_LOGEMENTS_DECOCHES = "« Logements et loyers » est décoché dans « Informations publiées » : le plan des lots publierait les loyers.";
export const RAISON_AUCUN_LOGEMENT = "Aucun logement dans la version : le plan des lots se construit à partir des logements et de leurs loyers (saisis dans le Simulateur du bien).";

/** Le plan des lots peut-il être proposé ? `{ ok, raison }` — une impossibilité reste visible avec sa raison. */
export function disponibilitePlanLots(pub) {
  if (pub?.informations && pub.informations.logements === false) return { ok: false, raison: RAISON_LOGEMENTS_DECOCHES };
  if (!Array.isArray(pub?.logements) || pub.logements.length === 0) return { ok: false, raison: RAISON_AUCUN_LOGEMENT };
  return { ok: true, raison: null };
}

const txt = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const espaces = (s) => s.replace(/[  ]/g, " ");

/** Surface publiée du logement (m², nombre > 0), sinon null : jamais déduite ni inventée. */
export const surfaceLot = (l) => (typeof l?.surface === "number" && Number.isFinite(l.surface) && l.surface > 0 ? l.surface : null);

/** Niveau publié du logement (« RDC », « R+1 »…), sinon null. Un nombre 0 → RDC, n → R+n. */
export function niveauLot(l) {
  const v = l?.niveau ?? l?.etage;
  if (typeof v === "number" && Number.isInteger(v)) return v === 0 ? "RDC" : v > 0 ? `R+${v}` : `R${v}`;
  const t = txt(v);
  return t ? t.slice(0, 20) : null;
}

/** Rang d'un niveau pour l'ordre d'affichage (le plus haut en haut, comme une coupe). */
function rangNiveau(n) {
  const s = n.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/^(rdc|rez)/.test(s)) return 0;
  if (/sous-?sol/.test(s)) return -1;
  const m = /^r\s*([+-])\s*(\d+)$/.exec(s) || /^(\+|-)?(\d+)\s*(er|e|eme)?(\s*etage)?$/.exec(s);
  if (m) return (m[1] === "-" ? -1 : 1) * Number(m[2]);
  return null;
}

/** « 1 Studio · 3 T2 » : nombre de logements par type (Studio, puis T1, T2…, puis les autres). */
export function typologiesPlan(logements) {
  const compte = new Map();
  for (const l of logements || []) { const t = txt(l?.type) || "Logement"; compte.set(t, (compte.get(t) || 0) + 1); }
  const ordre = (t) => (/^studio$/i.test(t) ? 0 : /^t(\d+)/i.test(t) ? 1 + Number(/^t(\d+)/i.exec(t)[1]) : 100);
  return [...compte].map(([t, n], i) => ({ t, n, i })).sort((a, b) => ordre(a.t) - ordre(b.t) || a.i - b.i).map(({ t, n }) => `${n} ${t}`).join(" · ");
}

const estChiffreConnu = (texte, aConfirmer) => !aConfirmer && /\d/.test(txt(texte)) && !/à confirmer/i.test(txt(texte));

/**
 * Modèle du plan (sans HTML) : tuiles, groupes, mode, récapitulatif.
 * @returns {{ disponible, raison, tuiles, groupes, proportionnel, parNiveau, recap }}
 */
export function modelePlanLots(pub) {
  const dispo = disponibilitePlanLots(pub);
  const logements = dispo.ok ? pub.logements : [];
  const tuiles = logements.map((l, i) => {
    const surface = surfaceLot(l);
    const loyerConnu = estChiffreConnu(l?.loyer, l?.aConfirmer === true);
    return {
      index: i,
      libelle: txt(l?.libelle) || `Logement ${i + 1}`,
      type: txt(l?.type) || "Logement",
      loyer: loyerConnu ? txt(l.loyer) : LOYER_A_CONFIRMER,
      loyerConnu,
      nature: loyerConnu ? txt(l?.nature) || null : null,
      surface,
      surfaceTexte: surface === null ? SURFACE_A_CONFIRMER : espaces(`${nf0.format(surface)} m²`),
      niveau: niveauLot(l),
    };
  });
  const proportionnel = tuiles.length > 0 && tuiles.every((t) => t.surface !== null);
  const parNiveau = tuiles.length > 0 && tuiles.every((t) => t.niveau !== null);
  let groupes;
  if (parNiveau) {
    const parCle = new Map();
    tuiles.forEach((t) => { if (!parCle.has(t.niveau)) parCle.set(t.niveau, []); parCle.get(t.niveau).push(t); });
    groupes = [...parCle].map(([niveau, ts], i) => ({ titre: niveau, niveau, tuiles: ts, rang: rangNiveau(niveau), i }))
      // Le niveau le plus haut en haut ; niveaux non reconnus : après, dans l'ordre d'apparition.
      .sort((a, b) => (a.rang === null) - (b.rang === null) || (b.rang ?? 0) - (a.rang ?? 0) || a.i - b.i)
      .map(({ titre, niveau, tuiles: ts }) => ({ titre, niveau, tuiles: ts }));
  } else {
    groupes = tuiles.length ? [{ titre: TITRE_BLOC_UNIQUE, niveau: null, tuiles }] : [];
  }
  const tousLoyers = tuiles.length > 0 && tuiles.every((t) => t.loyerConnu);
  const total = pub?.loyers_total;
  const totalConnu = tousLoyers && !!total && estChiffreConnu(total.texte, total.aConfirmer === true);
  const recap = {
    nombre: tuiles.length,
    nombreTexte: `${tuiles.length} logement${tuiles.length > 1 ? "s" : ""}`,
    typologies: typologiesPlan(tuiles),
    loyerTotal: totalConnu ? txt(total.texte) : "à confirmer",
    loyerTotalConnu: totalConnu,
    loyerTotalNature: totalConnu ? txt(total.nature) || null : null,
  };
  return { disponible: dispo.ok, raison: dispo.raison, tuiles, groupes, proportionnel, parNiveau, recap };
}

// ─── Rendu ───────────────────────────────────────────────────────────────────
// Gabarits : tailles (px) et zone du plan estimée (pour la taille des textes des tuiles).
const GABARITS = {
  portrait: { pad: 56, logo: 92, ville: 22, kick: 21, h1: 70, titreMax: 60, planL: 968, planH: 800, cols: 4, recap: 24, mo: 15, mc: 13.5, pied: 18, tampon: 17 },
  carre: { pad: 46, logo: 72, ville: 18, kick: 17, h1: 52, titreMax: 50, planL: 988, planH: 620, cols: 4, recap: 20, mo: 13, mc: 12, pied: 15.5, tampon: 14 },
};

/** Lignes de tuiles d'un groupe, et nombre de colonnes. */
function colonnes(n, max) {
  if (n <= 3) return Math.max(1, n);
  if (n === 4) return 2;
  if (n <= 9) return Math.min(3, max);
  return Math.min(4, max);
}
const decouper = (liste, taille) => { const r = []; for (let i = 0; i < liste.length; i += taille) r.push(liste.slice(i, i + taille)); return r; };

function cssPlan(f, g, t) {
  const R = `.pf-plan-${f.id}`;
  return `
${R}{position:relative;width:${f.largeur}px;height:${f.hauteur}px;background:${C.marine900};color:#fff;font:400 ${g.recap}px/1.35 Inter,Arial,sans-serif;overflow:hidden}
${R} *{box-sizing:border-box;min-width:0}
${R} .col{position:absolute;inset:0;padding:${g.pad}px ${g.pad}px ${Math.round(g.pad * 0.6)}px;display:flex;flex-direction:column;gap:${Math.round(g.pad * 0.3)}px}
${R} .haut{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-shrink:0}
${R} .ville{font:600 ${g.ville}px Inter,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:${C.or500};border:2px solid rgba(214,168,76,.6);border-radius:99px;padding:${Math.round(g.ville * 0.5)}px ${Math.round(g.ville * 1.2)}px;white-space:nowrap;overflow:hidden;max-width:60%}
${R} .titre{flex-shrink:0}
${R} .kick{font:600 ${g.kick}px Inter,Arial,sans-serif;color:${C.or500};letter-spacing:.14em;text-transform:uppercase;white-space:nowrap;overflow:hidden}
${R} h1{margin:${Math.round(g.h1 * 0.12)}px 0 0;font:700 ${g.h1}px/1 "Barlow Condensed",Arial,sans-serif;color:#fff;max-height:${Math.ceil(g.h1 * 2) + 2}px;overflow:hidden}
${R} .plan{position:relative;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:${t.gap}px;padding:${t.gap + t.tampon + 14}px ${t.gap}px ${t.gap}px;border:3px solid ${C.or500};border-radius:14px;background-color:#0d2140;background-image:linear-gradient(rgba(214,168,76,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(214,168,76,.07) 1px,transparent 1px);background-size:36px 36px}
${R} .tampon{position:absolute;top:${t.gap}px;right:${t.gap}px;left:${t.gap}px;display:flex;justify-content:space-between;gap:12px;font:700 ${t.tampon}px Inter,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:${C.or500};white-space:nowrap;overflow:hidden}
${R} .tampon span:last-child{color:#f3d9a0}
${R} .niv{min-height:0;display:flex;flex-direction:column;gap:${Math.round(t.gap * 0.6)}px}
${R} .nivl{flex-shrink:0;font:700 ${Math.round(t.tampon * 1.1)}px "Barlow Condensed",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#d3dbe9;border-bottom:2px dashed rgba(214,168,76,.45);padding-bottom:3px}
${R} .rang{flex:1 1 0;min-height:0;display:flex;gap:${t.gap}px}
${R} .lot{position:relative;min-height:0;overflow:hidden;border:2px solid ${C.or500};border-radius:8px;background:rgba(19,52,119,.55);padding:${Math.round(t.type * 0.22)}px ${Math.round(t.type * 0.26)}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(t.type * 0.06)}px}
${R} .lot .ty{font:700 ${t.type}px/1 "Barlow Condensed",Arial,sans-serif;color:${C.or500};white-space:nowrap;overflow:hidden}
${R} .lot .li{font-size:${t.petit}px;color:#d3dbe9;white-space:nowrap;overflow:hidden}
${R} .lot .lo{font:700 ${t.loyer}px/1.1 Inter,Arial,sans-serif;color:#fff;white-space:nowrap;overflow:hidden;margin-top:${Math.round(t.type * 0.08)}px}
${R} .lot .lo small{display:block;font-weight:500;font-size:${t.petit}px;color:#aeb9cc;margin-top:2px;overflow:hidden;text-overflow:ellipsis}
${R} .lot .su{font-size:${t.petit}px;color:#c9d2e2;white-space:nowrap;overflow:hidden}
${R} .lot .nr{font-style:italic;color:#f3d9a0;font-weight:600}
${R} .recap{flex-shrink:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 22px;font-size:${g.recap}px;color:#e5eaf3;border-left:5px solid ${C.or500};padding-left:14px}
${R} .recap b{font:700 ${Math.round(g.recap * 1.35)}px "Barlow Condensed",Arial,sans-serif;color:${C.or500}}
${R} .recap .nr{font-style:italic;color:#f3d9a0}
${R} .bas{flex-shrink:0}
${R} .mp{margin:0 0 4px;font-size:${g.mo}px;line-height:1.3;color:#f3d9a0;font-weight:600}
${R} .mo{margin:0 0 4px;font-size:${g.mo}px;line-height:1.3;color:#c9d2e2}
${R} .mc{margin:0 0 4px;font-size:${g.mc}px;line-height:1.3;color:#9aa6bd}
${R} .pied{display:flex;justify-content:space-between;gap:16px;border-top:2px solid ${C.or500};margin-top:8px;padding-top:10px;font-size:${g.pied}px;color:#e5eaf3}
${R} .pied span{overflow:hidden;white-space:nowrap}
${R} .pied span:last-child{flex-shrink:0}
${R} .pied b{color:#fff}
${R} .indispo{flex:1 1 auto;display:flex;align-items:center;justify-content:center;text-align:center;border:3px dashed rgba(214,168,76,.6);border-radius:14px;padding:40px;font-size:${g.recap}px;color:#f3d9a0}
${cssFiligrane(R)}${R} .fil span{font-size:${Math.round(Math.min(f.largeur, f.hauteur) / 15)}px;border-width:6px;padding:10px 34px;border-radius:16px;color:rgba(230,60,60,.42);border-color:rgba(230,60,60,.42)}
`;
}

function htmlTuile(t, { proportionnel, largeurFixe }) {
  const flex = proportionnel ? `flex:${t.surface} 1 0` : `flex:0 0 ${largeurFixe}`;
  const loyer = t.loyerConnu
    ? `${esc(t.loyer)}<small>loyer${t.nature ? ` ${esc(t.nature)}` : ""}</small>`
    : `<span class="nr">${esc(LOYER_A_CONFIRMER)}</span>`;
  const surface = t.surface === null ? `<span class="nr">${esc(SURFACE_A_CONFIRMER)}</span>` : `${esc(t.surfaceTexte)} <small>(estimée)</small>`;
  return `<div class="lot" data-lot="${t.index + 1}"${t.surface !== null ? ` data-surface="${t.surface}"` : ""} style="${flex}"><div class="ty">${esc(t.type)}</div><div class="li">${esc(t.libelle)}</div><div class="lo">${loyer}</div><div class="su">${surface}</div></div>`;
}

/**
 * Corps et feuille de style du plan des lots.
 * @param {object} pub données de `construireDonneesPlanLots`
 * @param {object} o   { logoUrl, filigrane, format: "portrait" | "carre" }
 */
export function construirePlanLots(pub, { logoUrl = LOGO_FICHE_DEFAUT, filigrane = null, format = "portrait" } = {}) {
  const f = formatPlanLots(format);
  const g = GABARITS[f.id];
  const classe = `pf-plan-${f.id}`;
  const m = modelePlanLots(pub);
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  const lieu = couper(lieuPublic(pub?.localisation?.ville || pub?.ville, pub?.localisation?.secteur || pub?.secteur), 34);

  // Lignes de tuiles : par groupe, découpées en lignes de `cols` tuiles au plus.
  const lignes = m.groupes.map((gr) => { const cols = colonnes(gr.tuiles.length, g.cols); return { gr, cols, rangs: decouper(gr.tuiles, cols) }; });
  const nbRangs = Math.max(1, lignes.reduce((s, l) => s + l.rangs.length, 0));
  const colsMax = Math.max(1, ...lignes.map((l) => l.cols));
  const gap = f.id === "carre" ? 12 : 16;
  const tampon = g.tampon;
  const entetes = m.parNiveau ? m.groupes.length * (tampon * 1.1 + 12) : 0;
  const hRang = (g.planH - entetes - (nbRangs + 1) * gap - tampon) / nbRangs;
  // Mode proportionnel : la largeur de chaque ligne est proportionnelle à la somme de ses surfaces
  // (rapportée à la ligne la plus grande), les tuiles s'y partagent la place selon leur surface ;
  // toutes les lignes ont la même hauteur : l'aire de chaque tuile est proportionnelle à sa surface.
  const sommeRang = (r) => r.reduce((s, tu) => s + tu.surface, 0);
  const rangMax = m.proportionnel ? Math.max(...lignes.flatMap((l) => l.rangs.map(sommeRang))) : 0;
  const largeurRang = (r) => (m.proportionnel ? sommeRang(r) / rangMax : 1);
  const lUtile = g.planL - 2 * gap;
  const lRang = m.proportionnel
    ? Math.min(...lignes.flatMap((l) => l.rangs.flatMap((r) => r.map((tu) => (lUtile * largeurRang(r) - (r.length - 1) * gap) * tu.surface / sommeRang(r)))))
    : (lUtile - (colsMax - 1) * gap) / colsMax;
  const type = Math.round(Math.max(16, Math.min(f.id === "carre" ? 56 : 68, hRang * 0.3, lRang * 0.2)));
  const t = { gap, tampon, type, loyer: Math.round(Math.max(14, type * 0.52)), petit: Math.round(Math.max(12, type * 0.36)) };

  const plan = m.disponible
    ? lignes.map(({ gr, cols, rangs }) => {
      const largeurFixe = `calc((100% - ${(cols - 1) * gap}px) / ${cols})`;
      const corpsRangs = rangs.map((r) => `<div class="rang"${m.proportionnel ? ` data-surface-rang="${sommeRang(r)}" style="width:${(largeurRang(r) * 100).toFixed(3)}%"` : ""}>${r.map((tu) => htmlTuile(tu, { proportionnel: m.proportionnel, largeurFixe })).join("")}</div>`).join("");
      return `<div class="niv" data-groupe="${esc(gr.titre)}"${gr.niveau ? ` data-niveau="${esc(gr.niveau)}"` : ""} style="flex:${rangs.length} 1 0"><div class="nivl">${esc(gr.titre)}</div>${corpsRangs}</div>`;
    }).join("")
    : "";
  const tamponHtml = `<div class="tampon" data-mention-plan><span>${esc(MENTION_PLAN)}</span><span>${esc(MENTION_PROJECTION)}</span></div>`;
  const zone = m.disponible
    ? `<div class="plan" data-mode="${m.proportionnel ? "proportionnel" : "schematique"}" data-regroupement="${m.parNiveau ? "niveaux" : "bloc"}">${tamponHtml}${plan}</div>`
    : `<div class="indispo" data-indisponible>Plan des lots indisponible. ${esc(m.raison)}</div>`;

  const r = m.recap;
  const recap = m.disponible
    ? `<div class="recap" data-recap><span><b>${esc(r.nombreTexte)}</b></span><span data-typologies>${esc(r.typologies)}</span><span data-loyer-total>Loyers mensuels estimés : ${r.loyerTotalConnu ? `<b>${esc(r.loyerTotal)}</b>` : `<span class="nr">à confirmer</span>`}</span></div>`
    : "";

  const { obligatoire, autres } = mentionsImage(pub);
  const mentions = `<p class="mp" data-mention-plan>${esc(MENTION_PLAN)} · ${esc(MENTION_PROJECTION)}</p><p class="mo">${esc(obligatoire)}</p>${autres.length ? `<p class="mc">${esc(couper(autres.join(" "), 200))}</p>` : ""}`;
  const coord = htmlCoordonneesImage(pub, { photo: false });
  const pied = `<div class="pied"><span>${coord ? `Recevoir le dossier : ${coord}` : "Recevoir le dossier : <b>Profero Invest</b>"}</span><span>${esc(texteValidite(pub?.validite))}</span></div>`;
  const titre = `<div class="titre"><div class="kick">${esc(couper(pub?.strategie, 30))}${pub?.strategie ? " · " : ""}Plan de répartition des lots${suffixeReferenceBien(pub, 20)}</div><h1>${esc(couper(pub?.titre, g.titreMax) || "Opportunité d'investissement")}</h1></div>`;
  const haut = `<div class="haut"><div class="logo">${htmlLogoGroupe({ symboleUrl: logo, variante: "fonce", hauteur: g.logo })}</div>${lieu ? `<div class="ville">${esc(lieu)}</div>` : ""}</div>`;

  const corps = `<div class="${classe}" data-format="${f.id}" data-support="plan-lots" style="width:${f.largeur}px;height:${f.hauteur}px">
 <div class="col">${haut}${titre}${zone}${recap}<div class="bas">${mentions}${pied}</div></div>
 ${htmlFiligrane(filigrane)}</div>`;
  return { css: cssPlan(f, g, t), corps, classe, largeur: f.largeur, hauteur: f.hauteur, format: f.id, modele: m };
}

/** Document HTML complet du plan des lots. */
export function construireHtmlPlanLots(pub, opts = {}) {
  const { css, corps } = construirePlanLots(pub, opts);
  return documentHtml({ titre: `Plan des lots — ${pub?.titre || "Opportunité"}`, css: `${css}body{background:#0a0f1a}`, corps });
}
