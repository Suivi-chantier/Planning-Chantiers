// Sinus et cosinus correctement arrondis (module pur).
//
// GEOS s'appuie sur la bibliothèque mathématique du système (glibc), presque toujours
// correctement arrondie ; Math.sin / Math.cos de JavaScript s'en écartent d'une unité sur le
// dernier bit dans environ 6 % des cas, ce qui change l'écriture WKT des arcs de tampon. On
// calcule donc en double-double (réduction par π/2 sur trois flottants, série de Taylor) puis
// on arrondit au plus proche : écart résiduel avec glibc d'environ 0,3 % des valeurs (glibc
// n'est pas toujours correctement arrondie), d'une unité sur le dernier bit au plus.

import { ddAdd, ddSub, ddMul, ddDiv } from "./robuste.mjs";

const PIO2 = [1.5707963267948966, 6.123233995736766e-17, -1.4973849048591698e-33];
const UN = [1, 0];

function reduire(x) {
  const k = Math.round(x / PIO2[0]);
  let r = [x, 0];
  for (const c of PIO2) r = ddSub(r, ddMul([k, 0], [c, 0]));
  return { k: ((k % 4) + 4) % 4, r };
}
function serie(r, depart) {
  // depart = 1 : sinus (r - r³/3! + ...) ; depart = 0 : cosinus (1 - r²/2! + ...)
  const r2 = ddMul(r, r);
  let terme = depart === 1 ? r : UN;
  let somme = terme;
  for (let n = depart + 1; n < 60; n += 2) {
    terme = ddDiv(ddMul(terme, r2), [-n * (n + 1), 0]);
    somme = ddAdd(somme, terme);
    if (Math.abs(terme[0]) < 1e-40) break;
  }
  return somme;
}
const arrondi = (d) => d[0] + d[1];

/** [sinus, cosinus] correctement arrondis. */
export function sinCos(x) {
  if (!Number.isFinite(x)) return [NaN, NaN];
  if (x === 0) return [x, 1];
  const { k, r } = reduire(x);
  const s = arrondi(serie(r, 1)), c = arrondi(serie(r, 0));
  return [[s, c, -s, -c][k], [c, -s, -c, s][k]];
}
export const sinus = (x) => sinCos(x)[0];
export const cosinus = (x) => sinCos(x)[1];
