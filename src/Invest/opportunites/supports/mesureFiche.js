// src/Invest/opportunites/supports/mesureFiche.js — mesure, dans le navigateur,
// des hauteurs des blocs de la fiche commerciale (tâche 3f réseaux).
//
// Côté navigateur uniquement (DOM). Ne DÉCIDE rien : il lit les hauteurs du
// document de mesure (`construireHtmlFicheCommerciale(pub, { mesure: true })`)
// dans un cadre caché de 794 px, en mise en page normale puis resserrée, et
// les passe au module pur `paginationFiche.mjs` qui choisit les pages.
// Les polices (Barlow, Inter) et les images sont attendues avant de mesurer.
//
// Tâche 3i réseaux (vraie fiche OPP-2026-0003 v2, 10/12/2026) : l'encadré
// « Recevoir le dossier complet » (avec la carte du conseiller) était rogné en
// bas. Cause : une page réduite (ici 89 %) est composée sur 794 / 0,89 = 892 px
// puis réduite ; à cette largeur la carte de la ville (largeur 100 %) est plus
// haute et le contenu ne tenait plus dans la page, alors que les hauteurs avaient
// été mesurées à 794 px. Désormais : (1) la mise en page resserrée est mesurée à
// la largeur réelle de CHAQUE facteur essayé (`parFacteur`) ; (2) le plan retenu
// est rendu dans le cadre caché et on vérifie qu'aucune page ne déborde ; si une
// page déborde quand même, le plan est refait avec moins de place, et en dernier
// recours un avertissement est affiché (jamais de rognage silencieux).
import { FICHE_LARGEUR } from "./commun.js";
import { planifierFiche, facteursEssayes, cleFacteur, HAUTEUR_PAGE_FICHE } from "./paginationFiche.js";

const POLICES = ['400 11px "Inter"', '500 11px "Inter"', '600 11px "Inter"', '700 11px "Inter"', '600 14px "Barlow Condensed"', '700 14px "Barlow Condensed"'];
const attente = (ms) => new Promise((ok) => setTimeout(ok, ms));
const image = (win) => new Promise((ok) => (win.requestAnimationFrame ? win.requestAnimationFrame(() => ok()) : setTimeout(ok, 16)));

/**
 * Hauteurs lues dans un document de mesure : { rangs, pied, enteteSuite }.
 * Hauteur d'un bloc = écart entre son haut et celui du suivant (le dernier : jusqu'au bas
 * de sa colonne) : les marges entre blocs sont comptées une fois, comme à l'affichage.
 */
export function lireMesures(doc) {
  const page = doc.querySelector('[data-mesure="page"]');
  if (!page) return null;
  const haut = (el) => el.getBoundingClientRect().top;
  const hauteur = (el) => el.getBoundingClientRect().height;
  const rangs = [...page.querySelectorAll("[data-rang]")].map((rg) => {
    const cle = rg.getAttribute("data-rang");
    const cols = [...rg.querySelectorAll("[data-col]")];
    if (!cols.length) return { cle, chrome: 0, colonnes: [[{ cle, h: hauteur(rg) }]] };
    const colonnes = cols.map((col) => {
      const blocs = [...col.children].filter((b) => b.hasAttribute("data-bloc"));
      const bas = col.getBoundingClientRect().bottom;
      return blocs.map((b, i) => ({ cle: b.getAttribute("data-bloc"), h: (i + 1 < blocs.length ? haut(blocs[i + 1]) : bas) - (i === 0 ? haut(col) : haut(b)) }));
    });
    const contenu = Math.max(0, ...cols.map(hauteur));
    return { cle, chrome: Math.max(0, hauteur(rg) - contenu), colonnes };
  });
  const bas = page.querySelector(".bas");
  const suite = doc.querySelector('[data-mesure="suite"] .suite');
  const enteteSuite = suite ? hauteur(suite) + (parseFloat(doc.defaultView.getComputedStyle(suite).marginBottom) || 0) : 0;
  return { rangs, pied: bas ? hauteur(bas) : 0, enteteSuite };
}

/** Attend chaque image du document (chargée ou en échec), au plus `delai` ms. */
export function attendreImagesDocument(doc, delai = 4000) {
  const imgs = [...doc.querySelectorAll("img")].filter((i) => !i.complete);
  if (!imgs.length) return Promise.resolve();
  return Promise.race([
    Promise.all(imgs.map((i) => new Promise((ok) => { i.addEventListener("load", ok, { once: true }); i.addEventListener("error", ok, { once: true }); }))),
    attente(delai),
  ]);
}

/**
 * Ouvre un document dans un cadre caché de 794 px, attend polices et images, puis appelle `lire(doc, win)`.
 * @param {string} html
 * @param {(doc: Document, win: Window) => Promise<any>} lire
 * @returns {Promise<any|null>} null en cas d'échec ou de délai dépassé
 */
