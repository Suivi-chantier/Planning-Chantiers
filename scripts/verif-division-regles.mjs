#!/usr/bin/env node
// Vérifie le référentiel de contraintes, les gammes, le moteur de règles contextuel et les règles
// PRO-001 à PRO-010 réécrits en JavaScript (src/Division/regles/) contre les « réponses de
// référence » enregistrées depuis Profero Plan (tests/division/references/, tâche 1).
//
// Chaque cas de référence est rejoué à partir de ses entrées enregistrées et comparé EXACTEMENT,
// avec une seule tolérance : les nombres à virgule (écart absolu ≤ 1e-6, les références étant
// arrondies à 9 décimales). Textes, statuts, listes, ordres et clés doivent être identiques.
// Un seul écart fait échouer le script.
//
// Aucun réseau, aucune base, aucune dépendance.
//   node scripts/verif-division-regles.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { BY_TYPE, catalogDict, CATALOG_VERSION, validateGeometry } from "../src/Division/regles/catalogue.mjs";
import { defaultConfig, TIER_KEYS, TIER_SCHEMA_VERSION, validateTierConfig } from "../src/Division/regles/gammes.mjs";
import { evaluate as evaluerAction, RULESET_VERSION } from "../src/Division/regles/moteurRegles.mjs";
import { construireContexte } from "../src/Division/regles/proContexte.mjs";
import { archNote, combine, evaluate as evaluerPro } from "../src/Division/regles/proEvaluation.mjs";
import { effective, PRO_RULESET_VERSION, USE_LABELS } from "../src/Division/regles/proReferentiel.mjs";

const REF = fileURLToPath(new URL("../tests/division/references/", import.meta.url));
const lire = (nom) => JSON.parse(readFileSync(`${REF}${nom}`, "utf8"));
const FORMES = fileURLToPath(new URL("../tests/division/regles/cas-formes-libres.json", import.meta.url));
const TOLERANCE = 1e-6;

// ------------------------------------------------------------------ comparaison

const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

/** Différences entre un résultat et sa référence (au plus `max`), chemins compris. */
function ecarts(obtenu, attendu, chemin = "", out = [], max = 8) {
  if (out.length >= max) return out;
  if (typeof attendu === "number" && typeof obtenu === "number") {
    if (!(Math.abs(obtenu - attendu) <= TOLERANCE)) out.push(`${chemin} : ${obtenu} au lieu de ${attendu}`);
  } else if (Array.isArray(attendu)) {
    if (!Array.isArray(obtenu)) out.push(`${chemin} : liste attendue, obtenu ${JSON.stringify(obtenu)?.slice(0, 120)}`);
    else {
      if (obtenu.length !== attendu.length) out.push(`${chemin} : ${obtenu.length} éléments au lieu de ${attendu.length}`);
      for (let i = 0; i < Math.min(obtenu.length, attendu.length); i += 1) ecarts(obtenu[i], attendu[i], `${chemin}[${i}]`, out, max);
    }
  } else if (estObjet(attendu)) {
    if (!estObjet(obtenu)) out.push(`${chemin} : objet attendu, obtenu ${JSON.stringify(obtenu)?.slice(0, 120)}`);
    else {
      for (const k of Object.keys(attendu)) {
        if (!(k in obtenu)) out.push(`${chemin}.${k} : absent`);
        else ecarts(obtenu[k], attendu[k], `${chemin}.${k}`, out, max);
      }
      for (const k of Object.keys(obtenu)) if (!(k in attendu)) out.push(`${chemin}.${k} : en trop`);
    }
  } else if (obtenu !== attendu) {
    out.push(`${chemin} : ${JSON.stringify(obtenu)?.slice(0, 160)} au lieu de ${JSON.stringify(attendu)?.slice(0, 160)}`);
  }
  return out;
}

const familles = new Map();
const echecs = [];
function cas(famille, nom, fn) {
  const f = familles.get(famille) || { total: 0, ok: 0 };
  familles.set(famille, f);
  f.total += 1;
  let diff;
  try {
    diff = fn();
  } catch (e) {
    diff = [`erreur : ${e.stack || e.message}`];
  }
  if (diff.length) echecs.push({ famille, nom, diff });
  else f.ok += 1;
}
const jsonPur = (x) => JSON.parse(JSON.stringify(x));

// ------------------------------------------------------------------ 1. référentiel des contraintes

const catRef = lire("communs/catalogue-contraintes.json");
cas("Référentiel des contraintes", "catalogue v1.2.0 (5 catégories, 38 types)", () => [
  ...ecarts(jsonPur(catalogDict()), catRef.catalogue, "catalogue"),
  ...ecarts(RULESET_VERSION, catRef.version_regles_contextuelles, "version_regles_contextuelles"),
  ...(catRef.catalogue.types.length === 38 && CATALOG_VERSION === "1.2.0" ? [] : ["38 types v1.2.0 attendus"]),
]);

// ------------------------------------------------------------------ 2. gammes

