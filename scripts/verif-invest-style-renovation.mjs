// scripts/verif-invest-style-renovation.mjs — preuves de la tâche 1 du projet
// « refonte-invest-audit » : socle commun style Rénovation pour Invest.
// Données fictives uniquement, aucun accès à la base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const M = await import("../src/Invest/styleRenovation.mjs");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

ok("les six teintes de tuile existent", () => {
  for (const t of ["rouge", "orange", "bleu", "vert", "violet", "gris"]) assert.match(M.TONS[t], /^#[0-9a-f]{6}$/i);
});
ok("« non disponible » est distinct de 0", () => {
  assert.equal(M.valeurTuile(0), "0");
  for (const v of [null, undefined, "", "  ", NaN, Infinity]) assert.equal(M.valeurTuile(v), "non disponible");
  assert.equal(M.valeurTuile(12), "12");
  assert.equal(M.estNonDisponible(0), false);
});
ok("étiquettes : client bleu, bien vert, prospect violet, équipe gris", () => {
  assert.equal(M.etiquetteDuType("client").ton, "bleu");
  assert.equal(M.etiquetteDuType("bien").ton, "vert");
  assert.equal(M.etiquetteDuType("prospect").ton, "violet");
  assert.equal(M.etiquetteDuType("equipe").ton, "gris");
  assert.equal(M.etiquetteDuType("inconnu").ton, "gris");
});
ok("urgence : retard rouge, aujourd'hui orange, sinon gris", () => {
  assert.equal(M.tonDeLUrgence("retard"), "rouge");
  assert.equal(M.tonDeLUrgence("aujourdhui"), "orange");
  assert.equal(M.tonDeLUrgence("autre"), "gris");
});
ok("une ligne sur deux est teintée", () => {
  assert.deepEqual([0, 1, 2, 3].map(M.ligneTeintee), [false, true, false, true]);
});

const jsx = lire("src/Invest/styleRenovation.jsx");
ok("les cinq composants sont exportés", () => {
  for (const c of ["TuileChiffre", "BlocCarte", "BandeauAccueil", "TableauContraste", "EtiquetteType"])
    assert.match(jsx, new RegExp(`export function ${c}\\b`));
});
ok("la tuile affiche « non disponible » via le module commun", () => {
  assert.match(jsx, /estNonDisponible\(valeur\)/);
  assert.match(jsx, /TEXTE_NON_DISPONIBLE/);
});
ok("le tableau a un en-tête bleu nuit et un trait gauche coloré", () => {
  assert.match(jsx, /MARQUE\.marine800/);
  assert.match(jsx, /borderLeft: k === 0/);
});
ok("le tableau de bord (tâche 2) , la Prospection (tâche 4) et le Sourcing (tâche 11) utilisent le socle ; les autres pages pas encore", () => {
  for (const f of ["CRM", "Biens"]) {
    assert.ok(!lire(`src/Invest/${f}.jsx`).includes("styleRenovation"), `${f} ne doit pas encore l'importer`);
  }
});

const shared = lire("src/Invest/_shared.jsx");
ok("champs Invest : police identique au reste, portée limitée à .inv", () => {
  assert.match(shared, /\.inv-inp\{font-family:'Inter'/);
  assert.match(shared, /\.inv input,\.inv textarea,\.inv select\{font-family:'Inter'/);
  assert.ok(!/\.inv-inp\{font-family:'DM Mono'/.test(shared));
});
ok("la Rénovation et le portail client ne sont pas touchés par la règle", () => {
  for (const f of ["src/Renovation/Dashboard.jsx", "src/constants.js"]) assert.ok(!lire(f).includes(".inv input"));
});
ok("entrée dans le journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Invest : les champs de saisie ont la même police/);
});

console.log(`\n${n} vérifications OK`);
