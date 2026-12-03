// Vérifie l'étape unique « À relancer » + compteur (module pur + branchements de Prospection.jsx).
// Les prospects ci-dessous sont des exemples issus des tests, données fictives.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as R from "../src/Invest/prospectionRelances.mjs";

let n = 0;
const ok = (nom, f) => { f(); n++; console.log("ok -", nom); };

ok("le compteur garde l'information actuelle : relance=1re, relance_1=2e, relance_2=3e", () => {
  assert.equal(R.libelleCompteur("relance"), "1re relance");
  assert.equal(R.libelleCompteur("relance_1"), "2e relance");
  assert.equal(R.libelleCompteur("relance_2"), "3e relance");
  assert.equal(R.libelleCompteur("rdv"), "");
  assert.equal(R.compteurRelance("nouveau"), 0);
});

ok("les trois valeurs stockées tombent dans une seule étape d'affichage", () => {
  for (const s of ["relance", "relance_1", "relance_2"]) assert.equal(R.etapeAffichage(s), "relance");
  for (const s of ["nouveau", "contact", "rdv", "proposition", "signe", "perdu"]) assert.equal(R.etapeAffichage(s), s);
});

ok("comptes avant / après identiques par étape (exemple fictif)", () => {
  const prospects = ["nouveau", "relance", "relance", "relance_1", "relance_2", "relance_2", "relance_2", "rdv", "signe", "perdu"].map((statut) => ({ statut }));
  const avant = (id) => prospects.filter((p) => p.statut === id).length;
  const apres = (id) => prospects.filter((p) => R.etapeAffichage(p.statut) === id).length;
  assert.equal(apres("relance"), avant("relance") + avant("relance_1") + avant("relance_2"));
  for (const id of ["nouveau", "rdv", "signe", "perdu"]) assert.equal(apres(id), avant(id));
  assert.equal(prospects.filter((p) => R.troisiemeRelance(p.statut)).length, avant("relance_2"));
  assert.equal(prospects.filter((p) => R.estEnRelance(p.statut)).length, 6);
});

ok("changer d'étape ne perd pas le compteur ; le compteur se règle sans réécrire d'autre donnée", () => {
  assert.equal(R.statutCible("relance_2", "relance"), "relance_2");
  assert.equal(R.statutCible("contact", "relance"), "relance");
  assert.equal(R.statutCible("relance_1", "rdv"), "rdv");
  assert.equal(R.statutPourCompteur(2), "relance_1");
  assert.equal(R.statutPourCompteur(4), null);
});

ok("tri : étape puis compteur", () => {
  const ordre = ["nouveau", "contact", "relance", "rdv"];
  assert.ok(R.rangTri("relance", ordre) < R.rangTri("relance_1", ordre));
  assert.ok(R.rangTri("relance_2", ordre) < R.rangTri("rdv", ordre));
});

ok("Prospection.jsx : étape unique, compteur sur carte et fiche, score et alerte portés par le compteur", () => {
  const jsx = fs.readFileSync(new URL("../src/Invest/Prospection.jsx", import.meta.url), "utf8");
  assert.ok(jsx.includes('id: "relance", label: "À relancer"'));
  assert.ok(!jsx.includes('id: "relance_1"') && !jsx.includes('id: "relance_2"'));
  assert.match(jsx, /troisiemeRelance\(p\.statut\) && !p\.date_rdv/);
  assert.match(jsx, /relance2 = prospects\.filter\(\(p\) => troisiemeRelance/);
  assert.match(jsx, /data-compteur-relances/);
  assert.match(jsx, /libelleStatut\(p\.statut, statut\.label\)/);
  assert.match(jsx, /etapeAffichage\(p\.statut\) === s\.id/);
  // l'import et le collage gardent les trois valeurs stockées
  assert.match(jsx, /normalized\.statut = "relance_2"/);
  assert.match(jsx, /normalized\.statut = "relance_1"/);
});

console.log(`${n} contrôles OK`);
