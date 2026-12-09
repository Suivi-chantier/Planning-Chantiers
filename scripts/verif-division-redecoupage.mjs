#!/usr/bin/env node
// Vérifie le redécoupage mode B réécrit en JavaScript (src/Division/redecoupage/) contre les « réponses de
// référence » de Profero Plan (tests/division/) :
//   1. les 16 suites d'opérations des tests de Profero Plan (découpe, porte, mur porteur ou inconnu, fusion,
//      suppression de mur, circulation, scission, verrous, inconnues, confort, zones) : état, identifiants,
//      alertes, refus (avec le verdict du moteur de règles) et évaluation après chaque étape ;
//   2. les 3 lancements du générateur à gabarits des tests ; 3. les 10 découpes de formes non rectangulaires ;
//   4. les 3 lancements sur les plans DXF (enfilade, plateau) avec les règles PRO de chaque variante ;
//   5. les révisions (annuler, rétablir, sauvegarder) et l'actualisation sur un nouveau relevé (rebasage),
//      produites avec le vrai Profero Plan sur une base temporaire (tests/division/redecoupage/) ;
//   6. les règles non évaluables du bilan de préparation (dernière variante ou plan sans affectation) ;
//   7. le déterminisme (chaque calcul refait deux fois) et les durées.
//
// Comparaison EXACTE, une seule tolérance : nombres à virgule (écart ≤ 1e-6, références arrondies à
// 9 décimales). Textes, statuts, listes, identifiants et clés identiques. Un seul écart fait échouer le script.
// Exemple issu des tests, données fictives. Aucun réseau, aucune base, aucune dépendance.
//   node scripts/verif-division-redecoupage.mjs [--releve-reel]
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  ErreurOperation, ErreurRevision, ajouterEspace, annuler, apercu, apercuPublic, appliquerMisesAJour, appliquerOperation,
  appliquerRebasage, appliquerRevision, changementsPlan, comparer, conflits, construireEnvironnement, contexteOperation,
  etatInitial, etatVide, evaluer, genererVariantes, normaliserParametresB, parametresBEnregistres, nouvelleVariante, planPublic, planRebasage,
  baseDeCalcul, references, reglesNonEvaluables, retablir, revision, sauvegarder, vuePublique,
} from "../src/Division/redecoupage/redecoupage.mjs";
import { generer } from "../src/Division/generateur/generateur.mjs";
import { defaultConfig } from "../src/Division/regles/gammes.mjs";
import { archNote, combine, evaluate as evaluerPro } from "../src/Division/regles/proEvaluation.mjs";
import { effective } from "../src/Division/regles/proReferentiel.mjs";
import { aire, tourner, boite } from "../src/Division/geometrie/geometrie.mjs";

const DIV = fileURLToPath(new URL("../tests/division/", import.meta.url));
const lire = (chemin) => JSON.parse(readFileSync(`${DIV}${chemin}`, "utf8"));
const TOLERANCE = 1e-6;
const GAMMES = defaultConfig();

const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
function ecarts(obtenu, attendu, chemin = "", out = [], max = 10) {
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
/** Sortie JS au format des références : JSON pur, infinis écrits comme Python. */
const jsonPur = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : v)));
const sansMesures = (r) => {
  const { mesures, ...reste } = r;
  return reste;
};
const erreurJson = (e) => {
  if (!(e instanceof ErreurOperation)) throw e;
  return { type: "OpError", code: e.code, message: e.message, refs: e.refs, details: e.details };
};

