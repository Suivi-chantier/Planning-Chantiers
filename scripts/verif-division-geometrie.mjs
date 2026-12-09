#!/usr/bin/env node
// Vérification du module géométrique de la division (src/Division/geometrie) contre Profero
// Plan / Shapely 2.2 (GEOS 3.14).
//
// 1. Réponses de référence (tests/division/references) : polygones de
//    communs/geometrie-import.json (validation R01, surfaces, messages d'erreur), contours et
//    surfaces de chaque plan (plan_complet.geometrie, éléments importés), identifiants
//    stables des états du redécoupage 3B (sha1 du WKT).
// 2. Corpus Shapely (tests/division/geometrie/cas-shapely.json, exemple issu des tests,
//    données fictives) : mesures, validation, superpositions, unions, tampons, découpes,
//    distances, prédicats, transformations affines, index spatial, polygonisation.
//
// Tolérances : surfaces 1e-6 m² ; tout le reste à l'identique (WKT caractère pour caractère,
// nombres au dernier bit), sauf deux écarts connus et bornés, comptés à part :
//   - arcs de tampons arrondis : un sinus / cosinus peut différer d'une unité sur le dernier
//     bit de celui de la glibc (coordonnées à moins de 1e-12 près, même nombre de sommets) ;
//   - tampons dont les courbes décalées se recoupent : même surface et même forme (différence
//     symétrique < 1e-9 m²), mais ordre des sommets différent de Shapely.
// Toute autre différence fait échouer le script (code de sortie 1).

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../src/Division/geometrie/geometrie.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const REF = join(RACINE, "tests/division/references");
const lire = (f) => JSON.parse(readFileSync(f, "utf8"));
const CAS = lire(join(RACINE, "tests/division/geometrie/cas-shapely.json"));

const bilan = new Map();
const echecs = [];
function compter(rubrique, ok, detail) {
  if (!bilan.has(rubrique)) bilan.set(rubrique, { ok: 0, ko: 0, notes: new Map() });
  const b = bilan.get(rubrique);
  if (ok === true) b.ok++;
  else if (typeof ok === "string") b.notes.set(ok, (b.notes.get(ok) || 0) + 1);
  else {
    b.ko++;
    if (echecs.filter((e) => e.startsWith(rubrique)).length < 5) echecs.push(`${rubrique} : ${detail}`);
  }
}
const proche = (a, b, tol) => Math.abs(a - b) <= tol;
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fermer = (r) => (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) ? [...r, r[0]] : r);

// ── 1a. communs/geometrie-import.json : construction validée des polygones (R01) ──────────
for (const c of lire(join(REF, "communs/geometrie-import.json")).polygones) {
  const r = G.construirePolygone(c.contour, c.trous);
  if (c.valide) compter("références : polygones R01 (geometrie-import)", r.ok && proche(r.surface_m2, c.surface_m2, 1e-6), `${c.nom} : ${JSON.stringify(r).slice(0, 120)}`);
  else {
    const e = c.erreur;
    compter("références : polygones R01 (geometrie-import)", !r.ok && r.code === e.code && r.message === e.message && r.champ === e.field,
      `${c.nom} : ${r.code} « ${r.message} » ≠ ${e.code} « ${e.message} »`);
  }
}

// ── 1b. contours et surfaces de chaque plan ──────────────────────────────────────────────
for (const f of readdirSync(REF).filter((x) => x.endsWith(".json")).sort()) {
  const ref = lire(join(REF, f));
  const elements = new Map((ref.import?.elements || []).map((e) => [e.id, e]));
  for (const e of elements.values()) {
    if (e.kind !== "POLYGON") continue;
    compter("références : surfaces des contours importés", proche(G.aire(e.geometry), e.area_m2, 1e-6), `${f} ${e.id} : ${G.aire(e.geometry)} ≠ ${e.area_m2}`);
  }
  for (const p of ref.plan_complet?.geometrie?.polygones || []) {
    const e = elements.get(p.id);
    if (!e) { compter("références : validation des contours (plan_complet)", false, `${f} ${p.id} : élément introuvable`); continue; }
    const [ext, ...trous] = e.geometry.coordinates;
    const r = G.construirePolygone(ext, trous);
    const ok = r.ok === p.valide && G.estValide(e.geometry) === p.shapely_is_valid &&
      G.expliquerValidite(e.geometry) === p.shapely_explication &&
      proche(G.aire(e.geometry), p.surface_m2, 1e-6) && proche(G.aire(e.geometry), p.surface_import_m2, 1e-6);
    compter("références : validation des contours (plan_complet)", ok, `${f} ${p.id}`);
  }
}

