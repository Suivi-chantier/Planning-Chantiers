#!/usr/bin/env node
// Vérifie qu'un bon de commande / accusé de réception n'entre jamais dans le
// coût chantier (projet rapprochement-factures, tâche 9 ; décision de François
// du 28/11/2026 « pas du tout dans le coût »).
//   1. module pur src/Renovation/lignesCoutChantier.mjs ;
//   2. appliqué à la source : computeChantierFinance (coût matériaux, marges,
//      reste à commander), marge à une date, marge de la semaine, série des
//      dépenses du diagramme financier ;
//   3. statique : chaque lecture de commande_lignes qui lit un prix joint le
//      type du document (doc_type), sinon le filtre ne verrait rien.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// chantiers, documents et montants inventés.
//   node scripts/verif-cout-chantier-engagements.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  typeDocumentLigne, estLigneEngagement, lignesDeCout, lignesEngagement,
} from "../src/Renovation/lignesCoutChantier.mjs";
import * as facade from "../src/Renovation/lignesCoutChantier.mjs";
import { TYPES_ENGAGEMENT } from "../src/Renovation/rapprochementFactures.mjs";
import {
  computeChantierFinance, resteACommanderEnveloppes, materiauxImputesALAvancement,
  margeAvancementALaDate, margeReelleSemaine, totalLignes,
} from "../src/chantierFinance.mjs";
import { serieDepensesReelles } from "../src/Renovation/diagrammeFinancier.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (p) => readFileSync(join(racine, p), "utf8");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.005, `${msg} : ${a} ≠ ${b}`);

// ─── FIXTURES (données fictives) ─────────────────────────────────────────────
// Chantier « MAISON FICTIVE » : un ouvrage de 1 000 € (lot peinture, 200 € de
// matériaux prévus), avancé à 50 %. Achats : un BL 120 €, un ticket 30 €, un
// bon de commande 400 € (pas encore livré), un accusé de réception 70 €, un
// ajustement de facture sans en-tête 5 €.
const PHASAGE = {
  ouvrages: [{
    id: "o1", libelle: "Peinture séjour", lot_id: "peinture", prix_ht: 1000, cout_materiaux: 200,
    heures_devis: 10, avancement: 50,
    taches: [{ id: "t1", nom: "Peindre", avancement: 50, heures_vendues: 10 }],
  }],
  plan_travaux: { meta: {} },
};
const POINTAGES = [{ id: "p1", tache_id: "t1", ouvrier: "Ouvrier A", date: "2026-11-10", heures: 4, taux_horaire: 20 }];
const ligne = (id, prix, doc_type, date = "2026-11-12", extra = {}) => ({
  id, chantier_id: "ch-1", lot_id: "peinture", nature: "materiaux", quantite: 1, prix_unitaire: prix, prix_total: prix,
  created_at: `${date}T08:00:00Z`, commande: doc_type === undefined ? undefined : { doc_type, date_doc: date }, ...extra,
});
const L_BL = ligne("l-bl", 120, "bl");
const L_TICKET = ligne("l-ticket", 30, "ticket");
const L_BON = ligne("l-bon", 400, "bon_commande");
const L_ACCUSE = ligne("l-accuse", 70, "accuse_reception");
const L_AJUST = ligne("l-ajust", 5, undefined); // ajustement de facture : pas d'en-tête joint
const LIGNES = [L_BL, L_TICKET, L_BON, L_ACCUSE, L_AJUST];
const COUT = [L_BL, L_TICKET, L_AJUST];
const LOTS = [{ id: "peinture", label: "Peinture" }];
const entrees = (commandeLignes) => ({ phasage: PHASAGE, pointages: POINTAGES, commandeLignes, tauxHoraires: { "Ouvrier A": 20 }, tauxMOPrev: 20, lots: LOTS, aujourdhui: "2026-11-30" });

