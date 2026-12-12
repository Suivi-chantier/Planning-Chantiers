#!/usr/bin/env node
// Vérifie la page « BL en attente de facture » (projet rapprochement-factures,
// tâche 15) : module pur src/Renovation/blEnAttente.mjs et branchements.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// fournisseurs, n°, montants et chantiers inventés.
//   node scripts/verif-bl-en-attente.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  blEnAttenteParFournisseur, estBlEnAttente, ancienneteJours, etatAnciennete, texteAnciennete,
  montantDocumentCts, ETATS, SEUIL_RECLAMATION_JOURS, CHANTIER_NON_RENSEIGNE, CHANTIER_INCONNU, FOURNISSEUR_NON_RENSEIGNE,
} from "../src/Renovation/blEnAttente.mjs";
import { listerAchats } from "../src/Renovation/achatsParMois.mjs";
import { TYPES_ENGAGEMENT } from "../src/Renovation/rapprochementFactures.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── FIXTURES (données fictives) ─────────────────────────────────────────────
const AUJOURDHUI = "2026-11-30";
const FOURNISSEURS = [
  { id: "f-a", nom: "GROSSISTE ALPHA" },
  { id: "f-b", nom: "NEGOCE BETA" },
];
const CHANTIERS = [
  { id: "ch-1", nom: "MAISON FICTIVE" },
  { id: "ch-2", nom: "APPART EXEMPLE" },
];
const base = { source: "mobile", statut_facturation: "en_attente_facture", facture_id: null, remplace_par_id: null, doc_type: "bl" };
const COMMANDES = [
  // Retenus
  { ...base, id: "c1", fournisseur_id: "f-a", fournisseur_nom: "GROSSISTE ALPHA", doc_numero: "111", date_doc: "2026-10-15", montant_ht: 120.5, lignes: [{ chantier_id: "ch-1", prix_total: 120.5 }] },          // 46 j → à réclamer
  { ...base, id: "c2", fournisseur_id: "f-a", fournisseur_nom: "GROSSISTE ALPHA", doc_numero: "112", date_doc: "2026-10-16", montant_ht: 10, lignes: [{ chantier_id: "ch-2", prix_total: 4 }, { chantier_id: "ch-1", prix_total: 6 }] }, // 45 j → récent
  { ...base, id: "c3", fournisseur_id: "f-a", fournisseur_nom: "GROSSISTE ALPHA", doc_type: "ticket", doc_numero: "T-9", date_doc: "2026-11-30", montant_ht: null, lignes: [{ chantier_id: "ch-1", prix_total: 7.25 }, { chantier_id: "ch-1", prix_total: 2.75 }] }, // montant des lignes
  { ...base, id: "c4", fournisseur_id: "f-a", fournisseur_nom: "GROSSISTE ALPHA", source: "migration", doc_numero: null, date_doc: null, montant_ht: null, lignes: [{ chantier_id: null, prix_total: null }] }, // date et montant inconnus
  { ...base, id: "c5", fournisseur_id: "f-b", fournisseur_nom: "NEGOCE BETA", doc_numero: "B-1", date_doc: "2026-06-01", montant_ht: 300, lignes: [{ chantier_id: "ch-zz", prix_total: 300 }] }, // chantier introuvable
  { ...base, id: "c6", fournisseur_id: "f-b", fournisseur_nom: "NEGOCE BETA", doc_numero: "B-2", date_doc: "2026-12-05", montant_ht: 5, lignes: [] }, // date future, sans ligne
  { ...base, id: "c7", fournisseur_id: null, fournisseur_nom: "", doc_numero: null, date_doc: null, montant_ht: 3, lignes: [] },
  // Écartés
  { ...base, id: "x1", fournisseur_id: "f-a", doc_type: "bon_commande", doc_numero: "BC-1", date_doc: "2026-07-01", montant_ht: 999 },
  { ...base, id: "x2", fournisseur_id: "f-a", doc_type: "accuse_reception", doc_numero: null, date_doc: "2026-07-01", montant_ht: 888 },
  { ...base, id: "x3", fournisseur_id: "f-a", statut_facturation: "facture", doc_numero: "F-1", date_doc: "2026-07-01", montant_ht: 777 },
  { ...base, id: "x4", fournisseur_id: "f-a", facture_id: "fa-1", doc_numero: "F-2", date_doc: "2026-07-01", montant_ht: 666 },
  { ...base, id: "x5", fournisseur_id: "f-a", remplace_par_id: "c1", doc_numero: "F-3", date_doc: "2026-07-01", montant_ht: 555 },
  { ...base, id: "x6", fournisseur_id: "f-a", doc_numero: "F-4", date_doc: "2026-07-01", montant_ht: 444 }, // lié à un BL de facture
];
const FACTURES_BL = [{ commande_id: "x6" }, { commande_id: null }];
const res = () => blEnAttenteParFournisseur({ commandes: COMMANDES, facturesBl: FACTURES_BL, fournisseurs: FOURNISSEURS, chantiers: CHANTIERS, aujourdhui: AUJOURDHUI });
const docDe = (r, id) => r.fournisseurs.flatMap((g) => g.docs).find((d) => d.id === id);

