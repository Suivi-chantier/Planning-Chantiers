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
const cf = await import(new URL("../src/chantierFinance.mjs", import.meta.url).href);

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

const C = (id, q, pu, h, extra = {}) => L(id, q, pu, { cout_materiaux_unitaire: pu * 0.3, cout_main_oeuvre_unitaire: pu * 0.3, cout_direct_unitaire: 0, cout_total_unitaire: pu * 0.6, calcul_detail: { heures_unitaires: h }, ...extra });

ok("marge avant / après frais généraux identiques à l'onglet Ouvrages", () => {
  const lignes = [C("a", 4, 100, 0.5), C("b", 2, 250, 1)];
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, lignes, [], { tauxFG: 20 });
  const t = p.totauxDevis(lignes, { tvaPctDefaut: 10, multiOuvrages: [] });
  const fg = cf.margeApresFraisGeneraux(t, p.heuresDevis(lignes), 20);
  assert.equal(x.marge, t.marge); assert.equal(x.tauxMarge, t.tauxMargeReel);
  assert.equal(x.margeFG, fg.marge); assert.equal(x.tauxMargeFG, fg.tauxMarge);
  assert.equal(x.marge, 360); assert.equal(x.margeFG, 280);   // 900 − 540 ; − 4 h × 20 €
  assert.equal(x.margeFGManque, null); assert.equal(r.textePct(40), "40 %");
});

ok("coûts manquants : marge non fiable, jamais un chiffre", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [C("a", 1, 100, 1), L("b", 1, 50)], [], { tauxFG: 20 });
  assert.equal(x.marge, null); assert.equal(x.margeNonFiable, true);
  assert.equal(x.margeFG, null); assert.equal(x.margeFGManque, "marge non fiable");
});

ok("taux de frais généraux inconnu : marge après FG non calculable", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [C("a", 1, 100, 1)], [], { tauxFG: null });
  assert.equal(x.marge, 40); assert.equal(x.margeFG, null); assert.equal(x.margeFGManque, "taux de frais généraux inconnu");
});

ok("lignes sans heures : marge après FG partielle signalée", () => {
  const x = r.resumerCarteChiffrage({ tva_pct: 10 }, [C("a", 1, 100, 1), C("b", 1, 100, null)], [], { tauxFG: 20 });
  assert.notEqual(x.margeFG, null); assert.equal(x.heuresPartielles, true);
});

console.log(`verif-resume-carte-chiffrage : ${n} cas OK`);
