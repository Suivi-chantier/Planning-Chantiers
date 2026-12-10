#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Contrôle — Division de bâtiments, tâche 10 : écran Contraintes de la page Plan v2.
//
// Attendus : tests/division/contraintes/cas-contraintes.json, produit par le VRAI Profero Plan
// (generer_cas_contraintes.py : persistence.editing, persistence.validation, generator.preparation,
// constraints.rules, redistribution.context, sur une base SQLite temporaire migrée).
//   - scénario « releve-reel-g2 » : relevé iMapper RÉEL du dépôt (plan G2, A-AREA = pièce) ; les
//     contraintes posées sont un exemple (exemple issu des tests, données fictives) ;
//   - scénario « appartement-validations » : plan de test synthétique (exemple issu des tests,
//     données fictives) dont la géométrie est validable, pour le parcours complet des validations.
//
// Familles :
//   1. Outils → opérations : chaque outil de l'écran (Point, Ligne, Zone, nature des murs, cloison
//      modifiable, contrainte rattachée / hauteur, valeurs, existence, confirmation, verrou,
//      commentaire, déplacement, suppression, « Confirmer les N éléments proposés ») produit
//      exactement l'opération de l'interface de Profero Plan.
//   2. Écritures : chaque opération passe par executerActionPlan (client Supabase en mémoire) :
//      nouvelle version, contraintes créées, état, annuler / rétablir / jalon identiques ; refus
//      (verrou, doublon, mauvaise cible, mauvaise géométrie, valeur hors bornes) : même code, même
//      message, rien d'écrit.
//   3. Recalcul après chaque modification : revue, statut du niveau, rapport de préparation 3A,
//      revue guidée, contexte des règles PRO et verdicts du moteur de règles identiques.
//   4. Validation technique (validerTechniqueNiveau) : statut, bloquants, réserves identiques ;
//      ligne ajoutée dans division_validations_niveau, même refusée.
//   5. Écran : composants, écritures seulement par executerActionPlan / validerTechniqueNiveau,
//      refus affichés, inconnu jamais 0, journal des mises à jour, workflow.
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (p) => readFileSync(join(racine, p), "utf8");
const charger = (p) => import(pathToFileURL(join(racine, p)).href);

const REF = JSON.parse(lire("tests/division/contraintes/cas-contraintes.json"));
const IP = await charger("src/Division/ecrans/plan/importPlan.mjs");
const OS = await charger("src/Division/contraintes/outilsSaisie.mjs");
const RG = await charger("src/Division/contraintes/revueGuidee.mjs");
const VN = await charger("src/Division/contraintes/validationNiveau.mjs");
const AC = await charger("src/Division/contraintes/analyseContraintes.mjs");
const ED = await charger("src/Division/donnees/editionPlanDonnees.js");
const CD = await charger("src/Division/donnees/contraintesDonnees.js");
const ND = await charger("src/Division/donnees/niveauxDonnees.js");

// ── Comparaison (nombres : écart ≤ 1e-6, références arrondies à 9 décimales) ──
const TOL = 1e-6;
const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
function ecarts(obtenu, attendu, chemin = "", out = [], max = 6) {
  if (out.length >= max) return out;
  if (typeof attendu === "number" && typeof obtenu === "number") {
    if (!(Math.abs(obtenu - attendu) <= TOL)) out.push(`${chemin} : ${obtenu} au lieu de ${attendu}`);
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
      for (const k of Object.keys(obtenu)) if (!(k in attendu) && obtenu[k] !== undefined) out.push(`${chemin}.${k} : en trop`);
    }
  } else if (obtenu !== attendu) {
    out.push(`${chemin} : ${JSON.stringify(obtenu)?.slice(0, 160)} au lieu de ${JSON.stringify(attendu)?.slice(0, 160)}`);
  }
  return out;
}
const pur = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : v)));

const familles = new Map();
const echecs = [];
function compter(famille, ok, nom, details = []) {
  const f = familles.get(famille) || { ok: 0, total: 0 };
  familles.set(famille, f);
  f.total += 1;
  if (ok) f.ok += 1;
  else echecs.push(`[${famille}] ${nom}${details.length ? `\n      ${details.filter(Boolean).join("\n      ")}` : ""}`);
}
const comparer = (famille, nom, obtenu, attendu) => {
  const d = ecarts(pur(obtenu), attendu);
  compter(famille, d.length === 0, nom, d);
  return d.length === 0;
};

