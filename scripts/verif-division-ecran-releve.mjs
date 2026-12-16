#!/usr/bin/env node
// Vérifie l'écran du relevé technique (page « Plan v2 », projet division de bâtiments, tâche 11b).
//
// Contrôles (lecture des fichiers + modules purs + client Supabase fictif en mémoire ; aucun réseau,
// aucune base réelle) :
//   1. écrans (src/Division/ecrans/releve/) : aucun accès direct à la base, couche de données division
//      seulement, < 600 lignes, aucune hauteur inconnue remplacée par 0, module de calcul pur ;
//   2. un seul calcul : le bilan vient de bilanPreparation (src/Division/releve/), le rapport de
//      préparation 3A de rapportPreparation (src/Division/generateur/), la comparaison de comparer ;
//   3. fiches A–F par la couche de données (releveDonnees.js) : les 3 séquences de Profero Plan
//      (tests/division/releve/cas-releve.json : enregistrer, annuler, rétablir, rattachement, erreurs)
//      rejouées À TRAVERS la base fictive donnent exactement les réponses de l'original ; seule la table
//      division_fiches_releve est écrite ; conflit de version ; bornes du rattachement ;
//   4. aptitude : 3A = calcul réel ; redécoupage et usages toujours « non calculable », jamais « prête » ;
//      statut de la géométrie lu comme validation.level_status de Profero Plan ;
//   5. relevé iMapper RÉEL du dépôt (plan G2, A-AREA = pièce) : accrochage aux murs, équipement enregistré
//      comme nouvelle version du plan, bilan mis à jour ; comparaison aux métrés des PDF iMapper réels
//      identique au vrai Profero Plan (tests/division/releve-reel/comparaison-metres-g2.json) ;
//   6. intégration : EcranEtude, PlanKonva (saisie), étape plus « à venir », journal des MAJ.
//
//   node scripts/verif-division-ecran-releve.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };
const TOL = 1e-6;

function ecarts(obtenu, attendu, chemin = "", out = []) {
  if (out.length >= 6) return out;
  if (typeof attendu === "number" && typeof obtenu === "number") { if (!(Math.abs(obtenu - attendu) <= TOL)) out.push(`${chemin} : ${obtenu} ≠ ${attendu}`); }
  else if (Array.isArray(attendu)) {
    if (!Array.isArray(obtenu) || obtenu.length !== attendu.length) out.push(`${chemin} : liste ${JSON.stringify(obtenu)?.slice(0, 80)} ≠ ${JSON.stringify(attendu).slice(0, 80)}`);
    else attendu.forEach((a, i) => ecarts(obtenu[i], a, `${chemin}[${i}]`, out));
  } else if (attendu && typeof attendu === "object") {
    if (!obtenu || typeof obtenu !== "object") out.push(`${chemin} : objet attendu`);
    else {
      for (const k of Object.keys(attendu)) ecarts(obtenu[k], attendu[k], `${chemin}.${k}`, out);
      for (const k of Object.keys(obtenu)) if (!(k in attendu) && obtenu[k] !== undefined) out.push(`${chemin}.${k} : en trop`);
    }
  } else if (obtenu !== attendu) out.push(`${chemin} : ${JSON.stringify(obtenu)} ≠ ${JSON.stringify(attendu)}`);
  return out;
}
const pur = (x) => JSON.parse(JSON.stringify(x));

// Postgres jsonb : clés rangées par longueur (octets) puis par octets (l'ordre d'écriture est perdu).
const jsonb = (x) => {
  const r = (v) => (Array.isArray(v) ? v.map(r) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort((a, b) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b))).map((k) => [k, r(v[k])])) : v);
  return x === undefined ? null : r(JSON.parse(JSON.stringify(x)));
};
// Client Supabase fictif (select / eq / order / limit / maybeSingle / single / insert ; unicités des versions).
// Les colonnes insérées sont rangées comme jsonb (planDonnees / reglagesDonnees rétablissent l'ordre : _ordre_cles).
function clientFictif(tables = {}, { echec = null } = {}) {
  let n = 0;
  const ecritures = [];
  const uniques = {
    division_versions_plan: (a, b) => a.niveau_id === b.niveau_id && a.version === b.version,
    division_fiches_releve: (a, b) => a.etude_id === b.etude_id && a.portee === b.portee
      && (a.batiment_id ?? a.niveau_id) === (b.batiment_id ?? b.niveau_id) && a.version === b.version,
  };
  return {
    tables, ecritures,
    from(table) {
      const e = { f: [], ins: null, un: null, tri: [], lim: null };
      const q = {
        select() { return q; }, eq(c, v) { e.f.push([c, v]); return q; },
        order(c, o) { e.tri.push([c, o?.ascending !== false]); return q; }, limit(k) { e.lim = k; return q; },
        maybeSingle() { e.un = "peut"; return q; }, single() { e.un = "doit"; return q; },
        insert(l) { e.ins = l; ecritures.push(table); return q; },
        then(res) {
          if (echec === table) return res({ data: null, error: { message: "lecture refusée (simulée)" } });
          const t = (tables[table] = tables[table] || []);
          if (e.ins) {
            const l = { id: `id-${++n}`, created_at: `2026-12-09T10:00:${String(n).padStart(2, "0")}Z`, ...Object.fromEntries(Object.entries(e.ins).map(([k, v]) => [k, jsonb(v)])) };
            if (uniques[table]?.(l, l) && t.some((x) => uniques[table](x, l))) return res({ data: null, error: { code: "23505", message: "duplicate key" } });
            t.push(l);
            return res({ data: l, error: null });
          }
          let L = t.filter((l) => e.f.every(([c, v]) => l[c] === v));
          const [c, asc] = e.tri[0] || [];
          if (c) L = L.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
          if (e.lim) L = L.slice(0, e.lim);
          return res({ data: e.un ? L[0] ?? null : L, error: null });
        },
      };
      return q;
    },
  };
}

