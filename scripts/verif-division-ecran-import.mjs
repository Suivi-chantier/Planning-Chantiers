#!/usr/bin/env node
// Vérifie l'écran d'import du relevé et l'affichage du plan (page « Plan v2 »,
// projet division de bâtiments, tâche 6).
//
// Contrôles (lecture des fichiers + modules purs, aucun réseau, aucune base) :
//   1. un seul chemin d'import : le worker (importDxf.worker.js) appelle
//      executerImport (importPlan.mjs), qui appelle importerDxf puis
//      etatDepuisImport du moteur ; l'écran lance le worker (Web Worker Vite),
//      jamais le moteur sur le fil de la page ; aucun autre écran ne lit le DXF ;
//   2. pas de recalcul parallèle : aucun écran n'importe le module de
//      géométrie ni ne calcule une surface ; les surfaces affichées sont
//      `area_m2` (moteur) et les statuts viennent d'analyserPlan ;
//   3. écritures : aucun écran (src/Division/ecrans/**) ne parle à la base ;
//      les modules de données utilisés n'adressent que des tables division_* ;
//      simulation complète de l'enregistrement (client fictif en mémoire) :
//      fichier source sous division/etudes/<étude>/, même fichier → ligne
//      existante, import réussi / en échec, version n°1 origine IMPORT ;
//   4. taille : chaque fichier d'écran < 600 lignes ;
//   5. étape « Import du relevé » plus « à venir », les autres le restent ;
//      entrée du journal des MAJ ;
//   6. de bout en bout, sans navigateur, sur le relevé iMapper RÉEL du dépôt
//      (scripts/fixtures/releve-imapper-reference.dxf) via la fonction du
//      worker (et le worker lui-même, avec un `self` simulé) : plans
//      multiples détectés, relance sur le plan choisi, nombre de pièces et
//      surfaces du résumé identiques à analyserPlan ; unité inconnue puis
//      relance en mètres ; plan de test avec pièces (données fictives).
//
//   node scripts/verif-division-ecran-import.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };
const proche = (a, b, tol = 1e-6) => a !== null && b !== null && Math.abs(a - b) <= tol;

function fichiers(dossier) {
  const out = [];
  for (const f of readdirSync(join(racine, dossier))) {
    const rel = `${dossier}/${f}`;
    if (statSync(join(racine, rel)).isDirectory()) out.push(...fichiers(rel));
    else if (/\.(jsx?|mjs)$/.test(f)) out.push(rel);
  }
  return out;
}
const ECRANS = fichiers("src/Division/ecrans");
const PLAN = "src/Division/ecrans/plan";

// ── 1. Un seul chemin d'import ───────────────────────────────────────────────
const WORKER = lire(`${PLAN}/importDxf.worker.js`);
const IMPORT_PLAN = lire(`${PLAN}/importPlan.mjs`);
const LANCER = lire(`${PLAN}/lancerImport.js`);
const BLOC = lire(`${PLAN}/BlocImport.jsx`);
ok(/import \{ executerImport \} from "\.\/importPlan\.mjs"/.test(WORKER) && /self\.onmessage/.test(WORKER) && /executerImport\(octets, options\)/.test(WORKER),
  "worker : reçoit le fichier et appelle executerImport (importPlan.mjs)");
ok(/from "\.\.\/\.\.\/import\/importDxf\.mjs"/.test(IMPORT_PLAN) && /importerDxf\(octets, o\)/.test(IMPORT_PLAN) && /etatDepuisImport\(r\.import\)/.test(IMPORT_PLAN),
  "executerImport : importerDxf puis etatDepuisImport du moteur");