// ─── 1. Ce qui est en attente ────────────────────────────────────────────────
test("1. bons de commande / accusés (estEngagement), facturés, rattachés, remplacés, liés à une facture : écartés", () => {
  const r = res();
  const ids = r.fournisseurs.flatMap((g) => g.docs.map((d) => d.id)).sort();
  assert.deepEqual(ids, ["c1", "c2", "c3", "c4", "c5", "c6", "c7"]);
  for (const t of TYPES_ENGAGEMENT) assert.equal(estBlEnAttente({ ...base, id: "e", doc_type: t }), false, t);
  assert.equal(estBlEnAttente({ ...base, id: "b" }), true);
  assert.equal(estBlEnAttente({ ...base, id: "b" }, new Set(["b"])), false, "lié à un BL de facture");
  assert.equal(estBlEnAttente(null), false);
  // Le module s'appuie sur le critère unique du rapprochement.
  assert.match(lire("src/Renovation/blEnAttente.mjs"), /import \{ estEngagement \} from "\.\/rapprochementFactures\.mjs"/);
});

// ─── 2. Ancienneté ───────────────────────────────────────────────────────────
test("2. ancienneté : > 45 j à réclamer, 45 j récent, date absente = « date inconnue » (jamais 0 jour), date future signalée", () => {
  assert.equal(SEUIL_RECLAMATION_JOURS, 45);
  assert.equal(ancienneteJours("2026-10-15", AUJOURDHUI), 46);
  assert.equal(ancienneteJours("2026-10-16", AUJOURDHUI), 45);
  assert.equal(ancienneteJours(null, AUJOURDHUI), null);
  assert.equal(ancienneteJours("", AUJOURDHUI), null);
  assert.equal(ancienneteJours("pas une date", AUJOURDHUI), null);
  assert.equal(ancienneteJours("2026-10-15", undefined), null, "sans date du jour : inconnue, pas d'horloge cachée");
  // Passage à l'heure d'hiver (fin octobre) sans décalage d'un jour.
  assert.equal(ancienneteJours("2026-10-24", "2026-10-26"), 2);
  assert.equal(etatAnciennete(46), ETATS.A_RECLAMER);
  assert.equal(etatAnciennete(45), ETATS.RECENT);
  assert.equal(etatAnciennete(null), ETATS.DATE_INCONNUE);
  assert.equal(etatAnciennete(-3), ETATS.DATE_FUTURE);
  assert.equal(texteAnciennete(null), "date inconnue");
  assert.equal(texteAnciennete(0), "aujourd'hui");
  assert.equal(texteAnciennete(1), "1 jour");
  assert.equal(texteAnciennete(52), "52 jours");
  const r = res();
  assert.equal(docDe(r, "c1").etat, ETATS.A_RECLAMER);
  assert.equal(docDe(r, "c2").etat, ETATS.RECENT);
  const c4 = docDe(r, "c4");
  assert.equal(c4.jours, null);
  assert.equal(c4.etat, ETATS.DATE_INCONNUE);
  assert.equal(c4.texteAnciennete, "date inconnue");
  assert.equal(c4.date, null);
  assert.equal(c4.ancienneSaisie, true);
  assert.equal(docDe(r, "c6").etat, ETATS.DATE_FUTURE);
});

