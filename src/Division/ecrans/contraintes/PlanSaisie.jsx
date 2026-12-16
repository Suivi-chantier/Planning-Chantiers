// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : plan Konva avec saisie, repris de
// PlanCanvas.tsx de Profero Plan. Vue en mètres (zoom molette / pincement,
// déplacement), outils : Sélection (clic = fiche ; glisser une contrainte
// ponctuelle sélectionnée = la déplacer), Point, Ligne, Zone (accrochage aux
// sommets à 10 px ; double-clic ou Entrée pour terminer, Échap pour annuler,
// Retour arrière pour retirer le dernier point), Mesure : celle de la tâche 7
// (useMesure, CoucheMesure ; même accrochage et même distance).
// La géométrie saisie est transmise telle quelle (onGeometrie) : l'écran en
// fait l'opération de Profero Plan. Rien n'est modifié ici.
// Projet design, tâche 8 : l'outil vient du choix « Que voulez-vous placer ? »
// (QuePlacer.jsx) ; outil « mur » = désigner un mur (onDesigner) ; hauteur
// adaptée à la fenêtre et recadrage automatique (useVuePlan.js) ; fond sombre
// en thème sombre (fondPlan) ; légende des abréviations sous le plan.
// Tâche 10b (téléphone) : `viseur` = pose au viseur (ViseurPlan.jsx) ; un toucher
// ne pose rien, « Placer ici » pose au centre du plan comme un clic à cet endroit.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Group, Layer, Line, Rect, Stage, Text } from "react-konva";
import { ZoomIn, ZoomOut, Maximize } from "lucide-react";
import { Icon } from "../../../ui";
import {
  calqueDe, versEcran, versMonde, transformationGroupe, zoomerEn, deplacer, pincer, pasRond, lignesGrille, barreEchelle,
  placerEtiquettes, nomPiece,
} from "../plan/affichagePlan.js";
import { useHauteurPlan, useVuePlan } from "../plan/useVuePlan.js";
import { LegendeSymboles } from "./QuePlacer.jsx";
import { CoucheObjets, ordreDessin } from "../plan/CouchesPlan.jsx";
import { TOLERANCE_ACCROCHAGE_PX as TOL_ACCROCHE_PX, accrocher, elementSous, elementsDesignables, geometrieSaisie, sommetsAccrochables } from "../../contraintes/outilsSaisie.js";
import { texteMesure } from "../../niveaux/niveaux.js";
import { useMesure } from "../plan/useMesure.js";
import CoucheMesure from "../plan/CoucheMesure.jsx";
import { CoucheContraintes, CoucheMurs, CoucheSaisie, EtiquettesContraintes } from "./CoucheContraintes.jsx";
import { DESSIN, LIEN, fondPlan } from "../couleursPlan.js";
import { pointViseur } from "./viseur.js";
import ViseurPlan from "./ViseurPlan.jsx";

const TOL_DESIGNATION_PX = 6, SEUIL_GLISSER_PX = 3, ZOOM_FOCUS_MAX = 160;
const MASQUES = ["releve", "stations", "faces"];

function Bouton({ T, titre, onClick, children }) {
  return (
    <button type="button" title={titre} aria-label={titre} onClick={onClick}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 32, height: 30, padding: "0 8px", borderRadius: 8,
        border: `1px solid ${T.border}`, background: "transparent", color: T.text, cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>{children}</button>
  );
}

