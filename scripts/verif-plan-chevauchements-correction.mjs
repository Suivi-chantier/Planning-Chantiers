#!/usr/bin/env node
// Vérifie la correction, dans l'application, de deux pièces qui se recouvrent
// (projet plan-decoupe-premiers-retours, tâche 4 ; décision de François du
// 17/12/2026 : les conseillers ne retravaillent ni iMapper ni le DXF).
//
//   1. opération resolve_room_overlap : contours calculés par le module de géométrie,
//      surfaces du moteur, plus aucun recouvrement, sommes exactes, plan reçu jamais
//      modifié ; blocage ROOMS_OVERLAP levé dans la préparation ;
//   2. versions : nouvelle version USER_EDIT (opération enregistrée), « Annuler » redonne
//      EXACTEMENT l'état d'avant, « Rétablir » la correction ; versions enregistrées jamais
//      modifiées ; le DXF importé (état de la version d'import) reste intact ;
//   3. pièce entièrement dans l'autre : « Retirer X de Y » proposé en premier ; résultat
//      vide, en morceaux ou troué refusé avec un message clair ; autres refus ;
//   3 bis. éclats de tracé (correctif du 17/12/2026, relevé réel de François : contours iMapper
//      qui ne coïncident pas exactement) : deux pièces presque superposées avec quelques cm de
//      décalage — éclats retirés et annoncés, « Retirer X de Y » proposé dès 95 % (part dite),
//      morceaux significatifs → refus avec leurs surfaces ; seuils ;
//   4. plus de deux pièces : paire par paire ;
//   5. écran : corrections proposées, aperçu = exactement ce que « Confirmer » écrit ;
//      signalement dès l'import (onglet Plan), fiche de la pièce, annulation ;
//   6. PDF iMapper : pièce corrigée « modifiée dans l'application », pas une erreur d'import ;
//   7. assistant : peut PROPOSER la correction (sans géométrie), réponses de référence
//      de l'assistant inchangées ;
//   8. aucun calcul de découpe changé ; modules purs, journal, workflow.
//
// Plan : relevé iMapper RÉEL du dépôt (scripts/fixtures/releve-imapper-reference.dxf, plan G2)
// avec des recouvrements FABRIQUÉS ici : exemple issu des tests, données fictives.
// Node pur, aucune base, aucun réseau.
//
//   node scripts/verif-plan-chevauchements-correction.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };
console.log("verif-plan-chevauchements-correction (exemple issu des tests, données fictives : relevé iMapper du dépôt + recouvrements fabriqués)");

const E = "src/Division/ecrans";
const IP = await charger(`${E}/plan/importPlan.mjs`);
const CR = await charger(`${E}/plan/correctionsRecouvrement.mjs`);
const PDF = await charger(`${E}/plan/pdfImapperPlan.mjs`);
const BA = await charger(`${E}/etude/blocagesActions.mjs`);
const G = await charger("src/Division/geometrie/geometrie.mjs");
const CC = await charger("src/Division/etat/correctionContours.mjs");
const ET = await charger("src/Division/etat/etat.mjs");
const CH = await charger("src/Division/contraintes/chevauchements.mjs");
const { rapportPreparation } = await charger("src/Division/generateur/moteur.mjs");
const P = await charger("src/Division/assistant/protocole.mjs");
const O = await charger("src/Division/assistant/outils.mjs");

