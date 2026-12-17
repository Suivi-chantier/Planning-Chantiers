#!/usr/bin/env node
// Projet « Issue d'un projet client », tâche 3 : geste « Signature chez le notaire ».
//
//   node scripts/verif-invest-signature-notaire.mjs
//
// Vérifie, sans base (Node pur), sur des données fictives (exemple issu des tests, données fictives) :
//   1. date de signature obligatoire, valide, pas dans le futur ; aucune horloge dans le module ;
//   2. acte PDF obligatoire (ni autre format, ni vide, ni plus de 50 Mo) ;
//   3. ordre des écritures : fichier → ligne de document → étapes d'achat → Suivi → acquisition ;
//   4. acte rangé dans le stockage existant (bucket invest-documents, chemin de la mission, table
//      invest_dossier_pieces, catégorie « acte_authentique ») ; aucun nouveau bucket ;
//   5. étapes d'achat terminées en respectant TRANSITIONS (bloquée et « à venir » passent par « en cours » ;
//      Financement / Structuration « à venir » → « non applicable » avec motif) ; date de fin = date de l'acte ;
//   6. Suivi en cours, « Lancer travaux / mise en location », sans échéance, Profero ;
//   7. dossier NON clos : aucune écriture de statut du dossier ni de date_cloture ; geste refusé sur un dossier clos ;
//   8. acquisition : acte signé à la date (colonnes réelles) ; sinon dit clairement ;
//   9. échec : dépôt raté = rien d'autre ; échec au milieu dit précisément ; rien supprimé ;
//  10. un seul module calcule « Acte signé le … », utilisé par la fiche et le récapitulatif ;
//  11. geste absent sur les étapes avant l'achat et sur Suivi ; panneau, largeur, workflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as SN from "../src/Invest/dossiers/signatureNotaire.mjs";
import { TRANSITIONS } from "../src/Invest/dossiers/transitions.mjs";
import { CLES_ETAPES } from "../src/Invest/dossiers/parcours.mjs";
import { avancementPieces, CATEGORIES_PIECES } from "../src/Invest/dossiers/piecesMission.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ── Dossier fictif ──────────────────────────────────────────────────────────
const D = "dossier-fictif";
const C = "client-fictif";
const DOSSIER = { id: D, client_id: C, statut: "actif" };
const ligne = (etape, statut, extra = {}) => ({
  id: `e-${etape}`, dossier_id: D, operation_id: null, etape, statut, commentaire: null,
  prochaine_action: null, prochaine_action_id: null, echeance: null, date_debut: null,
  balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "client" : null, ...extra,
});
const LIGNES = [
  ligne("signature", "terminee"), ligne("collecte", "terminee"), ligne("documents", "terminee"),
  ligne("analyse", "terminee"), ligne("strategie", "terminee"), ligne("recherche", "terminee"),
  ligne("opportunites", "en_cours", { date_debut: "2026-06-01" }),
  ligne("financement", "bloquee", { blocage_motif: "Banque", date_debut: "2026-09-01", balle: "banque", commentaire: "Note ancienne" }),
  ligne("structuration", "a_venir"),
  ligne("acquisition", "en_cours", { date_debut: "2026-10-01", balle: "notaire" }),
  ligne("suivi", "a_venir"),
];
const ACQS = [
  { id: "a1", libelle: "Maison fictive", compromis_signe_le: null, acte_signe_le: null, abandon_le: null },
  { id: "a2", libelle: "Immeuble fictif", compromis_signe_le: "2026-10-15", acte_signe_le: null, abandon_le: null },
  { id: "a3", libelle: "Déjà signé", compromis_signe_le: "2026-05-01", acte_signe_le: "2026-07-01", abandon_le: null },
  { id: "a4", libelle: "Abandonné", compromis_signe_le: "2026-05-01", acte_signe_le: null, abandon_le: "2026-06-01" },
];
const PDF = { nom: "Acte vente.pdf", type: "application/pdf", taille: 120000 };
const JOUR = "2026-12-17";
const SIG = "2026-12-15";
const INSTANT = "2026-12-17T10:00:00.000Z";
const H = 1797500000000;
const preparer = (saisie, extra = {}) => SN.preparerSignatureNotaire({
  dossier: DOSSIER, lignes: LIGNES, acquisitions: ACQS, pieces: [], saisie, fichier: PDF,
  monId: "u-moi", auteur: "Conseiller fictif", aujourdhui: JOUR, maintenantIso: INSTANT, horodatage: H, ...extra,
});
const OK = { date_signature: SIG, acquisition_id: "a2" };

