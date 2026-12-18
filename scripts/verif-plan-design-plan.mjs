#!/usr/bin/env node
// Vérifie le plan allégé de Profero Plan (projet design-profero-plan, tâche 8,
// constats E2, E3, E4, B5 et D4 de l'audit : 13 cases de calques sous chaque
// plan, abréviations non expliquées, cadre blanc en thème sombre, défilement
// imbriqué, outil abstrait « point / ligne / zone » à choisir avant de dire ce
// qu'on place).
//
//   node scripts/verif-plan-design-plan.mjs
//
//   1. calques repliés : bouton « Calques » (panneau fermé par défaut), seuls les
//      calques utiles affichés par défaut, calques masqués non vides comptés dans
//      la légende (rien ne disparaît sans le dire) ;
//   2. légende courte toujours visible : Identifié / Proposé, à confirmer / Inconnu ;
//   3. abréviations du plan des contraintes (EU, PI, COUL…) traduites par la table
//      de libellés (vocabulaire.mjs) sous le plan ;
//   4. fond sombre en thème sombre : filtre d'affichage sur le cadre et les
//      miniatures, fond réellement sombre, contraste des traits (≥ 3:1) et des
//      textes (≥ 4,5:1) mesuré sur la couleur réellement affichée ; thème clair
//      inchangé ; couleurs de DESSIN inchangées (même endroit, même sens) ;
//   5. « Que voulez-vous placer ? » : choix en mots de chantier, liste complète des
//      types du référentiel qui se dessinent, outil choisi automatiquement ; chute
//      EU/EV en 2 clics, avec la MÊME opération que la réponse de référence ;
//   6. plus de défilement imbriqué : hauteur du plan adaptée à la fenêtre, panneau
//      de droite des contraintes sans zone qui défile ; recadrage automatique quand
//      la largeur du plan change (panneau latéral ouvert ou fermé) ;
//   7. modules purs, composants courts, journal des MAJ, étape du workflow.
//
// Node pur, aucune base, aucun réseau. Données des tests (fictives).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };
const f2 = (x) => x.toFixed(2).replace(".", ",");

const E = "src/Division/ecrans";
const AP = await charger(`${E}/plan/affichagePlan.mjs`);
const C = await charger(`${E}/couleursPlan.mjs`);
const V = await charger(`${E}/vocabulaire.mjs`);
const P = await charger(`${E}/contraintes/placer.mjs`);
const OS = await charger("src/Division/contraintes/outilsSaisie.mjs");
const { TYPES, BY_TYPE } = await charger("src/Division/regles/catalogue.mjs");
const PK = lire(`${E}/plan/PlanKonva.jsx`);
const CQ = lire(`${E}/plan/Calques.jsx`);
const PS = lire(`${E}/contraintes/PlanSaisie.jsx`);
const EC = lire(`${E}/contraintes/EcranContraintes.jsx`);
const QP = lire(`${E}/contraintes/QuePlacer.jsx`);
const PV = lire(`${E}/modeB/PlanVariante.jsx`);
const VP = lire(`${E}/plan/useVuePlan.js`);

// ── 1. Calques repliés ───────────────────────────────────────────────────────
const UTILES = ["enveloppe", "pieces", "murs", "ouvertures", "contours"];
ok(JSON.stringify([...AP.visibiliteParDefaut()].sort()) === JSON.stringify([...UTILES].sort()) && AP.CALQUES.length === 10,
  `par défaut, seuls les calques utiles sont affichés (${UTILES.join(", ")}) ; ${AP.CALQUES.length - UTILES.length} autres à un clic`);
ok(!/CATEGORIES_CALQUES|type="checkbox"/.test(PK) && /<BoutonCalques /.test(PK) && /<LegendeCourte /.test(PK),
  "PlanKonva : plus de cases sous le plan ; bouton « Calques » dans la barre d'outils, légende courte dessous");
