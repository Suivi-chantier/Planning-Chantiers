// Vérifie les onglets Financier, Photo et Facturation de la fiche chantier
// (projet refonte-page-operation-fiche-chantier, tâche 8) :
//   - Financier : 4 cartes + « Voir le détail des chiffres » par famille, comme
//     la page Opération ; CHAQUE valeur reprend l'expression d'origine (aucun
//     montant recalculé) ; ordre de lecture chiffres clés → diagramme →
//     détails → référence figée ; avertissements du diagramme courts, les
//     impossibilités restent dites ;
//   - Photo : galerie partagée avec la page Opération ; tri sur la vraie date
//     (« JJ/MM/AAAA » n'est pas triable comme du texte), jamais « Invalid
//     Date », plus de limite silencieuse de 120 comptes rendus ;
//   - Facturation : lecture en échec → « Facturation illisible », pas « aucune
//     facture » ; aucun calcul modifié.
// Aucun réseau, aucune base : modules purs + lecture des sources.
//   node scripts/verif-fiche-chantier-onglets-t8.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHIFFRES_FICHE, CARTES_PRINCIPALES, FAMILLES_DETAIL, CLE_DETAIL_OUVERT, ORDRE_ONGLET_FINANCIER,
  cartesManquantes, avertissementsDiagrammeChantier, lireDetailOuvert,
} from "../src/Renovation/ficheFinancierKpi.mjs";
import * as kpiOperation from "../src/Renovation/operationFinancierKpi.mjs";
import * as kpiPhasage from "../src/Renovation/phasageKpi.mjs";
import {
  trierRapportsRecentsDabord, libelleDateRapport, photosDesRapports, galerieOperation, dateRapportISO,
} from "../src/Renovation/photosOperation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const page = lire("src/Renovation/PageChantiers.jsx");
const borne = (motif, depuis = 0) => { const i = page.indexOf(motif, depuis); assert.ok(i >= 0, `présent : ${motif}`); return i; };
const iFact = borne('ongletFiche === "facturation" && (<>');
const iFin = borne('ongletFiche === "financier" && (<>');
const iPhoto = borne('ongletFiche === "photo" && (<>');
const iSuivi = borne('ongletFiche === "suivi-terrain" && (<>');
const ongletFacturation = page.slice(iFact, iFin);
const ongletFinancier = page.slice(iFin, iPhoto);
const ongletPhoto = page.slice(iPhoto, iSuivi);
const iBloc = borne("function BlocReferenceFinanciere(");
const bloc = page.slice(iBloc, borne("// ─── CALCULS", iBloc));
const iBudget = borne("const budgetChantier = selectedPhasage ? (() => {");
const calculBudget = page.slice(iBudget, borne("})() : null;", iBudget));

// ─── Module pur ─────────────────────────────────────────────────────────────
test("1. ficheFinancierKpi : module pur, façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/ficheFinancierKpi.mjs"));
  assert.ok(!/supabase|fetch\(|Date\.now|new Date\(|Math\.random/.test(s));
  assert.match(lire("src/Renovation/ficheFinancierKpi.js"), /export \* from "\.\/ficheFinancierKpi\.mjs"/);
  assert.match(lire("src/Renovation/photosOperation.js"), /export \* from "\.\/photosOperation\.mjs"/);
});

test("2. même modèle que la page Opération : 4 cartes, mêmes familles, clé de dépliant propre", () => {
  assert.deepEqual(CARTES_PRINCIPALES.map((c) => c.titre), kpiOperation.CARTES_PRINCIPALES.map((c) => c.titre));
  assert.deepEqual(FAMILLES_DETAIL.map((f) => f.titre), kpiOperation.FAMILLES_DETAIL.map((f) => f.titre));
  assert.deepEqual(cartesManquantes(), [], "chaque chiffre d'avant reste dans le détail");
  assert.equal(CLE_DETAIL_OUVERT, "pchan_kpi_detail_ouvert");
  assert.notEqual(CLE_DETAIL_OUVERT, kpiOperation.CLE_DETAIL_OUVERT);
  assert.notEqual(CLE_DETAIL_OUVERT, kpiPhasage.CLE_DETAIL_OUVERT);
  assert.equal(lireDetailOuvert("1"), true);
  assert.equal(lireDetailOuvert(null), false, "fermé par défaut");
  for (const f of FAMILLES_DETAIL) for (const c of f.cartes) assert.ok(c in CHIFFRES_FICHE, c);
  assert.deepEqual([...ORDRE_ONGLET_FINANCIER], ["chiffres-cles", "diagramme", "details", "reference-figee"]);
});