const familles = new Map();
const echecs = [];
const durees = [];
let identifiants = { ok: 0, total: 0 };
function cas(famille, nom, fn) {
  const f = familles.get(famille) ?? { ok: 0, total: 0 };
  familles.set(famille, f);
  f.total += 1;
  let diff;
  const t0 = performance.now();
  try {
    diff = fn();
  } catch (e) {
    diff = [`exception : ${e?.stack?.split("\n").slice(0, 5).join(" | ") ?? e}`];
  }
  durees.push([`${famille} / ${nom}`, performance.now() - t0]);
  if (diff.length) echecs.push({ famille, nom, diff });
  else f.ok += 1;
}
/** Compte les identifiants 3B (sp-, pa-, pc-, ci-, do-) d'un état attendu retrouvés à l'identique. */
function compterIdentifiants(obtenu, attendu) {
  for (const cle of ["spaces", "partitions", "circulations", "doors"]) {
    for (const k of Object.keys(attendu?.[cle] ?? {})) {
      identifiants.total += 1;
      if (obtenu && k in (obtenu[cle] ?? {})) identifiants.ok += 1;
    }
  }
}
/** Lance deux fois et vérifie que les deux résultats sont identiques. */
function deuxFois(fn) {
  const a = fn();
  const b = fn();
  return [a, JSON.stringify(jsonPur(a)) === JSON.stringify(jsonPur(b)) ? [] : ["résultat non déterministe (deux calculs différents)"]];
}

// ------------------------------------------------------------------ 1 à 3. cas des tests de Profero Plan

const communs = lire("references/communs/redecoupage-3b.json");
const P = (k) => communs.entrees_partagees[k];
const envDe = (e) => construireEnvironnement(P(e.plan), e.niveau, e.statut, e.parametres, GAMMES[e.gamme]);
const baseLots = (env) => {
  const st = etatInitial(env);
  st.assignments = { L1: "A", L2: "B" };
  return st;
};

for (const c of communs.cas.filter((x) => x.type === "operations")) {
  cas("Suites d'opérations (tests de Profero Plan)", c.nom, () => {
    const e = c.entree;
    const env = envDe(e);
    const depart = () => (e.affectations_initiales ? baseLots(env) : etatInitial(env));
    const out = ecarts(jsonPur(evaluer(depart(), env, {})), c.evaluation_initiale, "evaluation_initiale");
    let st = depart();
    c.etapes.forEach((et, i) => {
      let obtenu;
      try {
        const [r, nd] = deuxFois(() => appliquerOperation(st, et.operation, env.contexteOperation()));
        out.push(...nd);
        st = r.state;
        obtenu = { operation: et.operation, accepte: true, crees: r.created, alertes: r.issues, etat: P(et.etat) ? r.state : null,
          evaluation: evaluer(r.state, env, {}) };
        obtenu.etat = r.state;
        compterIdentifiants(r.state, P(et.etat));
        const attendu = { ...et, etat: P(et.etat) };
        out.push(...ecarts(jsonPur(obtenu), attendu, `etapes[${i}]`));
      } catch (err) {
        obtenu = { operation: et.operation, accepte: false, erreur: erreurJson(err) };
        out.push(...ecarts(jsonPur(obtenu), et, `etapes[${i}]`));
      }
    });
    return out;
  });
}

for (const c of communs.cas.filter((x) => x.type === "generateur")) {
  cas("Générateur à gabarits (tests de Profero Plan)", c.nom, () => {
    const e = c.entree;
    const env = envDe(e);
    const base = c.nom.includes("lots A / B") ? baseLots(env) : etatInitial(env);
    const out = ecarts(jsonPur(base), P(e.etat), "etat_de_depart");
    const [r, nd] = deuxFois(() => genererVariantes(base, env, e.redecoupage, {}));
    for (const v of r.variants) compterIdentifiants(v.state, c.resultat.variants.find((x) => x.rank === v.rank)?.state);
    return [...out, ...nd, ...ecarts(jsonPur(sansMesures(r)), c.resultat, "resultat")];
  });
}

