// ─────────────────────────────────────────────────────────────────────────────
// Écran mode B — plan Konva d'une variante, avec les outils de redécoupage
// (PlanStage + PlanCanvas de Profero Plan) : désigner un espace, une cloison,
// une porte ; dessiner une cloison ou une porte (deux clics) ou une
// circulation (sommets, double-clic ou Entrée pour fermer) ; accrochage aux
// sommets (10 px) ; mesure. Le plan source est dessiné atténué en dessous et
// n'est jamais modifié : chaque dessin devient une demande d'APERÇU.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Group, Layer, Line, Rect, Stage, Text } from "react-konva";
import { ZoomIn, ZoomOut, Maximize } from "lucide-react";
import { Icon } from "../../../ui";
import { aplatir, cadrer, deplacer, emprise, pasRond, lignesGrille, barreEchelle, transformationGroupe, versEcran, versMonde, zoomerEn } from "../plan/affichagePlan.js";
import { CoucheObjets, ordreDessin } from "../plan/CouchesPlan.jsx";
import { EtiquettesLots } from "../decoupes/CoucheSuperposition.jsx";
import { etiquettesSuperposition } from "../decoupes/decoupes.js";
import CoucheMesure from "../plan/CoucheMesure.jsx";
import { useMesure } from "../plan/useMesure.js";
import { TOLERANCE_ACCROCHAGE_PX, accrocher, sommetsAccrochables, texteMesure } from "../../niveaux/niveaux.js";
import { OPACITE_B, OUTILS, TOLERANCE_DESIGNATION_PX, construireGeometrie, natureSaisie } from "./modeB.js";
import { DESSIN, LIEN, VAR } from "../couleursPlan.js";

const SEL = DESSIN.selection;
const SEUIL_GLISSER_PX = 3;

/** Calque de la variante (lots, communs, non affectés, cloisons, portes, aperçu). */
function CoucheVariante({ items }) {
  return (
    <Group>
      {items.flatMap((it) => it.polygones.map((r, j) => (
        <Line key={`${it.cle}-${j}`} points={aplatir(r)} closed fill={it.genre === "preview" ? undefined : it.remplissage} opacity={OPACITE_B[it.genre]}
          stroke={it.genre === "preview" ? SEL : it.trait} strokeWidth={it.genre === "unit" || it.genre === "preview" ? 2.5 : 1.5}
          dash={it.genre === "preview" ? [6, 4] : it.tirets || undefined} strokeScaleEnabled={false} perfectDrawEnabled={false}/>
      )))}
    </Group>
  );
}

function BoutonOutil({ T, actif, titre, onClick, children, ...reste }) {
  return (
    <button type="button" title={titre} aria-label={titre} aria-pressed={actif} onClick={onClick} {...reste}
      style={{ display: "inline-flex", alignItems: "center", gap: 4, minWidth: 32, height: 30, padding: "0 8px", borderRadius: 8, border: `1px solid ${actif ? VAR.accent.texte : T.border}`,
        background: actif ? VAR.accent.fond20 : "transparent", color: T.text, cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: actif ? 800 : 600 }}>{children}</button>
  );
}

