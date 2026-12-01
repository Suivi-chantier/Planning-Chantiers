#!/usr/bin/env node
// Vérifie la tâche 20 des Opportunités investisseurs : analyses par consultant, opportunité,
// stratégie, canal de diffusion et période (module pur tableauBordOpportunites.mjs, mêmes
// fonctions que le tableau de bord de la tâche 19). Aucune base réelle, aucune migration.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-analyses.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { ligneOpportunite, trierOpportunites } from "../src/Invest/opportunites/listeOpportunites.mjs";
import { CANAUX_INTERET } from "../src/Invest/opportunites/interets.mjs";
import {
  analyser, calculerTableauBord, texteCellule, donneesBarres, colonnesBarres, DIMENSIONS, COLONNES_ANALYSE, libelleMois,
} from "../src/Invest/opportunites/tableauBordOpportunites.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

const AUJ = "2026-12-01";
const hon = (v) => ({ format: 1, resultat: { investissement: { lignes: [{ cle: "honoraires", valeur: v === undefined ? null : v, nature: v === undefined ? "a_confirmer" : "reel" }] } } });
const ver = (h) => ({ validee_le: "2026-11-01T10:00:00Z", valide_jusquau: null, donnees: hon(h) });
const O = (id, o) => ({ id, reference: `OPP-2026-000${id}`, strategie: "locatif", statut: "en_commercialisation", consultant_id: null, created_at: "2026-11-20T08:00:00Z", updated_at: "2026-11-20T08:00:00Z", ...o });
const lignes = [
  ligneOpportunite(O(1, { consultant_id: "c1" }), { bien: { ville: "Villetest" }, version: ver(4000), consultant: { nom: "Alice Test" } }),
  ligneOpportunite(O(2, { consultant_id: "c1", strategie: "achat_revente", statut: "reservee", created_at: "2026-09-15T08:00:00Z" }), { bien: { ville: "Bourgfictif" }, version: ver(6000), consultant: { nom: "Alice Test" } }),
  ligneOpportunite(O(3, { consultant_id: "c2", strategie: "division", created_at: "2026-11-10T08:00:00Z" }), { bien: { ville: "Villetest" }, version: ver(undefined), consultant: { nom: "Bob Test" } }),
  ligneOpportunite(O(4, { strategie: "patrimonial", statut: "convertie", created_at: "2026-06-01T08:00:00Z" }), { bien: { ville: "Étangtest" }, version: ver(5000) }),
];
const I = (opp, canal, statut, extra = {}) => ({ id: `i-${opp}-${canal}-${statut}`, opportunite_id: opp, canal, statut_commercial: statut, date_interet: "2026-11-25", diffusion_id: null, ...extra });
const interets = [
  I(1, "whatsapp", "nouveau", { diffusion_id: "d1" }), I(1, "whatsapp", "qualifie"), I(1, "email", "converti"),
  I(2, "linkedin", "rendez_vous", { diffusion_id: "d2", date_interet: "2026-09-18" }),
  I(3, "page", "reserve"), I(3, "whatsapp", "perdu"),
  I(4, "groupe", "converti", { date_interet: "2026-06-10" }),
];
const supports = [
  { id: "s1", opportunite_id: 1, diffusable: true, genere_le: "2026-11-21T10:00:00Z" }, { id: "s2", opportunite_id: 1, diffusable: false, genere_le: "2026-11-22T10:00:00Z" },
  { id: "s3", opportunite_id: 2, diffusable: true, genere_le: "2026-09-16T10:00:00Z" }, { id: "s4", opportunite_id: 4, diffusable: true, genere_le: "2026-06-02T10:00:00Z" },
];
const diffusions = [
  { id: "d1", opportunite_id: 1, canal: "whatsapp", diffuse_le: "2026-11-23T12:00:00.000Z" }, { id: "d2", opportunite_id: 2, canal: "linkedin", diffuse_le: "2026-09-20T12:00:00.000Z" },
  { id: "d3", opportunite_id: 1, canal: "email", diffuse_le: "2026-11-24T12:00:00.000Z" },
];
const src = { lignes, interets, supports, diffusions, aujourdhui: AUJ, periode: "tout" };
const ligne = (a, cle) => a.lignes.find((l) => l.cle === cle);
const col = (a, cle) => a.colonnes.find((c) => c.cle === cle);
const somme = (a, c) => a.lignes.reduce((s, l) => s + (typeof l[c] === "number" ? l[c] : 0), 0);

