#!/usr/bin/env node
// Vérifie les usages réécrits en JavaScript (src/Division/usages/) contre les « réponses de référence » de
// Profero Plan (tests/division/) :
//   1. les 7 cas du générateur d'affectations des tests de Profero Plan (communs/usages.json) ;
//   2. le générateur sur CHAQUE scénario 3A des parcours de test (enfilade, plateau), avec variantes de
//      paramètres et un réglage PRO (tests/division/usages/cas-usages.json) ;
//   3. le générateur sur CHAQUE variante du générateur mode B des tests ;
//   4. l'enchaînement en base produit par le vrai Profero Plan sur une base temporaire : propositions
//      enregistrées comme variantes (origine USAGES), paramètres refusés, aucune solution, saisie (inconnu,
//      existant, projeté, verrou, refus), confirmation, annuler, rétablir, sauvegarder, catalogue des usages ;
//      le même enchaînement rejoué en relisant chaque écriture à travers un faux client qui range les clés
//      comme jsonb (redecoupage/etatBase.mjs rétablit l'ordre enregistré sous _ordre_cles) ;
//   5. le déterminisme (chaque calcul refait deux fois), l'état d'entrée jamais modifié, l'écran branché
//      (Web Worker, écritures uniquement dans les tables division_*, aucune modification de base).
//
// Comparaison EXACTE, une seule tolérance : nombres à virgule (écart ≤ 1e-6, références arrondies à
// 9 décimales). Un seul écart fait échouer le script. Exemple issu des tests, données fictives.
//   node scripts/verif-division-usages.mjs [--releve-reel]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  ErreurOperation, ErreurRevision, annuler, appliquerRevision, construireEnvironnement, etatInitial, evaluer,
  normaliserParametresB, nouvelleVariante, retablir, revision, sauvegarder, vuePublique,
} from "../src/Division/redecoupage/redecoupage.mjs";
import {
  ErreurParametresUsages, bilanSaisie, catalogueUsages, genererUsages, proposerAffectations, usagesDesEspaces,
} from "../src/Division/usages/usages.mjs";
import { traiterMessage } from "../src/Division/usages/travailleur.mjs";
import { CLE_ORDRE, ligneRevision, lignesNouvelleVariante, varianteDepuisLignes } from "../src/Division/redecoupage/etatBase.mjs";
import { defaultConfig } from "../src/Division/regles/gammes.mjs";
import { effective } from "../src/Division/regles/proReferentiel.mjs";

const RACINE = fileURLToPath(new URL("../", import.meta.url));
const DIV = `${RACINE}tests/division/`;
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
const jsonPur = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : v)));

const familles = new Map();
const echecs = [];
const durees = [];
let propositions = 0;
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
function deuxFois(fn) {
  const a = fn();
  const b = fn();
  return [a, JSON.stringify(jsonPur(a)) === JSON.stringify(jsonPur(b)) ? [] : ["résultat non déterministe (deux calculs différents)"]];
}
/** Le générateur ne modifie jamais l'état ni l'évaluation reçus. */
function generer(state, ev, env, rules, prm) {
  const avant = JSON.stringify([state, ev]);
  const [r, nd] = deuxFois(() => genererUsages(state, ev, env, rules, prm));
  if (JSON.stringify([state, ev]) !== avant) nd.push("l'état d'entrée a été modifié");
  propositions += r.variants.length;
  return [r, nd];
}

// ------------------------------------------------------------------ 1. cas des tests (communs/usages.json)

const communs = lire("references/communs/usages.json");
const gammeParLibelle = (l) => Object.values(GAMMES).find((g) => g?.label === l) ?? (() => { throw new Error(`gamme ${l}`); })();
for (const c of communs.cas) {
  cas("Générateur d'affectations : cas des tests de Profero Plan", c.nom, () => {
    const e = c.entree;
    const P = (k) => communs.entrees_partagees[k];
    const env = construireEnvironnement(P(e.plan), e.niveau, e.statut, e.parametres, gammeParLibelle(e.gamme), e.survey);
    const [r, nd] = generer(P(e.etat), P(e.evaluation_3b), env, effective(e.reglages), e.parametres_usages);
    return [...nd, ...ecarts(jsonPur(r), c.resultat, "resultat")];
  });
}

