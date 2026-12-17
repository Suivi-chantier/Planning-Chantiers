#!/usr/bin/env node
// Vérifie la reconnaissance automatique des calques iMapper dans Profero Plan
// (demande de François du 17/12/2026 : « iMapper utilise toujours les mêmes
// calques », plus de réglage à la main).
//
// Contrôles (modules purs, aucun réseau, aucune base) :
//   1. profilImapper : signature = ENSEMBLE de calques (pièces + murs + au moins
//      deux compagnons), jamais un seul nom ; correspondance iMapper : un seul
//      calque de contour de pièces (A-AREA-ONE-POLYLINE), murs A-WALL ; mêmes
//      noms que le relevé iMapper de la Rénovation (releveImapper.mjs) ;
//   2. détection sur le relevé iMapper RÉEL du dépôt
//      (scripts/fixtures/releve-imapper-reference.dxf) et sur la liste des
//      calques du fichier de François (lue dans le rapport d'import enregistré
//      en base le 17/12/2026 : noms de calques seulement) ; non-détection sur
//      tous les DXF de test de tests/division (données fictives) ;
//   3. import sans correspondance saisie (fonction du worker, profilAuto) :
//      6 pièces, 56,72 m², pièces identiques à la réponse de référence
//      « A-AREA-ONE-POLYLINE » (tests/division/releve-reel/correspondance-g2.json)
//      et import identique à la même correspondance saisie à la main ;
//   4. une correspondance saisie garde la priorité ; fichier non iMapper :
//      import identique à avant ; murs porteurs jamais déduits (inconnus) ;
//   5. écran : annonce, correspondance préremplie et repliée, clé d'options
//      = correspondance appliquée ; vocabulaire (pas de codes ROOM / WALL).
//
//   node scripts/verif-plan-calques-imapper.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (p) => readFileSync(join(racine, p), "utf8");
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };

const PI = await import("../src/Division/import/profilImapper.mjs");
const IP = await import("../src/Division/ecrans/plan/importPlan.mjs");
const RI = await import("../src/Renovation/releveImapper.mjs");

// ── 1. Profil ────────────────────────────────────────────────────────────────
ok(PI.CALQUE_PIECES_IMAPPER === RI.CALQUE_PIECES_IMAPPER && PI.CALQUE_MURS_IMAPPER === RI.CALQUE_MURS_IMAPPER
  && RI.CALQUE_PIECES_IMAPPER === "A-AREA-ONE-POLYLINE" && RI.CALQUE_MURS_IMAPPER === "A-WALL",
  "noms des calques iMapper : une seule source (releveImapper.mjs de la Rénovation)");
const SRC_RI = lire("src/Renovation/releveImapper.mjs");
ok(/p\.calque === CALQUE_PIECES_IMAPPER/.test(SRC_RI) && /p\.calque === CALQUE_MURS_IMAPPER/.test(SRC_RI), "page « Plans » de la Rénovation : lit les mêmes constantes");
ok(JSON.stringify(PI.CORRESPONDANCE_IMAPPER) === JSON.stringify({ "A-AREA-ONE-POLYLINE": "ROOM", "A-WALL": "WALL" }),
  "correspondance iMapper : pièces = A-AREA-ONE-POLYLINE (un seul calque de contour), murs = A-WALL");