export default function PlanSaisie({ T, objets, contraintes, selection, onSelection, outil = "select", onGeometrie, onDeplacer, onDesigner = null, statuts = {},
  cleCadrage = "", focus = null, barreOutils = null, hauteur: hauteurImposee = null, viseur = null }) {
  const boite = useRef(null);
  const hauteur = useHauteurPlan(hauteurImposee);
  const [brouillon, setBrouillon] = useState([]);
  const [curseur, setCurseur] = useState(null);
  const [fantome, setFantome] = useState(null);
  const geste = useRef(null);

  const affiches = useMemo(() => ordreDessin(objets.filter((o) => !MASQUES.includes(calqueDe(o)))), [objets]);
  const dessinees = useMemo(() => contraintes.filter((c) => c.geometry), [contraintes]);
  const { taille, vue, setVue, ajuster, localiser } = useVuePlan({ boite, hauteur, objets, cleCadrage, zoomMax: ZOOM_FOCUS_MAX });
  const fond = fondPlan(T);
  const designables = useMemo(() => elementsDesignables(affiches.filter((o) => o.kind !== "TEXT"), dessinees), [affiches, dessinees]);
  const mesureOutil = useMesure({ actif: outil === "measure", objets: affiches, vue });
  const saisie = outil !== "select";
  const sommets = useMemo(() => (saisie && outil !== "measure" && outil !== "mur" ? sommetsAccrochables([...affiches.map((o) => o.geometry), ...dessinees.map((c) => c.geometry)]) : []),
    [affiches, dessinees, saisie, outil]);
  const sommetsObjets = useMemo(() => (onDeplacer ? sommetsAccrochables(affiches.map((o) => o.geometry)) : []), [affiches, onDeplacer]);

  // Localiser un élément (revue guidée) : centré, zoom plafonné.
  useEffect(() => {
    if (!focus) return;
    const el = objets.find((o) => o.id === focus.id) || contraintes.find((c) => c.id === focus.id && c.geometry);
    if (el) localiser(el.geometry);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setBrouillon([]); setCurseur(null); }, [outil]);

  const terminer = (pts) => {
    const g = geometrieSaisie(outil, pts);
    if (g && onGeometrie) onGeometrie(g);
    setBrouillon([]);
  };
  useEffect(() => {
    const clavier = (e) => {
      if (e.target?.closest?.("input,textarea,select")) return;
      if (e.key === "Escape") setBrouillon([]);
      if (e.key === "Enter" && brouillon.length) terminer(brouillon);
      if (e.key === "Backspace" && brouillon.length) setBrouillon((d) => d.slice(0, -1));
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  });

  const accroche = (ecran) => accrocher(versMonde(vue, ecran), sommets, TOL_ACCROCHE_PX / vue.echelle);
  const position = (e) => { const p = e.target.getStage()?.getPointerPosition(); return p ? [p.x, p.y] : [0, 0]; };
  const cliquer = (ecran, double) => {
    if (viseur) return; // pose au viseur : un toucher (ou un clic) sur le plan ne pose rien
    if (outil === "select") { onSelection?.(elementSous(designables, versMonde(vue, ecran), TOL_DESIGNATION_PX, vue.echelle)); return; }
    if (outil === "mur") { onDesigner?.(elementSous(designables, versMonde(vue, ecran), TOL_DESIGNATION_PX, vue.echelle)); return; }
    if (outil === "measure") { mesureOutil.cliquer(ecran); return; }
    const p = accroche(ecran).point;
    if (outil === "point") { terminer([p]); return; }
    if (double && brouillon.length) { terminer(brouillon); return; }
    setBrouillon([...brouillon, p]);
  };

  // Souris
  const surMolette = (e) => { e.evt.preventDefault(); const p = position(e); setVue((v) => zoomerEn(v, p, e.evt.deltaY < 0 ? 1.2 : 1 / 1.2)); };
  const surAppui = (e) => {
    geste.current = { x: e.evt.clientX, y: e.evt.clientY, bouge: false, deplace: null };
    const c = onDeplacer && outil === "select" && selection ? contraintes.find((x) => x.id === selection && !x.locked && x.geometry?.type === "Point") : null;
    if (c) {
      const w = versMonde(vue, position(e));
      if (Math.hypot(w[0] - c.geometry.coordinates[0], w[1] - c.geometry.coordinates[1]) <= (TOL_DESIGNATION_PX * 2) / vue.echelle) geste.current.deplace = c.id;
    }
  };
  const surMouvement = (e) => {
    if (outil === "measure") mesureOutil.survoler(position(e));
    else if (saisie) setCurseur(accroche(position(e)));
    const g = geste.current;
    if (!g || g.doigts) return;
    const dx = e.evt.clientX - g.x, dy = e.evt.clientY - g.y;
    if (!g.bouge && Math.hypot(dx, dy) < SEUIL_GLISSER_PX) return;
    g.bouge = true;
    if (g.deplace) { setFantome(accrocher(versMonde(vue, position(e)), sommetsObjets, TOL_ACCROCHE_PX / vue.echelle).point); return; }
    g.x = e.evt.clientX; g.y = e.evt.clientY;
    setVue((v) => deplacer(v, dx, dy));
  };
  const surRelache = (e) => {
    const g = geste.current;
    geste.current = null;
    if (g?.deplace && g.bouge && fantome) { const p = fantome; setFantome(null); onDeplacer(g.deplace, p); return; }
    setFantome(null);
    if (g && !g.bouge && !g.doigts) cliquer(position(e), e.evt.detail >= 2);
  };
  // Doigts : un doigt = déplacer la vue (toucher bref = clic) ; deux doigts = pincer.
  const tactiles = (e) => { const r = boite.current?.getBoundingClientRect() || { left: 0, top: 0 }; return [...e.evt.touches].map((t) => [t.clientX - r.left, t.clientY - r.top]); };
  const surToucher = (e) => {
    const pts = tactiles(e);
    if (pts.length >= 2) geste.current = { doigts: 2, depart: [pts[0], pts[1]], vue, bouge: true };
    else if (pts.length === 1) geste.current = { doigts: 1, dernier: pts[0], premier: pts[0], bouge: false };
  };
  const surGlisserDoigt = (e) => {
    const g = geste.current;
    if (!g) return;
    e.evt.preventDefault();
    const pts = tactiles(e);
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
    if (g?.doigts === 1 && !g.bouge && e.evt.touches.length === 0) cliquer(g.premier, false);
    if (e.evt.touches.length === 0) geste.current = null;
  };

  const pas = pasRond(vue.echelle);
  const lignes = lignesGrille(vue, taille.w, taille.h, pas);
  const barre = barreEchelle(vue.echelle);
  const t = transformationGroupe(vue);
  const etiquettes = placerEtiquettes(affiches.filter((o) => o.element_type === "ROOM" && o.kind === "POLYGON" && o.label_point)
    .map((o) => ({ id: o.id, surface: o.area_m2 ?? null, ancre: o.label_point, anneau: o.geometry.coordinates[0], nom: nomPiece(o) })), vue, taille, selection);
  return (
    <div data-plan-v2-saisie="">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        {barreOutils}
        <span style={{ marginLeft: "auto", display: "inline-flex", gap: 4, alignItems: "center" }}>
          {brouillon.length > 0 && outil !== "measure" && (
            <span style={{ fontSize: 12, color: T.textSub }}>{brouillon.length} point(s) ·{" "}
              <button type="button" onClick={() => terminer(brouillon)} style={LIEN}>Terminer</button>·
              <button type="button" onClick={() => setBrouillon([])} style={{ border: 0, background: "none", color: T.textSub, cursor: "pointer" }}>Annuler</button></span>
          )}
          {mesureOutil.mesure && <span data-plan-v2-mesure={mesureOutil.mesure.distance_m} style={{ fontSize: 12 }}>Mesure : <b>{texteMesure(mesureOutil.mesure.distance_m)}</b></span>}
          <Bouton T={T} titre="Dézoomer" onClick={() => setVue((v) => zoomerEn(v, [taille.w / 2, taille.h / 2], 1 / 1.2))}><Icon as={ZoomOut} size={14}/></Bouton>
          <Bouton T={T} titre="Zoomer" onClick={() => setVue((v) => zoomerEn(v, [taille.w / 2, taille.h / 2], 1.2))}><Icon as={ZoomIn} size={14}/></Bouton>
          <Bouton T={T} titre="Ajuster à l'écran" onClick={ajuster}><Icon as={Maximize} size={14}/></Bouton>
        </span>
      </div>
      <div style={{ position: "relative" }}>
      <div ref={boite} data-plan-v2-canvas-saisie="" data-outil={outil} data-contraintes={dessinees.length}
        style={{ position: "relative", width: "100%", height: hauteur, borderRadius: 12, overflow: "hidden", border: `1px solid ${T.border}`,
          background: fond.fond, filter: fond.filtre, touchAction: "none", cursor: saisie ? "crosshair" : "default" }}>
        <Stage width={taille.w} height={taille.h} onWheel={surMolette} onMouseDown={surAppui} onMouseMove={surMouvement} onMouseUp={surRelache}
          onMouseLeave={() => { geste.current = null; setCurseur(null); }} onTouchStart={surToucher} onTouchMove={surGlisserDoigt} onTouchEnd={surLeverDoigt}>
          <Layer listening={false}>
            {lignes.xs.map((x) => { const sx = versEcran(vue, [x, 0])[0]; return <Line key={`gx${x}`} points={[sx, 0, sx, taille.h]} stroke={fond.grille} strokeWidth={1}/>; })}
            {lignes.ys.map((y) => { const sy = versEcran(vue, [0, y])[1]; return <Line key={`gy${y}`} points={[0, sy, taille.w, sy]} stroke={fond.grille} strokeWidth={1}/>; })}
          </Layer>
          <Layer listening={false}>
            <Group {...t}>
              <CoucheObjets objets={affiches} selection={selection} echelle={vue.echelle}/>
              <CoucheMurs objets={affiches} statuts={statuts}/>
              <CoucheContraintes contraintes={dessinees} selection={selection} echelle={vue.echelle}/>
              <CoucheSaisie brouillon={brouillon} curseur={curseur} outil={outil} fantome={fantome} echelle={vue.echelle}/>
              <CoucheMesure outil={outil === "measure" ? mesureOutil : null} echelle={vue.echelle}/>
            </Group>
          </Layer>
          <Layer listening={false}>
            {etiquettes.map((l) => (
              <Group key={`l-${l.cle}`} x={l.x} y={l.y}>
                {l.lignes.map((ligne, i) => <Text key={i} y={i * 14 + 1} width={l.largeur} align="center" fontSize={i === 0 ? 12 : 10.5}
                  fontStyle={i === 0 ? "bold" : "normal"} fill={i === 0 ? DESSIN.etiquette : DESSIN.etiquetteSecondaire} text={ligne}/>)}
              </Group>
            ))}
            <EtiquettesContraintes contraintes={dessinees} vue={vue}/>
            <Rect x={16} y={taille.h - 30} width={barre.px} height={5} fill={DESSIN.echelle}/>
            <Text x={16} y={taille.h - 22} fontSize={11} fill={DESSIN.echelle} text={barre.libelle}/>
          </Layer>
        </Stage>
      </div>
      {viseur && <ViseurPlan T={T} taille={taille} {...viseur} onPlacer={() => terminer([pointViseur(vue, taille, sommets)])}/>}
      </div>
      <LegendeSymboles T={T} contraintes={dessinees}/>
    </div>
  );
}