ok(/const \[ouvert, setOuvert\] = useState\(false\)/.test(CQ) && /\{ouvert && \(/.test(CQ) && /Calques \(\{affiches\}\/\{CALQUES\.length\}\)/.test(CQ)
  && /data-plan-v2-calque=\{c\.cle\}/.test(CQ) && /Calques utiles seulement/.test(CQ),
  "bouton « Calques (n/10) » : panneau fermé par défaut, cases par catégorie avec leur nombre d'éléments, retour aux calques utiles");
const parCalque = { pieces: 3, murs: 12, annotations: 7, autres: 40, releve: 0 };
const masques = AP.calquesMasques(AP.visibiliteParDefaut(), parCalque);
ok(JSON.stringify(masques) === JSON.stringify([{ cle: "annotations", libelle: "Textes et cotes", nombre: 7 }, { cle: "autres", libelle: "Autres traits", nombre: 40 }]),
  "calques masqués non vides comptés (Textes et cotes 7, Autres traits 40) ; un calque vide n'est pas cité");
ok(/data-plan-v2-calques-masques=\{total\}/.test(CQ) && /Masqués : /.test(CQ) && /total > 0 &&/.test(CQ),
  "légende : « Masqués : … (n) » dès qu'un calque masqué contient des éléments (rien ne disparaît sans le dire)");

// ── 2. Légende courte ────────────────────────────────────────────────────────
ok(JSON.stringify(Object.values(AP.STYLE_CLASSIFICATION).map((s) => s.libelle)) === JSON.stringify(["Identifié", "Proposé, à confirmer", "Inconnu"]),
  "légende courte : Identifié / Proposé, à confirmer / Inconnu");
ok(/export function LegendeCourte/.test(CQ) && /Object\.entries\(STYLE_CLASSIFICATION\)\.map/.test(CQ) && !/ouvert/.test(CQ.slice(CQ.indexOf("export function LegendeCourte"))),
  "légende courte toujours visible (hors du panneau replié), une seule ligne de trois traits");

// ── 3. Abréviations traduites ────────────────────────────────────────────────
const pt = { type: "Point", coordinates: [1, 1] }, li = { type: "LineString", coordinates: [[0, 0], [1, 0]] };
const zo = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
const leg = V.legendeSymboles([{ type: "CORRIDOR", geometry: zo }, { type: "SOIL_STACK", geometry: pt }, { type: "INTERIOR_DOOR", geometry: li },
  { type: "INTERIOR_DOOR", geometry: li }, { type: "ENTRANCE", geometry: pt }, { type: "CEILING_HEIGHT", geometry: null }]);
ok(JSON.stringify(leg.map((x) => `${x.symbole}=${x.libelle} (${x.nombre})`)) === JSON.stringify([
  "EU=Colonne d'évacuation EU/EV (1)", "ENT=Entrée (1)", "PAS=Passage existant entre pièces (2)", "COUL=Couloir (1)"]),
  `abréviations du plan expliquées : ${leg.map((x) => `${x.symbole} = ${x.libelle}`).join(" ; ")} (contrainte sans dessin non citée)`);
ok(TYPES.every((t) => t.label && t.symbol && V.legendeSymboles([{ type: t.type, geometry: pt }])[0].libelle === (V.TYPES_RENOMMES[t.type]?.libelle ?? t.label)),
  `chacun des ${TYPES.length} symboles du référentiel a son libellé en clair`);
ok(V.legendeSymboles([{ type: "TYPE_INCONNU", geometry: pt }])[0].symbole === "TYPE_INCONNU", "type inconnu du référentiel : code gardé visible, jamais masqué");
ok(/<LegendeSymboles T=\{T\} contraintes=\{dessinees\}\/>/.test(PS) && /legendeSymboles\(contraintes\)/.test(QP) && /non confirmée/.test(QP),
  "légende des abréviations sous le plan des contraintes (table vocabulaire.mjs), « ? » expliqué");

// ── 4. Fond sombre en thème sombre ───────────────────────────────────────────
const T_SOMBRE = { bg: "#1e2128" }, T_CLAIR = { bg: "#f7f7f7" };
const D = C.DESSIN;
const clair = C.fondPlan(T_CLAIR), sombre = C.fondPlan(T_SOMBRE);
ok(clair.filtre === "none" && clair.fond === D.fond && clair.grille === D.grille && clair.axe === D.axe && clair.apercu === D.fondApercu,
  "thème clair : plan inchangé (fond blanc, grille et axes d'avant, aucun filtre)");
ok(sombre.filtre === C.FILTRE_PLAN_SOMBRE && C.FILTRE_PLAN_SOMBRE === "invert(1) hue-rotate(180deg)", "thème sombre : filtre d'affichage sur le cadre du plan");
ok(C.couleurAffichee("#ffffff", "sombre") === "#000000" && C.couleurAffichee("#808080", "sombre") === "#7f7f7f" && C.couleurAffichee("#1d4ed8", "clair") === "#1d4ed8",
  "couleur affichée : blanc → noir, gris → gris, thème clair → couleur d'origine");
const fondVu = C.couleurAffichee(sombre.fond, "sombre"), apercuVu = C.couleurAffichee(sombre.apercu, "sombre");
ok(C.luminance(fondVu) < 0.02 && C.luminance(apercuVu) < 0.02, `fond du plan et des miniatures réellement sombres (${fondVu}, ${apercuVu}) : plus d'aplat blanc`);
const grilleVue = C.contraste(C.couleurAffichee(sombre.grille, "sombre"), fondVu), axeVu = C.contraste(C.couleurAffichee(sombre.axe, "sombre"), fondVu);
ok(grilleVue >= 1.15 && grilleVue < axeVu && axeVu < 3, `grille discrète mais visible (${f2(grilleVue)}:1), axes un peu plus marqués (${f2(axeVu)}:1)`);
const textes = { "étiquettes des pièces": D.etiquette, "étiquettes secondaires (cotes, noms)": D.etiquetteSecondaire, "barre d'échelle": D.echelle };
const traits = {
  ...Object.fromEntries(Object.entries(D.element).map(([k, v]) => [`élément ${k}`, v])),
  ...Object.fromEntries(D.lots.map((v, i) => [`lot ${i + 1}`, v])),
  sélection: D.selection, mesure: D.mesure, cloison: D.cloison, "nuage de relevé": D.nuageReleve,
  ...Object.fromEntries(Object.entries(OS.STYLE_CATEGORIE).map(([k, v]) => [`contrainte ${k}`, v.couleur])),
  ...Object.fromEntries(Object.entries(D.confirmation).map(([k, v]) => [`équipement ${k}`, v])),
};
const mesure = (dict) => Object.entries(dict).map(([k, v]) => [k, C.contraste(C.couleurAffichee(v, "sombre"), fondVu)]);
const mt = mesure(textes), mtr = mesure(traits);
const minT = Math.min(...mt.map((m) => m[1])), minTr = Math.min(...mtr.map((m) => m[1]));
ok(minT >= 4.5, `sombre : textes du plan lisibles, contraste ≥ 4,5:1 (minimum ${f2(minT)}:1 — ${mt.map(([k, v]) => `${k} ${f2(v)}`).join(", ")})`);
ok(minTr >= 3, `sombre : traits du plan visibles, contraste ≥ 3:1 (minimum ${f2(minTr)}:1 sur ${mtr.length} couleurs : ${mtr.filter(([, v]) => v < 5).map(([k, v]) => `${k} ${f2(v)}`).join(", ") || "toutes ≥ 5:1"})`);
// Sens conservé : la teinte reste la même famille (le bleu reste bleu, l'orange reste orange…).
const teinte = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); const M = Math.max(r, g, b), m = Math.min(r, g, b);
  if (M === m) return null; const d = M - m; const t = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return (t * 60 + 360) % 360; };
