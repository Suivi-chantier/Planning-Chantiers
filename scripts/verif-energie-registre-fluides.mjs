#!/usr/bin/env node
// Pôle Énergie, tâche 3.5 — registre et déclaration annuelle des fluides
// frigorigènes. docs/projets/pole-energie.md.
//
//   node scripts/verif-energie-registre-fluides.mjs
//
// Contrôles (aucun réseau, aucune base ; DONNÉES FICTIVES générées ici,
// exemple issu des tests ; aucun nom de chantier, de client ni de bouteille réels) :
//   1. module pur registreFluides.mjs : sans Supabase ni horloge, façade .js,
//      réutilise bilanBouteille de stockBouteilles.mjs (aucun recalcul des pesées) ;
//   2. cumuls d'une année : achetés (bouteilles neuves entrées), chargés
//      (sorties de bouteilles neuves), récupérés (bouteilles de récupération),
//      rendus au fournisseur, stock au 31/12 ; une sortie compte pour l'année
//      de son départ, le bilan neuf tombe juste ;
//   3. donnée manquante → cumul « partiel » / « non calculable » avec la liste
//      des bouteilles en cause, jamais 0 ; bouteille sortie au 31/12 non revenue ;
//   4. interventions déclarant des kg sans sortie rattachée : « à rapprocher »,
//      non additionnées ; année non valide refusée ;
//   5. export CSV : synthèse, cumul partiel jamais en nombre nu, détail, manques ;
//   6. branchement : section de la page « Stock fluides » (aucune nouvelle page),
//      aucune migration, journal des mises à jour.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  registreAnnuel, registreVersCsv, anneesDisponibles, lireAnnee, celluleCumul, nomFichierRegistre, QUANTITES_REGISTRE, SOURCE_REGISTRE,
} from "../src/Energie/registreFluides.mjs";
import { PAGES_ENERGIE } from "../src/Energie/pagesEnergie.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:"'])\/\/.*$/, "$1")).join("\n");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── Données fictives ───────────────────────────────────────────────────────
const B = (o) => ({ fluide: "R32", fournisseur: "FOURNISSEUR FICTIF", type: "neuve", tare_kg: 5, poids_entree_kg: 15, date_entree: "2025-03-01", ...o });
let n = 0;
const M = (bouteille_id, type, date_mouvement, poids_kg, o = {}) => ({ id: `m${++n}`, bouteille_id, type, date_mouvement, poids_kg, created_at: `${date_mouvement}T08:${String(n).padStart(2, "0")}:00Z`, ...o });
const BOUTEILLES = [
  B({ id: "neuve-1", numero: "FICTIF-N1" }),                                                   // 10 kg achetés en 2025
  B({ id: "recup-1", numero: "FICTIF-R1", type: "recuperation", tare_kg: 6, poids_entree_kg: 6, date_entree: "2025-01-10" }),
  B({ id: "neuve-sans-tare", numero: "FICTIF-N2", fluide: "R410A", tare_kg: null, poids_entree_kg: 12, date_entree: "2025-02-01" }),
  B({ id: "neuve-2024", numero: "FICTIF-N0", date_entree: "2024-06-01", poids_entree_kg: 9 }),  // 4 kg, achetée l'année d'avant
  B({ id: "rendue-2024", numero: "FICTIF-OLD", date_entree: "2024-01-01" }),
  B({ id: "neuve-2026", numero: "FICTIF-N9", date_entree: "2026-01-05" }),
];
const MOUVEMENTS = [
  M("neuve-1", "sortie", "2025-04-01", 15, { chantier_id: "CH-FICTIF" }),
  M("neuve-1", "retour", "2025-04-02", 13),                                     // 2 kg chargés
  M("neuve-1", "sortie", "2025-12-30", 13, { chantier_id: "CH-FICTIF", intervention_id: "int-liee" }),
  M("neuve-1", "retour", "2026-01-03", 12.5),                                   // 0,5 kg chargés en 2025 (départ), retour en 2026
  M("recup-1", "sortie", "2025-05-01", 6, { chantier_id: "CH-FICTIF" }),
  M("recup-1", "retour", "2025-05-01", 7.2),                                    // 1,2 kg récupérés
  M("recup-1", "retour_fournisseur", "2025-06-01", 7.2),                        // 1,2 kg rendus (récupéré)
  M("neuve-2024", "sortie", "2025-11-20", 9, { chantier_id: "CH-FICTIF" }),     // sortie non revenue
  M("rendue-2024", "retour_fournisseur", "2024-12-01", 5),
];
const INTERVENTIONS = [
  { id: "int-liee", date_intervention: "2025-12-30", fluide: "R32", kg_charges: 0.5, statut: "validee" },
  { id: "int-seule", date_intervention: "2025-07-01", fluide: "R32", kg_charges: 0.4, statut: "validee", type: "entretien" },
  { id: "int-rejetee", date_intervention: "2025-07-02", fluide: "R32", kg_charges: 9, statut: "rejetee" },
  { id: "int-autre-annee", date_intervention: "2024-07-02", fluide: "R32", kg_charges: 3, statut: "validee" },
];
const REG = registreAnnuel(2025, { bouteilles: BOUTEILLES, mouvements: MOUVEMENTS, interventions: INTERVENTIONS, chantiers: [{ id: "CH-FICTIF", nom: "CHANTIER FICTIF" }] });
const fluide = (reg, f) => reg.fluides.find((x) => x.fluide === f);

