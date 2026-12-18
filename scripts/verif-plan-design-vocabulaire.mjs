#!/usr/bin/env node
// Vérifie le vocabulaire métier de Profero Plan (projet design-profero-plan, tâche 6, constats B1, B2, B4, B6
// de l'audit) : plus de codes techniques à l'écran hors du bloc replié « Détails techniques ».
//
//   node scripts/verif-plan-design-vocabulaire.mjs
//
//   1. table des libellés d'affichage src/Division/ecrans/vocabulaire.mjs : module pur + façade ; chaque code connu
//      des moteurs a un libellé français (générations 3A/3B/3D/USAGES, règles PRO-001…, usages BEDROOM…,
//      équipements SOIL_STACK…, éléments du plan, classements ROOM:PROPOSED, états PASS/UNKNOWN) ;
//   2. textes produits par les modules (bilan de préparation : explications, compléments, ce qu'ils débloquent)
//      traduits sans perte : aucun code restant ; « Renseigner : chute EU/EV confirmée » et « … Chute … » sur une
//      seule ligne ; la sortie du bilan, elle, est inchangée (réponses de référence tests/division/) ;
//   3. code source des écrans (src/Division/ecrans) : aucun code listé dans un texte affiché (texte JSX, titres,
//      libellés) hors <DetailsTechniques> ; branchements (bilan, paramètres de découpe, résultats, assistant) ;
//   4. fiches A–F : une seule commande par question (valeur + case « à confirmer »), états Connu / À confirmer /
//      Inconnu tous atteignables ; onglets « Découpe » / « Export » ; visite terrain : même table d'options ;
//   5. modules de calcul intacts (aucun n'importe la table) ; journal des MAJ ; étape du workflow.
//
// Données fictives écrites ici. Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const DOS = "src/Division/ecrans";
const V = await charger(`${DOS}/vocabulaire.mjs`);
const E = await charger(`${DOS}/releve/ecranReleve.mjs`);
const { RULES, USE_LABELS } = await charger("src/Division/regles/proReferentiel.mjs");
const { TYPES } = await charger("src/Division/regles/catalogue.mjs");
const { FIELDS } = await charger("src/Division/releve/catalogue.mjs");
const { bilanPreparation } = await charger("src/Division/releve/bilan.mjs");

// Codes à ne jamais montrer hors « Détails techniques ».
const CODE = /\b(UNKNOWN|PASS|BEDROOM|LIVING|LIVING_KITCHEN|SOIL_STACK|USAGES|3A|3B)\b|PRO-0\d|jetons|générateur v|classifieur v|schéma \d|\bmodes? [AB]\b|modes A et B/;
const propre = (t) => !CODE.test(String(t));

// ── 1. Table des libellés ────────────────────────────────────────────────────
const SRC_V = lire(`${DOS}/vocabulaire.mjs`);
ok(!/supabase|Date\.now|new Date|Math\.random|window\.|document\./.test(SRC_V.replace(/\/\/[^\n]*/g, "")), "vocabulaire.mjs : module pur (aucune base, aucune horloge)");
ok(lire(`${DOS}/vocabulaire.js`).trim() === 'export * from "./vocabulaire.mjs";', "vocabulaire.js : façade du module pur");
const essentiels = [...new Set([...Object.values(FIELDS).flatMap((f) => f.essential_for), "3A", "3B", "3D", "USAGES", "PRO-002", "PRO-003", "PRO-008"])];
const nonTraduits = essentiels.filter((c) => V.libelleCode(c) === c || !propre(V.libelleCode(c)));
ok(nonTraduits.length === 0, `générations et règles dont une donnée est indispensable : ${essentiels.length} codes, tous en français${nonTraduits.length ? ` (manque : ${nonTraduits.join(", ")})` : ""}`);
ok(RULES.every((r) => V.TITRES_REGLES[r.id] === r.title && V.libelleRegle(r.id) === `règle « ${r.title} »`),
  `règles d'aménagement : ${RULES.length} titres lus dans le référentiel (PRO-001 → « ${V.TITRES_REGLES["PRO-001"]} »), jamais recopiés`);
ok(Object.keys(USE_LABELS).every((u) => V.USAGES_PIECES[u] && V.USAGES_PIECES[u].replace("’", "'") === USE_LABELS[u]),
  `usages des pièces : ${Object.keys(USE_LABELS).length} codes (BEDROOM → ${V.libelleCode("BEDROOM")}, LIVING → ${V.libelleCode("LIVING")})`);
