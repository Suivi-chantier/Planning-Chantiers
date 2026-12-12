// Vérifie la tâche 10 du projet refonte-page-operation-fiche-chantier
// (présentation de la page d'UNE opération, demande de François du 05/12/2026) :
//   - module pur bandeauOperation.mjs : chaque case du bandeau reprend une
//     valeur DÉJÀ calculée, et une absence reste écrite (« … », « illisible »,
//     « incomplet », « non calculable », « pas de relevé »), jamais 0 ;
//   - page Opération : bandeau MobileHero branché sur les mêmes variables que
//     les onglets (agg, courbe de production, total Facturation, QCD global),
//     actions de l'en-tête conservées ;
//   - facturation lue une seule fois (useFacturationOperation) et partagée
//     entre le bandeau et l'onglet ;
//   - menu d'onglets en pastilles, toujours accessible et défilant.
// Aucun réseau, aucune base : exemple issu des tests, données fictives.
//   node scripts/verif-bandeau-operation.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tuilesBandeauOperation, dernierPointProduction, TONS_BANDEAU_OP, ATTENTE } from "../src/Renovation/bandeauOperation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const eur = (v) => `${Math.round(v)} €`;          // mise en forme fictive
const eurF = (v) => `F${Math.round(v)}`;          // celle de l'onglet Facturation (fictive)
const tuile = (ts, cle) => ts.find((t) => t.cle === cle);

// exemple issu des tests, données fictives
const AGG = { vendu: 100000, nbAvecPhasage: 3, nbChantiers: 4, avancement: 62, margePrev: 15000, margeProbable: 12000 };
const SERIE = { renseigne: true, points: [
  { mois: "2026-10", label: "octobre 2026", cumul: 40000 },
  { mois: "2026-11", label: "novembre 2026", cumul: 61000 },
] };
const FACT_OK = { aucunLogement: false, incomplet: [], total: { ref: 100000, emis: 55000, encaisse: 50000, resteAFacturer: 45000, aEmettre: 2 } };
const QCD_ROUGE = { etat: "ok", pris: [{ id: "a" }, { id: "b" }], global: { statut: "rouge", determinants: [{ id: "b", nom: "LOT B" }], incomplets: [] } };

const complet = () => tuilesBandeauOperation({
  charge: true, agg: AGG, eur,
  production: { attendu: true, pret: true, erreur: null, serie: SERIE },
  facturation: { autorise: true, resultat: FACT_OK, erreur: null, eur: eurF },
  qcd: { agregat: QCD_ROUGE, libelle: "Alerte", erreur: null },
});

test("1. module pur (ni Supabase, ni horloge, ni navigateur) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/bandeauOperation.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/localStorage|window\.|document\./.test(s), "aucun effet de bord navigateur");
  assert.match(lire("src/Renovation/bandeauOperation.js"), /export \* from "\.\/bandeauOperation\.mjs"/);
});

test("2. six cases, dans l'ordre, chacune ouvre son onglet", () => {
  const ts = complet();
  assert.deepEqual(ts.map((t) => t.cle), ["vendu", "avancement", "production", "marges", "facturation", "qcd"]);
  assert.deepEqual(ts.map((t) => t.onglet), ["financier", "tableau-de-bord", "financier", "financier", "facturation", "tableau-de-bord"]);
});

