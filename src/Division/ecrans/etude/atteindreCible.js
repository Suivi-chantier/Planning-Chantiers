// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — atteindre l'élément d'action visé par la barre d'avancement
// (correctif du 18/12/2026 ; règles et noms dans ciblesAction.mjs).
//   demanderCible(noms) : appelé APRÈS la navigation (onglet, sous-onglet,
//     niveau). Les écrans qui cachent la cible (section repliée, sous-onglet,
//     fiche ouverte à la place de la revue) l'ouvrent par useOuvrirSiCible ;
//     puis la page défile jusqu'à elle (sous la barre d'onglets collée en haut,
//     y compris sur téléphone), lui donne le focus et la met en évidence
//     ~1,5 s (contour et halo ; sans animation si l'utilisateur a demandé
//     « réduire les animations »). Même effet si elle est déjà à l'écran.
//   useOuvrirSiCible(noms, ouvrir) : un écran qui contient une cible repliée.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef } from "react";
import { VAR } from "../couleursPlan.js";
import {
  ATTRIBUT_ATTEINTE, ATTRIBUT_CIBLE, ATTRIBUT_FOCUS, DUREE_MISE_EN_EVIDENCE_MS, choisirCible, selecteurCible,
} from "./ciblesAction.js";

let enAttente = null; // { noms, n } : demande pas encore atteinte
let compteur = 0;
let abonnes = []; // écrans qui ouvrent une cible repliée
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href]';
const STYLE_ID = "plan-cible-atteinte-style";

// Mise en évidence : contour + halo aux couleurs d'état de Profero Plan (thème clair et sombre).
function poserStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = `[${ATTRIBUT_ATTEINTE}]{outline:3px solid ${VAR.etat.reserve.bord};outline-offset:3px;border-radius:8px;`
    + `box-shadow:0 0 0 8px ${VAR.etat.reserve.fond};transition:box-shadow .3s ease,outline-color .3s ease}`
    + `@media (prefers-reduced-motion: reduce){[${ATTRIBUT_ATTEINTE}]{transition:none}}`;
  document.head.appendChild(st);
}

const reduit = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const image = () => new Promise((r) => (window.requestAnimationFrame ? window.requestAnimationFrame(() => r()) : setTimeout(r, 16)));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Hauteur masquée en haut par la barre d'onglets de l'étude, collée en haut quand on défile : sa hauteur, plus
// la marge intérieure haute du conteneur qui défile (la barre se colle sous elle ; sur téléphone, sous l'en-tête).
function hauteurBarre() {
  const b = document.querySelector("[data-plan-etude-barre]");
  if (!b) return 0;
  let e = b.parentElement;
  while (e && e !== document.body && !(/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight)) e = e.parentElement;
  const marge = e && e !== document.body ? parseFloat(getComputedStyle(e).paddingTop) || 0 : 0;
  return b.getBoundingClientRect().height + marge;
}

async function atteindre(el, d) {
  // Laisser l'écran ouvrir la cible (section dépliée, sous-onglet) avant de chercher le bouton.
  await image(); await image();
  let focus = null;
  for (let i = 0; i < 8 && !focus; i += 1) {
    if (i) await pause(60);
    if (enAttente !== d) return;
    // Bouton désigné, sinon le choix déjà fait (« Entrée » présélectionnée), sinon le premier élément utilisable.
    focus = el.matches(FOCUSABLE) ? el : el.querySelector(`[${ATTRIBUT_FOCUS}]:not([disabled])`)
      || (i >= 4 ? el.querySelector('button[aria-pressed="true"]:not([disabled])') || el.querySelector(FOCUSABLE) : null);
  }
  enAttente = null;
  const marge = hauteurBarre() + 16; // contour et halo compris
  el.style.scrollMarginTop = `${marge}px`;
  const r = el.getBoundingClientRect();
  const barre = document.querySelector("[data-plan-etude-barre]")?.getBoundingClientRect();
  const haut = Math.max(barre ? barre.bottom : 0, 0);
  const aLEcran = r.top >= haut && (r.bottom <= window.innerHeight || r.top <= window.innerHeight * 0.6);
  if (!aLEcran) el.scrollIntoView?.({ block: "start", behavior: reduit() ? "auto" : "smooth" });
  if (focus) focus.focus?.({ preventScroll: true });
  else { if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1"); el.focus?.({ preventScroll: true }); }
  poserStyle();
  el.setAttribute(ATTRIBUT_ATTEINTE, "");
  setTimeout(() => el.removeAttribute(ATTRIBUT_ATTEINTE), DUREE_MISE_EN_EVIDENCE_MS);
}

function chercher(d) {
  const debut = Date.now();
  const tour = () => {
    if (enAttente !== d) return; // une autre demande a pris la place
    const elements = d.noms.map((nom) => document.querySelector(selecteurCible(nom)));
    const choix = choisirCible(elements.map(Boolean), Date.now() - debut);
    if (choix.index !== undefined) { atteindre(elements[choix.index], d); return; }
    if (choix.abandon) { enAttente = null; return; }
    setTimeout(tour, 100);
  };
  tour();
}

/** Après une navigation de la barre d'avancement : atteindre la première cible présente parmi `noms`. */
export function demanderCible(noms) {
  const liste = [].concat(noms || []).filter(Boolean);
  if (!liste.length || typeof document === "undefined") return;
  compteur += 1;
  enAttente = { noms: liste, n: compteur };
  abonnes.forEach((f) => f(enAttente));
  chercher(enAttente);
}

/** Un écran qui cache une cible (repliée, autre sous-onglet) l'ouvre quand elle est demandée — à l'affichage ou plus tard. */
export function useOuvrirSiCible(noms, ouvrir) {
  const rappel = useRef(ouvrir);
  rappel.current = ouvrir;
  const cle = [].concat(noms || []).filter(Boolean).join(",");
  useEffect(() => {
    if (!cle) return undefined;
    const miens = cle.split(",");
    const vise = (d) => !!d && d.noms.some((x) => miens.includes(x));
    if (vise(enAttente)) rappel.current();
    const f = (d) => { if (vise(d)) rappel.current(); };
    abonnes = [...abonnes, f];
    return () => { abonnes = abonnes.filter((x) => x !== f); };
  }, [cle]);
}

/** Attributs à poser sur un élément d'action nommé. */
export const cibleAction = (nom) => ({ [ATTRIBUT_CIBLE]: nom });
