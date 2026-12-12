// ─────────────────────────────────────────────────────────────────────────────
// verif-factures-sous-traitant — chantiers sous-traités, tâche 8 (étape 5)
// (docs/projets/chantiers-sous-traites.md).
//
//   1. Module pur facturesSousTraitant.mjs (ni Supabase, ni horloge) et façade.
//   2. Fournisseur sous-traitant : nature « sous_traitance » proposée, chantier
//      sous-traité proposé s'il est seul en cours, prestation qui tient lieu
//      de BL quand la facture n'en a pas.
//   3. Franchise / autoliquidation : TVA attendue 0, mention visible, aucune
//      remarque de TVA en « points à vérifier ». Normale ou non renseigné :
//      inchangé.
//   4. Fournisseur NON sous-traitant : strictement inchangé.
//   5. Scénario complet : la facture s'impute au chantier sans écart (BL lié
//      « apparié », total HT conforme).
//   6. Branchements de l'écran (colonnes lues, façade, valeurs par défaut).
//
// Toutes les données ci-dessous sont fictives (exemples issus des tests).
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../src/Renovation/facturesSousTraitant.mjs";
import { preparerLignesBl } from "../src/Renovation/saisieBlFacture.mjs";
import { statutLiaisonBl, verifierTotalFacture } from "../src/Renovation/rapprochementFactures.mjs";
import { ligneFactureARapprocher } from "../src/Renovation/factureScannee.mjs";
import { natureSaisie } from "../src/Renovation/saisieLotNature.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// Données fictives
const FRANCHISE = { id: "f-st1", nom: "ARTISAN FICTIF", est_sous_traitant: true, regime_tva: "franchise" };
const AUTOLIQ = { id: "f-st2", nom: "BTP FICTIF", est_sous_traitant: true, regime_tva: "autoliquidation" };
const NORMALE = { id: "f-st3", nom: "SARL FICTIVE", est_sous_traitant: true, regime_tva: "normale" };
const SANS_REGIME = { id: "f-st4", nom: "EURL FICTIVE", est_sous_traitant: true, regime_tva: null };
const NEGOCE = { id: "f-neg", nom: "NÉGOCE FICTIF", est_sous_traitant: false, regime_tva: "franchise" };
const ANCIEN = { id: "f-anc", nom: "FOURNISSEUR SANS COLONNE" }; // colonnes absentes
const CH = (id, extra) => ({ id, nom: `Chantier ${id}`, statut: "en_cours", mode_execution: "sous_traite", ...extra });

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur (ni Supabase, ni horloge) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/facturesSousTraitant.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\s*\(/.test(s), "aucune horloge");
  assert.ok(!/fetch\s*\(|localStorage|window\./.test(s), "aucun effet de bord");
  assert.match(lire("src/Renovation/facturesSousTraitant.js"), /export \* from "\.\/facturesSousTraitant\.mjs";/);
});

// ─── 2. Sous-traitant : nature et chantier proposés ────────────────────────
test("2a. nature « sous_traitance » proposée pour un sous-traitant, existante et sans nouvelle nature", () => {
  for (const f of [FRANCHISE, AUTOLIQ, NORMALE, SANS_REGIME]) assert.equal(M.natureParDefautLignes(f), "sous_traitance");
  assert.equal(natureSaisie(M.NATURE_SOUS_TRAITANCE), "sous_traitance", "nature déjà connue de NATURES_COUT");
});

test("2b. chantier proposé : le seul chantier sous-traité en cours de ce sous-traitant", () => {
  const chantiers = [
    CH("c1", { sous_traitant_id: "f-st1" }),
    CH("c2", { sous_traitant_id: "f-st1", statut: "termine" }), // terminé : écarté
    CH("c3", { sous_traitant_id: "f-st1", archive_le: "2026-01-01" }), // archivé : écarté
    CH("c4", { sous_traitant_id: "f-st1", mode_execution: "interne" }), // pas sous-traité : écarté
    CH("c5", { sous_traitant_id: "f-st2" }),
  ];
  const p = M.propositionChantierFacture({ fournisseur: FRANCHISE, chantiers, propositionsReference: { propose: "c9", candidats: ["c9"] } });
  assert.deepEqual(p, { propose: "c1", candidats: ["c1"], motif: "sous_traitant" });
  assert.match(M.texteMotifProposition(p, "Chantier c1"), /Chantier c1 est le chantier sous-traité à ce fournisseur — modifiable/);
});

test("2c. plusieurs chantiers en cours, ou aucun : choix normal (référence client)", () => {
  const deux = [CH("c1", { sous_traitant_id: "f-st1" }), CH("c2", { sous_traitant_id: "f-st1", statut: "planifie" })];
  const ref = { propose: "c7", candidats: ["c7"] };
  assert.deepEqual(M.propositionChantierFacture({ fournisseur: FRANCHISE, chantiers: deux, propositionsReference: ref }), { propose: "c7", candidats: ["c7"], motif: "reference" });
  assert.deepEqual(M.propositionChantierFacture({ fournisseur: FRANCHISE, chantiers: deux }), { propose: null, candidats: [], motif: null });
  assert.deepEqual(M.propositionChantierFacture({ fournisseur: FRANCHISE, chantiers: [] }), { propose: null, candidats: [], motif: null });
});

