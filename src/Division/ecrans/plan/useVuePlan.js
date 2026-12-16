// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — vue d'un plan Konva (projet design, tâche 8), partagée par
// le plan d'un niveau (PlanKonva) et le plan des contraintes (PlanSaisie) :
//   - hauteur du cadre adaptée à la fenêtre (hauteurPlanEcran), fixe pendant
//     l'affichage : la page défile normalement, sans défilement imbriqué ;
//   - cadrage à l'ouverture et quand `cleCadrage` change (autre niveau, autre
//     version) ;
//   - « Ajuster à l'écran » automatique quand la largeur du cadre change
//     nettement (panneau de l'assistant ouvert ou fermé, fenêtre redimensionnée) ;
//   - « Localiser » : centre un élément, zoom plafonné.
// Affichage seulement : aucune coordonnée n'est modifiée.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from "react";
import { cadrer, emprise, hauteurPlanEcran, SEUIL_RECADRAGE_PX } from "./affichagePlan.js";

const fenetre = () => (typeof window === "undefined" ? null : window.innerHeight);

/** Hauteur du cadre : `imposee` si fournie, sinon adaptée à la fenêtre. */
export function useHauteurPlan(imposee = null) {
  const [h, setH] = useState(() => hauteurPlanEcran(fenetre()));
  useEffect(() => {
    if (imposee != null || typeof window === "undefined") return undefined;
    const surTaille = () => setH(hauteurPlanEcran(fenetre()));
    window.addEventListener("resize", surTaille);
    return () => window.removeEventListener("resize", surTaille);
  }, [imposee]);
  return imposee ?? h;
}

/**
 * boite : ref du cadre ; objets : objets du plan (emprise de cadrage) ;
 * onNouveauCadrage() : appelé quand `cleCadrage` change (ex. effacer la sélection).
 * Retourne { taille, vue, setVue, ajuster, localiser(geometrie) }.
 */
export function useVuePlan({ boite, hauteur, objets, cleCadrage = "", onNouveauCadrage = null, zoomMax = 160 }) {
  const [taille, setTaille] = useState({ w: 640, h: hauteur });
  const [mesuree, setMesuree] = useState(false);
  const [vue, setVue] = useState({ echelle: 40, decalX: 40, decalY: hauteur - 40 });
  const cible = useMemo(() => emprise(objets), [objets]);

  useEffect(() => {
    const el = boite.current;
    if (!el || typeof ResizeObserver === "undefined") { setTaille((t) => ({ ...t, h: hauteur })); setMesuree(true); return undefined; }
    const ro = new ResizeObserver(([e]) => { setTaille({ w: Math.max(200, e.contentRect.width), h: hauteur }); setMesuree(true); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [boite, hauteur]);

  const ajuster = () => { if (cible) setVue(cadrer(cible, taille.w, taille.h)); };
  const cadre = useRef({ cle: null, w: 0, h: 0 });
  useEffect(() => {
    if (!cible || !mesuree) return;
    const c = cadre.current;
    const nouvelle = c.cle !== cleCadrage;
    if (!nouvelle && Math.abs(c.w - taille.w) < SEUIL_RECADRAGE_PX && c.h === taille.h) return;
    cadre.current = { cle: cleCadrage, w: taille.w, h: taille.h };
    setVue(cadrer(cible, taille.w, taille.h));
    if (nouvelle) onNouveauCadrage?.();
  }, [cleCadrage, cible, mesuree, taille.w, taille.h]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Centre une géométrie (mètres), zoom plafonné à `zoomMax`. */
  const localiser = (geometrie) => {
    const b = geometrie ? emprise([{ geometry: geometrie, properties: {} }]) : null;
    if (!b) return false;
    const v = cadrer({ minX: b.minX - 1.5, minY: b.minY - 1.5, maxX: b.maxX + 1.5, maxY: b.maxY + 1.5 }, taille.w, taille.h);
    const e = Math.min(v.echelle, zoomMax), cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    setVue({ echelle: e, decalX: taille.w / 2 - cx * e, decalY: taille.h / 2 + cy * e });
    return true;
  };
  return { taille, vue, setVue, ajuster, localiser, cible };
}