ok(/new Worker\(new URL\("\.\/importDxf\.worker\.js", import\.meta\.url\), \{ type: "module" \}\)/.test(LANCER), "lancerImport.js : Web Worker Vite de type module");
ok(/lancerImportDxf\(octets, o\)/.test(BLOC) && !/importerDxf|executerImport/.test(BLOC), "BlocImport.jsx : import lancé dans le worker, jamais sur le fil de la page");
for (const f of ECRANS) {
  const src = lire(f);
  if (f.endsWith("importPlan.mjs")) continue;
  ok(!/\bimporterDxf(Brut)?\(|\blireDxf\(|\bexecuterImport\(/.test(src) || f.endsWith("importDxf.worker.js"), `${relative("src/Division/ecrans", f)} : ne lit pas le DXF lui-même`);
}

// ── 2. Pas de recalcul parallèle ─────────────────────────────────────────────
for (const f of ECRANS) {
  const src = lire(f);
  ok(!/geometrie\//.test(src) && !/\b(aire|surfaceAnneau|shoelace|construirePolygone)\s*\(/i.test(src), `${relative("src/Division/ecrans", f)} : aucun calcul de surface ou de géométrie à part`);
  ok(!/area_m2\s*=[^=]/.test(src) && !/\.area_m2\s*\*/.test(src), `${relative("src/Division/ecrans", f)} : la surface du moteur n'est ni réécrite ni transformée`);
}
const AFF = lire(`${PLAN}/affichagePlan.mjs`);
ok(/surface: o\.area_m2 \?\? null/.test(AFF), "résumé : surface de chaque pièce = area_m2 du moteur (absente → null, affichée « inconnue »)");
ok(/analyserPlan\(etat, niveauMoteur\(niveau, version\)\)/.test(lire(`${PLAN}/VuePlan.jsx`)), "statuts (contrôle de la géométrie, revue) : analyserPlan du moteur");
ok(/piecesEtiquetables\(affiches, objets(, noms)?\)/.test(lire(`${PLAN}/PlanKonva.jsx`)) && /export function piecesEtiquetables[\s\S]*?surface: o\.area_m2 \?\? null/.test(AFF),
  "étiquettes du plan : area_m2 du moteur (piecesEtiquetables, noms partagés nomsPieces.mjs)");

// ── 3. Écritures : division_* seulement ──────────────────────────────────────
for (const f of ECRANS) {
  const src = lire(f);
  ok(!/\.from\(|\.rpc\(|\.storage\b|\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(src), `${relative("src/Division/ecrans", f)} : aucun accès direct à la base`);
  const donnees = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).filter((m) => /donnees/i.test(m));
  ok(donnees.every((m) => /^(\.\.\/)+donnees\/[a-zA-Z]+\.js$/.test(m) && !/Renovation/.test(m)), `${relative("src/Division/ecrans", f)} : seule la couche de données division (${donnees.join(", ") || "aucune"})`);
}
const modules = new Set();
for (const f of ECRANS) for (const m of lire(f).matchAll(/from\s+"(?:\.\.\/)+donnees\/([^"]+)"/g)) modules.add(m[1]);
for (const m of [...modules, "planDonnees.js"]) {
  const src = lire(`src/Division/donnees/${m}`);
  // Tables nommées directement (.from("…")) ou passées à un utilitaire du module (dernier / ajouter(client, "…")) ;
  // un module sans .from( délègue à un autre module de données (vérifié pour lui-même) ;
  // fonctions de la base (.rpc) : seulement division_*.
  const tables = [...src.matchAll(/\.from\("([^"]+)"\)/g), ...src.matchAll(/\(client, "([a-z_]+)"/g)].map((x) => x[1]);
  const delegue = !/\.from\(/.test(src) && !/\.rpc\(/.test(src);
  const fromVariable = /\.from\(([^")][^)]*)\)/.test(src);
  ok((delegue || tables.length > 0) && tables.every((t) => t.startsWith("division_")) && (!fromVariable || /\(client, "division_/.test(src))
    && !/\.rpc\((?!"division_)/.test(src),
    `${m} : tables adressées toutes division_* (${[...new Set(tables)].join(", ") || "aucune : délègue à un autre module de données"})`);
}
ok(/export const dossierEtude = \(etudeId\) => `division\/etudes\/\$\{etudeId\}`;/.test(lire("src/Division/donnees/planDonnees.js")), "planDonnees.js : dépôt du DXF dans un dossier par étude, division/etudes/<étude>/");

// Client Supabase fictif en mémoire (select / eq / order / limit / maybeSingle / single / insert).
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
      const etat = { filtres: [], insertion: null, unique: null, tri: null, limite: null };
      const q = {
        select() { return q; }, eq(c, v) { etat.filtres.push([c, v]); return q; },
        order(c, o) { etat.tri = etat.tri || [c, o?.ascending !== false]; return q; }, limit(k) { etat.limite = k; return q; },
        maybeSingle() { etat.unique = "peut"; return q; }, single() { etat.unique = "doit"; return q; },
        insert(ligne) { etat.insertion = ligne; ecritures.push({ table, op: "insert" }); return q; },
        then(res, rej) {
          try {
            const t = (tables[table] = tables[table] || []);
            if (etat.insertion) {
              const l = { id: `id-${++n}`, created_at: `2026-12-09T00:00:${String(n).padStart(2, "0")}Z`, ...colonnesJsonb(etat.insertion) };
              const doublon = table === "division_versions_plan" && t.some((x) => x.niveau_id === l.niveau_id && x.version === l.version);
              if (doublon) return res({ data: null, error: { code: "23505", message: "duplicate key" } });
              t.push(l);
              return res({ data: l, error: null });
            }
            let lignes = t.filter((l) => etat.filtres.every(([c, v]) => l[c] === v));
            if (etat.tri) lignes = lignes.slice().sort((a, b) => (a[etat.tri[0]] > b[etat.tri[0]] ? 1 : -1) * (etat.tri[1] ? 1 : -1));
            if (etat.limite) lignes = lignes.slice(0, etat.limite);
            return res({ data: etat.unique ? lignes[0] ?? null : lignes, error: null });
          } catch (e) { return rej(e); }
        },
      };
      return q;
    },
  };
}

// ── 6 (préparation). Import réel par la fonction du worker ───────────────────
const IP = await charger(`${PLAN}/importPlan.mjs`);
const AP = await charger(`${PLAN}/affichagePlan.mjs`);
const { analyserPlan } = await charger("src/Division/import/importDxf.mjs");
const PD = await charger("src/Division/donnees/planDonnees.js");
const ID = await charger("src/Division/donnees/importDonnees.js");
const octetsReel = new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf")));
const t0 = Date.now();
const brut = IP.executerImport(octetsReel, {});
console.log(`   (import du relevé réel : ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
ok(brut.ok && brut.import && brut.etat, "relevé réel : import réussi par executerImport (fonction du worker)");
ok(Object.keys(brut.etat.objects).length === brut.import.elements.length && brut.import.elements.length === 5717, `relevé réel : ${brut.import.elements.length} éléments dans l'état du plan`);
const groupes = IP.groupesPlans(brut.import);
ok(IP.choixPlanNecessaire(brut.import) && groupes.length === 6 && groupes.map((g) => g.label).join(",") === "G1,G2,G3,G4,G5,G6",
  `relevé réel : ${groupes.length} plans détectés (${groupes.map((g) => `${g.label} ${g.elements} él.`).join(", ")}) → choix demandé`);

// ── 3 (suite). Enregistrement simulé ─────────────────────────────────────────
const cli = clientFictif();
const depots = [];
const deposer = async (f, prefixe) => { depots.push(prefixe); return { path: `${prefixe}/1_${f.name}` }; };
const fichierDxf = { name: "releve.dxf", size: octetsReel.byteLength, arrayBuffer: async () => octetsReel.buffer.slice(0) };
const ctx = { etudeId: "etude-1", niveauId: "niveau-1" };
const f1 = await PD.enregistrerFichierSource(cli, { ...ctx, fichier: fichierDxf, deposer });
ok(!f1.erreur && !f1.deja && /^[0-9a-f]{64}$/.test(f1.fichier.sha256) && depots[0] === "division/etudes/etude-1", "fichier source : déposé sous division/etudes/etude-1, empreinte sha256");
const f2 = await PD.enregistrerFichierSource(cli, { ...ctx, fichier: fichierDxf, deposer });
ok(f2.deja && f2.fichier.id === f1.fichier.id && depots.length === 1, "même fichier redéposé : ligne existante renvoyée, rien de redéposé");
const tNon = await ID.enregistrerTentativeImport(cli, { etudeId: ctx.etudeId, fichierSourceId: f1.fichier.id, cleOptions: IP.cleOptions({}), resultat: brut });
ok(tNon.import.statut === "SUCCEEDED" && tNon.import.rapport.plan_groups.length === 6, "import sans choix de plan enregistré (réussi, rapport complet)");
const choisi = IP.executerImport(octetsReel, { groupePlan: "G2" });
ok(choisi.ok && !IP.choixPlanNecessaire(choisi.import) && choisi.import.rapport.selected_plan_group === "G2", "relance sur le plan G2 : un seul plan, plus de choix demandé");
const tG2 = await ID.enregistrerTentativeImport(cli, { etudeId: ctx.etudeId, fichierSourceId: f1.fichier.id, cleOptions: IP.cleOptions({ groupePlan: "G2" }), resultat: choisi });
const tG2bis = await ID.enregistrerTentativeImport(cli, { etudeId: ctx.etudeId, fichierSourceId: f1.fichier.id, cleOptions: IP.cleOptions({ groupePlan: "G2" }), resultat: choisi });
ok(tG2bis.deja && tG2bis.import.id === tG2.import.id, "même fichier + mêmes options : tentative existante renvoyée");
const v1 = await ID.enregistrerVersionImport(cli, { etudeId: ctx.etudeId, niveauId: ctx.niveauId, importLigne: tG2.import, etat: choisi.etat, versionCourante: null,
  resume: IP.resumeVersionImport(choisi.import, "releve.dxf") });
ok(!v1.erreur && v1.version.version === 1 && v1.version.origine === "IMPORT" && v1.version.import_id === tG2.import.id, "version n°1 origine IMPORT, rattachée à l'import");
const relue = await PD.lireVersionCourante(cli, ctx.niveauId);
// jsonb ne garde pas l'ordre des clés à l'intérieur des objets (sans effet sur les calculs) ; l'ordre des éléments
// et des contraintes est conservé (_ordre_cles, planDonnees.js).
const ordreEtat = (e) => JSON.stringify([Object.keys(e), Object.keys(e.objects || {}), Object.keys(e.constraints || {})]);
ok(relue.version && JSON.stringify(jsonb(relue.version.etat)) === JSON.stringify(jsonb(choisi.etat)) && ordreEtat(relue.version.etat) === ordreEtat(choisi.etat),
  "version courante relue : état identique à etatDepuisImport (contenu, ordre des éléments et des contraintes)");
const v1bis = await ID.enregistrerVersionImport(cli, { etudeId: ctx.etudeId, niveauId: ctx.niveauId, importLigne: tG2.import, etat: choisi.etat, versionCourante: relue.version });
ok(v1bis.deja && cli.tables.division_versions_plan.length === 1, "même import relancé : aucune nouvelle version");
const vc = await ID.versionsCourantesEtude(cli, ctx.etudeId);
ok(vc.parNiveau[ctx.niveauId]?.version === 1, "versions courantes de l'étude : niveau → version 1");
const li = await ID.lireImportEtFichier(cli, tG2.import.id);
ok(li.import?.id === tG2.import.id && li.fichier?.id === f1.fichier.id, "rapport relu avec son fichier source");
// Import en échec : enregistré avec son erreur.
const rect = readFileSync(join(racine, "tests/division/fixtures/rectangle_10x8_m.dxf"));
const sansUnite = new Uint8Array(Buffer.from(rect.toString("latin1").replace("$INSUNITS\n 70\n6\n", "$INSUNITS\n 70\n0\n"), "latin1"));
const echec = IP.executerImport(sansUnite, {});
ok(!echec.ok && IP.uniteDemandee(echec.erreur) && /IMPORT_UNITS_UNKNOWN/.test(IP.texteErreur(echec.erreur)), `unité inconnue : ${IP.texteErreur(echec.erreur)}`);
const tEchec = await ID.enregistrerTentativeImport(cli, { etudeId: ctx.etudeId, fichierSourceId: "fichier-2", cleOptions: IP.cleOptions({}), resultat: echec });
ok(tEchec.import.statut === "FAILED" && tEchec.import.erreur.code === "IMPORT_UNITS_UNKNOWN", "import en échec enregistré avec son erreur");
const vEchec = await ID.enregistrerVersionImport(cli, { etudeId: ctx.etudeId, niveauId: "niveau-2", importLigne: tEchec.import, etat: {}, versionCourante: null });
ok(vEchec.erreur && !vEchec.version, "import en échec : aucune version de plan créée");
const relance = IP.executerImport(sansUnite, { unites: "m" });
ok(relance.ok && relance.import.unites_origine === "m", "relance en mètres : import réussi");
const tablesEcrites = [...new Set(cli.ecritures.map((e) => e.table))];
ok(tablesEcrites.every((t) => t.startsWith("division_")), `écritures simulées : ${tablesEcrites.join(", ")} uniquement`);
const corrompu = IP.executerImport(new TextEncoder().encode("ceci n'est pas un DXF"), {});
ok(!corrompu.ok && corrompu.erreur.code && corrompu.erreur.message, `fichier illisible : message clair (${IP.texteErreur(corrompu.erreur)})`);

// ── 6. Résumé = moteur ───────────────────────────────────────────────────────
function comparerResume(nom, res) {
  const niveau = IP.niveauMoteur({ id: "n", libelle: "RDC", altitude_m: null, epaisseur_plancher_m: null, hsp_m: null, ordre: 0 }, 1);
  ok(niveau.ceiling_height_m === null && niveau.elevation_m === null, `${nom} : hauteur vide transmise au moteur comme inconnue (null, jamais 0)`);
  const analyse = analyserPlan(res.etat, niveau);
  const resume = AP.resumePlan(res.etat, analyse);
  const surfaces = Object.fromEntries(analyse.geometrie.polygones.filter((p) => p.valide).map((p) => [p.id, p.surface_m2]));
  ok(resume.pieces.length === analyse.parametrique.rooms.length, `${nom} : ${resume.pieces.length} pièce(s), comme analyserPlan`);
  const tous = [...resume.pieces, ...resume.enveloppes, ...resume.contours];
  const ecarts = tous.filter((p) => p.surface !== null && surfaces[p.id] !== undefined && !proche(p.surface, surfaces[p.id]));
  ok(ecarts.length === 0 && tous.some((p) => surfaces[p.id] !== undefined),
    `${nom} : surfaces du résumé identiques à analyserPlan (${tous.filter((p) => surfaces[p.id] !== undefined).length} contours comparés)`);
  if (resume.pieces.length) {
    const parGroupe = {};
    for (const p of resume.pieces) parGroupe[p.groupe] = (parGroupe[p.groupe] || 0) + p.surface;
    const g = res.import.rapport.plan_groups || [];
    ok(g.every((x) => proche(x.rooms_area_m2, parGroupe[x.label] || 0, 1e-5)), `${nom} : surface totale ${AP.texteSurface(resume.surfaceTotale)} = surfaces des plans du rapport`);
  }
  ok(JSON.stringify(resume.blocages) === JSON.stringify(analyse.validation_geometrie.blocages), `${nom} : contrôle de la géométrie affiché tel qu'analyserPlan le calcule (${resume.blocages.map((b) => b.code).join(", ") || "aucun blocage"})`);
  return resume;
}
const rReel = comparerResume("relevé réel G2", choisi);
ok(rReel.pieces.length === 0 && rReel.surfaceTotale === null && rReel.enveloppes.length === 1 && rReel.contours.length === 12,
  `relevé réel G2 : aucune pièce reconnue (affiché comme tel, pas « 0 m² »), enveloppe ${AP.texteSurface(rReel.enveloppes[0].surface)}, ${rReel.contours.length} contours non reconnus`);
// Correspondance des calques (relevé réel, plan G2) : mêmes pièces et surfaces que le vrai
// Profero Plan avec la même correspondance (tests/division/releve-reel/correspondance-g2.json,
// produit par generer_correspondance.py ; données réelles du dépôt).
const refCorr = JSON.parse(lire("tests/division/releve-reel/correspondance-g2.json"));
const { createHash } = await import("node:crypto");
ok(refCorr.source.sha256 === createHash("sha256").update(octetsReel).digest("hex"), "attendus Profero Plan : produits sur ce même relevé réel (empreinte identique)");
for (const cas of refCorr.cas) {
  const r = IP.executerImport(octetsReel, { groupePlan: "G2", correspondance: cas.correspondance });
  const res = AP.resumePlan(r.etat, analyserPlan(r.etat, IP.niveauMoteur({ id: "n", libelle: "RDC" }, 1)));
  const memes = res.pieces.length === cas.nb_pieces && cas.pieces.every((p) => {
    const q = res.pieces.find((x) => x.id === p.id);
    return q && proche(q.surface, p.surface_m2, 1e-8) && r.etat.objects[p.id].layer === p.calque && r.etat.objects[p.id].classification === p.classement;
  });
  ok(r.ok && memes && proche(res.surfaceTotale, cas.surface_totale_m2, 1e-8),
    `relevé réel G2, correspondance ${Object.entries(cas.correspondance).map(([k, v]) => `${k}=${v}`).join(" + ")} : ${res.pieces.length} pièces, ${AP.texteSurface(res.surfaceTotale)} — identique à Profero Plan`);
  ok(res.doublons.length === (Object.keys(cas.correspondance).length === 2 ? 6 : 0), `  pièces en double signalées : ${res.doublons.length}`);
  const g2 = r.import.rapport.plan_groups.find((g) => g.label === "G2");
  const g2ref = cas.plan_groups.find((g) => g.label === "G2");
  ok(g2.rooms === g2ref.rooms && g2.walls_proposed === g2ref.walls_proposed && proche(g2.rooms_area_m2, g2ref.rooms_area_m2, 1e-8),
    `  rapport, plan G2 : ${g2.rooms} pièces, « murs déduits » ${g2.walls_proposed} (comme Profero Plan : seuls les murs reconstruits de traits parallèles sont comptés)`);
}
ok(IP.cleOptions({ groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } }) !== IP.cleOptions({ groupePlan: "G2" })
  && IP.cleOptions({ correspondance: {} }) === IP.cleOptions({}) && IP.cleOptions({ correspondance: { b: "WALL", a: "ROOM" } }) === IP.cleOptions({ correspondance: { a: "ROOM", b: "WALL" } }),
  "clé d'options : autre correspondance = autre import ; vide = sans correspondance ; ordre des calques indifférent");
const reprise = IP.optionsDeCle(IP.cleOptions({ groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } }));
ok(reprise.groupePlan === "G2" && reprise.correspondance["A-AREA"] === "ROOM", "options du plan courant relues depuis sa clé (reprises pour un nouvel import)");
const tCorr = await ID.enregistrerTentativeImport(cli, { etudeId: ctx.etudeId, fichierSourceId: f1.fichier.id, cleOptions: IP.cleOptions({ groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } }),
  resultat: IP.executerImport(octetsReel, { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } }) });
ok(!tCorr.deja && tCorr.import.id !== tG2.import.id, "même fichier, autre correspondance : nouvel import enregistré");
const mauvaise = IP.executerImport(sansUnite, { unites: "m", correspondance: { X: "PLAFOND" } });
ok(!mauvaise.ok && mauvaise.erreur.code === "IMPORT_BAD_MAPPING", `correspondance invalide refusée : ${IP.texteErreur(mauvaise.erreur)}`);
ok(IP.calquesDuRapport(choisi.import.rapport).some((c) => c.calque === "A-AREA" && c.elements === 6), "calques proposés à la correspondance : lus dans le rapport (A-AREA, 6 éléments)");
ok(/CorrespondanceCalques/.test(BLOC) && /correspondance \}\)/.test(BLOC), "BlocImport.jsx : étape de correspondance des calques, relance avec `correspondance`");

const appart = IP.executerImport(new Uint8Array(readFileSync(join(racine, "tests/division/fixtures/enfilade_m.dxf"))), {});
const rAppart = comparerResume("plan de test « enfilade » (données fictives)", appart);
ok(rAppart.pieces.length > 0 && rAppart.surfaceTotale !== null, `plan de test : ${rAppart.pieces.length} pièces, total ${AP.texteSurface(rAppart.surfaceTotale)}`);
ok(AP.texteSurface(null) === null && AP.texteSurface(undefined) === null, "surface absente → « inconnue » à l'écran (jamais 0)");
const sansSurf = AP.resumePlan({ objects: { a: { kind: "POLYGON", element_type: "ROOM", layer: "Piece__1", area_m2: null, geometry: null, properties: {} } } });
ok(sansSurf.surfaceTotale === null && sansSurf.piecesSansSurface === 1, "pièce sans surface : total « inconnu », pas une somme partielle");

// Le worker lui-même, avec un `self` simulé : même résultat que la fonction.
const recus = [];
globalThis.self = { postMessage: (m) => recus.push(m) };
await charger(`${PLAN}/importDxf.worker.js`);
globalThis.self.onmessage({ data: { id: 7, octets: sansUnite, options: { unites: "m" } } });
ok(recus.length === 1 && recus[0].id === 7 && JSON.stringify(recus[0].resultat) === JSON.stringify(relance), "worker (self simulé) : même résultat que executerImport");

// ── Vue : zoom, pincement, cadrage (affichage seul) ──────────────────────────
const vue = AP.cadrer({ minX: 0, minY: 0, maxX: 10, maxY: 8 }, 800, 600);
const p = AP.versMonde(vue, [400, 300]);
ok(proche(p[0], 5) && proche(p[1], 4), "ajuster à l'écran : le plan est centré");
const z = AP.zoomerEn(vue, [100, 100], 2);
const w0 = AP.versMonde(vue, [100, 100]), w1 = AP.versMonde(z, [100, 100]);
ok(proche(w0[0], w1[0]) && proche(w0[1], w1[1]) && proche(z.echelle, vue.echelle * 2), "zoom : le point sous le curseur reste fixe");
const pi = AP.pincer(vue, [[100, 100], [200, 100]], [[50, 100], [250, 100]]);
ok(proche(pi.echelle, vue.echelle * 2), "pincement : écarter les doigts zoome d'autant");
ok(AP.calqueDe({ kind: "POINT", layer: "V-SURV-PTS-Scan_1", properties: {} }) === "releve" && !AP.visibiliteParDefaut().has("releve") && !AP.visibiliteParDefaut().has("faces"),
  "calques : points de relevé et faces de murs masqués par défaut, affichables");

// ── 4. Taille ────────────────────────────────────────────────────────────────
for (const f of [...ECRANS, "src/Division/donnees/importDonnees.js"]) {
  const n = lire(f).split("\n").length;
  ok(n < 600, `${f} : ${n} lignes (< 600)`);
}

// ── 5. Étapes et journal ─────────────────────────────────────────────────────
const S = await charger("src/Division/ecrans/saisieNiveau.mjs");
const cles = S.ETAPES_A_VENIR.map((e) => e.cle);
// Le relevé technique (tâche 11b) n'est plus « à venir » non plus (vérifié par verif-division-ecran-releve).
ok(!cles.includes("import") && !cles.includes("contraintes") && !cles.includes("releve") && !cles.includes("decoupes"), `étapes encore « à venir » : ${cles.join(", ") || "aucune"} (l'import, les contraintes, le relevé et les découpes n'y sont plus)`);
const ECRAN = lire("src/Division/ecrans/EcranEtude.jsx") + lire("src/Division/ecrans/etude/ContenuOngletEtude.jsx"); // étude en onglets (design-profero-plan, tâche 3)
ok(/import PanneauPlan from "\.\.\/plan\/PanneauPlan\.jsx"/.test(ECRAN) && /versionsCourantesEtude\(supabase, etude\.id\)/.test(ECRAN), "EcranEtude.jsx : plan du niveau et versions courantes lues à l'ouverture");
ok(/Importer le relevé iMapper \(DXF\)/.test(BLOC), "bouton « Importer le relevé iMapper (DXF) »");
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const entree = JOURNAL_MAJ.find((e) => e.pages?.some((x) => x.id === "plan_v2") && /relevé/i.test(e.titre));
ok(entree && entree.quoi && entree.comment, `journalMaj.js : « ${entree?.titre} »`);

console.log(`\n${nb} contrôles réussis — écran d'import et affichage du plan.`);
