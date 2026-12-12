// ─────────────────────────────────────────────────────────────────────────────
// verif-sous-traitance-reglage — chantiers sous-traités, tâche 2
// (docs/projets/chantiers-sous-traites.md) : écrans du réglage.
//
//   1. Module pur reglageSousTraitance.mjs (ni Supabase, ni horloge) + façade.
//   2. Bloc « Exécution » : formulaire, contrôles (montant, dates), retour en
//      Interne qui n'écrit que le mode (le reste est gardé en base).
//   3. Le chantier s'enregistre par le circuit existant (saveConfig →
//      chantiersTables.mjs) : seuls les champs changés partent ; un chantier
//      interne non touché ne produit aucune écriture.
//   4. Sous-traitants proposés, indicateur du bandeau (absence visible).
//   5. Création rapide : même circuit que les autres créations de
//      fournisseur, avec la seule marque est_sous_traitant.
//   6. Réglages > Fournisseurs : champs facultatifs, SIRET contrôlé.
//   7. Branchements dans la fiche et dans Admin.jsx ; aucun droit touché.
//
// Toutes les données ci-dessous sont fictives (exemples issus des tests).
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  brouillonExecution, validerExecution, optionsSousTraitants, libelleIndicateurSousTraite,
  brouillonFournisseurSousTraitance, champsFournisseurSousTraitance,
  MESSAGE_MONTANT_ILLISIBLE, MESSAGE_DATES_INVERSEES, MESSAGE_SIRET_INVALIDE,
} from "../src/Renovation/reglageSousTraitance.mjs";
import { calculerEcritures } from "../src/Renovation/chantiersTables.mjs";
import { ligneFournisseurACreer } from "../src/Renovation/creationFournisseur.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

test("1. module pur (ni Supabase, ni horloge) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/reglageSousTraitance.mjs"));
  assert.ok(!/supabase|fetch\(/i.test(s), "aucun accès base");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.match(s, /from "\.\/sousTraitance\.mjs"/, "règles de fond reprises de sousTraitance.mjs");
  assert.match(lire("src/Renovation/reglageSousTraitance.js"), /export \* from "\.\/reglageSousTraitance\.mjs"/);
});

test("2a. formulaire pré-rempli ; chantier sans réglage = Interne, champs vides", () => {
  assert.deepEqual(brouillonExecution({ id: "c1" }), { mode: "interne", sousTraitantId: "", montant: "", debut: "", fin: "" });
  assert.deepEqual(brouillonExecution(null).mode, "interne");
  assert.deepEqual(
    brouillonExecution({ mode_execution: "sous_traite", sous_traitant_id: "f-1", montant_sous_traite_ht: 655.2, intervention_debut: "2027-01-04", intervention_fin: "2027-01-15" }),
    { mode: "sous_traite", sousTraitantId: "f-1", montant: "655,2", debut: "2027-01-04", fin: "2027-01-15" });
});

test("2b. contrôles : montant facultatif mais lisible, fin pas avant le début", () => {
  const ok = validerExecution({ mode: "sous_traite", sousTraitantId: " f-1 ", montant: "13 500", debut: "2027-01-04", fin: "2027-01-15" });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.champs, { mode_execution: "sous_traite", sous_traitant_id: "f-1", montant_sous_traite_ht: 13500, intervention_debut: "2027-01-04", intervention_fin: "2027-01-15" });
  assert.equal(validerExecution({ mode: "sous_traite", montant: "655,20" }).champs.montant_sous_traite_ht, 655.2);
  // Rien de saisi : tout à null, jamais 0 € (« montant sous-traité non renseigné »).
  const vide = validerExecution({ mode: "sous_traite", montant: "  " });
  assert.equal(vide.ok, true);
  assert.equal(vide.champs.montant_sous_traite_ht, null);
  assert.equal(vide.champs.sous_traitant_id, null);
  for (const m of ["-5", "abc", "12,5,3"]) {
    const r = validerExecution({ mode: "sous_traite", montant: m });
    assert.equal(r.ok, false, m); assert.deepEqual(r.erreurs, [MESSAGE_MONTANT_ILLISIBLE]); assert.equal(r.champs, null);
  }
  assert.deepEqual(validerExecution({ mode: "sous_traite", debut: "2027-02-01", fin: "2027-01-01" }).erreurs, [MESSAGE_DATES_INVERSEES]);
  assert.equal(validerExecution({ mode: "sous_traite", debut: "2027-02-01", fin: "2027-02-01" }).ok, true, "même jour accepté");
});

