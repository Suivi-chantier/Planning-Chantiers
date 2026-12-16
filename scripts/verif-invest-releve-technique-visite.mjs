// Vérifie le relevé technique du bâtiment dans la visite terrain d'un bien
// (projet docs/projets/visite-terrain-plan-decoupe.md, tâche 1) :
//  - mêmes questions que la fiche de relevé de Profero Plan (catalogue A–F) ;
//  - tout est « inconnu » par défaut, rien n'est rempli d'office ;
//  - les anciennes visites (sans relevé) se relisent sans perte ;
//  - la forme des réponses est celle de Profero Plan (preparerEnregistrement / lireFiche) ;
//  - lien avec la checklist (rappels, suggestion « à confirmer » seulement) ;
//  - branchement de l'écran, journal des MAJ, série de vérifications.
//
// Tous les biens et réponses ci-dessous sont des exemples issus des tests,
// données fictives. Aucun réseau, aucune base.
//   node scripts/verif-invest-releve-technique-visite.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as R from "../src/Invest/releveTechniqueVisite.mjs";
import { SECTIONS, FIELDS, SURVEY_VERSION } from "../src/Division/releve/catalogue.mjs";
import { preparerEnregistrement, lireFiche } from "../src/Division/releve/fiches.mjs";
import { STATUT_LIBELLE, libelleOption } from "../src/Division/ecrans/releve/ecranReleve.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = (nom, f) => { f(); n++; console.log("ok -", nom); };

const CODES_CATALOGUE = SECTIONS.flatMap((s) => s.fields.map((f) => f.key));

test("1. un seul vocabulaire : le relevé reprend le catalogue A–F de Profero Plan, sans ajout ni oubli", () => {
  assert.equal(R.SECTIONS, SECTIONS, "même objet que le catalogue de Profero Plan (importé, pas recopié)");
  assert.equal(R.FIELDS, FIELDS);
  assert.deepEqual(R.SECTIONS.map((s) => s.key), ["A", "B", "C", "D", "E", "F"]);
  const p = R.progressionReleve(undefined);
  assert.equal(p.total, CODES_CATALOGUE.length, "chaque champ du catalogue est compté une fois");
  for (const code of CODES_CATALOGUE) assert.deepEqual(R.champReleve(undefined, code), { value: null, status: "UNKNOWN" }, code);
  assert.deepEqual(R.champReleve(undefined, "champ_invente"), { value: null, status: "UNKNOWN" });
  // Aucun code de champ écrit en dur dans le module (en dehors des liens avec la checklist).
  const src = sansCommentaires(lire("src/Invest/releveTechniqueVisite.mjs"));
  assert.match(src, /from "\.\.\/Division\/releve\/catalogue\.mjs"/);
  for (const code of CODES_CATALOGUE) {
    const occurrences = (src.match(new RegExp(`\\b${code}\\b`, "g")) || []).length;
    assert.ok(occurrences <= 1 || code === "target_units", `${code} ne doit pas être recopié dans le module`);
  }
  assert.ok(!/IMMEUBLE_COLLECTIF|AVANT_1948|VMC_SIMPLE_FLUX/.test(src), "aucune liste de choix recopiée");
  // Libellés : ceux de l'écran de Profero Plan.
  assert.equal(R.STATUT_LIBELLE, STATUT_LIBELLE);
  assert.equal(R.libelleOption, libelleOption);
});

test("2. relevé vide : tout inconnu, version et catalogue notés, fiche creuse", () => {
  const r = R.releveVide();
  assert.deepEqual(r, { version: 1, catalogue: SURVEY_VERSION, batiment: {}, niveaux: { tous: {} } });
  const p = R.progressionReleve(r);
  assert.equal(p.connus, 0);
  assert.equal(p.aConfirmer, 0);
  assert.equal(p.inconnus, CODES_CATALOGUE.length);
  const essentiels = CODES_CATALOGUE.filter((c) => FIELDS[c].essential_for.length);
  assert.deepEqual(p.essentielsInconnus.map((e) => e.code), essentiels);
  assert.match(R.texteProgression(p), /^0 connu · 0 à confirmer · \d+ inconnus · essentiels manquants : Type de bâtiment/);
});