test("2d. facture sans BL d'un sous-traitant : une prestation tient lieu de BL (HT moins frais)", () => {
  const pr = M.prestationSousTraitee({ fournisseur: FRANCHISE, bls: [], numero: " F-001 ", montantHt: "1 250,50", frais: [{ montant_ht: 10.5 }] });
  assert.equal(pr.prestation_sous_traitee, true);
  assert.equal(pr.bl_numero, "F-001");
  assert.equal(pr.montant_ht, 1240);
  assert.equal(pr.statut, "manquant");
  assert.equal(pr.commande_id, null);
  // HT illisible : jamais 0 inventé
  assert.equal(M.prestationSousTraitee({ fournisseur: FRANCHISE, bls: [], montantHt: null }).montant_ht, "");
  assert.equal(M.montantPrestation(null), null);
  // BL lus : circuit habituel, aucune prestation ajoutée
  assert.equal(M.prestationSousTraitee({ fournisseur: FRANCHISE, bls: [{ bl_numero: "B1" }], montantHt: 100 }), null);
  const lignes = M.lignesPrestation({ numero: "F-001", montant: 1240 });
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0].libelle, "Prestation sous-traitée — facture F-001");
  assert.equal(lignes[0].prix_total, 1240);
});

// ─── 3. TVA ─────────────────────────────────────────────────────────────────
test("3a. franchise / autoliquidation : TVA attendue 0 et mention visible", () => {
  assert.equal(M.tvaAttendueNulle(FRANCHISE), true);
  assert.equal(M.tvaAttendueNulle(AUTOLIQ), true);
  assert.equal(M.mentionTvaFacture(FRANCHISE), "TVA non applicable (franchise)");
  assert.equal(M.mentionTvaFacture(AUTOLIQ), "Autoliquidation");
});

test("3b. franchise / autoliquidation : aucune remarque de TVA en « points à vérifier »", () => {
  const inc = ["Aucune TVA mentionnée sur la facture", "TVA non applicable, art. 293 B du CGI", "Autoliquidation mentionnée", "Date d'échéance illisible"];
  for (const f of [FRANCHISE, AUTOLIQ]) {
    const r = M.incertitudesAAfficher(inc, f);
    assert.deepEqual(r.visibles, ["Date d'échéance illisible"], "les autres remarques restent visibles");
    assert.equal(r.masquees, 3, "le nombre masqué est dit à l'écran");
  }
});

test("3c. franchise / autoliquidation : TVA non lue = 0 €, TTC non lu = HT, valeur lue gardée", () => {
  assert.deepEqual(M.montantsTvaAEnregistrer({ montantHt: "500", montantTva: null, montantTtc: null, fournisseur: FRANCHISE }), { montant_tva: 0, montant_ttc: 500 });
  assert.deepEqual(M.montantsTvaAEnregistrer({ montantHt: 500, montantTva: 0, montantTtc: 500, fournisseur: AUTOLIQ }), { montant_tva: 0, montant_ttc: 500 });
  assert.deepEqual(M.montantsTvaAEnregistrer({ montantHt: 500, montantTva: 12, montantTtc: 512, fournisseur: FRANCHISE }), { montant_tva: 12, montant_ttc: 512 }, "une valeur lue n'est jamais effacée");
});

test("3d. régime normal ou non renseigné : comportement inchangé", () => {
  for (const f of [NORMALE, SANS_REGIME]) {
    assert.equal(M.tvaAttendueNulle(f), false);
    assert.equal(M.mentionTvaFacture(f), null);
    const inc = ["Aucune TVA mentionnée"];
    assert.deepEqual(M.incertitudesAAfficher(inc, f), { visibles: inc, masquees: 0 });
    assert.deepEqual(M.montantsTvaAEnregistrer({ montantHt: 100, montantTva: null, montantTtc: null, fournisseur: f }), { montant_tva: null, montant_ttc: null });
  }
});

