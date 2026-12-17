// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — affichage du plan d'un niveau (Konva), repris de la zone
// de dessin de Profero Plan (features/editor/PlanCanvas.tsx) : vue en mètres,
// zoom à la molette et au pincement, déplacement à la souris ou au doigt,
// « Ajuster à l'écran », grille et barre d'échelle, calques affichables,
// sélection d'un élément (fiche sous le plan, ou en haut de la colonne de droite
// dans l'onglet Plan : sélection contrôlée par VuePlan), outil « Mesure »
// (deux clics, accrochage aux sommets : useMesure.js, tâche 7).
// Projet design, tâche 8 : calques derrière le bouton « Calques » et légende
// courte (Calques.jsx) ; hauteur adaptée à la fenêtre et recadrage automatique
// quand la largeur change (useVuePlan.js) ; fond sombre en thème sombre (fondPlan).
//
// Affichage seulement : aucune donnée n'est modifiée ; les surfaces affichées
// sont celles du moteur (area_m2), jamais recalculées.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Group, Layer, Line, Rect, Stage, Text } from "react-konva";
import { ZoomIn, ZoomOut, Maximize, Grid3x3, MousePointer2, Ruler } from "lucide-react";
import { Icon } from "../../../ui";
import {
  visibiliteParDefaut, calquesMasques, calqueDe, versEcran, versMonde,
  transformationGroupe, zoomerEn, deplacer, pincer, pasRond, lignesGrille, barreEchelle,
  placerEtiquettes, objetSous, piecesEtiquetables,
} from "./affichagePlan.js";
import FicheElement from "./FicheElement.jsx";
import { nomElement } from "../nomsPieces.js";
import { useNomsPdf } from "./pdfPlanContexte.js";
import { useHauteurPlan, useVuePlan } from "./useVuePlan.js";
import { BoutonCalques, LegendeCourte } from "./Calques.jsx";
import { CoucheObjets, ordreDessin } from "./CouchesPlan.jsx";
import { CoucheLots, EtiquettesLots } from "../decoupes/CoucheSuperposition.jsx";
import { etiquettesSuperposition } from "../decoupes/decoupes.js";
import CoucheMesure from "./CoucheMesure.jsx";
import { useMesure } from "./useMesure.js";
import { texteMesure } from "../../niveaux/niveaux.js";
import { DESSIN, VAR, fondPlan } from "../couleursPlan.js";
import { useEcranEtroit } from "../useEcranEtroit.js";

const SEUIL_GLISSER_PX = 3;
const TOLERANCE_PX = 6;

function Bouton({ T, titre, onClick, actif, children }) {
  return (
    <button type="button" title={titre} aria-label={titre} onClick={onClick} aria-pressed={actif}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 34, height: 32, padding: "0 8px",
        borderRadius: 8, border: `1px solid ${actif ? VAR.accent.texte : T.border}`, background: actif ? VAR.accent.fond20 : "transparent", color: T.text, cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>
      {children}
    </button>
  );
}

/**
 * objets : [{ id, kind, layer, geometry, area_m2, label_point, element_type, classification, properties }].
 * cleCadrage : recadrage automatique quand elle change (nouvelle version, autre niveau).
 * onMesure({ a, b, distance_m }) : dernière mesure terminée (outil « Mesure »).
 * superposition : lots d'un scénario dessinés par-dessus le plan (écran Découpes), plan atténué ;
 * bandeau : texte affiché au-dessus du dessin.
 * focus : { id, n } — sélectionne l'objet et le centre (lien « Localiser ») ; { ids: [a, b], n } : cadre plusieurs objets.
 * Sélection contrôlée (onglet Plan, tâche 1 du projet plan-decoupe-premiers-retours) : `selection` + `onSelection(id)` ;
 * la fiche est alors affichée par le parent (en haut de la colonne de droite). `surlignes` : objets mis en évidence
 * comme la sélection (ex. deux pièces qui se recouvrent). Sans `onSelection` : sélection interne, fiche sous le plan.
 * Saisie (relevé technique, facultatif) : `onClicMonde(p)` reçoit le point cliqué en mètres (au lieu de
 * la sélection) ; `onDepotMonde(p, dataTransfer)` reçoit un glisser-déposer ; `dessinSaisie(vue)`
 * dessine par-dessus le plan (coordonnées écran : versEcran(vue, p)).
 * Priorité des clics : l'outil « Mesure » actif les garde tous (dépôts ignorés) ; sinon la saisie du relevé
 * si `onClicMonde` est fourni ; sinon la sélection (« Localiser » ne passe pas par les clics).
 */