const octets = new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf")));
const imp = IP.executerImport(octets, { groupePlan: "G2", profilAuto: true });
ok(imp.ok && imp.profil?.format === "IMAPPER", "relevé iMapper réel (G2) importé avec le réglage iMapper");
const ETAT0 = imp.etat;
const P3 = "obj-0047", P1 = "obj-0045", X = "obj-9999";
const rect = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const poly = (id, e) => G.construirePolygone(e.objects[id].geometry.coordinates[0]).polygone;
/** Ajoute au plan une pièce fabriquée (surface et étiquette du moteur, comme à l'import). */
function avecPiece(geom, id = X) {
  const e = structuredClone(ETAT0);
  const anneau = G.polygonesDe(geom)[0][0].map((c) => [c[0], c[1]]);
  const r = G.construirePolygone(anneau);
  assert.ok(r.ok, "pièce fabriquée valide");
  e.objects[id] = { ...structuredClone(ETAT0.objects[P3]), geometry: { type: "Polygon", coordinates: [anneau] }, area_m2: r.surface_m2, label_point: G.pointInterieur(r.polygone) };
  return e;
}
const geler = (x) => { if (x && typeof x === "object") { Object.values(x).forEach(geler); Object.freeze(x); } return x; };
const op = (a, b, resolution) => ({ op: "resolve_room_overlap", room_a: a, room_b: b, resolution });
const surf = (e, id) => e.objects[id].area_m2;
const pres = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const NIV = { level_id: "n", label: "RDC", elevation_m: null, ceiling_height_m: 2.67, plan_version: 1, state_version: 1 };
const blocageRecouvrement = (e) => rapportPreparation(e, NIV, { available_for_generator: true }, {}, null).blockers.find((b) => b.code === "ROOMS_OVERLAP") || null;

// ── 1. L'opération ───────────────────────────────────────────────────────────
const EP = geler(avecPiece(rect(8, 7, 12.5, 9))); // recouvre la pièce 3 en partie (fabriqué)
const paires = CH.chevauchementsPieces(EP);
const commune = paires[0]?.surface_m2;
ok(paires.length === 1 && paires[0].a === P3 && paires[0].b === X && commune > 4 && blocageRecouvrement(EP),
  `recouvrement fabriqué : ${paires.length} paire, ${commune?.toFixed(4)} m² en commun, blocage « ${blocageRecouvrement(EP)?.message} »`);
const A0 = surf(EP, P3), B0 = surf(EP, X);
const essais = {};
for (const res of CC.RESOLUTIONS) essais[res] = ET.appliquerOperations(EP, [op(P3, X, res)], "n");
ok(CC.RESOLUTIONS.every((r) => essais[r].ok), `les 4 corrections s'appliquent (${CC.RESOLUTIONS.join(", ")}) ; plan reçu gelé, jamais modifié`);
const nouvelle = Object.keys(essais.SEPARATE_ROOM.etat.objects).find((k) => !EP.objects[k]);
const sA = (r) => surf(essais[r].etat, P3), sB = (r) => surf(essais[r].etat, X);
ok(pres(sA("COMMON_TO_A"), A0) && pres(sB("COMMON_TO_A"), B0 - commune),
  `zone commune à A : A ${A0.toFixed(4)} m² inchangée, B ${B0.toFixed(4)} → ${sB("COMMON_TO_A").toFixed(4)} m² (= B − commune)`);
ok(pres(sB("COMMON_TO_B"), B0) && pres(sA("COMMON_TO_B"), A0 - commune), `zone commune à B : A ${A0.toFixed(4)} → ${sA("COMMON_TO_B").toFixed(4)} m² (= A − commune)`);
ok(nouvelle && pres(surf(essais.SEPARATE_ROOM.etat, nouvelle), commune) && pres(sA("SEPARATE_ROOM") + sB("SEPARATE_ROOM") + surf(essais.SEPARATE_ROOM.etat, nouvelle), A0 + B0 - commune),
  `pièce à part : nouvelle pièce ${nouvelle} = ${surf(essais.SEPARATE_ROOM.etat, nouvelle).toFixed(4)} m² (zone commune) ; somme = A + B − commune`);
ok(pres(sA("MERGE"), A0 + B0 - commune) && essais.MERGE.etat.objects[X].element_type === null && essais.MERGE.etat.objects[X].properties.correction_contour.reunie_dans === P3,
  `réunir : A ${sA("MERGE").toFixed(4)} m² (= A + B − commune), B sort des pièces (réunie à A)`);
const numeros = (e) => Object.keys(e.objects).map((k) => /^obj-(\d+)$/.exec(k)).filter(Boolean).map((m) => Number(m[1]));
ok(nouvelle === `obj-${Math.max(...numeros(EP)) + 1}` && essais.SEPARATE_ROOM.etat.objects[nouvelle].element_type === "ROOM"
  && essais.SEPARATE_ROOM.etat.objects[nouvelle].layer === null && essais.SEPARATE_ROOM.etat.objects[nouvelle].properties.correction_contour.creee,
  `nouvelle pièce : identifiant suivant (${nouvelle}, après tous ceux de l'import : les numéros existants ne bougent pas), aucun calque du DXF`);