const PASS = () => ({ verdict: "PASS", blocking: [], unknowns: [], evaluations: [] });
for (const c of communs.cas.filter((x) => x.type === "forme")) {
  cas("Formes non rectangulaires (tests de Profero Plan)", c.nom, () => {
    // l'état d'entrée est reconstruit comme dans le test (identifiant de l'espace = rid de la forme)
    const e = c.entree;
    const [sid] = Object.keys(e.etat.spaces);
    const st0 = etatVide(e.etat.params.partition_thickness_m);
    const g = e.etat.spaces[sid].polygon;
    const formes = {
      L: { type: "Polygon", coordinates: [[[0, 0], [12, 0], [12, 5], [5, 5], [5, 12], [0, 12], [0, 0]]] },
      oblique: { type: "Polygon", coordinates: [[[0, 0], [12, 0], [12, 7], [0, 5], [0, 0]]] },
      tourne: tourner({ type: "Polygon", coordinates: [[[0, 0], [14, 0], [14, 7], [0, 7], [0, 0]]] }, 30, [0, 0]),
      rectangle: boite(0, 0, 10, 6),
    };
    const nom = c.nom.split(" ")[1];
    const id = ajouterEspace(st0, formes[nom], "ROOM", ["R"], true);
    const out = id === sid ? [] : [`identifiant de la forme ${id} au lieu de ${sid}`];
    out.push(...ecarts(jsonPur(st0.spaces[id].polygon), g, "forme"));
    let obtenu;
    try {
      const r = appliquerOperation(st0, e.operation, contexteOperation({ regles: PASS }));
      obtenu = { accepte: true, crees: r.created, alertes: r.issues, etat: r.state };
      compterIdentifiants(r.state, c.resultat.etat);
    } catch (err) {
      obtenu = { accepte: false, erreur: erreurJson(err) };
    }
    return [...out, ...ecarts(jsonPur(obtenu), c.resultat, "resultat")];
  });
}

// ------------------------------------------------------------------ 4. lancements sur les plans DXF

function rejouerPro(env, etat, evaluation, attendu) {
  const res = evaluerPro({ state: etat, evaluation, env, others: [] }, effective({}));
  return [...ecarts(jsonPur(res), attendu.resultats, "resultats"),
    ...ecarts(jsonPur({ ...combine(evaluation.status, res), architecture: archNote(res) }), attendu.synthese, "synthese")];
}
for (const fichier of ["enfilade_m", "plateau_m"]) {
  const pa = lire(`references/${fichier}.json`).parcours_application;
  for (const r of pa.redecoupage_3b) {
    cas("Lancements sur les plans DXF", `${fichier} / ${r.nom}`, () => {
      const e = r.entree;
      const gen = e.parametres.generation;
      const env = construireEnvironnement(pa.etat_v2, e.niveau, e.statut, gen, GAMMES[gen.tier], e.survey);
      let units = null;
      let circs = null;
      if (e.depuis_scenario) {
        const [src, rang] = e.depuis_scenario;
        const x = pa.generateur_3a.find((g) => g.nom === src);
        const run = generer(pa.etat_v2, x.entree.niveau, x.entree.statut, x.entree.parametres, GAMMES[x.entree.parametres.tier], x.entree.poids);
        const sc = run.scenarios.find((s) => s.rank === rang);
        units = sc.units.map((u) => ({ label: u.label, rooms: u.rooms }));
        circs = sc.circulations;
      }
      const base = etatInitial(env, units, circs, e.parametres.partition_thickness_m);
      const out = ecarts(jsonPur(base), r.etat_initial, "etat_initial");
      const ev0 = evaluer(base, env, e.poids);
      out.push(...ecarts(jsonPur(ev0), r.evaluation_initiale, "evaluation_initiale"));
      out.push(...rejouerPro(env, base, ev0, r.regles_pro_etat_initial).map((x) => `regles_pro_etat_initial${x}`));
      const [res, nd] = deuxFois(() => genererVariantes(base, env, e.parametres, e.poids));
      out.push(...nd, ...ecarts(jsonPur(sansMesures(res)), r.resultat, "resultat"));
      for (const pv of r.regles_pro_variantes) {
        const v = res.variants.find((x) => x.rank === pv.rang);
        compterIdentifiants(v?.state, r.resultat.variants.find((x) => x.rank === pv.rang)?.state);
        if (!v) out.push(`variante ${pv.rang} absente`);
        else out.push(...rejouerPro(env, v.state, v.evaluation, pv).map((x) => `regles_pro_variante_${pv.rang}${x}`));
      }
      return out;
    });
  }
}

// ------------------------------------------------------------------ 5. révisions et actualisation (vrai Profero Plan)