const ecartTeinte = (a, b) => { const d = Math.abs(teinte(a) - teinte(b)); return Math.min(d, 360 - d); };
const colores = [...Object.values(D.element), ...D.lots, D.selection, D.cloison].filter((c) => { const t = teinte(c); return t !== null && C.luminance(c) < 0.5; });
const pire = Math.max(...colores.map((c) => ecartTeinte(c, C.couleurAffichee(c, "sombre"))));
ok(pire <= 30, `couleurs de dessin : même teinte après le filtre (écart maximal ${Math.round(pire)}° sur ${colores.length} couleurs) — un mur reste gris, une fenêtre bleue, une porte orange`);
for (const [nom, src] of [["PlanKonva", PK], ["PlanSaisie", PS], ["PlanVariante", PV]]) {
  ok(/const fond = fondPlan\(T\)/.test(src) && /background: fond\.fond, filter: fond\.filtre/.test(src) && /fond\.grille/.test(src) && !/DESSIN\.(fond|grille|axe)\b/.test(src),
    `${nom} : fond, grille et filtre du thème (plus de cadre blanc en sombre)`);
}
for (const f of ["decoupes/CarteScenario.jsx", "modeB/BlocModeB.jsx"]) {
  ok(/background: VAR\.plan\.apercu, filter: VAR\.plan\.filtre/.test(lire(`${E}/${f}`)) && !/DESSIN\.fondApercu/.test(lire(`${E}/${f}`)), `${f} : miniatures sur fond sombre en thème sombre`);
}
const vs = C.variablesCss(T_SOMBRE), vc = C.variablesCss(T_CLAIR);
ok(vs["--pp-plan-filtre"] === C.FILTRE_PLAN_SOMBRE && vc["--pp-plan-filtre"] === "none" && vc["--pp-plan-apercu"] === D.fondApercu,
  "variables CSS de la page : filtre et fond des miniatures selon le thème");