// ─── 4. Non sous-traitant : strictement inchangé ────────────────────────────
test("4. fournisseur non sous-traitant (même avec un régime saisi) : rien ne change", () => {
  for (const f of [NEGOCE, ANCIEN, null, undefined]) {
    assert.equal(M.estFournisseurSousTraitant(f), false);
    assert.equal(M.natureParDefautLignes(f), "materiaux");
    assert.equal(M.mentionTvaFacture(f), null);
    assert.equal(M.tvaAttendueNulle(f), false);
    assert.equal(M.prestationSousTraitee({ fournisseur: f, bls: [], montantHt: 100 }), null, "aucune ligne ajoutée");
    const inc = ["TVA illisible"];
    assert.equal(M.incertitudesAAfficher(inc, f).visibles, inc, "même liste, même objet");
    assert.deepEqual(M.chantiersDuSousTraitant(f, [CH("c1", { sous_traitant_id: f?.id })]), []);
    const ref = { propose: "c7", candidats: ["c7", "c8"] };
    assert.deepEqual(M.propositionChantierFacture({ fournisseur: f, chantiers: [CH("c1", { sous_traitant_id: f?.id })], propositionsReference: ref }), { propose: "c7", candidats: ["c7", "c8"], motif: "reference" });
  }
  // Ligne de facture enregistrée : sans montantsTva, TVA et TTC de la lecture (inchangé).
  const base = { fournisseur: { id: "f-neg", nom: "NÉGOCE FICTIF" }, valeurs: { numero: "N1", montant_ht: "100" }, extraction: { montant_tva: "20", montant_ttc: "120" } };
  const l = ligneFactureARapprocher(base);
  assert.equal(l.montant_tva, 20);
  assert.equal(l.montant_ttc, 120);
  const l2 = ligneFactureARapprocher({ ...base, extraction: { montant_tva: null, montant_ttc: null } });
  assert.equal(l2.montant_tva, null, "TVA non lue reste vide (jamais 0) hors sous-traitant");
});

// ─── 5. Scénario complet (données fictives) ─────────────────────────────────
test("5. facture d'un sous-traitant en franchise : imputée au chantier sans écart", () => {
  const chantiers = [CH("ch-a", { sous_traitant_id: FRANCHISE.id }), CH("ch-b")];
  const lecture = { numero: "2026-12", montant_ht: 4000, montant_tva: null, montant_ttc: 4000, bls: [], frais: [], incertitudes: ["Pas de TVA : TVA non applicable, article 293 B du CGI"] };
  const pr = M.prestationSousTraitee({ fournisseur: FRANCHISE, bls: lecture.bls, numero: lecture.numero, montantHt: lecture.montant_ht, frais: lecture.frais });
  const montant = M.montantPrestation(lecture.montant_ht, lecture.frais);
  const controle = preparerLignesBl(M.lignesPrestation({ numero: lecture.numero, montant }), montant, 0.05);
  assert.equal(controle.conforme, true, "lignes = montant de la prestation");
  const prop = M.propositionChantierFacture({ fournisseur: FRANCHISE, chantiers });
  assert.equal(prop.propose, "ch-a", "imputée au chantier du sous-traitant");
  assert.equal(natureSaisie(M.natureParDefautLignes(FRANCHISE)), "sous_traitance");
  // Commande créée (tient lieu de BL) au même montant : liaison « apparié ».
  const lie = { ...pr, commande_id: "cmd-1", commandeMontant: montant };
  assert.equal(statutLiaisonBl(lie, [lie], 0.05), "rapproche");
  assert.equal(verifierTotalFacture({ livraisons: [lie], frais: [], total_ht: lecture.montant_ht }).conforme, true, "total HT conforme");
  assert.deepEqual(M.incertitudesAAfficher(lecture.incertitudes, FRANCHISE).visibles, [], "aucun point de TVA à vérifier");
  const ligne = ligneFactureARapprocher({
    fournisseur: FRANCHISE, valeurs: { numero: lecture.numero, montant_ht: "4000" }, extraction: lecture,
    montantsTva: M.montantsTvaAEnregistrer({ montantHt: 4000, montantTva: lecture.montant_tva, montantTtc: lecture.montant_ttc, fournisseur: FRANCHISE }),
  });
  assert.equal(ligne.montant_tva, 0);
  assert.equal(ligne.montant_ttc, 4000);
});

// ─── 6. Branchements de l'écran ────────────────────────────────────────────
test("6. écran : colonnes lues, façade, prestation, mention, valeurs par défaut inchangées", () => {
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  assert.match(page, /const COLONNES_FOURNISSEUR = "[^"]*\best_sous_traitant\b[^"]*\bregime_tva\b[^"]*";/);
  assert.match(page, /from "\.\/facturesSousTraitant\.js";/);
  assert.ok(!/facturesSousTraitant\.mjs/.test(page), "le front passe par la façade");
  assert.match(page, /prestationSousTraitee\(/);
  assert.match(page, /incertitudesAAfficher\(extraction\?\.incertitudes, fournSel\)/);
  assert.match(page, /mentionTvaFacture\(fournSel\)/);
  assert.match(page, /mentionTvaFacture\(fournisseur\)/, "mention aussi dans la fiche de la facture");
  assert.match(page, /natureDefaut=\{natureParDefautLignes\(fournSel\)\}/);
  assert.match(page, /montantsTva: tvaAttendueNulle\(fournSel\)/);
  const conf = sansCommentaires(lire("src/Renovation/ConfirmationLignesBl.jsx"));
  assert.match(conf, /natureDefaut = "materiaux"/, "matériaux par défaut pour les autres écrans");
  assert.match(conf, /texteProposition = null/);
  assert.ok(!/nature: "materiaux"/.test(conf), "nature initiale = natureDefaut");
});

console.log(`\n${n} vérifications « factures du sous-traitant » OK`);
