#!/usr/bin/env node
// Projet « Issue d'un projet client », tâche 2 : geste « Le projet ne se fait pas → retour à la recherche ».
//
//   node scripts/verif-invest-retour-recherche.mjs
//
// Vérifie, sans base (Node pur), sur des données fictives (exemple issu des tests, données fictives) :
//   1. motif obligatoire ; « Autre » sans précision refusé ; précision facultative ailleurs ;
//   2. ordre des écritures : étapes après la Recherche → Recherche → tâches → bien ;
//   3. seules les étapes APRÈS la Recherche bougent (les « à venir » restent telles quelles) ;
//   4. Recherche « en cours », prochaine action « Relancer la recherche », sans échéance, Profero ;
//      depuis « terminée » le motif est bien ajouté au commentaire (exigé par la base) ;
//   5. tâches ouvertes des étapes remises à venir → « non concerné » ; tâches faites intactes ;
//   6. bien : acquisition abandonnée avec date et motif (colonnes existantes) ; acte signé ou déjà
//      abandonnée jamais proposée ; sans acquisition, dit clairement ;
//   7. étape d'opération : jamais remise à venir, listée comme non concernée ;
//   8. message d'échec partiel exact ;
//   9. geste absent avant / sur la Recherche, sur un dossier clos, sans Recherche ;
//  10. écran : rien n'est supprimé (aucun .delete( dans le chemin du geste), une écriture à la fois,
//      arrêt au premier refus, récapitulatif puis confirmation, largeur tenue.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as RR from "../src/Invest/dossiers/retourRecherche.mjs";
import { CLES_ETAPES } from "../src/Invest/dossiers/parcours.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ── Dossier fictif ──────────────────────────────────────────────────────────
const D = "dossier-fictif";
const ligne = (etape, statut, extra = {}) => ({
  id: `e-${etape}`, dossier_id: D, operation_id: null, etape, statut, commentaire: null,
  prochaine_action: null, prochaine_action_id: null, echeance: null,
  balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "client" : null, ...extra,
});
const LIGNES = [
  ligne("signature", "terminee"), ligne("collecte", "terminee"), ligne("documents", "terminee"),
  ligne("analyse", "terminee"), ligne("strategie", "terminee"),
  ligne("recherche", "terminee", { commentaire: "Note ancienne" }),
  ligne("opportunites", "terminee"),
  ligne("financement", "bloquee", { blocage_motif: "Banque", prochaine_action: "Relancer la banque", echeance: "2026-12-20", balle: "banque" }),
  ligne("structuration", "a_venir"),
  ligne("acquisition", "en_cours", { balle: "notaire" }),
  ligne("suivi", "a_venir"),
];
const TACHES = [
  { id: "t1", action_title: "Dossier bancaire", status: "a_faire", etape: "financement", dossier_id: D },
  { id: "t2", action_title: "Offre de prêt", status: "fait", etape: "financement", dossier_id: D },
  { id: "t3", action_title: "Compromis", status: "en_cours", etape: "acquisition", dossier_id: D },
  { id: "t4", action_title: "Bloquée", status: "bloque", etape: "acquisition", dossier_id: D },
  { id: "t5", action_title: "Déjà non concerné", status: "non_concerne", etape: "acquisition", dossier_id: D },
  { id: "t6", action_title: "Tâche de structuration", status: "a_faire", etape: "structuration", dossier_id: D },
  { id: "t7", action_title: "Tâche de recherche", status: "a_faire", etape: "recherche", dossier_id: D },
  { id: "t8", action_title: "Autre dossier", status: "a_faire", etape: "financement", dossier_id: "autre" },
];
const ACQS = [
  { id: "a1", libelle: "Maison fictive", offre_acceptee_le: "2026-10-01", compromis_signe_le: null, acte_signe_le: null, abandon_le: null },
  { id: "a2", libelle: "Immeuble fictif", offre_acceptee_le: "2026-09-01", compromis_signe_le: "2026-10-15", acte_signe_le: null, abandon_le: null },
  { id: "a3", libelle: "Déjà signé", compromis_signe_le: "2026-05-01", acte_signe_le: "2026-07-01", abandon_le: null },
  { id: "a4", libelle: "Déjà abandonné", abandon_le: "2026-06-01", acte_signe_le: null },
];
const JOUR = "2026-12-17";
const INSTANT = "2026-12-17T10:00:00.000Z";
const preparer = (saisie, extra = {}) => RR.preparerRetourRecherche({
  lignes: LIGNES, taches: TACHES, acquisitions: ACQS, saisie, monId: "u-moi", aujourdhui: JOUR, maintenantIso: INSTANT, ...extra,
});
const OK = { motif: "financement_refuse", precision: "", acquisition_id: "a2" };

