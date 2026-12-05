// Vérifie les voyants QCD de la page Opération (projet refonte-page-operation-
// fiche-chantier, tâche 2) : voyant de l'opération = le plus mauvais de ses
// logements, avec les règles du fichier projet.
// Aucun réseau, aucune base : exemples issus des tests, données fictives.
//   node scripts/verif-qcd-operation.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  agregerQCDOperation, qcdLogement, statutEffectif, pireStatut, AXES_QCD,
} from "../src/Renovation/qcdOperation.mjs";
import { qcdDepuisFinance, QCD_OVERRIDE_KEYS } from "../src/Renovation/qcd.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// Un logement fictif dont les trois sommets sont imposés (qcd déjà calculé).
const log = (id, statut, sommets, extra = {}) => ({
  id, nom: id.toUpperCase(), statut,
  qcd: {
    disponible: true, raison: null,
    qcd: Object.fromEntries(AXES_QCD.map((a) => [a, { statut: sommets[a] }])),
    overrides: { qualite: null, cout: null, delai: null },
    ...extra,
  },
});
const V = { qualite: "vert", cout: "vert", delai: "vert" };

test("1. module pur : ni Supabase, ni horloge ; façade .js présente", () => {
  const s = sansCommentaires(lire("src/Renovation/qcdOperation.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun import Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(/.test(s), "aucun accès base");
  assert.match(lire("src/Renovation/qcdOperation.js"), /export \* from "\.\/qcdOperation\.mjs"/);
});

test("2. pireStatut : rouge > orange > vert ; gris jamais lu comme vert", () => {
  assert.equal(pireStatut(["vert", "orange", "rouge"]), "rouge");
  assert.equal(pireStatut(["vert", "orange"]), "orange");
  assert.equal(pireStatut(["vert", "vert"]), "vert");
  assert.equal(pireStatut(["vert", "gris"]), "gris", "un gris empêche le vert");
  assert.equal(pireStatut(["gris", "orange"]), "orange", "orange connu reste orange");
  assert.equal(pireStatut(["gris", "rouge"]), "rouge");
  assert.equal(pireStatut([]), "gris", "rien = indéterminé, pas vert");
});

test("3. un seul logement rouge → opération rouge, logement nommé", () => {
  const a = agregerQCDOperation([
    log("a", "en_cours", V),
    log("b", "en_cours", { ...V, cout: "rouge" }),
    log("c", "termine", { ...V, delai: "orange" }),
  ]);
  assert.equal(a.etat, "calcule");
  assert.equal(a.global.statut, "rouge");
  assert.deepEqual(a.global.determinants.map((l) => l.id), ["b"]);
  assert.equal(a.axes.cout.statut, "rouge");
  assert.deepEqual(a.axes.cout.determinants.map((l) => l.nom), ["B"]);
  assert.equal(a.axes.delai.statut, "orange", "terminé pris en compte");
  assert.deepEqual(a.axes.delai.determinants.map((l) => l.id), ["c"]);
  assert.equal(a.axes.qualite.statut, "vert");
  assert.equal(a.axes.qualite.determinants.length, 3);
});

test("4. À l'étude et Perdu exclus (même rouges), archivé exclu", () => {
  const a = agregerQCDOperation([
    log("a", "en_cours", V),
    log("etude", "a_l_etude", { qualite: "rouge", cout: "rouge", delai: "rouge" }),
    log("perdu", "perdu", { qualite: "rouge", cout: "rouge", delai: "rouge" }),
    { ...log("arch", "en_cours", { ...V, cout: "rouge" }), archive_le: "2026-11-01" },
  ]);
  assert.equal(a.global.statut, "vert");
  assert.deepEqual(a.pris.map((l) => l.id), ["a"]);
  assert.deepEqual(a.exclus.map((l) => l.id).sort(), ["arch", "etude", "perdu"]);
});

test("5. gris jamais lu comme vert : tous verts + un gris → gris, logement nommé", () => {
  const a = agregerQCDOperation([
    log("a", "en_cours", V),
    log("b", "en_cours", { ...V, qualite: "gris" }),
  ]);
  assert.equal(a.axes.qualite.statut, "gris");
  assert.deepEqual(a.axes.qualite.incomplets.map((l) => l.id), ["b"]);
  assert.equal(a.global.statut, "gris");
  assert.deepEqual(a.global.incomplets.map((l) => l.id), ["b"]);
  // Orange ailleurs : orange, mais le gris reste signalé.
  const b = agregerQCDOperation([log("a", "en_cours", { ...V, qualite: "orange" }), log("b", "en_cours", { ...V, qualite: "gris" })]);
  assert.equal(b.axes.qualite.statut, "orange");
  assert.deepEqual(b.axes.qualite.incomplets.map((l) => l.id), ["b"]);
});

test("6. QCD indisponible (identité avec la fiche non garantie) = gris, jamais vert", () => {
  const indispo = { id: "x", nom: "X", statut: "en_cours", qcd: qcdLogement({ indisponible: "2 phasages reliés" }) };
  assert.equal(indispo.qcd.disponible, false);
  assert.equal(indispo.qcd.raison, "2 phasages reliés");
  AXES_QCD.forEach((ax) => assert.equal(statutEffectif(indispo.qcd, ax), "gris"));
  const a = agregerQCDOperation([log("a", "en_cours", V), indispo]);
  assert.equal(a.global.statut, "gris");
  assert.deepEqual(a.global.incomplets.map((l) => l.id), ["x"]);
  assert.equal(qcdLogement({ brut: null }).disponible, false, "sans finance : indisponible");
});

test("7. opération sans logement actif : état explicite « aucun », pas vert", () => {
  for (const liste of [[], [log("e", "a_l_etude", V)], [log("p", "perdu", V)]]) {
    const a = agregerQCDOperation(liste);
    assert.equal(a.etat, "aucun");
    assert.equal(a.global.statut, null);
    AXES_QCD.forEach((ax) => assert.equal(a.axes[ax].statut, null));
  }
});

test("8. corrections à la main respectées (le forcé prime, comme sur la fiche)", () => {
  const l = log("a", "en_cours", { ...V, delai: "rouge" });
  l.qcd.overrides = { qualite: null, cout: null, delai: { statut: "vert", commentaire: "retard client", auteur: "", date: "" } };
  assert.equal(statutEffectif(l.qcd, "delai"), "vert");
  const a = agregerQCDOperation([l, log("b", "en_cours", V)]);
  assert.equal(a.axes.delai.statut, "vert");
  assert.equal(a.global.statut, "vert");
  // Forcé au rouge sur un auto vert : l'opération devient rouge.
  const m = log("m", "en_cours", V);
  m.qcd.overrides = { qualite: { statut: "rouge", commentaire: "malfaçon", auteur: "", date: "" }, cout: null, delai: null };
  assert.equal(agregerQCDOperation([m]).global.statut, "rouge");
});

test("9. qcdLogement = qcdDepuisFinance + lireOverridesQCD (mêmes entrées que la fiche)", () => {
  // exemple issu des tests, données fictives
  const brut = {
    avancementChantier: 50, heuresComparablesChantier: 70, heuresReellesTotalChantier: 70, heuresVenduesChantier: 100,
    coutMOTotalChantier: 3000, moPrevChantier: 4000, coutMatChantier: 2000, commandesPrevChantier: 2500,
  };
  const qualiteCtx = { reserves: [], controles: [], todayISO: "2026-12-05" };
  const meta = { [QCD_OVERRIDE_KEYS.cout]: { statut: "rouge", commentaire: "facture à venir" } };
  const r = qcdLogement({ brut, qualiteCtx, meta });
  assert.equal(r.disponible, true);
  assert.deepEqual(r.qcd, qcdDepuisFinance(brut, qualiteCtx), "même calcul que la fiche chantier");
  assert.equal(r.overrides.cout.statut, "rouge");
  assert.equal(statutEffectif(r, "cout"), "rouge");
  assert.equal(statutEffectif(r, "qualite"), "gris", "aucun contrôle : Qualité non évaluée");
});

test("10. branchements : page Opération, fiche chantier, mêmes colonnes contrôles / réserves", () => {
  const page = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  assert.match(page, /qcdLogement\(\{/);
  assert.match(page, /agregerQCDOperation\(logements\)/);
  assert.match(page, /finParChantier\[c\.id\]\?\.finance\.brut/, "finance brute déjà calculée (pas de recalcul)");
  assert.match(page, /plan_travaux\?\.meta/, "corrections manuelles du phasage");
  assert.match(page, /chargerQualiteQCD\(/);
  assert.match(page, /<BandeauQCDOperation /);
  const iTdb = page.indexOf('onglet === "tableau-de-bord" ?');
  const iSyn = page.indexOf("<SyntheseCycleVieOperation ");
  const iQcd = page.indexOf("<BandeauQCDOperation ");
  assert.ok(iTdb > 0 && iSyn > iTdb && iQcd > iSyn, "ordre : cycle de vie puis QCD, dans le Tableau de bord");
  // Lu tel quel : la fiche contient des chaînes « /* » (types de fichiers)
  // que le retrait naïf des commentaires prendrait pour un commentaire.
  const fiche = lire("src/Renovation/PageChantiers.jsx");
  assert.match(fiche, /\.select\(COLONNES_CONTROLES_QCD\)/);
  assert.match(fiche, /\.select\(COLONNES_RESERVES_QCD\)/);
  assert.match(fiche, /qcdDepuisFinance\(finances\.fin\.brut, qualiteCtx\)/, "calcul de la fiche inchangé");
  assert.match(fiche, /import \{ QCD_COULEURS, qcdStatutLabel \} from "\.\/qcdAffichage\.js"/, "même langage visuel");
  const donnees = lire("src/Renovation/qcdDonnees.js");
  assert.match(donnees, /COLONNES_CONTROLES_QCD = "id, groupe_id, date_controle, nb_taches, nb_conformes"/);
  assert.match(donnees, /COLONNES_RESERVES_QCD = "id, groupe_id, controle_id, statut, created_at, levee_le"/);
  const syn = lire("src/Renovation/SyntheseCycleVieOperation.jsx");
  assert.match(syn, /<VoyantQCDLogement /);
  const ui = lire("src/Renovation/QCDOperation.jsx");
  assert.match(ui, /QCD indisponible/);
  assert.match(ui, /Aucun logement en cours/);
  assert.ok(!/MenuOngletsHorizontal|qcd/i.test(lire("src/access.js")), "droits d'accès inchangés");
});

console.log(`\n${n} vérifications « QCD de l'opération » réussies.`);
