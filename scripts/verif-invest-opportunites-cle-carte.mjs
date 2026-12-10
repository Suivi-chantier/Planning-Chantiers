// scripts/verif-invest-opportunites-cle-carte.mjs
//
// Tâche 3g du projet « Opportunités réseaux sociaux » : la carte de la ville
// (fiche commerciale, mémorandum, page publique) utilise la MÊME clé Google que
// la carte du Stock de biens, lue dans un seul module partagé :
//   1. src/Invest/cleGoogleMaps.js : seule source de la clé, ordre
//      VITE_GOOGLE_MAPS_API_KEY > REACT_APP_GOOGLE_MAPS_API_KEY > valeur écrite ;
//   2. Biens.jsx l'importe (carte du Stock inchangée) ;
//   3. carteVille.js l'utilise, la clé Rénovation (VITE_GOOGLE_MAPS_KEY) en
//      dernier recours ; carteVille.mjs reste pur (clé en paramètre) ;
//   4. aucune clé écrite en dur ailleurs dans le dépôt ;
//   5. Rénovation garde sa clé (CarteLocalisation.jsx).
// La valeur de la clé n'est jamais affichée : on compte seulement les
// occurrences du motif AIza… (35 caractères).

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execSync } from "node:child_process";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const MOTIF_CLE = /AIza[0-9A-Za-z_-]{35}/g;
const MODULE = "src/Invest/cleGoogleMaps.js";
const FACADE = "src/Invest/opportunites/supports/carteVille.js";
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

