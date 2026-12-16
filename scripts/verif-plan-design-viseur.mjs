#!/usr/bin/env node
// Vérifie la pose au viseur sur téléphone (projet design-profero-plan,
// tâche 10b) : sur un écran étroit, l'onglet Contraintes propose « Que
// voulez-vous placer ? » limité aux éléments posés en un point et au mur
// porteur ; un élément ponctuel se pose au viseur (viseur fixe au centre du
// plan, « Placer ici »).
//
//   node scripts/verif-plan-design-viseur.mjs
//
//   1. types proposés sur téléphone = types ponctuels du référentiel + « Mur
//      porteur », dérivés du référentiel (regles/catalogue.mjs), jamais recopiés ;
//      zones et lignes absentes (indication « sur ordinateur ») ;
//   2. position du viseur (centre du plan) → coordonnées du plan, juste pour
//      plusieurs zooms et déplacements (déplacer, zoomer, pincer) ;
//   3. « Placer ici » enregistre EXACTEMENT l'opération de la pose à l'ordinateur
//      (même accrochage, même géométrie, même opération add_constraint, même état
//      après etat/operations.mjs) ; mêmes réponses de référence ;
//   4. en mode viseur, un toucher sur le plan ne pose rien ; « Placer ici »
//      passe par le même chemin que le clic d'ordinateur (terminer → onGeometrie) ;
//   5. confirmation visible et annulable (même annulation que Ctrl+Z / bouton
//      « Annuler » de la barre des versions), bouton ≥ 44 px collé en bas du plan ;
//   6. ordinateur inchangé ; module pur, composants courts, journal, workflow.
//
// Mesures au banc (390 × 844 tactile, gestes, captures 1 440 px identiques) :
// compte rendu de la tâche 10b. Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const E = "src/Division/ecrans";
const VI = await charger(`${E}/contraintes/viseur.mjs`);
const P = await charger(`${E}/contraintes/placer.mjs`);
const V = await charger(`${E}/vocabulaire.mjs`);
const AP = await charger(`${E}/plan/affichagePlan.mjs`);
const OS = await charger("src/Division/contraintes/outilsSaisie.mjs");
const OP = await charger("src/Division/etat/operations.mjs");
const TEL = await charger(`${E}/telephone.mjs`);
const { TYPES, BY_TYPE } = await charger("src/Division/regles/catalogue.mjs");
const PS = lire(`${E}/contraintes/PlanSaisie.jsx`);
const EC = lire(`${E}/contraintes/EcranContraintes.jsx`);
const QP = lire(`${E}/contraintes/QuePlacer.jsx`);
const VP = lire(`${E}/contraintes/ViseurPlan.jsx`);
const trie = (x) => (Array.isArray(x) ? x.map(trie) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, trie(x[k])])) : x);
const pareil = (a, b) => JSON.stringify(trie(a)) === JSON.stringify(trie(b));
const proche = (a, b, eps = 1e-9) => Math.abs(a[0] - b[0]) <= eps * Math.max(1, Math.abs(b[0])) && Math.abs(a[1] - b[1]) <= eps * Math.max(1, Math.abs(b[1]));

// ── 1. Types proposés sur téléphone ──────────────────────────────────────────
const ponctuels = TYPES.filter((t) => t.geometries.includes("Point")).map((t) => t.type);
const autre = VI.typesPonctuels().flatMap((g) => g.types.map((t) => t.type));
ok(ponctuels.length >= 10 && autre.length === ponctuels.length && ponctuels.every((t) => autre.includes(t)),
  `liste « Autre… » sur téléphone = les ${ponctuels.length} types ponctuels du référentiel (${VI.typesPonctuels().map((g) => g.libelle).join(", ")})`);
ok(TYPES.every((t) => VI.choixTelephone(t.type) === t.geometries.includes("Point")) && VI.choixTelephone(P.MUR_PORTEUR),
  "un type est proposé sur téléphone si et seulement si le référentiel admet qu'il se pose en un point ; plus « Mur porteur »");
const directs = VI.CHOIX_TELEPHONE.map((c) => c.cle);
ok(JSON.stringify(directs) === JSON.stringify(V.CHOIX_PLACER.map((c) => c.cle).filter((k) => k === P.MUR_PORTEUR || ponctuels.includes(k))),
  `choix directs sur téléphone : ceux de l'ordinateur limités aux ponctuels et au mur porteur (${VI.CHOIX_TELEPHONE.map((c) => c.libelle).join(", ")})`);
