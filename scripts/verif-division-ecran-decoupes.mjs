#!/usr/bin/env node
// Vérifie l'écran « Découpes » mode A (page « Plan v2 », projet division de
// bâtiments, tâche 13).
//
// Contrôles (lecture des fichiers + modules purs, aucun réseau, aucune base) :
//   1. calcul hors du fil de la page : l'écran lance le générateur par le
//      Web Worker src/Division/generateur/travailleur.mjs (lancerGenerateur.js),
//      jamais `generer` / `rapportPreparation` directement ; le worker répond
//      { id, ok, resultat | erreur } (rejoué avec un `self` simulé) ;
//   2. écritures : seulement par donnees/scenariosDonnees.js (génération,
//      scénarios, lots, sélection) ; aucune version de plan écrite ; charge
//      utile de division_enregistrer_generation = exactement les clés lues par
//      la fonction SQL de la migration ;
//   3. paramètres de l'écran = paramètres des réponses de référence
//      (formulaire → parametresDepuisSaisie → normaliserParametres) ;
//      statut du niveau, niveau, gamme et poids = entrées des références ;
//   4. de bout en bout sur les parcours de test de Profero Plan
//      (tests/division/references/, exemple issu des tests, données fictives) :
//      formulaire → worker → enregistrement (client fictif) → relecture →
//      scénarios affichés IDENTIQUES aux références (mêmes lots, surfaces,
//      scores, réserves), cartes, comparateur et superposition cohérents ;
//      absence de solution : raisons affichées ;
//   5. relevé iMapper RÉEL (scripts/fixtures/releve-imapper-reference.dxf,
//      plan G2, A-AREA = pièce) sans validation de géométrie : préparation
//      « Bloqué » avec la raison, génération REFUSED expliquée en français ;
//   6. tailles (< 600 lignes), onglet branché dans PanneauPlan, étape « à
//      venir » mise à jour, entrée du journal des MAJ.
//
//   node scripts/verif-division-ecran-decoupes.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };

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

const DOSSIER = "src/Division/ecrans/decoupes";
const fichiers = readdirSync(join(racine, DOSSIER)).map((f) => `${DOSSIER}/${f}`);
const D = await charger(`${DOSSIER}/decoupes.mjs`);
const { normaliserParametres, generer } = await charger("src/Division/generateur/generateur.mjs");
const { defaultConfig } = await charger("src/Division/regles/gammes.mjs");

// ── 1. Calcul dans le Web Worker ─────────────────────────────────────────────
const LANCER = lire(`${DOSSIER}/lancerGenerateur.js`);
const PANNEAU = lire(`${DOSSIER}/PanneauDecoupes.jsx`);
ok(/new Worker\(new URL\("\.\.\/\.\.\/generateur\/travailleur\.mjs", import\.meta\.url\), \{ type: "module" \}\)/.test(LANCER)
  && /worker\.postMessage\(\{ id, type, args \}\)/.test(LANCER) && /worker\.terminate\(\)/.test(LANCER),
  "lancerGenerateur.js : Web Worker du générateur (travailleur.mjs), message { id, type, args }, worker arrêté à la fin");