const gamRef = lire("communs/gammes.json");
const GAMMES = defaultConfig();
cas("Gammes", "configuration par défaut", () => [
  ...ecarts(jsonPur(GAMMES), gamRef.par_defaut, "par_defaut"),
  ...ecarts(TIER_SCHEMA_VERSION, gamRef.schema_version, "schema_version"),
  ...ecarts(jsonPur(validateTierConfig(GAMMES)), gamRef.par_defaut, "par_defaut validée"),
]);
for (const c of gamRef.configurations_refusees) {
  cas("Gammes", `refus : ${c.nom}`, () => {
    try {
      validateTierConfig(c.config);
      return [`configuration acceptée au lieu de ${JSON.stringify(c.erreur)}`];
    } catch (e) {
      return ecarts({ type: e.name, messages: e.messages }, c.erreur, "erreur");
    }
  });
}
const gammeParLibelle = (libelle) => {
  const k = TIER_KEYS.find((x) => GAMMES[x].label === libelle);
  if (!k) throw new Error(`gamme inconnue : ${libelle}`);
  return GAMMES[k];
};

// ------------------------------------------------------------------ 3. référentiel PRO

const proRef = lire("communs/regles-pro-referentiel.json");
cas("Référentiel PRO", "règles par défaut, version, usages", () => [
  ...ecarts(PRO_RULESET_VERSION, proRef.version, "version"),
  ...ecarts(jsonPur(effective({})), proRef.regles_par_defaut, "regles_par_defaut"),
  ...ecarts(USE_LABELS, proRef.usages, "usages"),
]);
for (const r of proRef.reglages_refuses) {
  cas("Référentiel PRO", `réglage refusé ${JSON.stringify(r.reglages)}`, () => {
    try {
      effective(r.reglages);
      return ["réglage accepté"];
    } catch (e) {
      return ecarts({ type: e.type, message: e.messages.join(" ; ") }, r.erreur, "erreur");
    }
  });
}

// ------------------------------------------------------------------ 4. moteur de règles contextuel

const imapper = lire("imapper_like_cm.json");
const objetsG1 = {};
for (const el of imapper.import_par_plan.G1.import.elements) { // équivalent de etat_depuis_import
  objetsG1[el.id] = { kind: el.kind, layer: el.layer, geometry: el.geometry, area_m2: el.area_m2, label_point: el.label_point,
    element_type: el.element_type, classification: el.classification, classification_source: el.classification_source,
    properties: el.properties, locked: false, comment: null };
}
let evaluationsMoteur = 0;
for (const c of imapper.moteur_regles_plan_G1) {
  if (c.erreur_operations) {
    cas("Moteur de règles", c.nom, () => [`opérations refusées dans la référence : non rejouable (${c.erreur_operations.code})`]);
    continue;
  }
  const st = { objects: { ...objetsG1, ...c.objets_modifies }, constraints: c.contraintes_apres };
  for (const [gamme, attendus] of Object.entries(c.resultats_par_gamme)) {
    const tier = gamme === "SANS_GAMME" ? null : GAMMES[gamme];
    c.actions.forEach((a, i) => {
      evaluationsMoteur += 1;
      cas("Moteur de règles", `${c.nom} / ${gamme} / ${a.action} ${a.target_stable_id ?? ""}`,
        () => ecarts(jsonPur(evaluerAction(st, a, tier)), attendus[i], "verdict"));
    });
  }
}

// ------------------------------------------------------------------ 5. règles PRO : 40 cas des tests

const proCas = lire("communs/regles-pro-cas.json");
const partage = (d, k) => {
  if (!(k in d.entrees_partagees)) throw new Error(`entrée partagée absente : ${k}`);
  return d.entrees_partagees[k];
};
function rejouerPro(env, etat, evaluation, reglages, autres, attendu) {
  const rules = effective(reglages);
  const res = evaluerPro({ state: etat, evaluation, env, others: autres }, rules);
  return [
    ...ecarts(jsonPur(res), attendu.resultats, "resultats"),
    ...ecarts(jsonPur({ ...combine(evaluation.status, res), architecture: archNote(res) }), attendu.synthese, "synthese"),
  ];
}
for (const c of proCas.cas) {
  cas("Règles PRO (cas des tests)", c.nom, () => {
    const e = c.entree;
    const plan = partage(proCas, e.plan);
    const env = construireContexte({ plan, level: e.niveau, status: e.statut, params: e.parametres,
      tier: gammeParLibelle(e.gamme), survey: e.survey });
    const autres = e.autres_niveaux.map((o) => ({ elevation_m: o.elevation_m, state: partage(proCas, o.etat) }));
    return rejouerPro(env, partage(proCas, e.etat), partage(proCas, e.evaluation_3b), e.reglages, autres, c);
  });
}

// ------------------------------------------------------------------ 6. règles PRO sur les variantes 3B des plans DXF

