// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — affichage du plan d'un niveau (Konva), repris de la zone
// de dessin de Profero Plan (features/editor/PlanCanvas.tsx) : vue en mètres,
// zoom à la molette et au pincement, déplacement à la souris ou au doigt,
// « Ajuster à l'écran », grille et barre d'échelle, calques affichables,
// sélection d'un élément (fiche en dessous du plan), outil « Mesure »
// (deux clics, accrochage aux sommets : useMesure.js, tâche 7).
//
// Affichage seulement : aucune donnée n'est modifiée ; les surfaces affichées
// sont celles du moteur (area_m2), jamais recalculées.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Group, Layer, Line, Rect, Stage, Text } from "react-konva";
import { ZoomIn, ZoomOut, Maximize, Grid3x3, MousePointer2, Ruler } from "lucide-react";
import { Icon } from "../../../ui";
import {
  CALQUES, CATEGORIES_CALQUES, STYLE_CLASSIFICATION, visibiliteParDefaut, calqueDe, versEcran, versMonde,
  transformationGroupe, zoomerEn, deplacer, cadrer, pincer, emprise, pasRond, lignesGrille, barreEchelle,
  placerEtiquettes, objetSous, nomPiece, texteSurface,
} from "./affichagePlan.js";
import { CoucheObjets, ordreDessin } from "./CouchesPlan.jsx";
import { CoucheLots, EtiquettesLots } from "../decoupes/CoucheSuperposition.jsx";
import { etiquettesSuperposition } from "../decoupes/decoupes.js";
import CoucheMesure from "./CoucheMesure.jsx";
import { useMesure } from "./useMesure.js";
import { texteMesure } from "../../niveaux/niveaux.js";
import { DESSIN, VAR } from "../couleursPlan.js";
import { NATURES_MUR, TYPES_PLAN } from "../vocabulaire.js";

const SEUIL_GLISSER_PX = 3;
const TOLERANCE_PX = 6;
const LIBELLE_CLASSEMENT = { IDENTIFIED: "identifié", PROPOSED: "proposé, à confirmer", UNKNOWN: "inconnu" };
const LIBELLE_TYPE = TYPES_PLAN; // table des libellés d'affichage (../vocabulaire.mjs)

function Bouton({ T, titre, onClick, actif, children }) {
  return (
    <button type="button" title={titre} aria-label={titre} onClick={onClick} aria-pressed={actif}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 34, height: 32, padding: "0 8px",
        borderRadius: 8, border: `1px solid ${actif ? VAR.accent.texte : T.border}`, background: actif ? VAR.accent.fond20 : "transparent", color: T.text, cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>
      {children}
    </button>
  );
}

// Fiche de l'élément sélectionné (affichage ; inconnu écrit « inconnu »).
function FicheElement({ o, T }) {
  if (!o) return null;
  const p = o.properties || {};
  const ligne = (k, v) => (<div style={{ display: "flex", gap: 8 }}><span style={{ color: T.textMuted, minWidth: 120 }}>{k}</span><span>{v}</span></div>);
  const inconnu = <span style={{ color: T.textMuted, fontStyle: "italic" }}>inconnu</span>;
  return (
    <div data-plan-v2-fiche={o.id} style={{ fontSize: 12.5, padding: "8px 10px", border: `1px solid ${T.border}`, borderRadius: 10, marginTop: 8 }}>
      <div style={{ fontWeight: 800, marginBottom: 4 }}>
        {o.element_type === "ROOM" ? nomPiece(o) : p.role === "ENVELOPE" ? "Enveloppe" : LIBELLE_TYPE[o.element_type] || "Élément non reconnu"} <span style={{ color: T.textMuted, fontWeight: 600 }}>· {o.id}</span>
      </div>
      {ligne("Classement", LIBELLE_CLASSEMENT[o.classification] || inconnu)}
      {ligne("Calque du fichier", o.layer || inconnu)}
      {o.kind === "POLYGON" && ligne("Surface (moteur)", texteSurface(o.area_m2) ?? inconnu)}
      {o.element_type === "WALL" && ligne("Épaisseur", p.thickness_m != null ? `${String(p.thickness_m).replace(".", ",")} m` : inconnu)}
      {o.element_type === "WALL" && ligne("Nature du mur", p.structural_status && p.structural_status !== "UNKNOWN" ? (NATURES_MUR[p.structural_status] ?? p.structural_status) : inconnu)}
      {p.plan_group && ligne("Plan", p.plan_group)}
      {p.text && ligne("Texte", p.text)}
      {p.geometry_error && ligne("Contour", <span style={{ color: VAR.etat.bloquant.texte, fontWeight: 700 }}>invalide — {p.geometry_error.message || p.geometry_error.code}</span>)}
    </div>
  );
}

