#!/usr/bin/env node
// Vérifie l'étude en onglets de Profero Plan (projet design-profero-plan, tâche 3).
//
//   node scripts/verif-plan-design-onglets.mjs
//
// Affichage seulement, aucun calcul changé :
//   1. liste des onglets d'une étude : Niveaux, Plan, Relevé technique, Découpes, Usages, Exports ;
//   2. « faire d'abord » : sans niveau ou sans plan, l'onglet dit quoi faire et mène à l'onglet où le faire ;
//      un état inconnu (plans pas encore lus, lecture impossible) n'est jamais présenté comme « aucun plan » ;
//   3. position mémorisée (onglet, sous-onglet du plan, niveau) ; illisible → onglet Niveaux ;
//   4. un seul contenu monté à la fois (ContenuOngletEtude), blocs déplacés tels quels ;
//   5. barre d'onglets au style de Rénovation, visible en défilant, défilable sur téléphone ;
//   6. assistant IA en panneau latéral repliable (plein écran sur téléphone), contexte = niveau courant ;
//   7. « Importer le relevé » en bouton principal sur un niveau sans plan ; composants courts ; journal des MAJ.
//
// Node pur, aucune dépendance, aucun réseau, aucune base. Données fictives.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const DOS = "src/Division/ecrans";
const O = await charger(`${DOS}/etude/ongletsEtude.mjs`);

// ── 1. Liste des onglets ─────────────────────────────────────────────────────
ok(JSON.stringify(O.ONGLETS_ETUDE.map((o) => [o.cle, o.libelle])) === JSON.stringify([
  ["niveaux", "Niveaux"], ["plan", "Plan"], ["releve", "Relevé technique"], ["decoupes", "Découpe"], ["usages", "Usages"], ["exports", "Export"]]),
  "onglets d'une étude : Niveaux, Plan, Relevé technique, Découpe, Usages, Export (singulier, tâche 6)");
ok(O.ONGLET_PAR_DEFAUT === "niveaux" && O.ongletValide("inconnu") === "niveaux" && O.ongletValide("usages") === "usages", "onglet par défaut : Niveaux");
ok(O.ONGLETS_ETUDE.filter((o) => o.niveau).map((o) => o.cle).join() === "plan,releve,decoupes,usages,exports",
  "onglets qui dépendent d'un niveau : tous sauf Niveaux");
ok(O.ONGLETS_ETUDE.filter((o) => o.planRequis).map((o) => o.cle).join() === "decoupes,usages,exports",
  "onglets qui demandent un plan importé : Découpes, Usages, Exports (Plan propose l'import, Relevé technique se remplit sans plan)");
ok(JSON.stringify(O.VUES_ONGLET_PLAN) === JSON.stringify(["plan", "contraintes"]), "onglet Plan : sous-onglets « Plan et import » et « Contraintes »");
ok(O.ONGLETS_ETUDE.every((o) => !/\b(3A|3B|PRO|BEDROOM|UNKNOWN)\b/.test(o.libelle)), "aucun code technique dans les libellés d'onglets");