// ── Client Supabase en mémoire (select / eq / order / limit / maybeSingle / single / insert) ──
// Les colonnes sont rangées comme Postgres jsonb (clés par longueur puis par octets : l'ordre
// d'écriture est perdu) ; planDonnees.js rétablit l'ordre des contraintes (_ordre_cles).
const jsonb = (x) => {
  const r = (v) => (Array.isArray(v) ? v.map(r) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort((a, b) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b))).map((k) => [k, r(v[k])]))
    : v);
  return x === undefined ? null : r(JSON.parse(JSON.stringify(x)));
};
const colonnesJsonb = (l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, jsonb(v)]));
function clientFictif() {
  const tables = {};
  let n = 0;
  return {
    tables,
    from(table) {
      const q = { filtres: [], insertion: null, unique: false, tri: null, limite: null, cols: "" };
      const executer = () => {
        const t = (tables[table] = tables[table] || []);
        if (!table.startsWith("division_")) return { data: null, error: { message: `table hors division_* : ${table}` } };
        if (q.insertion) {
          n += 1;
          const l = Object.freeze(JSON.parse(JSON.stringify({ id: `id-${n}`, created_at: `2026-12-09T10:${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}Z`, ...colonnesJsonb(q.insertion) })));
          if (table === "division_versions_plan" && t.some((x) => x.niveau_id === l.niveau_id && x.version === l.version)) {
            return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
          }
          t.push(l);
          return { data: JSON.parse(JSON.stringify(l)), error: null };
        }
        let r = t.filter((l) => q.filtres.every(([c, v]) => l[c] === v));
        if (q.tri) r = [...r].sort((a, b) => (a[q.tri[0]] > b[q.tri[0]] ? 1 : a[q.tri[0]] < b[q.tri[0]] ? -1 : 0) * (q.tri[1] ? 1 : -1));
        if (q.limite !== null) r = r.slice(0, q.limite);
        r = r.map((l) => JSON.parse(JSON.stringify(l)));
        return { data: q.unique ? r[0] ?? null : r, error: null };
      };
      Object.assign(q, {
        select(c) { if (!q.insertion) q.cols = c; return q; },
        eq(c, v) { q.filtres.push([c, v]); return q; },
        order(c, o) { q.tri = q.tri || [c, o?.ascending !== false]; return q; },
        limit(k) { q.limite = k; return q; },
        insert(l) { q.insertion = l; return q; },
        maybeSingle() { q.unique = true; return Promise.resolve(executer()); },
        single() { q.unique = true; return Promise.resolve(executer()); },
        then(ok, ko) { return Promise.resolve(executer()).then(ok, ko); },
      });
      return q;
    },
  };
}

// État attendu = état de départ + objets modifiés ; contraintes complètes.
function etatAttendu(etat0, delta) {
  return { objects: { ...etat0.objects, ...delta.objets_modifies }, constraints: delta.contraintes };
}
function compteurCtr() {
  let n = 0;
  return () => `ctr-${String(++n).padStart(4, "0")}`;
}

// ── Scénarios ────────────────────────────────────────────────────────────────
const NIVEAU = { id: REF.niveau_id, libelle: "RDC", altitude_m: null, hsp_m: null };
const etude = "etude-1";
let capture = null;