// ─── Financier : aucune valeur recalculée ───────────────────────────────────
test("3. cartes : chaque valeur est l'expression d'origine", () => {
  const EXPRESSIONS = [
    // Cartes « Finances du chantier » d'avant (mêmes valeurs, mêmes sous-titres)
    'label={finances.fin ? "Vendu HT" : "Prix marché HT"}',
    "value={fmt(finances.prixVendu)}",
    'sub={finances.fin ? "Somme des ouvrages" : "Vendu au client"}',
    "value={fmt(finances.coutMO)}",
    "value={fmt(finances.coutMat)}",
    "value={fmt(finances.fg)}",
    'label={finances.fin ? "Marge à l\'avancement" : "Marge brute"}',
    "value={fmt(finances.marge)}",
    "`${finances.margePct.toFixed(1)}% de la production · probable ${margeProbTexte}${finances.repris ? \" · chantier repris\" : \"\"}`",
    // Chantier interne : la marge probable affichée reste fmt(finances.margeProbable) ;
    // chantier sous-traité (tâche 5) : le texte du module (raison si montant absent).
    "const margeProbTexte = stFiche ? finances.fin.margeProbable.valeurTexte : fmt(finances.margeProbable);",
    "`${finances.margePct.toFixed(1)}% du marché`",
    "const couleurMargeAv = finances.marge >= 0 ? \"#22c55e\" : \"#e15a5a\";",
    // Marge probable et budget restant : valeurs du module (calcFinances)
    "fmt(finances.margeProbable)",
    "value={fmt(finances.budgetRestant)}",
    // Marge prévisionnelle : celle des totaux du budget prévisionnel
    "fmt(budgetChantier.margePrev)",
    "`Coût ${fmt(budgetChantier.coutTotalPrev)} vs ${fmt(budgetChantier.prixVendu)}`",
    // Heures : le total du « Suivi des heures par ouvrage »
    "(totalHeures.reelles / totalHeures.vendues) * 100",
    'driftH > 120 ? "#ef4444" : driftH > 100 ? "#f59e0b" : "#22c55e"',
    "`${driftH.toFixed(0)}%`",
    // Contrôle d'écart vendu, inchangé
    'finances.fin.warnings.find(w => w.code === "ecart_vendu").message',
    // Décomposition du coût total, inchangée
    "Décomposition du coût total ({fmt(finances.coutTotal)})",
  ];
  for (const e of EXPRESSIONS) assert.ok(ongletFinancier.includes(e), `onglet Financier : ${e}`);
  assert.match(ongletFinancier, /<KpiMargePrevueProbable T=\{T\}/, "carte partagée avec l'opération et le Phasage");
});

test("4. calcFinances inchangé : la fiche lit les mêmes champs du module financier", () => {
  for (const e of ["marge: b.margeAvancement,", "budgetRestant: b.budgetRestant,", "margeProbable: b.margeProbable,",
    "prixVendu: b.prixHTChantier,", "coutMO: b.coutMOTotalChantier,", "coutMat: b.coutMatChantier,", "fg: b.fgChantier,"]) {
    assert.ok(page.includes(e), e);
  }
});

test("5. budget prévisionnel : calcul déplacé tel quel, rendu inchangé", () => {
  for (const e of [
    "const coutMOPrev     = finances?.fin ? finances.moPrev : totalHVendues * tauxMoyen;",
    "const coutMOReel     = finances?.coutMO || 0;",
    "totalMatReel = totalLignes(commandeLignesSelected);",
    "const coutTotalPrev = coutMOPrev + totalMatPrev;",
    "const coutTotalReel = coutMOReel + totalMatReel;",
    "const prixVendu    = parseFloat(selectedPhasage.prix_vendu) || 0;",
    "const margePrev    = prixVendu - coutTotalPrev;",
    "const margeReel    = prixVendu - coutTotalReel;",
  ]) assert.ok(calculBudget.includes(e), `calcul du budget : ${e}`);
  assert.ok(!ongletFinancier.includes("const margePrev    ="), "plus de second calcul dans l'onglet");
  assert.match(ongletFinancier, /\} = budgetChantier;/);
  for (const l of ['"Marge prévisionnelle", v: margePrev', '"Marge constatée",      v: margeReel', '"MO prévisionnel",  v: coutMOPrev'])
    assert.ok(ongletFinancier.includes(l), `totaux du budget : ${l}`);
});

test("6. ordre de lecture : chiffres clés → diagramme → détails → référence figée", () => {
  const marques = ["Finances du chantier", "<BlocReferenceFinanciere ", "Budget prévisionnel & suivi des coûts",
    "Suivi des heures par ouvrage", "ref={setCibleReferenceFin}"];
  marques.reduce((prec, m) => { const i = ongletFinancier.indexOf(m); assert.ok(i > prec, `ordre : ${m}`); return i; }, -1);
  assert.match(bloc, /cibleReference \? createPortal\(blocReference, cibleReference\) : blocReference/,
    "référence rendue en bas de l'onglet, jamais perdue (repli sur place)");
  for (const m of ["Prendre la référence", "Reprendre une nouvelle référence", "Historique des références", "Référence indisponible"])
    assert.ok(bloc.includes(m), `bloc référence : ${m}`);
});