// ------------------------------------------------------------------ 2 et 3. scénarios 3A et variantes 3B des tests

const CU = lire("usages/cas-usages.json");
const U = (k) => CU.entrees_partagees[k];
for (const [famille, liste] of [["Générateur d'affectations : scénarios 3A des tests", CU.scenarios_3a],
  ["Générateur d'affectations : variantes mode B des tests", CU.variantes_3b]]) {
  for (const c of liste) {
    cas(famille, c.nom, () => {
      const e = c.entree;
      const env = construireEnvironnement(U(e.plan), e.niveau, e.statut, e.generation, e.gamme, e.survey);
      const [r, nd] = generer(U(e.etat), U(e.evaluation_3b), env, effective(e.reglages), e.parametres_usages);
      return [...nd, ...ecarts(jsonPur(r), c.resultat, "resultat")];
    });
  }
}

// ------------------------------------------------------------------ 4. enchaînement en base (vrai Profero Plan)

const envCache = new Map();
function envDeCle(k) {
  if (!envCache.has(k)) {
    const e = U(k);
    envCache.set(k, { env: construireEnvironnement(e.plan, e.niveau, e.statut, e.generation, e.gamme, e.survey), poids: e.poids });
  }
  return envCache.get(k);
}
const reordonner = (st, ordre) => {
  const out = structuredClone(st);
  for (const [k, cles] of Object.entries(ordre ?? {})) out[k] = Object.fromEntries(cles.map((c) => [c, out[k][c]]));
  return out;
};
const varianteDe = (snap) => ({ ...snap, revisions: snap.revisions.map(({ ordre, ...r }) => ({ ...r, state: reordonner(U(r.state), ordre),
  evaluation: U(r.evaluation) })) });
const erreurApi = (e) => {
  if (!(e instanceof ErreurOperation) && !(e instanceof ErreurRevision)) throw e;
  return { code: e.code, message: e.message, geometry_refs: e.refs && e.refs.length ? e.refs : null };
};
const erreurAttendue = (a) => ({ code: a.code, message: a.message, geometry_refs: a.geometry_refs ?? null });

const sansVides = (op) => Object.fromEntries(Object.entries(op).filter(([, x]) => x !== null && x !== undefined));

function rejouer(e, variantes, base = null) {
  const ent = e.entrees;
  const envs = ent.environnements.map(envDeCle);
  const baseDe = (pv) => ent.bases.find((b) => b.plan_version === pv) ?? null;
  const baseActuelle = () => baseDe(ent.version_plan_recente);
  const versionsPlan = (n) => ({ version: n, state_version: ent.versions_plan[String(n)] });
  const req = e.requete;
  const v = variantes.get(e.variantes[0]);
  const ecrire = (nv) => {
    variantes.set(nv.id, base ? base.ecrire(nv) : nv);
    return vuePublique(nv, baseActuelle());
  };
  try {
    switch (e.action) {
      case "catalogue": return { obtenu: catalogueUsages() };
      case "creer": {
        const sc = ent.scenarios[0];
        const { env, poids } = envs[0];
        const att = e.attendu;
        const rp = normaliserParametresB(req.params ?? { generation: sc.run_params });
        const st = etatInitial(env, sc.units, sc.circulations, rp.partition_thickness_m);
        return { obtenu: ecrire(nouvelleVariante({ id: att.id, level_id: att.level_id, source_scenario_id: sc.scenario_id,
          plan_version: env.level.plan_version, state_version: env.level.state_version, label: req.label || `Variante de ${sc.label}`,
          origin: "MANUAL", params: att.params, state: st, evaluation: evaluer(st, env, poids),
          operation: { op: "copy_scenario", scenario_id: sc.scenario_id }, base: baseDe(env.level.plan_version) })) };
      }
      case "usages": {
        const { env, poids } = envs[0];
        const att = e.attendu;
        const avant = JSON.stringify(v);
        const r = proposerAffectations(v, { env, poids, reglagesPro: ent.reglages_pro, parametres: req ?? {},
          base: baseDe(v.plan_version), versionPlan: versionsPlan(v.plan_version), batchId: att.batch_id,
          ids: att.variants.map((x) => x.id) });
        const controles = JSON.stringify(v) === avant ? [] : ["la variante de départ a été modifiée"];
        if (!base) propositions += r.variants.length;
        return { obtenu: { ...r, variants: r.variants.map(ecrire) }, controles };
      }
      case "usages_refus": {
        try {
          proposerAffectations(v, { env: envs[0]?.env, parametres: req });
          return { obtenu: "accepté", erreur: true };
        } catch (err) {
          if (!(err instanceof ErreurParametresUsages)) throw err;
          return { refus: err.messages };
        }
      }
      case "lire": return { obtenu: vuePublique(v, baseActuelle()) };
      case "operation": // l'API de Profero Plan retire les champs vides de l'opération (model_dump(exclude_none=True))
        return { obtenu: ecrire(appliquerRevision(v, sansVides(req.op), req.base_version, envs[0]?.env, envs[0]?.poids, baseDe(v.plan_version))) };
      case "annuler": return { obtenu: ecrire(annuler(v, req.base_version, versionsPlan)) };
      case "retablir": return { obtenu: ecrire(retablir(v, req.base_version, versionsPlan)) };
      case "sauvegarder": return { obtenu: ecrire(sauvegarder(v, req.base_version, req.label)) };
      default: throw new Error(`action inconnue ${e.action}`);
    }
  } catch (err) {
    return { obtenu: erreurApi(err), erreur: true };
  }
}

