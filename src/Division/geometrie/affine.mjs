// Transformations affines (module pur), formules de Shapely (shapely.affinity) :
// x' = a·x + b·y + xoff, y' = d·x + e·y + yoff, évaluées dans le même ordre.

import { enveloppe, centroide } from "./mesures.mjs";
import { sinCos } from "./trigo.mjs";

function appliquer(g, f) {
  const c = (x) => (typeof x[0] === "number" ? f(x) : x.map(c));
  if (g.type === "GeometryCollection") return { type: g.type, geometries: g.geometries.map((h) => appliquer(h, f)) };
  return { type: g.type, coordinates: c(g.coordinates) };
}

/** Transformation affine [a, b, d, e, xoff, yoff] (Shapely `affine_transform`). */
export function transformationAffine(g, [a, b, d, e, xoff, yoff]) {
  return appliquer(g, ([x, y]) => [a * x + b * y + xoff, d * x + e * y + yoff]);
}

function origine(g, o) {
  if (o === "center") {
    const [x0, y0, x1, y1] = enveloppe(g);
    return [(x1 + x0) / 2, (y1 + y0) / 2];
  }
  if (o === "centroid") return centroide(g);
  return o;
}

/** Translation (Shapely `translate`). */
export const translater = (g, dx = 0, dy = 0) => transformationAffine(g, [1, 0, 0, 1, dx, dy]);

/** Rotation en degrés (ou radians), sens trigonométrique, autour de `origine` (Shapely `rotate`). */
export function tourner(g, angle, o = "center", radians = false) {
  const t = radians ? angle : (angle * Math.PI) / 180;
  let [sinp, cosp] = sinCos(t);
  if (Math.abs(cosp) < 2.5e-16) cosp = 0;
  if (Math.abs(sinp) < 2.5e-16) sinp = 0;
  const [x0, y0] = origine(g, o);
  return transformationAffine(g, [cosp, -sinp, sinp, cosp, x0 - x0 * cosp + y0 * sinp, y0 - x0 * sinp - y0 * cosp]);
}

/** Mise à l'échelle (Shapely `scale`). */
export function etirer(g, fx = 1, fy = 1, o = "center") {
  const [x0, y0] = origine(g, o);
  return transformationAffine(g, [fx, 0, 0, fy, x0 - x0 * fx, y0 - y0 * fy]);
}