test("3. anciennes visites (sans relevé) et données abîmées : relues sans erreur, sans toucher l'entrée", () => {
  for (const brut of [undefined, null, "x", 3, [], {}, { batiment: "x", niveaux: [] }]) {
    assert.deepEqual(R.normaliserReleveTechnique(brut), R.releveVide());
  }
  // Exemple issu des tests, données fictives : une ancienne visite complète, sans relevé.
  const ancienneVisite = { conclusion: "À creuser", points: { chauffage: { statut: "Problème", commentaire: "chaudière HS" } },
    nombre_lots_possible: "4", photos: [{ chemin: "biens/x/photos/a.jpg", point: "toiture" }] };
  const copie = JSON.parse(JSON.stringify(ancienneVisite));
  const r = R.normaliserReleveTechnique(ancienneVisite.releve_technique);
  assert.deepEqual(r, R.releveVide());
  assert.deepEqual(ancienneVisite, copie, "la visite lue n'est pas modifiée");
  // Saisies invalides écartées, champs valides et niveaux futurs conservés.
  const brut = {
    version: 1,
    batiment: { heating: { value: "PAC", status: "KNOWN" }, building_type: { value: "CHATEAU" }, levels_count: { value: 3, status: "BIZARRE" },
      target_units: { value: 4, status: "KNOWN" }, inconnu_x: { value: 1 }, gas_present: { value: null, status: "UNKNOWN" } },
    niveaux: { tous: { target_units: { value: 4, status: "TO_CONFIRM" }, heating: { value: "PAC" } }, "niv-1": { floor_structure: { value: "BOIS" } } },
  };
  const brutCopie = JSON.parse(JSON.stringify(brut));
  const n2 = R.normaliserReleveTechnique(brut);
  assert.deepEqual(n2.batiment, { heating: { value: "PAC", status: "KNOWN" } }, "mauvaise portée, valeur hors liste, statut inconnu : écartés");
  assert.deepEqual(n2.niveaux.tous, { target_units: { value: 4, status: "TO_CONFIRM" } });
  assert.deepEqual(n2.niveaux["niv-1"], { floor_structure: { value: "BOIS", status: "KNOWN" } }, "réponses par niveau conservées");
  assert.deepEqual(brut, brutCopie);
});

test("4. majChamp : une valeur donnée devient « connue », « à confirmer » est respecté, « inconnu » efface", () => {
  let r = R.majChamp(undefined, "BUILDING", "heating", { value: "INDIVIDUEL_GAZ" });
  assert.deepEqual(r.batiment.heating, { value: "INDIVIDUEL_GAZ", status: "KNOWN" });
  r = R.majChamp(r, "BUILDING", "levels_count", { value: 4, status: "TO_CONFIRM" });
  assert.deepEqual(R.champReleve(r, "levels_count"), { value: 4, status: "TO_CONFIRM" });
  r = R.majChamp(r, "LEVEL", "target_typologies", { value: ["T2", "T3"] });
  assert.deepEqual(r.niveaux.tous.target_typologies, { value: ["T2", "T3"], status: "KNOWN" });
  const avant = JSON.parse(JSON.stringify(r));
  assert.deepEqual(R.majChamp(r, "LEVEL", "heating", { value: "PAC" }), avant, "mauvaise portée : refusé");
  assert.deepEqual(R.majChamp(r, "BUILDING", "heating", { value: "CHEMINEE" }), avant, "choix hors liste : refusé");
  assert.deepEqual(R.majChamp(r, "BUILDING", "levels_count", { value: NaN }), avant, "nombre illisible : refusé");
  assert.deepEqual(r, avant, "le relevé d'origine n'est jamais modifié");
  r = R.majChamp(r, "BUILDING", "heating", { value: null, status: "UNKNOWN" });
  assert.equal("heating" in r.batiment, false);
  // Saisie à l'écran : même règle que Profero Plan (saisirValeur).
  assert.deepEqual(R.saisirValeur({ value: null, status: "TO_CONFIRM" }, "MAISON"), { value: "MAISON", status: "TO_CONFIRM" });
  assert.deepEqual(R.saisirValeur({ value: null, status: "UNKNOWN" }, true), { value: true, status: "KNOWN" });
  assert.deepEqual(R.saisirValeur({ value: 3, status: "KNOWN" }, null), { value: null, status: "UNKNOWN" });
  const p = R.progressionReleve(r);
  assert.equal(p.connus, 1);
  assert.equal(p.aConfirmer, 1);
  assert.equal(p.inconnus, CODES_CATALOGUE.length - 2);
  assert.ok(!p.essentielsInconnus.some((e) => e.code === "target_typologies"));
  const rubF = R.progressionRubrique(r, "F");
  assert.deepEqual(rubF, { connus: 1, aConfirmer: 0, inconnus: 3, total: 4 });
});