export default function PlanVariante({ T, objets, superposition, outils, outil, onOutil, onDessin, onPoint, sommets = [], bandeau = null, cleCadrage = "", hauteur = 540, inactif = false }) {
  const boite = useRef(null);
  const [taille, setTaille] = useState({ w: 640, h: hauteur });
  const [mesure, setMesure] = useState(false);
  const [vue, setVue] = useState({ echelle: 40, decalX: 40, decalY: hauteur - 40 });
  const [brouillon, setBrouillon] = useState([]);
  const [curseur, setCurseur] = useState(null);
  const geste = useRef(null);
  const nature = natureSaisie(outil);
  const affiches = useMemo(() => ordreDessin(objets), [objets]);
  const cible = useMemo(() => emprise(objets), [objets]);
  const mesureOutil = useMesure({ actif: outil === "mesure", objets: affiches, vue });
  const accrochables = useMemo(() => (nature === "ligne2" || nature === "polygone"
    ? [...sommetsAccrochables(affiches.map((o) => o.geometry)), ...sommets] : []), [nature, affiches, sommets]);

  useEffect(() => {
    const el = boite.current;
    if (!el || typeof ResizeObserver === "undefined") { setMesure(true); return undefined; }
    const ro = new ResizeObserver(([e]) => { setTaille({ w: Math.max(200, e.contentRect.width), h: hauteur }); setMesure(true); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hauteur]);
  const cadre = useRef(null);
  useEffect(() => {
    if (!cible || !mesure || cadre.current === cleCadrage) return;
    cadre.current = cleCadrage;
    setVue(cadrer(cible, taille.w, taille.h));
  }, [cleCadrage, cible, mesure, taille.w, taille.h]);
  useEffect(() => { setBrouillon([]); }, [outil]);

  const terminer = (pts) => {
    const g = construireGeometrie(outil, pts);
    setBrouillon([]);
    if (g) onDessin?.(g);
  };
  useEffect(() => {
    const touche = (e) => {
      if (e.target?.closest?.("input,textarea,select")) return;
      if (e.key === "Escape") setBrouillon([]);
      if (e.key === "Enter" && brouillon.length) terminer(brouillon);
      if (e.key === "Backspace" && brouillon.length) setBrouillon((b) => b.slice(0, -1));
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });

  const position = (e) => { const p = e.target.getStage()?.getPointerPosition(); return p ? [p.x, p.y] : [0, 0]; };
  const accroche = (ecran) => accrocher(versMonde(vue, ecran), accrochables, TOLERANCE_ACCROCHAGE_PX / vue.echelle, null);
  const cliquer = (ecran, double) => {
    if (inactif) return;
    if (outil === "mesure") { mesureOutil.cliquer(ecran); return; }
    if (nature === "designation") { onPoint?.(versMonde(vue, ecran), TOLERANCE_DESIGNATION_PX / vue.echelle); return; }
    const p = accroche(ecran).point;
    if (nature === "ligne2") { if (brouillon.length) terminer([brouillon[0], p]); else setBrouillon([p]); return; }
    if (nature === "polygone") { if (double && brouillon.length) terminer(brouillon); else setBrouillon([...brouillon, p]); }
  };
  const surMolette = (e) => { e.evt.preventDefault(); const p = position(e); setVue((v) => zoomerEn(v, p, e.evt.deltaY < 0 ? 1.2 : 1 / 1.2)); };
  const surAppui = (e) => { geste.current = { x: e.evt.clientX, y: e.evt.clientY, bouge: false }; };
  const surMouvement = (e) => {
    const p = position(e);
    mesureOutil.survoler(p);
    if (nature === "ligne2" || nature === "polygone") setCurseur(accroche(p));
    const g = geste.current;
    if (!g) return;
    const dx = e.evt.clientX - g.x, dy = e.evt.clientY - g.y;
    if (!g.bouge && Math.hypot(dx, dy) < SEUIL_GLISSER_PX) return;
    g.bouge = true; g.x = e.evt.clientX; g.y = e.evt.clientY;
    setVue((v) => deplacer(v, dx, dy));
  };
  const surRelache = (e) => {
    const g = geste.current;
    geste.current = null;
    if (g && !g.bouge) cliquer(position(e), e.evt.detail >= 2);
  };
  const surToucher = (e) => {
    const r = boite.current?.getBoundingClientRect() || { left: 0, top: 0 };
    const t = e.evt.touches[0];
    if (t) geste.current = { doigt: [t.clientX - r.left, t.clientY - r.top], x: t.clientX, y: t.clientY, bouge: false };
  };
  const surGlisserDoigt = (e) => {
    const g = geste.current, t = e.evt.touches[0];
    if (!g || !t) return;
    e.evt.preventDefault();
    const dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.bouge && Math.hypot(dx, dy) < SEUIL_GLISSER_PX * 2) return;
    g.bouge = true; g.x = t.clientX; g.y = t.clientY;
    setVue((v) => deplacer(v, dx, dy));
  };
  const surLeverDoigt = () => { const g = geste.current; geste.current = null; if (g && !g.bouge) cliquer(g.doigt, false); };

  const pas = pasRond(vue.echelle);
  const lignes = lignesGrille(vue, taille.w, taille.h, pas);
  const barre = barreEchelle(vue.echelle);
  const t = transformationGroupe(vue);
  const px = (n) => n / vue.echelle;
  const etiquettes = useMemo(() => (superposition ? etiquettesSuperposition(superposition, (p) => versEcran(vue, p)) : []), [superposition, vue]);
  const z = (f) => setVue((v) => zoomerEn(v, [taille.w / 2, taille.h / 2], f));

  return (
    <div data-plan-v2-plan-variante="">
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }} role="toolbar" aria-label="Outils de la variante">
        {outils.map((o) => (
          <BoutonOutil key={o} T={T} actif={outil === o} titre={OUTILS[o].aide} onClick={() => onOutil(o)} data-plan-v2-outil={o}
            disabled={inactif && o !== "selection" && o !== "mesure"}>{OUTILS[o].libelle}</BoutonOutil>
        ))}
        <BoutonOutil T={T} titre="Dézoomer" onClick={() => z(1 / 1.2)}><Icon as={ZoomOut} size={15}/></BoutonOutil>
        <BoutonOutil T={T} titre="Zoomer" onClick={() => z(1.2)}><Icon as={ZoomIn} size={15}/></BoutonOutil>
        <BoutonOutil T={T} titre="Ajuster à l'écran" onClick={() => cible && setVue(cadrer(cible, taille.w, taille.h))}><Icon as={Maximize} size={15}/></BoutonOutil>
        {brouillon.length > 0 && nature === "polygone" && (
          <span style={{ fontSize: 12 }}>{brouillon.length} point(s) · <button type="button" onClick={() => terminer(brouillon)} style={LIEN}>Terminer</button></span>
        )}
        {mesureOutil.mesure && <span style={{ fontSize: 12.5 }}>Mesure : <b>{texteMesure(mesureOutil.mesure.distance_m)}</b></span>}
      </div>
      {bandeau}
      <div ref={boite} data-plan-v2-canvas="" data-superposition={superposition?.length ?? 0} data-plan-v2-vue={`${vue.echelle} ${vue.decalX} ${vue.decalY}`}
        style={{ position: "relative", width: "100%", height: hauteur, borderRadius: 12, overflow: "hidden", border: `1px solid ${T.border}`, background: DESSIN.fond, touchAction: "none",
          cursor: nature === "selection" ? "grab" : "crosshair" }}>
        <Stage width={taille.w} height={taille.h} onWheel={surMolette} onMouseDown={surAppui} onMouseMove={surMouvement} onMouseUp={surRelache}
          onMouseLeave={() => { geste.current = null; setCurseur(null); }} onTouchStart={surToucher} onTouchMove={surGlisserDoigt} onTouchEnd={surLeverDoigt}>
          <Layer listening={false}>
            {lignes.xs.map((x) => { const sx = versEcran(vue, [x, 0])[0]; return <Line key={`gx${x}`} points={[sx, 0, sx, taille.h]} stroke={DESSIN.grille} strokeWidth={1}/>; })}
            {lignes.ys.map((y) => { const sy = versEcran(vue, [0, y])[1]; return <Line key={`gy${y}`} points={[0, sy, taille.w, sy]} stroke={DESSIN.grille} strokeWidth={1}/>; })}
          </Layer>
          <Layer listening={false}>
            <Group {...t} opacity={superposition ? 0.35 : 1}><CoucheObjets objets={affiches} selection={null} echelle={vue.echelle}/></Group>
            {superposition && <Group {...t}><CoucheVariante items={superposition}/></Group>}
            <Group {...t}>
              <CoucheMesure outil={outil === "mesure" ? mesureOutil : null} echelle={vue.echelle}/>
              {brouillon.length > 0 && (
                <Line points={aplatir([...brouillon, ...(curseur ? [curseur.point] : [])])} stroke={SEL} strokeWidth={nature === "ligne2" ? 2.5 : 1.5} dash={[5, 3]} strokeScaleEnabled={false}/>
              )}
              {curseur?.accroche === "vertex" && (
                <Rect x={curseur.point[0] - px(5)} y={curseur.point[1] - px(5)} width={px(10)} height={px(10)} stroke={SEL} strokeWidth={1.5} strokeScaleEnabled={false}/>
              )}
            </Group>
          </Layer>
          <Layer listening={false}>
            <EtiquettesLots etiquettes={etiquettes}/>
            <Rect x={16} y={taille.h - 30} width={barre.px} height={5} fill={DESSIN.echelle}/>
            <Text x={16} y={taille.h - 22} fontSize={11} fill={DESSIN.echelle} text={barre.libelle}/>
          </Layer>
        </Stage>
      </div>
      <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }} aria-live="polite" data-plan-v2-aide-outil={outil}>{OUTILS[outil]?.aide}</div>
    </div>
  );
}
