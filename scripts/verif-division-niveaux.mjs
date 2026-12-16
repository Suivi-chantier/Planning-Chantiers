#!/usr/bin/env node
// Vérifie les niveaux, la mesure, la validation de la géométrie et la sortie
// paramétrique de la page « Plan v2 » (projet division de bâtiments, tâche 7).
//
//   node scripts/verif-division-niveaux.mjs
//
// Familles de contrôles (aucun réseau, aucune base : client Supabase simulé en mémoire) :
//   1. Profero Plan rejoué : `tests/division/niveaux/cas-niveaux.json` (réponses du VRAI
//      Profero Plan sur une base SQLite temporaire) rejoué étape par étape par la couche de
//      données de l'application (import → version, validations, statut du niveau, modifications
//      d'altitude / HSP, éditions, annulation, revue, sortie paramétrique). Plans : les 6 DXF de
//      test de Profero Plan (exemple issu des tests, données fictives) et le relevé iMapper RÉEL
//      du dépôt, plan G2, avec A-AREA = pièce.
//   2. Surfaces affichées = références : résumé à côté du plan (resumePlan, texteSurface) sur le
//      relevé réel G2 (6 pièces, 56,72 m², réponses de Profero Plan) et sur chaque DXF de test.
//   3. Mesure : accrochage aux sommets / à la grille (cas des tests de Profero Plan), deux clics,
//      distance = cote de contrôle de la validation (même calcul).
//   4. Sortie paramétrique : résumé affiché, nom et contenu du fichier téléchargé.
//   5. Version d'import : un seul chemin d'écriture (editionPlanDonnees.enregistrerVersionImport),
//      comportement de l'écran d'import inchangé (version 1, relevé déjà courant, échec, conflit).
//   6. Écrans : aucun accès direct à la base, aucun calcul à part, « inconnue » affiché, taille,
//      outil Mesure, entrée du journal des mises à jour.
// Nombres : tolérance 1e-6 (références arrondies à 9 décimales) ; tout le reste à l'identique.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importerDxf, etatDepuisImport, analyserPlan } from "../src/Division/import/importDxf.mjs";
import {
  validerGeometrie, statutNiveau, messageRefus, conflitVersion, lireLongueurReelle, LIBELLES_STATUT,
  accrocher, sommetsAccrochables, cliquerMesure, distance, texteMesure, TOLERANCE_ACCROCHAGE_PX,
  resumeParametrique, nomFichierParametrique, contenuParametrique,
} from "../src/Division/niveaux/niveaux.mjs";
import { niveauMoteur } from "../src/Division/ecrans/plan/importPlan.mjs";
import { resumePlan, texteSurface } from "../src/Division/ecrans/plan/affichagePlan.mjs";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => fs.readFileSync(path.join(racine, rel), "utf8");
const lireJson = (rel) => JSON.parse(lire(rel));
const TOL = 1e-6;

console.log("verif-division-niveaux");
const familles = new Map();
const ecarts = [];
function compter(famille, ok, nom, detail = []) {
  if (!familles.has(famille)) familles.set(famille, { ok: 0, total: 0 });
  const f = familles.get(famille);
  f.total += 1;
  if (ok) f.ok += 1;
  else ecarts.push(`[${famille}] ${nom}\n      ${detail.slice(0, 8).join("\n      ")}`);
}
function differences(attendu, obtenu, chemin = "$", out = []) {
  if (out.length > 30) return out;
  if (typeof attendu === "number" && typeof obtenu === "number") {
    if (!(Math.abs(attendu - obtenu) <= TOL)) out.push(`${chemin} : attendu ${attendu}, obtenu ${obtenu}`);
    return out;
  }
  if (attendu === null || obtenu === null || typeof attendu !== "object" || typeof obtenu !== "object") {
    if (attendu !== obtenu) out.push(`${chemin} : attendu ${JSON.stringify(attendu)?.slice(0, 120)}, obtenu ${JSON.stringify(obtenu)?.slice(0, 120)}`);
    return out;
  }
  if (Array.isArray(attendu) !== Array.isArray(obtenu)) { out.push(`${chemin} : nature différente`); return out; }
  if (Array.isArray(attendu)) {
    if (attendu.length !== obtenu.length) out.push(`${chemin} : ${attendu.length} éléments attendus, ${obtenu.length} obtenus`);
    for (let i = 0; i < Math.min(attendu.length, obtenu.length); i++) differences(attendu[i], obtenu[i], `${chemin}[${i}]`, out);
    return out;
  }
  const cles = new Set([...Object.keys(attendu), ...Object.keys(obtenu)]);
  for (const k of cles) {
    if (!(k in obtenu)) out.push(`${chemin}.${k} : absent`);
    else if (!(k in attendu)) out.push(`${chemin}.${k} : en trop`);
    else differences(attendu[k], obtenu[k], `${chemin}.${k}`, out);
  }
  return out;
}
const egal = (famille, nom, attendu, obtenu) => { const d = differences(attendu, obtenu); compter(famille, d.length === 0, nom, d); };
const vrai = (famille, nom, c, detail = "") => compter(famille, !!c, nom, detail ? [detail] : []);