test("1. les cinq analyses existent, avec leurs colonnes", () => {
  assert.deepEqual(Object.keys(DIMENSIONS), ["consultant", "opportunite", "strategie", "canal", "periode"]);
  for (const d of Object.keys(DIMENSIONS)) { const a = analyser({ ...src, dimension: d }); assert.equal(a.dimension, d); assert.equal(a.colonnes, COLONNES_ANALYSE[d]); assert.ok(a.lignes.length > 0, d); }
});

test("2. par consultant : chaque ligne compte ce qui est rattaché au consultant de l'opportunité", () => {
  const a = analyser({ ...src, dimension: "consultant" });
  assert.equal(a.lignes.length, 3);
  const alice = ligne(a, "c1");
  assert.equal(alice.libelle, "Alice Test");
  assert.equal(alice.nouvelles, 2); assert.equal(alice.supports, 3); assert.equal(alice.diffusions, 3);
  assert.equal(alice.interesses, 4); assert.equal(alice.qualifies, 3); assert.equal(alice.rendezVous, 2); assert.equal(alice.reservations, 1); assert.equal(alice.convertis, 1);
  assert.equal(alice.tauxConversion, 25);
  assert.equal(alice.caPotentiel, 10000); assert.equal(alice.caReel, 0, "aucune opportunité convertie : vrai zéro");
  const aucun = ligne(a, "_aucun");
  assert.equal(aucun.libelle, "Consultant non attribué"); assert.equal(aucun.caReel, 5000);
});

test("3. honoraires non confirmés : « à confirmer », jamais 0 (Bob)", () => {
  const a = analyser({ ...src, dimension: "consultant" });
  const bob = ligne(a, "c2");
  assert.equal(bob.caPotentiel, null); assert.equal(bob.raisons.caPotentiel, "a_confirmer");
  assert.equal(texteCellule(bob, col(a, "caPotentiel")), "à confirmer");
  assert.equal(bob.caReel, 0);
});

test("4. même chiffre = même service : la somme des lignes retrouve chaque indicateur du tableau de bord", () => {
  for (const periode of ["tout", "90j", "30j", "annee"]) {
    const tb = calculerTableauBord({ ...src, periode });
    for (const d of ["consultant", "opportunite", "strategie", "periode"]) {
      const a = analyser({ ...src, periode, dimension: d });
      for (const [c, i] of [["interesses", "interesses"], ["qualifies", "qualifies"], ["rendezVous", "rendezVous"], ["reservations", "reservations"], ["convertis", "nouveauxClients"], ["supports", "supports"], ["diffusions", "diffusions"]]) {
        assert.equal(somme(a, c), tb.indicateurs[i].valeur, `${d} / ${c} / ${periode}`);
      }
      if (a.colonnes.some((x) => x.cle === "nouvelles")) assert.equal(somme(a, "nouvelles"), tb.indicateurs.nouvelles.valeur, `${d} / nouvelles / ${periode}`);
    }
    for (const d of ["consultant", "opportunite", "strategie"]) {
      const a = analyser({ ...src, periode, dimension: d });
      assert.equal(somme(a, "caPotentiel"), tb.indicateurs.caPotentiel.valeur, `${d} / caPotentiel`);
      assert.equal(somme(a, "caReel"), tb.indicateurs.caReel.valeur, `${d} / caReel`);
    }
    const c = analyser({ ...src, periode, dimension: "canal" });
    assert.equal(somme(c, "interesses"), tb.indicateurs.interesses.valeur, `canal / interesses / ${periode}`);
    assert.equal(somme(c, "diffusions"), tb.indicateurs.diffusions.valeur, `canal / diffusions / ${periode}`);
  }
});