test("5. même forme que la fiche de Profero Plan : preparerEnregistrement et lireFiche l'acceptent telle quelle", () => {
  // Exemple issu des tests, données fictives.
  let r = R.releveVide();
  for (const [portee, code, entree] of [
    ["BUILDING", "building_type", { value: "IMMEUBLE_COLLECTIF" }],
    ["BUILDING", "heritage_protection", { value: false }],
    ["BUILDING", "copro_constraints", { value: "Règlement à lire" }],
    ["BUILDING", "electrical_supply", { value: null, status: "TO_CONFIRM" }],
    ["LEVEL", "target_units", { value: 5, status: "TO_CONFIRM" }],
    ["LEVEL", "survey_tolerance_m", { value: 0.02 }],
    ["LEVEL", "target_typologies", { value: ["T1", "T4+"] }],
  ]) r = R.majChamp(r, portee, code, entree);
  const f = R.fichesProferoPlan(r);
  for (const [portee, data, cible] of [["BUILDING", f.batiment, "bat-1"], ["LEVEL", f.niveau, "niv-1"]]) {
    const res = preparerEnregistrement({ historique: [], portee, cibleId: cible, versionBase: 0, data });
    assert.ok(!res.erreur, JSON.stringify(res.erreur));
    assert.deepEqual(res.ligne.donnees, data, `${portee} : recopié sans traduction`);
    const lu = lireFiche({ historique: [res.ligne], portee, cibleId: cible });
    assert.deepEqual(lu.fiche.data, data);
  }
});

test("6. lien avec la checklist : rappels, sans doublon ni réécriture", () => {
  // Exemple issu des tests, données fictives.
  const visite = {
    points: { chauffage: { statut: "Problème", commentaire: "chaudière HS" }, vmc: { statut: "", commentaire: "" },
      compteurs: { statut: "OK", commentaire: "" }, copro: { statut: "", commentaire: "syndic à appeler" }, urbanisme: { statut: "À vérifier" } },
    nombre_lots_possible: "4", potentiel_decoupe: "Oui",
  };
  const copie = JSON.parse(JSON.stringify(visite));
  const rp = R.rappelsChecklist(visite, { chauffage: "Chauffage", compteurs: "Compteurs", copro: "Copropriété", urbanisme: "Urbanisme / division" });
  assert.deepEqual(rp.heating, ["Checklist Chauffage : Problème — chaudière HS"]);
  assert.equal(rp.ventilation, undefined, "point non coché sans commentaire : pas de rappel");
  assert.deepEqual(rp.individual_meters_possible, ["Checklist Compteurs : OK"]);
  assert.deepEqual(rp.ownership, ["Checklist Copropriété : non coché — syndic à appeler"]);
  assert.deepEqual(rp.heritage_protection, ["Checklist Urbanisme / division : À vérifier"]);
  assert.equal(rp.copro_constraints.length, 2);
  assert.deepEqual(rp.target_units, ["Lots possibles : 4", "Potentiel découpe : Oui"]);
  assert.deepEqual(R.rappelsChecklist(undefined), {});
  assert.deepEqual(visite, copie);
  for (const code of [...Object.keys(R.LIENS_CHECKLIST), ...Object.keys(R.LIENS_CHAMPS_VISITE)]) assert.ok(FIELDS[code], code);
});

test("7. nombre de logements : suggestion seulement, enregistrée « à confirmer », jamais « connue » d'office", () => {
  const visite = { nombre_lots_possible: "4" };
  assert.equal(R.suggestionNombreLogements(visite, undefined), 4);
  assert.deepEqual(R.entreeSuggestion(4), { value: 4, status: "TO_CONFIRM" });
  const r = R.majChamp(undefined, "LEVEL", "target_units", R.entreeSuggestion(4));
  assert.deepEqual(R.champReleve(r, "target_units"), { value: 4, status: "TO_CONFIRM" });
  assert.equal(R.suggestionNombreLogements(visite, r), null, "déjà répondu : plus de suggestion");
  assert.equal(R.suggestionNombreLogements(visite, R.majChamp(undefined, "LEVEL", "target_units", { value: null, status: "TO_CONFIRM" })), null);
  for (const v of ["", "quatre", "2,5", "0", "-1", undefined]) assert.equal(R.suggestionNombreLogements({ nombre_lots_possible: v }, undefined), null, String(v));
  // Le relevé vide n'est jamais pré-rempli à partir de la visite.
  assert.deepEqual(R.normaliserReleveTechnique(undefined).niveaux.tous, {});
});