const moteurOk = CC.RESOLUTIONS.every((r) => Object.entries(essais[r].etat.objects).filter(([k, o]) => o.element_type === "ROOM" && (k === P3 || k === X || !EP.objects[k]))
  .every(([, o]) => { const c = G.construirePolygone(o.geometry.coordinates[0]); return c.ok && c.surface_m2 === o.area_m2 && o.geometry.coordinates.length === 1; }));
ok(moteurOk, "surfaces = moteur (construirePolygone sur le contour enregistré, à l'identique) ; pièces d'un seul tenant, sans trou");
ok(CC.RESOLUTIONS.every((r) => CH.chevauchementsPieces(essais[r].etat).length === 0 && blocageRecouvrement(essais[r].etat) === null),
  "après chaque correction : plus aucune paire qui se recouvre, blocage « pièces qui se chevauchent » levé dans la préparation");
const trace = essais.COMMON_TO_B.etat.objects[P3].properties.correction_contour;
ok(trace.surface_origine_m2 === A0 && trace.correction === "COMMON_TO_B" && pres(G.aire(G.intersection(poly(P3, essais.COMMON_TO_B.etat), poly(X, EP))), 0, 1e-4),
  "contour corrigé : surface d'origine (import) gardée dans la pièce ; le nouveau contour ne recouvre plus l'autre pièce");
const deux = ET.appliquerOperations(essais.COMMON_TO_B.etat, [op(P3, X, "COMMON_TO_A")], "n");
ok(!deux.ok && deux.erreur.code === "NO_OVERLAP", "paire déjà corrigée : refus « les deux pièces ne se recouvrent pas » (NO_OVERLAP)");

// ── 2. Versions, annulation, DXF intact ──────────────────────────────────────
const versions = [];
const v1 = ET.preparerImport(versions, { etat: EP, importId: "imp-1" });
versions.push(geler(v1.ligne));
const v2 = ET.preparerEdition(versions, 1, [op(P3, X, "SEPARATE_ROOM")], { niveauId: "n" });
ok(v2.ok && v2.ligne.origine === "USER_EDIT" && v2.ligne.version === 2 && v2.ligne.operations[0].op === "resolve_room_overlap" && v2.ligne.etat_parent === 1
  && ET.etatsIdentiques(v2.ligne.etat, essais.SEPARATE_ROOM.etat), "correction = nouvelle version (USER_EDIT, opération enregistrée, état précédent = import)");
versions.push(geler(v2.ligne));
ok(ET.peutAnnuler(versions), "correction annulable");
const v3 = ET.preparerAnnulation(versions, 2);
versions.push(geler(v3.ligne));
ok(v3.ok && v3.ligne.origine === "UNDO" && ET.etatsIdentiques(v3.ligne.etat, EP) && JSON.stringify(v3.ligne.etat) === JSON.stringify(EP),
  "« Annuler » : nouvelle version qui redonne EXACTEMENT le plan de l'import (même contenu, octet pour octet)");
const v4 = ET.preparerRetablissement(versions, 3);
versions.push(geler(v4.ligne));
ok(v4.ok && ET.etatsIdentiques(v4.ligne.etat, essais.SEPARATE_ROOM.etat), "« Rétablir » : la correction revient à l'identique");
ok(JSON.stringify(versions[0].etat) === JSON.stringify(EP) && versions[0].origine === "IMPORT" && versions.length === 4,
  "versions enregistrées jamais modifiées (gelées) : la version d'import, lue du DXF, reste intacte ; le fichier DXF n'est pas réécrit");
const conflit = ET.preparerEdition(versions, 2, [op(P3, X, "MERGE")], { niveauId: "n" });
ok(!conflit.ok && conflit.erreur.code === "VERSION_CONFLICT", "verrou optimiste : correction sur une version périmée refusée (VERSION_CONFLICT)");
const src = lire("src/Division/etat/correctionContours.mjs") + lire("src/Division/etat/operations.mjs");
ok(!/supabase|fetch\(|Date\.now|new Date|Math\.random|storage|dxf/i.test(src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "")),
  "opération pure : aucune base, aucun réseau, aucune horloge, aucun fichier DXF touché");

