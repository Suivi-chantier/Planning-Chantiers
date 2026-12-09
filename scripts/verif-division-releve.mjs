#!/usr/bin/env node
// Vérifie le relevé technique réécrit en JavaScript (src/Division/releve/) contre les réponses du vrai
// Profero Plan (projet « Division de bâtiments », tâche 11) :
//   - tests/division/references/communs/releve-technique-catalogue.json (tâche 1) : catalogue A–F ;
//   - tests/division/releve/cas-releve.json : fiches (enregistrer, annuler, rétablir, rattachement),
//     bilan de préparation, contexte transmis aux moteurs, comparaison aux métrés, affectation optimale ;
//   - tests/division/releve/cas-bibliotheque.json : bibliothèque d'équipements (accrochage aux parois,
//     aperçu, changement de repère entre niveaux).
//
// Chaque cas est rejoué à partir de ses entrées enregistrées et comparé EXACTEMENT, avec une seule
// tolérance : les nombres à virgule (écart absolu ≤ 1e-6, les références étant arrondies à 9 décimales).
// Textes, statuts, listes, ordres et clés doivent être identiques. Un seul écart fait échouer le script.
//
// Aucun réseau, aucune base, aucune dépendance.
//   node scripts/verif-division-releve.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { affectationOptimale } from "../src/Division/releve/affectation.mjs";
import { DND_TYPE, LIBRARY, LIBRARY_BY_ID, ghostRings, wallSnap } from "../src/Division/releve/bibliotheque.mjs";
import { bilanPreparation } from "../src/Division/releve/bilan.mjs";
import { catalogDict } from "../src/Division/releve/catalogue.mjs";
import { comparer, mesurer, verdict } from "../src/Division/releve/comparaison.mjs";
import { lireFiche, preparerAnnulerRetablir, preparerEnregistrement, vueFiche } from "../src/Division/releve/fiches.mjs";
import { contexteNiveau, projeterGeometrie, reframe } from "../src/Division/releve/rattachement.mjs";

const lire = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8"));
const TOLERANCE = 1e-6;

// ------------------------------------------------------------------ comparaison

const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

function ecarts(obtenu, attendu, chemin = "", out = [], max = 8) {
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

const familles = new Map();
const echecs = [];
function cas(famille, nom, fn) {
  const f = familles.get(famille) || { total: 0, ok: 0 };
  familles.set(famille, f);
  f.total += 1;
  let diff;
  try {
    diff = fn();
  } catch (e) {
    diff = [`erreur : ${e.stack || e.message}`];
  }
  if (diff.length) echecs.push({ famille, nom, diff });
  else f.ok += 1;
}
const jsonPur = (x) => JSON.parse(JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? Number(v) : v)));

const REL = lire("../tests/division/releve/cas-releve.json");
const BIB = lire("../tests/division/releve/cas-bibliotheque.json");
const CAT = lire("../tests/division/references/communs/releve-technique-catalogue.json");

// ------------------------------------------------------------------ 1. catalogue A–F

cas("Catalogue des fiches A–F", "catalogue (références de la tâche 1)", () => [
  ...ecarts(jsonPur(catalogDict()), CAT.catalogue, "catalogue"),
  ...ecarts(catalogDict().version, CAT.version, "version"),
]);
cas("Catalogue des fiches A–F", "catalogue (cas du relevé)", () => ecarts(jsonPur(catalogDict()), REL.catalogue, "catalogue"));

// ------------------------------------------------------------------ 2. bibliothèque d'équipements

cas("Bibliothèque d'équipements", "27 préréglages", () => [
  ...ecarts(jsonPur(LIBRARY), BIB.bibliotheque, "bibliotheque"),
  ...ecarts(DND_TYPE, BIB.dnd_type, "dnd_type"),
]);
const MURS = Object.fromEntries(BIB.murs.map((m) => [m.id, m]));
BIB.accrochages.forEach((c, i) => cas("Bibliothèque d'équipements", `accrochage ${i} (${c.item})`, () => {
  const murs = c.murs.map((id) => MURS[id]);
  const r = c.distance_max === undefined ? wallSnap(c.point, murs, LIBRARY_BY_ID[c.item]) : wallSnap(c.point, murs, LIBRARY_BY_ID[c.item], c.distance_max);
  return ecarts(jsonPur(r), c.attendu, "accrochage");
}));
BIB.apercus.forEach((c, i) => cas("Bibliothèque d'équipements", `aperçu ${i} (${c.geometrie.type})`, () =>
  ecarts(c.taille === undefined ? ghostRings(c.geometrie) : ghostRings(c.geometrie, c.taille), c.attendu, "apercu")));
BIB.reperes.forEach((c, i) => cas("Rattachement des niveaux", `changement de repère ${i}`, () =>
  ecarts(reframe(c.point, c.de, c.vers), c.attendu, "point")));
BIB.geometries_reperes.forEach((c, i) => cas("Rattachement des niveaux", `géométrie dans un autre repère ${i} (${c.geometrie.type})`, () =>
  ecarts(projeterGeometrie(c.geometrie, c.de, c.vers), c.attendu, "geometrie")));