for (const k of ["SOIL_STACK", "WATER_SUPPLY", "WATER_METER", "ENTRANCE", "ELECTRICAL", P.MUR_PORTEUR]) {
  ok(VI.choixTelephone(k), `proposé sur téléphone : ${P.nomChoix(k)}`);
}
const retires = V.CHOIX_PLACER.filter((c) => !VI.choixTelephone(c.cle));
ok(retires.length > 0 && retires.every((c) => !BY_TYPE[c.cle].geometries.includes("Point")),
  `retirés sur téléphone (tracé d'une ligne ou d'une zone, « sur ordinateur ») : ${retires.map((c) => c.libelle).join(", ")}`);
ok(ponctuels.every((t) => VI.outilTelephone(t) === "point") && VI.outilTelephone(P.MUR_PORTEUR) === "mur" && VI.outilTelephone("CORRIDOR") === null
  && VI.outilTelephone("INTERIOR_DOOR") === null && VI.outilTelephone("ENTRANCE") === "point" && VI.outilTelephone("DUCT") === "point",
  "outil sur téléphone : pose au viseur pour tout ponctuel (entrée, conduit : en un point), toucher un mur pour le mur porteur, rien pour une zone ou une ligne");

// ── 2. Viseur → coordonnées du plan ──────────────────────────────────────────
const tailles = [{ w: 358, h: 520 }, { w: 342, h: 320 }, { w: 615, h: 558 }];
const vues = [{ echelle: 40, decalX: 40, decalY: 480 }, { echelle: 2, decalX: -120, decalY: 900 }, { echelle: 160, decalX: -1200.5, decalY: 2400 },
  { echelle: 5000, decalX: -42000, decalY: 63000 }];
let essais = 0, justes = 0;
for (const t of tailles) {
  const c = VI.centreViseur(t);
  for (const v0 of vues) {
    const variantes = [v0, AP.deplacer(v0, 37, -18), AP.zoomerEn(v0, [12, 30], 1.2), AP.zoomerEn(AP.deplacer(v0, -90, 44), c, 1 / 1.2),
      AP.pincer(v0, [[c[0] - 30, c[1]], [c[0] + 30, c[1]]], [[c[0] - 70, c[1] + 10], [c[0] + 70, c[1] + 10]])];
    for (const v of variantes) {
      essais += 1;
      const p = VI.pointViseur(v, t, []);
      if (proche(p, AP.versMonde(v, c)) && proche(AP.versEcran(v, p), c, 1e-6)) justes += 1;
    }
  }
}
ok(essais === 60 && justes === essais, `viseur au centre du plan → point du plan juste dans ${justes}/${essais} cas (3 tailles de plan, 4 zooms, déplacer, zoomer, pincer)`);
{
  const t = tailles[0], v = vues[0];
  const avant = VI.pointViseur(v, t, []), apres = VI.pointViseur(AP.deplacer(v, 80, -40), t, []);
  ok(proche([apres[0] - avant[0], apres[1] - avant[1]], [-80 / v.echelle, -40 / v.echelle]),
    "glisser le plan de 80 px vers la droite et 40 px vers le haut amène sous le viseur le point situé 2 m à gauche et 1 m plus bas (échelle 40 px/m)");
  const zoom = VI.pointViseur(AP.zoomerEn(v, VI.centreViseur(t), 1.2 ** 5), t, []);
  ok(proche(zoom, avant), "zoomer autour du viseur ne déplace pas le point visé");
}