// ── 3. Pièce contenue, résultats refusés ─────────────────────────────────────
const bord = G.intersection(poly(P3, ETAT0), rect(5, 9.7, 100, 12)); // dans la pièce 3, jusqu'à son bord (fabriqué : le rectangle dépasse la pièce, l'intersection touche donc son contour)
const EC = geler(avecPiece(bord));
const cc = CR.correctionsPaire(EC, P3, X);
ok(cc.contenue === X && cc.options[0].cle === "COMMON_TO_B" && cc.options[0].libelle === "Retirer Pièce à définir 7 de Pièce à définir 3" && cc.options[0].apercu.ok,
  `pièce entièrement dans l'autre : proposé en premier « ${cc.options[0].libelle} » (${cc.options[0].apercu.pieces.map(CR.texteLigneApercu).join(" ; ")})`);
const vide = cc.options.find((o) => o.cle === "COMMON_TO_A");
ok(!vide.apercu.ok && vide.apercu.code === "CORRECTION_EMPTY" && /Pièce à définir 7 disparaîtrait entièrement/.test(vide.apercu.message),
  `résultat vide refusé : « ${vide.apercu.message} »`);
const ES = geler(avecPiece(rect(6.5, 7, 7.5, 8))); // au milieu de la pièce 3, sans toucher ses murs (fabriqué)
const cs = CR.correctionsPaire(ES, P3, X);
ok(cs.options[0].libelle === "Retirer Pièce à définir 7 de Pièce à définir 3" && !cs.options[0].apercu.ok && cs.options[0].apercu.code === "CORRECTION_HOLE"
  && /trou/.test(cs.options[0].apercu.message) && cs.options.find((o) => o.cle === "MERGE").apercu.ok,
  `pièce au milieu d'une autre : retrait refusé (trou) « ${cs.options[0].apercu.message} » ; « Réunir » reste possible`);
const EB = geler(avecPiece(rect(5, 8.5, 11, 9))); // bande qui traverse la pièce 3 et touche la pièce 1 (fabriqué)
const r = ET.appliquerOperations(EB, [op(P3, X, "COMMON_TO_B")], "n");
ok(!r.ok && r.erreur.code === "CORRECTION_SPLIT" && /plusieurs morceaux/.test(CR.correctionsPaire(EB, P3, X).options.find((o) => o.cle === "COMMON_TO_B").apercu.message),
  "résultat en plusieurs morceaux refusé (une pièce est d'un seul tenant), avec message clair");
const mur = Object.keys(ETAT0.objects).find((k) => ETAT0.objects[k].element_type === "WALL");
const refus = [
  [[op(P3, mur, "MERGE")], "NOT_A_ROOM"], [[op(P3, P3, "MERGE")], "BAD_OPERATION"], [[op(P3, X, "COUPER")], "BAD_RESOLUTION"],
  [[op(P1, "obj-0050", "MERGE")], "NO_OVERLAP"], [[{ op: "set_locked", stable_id: X, locked: true }, op(P3, X, "MERGE")], "LOCKED"],
  [[{ op: "resolve_room_overlap", room_a: P3, room_b: X }], "BAD_OPERATION"],
];
ok(refus.every(([ops, code]) => { const x = ET.appliquerOperations(EP, ops, "n"); return !x.ok && x.erreur.code === code; }),
  `refus du moteur d'édition, rien n'est appliqué : ${refus.map(([, c]) => c).join(", ")}`);

ok(/plusieurs morceaux séparés \(2 morceaux de \d+,\d\d m² et \d+,\d\d m²\)/.test(CR.correctionsPaire(EB, P3, X).options.find((o) => o.cle === "COMMON_TO_B").apercu.message),
  `morceaux significatifs : refus, avec leurs surfaces (« ${CR.correctionsPaire(EB, P3, X).options.find((o) => o.cle === "COMMON_TO_B").apercu.message} »)`);

// ── 3 bis. Éclats de tracé : pièces presque superposées (décalage de quelques cm) ──
ok(CC.ECLAT_SURFACE_MAX_M2 === 0.5 && CC.ECLAT_LARGEUR_MAX_M === 0.1 && CC.PART_PRESQUE_CONTENUE === 0.95,
  "seuils : éclat = moins de 0,5 m² ou moins de 10 cm de large ; « presque entièrement » = au moins 95 % de la pièce");
