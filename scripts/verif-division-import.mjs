// Vérification de l'import DXF de la division de bâtiments (tâche 5) : rejoue tous les cas
// d'import des réponses de référence de Profero Plan et compare au moteur JavaScript.
//
//   node scripts/verif-division-import.mjs
//
// Familles comparées (exemple issu des tests, données fictives : plans de test synthétiques) :
//   - imports des 6 DXF (`import`) et imports par plan (`import_par_plan`, plan inconnu) ;
//   - état initial et analyse de chaque plan importé (`plan_complet`, `import_par_plan`) :
//     contrôle des contours, validation de la géométrie, revue, sortie paramétrique ;
//   - cas d'erreurs et d'options (`communs/geometrie-import.json`), classification des noms,
//     polygones de la règle R01.
// Nombres : tolérance 1e-6 (les références sont arrondies à 9 décimales) ; tout le reste à
// l'identique (textes, listes dans le même ordre, mêmes clés). Tout écart fait échouer.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { importerDxf, etatDepuisImport, analyserPlan, classerCalque, classerBloc } from "../src/Division/import/importDxf.mjs";
import { construirePolygone } from "../src/Division/geometrie/geometrie.mjs";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dossier = path.join(racine, "tests/division");
const TOL = 1e-6;

const familles = new Map();
const ecarts = [];
function compter(famille, ok, nom, detail) {
  if (!familles.has(famille)) familles.set(famille, { ok: 0, total: 0 });
  const f = familles.get(famille);
  f.total += 1;
  if (ok) f.ok += 1;
  else ecarts.push(`[${famille}] ${nom}\n      ${detail.slice(0, 8).join("\n      ")}${detail.length > 8 ? `\n      … ${detail.length - 8} autre(s) écart(s)` : ""}`);
}

/** Différences entre la valeur attendue (référence) et obtenue, avec leur chemin. */
function differences(attendu, obtenu, chemin = "$", out = []) {
  if (out.length > 50) return out;
  if (typeof attendu === "number" && typeof obtenu === "number") {
    if (!(Math.abs(attendu - obtenu) <= TOL)) out.push(`${chemin} : attendu ${attendu}, obtenu ${obtenu}`);
    return out;
  }
  if (attendu === null || obtenu === null || typeof attendu !== "object" || typeof obtenu !== "object") {
    if (attendu !== obtenu) out.push(`${chemin} : attendu ${JSON.stringify(attendu)}, obtenu ${JSON.stringify(obtenu)}`);
    return out;
  }
  if (Array.isArray(attendu) !== Array.isArray(obtenu)) {
    out.push(`${chemin} : attendu ${Array.isArray(attendu) ? "une liste" : "un objet"}`);
    return out;
  }
  if (Array.isArray(attendu)) {
    if (attendu.length !== obtenu.length) out.push(`${chemin} : ${attendu.length} éléments attendus, ${obtenu.length} obtenus`);
    for (let i = 0; i < Math.min(attendu.length, obtenu.length); i++) differences(attendu[i], obtenu[i], `${chemin}[${i}]`, out);
    return out;
  }
  const ka = Object.keys(attendu).sort(), ko = Object.keys(obtenu).sort();
  for (const k of ka) if (!(k in obtenu)) out.push(`${chemin}.${k} : clé absente`);
  for (const k of ko) if (!(k in attendu)) out.push(`${chemin}.${k} : clé en trop (${JSON.stringify(obtenu[k])?.slice(0, 80)})`);
  for (const k of ka) if (k in obtenu) differences(attendu[k], obtenu[k], `${chemin}.${k}`, out);
  return out;
}
/** Normalisation des sorties JS comme le JSON des références (-0 -> 0, undefined retiré). */
const normaliser = (x) => JSON.parse(JSON.stringify(x));

function comparer(famille, nom, attendu, obtenu) {
  const d = differences(attendu, normaliser(obtenu));
  compter(famille, d.length === 0, nom, d);
}

const NIVEAU = { id: "niveau-1", label: "RDC", elevation_m: null, floor_thickness_m: null, ceiling_height_m: null, z_order: 0, plan_version: 1 };
const erreurPython = (e) => ({ type: "DomainError", ...e });

function importer(nom, donnees, options) {
  try {
    return importerDxf(donnees, options);
  } catch (e) {
    return { ok: false, plantage: true, erreur: { exception: String(e && e.stack ? e.stack.split("\n").slice(0, 4).join(" | ") : e) } };
  }
}

function comparerImport(famille, nom, attendu, r) {
  if (attendu.erreur) comparer(famille, nom, { erreur: attendu.erreur }, r.ok ? { import: r.import } : { erreur: erreurPython(r.erreur) });
  else comparer(famille, nom, attendu, r.ok ? r.import : { erreur: r.erreur });
}