for (const fichier of ["enfilade_m.json", "plateau_m.json"]) {
  const d = lire(fichier);
  const pa = d.parcours_application;
  for (const r of pa.redecoupage_3b) {
    const e = r.entree;
    const gen = e.parametres.generation;
    const mk = () => construireContexte({ plan: pa.etat_v2, level: e.niveau, status: e.statut, params: gen,
      tier: GAMMES[gen.tier], survey: e.survey });
    const fam = "Règles PRO (variantes 3B des DXF)";
    cas(fam, `${fichier} / ${r.nom} / état initial`,
      () => rejouerPro(mk(), r.etat_initial, r.evaluation_initiale, {}, [], r.regles_pro_etat_initial));
    if (r.regles_pro_variantes.length !== r.resultat.variants.length) {
      cas(fam, `${fichier} / ${r.nom} / nombre de variantes`, () => ["nombre de variantes incohérent dans la référence"]);
    }
    for (const pv of r.regles_pro_variantes) {
      const v = r.resultat.variants.find((x) => x.rank === pv.rang);
      cas(fam, `${fichier} / ${r.nom} / variante ${pv.rang}`,
        () => rejouerPro(mk(), v.state, v.evaluation, {}, [], { resultats: pv.resultats, synthese: pv.synthese }));
    }
  }
}

// ------------------------------------------------------------------ 7. règles PRO sur les variantes d'usages
// Le générateur d'affectations d'usages (tâche 16) n'est PAS rejoué ici : on reprend chaque variante
// qu'il a produite (état avec usages) et on vérifie seulement l'évaluation des règles PRO et la note
// architecturale enregistrées pour elle.

const usages = lire("communs/usages.json");
for (const c of usages.cas) {
  const e = c.entree;
  for (const v of c.resultat.variants) {
    cas("Règles PRO (variantes d'usages)", `${c.nom} / variante ${v.rank}`, () => {
      const env = construireContexte({ plan: partage(usages, e.plan), level: e.niveau, status: e.statut,
        params: e.parametres, tier: gammeParLibelle(e.gamme), survey: e.survey });
      const res = evaluerPro({ state: v.state, evaluation: partage(usages, e.evaluation_3b), env }, effective(e.reglages));
      return [...ecarts(jsonPur(res), v.rules, "rules"), ...ecarts(jsonPur(archNote(res)), v.architecture, "architecture")];
    });
  }
}

// ------------------------------------------------------------------ 8. formes libres (tâche 8b)
// Plan synthétique dont toutes les pièces, murs et zones sont non convexes ou obliques (tourné de 23°),
// passé dans le vrai Profero Plan par tests/division/regles/generer_cas_formes.py.

const formes = JSON.parse(readFileSync(FORMES, "utf8"));
for (const c of formes.validation_geometrie) {
  cas("Formes libres : validation des géométries", c.nom, () => {
    try {
      validateGeometry(BY_TYPE[c.type], c.geometrie, false);
      return ecarts({ ok: true }, c.resultat, "resultat");
    } catch (e) {
      if (e.name !== "CatalogError") throw e;
      return ecarts({ erreur: { code: e.code, message: e.message, field: e.field } }, c.resultat, "resultat");
    }
  });
}
{
  const plan = partage(formes, formes.moteur_regles.plan);
  for (const c of formes.moteur_regles.cas) {
    for (const [gamme, attendus] of Object.entries(c.resultats_par_gamme)) {
      const tier = gamme === "SANS_GAMME" ? null : GAMMES[gamme];
      c.actions.forEach((a, i) => {
        cas("Formes libres : moteur de règles", `${c.nom} / ${gamme} / ${a.action} ${a.target_stable_id ?? i}`,
          () => ecarts(jsonPur(evaluerAction(plan, a, tier)), attendus[i], "verdict"));
      });
    }
  }
}
for (const c of formes.regles_pro) {
  cas("Formes libres : règles PRO", c.nom, () => {
    const e = c.entree;
    const env = construireContexte({ plan: partage(formes, e.plan), level: e.niveau, status: e.statut, params: e.parametres,
      tier: gammeParLibelle(e.gamme), survey: e.survey });
    const autres = e.autres_niveaux.map((o) => ({ elevation_m: o.elevation_m, level_id: o.level_id, state: partage(formes, o.etat) }));
    return rejouerPro(env, partage(formes, e.etat), partage(formes, e.evaluation_3b), e.reglages, autres, c);
  });
}

// ------------------------------------------------------------------ bilan

console.log("Référentiel de contraintes, gammes, moteur de règles et règles PRO — comparaison aux références");
console.log(`(moteur de règles : ${evaluationsMoteur} évaluations rejouées ; tolérance numérique ${TOLERANCE})\n`);
for (const [nom, f] of familles) console.log(`  ${f.ok === f.total ? "OK " : "KO "} ${nom} : ${f.ok} / ${f.total} cas reproduits`);
if (echecs.length) {
  console.log(`\n${echecs.length} cas non reproduits :`);
  for (const e of echecs.slice(0, 30)) {
    console.log(`\n- [${e.famille}] ${e.nom}`);
    for (const l of e.diff) console.log(`    ${l.split("\n").slice(0, 6).join("\n    ")}`);
  }
  process.exit(1);
}
console.log("\nTous les cas sont reproduits.");