/**
 * objets : [{ id, kind, layer, geometry, area_m2, label_point, element_type, classification, properties }].
 * cleCadrage : recadrage automatique quand elle change (nouvelle version, autre niveau).
 * onMesure({ a, b, distance_m }) : dernière mesure terminée (outil « Mesure »).
 * superposition : lots d'un scénario dessinés par-dessus le plan (écran Découpes), plan atténué ;
 * bandeau : texte affiché au-dessus du dessin.
 * focus : { id, n } — sélectionne l'objet et le centre (lien « Localiser »).
 * Saisie (relevé technique, facultatif) : `onClicMonde(p)` reçoit le point cliqué en mètres (au lieu de
 * la sélection) ; `onDepotMonde(p, dataTransfer)` reçoit un glisser-déposer ; `dessinSaisie(vue)`
 * dessine par-dessus le plan (coordonnées écran : versEcran(vue, p)).
 * Priorité des clics : l'outil « Mesure » actif les garde tous (dépôts ignorés) ; sinon la saisie du relevé
 * si `onClicMonde` est fourni ; sinon la sélection (« Localiser » ne passe pas par les clics).
 */
export default function PlanKonva({ T, objets, cleCadrage = "", hauteur = 520, onMesure = null, superposition = null, bandeau = null, focus = null,
  onClicMonde = null, onDepotMonde = null, dessinSaisie = null }) {
  const boite = useRef(null);
  const [taille, setTaille] = useState({ w: 640, h: hauteur });
  const [mesure, setMesure] = useState(false);
  const [vue, setVue] = useState({ echelle: 40, decalX: 40, decalY: hauteur - 40 });
  const [visibles, setVisibles] = useState(visibiliteParDefaut);
  const [grille, setGrille] = useState(true);
  const [selection, setSelection] = useState(null);
  const geste = useRef(null);
  const [outil, setOutil] = useState("selection"); // selection | mesure

  const parCalque = useMemo(() => {
    const m = {};
    for (const o of objets) { const c = calqueDe(o); m[c] = (m[c] || 0) + 1; }
    return m;
  }, [objets]);
  const affiches = useMemo(() => ordreDessin(objets.filter((o) => visibles.has(calqueDe(o)))), [objets, visibles]);
  const cible = useMemo(() => emprise(objets), [objets]);
  const mesureOutil = useMesure({ actif: outil === "mesure", objets: affiches, vue, onMesure });

  useEffect(() => {
    const el = boite.current;
    if (!el || typeof ResizeObserver === "undefined") { setMesure(true); return undefined; }
    const ro = new ResizeObserver(([e]) => { setTaille({ w: Math.max(200, e.contentRect.width), h: hauteur }); setMesure(true); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hauteur]);
  const ajuster = () => { if (cible) setVue(cadrer(cible, taille.w, taille.h)); };
  const cadre = useRef(null);
  useEffect(() => {
    if (!cible || !mesure || cadre.current === cleCadrage) return;
    cadre.current = cleCadrage;
    setVue(cadrer(cible, taille.w, taille.h));
    setSelection(null);
  }, [cleCadrage, cible, mesure, taille.w, taille.h]);

  useEffect(() => {
    const o = focus && objets.find((x) => x.id === focus.id);
    const b = o ? emprise([{ geometry: o.geometry, properties: {} }]) : null;
    if (!b) return;
    const v = cadrer({ minX: b.minX - 1.5, minY: b.minY - 1.5, maxX: b.maxX + 1.5, maxY: b.maxY + 1.5 }, taille.w, taille.h);
    const e = Math.min(v.echelle, 160), cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    setVue({ echelle: e, decalX: taille.w / 2 - cx * e, decalY: taille.h / 2 + cy * e });
    setSelection(focus.id);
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
  const etiquettes = useMemo(() => (superposition ? [] : placerEtiquettes(
    affiches.filter((o) => o.element_type === "ROOM" && o.kind === "POLYGON" && o.label_point)
      .map((o) => ({ id: o.id, surface: o.area_m2 ?? null, ancre: o.label_point, anneau: o.geometry.coordinates[0], nom: nomPiece(o) })),
    vue, taille, selection)), [affiches, vue, taille, selection, superposition]);
  const etiquettesLots = useMemo(() => (superposition ? etiquettesSuperposition(superposition, (p) => versEcran(vue, p)) : []), [superposition, vue]);
  const textes = affiches.filter((o) => o.kind === "TEXT" && o.geometry?.type === "Point");
  const choisi = selection ? objets.find((o) => o.id === selection) : null;
  const basculer = (cle) => setVisibles((v) => new Set(v.has(cle) ? [...v].filter((k) => k !== cle) : [...v, cle]));

  return (
    <div data-plan-v2-plan="">
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
        <Bouton T={T} titre="Sélection : clic sur un élément pour voir sa fiche" actif={outil === "selection"} onClick={() => setOutil("selection")}><Icon as={MousePointer2} size={15}/>&nbsp;Sélection</Bouton>
        <Bouton T={T} titre="Mesure : deux clics pour mesurer (accrochage aux sommets)" actif={outil === "mesure"} onClick={() => setOutil("mesure")}><Icon as={Ruler} size={15}/>&nbsp;Mesure</Bouton>
        <Bouton T={T} titre="Dézoomer" onClick={() => setVue((v) => zoomerEn(v, [taille.w / 2, taille.h / 2], 1 / 1.2))}><Icon as={ZoomOut} size={15}/></Bouton>
        <Bouton T={T} titre="Zoomer" onClick={() => setVue((v) => zoomerEn(v, [taille.w / 2, taille.h / 2], 1.2))}><Icon as={ZoomIn} size={15}/></Bouton>
        <Bouton T={T} titre="Ajuster à l'écran" onClick={ajuster}><Icon as={Maximize} size={15}/>&nbsp;Ajuster à l'écran</Bouton>
        <Bouton T={T} titre={grille ? `Masquer la grille (pas ${pas >= 1 ? `${pas} m` : `${Math.round(pas * 1000)} mm`})` : "Afficher la grille"} actif={grille} onClick={() => setGrille(!grille)}><Icon as={Grid3x3} size={15}/></Bouton>
        {mesureOutil.mesure && <span data-plan-v2-mesure={mesureOutil.mesure.distance_m} style={{ fontSize: 12.5 }}>Mesure : <b>{texteMesure(mesureOutil.mesure.distance_m)}</b></span>}
        <span style={{ fontSize: 11.5, color: T.textMuted, marginLeft: "auto" }}>{outil === "mesure"
          ? "Mesure : deux clics (accrochage aux sommets) · Échap : effacer"
          : onClicMonde ? "Molette ou pincement : zoom · glisser : déplacer · clic : poser l'élément choisi"
          : "Molette ou pincement : zoom · glisser : déplacer · clic : détail"}</span>
      </div>
      {bandeau}
      <div ref={boite} data-plan-v2-canvas="" data-objets={affiches.length} data-etiquettes={etiquettes.length} data-superposition={superposition?.length ?? 0}
        onDragOver={onDepotMonde && outil !== "mesure" ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } : undefined}
        onDrop={onDepotMonde && outil !== "mesure" ? (e) => { e.preventDefault(); const r = boite.current.getBoundingClientRect(); onDepotMonde(versMonde(vue, [e.clientX - r.left, e.clientY - r.top]), e.dataTransfer); } : undefined}
        style={{ position: "relative", width: "100%", height: hauteur, borderRadius: 12, overflow: "hidden", border: `1px solid ${T.border}`, background: DESSIN.fond, touchAction: "none", cursor: outil === "mesure" || onClicMonde ? "crosshair" : "grab" }}>
        <Stage width={taille.w} height={taille.h} onWheel={surMolette} onMouseDown={surAppui} onMouseMove={surMouvement} onMouseUp={surRelache}
          onMouseLeave={() => { geste.current = null; }} onTouchStart={surToucher} onTouchMove={surGlisserDoigt} onTouchEnd={surLeverDoigt}>
          <Layer listening={false}>
            {lignes.xs.map((x) => { const sx = versEcran(vue, [x, 0])[0]; return <Line key={`gx${x}`} points={[sx, 0, sx, taille.h]} stroke={x === 0 ? DESSIN.axe : DESSIN.grille} strokeWidth={1}/>; })}
            {lignes.ys.map((y) => { const sy = versEcran(vue, [0, y])[1]; return <Line key={`gy${y}`} points={[0, sy, taille.w, sy]} stroke={y === 0 ? DESSIN.axe : DESSIN.grille} strokeWidth={1}/>; })}
          </Layer>
          <Layer listening={false}>
            <Group {...t} opacity={superposition ? 0.35 : 1}><CoucheObjets objets={affiches} selection={selection} echelle={vue.echelle}/></Group>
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
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 8, fontSize: 12 }}>
        {CATEGORIES_CALQUES.map((cat) => (
          <div key={cat}>
            <div style={{ fontWeight: 700, color: T.textMuted, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 }}>{cat}</div>
            {CALQUES.filter((c) => c.categorie === cat).map((c) => (
              <label key={c.cle} style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer", color: parCalque[c.cle] ? T.text : T.textMuted }}>
                <input type="checkbox" checked={visibles.has(c.cle)} onChange={() => basculer(c.cle)} data-plan-v2-calque={c.cle}/>
                {c.libelle} <span style={{ color: T.textMuted }}>({parCalque[c.cle] || 0})</span>
              </label>
            ))}
          </div>
        ))}
        <div>
          <div style={{ fontWeight: 700, color: T.textMuted, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 }}>Légende</div>
          {Object.entries(STYLE_CLASSIFICATION).map(([k, v]) => (
            <div key={k} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <svg width="34" height="8" aria-hidden="true"><line x1="0" y1="4" x2="34" y2="4" stroke={T.text} strokeWidth="2" strokeDasharray={v.tirets ? v.tirets.join(" ") : undefined}/></svg>
              {v.libelle}
            </div>
          ))}
        </div>
      </div>
      <FicheElement o={choisi} T={T}/>
    </div>
  );
}