// ─── 3. Montants ─────────────────────────────────────────────────────────────
test("3. montant : en-tête, sinon somme des lignes ; ni l'un ni l'autre = inconnu (pas 0), compté à part", () => {
  assert.equal(montantDocumentCts({ montant_ht: 12.34 }), 1234);
  assert.equal(montantDocumentCts({ montant_ht: null, lignes: [{ prix_total: 1.1 }, { prix_total: null }, { prix_total: 2.2 }] }), 330);
  assert.equal(montantDocumentCts({ montant_ht: null, lignes: [] }), null);
  assert.equal(montantDocumentCts({ montant_ht: "", lignes: [{ prix_total: null }] }), null);
  assert.equal(montantDocumentCts({ montant_ht: 0 }), 0, "0 saisi reste 0");
  const r = res();
  assert.equal(docDe(r, "c3").montant, 10);
  assert.equal(docDe(r, "c4").montant, null);
  const a = r.fournisseurs.find((g) => g.nom === "GROSSISTE ALPHA");
  assert.equal(a.nb, 4);
  assert.equal(a.total, 140.5);
  assert.equal(a.nbMontantInconnu, 1);
  assert.equal(a.nbAReclamer, 1);
  assert.equal(a.totalAReclamer, 120.5);
  assert.equal(a.nbDateInconnue, 1);
  assert.equal(a.nbAnciennesSaisies, 1);
  assert.equal(a.plusAncienJours, 46);
  assert.equal(r.total.nb, 7);
  assert.equal(r.total.total, 448.5);
  assert.equal(r.total.nbAReclamer, 2);
  assert.equal(r.total.totalAReclamer, 420.5);
  assert.equal(r.total.nbDateInconnue, 2);
  assert.equal(r.total.nbDateFuture, 1);
});

test("4. même chiffre que « Achats par mois » (colonne « saisi ») pour chaque document daté et chiffré", () => {
  const r = res();
  const lignes = COMMANDES.flatMap((c) => (c.lignes || []).map((l) => ({ ...l, commande_id: c.id })));
  const achats = listerAchats({ commandes: COMMANDES.map(({ lignes: _l, ...c }) => c), lignes, fournisseurs: FOURNISSEURS, moisCourant: "2026-11" });
  const saisiPar = new Map(achats.map((x) => [x.id, x.saisi]));
  let compares = 0;
  for (const d of r.fournisseurs.flatMap((g) => g.docs)) {
    if (d.montantCts == null || !saisiPar.has(d.id)) continue;
    assert.equal(d.montantCts, saisiPar.get(d.id), d.id);
    compares++;
  }
  assert.ok(compares >= 4, `${compares} documents comparés`);
  // Le module accepte aussi les lignes à plat (forme de « Achats par mois »).
  const r2 = blEnAttenteParFournisseur({ commandes: COMMANDES.map(({ lignes: _l, ...c }) => c), lignes, facturesBl: FACTURES_BL, fournisseurs: FOURNISSEURS, chantiers: CHANTIERS, aujourdhui: AUJOURDHUI });
  assert.deepEqual(r2.total, r.total);
});

// ─── 5. Chantiers, fournisseurs, ordre ───────────────────────────────────────
test("5. chantiers des lignes ; sans chantier / chantier introuvable affichés comme tels", () => {
  const r = res();
  assert.deepEqual(docDe(r, "c2").chantiers, ["APPART EXEMPLE", "MAISON FICTIVE"]);
  assert.deepEqual(docDe(r, "c3").chantiers, ["MAISON FICTIVE"]);
  assert.deepEqual(docDe(r, "c4").chantiers, [CHANTIER_NON_RENSEIGNE]);
  assert.deepEqual(docDe(r, "c5").chantiers, [CHANTIER_INCONNU]);
  assert.deepEqual(docDe(r, "c6").chantiers, [CHANTIER_NON_RENSEIGNE]);
});