test("3. valeurs reprises telles quelles (aucune nouvelle formule)", () => {
  const ts = complet();
  assert.equal(tuile(ts, "vendu").valeur, "100000 €");
  assert.equal(tuile(ts, "vendu").sous, "3/4 logements chiffrés", "même sous-titre que la carte Vendu HT");
  assert.equal(tuile(ts, "avancement").valeur, "62%");
  assert.equal(tuile(ts, "avancement").barre, 62);
  assert.equal(tuile(ts, "production").valeur, "61000 €", "dernier point de la courbe");
  assert.match(tuile(ts, "production").sous, /novembre 2026/);
  assert.equal(tuile(ts, "marges").valeur, "15000 € → 12000 €");
  assert.equal(tuile(ts, "marges").sous, "Écart −3000 € (probable − prévue)", "même phrase que la carte partagée");
  assert.equal(tuile(ts, "marges").tonSous, TONS_BANDEAU_OP.ATTENTION);
  assert.equal(tuile(ts, "facturation").valeur, "F55000", "mise en forme de l'onglet Facturation");
  assert.match(tuile(ts, "facturation").sous, /reste à facturer F45000 · 2 échéances à émettre/);
  assert.equal(tuile(ts, "qcd").valeur, "Alerte");
  assert.equal(tuile(ts, "qcd").statutQcd, "rouge");
  assert.match(tuile(ts, "qcd").sous, /Rouge : LOT B/);
});

test("4. chargement : « … » partout, jamais 0", () => {
  const ts = tuilesBandeauOperation({ charge: false, agg: { vendu: 0 }, eur,
    production: { attendu: true }, facturation: { autorise: true, resultat: null }, qcd: { agregat: null } });
  for (const t of ts) {
    assert.equal(t.valeur, ATTENTE, `${t.cle} en attente`);
    assert.ok(!/0 €/.test(t.valeur));
  }
});

test("5. impossibilités écrites en clair", () => {
  const ts = tuilesBandeauOperation({
    charge: true, agg: { vendu: 0, nbAvecPhasage: 0, nbChantiers: 2, avancement: 0, margePrev: 0, margeProbable: 0 }, eur,
    production: { attendu: false },
    facturation: { autorise: true, resultat: { aucunLogement: false, incomplet: [{ nom: "LOT A" }], total: null }, erreur: null },
    qcd: { agregat: { etat: "aucun", pris: [], global: {} } },
  });
  assert.equal(tuile(ts, "vendu").valeur, "non renseigné");
  assert.equal(tuile(ts, "avancement").valeur, "non calculable");
  assert.equal(tuile(ts, "production").valeur, "pas de relevé");
  assert.equal(tuile(ts, "marges").valeur, "non calculable");
  assert.equal(tuile(ts, "facturation").valeur, "incomplet");
  assert.match(tuile(ts, "facturation").sous, /LOT A/);
  assert.equal(tuile(ts, "qcd").valeur, "aucun logement en cours");
});

test("6. lectures en échec : « illisible », jamais une valeur", () => {
  const ts = tuilesBandeauOperation({
    charge: true, agg: AGG, eur,
    production: { attendu: true, pret: false, erreur: "réseau" },
    facturation: { autorise: true, resultat: { aucunLogement: false, incomplet: [{ nom: "X" }], total: null }, erreur: "réseau" },
    qcd: { agregat: QCD_ROUGE, libelle: "Alerte", erreur: "réseau" },
  });
  assert.equal(tuile(ts, "production").valeur, "illisible");
  assert.equal(tuile(ts, "facturation").valeur, "illisible");
  assert.match(tuile(ts, "qcd").sous, /illisibles/);
});

test("7. production : mois-trou en fin de courbe → dernier point lisible, trou signalé", () => {
  const serie = { renseigne: true, points: [...SERIE.points, { mois: "2026-12", label: "décembre 2026", cumul: null }] };
  assert.equal(dernierPointProduction(serie).point.mois, "2026-11");
  const t = tuile(tuilesBandeauOperation({ charge: true, agg: AGG, eur, production: { attendu: true, pret: true, serie }, qcd: {} }), "production");
  assert.equal(t.valeur, "61000 €");
  assert.match(t.sous, /1 mois suivant incomplet/);
  const vide = tuile(tuilesBandeauOperation({ charge: true, agg: AGG, eur, production: { attendu: true, pret: true, serie: { renseigne: false, points: [], raison: "Aucun logement n'a de relevé de production." } }, qcd: {} }), "production");
  assert.equal(vide.valeur, "pas de relevé");
  assert.equal(vide.sous, "Aucun logement n'a de relevé de production.");
});

