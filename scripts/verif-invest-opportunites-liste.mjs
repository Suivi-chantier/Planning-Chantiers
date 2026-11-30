#!/usr/bin/env node
// Vérifie la logique pure de la liste des opportunités (tâche 6).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-liste.mjs
import assert from "node:assert/strict";
import {
  ligneOpportunite, chiffresOpportunite, filtrerOpportunites, filtresVides, filtresActifs, trierOpportunites,
  statutsParDefaut, libelleStatut, libelleStrategie, texteEuros, textePourcentage, texteCashflow, texteInteresses, villesDisponibles,
} from "../src/Invest/opportunites/listeOpportunites.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

const verLocatif = { validee_le: "2026-11-01T10:00:00Z", donnees: { resultat: {
  investissement: { investissementGlobal: { valeur: 200000, nature: "calcule" } },
  exploitation: { rentabiliteNette: { valeur: 7.2, nature: "calcule" } },
  financement: { cashflowMensuel: { valeur: 150, nature: "calcule" } },
} } };
const verMarge = { validee_le: "2026-11-02T10:00:00Z", donnees: { indicateurs: {
  investissementGlobal: 350000, margePct: 18.5, rentabiliteNette: 3, cashflowMensuel: { valeur: null, nature: "a_confirmer" },
} } };
const verBrouillon = { validee_le: null, donnees: verLocatif.donnees };

const O = (id, o) => ({ id, reference: `OPP-2026-000${id}`, strategie: "locatif", statut: "validee", consultant_id: null, updated_at: `2026-11-0${id}T08:00:00Z`, ...o });
const lignes = [
  ligneOpportunite(O(1), { bien: { ville: "Villetest", code_postal: "11111" }, version: verLocatif, consultant: { nom: "Alice Test" } }),
  ligneOpportunite(O(2, { strategie: "achat_revente", consultant_id: "c2" }), { bien: { ville: "Bourgfictif", code_postal: "22222" }, version: verMarge, consultant: { nom: "Bob Test" } }),
  ligneOpportunite(O(3, { statut: "en_preparation" }), { bien: { ville: "Villetest" }, version: verBrouillon }),
  ligneOpportunite(O(4, { statut: "archivee" }), { bien: { ville: "Étangtest" }, version: verLocatif }),
  ligneOpportunite(O(5), { bien: null, version: null }),
];
lignes[0].consultantId = "c1";

test("chiffres d'une version validée (résultat du calcul)", () => {
  assert.equal(lignes[0].investissement, 200000);
  assert.equal(lignes[0].rentabilite, 7.2);
  assert.equal(lignes[0].cashflow, 150);
  assert.equal(lignes[0].rentabiliteLibelle, "Rentabilité nette");
});
test("achat-revente : la marge remplace la rentabilité ; cash-flow à confirmer reste null", () => {
  assert.equal(lignes[1].rentabilite, 18.5);
  assert.equal(lignes[1].rentabiliteLibelle, "Marge");
  assert.equal(lignes[1].cashflow, null);
});
test("version non validée ou absente : aucun chiffre (jamais 0)", () => {
  for (const i of [2, 4]) { assert.equal(lignes[i].investissement, null); assert.equal(lignes[i].rentabilite, null); assert.equal(lignes[i].cashflow, null); assert.equal(lignes[i].versionValidee, false); }
  assert.equal(texteEuros(null), "à confirmer");
  assert.equal(textePourcentage(null), "à confirmer");
  assert.equal(texteCashflow(null), "à confirmer");
});
test("un vrai 0 reste un 0", () => {
  const c = chiffresOpportunite({ strategie: "locatif" }, { validee_le: "x", donnees: { indicateurs: { cashflowMensuel: 0 } } });
  assert.equal(c.cashflow, 0);
  assert.equal(texteCashflow(0), "0 €/mois");
});
test("intéressés : « — » quand non disponible, nombre sinon", () => {
  assert.equal(lignes[0].nbInteresses, null);
  assert.equal(texteInteresses(null), "—");
  assert.equal(texteInteresses(0), "0");
});
test("libellés", () => {
  assert.equal(libelleStatut("en_attente_validation"), "En attente de validation");
  assert.equal(libelleStrategie("achat_revente"), "Achat-revente");
  assert.equal(texteEuros(200000), "200 000 €");
});
test("filtre par défaut : tout sauf archivée", () => {
  const ids = filtrerOpportunites(lignes, filtresVides()).map((l) => l.id);
  assert.deepEqual(ids, [1, 2, 3, 5]);
  assert.equal(statutsParDefaut().includes("archivee"), false);
  assert.equal(filtresActifs(filtresVides()), 0);
});
test("statut archivée cochée : elle réapparaît", () => {
  const f = { ...filtresVides(), statuts: [...statutsParDefaut(), "archivee"] };
  assert.equal(filtrerOpportunites(lignes, f).length, 5);
});
test("ville (sans accent ni casse, aussi par code postal)", () => {
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), ville: "VILLETEST" }).map((l) => l.id), [1, 3]);
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), ville: "22222" }).map((l) => l.id), [2]);
});
test("budget : fourchette sur l'investissement ; « à confirmer » exclu", () => {
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), budgetMin: "250000" }).map((l) => l.id), [2]);
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), budgetMax: "250 000" }).map((l) => l.id), [1]);
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), budgetMin: "100000", budgetMax: "400000" }).map((l) => l.id), [1, 2]);
});
test("rentabilité mini, stratégie, consultant", () => {
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), rentabiliteMin: "10" }).map((l) => l.id), [2]);
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), rentabiliteMin: "7,2" }).map((l) => l.id), [1, 2]);
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), strategie: "achat_revente" }).map((l) => l.id), [2]);
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), consultant: "c2" }).map((l) => l.id), [2]);
  assert.deepEqual(filtrerOpportunites(lignes, { ...filtresVides(), consultant: "_aucun" }).map((l) => l.id), [3, 5]);
});
test("tri : valeurs absentes toujours en fin, sens respecté, stable", () => {
  assert.deepEqual(trierOpportunites(lignes, "investissement", "asc").map((l) => l.id).slice(0, 3), [1, 4, 2]);
  assert.deepEqual(trierOpportunites(lignes, "investissement", "desc").map((l) => l.id).slice(0, 3), [2, 1, 4]);
  assert.equal(trierOpportunites(lignes, "investissement", "desc").at(-1).id, 5);
  assert.deepEqual(trierOpportunites(lignes, "majLe", "desc").map((l) => l.id), [5, 4, 3, 2, 1]);
  assert.deepEqual(trierOpportunites(lignes, "ville", "asc").map((l) => l.id).slice(0, 2), [2, 4]);
});
test("villes proposées, sans doublon", () => {
  assert.deepEqual(villesDisponibles(lignes), ["Bourgfictif", "Étangtest", "Villetest"]);
});
test("liste vide : aucune erreur", () => {
  assert.deepEqual(filtrerOpportunites([], filtresVides()), []);
  assert.deepEqual(trierOpportunites([], "majLe", "desc"), []);
});

console.log(`\n${ok} vérifications passées.`);