for (const sc of REF.scenarios) {
  const F1 = "Outils → opérations", F2 = "Écritures versionnées", F3 = "Recalcul après modification", F4 = "Validation technique";
  const octets = new Uint8Array(readFileSync(join(racine, sc.source.fichier)));
  const t0 = Date.now();
  const imp = IP.executerImport(octets, { groupePlan: sc.source.groupe_plan, correspondance: sc.source.correspondance });
  console.log(`  ${sc.nom} : import ${((Date.now() - t0) / 1000).toFixed(1)} s (${sc.nature})`);
  compter(F2, imp.ok, `${sc.nom} : import du plan`, [imp.erreur?.message]);
  if (!imp.ok) continue;
  const etat0 = imp.etat;
  const client = clientFictif();
  const ids = compteurCtr();
  const base = { etudeId: etude, niveauId: NIVEAU.id };
  const v1 = await ED.enregistrerVersionImport(client, { ...base, etat: etat0 });
  compter(F2, !v1.erreur && v1.version.version === 1, `${sc.nom} : version 1 (import)`, [v1.erreur]);
  let courante = { ...v1.version, etat: etat0 };

  const analyser = async (version) => {
    const vals = await CD.lireValidationsNiveau(client, NIVEAU.id);
    return AC.analyserContraintes({ etat: version.etat, niveau: NIVEAU, version, validations: vals.validations });
  };
  const verifierLecture = async (nom, attendu, version) => {
    const a = await analyser(version);
    compter(F3, !a.erreur, `${nom} : analyse calculée`, [a.erreur]);
    comparer(F3, `${nom} : revue (review + geometry_blockers)`, a.revue, attendu.revue);
    comparer(F3, `${nom} : statut du niveau`, a.statut, attendu.statut);
    comparer(F3, `${nom} : rapport de préparation 3A`, a.preparation, attendu.preparation);
    comparer(F3, `${nom} : données lues par les règles PRO`, a.contexte, {
      liaisons: attendu.contexte_pro.links.map((l) => ({ id: l.id, kind: l.kind, verdict: l.verdict, mur: l.wall })),
      entrees: attendu.contexte_pro.entrances, fenetres: attendu.contexte_pro.windows, chutes: attendu.contexte_pro.stacks,
      statutsPieces: attendu.contexte_pro.room_status, piecesVerrouillees: attendu.contexte_pro.locked_sources,
    });
    const verdicts = {};
    for (const id of [...REF.murs, REF.piece]) {
      for (const v of AC.verdictsElement(version.etat, id)) verdicts[`${id}:${v.action}`] = v.resultat;
    }
    comparer(F3, `${nom} : verdicts du moteur de règles (murs ${REF.murs.join(", ")}, pièce ${REF.piece})`, verdicts, attendu.regles);
    // revue guidée : recalculée sur la revue et le rapport ATTENDUS (même entrée → même sortie)
    const g1 = RG.construireRevue(a.revue, a.preparation), g2 = RG.construireRevue(attendu.revue, attendu.preparation);
    comparer(F3, `${nom} : revue guidée (4 niveaux) et thèmes`, { g: g1, t: RG.themesRevue(a.revue, a.preparation) },
      pur({ g: g2, t: RG.themesRevue(attendu.revue, attendu.preparation) }));
    return a;
  };
  await verifierLecture(`${sc.nom} / départ`, sc.depart, courante);

  for (const e of sc.etapes) {
    const nom = `${sc.nom} / ${e.nom}`;
    if (e.action === "operations") {
      const revueAvant = VN.revueNiveau(courante.etat);
      const op = OS.operationOutil(e.outil, revueAvant);
      compter(F1, ecarts(pur([op]), e.operations).length === 0, `${nom} : outil « ${e.outil.outil} » → ${e.operations.map((o) => o.op).join(", ")}`,
        ecarts(pur([op]), e.operations));
      const r = await ED.executerActionPlan(client, { ...base, versionBase: courante.version, action: "edition", operations: [op], nouvelId: ids });
      if (e.erreur) {
        compter(F2, r.version === null && r.code === e.erreur.code && r.erreur === e.erreur.message && ecarts(r.details, e.erreur).length === 0,
          `${nom} : refusé (${e.erreur.code}) avec le message de Profero Plan, rien d'écrit`, [JSON.stringify({ code: r.code, erreur: r.erreur })]);
        continue;
      }
      compter(F2, !r.erreur, `${nom} : version ${e.version.version} enregistrée`, [r.erreur]);
      if (r.erreur) break;
      comparer(F2, `${nom} : contraintes créées`, r.creees, e.creees);
      courante = { ...r.version, etat: r.etat };
    } else if (["undo", "redo", "checkpoint"].includes(e.action)) {
      const action = { undo: "annuler", redo: "retablir", checkpoint: "jalon" }[e.action];
      const r = await ED.executerActionPlan(client, { ...base, versionBase: courante.version, action, libelle: e.label ?? null });
      compter(F2, !r.erreur, `${nom} : ${action}`, [r.erreur]);
      if (r.erreur) break;
      courante = { ...r.version, etat: r.etat };
    } else if (e.action === "validate_geometry") {
      // Validation de la géométrie : service de la tâche 7 (validerGeometrieNiveau), comparé à Profero Plan.
      const r = await ND.validerGeometrieNiveau(client, { ...base, versionBase: courante.version, echelleConfirmee: !!e.scale_confirmed, note: e.validation.note });
      const v = r.validation;
      compter(F4, !r.erreur && !!v, `${nom} : géométrie (tâche 7) enregistrée`, [r.erreur]);
      if (v) {
        comparer(F4, `${nom} : géométrie ${e.validation.status} (service de la tâche 7)`, {
          type: v.type, statut: v.statut, version_plan: v.version_plan, version_etat: v.version_etat, bloquants: v.bloquants, reserves: v.reserves, details: v.details,
        }, { type: e.validation.kind, statut: e.validation.status, version_plan: e.validation.plan_version, version_etat: e.validation.state_version,
          bloquants: e.validation.blockers, reserves: e.validation.reserves, details: e.validation.details });
      }
      await verifierLecture(nom, e, courante);
      continue;
    } else if (e.action === "validate_technical") {
      const avant = (client.tables.division_validations_niveau || []).length;
      const r = await CD.validerTechniqueNiveau(client, { ...base, versionBase: courante.version, note: e.note });
      const v = r.validation;
      compter(F4, !r.erreur && v && (client.tables.division_validations_niveau || []).length === avant + 1,
        `${nom} : ligne ajoutée dans division_validations_niveau`, [r.erreur]);
      if (v) {
        comparer(F4, `${nom} : ${e.validation.status} — bloquants, réserves, revue`, {
          type: v.type, statut: v.statut, version_plan: v.version_plan, version_etat: v.version_etat, bloquants: v.bloquants,
          reserves: v.reserves, revue: v.details.review, note: v.note,
        }, { type: e.validation.kind, statut: e.validation.status, version_plan: e.validation.plan_version, version_etat: e.validation.state_version,
          bloquants: e.validation.blockers, reserves: e.validation.reserves, revue: e.validation.details.review, note: e.validation.note });
      }
      await verifierLecture(nom, e, courante);
      continue;
    }
    // Après une écriture : version, état et lectures identiques
    comparer(F2, `${nom} : version (numéro, origine, état, pile rétablir, libellé)`, {
      version: courante.version, origine: courante.origine, version_etat: courante.version_etat, etat_parent: courante.etat_parent,
      pile_retablir: courante.pile_retablir, libelle: courante.libelle,
    }, { version: e.version.version, origine: e.version.origine, version_etat: e.version.version_etat, etat_parent: e.version.etat_parent,
      pile_retablir: e.version.pile_retablir, libelle: e.version.libelle });
    comparer(F2, `${nom} : état du plan`, courante.etat, etatAttendu(etat0, e.etat));
    const h = await ED.lireHistoriquePlan(client, NIVEAU.id);
    compter(F2, h.historique[0]?.peut_annuler === e.peut_annuler && h.historique[0]?.peut_retablir === e.peut_retablir,
      `${nom} : annuler ${e.peut_annuler ? "possible" : "impossible"}, rétablir ${e.peut_retablir ? "possible" : "impossible"}`, [JSON.stringify(h.historique[0])]);
    await verifierLecture(nom, e, courante);
  }
  // Conflit : action sur une version périmée → rien d'écrit ; validation technique sur version périmée → conflit
  const nb = client.tables.division_versions_plan.length;
  const perime = await ED.executerActionPlan(client, { ...base, versionBase: courante.version - 1, action: "edition",
    operations: [OS.opCommentaire(REF.murs[0], "x")], nouvelId: ids });
  compter(F2, perime.conflit && client.tables.division_versions_plan.length === nb, `${sc.nom} : édition sur une version périmée → conflit, rien d'écrit`, [perime.erreur]);
  const nv = (client.tables.division_validations_niveau || []).length;
  const vp = await CD.validerTechniqueNiveau(client, { ...base, versionBase: courante.version - 1 });
  compter(F4, vp.conflit && !vp.validation && (client.tables.division_validations_niveau || []).length === nv,
    `${sc.nom} : validation technique sur une version périmée → conflit, rien d'écrit`, [vp.erreur]);
  if (sc.nom === "releve-reel-g2") capture = { etat0, courante };
}

