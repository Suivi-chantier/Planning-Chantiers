// PageChantiersDefilement.js — défilement commun à la page Opérations et à la
// fiche chantier (projet appli-mobile-bureau, tâches 3 et 4, 12/12/2026).
//
// Les deux pages affichent tour à tour une LISTE (opérations, chantiers) et
// une FICHE dans le même cadre défilant. Sans ce module :
//   - une fiche s'ouvrait à la hauteur où l'on avait laissé la liste (on
//     arrivait au milieu de la fiche, sans voir son en-tête) ;
//   - en revenant à la liste, on repartait tout en haut et il fallait
//     redescendre jusqu'à l'opération / au chantier qu'on venait de quitter ;
//   - sur téléphone, changer d'onglet en bas d'une longue fiche laissait
//     l'écran au milieu du nouvel onglet.
//
// Utilisation :
//   const def = useDefilementListeFiche(idFicheOuverte /* null = liste */);
//   <div ref={def.refConteneur} onScroll={enListe ? def.surDefilementListe : undefined}>…
//   <div ref={def.refRepereOnglets}/>   juste avant la barre d'onglets
//   def.ramenerAuxOnglets()             après un changement d'onglet (téléphone)
//   useRamenerAuxOngletsApresChangement(def, onglet, cleFiche, actif)
//                                       idem, déclenché par le changement d'onglet
//                                       lui-même (la barre garde son onChange d'origine)
//
// Affichage seulement : aucune donnée, aucun calcul.
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

export function useDefilementListeFiche(cleFiche) {
  const refConteneur = useRef(null);
  const refRepereOnglets = useRef(null);
  const positionListe = useRef(0);

  // Fiche ouverte (ou autre fiche) → en haut ; retour à la liste → position
  // laissée. Avant le dessin, pour ne jamais montrer la mauvaise hauteur.
  useLayoutEffect(() => {
    const box = refConteneur.current;
    if (!box) return;
    box.scrollTop = cleFiche == null ? positionListe.current : 0;
  }, [cleFiche]);

  const surDefilementListe = useCallback((e) => {
    positionListe.current = e.currentTarget.scrollTop;
  }, []);

  // Après un changement d'onglet : si l'écran est descendu sous la barre
  // d'onglets, on remonte juste à la barre (le nouvel onglet commence en
  // haut de l'écran). Si la barre est encore visible plus bas, on ne bouge pas.
  const ramenerAuxOnglets = useCallback(() => {
    const raf = typeof window !== "undefined" && window.requestAnimationFrame
      ? window.requestAnimationFrame : (f) => setTimeout(f, 0);
    raf(() => {
      const box = refConteneur.current;
      const repere = refRepereOnglets.current;
      if (!box || !repere) return;
      const haut = repere.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (box.scrollTop > haut) box.scrollTop = Math.max(0, haut);
    });
  }, []);

  return { refConteneur, refRepereOnglets, surDefilementListe, ramenerAuxOnglets };
}

// Style de la barre d'onglets « collée » en haut de l'écran pendant le
// défilement, sur téléphone uniquement (sur ordinateur : aucun style ajouté).
// margeX : marge intérieure horizontale du cadre de la page, que la barre
// recouvre pour que le contenu ne passe pas visiblement sur ses côtés.
export function styleBarreOngletsCollee(isMobile, fond, margeX = 12) {
  if (!isMobile) return undefined;
  return {
    position: "sticky", top: 0, zIndex: 20, background: fond,
    margin: `0 -${margeX}px`, padding: `8px ${margeX}px 4px`,
  };
}

// Changement d'onglet DANS la même fiche, sur téléphone (actif) → on remonte
// à la barre d'onglets. Ni à l'ouverture, ni en changeant de fiche (là, le
// défilement revient en haut, voir useDefilementListeFiche).
export function useRamenerAuxOngletsApresChangement(def, onglet, cleFiche, actif) {
  const precedent = useRef({ onglet, cleFiche });
  useEffect(() => {
    const p = precedent.current;
    if (actif && p.cleFiche === cleFiche && p.onglet !== onglet) def.ramenerAuxOnglets();
    precedent.current = { onglet, cleFiche };
  }, [onglet, cleFiche, actif, def]);
}