ok(D.fond === "#ffffff" && D.element.WALL === "#1f2937" && D.lots[0] === "#2563eb" && D.selection === "#d6246e",
  "couleurs de dessin (DESSIN) inchangées et toujours regroupées dans couleursPlan.mjs");

// ── 5. « Que voulez-vous placer ? » ──────────────────────────────────────────
const dessinables = TYPES.filter((t) => t.geometries.length);
const liste = P.typesAPlacer().flatMap((g) => g.types.map((t) => t.type));
ok(liste.length === dessinables.length && dessinables.every((t) => liste.includes(t.type)),
  `liste « Autre… » = les ${dessinables.length} types de contrainte du référentiel qui se dessinent, rangés par catégorie (${P.typesAPlacer().map((g) => g.libelle).join(", ")})`);
ok(V.CHOIX_PLACER.every((c) => c.cle === P.MUR_PORTEUR || BY_TYPE[c.cle]) && V.CHOIX_PLACER.length >= 8,
  `choix directs en mots de chantier : ${V.CHOIX_PLACER.map((c) => c.libelle).join(", ")}`);
ok(P.outilPourChoix("SOIL_STACK") === "point" && P.outilPourChoix("INTERIOR_DOOR") === "line" && P.outilPourChoix("FORBIDDEN_ZONE") === "polygon"
  && P.outilPourChoix(P.MUR_PORTEUR) === "mur" && JSON.stringify(P.outilsPourChoix("ENTRANCE")) === JSON.stringify(["point", "line"]),
  "outil choisi automatiquement : chute → point, porte → ligne, zone interdite → zone, mur porteur → désigner un mur ; entrée : point ou ligne au choix");
ok(dessinables.every((t) => P.outilsPourChoix(t.type).length === t.geometries.length && P.outilsPourChoix(t.type).every((o) => OS.GEOMETRIE_OUTIL[o] && t.geometries.includes(OS.GEOMETRIE_OUTIL[o]))),
  "chaque type : uniquement les dessins admis par le référentiel");
const REF = JSON.parse(lire("tests/division/contraintes/cas-contraintes.json"));
const etapes = REF.scenarios.flatMap((s) => s.etapes || []).filter((e) => ["point", "line", "polygon"].includes(e.outil?.outil));
const acceptees = etapes.filter((e) => !e.erreur), refusees = etapes.filter((e) => e.erreur);
ok(acceptees.length > 0 && acceptees.every((e) => P.outilsPourChoix(e.outil.type).includes(e.outil.outil)),
  `les ${acceptees.length} saisies acceptées des réponses de référence restent atteignables par « Que voulez-vous placer ? »`);
ok(refusees.every((e) => !P.outilsPourChoix(e.outil.type).includes(e.outil.outil)),
  `les ${refusees.length} saisies refusées par Profero Plan (ex. chute EU/EV tracée en ligne) ne peuvent plus être tentées : le dessin vient du type choisi`);
const chute = etapes.find((e) => e.outil.type === "SOIL_STACK" && e.outil.outil === "point");
const opNouvelle = OS.operationOutil({ outil: P.outilPourChoix("SOIL_STACK"), type: "SOIL_STACK", clics: chute.outil.clics });
const trie = (x) => (Array.isArray(x) ? x.map(trie) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, trie(x[k])])) : x);
ok(chute.operations.length === 1 && JSON.stringify(trie(opNouvelle)) === JSON.stringify(trie(chute.operations[0])),
  `chute EU/EV : même opération que la référence (${JSON.stringify(opNouvelle)})`);
ok(P.clicsPourPoser("SOIL_STACK") === 2 && V.CHOIX_PLACER.filter((c) => ["point", "mur"].includes(P.outilPourChoix(c.cle))).every((c) => P.clicsPourPoser(c.cle) === 2),
  "chute EU/EV en 2 clics (« Chute EU/EV », puis le plan) ; de même arrivée d'eau, compteur, entrée, mur porteur");