test("1. motif obligatoire ; « Autre » sans précision refusé ; précision facultative sinon", () => {
  assert.deepEqual(RR.MOTIFS_RETOUR_RECHERCHE.map((m) => m.libelle), ["Financement refusé", "Urbanisme refusé", "Le vendeur se retire", "Autre"]);
  assert.match(preparer({ ...OK, motif: "" }).erreurs[0], /Choisissez pourquoi/);
  assert.equal(preparer({ ...OK, motif: "" }).ecritures.length, 0);
  const autreVide = preparer({ ...OK, motif: "autre", precision: "   " });
  assert.equal(autreVide.ecritures.length, 0); assert.match(autreVide.erreurs[0], /obligatoire pour « Autre »/);
  assert.equal(RR.texteMotifRetour({ motif: "autre", precision: "Client muté" }).texte, "Client muté");
  assert.equal(RR.texteMotifRetour({ motif: "urbanisme_refuse" }).texte, "Urbanisme refusé");
  assert.equal(RR.texteMotifRetour({ motif: "vendeur_retire", precision: "succession" }).texte, "Le vendeur se retire — succession");
  // Bien à choisir quand il y en a ; aucune horloge : date et instant obligatoires.
  assert.match(preparer({ ...OK, acquisition_id: "" }).erreurs[0], /bien abandonné/);
  assert.match(preparer(OK, { aujourdhui: "" }).erreurs[0], /Date du jour/);
  assert.match(preparer(OK, { maintenantIso: "" }).erreurs[0], /Heure/);
});

test("2. ordre des écritures : étapes après la Recherche → Recherche → tâches → bien", () => {
  const r = preparer(OK);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.ecritures.map((e) => e.type), ["etape_a_venir", "etape_a_venir", "etape_a_venir", "recherche", "taches_non_concerne", "acquisition_abandon"]);
  assert.deepEqual(r.ecritures.filter((e) => e.type === "etape_a_venir").map((e) => e.etape), ["opportunites", "financement", "acquisition"], "dans l'ordre du parcours");
});

test("3. seules les étapes après la Recherche bougent ; les « à venir » restent telles quelles", () => {
  const r = preparer(OK);
  const touchees = new Set(r.ecritures.filter((e) => e.type.startsWith("etape") || e.type === "recherche").map((e) => e.etape));
  for (const cle of ["signature", "collecte", "documents", "analyse", "strategie", "structuration", "suivi"]) assert.ok(!touchees.has(cle), cle);
  const fin = r.ecritures.find((e) => e.etape === "financement");
  assert.equal(fin.patch.statut, "a_venir");
  assert.equal(fin.patch.date_debut, null); assert.equal(fin.patch.date_fin, null);
  assert.equal(fin.patch.echeance, null); assert.equal(fin.patch.prochaine_action, null); assert.equal(fin.patch.prochaine_action_id, null);
  // Rien n'est perdu : l'ancienne prochaine action et l'échéance sont gardées dans le commentaire, avec le motif.
  assert.equal(fin.patch.commentaire, "17/12/2026 · Remise à venir : Financement refusé (bien abandonné : Immeuble fictif) (prochaine action retirée : « Relancer la banque » ; échéance retirée : 20/12/2026)");
  assert.deepEqual(RR.ETAPES_APRES_RECHERCHE, CLES_ETAPES.slice(CLES_ETAPES.indexOf("recherche") + 1));
});

test("4. Recherche en cours, « Relancer la recherche », sans échéance, Profero ; motif ajouté au commentaire", () => {
  const rech = preparer(OK).ecritures.find((e) => e.type === "recherche");
  assert.deepEqual(rech.patch, {
    statut: "en_cours", prochaine_action: "Relancer la recherche", prochaine_action_id: null, echeance: null,
    balle: "profero", balle_utilisateur_id: "u-moi", balle_tiers_libelle: null,
    commentaire: "Note ancienne\n17/12/2026 · Retour à la recherche : Financement refusé (bien abandonné : Immeuble fictif)",
  });
  // Recherche déjà en cours : pas de changement de statut, mêmes informations.
  const enCours = LIGNES.map((l) => (l.etape === "recherche" ? { ...l, statut: "en_cours", balle: "client", echeance: "2027-01-10" } : l));
  const p = preparer(OK, { lignes: enCours }).ecritures.find((e) => e.type === "recherche").patch;
  assert.ok(!("statut" in p)); assert.equal(p.echeance, null); assert.equal(p.balle, "profero");
  // Sans collaborateur identifié : Profero quand même, collaborateur non précisé.
  assert.equal(preparer(OK, { monId: "" }).ecritures.find((e) => e.type === "recherche").patch.balle_utilisateur_id, null);
});