ok(TYPES.every((t) => V.libelleCode(t.type) === (V.TYPES_RENOMMES[t.type]?.libelle ?? t.label)), `équipements du relevé : ${TYPES.length} types (SOIL_STACK → ${V.libelleCode("SOIL_STACK")})`);
ok(["WALL", "ROOM", "OPENING", "DOOR", "WINDOW"].every((t) => V.libelleCode(t) !== t) && V.libelleCode("ROOM:PROPOSED") === "Pièce (proposé)"
  && V.libelleCode("PASS") === "satisfaite" && V.libelleCode("UNKNOWN") === "inconnu", "éléments du plan, classements (ROOM:PROPOSED → « Pièce (proposé) ») et états (PASS, UNKNOWN)");
ok(V.libelleCode("CODE_INCONNU_X") === "CODE_INCONNU_X", "code absent de la table : affiché tel quel (une donnée inconnue n'est jamais masquée)");
ok(V.MODES_DECOUPE.A.libelle === "Regrouper les pièces" && V.MODES_DECOUPE.B.libelle === "Redécouper avec de nouvelles cloisons",
  "choix de la découpe : « Regrouper les pièces » / « Redécouper avec de nouvelles cloisons » (plus de « modes A et B »)");
ok(V.DETAILS_TECHNIQUES === "Détails techniques", "bloc replié « Détails techniques »");

// ── 2. Textes des modules traduits (exemple fictif) ──────────────────────────
const bilan = bilanPreparation({
  niveau: { id: "n1", label: "RDC", elevation_m: null, ceiling_height_m: null, floor_thickness_m: null }, nbNiveaux: 2,
  plan: { objects: { w1: { element_type: "WALL" } }, constraints: { c1: { type: "SOIL_STACK", confirmation: "OBSERVED" } } },
  statutGeometrie: { available_for_generator: true }, preparation: { missing: [], blockers: [], uncertainties: [] },
  reglesNonEvaluables: [{ rule_id: "PRO-003", title: "Lumière naturelle", missing_data: ["usages LIVING / BEDROOM"], subject: "plan" }], aVariante: true,
});
ok(bilan.suggestions.some((s) => s.action.startsWith("Renseigner :e ")) && bilan.suggestions.some((s) => s.unlocks.includes("USAGES"))
  && /PRO-002/.test(bilan.aptitude.USAGES.explanation), "sortie du bilan inchangée (codes et « Renseigner :e » des réponses de référence)");
const lignes = E.suggestionsRegroupees(bilan.suggestions);
const textes = [...lignes.flatMap((l) => [l.texte, l.debloque]), ...Object.values(bilan.aptitude).map((a) => V.traduireTexte(a.explanation)),
  ...bilan.essential_missing.map((m) => V.libelleDebloque(m.essential_for)), ...bilan.reserves.map(V.traduireTexte)];
const restes = textes.filter((t) => !propre(t));
ok(restes.length === 0, `bilan affiché : ${textes.length} textes, aucun code (ex. « ${lignes.find((l) => /LIVING|Séjour/.test(l.texte))?.texte} »)${restes.length ? ` — restes : ${restes.join(" | ")}` : ""}`);
ok(V.traduireTexte("Aucune chute EU/EV confirmée : implantation des pièces humides non guidée, PRO-002 non évaluable")
  === "Aucune chute EU/EV confirmée : implantation des pièces humides non guidée, règle « Proximité des évacuations EU/EV » non évaluable",
  "explication : « PRO-002 non évaluable » → « règle « Proximité des évacuations EU/EV » non évaluable »");
ok(V.libelleDebloque(["USAGES", "PRO-002"]) === "les usages des pièces, la règle « Proximité des évacuations EU/EV »", "« débloque USAGES, PRO-002 » → en clair");
const doublon = E.suggestionsRegroupees([
  { action: "Renseigner :e chute EU/EV confirmée", weight: 5, unlocks: ["USAGES"] },
  { action: "Renseigner : Chute EU/EV confirmée", weight: 2, unlocks: ["PRO-002"] },
  { action: "Renseigner :e fenêtre confirmée", weight: 5, unlocks: ["USAGES"] }]);
ok(doublon.length === 2 && doublon[0].texte === "Renseigner : chute EU/EV confirmée" && doublon[0].unlocks.join() === "USAGES,PRO-002",
  "« Renseigner : chute EU/EV confirmée » et « … Chute … » : une seule ligne, ce qu'elles débloquent réuni ; ordre du bilan conservé");
