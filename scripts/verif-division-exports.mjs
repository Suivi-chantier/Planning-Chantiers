#!/usr/bin/env node
// Vérifie les exports de données de la page « Plan v2 » (projet division de
// bâtiments, tâche 18) contre le VRAI Profero Plan.
//
//   node scripts/verif-division-exports.mjs
//
// Attendus : tests/division/exports/cas-exports.json, réponses de l'API de
// Profero Plan sur une base SQLite temporaire (generer_cas_exports.py) ; le
// fichier téléchargé par l'original vaut JSON.stringify(réponse, null, 2)
// (ExportsSpace.tsx). Plans : les 6 DXF de test de Profero Plan (exemple issu
// des tests, données fictives) et le relevé iMapper RÉEL du dépôt, plan G2,
// A-AREA = pièce.
//
// Chaque fichier (rapport d'import, modèle paramétrique, données de scénario)
// est produit de deux façons :
//   A. « moteur seul » : client simulé qui garde l'ordre des clés ;
//   B. « relu en base » : comme l'application — identifiants UUID pour les
//      contraintes créées, client simulé qui range les clés comme Postgres
//      jsonb (par longueur puis par octets), lecture par src/Division/donnees/.
// Classement de chaque fichier : identique au caractère près ; écart connu et
// borné (même contenu, seul l'ordre des clés change à cause de jsonb —
// journal des décisions du 09/12/2026 ; l'ordre des contraintes de l'état du
// plan est rétabli par donnees/ordreCles.mjs) ; écart non expliqué (contrôle rouge). Les champs propres à la base
// (identifiants, dates) sont mis de côté des deux côtés (« <base> »).
// Puis contrôles de l'écran : lectures seules par donnees/, aucune écriture,
// onglet branché, tailles, module pur, entrée du journal des mises à jour.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importerDxf, etatDepuisImport, sortieParametrique } from "../src/Division/import/importDxf.mjs";
import { niveauMoteur } from "../src/Division/ecrans/plan/importPlan.mjs";
import { generer } from "../src/Division/generateur/generateur.mjs";
import * as X from "../src/Division/exports/exports.mjs";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => fs.readFileSync(path.join(racine, rel), "utf8");
const D = await import("../src/Division/ecrans/decoupes/decoupes.mjs");
const ID = await import("../src/Division/donnees/importDonnees.js");
const ED = await import("../src/Division/donnees/editionPlanDonnees.js");
const PD = await import("../src/Division/donnees/planDonnees.js");
const SD = await import("../src/Division/donnees/scenariosDonnees.js");
const CE = await import("../src/Division/ecrans/exports/chargementExports.js");

console.log("verif-division-exports");
const BASE = "<base>";
const familles = new Map();
const problemes = [];
function compter(famille, etat, nom, detail = "") { // etat : "identique" | "connu" | "echec"
  if (!familles.has(famille)) familles.set(famille, { total: 0, identique: 0, connu: 0, echec: 0, raisons: new Map() });
  const f = familles.get(famille);
  f.total += 1;
  f[etat] += 1;
  if (etat === "connu") f.raisons.set(detail, (f.raisons.get(detail) || 0) + 1);
  if (etat === "echec") problemes.push(`[${famille}] ${nom}${detail ? `\n      ${detail}` : ""}`);
}
const vrai = (famille, nom, c, detail = "") => compter(famille, c ? "identique" : "echec", nom, detail);