/**
 * Faux client : ce que l'écran envoie (division_creer_variante / division_ajouter_revision, puis pointeur) est
 * rangé comme Postgres jsonb (clés par longueur puis par octets : l'ordre d'écriture est perdu), puis relu
 * comme l'écran (varianteDepuisLignes). `naif` : sans l'ordre enregistré sous _ordre_cles (diagnostic).
 */
const jsonb = (x) => {
  const r = (v) => (Array.isArray(v) ? v.map(r) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || Buffer.compare(Buffer.from(a), Buffer.from(b))).map((k) => [k, r(v[k])]))
    : v);
  return x === undefined ? null : r(JSON.parse(JSON.stringify(x)));
};
function fauxClient(naif = false) {
  const tables = { division_variantes: new Map(), division_revisions: [] };
  const ligneRev = (r) => {
    const l = ligneRevision(r);
    if (naif && l.etat) delete l.etat[CLE_ORDRE];
    return Object.fromEntries(Object.entries(l).map(([k, x]) => [k, jsonb(x)]));
  };
  return {
    tables,
    ecrire(nv) {
      let l = tables.division_variantes.get(nv.id);
      const deja = new Set(tables.division_revisions.filter((r) => r.variante_id === nv.id).map((r) => r.revision));
      if (!l) { // division_creer_variante : ligne aux valeurs par défaut de la table, révision 1
        const { variante } = lignesNouvelleVariante(nv, "etude");
        l = { id: nv.id, ...Object.fromEntries(Object.entries(variante).map(([k, x]) => [k, ["parametres", "gabarit"].includes(k) ? jsonb(x) : x ?? null])),
          version: 1, revision_courante: 1, pile_retablir: [], revision_enregistree: null };
        tables.division_variantes.set(nv.id, l);
      }
      for (const r of nv.revisions) { // division_ajouter_revision pour chaque révision nouvelle
        if (deja.has(r.revision)) continue;
        tables.division_revisions.push({ variante_id: nv.id, revision: r.revision, revision_parent: r.parent_revision, ...ligneRev(r) });
      }
      Object.assign(l, { version: nv.version, revision_courante: nv.current_revision, pile_retablir: jsonb(nv.redo_stack),
        revision_enregistree: nv.saved_revision, libelle: nv.label, version_plan: nv.plan_version, version_etat: nv.state_version });
      const { created_at, updated_at, ...lu } = varianteDepuisLignes(structuredClone(l),
        structuredClone(tables.division_revisions.filter((r) => r.variante_id === nv.id)));
      return lu;
    },
  };
}
/** Même ordre des clés dans les dictionnaires que parcourt le moteur (ordre relevé dans Profero Plan, cf. reordonner). */
const DICTS = ["spaces", "circulations", "partitions", "doors", "assignments", "uses", "use_status", "use_review"];
const memeOrdre = (a, b) => DICTS.every((k) => !b[k] || Object.keys(a[k] ?? {}).join() === Object.keys(b[k]).join());