test("1. module partagé : une seule clé écrite, ordre VITE_GOOGLE_MAPS_API_KEY > REACT_APP_GOOGLE_MAPS_API_KEY > valeur écrite ; n'importe rien", () => {
  const src = sansCommentaires(lire(MODULE));
  assert.equal((src.match(MOTIF_CLE) || []).length, 1, "exactement une clé écrite dans le module");
  const iVite = src.indexOf("import.meta.env.VITE_GOOGLE_MAPS_API_KEY");
  const iReact = src.indexOf("process.env.REACT_APP_GOOGLE_MAPS_API_KEY");
  const iEcrite = src.search(MOTIF_CLE);
  assert.ok(iVite > 0 && iVite < iReact && iReact < iEcrite, "ordre de priorité des clés");
  assert.equal(/VITE_GOOGLE_MAPS_KEY\b/.test(src), false, "la clé Rénovation n'entre pas dans le module partagé");
  assert.equal(/^import\s|from\s+"/m.test(src), false, "aucun import (ni base, ni bureau)");
  assert.ok(/export const CLE_GOOGLE_MAPS_INVEST\b/.test(src) && /export function cleGoogleMapsInvest\(/.test(src));
});

test("2. comportement : la clé lue a la forme d'une clé Google ; la façade de la carte rend la même clé", async () => {
  const mod = await import(new URL(`../${MODULE}`, import.meta.url));
  const facade = await import(new URL(`../${FACADE}`, import.meta.url));
  const cle = mod.cleGoogleMapsInvest();
  assert.ok(/^AIza[0-9A-Za-z_-]{35}$/.test(cle), "clé de la forme attendue (valeur non affichée)");
  assert.equal(cle === String(mod.CLE_GOOGLE_MAPS_INVEST).trim(), true);
  assert.equal(facade.cleGoogleMapsNavigateur() === cle, true, "carte de la fiche : même clé que le Stock de biens");
});

test("3. Biens.jsx : importe la clé du module partagé, plus de lecture d'environnement ni de clé écrite", () => {
  const b = lire("src/Invest/Biens.jsx");
  assert.ok(b.includes('import { CLE_GOOGLE_MAPS_INVEST } from "./cleGoogleMaps.js";'));
  assert.ok(b.includes("const GOOGLE_MAPS_API_KEY = CLE_GOOGLE_MAPS_INVEST;"));
  assert.ok(/function getGoogleMapsApiKey\(\) \{\n  return \(GOOGLE_MAPS_API_KEY \|\| ""\)\.trim\(\);\n\}/.test(b), "getGoogleMapsApiKey inchangée");
  assert.equal(/VITE_GOOGLE_MAPS_API_KEY|REACT_APP_GOOGLE_MAPS_API_KEY/.test(sansCommentaires(b)), false);
  assert.equal((b.match(MOTIF_CLE) || []).length, 0);
});

test("4. façade de la carte : clé du module partagé d'abord, clé Rénovation en dernier recours ; carteVille.mjs reste pur", () => {
  const f = sansCommentaires(lire(FACADE));
  assert.equal(f.split("\n")[0], 'export * from "./carteVille.mjs";');
  assert.ok(f.includes('import { cleGoogleMapsInvest } from "../../cleGoogleMaps.js";'));
  const iPartagee = f.indexOf("cleGoogleMapsInvest()");
  const iReno = f.indexOf("VITE_GOOGLE_MAPS_KEY");
  assert.ok(iPartagee > 0 && iPartagee < iReno, "clé Rénovation seulement après la clé partagée");
  assert.equal(/VITE_GOOGLE_MAPS_API_KEY|REACT_APP_GOOGLE_MAPS_API_KEY/.test(f), false, "la façade ne relit pas elle-même la clé du Stock");
  const pur = sansCommentaires(lire("src/Invest/opportunites/supports/carteVille.mjs"));
  assert.equal(/^import\s|from\s+"|import\.meta|process\.env|supabase|Date\.now|new Date/m.test(pur), false, "carteVille.mjs pur : clé en paramètre");
  assert.equal((pur.match(MOTIF_CLE) || []).length, 0);
});

test("5. endroits qui affichent la carte : tous passent par cleGoogleMapsNavigateur() ; images de diffusion sans carte", () => {
  const editeur = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(editeur.includes('import { cleGoogleMapsNavigateur } from "./carteVille.js";') && editeur.includes("cleCarte: reglesActuelles(version) ? cleGoogleMapsNavigateur() : \"\""), "fiche, mémorandum et PDF : clé passée depuis l'éditeur");
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes('import { urlCarteVille, cleGoogleMapsNavigateur } from "../Invest/opportunites/supports/carteVille.js";') && page.includes("cle: cleGoogleMapsNavigateur()"), "page publique");
  const dossier = "src/Invest/opportunites/supports";
  for (const n of readdirSync(new URL(`../${dossier}`, import.meta.url)).filter((n) => n !== "carteVille.js")) {
    assert.equal(/import\.meta\.env|process\.env|GOOGLE_MAPS/.test(sansCommentaires(lire(`${dossier}/${n}`))), false, `${n} : ne lit aucune clé lui-même`);
  }
  // Dans tout le code, seul le module partagé lit la clé du Stock de biens.
  const lecteurs = execSync("git ls-files --cached --others --exclude-standard src api", { cwd: new URL("..", import.meta.url), encoding: "utf8" }).split("\n")
    .filter((f) => /\.(m?js|jsx)$/.test(f) && /VITE_GOOGLE_MAPS_API_KEY|REACT_APP_GOOGLE_MAPS_API_KEY/.test(sansCommentaires(lire(f))));
  assert.deepEqual(lecteurs, [MODULE]);
});

test("6. aucune clé Google écrite en dur ailleurs que dans le module partagé (fichiers suivis du dépôt)", () => {
  const fichiers = execSync("git ls-files --cached --others --exclude-standard", { cwd: new URL("..", import.meta.url), encoding: "utf8" }).split("\n").filter(Boolean)
    .filter((f) => !/\.(png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|zip|docx?|xlsx?)$/i.test(f));
  const avecCle = [];
  for (const f of fichiers) {
    let s; try { s = lire(f); } catch { continue; }
    const n = (s.match(MOTIF_CLE) || []).length;
    if (n) avecCle.push(`${f} (${n})`);
  }
  assert.deepEqual(avecCle, [`${MODULE} (1)`]);
});

test("7. Rénovation garde sa clé : CarteLocalisation.jsx lit VITE_GOOGLE_MAPS_KEY et n'importe pas le module Invest", () => {
  const c = lire("src/Renovation/CarteLocalisation.jsx");
  assert.ok(c.includes("import.meta.env.VITE_GOOGLE_MAPS_KEY"));
  assert.equal(c.includes("cleGoogleMaps"), false);
});

test("8. journal des mises à jour et workflow", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Carte de la ville des supports : même clé Google que la carte du Stock de biens");
  assert.ok(i > 0, "entrée du journal");
  assert.ok(j.slice(j.lastIndexOf("\n  {\n", i), i).includes('date: "2026-12-10"'), "datée du 10/12/2026");
  assert.ok(lire(".github/workflows/verify-invest-opportunites-cle-carte.yml").includes("node scripts/verif-invest-opportunites-cle-carte.mjs"));
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis.`);
process.exit(ko ? 1 : 0);