ok(/const \[ouvert, setOuvert\] = useState\(true\)/.test(QP) && /const directs = etroit \? CHOIX_TELEPHONE : CHOIX_PLACER;/.test(QP) && /directs\.map/.test(QP) && /data-plan-v2-placer=\{c\.cle\}/.test(QP) && /<option value="">Autre…<\/option>/.test(QP),
  "« Que voulez-vous placer ? » ouvert par défaut : choix directs en un clic, « Autre… » pour la liste complète");
ok(/<QuePlacer /.test(EC) && !/LISTE_OUTILS|typesPourOutil|aria-label="Type de contrainte"/.test(EC) && /\["select", "measure"\]\.map/.test(EC)
  && /etroit \? outilTelephone\(c\) : outilPourChoix\(c\)/.test(EC) && /setOutil\(c \? outilDe\(c\)/.test(EC) && /opAjout\(choix, g\)/.test(EC),
  "écran Contraintes : plus d'outil abstrait « Point / Ligne / Zone » ni de liste de types ; le choix règle l'outil (Sélection et Mesure restent)");
ok(/opNatureMur\(id, "BEARING"\)/.test(EC) && /element_type === "WALL"/.test(EC) && /Aucun mur à cet endroit/.test(EC) && /outil === "mur"\) \{ onDesigner/.test(PS),
  "« Mur porteur » : clic sur un mur → même opération que le bouton « Porteur » de la fiche ; ailleurs, message (rien d'écrit)");

// ── 6. Défilement, hauteur, recadrage ────────────────────────────────────────
ok(!/maxHeight|overflow: "auto"/.test(EC) && /data-plan-v2-panneau-droite/.test(EC), "Contraintes : panneau de droite sans hauteur maximale ni zone qui défile dans la page");
ok(AP.hauteurPlanEcran(900) === 558 && AP.hauteurPlanEcran(400) === 320 && AP.hauteurPlanEcran(1600) === 640 && AP.hauteurPlanEcran(undefined) === 520,
  "hauteur du plan adaptée à la fenêtre : 558 px pour 900 px d'écran, entre 320 et 640 px");
ok([PK, PS, PV].every((s) => /useHauteurPlan\(hauteurImposee\)/.test(s) && /useVuePlan\(\{ boite, hauteur, objets, cleCadrage/.test(s)),
  "plan d'un niveau, des contraintes et du redécoupage : même vue (hauteur fixe adaptée, cadrage)");
ok(/Math\.abs\(c\.w - taille\.w\) < SEUIL_RECADRAGE_PX/.test(VP) && /setVue\(cadrer\(cible, taille\.w, taille\.h\)\)/.test(VP) && AP.SEUIL_RECADRAGE_PX === 24
  && /new ResizeObserver/.test(VP),
  "panneau latéral ouvert ou fermé : la largeur du plan change → « Ajuster à l'écran » automatique (seuil 24 px)");
ok(!/hauteur=\{5\d0\}/.test(lire(`${E}/releve/EquipementsPlan.jsx`)), "relevé technique : le plan des équipements suit la même hauteur adaptée");

// ── 7. Modules purs, tailles, journal, workflow ──────────────────────────────
ok(!/supabase|Date\.now|new Date|Math\.random/.test(lire(`${E}/contraintes/placer.mjs`)) && lire(`${E}/contraintes/placer.js`).trim() === 'export * from "./placer.mjs";',
  "placer.mjs : module pur, façade placer.js");
for (const f of ["plan/PlanKonva.jsx", "plan/Calques.jsx", "plan/useVuePlan.js", "contraintes/PlanSaisie.jsx", "contraintes/EcranContraintes.jsx",
  "contraintes/QuePlacer.jsx", "modeB/PlanVariante.jsx"]) {
  const n = lire(`${E}/${f}`).split("\n").length;
  ok(n <= 250, `${f} : ${n} lignes (composant court, ≤ 250)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /plan plus léger/i.test(x.titre));
ok(j && /Que voulez-vous placer/.test(j.comment) && /Calques/.test(j.quoi) && j.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : entrée du 16/12/2026 (plan allégé)");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-design-plan\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-design-plan\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`verif-plan-design-plan : OK (${nb} contrôles)`);