// ── 1c. identifiants stables du redécoupage 3B (sha1 du WKT à 3 décimales) ──────────────
// Les références arrondissent les coordonnées à 9 décimales (generer_references.py). Quand
// une coordonnée tombe alors à moins de 1e-9 d'une égalité à 3 décimales (x,xxx5), l'arrondi
// de Profero Plan (fait sur la valeur non arrondie) n'est plus déductible de la référence :
// on essaie les deux côtés de l'égalité et on le signale à part (pas compté comme reproduit).
const procheEgalite = (x) => Math.abs((Math.abs(x * 1000) % 1) - 0.5) < 2e-6;
function verifierIdentifiant(prefixe, id, g) {
  if (!id.startsWith(`${prefixe}-`)) return;
  if (G.identifiantStable(prefixe, g) === id) return compter("références : identifiants stables 3B", true);
  const nb = JSON.stringify(g.coordinates).match(/-?[\d.]+(e[-+]?\d+)?/g).map(Number).filter(procheEgalite).length;
  for (let masque = 1; masque < 1 << Math.min(nb, 10); masque++) {
    for (const ecart of [1e-9, -1e-9]) {
      let n = 0;
      const decaler = (c) => (typeof c[0] === "number"
        ? c.map((x) => (procheEgalite(x) ? (masque & (1 << n++) ? x + ecart : x) : x))
        : c.map(decaler));
      if (G.identifiantStable(prefixe, { ...g, coordinates: decaler(g.coordinates) }) === id) {
        return compter("références : identifiants stables 3B", "reproduits seulement en levant l'ambiguïté d'arrondi à 9 décimales de la référence");
      }
    }
  }
  compter("références : identifiants stables 3B", false, `${id} ≠ ${G.identifiantStable(prefixe, g)}`);
}
const vus = new Set();
function parcourir(x) {
  if (Array.isArray(x)) return x.forEach(parcourir);
  if (!x || typeof x !== "object") return;
  if (x.spaces && x.partitions && x.doors) {
    const cle = JSON.stringify([x.spaces, x.circulations, x.partitions, x.doors]);
    if (!vus.has(cle)) {
      vus.add(cle);
      for (const [id, s] of Object.entries(x.spaces)) verifierIdentifiant("sp", id, s.polygon);
      for (const [id, s] of Object.entries(x.circulations || {})) verifierIdentifiant("ci", id, s.polygon);
      for (const [id, p] of Object.entries(x.partitions)) {
        if (p.kind === "SPLIT") verifierIdentifiant("pa", id, { type: "LineString", coordinates: p.axis });
        else verifierIdentifiant("pc", id, p.footprint);
      }
      for (const [id, d] of Object.entries(x.doors)) verifierIdentifiant("do", id, { type: "LineString", coordinates: d.line });
    }
  }
  Object.values(x).forEach(parcourir);
}
for (const f of [...readdirSync(REF).filter((x) => x.endsWith(".json")).map((x) => join(REF, x)),
  ...readdirSync(join(REF, "communs")).filter((x) => x.endsWith(".json")).map((x) => join(REF, "communs", x))].sort()) {
  parcourir(lire(f));
}