const anneau = (pts) => { const r = G.construirePolygone(pts); assert.ok(r.ok); return r; };
/** Plan fabriqué à deux pièces seulement (exemple issu des tests, données fictives). */
function deuxPieces(ga, gb) {
  const piece = (pts) => { const r = anneau(pts); return { ...structuredClone(ETAT0.objects[P3]), geometry: { type: "Polygon", coordinates: [pts] }, area_m2: r.surface_m2, label_point: G.pointInterieur(r.polygone) }; };
  return geler({ objects: { "obj-0001": piece(ga), "obj-0002": piece(gb) }, constraints: {} });
}
// A : 10 × 6 m. B : relevé de la moitié gauche + bande du bas, dessiné 4 cm au-delà des murs de A,
// avec un bord du haut un peu de travers (3,5 cm sous le mur sur moins d'un mètre).
const GA = [[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]];
const GB = [[-0.04, -0.04], [10.04, -0.04], [10.04, 3], [5, 3], [5, 6.05], [4, 6.05], [3, 5.96], [2, 6.05], [-0.04, 6.05], [-0.04, -0.04]];
const ED = deuxPieces(GA, GB);
const cd = CR.correctionsPaire(ED, "obj-0001", "obj-0002");
const retirer = cd.options[0];
ok(cd.contenue === "obj-0002" && retirer.cle === "COMMON_TO_B" && retirer.libelle === "Retirer Pièce à définir 2 de Pièce à définir 1"
  && /^Pièce à définir 2 est presque entièrement dans Pièce à définir 1 \(9[5-9] %\)/.test(retirer.detail) && cd.part_contenue >= 0.95 && cd.part_contenue < 1,
  `presque superposées : « ${retirer.libelle} » proposé en premier — « ${retirer.detail} »`);
const pA = retirer.apercu.ok && retirer.apercu.pieces.find((p) => p.id === "obj-0001");
ok(retirer.apercu.ok && retirer.apercu.eclats?.nombre === 1 && retirer.apercu.eclats.surface_m2 > 0.01 && retirer.apercu.eclats.surface_m2 < 0.05
  && /^1 petit éclat de tracé retiré \(0,0\d m² au total\)/.test(retirer.apercu.texteEclats) && pA.eclats?.nombre === 1,
  `éclat retiré ET annoncé dans l'aperçu : « ${retirer.apercu.texteEclats} »`);
const rD = ET.appliquerOperations(ED, retirer.operations, "n");
const cA = G.construirePolygone(rD.etat.objects["obj-0001"].geometry.coordinates[0]);
ok(rD.ok && ET.etatsIdentiques(rD.etat, retirer.apercu.etat) && cA.ok && cA.surface_m2 === rD.etat.objects["obj-0001"].area_m2
  && rD.etat.objects["obj-0001"].geometry.coordinates.length === 1 && pres(rD.etat.objects["obj-0001"].area_m2, 15, 1e-6)
  && rD.etat.objects["obj-0001"].properties.correction_contour.eclats_retires.nombre === 1 && CH.chevauchementsPieces(rD.etat).length === 0,
  `après « Confirmer » : Pièce à définir 1 = ${rD.etat.objects["obj-0001"].area_m2.toFixed(2)} m² (surface du moteur, un seul tenant), éclat gardé dans la trace, plus aucun recouvrement`);
ok(/1 petit éclat de tracé retiré \(0,0\d m² au total\)\.$/.test(CR.texteCorrectionAppliquee(retirer)) && /éclat de tracé retiré/.test(CR.texteCorrectionContour(rD.etat.objects["obj-0001"])),
  `message et fiche : « ${CR.texteCorrectionAppliquee(retirer)} » ; « ${CR.texteCorrectionContour(rD.etat.objects["obj-0001"])} »`);
const resteB = cd.options.find((o) => o.cle === "COMMON_TO_A");
ok(!resteB.apercu.ok && resteB.apercu.code === "CORRECTION_SPLIT",
  `B réduite à ses bandes de 4 cm le long des murs (que des éclats, aucun morceau principal) : refus, rien n'est retiré en silence (« ${resteB.apercu.message} »)`);