// ── Client Supabase simulé (tables en mémoire, horodatage croissant) ─────────
// Colonnes rangées comme Postgres jsonb (clés par longueur puis par octets : l'ordre d'écriture est
// perdu) ; planDonnees.js rétablit l'ordre des contraintes (_ordre_cles).
const jsonb = (x) => {
  const r = (v) => (Array.isArray(v) ? v.map(r) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort((a, b) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b))).map((k) => [k, r(v[k])])) : v);
  return x === undefined ? null : r(JSON.parse(JSON.stringify(x)));
};
const colonnesJsonb = (l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, jsonb(v)]));
function clientFictif() {
  const tables = {}, ecritures = [];
  let n = 0;
  return {
    tables, ecritures,
    from(table) {
      const e = { filtres: [], insertion: null, maj: null, unique: null, tris: [], limite: null };
      const q = {
        select() { return q; }, eq(c, v) { e.filtres.push([c, v]); return q; },
        order(c, o) { e.tris.push([c, o?.ascending !== false]); return q; }, limit(k) { e.limite = k; return q; },
        maybeSingle() { e.unique = "peut"; return q; }, single() { e.unique = "doit"; return q; },
        insert(l) { e.insertion = l; ecritures.push({ table, op: "insert" }); return q; },
        update(m) { e.maj = m; ecritures.push({ table, op: "update" }); return q; },
        then(res, rej) {
          try {
            const t = (tables[table] = tables[table] || []);
            if (e.insertion) {
              n += 1;
              const l = { id: `id-${String(n).padStart(4, "0")}`, created_at: `2026-12-09T00:${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}Z`, ...colonnesJsonb(e.insertion) };
              if (table === "division_versions_plan" && t.some((x) => x.niveau_id === l.niveau_id && x.version === l.version)) return res({ data: null, error: { code: "23505", message: "duplicate key" } });
              t.push(l);
              return res({ data: JSON.parse(JSON.stringify(l)), error: null });
            }
            let lignes = t.filter((l) => e.filtres.every(([c, v]) => l[c] === v));
            if (e.maj) { for (const l of lignes) Object.assign(l, colonnesJsonb(e.maj)); }
            for (const [c, asc] of [...e.tris].reverse()) lignes = lignes.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
            if (e.limite) lignes = lignes.slice(0, e.limite);
            const copie = JSON.parse(JSON.stringify(lignes));
            return res({ data: e.unique ? copie[0] ?? null : copie, error: null });
          } catch (x) { return rej(x); }
        },
      };
      return q;
    },
  };
}

const ND = await import("../src/Division/donnees/niveauxDonnees.js");
const ED = await import("../src/Division/donnees/editionPlanDonnees.js");
const ID = await import("../src/Division/donnees/importDonnees.js");
const PD = await import("../src/Division/donnees/planDonnees.js");
const EtD = await import("../src/Division/donnees/etudesDonnees.js");

