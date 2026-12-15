// Fiche bien : la carte « Clients associés » n'affiche que le client final,
// l'historique des propositions reste complet (cas fictifs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clientFinalDuBien, historiquePropositions, rangProposition } from "../src/Invest/clientFinalBien.mjs";

let n = 0;
const ok = (msg) => { n++; console.log(`  ✓ ${msg}`); };
const P = (id, statut, date, nom = id) => ({ id, statut, date_proposition: date, client: { prenom: "", nom } });

// 1. Cas vide
{
  const r = clientFinalDuBien([]);
  assert.equal(r.final, null); assert.equal(r.aVerifier, false); assert.deepEqual(r.historique, []);
  assert.equal(clientFinalDuBien(undefined).final, null);
  ok("aucune proposition → aucun client final, historique vide");
}
// 2. La plus avancée l'emporte, même plus ancienne
{
  const r = clientFinalDuBien([P("a", "proposé", "2026-12-01"), P("b", "intéressé", "2026-06-01"), P("c", "en analyse", "2026-11-01")]);
  assert.equal(r.final.id, "b");
  ok("« intéressé » ancien l'emporte sur « proposé » récent");
}
// 3. Refusé jamais final
{
  const r = clientFinalDuBien([P("a", "refusé", "2026-12-01"), P("b", "proposé", "2026-01-01")]);
  assert.equal(r.final.id, "b");
  const r2 = clientFinalDuBien([P("a", "refusé", "2026-12-01")]);
  assert.equal(r2.final, null); assert.equal(r2.historique.length, 1);
  ok("une proposition refusée n'est jamais client final, mais reste dans l'historique");
}
// 4. Plusieurs « offre en cours » → plus récente + doute visible
{
  const r = clientFinalDuBien([P("t", "offre en cours", "2026-07-13"), P("l", "offre en cours", "2026-12-15"), P("w", "refusé", "2026-07-13")]);
  assert.equal(r.final.id, "l"); assert.equal(r.aVerifier, true); assert.deepEqual(r.concurrents.map(c => c.id), ["t"]);
  ok("deux « offre en cours » → la plus récente affichée, signalée « à vérifier »");
}
// 5. Égalité hors offre : plus récente, pas d'alerte
{
  const r = clientFinalDuBien([P("a", "proposé", "2026-05-26"), P("b", "proposé", "2026-06-22")]);
  assert.equal(r.final.id, "b"); assert.equal(r.aVerifier, false);
  ok("égalité « proposé » → la plus récente, sans alerte");
}
// 6. Historique complet, trié, sans modifier l'entrée
{
  const entree = [P("a", "proposé", "2026-01-01"), P("b", "refusé", "2026-03-01"), P("c", "intéressé", "2026-02-01")];
  const copie = JSON.stringify(entree);
  assert.deepEqual(historiquePropositions(entree).map(p => p.id), ["b", "c", "a"]);
  assert.equal(JSON.stringify(entree), copie);
  assert.equal(rangProposition({ statut: "Offre en cours" }), 4); assert.equal(rangProposition({ statut: "inconnu" }), 0);
  ok("historique : toutes les propositions, plus récente d'abord, entrée non modifiée");
}
// 7. Câblage écran
{
  const src = readFileSync(new URL("../src/Invest/Biens.jsx", import.meta.url), "utf8");
  assert.match(src, /clientFinalDuBien\(props\)/);
  assert.match(src, /Historique des propositions \(/);
  const etat = src.indexOf("const [historiquePropsOuvert");
  const retour = src.indexOf('if (!bien) return <div style={{ textAlign:"center", padding:"60px"');
  assert.ok(etat > 0 && retour > 0 && etat < retour, "l'état de l'historique est déclaré avant le retour anticipé");
  const journal = readFileSync(new URL("../src/Renovation/journalMaj.js", import.meta.url), "utf8");
  assert.match(journal, /client final/i);
  ok("fiche bien branchée sur le module, historique repliable, entrée au Journal des MAJ");
}
console.log(`\nClient final du bien : ${n} vérifications OK`);