test("1. date de signature obligatoire, valide, pas dans le futur", () => {
  assert.match(preparer({ ...OK, date_signature: "" }).erreurs[0], /date de signature/);
  assert.match(preparer({ ...OK, date_signature: "15/12/2026" }).erreurs[0], /invalide/);
  assert.match(preparer({ ...OK, date_signature: "2026-12-18" }).erreurs[0], /futur/);
  assert.deepEqual(preparer({ ...OK, date_signature: JOUR }).erreurs, [], "le jour même est accepté");
  for (const r of [preparer({ ...OK, date_signature: "" }), preparer({ ...OK, date_signature: "2026-12-18" })]) assert.equal(r.ecritures.length, 0);
  // Aucune horloge : date du jour, instant et horodatage obligatoires.
  assert.match(preparer(OK, { aujourdhui: "" }).erreurs[0], /Date du jour/);
  assert.match(preparer(OK, { maintenantIso: "" }).erreurs[0], /Heure/);
  assert.match(preparer(OK, { horodatage: null }).erreurs[0], /Horodatage/);
});

test("2. acte PDF obligatoire", () => {
  assert.match(preparer(OK, { fichier: null }).erreurs[0], /Joignez l'acte/);
  assert.match(preparer(OK, { fichier: { nom: "acte.docx", type: "application/msword", taille: 10 } }).erreurs[0], /PDF/);
  assert.match(preparer(OK, { fichier: { nom: "acte.pdf", type: "image/png", taille: 10 } }).erreurs[0], /PDF/);
  assert.match(preparer(OK, { fichier: { ...PDF, taille: 0 } }).erreurs[0], /vide/);
  assert.match(preparer(OK, { fichier: { ...PDF, taille: 51 * 1024 * 1024 } }).erreurs[0], /50 Mo/);
  assert.equal(preparer(OK, { fichier: null }).ecritures.length, 0);
  // Un acte déjà rangé à la même date : refusé (unicité de l'intitulé dans la base), rien préparé.
  const doublon = preparer(OK, { pieces: [{ genre: "piece_client", libelle: "Acte authentique signé le 15/12/2026" }] });
  assert.match(doublon.erreurs[0], /déjà rangé/); assert.equal(doublon.ecritures.length, 0);
});

test("3. ordre des écritures : fichier → document → étapes d'achat → Suivi → acquisition", () => {
  const r = preparer(OK);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.ecritures.map((e) => `${e.type}${e.etape ? `:${e.etape}:${e.vers}` : ""}`), [
    "depot_fichier", "piece_acte",
    "etape:financement:en_cours", "etape:financement:terminee",
    "etape:structuration:non_applicable",
    "etape:acquisition:terminee",
    "suivi:suivi:en_cours",
    "acquisition_acte",
  ]);
});

test("4. acte rangé dans le stockage existant (bucket, chemin de la mission, table, catégorie)", () => {
  const [depot, piece] = preparer(OK).ecritures;
  assert.equal(depot.chemin, `clients/${C}/mission/${D}/piece_client/${H}_Acte_vente.pdf`);
  assert.equal(depot.contentType, "application/pdf");
  assert.deepEqual(piece.ligne, {
    dossier_id: D, client_id: C, genre: "piece_client", categorie: "acte_authentique", libelle: "Acte authentique signé le 15/12/2026",
    obligatoire: false, statut: "recue", recu_le: SIG, chemin: depot.chemin, nom_fichier: "Acte vente.pdf", created_by: "Conseiller fictif", updated_at: INSTANT,
  });
  // Catégorie connue de l'écran Documents ; hors avancement « X / Y reçues » (ce n'est pas une pièce attendue).
  assert.ok(CATEGORIES_PIECES.some(([k, l]) => k === "acte_authentique" && l === "Acte authentique"));
  assert.deepEqual(avancementPieces([piece.ligne]), { total: 0, recues: 0, manquantesObligatoires: 0, pourcentage: null });
  const ECRAN = sansCommentaires(lire("src/Invest/dossiers/SignatureNotaire.jsx"));
  assert.match(ECRAN, /const BUCKET = "invest-documents";/);
  assert.match(ECRAN, /piece_acte: "invest_dossier_pieces"/);
  assert.ok(!/createBucket/.test(ECRAN), "aucun nouveau bucket");
  assert.match(ECRAN, /upload\(e\.chemin, fichier, \{ contentType: e\.contentType, upsert: false \}\)/, "jamais d'écrasement d'un fichier existant");
});