// ── 2. « Faire d'abord » ─────────────────────────────────────────────────────
const lus = (nombre) => ({ charge: true, nombre, erreur: null });
for (const cle of ["plan", "releve", "decoupes", "usages", "exports"]) {
  const a = O.aideAFaire(cle, { niveaux: lus(0), niveauChoisi: false, plan: null });
  ok(a && a.cle === "sans-niveau" && a.vers === "niveaux" && /onglet Niveaux/.test(a.texte) && /Aller à l'onglet Niveaux/.test(a.bouton),
    `${cle} sans aucun niveau : « ${a?.texte} » + bouton « ${a?.bouton} »`);
}
for (const cle of ["decoupes", "usages", "exports"]) {
  const a = O.aideAFaire(cle, { niveaux: lus(2), niveauChoisi: true, plan: false });
  ok(a && a.cle === "sans-plan" && a.vers === "plan" && /Importez d'abord le relevé du niveau dans l'onglet Plan/.test(a.texte) && a.bouton === "Aller à l'onglet Plan",
    `${cle} sur un niveau sans plan : « ${a?.texte} »`);
  ok(O.aideAFaire(cle, { niveaux: lus(2), niveauChoisi: true, plan: true }) === null, `${cle} avec un plan : contenu affiché`);
  ok(O.aideAFaire(cle, { niveaux: lus(2), niveauChoisi: true, plan: null }) === null,
    `${cle}, plans pas encore lus ou illisibles : pas de « aucun plan » affirmé (le panneau du plan lit lui-même et le dit)`);
}
ok(O.aideAFaire("plan", { niveaux: lus(1), niveauChoisi: true, plan: false }) === null, "Plan sur un niveau sans plan : l'onglet propose l'import (pas de renvoi ailleurs)");
ok(O.aideAFaire("releve", { niveaux: lus(1), niveauChoisi: true, plan: false }) === null, "Relevé technique sans plan : les fiches restent accessibles");
ok(O.aideAFaire("niveaux", { niveaux: lus(0) }) === null, "Niveaux : jamais de renvoi (c'est là qu'on ajoute bâtiments et niveaux)");
ok(O.aideAFaire("decoupes", { niveaux: { charge: false, nombre: 0, erreur: null } }) === null
  && O.aideAFaire("decoupes", { niveaux: { charge: true, nombre: 0, erreur: "réseau" } }) === null,
  "niveaux en cours de lecture ou illisibles : jamais « aucun niveau » (l'écran affiche « Chargement » ou « Niveaux illisibles »)");
ok(O.aideAFaire("usages", { niveaux: lus(3), niveauChoisi: false, plan: null })?.cle === "niveau-a-choisir", "aucun niveau choisi : « Choisissez le niveau à afficher »");

// ── 3. Position mémorisée, niveau courant ────────────────────────────────────
const memoire = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
{
  const st = memoire();
  ok(JSON.stringify(O.lirePosition(st, "e1")) === JSON.stringify({ onglet: "niveaux", vuePlan: "plan", niveauId: null }), "étude jamais ouverte : onglet Niveaux");
  O.ecrirePosition(st, "e1", { onglet: "usages", vuePlan: "contraintes", niveauId: "n2" });
  ok(JSON.stringify(O.lirePosition(st, "e1")) === JSON.stringify({ onglet: "usages", vuePlan: "contraintes", niveauId: "n2" }), "position retrouvée en rouvrant l'étude (onglet, sous-onglet, niveau)");
  ok(O.lirePosition(st, "e2").onglet === "niveaux", "position propre à chaque étude");
  st.setItem(O.cleMemoire("e3"), "{pas du json");
  ok(O.lirePosition(st, "e3").onglet === "niveaux", "position illisible : onglet Niveaux");
  st.setItem(O.cleMemoire("e4"), JSON.stringify({ onglet: "piege", vuePlan: "decoupes", niveauId: { x: 1 } }));
  ok(JSON.stringify(O.lirePosition(st, "e4")) === JSON.stringify({ onglet: "niveaux", vuePlan: "plan", niveauId: null }), "valeurs inconnues ignorées");
  const casse = { getItem: () => { throw new Error("refusé"); }, setItem: () => { throw new Error("refusé"); } };
  ok(O.lirePosition(casse, "e1").onglet === "niveaux" && O.lirePosition(null, "e1").onglet === "niveaux", "stockage indisponible : onglet Niveaux");
  O.ecrirePosition(casse, "e1", { onglet: "plan" }); O.ecrirePosition(null, "e1", { onglet: "plan" });
  ok(true, "stockage indisponible : l'écriture n'interrompt rien");
}
{
  const N = [{ id: "a", libelle: "RDC", batiment_id: "b1" }, { id: "b", libelle: "R+1", batiment_id: "b1" }, { id: "c", libelle: "RDC", batiment_id: "b2" }];
  ok(O.niveauParDefaut(N, { b: { version: 2 } }, null)?.id === "b", "niveau courant à l'ouverture : le premier qui a un plan");
  ok(O.niveauParDefaut(N, { b: { version: 2 } }, "c")?.id === "c", "niveau courant à l'ouverture : celui mémorisé d'abord");
  ok(O.niveauParDefaut(N, {}, "disparu")?.id === "a" && O.niveauParDefaut([], {}, "a") === null, "aucun plan : le premier niveau ; aucun niveau : aucun");
  ok(O.libelleNiveau(N[2], [{ id: "b1", libelle: "Bât. A" }, { id: "b2", libelle: "Bât. B" }]) === "Bât. B · RDC" && O.libelleNiveau(N[0], [{ id: "b1", libelle: "Bât. A" }]) === "RDC",
    "sélecteur : bâtiment cité seulement quand l'étude en a plusieurs");
}
ok(!/supabase|Date\.now|new Date|Math\.random|window|document/.test(lire(`${DOS}/etude/ongletsEtude.mjs`)) && lire(`${DOS}/etude/ongletsEtude.js`).trim() === 'export * from "./ongletsEtude.mjs";',
  "ongletsEtude.mjs : module pur (stockage reçu en paramètre), façade .js");