test("2c. retour en Interne : seul le mode est écrit (sous-traitant, montant, dates gardés)", () => {
  const r = validerExecution({ mode: "interne", sousTraitantId: "f-1", montant: "abc", debut: "2027-02-01", fin: "2027-01-01" });
  assert.deepEqual(r, { ok: true, erreurs: [], champs: { mode_execution: "interne" } });
  assert.deepEqual(validerExecution({ mode: "n'importe quoi" }).champs, { mode_execution: "interne" });
});

test("3. circuit des chantiers : seuls les champs changés partent, rien pour un chantier interne non touché", () => {
  const ligne = (x) => ({ id: "c1", nom: "Chantier fictif", couleur: "#123456", statut: "planifie", operation_id: "o1", ordre: 0, donnees: {}, mode_execution: "interne", sous_traitant_id: null, montant_sous_traite_ht: null, intervention_debut: null, intervention_fin: null, ...x });
  const objet = { id: "c1", nom: "Chantier fictif", couleur: "#123456", statut: "planifie", operation_id: "o1", mode_execution: "interne" };
  const connues = new Map([["c1", ligne({})]]);
  assert.deepEqual(calculerEcritures(connues, [objet]), { inserts: [], updates: [] }, "chantier interne non touché : aucune écriture");
  const champs = validerExecution({ mode: "sous_traite", sousTraitantId: "f-1", montant: "13500" }).champs;
  const { updates } = calculerEcritures(connues, [{ ...objet, ...champs }]);
  assert.deepEqual(updates, [{ id: "c1", patch: { mode_execution: "sous_traite", sous_traitant_id: "f-1", montant_sous_traite_ht: 13500 } }]);
  // Retour en Interne : seul mode_execution change, le reste reste en base.
  const connues2 = new Map([["c1", ligne({ mode_execution: "sous_traite", sous_traitant_id: "f-1", montant_sous_traite_ht: 13500 })]]);
  const objet2 = { ...objet, mode_execution: "sous_traite", sous_traitant_id: "f-1", montant_sous_traite_ht: 13500 };
  const retour = calculerEcritures(connues2, [{ ...objet2, ...validerExecution({ mode: "interne" }).champs }]);
  assert.deepEqual(retour.updates, [{ id: "c1", patch: { mode_execution: "interne" } }]);
});

test("4a. sous-traitants proposés : marqués seulement, triés, le choix actuel toujours présent", () => {
  const fs = [
    { id: 3, nom: "Zeta Peinture", est_sous_traitant: true },
    { id: 1, nom: "Négoce Fictif", est_sous_traitant: false },
    { id: 2, nom: "Alpha Rénov", est_sous_traitant: true },
  ];
  assert.deepEqual(optionsSousTraitants(fs).map((o) => o.nom), ["Alpha Rénov", "Zeta Peinture"]);
  assert.deepEqual(optionsSousTraitants(fs, "1").map((o) => o.id), ["2", "1", "3"], "choix enregistré gardé même sans marque");
  assert.deepEqual(optionsSousTraitants(null), []);
});

test("4b. indicateur du bandeau : rien en interne, absence dite telle quelle", () => {
  const fs = [{ id: 2, nom: "Alpha Rénov" }];
  assert.equal(libelleIndicateurSousTraite({ mode_execution: "interne", sous_traitant_id: 2 }, fs), null);
  assert.equal(libelleIndicateurSousTraite({}, fs), null);
  assert.equal(libelleIndicateurSousTraite({ mode_execution: "sous_traite", sous_traitant_id: 2 }, fs), "Sous-traité — Alpha Rénov");
  assert.equal(libelleIndicateurSousTraite({ mode_execution: "sous_traite" }, fs), "Sous-traité — sous-traitant non renseigné");
  assert.equal(libelleIndicateurSousTraite({ mode_execution: "sous_traite", sous_traitant_id: 99 }, fs), "Sous-traité — sous-traitant introuvable");
});