await test("1. module pur : aucun accès Supabase ni horloge, façade .js, reprend le bilan de stockBouteilles", () => {
  const code = sansCommentairesJs(lire("src/Energie/registreFluides.mjs"));
  assert.doesNotMatch(code, /supabase|new Date|Date\.now|fetch\(|localStorage|process\./);
  assert.match(code, /import \{ bilanBouteille, mouvementsDeBouteille \} from "\.\/stockBouteilles\.mjs";/);
  assert.match(code, /bl\.kgAchetes/);
  assert.match(code, /bl\.sorties/);
  assert.match(code, /bl\.renduFournisseur/);
  assert.equal(lire("src/Energie/registreFluides.js").trim(), 'export * from "./registreFluides.mjs";');
});

await test("2. cumuls 2025 (données fictives) : achetés, chargés, récupérés, rendus, stock au 31/12", () => {
  assert.equal(REG.erreur, null);
  assert.deepEqual(REG.fluides.map((f) => f.fluide), ["R32", "R410A"]);
  const r = fluide(REG, "R32");
  assert.equal(r.achetes.kg, 10); assert.equal(r.achetes.partiel, false); assert.equal(r.achetes.texte, "10 kg");
  assert.equal(r.charges.kg, 2.5, "la sortie du 30/12 revenue le 03/01 compte pour l'année de départ");
  assert.equal(r.charges.partiel, true, "sortie du 20/11 non revenue : chargés partiels");
  assert.ok(r.charges.enCause.some((c) => c.bouteille === "n° FICTIF-N0" && /pas encore revenue/.test(c.raison)));
  assert.equal(r.recuperes.kg, 1.2);
  assert.equal(r.rendus.kg, 1.2);
  // stock : neuve-1 = 12,5 − 5 = 7,5 (pesée du retour de janvier) ; neuve-2024 sortie non revenue → en cause
  assert.equal(r.stock.kg, 7.5);
  assert.equal(r.stock.partiel, true);
  assert.match(r.stock.texte, /^au moins 7,5 kg — partiel \(1 bouteille en cause\)$/);
  assert.ok(r.stock.enCause.some((c) => c.bouteille === "n° FICTIF-N0" && /pas encore revenue/.test(c.raison)));
  // bouteille rendue avant l'année et bouteille entrée après : absentes
  assert.ok(!REG.operations.some((o) => /FICTIF-OLD|FICTIF-N9/.test(o.bouteille)));
  // la bouteille neuve de 2024 ne compte pas dans les achats 2025
  assert.ok(!REG.operations.some((o) => o.quantite === "achetes" && o.bouteille === "n° FICTIF-N0"));
});

await test("2b. bilan des bouteilles neuves sans manque : achetés − chargés = stock au 31/12", () => {
  const b = [B({ id: "x", numero: "FICTIF-X", date_entree: "2025-02-01" })];
  const m = [M("x", "sortie", "2025-03-01", 15, { chantier_id: "CH-FICTIF" }), M("x", "retour", "2025-03-01", 11.25),
    M("x", "sortie", "2025-12-31", 11.25, { chantier_id: "CH-FICTIF" }), M("x", "retour", "2026-01-02", 10)];
  const r = fluide(registreAnnuel(2025, { bouteilles: b, mouvements: m }), "R32");
  assert.equal(r.achetes.kg - r.charges.kg - r.rendus.kg, r.stock.kg);
  assert.equal(r.stock.kg, 5);
  const r26 = fluide(registreAnnuel("2026", { bouteilles: b, mouvements: m }), "R32");
  assert.equal(r26.achetes.texte, "0 kg"); assert.equal(r26.charges.texte, "0 kg", "la sortie de 2025 ne compte pas en 2026");
  assert.equal(r26.stock.kg, 5);
});

await test("3. donnée manquante : « non calculable » / « partiel » avec les bouteilles en cause, jamais 0", () => {
  const f = fluide(REG, "R410A");
  assert.equal(f.achetes.partiel, true);
  assert.equal(f.achetes.texte, "non calculable (1 bouteille en cause)");
  assert.equal(f.achetes.enCause[0].bouteille, "n° FICTIF-N2");
  assert.equal(f.achetes.enCause[0].raison, "tare non renseignée");
  assert.match(f.stock.texte, /^non calculable/);
  assert.equal(REG.partiel, true);
  assert.ok(REG.enCause.length >= 3);
  // pesée manquante au retour d'une sortie
  const b = [B({ id: "y", numero: "FICTIF-Y" })];
  const m = [M("y", "sortie", "2025-03-01", 15, { chantier_id: "CH-FICTIF" }), M("y", "retour", "2025-03-02", null)];
  const r = fluide(registreAnnuel(2025, { bouteilles: b, mouvements: m }), "R32");
  assert.equal(r.charges.texte, "non calculable (1 bouteille en cause)");
  assert.match(r.charges.enCause[0].raison, /pesée manquante au retour du 02\/03\/2025/);
  assert.match(r.stock.texte, /^non calculable/);
  // rendue sans pesée
  const m2 = [M("y", "retour_fournisseur", "2025-04-01", null)];
  const r2 = fluide(registreAnnuel(2025, { bouteilles: b, mouvements: m2 }), "R32");
  assert.match(r2.rendus.texte, /^non calculable/);
  assert.match(r2.rendus.enCause[0].raison, /poids non pesé/);
});

await test("4. interventions « à rapprocher » non additionnées ; année non valide ; années proposées", () => {
  assert.deepEqual(REG.aRapprocher.map((i) => i.id), ["int-seule"], "liée, rejetée ou d'une autre année : exclues");
  assert.match(REG.aRapprocher[0].texte, /0,4 kg chargés déclarés, aucune sortie de bouteille rattachée/);
  assert.equal(fluide(REG, "R32").charges.kg, 2.5, "les kg déclarés ne s'ajoutent pas aux pesées");
  const bad = registreAnnuel("abc", { bouteilles: BOUTEILLES, mouvements: MOUVEMENTS });
  assert.equal(bad.erreur, "année non valide"); assert.deepEqual(bad.fluides, []);
  assert.equal(lireAnnee(2025), 2025); assert.equal(lireAnnee("1999"), null);
  assert.deepEqual(anneesDisponibles(BOUTEILLES, MOUVEMENTS, 2027), [2027, 2026, 2025, 2024]);
  assert.deepEqual(registreAnnuel(2025, {}).fluides, []);
});

await test("5. export CSV : synthèse, cumul partiel jamais en nombre nu, détail, données manquantes", () => {
  const csv = registreVersCsv(REG, { etabliLe: "2026-01-15" });
  const lignes = csv.split("\r\n");
  assert.equal(lignes[0], "Registre des fluides frigorigènes — année 2025");
  assert.equal(lignes[1], "Établi le 15/01/2026");
  assert.ok(csv.includes(SOURCE_REGISTRE.slice(0, 40)));
  assert.match(csv, /ATTENTION : registre partiel/);
  assert.ok(lignes.includes(`Fluide;${QUANTITES_REGISTRE.map((q) => q.label).join(";")}`));
  assert.ok(lignes.includes("R32;10;au moins 2,5 kg — partiel (1 bouteille en cause);1,2;1,2;au moins 7,5 kg — partiel (1 bouteille en cause)"));
  assert.ok(lignes.includes("R410A;non calculable (1 bouteille en cause);0;0;0;non calculable (1 bouteille en cause)"));
  assert.ok(lignes.some((l) => l.startsWith("01/04/2025;R32;n° FICTIF-N1;neuve;Charge (sortie de bouteille neuve);2;chantier CHANTIER FICTIF")));
  assert.ok(lignes.includes("Données manquantes (cumul partiel)"));
  assert.ok(lignes.some((l) => /^R410A;n° FICTIF-N2;Achetés;tare non renseignée$/.test(l)));
  assert.match(csv, /Interventions à rapprocher/);
  assert.doesNotMatch(csv, /\u202f/);
  assert.equal(celluleCumul({ kg: 3, partiel: true, enCause: [{ bouteille: "a" }], nbOperations: 2 }), "au moins 3 kg — partiel (1 bouteille en cause)");
  assert.equal(nomFichierRegistre(2025), "registre-fluides-2025.csv");
  const vide = registreVersCsv(registreAnnuel(2030, {}), { provisoire: true });
  assert.match(vide, /Année non terminée : chiffres provisoires/);
  assert.match(vide, /Aucune bouteille de fluide enregistrée pour cette année/);
});

await test("6. branchement : section de la page « Stock fluides », aucune nouvelle page, aucune migration, journal", () => {
  const page = lire("src/Energie/PageStockFluides.jsx");
  assert.match(page, /import BlocRegistreFluides from "\.\/BlocRegistreFluides\.jsx";/);
  assert.match(page, /<BlocRegistreFluides T=\{T\} bouteilles=\{bouteilles\} mouvements=\{mouvements\} interventions=\{interventions\}/);
  const bloc = lire("src/Energie/BlocRegistreFluides.jsx");
  assert.doesNotMatch(bloc, /supabase/i, "le bloc ne lit rien lui-même");
  assert.match(bloc, /registreAnnuel\(annee, \{ bouteilles, mouvements, interventions, equipements, chantiers \}\)/);
  assert.match(bloc, /Array\.isArray\(bouteilles\) && Array\.isArray\(mouvements\)/, "lecture en échec : registre non affiché");
  assert.match(bloc, /registreVersCsv\(reg, \{ etabliLe: aujourdhui, provisoire \}\)/);
  assert.ok(!PAGES_ENERGIE.some((p) => /registre/i.test(p.id)), "aucune page nouvelle");
  assert.ok(!readdirSync(join(racine, "supabase/migrations")).some((f) => /energie.*registre|registre.*fluide/i.test(f)), "aucune migration");
  const journal = lire("src/Renovation/journalMaj.js");
  assert.match(journal, /titre: "Profero Énergie : registre annuel des fluides frigorigènes, exportable pour l'organisme agréé"/);
});

console.log(process.exitCode ? "\nverif-energie-registre-fluides : ÉCHEC" : `\nverif-energie-registre-fluides : ${nb} contrôles OK`);