// ------------------------------------------------------------------ 3. fiches : versions, annuler / rétablir, rattachement

/** Comme l'API de Profero Plan (pydantic) : chaque saisie devient { value, status }. */
const modelDump = (data) => Object.fromEntries(Object.entries(data || {}).map(([k, e]) => [k, { value: e.value ?? null, status: e.status ?? null }]));

for (const seq of REL.fiches) {
  const historiques = new Map();
  const hist = (portee, cible) => {
    const k = `${portee}:${cible}`;
    if (!historiques.has(k)) historiques.set(k, []);
    return historiques.get(k);
  };
  const contexte = { niveauxEtude: seq.niveaux, batimentsEtude: seq.batiments };
  seq.etapes.forEach((e, i) => cas("Fiches A–F et rattachement", `${seq.nom} — étape ${i + 1} (${e.action})`, () => {
    const h = hist(e.portee, e.cible);
    const base = { historique: h, portee: e.portee, cibleId: e.cible, ...contexte };
    let r;
    if (e.action === "lire") r = lireFiche(base);
    else if (e.action === "enregistrer") {
      r = preparerEnregistrement({ ...base, versionBase: e.requete.base_version, data: modelDump(e.requete.data),
        alignment: e.requete.alignment ?? null });
    } else r = preparerAnnulerRetablir({ ...base, versionBase: e.requete.base_version, redo: e.action === "retablir" });
    let obtenu;
    if (r.erreur) obtenu = { statut_http: r.erreur.statut_http, erreur: { code: r.erreur.code, message: r.erreur.message } };
    else if (r.fiche) obtenu = { statut_http: 200, fiche: r.fiche };
    else {
      h.push(r.ligne);
      obtenu = { statut_http: 200, fiche: vueFiche(e.portee, e.cible, r.ligne) };
    }
    const attendu = { statut_http: e.statut_http, ...(e.fiche ? { fiche: e.fiche } : { erreur: e.erreur }) };
    return ecarts(jsonPur(obtenu), attendu, "reponse");
  }));
}

// ------------------------------------------------------------------ 4. bilan de préparation

REL.bilans.forEach((b) => cas("Bilan de préparation", b.nom, () => {
  const e = b.entrees;
  const r = bilanPreparation({ niveau: e.niveau, nbNiveaux: e.nb_niveaux, ficheNiveau: e.fiche_niveau, ficheBatiment: e.fiche_batiment,
    plan: e.plan, statutGeometrie: e.statut_geometrie, preparation: e.preparation, reglesNonEvaluables: e.regles_non_evaluables,
    aVariante: e.a_variante });
  return ecarts(jsonPur(r), b.attendu, "bilan");
}));
REL.contextes.forEach((c) => cas("Rattachement des niveaux", `contexte des moteurs : ${c.nom}`, () => {
  const e = c.entrees;
  return ecarts(jsonPur(contexteNiveau({ levelId: e.level_id, ficheNiveau: e.fiche_niveau, ficheBatiment: e.fiche_batiment,
    niveaux: e.niveaux })), c.attendu, "contexte");
}));

// ------------------------------------------------------------------ 5. comparaison relevé / métrés et affectation

REL.comparaisons.anneaux.forEach((a, i) => cas("Comparaison relevé / métrés", `mesure du contour ${i + 1}`, () => {
  const [per, edges] = mesurer(a.anneau);
  return ecarts({ perimetre_mm: per, cotes_mm: edges }, a.attendu, "mesure");
}));
REL.comparaisons.cas.forEach((c) => cas("Comparaison relevé / métrés", c.nom, () => {
  const r = comparer(c.mesures, c.reference);
  return [...ecarts(jsonPur(r), c.attendu, "comparaison"),
    ...ecarts(verdict(r, c.verdict.pieces, c.verdict.plans), c.verdict.attendu, "verdict")];
}));
REL.affectations.forEach((c, i) => cas("Affectation optimale (OR-Tools)", `matrice ${i} (${c.couts.length}×${c.couts.length})`, () => {
  const r = affectationOptimale(c.couts);
  return ecarts(jsonPur(r), { statut: c.statut, affectation: c.affectation, cout_total: c.cout_total }, "affectation");
}));

// ------------------------------------------------------------------ bilan

let total = 0;
let ok = 0;
console.log("Relevé technique — comparaison avec Profero Plan (exemple issu des tests, données fictives)\n");
for (const [nom, f] of familles) {
  total += f.total;
  ok += f.ok;
  console.log(`${f.ok === f.total ? "OK " : "ÉCHEC"} ${nom} : ${f.ok}/${f.total}`);
}
for (const e of echecs.slice(0, 30)) {
  console.log(`\n✗ [${e.famille}] ${e.nom}`);
  for (const d of e.diff) console.log(`    ${d}`);
}
if (echecs.length > 30) console.log(`\n… et ${echecs.length - 30} autres écarts`);
console.log(`\n${ok}/${total} cas reproduits à l'identique.`);
process.exit(ok === total ? 0 : 1);