function comparerAnalyse(nom, attendu, r) {
  if (!r.ok) {
    compter("analyse des plans importés", false, nom, ["import en échec"]);
    return;
  }
  const a = analyserPlan(etatDepuisImport(r.import), NIVEAU);
  for (const k of ["geometrie", "validation_geometrie", "revue", "parametrique"]) comparer("analyse des plans importés", `${nom} — ${k}`, attendu[k], a[k]);
}

// ── plans DXF ─────────────────────────────────────────────────────────────────────────
const refs = fs.readdirSync(path.join(dossier, "references")).filter((f) => f.endsWith(".json")).sort();
for (const f of refs) {
  const ref = JSON.parse(fs.readFileSync(path.join(dossier, "references", f), "utf8"));
  const donnees = fs.readFileSync(path.join(dossier, "fixtures", ref.source.fichier));
  const r = importer(f, donnees, {});
  comparerImport("imports DXF", ref.source.fichier, ref.import, r);
  if (ref.plan_complet) comparerAnalyse(ref.source.fichier, ref.plan_complet, r);
  if (ref.plans_detectes) comparer("imports DXF", `${ref.source.fichier} — plans détectés`, ref.plans_detectes, r.ok ? r.import.rapport.plan_groups.map((p) => p.label) : null);
  for (const [g, attendu] of Object.entries(ref.import_par_plan || {})) {
    const rg = importer(f, donnees, { groupePlan: g });
    comparerImport("imports DXF", `${ref.source.fichier} — plan ${g}`, attendu.import, rg);
    comparerAnalyse(`${ref.source.fichier} — plan ${g}`, attendu, rg);
  }
  if (ref.import_plan_inconnu) {
    const ri = importer(f, donnees, { groupePlan: ref.import_plan_inconnu.plan_group });
    comparerImport("imports DXF", `${ref.source.fichier} — plan inconnu ${ref.import_plan_inconnu.plan_group}`, { erreur: ref.import_plan_inconnu.erreur }, ri);
  }
}

// ── cas communs : erreurs et options, classification, polygones ───────────────────────
const com = JSON.parse(fs.readFileSync(path.join(dossier, "references/communs/geometrie-import.json"), "utf8"));
const rect = fs.readFileSync(path.join(dossier, "fixtures/rectangle_10x8_m.dxf"));
const sansUnite = Buffer.from(rect.toString("latin1").replace("$INSUNITS\n 70\n6\n", "$INSUNITS\n 70\n0\n"), "latin1");
for (const cas of com.imports_particuliers) {
  const candidats = [cas.octets_si_court !== null ? Buffer.from(cas.octets_si_court, "latin1") : null, rect, sansUnite].filter(Boolean);
  const donnees = candidats.find((b) => crypto.createHash("sha256").update(b).digest("hex") === cas.sha256);
  if (!donnees) {
    compter("cas d'erreurs et d'options", false, cas.nom, ["contenu du fichier introuvable (empreinte sha256)"]);
    continue;
  }
  const o = cas.options || {};
  const options = { unites: o.units_override ?? null, correspondance: o.layer_mapping ?? null };
  const r = importer(cas.nom, new Uint8Array(donnees), options);
  comparerImport("cas d'erreurs et d'options", cas.nom, cas.erreur ? { erreur: cas.erreur } : cas.resultat, r);
}
for (const c of com.classification_calques) comparer("classification des noms", `calque ${c.calque}`, c.resultat, classerCalque(c.calque, c.correspondance));
for (const c of com.classification_blocs) comparer("classification des noms", `bloc ${c.bloc}`, c.resultat, classerBloc(c.bloc));
for (const p of com.polygones) {
  const r = construirePolygone(p.contour, p.trous);
  const obtenu = { nom: p.nom, contour: p.contour, trous: p.trous, valide: r.ok };
  if (r.ok) obtenu.surface_m2 = r.surface_m2;
  else obtenu.erreur = { type: "DomainError", code: r.code, message: r.message, field: r.champ, recoverable: true, geometry_refs: null };
  comparer("polygones (règle R01)", p.nom, p, obtenu);
}

// ── bilan ─────────────────────────────────────────────────────────────────────────────
console.log("Import DXF de la division : comparaison aux réponses de référence de Profero Plan");
console.log("(exemple issu des tests, données fictives : plans de test synthétiques)\n");
let ok = 0, total = 0;
for (const [nom, f] of familles) {
  console.log(`  ${f.ok === f.total ? "OK " : "KO "} ${nom} : ${f.ok} / ${f.total}`);
  ok += f.ok; total += f.total;
}
console.log(`\n  Total : ${ok} / ${total} cas identiques`);
if (ecarts.length) {
  console.log(`\nÉcarts (${ecarts.length}) :`);
  for (const e of ecarts) console.log(`  - ${e}`);
  process.exit(1);
}
