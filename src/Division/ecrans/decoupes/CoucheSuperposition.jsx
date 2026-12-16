// Écran « Découpes » (mode A) — superposition d'un scénario sur le plan
// Konva (overlay de PlanCanvas.tsx) : lots colorés ET motifs de trait
// distincts, circulations communes, pièces non affectées, étiquettes.
// Coordonnées en mètres telles que le générateur les donne.
import React from "react";
import { Group, Line, Rect, Text } from "react-konva";
import { aplatir } from "../plan/affichagePlan.js";
import { OPACITE } from "./decoupes.js";
import { DESSIN } from "../couleursPlan.js";

/** Formes (dans le groupe transformé mètres → écran). */
export function CoucheLots({ items }) {
  return (
    <Group>
      {items.flatMap((it) => it.polygones.map((anneau, j) => (
        <Line key={`${it.cle}-${j}`} points={aplatir(anneau)} closed fill={it.remplissage} opacity={OPACITE[it.genre]} stroke={it.trait}
          strokeWidth={it.genre === "unit" ? 2.5 : 1.5} dash={it.tirets || undefined} strokeScaleEnabled={false} perfectDrawEnabled={false}/>
      )))}
    </Group>
  );
}

/** Étiquettes (en pixels, calculées par etiquettesSuperposition). */
export function EtiquettesLots({ etiquettes }) {
  return etiquettes.map((l) => (
    <Group key={`ol-${l.cle}`} x={l.x} y={l.y}>
      <Rect width={l.w} height={16} fill={DESSIN.etiquetteFond} opacity={l.lot ? 0.9 : 0.75} cornerRadius={3}/>
      <Text width={l.w} y={2} align="center" fontSize={12} fontStyle={l.lot ? "bold" : "normal"} fill={l.lot ? DESSIN.etiquetteLot : DESSIN.etiquetteHorsLot} text={l.texte}/>
    </Group>
  ));
}