// ── 3. Même opération qu'à l'ordinateur ──────────────────────────────────────
const REF = JSON.parse(lire("tests/division/contraintes/cas-contraintes.json"));
const refs = REF.scenarios.flatMap((s) => s.etapes || []).filter((e) => e.outil?.outil === "point" && !e.erreur);
const vueSur = (p, t, echelle) => ({ echelle, decalX: t.w / 2 - p[0] * echelle + 3, decalY: t.h / 2 + p[1] * echelle - 2 }); // 3 px et 2 px du point visé
for (const e of refs) {
  const t = tailles[0], v = vueSur(e.outil.clics[0], t, 50);
  const sommets = OS.sommetsAccrochables([{ type: "Point", coordinates: e.outil.clics[0] }, { type: "LineString", coordinates: [[0, 0], [30, 0]] }]);
  const tel = VI.operationViseur(e.outil.type, v, t, sommets);
  // Ordinateur : clic au même endroit de l'écran (PlanSaisie.cliquer → accroche(ecran).point → terminer → opAjout).
  const clic = OS.accrocher(AP.versMonde(v, VI.centreViseur(t)), sommets, OS.TOLERANCE_ACCROCHAGE_PX / v.echelle).point;
  const ordi = OS.operationOutil({ outil: "point", type: e.outil.type, clics: [clic] });
  ok(pareil(tel, ordi) && pareil(tel, e.operations[0]) && e.operations.length === 1,
    `${P.nomChoix(e.outil.type)} : « Placer ici » = clic d'ordinateur au même endroit = réponse de référence (${JSON.stringify(tel)})`);
}
const t0 = tailles[2], v0 = { echelle: 37.5, decalX: -211.25, decalY: 731.6 };
let memes = 0, acceptes = 0;
for (const type of ponctuels) {
  const tel = VI.operationViseur(type, v0, t0, []);
  const ordi = OS.operationOutil({ outil: "point", type, clics: [OS.accrocher(AP.versMonde(v0, VI.centreViseur(t0)), [], OS.TOLERANCE_ACCROCHAGE_PX / v0.echelle).point] });
  const a = OP.appliquerOperations(OP.etatVide(), [tel], "niveau-essai");
  const b = OP.appliquerOperations(OP.etatVide(), [ordi], "niveau-essai");
  if (pareil(tel, ordi) && Object.keys(tel).sort().join() === "geometry,op,type" && OP.OPERATIONS.includes(tel.op) && pareil(a, b)) memes += 1;
  if (a.ok && a.creees.length === 1) acceptes += 1;
}
ok(memes === ponctuels.length && acceptes > 0, `${memes}/${ponctuels.length} types ponctuels : même opération { op, type, geometry } et même résultat d'etat/operations.mjs qu'à l'ordinateur (${acceptes} acceptés sans valeur saisie)`);
ok(VI.operationViseur("CORRIDOR", v0, t0, []) === null && VI.operationViseur(P.MUR_PORTEUR, v0, t0, []) === null,
  "aucune pose au viseur pour une zone ou pour le mur porteur (le mur porteur se désigne au toucher)");
