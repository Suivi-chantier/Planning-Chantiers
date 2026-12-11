#!/usr/bin/env node
// Vérifie la tâche 19 des Opportunités investisseurs : tableau de bord commercial
// (module pur tableauBordOpportunites.mjs). Aucune base réelle, aucune migration.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-tableau-bord.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { ligneOpportunite, honorairesVersion } from "../src/Invest/opportunites/listeOpportunites.mjs";
import { simulationsDuBien, construireSource } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import {
  calculerTableauBord, debutPeriode, dansPeriode, sommeHonoraires, texteIndicateur, versionValable, PERIODES, ORDRE_INDICATEURS,
} from "../src/Invest/opportunites/tableauBordOpportunites.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

const AUJ = "2026-12-01";
const hon = (v) => ({ format: 1, resultat: { investissement: { lignes: [{ cle: "prixAcquisition", valeur: 1, nature: "reel" }, v === undefined ? { cle: "honoraires", valeur: null, nature: "a_confirmer" } : { cle: "honoraires", valeur: v, nature: "reel" }] } } });
const ver = (honoraires, extra = {}) => ({ validee_le: "2026-11-01T10:00:00Z", valide_jusquau: null, donnees: hon(honoraires), ...extra });
const O = (id, o) => ({ id, reference: `OPP-2026-000${id}`, strategie: "locatif", statut: "en_commercialisation", consultant_id: null, created_at: "2026-11-20T08:00:00Z", updated_at: "2026-11-20T08:00:00Z", ...o });
const lignes = [
  ligneOpportunite(O(1), { version: ver(4000) }),                                           // commercialisable, 4 000
  ligneOpportunite(O(2, { statut: "reservee", created_at: "2026-09-15T08:00:00Z" }), { version: ver(6000) }), // réservée, 6 000
  ligneOpportunite(O(3, { created_at: "2026-02-01T08:00:00Z" }), { version: ver(undefined) }), // commercialisation, honoraires à confirmer
  ligneOpportunite(O(4, { statut: "convertie", created_at: "2025-06-01T08:00:00Z" }), { version: ver(5000) }), // convertie
  ligneOpportunite(O(5, { statut: "en_preparation" }), { version: { ...ver(9000), validee_le: null } }), // brouillon
  ligneOpportunite(O(6, { statut: "en_commercialisation" }), { version: ver(1000, { valide_jusquau: "2026-11-30" }) }), // version expirée
];
const I = (statut, date = "2026-11-25", extra = {}) => ({ id: `i${Math.random()}`, opportunite_id: 1, statut_commercial: statut, date_interet: date, canal: "whatsapp", ...extra });
const interets = [I("nouveau"), I("qualifie"), I("rendez_vous"), I("reserve"), I("converti"), I("perdu"), I("converti", "2026-01-10")];
const supports = [
  { id: "s1", diffusable: true, genere_le: "2026-11-21T10:00:00Z" }, { id: "s2", diffusable: false, genere_le: "2026-11-22T10:00:00Z" },
  { id: "s3", diffusable: true, genere_le: "2026-03-01T10:00:00Z" },
];
const diffusions = [{ id: "d1", diffuse_le: "2026-11-23T12:00:00.000Z", canal: "whatsapp" }, { id: "d2", diffuse_le: "2026-02-01T12:00:00.000Z", canal: "email" }];
const src = { lignes, interets, supports, diffusions, aujourdhui: AUJ };
const v = (t, c) => t.indicateurs[c].valeur;

test("1. période : bornes de 30 j, 90 j, année, tout", () => {
  assert.equal(debutPeriode("30j", AUJ), "2026-11-01");
  assert.equal(debutPeriode("90j", AUJ), "2026-09-02");
  assert.equal(debutPeriode("annee", AUJ), "2026-01-01");
  assert.equal(debutPeriode("tout", AUJ), null);
  assert.equal(dansPeriode("2026-11-01T00:00:00Z", "2026-11-01"), true, "borne incluse");
  assert.equal(dansPeriode("2026-10-31", "2026-11-01"), false);
  assert.equal(dansPeriode(null, "2026-11-01"), false, "date absente : hors période bornée");
  assert.equal(dansPeriode(null, null), true);
  assert.deepEqual(Object.keys(PERIODES), ["30j", "90j", "annee", "tout"]);
});