test("7. impossibilités visibles : pas de zéro à la place d'une donnée absente", () => {
  assert.ok(ongletFinancier.includes("Chiffres indisponibles : aucun phasage n'est lié à ce chantier."));
  assert.ok(ongletFinancier.includes("Chiffres indisponibles : le prix de vente n'est pas renseigné"));
  assert.ok(ongletFinancier.includes("non calculable : ancien phasage, sans ouvrages"), "budget restant V1");
  assert.ok(ongletFinancier.includes("dérive non calculable : aucune heure prévue"));
  assert.match(ongletFinancier, /renseigne: margePrevRens/);
  assert.match(ongletFinancier, /renseigne: !!finances\.fin/);
});

test("8. avertissements du diagramme : phrases courtes, rien de retiré", () => {
  const vide = avertissementsDiagrammeChantier({ aReference: true, recettes: { renseigne: true } });
  assert.deepEqual(vide, []);
  const sansRef = avertissementsDiagrammeChantier({ aReference: false });
  assert.equal(sansRef[0].cle, "sans-reference");
  assert.match(sansRef[0].action, /en bas de cet onglet/);
  const tout = avertissementsDiagrammeChantier({
    referenceErreur: "table absente", aReference: false,
    recettes: { renseigne: false, statut: "non_apparie" }, erreurDonnees: "pointages illisibles",
  });
  assert.deepEqual(tout.map((a) => a.cle), ["reference-illisible", "non-apparie", "donnees-illisibles"]);
  assert.ok(tout.every((a) => a.texte.length <= 130), "phrases courtes");
  assert.match(tout[0].action, /table absente/, "le message d'erreur reste dit");
  const autre = avertissementsDiagrammeChantier({ aReference: true, recettes: { renseigne: false, statut: "x", raison: "Aucune ligne" } });
  assert.equal(autre[0].action, "Aucune ligne", "raison d'origine conservée");
  assert.match(bloc, /avertissementsDiagrammeChantier\(\{/);
  // Tâche 11 : les relevés journaliers sont lus par la fiche (une seule
  // lecture, partagée avec la case « Production générée » du bandeau) et
  // reçus en paramètre : l'erreur de lecture arrive dans `erreurReleves`.
  assert.match(bloc, /<NoteProductionGeneree T=\{T\} production=\{production\} erreur=\{erreurReleves\}\/>/);
  assert.match(bloc, /const production = donnees\.charge \? productionFiche : null;/, "courbe affichée au même moment qu'avant");
});

// ─── Photo ──────────────────────────────────────────────────────────────────
const RAPPORTS = [
  { id: 1, ouvrier: "A", date_rapport: "30/11/2026", photos_chantier: ["https://x/a.jpg"] },
  { id: 2, ouvrier: "B", date_rapport: "01/12/2026", taches: [{ planifie: "Bandes", photos: ["https://x/b.jpg"] }] },
  { id: 3, ouvrier: "C", date_rapport: "30/09/2026", photos_chantier: ["https://x/c.jpg"] },
  { id: 4, ouvrier: "D", date_rapport: "pas une date", photos_chantier: ["https://x/d.jpg"] },
  { id: 5, ouvrier: "E", date_rapport: "01/12/2026", photos_chantier: ["https://x/e.jpg"] },
];

test("9. tri par vraie date : 01/12 avant 30/11 avant 30/09 ; date illisible en dernier", () => {
  // Tri alphabétique d'avant : « 30/11 » > « 30/09 » > « 01/12 » — faux.
  const alpha = RAPPORTS.slice().sort((a, b) => b.date_rapport.localeCompare(a.date_rapport)).map((r) => r.id);
  assert.notDeepEqual(alpha.slice(0, 3), [2, 5, 1]);
  assert.deepEqual(trierRapportsRecentsDabord(RAPPORTS).map((r) => r.id), [2, 5, 1, 3, 4], "tri stable, illisible en dernier");
  assert.deepEqual(trierRapportsRecentsDabord([]), []);
  const g = galerieOperation({ chantiersOp: [{ id: "c1", nom: "C1" }], parChantier: { c1: { equipe: photosDesRapports(RAPPORTS) } } });
  assert.deepEqual(g.logements[0].jours.map((j) => j.date), ["2026-12-01", "2026-11-30", "2026-09-30", "sans-date"]);
  assert.equal(g.total, 5, "aucune photo perdue");
});

test("10. aucune « Invalid Date »", () => {
  for (const v of ["30/11/2026", "1/2/2026", "2026-12-01", "pas une date", "", null, undefined]) {
    const t = libelleDateRapport(v);
    assert.ok(!/invalid|NaN/i.test(t), `${v} → ${t}`);
  }
  assert.equal(libelleDateRapport("1/2/2026"), "01/02/2026");
  assert.equal(libelleDateRapport("x"), "date inconnue");
  assert.equal(dateRapportISO("30/11/2026"), "2026-11-30");
  // Source brute : la fiche contient des chaînes « image/* » qui fausseraient
  // le retrait naïf des commentaires.
  const code = page;
  for (const m of ["new Date(ph.date)", "new Date(lightboxGal.items[lightboxGal.idx].date)"])
    assert.ok(!code.includes(m), `plus de ${m} sur un texte JJ/MM/AAAA`);
  assert.ok(!/new Date\(r\.date_rapport\)/.test(code));
  assert.match(page, /\{libelleDateRapport\(r\.date_rapport\)\}/, "Activité équipe : date convertie");
});

test("11. pas de limite silencieuse : tous les comptes rendus sont lus", () => {
  const code = page;
  const lectures = code.split('.from("rapports")').slice(1);
  assert.ok(lectures.length >= 1);
  for (const l of lectures) assert.ok(!/^[^;]*\.limit\(/.test(l.slice(0, 300)), "aucune limite sur la table rapports");
  assert.match(code, /lireToutParTranches\(\(a, b\) => supabase\s*\.from\("rapports"\)/);
  assert.match(code, /setRapportsEquipe\(trierRapportsRecentsDabord\(res\.data \|\| \[\]\)\)/);
  const galerie = sansCommentaires(lire("src/Renovation/PhotosOperation.jsx"));
  assert.match(galerie, /lireToutParTranches\(\(a, b\) => supabase\.from\("rapports"\)/);
  assert.match(galerie, /Afficher plus de photos/, "affichage par paquets");
  assert.match(galerie, /loading="lazy"/);
});

test("12. onglet Photo = galerie de l'opération filtrée sur le chantier (3 sources, lecture seule)", () => {
  assert.match(ongletPhoto, /<PhotosOperation T=\{T\} acc=\{acc\} chantiersOp=\{chantiersPhoto\} tousPhasages=\{phasages\}\s+phasagesCharges=\{!loading\} ficheChantier\/>/);
  assert.match(page, /const chantiersPhoto = useMemo\(/);
  const galerie = sansCommentaires(lire("src/Renovation/PhotosOperation.jsx"));
  for (const m of ["photosDesRapports(", "photosCycleVie(", "batiment: ph?.photo_batiment", "urlDocumentChantier("]) assert.ok(galerie.includes(m), m);
  for (const verbe of [".insert(", ".update(", ".upsert(", ".delete(", ".upload("]) assert.ok(!galerie.includes(verbe), `aucun ${verbe}`);
  assert.match(galerie, /Aucune photo pour ce chantier/);
});

// ─── Facturation ────────────────────────────────────────────────────────────
test("13. Facturation : erreur de lecture dite en clair, calcul inchangé", () => {
  assert.ok(page.includes("setFacturesClient(rf.error ? [] : (rf.data || []));"), "même lecture qu'avant");
  assert.ok(page.includes("setErreurFactures(rf.error ? (rf.error.message || String(rf.error)) : null);"));
  assert.ok(ongletFacturation.includes("Facturation illisible"));
  assert.match(ongletFacturation, /\{selectedPhasage && !erreurFactures && \(\s*<FacturationChantier T=\{T\} chantierId=\{cvChantierId\} phasageId=\{selectedPhasage\.id\}/);
  assert.match(ongletFacturation, /onClick=\{rechargerFactures\}/, "Réessayer relit la base");
  assert.ok(ongletFacturation.includes("Facturation indisponible : aucun phasage"));
  assert.match(page, /const \{ echeancierChantier, montantRefFact, etatFact \} = etatFacturationChantier\(\{/);
});

test("14. droits inchangés, hooks hors des onglets", () => {
  assert.ok(!/ficheFinancierKpi|PhotosOperation|pchan_kpi/.test(lire("src/access.js")));
  const iMenu = borne("<MenuOngletsHorizontal ");
  const vue = page.slice(iMenu, borne("{/* Lightbox galerie */}"));
  assert.ok(!/\buse[A-Z]\w*\(/.test(vue), "aucun use…() dans le rendu des onglets");
});

test("15. journal des mises à jour", () => {
  assert.ok(lire("src/Renovation/journalMaj.js").includes('titre: "Fiche chantier : onglets Financier, Photo et Facturation retravaillés"'));
});

console.log(`\n${n} vérifications « fiche chantier : Financier, Photo, Facturation » passées.`);