const RC = lire("redecoupage/cas-redecoupage.json");
const R = (k) => RC.entrees_partagees[k];
const envCache = new Map();
/** Environnement d'un niveau tel que Profero Plan l'a lu en base (plan, niveau, statut, paramètres, gamme, relevé). */
function envDeCle(k) {
  if (!envCache.has(k)) {
    const e = R(k);
    envCache.set(k, { env: construireEnvironnement(e.plan, e.niveau, e.statut, e.generation, e.gamme, e.survey), poids: e.poids });
  }
  return envCache.get(k);
}
/** Variante telle qu'enregistrée en base (instantané), états et évaluations dépliés. */
const reordonner = (st, ordre) => {
  const out = structuredClone(st);
  for (const [k, cles] of Object.entries(ordre ?? {})) out[k] = Object.fromEntries(cles.map((c) => [c, out[k][c]]));
  return out;
};
const varianteDe = (snap) => ({ ...snap, revisions: snap.revisions.map(({ ordre, ...r }) => ({ ...r, state: reordonner(R(r.state), ordre),
  evaluation: R(r.evaluation) })) });
const erreurApi = (e) => {
  if (!(e instanceof ErreurOperation) && !(e instanceof ErreurRevision)) throw e;
  return { code: e.code, message: e.message, geometry_refs: e.refs && e.refs.length ? e.refs : null };
};
const erreurAttendue = (a) => ({ code: a.code, message: a.message, geometry_refs: a.geometry_refs ?? null });
let revisionsControlees = 0;

function rejouer(e, variantes) {
  const ent = e.entrees;
  const envs = ent.environnements.map(envDeCle);
  const baseDe = (pv) => ent.bases.find((b) => b.plan_version === pv) ?? null;
  const baseActuelle = () => baseDe(ent.version_plan_recente);
  const versionsPlan = (n) => ({ version: n, state_version: ent.versions_plan[String(n)] });
  const req = e.requete;
  const v = variantes.get(e.variantes[0]);
  const fiches = (scope, version) => ent.fiches.find((f) => f.scope === scope && f.version === version) ?? { data: {}, alignment: null };
  const optionsRebasage = () => {
    const c = ent.comparaisons[0];
    return {
      comparaison: comparer(v, { planAncien: R(c.plan_ancien), planNouveau: R(c.plan_nouveau), baseActuelle: baseDe(c.version_plan_recente), fiches }),
      envAncien: envs[0].env, envNouveau: envs[1].env, poidsNouveau: envs[1].poids, reglagesPro: ent.reglages_pro,
      resolutions: req.resolutions ?? {},
    };
  };
  const ecrire = (nv) => {
    variantes.set(nv.id, nv);
    return vuePublique(nv, baseActuelle());
  };
  try {
    switch (e.action) {
      case "creer": {
        const sc = ent.scenarios[0];
        const { env, poids } = envs[0];
        const att = e.attendu;
        const rp = normaliserParametresB(req.params ?? { generation: sc.run_params });
        const st = etatInitial(env, sc.units, sc.circulations, rp.partition_thickness_m);
        const nv = nouvelleVariante({ id: att.id, level_id: att.level_id, source_scenario_id: sc.scenario_id,
          plan_version: env.level.plan_version, state_version: env.level.state_version, label: req.label || `Variante de ${sc.label}`,
          origin: "MANUAL", params: att.params, state: st, evaluation: evaluer(st, env, poids),
          operation: { op: "copy_scenario", scenario_id: sc.scenario_id }, base: baseDe(env.level.plan_version) });
        return { obtenu: ecrire(nv), controles: ecarts(parametresBEnregistres(rp), jsonPur(att.params), "params") };
      }
      case "generer": {
        const { env, poids } = envs[0];
        const sc = ent.scenarios?.[0] ?? null;
        const rp = normaliserParametresB(req.params ?? {});
        const base = etatInitial(env, sc?.units ?? null, sc?.circulations ?? null, rp.partition_thickness_m);
        const r = genererVariantes(base, env, rp, poids);
        const att = e.attendu;
        const vues = r.variants.map((x, i) => ecrire(nouvelleVariante({ id: att.variants[i]?.id, level_id: att.variants[i]?.level_id,
          source_scenario_id: req.scenario_id ?? null, plan_version: env.level.plan_version, state_version: env.level.state_version,
          label: `Redécoupage ${x.rank}`, origin: "GENERATED", batch_id: att.batch_id, rank: x.rank, template: x.template,
          params: att.variants[i]?.params, state: x.state, evaluation: x.evaluation, operation: { op: "generate", template: x.template },
          base: baseDe(env.level.plan_version) })));
        return { obtenu: { batch_id: att.batch_id, status: r.status, generator_version: r.generator_version,
          diagnostics: r.diagnostics, variants: vues }, controles: ecarts(parametresBEnregistres(rp), jsonPur(att.variants[0]?.params ?? {}), "params") };
      }
      case "lire": return { obtenu: vuePublique(v, baseActuelle()) };
      case "apercu": return { obtenu: apercuPublic(apercu(v, req, envs[0].env, envs[0].poids)) };
      case "operation":
        return { obtenu: ecrire(appliquerRevision(v, req.op, req.base_version, envs[0]?.env, envs[0]?.poids, baseDe(v.plan_version))) };
      case "annuler": return { obtenu: ecrire(annuler(v, req.base_version, versionsPlan)) };
      case "retablir": return { obtenu: ecrire(retablir(v, req.base_version, versionsPlan)) };
      case "sauvegarder": return { obtenu: ecrire(sauvegarder(v, req.base_version, req.label)) };
      case "apercu_rebasage": return { obtenu: planPublic(planRebasage(v, optionsRebasage())) };
      case "rebasage": {
        const opts = ent.comparaisons ? optionsRebasage() : {};
        return { obtenu: ecrire(appliquerRebasage(v, req.base_version, req.token, req.confirm, opts)) };
      }
      default: throw new Error(`action inconnue ${e.action}`);
    }
  } catch (err) {
    return { obtenu: erreurApi(err), erreur: true };
  }
}