const SRC_PI = lire("src/Division/import/profilImapper.mjs").replace(/^\s*\/\/.*$/gm, "");
ok(!/supabase|Date\.|new Date|Math\.random|fetch\(|\/api\/ai/.test(SRC_PI), "profilImapper.mjs : module pur (aucune base, aucune horloge, aucune IA)");
ok(/export \* from "\.\/profilImapper\.mjs"/.test(lire("src/Division/import/profilImapper.js")), "façade profilImapper.js");
const COMPLET = ["A-ANNO-DIMS", "A-AREA", "A-AREA-IDEN", "A-AREA-ONE-POLYLINE", "A-WALL", "A-WALL-CNTR", "A-WALL-MERGED"];
ok(PI.profilImapper(["A-AREA-ONE-POLYLINE", "A-WALL"]) === null, "deux calques seuls (sans compagnons) : pas de signature");
ok(PI.profilImapper(["A-AREA-ONE-POLYLINE", "A-WALL", "A-AREA"]) === null, "un seul compagnon : pas de signature");
ok(PI.profilImapper(COMPLET.filter((c) => c !== "A-AREA-ONE-POLYLINE")) === null, "sans le calque des pièces : pas de signature");
ok(PI.profilImapper(COMPLET.filter((c) => c !== "A-WALL")) === null, "sans le calque des murs : pas de signature");
ok(PI.profilImapper(["MURS", "PIECES", "A-WALL-CNTR"]) === null && PI.profilImapper([]) === null && PI.profilImapper(null) === null, "noms quelconques ou liste vide : pas de signature");
ok(PI.profilImapper(COMPLET.map((c) => c.toLowerCase()))?.format === "IMAPPER", "casse des noms indifférente");
ok(PI.estCorrespondanceImapper({ "a-wall": "WALL", "A-AREA-ONE-POLYLINE": "ROOM" }) && !PI.estCorrespondanceImapper({ "A-AREA": "ROOM", "A-WALL": "WALL" })
  && !PI.estCorrespondanceImapper({ ...PI.CORRESPONDANCE_IMAPPER, "A-AREA": "ROOM" }) && !PI.estCorrespondanceImapper(null),
  "reconnaissance d'une correspondance enregistrée comme réglage iMapper (exactement celle-ci)");

// ── 2. Détection : relevé réel, fichier de François, plans de test ───────────
const octetsReel = new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf")));
const pReel = IP.profilDuFichier(octetsReel);
ok(pReel?.format === "IMAPPER" && JSON.stringify(pReel.correspondance) === JSON.stringify(PI.CORRESPONDANCE_IMAPPER) && pReel.compagnons.length === 5,
  `relevé iMapper réel du dépôt : reconnu (compagnons : ${pReel?.compagnons.join(", ")})`);
// Calques du fichier imapper-autocad-2026-12-17T06-54-30.dxf de François, relus dans
// le rapport de son import enregistré en base (division_imports.rapport.layers).
const CALQUES_FRANCOIS = ["A-ANNO-DIMS", "A-AREA", "A-AREA-IDEN", "A-AREA-ONE-POLYLINE", "A-WALL", "A-WALL-CNTR", "A-WALL-MERGED", "V-SURV-ORIG", "V-SURV-PTS"];
ok(PI.profilImapper(CALQUES_FRANCOIS)?.format === "IMAPPER", "calques du relevé importé par François le 17/12/2026 : reconnu");
const dxfTests = [];
const parcourir = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) parcourir(p); else if (/\.dxf$/i.test(n)) dxfTests.push(p); } };
parcourir(join(racine, "tests/division"));
ok(dxfTests.length >= 6, `${dxfTests.length} plans DXF de test trouvés dans tests/division (exemple issu des tests, données fictives)`);
for (const f of dxfTests) ok(IP.profilDuFichier(new Uint8Array(readFileSync(f))) === null, `${relative(racine, f)} : pas de signature iMapper`);
ok(IP.profilDuFichier(new TextEncoder().encode("ceci n'est pas un DXF")) === null, "fichier illisible : pas de profil (l'import dira pourquoi)");

// ── 3. Import sans correspondance saisie sur le relevé réel ─────────────────
const ref = JSON.parse(lire("tests/division/releve-reel/correspondance-g2.json"));
const casRef = ref.cas.find((c) => c.nom === "A-AREA-ONE-POLYLINE");
ok(casRef && casRef.nb_pieces === 6 && Math.abs(casRef.surface_totale_m2 - 56.72) < 0.01, "réponse de référence « A-AREA-ONE-POLYLINE » : 6 pièces, 56,72 m²");
const pieces = (imp) => imp.elements.filter((e) => e.element_type === "ROOM" && e.kind === "POLYGON")
  .map((e) => ({ id: e.id, calque: e.layer, classement: e.classification, surface_m2: e.properties.area_m2 ?? e.area_m2 }));
const auto = IP.executerImport(octetsReel, { groupePlan: "G2", profilAuto: true });
ok(auto.ok && auto.profil?.format === "IMAPPER", "import G2 sans correspondance saisie : profil iMapper appliqué");
const pa = pieces(auto.import);
const total = pa.reduce((a, p) => a + p.surface_m2, 0);
ok(pa.length === 6 && Math.abs(total - 56.72) < 0.005, `relevé réel G2 : ${pa.length} pièces, ${total.toFixed(2)} m²`);
ok(JSON.stringify(pa.map((p) => [p.id, p.calque, p.classement])) === JSON.stringify(casRef.pieces.map((p) => [p.id, p.calque, p.classement]))
  && pa.every((p, i) => Math.abs(p.surface_m2 - casRef.pieces[i].surface_m2) < 1e-6),
  "pièces identiques à la référence (mêmes objets, calque A-AREA-ONE-POLYLINE, identifiées, mêmes surfaces)");
ok(auto.import.elements.length === casRef.elements, `même nombre d'éléments que la référence (${casRef.elements})`);
const manuel = IP.executerImport(octetsReel, { groupePlan: "G2", correspondance: { ...PI.CORRESPONDANCE_IMAPPER } });
ok(JSON.stringify(manuel.import) === JSON.stringify(auto.import) && JSON.stringify(manuel.etat) === JSON.stringify(auto.etat),
  "même chemin qu'une correspondance saisie : import et état du plan identiques");
const murs = auto.import.elements.filter((e) => e.element_type === "WALL");
const mursAWall = murs.filter((e) => e.layer === "A-WALL");
ok(mursAWall.length === 37 && mursAWall.every((e) => e.classification === "IDENTIFIED"), "murs du calque A-WALL : 37, identifiés");
ok(murs.every((e) => (e.properties.structural_status ?? "UNKNOWN") === "UNKNOWN"), "caractère porteur : jamais déduit du calque (inconnu pour tous les murs)");
const autresMurs = murs.filter((e) => e.layer !== "A-WALL");
ok(autresMurs.length > 0 && autresMurs.every((e) => e.classification === "PROPOSED"), `murs des autres calques (A-WALL-CNTR, A-WALL-MERGED) : restent proposés, à confirmer (${autresMurs.length})`);