test("8. Facturation : case absente sans accès aux fiches (même droit que l'onglet)", () => {
  const ts = tuilesBandeauOperation({ charge: true, agg: AGG, eur, production: {}, facturation: { autorise: false }, qcd: {} });
  assert.ok(!tuile(ts, "facturation"));
});

test("9. marge probable négative : alerte, comme la carte partagée", () => {
  const t = tuile(tuilesBandeauOperation({ charge: true, agg: { ...AGG, margeProbable: -500 }, eur, qcd: {} }), "marges");
  assert.equal(t.tonValeur, TONS_BANDEAU_OP.ALERTE);
  assert.equal(t.tonSous, TONS_BANDEAU_OP.ALERTE);
});

// ─── Page Opération ─────────────────────────────────────────────────────────
const page = lire("src/Renovation/PageOperations.jsx");

test("10. bandeau MobileHero branché sur les variables de la page", () => {
  assert.match(page, /Présentation \(demande de François du 05\/12\/2026/);
  assert.match(page, /<MobileHero accent=/);
  assert.match(page, /tuilesBandeauOperation\(\{\s*charge: etat\.charge, agg, eur,/);
  assert.match(page, /serie: productionOp \}/, "courbe de production du diagramme");
  assert.match(page, /resultat: facturationOp\.resultat, erreur: facturationOp\.erreur, eur: eurFacturation/, "total de l'onglet Facturation");
  assert.match(page, /agregat: tableauDeBord\.agregat, libelle: libelleGlobalQCDOperation\(tableauDeBord\.agregat\)/, "voyant QCD global");
  assert.match(page, /onClick=\{\(\) => setOnglet\(t\.onglet\)\}/, "clic sur une case = son onglet");
  assert.match(page, /onClick=\{\(\) => ouvrirOp\(null\)\}/, "retour à la liste");
  assert.match(page, /onClick=\{\(\) => setOnglet\("client"\)\}/, "« Modifier » ouvre l'onglet Client");
});

test("11. facturation lue une fois, partagée entre bandeau et onglet", () => {
  assert.match(page, /const facturationOp = useFacturationOperation\(\{/);
  assert.match(page, /actif: !!selection && !!onOpenChantier/, "même droit que l'onglet");
  assert.match(page, /<FacturationOperation T=\{T\} acc=\{acc\} facturation=\{facturationOp\}/);
  const f = sansCommentaires(lire("src/Renovation/FacturationOperation.jsx"));
  assert.match(f, /export function useFacturationOperation\(/);
  assert.equal((f.match(/agregerFacturationOperation\(/g) || []).length, 1, "un seul calcul du total");
  assert.match(f, /data-facturation-cartes/, "cartes sur téléphone");
});

test("12. QCD : un seul libellé global, partagé", () => {
  const q = lire("src/Renovation/QCDOperation.jsx");
  assert.match(q, /export function libelleGlobalQCDOperation\(agregat\)/);
  assert.match(q, /const libGlobal = libelleGlobalQCDOperation\(agregat\);/);
});

test("13. tableau des logements : mêmes valeurs pour le tableau et les cartes du téléphone", () => {
  assert.match(page, /const valeursLogement = \(c\) =>/);
  assert.match(page, /data-operation-logements-cartes/);
  assert.equal((page.match(/eurMarge\(b\.margeATerminaison\)/g) || []).length, 1, "une seule écriture par valeur");
});

test("14. menu en pastilles, accessible et défilant", () => {
  const m = lire("src/Renovation/MenuOngletsHorizontal.jsx");
  assert.match(m, /role="tablist"/);
  assert.match(m, /role="tab"/);
  assert.match(m, /overflowX: "auto"/);
  assert.match(m, /boxShadow: estActif \?/);
});

test("15. journal des mises à jour", () => {
  assert.ok(lire("src/Renovation/journalMaj.js").includes('titre: "Page Opération : nouvelle présentation"'));
});

console.log(`\n${n} vérifications « bandeau de la page Opération » réussies.`);
