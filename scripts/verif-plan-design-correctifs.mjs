#!/usr/bin/env node
// Vérifie les correctifs immédiats de l'interface de Profero Plan (projet design-profero-plan, tâche 1).
//
//   node scripts/verif-plan-design-correctifs.mjs
//
// Affichage seulement, aucun calcul changé :
//   1. barres de complétude du bilan : largeur « 0% » sans espace (« 0 % » est ignoré par le navigateur et la
//      barre s'affichait pleine) ; aucune largeur ou hauteur CSS écrite « N % » dans src/Division/ecrans ;
//   2. « Renseigner :e chute EU/EV confirmée » corrigé à l'affichage (« Renseigner : chute EU/EV confirmée ») ;
//      la sortie du bilan reste celle des réponses de référence de Profero Plan (tests/division/) ;
//   3. « Confirmer les 0 usage(s) proposé(s) » masqué quand il n'y a rien à confirmer ; deux découpes au même
//      nom distinguées dans le sélecteur (numéro et date de création) ;
//   4. fiches A–F : la valeur vide s'écrit « Inconnu » une seule fois (tâche 6 : une seule commande par question,
//      case « à confirmer ») ; marquée « connu » sans valeur, le texte le dit (un vide n'est jamais une donnée) ;
//   5. sélecteur de fichier des métrés : bouton en français, sélecteur natif (anglais) masqué.
//
// Node pur, aucune dépendance, aucun réseau, aucune base. Données fictives.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const E = await charger("src/Division/ecrans/releve/ecranReleve.mjs");
const U = await charger("src/Division/ecrans/usages/usagesEcran.mjs");

// ── 1. Barres de complétude ─────────────────────────────────────────────────
ok(E.largeurBarre(0) === "0%" && E.largeurBarre(1) === "100%" && E.largeurBarre(0.5) === "50%" && E.largeurBarre(0.333) === "33%",
  "largeur des barres : 0 → « 0% », 1 → « 100% », sans espace");
ok(E.largeurBarre(null) === "0%" && E.largeurBarre(Number.NaN) === "0%" && E.largeurBarre(-1) === "0%" && E.largeurBarre(2) === "100%",
  "largeur des barres : valeur absente ou hors bornes → jamais une barre pleine par erreur");
const BILAN = lire("src/Division/ecrans/releve/BilanReleve.jsx");
ok(/width: largeurBarre\(s\.completeness\)/.test(BILAN) && !/width: pct\(/.test(BILAN), "BilanReleve : la barre utilise largeurBarre");
ok(/\{pct\(s\.completeness\)\}/.test(BILAN) && /=> `\$\{Math\.round\(x \* 100\)\} %`/.test(BILAN), "BilanReleve : le texte affiché reste « 0 % » (typographie française)");
const fichiers = (dir) => readdirSync(join(racine, dir)).flatMap((f) => {
  const rel = `${dir}/${f}`;
  return statSync(join(racine, rel)).isDirectory() ? fichiers(rel) : /\.(jsx?|mjs)$/.test(f) ? [rel] : [];
});
const ECRANS = fichiers("src/Division/ecrans");
const fautifs = ECRANS.filter((f) => /(width|height|left|top|right|bottom|flexBasis|maxWidth|minWidth)\s*:\s*`[^`]*\} %`/.test(lire(f)));
ok(fautifs.length === 0, `aucune dimension CSS écrite « N % » avec une espace dans src/Division/ecrans (${ECRANS.length} fichiers lus)${fautifs.length ? ` : ${fautifs.join(", ")}` : ""}`);

// ── 2. « Renseigner : chute EU/EV confirmée » ───────────────────────────────
ok(E.libelleSuggestion("Renseigner :e chute EU/EV confirmée") === "Renseigner : chute EU/EV confirmée"
  && E.libelleSuggestion("Renseigner :e fenêtre confirmée") === "Renseigner : fenêtre confirmée",
  "libellé affiché : « Renseigner : chute EU/EV confirmée », « Renseigner : fenêtre confirmée »");
ok(E.libelleSuggestion("Renseigner : passage intérieur connu") === "Renseigner : passage intérieur connu"
  && E.libelleSuggestion("Plan importé") === "Plan importé", "libellé affiché : les autres compléments inchangés");
ok(/suggestionsRegroupees\(suggestionsAffichees\(/.test(BILAN) && /traduireTexte\(libelleSuggestion\(s\.action\)\)/.test(lire("src/Division/ecrans/releve/ecranReleve.mjs")),
  "BilanReleve : les compléments prioritaires passent par libelleSuggestion (via suggestionsRegroupees, tâche 6)");
const REF = JSON.parse(lire("tests/division/releve/cas-releve.json"));
const actions = JSON.stringify(REF).match(/"action":"[^"]*"/g) || [];
ok(actions.some((a) => a.includes("Renseigner :e ")), "réponses de référence de Profero Plan : « Renseigner :e » y figure (sortie du bilan non modifiée)");
ok(actions.map((a) => JSON.parse(`{${a}}`).action).every((a) => !E.libelleSuggestion(a).includes(":e ")),
  `réponses de référence : aucun des ${actions.length} compléments ne s'affiche « :e »`);
