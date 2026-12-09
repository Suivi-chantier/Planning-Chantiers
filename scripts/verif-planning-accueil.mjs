#!/usr/bin/env node
// Vérifie la nouvelle présentation du « Planning semaine » (Planning.jsx),
// demande de François du 05/12/2026 :
//  - module pur accueilPlanning.mjs : mêmes résumés qu'avant (chantiers
//    actifs, heures de l'équipe, ouvriers en surcharge, couleur des heures
//    d'un ouvrier : formules d'avant recopiées ci-dessous) ;
//  - écran : bandeau MobileHero (semaine, navigation, actions, rythme,
//    lignes liées, chiffres), récap des heures replié par défaut ;
//  - RIEN NE CHANGE fonctionnellement : mêmes actions (simulation,
//    référence, impression, lignes à lier), même argent prévu / réel.
// Module pur et fichiers source (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-planning-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
const A = await import("../src/Renovation/accueilPlanning.mjs");

// Exemples issus des tests, données fictives.
const HEURES = { "OUVRIER A": 42, "OUVRIER B": 35, "OUVRIER C": 20 };

test("1. Résumé de la semaine = anciennes formules (SummaryBar mobile, recopiées)", () => {
  for (const [heures, cap] of [[HEURES, 39], [HEURES, 35], [{}, 39], [{ X: 39 }, 39]]) {
    const vals = Object.values(heures);
    const ancien = { totalH: vals.reduce((s, h) => s + h, 0), surcharge: vals.filter(h => h > cap).length };
    const r = A.resumeSemainePlanning({ heuresParOuvrier: heures, capSemaine: cap, nbChantiersActifs: 4 });
    assert.equal(r.totalH, ancien.totalH); assert.equal(r.surcharge, ancien.surcharge); assert.equal(r.nbChantiersActifs, 4);
  }
  assert.equal(A.resumeSemainePlanning({ heuresParOuvrier: HEURES, capSemaine: 39 }).nbOuvriers, 3);
});

test("2. Couleur des heures d'un ouvrier = anciens seuils (> 40 rouge, 35-40 vert, < 35 gris)", () => {
  const ancien = h => (h > 40 ? "surcharge" : h >= 35 ? "ok" : "sous");
  for (const h of [0, 20, 34.5, 35, 39, 40, 40.5, 60]) assert.equal(A.niveauHeuresOuvrier(h), ancien(h), `${h} h`);
});

test("3. Pastille du récap des heures", () => {
  assert.equal(A.resumeHeuresOuvriers(HEURES), "3 ouvriers · 97h · 1 au-delà de 40h");
  assert.equal(A.resumeHeuresOuvriers({ X: 35 }), "1 ouvrier · 35h");
  assert.equal(A.resumeHeuresOuvriers({}), "0 ouvrier · 0h");
});

test("4. Module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = sansCommentaires(lire("src/Renovation/accueilPlanning.mjs"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(|import /.test(src));
  assert.match(lire("src/Renovation/accueilPlanning.js"), /export \* from "\.\/accueilPlanning\.mjs";/);
});

const PL = sansCommentaires(lire("src/Renovation/Planning.jsx"));
test("5. Écran : bandeau et récap replié", () => {
  assert.match(PL, /<MobileHero /);
  assert.match(PL, /resumeSemainePlanning\(\{/);
  assert.match(PL, /title=\{`Heures planifiées · semaine \$\{week\}`\}/);
  assert.ok(!/SummaryBar/.test(PL), "résumé mobile déplacé dans le bandeau");
});

test("6. Rien ne change : mêmes actions et mêmes chiffres", () => {
  for (const motif of [/onClick=\{prevWeek\}/, /onClick=\{nextWeek\}/, /onClick=\{goNow\}/, /setSimulationOpen\(true\)/, /setBaselineOpen\(true\)/,
    /onClick=\{handlePrint\}/, /setLignesALierOuvert\(o => !o\)/, /\{tauxLiaison\.libelle\}/, /textePrevu\(argent\.prevu\?\.semaine\)/, /useArgentPlanningSemaine\(/])
    assert.match(PL, motif);
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} cas réussis`);
if (echecs) process.exit(1);