// ── 2 (suite). Ordre des contraintes malgré jsonb (identifiants UUID créés à l'écran) ──────────
// jsonb range les clés par longueur puis par octets ; Profero Plan garde l'ordre de création, dont
// dépendent l'ordre des listes (revue, moteur de règles) et la chute « la plus proche » à égalité.
// planDonnees.js enregistre l'ordre sous `_ordre_cles` et le rétablit à chaque lecture.
{
  const F = "Ordre des contraintes relu en base";
  const PD = await charger("src/Division/donnees/planDonnees.js");
  const { evaluate } = await charger("src/Division/regles/moteurRegles.mjs");
  // UUID décroissants : chaque nouvelle contrainte se range AVANT les précédentes dans jsonb.
  const uuidDecroissant = () => { let n = 0; return () => `${(0xfffffff0 - ++n).toString(16)}-0000-4000-8000-${String(n).padStart(12, "0")}`; };
  const renommer = (etat, ids) => {
    let t = JSON.stringify(etat);
    for (const [a, b] of ids) t = t.split(JSON.stringify(a)).join(JSON.stringify(b));
    return JSON.parse(t);
  };
  const relire = async (etat, naif = false) => {
    const cli = clientFictif();
    const w = await ED.enregistrerVersionImport(cli, { etudeId: etude, niveauId: "n-ordre", etat });
    if (naif) for (const l of cli.tables.division_versions_plan) delete l.etat._ordre_cles;
    const r = await PD.lireVersionCourante(cli, "n-ordre");
    return { etat: r.version?.etat, erreur: w.erreur || r.erreur, stocke: cli.tables.division_versions_plan[0]?.etat };
  };
  const sortiesRevue = (etat) => ({ revue: VN.revueNiveau(etat), guidee: RG.construireRevue(VN.revueNiveau(etat), null) });

  // a) Relevé G2 à la dernière version : contraintes renommées en UUID décroissants (ordre jsonb ≠ ordre de création).
  if (capture) {
    const gen = uuidDecroissant();
    const etatU = renommer(capture.courante.etat, Object.keys(capture.courante.etat.constraints).map((k) => [k, gen()]));
    const lu = await relire(etatU);
    const ordreStocke = Object.keys(lu.stocke?.constraints || {});
    compter(F, !lu.erreur && JSON.stringify(ordreStocke) !== JSON.stringify(Object.keys(etatU.constraints)),
      "G2 : en base (jsonb), les contraintes sont bien rangées autrement que dans l'ordre de création", [lu.erreur]);
    compter(F, JSON.stringify(Object.keys(lu.etat?.constraints || {})) === JSON.stringify(Object.keys(etatU.constraints)) && !("_ordre_cles" in (lu.etat || {})),
      "G2 : relu par lireVersionCourante, ordre de création rétabli et `_ordre_cles` retiré");
    const d = ecarts(pur(sortiesRevue(lu.etat)), pur(sortiesRevue(etatU)));
    compter(F, d.length === 0, "G2 : revue et revue guidée identiques à l'état en mémoire", d);
    const naif = await relire(etatU, true);
    compter(F, ecarts(pur(sortiesRevue(naif.etat)), pur(sortiesRevue(etatU))).length > 0,
      "G2 (diagnostic) : sans l'ordre enregistré, la revue relue serait différente (le contrôle a des dents)");
  }

  // b) Deux chutes à égale distance (cas-formes-libres, entrée ee30eaaf1f07) : la première créée l'emporte.
  {
    const cas = JSON.parse(lire("tests/division/regles/cas-formes-libres.json")).entrees_partagees.ee30eaaf1f07;
    // eu créée avant eu2, mais l'UUID de eu2 se range avant celui de eu dans jsonb.
    const etatU = renommer(cas, [["eu", "f3a1c2d4-0000-4000-8000-000000000001"], ["eu2", "1b7e9a00-0000-4000-8000-000000000002"]]);
    const action = { action: "RELOCATE_WET_ROOM", geometry: cas.objects.ENV.geometry };
    const resume = (r) => pur({ verdict: r.verdict, evaluations: r.evaluations, unknowns: r.unknowns, blocking: r.blocking, conditions: r.conditions, penalty: r.penalty });
    const attendu = resume(evaluate(etatU, action, null));
    const lu = await relire(etatU);
    const d = ecarts(resume(evaluate(lu.etat, action, null)), attendu);
    compter(F, !lu.erreur && d.length === 0 && attendu.evaluations.find((e) => e.rule_id === "R07_WET_ROOM")?.evidence?.stack === "f3a1c2d4-0000-4000-8000-000000000001",
      "deux chutes à égale distance, écrites puis relues : même résultat que dans l'ordre de création (chute créée la première, R07_SLOPE évaluée)", [lu.erreur, ...d]);
    const naif = await relire(etatU, true);
    compter(F, ecarts(resume(evaluate(naif.etat, action, null)), attendu).length > 0,
      "deux chutes à égale distance (diagnostic) : sans l'ordre enregistré, une autre chute serait retenue");
  }

  // c) Chemin d'édition : contraintes posées à l'écran (executerActionPlan, UUID) puis relues.
  if (capture) {
    const cli = clientFictif();
    const base = { etudeId: etude, niveauId: "n-edit" };
    let v = (await ED.enregistrerVersionImport(cli, { ...base, etat: capture.etat0 })).version;
    const creees = [];
    const gen = uuidDecroissant();
    for (const e of REF.scenarios[0].etapes.filter((x) => x.action === "operations" && !x.erreur && x.operations[0].op === "add_constraint").slice(0, 5)) {
      const r = await ED.executerActionPlan(cli, { ...base, versionBase: v.version, action: "edition", operations: e.operations, nouvelId: gen });
      if (r.erreur) { compter(F, false, `édition ${e.nom}`, [r.erreur]); break; }
      v = r.version; creees.push(...r.creees);
    }
    const lu = await PD.lireVersionCourante(cli, "n-edit");
    const ordre = Object.keys(lu.version?.etat?.constraints || {});
    compter(F, creees.length === 5 && JSON.stringify(ordre.slice(-creees.length)) === JSON.stringify(creees),
      `contraintes posées à l'écran (${creees.length}, UUID) : relues dans l'ordre de création`, [ordre.join(", ")]);
    const ann = await ED.executerActionPlan(cli, { ...base, versionBase: v.version, action: "annuler" });
    const lu2 = await PD.lireVersionCourante(cli, "n-edit");
    compter(F, !ann.erreur && JSON.stringify(Object.keys(lu2.version?.etat?.constraints || {}).slice(-4)) === JSON.stringify(creees.slice(0, 4)),
      "annuler (état parent relu en base) : ordre de création conservé", [ann.erreur]);
  }

  // d) Version ancienne sans `_ordre_cles` : repli sur l'ordre lu, sans erreur.
  {
    const cli = clientFictif();
    cli.tables.division_versions_plan = [{ id: "ancienne", niveau_id: "n-ancien", version: 1, etat: jsonb({ objects: {}, constraints: { zz: { type: "COLUMN" }, a: { type: "COLUMN" } } }) }];
    const r = await PD.lireVersionCourante(cli, "n-ancien");
    compter(F, !r.erreur && JSON.stringify(Object.keys(r.version?.etat?.constraints || {})) === JSON.stringify(["a", "zz"]),
      "version ancienne sans ordre enregistré : lue telle quelle (ordre de la base)");
  }
}

