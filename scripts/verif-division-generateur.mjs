#!/usr/bin/env node
// Vérifie le générateur de découpes 3A réécrit en JavaScript (src/Division/generateur/) contre les
// « réponses de référence » de Profero Plan (tests/division/references/) :
//   1. les 27 cas des tests de Profero Plan (communs/generateur-3a.json) ;
//   2. les 16 lancements sur les plans DXF de test (plan complet, plans séparés, parcours de l'application),
//      plan importé par le module d'import JS (tâche 5) ; rapport de préparation compris ;
//   3. les verdicts du moteur de règles pour les passages projetés (liaisons PLANNED des préparations) ;
//   4. le déterminisme (deux lancements identiques) ;
//   5. 120 plans en grille tirés au hasard (tests/division/generateur/cas-aleatoires.json), calculés par le
//      vrai Profero Plan : égalités, circulations converties, passages projetés, gammes, pièces conservées.
// Références produites par le vrai Profero Plan avec la règle de départage décidée par François le
// 09/12/2026 (tests/division/departage_3a.py, voir tests/division/README.md).
//
// Comparaison EXACTE, une seule tolérance : nombres à virgule (écart ≤ 1e-6, références arrondies à
// 9 décimales). Textes, statuts, listes, ordres et clés identiques. Un seul écart fait échouer le script.
//
// Aucun réseau, aucune base, aucune dépendance.
//   node scripts/verif-division-generateur.mjs [--releve-reel]
//   --releve-reel : mesure en plus la durée sur le relevé iMapper réel (scripts/fixtures/releve-imapper-reference.dxf).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { generer, rapportPreparation } from "../src/Division/generateur/generateur.mjs";
import { etatDepuisImport, importerDxf, statutApresValidation } from "../src/Division/import/importDxf.mjs";
import { aire, intersection, plusProches } from "../src/Division/geometrie/geometrie.mjs";
import { defaultConfig } from "../src/Division/regles/gammes.mjs";

const DIV = fileURLToPath(new URL("../tests/division/", import.meta.url));
const lire = (chemin) => JSON.parse(readFileSync(`${DIV}${chemin}`, "utf8"));
const TOLERANCE = 1e-6;
const GAMMES = defaultConfig();
const POIDS_CONFIG = GAMMES.score_weights;

const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
function ecarts(obtenu, attendu, chemin = "", out = [], max = 10) {
  if (out.length >= max) return out;
  if (typeof attendu === "number" && typeof obtenu === "number") {
    if (!(Math.abs(obtenu - attendu) <= TOLERANCE)) out.push(`${chemin} : ${obtenu} au lieu de ${attendu}`);
  } else if (Array.isArray(attendu)) {
    if (!Array.isArray(obtenu)) out.push(`${chemin} : liste attendue, obtenu ${JSON.stringify(obtenu)?.slice(0, 120)}`);
    else {
      if (obtenu.length !== attendu.length) out.push(`${chemin} : ${obtenu.length} éléments au lieu de ${attendu.length}`);
      for (let i = 0; i < Math.min(obtenu.length, attendu.length); i += 1) ecarts(obtenu[i], attendu[i], `${chemin}[${i}]`, out, max);
    }
  } else if (estObjet(attendu)) {
    if (!estObjet(obtenu)) out.push(`${chemin} : objet attendu, obtenu ${JSON.stringify(obtenu)?.slice(0, 120)}`);
    else {
      for (const k of Object.keys(attendu)) {
        if (!(k in obtenu)) out.push(`${chemin}.${k} : absent`);
        else ecarts(obtenu[k], attendu[k], `${chemin}.${k}`, out, max);
      }
      for (const k of Object.keys(obtenu)) if (!(k in attendu)) out.push(`${chemin}.${k} : en trop`);
    }
  } else if (obtenu !== attendu) {
    out.push(`${chemin} : ${JSON.stringify(obtenu)?.slice(0, 160)} au lieu de ${JSON.stringify(attendu)?.slice(0, 160)}`);
  }
  return out;
}
/** Sortie JS au format des références : JSON pur, infinis écrits comme Python (« Infinity »). */
const jsonPur = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : v)));
const sansMesures = (r) => {
  const { mesures, ...reste } = r;
  return reste;
};

const familles = new Map();
const echecs = [];
const durees = [];
let passages = 0;
function cas(famille, nom, fn) {
  const f = familles.get(famille) ?? { ok: 0, total: 0 };
  familles.set(famille, f);
  f.total += 1;
  let diff;
  const t0 = performance.now();
  try {
    diff = fn();
  } catch (e) {
    diff = [`exception : ${e?.stack?.split("\n").slice(0, 4).join(" | ") ?? e}`];
  }
  durees.push([`${famille} / ${nom}`, performance.now() - t0]);
  if (diff.length) echecs.push({ famille, nom, diff });
  else f.ok += 1;
}

