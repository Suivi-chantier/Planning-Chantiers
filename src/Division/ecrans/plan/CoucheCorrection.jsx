// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — aperçu d'une correction de pièces qui se recouvrent, dessiné
// par-dessus le plan (projet plan-decoupe-premiers-retours, tâche 4) : contour
// obtenu de chaque pièce (vert = nouvelle, bleu = agrandie, orange = réduite,
// tirets = inchangée), avec son nom et la surface du MOTEUR (area_m2 de
// l'aperçu, jamais recalculée). Coordonnées écran (PlanKonva, `dessinSaisie`).
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { Group, Line, Text } from "react-konva";
import { versEcran } from "./affichagePlan.js";
import { texteSurfaceM2 } from "./correctionsRecouvrement.js";
import { DESSIN } from "../couleursPlan.js";

/** pieces : aperçu (correctionsRecouvrement.mjs) ; vue : vue courante du plan. */
export default function CoucheCorrection({ vue, pieces }) {
  return (
    <Group>
      {(pieces || []).filter((p) => p.geometry).map((p) => {
        const pts = p.geometry.coordinates[0].flatMap((c) => versEcran(vue, c));
        const [x, y] = versEcran(vue, p.label_point || p.geometry.coordinates[0][0]);
        const c = DESSIN.correction[p.role] || DESSIN.correction.inchangee;
        return (
          <Group key={p.id}>
            <Line points={pts} closed stroke={c.trait} strokeWidth={3} dash={p.role === "inchangee" ? [6, 4] : undefined} fill={c.fond}/>
            <Text x={x - 80} y={y + 16} width={160} align="center" fontSize={11} fontStyle="bold" fill={c.trait} text={`${p.nom}\n${texteSurfaceM2(p.apres_m2)}`}/>
          </Group>
        );
      })}
    </Group>
  );
}