// ── 1 (suite). Outils : saisies insuffisantes, accrochage, désignation ──────
{
  const F = "Outils → opérations";
  compter(F, OS.geometrieSaisie("polygon", [[0, 0], [1, 0]]) === null && OS.geometrieSaisie("line", [[0, 0], [0, 0]]) === null
    && OS.geometrieSaisie("point", []) === null && OS.operationOutil({ outil: "polygon", type: "FORBIDDEN_ZONE", clics: [[0, 0], [1, 1]] }) === null,
  "saisie insuffisante (zone à 2 points, ligne à 1 point) : aucune opération, rien n'est deviné");
  const zone = OS.geometrieSaisie("polygon", [[0, 0], [2, 0], [2, 1], [0, 0]]);
  compter(F, JSON.stringify(zone.coordinates[0]) === "[[0,0],[2,0],[2,1],[0,0]]", "zone déjà fermée : pas de sommet ajouté");
  compter(F, OS.typeActif("point", "INTERIOR_DOOR") === "SOIL_STACK" && OS.typeActif("line", "WINDOW") === "WINDOW"
    && OS.typeActif("polygon", "SOIL_STACK") === "MANDATORY_CIRCULATION_ZONE" && OS.typeActif("select", "X") === "X",
  "type proposé par outil : EU (point), type conservé s'il convient, CIRC (zone)");
  const nPoint = OS.typesPourOutil("point").length, nLigne = OS.typesPourOutil("line").length, nZone = OS.typesPourOutil("polygon").length;
  compter(F, nPoint > 10 && nLigne > 8 && nZone > 10 && OS.typesPourOutil("point").every((t) => t.geometries.includes("Point")),
    `référentiel des 38 types par outil : ${nPoint} en point, ${nLigne} en ligne, ${nZone} en zone`);
  const a = OS.accrocher([1.04, 2.02], [[1, 2], [5, 5]], 0.1);
  const b = OS.accrocher([1.3, 2.3], [[1, 2]], 0.1, 0.25);
  compter(F, a.accroche === "vertex" && a.point[0] === 1 && b.accroche === "grid" && b.point[0] === 1.25, "accrochage : sommet à moins de 10 px, sinon grille");
  compter(F, OS.saisieInvalide("CEILING_HEIGHT", { height_m: "2,x" }) && !OS.saisieInvalide("CEILING_HEIGHT", { height_m: "" })
    && OS.valeurSaisie({ kind: "number" }, "") === null && OS.valeurSaisie({ kind: "bool" }, "false") === false,
  "valeur illisible : enregistrement bloqué ; champ vide = inconnu (null), jamais 0");
  const el = [{ id: "piece", geometry: { type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]] }, area_m2: 16 },
    { id: "petite", geometry: { type: "Polygon", coordinates: [[[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]] }, area_m2: 1 },
    { id: "chute", geometry: { type: "Point", coordinates: [3, 3] }, area_m2: 0 }];
  compter(F, OS.elementSous(el, [3.05, 3.0], 6, 40) === "chute" && OS.elementSous(el, [1.5, 1.5], 6, 40) === "petite"
    && OS.elementSous(el, [3, 1.5], 6, 40) === "piece" && OS.elementSous(el, [9, 9], 6, 40) === null,
  "désignation : élément ponctuel proche d'abord, sinon le plus petit contour");
  compter(F, OS.etiquetteContrainte({ type: "SOIL_STACK", confirmation: "OBSERVED", locked: true }) === "EU? 🔒", "étiquette sur le plan : symbole, « ? » si non confirmée, cadenas si verrouillée");
}