ok(propre(E.MSG_MODE_B) && propre(E.MSG_USAGES) && propre(E.AIDE_USAGES) && Object.values(E.GENERATION_LIBELLE).every(propre),
  "messages et libellés de l'écran du relevé : sans code (« non calculable » renvoie vers l'onglet « Découpe »)");

// ── 3. Code source des écrans ────────────────────────────────────────────────
const fichiers = (dos) => readdirSync(join(racine, dos)).flatMap((f) => {
  const rel = `${dos}/${f}`;
  return statSync(join(racine, rel)).isDirectory() ? fichiers(rel) : /\.(jsx|mjs|js)$/.test(f) ? [rel] : [];
});
const ECRANS = fichiers(DOS).filter((f) => !f.endsWith("vocabulaire.mjs"));
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const horsDetails = (s) => s.replace(/<DetailsTechniques\b[\s\S]*?<\/DetailsTechniques>/g, "");
const affiches = (s, jsx) => [
  ...(jsx ? [...s.matchAll(/(?<![=\s-])>(?!=)([^<>{}]*[A-Za-zÀ-ÿ][^<>{}]*)</g)].map((m) => m[1]) : []), // texte JSX (fin de balise, pas « => » ni « a > b »)
  ...[...s.matchAll(/\b(?:titre|title|libelle|placeholder|aide|texte|aria-label)[=:]\s*"([^"]*)"/g)].map((m) => m[1]),
  ...[...s.matchAll(/`([^`]*)`/g)].map((m) => m[1].replace(/\$\{[^}]*\}/g, "")),
];
const fautes = ECRANS.flatMap((f) => affiches(horsDetails(sansCommentaires(lire(f))), f.endsWith(".jsx")).filter((t) => !propre(t)).map((t) => `${f.replace(`${DOS}/`, "")} : « ${t.trim().slice(0, 60)} »`));
ok(fautes.length === 0, `textes affichés de src/Division/ecrans (${ECRANS.length} fichiers) : aucun code hors « Détails techniques »${fautes.length ? ` — ${fautes.join(" ; ")}` : ""}`);
const DET = lire(`${DOS}/DetailsTechniques.jsx`);
ok(/<details data-plan-details-techniques=""/.test(DET) && !/\bopen\b/.test(DET) && /DETAILS_TECHNIQUES/.test(DET), "DetailsTechniques.jsx : bloc <details> fermé par défaut, titre de la table");
const avecDetails = ECRANS.filter((f) => /<DetailsTechniques /.test(lire(f))).map((f) => f.replace(`${DOS}/`, ""));
ok(["decoupes/ResultatsGeneration.jsx", "modeB/BlocModeB.jsx", "usages/PropositionsUsages.jsx", "plan/RapportImport.jsx", "plan/SortieParametrique.jsx",
  "assistant/PanneauAssistant.jsx", "assistant/MessageAssistant.jsx", "releve/BilanReleve.jsx", "contraintes/ReglesPro.jsx", "modeB/ReglesPro.jsx"].every((f) => avecDetails.includes(f)),
  `versions des moteurs, durées, jetons et codes des règles rangés dans « Détails techniques » (${avecDetails.length} écrans)`);
const BILAN = lire(`${DOS}/releve/BilanReleve.jsx`);
ok(/suggestionsRegroupees\(suggestionsAffichees\(/.test(BILAN) && /débloque : \{x\.debloque\}/.test(BILAN) && /libelleDebloque\(m\.essential_for\)/.test(BILAN)
  && /traduireTexte\(a\.explication\)/.test(BILAN) && /libelleCode\(x\.type\)/.test(BILAN) && /libelleCode\(t\)/.test(BILAN),
  "bilan : compléments regroupés, « débloque : … » en clair, explications, éléments et inventaire traduits");
const D = await charger(`${DOS}/decoupes/decoupes.mjs`);
const run = { status: "COMPLETED", exhaustive: true, scenarios: [{}], generator_version: "3a.1.0", plan_version: 2, duration_ms: 127 };
ok(D.resumeGeneration(run) === "1 scénario(s) · plan version 2" && D.detailsGeneration(run).join(" | ") === "Générateur : version 3a.1.0 | Durée du calcul : 127 ms",
  "résultats de la découpe : « 1 scénario(s) · plan version 2 » ; version du générateur et durée dans « Détails techniques »");
const PG = lire(`${DOS}/decoupes/ParametresGeneration.jsx`);
ok(/libelle="Type de découpe"/.test(PG) && /MODES_DECOUPE\.A\.libelle/.test(PG) && /MODES_DECOUPE\.B\.libelle/.test(PG), "paramètres : « Type de découpe », deux choix rédigés");
const M = await charger(`${DOS}/modeB/modeB.mjs`);
ok(M.USAGES === V.USAGES_PIECES, "usages de l'écran de redécoupage : même table (modeB.USAGES = vocabulaire.USAGES_PIECES)");
ok(propre(M.texteBandeau({ current_revision: 1, head_revision: 1, dirty: false, source_scenario_id: "s", plan_version: 2, survey_outdated: false }, null, false)),
  "bandeau d'une variante : « base : scénario de regroupement », « plan version 2 »");
const { RACCOURCIS } = await charger("src/Division/assistant/affichage.mjs");
const O = await charger("src/Division/assistant/outils.mjs");
ok(RACCOURCIS.every((r) => !/^Étude T2$/.test(r.libelle)) && propre(O.texteResultat("generate_grouping", { status: "OK", n_scenarios: 2 }))
  && propre(O.texteResultat("generate_redistribution", { variant_ids: ["a"] })),
  "assistant : raccourcis en question, résultats des actions sans « mode A / B » (les messages au modèle gardent leurs codes)");

// ── 4. Fiches A–F, onglets, visite terrain ───────────────────────────────────
const FICHE = lire(`${DOS}/releve/FicheRubriques.jsx`);
ok(!/aria-label=\{`Statut : /.test(FICHE) && !/\["KNOWN", "TO_CONFIRM", "UNKNOWN"\]\.map/.test(FICHE) && /basculerAConfirmer\(d, e\.target\.checked\)/.test(FICHE)
  && /data-releve-etat=\{d\.status\}/.test(FICHE), "fiches A–F : une seule commande par question (plus de liste d'état), case « à confirmer », état porté par la ligne");