// ── 2. corpus Shapely ───────────────────────────────────────────────────────────────────
const P = CAS.polygones.map((p) => ({ type: "Polygon", coordinates: p.anneaux.map(fermer) }));
CAS.polygones.forEach((p, i) => {
  const g = P[i], nom = p.nom;
  compter("corpus : surfaces (1e-6 m²)", proche(G.aire(g), p.aire, 1e-6), `${nom} : ${G.aire(g)} ≠ ${p.aire}`);
  compter("corpus : surfaces au dernier bit", G.aire(g) === p.aire, `${nom} : ${G.aire(g)} ≠ ${p.aire}`);
  compter("corpus : périmètres", G.longueur(g) === p.longueur, `${nom}`);
  compter("corpus : centroïdes", egal(G.centroide(g), p.centroide), `${nom} : ${G.centroide(g)} ≠ ${p.centroide}`);
  compter("corpus : points représentatifs", egal(G.pointInterieur(g), p.point_interieur), `${nom}`);
  compter("corpus : orientation", G.estAntihoraire(g.coordinates[0]) === p.antihoraire, `${nom}`);
  compter("corpus : WKT", G.versWkt({ type: "Polygon", coordinates: p.anneaux }) === p.wkt, `${nom}`);
  compter("corpus : validité (is_valid, explain_validity)", G.estValide(g) === p.valide && G.expliquerValidite(g) === p.explication,
    `${nom} : ${G.expliquerValidite(g)} ≠ ${p.explication}`);
  const r = G.construirePolygone(p.anneaux[0], p.anneaux.slice(1)), pr = p.profero;
  compter("corpus : construction validée Profero (R01)", pr.valide ? r.ok && r.surface_m2 === pr.surface_m2
    : !r.ok && r.code === pr.code && r.message === pr.message && r.champ === pr.champ, `${nom} : ${r.message}`);
  if (p.valide) {
    compter("corpus : enveloppes convexes", G.versWkt(G.enveloppeConvexe(g)) === p.enveloppe_convexe, nom);
    compter("corpus : rectangles minimaux", G.versWkt(G.rectangleMinimal(g)) === p.rectangle_minimal, nom);
  }
});

const OPS = [["union", G.union], ["intersection", G.intersection], ["difference", G.difference], ["difference_symetrique", G.differenceSymetrique]];
for (const q of CAS.paires) {
  const a = P[q.a], b = P[q.b], noms = `${CAS.polygones[q.a].nom} / ${CAS.polygones[q.b].nom}`;
  for (const [k, f] of OPS) {
    let w;
    try { w = G.versWkt(f(a, b)); } catch (e) { w = `erreur ${e.message}`; }
    compter(`corpus : ${k}`, w === q[k], `${noms} : ${w.slice(0, 100)}`);
  }
  compter("corpus : difference", G.versWkt(G.difference(b, a)) === q.difference_inverse, `${noms} (inverse)`);
  compter("corpus : distances entre polygones", G.distance(a, b) === q.distance, noms);
  compter("corpus : distances de Hausdorff", G.distanceHausdorff(a, b) === q.hausdorff, noms);
  for (const [k, f] of [["contains", G.contient], ["covers", G.couvre], ["within", G.estDans], ["intersects", G.intersecte], ["touches", G.touche], ["overlaps", G.chevauche]]) {
    compter("corpus : prédicats entre polygones", f(a, b) === q[k], `${noms} ${k}`);
  }
}
for (const u of CAS.unions) {
  let w;
  try { w = G.versWkt(G.unionMultiple(u.indices.map((i) => P[i]))); } catch (e) { w = `erreur ${e.message}`; }
  compter("corpus : unions multiples (unary_union)", w === u.wkt, w.slice(0, 100));
}