function parcourir(sc, base = null) {
  const out = [];
  const variantes = new Map(Object.entries(sc.depart).map(([k, s]) => [k, base ? base.ecrire(varianteDe(s)) : varianteDe(s)]));
  sc.etapes.forEach((e, i) => {
    if (e.action === "contexte") return;
    const avant = new Map([...variantes].map(([k, x]) => [k, JSON.stringify(x)]));
    const r = rejouer(e, variantes, base);
    const lib = `étape ${i + 1} (${e.action}${e.statut_http >= 300 ? ` refusée ${e.attendu.code ?? e.statut_http}` : ""})`;
    out.push(...(r.controles ?? []).map((x) => `${lib} ${x}`));
    if (e.action === "usages_refus") {
      if (!r.refus) out.push(`${lib} : paramètres acceptés au lieu d'être refusés`);
      else if (r.refus.length !== e.attendu.detail.length) out.push(`${lib} : ${r.refus.length} refus au lieu de ${e.attendu.detail.length}`);
    } else {
      out.push(...ecarts(jsonPur(r.obtenu), e.statut_http >= 300 ? erreurAttendue(e.attendu) : e.attendu, lib));
    }
    if (e.statut_http >= 300 || ["lire", "catalogue"].includes(e.action)) {
      for (const [k, s] of avant) if (JSON.stringify(variantes.get(k)) !== s) out.push(`${lib} : la variante ${k} a changé`);
    }
    for (const [vid, snap] of Object.entries(e.apres)) {
      const obtenu = variantes.get(vid);
      const attendu = varianteDe(snap);
      out.push(...ecarts(jsonPur(obtenu), attendu, `${lib} variante ${vid} en base`));
      for (const rv of attendu.revisions) {
        const n = obtenu.revisions.find((x) => x.revision === rv.revision);
        if (n?.state && !memeOrdre(n.state, rv.state)) out.push(`${lib} : variante ${vid} révision ${rv.revision} relue dans un autre ordre de clés`);
      }
      const ancienne = avant.get(vid);
      if (ancienne) {
        for (const rv of JSON.parse(ancienne).revisions) {
          const n = obtenu.revisions.find((x) => x.revision === rv.revision);
          if (JSON.stringify(n) !== JSON.stringify(rv)) out.push(`${lib} : révision ${rv.revision} modifiée`);
        }
      }
    }
  });
  return out;
}

for (const sc of CU.parcours) {
  cas("Enchaînement en base (vrai Profero Plan, base temporaire)", sc.nom, () => parcourir(sc));
}
// Même enchaînement, chaque écriture relue à travers le faux client jsonb : résultats identiques aux références.
const touchesSansOrdre = [];
for (const sc of CU.parcours) {
  cas("Relecture en base (faux client jsonb, ordre des clés rétabli)", sc.nom, () => {
    const d = parcourir(sc, fauxClient(true)); // diagnostic : sans _ordre_cles
    if (d.length) touchesSansOrdre.push(`${sc.nom} : ${d.filter((x) => !x.includes("autre ordre")).length} écart(s) de résultat, ${d.filter((x) => x.includes("autre ordre")).length} état(s) dans un autre ordre`);
    return parcourir(sc, fauxClient());
  });
}

// ------------------------------------------------------------------ 5. saisie, Web Worker, écran