test("5. étapes d'achat terminées en respectant TRANSITIONS ; date de fin = date de l'acte", () => {
  const r = preparer(OK);
  for (const e of r.ecritures.filter((x) => x.type === "etape" || x.type === "suivi")) {
    assert.ok(TRANSITIONS[e.de].includes(e.vers), `${e.etape} : ${e.de} → ${e.vers} autorisé`);
  }
  const fin = r.ecritures.filter((e) => e.etape === "financement");
  assert.deepEqual(fin[0].patch, { statut: "en_cours", balle: "profero", balle_utilisateur_id: "u-moi", balle_tiers_libelle: null,
    commentaire: "Note ancienne\n17/12/2026 · Signature chez le notaire : Acte signé le 15/12/2026" });
  assert.deepEqual(fin[1].patch, { statut: "terminee", date_fin: SIG });
  const acq = r.ecritures.find((e) => e.etape === "acquisition");
  assert.deepEqual(acq.patch, { statut: "terminee", date_fin: SIG, commentaire: "17/12/2026 · Signature chez le notaire : Acte signé le 15/12/2026" });
  const str = r.ecritures.find((e) => e.etape === "structuration");
  assert.deepEqual(str.patch, { statut: "non_applicable", commentaire: "17/12/2026 · Non applicable : Acte signé le 15/12/2026 sans que cette étape ait été suivie dans le CRM" });
  // Acquisition « à venir » : en cours puis terminée, début et fin = date de l'acte.
  const av = SN.planEtapeAchat(ligne("acquisition", "a_venir"), SIG, JOUR, "u-moi");
  assert.deepEqual(av.map((e) => e.vers), ["en_cours", "terminee"]);
  assert.equal(av[0].patch.date_debut, SIG); assert.equal(av[1].patch.date_fin, SIG);
  // Terminée / non applicable : rien.
  assert.deepEqual(SN.planEtapeAchat(ligne("financement", "terminee"), SIG, JOUR), []);
  assert.deepEqual(SN.planEtapeAchat(ligne("structuration", "non_applicable"), SIG, JOUR), []);
  // En attente → terminée directement.
  assert.deepEqual(SN.planEtapeAchat(ligne("financement", "en_attente"), SIG, JOUR).map((e) => e.vers), ["terminee"]);
  // Étape commencée APRÈS l'acte : pas de date de fin antérieure au début (contrainte de la base), dit dans le récapitulatif.
  const tard = SN.planEtapeAchat(ligne("acquisition", "en_cours", { date_debut: "2026-12-16" }), SIG, JOUR);
  assert.ok(!("date_fin" in tard[0].patch)); assert.match(tard[0].note, /fin datée du jour/);
  // Étapes avant l'achat : jamais touchées (Opportunités en cours reste en cours, dite dans le récapitulatif).
  const touchees = new Set(r.ecritures.map((e) => e.etape).filter(Boolean));
  for (const cle of CLES_ETAPES.slice(0, CLES_ETAPES.indexOf("financement"))) assert.ok(!touchees.has(cle), cle);
  assert.deepEqual(r.recap.anterieures, ["7. Opportunités (En cours)"]);
  // Étape d'opération : jamais touchée.
  const avecOp = preparer(OK, { lignes: [...LIGNES, { ...ligne("financement", "en_cours"), id: "op-fin", operation_id: "op-1" }] });
  assert.ok(!avecOp.ecritures.some((e) => e.id === "op-fin"));
});