ok(lire("src/Division/releve/bilan.mjs").includes('.replaceAll("Aucun", "Renseigner :").replaceAll("Aucune", "Renseigner :")'),
  "bilan.mjs inchangé (identique à Profero Plan : la correction est faite à l'affichage)");

// ── 3. Usages : bouton masqué à 0, découpes au même nom distinguées ─────────
const SAISIE = lire("src/Division/ecrans/usages/SaisieUsages.jsx");
ok(/\{b\.proposes > 0 && \(\s*<button type="button" data-plan-v2-confirmer-usages=""/.test(SAISIE),
  "« Confirmer les N usage(s) proposé(s) » affiché seulement s'il y a au moins un usage proposé");
const v = (id, created_at, libelle = "Variante de Scénario 1") => ({ id, libelle, origine: "MANUAL", version_plan: 3, created_at });
const l = U.libellesVariantes([v("b", "2026-12-16T09:42:10Z"), v("a", "2026-12-16T09:40:00Z"), v("c", "2026-12-15T08:00:00Z", "Variante de Scénario 2")]);
ok(l.a === "Variante de Scénario 1 · copie de travail · plan version 3 · n° 1 · 16/12 10:40"
  && l.b === "Variante de Scénario 1 · copie de travail · plan version 3 · n° 2 · 16/12 10:42", `deux copies au même nom distinguées (n° et heure de Paris) : « ${l.a} », « ${l.b} »`);
ok(l.c === "Variante de Scénario 2 · copie de travail · plan version 3", "nom unique : libellé inchangé");
ok(new Set(Object.values(U.libellesVariantes([v("x", null), v("y", null)]))).size === 2, "date de création absente : les deux copies restent distinctes (numéro)");
ok(/libellesVariantes\(ctx\?\.variantes\)/.test(lire("src/Division/ecrans/usages/PanneauUsages.jsx")), "PanneauUsages : sélecteur « Découpe » alimenté par libellesVariantes");

// ── 4. Fiches A–F : « inconnu » une seule fois ──────────────────────────────
// Tâche 6 : une seule commande par question (valeur + case « à confirmer ») ; la valeur vide s'écrit « Inconnu ».
ok(E.libelleValeurVide("UNKNOWN") === "Inconnu" && E.libelleValeurVide("TO_CONFIRM") === "Inconnu",
  "valeur vide : « Inconnu », écrit une seule fois (plus de liste d'état à côté)");
ok(/connu/.test(E.libelleValeurVide("KNOWN")) && E.libelleValeurVide("KNOWN") !== "Inconnu",
  "valeur vide marquée « Connu » (ancienne saisie) : le texte le dit (un vide n'est jamais une donnée)");
const FICHE = lire("src/Division/ecrans/releve/FicheRubriques.jsx");
ok(!/<option value="">inconnu<\/option>/.test(FICHE) && !/placeholder="inconnu"/.test(FICHE) && (FICHE.match(/<option value="">\{vide\}<\/option>/g) || []).length === 2
  && /const vide = libelleValeurVide\(d\.status\)/.test(FICHE), "FicheRubriques : valeur vide écrite par libelleValeurVide (listes et champs)");
ok(/basculerAConfirmer\(d, e\.target\.checked\)/.test(FICHE) && E.STATUT_LIBELLE.UNKNOWN === "Inconnu", "FicheRubriques : l'état reste visible (case « à confirmer », vide = « Inconnu »)");

// ── 5. Sélecteur de fichier en français ─────────────────────────────────────
const CMP = lire("src/Division/ecrans/releve/ComparaisonMetres.jsx");
ok(/Choisir les métrés \(PDF ou JSON\)/.test(CMP) && /Aucun fichier choisi/.test(CMP) && /entree\.current\?\.click\(\)/.test(CMP),
  "comparaison aux métrés : bouton « Choisir les métrés (PDF ou JSON) », « Aucun fichier choisi »");
const natifs = ECRANS.flatMap((f) => (lire(f).match(/<input[^>]*type="file"[^>]*>/gs) || []).map((t) => [f, t]));
ok(natifs.length >= 2 && natifs.every(([, t]) => /display: "none"/.test(t)),
  `sélecteurs de fichier natifs (anglais) tous masqués dans src/Division/ecrans (${natifs.length})`);

console.log(`\n${nb} contrôles réussis.`);