// ─── 1. Module pur ───────────────────────────────────────────────────────────
test("critère unique : les types d'engagement sont ceux du rapprochement", () => {
  assert.deepEqual([...TYPES_ENGAGEMENT].sort(), ["accuse_reception", "bon_commande"]);
});
test("type du document lu sur l'en-tête joint (commande, commandes ou à plat)", () => {
  assert.equal(typeDocumentLigne({ commande: { doc_type: "bon_commande" } }), "bon_commande");
  assert.equal(typeDocumentLigne({ commandes: { doc_type: "ticket" } }), "ticket");
  assert.equal(typeDocumentLigne({ doc_type: "bl" }), "bl");
  assert.equal(typeDocumentLigne({}), null);
  assert.equal(typeDocumentLigne(null), null);
  assert.equal(typeDocumentLigne({ commande: { doc_type: "" } }), null);
});
test("bon de commande et accusé de réception = engagement ; BL, ticket, facture, sans en-tête = coût", () => {
  assert.equal(estLigneEngagement(L_BON), true);
  assert.equal(estLigneEngagement(L_ACCUSE), true);
  for (const l of [L_BL, L_TICKET, L_AJUST, ligne("x", 1, "facture"), ligne("y", 1, null)]) assert.equal(estLigneEngagement(l), false, l.id);
});
test("lignesDeCout retire les engagements, garde l'ordre, tolère une entrée vide", () => {
  assert.deepEqual(lignesDeCout(LIGNES).map((l) => l.id), ["l-bl", "l-ticket", "l-ajust"]);
  assert.deepEqual(lignesEngagement(LIGNES).map((l) => l.id), ["l-bon", "l-accuse"]);
  assert.deepEqual(lignesDeCout(null), []);
  assert.deepEqual(lignesDeCout(undefined), []);
  assert.equal(lignesDeCout(COUT), COUT, "sans engagement : même tableau, rien recopié");
});
test("façade front : réexporte le module pur", () => {
  assert.match(lire("src/Renovation/lignesCoutChantier.js"), /export \* from "\.\/lignesCoutChantier\.mjs"/);
  assert.equal(typeof facade.lignesDeCout, "function");
  const src = lire("src/Renovation/lignesCoutChantier.mjs");
  assert.equal(/supabase/i.test(src.replace(/^\s*\/\/.*$/gm, "")), false, "aucun accès Supabase");
  assert.equal(/new Date\s*\(|Date\.now\s*\(/.test(src), false, "aucune horloge");
});

// ─── 2. Appliqué à la source ─────────────────────────────────────────────────
test("computeChantierFinance : coût matériaux sans bon de commande ni accusé", () => {
  const avec = computeChantierFinance(entrees(LIGNES)).brut;
  const sans = computeChantierFinance(entrees(COUT)).brut;
  proche(avec.coutMatChantier, 155, "coût matériaux = 120 + 30 + 5");
  proche(avec.coutMatChantier, totalLignes(COUT), "coût = lignes de coût seulement");
  for (const k of ["coutMatChantier", "margeChantier", "margePctChantier", "margeAvancement", "margeATerminaison", "resteACommander", "materiauxImputes", "budgetRestant"]) {
    proche(avec[k] ?? 0, sans[k] ?? 0, `${k} identique avec ou sans les engagements`);
  }
  proche(avec.coutMatParNature.materiaux, 155, "coûts par nature");
});
test("un bon payé retypé en ticket reste dans le coût", () => {
  const retype = { ...L_BON, commande: { doc_type: "ticket", date_doc: "2026-11-12" } };
  proche(computeChantierFinance(entrees([...COUT, retype])).brut.coutMatChantier, 555, "155 + 400");
});
test("reste à commander et matériaux imputés : engagements ignorés", () => {
  const ouvrages = PHASAGE.ouvrages;
  proche(resteACommanderEnveloppes({ ouvrages, commandeLignes: LIGNES, lots: LOTS }).reste,
    resteACommanderEnveloppes({ ouvrages, commandeLignes: COUT, lots: LOTS }).reste, "reste à commander");
  assert.deepEqual(materiauxImputesALAvancement({ ouvrages, commandeLignes: LIGNES, lots: LOTS }),
    materiauxImputesALAvancement({ ouvrages, commandeLignes: COUT, lots: LOTS }));
});
test("marge à une date et marge de la semaine : engagements ignorés", () => {
  const base = { phasage: PHASAGE, pointages: POINTAGES, tauxHoraires: { "Ouvrier A": 20 }, tauxMOPrev: 20, lots: LOTS };
  assert.deepEqual(margeAvancementALaDate({ ...base, commandeLignes: LIGNES }), margeAvancementALaDate({ ...base, commandeLignes: COUT }));
  const sem = { ...base, prixVendu: 1000, avancementDebut: 0, avancementFin: 50, du: "2026-11-08", au: "2026-11-15" };
  const a = margeReelleSemaine({ ...sem, commandeLignes: LIGNES });
  const b = margeReelleSemaine({ ...sem, commandeLignes: COUT });
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});
test("diagramme financier : la série des matériaux retombe sur le coût du module", () => {
  const finance = computeChantierFinance(entrees(LIGNES));
  const serie = serieDepensesReelles({ finance, pointages: POINTAGES, commandeLignes: LIGNES });
  assert.equal(serie.controle.ok, true, JSON.stringify(serie.controle));
  proche(serie.controle.matSerie, 155, "matériaux de la série");
});

// ─── 3. Statique : les lectures de lignes joignent le type du document ───────
// Une lecture de commande_lignes qui lit un prix doit joindre doc_type : sans
// lui, un bon de commande serait compté comme un BL sans que rien ne le dise.
// Exceptions motivées : ces écrans ne calculent pas le coût chantier.
const EXCEPTIONS = {
  "src/Renovation/Commandes.jsx": "liste des lignes saisies (page Commandes), aucun coût chantier calculé",
  "src/Renovation/VueAchatsParMois.jsx": "achats par mois : type lu sur l'en-tête (commande_id), bons inclus par choix documenté (achatsParMois.mjs)",
};
const fichiers = [];
const parcourir = (d) => {
  for (const f of readdirSync(join(racine, d))) {
    const p = `${d}/${f}`;
    if (statSync(join(racine, p)).isDirectory()) { if (f !== "node_modules") parcourir(p); }
    else if (/\.(js|jsx|mjs)$/.test(f)) fichiers.push(p);
  }
};
parcourir("src"); parcourir("api");
test("statique : chaque lecture de prix sur commande_lignes joint doc_type", () => {
  const manquants = [];
  let lectures = 0;
  for (const f of fichiers) {
    const s = lire(f);
    const re = /(?<![:\w])["']commande_lignes["']/g;
    let m;
    while ((m = re.exec(s))) {
      const suite = s.slice(m.index + m[0].length, m.index + m[0].length + 600)
        .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "")).join("\n");
      const lit = suite.match(/^\s*\)?\s*(?:,|\.select\(|\n)\s*(?:\.select\(\s*)?(["'`])([^"'`]*)\1/);
      if (!lit || !/prix_(total|unitaire)/.test(lit[2])) continue;
      lectures += 1;
      if (/\bdoc_type\b/.test(lit[2]) || EXCEPTIONS[f]) continue;
      manquants.push(`${f}:${s.slice(0, m.index).split("\n").length}`);
    }
  }
  assert.ok(lectures >= 10, `inventaire des lectures de prix (${lectures})`);
  assert.deepEqual(manquants, [], `lecture sans doc_type : ${manquants.join(", ")}`);
});
test("statique : le module de calcul applique le filtre à l'entrée", () => {
  const fin = lire("src/chantierFinance.mjs");
  assert.match(fin, /import \{ lignesDeCout \} from "\.\/Renovation\/lignesCoutChantier\.mjs"/);
  const corps = (nom) => { const i = fin.indexOf(`export function ${nom}(`); return fin.slice(i, fin.indexOf("\nexport ", i + 1)); };
  for (const nom of ["computeChantierFinance", "resteACommanderEnveloppes", "materiauxImputesALAvancement", "margeAvancementALaDate", "margeReelleSemaine"]) {
    assert.match(corps(nom), /lignesDeCout\(/, `${nom} filtre les engagements`);
  }
  assert.match(lire("src/Renovation/diagrammeFinancier.mjs"), /lignesDeCout\(commandeLignes\)/, "série des dépenses filtrée");
  assert.match(lire("src/Renovation/PageChantiers.jsx"), /lignesDeCout\(data \|\| \[\]\)/, "liste des chantiers : lignes de coût");
  assert.match(lire("src/Renovation/operationExportModele.mjs"), /totalCommandes: totalLignes\(lignesCout\)/, "export d'opération : total sans engagement");
});
test("journal des mises à jour : entrée en langage métier", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /bon de commande[^"]*n'entre plus dans le coût/i);
});

let ok = 0;
for (const [nom, fn] of cas) {
  try { fn(); ok += 1; console.log(`  ✓ ${nom}`); }
  catch (e) { console.error(`  ✗ ${nom}\n    ${e.message}`); }
}
console.log(`verif-cout-chantier-engagements : ${ok}/${cas.length} (données fictives)`);
if (ok !== cas.length) process.exit(1);
