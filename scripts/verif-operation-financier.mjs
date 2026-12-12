#!/usr/bin/env node
// Vérifie l'onglet Financier de la page Opération (tâche 4 du projet
// « Refonte de la page Opération et de la fiche chantier ») :
//   - 4 cartes principales + détail par famille, sans perdre aucune des
//     10 cartes d'avant, chacune branchée sur les MÊMES expressions qu'avant
//     (aucun montant ne change) ;
//   - carte « Marge prévue → probable » partagée avec la page Phasage ;
//   - avertissements du diagramme réécrits, logements concernés toujours nommés ;
//   - phrase « production générée » limitée aux mois affichés.
// Aucun réseau, aucune base : les valeurs testées sont des DONNÉES FICTIVES.
//   node scripts/verif-operation-financier.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CARTES_OPERATION, CARTES_PRINCIPALES, FAMILLES_DETAIL, CLE_DETAIL_OUVERT,
  lireDetailOuvert, cartesManquantes, ecartMarges, santeEcartMarges, avertissementsDiagramme,
} from "../src/Renovation/operationFinancierKpi.mjs";
import * as phasageKpi from "../src/Renovation/phasageKpi.mjs";
import { limiterAuxMoisVisibles } from "../src/Renovation/productionGeneree.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

test("façade .js du module pur", () => {
  assert.match(lire("src/Renovation/operationFinancierKpi.js"), /export \* from "\.\/operationFinancierKpi\.mjs"/);
});

test("les 10 cartes d'origine sont recensées", () => {
  assert.equal(Object.keys(CARTES_OPERATION).length, 10);
});

test("aucune carte d'origine perdue : toutes figurent dans le détail, sans doublon", () => {
  assert.deepEqual(cartesManquantes(), []);
  const toutes = FAMILLES_DETAIL.flatMap((f) => f.cartes);
  assert.equal(new Set(toutes).size, toutes.length);
  for (const c of toutes) assert.ok(c in CARTES_OPERATION, `clé inconnue : ${c}`);
});

test("rangée principale : 4 cartes, mêmes titres que la page Phasage", () => {
  assert.equal(CARTES_PRINCIPALES.length, 4);
  assert.deepEqual(CARTES_PRINCIPALES.map((c) => c.titre), phasageKpi.CARTES_PRINCIPALES.map((c) => c.titre));
  for (const p of CARTES_PRINCIPALES) for (const c of p.reprend) assert.ok(c in CARTES_OPERATION, c);
});

test("familles du détail : mêmes titres que la page Phasage, bon rangement", () => {
  assert.deepEqual(FAMILLES_DETAIL.map((f) => f.titre), phasageKpi.FAMILLES_DETAIL.map((f) => f.titre));
  const fam = Object.fromEntries(FAMILLES_DETAIL.map((f) => [f.cle, f.cartes]));
  assert.deepEqual([...fam.prevu], ["venduHT", "margePrev"]);
  assert.deepEqual([...fam.depense], ["coutMO", "matReel", "fg", "budgetRestant"]);
  assert.deepEqual([...fam.marges], ["margeAvancement", "margeATerminaison", "margeProbable"]);
  assert.deepEqual([...fam.heures], ["derive"]);
});

test("dépliant fermé par défaut, clé propre à la page Opération", () => {
  assert.equal(lireDetailOuvert(null), false);
  assert.equal(lireDetailOuvert("1"), true);
  assert.equal(CLE_DETAIL_OUVERT, "pops_kpi_detail_ouvert");
  assert.notEqual(CLE_DETAIL_OUVERT, phasageKpi.CLE_DETAIL_OUVERT);
});

test("écart des marges : même règle que le Phasage (une seule implémentation)", () => {
  assert.equal(ecartMarges, phasageKpi.ecartMarges);
  assert.equal(santeEcartMarges, phasageKpi.santeEcartMarges);
  // Opération sans vendu : marges affichées « — » → écart inconnu, jamais 0.
  assert.equal(ecartMarges({ margePrev: 0, margePrevRenseigne: false, margeProbable: 0, margeProbableRenseigne: false }), null);
  assert.equal(ecartMarges({ margePrev: 12000, margeProbable: 9500 }), -2500);
});

