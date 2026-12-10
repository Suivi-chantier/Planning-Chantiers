// src/Invest/opportunites/supports/mesureFiche.js — mesure, dans le navigateur,
// des hauteurs des blocs de la fiche commerciale (tâche 3f réseaux).
//
// Côté navigateur uniquement (DOM). Ne DÉCIDE rien : il lit les hauteurs du
// document de mesure (`construireHtmlFicheCommerciale(pub, { mesure: true })`)
// dans un cadre caché de 794 px, en mise en page normale puis resserrée, et
// les passe au module pur `paginationFiche.mjs` qui choisit les pages.
// Les images ne sont pas attendues : toutes ont une hauteur fixée par la feuille
// de style ou par leurs attributs (carte). Les polices, si (Barlow, Inter).
import { FICHE_LARGEUR } from "./commun.js";
import { planifierFiche } from "./paginationFiche.js";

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

/**
 * Mesure le document dans un cadre caché → { normal, serre } ou null (échec : l'appelant garde une page).
 * @param {string} html document de mesure
 */
export function mesurerFiche(html, { delai = 4000 } = {}) {
  if (typeof document === "undefined" || !html) return Promise.resolve(null);
  return new Promise((ok) => {
    const cadre = document.createElement("iframe");
    cadre.setAttribute("aria-hidden", "true");
    cadre.tabIndex = -1;
    cadre.style.cssText = `position:fixed;left:-20000px;top:0;width:${FICHE_LARGEUR}px;height:1200px;border:0;visibility:hidden;pointer-events:none`;
    let fini = false;
    const finir = (r) => { if (fini) return; fini = true; if (cadre.parentNode) cadre.parentNode.removeChild(cadre); ok(r); };
    const minuterie = setTimeout(() => finir(null), delai + 3000);
    cadre.onload = async () => {
      try {
        const doc = cadre.contentDocument;
        const win = cadre.contentWindow;
        if (doc?.fonts) await Promise.race([Promise.all(POLICES.map((p) => doc.fonts.load(p).catch(() => null))).then(() => doc.fonts.ready), attente(delai)]);
        await image(win);
        const normal = lireMesures(doc);
        const page = doc.querySelector('[data-mesure="page"]');
        if (page) page.classList.add("serre");
        await image(win);
        const serre = lireMesures(doc);
        clearTimeout(minuterie);
        finir(normal ? { normal, serre } : null);
      } catch {
        clearTimeout(minuterie);
        finir(null);
      }
    };
    // La carte se retire d'elle-même si elle ne charge pas (`onerror`) : neutralisé ici, sa place
    // est comptée (elle a des dimensions fixes) ; elle peut toujours être retirée au rendu.
    cadre.srcdoc = String(html).replace(/\sonerror="[^"]*"/g, "");
    document.body.appendChild(cadre);
  });
}

/** Mesure + plan en une fois : plan de `planifierFiche`, ou null si la mesure a échoué. */
export async function planFicheNavigateur(htmlMesure) {
  const m = await mesurerFiche(htmlMesure);
  return m ? planifierFiche(m) : null;
}