for (const sc of RC.scenarios) {
  cas("Révisions et actualisation (vrai Profero Plan, base temporaire)", sc.nom, () => {
    const out = [];
    const variantes = new Map(Object.entries(sc.depart).map(([k, s]) => [k, varianteDe(s)]));
    sc.etapes.forEach((e, i) => {
      if (e.action === "contexte") return;
      const avant = new Map([...variantes].map(([k, x]) => [k, JSON.stringify(x)]));
      const r = rejouer(e, variantes);
      const att = e.statut_http >= 300 ? erreurAttendue(e.attendu) : e.attendu;
      const lib = `étape ${i + 1} (${e.action}${e.statut_http >= 300 ? ` refusée ${e.attendu.code}` : ""})`;
      out.push(...(r.controles ?? []).map((x) => `${lib} ${x}`));
      out.push(...ecarts(jsonPur(r.obtenu), att, lib));
      if (e.statut_http >= 300 || ["lire", "apercu", "apercu_rebasage"].includes(e.action)) {
        // refus ou lecture : rien n'est écrit
        for (const [k, s] of avant) if (JSON.stringify(variantes.get(k)) !== s) out.push(`${lib} : la variante ${k} a changé`);
      }
      for (const [vid, snap] of Object.entries(e.apres)) {
        const obtenu = variantes.get(vid);
        out.push(...ecarts(jsonPur(obtenu), varianteDe(snap), `${lib} variante ${vid} en base`));
        revisionsControlees += snap.revisions.length;
        // ajout seul : les révisions déjà enregistrées ne changent jamais
        const ancienne = avant.get(vid);
        if (ancienne) {
          const a = JSON.parse(ancienne).revisions;
          for (const rv of a) {
            const n = obtenu.revisions.find((x) => x.revision === rv.revision);
            if (JSON.stringify(n) !== JSON.stringify(rv)) out.push(`${lib} : révision ${rv.revision} modifiée`);
          }
        }
        if (e.action !== "lire") compterIdentifiants(obtenu && revision(obtenu).state, R(snap.revisions.find((x) => x.revision === snap.current_revision).state));
      }
    });
    return out;
  });
}