// ── 4. Priorité et fichiers non iMapper ──────────────────────────────────────
const saisie = IP.executerImport(octetsReel, { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" }, profilAuto: true });
const ps = pieces(saisie.import);
ok(saisie.profil === null && ps.length === 6 && ps.every((p) => p.calque === "A-AREA") && !saisie.import.elements.some((e) => e.layer === "A-WALL" && e.classification === "IDENTIFIED"),
  "correspondance saisie (A-AREA = pièce) : prioritaire, le profil iMapper n'est pas appliqué");
const casA = ref.cas.find((c) => c.nom === "A-AREA");
ok(JSON.stringify(ps.map((p) => p.id)) === JSON.stringify(casA.pieces.map((p) => p.id)), "résultat identique à la référence « A-AREA »");
const sansAuto = IP.executerImport(octetsReel, { groupePlan: "G2" });
ok(!("profil" in sansAuto) && pieces(sansAuto.import).length === 0, "sans profilAuto (autres écrans, références) : comportement inchangé, aucune pièce");
for (const f of dxfTests.filter((f) => /_(m|mm|cm)\.dxf$/.test(f)).slice(0, 3)) {
  const o = new Uint8Array(readFileSync(f));
  const a = IP.executerImport(o, { profilAuto: true }), b = IP.executerImport(o, {});
  ok(a.profil === null && JSON.stringify(a.import) === JSON.stringify(b.import), `${relative(racine, f)} : import inchangé (aucune correspondance ajoutée)`);
}
ok(JSON.stringify(IP.separerCorrespondance({ "A-WALL": "WALL", "A-AREA-ONE-POLYLINE": "ROOM" })) === JSON.stringify({ saisie: null, auto: { "A-WALL": "WALL", "A-AREA-ONE-POLYLINE": "ROOM" } })
  && IP.separerCorrespondance({ "A-AREA": "ROOM" }).saisie["A-AREA"] === "ROOM" && IP.separerCorrespondance(null).auto === null,
  "plan courant relu : réglage iMapper reconnu comme automatique, correspondance saisie gardée comme saisie");

// ── 5. Écran ─────────────────────────────────────────────────────────────────
const texte = IP.texteProfilImapper(PI.CORRESPONDANCE_IMAPPER);
ok(texte === "Relevé iMapper reconnu : calques réglés automatiquement (pièces : A-AREA-ONE-POLYLINE, murs : A-WALL).", `annonce : « ${texte} »`);
ok(!/\b(ROOM|WALL|IDENTIFIED|PROPOSED)\b/.test(texte.replace(/A-[A-Z-]+/g, "")), "annonce : vocabulaire métier (aucun code du moteur)");
const BLOC = lire("src/Division/ecrans/plan/BlocImport.jsx");
const CORR = lire("src/Division/ecrans/plan/CorrespondanceCalques.jsx");
ok(/profilAuto: true/.test(BLOC) && /lancerImportDxf\(octets, o\)/.test(BLOC), "BlocImport.jsx : import lancé avec le profil iMapper autorisé (worker)");
ok(/cleOptions\(\{ \.\.\.o, correspondance: o\.correspondance \|\| auto \}\)/.test(BLOC), "clé d'options enregistrée = correspondance réellement appliquée");
ok(/data-plan-v2-imapper-reconnu/.test(BLOC) && /texteProfilImapper\(correspondanceAuto\)/.test(BLOC) && /!correspondance && correspondanceAuto/.test(BLOC),
  "annonce affichée quand le réglage iMapper est appliqué sans saisie");
ok(/valeur=\{correspondance \|\| correspondanceAuto\}/.test(BLOC) && /auto=\{!correspondance && !!correspondanceAuto\}/.test(BLOC) && /onChange=\{setCorrespondance\}/.test(BLOC),
  "« Correspondance des calques » préremplie avec le réglage iMapper, modifiable (une modification devient la correspondance saisie)");
ok(/voirCalques \|\| \(sansPiece/.test(BLOC), "panneau replié quand des pièces sont reconnues (ouvert seulement sur demande ou sans pièce)");
ok(/data-plan-v2-correspondance-auto/.test(CORR) && /préremplis d'après les calques iMapper/.test(CORR), "panneau : mention du préremplissage iMapper");
ok(/Pièce/.test(lire("src/Division/ecrans/vocabulaire.mjs")) && /TYPES_PLAN/.test(lire("src/Division/ecrans/plan/importPlan.mjs")), "libellés des types tirés de vocabulaire.mjs");
const JOURNAL = lire("src/Renovation/journalMaj.js");
ok(/titre: "Profero Plan : les calques des fichiers iMapper sont réglés tout seuls",\s*pages: \[\{ id: "plan_v2", label: "Profero Plan" \}\]/.test(JOURNAL),
  "entrée du journal des mises à jour (Profero Plan)");

console.log(`\n${nb} contrôles réussis.`);