export default function PlanKonva({ T, objets, cleCadrage = "", hauteur: hauteurImposee = null, onMesure = null, superposition = null, bandeau = null, focus = null,
  onClicMonde = null, onDepotMonde = null, dessinSaisie = null, selection: selectionControlee = null, onSelection = null, surlignes = null }) {
  const boite = useRef(null);
  const hauteur = useHauteurPlan(hauteurImposee);
  const [visibles, setVisibles] = useState(visibiliteParDefaut);
  const [grille, setGrille] = useState(true);
  const [selectionLocale, setSelectionLocale] = useState(null);
  const controlee = typeof onSelection === "function";
  const selection = controlee ? selectionControlee : selectionLocale;
  const setSelection = (id) => (controlee ? onSelection(id) : setSelectionLocale(id));
  const geste = useRef(null);
  const [outil, setOutil] = useState("selection"); // selection | mesure
  const etroit = useEcranEtroit(); // téléphone : aide au doigt (le pincement et le glisser marchent déjà)

  const parCalque = useMemo(() => {
    const m = {};
    for (const o of objets) { const c = calqueDe(o); m[c] = (m[c] || 0) + 1; }
    return m;
  }, [objets]);
  const affiches = useMemo(() => ordreDessin(objets.filter((o) => visibles.has(calqueDe(o)))), [objets, visibles]);
  const { taille, vue, setVue, ajuster, localiser } = useVuePlan({ boite, hauteur, objets, cleCadrage, onNouveauCadrage: () => setSelection(null) });
  const fond = fondPlan(T);
  const mesureOutil = useMesure({ actif: outil === "mesure", objets: affiches, vue, onMesure });

  useEffect(() => {
    const ids = focus?.ids || (focus?.id ? [focus.id] : []);
    const os = ids.map((id) => objets.find((x) => x.id === id)).filter((o) => o?.geometry);
    if (!os.length) return;
    const geometrie = os.length === 1 ? os[0].geometry : { type: "GeometryCollection", coordinates: os.map((o) => o.geometry.coordinates) };
    if (localiser(geometrie) && !focus.ids) setSelection(focus.id);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const position = (e) => {
    const p = e.target.getStage()?.getPointerPosition();
    return p ? [p.x, p.y] : [0, 0];
  };
  const pointsTactiles = (e) => {
    const r = boite.current?.getBoundingClientRect() || { left: 0, top: 0 };
    return [...e.evt.touches].map((t) => [t.clientX - r.left, t.clientY - r.top]);
  };
  const choisir = (ecran) => {
    if (outil === "mesure") { mesureOutil.cliquer(ecran); return; }
    if (onClicMonde) { onClicMonde(versMonde(vue, ecran)); return; }
    const id = objetSous(affiches.filter((o) => !["releve", "stations"].includes(calqueDe(o))), versMonde(vue, ecran), TOLERANCE_PX / vue.echelle);
    setSelection(id);
  };

  // Souris : molette = zoom autour du curseur ; glisser = déplacer ; clic = sélectionner.
  const surMolette = (e) => { e.evt.preventDefault(); const p = position(e); setVue((v) => zoomerEn(v, p, e.evt.deltaY < 0 ? 1.2 : 1 / 1.2)); };
  const surAppui = (e) => { geste.current = { x: e.evt.clientX, y: e.evt.clientY, bouge: false }; };
  const surMouvement = (e) => {
    const g = geste.current;
    if (!g) mesureOutil.survoler(position(e));
    if (!g || g.doigts) return;
    const dx = e.evt.clientX - g.x, dy = e.evt.clientY - g.y;
    if (!g.bouge && Math.hypot(dx, dy) < SEUIL_GLISSER_PX) return;
    g.bouge = true; g.x = e.evt.clientX; g.y = e.evt.clientY;
    setVue((v) => deplacer(v, dx, dy));
  };
  const surRelache = (e) => {
    const g = geste.current;
    geste.current = null;
    if (g && !g.bouge && !g.doigts) choisir(position(e));
  };

  // Doigts : un doigt = déplacer (toucher bref = sélectionner) ; deux doigts = pincer pour zoomer.
  const surToucher = (e) => {
    const pts = pointsTactiles(e);
    if (pts.length >= 2) geste.current = { doigts: 2, depart: [pts[0], pts[1]], vue, bouge: true };
    else if (pts.length === 1) geste.current = { doigts: 1, dernier: pts[0], premier: pts[0], bouge: false };
  };
  const surGlisserDoigt = (e) => {
    const g = geste.current;
    if (!g) return;
    e.evt.preventDefault();
    const pts = pointsTactiles(e);
    if (g.doigts === 2 && pts.length >= 2) { setVue(pincer(g.vue, g.depart, [pts[0], pts[1]])); return; }
    if (g.doigts === 1 && pts.length === 1) {
      const [x, y] = pts[0];
      if (!g.bouge && Math.hypot(x - g.premier[0], y - g.premier[1]) < SEUIL_GLISSER_PX * 2) return;
      const dx = x - g.dernier[0], dy = y - g.dernier[1];
      g.bouge = true; g.dernier = [x, y];
      setVue((v) => deplacer(v, dx, dy));
    }
  };
  const surLeverDoigt = (e) => {
    const g = geste.current;
    if (g?.doigts === 1 && !g.bouge && e.evt.touches.length === 0) choisir(g.premier);
    if (e.evt.touches.length === 0) geste.current = null;
    else if (e.evt.touches.length === 1) { const p = pointsTactiles(e)[0]; geste.current = { doigts: 1, dernier: p, premier: p, bouge: true }; }
  };

  const pas = pasRond(vue.echelle);
  const lignes = grille ? lignesGrille(vue, taille.w, taille.h, pas) : { xs: [], ys: [] };
  const barre = barreEchelle(vue.echelle);
  const t = transformationGroupe(vue);
  const noms = useNomsPdf(); // noms « Pièce N » du PDF iMapper (null sans PDF)
  const etiquettes = useMemo(() => (superposition ? [] : placerEtiquettes(piecesEtiquetables(affiches, objets, noms), vue, taille, selection)),
    [affiches, objets, vue, taille, selection, superposition]);
  const etiquettesLots = useMemo(() => (superposition ? etiquettesSuperposition(superposition, (p) => versEcran(vue, p)) : []), [superposition, vue]);
  const textes = affiches.filter((o) => o.kind === "TEXT" && o.geometry?.type === "Point");
  const choisi = selection ? objets.find((o) => o.id === selection) : null;
  const basculer = (cle) => setVisibles((v) => new Set(v.has(cle) ? [...v].filter((k) => k !== cle) : [...v, cle]));
  const masques = calquesMasques(visibles, parCalque);

  return (
    <div data-plan-v2-plan="">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <Bouton T={T} titre="Sélection : clic sur un élément pour voir sa fiche" actif={outil === "selection"} onClick={() => setOutil("selection")}><Icon as={MousePointer2} size={15}/>&nbsp;Sélection</Bouton>
        <Bouton T={T} titre="Mesure : deux clics pour mesurer (accrochage aux sommets)" actif={outil === "mesure"} onClick={() => setOutil("mesure")}><Icon as={Ruler} size={15}/>&nbsp;Mesure</Bouton>
        <Bouton T={T} titre="Dézoomer" onClick={() => setVue((v) => zoomerEn(v, [taille.w / 2, taille.h / 2], 1 / 1.2))}><Icon as={ZoomOut} size={15}/></Bouton>
        <Bouton T={T} titre="Zoomer" onClick={() => setVue((v) => zoomerEn(v, [taille.w / 2, taille.h / 2], 1.2))}><Icon as={ZoomIn} size={15}/></Bouton>
        <Bouton T={T} titre="Ajuster à l'écran" onClick={ajuster}><Icon as={Maximize} size={15}/>&nbsp;Ajuster à l'écran</Bouton>
        <BoutonCalques T={T} visibles={visibles} parCalque={parCalque} basculer={basculer} parDefaut={() => setVisibles(visibiliteParDefaut())}/>
        <Bouton T={T} titre={grille ? `Masquer la grille (pas ${pas >= 1 ? `${pas} m` : `${Math.round(pas * 1000)} mm`})` : "Afficher la grille"} actif={grille} onClick={() => setGrille(!grille)}><Icon as={Grid3x3} size={15}/></Bouton>
        {mesureOutil.mesure && <span data-plan-v2-mesure={mesureOutil.mesure.distance_m} style={{ fontSize: 13 }}>Mesure : <b>{texteMesure(mesureOutil.mesure.distance_m)}</b></span>}
        <span style={{ fontSize: 12, color: T.textSub, marginLeft: "auto" }}>{outil === "mesure"
          ? "Mesure : deux clics (accrochage aux sommets) · Échap : effacer"
          : etroit ? `Pincer : zoom · glisser un doigt : déplacer · toucher : ${onClicMonde ? "poser l'élément choisi" : "détail"}`
          : onClicMonde ? "Molette ou pincement : zoom · glisser : déplacer · clic : poser l'élément choisi"
          : "Molette ou pincement : zoom · glisser : déplacer · clic : détail"}</span>
      </div>
      {bandeau}
      <div ref={boite} data-plan-v2-canvas="" data-objets={affiches.length} data-etiquettes={etiquettes.length} data-superposition={superposition?.length ?? 0}
        onDragOver={onDepotMonde && outil !== "mesure" ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } : undefined}
        onDrop={onDepotMonde && outil !== "mesure" ? (e) => { e.preventDefault(); const r = boite.current.getBoundingClientRect(); onDepotMonde(versMonde(vue, [e.clientX - r.left, e.clientY - r.top]), e.dataTransfer); } : undefined}
        style={{ position: "relative", width: "100%", height: hauteur, borderRadius: 12, overflow: "hidden", border: `1px solid ${T.border}`, background: fond.fond, filter: fond.filtre, touchAction: "none", cursor: outil === "mesure" || onClicMonde ? "crosshair" : "grab" }}>
        <Stage width={taille.w} height={taille.h} onWheel={surMolette} onMouseDown={surAppui} onMouseMove={surMouvement} onMouseUp={surRelache}
          onMouseLeave={() => { geste.current = null; }} onTouchStart={surToucher} onTouchMove={surGlisserDoigt} onTouchEnd={surLeverDoigt}>
          <Layer listening={false}>
            {lignes.xs.map((x) => { const sx = versEcran(vue, [x, 0])[0]; return <Line key={`gx${x}`} points={[sx, 0, sx, taille.h]} stroke={x === 0 ? fond.axe : fond.grille} strokeWidth={1}/>; })}
            {lignes.ys.map((y) => { const sy = versEcran(vue, [0, y])[1]; return <Line key={`gy${y}`} points={[0, sy, taille.w, sy]} stroke={y === 0 ? fond.axe : fond.grille} strokeWidth={1}/>; })}
          </Layer>
          <Layer listening={false}>
            <Group {...t} opacity={superposition ? 0.35 : 1}><CoucheObjets objets={affiches} selection={selection} surlignes={surlignes} echelle={vue.echelle}/></Group>
            {superposition && <Group {...t}><CoucheLots items={superposition}/></Group>}
            <Group {...t}><CoucheMesure outil={outil === "mesure" ? mesureOutil : null} echelle={vue.echelle}/></Group>
          </Layer>
          {dessinSaisie && <Layer listening={false}>{dessinSaisie(vue)}</Layer>}
          <Layer listening={false}>
            {textes.map((o) => {
              const [sx, sy] = versEcran(vue, o.geometry.coordinates);
              if (sx < -200 || sy < -20 || sx > taille.w + 20 || sy > taille.h + 20) return null;
              return <Text key={`t${o.id}`} x={sx} y={sy - 12} fontSize={11} fill={DESSIN.etiquetteSecondaire} text={String(o.properties?.text ?? "")}/>;
            })}
            {etiquettes.map((l) => (
              <Group key={`l-${l.cle}`} x={l.x} y={l.y}>
                {l.lignes.map((ligne, i) => (
                  <Text key={i} y={i * 14 + 1} width={l.largeur} align="center" fontSize={i === 0 ? 12 : 10.5} fontStyle={i === 0 ? "bold" : "normal"} fill={i === 0 ? DESSIN.etiquette : DESSIN.etiquetteSecondaire} text={ligne}/>
                ))}
              </Group>
            ))}
            <EtiquettesLots etiquettes={etiquettesLots}/>
            <Rect x={16} y={taille.h - 30} width={barre.px} height={5} fill={DESSIN.echelle}/>
            <Text x={16} y={taille.h - 22} fontSize={11} fill={DESSIN.echelle} text={barre.libelle}/>
          </Layer>
        </Stage>
      </div>
      <LegendeCourte T={T} masques={masques}/>
      {!controlee && choisi && <FicheElement T={T} o={choisi} nom={nomElement({ objects: Object.fromEntries(objets.map((o) => [o.id, o])) }, choisi.id, { noms })}/>}
    </div>
  );
}
