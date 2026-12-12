// Vérifie la tâche 12 du projet refonte-page-operation-fiche-chantier
// (présentation de la LISTE des opérations, demande de François du 05/12/2026) :
//   - module pur listeOperations.mjs : les cases du bandeau reprennent les
//     compteurs de repartirOperationsParOnglet et les SOMMES des valeurs déjà
//     affichées sur les cartes ; un total partiel le dit (« dont N opérations
//     sans chiffrage »), une absence reste écrite, jamais 0 ;
//   - page Opérations (vue liste) : bandeau MobileHero, onglets en pastilles
//     avec compteurs, une carte MobileCard par opération, mêmes expressions de
//     montants qu'avant, onglet mémorisé dans « operations_onglet », clic sur
//     une carte = ouvrirOp(op.id) comme avant.
// Aucun réseau, aucune base : exemple issu des tests, données fictives.
//   node scripts/verif-liste-operations.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  tuilesStatutsOperations, tuilesTotauxOnglet, avancementCarteOperation, apercuLogements,
  estOperationChiffree, TONS_LISTE_OP, ATTENTE,
} from "../src/Renovation/listeOperations.mjs";
import { ONGLETS_OPERATIONS, repartirOperationsParOnglet } from "../src/Renovation/navigationOperations.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const eur = (v) => `${Math.round(v)} €`; // mise en forme fictive
const tuile = (ts, cle) => ts.find((t) => t.cle === cle);

// exemple issu des tests, données fictives
const E = (id, nbLog, agg) => ({ op: { id, nom: id }, chantiersOp: Array.from({ length: nbLog }, (_, i) => ({ id: `${id}-${i}`, nom: `${id} lot ${i}`, statut: "en_cours" })), agg });
const A = E("A", 3, { vendu: 100000, margeAvancement: 8000, nbAvecPhasage: 3, avancement: 40 });
const B = E("B", 2, { vendu: 50000, margeAvancement: -2000, nbAvecPhasage: 1, avancement: 10 });
const C = E("C", 1, { vendu: 0, margeAvancement: 0, nbAvecPhasage: 0, avancement: 0 });