test("8. module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = sansCommentaires(lire("src/Invest/releveTechniqueVisite.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(|Math\.random|window\.|document\./.test(src));
  assert.match(lire("src/Invest/releveTechniqueVisite.js"), /export \* from "\.\/releveTechniqueVisite\.mjs";/);
});

test("9. écran : carte dans l'onglet Visite terrain, relevé gardé à la lecture et à la sauvegarde", () => {
  const src = lire("src/Invest/Biens.jsx");
  assert.match(src, /from "\.\/releveTechniqueVisite\.js";/);
  const norm = src.slice(src.indexOf("function normaliseModeVisiteTerrain("), src.indexOf("\n}\n", src.indexOf("function normaliseModeVisiteTerrain(")));
  assert.match(norm, /releve_technique: normaliserReleveTechnique\(raw\.releve_technique\)/);
  for (const cle of ["points", "docs", "photos", "nombre_lots_possible", "potentiel_decoupe", "conclusion", "commentaire"]) {
    assert.match(norm, new RegExp(`\\b${cle}\\b`), `${cle} toujours relu`);
  }
  const i = src.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = src.slice(i, src.indexOf("\nconst STATUTS_BIEN", i));
  assert.match(corps, /releve_technique: normaliserReleveTechnique\(d\.releve_technique\)/, "sauvegarde : relevé écrit");
  assert.match(corps, /\.\.\.baseVisite,\s*mode_visite_terrain,/, "sauvegarde : le reste de la visite repart de la base");
  assert.match(corps, /fusionnerPhotosVisite\(d\.photos, baseVisite\.mode_visite_terrain\?\.photos/, "fusion des photos intacte");
  assert.match(corps, /const updateReleve = \(transformer\) =>/);
  assert.match(corps, /<ReleveTechniqueVisiteCard releve=\{data\.releve_technique\} modeVisite=\{data\} onChange=\{updateReleve\}/);
  // Composants du relevé au niveau module, état déclaré avant tout retour.
  const carte = src.slice(src.indexOf("function ReleveTechniqueVisiteCard("), i);
  assert.match(carte, /majChamp\(r, f\.scope, f\.key, entree, NIVEAU_TOUS\)/);
  assert.match(carte, /texteProgression\(progression\)/);
  assert.match(carte, /rappelsChecklist\(modeVisite, libellesPoints\)/);
  assert.match(carte, /SECTIONS_RELEVE\.map/);
  assert.ok(!/return null|if \([^)]*\) return/.test(carte.slice(0, carte.indexOf("useState"))), "aucun retour avant useState");
  const champ = src.slice(src.indexOf("function ChampReleveVisite("), src.indexOf("function ReleveTechniqueVisiteCard("));
  assert.match(champ, /ETATS_RELEVE\.map/, "sélecteur d'état à 3 positions");
  assert.match(champ, /STATUT_RELEVE\[d\.status\]/, "état affiché, « Inconnu » compris");
  assert.match(champ, /entreeSuggestion\(suggestion\)/);
  assert.ok(!/IMMEUBLE_COLLECTIF|AVANT_1948/.test(src), "aucune liste de choix recopiée dans l'écran");
  assert.ok(!/division_fiches_releve/.test(src), "la visite n'écrit pas dans Profero Plan (tâche 5)");
});

test("10. journal des MAJ et branchement dans la série de vérifications", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Visite terrain : relevé technique du bâtiment, avec les mêmes questions que Profero Plan/);
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-invest-releve-technique-visite\.mjs/);
});

test("11. libellés lisibles, partagés avec Profero Plan ; « Connu » au lieu de « Renseigné »", () => {
  assert.equal(R.STATUT_LIBELLE.KNOWN, "Connu");
  assert.equal(R.libelleOption("1948_1974"), "De 1948 à 1974");
  assert.equal(R.libelleOption("PAC"), "Pompe à chaleur");
  assert.equal(R.libelleOption("T4+"), "t4+", "option sans libellé dédié : ancien affichage");
  const options = new Set(Object.values(R.FIELDS).flatMap(f => f.options || []).filter(o => !/^T\d/.test(o)));
  for (const o of options) assert.notEqual(R.libelleOption(o), String(o).replace(/_/g, " ").toLowerCase(), `libellé lisible manquant : ${o}`);
});

console.log(`\n${n} vérifications OK`);