ok(/lancerGenerateur\("preparation", argumentsGenerateur\("preparation"/.test(PANNEAU) && /lancerGenerateur\("generer", argumentsGenerateur\("generer"/.test(PANNEAU),
  "PanneauDecoupes.jsx : rapport de préparation et génération lancés dans le worker");
for (const f of fichiers) {
  const src = lire(f);
  ok(!/\b(generer|rapportPreparation|preparer)\(/.test(src) && !/generateur\/(generateur|moteur|preparation)/.test(src),
    `${f.replace(`${DOSSIER}/`, "")} : n'appelle pas le générateur sur le fil de la page`);
}
globalThis.self = { postMessage: (m) => { globalThis.__reponse = m; } };
const TRAV = await charger("src/Division/generateur/travailleur.mjs");
ok(typeof globalThis.self.onmessage === "function", "travailleur.mjs : s'installe comme Web Worker (self.onmessage)");
globalThis.self.onmessage({ data: { id: 7, type: "inconnu", args: [] } });
ok(globalThis.__reponse.id === 7 && globalThis.__reponse.ok === false && /Demande inconnue/.test(globalThis.__reponse.erreur), "worker : demande inconnue refusée avec un message");
const viaWorker = (type, args) => { globalThis.self.onmessage({ data: { id: 1, type, args: structuredClone(args) } }); return structuredClone(globalThis.__reponse); };

// ── 2. Écritures ─────────────────────────────────────────────────────────────
for (const f of fichiers) {
  const src = lire(f);
  ok(!/\.from\(|\.rpc\(|\.insert\(|\.upsert\(|\.storage\b/.test(src), `${f.replace(`${DOSSIER}/`, "")} : aucun accès direct à la base`);
  ok(!/enregistrerVersionPlan|enregistrerVersionImport|executerActionPlan|enregistrerValidation/.test(src), `${f.replace(`${DOSSIER}/`, "")} : n'écrit ni version de plan ni validation (le plan source reste intact)`);
}
ok(/enregistrerGeneration\(supabase, generation, scenarios\)/.test(PANNEAU) && /selectionnerScenario\(supabase/.test(PANNEAU)
  && /from "\.\.\/\.\.\/donnees\/scenariosDonnees\.js"/.test(PANNEAU), "enregistrement et sélection par donnees/scenariosDonnees.js");
const SQL = lire("supabase/migrations/20261209132742_division_batiments.sql");
const fonction = SQL.slice(SQL.indexOf("function public.division_enregistrer_generation"), SQL.indexOf("function public.division_creer_variante"));
const clesSql = (v) => new Set([...fonction.matchAll(new RegExp(`\\b${v}->>?'([a-z0-9_]+)'`, "g"))].map((m) => m[1]));
const [cG, cS, cL] = [clesSql("p_generation"), clesSql("s"), clesSql("l")];

// Client Supabase fictif : division_enregistrer_generation (même découpage que la fonction SQL),
// lectures (select / eq / order / limit / maybeSingle / single / insert), lots imbriqués.
function clientFictif() {
  const tables = { division_generations: [], division_scenarios: [], division_lots: [], division_selections_scenario: [] };
  let n = 0;
  const id = () => `id-${String(++n).padStart(4, "0")}`;
  const json = (x) => JSON.parse(JSON.stringify(x));
  return {
    tables, charges: [],
    rpc(nom, { p_generation: g, p_scenarios: ss }) {
      this.charges.push({ g, ss });
      if (nom !== "division_enregistrer_generation") return Promise.resolve({ data: null, error: { message: `fonction inconnue ${nom}` } });
      const gi = { id: id(), created_at: `2026-12-09T10:00:${String(n).padStart(2, "0")}Z`, ...json(g) };
      delete gi.lots;
      tables.division_generations.push(gi);
      for (const s of ss) {
        const { lots, ...reste } = json(s);
        const si = { id: id(), etude_id: g.etude_id, generation_id: gi.id, niveau_id: g.niveau_id, ...reste };
        tables.division_scenarios.push(si);
        for (const l of [...lots].reverse()) tables.division_lots.push({ id: id(), scenario_id: si.id, ...l }); // ordre de la base non garanti
      }
      return Promise.resolve({ data: gi.id, error: null });
    },
    from(table) {
      const e = { f: [], tri: null, lim: null, un: false, ins: null, lots: false };
      const q = {
        select(c) { e.lots = /lots:division_lots/.test(c || ""); return q; }, eq(c, v) { e.f.push([c, v]); return q; },
        order(c, o) { e.tri = e.tri || [c, o?.ascending !== false]; return q; }, limit(k) { e.lim = k; return q; },
        maybeSingle() { e.un = true; return q; }, single() { e.un = true; return q; }, insert(l) { e.ins = l; return q; },
        then(res) {
          if (e.ins) { const l = { id: id(), created_at: `2026-12-09T11:00:${String(n).padStart(2, "0")}Z`, ...e.ins }; tables[table].push(l); return res({ data: l, error: null }); }
          let r = tables[table].filter((l) => e.f.every(([c, v]) => l[c] === v)).map((l) => ({ ...l }));
          if (e.tri) r.sort((a, b) => (a[e.tri[0]] > b[e.tri[0]] ? 1 : -1) * (e.tri[1] ? 1 : -1));
          if (e.lim) r = r.slice(0, e.lim);
          if (e.lots) r = r.map((s) => ({ ...s, lots: json(tables.division_lots.filter((l) => l.scenario_id === s.id)) }));
          return res({ data: e.un ? r[0] ?? null : json(r), error: null });
        },
      };
      return q;
    },
  };
}
const SD = await charger("src/Division/donnees/scenariosDonnees.js");

// ── 3 et 4. Parcours de test de Profero Plan (exemple issu des tests, données fictives) ─────
const references = (nom) => JSON.parse(lire(`tests/division/references/${nom}.json`));
const ligneNiveau = (e) => ({ id: e.niveau.level_id, libelle: e.niveau.label, altitude_m: e.niveau.elevation_m, hsp_m: e.niveau.ceiling_height_m });
const validee = (v) => [{ id: "val-1", type: "GEOMETRY", statut: "VALIDATED", version_plan: v, version_etat: v, created_at: "2026-12-09T09:00:00Z" }];
/** Formulaire qui produit les paramètres d'une entrée de référence. */
function saisiePour(p) {
  const c = p.comfort;
  return {
    mode: p.n_units ? "exact" : "auto", n: String(p.n_units ?? 3), nMax: String(p.n_max), typologies: p.typologies, gamme: p.tier,
    confort: { T1: String(c.T1).replace(".", ","), T2: String(c.T2), T3: String(c.T3), "T4+": String(c.T4_PLUS), principal_room_m2: String(c.principal_room_m2) },
    circulationAuto: p.allow_auto_circulation, graine: String(p.seed),
  };
}

const defaut = normaliserParametres(D.parametresDepuisSaisie(D.SAISIE_PAR_DEFAUT));
ok(defaut.n_units === 3 && defaut.n_min === 2 && defaut.n_max === 8 && defaut.tier === "EQUILIBREE" && defaut.time_limit_s === 10 && defaut.max_scenarios === 5
  && defaut.seed === 0 && defaut.comfort.T1 === 18 && defaut.allow_auto_circulation === true && defaut.weights === null,
  "formulaire par défaut = défauts de Profero Plan (3 logements, gamme équilibrée, 10 s, 5 scénarios, graine 0)");
ok(D.parametresDepuisSaisie({ ...D.SAISIE_PAR_DEFAUT, mode: "auto", nMax: "6" }).n_units === null && D.parametresDepuisSaisie({ mode: "auto", nMax: "6" }).n_max === 6,
  "exploration : de 2 à N logements (n_units vide)");
let illisible = null;
try { normaliserParametres(D.parametresDepuisSaisie({ n: "trois" })); } catch (e) { illisible = e.messages?.join(" ; "); }
ok(/n_units : entier attendu/.test(illisible || ""), `saisie illisible refusée par le générateur (« ${illisible} »), jamais remplacée par une valeur`);

const cas = [];
for (const nom of ["enfilade_m", "plateau_m"]) {
  const pa = references(nom).parcours_application;
  for (const x of pa.generateur_3a) cas.push({ nom: `${nom} / ${x.nom}`, etat: pa.etat_v2, x });
}
let scenariosVerifies = 0;
let premierEnregistre = null;
for (const { nom, etat, x } of cas) {
  const e = x.entree;
  const params = D.parametresDepuisSaisie(saisiePour(e.parametres));
  ok(pareil(normaliserParametres(params), e.parametres), `${nom} : paramètres du formulaire = paramètres de la référence`);
  const contexte = { etat, niveau: ligneNiveau(e), version: { version: e.niveau.plan_version, version_etat: e.niveau.state_version },
    validations: validee(e.niveau.plan_version), configGammes: null, params };
  const args = D.argumentsGenerateur("generer", contexte);
  ok(pareil(args[1], e.niveau) && pareil(args[2], e.statut) && pareil(args[4], defaultConfig()[e.parametres.tier]) && pareil(args[5], e.poids),
    `${nom} : niveau, statut (géométrie validée sur la version courante), gamme et poids = entrées de la référence`);
  const prep = viaWorker("preparation", D.argumentsGenerateur("preparation", { ...contexte, params: {} }));
  if (e.parametres.tier === "EQUILIBREE" && x.preparation) {
    ok(prep.ok && pareil(prep.resultat, x.preparation) && D.statutPreparation(prep.resultat).texte === "Exploration provisoire",
      `${nom} : rapport de préparation (worker) = référence → « ${D.statutPreparation(prep.resultat).texte} »`);
  }
  const rep = viaWorker("generer", args);
  ok(rep.ok && rep.id === 1, `${nom} : réponse du worker { id, ok, resultat }`);
  const { mesures, ...sans } = rep.resultat;
  const diff = ecarts(sans, x.resultat);
  ok(diff.length === 0, `${nom} : génération par le worker identique à la référence (${x.resultat.status}, ${x.resultat.scenarios.length} scénario(s))${diff.length ? ` — ${diff.join(" | ")}` : ""}`);

  const cli = clientFictif();
  const { generation, scenarios } = D.versEnregistrement(rep.resultat, { etudeId: "etude-1", niveauId: e.niveau.level_id, dureeMs: 123.4 });
  ok([...cG].every((k) => k in generation) && Object.keys(generation).every((k) => cG.has(k)),
    `${nom} : génération enregistrée avec exactement les champs lus par division_enregistrer_generation (${[...cG].length})`);
  ok(scenarios.every((s) => Object.keys(s).every((k) => k === "lots" || cS.has(k)) && [...cS].every((k) => k in s)
    && s.lots.every((l) => Object.keys(l).every((k) => cL.has(k)) && [...cL].every((k) => k in l))), `${nom} : scénarios et lots enregistrés avec les champs de la fonction SQL`);
  const enr = await SD.enregistrerGeneration(cli, generation, scenarios);
  const gens = await SD.listerGenerations(cli, e.niveau.level_id);
  const g = D.generationAffichable(gens.generations);
  const lus = await SD.lireScenarios(cli, g.id);
  const run = D.depuisEnregistrement(g, lus.scenarios);
  ok(!enr.erreur && run.status === x.resultat.status && run.exhaustive === x.resultat.exhaustive && run.duration_ms === 123 && run.plan_version === e.niveau.plan_version,
    `${nom} : génération relue (statut ${run.status}, exhaustive ${run.exhaustive}) — « ${D.resumeGeneration(run)} »`);
  const affiches = run.scenarios.map(({ id, run_id, level_id, units, ...reste }) => ({ ...reste, units: units.map(({ id: i, ...u }) => u) }));
  // level_id des lots : non conservé en base (ni par l'API d'origine, ProposedUnitOut) ; tout le reste à l'identique.
  const attendus = x.resultat.scenarios.map((s) => ({ ...s, units: s.units.map(({ level_id, ...u }) => u) }));
  const d2 = ecarts(affiches, attendus);
  ok(d2.length === 0, `${nom} : scénarios affichés après enregistrement = références (lots, surfaces, scores, réserves, ordre)${d2.length ? ` — ${d2.join(" | ")}` : ""}`);
  scenariosVerifies += run.scenarios.length;
  if (run.status === "NO_SOLUTION") {
    ok(run.diagnostics.reasons.length > 0 && pareil(run.diagnostics.reasons, x.resultat.diagnostics.reasons) && /^Aucune solution/.test(D.resumeGeneration(run)),
      `${nom} : aucune solution, raisons affichées (« ${run.diagnostics.reasons[0]} »)`);
  }
  for (const [i, sc] of run.scenarios.entries()) {
    const ref = x.resultat.scenarios[i];
    const c = D.carteScenario(sc);
    const m = Object.fromEntries(c.mesures);
    ok(m.Privatif === `${D.fmt(ref.surfaces.private_m2)} m²` && m["Score estimé"] === `${D.fmt(ref.score.total, 1)}/100` && m.Réserves === String(ref.reserves.length)
      && c.criteres.length === 5 && c.criteres.every(([, v], k) => (ref.score[D.CRITERES[k][0]] == null ? v === "inconnu (compte 0)" : v === D.fmt(ref.score[D.CRITERES[k][0]], 1))),
    `${nom} / ${sc.label} : carte = référence (privatif ${m.Privatif}, score ${m["Score estimé"]}, ${m.Réserves} réserve(s), critère inconnu écrit « inconnu »)`);
    const sup = D.superpositionScenario(sc, etat.objects);
    const lots = sup.filter((it) => it.genre === "unit");
    ok(lots.length === ref.n_units && lots.every((it, k) => it.polygones.length === ref.units[k].geometry.coordinates.length && it.libelle.includes(`${D.fmt(ref.units[k].area_m2, 1)} m²`))
      && sup.filter((it) => it.genre === "common").length === ref.circulations.length && sup.filter((it) => it.genre === "unassigned").length === ref.unassigned.length
      && new Set(lots.map((it) => `${it.remplissage}${it.tirets}`)).size === lots.length,
    `${nom} / ${sc.label} : superposition = ${lots.length} lot(s) (couleur et motif distincts), ${ref.circulations.length} commun(s), ${ref.unassigned.length} non affecté(s)`);
  }
  if (run.scenarios.length >= 3) {
    const lignes = D.lignesComparateur(run.scenarios.slice(0, 3));
    const val = (lib) => lignes.find((l) => l.libelle === lib).valeurs;
    ok(lignes.length === 17 && pareil(val("Nombre de lots"), x.resultat.scenarios.slice(0, 3).map((s) => String(s.n_units)))
      && pareil(val("Score d’optimisation"), x.resultat.scenarios.slice(0, 3).map((s) => `${D.fmt(s.score.total, 1)}/100`)),
    `${nom} : comparateur de 3 scénarios (plan, lots + 17 lignes, scores ${val("Score d’optimisation").join(" / ")})`);
    premierEnregistre ??= { cli, run };
  }
}
ok(scenariosVerifies >= 20, `${scenariosVerifies} scénarios affichés vérifiés contre les références`);
ok(D.basculerComparaison([1, 2, 3], 4, true).length === 3 && D.basculerComparaison([1, 2], 2, false).join() === "1", "comparateur : 3 scénarios au plus");

// Sélection et génération affichée à l'ouverture.
{
  const { cli, run } = premierEnregistre;
  const sel = await SD.selectionnerScenario(cli, { etudeId: "etude-1", niveauId: "niveau-1", scenarioId: run.scenarios[1].id });
  const relue = await SD.lireSelection(cli, "niveau-1");
  ok(!sel.erreur && relue.selection?.scenario_id === run.scenarios[1].id && cli.tables.division_selections_scenario.length === 1, "« Retenir pour édition » : sélection enregistrée et relue");
  ok(D.generationAffichable([{ statut: "REFUSED", id: "a" }, { statut: "NO_SOLUTION", id: "b" }])?.id === "b" && D.generationAffichable([{ statut: "REFUSED" }]) === null,
    "à l'ouverture : dernière génération qui n'est pas un refus (comme l'original)");
  ok(D.resumeGeneration({ ...run, exhaustive: false }).includes("recherche non exhaustive"), "recherche coupée : « recherche non exhaustive » affiché");
}

// Statut du niveau (level_status).
{
  const SRC = lire(`${DOSSIER}/decoupes.mjs`);
  const N = await charger("src/Division/niveaux/niveaux.mjs");
  ok(/import \{ statutNiveau \} from "\.\.\/\.\.\/niveaux\/niveaux\.mjs"/.test(SRC) && !/function derniere|validated_version/.test(SRC),
    "statut du niveau : même service que la validation de la géométrie (statutNiveau, tâche 7), aucune copie");
  const vv = { version: 4, version_etat: 4 };
  ok(pareil(D.statutNiveauGenerateur(vv, validee(4)), N.statutNiveau(vv, validee(4))), "statut du générateur = statutNiveau de l'écran Niveaux");
  const v = { version: 3, version_etat: 3 };
  const s0 = D.statutNiveauGenerateur(v, []);
  const sPerime = D.statutNiveauGenerateur(v, validee(2));
  const sRefus = D.statutNiveauGenerateur(v, [{ ...validee(3)[0], statut: "REFUSED" }]);
  const sOk = D.statutNiveauGenerateur(v, [...validee(2), { ...validee(3)[0], id: "val-2", created_at: "2026-12-09T10:00:00Z" }]);
  ok(!s0.available_for_generator && s0.geometry.status === "NONE" && sPerime.geometry.status === "STALE" && !sPerime.available_for_generator
    && sRefus.geometry.status === "REFUSED" && !sRefus.available_for_generator && sOk.available_for_generator && sOk.geometry.status === "VALIDATED",
  "statut du niveau : aucune / périmée / refusée → générateur indisponible ; validée sur la version courante → disponible");
  ok(D.niveauGenerateur({ id: "n", libelle: "R+1", altitude_m: "", hsp_m: null }, v).ceiling_height_m === null, "hauteur vide → inconnue (null), jamais 0");
}

// ── 5. Relevé iMapper réel ───────────────────────────────────────────────────
{
  const IP = await charger("src/Division/ecrans/plan/importPlan.mjs");
  const t0 = Date.now();
  const imp = IP.executerImport(new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"))), { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } });
  ok(imp.ok, `relevé réel : import G2 avec A-AREA = pièce (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const pieces = Object.values(imp.etat.objects).filter((o) => o.element_type === "ROOM").length;
  const contexte = { etat: imp.etat, niveau: { id: "niveau-reel", libelle: "Relevé", altitude_m: null, hsp_m: null }, version: { version: 1, version_etat: 1 },
    validations: [], configGammes: null };
  const prep = viaWorker("preparation", D.argumentsGenerateur("preparation", { ...contexte, params: {} }));
  const st = D.statutPreparation(prep.resultat);
  ok(prep.ok && !prep.resultat.launch.can_launch && st.texte === "Bloqué" && prep.resultat.blockers.some((b) => b.code === "GEOMETRY_NOT_VALIDATED"),
    `relevé réel (${pieces} pièces) : préparation « ${st.texte} » — ${prep.resultat.blockers.map((b) => b.message).join(" / ")}`);
  const params = D.parametresDepuisSaisie(D.SAISIE_PAR_DEFAUT);
  const rep = viaWorker("generer", D.argumentsGenerateur("generer", { ...contexte, params }));
  ok(rep.ok && rep.resultat.status === "REFUSED" && rep.resultat.scenarios.length === 0 && /géométrie du niveau doit être validée/.test(D.messageRefus(rep.resultat)),
    `relevé réel : génération REFUSED expliquée — « ${D.messageRefus(rep.resultat)} »`);
  const { generation, scenarios } = D.versEnregistrement(rep.resultat, { etudeId: "e", niveauId: "niveau-reel", dureeMs: 5 });
  ok(generation.statut === "REFUSED" && scenarios.length === 0 && generation.diagnostics.reasons.length > 0, "refus enregistré tel quel (statut REFUSED, raisons), comme l'original");
  // Information : ce que dirait la préparation une fois la géométrie validée (tâche 7).
  const apres = viaWorker("preparation", D.argumentsGenerateur("preparation", { ...contexte, validations: validee(1), params: {} }));
  console.log(`   (information : relevé réel avec géométrie validée → préparation « ${D.statutPreparation(apres.resultat).texte} »`
    + `${apres.resultat.blockers.length ? ` — ${apres.resultat.blockers.map((b) => b.message).join(" / ")}` : ""})`);
  const t1 = Date.now();
  const g = generer(imp.etat, D.niveauGenerateur(contexte.niveau, contexte.version), D.statutNiveauGenerateur(contexte.version, validee(1)), params, defaultConfig().EQUILIBREE, null);
  console.log(`   (information : génération sur le relevé réel validé → ${g.status} en ${Date.now() - t1} ms${g.diagnostics.reasons ? ` — ${g.diagnostics.reasons[0]}` : ""})`);
}

// ── 6. Tailles, branchement, étapes, journal ─────────────────────────────────
for (const f of [...fichiers, "src/Division/ecrans/plan/PlanKonva.jsx", "src/Division/ecrans/plan/PanneauPlan.jsx"]) {
  const n = lire(f).split("\n").length;
  ok(n < 600, `${f} : ${n} lignes (< 600)`);
}
const PP = lire("src/Division/ecrans/plan/PanneauPlan.jsx");
ok(/import PanneauDecoupes from "\.\.\/decoupes\/PanneauDecoupes\.jsx"/.test(PP) && /Découpes \(modes? A( et B)?\)/.test(PP), "PanneauPlan.jsx : onglet « Découpes » du plan du niveau");
const PK = lire("src/Division/ecrans/plan/PlanKonva.jsx");
ok(/superposition = null/.test(PK) && /<CoucheLots items=\{superposition\}\/>/.test(PK) && /opacity=\{superposition \? 0\.35 : 1\}/.test(PK),
  "PlanKonva.jsx : scénario superposé, plan d'origine atténué (rien n'est modifié)");
const S = await charger("src/Division/ecrans/saisieNiveau.mjs");
// Tâche 15 : le mode B est disponible, l'étape « Découpes » n'est plus « à venir ».
ok(!S.ETAPES_A_VENIR.some((e) => e.cle === "decoupes"), "étape « Découpes » plus affichée « à venir » (modes A et B disponibles)");
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
// Entrée de la tâche 13 (09/12/2026) : d'autres entrées « découpe » de Profero Plan sont venues après.
const entree = JOURNAL_MAJ.find((e) => e.date === "2026-12-09" && e.pages?.some((x) => x.id === "plan_v2") && /découpe/i.test(e.titre));
// En tête des entrées du jour (d'autres tâches livrées le même jour peuvent la précéder).
const rang = JOURNAL_MAJ.indexOf(entree);
// Avant elle, uniquement des entrées du même jour ou plus récentes (Profero Plan devenu un espace, 10/12/2026).
ok(entree && entree.date === "2026-12-09" && JOURNAL_MAJ.slice(0, rang).every((e) => e.date >= entree.date) && entree.quoi && entree.comment,
  `journalMaj.js : « ${entree?.titre} » en tête (entrées du jour)`);

console.log(`\n${nb} contrôles réussis — écran Découpes mode A.`);