// ── 1. Profero Plan rejoué ────────────────────────────────────────────────────
const CAS = lireJson("tests/division/niveaux/cas-niveaux.json");
const REEL = "releve_reel_G2_A-AREA";
function allegerParametrique(p) { // même allègement que le générateur pour le relevé réel
  const q = JSON.parse(JSON.stringify(p));
  for (const w of q.walls) w.axis_m = w.axis_m.length;
  for (const r of q.rooms) r.polygon_m = r.polygon_m[0].length;
  for (const o of q.openings) o.geometry = o.geometry.type;
  return q;
}
const etatsCas = {};
for (const cas of CAS.cas) {
  const F = `cas ${cas.nom}`;
  const t0 = Date.now();
  const r = importerDxf(new Uint8Array(fs.readFileSync(path.join(racine, cas.fichier))), { groupePlan: cas.groupe_plan, correspondance: cas.correspondance });
  assert.ok(r.ok, `${cas.nom} : import en échec`);
  const etat0 = etatDepuisImport(r.import);
  etatsCas[cas.nom] = { import: r.import, etat: etat0 };
  const cli = clientFictif();
  const ctx = { etudeId: "etude-1", niveauId: CAS.niveau_id };
  cli.tables.division_niveaux = [{ id: ctx.niveauId, etude_id: ctx.etudeId, batiment_id: "bat-1", libelle: "RDC", altitude_m: null, epaisseur_plancher_m: null, hsp_m: null, ordre: 0 }];
  const v1 = await ED.enregistrerVersionImport(cli, { ...ctx, etat: etat0, importId: "import-1", resume: {}, versionBase: 0 });
  vrai(F, "import : version 1 enregistrée par le chemin unique", v1.version?.version === 1 && !v1.erreur, v1.erreur);
  let compteurCtr = 0;
  const nouvelId = () => `ctr-${String(++compteurCtr).padStart(4, "0")}`;
  const etatCourant = async () => (await PD.lireVersionCourante(cli, ctx.niveauId)).version;
  const niveauLigne = () => cli.tables.division_niveaux[0];
  for (const [i, e] of cas.etapes.entries()) {
    const nom = `${i + 1}. ${e.action}${e.titre ? ` (${e.titre})` : ""}`;
    if (e.action === "statut") {
      const s = await ND.lireStatutNiveau(cli, ctx.niveauId);
      egal(F, nom, e.resultat, s.statut);
    } else if (e.action === "valider_geometrie") {
      const v = await ND.validerGeometrieNiveau(cli, { ...ctx, versionBase: e.version_base, echelleConfirmee: e.echelle_confirmee, reference: e.reference, note: e.note });
      if (e.erreur) {
        vrai(F, `${nom} : refus ${e.erreur.code}, rien d'écrit`, v.conflit && v.code === e.erreur.code && v.erreur === e.erreur.message && !v.validation,
          `obtenu ${JSON.stringify({ conflit: v.conflit, code: v.code, erreur: v.erreur })}`);
      } else {
        const l = v.validation;
        egal(F, `${nom} : validation enregistrée`, e.validation, l && { type: l.type, version_plan: l.version_plan, version_etat: l.version_etat, statut: l.statut, bloquants: l.bloquants, reserves: l.reserves, details: l.details, note: l.note });
        vrai(F, `${nom} : message de refus`, (e.refus_api?.message ?? null) === v.refus, `attendu ${e.refus_api?.message}, obtenu ${v.refus}`);
      }
    } else if (e.action === "modifier_niveau") {
      const m = await EtD.modifierNiveau(cli, ctx.niveauId, { altitudeM: e.valeurs.elevation_m, epaisseurPlancherM: e.valeurs.floor_thickness_m, hspM: e.valeurs.ceiling_height_m });
      vrai(F, `${nom} : altitude, plancher, HSP enregistrés (vide = null)`, !m.erreur && m.niveau.altitude_m === e.valeurs.elevation_m && m.niveau.hsp_m === e.valeurs.ceiling_height_m && m.niveau.epaisseur_plancher_m === e.valeurs.floor_thickness_m);
    } else if (e.action === "parametrique") {
      const cur = await etatCourant();
      const p = analyserPlan(cur.etat, niveauMoteur(niveauLigne(), cur.version)).parametrique;
      egal(F, nom, e.resultat, cas.nom === REEL ? allegerParametrique(p) : p);
    } else if (e.action === "revue") {
      const cur = await etatCourant();
      const a = analyserPlan(cur.etat, niveauMoteur(niveauLigne(), cur.version));
      egal(F, nom, e.resultat, { plan_version: cur.version, ...a.revue, geometry_blockers: a.validation_geometrie.blocages });
    } else if (e.action === "operations" || e.action === "annuler") {
      const r2 = await ED.executerActionPlan(cli, { ...ctx, versionBase: e.version_base, action: e.action === "operations" ? "edition" : "annuler", operations: e.operations || [], nouvelId });
      vrai(F, nom, !r2.erreur && r2.version.version === e.version && r2.version.version_etat === e.version_etat, r2.erreur || `obtenu v${r2.version?.version} / état ${r2.version?.version_etat}`);
    } else throw new Error(`étape inconnue ${e.action}`);
  }
  vrai(F, "écritures : tables division_* uniquement", cli.ecritures.every((w) => w.table.startsWith("division_")));
  vrai(F, "validations : ajout seul (jamais modifiées)", cli.ecritures.every((w) => w.table !== "division_validations_niveau" || w.op === "insert"));
  console.log(`   ${cas.nom} : ${cas.etapes.length} étapes rejouées (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

// Calcul pur : mêmes réponses hors couche de données.
{
  const F = "calcul pur";
  const { etat } = etatsCas.imapper_G1;
  const v = validerGeometrie(etat, { echelleConfirmee: false });
  vrai(F, "échelle non confirmée → REFUSED, SCALE_NOT_CONFIRMED", v.statut === "REFUSED" && v.bloquants.map((b) => b.code).join() === "SCALE_NOT_CONFIRMED");
  vrai(F, "message de refus = messages joints par « ; »", messageRefus(v) === "Échelle non confirmée par l'utilisateur." && messageRefus({ statut: "VALIDATED" }) === null);
  vrai(F, "conflit de version : message de l'original", conflitVersion(2, 1)?.message === "Validation demandée sur v2, dernière version v1." && conflitVersion(3, 3) === null);
  vrai(F, "aucun plan : statut null (« à importer »)", statutNiveau(null, []) === null);
  const st = statutNiveau({ version: 3, version_etat: 1 }, [{ id: "a", type: "GEOMETRY", statut: "VALIDATED", version_plan: 1, version_etat: 1, created_at: "1" }]);
  vrai(F, "même état après annulation : validation toujours valable", st.geometry.status === "VALIDATED" && st.available_for_generator && st.technical.status === "NONE");
  const st2 = statutNiveau({ version: 2, version_etat: 2 }, [{ id: "a", type: "TECHNICAL", statut: "VALIDATED_WITH_RESERVES", version_plan: 1, version_etat: 1, created_at: "1" }]);
  vrai(F, "validation technique d'un autre état : « à revalider »", st2.technical.status === "STALE" && !st2.technically_validated);
  vrai(F, "libellés de statut", LIBELLES_STATUT.STALE === "à revalider (plan modifié)" && LIBELLES_STATUT.NONE === "non validée");
  vrai(F, "longueur réelle : vide = pas de cote, virgule acceptée, 0 / texte refusés",
    lireLongueurReelle("").valeur === null && !lireLongueurReelle("").erreur && lireLongueurReelle("3,40").valeur === 3.4
    && !!lireLongueurReelle("0").erreur && !!lireLongueurReelle("abc").erreur && !!lireLongueurReelle("-2").erreur);
}

// ── 2. Surfaces affichées = références ────────────────────────────────────────
{
  const F = "surfaces affichées";
  const parId = (l) => l.slice().sort((a, b) => (a[0] < b[0] ? -1 : 1)); // le résumé range les pièces par nom
  const g2 = lireJson("tests/division/releve-reel/correspondance-g2.json").cas.find((c) => c.nom === "A-AREA");
  const { etat } = etatsCas[REEL];
  const niveau = niveauMoteur({ id: "n", libelle: "RDC", altitude_m: null, epaisseur_plancher_m: null, hsp_m: null, ordre: 0 }, 1);
  const res = resumePlan(etat, analyserPlan(etat, niveau));
  vrai(F, `relevé réel G2, A-AREA = pièce : ${res.pieces.length} pièces (Profero Plan : ${g2.nb_pieces})`, res.pieces.length === 6 && g2.nb_pieces === 6);
  egal(F, "relevé réel G2 : identifiant et surface de chaque pièce", parId(g2.pieces.map((p) => [p.id, p.surface_m2])), parId(res.pieces.map((p) => [p.id, p.surface])));
  vrai(F, `relevé réel G2 : total affiché « ${texteSurface(res.surfaceTotale)} » (Profero Plan ${g2.surface_totale_m2} m²)`,
    texteSurface(res.surfaceTotale) === texteSurface(g2.surface_totale_m2) && /^56,72\s?m²$/.test(texteSurface(res.surfaceTotale).replace(/ | /g, " ")));
  for (const f of fs.readdirSync(path.join(racine, "tests/division/references")).filter((x) => x.endsWith(".json"))) {
    const ref = lireJson(`tests/division/references/${f}`);
    const etatRef = etatDepuisImport(ref.import);
    const pieces = ref.import.elements.filter((e) => e.element_type === "ROOM" && e.kind === "POLYGON");
    const dxf = f.replace(".json", ".dxf");
    const r = importerDxf(new Uint8Array(fs.readFileSync(path.join(racine, "tests/division/fixtures", dxf))), {});
    const etatJs = etatDepuisImport(r.import);
    const resJs = resumePlan(etatJs, analyserPlan(etatJs, niveau));
    egal(F, `${dxf} : surfaces des ${pieces.length} pièce(s) affichées = Profero Plan`, parId(pieces.map((p) => [p.id, p.area_m2])), parId(resJs.pieces.map((p) => [p.id, p.surface])));
    const tot = resumePlan(etatRef, null).surfaceTotale;
    vrai(F, `${dxf} : total affiché « ${texteSurface(resJs.surfaceTotale) ?? "aucune pièce"} »`, texteSurface(resJs.surfaceTotale) === texteSurface(tot));
  }
}

// ── 3. Mesure ────────────────────────────────────────────────────────────────
{
  const F = "mesure";
  const v = [[0, 0], [1, 1], [5, 5]]; // cas de drawing.test.ts (Profero Plan)
  egal(F, "accrochage au sommet le plus proche", { point: [1, 1], accroche: "vertex" }, accrocher([1.04, 0.97], v, 0.1, null));
  egal(F, "sinon accrochage à la grille", { point: [1.5, 1], accroche: "grid" }, accrocher([1.4, 0.97], v, 0.1, 0.5));
  egal(F, "sinon point tel quel", { point: [1.4, 0.97], accroche: null }, accrocher([1.4, 0.97], v, 0.1, null));
  egal(F, "sommets accrochables : nuages de points exclus", [[0, 0], [1, 0], [2, 2]],
    sommetsAccrochables([{ type: "LineString", coordinates: [[0, 0], [1, 0]] }, { type: "MultiPoint", coordinates: [[9, 9]] }, { type: "Point", coordinates: [2, 2] }]));
  vrai(F, "tolérance d'accrochage : 10 px (comme l'original)", TOLERANCE_ACCROCHAGE_PX === 10);
  const c1 = cliquerMesure([], [0, 0]);
  const c2 = cliquerMesure(c1.brouillon, [3, 4]);
  vrai(F, "deux clics : 1er point en attente, 2e point = mesure terminée", !c1.mesure && c1.brouillon.length === 1 && c2.mesure?.distance_m === 5 && c2.brouillon.length === 0);
  vrai(F, "texte « 5,000 m »", texteMesure(5) === "5,000 m" && texteMesure(3.3744906) === "3,374 m");
  for (const cas of CAS.cas) {
    const e = cas.etapes.find((x) => x.action === "valider_geometrie" && x.validation?.details?.scale_check);
    if (!e) continue;
    const m = distance(e.reference.a, e.reference.b);
    vrai(F, `${cas.nom} : distance mesurée = cote de contrôle de Profero Plan (${e.validation.details.scale_check.measured_m} m)`, Math.abs(m - e.validation.details.scale_check.measured_m) <= TOL);
  }
}

// ── 4. Sortie paramétrique : affichage et téléchargement ─────────────────────
{
  const F = "sortie paramétrique";
  const cas = CAS.cas.find((c) => c.nom === "imapper_G1");
  const p = cas.etapes.find((e) => e.action === "parametrique").resultat;
  const r = resumeParametrique(p);
  vrai(F, "résumé : nombres d'éléments lus dans la sortie du moteur", r.murs === p.walls.length && r.pieces === p.rooms.length && r.ouvertures === p.openings.length && r.inconnues === p.unknowns.length);
  vrai(F, "niveau sans altitude ni HSP : null (affiché « inconnue »), listés dans les inconnues",
    r.niveau.altitude === null && r.niveau.hsp === null && r.inconnuesParChamp.filter((u) => u.niveau).length === 3);
  vrai(F, "inconnues regroupées : total = nombre d'inconnues du moteur", r.inconnuesParChamp.reduce((s, u) => s + u.nombre, 0) === p.unknowns.length);
  const p2 = cas.etapes.filter((e) => e.action === "parametrique")[1].resultat;
  const r2 = resumeParametrique(p2);
  vrai(F, "HSP saisie : volumes des pièces calculés par le moteur", r2.niveau.hsp === 2.5 && r2.piecesAvecVolume === p2.rooms.length && p2.rooms.every((x) => x.volume_m3 !== null));
  vrai(F, "nom du fichier comme l'original", nomFichierParametrique("R+1 (est)") === "parametrique_R_1_est_.json" && nomFichierParametrique("") === "parametrique_niveau.json" && nomFichierParametrique("RDC") === "parametrique_RDC.json");
  vrai(F, "contenu : JSON indenté (2 espaces), relu à l'identique", contenuParametrique(p).startsWith("{\n  \"") && JSON.stringify(JSON.parse(contenuParametrique(p))) === JSON.stringify(p));
}

// ── 5. Version d'import : un seul chemin ──────────────────────────────────────
{
  const F = "version d'import (chemin unique)";
  const src = (f) => lire(`src/Division/${f}`);
  const fichiersSrc = [];
  const parcourir = (d) => { for (const f of fs.readdirSync(path.join(racine, d))) { const rel = `${d}/${f}`; if (fs.statSync(path.join(racine, rel)).isDirectory()) parcourir(rel); else if (/\.(jsx?|mjs)$/.test(f)) fichiersSrc.push(rel); } };
  parcourir("src/Division");
  const appelsPreparer = fichiersSrc.filter((f) => /preparerImport\(/.test(lire(f)) && !/export function preparerImport/.test(lire(f)));
  vrai(F, "preparerImport (calcul pur) appelé à un seul endroit : editionPlanDonnees.js", appelsPreparer.length === 1 && appelsPreparer[0].endsWith("donnees/editionPlanDonnees.js"), appelsPreparer.join(", "));
  const IMP = src("donnees/importDonnees.js");
  vrai(F, "importDonnees.js n'écrit plus de version lui-même (plus d'enregistrerVersionPlan)", !/enregistrerVersionPlan/.test(IMP) && /from "\.\/editionPlanDonnees\.js"/.test(IMP) && /enregistrerVersionImportPlan\(client/.test(IMP));
  const origineImport = fichiersSrc.filter((f) => /origine: "IMPORT"/.test(lire(f)));
  vrai(F, "origine IMPORT écrite à un seul endroit (etat/versions.mjs)", origineImport.length === 1 && origineImport[0].endsWith("etat/versions.mjs"), origineImport.join(", "));
  vrai(F, "écran d'import inchangé : il appelle toujours importDonnees.enregistrerVersionImport", /enregistrerVersionImport\(supabase, \{/.test(src("ecrans/plan/BlocImport.jsx")) && /from "\.\.\/\.\.\/donnees\/importDonnees\.js"/.test(src("ecrans/plan/BlocImport.jsx")));
  const cli = clientFictif();
  const ctx = { etudeId: "etude-1", niveauId: "niveau-1" };
  const { etat } = etatsCas.rectangle;
  const imp1 = { id: "imp-1", statut: "SUCCEEDED" }, imp2 = { id: "imp-2", statut: "SUCCEEDED" };
  const a = await ID.enregistrerVersionImport(cli, { ...ctx, importLigne: imp1, etat, versionCourante: null, resume: { fichier: "a.dxf" } });
  vrai(F, "1er import : version 1, origine IMPORT, rattachée à l'import, résumé gardé", a.version?.version === 1 && a.version.origine === "IMPORT" && a.version.import_id === "imp-1" && a.version.resume_changements.fichier === "a.dxf" && !a.deja);
  const cur1 = (await PD.lireVersionCourante(cli, ctx.niveauId)).version;
  // jsonb ne garde pas l'ordre des clés à l'intérieur des objets (sans effet sur les calculs) ; l'ordre des
  // éléments et des contraintes, lui, est conservé (_ordre_cles, planDonnees.js).
  const canon = (x) => JSON.stringify(jsonb(x));
  const ordre = (e) => JSON.stringify([Object.keys(e), Object.keys(e.objects || {}), Object.keys(e.constraints || {})]);
  vrai(F, "état enregistré = état produit par le moteur (contenu, ordre des éléments et des contraintes)", canon(cur1.etat) === canon(etat) && ordre(cur1.etat) === ordre(etat));
  const b = await ID.enregistrerVersionImport(cli, { ...ctx, importLigne: imp1, etat, versionCourante: cur1 });
  vrai(F, "même relevé déjà courant : rien n'est réécrit", b.deja && cli.tables.division_versions_plan.length === 1);
  const c = await ID.enregistrerVersionImport(cli, { ...ctx, importLigne: { id: "x", statut: "FAILED" }, etat, versionCourante: cur1 });
  vrai(F, "import en échec : aucune version", !c.version && /Import en échec/.test(c.erreur) && cli.tables.division_versions_plan.length === 1);
  const d = await ID.enregistrerVersionImport(cli, { ...ctx, importLigne: imp2, etat, versionCourante: cur1 });
  vrai(F, "réimport : version 2, état parent = état 1 (annulable vers le plan précédent, comme Profero Plan)", d.version?.version === 2 && d.version.version_parent === 1 && d.version.etat_parent === 1 && d.version.version_etat === 2);
  const avant = cli.tables.division_versions_plan.length;
  const e = await ID.enregistrerVersionImport(cli, { ...ctx, importLigne: { id: "imp-3", statut: "SUCCEEDED" }, etat, versionCourante: cur1 });
  vrai(F, "écran resté sur la version 1 alors que la 2 existe : conflit, rien d'écrit", e.conflit && !e.version && cli.tables.division_versions_plan.length === avant);
  const und = await ED.executerActionPlan(cli, { ...ctx, versionBase: 2, action: "annuler" });
  vrai(F, "annuler le réimport : retour à l'état 1", !und.erreur && und.version.version_etat === 1);
}

// ── 6. Écrans ────────────────────────────────────────────────────────────────
{
  const F = "écrans";
  const P = "src/Division/ecrans/plan";
  const nouveaux = ["BlocNiveauPlan.jsx", "FicheNiveau.jsx", "ValidationGeometrie.jsx", "SortieParametrique.jsx", "CoucheMesure.jsx", "useMesure.js"];
  for (const f of nouveaux) {
    const s = lire(`${P}/${f}`);
    vrai(F, `${f} : aucun accès direct à la base`, !/\.from\(|supabase\.(rpc|storage)/.test(s));
    vrai(F, `${f} : aucun calcul de distance, de surface ou de géométrie à part`, !/geometrie\/|Math\.(hypot|sqrt)|area_m2\s*\*/.test(s));
    vrai(F, `${f} : moins de 200 lignes`, s.split("\n").length < 200);
  }
  const BN = lire(`${P}/BlocNiveauPlan.jsx`);
  vrai(F, "validation : validerGeometrieNiveau (données) ; statut : lireStatutNiveau", /validerGeometrieNiveau\(client/.test(BN) && /lireStatutNiveau\(client/.test(BN));
  vrai(F, "niveau : modifierNiveau (même écriture que le tableau des niveaux)", /modifierNiveau\(client, niveau\.id, valeurs\)/.test(BN));
  const VG = lire(`${P}/ValidationGeometrie.jsx`);
  vrai(F, "validation : blocages et contours lus dans analyserPlan, case « J'ai vérifié l'échelle du plan », bouton « Valider la géométrie »",
    /analyse\?\.validation_geometrie\?\.blocages/.test(VG) && /J'ai vérifié l'échelle du plan/.test(VG) && /Valider la géométrie/.test(VG) && /CONTOUR_INCOMPLETE/.test(VG));
  vrai(F, "validation : cote de contrôle = dernière mesure du plan", /mesure \? \{|\{ a: mesure\.a, b: mesure\.b, expected_m: longueur\.valeur \}/.test(VG) && /texteMesure\(mesure\.distance_m\)/.test(VG));
  const FN = lire(`${P}/FicheNiveau.jsx`);
  vrai(F, "niveau : altitude, HSP, plancher ; vide = « inconnue »", /Altitude Z/.test(FN) && /Hauteur sous plafond/.test(FN) && /Épaisseur de plancher/.test(FN) && /inconnue/.test(FN) && /validerNiveau\(/.test(FN));
  const SP = lire(`${P}/SortieParametrique.jsx`);
  vrai(F, "sortie paramétrique : résumé + téléchargement JSON (nom et contenu du module pur)", /resumeParametrique\(parametrique\)/.test(SP) && /nomFichierParametrique\(/.test(SP) && /contenuParametrique\(/.test(SP) && /inconnue/.test(SP));
  const PK = lire(`${P}/PlanKonva.jsx`);
  vrai(F, "plan : outil « Mesure » (useMesure, CoucheMesure), affichage « Mesure : … m »", /useMesure\(/.test(PK) && /<CoucheMesure/.test(PK) && /Mesure : <b>\{texteMesure/.test(PK) && /onMesure/.test(PK));
  const VP = lire(`${P}/VuePlan.jsx`);
  vrai(F, "même analyse pour le résumé, la validation et la sortie paramétrique", /panneau\?\.\(\{ analyse, mesure(, [a-z, ]+)? \}\)/.test(VP) && /analyserPlan\(etat, niveauMoteur\(niveau, version\)\)/.test(VP));
  vrai(F, "panneau du plan : BlocNiveauPlan branché", /<BlocNiveauPlan /.test(lire(`${P}/PanneauPlan.jsx`)));
  vrai(F, "cartes des niveaux : statut de la géométrie par niveau", /statutsNiveauxEtude\(supabase, etude\.id\)/.test(lire("src/Division/ecrans/EcranEtude.jsx")) && /<Pastille /.test(lire("src/Division/ecrans/etude/CarteNiveau.jsx")));
  vrai(F, "résumé : plus de « arrive à l'étape suivante »", !/arrive à l'étape suivante/.test(lire(`${P}/ResumePlan.jsx`)));
  const ND_SRC = lire("src/Division/donnees/niveauxDonnees.js");
  vrai(F, "données : seules les tables division_* sont adressées", [...ND_SRC.matchAll(/from\("([^"]+)"\)/g)].every((m) => m[1].startsWith("division_")));
  for (const f of ["src/Division/niveaux/validationNiveau.mjs", "src/Division/niveaux/mesure.mjs", "src/Division/niveaux/parametrique.mjs"]) {
    const s = lire(f);
    vrai(F, `${path.basename(f)} : module pur (pas de base, pas d'horloge)`, !/supabase|Date\.now|new Date|Math\.random|fetch\(/.test(s));
  }
  vrai(F, "façade niveaux.js", /export \* from "\.\/niveaux\.mjs"/.test(lire("src/Division/niveaux/niveaux.js")));
  const JOURNAL = lire("src/Renovation/journalMaj.js");
  vrai(F, "journal des mises à jour : entrée « Plan v2 : niveaux, mesure, validation de la géométrie »", /Plan v2 : hauteurs des niveaux, mesure sur le plan et validation de la géométrie/.test(JOURNAL));
}

// ── Bilan ────────────────────────────────────────────────────────────────────
let total = 0, bons = 0;
for (const [nom, f] of familles) {
  total += f.total; bons += f.ok;
  console.log(`  ${f.ok === f.total ? "ok " : "KO "} ${nom.padEnd(40)} ${f.ok} / ${f.total}`);
}
if (ecarts.length) {
  console.log(`\n${ecarts.length} écart(s) :\n  ${ecarts.join("\n  ")}`);
  console.log(`verif-division-niveaux : ÉCHEC (${bons} / ${total} contrôles)`);
  process.exit(1);
}
console.log(`verif-division-niveaux : OK (${bons} / ${total} contrôles)`);
