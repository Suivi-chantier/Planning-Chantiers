// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — dessin de l'outil « Mesure » (dans le groupe en mètres du
// plan) : segment en cours jusqu'au curseur (tirets), mesure terminée (trait
// plein), carré sur le sommet accroché. Repris de PlanCanvas.tsx (Profero Plan).
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { Line, Rect } from "react-konva";
import { DESSIN } from "../couleursPlan.js";

const SEL = DESSIN.selection;
const plat = (pts) => pts.flatMap((p) => [p[0], p[1]]);

export default function CoucheMesure({ outil, echelle }) {
  if (!outil) return null;
  const { brouillon, mesure, curseur } = outil;
  const px = (n) => n / echelle;
  return (
    <>
      {brouillon.length > 0 && (
        <Line points={plat([...brouillon, ...(curseur ? [curseur.point] : [])])} stroke={SEL} strokeWidth={1.5} dash={[5, 3]} strokeScaleEnabled={false}/>
      )}
      {mesure && <Line points={plat([mesure.a, mesure.b])} stroke={DESSIN.mesure} strokeWidth={2} strokeScaleEnabled={false}/>}
      {curseur?.accroche === "vertex" && (
        <Rect x={curseur.point[0] - px(5)} y={curseur.point[1] - px(5)} width={px(10)} height={px(10)} stroke={SEL} strokeWidth={1.5} strokeScaleEnabled={false}/>
      )}
    </>
  );
}
