#!/usr/bin/env node
// Vérifie le projet « Scanner un document », tâche 1 : la page « Saisie
// commande » s'appelle « Scanner un document » partout où l'utilisateur voit
// son nom, SANS changer qui y a accès (identifiant capture-cmd et listes de
// rôles par défaut inchangés). Lecture des fichiers source seulement : aucun
// réseau, aucune base.
//   node scripts/verif-scanner-document.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const NOM = "Scanner un document";
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const acces = lire("src/access.js");
const bloc = (src, debut, fin) => src.slice(src.indexOf(debut), src.indexOf(fin, src.indexOf(debut)));

test("1. Réglages → Accès : la page capture-cmd s'appelle « Scanner un document »", () => {
  const pages = bloc(acces, "export const PAGES_RENOVATION", "export const PAGES_INVEST");
  const m = pages.match(/\{\s*id:\s*"capture-cmd",\s*label:\s*"([^"]*)"\s*\}/);
  assert.ok(m, "entrée capture-cmd introuvable dans PAGES_RENOVATION");
  assert.equal(m[1], NOM);
});

test("2. Accès inchangé : capture-cmd par défaut pour admin et conducteur seulement", () => {
  const matrice = bloc(acces, "export const ROLE_PAGES_DEFAULT_RENOVATION", "export const ROLE_PAGES_DEFAULT_INVEST");
  const roles = [...matrice.matchAll(/^\s{2}(\w+):\s*\[([\s\S]*?)\]/gm)];
  assert.ok(roles.length >= 6, `rôles lus : ${roles.length}`);
  const avec = roles.filter(([, , liste]) => /"capture-cmd"/.test(liste)).map(([, r]) => r);
  assert.deepEqual(avec, ["admin", "conducteur"]);
});

test("3. Menus bureau et mobile : libellés « Scanner un document » (court : « Scanner »)", () => {
  const nav = lire("src/Renovation/Navigation.jsx");
  const lignes = nav.split("\n").filter((l) => /id:"capture-cmd"/.test(l));
  assert.equal(lignes.length, 2, "deux entrées capture-cmd (barre du bas + barre latérale)");
  assert.ok(lignes.some((l) => /label:"Scanner",\s*longLabel:"Scanner un document"/.test(l)), "barre du bas (téléphone)");
  assert.ok(lignes.some((l) => /label:"Scanner un document"\s*\}/.test(l)), "barre latérale (ordinateur)");
});

test("4. Titre de la page et de son aide", () => {
  assert.match(lire("src/Renovation/CaptureCommandeMobile.jsx"), /<Header titre="Scanner un document" \/>/);
  const aide = lire("src/Renovation/PageAide.jsx");
  const entree = aide.slice(aide.indexOf('"capture-cmd": {'), aide.indexOf('"capture-cmd": {') + 200);
  assert.match(entree, /titre: "Scanner un document",/);
});

test("5. Plus aucun texte visible « Saisie commande » dans les écrans qui y renvoient", () => {
  for (const f of [
    "src/Renovation/CaptureCommandeMobile.jsx",
    "src/Renovation/Navigation.jsx",
    "src/Renovation/RapprochementFactures.jsx",
    "src/Renovation/OngletTicketsCaisse.jsx",
    "src/Renovation/PagePlanningCommandes.jsx",
    "src/Renovation/ticketsCaisseDonnees.js",
    "src/Renovation/PageAide.jsx",
    "src/access.js",
  ]) {
    lire(f).split("\n").forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return; // commentaire
      const code = l.replace(/\s\/\/\s.*$/, "");                               // commentaire en fin de ligne
      assert.ok(!/Saisie commande|Saisie d'une commande/.test(code), `${f}:${i + 1} : ${t.slice(0, 120)}`);
    });
  }
});

test("6. Branché dans le workflow factures-v2 ; entrée au Journal des MAJ", () => {
  const wf = lire(".github/workflows/factures-v2.yml");
  assert.match(wf, /node scripts\/verif-scanner-document\.mjs/);
  assert.match(wf, /'scripts\/verif-scanner-document\.mjs'/);
  const journal = lire("src/Renovation/journalMaj.js");
  assert.match(journal, /\{ id: "capture-cmd", label: "Scanner un document" \}/);
  assert.match(journal, /s'appelle maintenant « Scanner un document »/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
