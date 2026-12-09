#!/usr/bin/env node
// Cas de la bibliothèque technique du relevé de Profero Plan (projet « Division de bâtiments », tâche 11).
//
// La bibliothèque d'équipements de Profero Plan est écrite en TypeScript côté interface
// (apps/web/src/features/survey/library.ts : 27 préréglages, accrochage aux parois, aperçu, changement de
// repère entre niveaux). Ce script charge CE fichier d'origine (Node 22, --experimental-strip-types : les
// types sont simplement effacés, le code n'est pas modifié), l'appelle sur une série d'entrées fixes et
// enregistre ses réponses. scripts/verif-division-releve.mjs vérifie que le module JavaScript les reproduit.
//
// Exemple issu des tests, données fictives : murs et points inventés.
//
// Usage :
//   node --experimental-strip-types tests/division/releve/generer_cas_bibliotheque.mjs /chemin/vers/Planning-chantier
// Sortie : tests/division/releve/cas-bibliotheque.json (identique d'une exécution à l'autre : aucun hasard,
// aucune horloge ; les points sont tirés d'une suite pseudo-aléatoire à graine fixe).
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const depot = process.argv[2];
if (!depot) {
  console.error("Usage : node --experimental-strip-types generer_cas_bibliotheque.mjs /chemin/vers/Planning-chantier");
  process.exit(1);
}
const fichier = path.resolve(depot, "apps/web/src/features/survey/library.ts");
const lib = await import(pathToFileURL(fichier).href);
const commit = execFileSync("git", ["-C", depot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

let graine = 20261209;
const alea = () => {
  graine = (graine * 1103515245 + 12345) % 2147483648;
  return graine / 2147483648;
};
const r3 = (x) => Math.round(x * 1000) / 1000;

const MURS = [
  { id: "W", fp: [[0, 5], [10, 5], [10, 5.2], [0, 5.2]] },              // mur du test d'origine
  { id: "V", fp: [[12, 0], [12.3, 0], [12.3, 8], [12, 8]] },            // vertical, 30 cm
  { id: "O", fp: [[2, 8], [8.928203, 12], [8.828203, 12.173205], [1.9, 8.173205]] }, // oblique (30°), 20 cm
  { id: "C", fp: [[4, 0], [4.1, 0], [4.1, 0.8], [4, 0.8]] },            // mur court
  { id: "D", fp: [[0, 0], [0, 0]] },                                     // emprise incomplète : ignoré
  { id: "Z", fp: [[6, 1], [6, 1], [6, 1], [6, 1]] },                     // longueur nulle : ignoré
];
const ITEMS = ["door", "entrance", "window", "blocked"];

const accrochages = [];
accrochages.push({ point: [3, 4.8], murs: ["W"], item: "door", attendu: lib.wallSnap([3, 4.8], [MURS[0]], lib.LIBRARY_BY_ID.door) });
accrochages.push({ point: [9.8, 5.4], murs: ["W"], item: "window", attendu: lib.wallSnap([9.8, 5.4], [MURS[0]], lib.LIBRARY_BY_ID.window) });
accrochages.push({ point: [3, 3], murs: ["W"], item: "door", attendu: lib.wallSnap([3, 3], [MURS[0]], lib.LIBRARY_BY_ID.door) });
for (let k = 0; k < 320; k += 1) {
  const p = [r3(-1 + alea() * 15), r3(-1 + alea() * 14)];
  const item = ITEMS[k % ITEMS.length];
  const murs = MURS.filter(() => alea() < 0.7).map((m) => m.id);
  const max = k % 5 === 0 ? 1.5 : undefined;
  const choisis = MURS.filter((m) => murs.includes(m.id));
  const attendu = max === undefined ? lib.wallSnap(p, choisis, lib.LIBRARY_BY_ID[item]) : lib.wallSnap(p, choisis, lib.LIBRARY_BY_ID[item], max);
  accrochages.push({ point: p, murs, item, ...(max === undefined ? {} : { distance_max: max }), attendu });
}

const GEOMS = [
  { type: "Point", coordinates: [1, 1] },
  { type: "Point", coordinates: [-3.25, 7.5] },
  { type: "LineString", coordinates: [[0, 0], [2, 0], [2, 2]] },
  { type: "LineString", coordinates: [[1, 1], [1, 1]] },
  { type: "LineString", coordinates: [[0.3, 0.7], [4.1, -2.9], [5, 5]] },
  { type: "Polygon", coordinates: [[[0, 0], [3, 0], [3, 2], [0, 2], [0, 0]], [[1, 1], [2, 1], [2, 1.5], [1, 1]]] },
  { type: "MultiPoint", coordinates: [[0, 0]] },
];
const apercus = [];
for (const g of GEOMS) {
  apercus.push({ geometrie: g, attendu: lib.ghostRings(g) });
  apercus.push({ geometrie: g, taille: 0.18, attendu: lib.ghostRings(g, 0.18) });
}

const REPERES = [
  { dx_m: 0, dy_m: 0, rotation_deg: 0 },
  { dx_m: -100, dy_m: 0, rotation_deg: 0 },
  { dx_m: 0, dy_m: 0, rotation_deg: 90 },
  { dx_m: 3.5, dy_m: -2.25, rotation_deg: 17 },
  { dx_m: -12, dy_m: 40, rotation_deg: -135 },
  { dx_m: 0.1, dy_m: 0.2, rotation_deg: 360 },
];
const reperes = [];
for (const de of REPERES) {
  for (const vers of REPERES) {
    const p = [r3(-20 + alea() * 140), r3(-20 + alea() * 40)];
    reperes.push({ point: p, de, vers, attendu: lib.reframe(p, de, vers) });
  }
}
const geometriesReperes = GEOMS.slice(0, 6).map((g, i) => {
  const de = REPERES[(i + 1) % REPERES.length];
  const vers = REPERES[(i + 3) % REPERES.length];
  return { geometrie: g, de, vers, attendu: lib.reframeGeometry(g, de, vers) };
});

const doc = {
  format: "division-releve-bibliotheque/1",
  nature: "exemple issu des tests, données fictives (murs et points inventés)",
  profero_plan: { commit, fichier: "apps/web/src/features/survey/library.ts" },
  bibliotheque: lib.LIBRARY,
  dnd_type: lib.DND_TYPE,
  murs: MURS,
  accrochages,
  apercus,
  reperes,
  geometries_reperes: geometriesReperes,
};
const sortie = fileURLToPath(new URL("./cas-bibliotheque.json", import.meta.url));
writeFileSync(sortie, `${JSON.stringify(doc, null, 1)}\n`);
console.log(`cas-bibliotheque.json : ${accrochages.length} accrochages, ${apercus.length} aperçus, ${reperes.length + geometriesReperes.length} changements de repère`);