cas("Saisie et écran", "lecture de la saisie : inconnu jamais remplacé par un usage", () => {
  const out = [];
  const sc = CU.parcours[0];
  const e = sc.etapes.find((x) => x.action === "operation" && x.requete.op.op === "set_use" && x.requete.op.use === null);
  const snap = e.apres[e.variantes[0]];
  const st = U(snap.revisions.find((r) => r.revision === snap.current_revision).state);
  const sid = e.requete.op.space_id;
  const l = usagesDesEspaces(st);
  const x = l.find((y) => y.id === sid);
  if (!x || x.usage !== null || x.libelle !== "Inconnu" || x.statut !== null) out.push(`pièce sans usage mal lue : ${JSON.stringify(x)}`);
  const b = bilanSaisie(st);
  if (b.total !== Object.keys(st.spaces).length || b.inconnus !== l.filter((y) => !st.uses[y.id]).length) out.push(`bilan ${JSON.stringify(b)}`);
  if (b.inconnus + b.proposes + b.confirmes + b.existants + b.sans_statut !== b.total) out.push("bilan : les statuts ne couvrent pas toutes les pièces");
  return out;
});

cas("Saisie et écran", "Web Worker : même résultat que le calcul direct", () => {
  const c = CU.scenarios_3a.find((x) => x.resultat.status === "COMPLETED" && x.resultat.variants.length > 2);
  const e = c.entree;
  const depart = nouvelleVariante({ id: "v-depart", level_id: "niveau-1", plan_version: e.niveau.plan_version, label: "Copie de travail",
    origin: "MANUAL", params: { generation: e.generation }, state: U(e.etat), evaluation: U(e.evaluation_3b), base: null });
  const msg = { id: 7, args: [U(e.plan), e.niveau, e.statut, e.generation, e.gamme, e.survey, depart,
    { poids: {}, reglagesPro: e.reglages, parametres: e.parametres_usages, batchId: "lot", ids: ["a", "b", "c", "d", "e"] }] };
  const r = traiterMessage(JSON.parse(JSON.stringify(msg)));
  if (!r.ok) return [`worker en échec : ${r.erreur}`];
  const out = ecarts(jsonPur(r.resultat.variants.map((v) => revision(v).state)), c.resultat.variants.map((v) => v.state), "etats");
  const ko = traiterMessage({ id: 8, args: [...msg.args.slice(0, 7), { parametres: { max_variants: 0 } }] });
  if (ko.ok || !/Nombre de propositions/.test(ko.erreur)) out.push(`paramètres refusés non signalés : ${JSON.stringify(ko)}`);
  return out;
});