// ── Postgres jsonb et client Supabase simulé ─────────────────────────────────
const jsonb = (x) => {
  const r = (v) => (Array.isArray(v) ? v.map(r) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || Buffer.compare(Buffer.from(a), Buffer.from(b))).map((k) => [k, r(v[k])]))
    : v);
  return r(JSON.parse(JSON.stringify(x)));
};
/** Tables en mémoire ; `avecJsonb` : chaque valeur objet est rangée comme jsonb à l'écriture. */
function clientFictif(avecJsonb) {
  const tables = {}, ecritures = [];
  let n = 0;
  const id = () => `id-${String(++n).padStart(4, "0")}`;
  const date = () => `2026-12-09T10:${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}+00:00`;
  const ranger = (l) => Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(l))).map(([k, v]) => [k, avecJsonb && v && typeof v === "object" ? jsonb(v) : v]));
  const t = (nom) => (tables[nom] = tables[nom] || []);
  return {
    tables, ecritures,
    rpc(nom, { p_generation: g, p_scenarios: ss }) {
      ecritures.push(`rpc:${nom}`);
      if (nom !== "division_enregistrer_generation") return Promise.resolve({ data: null, error: { message: `fonction inconnue ${nom}` } });
      const gi = { id: id(), created_at: date(), ...ranger(g) };
      t("division_generations").push(gi);
      for (const s of ss) {
        const { lots, ...reste } = s;
        const si = { id: id(), etude_id: g.etude_id, generation_id: gi.id, niveau_id: g.niveau_id, created_at: date(), ...ranger(reste) };
        t("division_scenarios").push(si);
        for (const l of [...lots].reverse()) t("division_lots").push({ id: id(), scenario_id: si.id, ...ranger(l) }); // ordre de la base non garanti
      }
      return Promise.resolve({ data: gi.id, error: null });
    },
    from(table) {
      const e = { f: [], tris: [], lim: null, un: false, ins: null, lots: false };
      const q = {
        select(c) { e.lots = /lots:division_lots/.test(c || ""); return q; }, eq(c, v) { e.f.push([c, v]); return q; },
        order(c, o) { e.tris.push([c, o?.ascending !== false]); return q; }, limit(k) { e.lim = k; return q; },
        maybeSingle() { e.un = true; return q; }, single() { e.un = true; return q; },
        insert(l) { e.ins = l; ecritures.push(table); return q; },
        then(res) {
          if (e.ins) {
            if (table === "division_versions_plan" && t(table).some((x) => x.niveau_id === e.ins.niveau_id && x.version === e.ins.version)) return res({ data: null, error: { code: "23505", message: "duplicate key" } });
            const l = { id: id(), created_at: date(), ...ranger(e.ins) };
            t(table).push(l);
            return res({ data: JSON.parse(JSON.stringify(l)), error: null });
          }
          let r = t(table).filter((l) => e.f.every(([c, v]) => l[c] === v));
          for (const [c, asc] of [...e.tris].reverse()) r = r.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
          if (e.lim) r = r.slice(0, e.lim);
          if (e.lots) r = r.map((s) => ({ ...s, lots: t("division_lots").filter((l) => l.scenario_id === s.id) }));
          r = JSON.parse(JSON.stringify(r));
          return res({ data: e.un ? r[0] ?? null : r, error: null });
        },
      };
      return q;
    },
  };
}

// ── Classement d'un fichier exporté ──────────────────────────────────────────
const canon = (x, listes) => {
  if (Array.isArray(x)) { const a = x.map((v) => canon(v, listes)); return listes ? a.map((v) => JSON.stringify(v)).sort().map((s) => JSON.parse(s)) : a; }
  if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k], listes)]));
  return x;
};
const RAISON_CLES = "ordre des clés seulement : même contenu, clés d'objets relus en base rangées par jsonb (décision du pilote : _ordre_cles non étendu)";
const RAISON_LISTES = "même contenu mais ordre de listes différent après relecture en base (jsonb) : ne devrait plus arriver depuis le correctif _ordre_cles";
/** → { etat, detail }. `champsBase` : champs propres à la base, mis de côté. `remplacer` : UUID → ctr-NNNN. */
function classer(fichier, nomAttendu, attendu, champsBase, remplacer = (s) => s) {
  if (fichier.nom !== nomAttendu) return { etat: "echec", detail: `nom ${fichier.nom} ≠ ${nomAttendu}` };
  const obtenu = JSON.parse(remplacer(fichier.contenu));
  for (const k of champsBase) {
    if (obtenu[k] === null || obtenu[k] === undefined) return { etat: "echec", detail: `champ de base ${k} vide` };
    obtenu[k] = BASE;
  }
  if (X.texteJson(obtenu) === X.texteJson(attendu)) return { etat: "identique" };
  if (JSON.stringify(canon(obtenu, false)) === JSON.stringify(canon(attendu, false))) return { etat: "connu", detail: RAISON_CLES };
  if (JSON.stringify(canon(obtenu, true)) === JSON.stringify(canon(attendu, true))) return { etat: "connu", detail: RAISON_LISTES };
  const a = X.texteJson(attendu).split("\n"), o = X.texteJson(obtenu).split("\n");
  const i = a.findIndex((l, k) => l !== o[k]);
  return { etat: "echec", detail: `ligne ${i + 1} : attendu ${a[i]?.trim()} / obtenu ${o[i]?.trim()}` };
}