test("6. Suivi en cours, « Lancer travaux / mise en location », sans échéance, Profero", () => {
  const s = preparer(OK).ecritures.find((e) => e.type === "suivi");
  assert.deepEqual(s.patch, {
    statut: "en_cours", balle: "profero", balle_utilisateur_id: "u-moi", balle_tiers_libelle: null,
    prochaine_action: "Lancer travaux / mise en location", prochaine_action_id: null, echeance: null,
    commentaire: "17/12/2026 · Signature chez le notaire : Acte signé le 15/12/2026", date_debut: SIG,
  });
  // Suivi terminé : rouvert avec le motif (exigé par la base), sans toucher à la date de début.
  const rouvert = SN.planSuivi(ligne("suivi", "terminee", { date_debut: "2026-01-01" }), SIG, JOUR, "");
  assert.equal(rouvert.vers, "en_cours"); assert.ok(!("date_debut" in rouvert.patch)); assert.match(rouvert.patch.commentaire, /Acte signé le 15\/12\/2026/);
  assert.equal(rouvert.patch.balle_utilisateur_id, null);
  // Suivi déjà en cours : aucune écriture, prochaine action conservée.
  assert.equal(SN.planSuivi(ligne("suivi", "en_cours"), SIG, JOUR), null);
  const deja = preparer(OK, { lignes: LIGNES.map((l) => (l.etape === "suivi" ? { ...l, statut: "en_cours", balle: "client" } : l)) });
  assert.ok(!deja.ecritures.some((e) => e.type === "suivi")); assert.match(deja.recap.phrase, /Suivi déjà en cours/);
  // Sans étape Suivi : refusé.
  assert.match(preparer(OK, { lignes: LIGNES.filter((l) => l.etape !== "suivi") }).erreurs[0], /pas d'étape Suivi/);
});

test("7. dossier non clos : aucune écriture de statut ni de date_cloture ; geste refusé sur un dossier clos", () => {
  const r = preparer(OK);
  assert.deepEqual([...new Set(r.ecritures.map((e) => e.type))], ["depot_fichier", "piece_acte", "etape", "suivi", "acquisition_acte"], "aucune écriture sur le dossier lui-même");
  for (const e of r.ecritures) {
    const champs = Object.keys(e.patch || e.ligne || {});
    assert.ok(!champs.includes("date_cloture") && !champs.includes("motif_cloture"), `${e.type} : pas de clôture`);
  }
  assert.match(r.recap.phrase, /dossier non clôturé/);
  for (const statut of ["clos", "abandonne"]) assert.match(preparer(OK, { dossier: { ...DOSSIER, statut } }).erreurs[0], /clos/);
  const SOURCES = ["src/Invest/dossiers/signatureNotaire.mjs", "src/Invest/dossiers/SignatureNotaire.jsx"].map((f) => sansCommentaires(lire(f)));
  for (const src of SOURCES) {
    assert.ok(!/date_cloture|motif_cloture/.test(src), "aucune écriture de clôture");
    assert.ok(!/from\("invest_dossiers"\)\.(update|upsert|insert)/.test(src), "le dossier n'est jamais modifié");
    assert.ok(!/statut: "clos"/.test(src));
  }
});

test("8. acquisition : acte signé à la date ; sinon dit clairement", () => {
  assert.deepEqual(SN.acquisitionsSignables(ACQS, SIG).map((a) => a.id), ["a2"], "compromis requis, ni signée ni abandonnée");
  const a = preparer(OK).ecritures.find((e) => e.type === "acquisition_acte");
  assert.deepEqual(a, { type: "acquisition_acte", id: "a2", libelle: "Immeuble fictif", patch: { acte_signe_le: SIG, updated_at: INSTANT } });
  // Compromis postérieur à l'acte : impossible (contrainte de la base), dit.
  assert.deepEqual(SN.acquisitionsSignables(ACQS, "2026-10-01"), []);
  assert.match(SN.acquisitionsNonSignables(ACQS, "2026-10-01").find((x) => x.id === "a2").raison, /après la date de l'acte/);
  assert.match(preparer({ ...OK, acquisition_id: "" }).erreurs[0], /bien acheté/);
  assert.match(preparer({ ...OK, acquisition_id: "a3" }).erreurs[0], /ne peut pas recevoir l'acte/);
  const aucune = preparer({ ...OK, acquisition_id: SN.SANS_ACQUISITION });
  assert.ok(!aucune.ecritures.some((e) => e.type === "acquisition_acte")); assert.equal(aucune.recap.sansBienRaison, "aucun bien choisi");
  const vide = preparer({ date_signature: SIG }, { acquisitions: [] });
  assert.deepEqual(vide.erreurs, []);
  assert.equal(vide.recap.sansBienRaison, "aucune acquisition en cours enregistrée dans l'onglet Acquisition");
  assert.equal(vide.recap.phrase, "acte rangé dans les documents, 3 étapes d'achat mises à jour, Suivi en cours, aucun bien mis à jour dans l'onglet Acquisition, dossier non clôturé");
  const sansCompromis = preparer({ date_signature: SIG }, { acquisitions: [ACQS[0]] });
  assert.equal(sansCompromis.recap.sansBienRaison, "« Maison fictive » : compromis non renseigné dans l'onglet Acquisition");
});

test("9. échec : dépôt raté = rien d'autre ; échec au milieu dit précisément ; rien supprimé", () => {
  const { ecritures } = preparer(OK);
  for (const i of [0, 1]) {
    const m = SN.messageEchecSignature(ecritures, i, "Stockage indisponible.");
    assert.match(m, /^Signature chez le notaire non enregistrée : .* impossible \(Stockage indisponible\)\. Rien n'a été enregistré dans le dossier/);
  }
  assert.equal(SN.messageEchecSignature(ecritures, 6, "Enchaînement interdit."),
    "Signature chez le notaire interrompue : étape 11. Suivi mise en cours (« Lancer travaux / mise en location ») impossible (Enchaînement interdit). "
    + "Déjà fait : acte rangé dans les documents de la mission ; étape 8. Financement : Bloquée → En cours ; étape 8. Financement : En cours → Terminée ; "
    + "étape 9. Structuration : À venir → Non applicable ; étape 10. Acquisition : En cours → Terminée. "
    + "Pas fait : étape 11. Suivi mise en cours (« Lancer travaux / mise en location ») ; bien « Immeuble fictif » marqué acte signé. "
    + "Rien n'a été supprimé ; terminez les points restants à la main (étapes, onglet Acquisition).");
  assert.match(SN.messageEchecSignature(ecritures, 3, ""), /\(raison inconnue\)/);
  const ECRAN = sansCommentaires(lire("src/Invest/dossiers/SignatureNotaire.jsx"));
  const MODULE = sansCommentaires(lire("src/Invest/dossiers/signatureNotaire.mjs"));
  assert.ok(!/\.delete\(/.test(ECRAN) && !/\.delete\(/.test(MODULE), "aucune suppression de ligne");
  assert.ok(!/\.(upsert|rpc)\(/.test(ECRAN), "aucune autre écriture");
  // Seul retrait possible : le fichier déposé à l'instant, quand sa ligne de document est refusée (pas de fichier orphelin).
  const retraits = ECRAN.match(/\.remove\(\[.*?\]\)/g) || [];
  assert.deepEqual(retraits, [".remove([ecritures[i].chemin])"]);
  assert.match(ECRAN, /if \(ecritures\[i\]\.type === "piece_acte"\) await supabase\.storage\.from\(BUCKET\)\.remove\(\[ecritures\[i\]\.chemin\]\);/);
  // Une écriture à la fois, dans l'ordre préparé, arrêt au premier refus avec le message exact.
  assert.match(ECRAN, /for \(let i = 0; i < ecritures\.length; i \+= 1\) \{\s*const raison = await executer\(ecritures\[i\], fichier\);\s*if \(raison\) \{[\s\S]{0,260}onTermine\?\.\(\{ ok: false, message: messageEchecSignature\(ecritures, i, raison\) \}\);\s*return;/);
  assert.match(ECRAN, /return data\?\.length \? "" : REFUS;/, "0 ligne = refus, pas un succès");
});

test("10. un seul module calcule « Acte signé le … », utilisé par la fiche et le récapitulatif", () => {
  assert.equal(SN.libelleActeSigne("2026-12-15"), "Acte signé le 15/12/2026");
  assert.equal(SN.libelleActeSigne(""), "");
  const vue = SN.acteSigneVue([
    { categorie: "acte_authentique", chemin: "clients/c/mission/d/piece_client/1_a.pdf", nom_fichier: "a.pdf", recu_le: "2026-03-01" },
    { categorie: "acte_authentique", chemin: "clients/c/mission/d/piece_client/2_b.pdf", nom_fichier: "b.pdf", recu_le: "2026-12-15" },
    { categorie: "acte_authentique", chemin: null, recu_le: "2026-12-16" },
    { categorie: "identite", chemin: "x", recu_le: "2026-12-17" },
  ]);
  assert.deepEqual(vue, { libelle: "Acte signé le 15/12/2026", date: "2026-12-15", chemin: "clients/c/mission/d/piece_client/2_b.pdf", nomFichier: "b.pdf", nombre: 2 });
  assert.equal(SN.acteSigneVue([]), null, "aucun acte : rien d'affiché (jamais une date inventée)");
  assert.equal(preparer(OK).recap.libelle, "Acte signé le 15/12/2026");
  // Le texte « Acte signé le » n'est écrit que dans le module ; écrans et fiche passent par lui.
  for (const f of ["src/Invest/dossiers/ActeSigne.jsx", "src/Invest/dossiers/SignatureNotaire.jsx", "src/Invest/dossiers/FicheDossier.jsx", "src/Invest/dossiers/DossierInvestCard.jsx"]) {
    assert.ok(!/Acte signé le/.test(sansCommentaires(lire(f))), `${f} : libellé non recalculé`);
  }
  const ACTE = sansCommentaires(lire("src/Invest/dossiers/ActeSigne.jsx"));
  assert.match(ACTE, /acteSigneVue\(data \|\| \[\]\)/); assert.match(ACTE, /\{etat\.vue\.libelle\}/);
  assert.match(ACTE, /createSignedUrl\(etat\.vue\.chemin, 300\)/, "lien signé, comme l'onglet Documents");
  assert.match(ACTE, /lecture impossible/, "lecture impossible : dite");
  const FICHE = lire("src/Invest/dossiers/FicheDossier.jsx");
  assert.equal((FICHE.match(/<ActeSigne T=\{T\} dossierId=\{fiche\.dossier\.id\} version=\{rev\}/g) || []).length, 2, "les deux formes de fiche (Offre 2 et historique)");
  assert.equal(lire("src/Invest/dossiers/signatureNotaire.js").trim().split("\n").pop(), 'export * from "./signatureNotaire.mjs";');
  const MODULE = sansCommentaires(lire("src/Invest/dossiers/signatureNotaire.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(\)/.test(MODULE), "module pur : ni base, ni horloge");
});

test("11. geste seulement sur les étapes d'achat ; panneau, largeur, workflow", () => {
  for (const cle of ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites", "suivi"]) {
    assert.equal(SN.gesteSignatureNotaireDisponible(cle, { lignes: LIGNES }), false, cle);
  }
  for (const cle of ["financement", "structuration", "acquisition"]) {
    assert.equal(SN.gesteSignatureNotaireDisponible(cle, { lignes: LIGNES }), true, cle);
    assert.equal(SN.gesteSignatureNotaireDisponible(cle, { lignes: LIGNES, clos: true }), false, `${cle} clos`);
  }
  assert.equal(SN.gesteSignatureNotaireDisponible("acquisition", { lignes: LIGNES.filter((l) => l.etape !== "suivi") }), false, "sans Suivi");
  const CARTE = sansCommentaires(lire("src/Invest/dossiers/DossierInvestCard.jsx"));
  assert.match(CARTE, /const signaturePossible = gesteSignatureNotaireDisponible\(cle, \{ clos, lignes: lignesDossier \}\);/);
  assert.match(CARTE, /\{autres && signaturePossible && \(/, "dans « Autres actions »");
  assert.match(CARTE, /onTermine=\{\(\{ ok, message: txt \}\) => \{ setSignature\(false\); setAlerteSignature\(ok \? "" : txt\); onEnregistre\(txt\); \}\}/);
  assert.ok(!/\.delete\(/.test(CARTE), "panneau : aucune suppression");
  // Récapitulatif puis confirmation explicite ; lecture impossible dite.
  const ECRAN = sansCommentaires(lire("src/Invest/dossiers/SignatureNotaire.jsx"));
  assert.match(ECRAN, />Voir le récapitulatif</); assert.match(ECRAN, /onClick=\{confirmer\}/);
  assert.match(ECRAN, /Le dossier reste dans le CRM, en Suivi : il n'est pas clôturé\./);
  assert.match(ECRAN, /Lecture impossible \(\{lecture\.erreur\}\) : la signature ne peut pas être préparée\./);
  assert.match(ECRAN, /max=\{aujourdhui\}/, "le calendrier ne propose pas de date future");
  assert.match(ECRAN, /accept="application\/pdf,\.pdf"/);
  // Largeur : contenus en minmax(0,1fr), champs pleine largeur sans débordement.
  assert.match(ECRAN, /gridTemplateColumns: "minmax\(0,1fr\)"/);
  assert.match(ECRAN, /width: "100%", boxSizing: "border-box", minWidth: 0/);
  assert.ok(!/minWidth: \d{3}/.test(ECRAN), "aucune largeur minimale fixe");
  // Workflow : une étape dans un lot rapides-*.
  const WF = lire(".github/workflows/verifications.yml");
  const i = WF.indexOf("run: node scripts/verif-invest-signature-notaire.mjs");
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
