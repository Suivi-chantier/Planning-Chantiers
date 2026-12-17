#!/usr/bin/env node
// Vérifie la nouvelle présentation de la page « Bilan de semaine »
// (BilanPeriode.jsx), demande de François du 05/12/2026 :
//  - module pur bilanPeriodeAccueil.mjs : résumés des blocs repliés ; un état
//    inconnu (relevé absent, archive illisible, calcul en cours) n'est jamais
//    résumé par « aucune » ;
//  - écran : bandeau MobileHero, onglets en pastilles, « Chantiers à
//    exporter » AVANT tous les autres blocs, Alertes / Décisions attendues /
//    Tendances par lot / La semaine qui vient / Rectifications repliés par
//    défaut ;
//  - RIEN NE CHANGE fonctionnellement : même calcul partagé, même document
//    PDF, même archive des bilans exportés.
// Fichiers source et module pur (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-bilan-periode-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const A = await import("../src/Renovation/bilanPeriodeAccueil.mjs");
const T = A.TONS_RESUME;

// Exemples issus des tests, données fictives.
const PRESEL = [
  { chantierId: "c1", nom: "CHANTIER FICTIF 1", coche: true, actif: true },
  { chantierId: "c2", nom: "CHANTIER FICTIF 2", coche: false, actif: false, mention: "sans activité" },
  { chantierId: "c3", nom: "CHANTIER FICTIF 3", coche: true, actif: true },
];

test("1. Chantiers à exporter : cochés sur total", () => {
  const r = A.resumeExportBilan(PRESEL);
  assert.equal(r.coches, 2); assert.equal(r.total, 3);
  assert.equal(r.texte, "2 chantiers cochés sur 3");
  assert.equal(A.resumeExportBilan([PRESEL[0]]).texte, "1 chantier coché sur 1");
  assert.equal(A.resumeExportBilan(PRESEL.map(p => ({ ...p, coche: false }))).ton, T.ATTENTION, "rien de coché : à signaler");
  assert.equal(A.resumeExportBilan([]).texte, "aucun chantier en cours sur la période");
});

test("2. Tout cocher / tout décocher : un choix par chantier, même forme que basculer()", () => {
  assert.deepEqual(A.choixTousBilan(PRESEL, true), { c1: true, c2: true, c3: true });
  assert.deepEqual(A.choixTousBilan(PRESEL, false), { c1: false, c2: false, c3: false });
  assert.deepEqual(A.choixTousBilan(null, true), {});
});

test("3. Alertes : relevé absent ≠ aucune alerte", () => {
  const absent = A.resumeAlertesBilan({ releveDisponible: false, lignes: [] });
  assert.equal(absent.texte, "relevé pas encore disponible"); assert.equal(absent.ton, T.INCONNU); assert.equal(absent.nombre, null);
  const aucune = A.resumeAlertesBilan({ releveDisponible: true, lignes: [] });
  assert.equal(aucune.texte, "aucune alerte"); assert.equal(aucune.ton, T.OK);
  const r = A.resumeAlertesBilan({ releveDisponible: true, lignes: [
    { chantier_id: "c1", nom: "CHANTIER FICTIF 1", alertes: [{ texte: "a" }, { texte: "b" }] },
    { chantier_id: "c3", nom: "CHANTIER FICTIF 3", alertes: [{ texte: "c" }] },
  ] });
  assert.equal(r.texte, "3 alertes · 2 chantiers"); assert.equal(r.ton, T.ALERTE);
  assert.equal(A.resumeAlertesBilan(null).ton, T.INCONNU, "pas de calcul : inconnu, jamais « aucune »");
});

test("4. Décisions attendues : à arbitrer, retenues, rappels, hors devis inconnu", () => {
  const suggestions = [{ id: "s1" }, { id: "s2" }];
  const hd = { charge: true, erreur: null, decisions: [{ id: "h1" }] };
  let r = A.resumeDecisionsBilan({ rappel: [{}], suggestions, horsDevis: hd, choix: {} });
  assert.equal(r.texte, "3 à arbitrer · 1 rappel"); assert.equal(r.ton, T.ATTENTION); assert.equal(r.aArbitrer, 3);
  r = A.resumeDecisionsBilan({ rappel: [], suggestions, horsDevis: hd, choix: { s1: true, s2: false, h1: true } });
  assert.equal(r.texte, "2 retenues"); assert.equal(r.ton, T.NEUTRE);
  r = A.resumeDecisionsBilan({ rappel: [], suggestions: [], horsDevis: hd.decisions && { ...hd, decisions: [] }, choix: {} });
  assert.equal(r.texte, "rien à arbitrer"); assert.equal(r.ton, T.OK);
  r = A.resumeDecisionsBilan({ rappel: [], suggestions: [], horsDevis: { charge: true, erreur: "délai dépassé", decisions: [] } });
  assert.equal(r.texte, "hors devis indisponible"); assert.equal(r.ton, T.INCONNU, "lecture en échec : jamais « rien à arbitrer »");
  r = A.resumeDecisionsBilan({ rappel: [], suggestions: [], horsDevis: { charge: false, erreur: null, decisions: [] } });
  assert.equal(r.texte, "hors devis : chargement…"); assert.equal(r.ton, T.ATTENTE);
});