test("5. tâches ouvertes des étapes remises à venir → « non concerné » ; faites et autres intactes", () => {
  const t = preparer(OK).ecritures.find((e) => e.type === "taches_non_concerne");
  assert.deepEqual(t.ids, ["t1", "t3", "t4"]);
  assert.deepEqual(t.patch, { status: "non_concerne", updated_at: INSTANT }, "patch de tacheEtat (pas de completed_at)");
  for (const id of ["t2", "t5", "t6", "t7", "t8"]) assert.ok(!t.ids.includes(id), `${id} intacte`);
  // Aucune tâche ouverte : pas d'écriture de tâches.
  const sans = preparer(OK, { taches: TACHES.filter((x) => !["t1", "t3", "t4"].includes(x.id)) });
  assert.ok(!sans.ecritures.some((e) => e.type === "taches_non_concerne"));
  assert.match(sans.recap.phrase, /0 tâche passée « non concerné »/);
});

test("6. bien abandonné : date + motif, historique gardé ; acte signé / déjà abandonné jamais proposés", () => {
  assert.deepEqual(RR.acquisitionsAbandonnables(ACQS).map((a) => a.id), ["a2", "a1"], "plus avancée d'abord, a3 et a4 exclues");
  const a = preparer(OK).ecritures.find((e) => e.type === "acquisition_abandon");
  assert.deepEqual(a, { type: "acquisition_abandon", id: "a2", libelle: "Immeuble fictif", patch: { abandon_le: JOUR, abandon_motif: "Financement refusé", updated_at: INSTANT } });
  assert.match(preparer({ ...OK, acquisition_id: "a3" }).erreurs[0], /ne peut plus être marqué abandonné/);
  const aucun = preparer({ ...OK, acquisition_id: RR.SANS_BIEN });
  assert.ok(!aucun.ecritures.some((e) => e.type === "acquisition_abandon"));
  assert.equal(aucun.recap.sansBienRaison, "aucun bien choisi");
  const sansAcq = preparer({ ...OK, acquisition_id: RR.SANS_BIEN }, { acquisitions: [] });
  assert.equal(sansAcq.recap.sansBienRaison, "aucune acquisition en cours enregistrée dans l'onglet Acquisition");
  assert.equal(sansAcq.recap.phrase, "3 étapes remises à venir, 3 tâches passées « non concerné », aucun bien marqué abandonné, Recherche rouverte");
  assert.equal(preparer(OK).recap.phrase, "3 étapes remises à venir, 3 tâches passées « non concerné », bien « Immeuble fictif » marqué abandonné, Recherche rouverte");
});

test("7. étape d'opération : jamais remise à venir, dite non concernée", () => {
  const avecOp = [...LIGNES, { ...ligne("financement", "en_cours"), id: "op-fin", operation_id: "op-1" }];
  const r = preparer(OK, { lignes: avecOp });
  assert.ok(!r.ecritures.some((e) => e.id === "op-fin"));
  assert.deepEqual(r.recap.ignorees, ["8. Financement (étape d'opération : non remise à venir par ce geste)"]);
});