test("1. module pur : ni Supabase, ni horloge, ni navigateur ; façade .js présente", () => {
  const s = sansCommentaires(lire("src/Renovation/listeOperations.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/localStorage|window\.|document\./.test(s), "aucun effet de bord");
  assert.match(lire("src/Renovation/listeOperations.js"), /export \* from "\.\/listeOperations\.mjs"/);
});

test("2. cases statut = compteurs de repartirOperationsParOnglet, dans l'ordre des onglets", () => {
  const ops = [{ id: "o1" }, { id: "o2" }, { id: "o3" }];
  const chantiers = [{ id: "c1", operation_id: "o1", statut: "en_cours" }, { id: "c2", operation_id: "o2", statut: "a_l_etude" }];
  const r = repartirOperationsParOnglet(ops, chantiers);
  const cases = tuilesStatutsOperations({ compteurs: r.compteurs, ongletActif: "en_cours" });
  assert.deepEqual(cases.map((c) => c.cle), ONGLETS_OPERATIONS.map((o) => o.id));
  assert.deepEqual(cases.map((c) => c.libelle), ONGLETS_OPERATIONS.map((o) => o.label));
  assert.deepEqual(cases.map((c) => c.valeur), ONGLETS_OPERATIONS.map((o) => String(r.compteurs[o.id])));
  assert.deepEqual(cases.filter((c) => c.actif).map((c) => c.cle), ["en_cours"]);
  assert.ok(tuilesStatutsOperations({ compteurs: null }).every((c) => c.valeur === ATTENTE), "lecture en cours : « … », pas 0");
});

test("3. totaux de l'onglet = sommes des cartes ; opération sans chiffrage signalée, hors total", () => {
  const ts = tuilesTotauxOnglet({ charge: true, entrees: [A, B, C], eur, libelleOnglet: "En cours" });
  assert.equal(tuile(ts, "vendu").valeur, eur(150000));
  assert.match(tuile(ts, "vendu").sous, /^dont 1 opération sans chiffrage/);
  assert.equal(tuile(ts, "vendu").tonSous, TONS_LISTE_OP.ATTENTION);
  assert.equal(tuile(ts, "marge").valeur, eur(6000), "somme des marges affichées (A + B)");
  assert.equal(tuile(ts, "marge").tonValeur, TONS_LISTE_OP.OK);
  assert.match(tuile(ts, "marge").sous, /dont 1 opération sans chiffrage/);
  assert.equal(tuile(ts, "logements").valeur, "6");
  assert.match(tuile(ts, "logements").sous, /^dont 2 sans phasage — hors chiffres$/);
});

test("4. totaux complets : aucune mention de total partiel ; marge négative en alerte", () => {
  const ts = tuilesTotauxOnglet({ charge: true, entrees: [B], eur });
  assert.match(tuile(ts, "vendu").sous, /toutes chiffrées/);
  assert.ok(!/sans chiffrage/.test(tuile(ts, "vendu").sous));
  assert.equal(tuile(ts, "marge").tonValeur, TONS_LISTE_OP.ALERTE);
});

test("5. impossibilités visibles : lecture, onglet vide, rien de chiffré, sans logement — jamais 0", () => {
  for (const t of tuilesTotauxOnglet({ charge: false, entrees: [A], eur })) assert.equal(t.valeur, ATTENTE);
  for (const t of tuilesTotauxOnglet({ charge: true, entrees: [], eur })) assert.equal(t.valeur, "aucune opération");
  const nonChiffre = tuilesTotauxOnglet({ charge: true, entrees: [C], eur });
  assert.equal(tuile(nonChiffre, "vendu").valeur, "non renseigné");
  assert.equal(tuile(nonChiffre, "marge").valeur, "non calculable");
  const vide = tuilesTotauxOnglet({ charge: true, entrees: [E("V", 0, { vendu: 0, margeAvancement: 0, nbAvecPhasage: 0, avancement: 0 })], eur });
  assert.equal(tuile(vide, "vendu").valeur, "aucun logement");
  assert.equal(tuile(vide, "logements").sous, "aucun logement rattaché");
  const toutes = [...tuilesTotauxOnglet({ charge: true, entrees: [C], eur }), ...tuilesTotauxOnglet({ charge: true, entrees: [], eur })];
  assert.ok(toutes.every((t) => t.cle === "logements" || !/^0/.test(t.valeur)), "jamais un 0 à la place d'une absence");
});

test("6. carte : avancement « non calculable » sans logement chiffré (même règle que la page d'une opération)", () => {
  assert.deepEqual(avancementCarteOperation(A.agg), { calculable: true, texte: "40%", barre: 40 });
  assert.deepEqual(avancementCarteOperation(C.agg), { calculable: false, texte: "non calculable", barre: null });
  assert.equal(estOperationChiffree(A.agg), true);
  assert.equal(estOperationChiffree(C.agg), false);
});

test("7. aperçu des logements : ordre conservé, reste compté, nom manquant écrit", () => {
  const ap = apercuLogements([{ id: 1, nom: "a" }, { id: 2 }, { id: 3, nom: "c" }, { id: 4, nom: "d" }, { id: 5, nom: "e" }], 4);
  assert.deepEqual(ap.visibles.map((v) => v.nom), ["a", "sans nom", "c", "d"]);
  assert.equal(ap.reste, 1);
  assert.deepEqual(apercuLogements(null), { visibles: [], reste: 0, resteAvenants: 0 });
  // Projet avenants (tâche 3) : un avenant suit son logement et n'occupe pas
  // de place de logement (exemple issu des tests, données fictives).
  const av = apercuLogements([{ id: "v", nom: "a — Avenant 1", chantier_parent_id: "1" }, { id: 1, nom: "a" }, { id: 3, nom: "c" }], 1);
  assert.deepEqual(av.visibles.map((v) => [v.nom, v.niveau, v.mention]), [["a", 0, null], ["a — Avenant 1", 1, "Avenant 1"]]);
  assert.equal(av.reste, 1);
});

// ─── Page Opérations, vue liste ─────────────────────────────────────────────
const page = lire("src/Renovation/PageOperations.jsx");
const liste = page.slice(page.indexOf("// ─── VUE LISTE"), page.indexOf("// ─── VUE DÉTAILLÉE"));

test("8. bandeau MobileHero branché sur les compteurs et les cartes de l'onglet", () => {
  assert.match(page, /Liste des opérations \(tâche 12, même demande\)/);
  assert.match(liste, /<MobileHero accent=\{acc\.accent\}/);
  assert.match(liste, /tuilesStatutsOperations\(\{ compteurs: operations === null \? null : repartition\.compteurs, ongletActif \}\)/);
  assert.match(liste, /const entreesOnglet = parOperation\.filter\(\(\{ op \}\) => \(repartition\.statutParOperation\[op\.id\]\?\.statut \|\| "vide"\) === ongletActif\);/);
  assert.match(liste, /tuilesTotauxOnglet\(\{ charge: operations !== null && etat\.charge, entrees: entreesOnglet, eur,/);
  assert.match(liste, /onClick=\{\(\) => choisirOnglet\(c\.cle\)\}/, "clic sur une case = son onglet");
  // Anciens totaux du haut de page conservés, même expression.
  assert.match(liste, /const totaux = parOperation\.reduce\(\(s, e\) => \(\{ vendu: s\.vendu \+ e\.agg\.vendu, marge: s\.marge \+ e\.agg\.margeAvancement \}\), \{ vendu: 0, marge: 0 \}\);/);
  assert.ok(liste.includes("{eur(totaux.vendu)}") && liste.includes("{eur(totaux.marge)}"));
});

test("9. onglets en pastilles avec compteurs, mémorisés dans « operations_onglet »", () => {
  assert.match(liste, /<MenuOngletsHorizontal T=\{T\} acc=\{acc\} actif=\{ongletActif\} onChange=\{choisirOnglet\}/);
  assert.match(liste, /compte: repartition\.compteurs\[o\.id\] \|\| 0/);
  assert.match(page, /localStorage\.setItem\("operations_onglet", id\)/);
  assert.match(page, /localStorage\.getItem\("operations_onglet"\)/);
  const m = lire("src/Renovation/MenuOngletsHorizontal.jsx");
  assert.match(m, /o\.compte != null/);
});

test("10. cartes : même ouverture, mêmes expressions de montants, état vide de chaque onglet", () => {
  assert.match(liste, /onClick=\{\(\) => ouvrirOp\(op\.id\)\}/);
  assert.match(liste, /<MobileCard T=\{T\} accent=\{op\.couleur \|\| "#888"\}/);
  assert.ok(liste.includes('{agg.vendu > 0 ? eur(agg.vendu) : "—"}'), "vendu HT inchangé");
  assert.ok(liste.includes('{agg.vendu > 0 ? `${eur(agg.margeAvancement)}${agg.margeAvancementPct != null ? ` · ${pctTxt(agg.margeAvancementPct)}` : ""}` : "—"}'), "marge à l'avancement inchangée");
  assert.match(liste, /avancementCarteOperation\(agg\)/);
  assert.match(liste, /apercuLogements\(chantiersOp, 4\)/);
  assert.match(liste, /<BadgeStatut operation statut=\{so\.statut\}/);
  assert.match(liste, /<MobileEmptyState T=\{T\} icon=\{Building2\} title=\{ongletInfo\.vide\}\/>/);
  assert.match(liste, /\.operations-grid \{ grid-template-columns: 1fr !important; \}/, "une colonne sur téléphone");
  assert.match(liste, /Les opérations se créent dans Réglages → Opérations/);
  assert.match(liste, /onClick=\{onOuvrirAdmin\}/, "lien Réglages gardé, même condition");
});

test("11. journal des mises à jour", () => {
  assert.ok(lire("src/Renovation/journalMaj.js").includes('titre: "Opérations : nouvelle présentation de la liste"'));
});

console.log(`\n${n} vérifications « liste des opérations » réussies.`);