test("5. Tendances par lot : pas assez de données ≠ aucune dérive", () => {
  assert.deepEqual(A.resumeTendancesBilan({ lignes: [] }), { texte: "pas assez de données", ton: T.INCONNU });
  assert.equal(A.resumeTendancesBilan({ lignes: [{ id: 1 }, { id: 2 }] }).texte, "2 types de lot");
});

test("6. La semaine qui vient : calcul en cours / indisponible / chantiers prévus (textes de semaineQuiVientV3)", async () => {
  const { semaineQuiVientV3 } = await import("../src/Renovation/bilanDecisionsV3.mjs");
  assert.deepEqual(A.resumeSemaineQuiVientBilan(semaineQuiVientV3({ decoupe: null })), { texte: "calcul en cours", ton: T.ATTENTE });
  assert.deepEqual(A.resumeSemaineQuiVientBilan(semaineQuiVientV3({ erreur: "Phasages : délai dépassé" })), { texte: "indisponible", ton: T.INCONNU });
  const sqv = semaineQuiVientV3({ decoupe: { fenetre: { debut: "2026-12-07", fin: "2026-12-11" },
    par_chantier: [{ chantier_id: "c1", resource_ids: [], jours: ["2026-12-07"], heures_mo: 8, taches: [] }],
    chantiers_au_dela_horizon: ["c9"] }, commandes: new Map() });
  assert.deepEqual(A.resumeSemaineQuiVientBilan(sqv), { texte: "1 chantier prévu · certains au-delà de l'horizon", ton: T.ATTENTION });
  const vide = semaineQuiVientV3({ decoupe: { par_chantier: [] }, commandes: new Map() });
  assert.equal(A.resumeSemaineQuiVientBilan(vide).texte, "aucun chantier prévu");
});

test("7. Rectifications : archive illisible ≠ aucune rectification", () => {
  assert.deepEqual(A.resumeRectificationsBilan({ archiveErreur: "illisible", rectifications: [] }), { texte: "archive indisponible", ton: T.INCONNU });
  assert.deepEqual(A.resumeRectificationsBilan({ archiveErreur: null, rectifications: [] }), { texte: "aucune rectification", ton: T.OK });
  assert.equal(A.resumeRectificationsBilan({ archiveErreur: null, rectifications: [{}, {}] }).texte, "2 rectifications");
});

test("8. Bilans de clôture : chantiers à 100 %", () => {
  assert.deepEqual(A.chantiersTerminesBilan([{ avancement: 100 }, { avancement: 99.9 }, { avancement: null }]).length, 1);
});

test("9. Module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = sansCommentaires(lire("src/Renovation/bilanPeriodeAccueil.mjs"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(|import /.test(src));
  assert.match(lire("src/Renovation/bilanPeriodeAccueil.js"), /export \* from "\.\/bilanPeriodeAccueil\.mjs";/);
});

const page = sansCommentaires(lire("src/Renovation/BilanPeriode.jsx"));
const rendu = page.slice(page.indexOf("const blocExport ="));

test("10. Écran : bandeau MobileHero, onglets en pastilles", () => {
  assert.match(page, /<MobileHero /);
  assert.match(page, /<MobileTabs /);
  assert.match(page, /tuilesBandeauBilanV1\(calcul\.bandeau, calcul\.separation\)/, "mêmes tuiles que le tableau de bord");
});

test("11. Chantiers à exporter AVANT tous les autres blocs", () => {
  const retour = rendu.slice(rendu.indexOf("return ("));
  const pos = (motif) => { const i = retour.indexOf(motif); assert.ok(i >= 0, `${motif} présent`); return i; };
  const exp = pos("{blocExport}");
  for (const cle of ["synthese", "alertes", "decisions", "tendances", "semaine", "rectifications"]) {
    assert.ok(exp < pos(`section("${cle}"`), `export avant ${cle}`);
  }
  assert.match(page, /Chantiers à exporter/);
  assert.match(page, /Télécharger le PDF/);
});

test("12. Blocs secondaires repliés par défaut (seule la synthèse est dépliée)", () => {
  const sections = [...rendu.matchAll(/section\("(\w+)", \{([^}]*)\}/g)].map(m => [m[1], m[2]]);
  const cles = sections.map(s => s[0]);
  for (const c of ["alertes", "decisions", "tendances", "semaine", "rectifications"]) assert.ok(cles.includes(c), `bloc ${c}`);
  for (const [c, props] of sections) {
    if (c === "synthese") assert.match(props, /defaultOpen: true/);
    else assert.ok(!/defaultOpen/.test(props), `${c} replié par défaut`);
  }
  assert.match(lire("src/mobileUI.jsx"), /export function MobileSection\(\{[^)]*defaultOpen = false/, "MobileSection replié par défaut");
});

test("13. Rien ne change : même calcul, même PDF, même archive", () => {
  assert.match(page, /calculBilanPeriodeBaseV1\(\{ periode, donnees, enCours, choix: choixPeriode, reglages \}\)/);
  assert.match(page, /const html = documentBilanV3\(donneesExport\(\), \{ detaillee \}\);/);
  assert.match(page, /supabase\.from\("bilans_exports"\)\.insert\(ligneArchiveV3\(/);
  assert.match(page, /onClick=\{exporter\}/);
  assert.match(page, /texteProgressionAvancementV3\(s\.avancement, s\.avancementDepart\)/);
  assert.match(page, /relevé pas encore disponible/, "chantier sans relevé : toujours signalé");
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} cas réussis`);
if (echecs) process.exit(1);
