// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : dessin Konva des contraintes et de la
// nature des murs, repris de PlanCanvas.tsx de Profero Plan. Chaque catégorie
// combine une FORME, un MOTIF de trait et un CODE (symbole du référentiel) :
// l'information ne repose jamais sur la seule couleur. Une contrainte non
// confirmée est plus pâle et porte « ? » ; verrouillée, un cadenas.
// Coordonnées en mètres (monde) ; les étiquettes sont dessinées à l'écran.
// ─────────────────────────────────────────────────────────────────────────────
import React, { memo } from "react";
import { Circle, Group, Line, Rect, Text } from "react-konva";
import { aplatir, versEcran } from "../plan/affichagePlan.js";
import { STYLE_CATEGORIE, STYLE_MUR, etiquetteContrainte, pointsForme } from "../../contraintes/outilsSaisie.js";
import { DESSIN } from "../couleursPlan.js";
import { etiquettePlan } from "../vocabulaire.js";

export const SEL = DESSIN.selection;

/** Murs dont la nature est saisie (contrainte WALL_STRUCTURE) : remplissage et motif selon porteur / non porteur / inconnu. */
export const CoucheMurs = memo(function CoucheMurs({ objets, statuts }) {
  return (
    <Group>
      {objets.filter((o) => o.element_type === "WALL" && statuts[o.id]).map((o) => {
        const st = STYLE_MUR[statuts[o.id]] || STYLE_MUR.UNKNOWN;
        const fp = o.properties?.footprint_m;
        const g = o.geometry;
        const commun = { stroke: DESSIN.contrainteTrait, strokeWidth: st.epaisseur, dash: st.tirets, strokeScaleEnabled: false, listening: false };
        if (fp) return <Line key={`m${o.id}`} points={aplatir(fp)} closed fill={st.remplissage} opacity={0.9} {...commun}/>;
        if (g?.type === "Polygon") return <Line key={`m${o.id}`} points={aplatir(g.coordinates[0])} closed fill={st.remplissage} opacity={0.9} {...commun}/>;
        if (g?.type === "LineString") return <Line key={`m${o.id}`} points={aplatir(g.coordinates)} stroke={st.remplissage} strokeWidth={statuts[o.id] === "BEARING" ? 7 : 4} dash={st.tirets} strokeScaleEnabled={false} listening={false}/>;
        return null;
      })}
    </Group>
  );
});

/** Contraintes dessinées (monde) ; `echelle` pour les symboles ponctuels de taille fixe à l'écran. */
export function CoucheContraintes({ contraintes, selection, echelle, attenue = false }) {
  const px = (n) => n / echelle;
  return (
    <Group opacity={attenue ? 0.35 : 1}>
      {contraintes.map((c) => {
        const cs = STYLE_CATEGORIE[c.category] || STYLE_CATEGORIE.GEOMETRY;
        const sel = c.id === selection;
        const g = c.geometry;
        const trait = sel ? SEL : cs.couleur;
        const tirets = cs.tirets.length ? cs.tirets : undefined;
        if (g.type === "Polygon") {
          return <Line key={c.id} points={aplatir(g.coordinates[0])} closed stroke={trait} strokeWidth={sel ? 3 : 2} dash={tirets}
            fill={cs.couleur} opacity={c.confirmation === "CONFIRMED" ? 0.25 : 0.12} strokeScaleEnabled={false} listening={false}/>;
        }
        if (g.type === "LineString") {
          return <Line key={c.id} points={aplatir(g.coordinates)} stroke={trait} strokeWidth={sel ? 5 : 4} dash={tirets} strokeScaleEnabled={false} listening={false}/>;
        }
        const p = g.coordinates;
        return <Line key={c.id} points={pointsForme(cs.forme, p[0], p[1], px(sel ? 11 : 9))} closed fill={DESSIN.contrainteFond} stroke={trait}
          strokeWidth={sel ? 3 : 2} strokeScaleEnabled={false} listening={false}/>;
      })}
    </Group>
  );
}

/** Étiquettes des contraintes (écran) : symbole, « ? » si non confirmée, cadenas si verrouillée. */
export function EtiquettesContraintes({ contraintes, vue, attenue = false }) {
  return contraintes.map((c) => {
    const g = c.geometry;
    const ancre = g.type === "Point" ? g.coordinates : g.type === "LineString" ? g.coordinates[0] : g.coordinates[0][0];
    const [sx, sy] = versEcran(vue, ancre);
    const pt = g.type === "Point";
    return <Text key={`s${c.id}`} x={sx + (pt ? -14 : 4)} y={sy + (pt ? -5 : 4)} width={pt ? 28 : undefined} align={pt ? "center" : "left"}
      fontSize={pt ? 9 : 11} fontStyle="bold" fill={(STYLE_CATEGORIE[c.category] || STYLE_CATEGORIE.GEOMETRY).couleur}
      opacity={attenue ? 0.4 : 1} text={etiquettePlan(etiquetteContrainte(c), c.type)} listening={false}/>;
  });
}

/** Saisie en cours (tracé provisoire, fantôme de déplacement, sommet accroché) — monde. */
export function CoucheSaisie({ brouillon, curseur, outil, fantome, echelle }) {
  const px = (n) => n / echelle;
  return (
    <Group listening={false}>
      {brouillon.length > 0 && (
        <Line points={aplatir([...brouillon, ...(curseur ? [curseur.point] : [])])} stroke={SEL} strokeWidth={1.5} dash={[5, 3]}
          closed={outil === "polygon"} strokeScaleEnabled={false}/>
      )}
      {brouillon.map((p, i) => <Circle key={i} x={p[0]} y={p[1]} radius={px(3)} fill={SEL}/>)}
      {fantome && <Circle x={fantome[0]} y={fantome[1]} radius={px(9)} stroke={SEL} strokeWidth={2} dash={[4, 3]} strokeScaleEnabled={false}/>}
      {curseur?.accroche === "vertex" && outil !== "select" && (
        <Rect x={curseur.point[0] - px(5)} y={curseur.point[1] - px(5)} width={px(10)} height={px(10)} stroke={SEL} strokeWidth={1.5} strokeScaleEnabled={false}/>
      )}
    </Group>
  );
}