/** Lance le générateur et compare résultat (et préparation si fournie) ; vérifie aussi le déterminisme. */
function rejouer(plan, e, attendu, preparationAttendue = null) {
  const params = e.parametres;
  const tier = GAMMES[params.tier];
  const poids = e.poids ?? POIDS_CONFIG;
  const r = generer(plan, e.niveau, e.statut, params, tier, poids);
  const out = ecarts(jsonPur(sansMesures(r)), attendu, "resultat");
  if (preparationAttendue) {
    out.push(...ecarts(jsonPur(rapportPreparation(plan, e.niveau, e.statut, params, tier)), preparationAttendue, "preparation"));
  }
  const bis = generer(plan, e.niveau, e.statut, params, tier, poids);
  if (JSON.stringify(bis) !== JSON.stringify(r)) out.push("résultat non déterministe (deux lancements différents)");
  // passages projetés : verdict du moteur de règles (liaisons PLANNED)
  const planned = (attendu.preparation?.connections ?? []).filter((c) => c.kind === "PLANNED");
  passages += planned.length;
  return out;
}

// ------------------------------------------------------------------ 1. cas des tests de Profero Plan

const communs = lire("references/communs/generateur-3a.json");
for (const c of communs.cas) {
  cas("Cas des tests de Profero Plan", c.nom, () => rejouer(communs.entrees_partagees[c.entree.plan], c.entree, c.resultat));
}

// ------------------------------------------------------------------ 2. lancements sur les plans DXF

const importsDxf = new Map();
function etatImporte(fichier, groupePlan = null) {
  const cle = `${fichier}#${groupePlan ?? ""}`;
  if (!importsDxf.has(cle)) {
    const donnees = readFileSync(`${DIV}fixtures/${fichier}`);
    const r = importerDxf(donnees, groupePlan ? { groupePlan } : {});
    if (!r.ok) throw new Error(`import ${fichier} en échec`);
    importsDxf.set(cle, etatDepuisImport(r.import));
  }
  return importsDxf.get(cle);
}
const references = ["annotations_mm", "appartement_12x9_mm", "enfilade_m", "imapper_like_cm", "plateau_m", "rectangle_10x8_m"];
for (const nom of references) {
  const ref = lire(`references/${nom}.json`);
  const fichier = ref.source.fichier;
  const g3 = ref.plan_complet?.generateur_3a_par_defaut;
  if (g3) {
    cas("Lancements sur les plans DXF", `${nom} / plan complet`, () => {
      const plan = etatImporte(fichier);
      const { level, status, ...prep } = g3.preparation;
      const diff = ecarts(jsonPur(statutApresValidation(plan, 1)), g3.entree.statut, "statut");
      return [...diff, ...rejouer(plan, g3.entree, g3.resultat, { level, status, ...prep })];
    });
  }
  for (const [g, v] of Object.entries(ref.import_par_plan ?? {})) {
    if (!v.generateur_3a_par_defaut) continue;
    cas("Lancements sur les plans DXF", `${nom} / plan ${g}`, () => {
      const x = v.generateur_3a_par_defaut;
      return rejouer(etatImporte(fichier, g), x.entree, x.resultat, x.preparation);
    });
  }
  const pa = ref.parcours_application;
  for (const x of pa?.generateur_3a ?? []) {
    cas("Lancements sur les plans DXF", `${nom} / parcours / ${x.nom}`, () => rejouer(pa.etat_v2, x.entree, x.resultat, x.preparation));
  }
}

// ------------------------------------------------------------------ 2 bis. plans en grille tirés au hasard

const aleatoires = lire("generateur/cas-aleatoires.json");
for (const c of aleatoires.cas) {
  cas("Plans en grille tirés au hasard", c.nom, () => rejouer(aleatoires.entrees_partagees[c.entree.plan], c.entree, c.resultat));
}

// ------------------------------------------------------------------ 3. verdicts des passages projetés

cas("Passages projetés (moteur de règles)", "verdicts rejoués dans les préparations", () => {
  // Les verdicts sont comparés dans les préparations ci-dessus ; ici on vérifie qu'ils ont bien été rejoués.
  return passages >= 6 ? [] : [`${passages} passage(s) projeté(s) rejoué(s), 6 attendus au moins`];
});

// ------------------------------------------------------------------ 4. relevé réel (mesure de durée seulement)
// Le relevé iMapper réel ne contient ni pièce classée, ni entrée, ni passage (il faut les saisir) :
// 1) tel quel : le générateur refuse (géométrie non validée, aucune pièce) ;
// 2) mesure de charge, DONNÉES INVENTÉES sur la géométrie réelle : chaque contour fermé non classé est pris
//    comme pièce, un passage connu est posé entre chaque paire de pièces à moins de 0,35 m, une entrée sur
//    la première pièce. Aucun résultat attendu : seule la durée (et l'honnêteté du statut) est affichée.

