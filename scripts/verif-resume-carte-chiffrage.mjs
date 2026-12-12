#!/usr/bin/env node
// Vérifie le résumé affiché sur la carte d'un chiffrage (liste de gauche) :
// src/Renovation/resumeCarteChiffrage.mjs. Données fictives (fixtures).
//   node scripts/verif-resume-carte-chiffrage.mjs
// Garanties : mêmes totaux que totauxDevis (pas de recalcul parallèle),
// taux / coefficient lus sur les lignes, impossibilités visibles (pas de
// ligne chiffrée, TVA manquante, ligne sans prix, multi-ouvrages non chargés).
import assert from "node:assert/strict";

const r = await import(new URL("../src/Renovation/resumeCarteChiffrage.mjs", import.meta.url).href);
const p = await import(new URL("../src/Renovation/chiffragePricing.mjs", import.meta.url).href);

let n = 0;
const ok = (nom, fn) => { fn(); n++; console.log(`  ✓ ${nom}`); };

const L = (id, q, pu, extra = {}) => ({ id, projet_id: "P1", quantite: q, prix_unitaire: pu, taux_horaire_vente: 80, coef_vente: 1.5, ...extra });

ok("chiffrage sans ligne : vide, aucun montant", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, []);
  assert.equal(x.vide, true); assert.equal(x.ht, null); assert.equal(x.ttc, null);
  assert.equal(r.texteTaux(x.taux), "—"); assert.equal(r.texteCoefficient(x.coefficient), "—");
});

ok("lignes sans prix seulement : vide (jamais 0 €)", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [L("a", 2, null)]);
  assert.equal(x.vide, true); assert.equal(x.ht, null);
});

ok("totaux identiques à totauxDevis", () => {
  const lignes = [L("a", 6, 31.88), L("b", 2, 24.4, { tva_pct: 20 }), L("c", 1, 100)];
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, lignes, []);
  const t = p.totauxDevis(lignes, { tvaPctDefaut: 10, multiOuvrages: [] });
  assert.equal(x.ht, t.venteHT); assert.equal(x.ttc, t.ttc);
  assert.equal(r.texteMontant(x.ht), "340,08 €");
});

ok("multi-ouvrage : ajustement compté une fois, comme la page", () => {
  const lignes = [L("a", 6, 31.88, { multi_ouvrage_id: "M1" }), L("b", 2, 24.4, { multi_ouvrage_id: "M1" })];
  const multis = [{ id: "M1", projet_id: "P1", principal_ligne_id: "a", ajustement_ht: 10 }];
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, lignes, multis);
  assert.equal(x.ht, p.totauxDevis(lignes, { tvaPctDefaut: 10, multiOuvrages: multis }).venteHT);
  assert.equal(x.ht, 250.08);
});

ok("multi-ouvrages non chargés : total indisponible, pas un faux total", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [L("a", 1, 10, { multi_ouvrage_id: "M1" })], null);
  assert.equal(x.multisIndisponibles, true); assert.equal(x.ht, null);
});

ok("TVA non choisie : pas de TTC", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: null }, [L("a", 1, 100)]);
  assert.equal(x.ttc, null); assert.equal(x.tvaManquante, true); assert.equal(x.ht, 100);
});

ok("ligne sans prix parmi d'autres : HT incomplet", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [L("a", 1, 100), L("b", 1, null)]);
  assert.equal(x.htIncomplet, true); assert.equal(x.ht, 100);
});

ok("taux et coefficient uniques", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [L("a", 1, 100), L("b", 1, 50)]);
  assert.equal(r.texteTaux(x.taux), "80 €/h"); assert.equal(r.texteCoefficient(x.coefficient), "1,50");
});

ok("taux et coefficient variables : fourchette", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [L("a", 1, 100), L("b", 1, 50, { taux_horaire_vente: 70, coef_vente: 1.675 })]);
  assert.equal(r.texteTaux(x.taux), "70 à 80 €/h"); assert.equal(r.texteCoefficient(x.coefficient), "1,50 à 1,675");
});

ok("ligne non chiffrée ignorée pour le taux", () => {
  const x = r.resumerValeursLignes([L("a", 1, 100), L("b", 1, null, { taux_horaire_vente: 50 })], "taux_horaire_vente");
  assert.equal(x.etat, "unique"); assert.equal(x.valeur, 80);
});

ok("grouperParProjet", () => {
  const m = r.grouperParProjet([{ projet_id: 1 }, { projet_id: "1" }, { projet_id: 2 }, { projet_id: null }]);
  assert.equal(m.get("1").length, 2); assert.equal(m.get("2").length, 1); assert.equal(m.size, 2);
});

console.log(`verif-resume-carte-chiffrage : ${n} cas OK`);