test("2. commercialisables : en commercialisation, version validée ET non expirée", () => {
  assert.equal(v(calculerTableauBord(src), "commercialisables"), 2, "1 et 3 ; 6 est expirée ; 5 est un brouillon");
  assert.equal(versionValable(lignes[5], AUJ), false);
  assert.equal(versionValable(lignes[5], "2026-11-30"), true, "valable le dernier jour");
  assert.equal(v(calculerTableauBord({ ...src, periode: "30j" }), "commercialisables"), 2, "état : indépendant de la période");
});

test("3. nouvelles opportunités : créées dans la période", () => {
  assert.equal(v(calculerTableauBord({ ...src, periode: "30j" }), "nouvelles"), 3); // 1, 5 et 6 (novembre)
  assert.equal(v(calculerTableauBord({ ...src, periode: "90j" }), "nouvelles"), 4); // + 2 (septembre)
  assert.equal(v(calculerTableauBord({ ...src, periode: "annee" }), "nouvelles"), 5); // + 3 (février) ; 4 est de 2025
  assert.equal(v(calculerTableauBord({ ...src, periode: "tout" }), "nouvelles"), 6);
});

test("4. supports : diffusables et brouillons, comme la section Diffusions", () => {
  const t = calculerTableauBord({ ...src, periode: "30j" });
  assert.equal(v(t, "supports"), 2);
  assert.match(t.indicateurs.supports.detail, /1 diffusable · 1 brouillon/);
  assert.equal(v(calculerTableauBord({ ...src, periode: "tout" }), "supports"), 3);
  assert.equal(v(calculerTableauBord({ ...src, periode: "30j" }), "diffusions"), 1);
  assert.equal(v(calculerTableauBord({ ...src, periode: "tout" }), "diffusions"), 2);
});

test("5. entonnoir des intéressés : cumulatif, « perdu » dans aucune étape", () => {
  const t = calculerTableauBord({ ...src, periode: "30j" }); // 6 intérêts de novembre
  assert.equal(v(t, "interesses"), 6);
  assert.equal(v(t, "qualifies"), 4);
  assert.equal(v(t, "rendezVous"), 3);
  assert.equal(v(t, "reservations"), 2);
  assert.equal(v(t, "nouveauxClients"), 1);
  assert.equal(v(calculerTableauBord({ ...src, periode: "tout" }), "interesses"), 7);
  assert.equal(v(calculerTableauBord({ ...src, periode: "tout" }), "nouveauxClients"), 2);
});

test("6. taux de conversion = convertis ÷ intéressés ; sans intéressé : « — », pas 0 %", () => {
  const t = calculerTableauBord({ ...src, periode: "30j" });
  assert.ok(Math.abs(v(t, "tauxConversion") - (1 / 6) * 100) < 1e-9);
  assert.equal(texteIndicateur(t.indicateurs.tauxConversion), "16,7 %");
  const vide = calculerTableauBord({ ...src, interets: [] });
  assert.equal(v(vide, "tauxConversion"), null);
  assert.equal(texteIndicateur(vide.indicateurs.tauxConversion), "—");
  assert.equal(v(vide, "interesses"), 0, "un vrai zéro d'intéressés reste 0");
  assert.equal(texteIndicateur(vide.indicateurs.interesses), "0");
});

test("7. chiffre d'affaires potentiel : honoraires des versions validées, opportunités sans honoraires non comptées et signalées", () => {
  const t = calculerTableauBord(src);
  // en commercialisation ou réservées : 1 (4 000), 2 (6 000), 3 (à confirmer), 6 (version expirée mais validée : 1 000)
  assert.equal(v(t, "caPotentiel"), 4000 + 6000 + 1000);
  assert.match(t.indicateurs.caPotentiel.detail, /dont 1 opportunité sans honoraires confirmés/);
  assert.equal(texteIndicateur(t.indicateurs.caPotentiel), "11 000 €");
  assert.equal(v(calculerTableauBord({ ...src, periode: "30j" }), "caPotentiel"), 11000, "état : indépendant de la période");
});