// ── 3 (suite). Revue guidée et statut sur cas limites ────────────────────────
{
  const F = "Recalcul après modification";
  const vide = { unconfirmed_elements: {}, unconfirmed_count: 0, walls_total: 0, walls_structure_unknown: [], unconfirmed_constraints: [],
    constraints_with_unknown_values: [], rooms_without_ceiling_height: [], openings_type_unknown: [], locked: [], geometry_blockers: [] };
  const t = RG.themesRevue(vide, null);
  compter(F, t[0].genre === "unknown" && t[0].texte === "aucun mur identifié sur ce plan" && t[1].genre === "blocking" && t[1].texte === "…",
    "sans mur ni rapport de préparation : structure « inconnue », accès « … » (jamais présentés comme validés)");
  const s = VN.statutNiveau({ version: 3, version_etat: 2 }, []);
  compter(F, s.geometry.status === "NONE" && s.technical.status === "NONE" && !s.available_for_generator && s.state_version === 2, "aucune validation : statut « non validée »");
  const val = [{ type: "TECHNICAL", statut: "VALIDATED", version_plan: 2, version_etat: 2, created_at: "2" }, { type: "GEOMETRY", statut: "VALIDATED", version_plan: 2, version_etat: 2, created_at: "1" }];
  const s2 = VN.statutNiveau({ version: 3, version_etat: 3 }, val);
  compter(F, s2.geometry.status === "STALE" && s2.technical.status === "STALE" && !s2.technically_validated, "plan modifié après validation : « à revalider »");
  const pro = AC.reglesProSurPlan();
  compter(F, pro.length === 10 && pro.every((r) => r.statut === "NOT_EVALUABLE") && !pro.some((r) => r.statut === "PASS"),
    "règles PRO-001 à 010 sur le plan seul : « non évaluées » (elles jugent un découpage), jamais « satisfaites »");
  const off = AC.reglesProSurPlan({ "PRO-003": { enabled: false } });
  compter(F, off.find((r) => r.id === "PRO-003").statut === "DISABLED", "règle désactivée dans les réglages de l'étude : « désactivée »");
}