const ECRAN = `${RACINE}src/Division/ecrans/usages/`;
cas("Saisie et écran", "écran : Web Worker, tables division_* seulement, aucune migration", () => {
  const out = [];
  if (!existsSync(ECRAN)) return ["dossier de l'écran absent"];
  const fichiers = readdirSync(ECRAN).filter((f) => /\.(jsx?|mjs)$/.test(f));
  const tout = fichiers.map((f) => readFileSync(`${ECRAN}${f}`, "utf8")).join("\n");
  if (!/new Worker\(new URL\("\.\.\/\.\.\/usages\/travailleur\.mjs"/.test(tout)) out.push("le générateur ne tourne pas dans un Web Worker");
  for (const m of tout.matchAll(/\.from\("([^"]+)"\)|\.rpc\("([^"]+)"/g)) {
    const t = m[1] ?? m[2];
    if (!t.startsWith("division_")) out.push(`écriture hors des tables division_* : ${t}`);
  }
  if (/\.from\(|\.rpc\(/.test(tout)) out.push("l'écran accède à la base directement au lieu de passer par donnees/");
  if (!/from "\.\.\/\.\.\/donnees\/scenariosDonnees\.js"/.test(tout)) out.push("écritures attendues via donnees/scenariosDonnees.js");
  if (!/from "\.\.\/\.\.\/redecoupage\/etatBase\.mjs"/.test(readFileSync(`${ECRAN}usagesEcran.mjs`, "utf8"))) {
    out.push("passage variante ↔ base attendu via redecoupage/etatBase.mjs (ordre des clés conservé malgré jsonb)");
  }
  for (const f of fichiers) {
    const n = readFileSync(`${ECRAN}${f}`, "utf8").split("\n").length;
    if (n > 260) out.push(`${f} : ${n} lignes (composant trop long)`);
  }
  if (!/PanneauUsages/.test(readFileSync(`${RACINE}src/Division/ecrans/plan/PanneauPlan.jsx`, "utf8"))) out.push("onglet Usages non branché");
  const releve = `${RACINE}src/Division/ecrans/releve/ecranReleve.mjs`;
  if (existsSync(releve)) { // tâche 11b : aptitude « Affectations d'usages » du bilan
    const r = readFileSync(releve, "utf8");
    if (!/AIDE_USAGES/.test(r) || !/etatDepuisBase\(revision\.etat\)/.test(r)) out.push("aptitude « Affectations d'usages » du bilan non branchée");
  }
  const journal = readFileSync(`${RACINE}src/Renovation/journalMaj.js`, "utf8");
  if (!/affectations? d'usages|usages des pièces/i.test(journal)) out.push("entrée du journal des mises à jour absente");
  return out;
});

// ------------------------------------------------------------------ durées sur le relevé iMapper réel (option)

async function mesureReleveReel() {
  const { executerImport } = await import("../src/Division/ecrans/plan/importPlan.mjs");
  const { statutApresValidation } = await import("../src/Division/import/importDxf.mjs");
  const octets = readFileSync(fileURLToPath(new URL("./fixtures/releve-imapper-reference.dxf", import.meta.url)));
  const imp = executerImport(octets, { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } });
  if (!imp.ok) return console.log("Relevé réel : import en échec", imp.erreur);
  const niveau = { level_id: "niveau-1", label: "RDC", elevation_m: null, ceiling_height_m: null, plan_version: 1, state_version: 1 };
  const env = construireEnvironnement(imp.etat, niveau, statutApresValidation(imp.etat, 1), {}, GAMMES.EQUILIBREE, {});
  const base = etatInitial(env);
  const ids = Object.keys(base.spaces);
  const lots = structuredClone(base);
  for (const k of ids) lots.assignments[k] = "A"; // mesure de charge : toutes les pièces dans un seul lot
  const ev = evaluer(lots, env, {});
  const t = performance.now();
  const r = genererUsages(lots, ev, env, effective({}), {});
  const d = performance.now() - t;
  console.log(`\nRelevé iMapper réel (plan G2, calque A-AREA = pièce ; données réelles du dépôt) : ${ids.length} pièces. `
    + `Mesure de charge (toutes les pièces dans un lot) : générateur ${d.toFixed(0)} ms → ${r.status}, ${r.variants.length} proposition(s), `
    + `${r.diagnostics.lots.A?.candidates ?? 0} programme(s) candidat(s)${r.diagnostics.lots.A?.reason ? ` — ${r.diagnostics.lots.A.reason}` : ""}.`);
}
if (process.argv.includes("--releve-reel")) await mesureReleveReel();

// ------------------------------------------------------------------ bilan

console.log("Usages (saisie, statuts, générateur d'affectations) — comparaison aux références de Profero Plan "
  + "(exemple issu des tests, données fictives)");
console.log(`(tolérance numérique ${TOLERANCE} ; propositions comparées : ${propositions})\n`);
for (const [nom, f] of familles) console.log(`  ${f.ok === f.total ? "OK " : "KO "} ${nom} : ${f.ok} / ${f.total} cas reproduits`);
console.log(`\nDiagnostic : sans l'ordre des clés enregistré (_ordre_cles), ${touchesSansOrdre.length} parcours sur ${CU.parcours.length} seraient relus autrement en base${touchesSansOrdre.length ? ` (${touchesSansOrdre.join(" ; ")})` : ""}.`);
const lents = [...durees].sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(`\nDurée totale ${durees.reduce((s, d) => s + d[1], 0).toFixed(0)} ms ; plus longs : ${lents.map(([n, d]) => `${n} (${d.toFixed(0)} ms)`).join(" ; ")}`);
if (echecs.length) {
  console.log(`\n${echecs.length} cas non reproduits :`);
  for (const e of echecs.slice(0, 30)) {
    console.log(`\n- [${e.famille}] ${e.nom}`);
    for (const l of e.diff) console.log(`    ${l}`);
  }
  process.exit(1);
}
console.log("\nTous les cas sont reproduits.");