test("8. chiffre d'affaires réel : opportunités converties ; brouillon jamais compté", () => {
  assert.equal(v(calculerTableauBord(src), "caReel"), 5000);
  assert.equal(honorairesVersion(hon(9000)), 9000);
  assert.equal(lignes[4].honoraires, null, "version non validée : aucun chiffre");
});

test("9. honoraires absents : « à confirmer », jamais 0", () => {
  const seule = [ligneOpportunite(O(3), { version: ver(undefined) })];
  const t = calculerTableauBord({ ...src, lignes: seule });
  assert.equal(v(t, "caPotentiel"), null);
  assert.equal(texteIndicateur(t.indicateurs.caPotentiel), "à confirmer");
  assert.equal(sommeHonoraires([]).valeur, 0, "aucune opportunité : vrai zéro");
  assert.equal(texteIndicateur(calculerTableauBord({ ...src, lignes: [] }).indicateurs.caPotentiel), "0 €");
  assert.equal(honorairesVersion({ indicateurs: { honoraires: { valeur: null, nature: "a_confirmer" } } }), null);
  assert.equal(honorairesVersion({ indicateurs: { honoraires: 2500 } }), 2500);
  assert.equal(honorairesVersion({ format: 1, resultat: { investissement: { lignes: [] } } }), null);
});