for (const c of RC.fonctions) {
  cas("Rebasage : fonctions pures (vrai Profero Plan)", c.nom, () => {
    const ancien = R(c.plan_ancien), nouveau = R(c.plan_nouveau), st = R(c.etat);
    const ch = changementsPlan(ancien, nouveau);
    const cf = conflits(st, ch, nouveau);
    const out = [...ecarts(jsonPur({ changements: ch, references: references(st), conflits: cf }),
      { changements: c.attendu.changements, references: c.attendu.references, conflits: c.attendu.conflits })];
    if (c.attendu.mises_a_jour) {
      const [maj, nd] = deuxFois(() => appliquerMisesAJour(st, nouveau, c.resolutions, cf));
      out.push(...nd, ...ecarts(jsonPur(maj), R(c.attendu.mises_a_jour), "mises_a_jour"));
      if (JSON.stringify(st) !== JSON.stringify(R(c.etat))) out.push("l'état d'entrée a été modifié");
    }
    if (c.attendu.evaluations) {
      const eo = envDeCle(c.env_ancien), en = envDeCle(c.env_nouveau);
      out.push(...ecarts(jsonPur(evaluer(st, eo.env, eo.poids)), R(c.attendu.evaluations[0]), "evaluation_avant"));
      out.push(...ecarts(jsonPur(evaluer(st, en.env, en.poids)), R(c.attendu.evaluations[1]), "evaluation_apres"));
    }
    return out;
  });
}

// ------------------------------------------------------------------ 6. bilan de préparation : entrées mode B

for (const b of RC.bilans) {
  cas("Bilan de préparation : règles non évaluables (vrai Profero Plan)", b.nom, () => {
    const e = b.entrees;
    const { env, poids } = envDeCle(e.envs[0]);
    const variante = e.variante ? { label: e.variante.label, state: R(e.revision.state), evaluation: R(e.revision.evaluation) } : null;
    const [res, nd] = deuxFois(() => reglesNonEvaluables({ variante, env, poids, reglagesPro: e.reglages_pro,
      autres: e.autres.map((a) => ({ ...a, state: R(a.state) })) }));
    return [...nd, ...ecarts(jsonPur({ a_variante: variante !== null, regles_non_evaluables: res }), b.attendu)];
  });
}

// ------------------------------------------------------------------ 7. durées sur le relevé iMapper réel (option)

