// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — dessin Konva des objets du plan (coordonnées en mètres,
// telles que le moteur les a produites ; seule la vue les transforme).
// Repris de l'ObjectsLayer de Profero Plan (features/editor/PlanCanvas.tsx).
// Style : identifié = trait plein, proposé = tirets, inconnu = pointillés.
// ─────────────────────────────────────────────────────────────────────────────
import React, { memo } from "react";
import { Circle, Group, Line, Shape } from "react-konva";
import { aplatir, calqueDe, styleObjet } from "./affichagePlan.js";
import { DESSIN } from "../couleursPlan.js";

const SEL = DESSIN.selection;

// Nuage de points (relevé, stations) : une seule forme pour des milliers de points.
function Nuage({ points, couleur, rayon }) {
  return (
    <Shape fill={couleur} opacity={0.6} perfectDrawEnabled={false} listening={false}
      sceneFunc={(ctx, forme) => {
        ctx.beginPath();
        for (const p of points) ctx.rect(p[0] - rayon, p[1] - rayon, 2 * rayon, 2 * rayon);
        ctx.fillShape(forme);
      }}/>
  );
}

/** Objets du plan (mémoïsé : un déplacement de la vue ne le recalcule pas). `surlignes` : dessinés comme la sélection. */
export const CoucheObjets = memo(function CoucheObjets({ objets, selection, surlignes = null, echelle }) {
  const px = (n) => n / echelle;
  const releve = [], stations = [];
  const dessins = [];
  for (const o of objets) {
    const g = o.geometry;
    if (!g) continue;
    const calque = calqueDe(o);
    if (calque === "releve" && (g.type === "Point" || g.type === "MultiPoint")) {
      if (g.type === "Point") releve.push(g.coordinates); else releve.push(...g.coordinates);
      continue;
    }
    if (g.type === "MultiPoint") { stations.push(...g.coordinates); continue; }
    if (o.kind === "TEXT") continue; // textes dessinés à l'écran (sinon inversés par l'axe Y)
    const sel = o.id === selection || (surlignes ? surlignes.includes(o.id) : false);
    const st = styleObjet(o, sel);
    const commun = { stroke: st.trait, strokeWidth: st.epaisseur, dash: st.tirets, opacity: st.opacite, strokeScaleEnabled: false, perfectDrawEnabled: false };
    const empreinte = o.properties?.footprint_m;
    if (empreinte && o.element_type === "WALL") {
      dessins.push(<Line key={o.id} points={aplatir(empreinte)} closed fill={st.remplissage || DESSIN.empreinteDefaut} {...commun}/>);
      continue;
    }
    if (g.type === "Polygon") {
      const pts = aplatir(g.coordinates[0]);
      dessins.push(
        <Group key={o.id}>
          {sel && <Line points={pts} closed stroke={SEL} strokeWidth={8} opacity={0.22} strokeScaleEnabled={false}/>}
          <Line points={pts} closed fill={sel ? DESSIN.selectionFond : st.remplissage} {...commun}/>
        </Group>);
    } else if (g.type === "LineString") {
      dessins.push(<Line key={o.id} points={aplatir(g.coordinates)} {...commun}/>);
    } else if (g.type === "Point") {
      const c = g.coordinates;
      dessins.push(<Circle key={o.id} x={c[0]} y={c[1]} radius={px(sel ? 5 : 3)} fill={st.trait} perfectDrawEnabled={false}/>);
    }
  }
  // Ordre : surfaces (enveloppe, contours, pièces) sous les murs et ouvertures.
  return (
    <Group>
      {dessins}
      {releve.length > 0 && <Nuage points={releve} couleur={DESSIN.nuageReleve} rayon={px(1.2)}/>}
      {stations.length > 0 && <Nuage points={stations} couleur={DESSIN.stations} rayon={px(3)}/>}
    </Group>
  );
});

/** Ordre de dessin : surfaces d'abord, puis traits, puis points. */
export function ordreDessin(objets) {
  const rang = (o) => (o.properties?.role === "ENVELOPE" ? 0 : o.kind === "POLYGON" && o.element_type !== "WALL" ? 1
    : o.element_type === "WALL" ? 3 : ["OPENING", "DOOR", "WINDOW"].includes(o.element_type) ? 4 : 2);
  return [...objets].sort((a, b) => rang(a) - rang(b));
}
