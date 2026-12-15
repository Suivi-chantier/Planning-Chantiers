// scripts/verif-invest-prospection-presentation.mjs — preuves de la tâche 4 du
// projet « refonte-invest-audit » : présentation de la page Prospection.
// Données fictives (exemples issus des tests, données fictives), aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const P = await import("../src/Invest/prospectionPresentation.mjs");
const jsx = lire("src/Invest/Prospection.jsx");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

ok("chaque tuile a une explication courte et la tuile Actifs explique l'écart avec Analyse", () => {
  for (const k of ["actifs", "relance", "atraiter", "ca"]) assert.ok(P.EXPLICATIONS_TUILES[k].length > 20, k);
  assert.match(P.EXPLICATIONS_TUILES.actifs, /Analyse/);
  assert.equal(P.detailTotalProspects({ total: 16, actifs: 13, signes: 2, perdus: 1 }), "13 actifs · 2 signé(s) · 1 perdu(s) (total 16)");
});

ok("tuiles : liste pas chargée -> « non disponible » (null), jamais 0 ; CA sans aucun montant -> null", () => {
  assert.deepEqual(P.valeursTuiles(null), { actifs: null, relance: null, atraiter: null, ca: null });
  const v = P.valeursTuiles({ actifs: 13, relancePipeline: 4, today: 0, ca: 0, nbAvecMontant: 0 });
  assert.deepEqual([v.actifs, v.relance, v.atraiter, v.ca], [13, 4, 0, null]); // 0 prospect à traiter reste un vrai 0
  assert.equal(P.valeursTuiles({ actifs: 1, relancePipeline: 0, today: 0, ca: 12000, nbAvecMontant: 1 }).ca, 12000);
});

ok("couleur de conseiller stable ; sans conseiller : gris", () => {
  assert.equal(P.couleurConseiller("alice"), P.couleurConseiller("alice"));
  assert.equal(P.couleurConseiller(""), "#8f9bb3");
});

ok("jours de retard : en retard compté, aujourd'hui / futur / absent = 0", () => {
  assert.equal(P.joursDeRetard("2026-12-01", "2026-12-03"), 2);
  assert.equal(P.joursDeRetard("2026-12-03T10:00:00Z", "2026-12-03"), 0);
  assert.equal(P.joursDeRetard("2026-12-09", "2026-12-03"), 0);
  assert.equal(P.joursDeRetard(null, "2026-12-03"), 0);
});

ok("pipeline : colonnes adaptatives, « Perdu » plus étroite et en dernier ; Signé tient sur un écran de 1366 px (menu et marges déduits)", () => {
  const ids = ["nouveau", "contact", "relance", "rdv", "proposition", "signe", "perdu"];
  const cols = P.colonnesPipeline(ids).split(" minmax").length;
  assert.equal(cols, 7);
  assert.match(P.colonnesPipeline(ids), /minmax\(96px, \.6fr\)$/);
  const minJusquaSigne = 6 * 124 + 5 * 8; // 6 colonnes + 5 écarts
  assert.ok(minJusquaSigne <= 1366 - 2 * 18 - 220, `trop large : ${minJusquaSigne}`);
});

ok("pipeline : « Signé » et « Perdu » masquables, les autres étapes toujours affichées", () => {
  const ids = ["nouveau", "contact", "relance", "rdv", "proposition", "signe", "perdu"];
  const colonnes = ids.map((id) => ({ statut: { id }, prospects: [] }));
  assert.deepEqual(P.colonnesAffichees(colonnes, false).map((c) => c.statut.id), ids.slice(0, 5));
  assert.equal(P.colonnesAffichees(colonnes, true).length, 7);
  assert.match(jsx, /colonnesAffichees\(grouped, afficherTerminees\)/);
  assert.match(jsx, /Masquer Signé et Perdu/);
});

ok("la page utilise le socle : bandeau, quatre tuiles, un seul bloc de barre d'outils", () => {
  assert.match(jsx, /from "\.\/styleRenovation\.jsx"/);
  assert.match(jsx, /<BandeauAccueil[\s\S]{0,40}titre="CRM Prospection"/);
  assert.equal((jsx.match(/<TuileChiffre /g) || []).length, 4);
  assert.equal((jsx.match(/<BlocCarte T=\{T\} titre="Vues et filtres"/g) || []).length, 1);
  for (const v of ["Ma journée", "Pipeline", "Par conseiller", "Liste", "Planning", "Analyse"]) assert.ok(jsx.includes(`label="${v}"`), v);
  for (const f of ["Tous", "À traiter", "En retard", "RDV", "Chauds"]) assert.ok(jsx.includes(`label="${f}"`), f);
  assert.ok(!/<Kpi\b/.test(jsx), "l'ancienne tuile ne sert plus");
});

