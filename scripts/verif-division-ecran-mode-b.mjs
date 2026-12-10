#!/usr/bin/env node
// Vérifie l'écran « Découpes » mode B (page « Plan v2 », projet division de
// bâtiments, tâche 15) : outils d'édition des variantes, parcours guidé,
// révisions, actualisation sur un nouveau relevé, comparateur avec l'écart de
// cloisons, verdicts des règles PRO, générateur à gabarits.
//
// Contrôles (lecture des fichiers + modules purs, aucun réseau, aucune base) :
//   1. calcul hors du fil de la page : tout passe par le Web Worker
//      src/Division/ecrans/modeB/travailleurModeB.mjs (lancerModeB.js) ; les
//      composants n'appellent jamais le moteur de redécoupage directement ;
//   2. écritures : seulement par la couche donnees/ (division_creer_variante,
//      division_ajouter_revision, pointeur de la variante avec verrou
//      optimiste), tables division_variantes / division_revisions seulement,
//      jamais de suppression ni de version de plan écrite ; charges utiles =
//      clés lues par les fonctions SQL de la migration ;
//   3. générateur mode B sur les plans DXF de test (plateau, enfilade —
//      exemple issu des tests, données fictives) : formulaire → worker →
//      enregistrement (client fictif qui range les clés comme jsonb) →
//      relecture → variantes IDENTIQUES aux références (état, évaluation,
//      diagnostics), verdicts des règles PRO identiques, cartes, comparateur
//      et écart de cloisons ;
//   4. les 9 parcours « révisions et actualisation » produits avec le vrai
//      Profero Plan (tests/division/redecoupage/cas-redecoupage.json) rejoués
//      par le chemin de l'écran (worker + couche donnees/ + relecture) : vues,
//      refus (code et message), aperçus et variantes en base identiques ;
//   5. relevé iMapper RÉEL (scripts/fixtures/releve-imapper-reference.dxf,
//      plan G2, A-AREA = pièce) : géométrie non validée → redécoupage refusé,
//      message expliqué, rien n'est enregistré ;
//   6. tailles (< 600 lignes), branchement dans l'écran Découpes, étape plus
//      « à venir », entrée du journal des MAJ.
//
//   node scripts/verif-division-ecran-mode-b.mjs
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
    if (!o || typeof o !== "object" || Array.isArray(o)) out.push(`${ch} : objet attendu, obtenu ${JSON.stringify(o)?.slice(0, 80)}`);
    else {
      for (const k of Object.keys(a)) if (!(k in o)) out.push(`${ch}.${k} : absent`); else ecarts(o[k], a[k], `${ch}.${k}`, out);
      for (const k of Object.keys(o)) if (!(k in a)) out.push(`${ch}.${k} : en trop`);
    }
  } else if (o !== a) out.push(`${ch} : ${JSON.stringify(o)?.slice(0, 120)} ≠ ${JSON.stringify(a)?.slice(0, 120)}`);
  return out;
}
const pareil = (o, a) => ecarts(o, a).length === 0;
const jsonPur = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : v)));
const DOSSIER = "src/Division/ecrans/modeB";
/** Le générateur renvoie des cloisons sans numéro de révision ; l'enregistrement (nouvelleVariante, _new_variant d'origine) leur donne la révision 1. */
const brut = (st) => ({ ...st, partitions: Object.fromEntries(Object.entries(st.partitions).map(([k, p]) => {
  const { revision, ...reste } = p;
  assert.equal(revision, 1);
  return [k, reste];
})) });
const fichiers = readdirSync(join(racine, DOSSIER)).map((f) => `${DOSSIER}/${f}`);

const M = await charger(`${DOSSIER}/modeB.mjs`);
const SVC = await charger(`${DOSSIER}/serviceModeB.mjs`);
const RD = await charger("src/Division/redecoupage/redecoupage.mjs");
const D = await charger("src/Division/ecrans/decoupes/decoupes.mjs");
const { generer } = await charger("src/Division/generateur/generateur.mjs");
const { defaultConfig } = await charger("src/Division/regles/gammes.mjs");
const VD = await charger("src/Division/donnees/variantesDonnees.js");
const SD = await charger("src/Division/donnees/scenariosDonnees.js");

