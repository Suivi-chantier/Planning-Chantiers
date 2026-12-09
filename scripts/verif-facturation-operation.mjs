// Vérifie les onglets Facturation et Photo de la page Opération (projet
// refonte-page-operation-fiche-chantier, tâche 5).
// Aucun réseau, aucune base : exemples issus des tests, données fictives.
//   node scripts/verif-facturation-operation.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  facturationLogement, agregerFacturationOperation, bandeauFacturation, prochaineEcheance,
  lireReglageEcheancier, COLONNES_FACTURES_PROGBAT, COLONNES_REGLEMENTS_PROGBAT,
} from "../src/Renovation/facturationOperation.mjs";
import {
  photosDesRapports, dateRapportISO, estImagePieceJointe, photosCycleVie, galerieOperation,
} from "../src/Renovation/photosOperation.mjs";
import { etatFacturationChantier, prixVenduPhasage, avancementPhasage } from "../src/Renovation/factureAEmettre.mjs";
import { etatsCycleVie } from "../src/Renovation/cycleVie.mjs";
import { composerFacturesProgbat, croiserEcheancierProgbat } from "../src/Renovation/facturesProgbatAffichage.mjs";
import { ECHEANCIER_DEFAUT } from "../src/Renovation/facturationClient.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// ── Jeu de test (données fictives) ─────────────────────────────────────────
// Phasage V1 (plan_travaux + prix_vendu) : le marché HT vaut prix_vendu.
const phasage = (chantierId, nom, prix, meta = {}) => ({
  id: `ph-${chantierId}`, chantier_id: chantierId, chantier_nom: nom, ouvrages: [],
  prix_vendu: prix, plan_travaux: { meta },
});
const LOGS = [
  { id: "a", nom: "LOGEMENT A", statut: "en_cours" },
  { id: "b", nom: "LOGEMENT B", statut: "en_cours" },
  { id: "e", nom: "LOGEMENT E", statut: "a_l_etude" },
];
const PHASAGES = [phasage("a", "LOGEMENT A", 10000), phasage("b", "LOGEMENT B", 20000)];
const FACT_A = [
  { id: "m1", chantier_id: "a", ligne_id: "acompte", statut: "encaissee", montant_ht: 5000, date_facture: "2026-10-01" },
];
const PG_B = [
  { id: "p1", chantier_id: "b", ligne_id: "acompte", montant_ttc: 12000, date_facture: "2026-10-02", progbat_bill_id: 1 },
  { id: "p2", chantier_id: "b", ligne_id: null, montant_ttc: 600, date_facture: "2026-11-02", progbat_bill_id: 2 },
];
const REGL_B = [{ id: "r1", facture_id: "p1", montant: 12000, annule: false }];