ok(!CC.estEclat([[[0, 0], [2, 0], [2, 0.3], [0, 0.3], [0, 0]]], 0.6) && CC.estEclat([[[0, 0], [20, 0], [20, 0.08], [0, 0.08], [0, 0]]], 1.6)
  && CC.estEclat([[[0, 0], [0.6, 0], [0.6, 0.6], [0, 0.6], [0, 0]]], 0.36),
  "éclat : bande de 8 cm sur 20 m (1,6 m²) oui ; carré de 0,36 m² oui ; morceau de 2 m × 30 cm (0,6 m²) non");
const EM = deuxPieces(GA, [[-0.04, -0.04], [6, -0.04], [6, 6.04], [-0.04, 6.04], [-0.04, -0.04]].map(([x, y]) => [x - 0.6, y]));
const cm = CR.correctionsPaire(EM, "obj-0001", "obj-0002");
ok(cm.contenue === null && cm.options[0].cle === "COMMON_TO_A",
  `pièce à ${Math.round(CC.partDans(poly("obj-0002", EM), poly("obj-0001", EM)) * 100)} % dans l'autre (sous le seuil de 95 %) : pas de « Retirer », ordre habituel`);

// ── 4. Plus de deux pièces : paire par paire ─────────────────────────────────
const pb = CH.chevauchementsPieces(EB);
const cb = CR.correctionsPaire(EB, P1, X);
const pa = cb.options.find((o) => o.cle === "COMMON_TO_A");
ok(pb.length === 2 && pa.apercu.ok && pa.apercu.recouvrementsRestants.length === 1 && pa.apercu.recouvrementsRestants[0].a === P3,
  `trois pièces : ${pb.length} paires ; corriger la première laisse l'autre paire à corriger ensuite (signalée dans l'aperçu)`);

// ── 5. Écran ─────────────────────────────────────────────────────────────────
const cp = CR.correctionsPaire(EP, P3, X);
ok(cp.titre === `Pièce à définir 3 et Pièce à définir 7 se recouvrent sur ${CR.environ(commune)}` && CR.environ(commune) === "environ 4,6 m²" && cp.options.map((o) => o.cle).join() === "COMMON_TO_A,COMMON_TO_B,SEPARATE_ROOM,MERGE,PAS_PIECE_A,PAS_PIECE_B"
  && cp.options.map((o) => o.libelle).join(" | ") === "La zone commune appartient à Pièce à définir 3 | La zone commune appartient à Pièce à définir 7 | En faire une pièce à part | Réunir les deux pièces | Pièce à définir 3 n'est pas une pièce | Pièce à définir 7 n'est pas une pièce",
  `corrections proposées : ${cp.options.map((o) => `« ${o.libelle} »`).join(", ")}`);
ok(cp.options.filter((o) => o.operations[0].op === "resolve_room_overlap").every((o) => ET.etatsIdentiques(o.apercu.etat, essais[o.cle].etat))
  && cp.options.find((o) => o.cle === "PAS_PIECE_A").operations[0].op === "classify" && JSON.stringify(EP) === JSON.stringify(avecPiece(rect(8, 7, 12.5, 9))),
  "aperçu = exactement ce que « Confirmer » écrit (même opération, même état) ; « n'est pas une pièce » = classify existant ; plan non touché par l'aperçu");
const sep = cp.options.find((o) => o.cle === "SEPARATE_ROOM");
ok(sep.apercu.pieces.map((p) => p.role).join() === "reduite,reduite,nouvelle" && sep.apercu.pieces[2].nom === "Pièce à définir 8"
  && /^Correction appliquée \(En faire une pièce à part\) : Pièce à définir 3 : 23,50 m² → \d+,\d\d m² ; Pièce à définir 7 : \d+,\d\d m² → \d+,\d\d m² ; Pièce à définir 8 \(nouvelle pièce\) : \d+,\d\d m²\.$/.test(CR.texteCorrectionAppliquee(sep)),
  `aperçu et message : « ${CR.texteCorrectionAppliquee(sep)} »`);
