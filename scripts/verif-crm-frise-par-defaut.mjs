#!/usr/bin/env node
// Vérifie la tâche 3 du projet crm-frise-cartes : « Frise & cartes » vue d'arrivée du CRM Clients + mise en page téléphone.
//
//   node scripts/verif-crm-frise-par-defaut.mjs
//
// Sans base ni réseau. Exemple issu des tests, données fictives : les valeurs ci-dessous (vues demandées, valeurs
// retenues dans le navigateur) sont inventées pour le contrôle.
//   - choix de la vue (vueInitiale, module pur) : rien → la frise ; choix retenu valide → lui ; valeur inconnue ou
//     périmée → la frise ; vue demandée par un lien / une notification → elle l'emporte sur le choix retenu ;
//   - les liens existants : le filtre « statut » ouvre toujours la Synthèse ; ouvrir une fiche ne demande aucune vue ;
//   - « Frise & cartes » en premier dans VUES_CRM et dans la barre, les autres dans leur ordre d'avant ;
//   - le composant lit le choix retenu à l'arrivée et l'écrit à chaque changement de vue fait par le conseiller
//     (jamais quand c'est un lien qui impose la vue) ; le module, lui, ne touche pas au stockage ;
//   - téléphone : les colonnes de phases passent en liste (tâche 3 de crm-frise-4-phases), cartes en une colonne, boutons de carte
//     de 40 px qui passent à la ligne, panneau « Faire le point » sur toute la largeur ;
//   - étape branchée dans le workflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../src/Invest/crm/crmPresentation.mjs";
import { VUES_CRM } from "../src/Invest/crm/crmV2Vue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const MOD = sansCommentaires(lire("src/Invest/crm/crmPresentation.mjs"));
const V2 = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));
const COMP = sansCommentaires(lire("src/Invest/crm/CrmFriseCartes.jsx"));
const UI = lire("src/Invest/crm/ui.jsx");
const SHARED = lire("src/Invest/_shared.jsx");
const WF = lire(".github/workflows/verifications.yml");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

// Bloc CSS d'une media query (jusqu'à l'accolade fermante correspondante).
const blocMedia = (src, debut) => {
  const i = src.indexOf(debut);
  if (i < 0) return null;
  let prof = 0;
  for (let j = src.indexOf("{", i); j < src.length; j++) {
    if (src[j] === "{") prof++;
    else if (src[j] === "}" && --prof === 0) return src.slice(i, j + 1);
  }
  return null;
};

test("vue d'arrivée : rien de demandé ni de retenu → « Frise & cartes »", () => {
  assert.equal(P.VUE_PAR_DEFAUT, "frise");
  assert.equal(P.vueInitiale(), "frise");
  assert.equal(P.vueInitiale({}), "frise");
  assert.equal(P.vueInitiale({ demandee: null, memorisee: null }), "frise");
});

test("choix retenu valide → il est rouvert (chaque vue du CRM)", () => {
  for (const v of VUES_CRM) assert.equal(P.vueInitiale({ memorisee: v.cle }), v.cle, v.cle);
});

test("choix retenu inconnu, périmé ou mal formé → la frise (jamais une vue vide)", () => {
  for (const x of ["kanban", "Avancement", "", " ", "undefined", "null", 3, {}, ["synthese"], true]) {
    assert.equal(P.vueInitiale({ memorisee: x }), "frise", JSON.stringify(x));
  }
});

test("vue demandée par un lien / une notification → elle l'emporte sur le choix retenu ; demande inconnue → ignorée", () => {
  assert.equal(P.vueInitiale({ demandee: "synthese", memorisee: "avancement" }), "synthese");
  assert.equal(P.vueInitiale({ demandee: "planning", memorisee: "frise" }), "planning");
  assert.equal(P.vueInitiale({ demandee: "avancement" }), "avancement");
  assert.equal(P.vueInitiale({ demandee: "inconnue", memorisee: "planning" }), "planning");
  assert.equal(P.vueInitiale({ demandee: "inconnue", memorisee: "inconnue" }), "frise");
});