test("5. par stratégie et par opportunité", () => {
  const s = analyser({ ...src, dimension: "strategie" });
  assert.deepEqual(s.lignes.map((l) => l.libelle).sort(), ["Achat-revente", "Division", "Locatif", "Patrimonial"]);
  assert.equal(ligne(s, "achat_revente").interesses, 1);
  const o = analyser({ ...src, dimension: "opportunite" });
  assert.equal(o.lignes.length, 4);
  assert.equal(ligne(o, 1).libelle, "OPP-2026-0001 · Villetest");
  assert.equal(ligne(o, 1).statut, "En commercialisation");
  assert.equal(ligne(o, 4).statut, "Convertie");
  assert.equal(ligne(o, 3).interesses, 2);
});

test("6. par canal : tous les canaux listés ; « non disponible » quand la donnée n'existe pas, vrai zéro sinon", () => {
  const a = analyser({ ...src, dimension: "canal" });
  assert.deepEqual(a.lignes.map((l) => l.cle).sort(), [...CANAUX_INTERET].sort());
  const wa = ligne(a, "whatsapp");
  assert.equal(wa.diffusions, 1); assert.equal(wa.interesses, 3); assert.equal(wa.interesLies, 1); assert.equal(wa.interesParDiffusion, 3);
  const page = ligne(a, "page");
  assert.equal(page.diffusions, null); assert.equal(texteCellule(page, col(a, "diffusions")), "non disponible");
  assert.equal(texteCellule(page, col(a, "interesParDiffusion")), "non disponible");
  assert.equal(page.interesses, 1);
  const groupe = ligne(a, "groupe");
  assert.equal(groupe.diffusions, 0, "canal lu, aucune diffusion : vrai zéro");
  assert.equal(texteCellule(groupe, col(a, "interesParDiffusion")), "non disponible", "intéressés sans diffusion : rapport non disponible");
  assert.equal(groupe.interesses, 1); assert.equal(groupe.interesLies, 0);
  const salon = ligne(a, "salon");
  assert.equal(salon.interesses, 0); assert.equal(salon.tauxConversion, null); assert.equal(texteCellule(salon, col(a, "tauxConversion")), "—");
});

test("7. par période : un mois par ligne, du plus récent au plus ancien, sans chiffre d'affaires", () => {
  const a = analyser({ ...src, dimension: "periode" });
  assert.deepEqual(a.lignes.map((l) => l.cle), ["2026-11", "2026-09", "2026-06"]);
  assert.equal(a.lignes[0].libelle, "novembre 2026");
  assert.equal(libelleMois("2026-12"), "décembre 2026");
  assert.equal(a.colonnes.some((c) => c.cle === "caPotentiel" || c.cle === "caReel"), false);
  assert.equal(ligne(a, "2026-11").diffusions, 2); assert.equal(ligne(a, "2026-11").nouvelles, 2);
  const trente = analyser({ ...src, dimension: "periode", periode: "30j" });
  assert.deepEqual(trente.lignes.map((l) => l.cle), ["2026-11"], "la période limite les mois");
  assert.ok(a.notes.some((n) => /chiffre d'affaires n'est pas ventilé/.test(n)));
});