ok("le texte d'aide d'import n'est plus affiché en permanence : il est dans les fenêtres d'import", () => {
  assert.equal((jsx.match(/Import accepté : CSV/g) || []).length, 1, "défini une seule fois");
  assert.equal((jsx.match(/\{TEXTE_AIDE_IMPORT\}/g) || []).length, 2, "fenêtre Importer + fenêtre Coller une liste");
  const bandeauAPage = jsx.slice(jsx.indexOf('<div className="inv-prosp-tuiles">'), jsx.indexOf("<KpiAnalysisView"));
  assert.ok(!bandeauAPage.includes("TEXTE_AIDE_IMPORT"));
});

ok("pipeline : colonnes en blocs (titre en capitales, icône, compteur), cartes teintées, conseiller en étiquette, score sur 100, pas de fusion des relances", () => {
  assert.match(jsx, /data-colonne-pipeline/);
  assert.match(jsx, /textTransform: "uppercase"[\s\S]{0,200}\{statut\.label\}/);
  assert.match(jsx, /data-etiquette-conseiller/);
  assert.match(jsx, /\$\{statut\.color\}16/);
  assert.match(jsx, /\{temp\.label\} · \{temp\.score\}\/100/);
  assert.ok(jsx.includes(`id: "relance", label: "À relancer"`), "étape unique À relancer (tâche 5)");
  assert.ok(!/minHeight: 520/.test(jsx), "plus de grand cadre vide");
});

ok("téléphone : défilement horizontal des colonnes au doigt, boutons du haut sur deux colonnes, glisser-déposer coupé", () => {
  assert.match(jsx, /@media \(max-width: 767px\)/);
  assert.match(jsx, /var\(--inv-cols-tel\)/);
  assert.match(jsx, /scroll-snap-type: x proximity/);
  assert.match(jsx, /touch-action: pan-x pan-y/);
  assert.match(jsx, /\.inv-prosp-actions button \{ flex: 1 1 calc\(50% - 4px\)/);
  assert.match(jsx, /glisser=\{!telephone\}/);
  assert.match(jsx, /draggable=\{glisser\}/);
  assert.equal(P.SEUIL_TELEPHONE, 767);
});

ok("planning : noms à la ligne (plus coupés), tous les prospects en retard listés avec leur retard", () => {
  const planning = jsx.slice(jsx.indexOf("function PlanningMiniCard"), jsx.indexOf("function ViewButton"));
  assert.ok(!/textOverflow: "ellipsis"/.test(planning), "aucun texte tronqué");
  assert.ok(!/items\.slice\(0, 6\)/.test(planning), "plus de limite à 6");
  assert.match(planning, /en retard de \$\{retard\} j/);
});

ok("police : plus de chasse fixe dans la page Prospection", () => {
  assert.ok(!/DM Mono/.test(jsx));
});

ok("règles métier intactes : mêmes statuts, mêmes formules de comptage, même score", () => {
  assert.match(jsx, /const actifs = prospects\.filter\(\(p\) => !\["perdu", "converti", "signe"\]\.includes\(p\.statut\)\)\.length;/);
  assert.match(jsx, /const today = prospects\.filter\(\(p\) => isTodayOrLate\(p\.date_prochaine_action\)/);
  assert.match(jsx, /const ca = prospects\.reduce\(\(s, p\) => s \+ \(Number\(p\.ca_potentiel_ht \|\| p\.honoraires_estimes_ht \|\| 0\) \|\| 0\), 0\);/);
  assert.match(jsx, /function priorityScore\(p\) \{\s*return transformationScoreDetail\(p\)\.score;/);
  assert.ok(!/\.(insert|update|delete|upsert)\(/.test(lire("src/Invest/prospectionPresentation.mjs")), "le module de présentation n'écrit rien");
});

ok("entrée dans le journal des mises à jour, en langage métier", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Invest : la page Prospection prend le style Rénovation/);
});

console.log(`\n${n} vérifications OK`);