test("liens existants : le filtre « statut » ouvre toujours la Synthèse ; fiche, actions ou rien → aucune vue imposée", () => {
  assert.equal(P.vueDemandeeParCible({ action: "filter", key: "statut", value: "Actif" }), "synthese");
  assert.equal(P.vueInitiale({ demandee: P.vueDemandeeParCible({ action: "filter", key: "statut" }), memorisee: "frise" }), "synthese");
  for (const c of [null, undefined, { action: null, id: null, key: "", value: "" }, { action: "open", id: "c1" }, { action: "actions", id: "c1", actionId: "a1" },
    { action: "filter", key: "autre" }]) {
    assert.equal(P.vueDemandeeParCible(c), null, JSON.stringify(c));
  }
  // La cible est lue par readNavTarget (même fonction que l'effet de navigation), à l'arrivée comme ensuite.
  assert.match(V2, /useState\(\(\) => vueInitiale\(\{ demandee: vueDemandeeParCible\(readNavTarget\(initialFilter\)\), memorisee: lireVueMemorisee\(\) \}\)\)/);
  assert.match(V2, /const cible = readNavTarget\(initialFilter\);/);
  assert.match(V2, /else if \(vueDemandeeParCible\(cible\)\) \{ setVue\(vueDemandeeParCible\(cible\)\); setEcran\(\{ type: "crm" \}\); \}/);
  // Fiche / actions / étude patrimoniale : mêmes écrans qu'avant.
  assert.match(V2, /if \(\(cible\.action === "open" \|\| cible\.action === "actions"\) && cible\.id\)/);
  assert.match(V2, /initialFilter\?\.onglet === "structuration" \? \{ type: "mission", clientId: cible\.id, dossierId: ETUDE \} : \{ type: "client", clientId: cible\.id, onglet: initialFilter\?\.onglet, actionEnAvant: cible\.actionId \|\| null \}/);
});

test("« Frise & cartes » en premier dans VUES_CRM et dans la barre ; les autres dans leur ordre d'avant, « Archives » en dernier (crm-frise-4-phases, tâche 4) ; libellés inchangés", () => {
  assert.deepEqual(VUES_CRM[0], { cle: "frise", libelle: "Frise & cartes" });
  assert.deepEqual(VUES_CRM.map((v) => v.libelle), ["Frise & cartes", "Synthèse", "Avancement", "Actions & planning", "Archives"]);
  assert.deepEqual(P.vuesOrdonnees(VUES_CRM).map((v) => v.cle), ["frise", "avancement", "synthese", "planning", "archive"]);
  assert.equal(new Set(VUES_CRM.map((v) => v.cle)).size, 5, "aucune vue en double");
  assert.match(V2, /vues=\{vuesOrdonnees\(VUES_CRM\)\}/);
});