function dansCadre(html, lire, { delai = 4000 } = {}) {
  if (typeof document === "undefined" || !html) return Promise.resolve(null);
  return new Promise((ok) => {
    const cadre = document.createElement("iframe");
    cadre.setAttribute("aria-hidden", "true");
    cadre.tabIndex = -1;
    cadre.style.cssText = `position:fixed;left:-20000px;top:0;width:${FICHE_LARGEUR}px;height:1200px;border:0;visibility:hidden;pointer-events:none`;
    let fini = false;
    const finir = (r) => { if (fini) return; fini = true; if (cadre.parentNode) cadre.parentNode.removeChild(cadre); ok(r); };
    const minuterie = setTimeout(() => finir(null), 2 * delai + 3000);
    cadre.onload = async () => {
      try {
        const doc = cadre.contentDocument;
        const win = cadre.contentWindow;
        if (doc?.fonts) await Promise.race([Promise.all(POLICES.map((p) => doc.fonts.load(p).catch(() => null))).then(() => doc.fonts.ready), attente(delai)]);
        await attendreImagesDocument(doc, delai);
        await image(win);
        const r = await lire(doc, win);
        clearTimeout(minuterie);
        finir(r ?? null);
      } catch {
        clearTimeout(minuterie);
        finir(null);
      }
    };
    cadre.srcdoc = String(html);
    document.body.appendChild(cadre);
  });
}

/**
 * Mesure le document dans un cadre caché → { normal, serre, parFacteur } ou null (échec : l'appelant garde une page).
 * `parFacteur` : la mise en page resserrée mesurée à la largeur où chaque facteur l'affiche (794 / facteur).
 * @param {string} html document de mesure
 */
export function mesurerFiche(html, { delai = 4000 } = {}) {
  // La carte se retire d'elle-même si elle ne charge pas (`onerror`) : neutralisé ici, sa place
  // est comptée (dimensions fixées par ses attributs) ; elle peut toujours être retirée au rendu.
  const sansRetrait = html ? String(html).replace(/\sonerror="[^"]*"/g, "") : html;
  return dansCadre(sansRetrait, async (doc, win) => {
    const normal = lireMesures(doc);
    if (!normal) return null;
    const page = doc.querySelector('[data-mesure="page"]');
    const suite = doc.querySelector('[data-mesure="suite"]');
    page.classList.add("serre");
    await image(win);
    const serre = lireMesures(doc);
    const parFacteur = {};
    for (const f of facteursEssayes()) {
      if (f >= 1) continue;
      const largeur = `${Math.round((FICHE_LARGEUR / f) * 100) / 100}px`;
      page.style.width = largeur;
      if (suite) suite.style.width = largeur;
      parFacteur[cleFacteur(f)] = lireMesures(doc); // lecture synchrone : le navigateur recompose à la demande
    }
    return { normal, serre, parFacteur };
  }, { delai });
}

/**
 * Pages qui débordent dans le rendu FINAL (document de la fiche suivant un plan) :
 * [{ page, px }] (px : hauteur cachée, en pixels de mise en page), [] si tout tient, null si la vérification a échoué.
 */
export function debordementsFiche(html, { delai = 4000 } = {}) {
  return dansCadre(html, (doc) => [...doc.querySelectorAll("section.pg.fixe")].map((s, i) => {
    const flux = s.querySelector(".flux");
    const px = flux ? Math.ceil(flux.scrollHeight - flux.clientHeight) : 0;
    return { page: i + 1, px };
  }).filter((d) => d.px > 0), { delai });
}

/**
 * Mesure + plan en une fois : plan de `planifierFiche`, ou null si la mesure a échoué.
 * `rendre(plan)` (facultatif) : HTML final de la fiche pour ce plan. Il est alors vérifié dans le
 * cadre caché : si une page déborde (un bloc serait rogné), le plan est refait avec moins de place
 * (deux fois au plus) ; s'il déborde encore, un avertissement l'annonce.
 */
export async function planFicheNavigateur(htmlMesure, { rendre = null } = {}) {
  const m = await mesurerFiche(htmlMesure);
  if (!m) return null;
  let plan = planifierFiche(m);
  if (!plan || typeof rendre !== "function") return plan;
  let reserve = 0;
  for (let essai = 0; essai < 3; essai += 1) {
    const deb = await debordementsFiche(rendre(plan));
    if (!deb || !deb.length) return plan; // vérification impossible : plan des mesures, tel quel
    if (essai === 2) {
      const pages = deb.map((d) => d.page).join(", ");
      return { ...plan, debordements: deb, avertissements: [...(plan.avertissements || []), `Le bas de la page ${pages} dépasse la page A4 : un bloc risque d'être coupé. Raccourcissez un texte ou retirez une photo, puis vérifiez l'aperçu.`] };
    }
    reserve += Math.max(...deb.map((d) => d.px)) + 4;
    plan = planifierFiche(m, { hauteurPage: HAUTEUR_PAGE_FICHE - reserve }) || plan;
  }
  return plan;
}
