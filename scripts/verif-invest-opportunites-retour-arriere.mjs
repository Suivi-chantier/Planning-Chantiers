#!/usr/bin/env node
// Vérifie la tâche 3d du projet « Opportunités — réseaux sociaux » : retour en
// arrière depuis « réservée » (Annuler la réservation) et « en commercialisation »
// (Retirer de la commercialisation). Rôles admin / super_admin / direction, motif
// obligatoire, événement « retour_arriere » au journal ; marche avant, suspension
// et archivage inchangés ; tableau de bord sans double comptage.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-retour-arriere.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  STATUTS, TRANSITIONS, RETOURS_ARRIERE, MOTIF_RETOUR_MIN, transitionAutorisee, estRetourArriere, verifierRetourArriere,
  verifierTransition, gestesDisponibles, patchTransition, evenementTransition, rappelsRetourArriere, motifNettoye,
} from "../src/Invest/opportunites/transitions.mjs";
import { nomsInteretsReserves } from "../src/Invest/opportunites/interets.mjs";
import { calculerTableauBord } from "../src/Invest/opportunites/tableauBordOpportunites.mjs";
import { ligneOpportunite } from "../src/Invest/opportunites/listeOpportunites.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };
const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const JOUR = "2026-12-09";
const opp = (statut, patch = {}) => ({ id: "opp-fictive-1", statut, statut_avant_suspension: null, a_actualiser: false, ecarts: [], ...patch });
const version = { id: "v1", numero: 1, validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31" };
const ctx = (statut, role, patch = {}) => ({ opportunite: opp(statut, patch), version, versionATravailler: null, utilisateur: { id: "u-test", role }, checklist: null, aujourdhui: JOUR });
const MOTIF = "L'investisseur fictif s'est désisté";

test("1. seuls deux retours sont ouverts : réservée → en commercialisation, en commercialisation → validée", () => {
  assert.deepEqual(Object.keys(RETOURS_ARRIERE).sort(), ["en_commercialisation", "reservee"]);
  assert.equal(RETOURS_ARRIERE.reservee.vers, "en_commercialisation");
  assert.equal(RETOURS_ARRIERE.reservee.libelle, "Annuler la réservation");
  assert.equal(RETOURS_ARRIERE.en_commercialisation.vers, "validee");
  assert.equal(RETOURS_ARRIERE.en_commercialisation.libelle, "Retirer de la commercialisation");
  const ouverts = [];
  for (const de of STATUTS) for (const vers of STATUTS) if (estRetourArriere(de, vers)) ouverts.push(`${de}→${vers}`);
  assert.deepEqual(ouverts.sort(), ["en_commercialisation→validee", "reservee→en_commercialisation"]);
});

test("2. les autres retours sont refusés (convertie → réservée, validée → en préparation, réservée → validée…), même pour l'admin avec motif", () => {
  for (const [de, vers] of [["convertie", "reservee"], ["convertie", "en_commercialisation"], ["validee", "en_preparation"], ["validee", "en_attente_validation"],
    ["reservee", "validee"], ["en_commercialisation", "en_preparation"], ["archivee", "reservee"], ["suspendue", "en_commercialisation"], ["en_attente_validation", "a_preparer"]]) {
    const r = verifierRetourArriere(ctx(de, "admin"), vers, MOTIF);
    assert.equal(r.ok, false, `${de} → ${vers}`);
    assert.match(r.raisons[0], /non autorisé/);
  }
  // « Convertie » reste définitive : aucun geste de retour proposé.
  assert.equal(gestesDisponibles(ctx("convertie", "admin")).some((g) => g.retourArriere), false);
  for (const s of ["a_preparer", "en_preparation", "en_attente_validation", "validee", "suspendue", "archivee", "convertie"]) {
    assert.equal(gestesDisponibles(ctx(s, "admin")).some((g) => g.retourArriere), false, s);
  }
});

test("3. motif obligatoire : vide, espaces ou trop court refusé avec une raison claire", () => {
  for (const m of [null, undefined, "", "   ", "ab", "  a b  "]) {
    const r = verifierRetourArriere(ctx("reservee", "admin"), "en_commercialisation", m);
    assert.equal(r.ok, false, JSON.stringify(m));
    assert.ok(r.raisons.some((x) => /motif/.test(x) && x.includes(String(MOTIF_RETOUR_MIN))), JSON.stringify(r.raisons));
  }
  assert.equal(verifierRetourArriere(ctx("reservee", "admin"), "en_commercialisation", "abcde").ok, true);
  assert.equal(motifNettoye("  bien   plus\n dispo  "), "bien plus dispo");
});

test("4. rôles : admin, Super Admin et direction acceptés ; commercial, conseiller, ouvrier refusés", () => {
  for (const role of ["admin", "Admin", "super_admin", "Super Admin", "direction"]) {
    assert.equal(verifierRetourArriere(ctx("reservee", role), "en_commercialisation", MOTIF).ok, true, role);
    assert.equal(verifierRetourArriere(ctx("en_commercialisation", role), "validee", MOTIF).ok, true, role);
  }
  for (const role of ["commercial", "conseiller", "ouvrier", "", null]) {
    const r = verifierRetourArriere(ctx("reservee", role), "en_commercialisation", MOTIF);
    assert.equal(r.ok, false, String(role));
    assert.ok(r.raisons.some((x) => /administrateur et à la direction/.test(x)));
  }
});

test("5. à l'écran : le geste est visible pour tous, actif pour admin / direction, désactivé avec sa raison pour commercial et conseiller", () => {
  for (const [statut, cle, vers] of [["reservee", "annuler_reservation", "en_commercialisation"], ["en_commercialisation", "retirer_commercialisation", "validee"]]) {
    for (const role of ["admin", "direction"]) {
      const g = gestesDisponibles(ctx(statut, role)).find((x) => x.retourArriere);
      assert.ok(g, `${statut} ${role}`);
      assert.equal(g.cle, cle); assert.equal(g.vers, vers); assert.equal(g.possible, true); assert.equal(g.motifRequis, true);
    }
    for (const role of ["commercial", "conseiller"]) {
      const g = gestesDisponibles(ctx(statut, role)).find((x) => x.retourArriere);
      assert.equal(g.possible, false);
      assert.ok(g.raisons.length >= 1);
    }
  }
});

test("6. événement préparé : type retour_arriere, ancien et nouveau statut, motif, geste, auteur", () => {
  const e = evenementTransition(opp("reservee"), "en_commercialisation", "u-admin", { motif: `  ${MOTIF}  ` });
  assert.deepEqual(e, { opportunite_id: "opp-fictive-1", type: "retour_arriere", detail: { de: "reservee", vers: "en_commercialisation", geste: "annuler_reservation", motif: MOTIF }, auteur: "u-admin" });
  const e2 = evenementTransition(opp("en_commercialisation"), "validee", "u-dir", { motif: "Bien plus disponible temporairement" });
  assert.equal(e2.type, "retour_arriere");
  assert.deepEqual(e2.detail, { de: "en_commercialisation", vers: "validee", geste: "retirer_commercialisation", motif: "Bien plus disponible temporairement" });
  // Écriture identique à toute transition (aucun chemin parallèle) : statut seul, statut_avant_suspension vidé.
  assert.deepEqual(patchTransition(opp("reservee"), "en_commercialisation"), { statut: "en_commercialisation", statut_avant_suspension: null });
  assert.deepEqual(patchTransition(opp("en_commercialisation"), "validee"), { statut: "validee", statut_avant_suspension: null });
});

test("7. marche avant, suspension, reprise et archivage inchangés", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(TRANSITIONS)), {
    a_preparer: ["en_preparation", "suspendue", "archivee"],
    en_preparation: ["en_attente_validation", "suspendue", "archivee"],
    en_attente_validation: ["validee", "en_preparation", "suspendue", "archivee"],
    validee: ["en_commercialisation", "suspendue", "archivee"],
    en_commercialisation: ["reservee", "suspendue", "archivee"],
    reservee: ["convertie", "suspendue", "archivee"],
    convertie: ["suspendue", "archivee"],
    suspendue: ["archivee"],
    archivee: [],
  });
  // Le retour ne passe jamais par la marche avant (sans motif ni rôle).
  assert.equal(transitionAutorisee("reservee", "en_commercialisation"), false);
  assert.equal(transitionAutorisee("en_commercialisation", "validee"), false);
  assert.equal(verifierTransition(ctx("reservee", "admin"), "en_commercialisation").ok, false);
  // Événements de la marche avant : inchangés.
  assert.deepEqual(evenementTransition(opp("validee"), "en_commercialisation", "u").detail, { de: "validee", vers: "en_commercialisation" });
  assert.equal(evenementTransition(opp("validee"), "en_commercialisation", "u").type, "statut");
  assert.equal(evenementTransition(opp("reservee"), "suspendue", "u").type, "suspension");
  assert.equal(evenementTransition(opp("suspendue", { statut_avant_suspension: "reservee" }), "reservee", "u").type, "reprise");
  // Gestes de marche avant : même liste, même ordre, retour ajouté en dernier.
  const g = gestesDisponibles(ctx("reservee", "admin"));
  assert.deepEqual(g.map((x) => x.vers), ["convertie", "suspendue", "archivee", "en_commercialisation"]);
  assert.deepEqual(g.slice(0, 3).map((x) => x.libelle), ["Marquer convertie", "Suspendre", "Archiver"]);
  const g2 = gestesDisponibles(ctx("en_commercialisation", "commercial"));
  assert.deepEqual(g2.map((x) => x.vers), ["reservee", "suspendue", "archivee", "validee"]);
  assert.ok(g2.slice(0, 3).every((x) => x.possible), "commercial : marche avant toujours possible");
  // Une opportunité suspendue depuis « réservée » se reprend comme avant (pas de retour direct).
  const gs = gestesDisponibles(ctx("suspendue", "admin", { statut_avant_suspension: "reservee" }));
  assert.deepEqual(gs.map((x) => x.vers), ["reservee", "archivee"]);
  // Remise en commercialisation après un retrait : garde-fous existants (version expirée refusée).
  const expiree = { ...ctx("validee", "admin"), version: { ...version, valide_jusquau: "2026-12-08" } };
  const r = verifierTransition(expiree, "en_commercialisation");
  assert.equal(r.ok, false); assert.ok(r.raisons.some((x) => /expiré/.test(x)));
  assert.equal(verifierTransition(ctx("validee", "commercial"), "en_commercialisation").ok, true);
});