test("stockage : clé dédiée ; lu à l'arrivée, écrit à chaque changement de vue du conseiller, jamais par un lien ; module sans stockage", () => {
  assert.equal(P.CLE_VUE_MEMORISEE, "crm.vue");
  assert.ok(!/localStorage|sessionStorage|window\.|document\.|Date\.now|new Date\(\)|supabase/.test(MOD), "crmPresentation reste pur");
  assert.match(V2, /const lireVueMemorisee = \(\) => \{ try \{ return localStorage\.getItem\(CLE_VUE_MEMORISEE\); \} catch \{ return null; \} \};/);
  assert.match(V2, /const memoriserVue = \(v\) => \{ try \{ localStorage\.setItem\(CLE_VUE_MEMORISEE, v\); \} catch \{/);
  const changer = V2.slice(V2.indexOf("const changerVue = (v) => {"), V2.indexOf("};", V2.indexOf("const changerVue = (v) => {")));
  assert.match(changer, /setVue\(v\);\s*memoriserVue\(v\);/, "le choix est écrit au changement de vue");
  assert.match(V2, /onVue=\{changerVue\}/, "la barre des vues passe par changerVue");
  assert.equal((V2.match(/memoriserVue\(/g) || []).length, 1, "une seule écriture : le clic du conseiller (un lien n'écrase pas son choix)");
  assert.equal((V2.match(/localStorage\./g) || []).length, 2, "une lecture, une écriture, rien d'autre");
  assert.ok(!/VUE_PAR_DEFAUT/.test(V2), "la vue d'arrivée ne se décide que dans vueInitiale");
});

// Projet crm-frise-4-phases, tâche 3 : la frise devient 4 colonnes (une par phase). Sur téléphone, les colonnes passent
// en liste, l'une sous l'autre (plus de défilement horizontal) ; sur bureau, 4 colonnes bornées (minmax(0,1fr)).
test("téléphone : les 4 colonnes de phases passent en liste (aucun défilement de côté) ; bureau : 4 colonnes bornées", () => {
  const m = blocMedia(COMP, "@media (max-width:767px){");
  assert.ok(m, "bloc téléphone (767 px, seuil de useIsMobile) présent dans CrmFriseCartes");
  assert.match(lire("src/hooks.js"), /const requete = "\(max-width: 767px\)";/);
  assert.match(m, /\.crm-colonnes\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(m, /\.crm-cas\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(COMP, /\.crm-colonnes\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.ok(!/overflow-x:auto|nowrap/.test(COMP.slice(COMP.indexOf("const CSS"), COMP.indexOf("`;", COMP.indexOf("const CSS")))), "aucun défilement horizontal");
  assert.match(COMP, /className="crm-colonnes"/);
  assert.match(COMP, /className="crm-colonne"/);
});

test("téléphone : cartes en une colonne ; boutons de carte de 40 px au moins, qui passent à la ligne", () => {
  const m = blocMedia(COMP, "@media (max-width:767px){");
  assert.match(COMP, /\.crm-colonne\{display:grid;grid-template-columns:minmax\(0,1fr\)/, "cartes d'une colonne : une seule colonne");
  assert.match(m, /\.crm-carte-actions\{flex-wrap:wrap\}/);
  const h = m.match(/\.crm-carte-actions \.inv-btn\{[^}]*min-height:(\d+)px/);
  assert.ok(h && Number(h[1]) >= 40, "hauteur tactile ≥ 40 px");
  assert.match(COMP, /<div className="crm-carte-actions"/);
  // Les trois boutons de la carte portent bien inv-btn (Faire le point, Appeler / Pas de numéro, Fiche →).
  const actions = COMP.slice(COMP.indexOf('<div className="crm-carte-actions"'), COMP.indexOf("</article>"));
  assert.equal((actions.match(/className="inv-btn[^"]*"/g) || []).length, 4, "Faire le point, Appeler, Pas de numéro, Fiche →");
});

test("téléphone : le panneau « Faire le point » occupe toute la largeur (règle des fenêtres d'Invest)", () => {
  assert.match(COMP, /<PanneauLateral /);
  assert.match(UI, /className="inv-fenetre-fond inv-fenetre-sur-barre"/);
  assert.match(UI, /className="inv-fenetre"/);
  const debut = SHARED.indexOf("@media(max-width:767px){");
  const mobile = SHARED.slice(debut, SHARED.indexOf("@media print{", debut));
  const boite = mobile.slice(mobile.indexOf("\n  .inv-fenetre{"), mobile.indexOf("}", mobile.indexOf("\n  .inv-fenetre{")));
  assert.match(boite, /width:100%!important/);
  assert.match(boite, /max-width:100%!important/);
});

test("aucun autre comportement : vues et filtres inchangés, aucune écriture en base", () => {
  for (const v of ["synthese", "avancement", "planning", "frise"]) assert.match(V2, new RegExp(`vue === "${v}"`));
  assert.ok(!/\.(update|insert|delete|upsert)\(/.test(V2 + COMP));
});

test("workflow : une étape dans un lot rapides-*, if: !cancelled()", () => {
  const i = WF.indexOf("node scripts/verif-crm-frise-par-defaut.mjs");
  assert.ok(i > 0, "étape présente");
  assert.equal(WF.split("node scripts/verif-crm-frise-par-defaut.mjs").length, 2, "une seule étape");
  const lot = [...WF.slice(0, i).matchAll(/^  ([a-z0-9-]+):$/gm)].pop()[1];
  assert.match(lot, /^rapides-/);
  assert.match(WF.slice(WF.lastIndexOf("- name:", i), i), /if: \$\{\{ !cancelled\(\) \}\}/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