// ── 5. Écran ─────────────────────────────────────────────────────────────────
{
  const F = "Écran";
  const DOS = "src/Division/ecrans/contraintes";
  const fichiers = existsSync(join(racine, DOS)) ? readdirSync(join(racine, DOS)).filter((f) => f.endsWith(".jsx")) : [];
  compter(F, ["EcranContraintes.jsx", "PlanSaisie.jsx", "InspecteurElement.jsx", "RevueGuidee.jsx", "BarreVersions.jsx"].every((f) => fichiers.includes(f)),
    `composants de l'écran : ${fichiers.join(", ")}`);
  const src = Object.fromEntries(fichiers.map((f) => [f, lire(`${DOS}/${f}`)]));
  for (const [f, s] of Object.entries(src)) {
    compter(F, s.split("\n").length <= 300, `${f} : composant court (${s.split("\n").length} lignes)`);
    compter(F, !/supabase\.from\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(s), `${f} : aucune écriture directe en base`);
  }
  const ecran = src["EcranContraintes.jsx"] || "";
  compter(F, /executerActionPlan\(/.test(ecran) && /validerTechniqueNiveau\(/.test(ecran),
    "EcranContraintes : modifications par executerActionPlan, validation par validerTechniqueNiveau");
  compter(F, /"annuler"/.test(ecran) && /"retablir"/.test(ecran) && /"jalon"/.test(ecran) && /lireHistoriquePlan\(/.test(ecran),
    "annuler, rétablir, jalon, historique branchés");
  compter(F, /conflit/.test(ecran) && /details|erreur/.test(ecran), "refus et conflits affichés (message de Profero Plan)");
  compter(F, /analyserContraintes\(/.test(ecran), "analyse recalculée sur l'état courant (analyserContraintes)");
  const insp = ["InspecteurElement.jsx", "FicheObjet.jsx", "FicheContrainte.jsx"].map((f) => src[f] || "").join("\n");
  compter(F, ["opNatureMur", "opCloisonModifiable", "opRattacher", "opValeurs", "opConfirmation", "opExistence", "opVerrou", "opCommentaire", "opDeplacer", "opSupprimer"]
    .every((f) => insp.includes(f)), "fiche d'un élément : nature des murs, contraintes rattachées (hauteurs), valeurs, confirmation, existence, verrou, commentaire, position, suppression");
  compter(F, /inconnu/.test(insp) && /verdictsElement\(/.test(insp), "fiche : champ vide « inconnu », verdicts du moteur de règles");
  const plan = src["PlanSaisie.jsx"] || "";
  compter(F, /geometrieSaisie\(/.test(plan) && /accrocher\(/.test(plan) && /elementSous\(/.test(plan) && /opDeplacer|onDeplacer/.test(plan),
    "plan : outils Point / Ligne / Zone (accrochage, désignation, déplacement d'un point)");
  // Contours invalides de G2 : identifiant, calque, type, « Localiser », consigne (décision du 09/12/2026 : comme l'original).
  const NV = await charger("src/Division/niveaux/niveaux.mjs");
  const g2 = REF.scenarios.find((x) => x.nom === "releve-reel-g2");
  const octetsG2 = readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"));
  const etatG2 = IP.executerImport(octetsG2, { groupePlan: g2.source.groupe_plan, correspondance: g2.source.correspondance }).etat;
  const ci = NV.contoursInvalides(etatG2);
  const attenduCi = REF.scenarios[0].etapes.find((e) => e.action === "validate_geometry").validation.blockers.find((b) => b.code === "GEOMETRY_INVALID").refs;
  compter(F, JSON.stringify(ci.map((c) => [c.id, c.calque, c.type])) === JSON.stringify([["obj-0028", "A-WALL", "WALL"], ["obj-0040", "A-WALL-MERGED", "WALL"]])
    && JSON.stringify(ci.map((c) => c.id)) === JSON.stringify(attenduCi),
    `G2 : contours invalides à corriger = ${ci.map((c) => `${c.id} (${c.calque}, ${c.type})`).join(", ")} (mêmes que le refus de Profero Plan)`);
  const liste = lire("src/Division/ecrans/plan/ContoursInvalides.jsx");
  compter(F, /CONSIGNE_CONTOURS_INVALIDES/.test(liste) && /Localiser/.test(liste) && /c\.calque/.test(liste) && /c\.type/.test(liste)
    && NV.CONSIGNE_CONTOURS_INVALIDES === "À corriger dans le fichier DXF (logiciel de dessin), puis réimporter le relevé."
    && /<ContoursInvalides /.test(lire("src/Division/ecrans/plan/ValidationGeometrie.jsx")) && /<ContoursInvalides /.test(src["RevueGuidee.jsx"] || ""),
    "contours invalides : identifiant, calque, type, « Localiser » et consigne, sous « Valider la géométrie » et dans la revue guidée");
  compter(F, /useMesure\(/.test(plan) && /CoucheMesure/.test(plan) && !/Math\.hypot\(suite/.test(plan),
    "Mesure : celle de la tâche 7 (useMesure, CoucheMesure), pas de second calcul");
  const vn = lire("src/Division/contraintes/validationNiveau.mjs");
  const os = lire("src/Division/contraintes/outilsSaisie.mjs");
  compter(F, /from "\.\.\/niveaux\/validationNiveau\.mjs"/.test(vn) && !/function (statutNiveau|derniereValidation|estCourante)\b/.test(vn)
    && /from "\.\.\/niveaux\/mesure\.mjs"/.test(os) && !/function (accrocher|sommetsAccrochables)\b/.test(os),
    "un seul service : statut du niveau, validation de la géométrie et accrochage repris de la tâche 7");
  const revue = ["RevueGuidee.jsx", "ReglesPro.jsx", "ValidationTechnique.jsx"].map((f) => src[f] || "").join("\n");
  compter(F, /construireRevue|groupes/.test(revue) && /themes/.test(revue) && /operationConfirmerTout\(/.test(revue) && /reglesProSurPlan\(/.test(revue),
    "revue guidée : 4 niveaux, thèmes, confirmation des éléments proposés, règles PRO");
  const panneau = lire("src/Division/ecrans/plan/PanneauPlan.jsx");
  compter(F, /EcranContraintes/.test(panneau), "PanneauPlan : onglet Contraintes");
  const S = await charger("src/Division/ecrans/saisieNiveau.mjs");
  compter(F, !S.ETAPES_A_VENIR.some((e) => e.cle === "contraintes"), "étape « Contraintes » plus affichée « à venir »");
  const donnees = lire("src/Division/donnees/contraintesDonnees.js");
  compter(F, !/from\("(?!division_)/.test(donnees) && /enregistrerValidation\(/.test(donnees), "contraintesDonnees.js : seules les tables division_* (ajout seul)");
  // En tête des entrées du jour (d'autres tâches livrées le même jour peuvent la précéder, ex. tâche 15).
  const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
  const ic = JOURNAL_MAJ.findIndex((e) => /contraintes/i.test(e.titre) && e.pages?.some((x) => x.id === "plan_v2"));
  // Avant elle, uniquement des entrées du même jour ou plus récentes (Profero Plan devenu un espace, 10/12/2026).
  compter(F, ic >= 0 && JOURNAL_MAJ.slice(0, ic).every((e) => e.date >= JOURNAL_MAJ[ic].date), "journalMaj.js : entrée en tête pour l'écran Contraintes (entrées du jour)");
  compter(F, existsSync(join(racine, ".github/workflows/verify-division-contraintes.yml"))
    && /verif-division-contraintes\.mjs/.test(lire(".github/workflows/verify-division-contraintes.yml")), "workflow verify-division-contraintes.yml branché");
}

// ── Bilan ────────────────────────────────────────────────────────────────────
let total = 0, reussis = 0;
console.log("\nVérification — écran Contraintes (Plan v2, tâche 10)");
for (const [nom, f] of familles) {
  total += f.total; reussis += f.ok;
  console.log(`  ${f.ok === f.total ? "✓" : "✗"} ${nom} : ${f.ok}/${f.total}`);
}
for (const e of echecs.slice(0, 40)) console.log(`  ✗ ${e}`);
if (echecs.length > 40) console.log(`  … ${echecs.length - 40} autres écarts`);
console.log(`\n${reussis}/${total} contrôles réussis`);
if (capture) console.log(`(relevé réel G2 : ${Object.keys(capture.courante.etat.constraints).length} contraintes d'exemple à la dernière version v${capture.courante.version})`);
process.exit(reussis === total ? 0 : 1);