test("8. rappels après retour : intérêts encore « Réservé » nommés, lecture en échec dite ; page publique expliquée", () => {
  const interets = [
    { id: "i1", prospect_id: "p1", statut_commercial: "reserve" },
    { id: "i2", client_id: "c1", statut_commercial: "qualifie" },
    { id: "i3", client_id: "c2", statut_commercial: "reserve" },
  ];
  const prospects = new Map([["p1", { prenom: "Alice", nom: "Fictive" }]]);
  const clients = new Map([["c1", { prenom: "Bruno", nom: "Exemple" }], ["c2", { prenom: "Chloé", nom: "Test" }]]);
  const noms = nomsInteretsReserves(interets, prospects, clients);
  assert.deepEqual(noms, ["Alice Fictive", "Chloé Test"]);
  const r = rappelsRetourArriere("reservee", "en_commercialisation", { nomsInteretsReserves: noms });
  assert.deepEqual(r, [
    "Pensez à mettre à jour l'intérêt de Alice Fictive (encore marqué « Réservé »).",
    "Pensez à mettre à jour l'intérêt de Chloé Test (encore marqué « Réservé »).",
  ]);
  assert.deepEqual(rappelsRetourArriere("reservee", "en_commercialisation", { nomsInteretsReserves: [] }), []);
  const illisible = rappelsRetourArriere("reservee", "en_commercialisation", { nomsInteretsReserves: null });
  assert.equal(illisible.length, 1); assert.match(illisible[0], /illisible/);
  const retrait = rappelsRetourArriere("en_commercialisation", "validee");
  assert.ok(retrait.some((x) => /page publique n'est plus visible/.test(x) && /interrupteur et le lien sont conservés/.test(x)));
  assert.ok(retrait.some((x) => /diffusions et supports déjà enregistrés restent/.test(x)));
  assert.deepEqual(rappelsRetourArriere("validee", "en_commercialisation"), [], "marche avant : aucun rappel");
});

test("9. page publique : servie seulement « en commercialisation » ; aucun changement d'interrupteur ni de jeton au retour", () => {
  const api = lire("api/_lib/opportunitePublique.js");
  assert.ok(api.includes(`opp.statut !== "en_commercialisation"`), "un retrait rend la page introuvable");
  const t = lire("src/Invest/opportunites/transitions.mjs");
  const d = lire("src/Invest/opportunites/detailOpportunite.js");
  for (const src of [t, d]) assert.ok(!/page_active|page_jeton/.test(src), "le retour ne touche ni l'interrupteur ni le jeton");
});

test("10. tableau de bord : un retour en arrière ne compte rien deux fois (statut courant)", () => {
  const hon = (v) => ({ format: 1, resultat: { investissement: { lignes: [{ cle: "prixAcquisition", valeur: 1, nature: "reel" }, { cle: "honoraires", valeur: v, nature: "reel" }] } } });
  const ver = { validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31", donnees: hon(4000) };
  const O = (statut) => ({ id: "1", reference: "OPP-2026-0001", strategie: "locatif", statut, consultant_id: null, created_at: "2026-12-01T08:00:00Z", updated_at: "2026-12-05T08:00:00Z" });
  const tb = (statut) => calculerTableauBord({ lignes: [ligneOpportunite(O(statut), { version: ver })], interets: [], supports: [], diffusions: [], aujourdhui: JOUR }).indicateurs;
  const reservee = tb("reservee"), annulee = tb("en_commercialisation"), retiree = tb("validee");
  assert.equal(reservee.caPotentiel.valeur, 4000);
  assert.equal(annulee.caPotentiel.valeur, 4000, "réservée → en commercialisation : même chiffre, pas de double");
  assert.equal(retiree.caPotentiel.valeur, 0, "retirée : plus dans le potentiel");
  assert.equal(reservee.commercialisables.valeur, 0);
  assert.equal(annulee.commercialisables.valeur, 1);
  assert.equal(retiree.commercialisables.valeur, 0);
  for (const t of [reservee, annulee, retiree]) assert.equal(t.nouvelles.valeur, 1, "création comptée une fois");
});

test("11. écran et accès base : même écriture que changerStatut, motif et rôle contrôlés avant écriture, aucune migration", () => {
  const d = lire("src/Invest/opportunites/detailOpportunite.js");
  assert.ok(/export async function changerStatut\(supabase, opp, vers, auteurId, options = \{\}\)/.test(d));
  assert.ok(/if \(estRetourArriere\(opp\.statut, vers\)\) \{\s*const v = verifierRetourArriere\(/.test(d), "contrôle avant l'écriture");
  assert.ok(/evenementTransition\(opp, vers, auteurId, \{ motif: options\.motif \}\)/.test(d));
  assert.ok(/export async function retourArriere\([^)]*\) \{\s*const r = await changerStatut\(/.test(d), "le retour passe par changerStatut");
  assert.ok(!/invest_opportunite_interets"\)\.update|statut_commercial:/.test(d), "aucune mise à jour automatique des intérêts");
  const jsx = lire("src/Invest/opportunites/DetailOpportunite.jsx");
  assert.ok(jsx.includes("g.retourArriere") && jsx.includes("confirmerRetour") && jsx.includes("Motif (obligatoire, inscrit au journal)"));
  assert.ok(jsx.includes("verifierRetourArriere({ opportunite: opp, utilisateur }, geste.vers, motif)"), "refus clair dans la fenêtre si le motif est vide");
  assert.ok(jsx.includes(`LIBELLES_EVENEMENTS.retour_arriere = "Retour en arrière"`) && jsx.includes("motif : ${e.detail.motif}"));
  const mig = lire("supabase/migrations/20261130150000_invest_opportunites.sql");
  assert.ok(/type\s+text not null check \(btrim\(type\) <> ''\)/.test(mig), "le type d'événement est libre : retour_arriere accepté sans migration");
  const fichiers = readdirSync(new URL("../supabase/migrations", import.meta.url));
  assert.deepEqual(fichiers.filter((f) => /retour/.test(f)), [], "aucune migration ajoutée");
});

console.log(`\n${ok} contrôles réussis (exemple issu des tests, données fictives).`);