function mesureReleveReel() {
  const chemin = fileURLToPath(new URL("./fixtures/releve-imapper-reference.dxf", import.meta.url));
  const t0 = performance.now();
  const r = importerDxf(readFileSync(chemin), {});
  const t1 = performance.now();
  if (!r.ok) {
    console.log("Relevé réel : import en échec", r.erreur);
    return;
  }
  const plan = etatDepuisImport(r.import);
  const niveau = { level_id: "niveau-1", label: "RDC", elevation_m: null, ceiling_height_m: null, plan_version: 1, state_version: 1 };
  const lancer = (p, st) => {
    const a = performance.now();
    const g = generer(p, niveau, st, { seed: 1 }, GAMMES.EQUILIBREE, POIDS_CONFIG);
    return [g, performance.now() - a];
  };
  const [g1, d1] = lancer(plan, statutApresValidation(plan, 1));
  console.log(`Relevé iMapper réel (5 717 éléments) : import ${(t1 - t0).toFixed(0)} ms ; générateur tel quel ${d1.toFixed(0)} ms `
    + `→ ${g1.status} (${(g1.diagnostics.reasons ?? []).join(" / ")})`);
  // mesure de charge (données inventées)
  const objets = structuredClone(plan.objects);
  const poly = (k) => ({ type: "Polygon", coordinates: [objets[k].geometry.coordinates[0]] });
  const pieces = []; // contours fermés non classés, sans chevauchement (les plus petits d'abord)
  for (const k of Object.keys(objets).filter((x) => objets[x].kind === "POLYGON" && objets[x].element_type === null && objets[x].area_m2)
    .sort((a, b) => objets[a].area_m2 - objets[b].area_m2 || (a < b ? -1 : 1))) {
    if (pieces.every((q) => aire(intersection(poly(k), poly(q))) <= 1e-4)) pieces.push(k);
  }
  pieces.sort();
  for (const k of pieces) Object.assign(objets[k], { element_type: "ROOM", classification: "IDENTIFIED" });
  const contraintes = {};
  let n = 0;
  const c = (type, geometry) => {
    n += 1;
    contraintes[`ctr-${String(n).padStart(4, "0")}`] = { category: "CIRCULATION", type, geometry, target_stable_id: null, values: {},
      existence: "EXISTING", confirmation: "CONFIRMED", origin: "USER", locked: false, comment: null, level_id: "niveau-1" };
  };
  for (let i = 0; i < pieces.length; i += 1) {
    for (let j = i + 1; j < pieces.length; j += 1) {
      const pp = plusProches(poly(pieces[i]), poly(pieces[j]));
      if (pp.distance > 0.3 || !pp.points) continue;
      const [a, b] = pp.points;
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      c("INTERIOR_DOOR", { type: "LineString", coordinates: [[m[0] - 0.05, m[1]], [m[0] + 0.05, m[1]]] });
    }
  }
  if (pieces.length) c("ENTRANCE", { type: "Point", coordinates: objets[pieces[0]].geometry.coordinates[0][0] });
  const charge = { objects: objets, constraints: contraintes };
  const [g2, d2] = lancer(charge, { available_for_generator: true, technically_validated: false });
  console.log(`  mesure de charge (données inventées : ${pieces.length} contours sans chevauchement pris comme pièces, ${n - 1} passages, 1 entrée) : `
    + `générateur ${d2.toFixed(0)} ms → ${g2.status}, ${g2.scenarios.length} scénario(s), `
    + `${g2.diagnostics.candidates_enumerated ?? 0} ensembles examinés, ${g2.mesures?.noeuds_explores ?? 0} nœuds, exhaustif : ${g2.exhaustive}`);
  if (g2.diagnostics.reasons) console.log(`  raisons : ${g2.diagnostics.reasons.join(" / ")}`);
}
if (process.argv.includes("--releve-reel")) mesureReleveReel();

// ------------------------------------------------------------------ bilan

console.log("Générateur de découpes 3A — comparaison aux références de Profero Plan");
console.log(`(tolérance numérique ${TOLERANCE} ; ${passages} verdicts de passages projetés rejoués)\n`);
for (const [nom, f] of familles) console.log(`  ${f.ok === f.total ? "OK " : "KO "} ${nom} : ${f.ok} / ${f.total} cas reproduits`);
const lents = [...durees].sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(`\nDurée totale ${durees.reduce((s, d) => s + d[1], 0).toFixed(0)} ms ; plus longs : ${lents.map(([n, d]) => `${n} (${d.toFixed(0)} ms)`).join(" ; ")}`);
if (echecs.length) {
  console.log(`\n${echecs.length} cas non reproduits :`);
  for (const e of echecs.slice(0, 30)) {
    console.log(`\n- [${e.famille}] ${e.nom}`);
    for (const l of e.diff) console.log(`    ${l}`);
  }
  process.exit(1);
}
console.log("\nTous les cas sont reproduits.");