test("6. regroupement par fournisseur, à réclamer d'abord ; documents du plus ancien au plus récent, date inconnue à la fin", () => {
  const r = res();
  assert.deepEqual(r.fournisseurs.map((g) => g.nom), ["NEGOCE BETA", "GROSSISTE ALPHA", FOURNISSEUR_NON_RENSEIGNE]);
  const a = r.fournisseurs.find((g) => g.nom === "GROSSISTE ALPHA");
  assert.deepEqual(a.docs.map((d) => d.id), ["c1", "c2", "c3", "c4"]);
  const b = r.fournisseurs.find((g) => g.nom === "NEGOCE BETA");
  assert.deepEqual(b.docs.map((d) => d.id), ["c5", "c6"]);
  assert.equal(docDe(r, "c1").libelleType, "Bon de livraison");
  assert.equal(docDe(r, "c3").libelleType, "Ticket");
  assert.equal(docDe(r, "c7").numero, null);
  const vide = blEnAttenteParFournisseur({ aujourdhui: AUJOURDHUI });
  assert.deepEqual(vide.fournisseurs, []);
  assert.equal(vide.total.nb, 0);
});

// ─── 7. Module pur ───────────────────────────────────────────────────────────
test("7. module pur : ni Supabase, ni horloge ; façade .js", () => {
  const src = lire("src/Renovation/blEnAttente.mjs").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
  assert.doesNotMatch(src, /supabase/i);
  assert.doesNotMatch(src, /Date\.now|new Date\(/);
  assert.equal(lire("src/Renovation/blEnAttente.js").trim(), 'export * from "./blEnAttente.mjs";');
  const page = lire("src/Renovation/PageBlEnAttente.jsx");
  assert.match(page, /blEnAttenteParFournisseur\(\{ \.\.\.donnees, aujourdhui \}\)/, "la page passe la date du jour au module");
  assert.match(page, /data-bl-attente-erreur/, "lecture en échec : message, pas une liste vide");
});

// ─── 8. Droits d'accès : admin seulement ─────────────────────────────────────
test("8. page enregistrée pour admin SEULEMENT (décision du 30/11/2026), auto-grant admin en place, menus et route", () => {
  const acc = lire("src/access.js");
  const pages = acc.slice(acc.indexOf("export const PAGES_RENOVATION"), acc.indexOf("export const PAGES_INVEST"));
  assert.match(pages, /\{ id: "bl-en-attente",\s+label: "BL en attente de facture"\s+\}/);
  const bloc = acc.match(/export const ROLE_PAGES_DEFAULT_RENOVATION = \{([\s\S]*?)\n\};/)[1];
  const roles = {};
  for (const m of bloc.matchAll(/(\w+): \[([\s\S]*?)\]/g)) roles[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual(Object.keys(roles).filter((r) => roles[r].includes("bl-en-attente")), ["admin"]);
  assert.match(acc, /const adminMissing = adminDefault\.filter\(\(p\) => !adminSaved\.includes\(p\)\);/, "auto-grant admin en fin de loadAccessConfig");
  const nav = lire("src/Renovation/Navigation.jsx");
  const repli = nav.match(/const ROLE_PAGES = \{([\s\S]*?)\n\};/)[1];
  for (const m of repli.matchAll(/(\w+): \[([\s\S]*?)\]/g)) {
    assert.equal(m[2].includes('"bl-en-attente"'), m[1] === "admin", `repli du menu ${m[1]}`);
  }
  for (const liste of ["ALL_NAV_ITEMS", "allNav"]) {
    assert.match(nav.match(new RegExp(`const ${liste} = \\[([\\s\\S]*?)\\n\\];`))[1], /id:"bl-en-attente"/, liste);
  }
  assert.match(lire("src/App.jsx"), /p==="bl-en-attente"\s+&& \(canAccess\(role,"bl-en-attente"\)\s+\? <PageBlEnAttente T=\{T\} branch=\{branch\}\/> : <AccesRefuse T=\{T\} page="bl-en-attente"\/>\)/);
});

test("9. branché dans le workflow factures-v2 ; entrée au Journal des MAJ", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /node scripts\/verif-bl-en-attente\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  assert.match(lire("src/Renovation/journalMaj.js"), /\{ id: "bl-en-attente", label: "BL en attente de facture" \}/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