// ── 4. Un seul contenu monté à la fois ───────────────────────────────────────
const E = lire(`${DOS}/EcranEtude.jsx`);
const C = lire(`${DOS}/etude/ContenuOngletEtude.jsx`);
const compte = (src, re) => (src.match(re) || []).length;
ok(compte(E, /<BarreOngletsEtude /g) === 1 && compte(E, /<ContenuOngletEtude /g) === 1, "EcranEtude : une barre d'onglets, un contenu");
ok(!/<(BlocBatiments|BlocRepriseVisite|PanneauPlan|PanneauReleve|PanneauAssistant) /.test(E), "EcranEtude : plus aucun bloc empilé (visite, niveaux, plan, relevé, assistant)");
ok(/if \(onglet === "niveaux"\) \{\s*return \(/.test(C) && compte(C, /<BlocBatiments /g) === 1 && compte(C, /<BlocRepriseVisite /g) === 1,
  "onglet Niveaux : visite terrain du bien + bâtiments et niveaux, et rien d'autre");
ok(compte(C, /<PanneauPlan /g) === 1 && compte(C, /<PanneauReleve /g) === 1 && /let corps;/.test(C) && compte(C, /\{corps\}/g) === 1,
  "autres onglets : un seul « corps » affiché (plan ou relevé, jamais les deux)");
ok(/vue=\{onglet === "plan" \? p\.vuePlan : o\.vue\}/.test(C) && /onglets=\{onglet === "plan" \? VUES_ONGLET_PLAN : \[o\.vue\]\}/.test(C),
  "Plan : sous-onglets Plan et import / Contraintes ; Découpes, Usages, Exports : la vue seule, sans sous-onglets");
const PP = lire(`${DOS}/plan/PanneauPlan.jsx`);
ok(/const vue = vueImposee \?\? vueLocale;/.test(PP) && /ONGLETS\.filter\(\(\[k\]\) => onglets\.includes\(k\)\)/.test(PP) && /v && onglets\.length > 1 &&/.test(PP),
  "PanneauPlan : vue choisie par l'onglet de l'étude, sous-onglets filtrés (sans onglets : rendu d'avant)");
ok(/!v && plan\.charge && !plan\.erreur && messageSansPlan && vue !== "plan" && vue !== "contraintes" \? messageSansPlan/.test(PP),
  "PanneauPlan : sans plan (lecture réussie), Découpes / Usages / Exports disent quoi faire d'abord au lieu d'afficher l'import");
ok(/<SelecteurNiveau /.test(C) && /onChoisir=\{p\.onChoisirNiveau\}/.test(C) && /<AFaire /.test(C), "onglets d'un niveau : sélecteur de niveau en tête, « faire d'abord » sinon");
ok(/Chargement des niveaux…/.test(C) && /Niveaux illisibles/.test(C), "niveaux en lecture ou illisibles : dit tel quel (jamais un onglet vide)");
const NC = lire(`${DOS}/etude/NiveauCourant.jsx`);
ok(/onClick=\{\(\) => onAller\(aide\.vers\)\} style=\{s\.boutonPrincipal\(\)\}/.test(NC) && /data-plan-etude-a-faire=\{aide\.cle\}/.test(NC),
  "« faire d'abord » : bouton principal qui mène à l'onglet où le faire");
ok(/" — aucun plan"/.test(NC) && /état des plans inconnu/.test(NC), "sélecteur : « aucun plan » seulement si les plans sont lus ; sinon « état des plans inconnu »");

// ── 5. Barre d'onglets ───────────────────────────────────────────────────────
const B = lire(`${DOS}/etude/BarreOngletsEtude.jsx`);
// Tâche 10a : sur écran étroit (≤ 600 px), les onglets passent sur deux lignes de 4 cases (verif-plan-design-telephone).
ok(/role="tablist"/.test(B) && /role="tab" aria-selected=\{onglet === o\.cle\}/.test(B) && /\.\.\.s\.onglet\(onglet === o\.cle\), \.\.\.\(etroit \? \{[^}]*\} : \{ whiteSpace: "nowrap", flexShrink: 0 \}\)/.test(B),
  "barre d'onglets : style « onglet » partagé (onglet ouvert souligné et surligné), libellés sur une ligne (hors téléphone)");
ok(/position: "sticky", top: 0/.test(B), "barre d'onglets visible en faisant défiler l'étude");
ok(/flex: 1, minWidth: 0, overflowX: "auto"/.test(B) && /scrollIntoView/.test(B), "téléphone : la barre défile horizontalement, l'onglet ouvert reste visible");
ok(/data-plan-etude-assistant-bouton/.test(B) && /aria-expanded=\{assistantOuvert\}/.test(B) && /s\.choix\(assistantOuvert\)/.test(B) && /flexShrink: 0/.test(B),
  "bouton « Assistant » dans la barre, toujours visible, surligné quand le panneau est ouvert");

// ── 6. Assistant latéral ─────────────────────────────────────────────────────
const A = lire(`${DOS}/etude/AssistantLateral.jsx`);
ok(/position: "fixed"/.test(A) && /display: ouvert \? "flex" : "none"/.test(A) && /pleinEcran \? \{ inset: 0, width: "100%" \}/.test(A),
  "assistant : panneau fixé à droite, replié sans être démonté (conversation gardée), plein écran sur téléphone");
ok(/niveauOuvert=\{niveauOuvert\}/.test(A) && /niveauOuvert=\{niveauOuvert\}/.test(E.slice(E.indexOf("<AssistantLateral"))), "assistant : contexte = niveau courant, comme avant");
ok(/assistant\.monte && \(/.test(E) && /useState\(\{ ouvert: false, monte: false \}\)/.test(E), "assistant replié à l'ouverture de l'étude, monté au premier clic");
ok(/const pleinEcran = largeur < 760;/.test(E) && /paddingRight: decalage/.test(E), "grand écran : l'étude se décale pour rester lisible à côté de l'assistant");

// ── 7. Divers ────────────────────────────────────────────────────────────────
// Tâche 5 : le tableau des niveaux est devenu des cartes (etude/CarteNiveau.jsx, verif-plan-design-niveaux).
const CN = lire(`${DOS}/etude/CarteNiveau.jsx`);
ok(/a\.principal \? s\.boutonPrincipal\(\) : s\.bouton\(\)/.test(CN) && /<CarteNiveau /.test(lire(`${DOS}/BlocBatiments.jsx`)),
  "niveau sans plan : « Importer le relevé » en bouton principal (plus d'aspect désactivé)");
ok(/ouvrirPlan = \(n\) => \{ setNiveauOuvert\(n\); setVuePlan\("plan"\); setOnglet\("plan"\); \}/.test(E), "« Importer le relevé / Voir le plan » mène à l'onglet Plan du niveau");
for (const f of ["EcranEtude.jsx", "etude/BarreOngletsEtude.jsx", "etude/ContenuOngletEtude.jsx", "etude/NiveauCourant.jsx", "etude/AssistantLateral.jsx", "etude/useNiveauxEtude.js", "etude/ongletsEtude.mjs"]) {
  const n = lire(`${DOS}/${f}`).split("\n").length;
  ok(n < 200, `${f} : composant court (${n} lignes)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /onglets/i.test(x.titre));
ok(j && j.quoi && j.comment && j.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : entrée du 16/12/2026 (étude en onglets)");

console.log(`verif-plan-design-onglets : OK (${nb} contrôles)`);