// ── 1. Calcul dans le Web Worker ─────────────────────────────────────────────
const LANCER = lire(`${DOSSIER}/lancerModeB.js`);
ok(/new Worker\(new URL\("\.\/travailleurModeB\.mjs", import\.meta\.url\), \{ type: "module" \}\)/.test(LANCER)
  && /worker\.postMessage\(\{ id, type, args \}\)/.test(LANCER) && /worker\.terminate\(\)/.test(LANCER),
"lancerModeB.js : Web Worker du mode B (travailleurModeB.mjs), message { id, type, args }, worker arrêté à la fin");
const MOTEUR = /\b(genererVariantes|appliquerRevision|appliquerRebasage|planRebasage|etatInitial|construireEnvironnement|evaluer|apercu|comparer|evaluerPro|creerDepuisScenario|genererLot|appliquerOperation|apercuOperation|rebaser|reglesPro)\(/;
const pages = [...fichiers.filter((f) => !/(serviceModeB|travailleurModeB|modeB)\.mjs$/.test(f)), "src/Division/ecrans/decoupes/PanneauDecoupes.jsx"];
for (const f of pages) {
  const src = lire(f);
  ok(!MOTEUR.test(src) && !/serviceModeB|generateur\/(generateur|moteur)/.test(src), `${f.replace(`${DOSSIER}/`, "")} : aucun calcul du moteur sur le fil de la page`);
}
const UV = lire(`${DOSSIER}/useVariante.js`), UM = lire(`${DOSSIER}/useModeB.js`);
ok(["apercu", "appliquer", "apercu_rebasage", "rebaser", "regles_pro"].every((t) => UV.includes(`lancerModeB("${t}"`))
  && ["creer", "generer"].every((t) => UM.includes(`lancerModeB("${t}"`)),
"aperçu, opération, comparaison et actualisation, règles PRO, copie de travail, générateur : lancés dans le worker");
ok(/import \{ annuler, ErreurRevision, retablir, sauvegarder \} from "\.\.\/\.\.\/redecoupage\/redecoupage\.js"/.test(UV),
  "annuler / rétablir / enregistrer : déplacement du pointeur (calcul immédiat, aucun recalcul de géométrie)");
globalThis.self = { postMessage: (m) => { globalThis.__reponse = m; } };
const TRAV = await charger(`${DOSSIER}/travailleurModeB.mjs`);
ok(typeof globalThis.self.onmessage === "function", "travailleurModeB.mjs : s'installe comme Web Worker (self.onmessage)");
let idMessage = 0;
/** Message au worker (arguments et réponse copiés comme par postMessage). */
const viaWorker = (type, args) => {
  globalThis.self.onmessage({ data: structuredClone({ id: ++idMessage, type, args }) });
  const r = structuredClone(globalThis.__reponse);
  assert.equal(r.id, idMessage);
  if (!r.ok) throw new Error(`worker : ${r.erreur}`);
  return r.resultat;
};
ok(TRAV.traiterMessage({ id: 9, type: "inconnu" }).ok === false, "demande inconnue : erreur technique, rien n'est calculé");

// ── 2. Écritures : couche donnees/ seulement ────────────────────────────────
const SQL = lire("supabase/migrations/20261209132742_division_batiments.sql");
const fn = (nom) => SQL.slice(SQL.indexOf(`function public.${nom}(`), SQL.indexOf("$$;", SQL.indexOf(`function public.${nom}(`)));
const clesSql = (txt, v) => new Set([...txt.matchAll(new RegExp(`\\b${v}->>?'([a-z0-9_]+)'`, "g"))].map((m) => m[1]));
const cV = clesSql(fn("division_creer_variante"), "p_variante");
const cR = new Set([...clesSql(fn("division_creer_variante"), "p_revision"), ...clesSql(fn("division_ajouter_revision"), "p_revision")]);
for (const f of fichiers) {
  const src = lire(f);
  ok(!/\.(from|rpc|update|insert|delete|upsert)\(/.test(src) && [...src.matchAll(/from "([^"]*donnees[^"]*)"/g)].every((m) => /^(\.\.\/)+donnees\/[a-zA-Z]+\.js$/.test(m[1])),
    `${f.replace(`${DOSSIER}/`, "")} : aucun accès direct à la base (couche donnees/ seulement)`);
}
const VDS = lire("src/Division/donnees/variantesDonnees.js");
ok(!/\.(delete|upsert|insert)\(/.test(VDS) && [...VDS.matchAll(/\.from\("([a-z_]+)"\)/g)].every((m) => m[1].startsWith("division_"))
  && !/division_versions_plan"\)\.(update|insert)/.test(VDS) && !/\.rpc\(/.test(VDS),
"variantesDonnees.js : tables division_* seulement, aucune suppression ni insertion directe, aucune version de plan écrite");

const EB = lire("src/Division/redecoupage/etatBase.mjs");
const OC = lire("src/Division/donnees/ordreCles.mjs"); // service commun de l'ordre des clés (variantes, plan, fiches)
ok([...EB.matchAll(/^import .* from "([^"]+)";$/gm)].every((m) => ["./revisions.mjs", "../donnees/ordreCles.mjs"].includes(m[1])) && !/Date|Math\.random|supabase/.test(EB)
  && !/^import /m.test(OC) && !/Date|Math\.random|supabase/.test(OC)
  && /from "\.\.\/\.\.\/redecoupage\/etatBase\.mjs"/.test(lire(`${DOSSIER}/modeB.mjs`)),
"passage variante ↔ base : module pur commun redecoupage/etatBase.mjs (ordre des clés conservé), repris par l'écran");
const ER = lire("src/Division/ecrans/releve/ecranReleve.mjs");
ok((ER.match(/etatDepuisBase\((a\.)?revision\.etat\)/g) || []).length === 2 && /Découpes \(modes A et B\)/.test(ER),
  "bilan de préparation (tâche 11b) : variantes relues avec l'ordre des clés rétabli (entreesBilanModeB), message « non calculable » renvoie vers l'onglet Découpes");
/** Postgres jsonb : clés rangées par longueur puis par octets (l'ordre d'écriture est perdu). */
const jsonb = (x) => {
  const r = (v) => (Array.isArray(v) ? v.map(r) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (Buffer.from(a) < Buffer.from(b) ? -1 : Buffer.compare(Buffer.from(a), Buffer.from(b)))).map((k) => [k, r(v[k])]))
    : v);
  return x === undefined ? null : r(JSON.parse(JSON.stringify(x)));
};
const JSONB_V = ["parametres", "gabarit", "pile_retablir"];
const JSONB_R = ["operation", "etat", "evaluation", "problemes", "base"];
/** Client Supabase fictif : division_variantes, division_revisions, RPC de la migration, verrou optimiste. */
function clientFictif() {
  const tables = { division_variantes: [], division_revisions: [] };
  const acces = new Set();
  let n = 0;
  const cli = {
    tables, acces, ids: [], charges: [],
    nouvelId() { return cli.ids.shift() ?? `v-${++n}`; },
    rpc(nom, a) {
      acces.add(`rpc:${nom}`);
      cli.charges.push({ nom, a: JSON.parse(JSON.stringify(a)) });
      if (nom === "division_creer_variante") {
        const p = a.p_variante, rv = a.p_revision;
        const l = { id: cli.nouvelId(), cree_par: "u", created_at: "2026-12-09T10:00:00Z", updated_at: "2026-12-09T10:00:00Z",
          version: 1, revision_courante: 1, pile_retablir: [], revision_enregistree: null };
        for (const k of cV) l[k] = JSONB_V.includes(k) ? jsonb(p[k]) : (p[k] ?? null);
        tables.division_variantes.push(l);
        tables.division_revisions.push({ id: `r-${++n}`, etude_id: l.etude_id, variante_id: l.id, revision: 1, revision_parent: null, created_at: l.created_at,
          ...Object.fromEntries(JSONB_R.map((k) => [k, jsonb(rv[k] ?? (k === "problemes" ? [] : null))])) });
        return Promise.resolve({ data: l.id, error: null });
      }
      if (nom === "division_ajouter_revision") {
        const v = tables.division_variantes.find((x) => x.id === a.p_variante_id);
        if (!v) return Promise.resolve({ data: null, error: { message: "Variante introuvable.", code: "P0002" } });
        if (v.version !== a.p_version_attendue) return Promise.resolve({ data: null, error: { message: `VERSION_CONFLICT: la variante a changé (version ${v.version}, action basée sur ${a.p_version_attendue}).`, code: "40001" } });
        const k = Math.max(0, ...tables.division_revisions.filter((r) => r.variante_id === v.id).map((r) => r.revision)) + 1;
        tables.division_revisions.push({ id: `r-${++n}`, etude_id: v.etude_id, variante_id: v.id, revision: k, revision_parent: v.revision_courante, created_at: "t",
          ...Object.fromEntries(JSONB_R.map((c) => [c, jsonb(a.p_revision[c] ?? (c === "problemes" ? [] : null))])) });
        Object.assign(v, { revision_courante: k, pile_retablir: [], version: v.version + 1 });
        return Promise.resolve({ data: k, error: null });
      }
      return Promise.resolve({ data: null, error: { message: `fonction inconnue ${nom}` } });
    },
    from(table) {
      acces.add(table);
      const e = { f: [], cols: null, tri: null, un: false, maj: null };
      const projeter = (l) => (e.cols ? Object.fromEntries(e.cols.filter((c) => c in l).map((c) => [c, structuredClone(l[c])])) : structuredClone(l));
      const q = {
        select(c) { e.cols = c ? c.split(",").map((x) => x.trim()) : null; return q; }, eq(c, v) { e.f.push([c, v]); return q; },
        order(c, o) { e.tri = e.tri || [c, o?.ascending !== false]; return q; }, maybeSingle() { e.un = true; return q; },
        update(m) { e.maj = m; return q; },
        then(res) {
          const lignes = (tables[table] || []).filter((l) => e.f.every(([c, v]) => l[c] === v));
          if (e.maj) {
            for (const l of lignes) for (const [k, v] of Object.entries(e.maj)) l[k] = JSONB_V.includes(k) ? jsonb(v) : v;
            return res({ data: lignes.map(projeter), error: null });
          }
          const r = lignes.map(projeter);
          if (e.tri) r.sort((a, b) => (a[e.tri[0]] > b[e.tri[0]] ? 1 : -1) * (e.tri[1] ? 1 : -1));
          return res({ data: e.un ? r[0] ?? null : r, error: null });
        },
      };
      return q;
    },
  };
  return cli;
}
/** Même ordre des clés (état et dictionnaires parcourus par le moteur : espaces, cloisons, lots… ; « params » n'est jamais parcouru). */
const memeOrdre = (a, b) => Object.keys(a).join() === Object.keys(b).join()
  && Object.keys(b).every((k) => k === "params" || !b[k] || typeof b[k] !== "object" || Array.isArray(b[k]) || Object.keys(a[k]).join() === Object.keys(b[k]).join());
/** Relecture comme l'écran : variante + révisions légères, la courante complète. */
async function relire(cli, id) {
  const r = await VD.lireVariante(cli, id);
  assert.ok(!r.erreur, r.erreur);
  return M.varianteDepuisLignes(r.ligne, r.revisions);
}
/** Variante complète en base (toutes les révisions avec leur état), pour la comparer aux instantanés de référence. */
function enBase(cli, id) {
  const l = cli.tables.division_variantes.find((x) => x.id === id);
  const { created_at, updated_at, ...v } = M.varianteDepuisLignes(l, cli.tables.division_revisions.filter((r) => r.variante_id === id).map((r) => structuredClone(r)));
  return v;
}

// ── 3. Générateur mode B sur les plans DXF de test ──────────────────────────
const references = (nom) => JSON.parse(lire(`tests/division/references/${nom}.json`));
const GAMMES = defaultConfig();
const { archNote, combine, evaluate: evaluerPro } = await charger("src/Division/regles/proEvaluation.mjs");
const { effective } = await charger("src/Division/regles/proReferentiel.mjs");
let variantesVerifiees = 0;
let lotPlateau = null;
for (const fichier of ["plateau_m", "enfilade_m"]) {
  const pa = references(fichier).parcours_application;
  for (const r of pa.redecoupage_3b) {
    const nom = `${fichier} / ${r.nom}`;
    const e = r.entree;
    const gen = e.parametres.generation;
    const saisieB = { largeur: String(e.parametres.corridor_width_m).replace(".", ","), cellules: e.parametres.cells };
    const params = M.parametresBDepuisSaisie(gen, saisieB);
    ok(pareil(RD.normaliserParametresB(params), RD.normaliserParametresB(e.parametres)), `${nom} : paramètres du formulaire (couloirs ${saisieB.largeur} m, cellules ${saisieB.cellules.join("/")}) = paramètres de la référence`);
    const gp = D.gammeEtPoids(null, gen);
    ok(pareil(gp.gamme, GAMMES[gen.tier]) && pareil(gp.poids, e.poids), `${nom} : gamme et poids du score = entrées de la référence`);
    let scenario = null;
    if (e.depuis_scenario) {
      const [src, rang] = e.depuis_scenario;
      const x = pa.generateur_3a.find((g) => g.nom === src);
      const run = generer(pa.etat_v2, x.entree.niveau, x.entree.statut, x.entree.parametres, GAMMES[x.entree.parametres.tier], x.entree.poids);
      scenario = { ...run.scenarios.find((s) => s.rank === rang), id: "scenario-1" };
    }
    const ctx = { plan: pa.etat_v2, level: e.niveau, statut: e.statut, configGammes: null, survey: e.survey };
    const base = { plan_version: e.niveau.plan_version, test: true };
    const res = viaWorker("generer", { ctx, scenario, params, base, lotId: "lot-1" });
    ok(res.ok, `${nom} : réponse du worker`);
    const obtenu = { diagnostics: res.diagnostics, generator_version: res.generator_version, status: res.status,
      variants: res.variantes.map((v) => ({ evaluation: v.revisions[0].evaluation, rank: v.rank, state: brut(v.revisions[0].state), template: v.template })) };
    const d = ecarts(jsonPur(obtenu), r.resultat);
    ok(d.length === 0, `${nom} : redécoupage par le worker identique à la référence (${r.resultat.status}, ${r.resultat.variants.length} variante(s))${d.length ? ` — ${d.join(" | ")}` : ""}`);
    ok(res.variantes.every((v, i) => v.label === `Redécoupage ${i + 1}` && v.origin === "GENERATED" && v.batch_id === "lot-1" && v.source_scenario_id === (scenario?.id ?? null)
      && v.revisions[0].operation.op === "generate" && pareil(v.params, RD.parametresBEnregistres(RD.normaliserParametresB(params)))),
    `${nom} : variantes « Redécoupage n », origine générée, même lot, scénario source, paramètres enregistrés`);

    const cli = clientFictif();
    const lignes = res.variantes.map((v) => M.lignesNouvelleVariante(v, "etude-1"));
    ok(lignes.every((l) => Object.keys(l.variante).every((k) => cV.has(k)) && [...cV].every((k) => k in l.variante)
      && Object.keys(l.revision).every((k) => cR.has(k)) && [...cR].every((k) => k in l.revision)),
    `${nom} : charges utiles = exactement les clés lues par division_creer_variante (${cV.size} + ${cR.size})`);
    const w = await VD.creerVariantesLot(cli, lignes);
    ok(!w.erreur && w.ids.length === res.variantes.length && [...cli.acces].every((t) => ["rpc:division_creer_variante"].includes(t)),
      `${nom} : ${w.ids.length} variante(s) enregistrée(s) par division_creer_variante, rien d'autre`);
    if (r.resultat.status === "NO_SOLUTION") {
      const t = r.resultat.diagnostics;
      ok(res.variantes.length === 0 && !t.targets.length && t.rejected.length === 0,
        `${nom} : aucune variante admissible — affiché « Aucune variante redécoupée admissible » et « Aucun espace assez grand pour être divisé (deux fois le seuil de confort T1) »`);
      continue;
    }
    const relues = [];
    for (const [i, id] of w.ids.entries()) {
      const v = await relire(cli, id);
      relues.push(v);
      const ref = r.resultat.variants[i];
      const cur = RD.revision(v);
      ok(memeOrdre(cur.state, res.variantes[i].revisions[0].state) && pareil(jsonPur(cur.evaluation), ref.evaluation) && pareil(jsonPur(brut(cur.state)), ref.state),
        `${nom} / Redécoupage ${i + 1} : relu en base = référence (état, ordre des clés rétabli malgré jsonb, évaluation)`);
      const pro = viaWorker("regles_pro", { ctx, variante: v, reglagesPro: {} });
      const pv = r.regles_pro_variantes.find((x) => x.rang === ref.rank);
      const dp = [...ecarts(jsonPur(pro.evaluation.results), pv.resultats), ...ecarts(jsonPur(pro.evaluation.summary), pv.synthese)];
      ok(pro.ok && dp.length === 0, `${nom} / Redécoupage ${i + 1} : verdicts des règles PRO = référence (${pv.synthese.status}, note ${pv.synthese.architecture.note ?? "—"})${dp.length ? ` — ${dp.join(" | ")}` : ""}`);
      const sy = M.syntheseRegles(pro.evaluation);
      ok(sy.groupes.reduce((s, g) => s + g.regles.length, 0) === pv.resultats.length && (pv.synthese.architecture.note == null || sy.note.includes(`${D.fmt(pv.synthese.architecture.note, 1)}/100`)),
        `${nom} / Redécoupage ${i + 1} : panneau des règles (${sy.compteurs.map((c) => c.texte).join(", ")})`);
      const c = Object.fromEntries(M.carteVariante(M.vueVariante(v, base)).mesures);
      ok(c.Privatif === `${D.fmt(ref.evaluation.surfaces.private_m2)} m²` && c["Murs supprimés"] === String(ref.evaluation.counts.walls_removed)
        && c.Score === (ref.evaluation.score ? `${D.fmt(ref.evaluation.score.total, 1)}/100` : "—"),
      `${nom} / Redécoupage ${i + 1} : carte (privatif ${c.Privatif}, cloisons créées ${c["Cloisons créées"]}, score ${c.Score})`);
      variantesVerifiees += 1;
    }
    const vues = relues.slice(0, 3).map((v) => M.vueVariante(v, base));
    const lc = M.lignesComparateurVariantes(vues);
    const ecart = lc.find((l) => l.libelle === `Écart de cloisons vs ${vues[0].label}`);
    const attendu = vues.map((v, k) => {
      if (k === 0) return "référence";
      const a = Object.keys(r.resultat.variants[0].state.partitions), b = Object.keys(r.resultat.variants[k].state.partitions);
      const murs = r.resultat.variants[k].state.removed_walls.filter((x) => !r.resultat.variants[0].state.removed_walls.includes(x));
      return `+${b.filter((x) => !a.includes(x)).length} / −${a.filter((x) => !b.includes(x)).length}${murs.length ? ` · ${murs.length} mur(s) supprimé(s)` : ""}`;
    });
    ok(ecart && pareil(ecart.valeurs, attendu) && lc.some((l) => l.libelle === "Note architecturale (provisoire)") === vues.some((v) => v.template?.architecture),
      `${nom} : comparateur de 3 variantes, écart de cloisons ${ecart?.valeurs.join(" | ")}`);
    if (fichier === "plateau_m" && e.depuis_scenario) lotPlateau = { cli, ids: w.ids, ctx, base, scenario, params };
  }
}
ok(variantesVerifiees >= 10, `${variantesVerifiees} variantes redécoupées vérifiées après enregistrement et relecture`);

// Copie de travail (« Modifier la distribution ») et parcours guidé sur le plateau.
{
  const { ctx, base, scenario } = lotPlateau;
  const pa = references("plateau_m").parcours_application;
  const run3a = pa.generateur_3a.find((g) => g.nom === "EQUILIBREE");
  const cree = viaWorker("creer", { ctx, scenario, parametresRecherche: run3a.entree.parametres, base });
  const v0 = cree.variante;
  ok(cree.ok && v0.label === `Variante de ${scenario.label}` && v0.origin === "MANUAL" && v0.revisions[0].operation.op === "copy_scenario"
    && v0.source_scenario_id === scenario.id, `« Modifier la distribution » : copie de travail « ${v0.label} » (le scénario reste inchangé)`);
  const r3b = pa.redecoupage_3b.find((x) => x.entree.depuis_scenario);
  ok(pareil(jsonPur(v0.revisions[0].state), r3b.etat_initial) && pareil(jsonPur(v0.revisions[0].evaluation), r3b.evaluation_initiale),
    "copie de travail : état et évaluation de départ = référence (scénario 1 du plateau)");
  const cli = clientFictif();
  const { variante, revision } = M.lignesNouvelleVariante(v0, "etude-1");
  const c = await SD.creerVariante(cli, { ...variante, scenario_source_id: scenario.id }, revision);
  let v = await relire(cli, c.varianteId);
  const vu = M.vueVariante(v, base);
  ok(!vu.dirty === false && vu.current_revision === 1 && !vu.can_undo && !vu.can_redo && M.texteBandeau(vu, scenario, false).length > 0,
    `variante ouverte : révision 1, non enregistrée, rien à annuler — bandeau « ${M.texteBandeau(vu, scenario, false)} »`);
  const etapes = M.etapesParcours(vu, null);
  ok(etapes.length === 6 && etapes[0].fait && etapes[1].fait && !etapes[2].fait, `parcours guidé : ${etapes.map((x) => `${x.fait ? "✓" : x.n} ${x.titre}`).join(" · ")}`);
  // Scinder le plus grand espace (aperçu → valider), comme le parcours guidé.
  const st = RD.revision(v).state;
  const cible = Object.entries(st.spaces).sort((a, b) => b[1].area_m2 - a[1].area_m2 || (a[0] < b[0] ? -1 : 1))[0]?.[0]
    ?? Object.keys(st.spaces)[0];
  const op = { op: "split_with_door", space_id: cible };
  const ap = viaWorker("apercu", { ctx, variante: v, op });
  ok(ap.ok && "accepted" in ap.apercu && cli.tables.division_revisions.length === 1, `aperçu « ${op.op} » : ${ap.apercu.accepted ? "accepté" : `refusé (${ap.apercu.error?.code})`}, rien n'est enregistré`);
  const ref = RD.apercu(v, op, RD.construireEnvironnement(ctx.plan, ctx.level, ctx.statut, RD.normaliserParametresB(v.params).generation, GAMMES.EQUILIBREE, ctx.survey), D.gammeEtPoids(null, RD.normaliserParametresB(v.params).generation).poids);
  ok(pareil(ap.apercu, jsonPur(RD.apercuPublic(ref))), "aperçu par le worker = calcul direct du moteur");
  if (ap.apercu.accepted) {
    const ap2 = viaWorker("appliquer", { ctx, variante: v, op, base });
    const a = await SD.ajouterRevision(cli, { varianteId: v.id, versionAttendue: v.version, revision: M.ligneRevision(M.derniereRevision(ap2.variante)) });
    v = await relire(cli, v.id);
    const vv = M.vueVariante(v, base);
    ok(!a.erreur && vv.current_revision === 2 && vv.can_undo && vv.dirty && pareil(jsonPur(vv.evaluation), jsonPur(RD.revision(ap2.variante).evaluation)),
      `opération validée : révision 2 ajoutée (${vv.evaluation.n_units} lots), annulable, non enregistrée`);
    const conflit = await SD.ajouterRevision(cli, { varianteId: v.id, versionAttendue: 1, revision: M.ligneRevision(M.derniereRevision(ap2.variante)) });
    ok(conflit.conflit && cli.tables.division_revisions.length === 2, "action sur une version dépassée : conflit, rien n'est écrit (« Recharger »)");
    const u = RD.annuler(v, v.version, () => ({ version: 1, state_version: 1 }));
    const p = await VD.modifierPointeurVariante(cli, { varianteId: v.id, versionAttendue: v.version, champs: M.champsPointeur(v, u) });
    v = await relire(cli, v.id);
    ok(!p.erreur && v.current_revision === 1 && pareil(v.redo_stack, [2]) && cli.tables.division_revisions.length === 2, "annuler : pointeur sur la révision 1, révision 2 conservée (rétablir possible)");
    const s = RD.sauvegarder(v, v.version, "Ma variante");
    await VD.modifierPointeurVariante(cli, { varianteId: v.id, versionAttendue: v.version, champs: M.champsPointeur(v, s) });
    v = await relire(cli, v.id);
    ok(v.label === "Ma variante" && v.saved_revision === 1 && !M.vueVariante(v, base).dirty, "enregistrer : nom et révision enregistrée");
    const refus = await VD.modifierPointeurVariante(cli, { varianteId: v.id, versionAttendue: v.version, champs: { version: 99 } });
    ok(/non modifiable/.test(refus.erreur || ""), "pointeur : seuls les champs autorisés sont modifiables (jamais la version directement)");
  }
}

// ── 4. Révisions et actualisation : parcours du vrai Profero Plan ───────────
const RC = JSON.parse(lire("tests/division/redecoupage/cas-redecoupage.json"));
const R = (k) => RC.entrees_partagees[k];
const reordonner = (st, ordre) => {
  const out = structuredClone(st);
  for (const [k, cles] of Object.entries(ordre ?? {})) out[k] = Object.fromEntries(cles.map((c) => [c, out[k][c]]));
  return out;
};
const varianteDe = (snap) => ({ ...snap, revisions: snap.revisions.map(({ ordre, ...r }) => ({ ...r, state: reordonner(R(r.state), ordre), evaluation: R(r.evaluation) })) });
/** Contexte de l'écran pour un niveau tel que Profero Plan l'a lu en base. */
const ctxDe = (k) => {
  const e = R(k);
  return { plan: e.plan, level: e.niveau, statut: e.statut, survey: e.survey,
    configGammes: { ...GAMMES, [e.generation.tier]: e.gamme, score_weights: { ...GAMMES.score_weights, ...e.poids } } };
};
const erreurApi = (er) => ({ code: er.code, message: er.message, geometry_refs: er.refs && er.refs.length ? er.refs : null });
/** Insère une variante telle qu'enregistrée (instantané de départ) par les mêmes conversions que l'écran. */
function inserer(cli, v) {
  const l = M.lignesNouvelleVariante(v, "etude-1").variante;
  cli.tables.division_variantes.push({ id: v.id, created_at: "t", updated_at: "t", cree_par: "u", ...Object.fromEntries(Object.entries(l).map(([k, x]) => [k, JSONB_V.includes(k) ? jsonb(x) : x])),
    version: v.version, revision_courante: v.current_revision, pile_retablir: jsonb(v.redo_stack), revision_enregistree: v.saved_revision });
  for (const r of v.revisions) {
    cli.tables.division_revisions.push({ id: `r-${v.id}-${r.revision}`, etude_id: "etude-1", variante_id: v.id, revision: r.revision, revision_parent: r.parent_revision,
      created_at: "t", ...Object.fromEntries(Object.entries(M.ligneRevision(r)).map(([k, x]) => [k, jsonb(x)])) });
  }
}
let etapesRejouees = 0;
let refusVerifies = 0;
for (const sc of RC.scenarios) {
  const cli = clientFictif();
  for (const s of Object.values(sc.depart)) inserer(cli, varianteDe(s));
  const out = [];
  for (const [i, e] of sc.etapes.entries()) {
    if (e.action === "contexte") continue;
    const ent = e.entrees, req = e.requete ?? {};
    const lib = `étape ${i + 1} (${e.action})`;
    const baseDe = (pv) => ent.bases.find((b) => b.plan_version === pv) ?? null;
    const baseActuelle = baseDe(ent.version_plan_recente);
    const versionsPlan = (n) => ({ version: n, state_version: ent.versions_plan[String(n)] });
    const ctx0 = ent.environnements[0] ? ctxDe(ent.environnements[0]) : null;
    const avant = JSON.stringify(cli.tables);
    let obtenu, refuse = false;
    const v = e.variantes?.[0] && !["creer", "generer"].includes(e.action) ? await relire(cli, e.variantes[0]) : null;
    const pointeur = async (calcul) => {
      let nv;
      try { nv = calcul(); } catch (er) { if (er instanceof RD.ErreurRevision || er instanceof RD.ErreurOperation) { refuse = true; return erreurApi(SVC.erreurDe(er)); } throw er; }
      const p = await VD.modifierPointeurVariante(cli, { varianteId: v.id, versionAttendue: v.version, champs: M.champsPointeur(v, nv) });
      assert.ok(!p.erreur, p.erreur);
      return RD.vuePublique(await relire(cli, v.id), baseActuelle);
    };
    const nouvelle = async (res) => {
      const a = await SD.ajouterRevision(cli, { varianteId: v.id, versionAttendue: v.version, revision: M.ligneRevision(M.derniereRevision(res)) });
      assert.ok(!a.erreur, a.erreur);
      if (res.plan_version !== v.plan_version || res.state_version !== v.state_version) {
        const p = await VD.modifierPointeurVariante(cli, { varianteId: v.id, versionAttendue: v.version + 1, incrementer: false, champs: { version_plan: res.plan_version, version_etat: res.state_version } });
        assert.ok(!p.erreur, p.erreur);
      }
      return RD.vuePublique(await relire(cli, v.id), baseActuelle);
    };
    const argsRebasage = () => {
      const c = ent.comparaisons[0];
      const fiches = (ent.fiches ?? []).map((f) => ({ scope: f.scope, version: f.version, data: f.data, alignment: f.alignment ?? null }));
      return { variante: v, ctxAncien: ctxDe(ent.environnements[0]), ctxNouveau: ctxDe(ent.environnements[1]), planAncien: R(c.plan_ancien), planNouveau: R(c.plan_nouveau),
        baseActuelle: baseDe(c.version_plan_recente), fiches, reglagesPro: ent.reglages_pro, resolutions: req.resolutions ?? {} };
    };
    switch (e.action) {
      case "creer": {
        const s0 = ent.scenarios[0];
        const r = viaWorker("creer", { ctx: ctx0, scenario: { ...s0, id: s0.scenario_id }, parametresRecherche: s0.run_params, params: req.params ?? null, label: req.label ?? null,
          base: baseDe(ctx0.level.plan_version) });
        cli.ids.push(e.attendu.id);
        const l = M.lignesNouvelleVariante(r.variante, "etude-1");
        const c = await SD.creerVariante(cli, { ...l.variante, niveau_id: e.attendu.level_id }, l.revision);
        obtenu = RD.vuePublique(await relire(cli, c.varianteId), baseActuelle);
        break;
      }
      case "generer": {
        const s0 = ent.scenarios?.[0] ?? null;
        const r = viaWorker("generer", { ctx: ctx0, scenario: s0 ? { ...s0, id: s0.scenario_id } : null, params: req.params ?? {}, base: baseDe(ctx0.level.plan_version), lotId: e.attendu.batch_id });
        cli.ids.push(...e.attendu.variants.map((x) => x.id));
        const w = await VD.creerVariantesLot(cli, r.variantes.map((x) => M.lignesNouvelleVariante({ ...x, level_id: e.attendu.variants[0]?.level_id ?? x.level_id }, "etude-1")));
        const vues = [];
        for (const id of w.ids) vues.push(RD.vuePublique(await relire(cli, id), baseActuelle));
        obtenu = { batch_id: e.attendu.batch_id, status: r.status, generator_version: r.generator_version, diagnostics: r.diagnostics, variants: vues };
        break;
      }
      case "lire": obtenu = RD.vuePublique(v, baseActuelle); break;
      case "apercu": {
        const r = viaWorker("apercu", { ctx: ctx0, variante: v, op: req });
        obtenu = r.ok ? r.apercu : (refuse = true, erreurApi(r.erreur));
        break;
      }
      case "operation": {
        const r = viaWorker("appliquer", { ctx: ctx0, variante: v, op: req.op, base: baseDe(v.plan_version), baseVersion: req.base_version });
        obtenu = r.ok ? await nouvelle(r.variante) : (refuse = true, erreurApi(r.erreur));
        break;
      }
      case "annuler": obtenu = await pointeur(() => RD.annuler(v, req.base_version, versionsPlan)); break;
      case "retablir": obtenu = await pointeur(() => RD.retablir(v, req.base_version, versionsPlan)); break;
      case "sauvegarder": obtenu = await pointeur(() => RD.sauvegarder(v, req.base_version, req.label)); break;
      case "apercu_rebasage": {
        const r = viaWorker("apercu_rebasage", argsRebasage());
        obtenu = r.ok ? r.plan : (refuse = true, erreurApi(r.erreur));
        break;
      }
      case "rebasage": {
        if (!ent.comparaisons) {
          // Refus avant toute comparaison (confirmation absente, version dépassée) : l'écran confirme toujours et le verrou optimiste protège la version.
          try { RD.appliquerRebasage(v, req.base_version, req.token, req.confirm, {}); obtenu = "accepté"; } catch (er) { refuse = true; obtenu = erreurApi(SVC.erreurDe(er)); }
          break;
        }
        const r = viaWorker("rebaser", { ...argsRebasage(), token: req.token, confirm: req.confirm, baseVersion: req.base_version });
        obtenu = r.ok ? await nouvelle(r.variante) : (refuse = true, erreurApi(r.erreur));
        break;
      }
      default: throw new Error(`action inconnue ${e.action}`);
    }
    const att = e.statut_http >= 300 ? { code: e.attendu.code, message: e.attendu.message, geometry_refs: e.attendu.geometry_refs ?? null } : e.attendu;
    out.push(...ecarts(jsonPur(obtenu), att, lib));
    if (refuse !== (e.statut_http >= 300)) out.push(`${lib} : ${refuse ? "refusée" : "acceptée"} au lieu de ${e.statut_http}`);
    if (refuse || ["lire", "apercu", "apercu_rebasage"].includes(e.action)) {
      if (JSON.stringify(cli.tables) !== avant) out.push(`${lib} : la base a changé`);
      if (refuse) refusVerifies += 1;
    }
    for (const [vid, snap] of Object.entries(e.apres ?? {})) out.push(...ecarts(jsonPur(enBase(cli, vid)), jsonPur(varianteDe(snap)), `${lib} variante ${vid} en base`));
    etapesRejouees += 1;
  }
  ok(out.length === 0, `parcours « ${sc.nom} » : ${sc.etapes.filter((x) => x.action !== "contexte").length} étapes rejouées par l'écran = vrai Profero Plan${out.length ? ` — ${out.slice(0, 6).join(" | ")}` : ""}`);
}
ok(etapesRejouees >= 60 && refusVerifies >= 10, `${etapesRejouees} étapes rejouées (dont ${refusVerifies} refus : code et message d'origine, rien d'écrit)`);

// Actualisation : textes de la comparaison (impacts, conflits, résolutions).
ok(Object.keys(M.IMPACTS).join() === "GEOMETRY,VALIDITY,INFO" && Object.keys(M.RESOLUTIONS).join() === "ADD_AS_UNASSIGNED,ACCEPT",
  "actualisation : changements classés par impact, résolutions des conflits proposées comme l'original");

// ── 5. Relevé iMapper réel ───────────────────────────────────────────────────
{
  const IP = await charger("src/Division/ecrans/plan/importPlan.mjs");
  const t0 = Date.now();
  const imp = IP.executerImport(new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"))), { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } });
  ok(imp.ok, `relevé réel : import G2 avec A-AREA = pièce (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const niveau = { id: "niveau-reel", libelle: "Relevé", altitude_m: null, hsp_m: null };
  const version = { version: 1, version_etat: 1 };
  const ctx = { plan: imp.etat, level: M.niveauPourVersion(niveau, version), statut: D.statutNiveauGenerateur(version, []), configGammes: null, survey: {} };
  const cli = clientFictif();
  const r = viaWorker("generer", { ctx, scenario: null, params: M.parametresBDepuisSaisie(D.parametresDepuisSaisie(D.SAISIE_PAR_DEFAUT), M.SAISIE_B_PAR_DEFAUT), base: { plan_version: 1 }, lotId: "l" });
  ok(!r.ok && r.erreur.code === "GENERATION_REFUSED" && r.erreur.message === SVC.MSG_GEOMETRIE_NON_VALIDEE && cli.tables.division_variantes.length === 0,
    `relevé réel (géométrie non validée) : redécoupage refusé — « ${r.erreur.message} » [${r.erreur.code}], rien n'est enregistré`);
  const UM2 = lire(`${DOSSIER}/useModeB.js`);
  ok(/setMessage\(\{ genre: "bloquant", texte: `\$\{r\.resultat\.erreur\.message\} \[\$\{r\.resultat\.erreur\.code\}\]` \}\)/.test(UM2), "refus affiché à l'écran avec sa raison et son code");
  const UC = lire(`${DOSSIER}/useContexteModeB.js`);
  ok(/statutNiveauGenerateur\(version, d\.validations\)/.test(UC), "statut du niveau : même service que le mode A (validation de la géométrie, tâche 7)");
}

// ── 6. Tailles, branchement, étapes, journal ─────────────────────────────────
for (const f of [...fichiers, "src/Division/ecrans/decoupes/PanneauDecoupes.jsx", "src/Division/ecrans/decoupes/ParametresGeneration.jsx", "src/Division/donnees/variantesDonnees.js"]) {
  const n = lire(f).split("\n").length;
  ok(n < 600, `${f} : ${n} lignes (< 600)`);
}
const PD = lire("src/Division/ecrans/decoupes/PanneauDecoupes.jsx");
ok(/import EditeurVariante from "\.\.\/modeB\/EditeurVariante\.jsx"/.test(PD) && /b\.creerDepuis\(sc, run\)/.test(PD) && /onModifier=/.test(PD) && /genMode=\{genMode\}/.test(PD),
  "écran Découpes : « Modifier la distribution » et mode B actifs, variante ouverte dans l'éditeur");
const PG = lire("src/Division/ecrans/decoupes/ParametresGeneration.jsx");
ok(!/Redécoupage \(à venir\)/.test(PG) && /Lancer le redécoupage/.test(PG), "paramètres : « B — Redécoupage » actif, bouton « Lancer le redécoupage »");
const ED = lire(`${DOSSIER}/EditeurVariante.jsx`);
ok(/Parcours guidé/.test(ED) && /Tous les outils/.test(ED) && /ReglesPro/.test(ED) && /AvisReleveModifie/.test(ED), "éditeur : parcours guidé, tous les outils, règles PRO, relevé modifié");
ok(Object.keys(M.OUTILS).filter((o) => o.startsWith("rd_")).length === 9 && M.outilsDuMode("expert").length > M.outilsDuMode("etude").length,
  `outils du plan : ${Object.keys(M.OUTILS).filter((o) => o.startsWith("rd_")).join(", ")}`);
const S = await charger("src/Division/ecrans/saisieNiveau.mjs");
ok(!S.ETAPES_A_VENIR.some((e) => e.cle === "decoupes"), "étape « Découpes » plus affichée « à venir »");
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
// Parmi les entrées du jour en tête du journal (d'autres tâches livrées le même jour peuvent la précéder).
const entree = JOURNAL_MAJ.find((e) => /mode B/.test(e.titre) && /découpe/i.test(e.titre) && e.pages?.some((x) => x.id === "plan_v2"));
const rangB = JOURNAL_MAJ.indexOf(entree);
// Avant elle, uniquement des entrées du même jour ou plus récentes (Profero Plan devenu un espace, 10/12/2026).
ok(entree && entree.date === "2026-12-09" && JOURNAL_MAJ.slice(0, rangB).every((e) => e.date >= entree.date) && entree.quoi && entree.comment,
  `journalMaj.js : « ${entree?.titre} » parmi les entrées du jour`);

console.log(`\n${nb} contrôles réussis — écran Découpes mode B.`);
