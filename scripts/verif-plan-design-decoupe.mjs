#!/usr/bin/env node
// Vérifie l'onglet « Découpe » de Profero Plan, plus simple à lancer (projet
// design-profero-plan, tâche 7, constats A4 et A5 de l'audit : avec « 3 logements
// exacts » par défaut, la première recherche ne donnait aucune découpe ; chaque
// carte de scénario avait plusieurs boutons de même poids).
//
//   node scripts/verif-plan-design-decoupe.mjs
//
//   1. réglages : une NOUVELLE recherche propose « Exploration » ; les défauts d'origine
//      (SAISIE_PAR_DEFAUT, 3 logements) restent ceux de Profero Plan ; les réglages
//      enregistrés d'une recherche sont relus tels quels (aller-retour exact sur toutes
//      les réponses de référence), jamais remplacés par l'exploration ;
//   2. générateur inchangé, sur le plan de test plateau_m.dxf (exemple issu des tests,
//      données fictives, tests/division/references/) : réglages d'une nouvelle recherche
//      → au moins un scénario (ancien défaut → aucun, c'est le constat A4) ; paramètres
//      des références → scénarios IDENTIQUES aux références (plateau_m et enfilade_m) ;
//   3. aucune découpe : message qui dit pourquoi (raisons du générateur, recherche allée
//      au bout ou coupée par sa limite de temps / de regroupements), bouton « Relancer en
//      exploration » seulement si la recherche visait un nombre exact, relance avec les
//      mêmes réglages en exploration ;
//   4. carte de scénario : un seul bouton principal (« Retenir ce scénario »), pastille
//      « Retenu », « Afficher sur le plan » en secondaire, « Comparer » et « Modifier la
//      distribution » dans le menu « Plus » ;
//   5. paramètres : type de découpe, nombre de logements et gamme visibles ; typologies,
//      surfaces de confort, circulations, numéro de tirage dans « Réglages avancés » replié ;
//   6. composants courts ; journal des MAJ ; étape du workflow.
//
// Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const TOL = 1e-6;
function ecarts(o, a, ch = "", out = []) {
  if (out.length > 8) return out;
  if (typeof a === "number" && typeof o === "number") { if (!(Math.abs(o - a) <= TOL)) out.push(`${ch} : ${o} ≠ ${a}`); }
  else if (Array.isArray(a)) {
    if (!Array.isArray(o) || o.length !== a.length) out.push(`${ch} : longueur ${o?.length} ≠ ${a.length}`);
    else a.forEach((x, i) => ecarts(o[i], x, `${ch}[${i}]`, out));
  } else if (a && typeof a === "object") {
    if (!o || typeof o !== "object") out.push(`${ch} : objet attendu`);
    else {
      for (const k of Object.keys(a)) ecarts(o[k], a[k], `${ch}.${k}`, out);
      for (const k of Object.keys(o)) if (!(k in a)) out.push(`${ch}.${k} : en trop`);
    }
  } else if (o !== a) out.push(`${ch} : ${JSON.stringify(o)?.slice(0, 100)} ≠ ${JSON.stringify(a)?.slice(0, 100)}`);
  return out;
}
const pareil = (o, a) => ecarts(o, a).length === 0;

const DOS = "src/Division/ecrans/decoupes";
const D = await charger(`${DOS}/decoupes.mjs`);
const { normaliserParametres, generer } = await charger("src/Division/generateur/generateur.mjs");

// ── 1. Réglages proposés et réglages enregistrés ─────────────────────────────
const SRC_D = lire(`${DOS}/decoupes.mjs`);
ok(!/supabase|Date\.now|new Date|Math\.random/.test(SRC_D.replace(/\/\/[^\n]*/g, "")) && lire(`${DOS}/decoupes.js`).trim() === 'export * from "./decoupes.mjs";',
  "decoupes.mjs : module pur, façade decoupes.js");
ok(D.SAISIE_NOUVELLE_RECHERCHE.mode === "auto" && Object.isFrozen(D.SAISIE_NOUVELLE_RECHERCHE),
  "nouvelle recherche : « Exploration » proposée par défaut");