test("9b. règle de Matthieu (01/12/2026) : un 0 venu de la SIMULATION = à confirmer ; un 0 SAISI dans l'opportunité = vrai 0 (chaîne réelle : simulation → source → ligne → tableau de bord)", () => {
  // Simulation fictive dont le champ honoraires vaut `h` (0 = laissé à 0 dans le Simulateur).
  const bien = (h) => ({ id: "b", ville: "Exempleville", visite_data: { simulateur_active_id: "s", simulateurs: [{ id: "s", nom: "Base", donnees: {
    inputs: { prixAffiche: 200000, prixNegocie: 190000, budgetTravaux: 50000, tauxNotaire: 0.08, surface: 80, honoraires: h, enedis: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
    selects: { selectedScenario: 1 }, lots: [{ type: "T2", loyer: 600 }] } }] } });
  const ligneDe = (h, saisies = {}) => {
    const b = bien(h);
    const donnees = construireSource({ bien: b, simulation: simulationsDuBien(b)[0], strategie: "locatif", saisies }).donnees;
    return ligneOpportunite(O(7), { version: { validee_le: "2026-11-01T10:00:00Z", valide_jusquau: null, donnees } });
  };
  const caPotentiel = (l) => calculerTableauBord({ ...src, lignes: [l] }).indicateurs.caPotentiel;
  // 0 venu de la simulation, rien saisi : à confirmer (pas un vrai 0, pas un euro).
  const simu0 = ligneDe(0);
  assert.equal(simu0.honoraires, null);
  assert.equal(texteIndicateur(caPotentiel(simu0)), "à confirmer");
  // 0 SAISI explicitement dans l'opportunité (même quand la simulation vaut 0) : vrai 0, compté, non signalé « à confirmer ».
  for (const saisi of ["0", 0]) {
    const l = ligneDe(0, { honoraires: saisi });
    assert.equal(l.honoraires, 0, `0 saisi (${typeof saisi}) = vrai 0`);
    assert.equal(caPotentiel(l).valeur, 0);
    assert.equal(texteIndicateur(caPotentiel(l)), "0 €");
    assert.doesNotMatch(caPotentiel(l).detail || "", /à confirmer|sans honoraires confirmés/);
  }
  // Un montant saisi l'emporte sur la simulation ; un montant de simulation non nul reste valable.
  assert.equal(ligneDe(0, { honoraires: "4000" }).honoraires, 4000);
  assert.equal(ligneDe(5000).honoraires, 5000);
  // Mélange : un vrai 0 (saisi) est compté, une opportunité à 0 de simulation est signalée à part.
  const t = calculerTableauBord({ ...src, lignes: [ligneDe(0, { honoraires: "0" }), ligneDe(0), ligneDe(5000)] });
  assert.equal(t.indicateurs.caPotentiel.valeur, 5000);
  assert.match(t.indicateurs.caPotentiel.detail, /dont 1 opportunité sans honoraires confirmés/);
});

test("10. lecture en échec : « — » pour chaque chiffre concerné, jamais 0", () => {
  const sans = (cle) => calculerTableauBord({ ...src, [cle]: null });
  for (const c of ["commercialisables", "nouvelles", "caPotentiel", "caReel"]) { assert.equal(texteIndicateur(sans("lignes").indicateurs[c]), "—", c); assert.equal(v(sans("lignes"), c), null); }
  for (const c of ["interesses", "qualifies", "rendezVous", "reservations", "nouveauxClients", "tauxConversion"]) assert.equal(texteIndicateur(sans("interets").indicateurs[c]), "—", c);
  assert.equal(texteIndicateur(sans("supports").indicateurs.supports), "—");
  assert.equal(texteIndicateur(sans("diffusions").indicateurs.diffusions), "—");
  assert.equal(texteIndicateur(sans("demandes").indicateurs.demandes), "—", "demandes non lues : « — », jamais 0");
  // les autres chiffres restent disponibles
  assert.equal(v(sans("diffusions"), "supports"), 2);
  assert.notEqual(v(sans("interets"), "nouvelles"), null);
  const versions = calculerTableauBord({ ...src, versionsLues: false });
  assert.equal(texteIndicateur(versions.indicateurs.commercialisables), "—");
  assert.equal(texteIndicateur(versions.indicateurs.caPotentiel), "—");
  const tout = calculerTableauBord({});
  for (const c of ORDRE_INDICATEURS) assert.equal(texteIndicateur(tout.indicateurs[c]), "—", c);
});

test("11. les treize indicateurs sont présents, avec une explication (« Demandes reçues » ajouté par la tâche 9 réseaux)", () => {
  const t = calculerTableauBord(src);
  assert.equal(ORDRE_INDICATEURS.length, 13);
  assert.ok(ORDRE_INDICATEURS.includes("demandes"));
  for (const c of ORDRE_INDICATEURS) { assert.ok(t.indicateurs[c], c); assert.ok(t.indicateurs[c].explication.length > 10, c); }
});

test("12. pureté et branchements : pas d'horloge ni de base dans le module ; liste et tableau de bord lisent par la même fonction ; journal ; workflow", () => {
  const m = lire("src/Invest/opportunites/tableauBordOpportunites.mjs").replace(/\/\/[^\n]*/g, "");
  assert.ok(!/supabase|Date\.now|new Date\(\)|Math\.random|fetch\(/.test(m), "module pur");
  assert.equal(lire("src/Invest/opportunites/tableauBordOpportunites.js").trim(), 'export * from "./tableauBordOpportunites.mjs";');
  assert.match(lire("src/Invest/opportunites/Opportunites.jsx"), /chargerLignesOpportunites/);
  assert.match(lire("src/Invest/opportunites/tableauBordSupabase.js"), /chargerLignesOpportunites/);
  assert.match(lire("src/Invest/opportunites/Opportunites.jsx"), /<TableauBordOpportunites/);
  assert.match(lire("src/Invest/opportunites/Opportunites.jsx"), /Tableau de bord/);
  assert.match(lire("src/Renovation/journalMaj.js"), /Invest : le tableau de bord des opportunités/);
  assert.match(lire(".github/workflows/verify-invest-opportunites-tableau-bord.yml"), /verif-invest-opportunites-tableau-bord\.mjs/);
});

console.log(`\n${ok} contrôles réussis`);