test("1. modules purs (ni Supabase, ni horloge) et façades .js", () => {
  for (const f of ["facturationOperation", "photosOperation"]) {
    const s = sansCommentaires(lire(`src/Renovation/${f}.mjs`));
    assert.ok(!/supabase/i.test(s), `${f} : aucun import Supabase`);
    assert.ok(!/Date\.now\s*\(|new Date\(|Math\.random/.test(s), `${f} : aucune horloge`);
    assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(/.test(s), `${f} : aucun accès base`);
    assert.match(lire(`src/Renovation/${f}.js`), new RegExp(`export \\* from "\\./${f}\\.mjs"`));
  }
});

test("2. un logement = EXACTEMENT la chaîne de la fiche (mêmes fonctions, mêmes entrées)", () => {
  const l = facturationLogement({ chantier: LOGS[1], phasages: PHASAGES, facturesProgbat: PG_B, reglementsProgbat: REGL_B });
  // Recalcul témoin avec les fonctions de la fiche (FacturationChantier + PageChantiers).
  const ph = PHASAGES[1];
  const { etats } = etatsCycleVie({ meta: {}, lignes: [] });
  const { montantRefFact, etatFact } = etatFacturationChantier({
    meta: {}, echeancierDefaut: ECHEANCIER_DEFAUT, prixVendu: prixVenduPhasage(ph), factures: [],
    avancement: avancementPhasage(ph), etatsEtapes: etats,
  });
  const comp = composerFacturesProgbat(PG_B, REGL_B);
  const croisement = croiserEcheancierProgbat({ lignesEtat: etatFact.lignes, actives: comp.factures_actives, montantReference: montantRefFact.montant, totauxManuels: etatFact.totaux });
  assert.equal(l.etat, "ok");
  assert.equal(l.ref, 20000);
  assert.deepEqual(l.bandeau, bandeauFacturation({ croisement, totaux: etatFact.totaux }));
  // Acompte 50 % couvert par ProGBat et réglé : équivalent HT 10 000 €.
  assert.equal(l.bandeau.emis, 10000);
  assert.equal(l.bandeau.encaisse, 10000);
  assert.equal(l.bandeau.resteAFacturer, 10000);
  assert.equal(l.bandeau.pctEmis, 50);
  assert.equal(l.progbat.nombre, 2);
  assert.equal(l.progbat.nonRattachees, 1, "la facture ProGBat sans échéance est signalée");
});

test("3. bandeau : la fiche utilise la même fonction ; sans ProGBat = totaux manuels", () => {
  const fiche = lire("src/Renovation/FacturationChantier.jsx");
  assert.match(fiche, /import \{ bandeauFacturation \} from "\.\/facturationOperation\.js";/);
  assert.match(fiche, /const bandeau = bandeauFacturation\(\{ croisement, totaux \}\);/);
  const totaux = { emis: 1, encaisse: 2, resteAFacturer: 3, resteAEncaisser: 4, pctEmis: 5, pctEncaisse: 6 };
  assert.deepEqual(bandeauFacturation({ croisement: { actif: false }, totaux }), totaux);
  // Colonnes lues : celles de la fiche (le chantier_id en plus, pour regrouper).
  const colsFiche = fiche.match(/\.select\("(id,numero,date_facture[^"]*)"\)/)[1].split(",");
  const colsOp = COLONNES_FACTURES_PROGBAT.split(",");
  assert.deepEqual(colsOp.filter((c) => c !== "chantier_id").sort(), colsFiche.sort());
  assert.ok(fiche.includes(`.select("${COLONNES_REGLEMENTS_PROGBAT}")`), "mêmes colonnes de règlements");
});

test("4. logement avec factures manuelles : facturé = factures HT de la fiche", () => {
  const l = facturationLogement({ chantier: LOGS[0], phasages: PHASAGES, facturesManuelles: FACT_A });
  assert.equal(l.bandeau.emis, 5000);
  assert.equal(l.bandeau.encaisse, 5000);
  assert.equal(l.bandeau.resteAFacturer, 5000);
  assert.equal(l.bandeau.pctEmis, 50);
  assert.equal(l.progbat.nonRattachees, 0);
});

test("5. à l'étude / perdu / archivé : hors facturation, listés à part, hors total", () => {
  const e = facturationLogement({ chantier: LOGS[2], phasages: PHASAGES });
  assert.equal(e.etat, "exclu");
  assert.match(e.raison, /pas de facturation : à l'étude/);
  assert.match(facturationLogement({ chantier: { id: "p", nom: "P", statut: "perdu" } }).raison, /perdu/);
  assert.match(facturationLogement({ chantier: { id: "z", nom: "Z", statut: "en_cours", archive_le: "2026-01-01" } }).raison, /archivé/);
});

test("6. impossibilités visibles : lecture échouée, sans phasage, plusieurs phasages, phasage trouvé par le nom", () => {
  const err = facturationLogement({ chantier: LOGS[0], phasages: PHASAGES, erreur: "réseau coupé" });
  assert.equal(err.etat, "indisponible");
  assert.match(err.raison, /facturation illisible : réseau coupé/);
  assert.equal(err.bandeau, undefined, "jamais de zéro à la place d'une lecture échouée");
  assert.match(facturationLogement({ chantier: { id: "x", nom: "QQQ", statut: "en_cours" }, phasages: PHASAGES }).raison, /aucun phasage/);
  const doubles = [...PHASAGES, phasage("a", "LOGEMENT A", 1)];
  assert.match(facturationLogement({ chantier: LOGS[0], phasages: doubles }).raison, /2 phasages/);
  assert.match(facturationLogement({ chantier: { id: "c", nom: "LOGEMENT", statut: "en_cours" }, phasages: PHASAGES }).raison, /par le nom/);
});

test("7. total = somme des valeurs affichées ; incomplet nomme les logements manquants", () => {
  const a = facturationLogement({ chantier: LOGS[0], phasages: PHASAGES, facturesManuelles: FACT_A });
  const b = facturationLogement({ chantier: LOGS[1], phasages: PHASAGES, facturesProgbat: PG_B, reglementsProgbat: REGL_B });
  const e = facturationLogement({ chantier: LOGS[2], phasages: PHASAGES });
  const ag = agregerFacturationOperation([a, b, e]);
  assert.deepEqual(ag.total && { ref: ag.total.ref, emis: ag.total.emis, encaisse: ag.total.encaisse, reste: ag.total.resteAFacturer },
    { ref: a.ref + b.ref, emis: a.bandeau.emis + b.bandeau.emis, encaisse: a.bandeau.encaisse + b.bandeau.encaisse, reste: a.bandeau.resteAFacturer + b.bandeau.resteAFacturer });
  assert.deepEqual(ag.exclus.map((l) => l.id), ["e"]);
  const ko = facturationLogement({ chantier: LOGS[1], phasages: PHASAGES, erreur: "x" });
  const ag2 = agregerFacturationOperation([a, ko]);
  assert.equal(ag2.total, null, "pas de total partiel présenté comme un total");
  assert.deepEqual(ag2.incomplet.map((l) => l.nom), ["LOGEMENT B"]);
  assert.equal(agregerFacturationOperation([e]).aucunLogement, true);
});

test("8. prochaine échéance : à émettre d'abord, sinon prévue, jamais une échéance couverte par ProGBat", () => {
  const lignes = [
    { id: "acompte", nom: "Acompte", statut: "a_emettre", montantAttendu: 100, declencheurLibelle: "à la signature du devis" },
    { id: "solde", nom: "Solde", statut: "attente", montantAttendu: 5, declencheurLibelle: "à la réception des travaux" },
  ];
  assert.equal(prochaineEcheance({ lignes }).type, "a_emettre");
  const couverte = { parLigne: new Map([["acompte", {}]]) };
  const p = prochaineEcheance({ lignes, croisement: couverte });
  assert.equal(p.type, "prevue");
  assert.equal(p.nom, "Solde");
  assert.equal(prochaineEcheance({ lignes: [] }).type, "sans_echeancier");
  assert.equal(prochaineEcheance({ lignes: [{ id: "x", statut: "encaissee" }] }).type, "aucune");
});

test("9. réglage Admin de l'échéancier : lu comme la fiche (vide → défaut)", () => {
  assert.equal(lireReglageEcheancier(null).echeancier, null);
  assert.equal(lireReglageEcheancier({ lignes: [] }).echeancier, null);
  assert.equal(lireReglageEcheancier({ lignes: [{ id: "u", nom: "Unique", pct: 100, declencheur: { type: "reception" } }] }).echeancier.length, 1);
});

test("10. écran Facturation : lecture seule, mêmes filtres que la fiche, total incomplet écrit", () => {
  const s = sansCommentaires(lire("src/Renovation/FacturationOperation.jsx"));
  for (const verbe of [".insert(", ".update(", ".upsert(", ".delete(", ".rpc("]) assert.ok(!s.includes(verbe), `aucun ${verbe}`);
  assert.match(s, /\.eq\("source", "manuel"\)/);
  assert.match(s, /\.eq\("source", "progbat"\)/);
  assert.match(s, /"echeancier_facturation"/);
  assert.match(s, /Total incomplet/);
  assert.match(s, /Gérer sur la fiche/);
  assert.match(s, /Facturation illisible/);
});

test("11. page Opération : ordre des onglets et droit lu tel quel (onOpenChantier)", () => {
  const p = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  const ordre = ["tableau-de-bord", "facturation", "financier", "photo", "chemin-de-fer", "planifier", "client"]
    .map((id) => p.indexOf(`{ id: "${id}"`));
  assert.ok(ordre.every((i) => i > 0), "tous les onglets présents");
  assert.deepEqual([...ordre].sort((x, y) => x - y), ordre, "ordre voulu par François");
  assert.match(p, /onglet === "facturation" && onOpenChantier \?/);
  assert.match(p, /onglet === "photo" && onOpenChantier \?/);
  assert.match(lire("src/App.jsx"), /onOpenChantier=\{canAccess\(role,"chantiers"\) \? ouvrirFicheChantier : null\}/);
});

test("12. photos : découpage des comptes rendus comme la galerie de la fiche, dates JJ/MM/AAAA lues", () => {
  assert.equal(dateRapportISO("30/11/2026"), "2026-11-30");
  assert.equal(dateRapportISO("1/2/2026"), "2026-02-01");
  assert.equal(dateRapportISO("2026-12-01T08:00:00Z"), "2026-12-01");
  assert.equal(dateRapportISO("n'importe quoi"), null);
  const r = photosDesRapports([
    { ouvrier: "Kev", date_rapport: "30/11/2026", photos_chantier: ["https://x/1.jpg", ""], taches: [{ planifie: "Bandes", photos: ["https://x/2.jpg"] }] },
    { ouvrier: "Lu", date_rapport: "01/12/2026", taches: null },
  ]);
  assert.deepEqual(r.map((p) => [p.url, p.legende, p.date]), [["https://x/1.jpg", "Vue chantier", "2026-11-30"], ["https://x/2.jpg", "Bandes", "2026-11-30"]]);
  // Même découpage que la fiche : depuis la tâche 8, la fiche affiche la même
  // galerie (PhotosOperation → photosDesRapports), filtrée sur le chantier.
  const fiche = lire("src/Renovation/PageChantiers.jsx");
  assert.match(fiche, /<PhotosOperation T=\{T\} acc=\{acc\} chantiersOp=\{chantiersPhoto\}/);
  assert.match(lire("src/Renovation/PhotosOperation.jsx"), /photosDesRapports\(/);
});

test("13. photos : preuves du cycle de vie retenues seulement si ce sont des images", () => {
  assert.equal(estImagePieceJointe({ path: "a/b.pdf", type: "application/pdf" }), false);
  assert.equal(estImagePieceJointe({ path: "a/b.jpg", type: "image/jpeg" }), true);
  assert.equal(estImagePieceJointe({ path: "a/photo.HEIC", nom: "photo.HEIC" }), true);
  assert.equal(estImagePieceJointe({ nom: "x.jpg" }), false, "sans chemin, rien à afficher");
  const p = photosCycleVie({ etats: { devis_signe: { pieces_jointes: [{ path: "p/1.png", type: "image/png", date: "2026-10-01T10:00:00Z" }, { path: "p/2.pdf", type: "application/pdf" }] } }, nomEtape: () => "Devis signé" });
  assert.deepEqual(p.map((x) => [x.path, x.legende, x.date]), [["p/1.png", "Devis signé", "2026-10-01"]]);
});

test("14. galerie : par logement (ordre de l'opération), photo du bâtiment d'abord, puis jours récents d'abord", () => {
  const g = galerieOperation({
    chantiersOp: [{ id: "a", nom: "A" }, { id: "b", nom: "B" }],
    parChantier: {
      a: { batiment: "https://x/bat.jpg", equipe: [
        { url: "u1", date: "2026-11-01" }, { url: "u2", date: null }, { url: "u3", date: "2026-11-30" }, { url: "u4", date: "2026-11-30" },
      ], cycleVie: [] },
    },
  });
  assert.equal(g.total, 5);
  assert.deepEqual(g.logements.map((l) => l.id), ["a", "b"]);
  assert.deepEqual(g.logements[0].jours.map((j) => j.date), ["batiment", "2026-11-30", "2026-11-01", "sans-date"]);
  assert.equal(g.logements[1].total, 0);
  assert.equal(galerieOperation({ chantiersOp: [{ id: "a" }] }).total, 0);
});

test("15. écran Photo : lecture seule, vignettes réduites et paresseuses, messages vide / erreur", () => {
  const s = sansCommentaires(lire("src/Renovation/PhotosOperation.jsx"));
  for (const verbe of [".insert(", ".update(", ".upsert(", ".delete(", ".upload(", ".rpc("]) assert.ok(!s.includes(verbe), `aucun ${verbe}`);
  assert.match(s, /photoTransform\(photo\.url, \{ width: 256, height: 256 \}\)/);
  assert.match(s, /loading="lazy"/);
  assert.match(s, /Aucune photo pour les logements de cette opération/);
  assert.match(s, /Lecture des photos incomplète/);
  assert.match(s, /from\("rapports"\)/);
  assert.match(s, /urlDocumentChantier\(/);
});

test("16. journal des mises à jour : entrée en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.ok(j.includes('titre: "Page Opération : onglets Facturation et Photo"'));
});

console.log(`\n${n} vérifications « Opération : onglets Facturation et Photo » réussies.`);
