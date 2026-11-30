// Exemples issus des tests, données fictives.
import test from "node:test";
import assert from "node:assert/strict";
import { classerFrais, classerFraisDetail, normaliserLibelleFrais, planAffectationFrais, estAffectationAuto } from "../src/Renovation/classementFrais.mjs";

const REXEL = { "P.F.A.": "frais_generaux" };
const PARTEDIS = { "FRAIS FACTURATION": "frais_generaux", "PORT": "chantier_bl" };
const ZOLPAN = { "FFVDF": "frais_generaux" };

test("normalisation : sans casse, accents ni points", () => {
  assert.equal(normaliserLibelleFrais("P.F.A."), "PFA");
  assert.equal(normaliserLibelleFrais("  Pénalité de retard "), "PENALITE DE RETARD");
  assert.equal(normaliserLibelleFrais("PORT/BON DE LIV."), "PORT BON DE LIV");
});

test("règles fournisseur", () => {
  assert.equal(classerFrais("P.F.A.", REXEL), "frais_generaux");
  assert.equal(classerFrais("p.f.a", REXEL), "frais_generaux");
  assert.equal(classerFrais("Frais facturation", PARTEDIS), "frais_generaux");
  assert.equal(classerFrais("Part. frais port", PARTEDIS), "chantier_bl");
  assert.equal(classerFrais("FFVDF FRAIS DE FACTURATION AFFAIRE VDF", ZOLPAN), "frais_generaux");
  const d = classerFraisDetail("FFVDF FRAIS DE FACTURATION AFFAIRE VDF", ZOLPAN);
  assert.equal(d.source, "fournisseur");
  assert.equal(d.cle, "FFVDF");
});

test("la règle fournisseur l'emporte sur le repli générique", () => {
  assert.equal(classerFrais("Frais de port", { "FRAIS DE PORT": "frais_generaux" }), "frais_generaux");
  assert.equal(classerFrais("Frais de port", {}), "chantier_bl");
});

test("une clé ne correspond qu'à des mots entiers", () => {
  assert.equal(classerFrais("Transporteur express", { "PORT": "chantier_bl" }), "a_affecter");
});

test("valeur de règle inconnue ignorée", () => {
  assert.equal(classerFrais("Energ.", { "ENERG": "n_importe_quoi" }), "a_affecter");
});

test("repli générique", () => {
  assert.equal(classerFrais("P.F.A."), "frais_generaux");
  assert.equal(classerFrais("Frais facturation"), "frais_generaux");
  assert.equal(classerFrais("FFVDF FRAIS DE FACTURATION AFFAIRE VDF"), "frais_generaux");
  assert.equal(classerFrais("Participation forfaitaire aux frais"), "frais_generaux");
  assert.equal(classerFrais("Frais de dossier"), "frais_generaux");
  assert.equal(classerFrais("Frais de relance"), "frais_generaux");
  assert.equal(classerFrais("Pénalités de retard"), "frais_generaux");
  assert.equal(classerFrais("Escompte"), "frais_generaux");
  assert.equal(classerFrais("Participation frais de port"), "chantier_bl");
  assert.equal(classerFrais("Frais de livraison chantier"), "chantier_bl");
  assert.equal(classerFrais("Emballage"), "chantier_bl");
  assert.equal(classerFrais("Energ."), "a_affecter");
  assert.equal(classerFrais("Contribution XYZ"), "a_affecter");
  assert.equal(classerFrais(""), "a_affecter");
  assert.equal(classerFrais(null), "a_affecter");
});

test("libellé mêlant livraison et facturation : à affecter", () => {
  assert.equal(classerFrais("Frais de port et de facturation"), "a_affecter");
});

test("plan d'affectation automatique", () => {
  const frais = [
    { id: "a", libelle: "P.F.A." },
    { id: "b", libelle: "Participation frais de port" },
    { id: "c", libelle: "Energ." },
    { id: "d", libelle: "Frais facturation", justification: "déjà choisi par l'utilisateur" },
  ];
  const plan = planAffectationFrais({ frais, reglesFrais: REXEL, fournisseurNom: "FOURNISSEUR TEST", chantiersBl: ["ch-1", "ch-1"] });
  assert.deepEqual(plan.map(p => [p.id, p.action, p.chantier]), [["a", "frais_generaux", undefined], ["b", "chantier", "ch-1"]]);
  assert.match(plan[0].justification, /^Affecté automatiquement : .*règle fournisseur FOURNISSEUR TEST « P\.F\.A\. »/);
  assert.ok(plan.every(p => p.justification.length >= 12));
  assert.ok(estAffectationAuto(plan[1].justification));
  assert.ok(!estAffectationAuto("Frais de facturation du compte fournisseur"));
});

test("port avec plusieurs chantiers ou aucun : rien d'automatique", () => {
  const frais = [{ id: "b", libelle: "Frais de port" }];
  assert.deepEqual(planAffectationFrais({ frais, chantiersBl: ["ch-1", "ch-2"] }), []);
  assert.deepEqual(planAffectationFrais({ frais, chantiersBl: [] }), []);
});