test("8. lecture en échec : « — » sur les colonnes concernées, les autres restent lisibles", () => {
  const sans = analyser({ ...src, dimension: "consultant", interets: null });
  const alice = ligne(sans, "c1");
  for (const c of ["interesses", "qualifies", "rendezVous", "reservations", "convertis", "tauxConversion"]) { assert.equal(alice[c], null, c); assert.equal(texteCellule(alice, col(sans, c)), "—", c); }
  assert.equal(alice.supports, 3);
  assert.equal(texteCellule(ligne(analyser({ ...src, dimension: "consultant", supports: null }), "c1"), col(sans, "supports")), "—");
  const versions = analyser({ ...src, dimension: "strategie", versionsLues: false });
  assert.equal(texteCellule(versions.lignes[0], col(versions, "caPotentiel")), "—");
  const canal = analyser({ ...src, dimension: "canal", diffusions: null });
  assert.equal(texteCellule(ligne(canal, "whatsapp"), col(canal, "diffusions")), "—");
  assert.equal(texteCellule(ligne(canal, "page"), col(canal, "diffusions")), "non disponible", "même en échec de lecture, la page n'a pas de diffusion par nature");
  const rien = analyser({ dimension: "consultant", aujourdhui: AUJ });
  assert.equal(rien.lignes.length, 0, "aucune opportunité lue : aucune ligne inventée");
});

test("9. un intérêt dont l'opportunité n'est pas lue n'est pas perdu : ligne « Opportunité non lue »", () => {
  const a = analyser({ ...src, dimension: "consultant", interets: [...interets, I(99, "email", "nouveau")] });
  assert.equal(ligne(a, "_orphelin").libelle, "Opportunité non lue");
  assert.equal(somme(a, "interesses"), interets.length + 1);
});

test("10. barres simples : part du maximum, pas de barre quand la valeur est absente", () => {
  const a = analyser({ ...src, dimension: "canal" });
  const b = donneesBarres(a.lignes, col(a, "diffusions"));
  const parCle = Object.fromEntries(b.map((x) => [x.cle, x]));
  assert.equal(parCle.whatsapp.part, 1); assert.equal(parCle.email.part, 1); assert.equal(parCle.groupe.part, 0);
  assert.equal(parCle.page.part, null); assert.equal(parCle.page.texte, "non disponible");
  const nul = donneesBarres([{ cle: "x", libelle: "X", interesses: 0, raisons: {} }], { cle: "interesses", type: "nombre" });
  assert.equal(nul[0].part, 0, "tout à zéro : pas de division par zéro");
  const a2 = analyser({ ...src, dimension: "opportunite" });
  assert.equal(colonnesBarres(a2.colonnes).some((c) => c.cle === "statut"), false, "la colonne texte n'a pas de barre");
});

test("11. tri : les valeurs absentes vont toujours en fin", () => {
  const a = analyser({ ...src, dimension: "canal" });
  const croissant = trierOpportunites(a.lignes, "diffusions", "asc").map((l) => l.cle);
  assert.equal(croissant[croissant.length - 1], "page");
  const decroissant = trierOpportunites(a.lignes, "diffusions", "desc").map((l) => l.cle);
  assert.equal(decroissant[decroissant.length - 1], "page");
});

test("12. pureté et branchements : pas d'horloge ni de base ; onglet branché ; journal ; workflow", () => {
  const m = lire("src/Invest/opportunites/tableauBordOpportunites.mjs").replace(/\/\/[^\n]*/g, "");
  assert.ok(!/supabase|Date\.now|new Date\(\)|Math\.random|fetch\(/.test(m), "module pur");
  assert.match(lire("src/Invest/opportunites/TableauBordOpportunites.jsx"), /<AnalysesOpportunites[^>]*sources=\{sources\}[^>]*periode=\{periode\}/);
  const jsx = lire("src/Invest/opportunites/AnalysesOpportunites.jsx");
  assert.match(jsx, /analyser\(/); assert.match(jsx, /trierOpportunites/);
  assert.ok(!/from "(recharts|chart\.js|d3)/.test(jsx), "aucune dépendance de graphiques");
  assert.match(lire("src/Renovation/journalMaj.js"), /Invest : les analyses des opportunités/);
  assert.match(lire(".github/workflows/verify-invest-opportunites-analyses.yml"), /verif-invest-opportunites-analyses\.mjs/);
});

console.log(`\n${ok} contrôles réussis`);