ok(/onGeometrie=\{\(g\) => choix && choix !== MUR_PORTEUR && onOps\(\[opAjout\(choix, g\)\]\)\}/.test(EC) && /opNatureMur\(id, "BEARING"\)/.test(EC)
  && !/supabase\.from\(|\.insert\(|\.update\(|\.upsert\(/.test(EC + VP + PS),
  "écran : la pose au viseur aboutit à la même opération (opAjout) et le mur porteur à opNatureMur, par executerActionPlan ; aucune nouvelle écriture en base");

// ── 4. Un toucher ne pose rien ; « Placer ici » = clic d'ordinateur ──────────
const cliquer = PS.slice(PS.indexOf("const cliquer = (ecran, double) => {"), PS.indexOf("// Souris"));
ok(/^const cliquer = \(ecran, double\) => \{\s*\n\s*if \(viseur\) return;/.test(cliquer),
  "mode viseur : un toucher ou un clic sur le plan ne fait rien (ni pose, ni sélection) — première ligne de « cliquer »");
ok(/if \(g\?\.doigts === 1 && !g\.bouge && e\.evt\.touches\.length === 0\) cliquer\(g\.premier, false\)/.test(PS) && /if \(g && !g\.bouge && !g\.doigts\) cliquer\(/.test(PS),
  "le toucher bref et le clic passent tous deux par « cliquer » (donc rien n'est posé en mode viseur)");
ok(/const p = accroche\(ecran\)\.point;\s*\n\s*if \(outil === "point"\) \{ terminer\(\[p\]\); return; \}/.test(PS)
  && /const accroche = \(ecran\) => accrocher\(versMonde\(vue, ecran\), sommets, TOL_ACCROCHE_PX \/ vue\.echelle\);/.test(PS)
  && /onPlacer=\{\(\) => terminer\(\[pointViseur\(vue, taille, sommets\)\]\)\}/.test(PS),
  "« Placer ici » : même chemin que le clic d'ordinateur (terminer → geometrieSaisie → onGeometrie), point = pointViseur (même accrochage, mêmes sommets)");
ok(/<\/Stage>\s*<\/div>\s*\{viseur && <ViseurPlan /.test(PS) && /<div style=\{\{ position: "relative" \}\}>\s*<div ref=\{boite\}/.test(PS),
  "viseur posé par-dessus le plan, hors du cadre filtré du thème sombre (couleurs non inversées)");

// ── 5. Viseur, barre, confirmation ───────────────────────────────────────────
ok(/pointerEvents: "none"/.test(VP) && /left: BORD_PX \+ cx - m, top: BORD_PX \+ cy - m/.test(VP) && /const BORD_PX = 1;/.test(VP) && /border: `1px solid \$\{T\.border\}`/.test(PS) && /const \[cx, cy\] = centreViseur\(taille\);/.test(VP),
  "viseur fixe au centre du plan, transparent aux doigts (le plan glisse et se pince dessous)");
ok(/position: "absolute", left: 0, right: 0, bottom: 0/.test(VP) && /data-plan-v2-placer-ici=""/.test(VP) && /minHeight: 44, fontSize: 15 \}\}>Placer ici : \{nom\}/.test(VP)
  && /s\.boutonPrincipal\(!desactive\)/.test(VP) && TEL.CIBLE_TACTILE_PX === 44,
  "« Placer ici » : gros bouton principal (au moins 44 px de haut, pleine largeur, texte 15 px) dans une barre collée en bas du plan");
ok(/data-plan-v2-viseur-sortir=""/.test(VP) && /\{message\?\.pose \? "Terminer" : "Annuler"\}/.test(VP) && /onSortir: \(\) => \{ choisir\(null\); setMessage\(null\); \}/.test(EC),
  "« Annuler » sort du mode viseur (« Terminer » après une pose)");
ok(/pose: action === "edition" && r\.creees\.length > 0/.test(EC) && /data-plan-v2-viseur-message=/.test(VP) && /✓ /.test(VP),
  "après la pose : confirmation visible dans la barre du viseur (« ✓ Contrainte ajoutée : … Version n. »)");
ok(/onAnnulerPose: \(\) => executer\("annuler"\)/.test(EC) && /peutAnnulerPose: peutAnnuler/.test(EC) && /if \(k === "z" && !e\.shiftKey && peutAnnuler\) \{ e\.preventDefault\(\); executer\("annuler"\); \}/.test(EC)
  && /onAction=\{\(a, libelle\) => \["annuler", "retablir", "jalon"\]\.includes\(a\) && executer\(a, \{ libelle \}\)\}/.test(EC) && /Annuler la pose/.test(VP),
  "« Annuler la pose » = la même annulation que Ctrl+Z et le bouton « Annuler » de la barre des versions (executer(\"annuler\"))");
ok(/aideTelephone\(choix\)/.test(EC) && /faites glisser le plan/.test(VI.aideTelephone("SOIL_STACK")) && /touchez un mur/.test(VI.aideTelephone(P.MUR_PORTEUR)),
  `consigne sur téléphone : « ${VI.aideTelephone("SOIL_STACK")} »`);

// ── 6. Ordinateur inchangé ; module pur ; composants ; journal ; workflow ────
ok(/const viseur = etroit && choix && outil === "point" && !ecritureBloquee \?/.test(EC) && /const outilDe = \(c\) => \(etroit \? outilTelephone\(c\) : outilPourChoix\(c\)\);/.test(EC)
  && /etroit \? aideTelephone\(choix\) : aidePlacer\(choix, outil\)/.test(EC),
  "ordinateur : pas de viseur, outil et consigne d'avant (outilPourChoix, aidePlacer)");
ok(/const directs = etroit \? CHOIX_TELEPHONE : CHOIX_PLACER;/.test(QP) && /\(etroit \? typesPonctuels\(\) : typesAPlacer\(\)\)/.test(QP) && /choix && !etroit \? outilsPourChoix\(choix\) : \[\]/.test(QP),
  "« Que voulez-vous placer ? » : liste d'avant sur ordinateur, limitée aux ponctuels et au mur porteur sur téléphone (sans bascule « Dessin »)");
ok(/etroit && <AvisOrdinateur /.test(EC) && /etroit=\{etroit\}/.test(EC),
  "téléphone : l'indication « Le tracé des zones et des lignes se fait sur ordinateur. » reste affichée au-dessus des choix");
const src = lire(`${E}/contraintes/viseur.mjs`).replace(/\/\/[^\n]*/g, "");
ok(!/supabase|Date\.now|new Date|Math\.random|window|document/.test(src) && lire(`${E}/contraintes/viseur.js`).trim() === 'export * from "./viseur.mjs";',
  "viseur.mjs : module pur (ni base, ni horloge, ni navigateur), façade viseur.js");
for (const f of ["contraintes/ViseurPlan.jsx", "contraintes/PlanSaisie.jsx", "contraintes/EcranContraintes.jsx", "contraintes/QuePlacer.jsx"]) {
  const n = lire(`${E}/${f}`).split("\n").length;
  ok(n <= 250, `${f} : ${n} lignes (composant court, ≤ 250)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /viseur/i.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /Placer ici/.test(j.quoi) && /ordinateur/.test(j.comment), "journal des mises à jour : entrée du 16/12/2026 (pose au viseur)");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-design-viseur\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-design-viseur\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`verif-plan-design-viseur : OK (${nb} contrôles)`);