test("8. message d'échec partiel exact", () => {
  const { ecritures } = preparer(OK);
  assert.equal(RR.messageEchecRetourRecherche(ecritures, 3, "Enchaînement interdit."),
    "Retour à la recherche interrompu : Recherche rouverte (« Relancer la recherche », sans échéance) impossible (Enchaînement interdit). "
    + "Déjà fait : étape 7. Opportunités remise à venir ; étape 8. Financement remise à venir ; étape 10. Acquisition remise à venir. "
    + "Pas fait : Recherche rouverte (« Relancer la recherche », sans échéance) ; 3 tâches passées « non concerné » ; bien « Immeuble fictif » marqué abandonné. "
    + "Rien n'a été supprimé ; terminez les points restants à la main (étapes, tâches, onglet Acquisition).");
  assert.match(RR.messageEchecRetourRecherche(ecritures, 0, ""), /Rien n'a été modifié\. Pas fait : étape 7\. Opportunités remise à venir/);
  assert.match(RR.messageEchecRetourRecherche(ecritures, 0, ""), /\(raison inconnue\)/);
});

test("9. geste absent avant / sur la Recherche, dossier clos, sans Recherche", () => {
  for (const cle of ["signature", "collecte", "documents", "analyse", "strategie", "recherche"]) {
    assert.equal(RR.gesteRetourRechercheDisponible(cle, { lignes: LIGNES }), false, cle);
  }
  for (const cle of ["opportunites", "financement", "structuration", "acquisition", "suivi"]) {
    assert.equal(RR.gesteRetourRechercheDisponible(cle, { lignes: LIGNES }), true, cle);
    assert.equal(RR.gesteRetourRechercheDisponible(cle, { lignes: LIGNES, clos: true }), false, `${cle} clos`);
  }
  const sansRecherche = LIGNES.filter((l) => l.etape !== "recherche");
  assert.equal(RR.gesteRetourRechercheDisponible("financement", { lignes: sansRecherche }), false);
  assert.match(preparer(OK, { lignes: sansRecherche }).erreurs[0], /pas d'étape Recherche/);
});

test("10. écran : récapitulatif puis confirmation, une écriture à la fois, arrêt au premier refus, rien supprimé, largeur tenue", () => {
  const ECRAN = sansCommentaires(lire("src/Invest/dossiers/RetourRecherche.jsx"));
  const CARTE = sansCommentaires(lire("src/Invest/dossiers/DossierInvestCard.jsx"));
  const MODULE = sansCommentaires(lire("src/Invest/dossiers/retourRecherche.mjs"));
  for (const [nom, src] of [["RetourRecherche.jsx", ECRAN], ["retourRecherche.mjs", MODULE]]) {
    assert.ok(!/\.delete\(/.test(src), `${nom} : aucune suppression`);
    assert.ok(!/\.(insert|upsert|rpc)\(/.test(src), `${nom} : aucune autre écriture`);
  }
  assert.ok(!/\.delete\(/.test(CARTE), "panneau : aucune suppression");
  // Module pur.
  assert.ok(!/supabase|Date\.now|new Date\(\)/.test(MODULE), "module pur : ni base, ni horloge");
  assert.equal(lire("src/Invest/dossiers/retourRecherche.js").trim().split("\n").pop(), 'export * from "./retourRecherche.mjs";');
  // Écritures exécutées une par une, dans l'ordre préparé, arrêt au premier refus avec le message exact.
  assert.match(ECRAN, /for \(let i = 0; i < ecritures\.length; i \+= 1\) \{\s*const raison = await executer\(ecritures\[i\]\);\s*if \(raison\) \{[\s\S]{0,80}onTermine\?\.\(\{ ok: false, message: messageEchecRetourRecherche\(ecritures, i, raison\) \}\);\s*return;/);
  assert.match(ECRAN, /\.select\("id"\)/); assert.match(ECRAN, /if \(obtenu < attendu\)/, "0 ligne = refus, pas un succès");
  assert.match(ECRAN, /acquisition_abandon: "invest_dossier_acquisitions"/);
  // Confirmation explicite après le récapitulatif.
  assert.match(ECRAN, /À confirmer : \{preparation\.recap\.phrase\}/);
  assert.match(ECRAN, /onClick=\{confirmer\}/); assert.match(ECRAN, />Voir le récapitulatif</);
  // Lecture impossible : dite, aucun formulaire.
  assert.match(ECRAN, /Lecture impossible \(\{lecture\.erreur\}\) : le retour à la recherche ne peut pas être préparé\./);
  // Largeur : contenus en minmax(0,1fr), champ pleine largeur sans débordement.
  assert.match(ECRAN, /gridTemplateColumns: "minmax\(0,1fr\)"/);
  assert.match(ECRAN, /width: "100%", boxSizing: "border-box", minWidth: 0/);
  assert.ok(!/minWidth: \d{3}/.test(ECRAN), "aucune largeur minimale fixe");
  // Panneau : dans « Autres actions », seulement là où le module le permet ; échec partiel affiché puis rechargement.
  assert.match(CARTE, /const retourPossible = gesteRetourRechercheDisponible\(cle, \{ clos, lignes: lignesDossier \}\);/);
  assert.match(CARTE, /\{autres && retourPossible && \(/);
  assert.match(CARTE, /onTermine=\{\(\{ ok, message: txt \}\) => \{ setRetour\(false\); setAlerteRetour\(ok \? "" : txt\); onEnregistre\(txt\); \}\}/);
  assert.match(CARTE, /lignesDossier=\{etapes\}/);
  assert.match(lire("src/Invest/dossiers/FicheDossier.jsx"), /lignesDossier=\{donnees\.etapes\}/);
  // Workflow : une étape dans un lot rapides-*.
  const WF = lire(".github/workflows/verifications.yml");
  const i = WF.indexOf("run: node scripts/verif-invest-retour-recherche.mjs");
  assert.ok(i > 0, "branché dans verifications.yml");
  const avant = WF.slice(0, i);
  assert.ok(avant.lastIndexOf("\n  rapides-") > avant.lastIndexOf("\n  base-embarquee-") && avant.lastIndexOf("\n  rapides-") > avant.lastIndexOf("\n  dependances-"), "dans un lot rapides-*");
  assert.match(avant.slice(avant.lastIndexOf("- name:")), /^- name: '[^\n]+'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+$/);
});

let ok = 0;
for (const [nom, fn] of cas) {
  try { fn(); ok += 1; console.log(`  ✓ ${nom}`); } catch (e) { console.error(`  ✗ ${nom}\n    ${e.message}`); process.exitCode = 1; }
}
console.log(`\n${ok}/${cas.length} vérifications réussies (exemple issu des tests, données fictives)`);