const nouv = normaliserParametres(D.parametresDepuisSaisie(D.SAISIE_NOUVELLE_RECHERCHE));
const anc = normaliserParametres(D.parametresDepuisSaisie(D.SAISIE_PAR_DEFAUT));
ok(nouv.n_units === null && nouv.n_min === 2 && nouv.n_max === 6 && pareil({ ...nouv, n_units: anc.n_units, n_max: anc.n_max }, anc),
  "exploration de 2 à 6 logements ; tous les autres réglages = défauts de Profero Plan (gamme, confort, circulation, tirage, limite de temps)");
ok(D.SAISIE_PAR_DEFAUT.mode === "exact" && D.SAISIE_PAR_DEFAUT.n === "3", "défauts d'origine de Profero Plan inchangés (3 logements exacts), seule la proposition change");
ok(D.saisieInitiale([]) === D.SAISIE_NOUVELLE_RECHERCHE && D.saisieInitiale(undefined) === D.SAISIE_NOUVELLE_RECHERCHE
  && D.saisieInitiale([{ parametres: null }]) === D.SAISIE_NOUVELLE_RECHERCHE, "niveau sans recherche enregistrée (ou paramètres absents) : réglages d'une nouvelle recherche");

const references = (nom) => JSON.parse(lire(`tests/division/references/${nom}.json`)).parcours_application;
const cas = ["plateau_m", "enfilade_m"].flatMap((nom) => references(nom).generateur_3a.map((x) => ({ nom: `${nom} / ${x.nom}`, etat: references(nom).etat_v2, x })));
for (const { nom, x } of cas) {
  const p = x.entree.parametres;
  const relue = D.saisieInitiale([{ parametres: structuredClone(p) }, { parametres: { n_units: null } }]);
  ok(pareil(normaliserParametres(D.parametresDepuisSaisie(relue)), p) && relue.mode === (p.n_units ? "exact" : "auto"),
    `${nom} : réglages enregistrés relus tels quels (${relue.mode === "exact" ? `${relue.n} logements exacts` : `exploration jusqu'à ${relue.nMax}`}, gamme ${relue.gamme}, tirage ${relue.graine})`);
}
const PANNEAU = lire(`${DOS}/PanneauDecoupes.jsx`);
ok(/useState\(SAISIE_NOUVELLE_RECHERCHE\)/.test(PANNEAU) && /if \(gen\.generations\.length\) setSaisie\(saisieInitiale\(gen\.generations\)\)/.test(PANNEAU),
  "écran : formulaire relu de la dernière recherche du niveau s'il y en a une, sinon exploration (rien n'est écrit en base)");

// ── 2. Générateur inchangé, plan de test plateau_m (exemple issu des tests, données fictives) ──
const ligneNiveau = (e) => ({ id: e.niveau.level_id, libelle: e.niveau.label, altitude_m: e.niveau.elevation_m, hsp_m: e.niveau.ceiling_height_m });
const contexte = (etat, e, params) => ({ etat, niveau: ligneNiveau(e), version: { version: e.niveau.plan_version, version_etat: e.niveau.state_version },
  validations: [{ id: "v", type: "GEOMETRY", statut: "VALIDATED", version_plan: e.niveau.plan_version, version_etat: e.niveau.plan_version, created_at: "2026-12-09T09:00:00Z" }],
  configGammes: null, params });
const lancer = (etat, e, saisie) => generer(...D.argumentsGenerateur("generer", contexte(etat, e, D.parametresDepuisSaisie(saisie))));
const plateau = references("plateau_m");
const ePlateau = plateau.generateur_3a.find((x) => x.entree.parametres.tier === "EQUILIBREE").entree;
const premiere = lancer(plateau.etat_v2, ePlateau, D.SAISIE_NOUVELLE_RECHERCHE);
ok(premiere.status === "COMPLETED" && premiere.scenarios.length >= 1,
  `plateau_m : 1re recherche avec les réglages proposés → ${premiere.scenarios.length} scénario(s) (${premiere.scenarios.map((s) => `${s.n_units} lots`).join(", ")})`);
const avant = lancer(plateau.etat_v2, ePlateau, D.SAISIE_PAR_DEFAUT);
ok(avant.status === "NO_SOLUTION" && avant.scenarios.length === 0, "plateau_m : avec l'ancien défaut (3 logements exacts) → aucune découpe (constat A4 de l'audit)");
for (const { nom, etat, x } of cas) {
  const e = x.entree;
  const r = generer(...D.argumentsGenerateur("generer", contexte(etat, e, D.parametresDepuisSaisie(D.saisieDepuisParametres(e.parametres)))));
  const { mesures, ...sans } = r;
  const diff = ecarts(sans, x.resultat);
  ok(diff.length === 0, `${nom} : scénarios identiques à la référence (${x.resultat.status}, ${x.resultat.scenarios.length} scénario(s))${diff.length ? ` — ${diff.join(" | ")}` : ""}`);
}

// ── 3. Aucune découpe : pourquoi, et « Relancer en exploration » ─────────────
const imp = cas.find((c) => /impossible/.test(c.nom));
const a = D.aucunScenario(imp.x.resultat);
ok(a && a.titre === "Aucune découpe ne respecte les paramètres et les données" && a.coupee === false && pareil(a.raisons, imp.x.resultat.diagnostics.reasons) && a.relancerExploration,
  `${imp.nom} : « ${a?.titre} », raisons du générateur telles quelles (${a?.raisons.length}), « Relancer en exploration » proposé`);
const relance = generer(...D.argumentsGenerateur("generer", contexte(imp.etat, imp.x.entree,
  D.parametresDepuisSaisie({ ...D.saisieDepuisParametres(imp.x.resultat.params), mode: "auto" }))));
ok(relance.status === "COMPLETED" && relance.scenarios.length >= 1, `${imp.nom} : relancé en exploration (mêmes réglages) → ${relance.scenarios.length} scénario(s)`);
ok(D.aucunScenario(avant)?.relancerExploration === true, "plateau_m, 3 logements exacts : « Relancer en exploration » proposé");
const base = { status: "NO_SOLUTION", exhaustive: true, scenarios: [], params: { n_units: null, time_limit_s: 10 }, diagnostics: { reasons: ["r"] } };
ok(D.aucunScenario(base).relancerExploration === false, "recherche déjà en exploration : pas de bouton « Relancer en exploration »");
const coupee = D.aucunScenario({ ...base, exhaustive: false });
ok(coupee.coupee && /limite de temps \(10 s\)/.test(coupee.titre) && /d'autres découpes peuvent exister/.test(coupee.titre),
  `recherche coupée par la limite de temps : dit comme tel — « ${coupee.titre} »`);
ok(/limite de regroupements/.test(D.aucunScenario({ ...base, exhaustive: false, diagnostics: { reasons: [], enumeration_capped: true } }).titre),
  "recherche coupée par la limite de regroupements examinés : dit comme tel");
ok(/n'a pas indiqué de raison/.test(D.aucunScenario({ ...base, diagnostics: {} }).raisons[0]), "aucune raison connue : « Le générateur n'a pas indiqué de raison » (jamais une liste vide)");
ok(D.aucunScenario({ ...base, params: undefined }).relancerExploration === true, "réglages inconnus : la relance en exploration reste proposée");
ok(D.aucunScenario(premiere) === null && D.aucunScenario({ ...base, status: "REFUSED" }) === null && D.aucunScenario(null) === null,
  "recherche avec scénarios, refusée ou absente : pas de message « aucune découpe »");
const RES = lire(`${DOS}/ResultatsGeneration.jsx`);
ok(/const aucun = aucunScenario\(run\)/.test(RES) && /titre=\{aucun\.titre\}/.test(RES) && /aucun\.raisons\.map\(\(r, i\) => <li key=\{i\}>\{traduireTexte\(r\)\}/.test(RES)
  && /aucun\.relancerExploration && onRelancerExploration/.test(RES) && /data-plan-v2-relancer-exploration=""/.test(RES) && /"Relancer en exploration"/.test(RES)
  && /!run\.exhaustive && !aucun/.test(RES), "résultats : titre, raisons traduites à l'affichage, bouton « Relancer en exploration »");
ok(/const s2 = \{ \.\.\.\(saisieDepuisParametres\(run\?\.params\) \|\| saisie\), mode: "auto" \};\s*setSaisie\(s2\);\s*lancer\(s2\);/.test(PANNEAU)
  && /onRelancerExploration=\{peutLancer && !lectureSeule \? relancerExploration : null\}/.test(PANNEAU),
  "écran : la relance reprend les réglages de la recherche affichée en exploration, et met le formulaire à jour (pas de relance sur étude archivée ou préparation bloquée)");

// ── 4. Carte de scénario : un seul bouton principal ─────────────────────────
const CARTE = lire(`${DOS}/CarteScenario.jsx`);
ok((CARTE.match(/boutonPrincipal/g) || []).length === 1 && /style=\{s\.boutonPrincipal\(\)\} data-plan-v2-retenir=\{sc\.rank\}>Retenir ce scénario</.test(CARTE),
  "carte : un seul bouton principal, « Retenir ce scénario »");
ok(/\{!lectureSeule && sc\.id && !retenu && \(/.test(CARTE) && /\{retenu && <span data-plan-v2-retenu=\{sc\.rank\}><Pastille genre="valide">✓ Retenu<\/Pastille>/.test(CARTE),
  "scénario retenu : pastille « ✓ Retenu » en tête de carte (aussi en consultation seule), plus de bouton désactivé");
const menu = CARTE.slice(CARTE.indexOf("<MenuPlus "), CARTE.indexOf("</MenuPlus>"));
ok(/data-plan-v2-comparer=/.test(menu) && /data-plan-v2-modifier-distribution=/.test(menu) && /s\.bouton\(/.test(menu) && !/data-plan-v2-afficher/.test(menu),
  "menu « Plus… » : « Comparer » et « Modifier la distribution » (style secondaire)");
ok(/<details data-plan-v2-plus=\{rang\}/.test(CARTE) && !/<details[^>]*\bopen\b/.test(CARTE) && /style=\{s\.bouton\(\)\} aria-pressed=\{affiche\} data-plan-v2-afficher/.test(CARTE),
  "menu fermé par défaut ; « Afficher sur le plan / Masquer du plan » en bouton secondaire");
ok(/\{compare && <Pastille genre="info">à comparer<\/Pastille>\}/.test(CARTE), "scénario coché pour comparaison : visible même menu fermé");

// ── 5. Paramètres : l'essentiel visible, le reste replié ────────────────────
const PG = lire(`${DOS}/ParametresGeneration.jsx`);
const RA = lire(`${DOS}/ReglagesAvances.jsx`);
ok(/libelle="Type de découpe"/.test(PG) && /libelle="Nombre de logements"/.test(PG) && /libelle="Gamme de travaux"/.test(PG) && /<ReglagesAvances /.test(PG),
  "paramètres visibles : type de découpe, nombre de logements, gamme de travaux");
ok(/options=\{\[\{ valeur: "auto", libelle: "Exploration" \}, \{ valeur: "exact", libelle: "Nombre exact" \}\]\}/.test(PG), "« Exploration » en premier choix");
ok(!/Typologie|Confort|Graine|circulationAuto|<Repli/.test(PG), "paramètres : typologies, confort, circulations, tirage absents du haut du formulaire");
ok(/<Repli T=\{T\} titre="Réglages avancés/.test(RA) && !/ouvert/.test(RA) && /Typologie \$\{t\}/.test(RA) && /Surfaces minimales de confort/.test(RA)
  && /circulationAuto/.test(RA) && /Numéro de tirage/.test(RA) && /export function Repli\(\{ T, titre, ouvert = false/.test(lire(`${DOS}/elements.jsx`)),
  "« Réglages avancés » replié par défaut : typologies, surfaces de confort, circulations, numéro de tirage");
ok(/\{!typos\.length && <Alerte genre="bloquant">Aucune typologie cochée/.test(PG), "aucune typologie cochée : raison visible hors du bloc replié (le bouton grisé s'explique)");

// ── 6. Tailles, journal, workflow ────────────────────────────────────────────
for (const f of ["PanneauDecoupes.jsx", "ParametresGeneration.jsx", "ReglagesAvances.jsx", "ResultatsGeneration.jsx", "CarteScenario.jsx"]) {
  const n = lire(`${DOS}/${f}`).split("\n").length;
  ok(n <= 210, `${f} : ${n} lignes (composant court, ≤ 210)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /découpe se lance/i.test(x.titre));
ok(j && j.quoi && j.comment && j.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : entrée du 16/12/2026 (découpe plus simple à lancer)");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-design-decoupe\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-design-decoupe\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`verif-plan-design-decoupe : OK (${nb} contrôles)`);