const SRC = (f) => lire(`${E}/${f}`);
const VP = SRC("plan/VuePlan.jsx"), PP = SRC("plan/PanneauPlan.jsx"), FE = SRC("plan/FicheElement.jsx"), CRJ = SRC("plan/CorrectionRecouvrement.jsx");
ok(/pairesRecouvrement\(etat\)/.test(VP) && /data-plan-v2-recouvrements=/.test(VP) && /\{ACTION_CHEVAUCHEMENT\.libelle\}/.test(VP) && /bandeau=\{bandeau \|\| signalement\}/.test(VP),
  "dès l'import : l'onglet Plan signale les pièces qui se recouvrent, avec le même bouton que la barre (« Voir les pièces qui se recouvrent »)");
ok(/setCorrection\(paires\.find\(\(p\) => ids\.includes\(p\.a\) && ids\.includes\(p\.b\)\) \|\| null\)/.test(VP) && /recouvrementsPiece\(paires, choisi\.id\)/.test(VP)
  && /Corriger le recouvrement/.test(FE) && /<CoucheCorrection vue=\{vue\} pieces=\{apercu\}\/>/.test(VP),
  "corrections ouvertes depuis le blocage (barre d'avancement) et depuis la fiche de chacune des deux pièces ; aperçu dessiné sur le plan");
ok(/data-plan-v2-correction-confirmer=""[^>]*disabled=\{!ap\?\.ok \|\| occupe\}/.test(CRJ) && /data-plan-v2-correction-refus/.test(CRJ)
  && /action: "edition", operations: option\.operations/.test(PP) && /action: "annuler"/.test(PP) && /Annuler la correction/.test(PP),
  "« Confirmer » seulement si la correction est possible ; enregistrée comme une édition du plan ; « Annuler la correction » juste après");