const nombres = (w) => (w.match(/-?\d+(\.\d+)?(e[-+]?\d+)?/g) || []).map(Number);
for (const t of CAS.tampons) {
  const r = G.tampon(t.geom, t.distance, { jointure: t.jointure, extremite: t.extremite });
  const w = G.versWkt(r), desc = `${t.geom.type} d=${t.distance} jointure=${t.jointure}`;
  compter("corpus : tampons, surfaces (1e-6 m²)", proche(G.aire(r), t.aire, 1e-6), `${desc} : ${G.aire(r)} ≠ ${t.aire}`);
  if (w === t.wkt) { compter("corpus : tampons, WKT", true); continue; }
  const [na, nb] = [nombres(w), nombres(t.wkt)];
  const memeStructure = w.replace(/-?\d+(\.\d+)?(e[-+]?\d+)?/g, "#") === t.wkt.replace(/-?\d+(\.\d+)?(e[-+]?\d+)?/g, "#");
  if (memeStructure && t.jointure === 1 && na.every((x, k) => Math.abs(x - nb[k]) <= 1e-12 * Math.max(1, Math.abs(x)))) {
    compter("corpus : tampons, WKT", "arcs au dernier bit près (sinus / cosinus)");
    continue;
  }
  const attendu = G.lireWkt(t.wkt);
  if (G.polygonesDe(r).length === G.polygonesDe(attendu).length && G.aire(G.differenceSymetrique(r, attendu)) < 1e-9) {
    compter("corpus : tampons, WKT", "même forme (différence symétrique < 1e-9 m²), ordre des sommets différent");
    continue;
  }
  compter("corpus : tampons, WKT", false, `${desc} : WKT différent`);
}
for (const c of CAS.decoupes) {
  const l = { type: "LineString", coordinates: c.ligne };
  compter("corpus : découpes par une ligne (split)", G.versWkt(G.decouper(P[c.poly], l)) === c.wkt, CAS.polygones[c.poly].nom);
  compter("corpus : intersection polygone / ligne", G.versWkt(G.intersection(P[c.poly], l)) === c.corde, CAS.polygones[c.poly].nom);
}
for (const z of CAS.polygonisations) {
  const reseau = G.unionMultiple(z.lignes.map((c) => ({ type: "LineString", coordinates: c })));
  compter("corpus : polygonisation", egal(G.polygoniser(G.lignesDe(reseau)).map(G.versWkt), z.wkt), JSON.stringify(z.lignes));
}
for (const d of CAS.distances) {
  const g = P[d.poly], nom = CAS.polygones[d.poly].nom;
  if (d.point) {
    const p = { type: "Point", coordinates: d.point }, r = G.plusProches(p, g);
    compter("corpus : distances point / polygone", r.distance === d.distance && egal(r.points, d.plus_proches), `${nom} ${d.point}`);
    compter("corpus : contenance d'un point (contains, covers, tolérance 1e-6)", G.contient(g, p) === d.contient && G.couvre(g, p) === d.couvre &&
      G.contientAvecTolerance(g, p) === d.contient_tolerance, `${nom} ${d.point}`);
  } else {
    const l = { type: "LineString", coordinates: d.ligne }, r = G.plusProches(g, l);
    compter("corpus : distances segment / polygone", r.distance === d.distance && egal(r.points, d.plus_proches), nom);
    compter("corpus : prédicats segment / polygone", G.intersecte(l, g) === d.intersects && G.croise(l, g) === d.crosses, nom);
  }
}
for (const t of CAS.affines) {
  const g = P[t.poly];
  const r = t.rotation ? G.tourner(g, t.rotation[0], t.rotation[1]) : t.translation ? G.translater(g, ...t.translation)
    : G.etirer(g, t.echelle[0], t.echelle[1], t.echelle[2]);
  compter("corpus : transformations affines", G.versWkt(r) === t.wkt, `${CAS.polygones[t.poly].nom} ${JSON.stringify(t).slice(0, 60)}`);
}
for (const x of CAS.index) {
  const arbre = new G.ArbreSTR(x.boites);
  x.requetes.forEach((q, k) => compter("corpus : index spatial (ordre des réponses)", egal(arbre.requete(q), x.reponses[k]), JSON.stringify(q)));
}

// ── bilan ───────────────────────────────────────────────────────────────────────────────
let total = 0, reproduits = 0, ko = 0;
console.log(`Module géométrique de la division — comparaison avec Shapely ${CAS.environnement.shapely} / GEOS ${CAS.environnement.geos}\n`);
for (const [rubrique, b] of bilan) {
  const n = b.ok + b.ko + [...b.notes.values()].reduce((s, v) => s + v, 0);
  total += n; reproduits += b.ok; ko += b.ko;
  const notes = [...b.notes].map(([t, v]) => `, ${v} ${t}`).join("");
  console.log(`${b.ko ? "ÉCHEC" : "ok   "} ${rubrique} : ${b.ok}/${n} à l'identique${notes}${b.ko ? `, ${b.ko} en échec` : ""}`);
}
console.log(`\n${reproduits}/${total} vérifications reproduites à l'identique, ${total - reproduits - ko} écarts connus et bornés, ${ko} échecs.`);
if (ko) {
  console.log("\nPremiers échecs :");
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