// ── 1. Fichiers de l'écran ───────────────────────────────────────────────────
const DOSSIER = "src/Division/ecrans/releve";
const FICHIERS = readdirSync(join(racine, DOSSIER)).filter((f) => /\.(jsx?|mjs)$/.test(f)).map((f) => `${DOSSIER}/${f}`);
ok(["PanneauReleve.jsx", "BilanReleve.jsx", "FicheRubriques.jsx", "RattachementNiveau.jsx", "EquipementsPlan.jsx", "ComparaisonMetres.jsx", "ecranReleve.mjs", "ecranReleve.js"]
  .every((f) => FICHIERS.includes(`${DOSSIER}/${f}`)), `écran du relevé : ${FICHIERS.length} fichiers`);
for (const f of FICHIERS) {
  const src = lire(f);
  const court = f.replace(`${DOSSIER}/`, "");
  ok(!/\.from\(|\.rpc\(|\.storage\b|\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(src), `${court} : aucun accès direct à la base`);
  const donnees = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).filter((m) => /donnees/i.test(m));
  ok(donnees.every((m) => /^\.\.\/\.\.\/donnees\/[a-zA-Z]+\.js$/.test(m)), `${court} : seule la couche de données division (${donnees.join(", ") || "aucune"})`);
  ok(src.split("\n").length < 600, `${court} : ${src.split("\n").length} lignes (< 600)`);
  ok(!/_m\s*(\|\||\?\?)\s*0\b/.test(src) && !/geometrie\//.test(src) && !/area_m2\s*=[^=]/.test(src), `${court} : aucune hauteur inconnue remplacée par 0, aucune géométrie ni surface recalculée à part`);
}
const PUR = lire(`${DOSSIER}/ecranReleve.mjs`);
ok(!/supabase|Date\.now|new Date|Math\.random|window\.|document\./.test(PUR), "ecranReleve.mjs : module pur (aucune base, aucune horloge, aucun effet de bord)");
ok(/export \* from "\.\/ecranReleve\.mjs"/.test(lire(`${DOSSIER}/ecranReleve.js`)), "ecranReleve.js : façade du module pur");
const DON = lire("src/Division/donnees/releveDonnees.js");
const tablesDon = [...DON.matchAll(/\.from\("([^"]+)"\)/g)].map((x) => x[1]);
ok(tablesDon.length && tablesDon.every((t) => t === "division_fiches_releve") && !/\.rpc\(|\.storage\b|\.from\(([^")][^)]*)\)/.test(DON),
  "releveDonnees.js : lit et écrit division_fiches_releve seulement (autres lectures via planDonnees / reglagesDonnees)");
ok(/from "\.\.\/releve\/fiches\.js"/.test(DON) && /preparerEnregistrement\(/.test(DON) && /preparerAnnulerRetablir\(/.test(DON),
  "releveDonnees.js : versions des fiches calculées par src/Division/releve/fiches (même module que la tâche 11a)");

// ── 2. Un seul calcul ────────────────────────────────────────────────────────
ok(/import \{ bilanPreparation \} from "\.\.\/\.\.\/releve\/bilan\.mjs"/.test(PUR) && /import \{ rapportPreparation \} from "\.\.\/\.\.\/generateur\/generateur\.mjs"/.test(PUR)
  && /import \{ comparer, mesurer \} from "\.\.\/\.\.\/releve\/comparaison\.mjs"/.test(PUR),
  "bilan, rapport de préparation 3A et comparaison : modules déjà en ligne (releve/, generateur/), aucun recalcul parallèle");
ok(/aptitudesAffichees\(r, \{ erreurPreparation, aVariante \}\)/.test(lire(`${DOSSIER}/BilanReleve.jsx`)) && !/"READY"/.test(lire(`${DOSSIER}/BilanReleve.jsx`).replace(/a\.statut !== "READY"/, "")),
  "BilanReleve.jsx : aptitudes lues dans aptitudesAffichees, aucune aptitude écrite en dur");
ok(/executerActionPlan\(client, \{[^}]*action: "edition", operations: \[operation\]/.test(lire(`${DOSSIER}/PanneauReleve.jsx`)),
  "équipement validé : nouvelle version du plan par executerActionPlan (annulable)");

const E = await charger(`${DOSSIER}/ecranReleve.mjs`);
const R = await charger("src/Division/releve/bilan.mjs");
const G = await charger("src/Division/generateur/generateur.mjs");
const B = await charger("src/Division/releve/bibliotheque.mjs");
const RD = await charger("src/Division/donnees/releveDonnees.js");
const EP = await charger("src/Division/donnees/editionPlanDonnees.js");
const { defaultConfig } = await charger("src/Division/regles/gammes.mjs");

// ── 3. Fiches A–F à travers la couche de données ─────────────────────────────
const REL = JSON.parse(lire("tests/division/releve/cas-releve.json"));
const modelDump = (data) => Object.fromEntries(Object.entries(data || {}).map(([k, e]) => [k, { value: e.value ?? null, status: e.status ?? null }]));
for (const seq of REL.fiches) {
  const cli = clientFictif();
  const ctx = { etudeId: "etude-1", niveauxEtude: seq.niveaux, batimentsEtude: seq.batiments };
  const diff = [];
  for (const [i, e] of seq.etapes.entries()) {
    const base = { ...ctx, portee: e.portee, cibleId: e.cible };
    let r;
    if (e.action === "lire") r = await RD.lireFiche(cli, base);
    else if (e.action === "enregistrer") {
      r = await RD.enregistrerFiche(cli, { ...base, versionBase: e.requete.base_version, data: modelDump(e.requete.data), alignment: e.requete.alignment ?? null });
    } else r = await RD.annulerRetablirFiche(cli, { ...base, versionBase: e.requete.base_version, redo: e.action === "retablir" });
    const obtenu = r.erreur ? { erreur: { code: r.code, message: r.erreur } } : { fiche: r.fiche };
    const attendu = e.fiche ? { fiche: e.fiche } : { erreur: e.erreur };
    diff.push(...ecarts(pur(obtenu), attendu, `étape ${i + 1} (${e.action})`));
  }
  ok(diff.length === 0, `fiches par la base fictive — ${seq.nom} : ${seq.etapes.length} étapes identiques à Profero Plan${diff.length ? ` (${diff.join(" ; ")})` : ""}`);
  ok(cli.ecritures.every((t) => t === "division_fiches_releve") && cli.ecritures.length > 0, `  écritures : ${cli.ecritures.length}, toutes dans division_fiches_releve (ajout seul)`);
}
{
  const cli = clientFictif();
  const ctx = { etudeId: "e", portee: "LEVEL", cibleId: "n1", niveauxEtude: ["n1", "n2"] };
  const v1 = await RD.enregistrerFiche(cli, { ...ctx, versionBase: 0, data: { target_units: { value: 3, status: "KNOWN" } } });
  const perime = await RD.enregistrerFiche(cli, { ...ctx, versionBase: 0, data: { target_units: { value: 4, status: "KNOWN" } } });
  ok(v1.fiche.version === 1 && perime.conflit && perime.code === "VERSION_CONFLICT" && cli.tables.division_fiches_releve.length === 1,
    "version de base périmée : conflit signalé, rien d'écrit (verrou optimiste)");
  // Collision en base (même numéro pris entre la lecture et l'écriture) : unicité → conflit.
  const course = clientFictif();
  const lu = course.from.bind(course);
  let premiere = true;
  course.from = (t) => {
    const q = lu(t);
    if (t === "division_fiches_releve" && premiere) { premiere = false; course.tables.division_fiches_releve = [{ etude_id: "e", portee: "LEVEL", niveau_id: "n1", version: 1, donnees: {}, pile_retablir: [] }]; }
    return q;
  };
  const r = await RD.enregistrerFiche(course, { ...ctx, versionBase: 0, data: {} });
  ok(r.conflit && r.erreur === RD.MSG_CONFLIT_FICHE, `écriture concurrente : « ${r.erreur} »`);
  const borne = await RD.enregistrerFiche(cli, { ...ctx, versionBase: 1, alignment: { reference_level_id: "n2", dx_m: 20000 } });
  ok(borne.erreur && borne.code === "BAD_VALUE" && cli.tables.division_fiches_releve.length === 1, `rattachement hors bornes refusé comme l'API d'origine : « ${borne.erreur} »`);
  const portee = await RD.enregistrerFiche(cli, { ...ctx, versionBase: 1, data: { heating: { value: "PAC" } } });
  ok(portee.code === "BAD_SCOPE", `champ du bâtiment envoyé à la fiche du niveau : refusé (${portee.erreur})`);
  ok(JSON.stringify(E.repartirBrouillon({ heating: { value: "PAC" }, target_units: { value: 2 }, inconnu: {} }))
    === JSON.stringify({ BUILDING: { heating: { value: "PAC" } }, LEVEL: { target_units: { value: 2 } } }), "rubrique enregistrée : champs répartis entre fiche du bâtiment et fiche du niveau");
  const fn = await RD.lireFichesNiveaux(cli, "e");
  ok(fn.parNiveau.n1?.version === 1 && !fn.parNiveau.n2, "fiches en vigueur de tous les niveaux (rattachements, projection)");
  // Ordre de saisie des champs relu en base (jsonb range « ownership » avant « altimetric_reference ») :
  // « À confirmer » du bilan dans l'ordre de Profero Plan.
  const cj = clientFictif();
  const ctxB = { etudeId: "e", portee: "BUILDING", cibleId: "b1", batimentsEtude: ["b1"] };
  const s1 = await RD.enregistrerFiche(cj, { ...ctxB, versionBase: 0, data: { altimetric_reference: { value: "NGF", status: "TO_CONFIRM" } } });
  const s2 = await RD.enregistrerFiche(cj, { ...ctxB, versionBase: 1, data: { ownership: { value: "COPROPRIETE", status: "TO_CONFIRM" } } });
  const stocke = Object.keys(cj.tables.division_fiches_releve[1].donnees).filter((k) => k !== "_ordre_cles");
  const luB = await RD.lireEntreesBilan(cj, { etudeId: "e", niveauId: "n1", batimentId: "b1" });
  const niv = { id: "n1", batiment_id: "b1", libelle: "RDC", altitude_m: null, hsp_m: 2.5, epaisseur_plancher_m: null };
  const bilanDe = (fb) => E.calculerBilan({ niveau: niv, nbNiveaux: 1, fiches: { niveau: luB.fiches.niveau, batiment: fb }, version: null, validations: [] }).bilan;
  const tc = bilanDe(luB.fiches.batiment).to_confirm.map((x) => x.key);
  ok(!s1.erreur && !s2.erreur && !luB.erreur && JSON.stringify(stocke) === JSON.stringify(["ownership", "altimetric_reference"])
    && JSON.stringify(Object.keys(luB.fiches.batiment.data)) === JSON.stringify(["altimetric_reference", "ownership"])
    && JSON.stringify(Object.keys(s2.fiche.data)) === JSON.stringify(["altimetric_reference", "ownership"])
    && JSON.stringify(tc) === JSON.stringify(["altimetric_reference", "ownership"]),
    `fiche relue en base (clés rangées comme jsonb) : ordre de saisie rétabli, « À confirmer » du bilan = ${tc.join(", ")} (comme Profero Plan)`);
  const naif = { ...luB.fiches.batiment, data: Object.fromEntries(stocke.map((k) => [k, luB.fiches.batiment.data[k]])) };
  ok(JSON.stringify(bilanDe(naif).to_confirm.map((x) => x.key)) !== JSON.stringify(tc), "  (diagnostic) sans l'ordre enregistré, « À confirmer » serait dans un autre ordre");
  const ancien = clientFictif({ division_fiches_releve: [{ etude_id: "e", portee: "BUILDING", batiment_id: "b1", version: 1, version_parent: 0, pile_retablir: [],
    origine: "SAVE", donnees: jsonb({ altimetric_reference: { value: null, status: "UNKNOWN" }, ownership: { value: null, status: "UNKNOWN" } }), rattachement: null }] });
  const la = await RD.lireFiche(ancien, ctxB);
  ok(!la.erreur && JSON.stringify(Object.keys(la.fiche.data)) === JSON.stringify(["ownership", "altimetric_reference"]),
    "fiche ancienne sans ordre enregistré : lue telle quelle (ordre de la base)");
  const ko = await RD.lireEntreesBilan(clientFictif({}, { echec: "division_validations_niveau" }), { etudeId: "e", niveauId: "n1", batimentId: "b1" });
  ok(ko.erreur && /refusée/.test(ko.erreur), "lecture en échec : erreur affichée, jamais confondue avec « aucune donnée »");
}
ok(JSON.stringify(E.saisirValeur({ status: "TO_CONFIRM" }, 3)) === JSON.stringify({ value: 3, status: "TO_CONFIRM" })
  && JSON.stringify(E.saisirValeur({ status: "KNOWN" }, "")) === JSON.stringify({ value: null, status: "UNKNOWN" })
  && E.saisirValeur({ status: "UNKNOWN" }, false).status === "KNOWN", "saisie : vide = inconnu ; « à confirmer » conservé ; sinon renseigné (FieldInput d'origine)");
ok(E.lireNombre("2,5") === 2.5 && E.lireNombre("") === null && Number.isNaN(E.lireNombre("abc")), "nombre : virgule acceptée, vide = inconnu, illisible refusé à l'enregistrement");

// ── 4. Aptitude et statut de la géométrie ────────────────────────────────────
const N = await charger("src/Division/niveaux/validationNiveau.mjs");
ok(!("statutNiveau" in E) && /import \{ statutNiveau \} from "\.\.\/\.\.\/niveaux\/validationNiveau\.mjs"/.test(readFileSync(join(racine, "src/Division/ecrans/releve/ecranReleve.mjs"), "utf8")),
  "statut de la géométrie : celui de la tâche 7 (niveaux/validationNiveau.mjs), aucun doublon dans l'écran du relevé");
const ver = { version: 3, version_etat: 2 };
const val = (type, statut, version_etat) => ({ type, statut, version_etat, version_plan: version_etat });
ok(N.statutNiveau(ver, []).geometry.status === "NONE" && !N.statutNiveau(ver, []).available_for_generator, "géométrie jamais validée : NONE, pas disponible");
ok(N.statutNiveau(ver, [val("GEOMETRY", "VALIDATED", 2)]).available_for_generator, "validation sur l'état courant (version_etat) : disponible pour le générateur");
ok(N.statutNiveau(ver, [val("GEOMETRY", "VALIDATED", 1)]).geometry.status === "STALE", "validation d'un ancien état : STALE");
ok(N.statutNiveau(ver, [val("GEOMETRY", "REFUSED", 2), val("GEOMETRY", "VALIDATED", 2)]).geometry.status === "REFUSED", "la plus récente compte (refusée → REFUSED)");
ok(N.statutNiveau(null, []) === null, "sans plan : aucun statut");

const etatG2 = (await charger("src/Division/ecrans/plan/importPlan.mjs")).executerImport(
  new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"))), { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } }).etat;
const niveau = { id: "n1", batiment_id: "b1", libelle: "RDC", altitude_m: null, hsp_m: 2.5, epaisseur_plancher_m: null };
const vue0 = (portee, id) => ({ scope: portee, target_id: id, version: 0, data: {}, alignment: null, can_undo: false, can_redo: false });
const fiches = { niveau: vue0("LEVEL", "n1"), batiment: vue0("BUILDING", "b1") };
const v1 = { version: 1, version_etat: 1, etat: etatG2 };
const c0 = E.calculerBilan({ niveau, nbNiveaux: 1, fiches, version: v1, validations: [] });
const prepDirecte = G.rapportPreparation(etatG2, E.niveauGenerateur(niveau, v1), N.statutNiveau(v1, []), {}, defaultConfig().EQUILIBREE);
ok(JSON.stringify(c0.preparation) === JSON.stringify(prepDirecte), "rapport de préparation 3A = rapportPreparation du générateur (paramètres par défaut, gamme Équilibrée)");
const direct = R.bilanPreparation({ niveau: { id: "n1", label: "RDC", elevation_m: null, ceiling_height_m: 2.5, floor_thickness_m: null }, nbNiveaux: 1,
  ficheNiveau: fiches.niveau, ficheBatiment: fiches.batiment, plan: etatG2, statutGeometrie: N.statutNiveau(v1, []), preparation: prepDirecte,
  reglesNonEvaluables: [], aVariante: false });
ok(JSON.stringify(c0.bilan) === JSON.stringify(direct), "bilan affiché = bilanPreparation (module de la tâche 11a), mêmes entrées");
const apt0 = E.aptitudesAffichees(c0.bilan);
ok(apt0[0].statut === c0.bilan.aptitude["3A"].status && apt0[0].statut === "NOT_READY" && /Géométrie validée/.test(apt0[0].explication) && /Aucune entrée confirmée/.test(apt0[0].explication),
  `relevé réel G2 sans validation ni entrée : découpes « ${apt0[0].etat} » (${apt0[0].explication})`);
ok(apt0[1].statut === "NON_CALCULABLE" && apt0[2].statut === c0.bilan.aptitude.USAGES.status && apt0[2].statut === "NOT_READY"
  && /Une découpe \(variante\) du niveau/.test(apt0[2].explication) && apt0[2].aide === E.AIDE_USAGES,
  `sans variante : redécoupage « non calculable » ; affectations d'usages « ${apt0[2].etat} » telle que calculée (${apt0[2].explication}), avec l'aide vers l'onglet Usages`);
ok(c0.aVariante === null && E.aptitudesAffichees(c0.bilan, { aVariante: c0.aVariante })[2].statut === "NON_CALCULABLE",
  "variantes non lues : existence inconnue, affectations d'usages « non calculable » (jamais « aucune variante »)");
ok(E.aptitudesAffichees(c0.bilan, { erreurPreparation: "x" })[0].statut === "NON_CALCULABLE", "rapport de préparation en échec : découpes « non calculable », jamais « prête »");
// Toutes les combinaisons d'aptitude du bilan : sans variante, 3B « non calculable », USAGES telle que calculée ; avec variante,
// telles que calculées ; variantes illisibles : USAGES « non calculable ».
const jamaisPret = REL.bilans.every((b) => {
  const e = b.entrees;
  const bi = R.bilanPreparation({ niveau: e.niveau, nbNiveaux: e.nb_niveaux, ficheNiveau: e.fiche_niveau, ficheBatiment: e.fiche_batiment, plan: e.plan,
    statutGeometrie: e.statut_geometrie, preparation: e.preparation, reglesNonEvaluables: e.regles_non_evaluables, aVariante: e.a_variante });
  const a = E.aptitudesAffichees(bi);
  const av = E.aptitudesAffichees(bi, { aVariante: true });
  return a[0].statut === bi.aptitude["3A"].status && a[1].statut === "NON_CALCULABLE" && a[2].statut === bi.aptitude.USAGES.status
    && av[1].statut === bi.aptitude["3B"].status && av[2].statut === bi.aptitude.USAGES.status
    && E.aptitudesAffichees(bi, { aVariante: null })[2].statut === "NON_CALCULABLE";
});
ok(jamaisPret, `${REL.bilans.length} bilans de Profero Plan : 3A telle que calculée ; 3B « non calculable » sans variante ; usages tels que calculés (« non calculable » si variantes illisibles)`);

// Entrées mode B (redecoupage/bilanModeB.mjs, tâche 14) : règles PRO non évaluables et variante, comme _rules_not_evaluable.
{
  const RB = await charger("src/Division/redecoupage/redecoupage.mjs");
  const RT = await charger("src/Division/releve/rattachement.mjs");
  const cfg = defaultConfig();
  const niveauxEtude = [{ id: "n1", altitude_m: null }];
  const survey = RT.contexteNiveau({ levelId: "n1", ficheNiveau: fiches.niveau, ficheBatiment: fiches.batiment, niveaux: [{ id: "n1", elevation_m: null, alignment: null }] });
  const st = N.statutNiveau(v1, []);
  const env = RB.construireEnvironnement(etatG2, E.niveauGenerateur(niveau, v1), st, {}, cfg.EQUILIBREE, survey);
  const sansVar = { reglagesPro: {}, variante: null, revision: null, planVariante: null, autres: [] };
  const t0 = Date.now();
  const cb = E.calculerBilan({ niveau, nbNiveaux: 1, fiches, version: v1, validations: [], modeB: sansVar, niveaux: niveauxEtude, fichesNiveaux: {} });
  const duree = Date.now() - t0;
  const attendu = RB.reglesNonEvaluables({ variante: null, env, poids: cfg.score_weights, reglagesPro: {}, autres: [] });
  ok(!cb.erreurRegles && !cb.aVariante && JSON.stringify(cb.bilan.rules_not_evaluable) === JSON.stringify(attendu) && attendu.length > 0
    && attendu.every((r) => r.subject === "plan sans affectation"),
    `relevé réel G2 sans variante : ${attendu.length} règles PRO non évaluables sur le « plan sans affectation » (= reglesNonEvaluables de la tâche 14, ${duree} ms)`);
  const ab = E.aptitudesAffichees(cb.bilan, { aVariante: cb.aVariante });
  ok(ab[1].statut === "NON_CALCULABLE" && ab[1].explication === E.MSG_MODE_B && cb.aVariante === false
    && ab[2].statut === cb.bilan.aptitude.USAGES.status && ab[2].statut === "NOT_READY",
    `sans variante : redécoupage « ${ab[1].etat} » (${ab[1].explication}) ; usages « ${ab[2].etat} » (${ab[2].explication})`);
  // Avec une variante (révision courante = copie de travail initiale) : aptitudes 3B et usages calculées par le bilan.
  const etatVar = RB.etatInitial(env);
  const variante = { id: "var-1", created_at: "2026-12-09T10:00:00Z", rang: 1, libelle: "Variante 1", version_plan: 1, parametres: { generation: {} }, revision_courante: 1 };
  const revision = { etat: etatVar, evaluation: RB.evaluer(etatVar, env, cfg.score_weights) };
  const cv = E.calculerBilan({ niveau, nbNiveaux: 1, fiches, version: v1, validations: [], niveaux: niveauxEtude, fichesNiveaux: {},
    modeB: { reglagesPro: {}, variante, revision, planVariante: v1, autres: [] } });
  const attenduV = RB.reglesNonEvaluables({ variante: { label: "Variante 1", state: etatVar, evaluation: revision.evaluation }, env, reglagesPro: {}, autres: [] });
  const av = E.aptitudesAffichees(cv.bilan, { aVariante: cv.aVariante });
  ok(cv.aVariante && JSON.stringify(cv.bilan.rules_not_evaluable) === JSON.stringify(attenduV) && attenduV.every((r) => r.subject === "Variante 1")
    && av[1].statut === cv.bilan.aptitude["3B"].status && av[2].statut === cv.bilan.aptitude.USAGES.status,
    `avec une variante : règles évaluées sur « Variante 1 » ; redécoupage « ${av[1].etat} », usages « ${av[2].etat} » (calculés)`);
  ok(E.suggestionsAffichees(cv.bilan, { aVariante: true }) === cv.bilan.suggestions, "avec une variante : compléments prioritaires du bilan tels quels");
  // Variante relue en base : état rangé comme jsonb, ordre rétabli par redecoupage/etatBase.mjs (_ordre_cles).
  const EB = await charger("src/Division/redecoupage/etatBase.mjs");
  const cj = E.calculerBilan({ niveau, nbNiveaux: 1, fiches, version: v1, validations: [], niveaux: niveauxEtude, fichesNiveaux: {},
    modeB: { reglagesPro: {}, variante, revision: { etat: jsonb(EB.etatPourBase(etatVar)), evaluation: jsonb(revision.evaluation) }, planVariante: v1, autres: [] } });
  ok(JSON.stringify(cj.bilan) === JSON.stringify(cv.bilan) && /etatDepuisBase\(revision\.etat\)/.test(PUR),
    "variante relue en base (clés rangées comme jsonb, ordre enregistré sous _ordre_cles) : même bilan");
  const DONB = lire("src/Division/donnees/releveDonnees.js");
  ok(/import \{ entreesBilanModeB \} from "\.\.\/\.\.\/redecoupage\/bilanModeB\.mjs"/.test(PUR) && /listerVariantes\(client, niveauId\)/.test(DONB)
    && /lireRevision\(client, variante\.id, variante\.revision_courante\)/.test(DONB) && /lireReglagesReglesPro\(client, etudeId\)/.test(DONB),
    "entrées mode B : entreesBilanModeB (tâche 14) ; variantes, révision courante et réglages PRO lus par scenariosDonnees / reglagesDonnees");
}
ok(E.suggestionsAffichees(c0.bilan, { aVariante: null }).every((x) => x.action !== "Une découpe (variante) du niveau" && !x.unlocks.includes("3B") && !x.unlocks.includes("USAGES"))
  && E.suggestionsAffichees(c0.bilan, { aVariante: false }).every((x) => !x.unlocks.includes("3B"))
  && E.suggestionsAffichees(c0.bilan, { aVariante: false }).length === c0.bilan.suggestions.length,
  "compléments prioritaires : rien qui suppose le mode B ; sans variante, ceux des usages restent (aptitude calculée)");

// ── 5. Relevé réel G2 : équipements, puis comparaison aux métrés ─────────────
const murs = E.mursAccrochage(etatG2.objects);
ok(B.mursDuPlan(etatG2.objects).every((m) => m.fp.length === 0) && murs.filter((m) => m.fp.length === 4).length === 28,
  "relevé iMapper : aucun mur avec emprise (comme Profero Plan) ; 28 murs quadrilatères utilisables pour l'accrochage (décision de François du 09/12/2026 : garder)");
const loin = B.deposerElement("door", [-50, -50], murs);
ok(!loin.apercu && /aucun mur identifié à proximité/.test(loin.message), `porte loin de tout mur : rien n'est créé (« ${loin.message} »)`);
const ent = B.deposerElement("entrance", [8.6, 14.1], murs);
ok(ent.apercu?.geometry.type === "LineString" && ent.apercu.wall_id === "obj-0021", `entrée accrochée au mur ${ent.apercu?.wall_id}, en travers`);
const cli = clientFictif({ division_versions_plan: [{ id: "v1", etude_id: "e", niveau_id: "n1", version: 1, version_parent: null, origine: "IMPORT", import_id: "i",
  version_etat: 1, etat_parent: null, pile_retablir: [], etat: etatG2 }] });
const op = B.operationValidation(ent.apercu, { confirmation: "CONFIRMED", aExistence: E.aExistence("ENTRANCE") });
const r2 = await EP.executerActionPlan(cli, { etudeId: "e", niveauId: "n1", versionBase: 1, action: "edition", operations: [op] });
ok(!r2.erreur && r2.version.version === 2 && r2.peutAnnuler && cli.ecritures.every((t) => t === "division_versions_plan"),
  "entrée validée : version 2 du plan (annulable), seule division_versions_plan écrite");
const c2 = E.calculerBilan({ niveau, nbNiveaux: 1, fiches, version: { ...r2.version, etat: r2.etat }, validations: [val("GEOMETRY", "VALIDATED", 2)] });
const a2 = E.aptitudesAffichees(c2.bilan)[0];
ok(!/Aucune entrée confirmée|Géométrie validée/.test(a2.explication) && c2.bilan.inventory.ENTRANCE?.confirmed === 1,
  `entrée confirmée et géométrie validée : découpes « ${a2.etat} » (${a2.explication.slice(0, 120)}…)`);
ok(E.equipementsDuPlan(r2.etat).length === 1 && E.equipementsDuPlan(r2.etat)[0].symbole === "ENT", "élément dessiné sur le plan avec son symbole texte (ENT)");
ok(JSON.stringify(E.geometrieTracee("line", [[0, 0], [0, 0], [1, 0]])) === JSON.stringify({ type: "LineString", coordinates: [[0, 0], [1, 0]] })
  && E.geometrieTracee("polygon", [[0, 0], [1, 0]]) === null
  && JSON.stringify(E.geometrieTracee("polygon", [[0, 0], [1, 0], [1, 1]]).coordinates[0]) === "[[0,0],[1,0],[1,1],[0,0]]",
  "tracé : points répétés ignorés, ligne ≥ 2 points, surface ≥ 3 points fermée (buildGeometry d'origine)");

const CMP = JSON.parse(lire("tests/division/releve-reel/comparaison-metres-g2.json"));
const dxf = readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"));
ok(CMP.source.dxf_sha256 === createHash("sha256").update(dxf).digest("hex")
  && CMP.source.pdf_sha256 === createHash("sha256").update(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference-pdf.json"))).digest("hex"),
  "attendus Profero Plan produits sur ce même relevé réel (empreintes du DXF et des PDF identiques)");
const pdf = JSON.parse(lire("scripts/fixtures/releve-imapper-reference-pdf.json"));
const lectures = pdf.pdfs.flatMap((p) => E.lecturesDepuisPages(p.nom, [p.page1, p.page2]));
const ref = E.referenceDepuisPdf(lectures);
ok(ecarts(ref.reference, CMP.reference).length === 0 && ref.ignores.length === 0, `métrés lus dans les ${pdf.pdfs.length} PDF iMapper réels : ${ref.reference.length} pièces, identiques à la lecture Python`);
ok(ecarts(E.piecesMesurees(etatG2), CMP.mesurees.map((m) => ({ ref: m.ref, group: m.group, area_m2: m.area_m2, perimeter_mm: m.perimeter_mm, edges_mm: m.edges_mm }))).length === 0,
  "pièces du plan mesurées (périmètre, côtés) identiques à Profero Plan");
const cmp = E.comparerAuxMetres(etatG2, ref.reference);
const dc = ecarts(pur(cmp.resultat), CMP.resultat);
ok(dc.length === 0, `comparaison aux métrés identique à Profero Plan : ${cmp.resultat.rows.length} pièces, écart total ${cmp.resultat.total.diff_m2.toFixed(4)} m², ${cmp.resultat.rows.filter((x) => x.status === "VALIDÉ").length} conformes${dc.length ? ` (${dc.join(" ; ")})` : ""}`);
ok(E.comparerAuxMetres({ objects: {} }, ref.reference).erreur && E.comparerAuxMetres(etatG2, []).erreur, "rien à comparer : message clair, pas un tableau vide");
const json = E.lecturesDepuisJson("ref.json", { rooms: CMP.reference });
ok(ecarts(E.referenceDepuisPdf(json).reference, CMP.reference).length === 0, "fichier JSON de référence (format t29 de Profero Plan) : mêmes pièces");

// ── 6. Intégration ───────────────────────────────────────────────────────────
// Étude en onglets (projet design-profero-plan, tâche 3) : le relevé est l'onglet « Relevé technique » (etude/ContenuOngletEtude.jsx).
const ECRAN = lire("src/Division/ecrans/EcranEtude.jsx") + lire("src/Division/ecrans/etude/ContenuOngletEtude.jsx");
ok(/import PanneauReleve from "\.\.\/releve\/PanneauReleve\.jsx"/.test(ECRAN) && /<PanneauReleve key=\{niveauOuvert\.id\}/.test(ECRAN) && /setRevisionPlan/.test(ECRAN),
  "EcranEtude.jsx : relevé technique du niveau courant (onglet « Relevé technique ») ; plan relu après un équipement");
const PK = lire("src/Division/ecrans/plan/PlanKonva.jsx");
ok(/onClicMonde = null, onDepotMonde = null, dessinSaisie = null/.test(PK) && /if \(onClicMonde\) \{ onClicMonde\(versMonde\(vue, ecran\)\); return; \}/.test(PK),
  "PlanKonva.jsx : saisie facultative (clic, dépôt, superposition) ; affichage inchangé sans ces options");
{
  const choisir = PK.slice(PK.indexOf("const choisir"), PK.indexOf("const choisir") + 400);
  ok(choisir.indexOf('if (outil === "mesure")') >= 0 && choisir.indexOf('if (outil === "mesure")') < choisir.indexOf("if (onClicMonde)")
    && /onDrop=\{onDepotMonde && outil !== "mesure"/.test(PK),
    "PlanKonva.jsx : l'outil « Mesure » (tâche 7) garde les clics ; la pose d'équipement ne les reçoit qu'avec « Sélection », dépôts ignorés pendant la mesure");
}
ok(/revision=\{JSON\.stringify\(statuts\.parNiveau\[niveauOuvert\.id\]/.test(ECRAN),
  "EcranEtude.jsx : le bilan du relevé est relu quand le statut du niveau change (validation de la géométrie, tâche 7)");
const S = await charger("src/Division/ecrans/saisieNiveau.mjs");
ok(!S.ETAPES_A_VENIR.some((e) => e.cle === "releve"), `relevé technique plus « à venir » (restent : ${S.ETAPES_A_VENIR.map((e) => e.cle).join(", ")})`);
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const entree = JOURNAL_MAJ.find((e) => e.pages?.some((x) => x.id === "plan_v2") && /relevé technique/i.test(e.titre));
ok(entree && entree.date === "2026-12-09" && /non calculable/.test(entree.comment), `journalMaj.js : « ${entree?.titre} »`);

console.log(`\n${nb} contrôles réussis — écran du relevé technique.`);