const b = E.basculerAConfirmer;
ok(JSON.stringify([b({ value: null, status: "UNKNOWN" }, true), b({ value: "MAISON", status: "KNOWN" }, true), b({ value: "MAISON", status: "TO_CONFIRM" }, false),
  b({ value: null, status: "TO_CONFIRM" }, false), b({ value: [], status: "TO_CONFIRM" }, false)].map((x) => x.status))
  === JSON.stringify(["TO_CONFIRM", "TO_CONFIRM", "KNOWN", "UNKNOWN", "UNKNOWN"])
  && E.saisirValeur({ status: "TO_CONFIRM" }, "MAISON").status === "TO_CONFIRM" && E.saisirValeur({ status: "TO_CONFIRM" }, "").status === "UNKNOWN",
  "états Connu / À confirmer / Inconnu tous atteignables ; valeur vidée → Inconnu (jamais « Connu » sans valeur)");
ok(E.libelleValeurVide("UNKNOWN") === "Inconnu" && /connu/.test(E.libelleValeurVide("KNOWN")), "valeur vide : « Inconnu » ; ancienne saisie « Connu » sans valeur signalée");
const OE = await charger(`${DOS}/etude/ongletsEtude.mjs`);
ok(OE.ONGLETS_ETUDE.map((o) => o.libelle).join() === "Niveaux,Plan,Relevé technique,Découpe,Usages,Export", "onglets au singulier : « Découpe », « Export »");
ok(E.LIBELLES_OPTIONS === V.LIBELLES_OPTIONS && E.STATUT_LIBELLE === V.STATUT_LIBELLE && E.libelleOption === V.libelleOption,
  "visite terrain Invest : mêmes options et mêmes états (table unique, reprise par ecranReleve.mjs)");

// ── 5. Modules de calcul intacts, journal, workflow ──────────────────────────
const moteurs = ["releve", "regles", "generateur", "redecoupage", "usages", "import", "exports", "contraintes", "niveaux"]
  .flatMap((d) => fichiers(`src/Division/${d}`)).filter((f) => /vocabulaire/.test(lire(f)));
ok(moteurs.length === 0, "aucun module de calcul n'utilise la table (la traduction se fait à l'affichage seulement)");
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /langage des conseillers/i.test(x.titre));
ok(j && j.quoi && j.comment && j.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : entrée du 16/12/2026 (vocabulaire métier)");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-design-vocabulaire\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-design-vocabulaire\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`verif-plan-design-vocabulaire : OK (${nb} contrôles)`);