test("5. création rapide : même circuit, nom seul, seule la marque sous-traitant en plus", () => {
  assert.deepEqual(ligneFournisseurACreer({ nom: " Artisan Fictif ", sousTraitant: true }), { nom: "Artisan Fictif", tva_intracom: null, est_sous_traitant: true });
  assert.deepEqual(ligneFournisseurACreer({ nom: "Négoce Fictif" }), { nom: "Négoce Fictif", tva_intracom: null }, "autres créations inchangées");
  const d = sansCommentaires(lire("src/Renovation/sousTraitantsDonnees.js"));
  assert.match(d, /creerFournisseur\(\{ nom, tva: "", sousTraitant: true \}/, "passe par creerFournisseur (anti-doublon)");
  assert.ok(!/from\("fournisseurs"\)\.insert/.test(d), "aucune insertion parallèle");
  assert.ok(!/from\("chantiers"\)/.test(d), "le chantier ne s'écrit pas ici");
});

test("6. Réglages > Fournisseurs : tout facultatif, SIRET contrôlé", () => {
  assert.deepEqual(brouillonFournisseurSousTraitance(null), { est_sous_traitant: false, regime_tva: "", siret: "", contact: "", telephone: "" });
  assert.deepEqual(champsFournisseurSousTraitance(brouillonFournisseurSousTraitance(null)).champs,
    { est_sous_traitant: false, regime_tva: null, siret: null, contact: null, telephone: null });
  const r = champsFournisseurSousTraitance({ est_sous_traitant: true, regime_tva: "franchise", siret: "123 456 789 00012", contact: " Jean Fictif ", telephone: "06 00 00 00 00" });
  assert.deepEqual(r.champs, { est_sous_traitant: true, regime_tva: "franchise", siret: "12345678900012", contact: "Jean Fictif", telephone: "06 00 00 00 00" });
  assert.equal(champsFournisseurSousTraitance({ siret: "123" }).erreur, MESSAGE_SIRET_INVALIDE);
  assert.equal(champsFournisseurSousTraitance({ regime_tva: "inconnu" }).champs.regime_tva, null);
  assert.equal(brouillonFournisseurSousTraitance({ est_sous_traitant: true, regime_tva: "autoliquidation" }).regime_tva, "autoliquidation");
});

test("7. branchements : fiche chantier, bandeau, Admin ; aucun droit touché", () => {
  const page = lire("src/Renovation/PageChantiers.jsx");
  assert.match(page, /import BlocExecutionChantier, \{ IndicateurSousTraite \} from "\.\/BlocExecutionChantier\.jsx";/);
  const vue = page.slice(page.indexOf("// ─── VUE DÉTAILLÉE"), page.indexOf("{/* Lightbox galerie */}"));
  const iMenu = vue.indexOf("<MenuOngletsHorizontal ");
  const iInd = vue.indexOf("<IndicateurSousTraite ");
  assert.ok(iInd > 0 && iInd < iMenu, "indicateur dans le bandeau");
  const iTdb = vue.indexOf('ongletFiche === "tableau-de-bord" && (<>');
  const iFact = vue.indexOf('ongletFiche === "facturation" && (<>');
  const iBloc = vue.indexOf("<BlocExecutionChantier ");
  assert.ok(iBloc > iTdb && iBloc < iFact, "bloc dans le Tableau de bord");
  assert.ok(iBloc > vue.indexOf("<Icon as={MapPin} size={13}/> Localisation") && iBloc < vue.indexOf("<NotesChantier "), "sous la Localisation");
  // Enregistrement par le circuit des chantiers.
  const f = page.slice(page.indexOf("const enregistrerExecutionChantier = async"), page.indexOf("// Si un nouvel ID est demandé en prop"));
  assert.match(f, /await saveConfig\("chantiers", u\)/);
  assert.ok(!/supabase/.test(f), "pas d'écriture parallèle");
  assert.match(vue, /onEnregistrer=\{setChantiers && saveConfig \?/, "lecture seule sans droit d'écriture");
  const bloc = sansCommentaires(lire("src/Renovation/BlocExecutionChantier.jsx"));
  assert.ok(!/supabase/.test(bloc), "le composant n'accède pas à la base directement");
  assert.ok(!/calcFinances|margePrev|avancement/i.test(bloc), "aucun chiffre calculé");
  const admin = lire("src/Renovation/Admin.jsx");
  const onglet = admin.slice(admin.indexOf("function OngletFournisseurs"), admin.indexOf("\nfunction ", admin.indexOf("function OngletFournisseurs") + 10));
  assert.match(onglet, /const st = champsFournisseurSousTraitance\(draft\);/);
  assert.match(onglet, /\.\.\.st\.champs,/);
  assert.match(onglet, /\.\.\.brouillonFournisseurSousTraitance\(f\)/);
  for (const t of ["Sous-traitant", "Régime de TVA", "SIRET", "Contact", "Téléphone"]) assert.ok(onglet.includes(`>${t}`) || onglet.includes(`\n              ${t}\n`), `champ : ${t}`);
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /Chantiers sous-traités : on peut indiquer qu'un chantier est confié à un sous-traitant/);
});

console.log(`\n${n} vérifications OK (sous-traitance, tâche 2 : réglage)`);