test("avertissements du diagramme : phrases courtes, action, logements nommés (données fictives)", () => {
  assert.deepEqual(avertissementsDiagramme(null), []);
  assert.deepEqual(avertissementsDiagramme({ sansReference: [], nonApparies: [] }), []);
  const stats = {
    nbChantiers: 4, nbAvecReference: 0,
    sansReference: [{ id: "a", nom: "LOT A" }, { id: "b", nom: "LOT B" }, { id: "c", nom: "LOT C" }, { id: "d", nom: "LOT D" }],
    nonApparies: [{ id: "a", nom: "LOT A" }],
  };
  const [ref, rec] = avertissementsDiagramme(stats);
  assert.equal(ref.cle, "sans-reference");
  assert.equal(ref.texte, "4 logements sans référence figée : aucune courbe prévue (pointillés) n'est affichée.");
  assert.match(ref.action, /fiche de chaque logement/);
  assert.deepEqual(ref.noms, ["LOT A", "LOT B", "LOT C", "LOT D"]);
  assert.equal(rec.cle, "non-apparies");
  assert.equal(rec.ton, "alerte");
  assert.match(rec.texte, /^Recettes : 1 logement n'est pas relié aux États financiers/);
  assert.deepEqual(rec.noms, ["LOT A"]);
  const partiel = avertissementsDiagramme({ nbAvecReference: 2, sansReference: [{ id: "x", nom: "X" }], nonApparies: [] });
  assert.equal(partiel.length, 1);
  assert.match(partiel[0].texte, /^1 logement sans référence figée : il n'est pas compté dans les courbes prévues/);
  // Nom absent : l'identifiant reste visible, jamais une ligne vide.
  assert.deepEqual(avertissementsDiagramme({ sansReference: [{ id: "id-9" }] })[0].noms, ["id-9"]);
});

test("production générée : seuls les mois affichés sont cités (données fictives)", () => {
  const prod = {
    renseigne: true,
    moisIncomplets: [{ mois: "2025-07", label: "juillet 2025", manquants: ["B"] }, { mois: "2026-09", label: "septembre 2026", manquants: ["C"] }],
    trous: ["2025-06", "2026-10"],
  };
  const r = limiterAuxMoisVisibles(prod, ["2026-01", "2026-09", "2026-10"]);
  assert.deepEqual(r.moisIncomplets.map((m) => m.mois), ["2026-09"]);
  assert.deepEqual(r.trous, ["2026-10"]);
  assert.equal(limiterAuxMoisVisibles(prod, null), prod, "sans fenêtre : inchangé");
  assert.equal(limiterAuxMoisVisibles(null, ["2026-01"]), null);
  const note = lire("src/Renovation/NoteProductionGeneree.jsx");
  assert.match(note, /limiterAuxMoisVisibles\(productionBrute, moisVisibles\)/);
});

const page = lire("src/Renovation/PageOperations.jsx");

test("PageOperations : chaque carte d'origine garde ses expressions (aucun montant ne change)", () => {
  const debut = page.indexOf("const cartesKpi = {");
  assert.ok(debut > 0, "objet cartesKpi introuvable");
  const bloc = page.slice(debut, page.indexOf("return (", debut));
  for (const c of Object.keys(CARTES_OPERATION)) {
    assert.ok(new RegExp(`\\n\\s+${c}: \\(`).test(bloc), `carte ${c} absente de cartesKpi`);
    assert.ok(bloc.includes(`label="${CARTES_OPERATION[c]}"`), `libellé « ${CARTES_OPERATION[c]} » absent`);
  }
  // Expressions d'avant la tâche 4 (valeur, sous-titre, clic, couleur de santé), recopiées telles quelles.
  const attendues = [
    'value={agg.vendu > 0 ? eur(agg.vendu) : "—"}',
    // Projet avenants (tâche 3) : sous-titre « logements chiffrés » hors
    // avenants (avenants.mjs) ; la valeur, elle, reste agg.vendu.
    "sub={texteLogementsChiffres(agg)}",
    'onClick={() => setKpiDetail("vendu")}',
    "value={eur(agg.moReel)}",
    "`${fmtH(agg.hReelles)} h réelles / ${fmtH(agg.hVendues)} h prévues${agg.hHorsDevis > 0 ? ` (dont ${fmtH(agg.hHorsDevis)}h hors devis)` : \"\"}`",
    'onClick={() => setKpiDetail("mo")}',
    "const d = carteDeriveOperation(agg);",
    "value={d.valeurTexte} sub={d.sousLabel} accent={d.couleur}",
    'onClick={() => setKpiDetail("derive")}',
    "value={eur(agg.mat)}",
    "sub={agg.matPrev > 0 ? `prévu : ${eur(agg.matPrev)}` : undefined}",
    'onClick={() => setKpiDetail("mat")}',
    'value={agg.fg > 0 ? eur(agg.fg) : "—"}',
    'onClick={() => setKpiDetail("fg")}',
    "accent={margeColor} bold",
    'value={agg.vendu > 0 ? eur(agg.margeAvancement) : "—"}',
    "sub={agg.vendu > 0 ? (agg.margeAvancementPct != null ? `${pctTxt(agg.margeAvancementPct)} de la production` : \"rien de produit pour l'instant\") : \"vendu HT non renseigné\"}",
    'onClick={() => setKpiDetail("marge")}',
    'value={agg.vendu > 0 ? eurMarge(agg.margeATerminaison) : "—"}',
    "sub={agg.vendu > 0 ? `${pctTxt(agg.margeATerminaisonPct)} du vendu · si le reste se passe comme le devis` : undefined}",
    'value={agg.vendu > 0 ? eurMarge(agg.margeProbable) : "—"}',
    "sub={agg.vendu > 0 ? `${pctTxt(agg.margeProbablePct)} du vendu · si on continue au rythme actuel` : undefined}",
    'value={agg.vendu > 0 ? eur(agg.marge) : "—"}',
    'sub="vendu − coûts engagés · ce n\'est pas une marge"',
    'onClick={() => setKpiDetail("budget")}',
    'value={agg.vendu > 0 ? eurMarge(agg.margePrev) : "—"}',
    "sub={agg.vendu > 0 ? `${pctTxt(agg.margePrevPct)} au devis` : undefined}",
    'onClick={() => setKpiDetail("marge_prev")}',
  ];
  const zone = page.slice(page.indexOf("const icoNeutre = textMuted;"), page.indexOf("return (", debut));
  for (const e of attendues) assert.ok(zone.includes(e), `expression manquante : ${e}`);
});

test("PageOperations : 4 cartes principales branchées sur les cartes d'origine", () => {
  const debut = page.indexOf("{/* Rangée principale : 4 cartes");
  const fin = page.indexOf("{/* Dépliant : les 10 cartes d'avant", debut);
  assert.ok(debut > 0 && fin > debut);
  const rangee = page.slice(debut, fin);
  assert.ok(rangee.includes("{cartesKpi.venduHT}"));
  assert.ok(rangee.includes("{cartesKpi.budgetRestant}"));
  assert.ok(rangee.includes("<KpiMargePrevueProbable "));
  assert.ok(rangee.includes('texte: agg.vendu > 0 ? eurMarge(agg.margePrev) : "—", onClick: () => setKpiDetail("marge_prev")'));
  assert.ok(rangee.includes('texte: agg.vendu > 0 ? eurMarge(agg.margeProbable) : "—"'));
  assert.ok(rangee.includes('label="Heures"') && rangee.includes("value={d.valeurTexte}") && rangee.includes("accent={d.couleur}")
    && rangee.includes('onClick={() => setKpiDetail("derive")}') && rangee.includes("sousHeures"));
  assert.ok(page.includes("FAMILLES_DETAIL_KPI.map("), "le détail parcourt FAMILLES_DETAIL");
  assert.ok(page.includes("localStorage.getItem(CLE_DETAIL_KPI_OP)"));
  assert.match(page, /\.pops-kpis \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important; \}/, "2 colonnes sur téléphone");
});

test("carte « Marge prévue → probable » : un seul composant, partagé avec le Phasage", () => {
  const ph = lire("src/Renovation/PhasageV2.jsx");
  for (const s of [ph, page]) assert.match(s, /import KpiMargePrevueProbable from "\.\/KpiMargePrevueProbable\.jsx";/);
  assert.ok(!/function KpiMargePrevueProbable\(/.test(ph), "plus de copie locale dans PhasageV2");
  const comp = lire("src/Renovation/KpiMargePrevueProbable.jsx");
  assert.match(comp, /ecartMarges\(/);
  assert.match(comp, /Écart non calculable/);
});

test("diagramme : avertissements réécrits, aucun retiré, mois visibles seulement", () => {
  assert.ok(page.includes("avertissementsDiagramme(consolide.stats).map("));
  assert.ok(page.includes('a.noms.join(" · ")'), "les logements concernés restent nommés");
  assert.ok(!page.includes("jointure par nom"), "ancien libellé technique retiré");
  assert.ok(page.includes("moisVisibles={dataGraphe.map((r) => r.mois)}"));
  assert.ok(page.includes("consoliderSeries(entrees)") && page.includes("<DiagrammeFinancierChart"), "courbes inchangées");
});

let ok = 0, ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); ok++; console.log(`  ok  ${nom}`); }
  catch (e) { ko++; console.error(`  KO  ${nom}\n      ${e.message}`); }
}
console.log(`\n${ok} ok, ${ko} KO`);
if (ko > 0) process.exit(1);