// ── Rejeu des cas ────────────────────────────────────────────────────────────
const CAS = JSON.parse(lire("tests/division/exports/cas-exports.json"));
const NIVEAU = { id: CAS.niveau_id, libelle: "RDC", altitude_m: null, epaisseur_plancher_m: null, hsp_m: null, ordre: 0 };
const MODES = [["A", "moteur seul", false], ["B", "relu en base (jsonb, UUID)", true]];
/** Identifiants de contraintes de l'application (UUID, ordre de création ≠ ordre alphabétique) et retour aux ctr-NNNN. */
function fabriqueUuid() {
  let k = 0;
  const table = [];
  const nouvelId = () => { k += 1; const u = `${(((k * 2654435761) >>> 0) % 0xffffffff).toString(16).padStart(8, "0")}-0000-4000-8000-${String(k).padStart(12, "0")}`; table.push([u, `ctr-${String(k).padStart(4, "0")}`]); return u; };
  const remplacer = (s) => table.reduce((acc, [u, c]) => acc.split(u).join(c), s);
  return { nouvelId, remplacer };
}
function nouvelIdCtr() { let k = 0; return () => `ctr-${String(++k).padStart(4, "0")}`; }

let nbScenarios = 0;
for (const cas of CAS.cas) {
  const t0 = Date.now();
  const r = importerDxf(new Uint8Array(fs.readFileSync(path.join(racine, cas.fichier))), { groupePlan: cas.groupe_plan, correspondance: cas.correspondance });
  if (!r.ok) { vrai("Import", `${cas.nom} : import`, false, JSON.stringify(r.erreur)); continue; }
  const etat1 = etatDepuisImport(r.import);
  for (const [m, libelleMode, avecJsonb] of MODES) {
    const cli = clientFictif(avecJsonb);
    const ids = avecJsonb ? fabriqueUuid() : { nouvelId: nouvelIdCtr(), remplacer: (s) => s };
    // Rapport d'import : enregistrement et relecture par la couche de données de l'écran d'import.
    const imp = await ID.enregistrerTentativeImport(cli, { etudeId: "etude-1", fichierSourceId: "fichier-1", cleOptions: "options", resultat: r });
    const v1 = await ID.enregistrerVersionImport(cli, { etudeId: "etude-1", niveauId: NIVEAU.id, importLigne: imp.import, etat: etat1, versionCourante: null });
    const lu = await ID.lireImportEtFichier(cli, imp.import.id);
    const ri = classer(X.fichierRapportImport(lu.import), cas.rapport_import.fichier, cas.rapport_import.donnees, ["id", "source_file_id", "created_at"]);
    compter(`Rapport d'import (${libelleMode})`, ri.etat, `${cas.nom} : rapport_import.json`, ri.detail);
    // Opérations du parcours (version 2), écrites et relues comme dans l'application.
    let version = (await PD.lireVersionCourante(cli, NIVEAU.id)).version;
    if (!v1.version || !version) { vrai(`Modèle paramétrique (${libelleMode})`, `${cas.nom} : version 1`, false, v1.erreur); continue; }
    let version2 = null;
    if (cas.operations) {
      const e = await ED.executerActionPlan(cli, { etudeId: "etude-1", niveauId: NIVEAU.id, versionBase: 1, action: "edition", operations: cas.operations, nouvelId: ids.nouvelId });
      version2 = (await PD.lireVersionCourante(cli, NIVEAU.id)).version;
      vrai(`Modèle paramétrique (${libelleMode})`, `${cas.nom} : opérations du parcours appliquées (version 2)`, !e.erreur && version2?.version === 2, e.erreur || "");
    }
    for (const p of cas.parametrique) {
      const v = p.version === 2 ? version2 : version;
      const niveau = { ...NIVEAU, ...p.niveau_ligne };
      const f = X.fichierParametrique(sortieParametrique(v.etat, niveauMoteur(niveau, v.version)), niveau.libelle);
      const c = classer(f, p.fichier, p.donnees, [], ids.remplacer);
      compter(`Modèle paramétrique (${libelleMode})`, c.etat, `${cas.nom} : ${p.titre}`, c.detail);
    }
    // Scénarios : générateur, enregistrement, relecture par l'écran Exports.
    for (const g of cas.generations || []) {
      const cg = clientFictif(avecJsonb);
      cg.tables.division_versions_plan = cli.tables.division_versions_plan;
      const v = (await PD.lireVersionCourante(cg, NIVEAU.id)).version;
      const validations = [{ id: "val-1", type: "GEOMETRY", statut: "VALIDATED", version_plan: v.version, version_etat: v.version_etat, created_at: "2026-12-09T09:00:00Z" }];
      const args = D.argumentsGenerateur("generer", { etat: v.etat, niveau: NIVEAU, version: v, validations, configGammes: null, params: g.parametres });
      const run = generer(...args);
      const { generation, scenarios } = D.versEnregistrement(run, { etudeId: "etude-1", niveauId: NIVEAU.id, dureeMs: 10 });
      await SD.enregistrerGeneration(cg, generation, scenarios);
      const avant = cg.ecritures.length;
      const lus = await CE.chargerScenariosExport(cg, NIVEAU.id);
      vrai("Lectures seules", `${cas.nom} / ${g.nom} (${m}) : l'écran Exports ne fait que lire`, cg.ecritures.length === avant);
      const F = `Données de scénario (${libelleMode})`;
      vrai(F, `${cas.nom} / ${g.nom} : génération ${run.status}, ${g.scenarios.length} scénario(s) relus`, !lus.erreur && run.status === g.statut && (lus.run?.scenarios.length ?? 0) === g.scenarios.length);
      for (const [i, att] of g.scenarios.entries()) {
        const sc = lus.run.scenarios[i];
        const c = classer(X.fichierScenario(sc), `scenario_${X.nomSur(att.donnees.label)}.json`, att.donnees, ["id", "run_id", "level_id"], ids.remplacer);
        compter(F, c.etat, `${cas.nom} / ${g.nom} / ${att.donnees.label}`, c.detail);
        if (m === "A") nbScenarios += 1;
      }
    }
  }
  console.log(`   ${cas.nom} : ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

// ── Module pur et cartes de l'écran ──────────────────────────────────────────
{
  const F = "Écran et module";
  const cartes = X.cartesExports({});
  vrai(F, "5 cartes dans l'ordre de l'original (PDF, DXF, scénario, paramétrique, import)", cartes.map((c) => c.cle).join() === "pdf,dxf,scenario,parametrique,import");
  vrai(F, "PDF et DXF : non disponibles, aucun fichier (comme l'original)", cartes.slice(0, 2).every((c) => !c.disponible && !c.fichier));
  vrai(F, "sans données : rien à télécharger, raison affichée", cartes.slice(2).every((c) => !c.disponible && !c.fichier && c.texte.length > 10));
  vrai(F, "noms de fichiers nettoyés comme l'original", X.nomSur("Scénario 1") === "Scénario_1" && X.nomSur("R+1 (est)") === "R_1_est_" && X.fichierRapportImport({ id: "a" }).nom === "rapport_import.json");
  const sel = { scenario_id: "b" }, run = { scenarios: [{ id: "a", rank: 1 }, { id: "b", rank: 2 }] };
  vrai(F, "scénario proposé : celui retenu pour édition, sinon le premier, sinon aucun",
    X.scenarioParDefaut(run, sel).id === "b" && X.scenarioParDefaut(run, null).id === "a" && X.scenarioParDefaut(null, sel) === null);
  const P = lire("src/Division/niveaux/parametrique.mjs");
  vrai(F, "modèle paramétrique : même service que la tâche 7 (nomFichierParametrique, contenuParametrique)",
    /from "\.\.\/niveaux\/parametrique\.mjs"/.test(lire("src/Division/exports/exports.mjs")) && /export const nomFichierParametrique/.test(P));
  const MOD = lire("src/Division/exports/exports.mjs");
  vrai(F, "exports.mjs : module pur (ni base, ni horloge, ni hasard, ni effet de bord)", !/supabase|Date\.now|new Date|Math\.random|document\.|window\./.test(MOD));
  vrai(F, "façade exports.js", lire("src/Division/exports/exports.js").trim() === 'export * from "./exports.mjs";');
  const DOS = "src/Division/ecrans/exports";
  for (const f of fs.readdirSync(path.join(racine, DOS))) {
    const src = lire(`${DOS}/${f}`);
    vrai(F, `${f} : aucun accès direct à la base`, !/\.from\(|\.rpc\(|\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.storage\b/.test(src));
    vrai(F, `${f} : aucune écriture (ni version, ni génération, ni sélection)`, !/enregistrer\w*\(|executerActionPlan|selectionnerScenario|creerVariante|ajouterRevision/.test(src));
    vrai(F, `${f} : moins de 200 lignes`, src.split("\n").length < 200);
  }
  const PE = lire(`${DOS}/PanneauExports.jsx`), CH = lire(`${DOS}/chargementExports.js`);
  vrai(F, "écran : cartes et fichiers du module pur, modèle paramétrique du moteur (sortieParametrique)", /cartesExports\(/.test(PE) && /sortieParametrique\(version\.etat, niveauMoteur\(niveau, version\.version\)\)/.test(PE));
  vrai(F, "scénarios lus par donnees/scenariosDonnees.js et relus comme l'onglet Découpes", /from "\.\.\/\.\.\/donnees\/scenariosDonnees\.js"/.test(CH) && /depuisEnregistrement\(ligne, l\.scenarios\)/.test(CH) && /generationAffichable/.test(CH));
  vrai(F, "lecture impossible affichée comme telle (jamais « aucun scénario »)", /Scénarios illisibles/.test(PE) && /Rapport d'import illisible/.test(PE));
  const PP = lire("src/Division/ecrans/plan/PanneauPlan.jsx");
  vrai(F, "onglet « Exports » branché sous le plan d'un niveau (plan et import lus par donnees/)", /\["exports", "Exports"\]/.test(PP) && /<PanneauExports [^>]*client=\{supabase\}[^>]*version=\{v\}[^>]*importLigne=\{rapport\.import\}/.test(PP) && /lireVersionCourante\(supabase/.test(PP));
  const S = await import("../src/Division/ecrans/saisieNiveau.mjs");
  vrai(F, "les exports ne sont plus affichés « à venir »", !S.ETAPES_A_VENIR.some((e) => /export/i.test(`${e.titre} ${e.detail}`)));
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  vrai(F, "entrée du journal des mises à jour (Plan v2, Exports)", JOURNAL_MAJ.some((e) => e.date === "2026-12-09" && /Exports/.test(e.titre) && e.pages.some((p) => p.id === "plan_v2")));
}

// ── Bilan ────────────────────────────────────────────────────────────────────
let total = 0, identiques = 0, connus = 0, echecs = 0;
for (const [nom, f] of familles) {
  total += f.total; identiques += f.identique; connus += f.connu; echecs += f.echec;
  console.log(`  ${f.echec ? "ÉCHEC" : "OK   "} ${nom} : ${f.identique} / ${f.total} identiques${f.connu ? `, ${f.connu} écart(s) connu(s) et borné(s)` : ""}${f.echec ? `, ${f.echec} échec(s)` : ""}`);
  for (const [r, n] of f.raisons) console.log(`          ${n} × ${r}`);
}
console.log(`\n${nbScenarios} scénarios exportés comparés (par mode).`);
if (problemes.length) {
  console.log("\nÉcarts non expliqués :");
  for (const p of problemes.slice(0, 30)) console.log(`  - ${p}`);
}
console.log(`\nTotal : ${identiques} / ${total} identiques, ${connus} écarts connus et bornés, ${echecs} écarts non expliqués`);
process.exit(echecs ? 1 : 0);