ok(BA.ACTION_CHEVAUCHEMENT.aide.startsWith("Corrigez-les ici, sans retoucher iMapper ni le DXF"), `aide du blocage : « ${BA.ACTION_CHEVAUCHEMENT.aide} »`);
ok(CR.texteCorrectionContour(essais.COMMON_TO_B.etat.objects[P3]) === "modifié dans l'application (surface à l'import : 23,50 m²)"
  && /créée dans l'application/.test(CR.texteCorrectionContour(essais.SEPARATE_ROOM.etat.objects[nouvelle])), "fiche : contour modifié / pièce créée dans l'application, dit tel quel");

// ── 6. PDF iMapper ───────────────────────────────────────────────────────────
const arr = (v) => Math.round(v * 100) / 100;
const fiche = { pdf: { nom: "fictif.pdf" }, pieces: Object.entries(EP.objects).filter(([, o]) => o.element_type === "ROOM")
  .map(([, o], i) => ({ num: i + 1, aire_m2: arr(o.area_m2), photos: [{ num: 1, chemin: `p${i + 1}.jpg` }], murs: [] })) };
const avant = PDF.rapprocherPdfPlan(EP, fiche);
ok(avant.lignes.every((l) => l.statut === "retrouvee") && avant.noms[P3] === "Pièce 3" && avant.noms[X] === "Pièce 7", "PDF fictif : 7 pièces retrouvées avant correction (Pièce 3, Pièce 7)");
const apS = PDF.rapprocherPdfPlan(essais.SEPARATE_ROOM.etat, fiche);
const l3 = apS.lignes.find((l) => l.pieceId === P3);
ok(l3.statut === "modifiee" && apS.noms[P3] === "Pièce 3" && apS.parPiece[P3] && /contour modifié dans l'application/.test(l3.texte) && !apS.alertes.length
  && apS.sansPdf.length === 1 && apS.sansPdf[0].creee && /créée dans l'application/.test(PDF.resumeRapprochement(apS)),
  `PDF après correction : « ${l3.texte} » ; nom et photos gardés ; pièce créée non signalée comme erreur d'import (« ${PDF.resumeRapprochement(apS)} »)`);
const apM = PDF.rapprocherPdfPlan(essais.MERGE.etat, fiche);
ok(apM.lignes.find((l) => l.num === 7).statut === "modifiee" && /réunie à « Pièce 3 »/.test(apM.lignes.find((l) => l.num === 7).texte) && !apM.alertes.length,
  `PDF après « Réunir » : « ${apM.lignes.find((l) => l.num === 7).texte} »`);
ok(/modifiee: \["info", "modifiée dans l'application"\]/.test(SRC("plan/BlocPdfImapper.jsx")), "bloc « PDF iMapper » : pastille « modifiée dans l'application »");

// ── 7. Assistant ─────────────────────────────────────────────────────────────
const args = { operations: [op(P3, X, "SEPARATE_ROOM")], rationale: "Zone commune relevée deux fois." };
ok(P.OPERATIONS_PROPOSABLES.includes("resolve_room_overlap") && P.validerArguments("propose_plan_operations", args).ok
  && !P.validerArguments("propose_plan_operations", { operations: [{ ...op(P3, X, "SEPARATE_ROOM"), geometry: rect(0, 0, 1, 1) }] }).ok
  && !P.validerArguments("propose_plan_operations", { operations: [op(P3, X, "COUPER")] }).ok,
  "assistant : la correction est proposable (deux pièces + une correction, aucun champ de géométrie admis)");
const prop = O.proposerOperationsPlan({ args, niveaux: [{ id: "n", libelle: "RDC" }], ui: { level_id: "n" }, version: { version: 1, etat: EP } });
ok(prop.type === "plan_operations" && prop.apercu.changes.length === 3 && prop.apercu.changes[2].element === "Pièce à définir 8 · nouvelle pièce"
  && /calculés par l'application/.test(prop.apercu.effect) && JSON.stringify(EP) === JSON.stringify(avecPiece(rect(8, 7, 12.5, 9))),
  `assistant : proposition en attente de confirmation, aperçu « ${prop.apercu.changes.map((c) => `${c.element} ${c.before_text} → ${c.after_text}`).join(" ; ")} », plan non modifié`);
const REF = JSON.parse(lire("tests/division/assistant/references-assistant.json"));
const ecarts = REF.arguments.filter((a) => P.validerArguments(a.outil, a.arguments).ok !== a.accepte);
ok(ecarts.length === 1 && !JSON.stringify(REF).includes("resolve_room_overlap") && P.VERSION_SYSTEME === "division-assistant-2026.12-2" && !/resolve_room_overlap/.test(P.SYSTEME),
  "réponses de référence de l'assistant inchangées (mêmes arguments acceptés / refusés) ; instruction système inchangée, seul le catalogue de l'outil s'enrichit");

// ── 8. Découpe inchangée, modules purs, journal, workflow ────────────────────
const refs = readdirSync(join(racine, "tests/division"), { recursive: true }).filter((f) => /\.json$/.test(f));
ok(refs.length > 5 && refs.every((f) => !lire(`tests/division/${f}`).includes("resolve_room_overlap")),
  `${refs.length} fichiers de réponses de référence (tests/division) : aucun ne change (comparaisons faites par les vérifications du moteur)`);
const GEN = ["generateur/preparation.mjs", "generateur/moteur.mjs"].map((f) => lire(`src/Division/${f}`)).join("");
ok(!/correction_contour|resolve_room_overlap/.test(GEN), "générateur de découpe et préparation non touchés");
for (const f of ["src/Division/etat/correctionContours.mjs", `${E}/plan/correctionsRecouvrement.mjs`]) {
  const s = lire(f).replace(/\/\/[^\n]*/g, "");
  ok(!/supabase|Date\.now|new Date|Math\.random|window\.|document\./.test(s), `${f} : module pur`);
}
ok(lire(`${E}/plan/correctionsRecouvrement.js`).trim() === 'export * from "./correctionsRecouvrement.mjs";', "façade correctionsRecouvrement.js");
ok(!/geometrie\//.test(lire(`${E}/plan/correctionsRecouvrement.mjs`)), "aucun calcul de contour dans les écrans (fait par l'opération)");
for (const f of ["plan/VuePlan.jsx", "plan/PanneauPlan.jsx", "plan/FicheElement.jsx", "plan/CorrectionRecouvrement.jsx", "plan/CoucheCorrection.jsx"]) {
  const n = SRC(f).split("\n").length;
  ok(n <= 250, `${f} : ${n} lignes (composant court)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-17" && /se recouvrent/i.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /iMapper/.test(j.quoi) && /Annuler la correction/.test(j.comment), "journal des mises à jour : entrée du 17/12/2026");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-chevauchements-correction\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-chevauchements-correction\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`\nverif-plan-chevauchements-correction : OK (${nb} contrôles)`);