async function mesureReleveReel() {
  const { executerImport } = await import("../src/Division/ecrans/plan/importPlan.mjs");
  const { statutApresValidation } = await import("../src/Division/import/importDxf.mjs");
  const octets = readFileSync(fileURLToPath(new URL("./fixtures/releve-imapper-reference.dxf", import.meta.url)));
  const chrono = (fn) => {
    const a = performance.now();
    const r = fn();
    return [r, performance.now() - a];
  };
  const [imp, dImp] = chrono(() => executerImport(octets, { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } }));
  if (!imp.ok) {
    console.log("Relevé réel : import en échec", imp.erreur);
    return;
  }
  const plan = imp.etat;
  const niveau = { level_id: "niveau-1", label: "RDC", elevation_m: null, ceiling_height_m: null, plan_version: 1, state_version: 1 };
  const poids = GAMMES.score_weights ?? {};
  const [env, dEnv] = chrono(() => construireEnvironnement(plan, niveau, statutApresValidation(plan, 1), {}, GAMMES.EQUILIBREE, {}));
  const [base, dBase] = chrono(() => etatInitial(env));
  const [ev, dEv] = chrono(() => evaluer(base, env, poids));
  const [gen, dGen] = chrono(() => genererVariantes(base, env, {}, poids));
  // mesure de charge : confort abaissé (T1 = 4 m²) pour que les 6 pièces deviennent des cibles du générateur
  const envCharge = construireEnvironnement(plan, niveau, statutApresValidation(plan, 1), { comfort: { T1: 4 } }, GAMMES.EQUILIBREE, {});
  const [genC, dGenC] = chrono(() => genererVariantes(etatInitial(envCharge), envCharge, { generation: { comfort: { T1: 4 } } }, poids));
  const v0 = nouvelleVariante({ id: "v", level_id: "niveau-1", plan_version: 1, label: "Relevé réel", origin: "MANUAL",
    params: {}, state: base, evaluation: ev, base: null });
  const plus = Object.keys(base.spaces).sort((a, b) => aire(base.spaces[b].polygon) - aire(base.spaces[a].polygon))[0];
  const op = { op: "split_even", space_id: plus, parts: 2 };
  const [ap, dAp] = chrono(() => apercu(v0, op, env, poids));
  let v1 = v0, dOp = 0;
  if (ap.accepted) [v1, dOp] = chrono(() => appliquerRevision(v0, op, 1, env, poids, null));
  const [, dUndo] = chrono(() => annuler(v1, v1.version));
  const plan2 = structuredClone(plan);
  plan2.constraints["ctr-9999"] = { category: "NETWORK", type: "SOIL_STACK", geometry: { type: "Point", coordinates: [0, 0] },
    target_stable_id: null, values: {}, existence: "EXISTING", confirmation: "CONFIRMED", origin: "USER", locked: false, comment: null };
  const bAvant = baseDeCalcul({ plan_version: 1, niveau: {} }), bApres = baseDeCalcul({ plan_version: 2, niveau: {} });
  const v2 = nouvelleVariante({ ...v1, label: "Relevé réel", params: {}, state: revision(v1).state, evaluation: revision(v1).evaluation, base: bAvant });
  const [pr, dReb] = chrono(() => planRebasage(v2, { comparaison: comparer(v2, { planAncien: plan, planNouveau: plan2, baseActuelle: bApres }),
    envAncien: env, envNouveau: construireEnvironnement(plan2, { ...niveau, plan_version: 2, state_version: 2 }, statutApresValidation(plan2, 2), {}, GAMMES.EQUILIBREE, {}),
    poidsNouveau: poids }));
  const ms = (x) => `${x.toFixed(0)} ms`;
  console.log(`\nRelevé iMapper réel (plan G2, calque A-AREA = pièce ; données réelles du dépôt) : ${Object.keys(base.spaces).length} pièces, `
    + `${ev.surfaces.total_m2.toFixed(2)} m²`);
  console.log(`  import ${ms(dImp)} ; environnement ${ms(dEnv)} ; copie de travail ${ms(dBase)} ; évaluation ${ms(dEv)} ; `
    + `générateur à gabarits ${ms(dGen)} → ${gen.status}, ${gen.variants.length} variante(s) (aucune pièce assez grande pour être redécoupée : ${gen.diagnostics.targets.length} cible)`);
  console.log(`  générateur, confort abaissé (mesure de charge) ${ms(dGenC)} → ${genC.status}, ${genC.variants.length} variante(s), `
    + `${genC.diagnostics.transformations_tried} transformation(s) essayée(s)`);
  console.log(`  aperçu d'une découpe en 2 de la plus grande pièce ${ms(dAp)} (${ap.accepted ? "acceptée" : `refusée : ${ap.error.code}`}) ; `
    + `révision ${ms(dOp)} ; annuler ${ms(dUndo)} ; plan de rebasage (chute ajoutée) ${ms(dReb)} → ${pr.counts.VALIDITY} changement(s) réévalué(s)`);
}

if (process.argv.includes("--releve-reel")) await mesureReleveReel();

// ------------------------------------------------------------------ bilan

console.log("Redécoupage mode B — comparaison aux références de Profero Plan (exemple issu des tests, données fictives)");
console.log(`(tolérance numérique ${TOLERANCE} ; identifiants 3B retrouvés à l'identique : ${identifiants.ok} / ${identifiants.total} ; `
  + `révisions comparées à la base de Profero Plan : ${revisionsControlees})\n`);
for (const [nom, f] of familles) console.log(`  ${f.ok === f.total ? "OK " : "KO "} ${nom} : ${f.ok} / ${f.total} cas reproduits`);
const lents = [...durees].sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(`\nDurée totale ${durees.reduce((s, d) => s + d[1], 0).toFixed(0)} ms ; plus longs : ${lents.map(([n, d]) => `${n} (${d.toFixed(0)} ms)`).join(" ; ")}`);
if (identifiants.ok !== identifiants.total) echecs.push({ famille: "Identifiants", nom: "identifiants 3B", diff: [`${identifiants.total - identifiants.ok} identifiant(s) non retrouvé(s)`] });
if (echecs.length) {
  console.log(`\n${echecs.length} cas non reproduits :`);
  for (const e of echecs.slice(0, 30)) {
    console.log(`\n- [${e.famille}] ${e.nom}`);
    for (const l of e.diff) console.log(`    ${l}`);
  }
  process.exit(1);
}
console.log("\nTous les cas sont reproduits.");
