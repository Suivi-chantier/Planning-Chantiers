#!/usr/bin/env node
// Vérifie la tâche 8 des Opportunités investisseurs : transitions, checklist,
// validation (rôles, préparateur ≠ validateur), version figée, empreinte, écarts,
// expiration, et le contrôle en base de la validation (PGlite).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois, pour la partie base)
//   node scripts/verif-invest-opportunites-validation.mjs
import assert from "node:assert/strict";
import {
  TRANSITIONS, STATUTS, transitionAutorisee, verifierTransition, gestesDisponibles, patchTransition, peutValider,
  versionExpiree, ajouterJours, joursEntre, peutPreparerNouvelleVersion, DUREE_VALIDITE_JOURS, validationParPreparateur,
} from "../src/Invest/opportunites/transitions.mjs";
import { evaluerChecklist, controlerConfidentialite, majCaseManuelle, postesOptionnelsManquants } from "../src/Invest/opportunites/checklist.mjs";
import {
  champsSource, empreinteSource, empreinteChamps, ecartsSource, majEcartsNecessaire,
} from "../src/Invest/opportunites/empreinte.mjs";
import { preparerValidation, numeroNouvelleVersion, brouillonEnCours } from "../src/Invest/opportunites/validation.mjs";
import {
  simulationsDuBien, construireSource, completerDonnees, lotsActifsDeVersion, saisiesBrutesDeVersion,
} from "../src/Invest/opportunites/sourceOpportunite.mjs";

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives ────────────────────────────────────────────────────────
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 180000, budgetTravaux: 50000, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0,
    taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true, selectedScenario: 1 },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
};
const bien = {
  id: "bien-test-1", adresse: "7 impasse des Lilas", ville: "Exempleville", code_postal: "99999",
  agence: "Agence Modèle", lien_annonce: "https://annonces.example/abc123", prix_vente: 200000, prix_travaux: 50000, statut: "À analyser",
  visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const simulation = () => simulationsDuBien(bien)[0];
const POSTES = { fraisAgence: "0", honoraires: "5000", raccordements: "0", mobilier: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0,3", prixFAI: "fai" };
const source = (strategie = "locatif", saisies = POSTES, extra = {}) => construireSource({ bien, simulation: simulation(), strategie, saisies, ...extra });
const JOUR = "2026-12-01", INSTANT = "2026-12-01T10:00:00.000Z";
const opp = (patch = {}) => ({
  id: "opp-1", statut: "en_attente_validation", strategie: "locatif", titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare",
  description: "Deux appartements loués.", points_forts: ["Proche de la gare"], risques: ["Vacance possible"], secteur_public: "Exempleville",
  a_actualiser: false, ecarts: [], statut_avant_suspension: null,
  selection: { photos: [{ chemin: "o/a.jpg", ordre: 1, principale: true, droits_verifies: true, origine: "propre" }] }, ...patch,
});
const casesOk = [
  { cle: "disponibilite_verifiee", coche: true, date: ajouterJours(JOUR, -2) },
  // Point manuel du 09/12/2026 : coché avec l'empreinte des photos retenues de opp() (données fictives).
  { cle: "photos_sans_adresse", coche: true, photos: "o/a.jpg" },
];
const brouillon = (donnees, patch = {}) => ({ id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null, checklist: casesOk, ...patch });
const admin = { id: "u-admin", role: "admin" };

// ─── 1. Transitions ──────────────────────────────────────────────────────────
test("1. la chaîne de statuts s'enchaîne, les sauts sont refusés", () => {
  const chaine = ["a_preparer", "en_preparation", "en_attente_validation", "validee", "en_commercialisation", "reservee", "convertie"];
  for (let i = 0; i < chaine.length - 1; i++) assert.ok(transitionAutorisee(chaine[i], chaine[i + 1]), `${chaine[i]} → ${chaine[i + 1]}`);
  assert.equal(transitionAutorisee("a_preparer", "validee"), false);
  assert.equal(transitionAutorisee("en_preparation", "en_commercialisation"), false);
  assert.equal(transitionAutorisee("validee", "en_preparation"), false);
  assert.equal(transitionAutorisee("en_preparation", "en_preparation"), false);
  // Tâche 3d (réseaux sociaux) : les deux retours en arrière passent par un geste à part
  // (rôle + motif, verif-invest-opportunites-retour-arriere) ; la marche avant ne les ouvre pas.
  assert.equal(transitionAutorisee("reservee", "en_commercialisation"), false);
  assert.equal(transitionAutorisee("en_commercialisation", "validee"), false);
  assert.equal(transitionAutorisee("convertie", "reservee"), false);
  assert.deepEqual(TRANSITIONS.en_commercialisation, ["reservee", "suspendue", "archivee"]);
  assert.deepEqual(TRANSITIONS.reservee, ["convertie", "suspendue", "archivee"]);
});
test("1b. suspendue et archivée depuis tout statut ; reprise vers le statut d'avant ; archivée définitive", () => {
  for (const s of STATUTS.filter((x) => x !== "suspendue" && x !== "archivee")) {
    assert.ok(transitionAutorisee(s, "suspendue"), `${s} → suspendue`);
    assert.ok(transitionAutorisee(s, "archivee"), `${s} → archivee`);
  }
  assert.ok(transitionAutorisee("suspendue", "archivee"));
  assert.ok(transitionAutorisee("suspendue", "validee", { statutAvantSuspension: "validee" }));
  assert.equal(transitionAutorisee("suspendue", "reservee", { statutAvantSuspension: "validee" }), false);
  assert.equal(transitionAutorisee("suspendue", "en_preparation"), false);
  for (const s of STATUTS) assert.equal(transitionAutorisee("archivee", s, { statutAvantSuspension: s }), false);
  const susp = patchTransition(opp({ statut: "en_commercialisation" }), "suspendue");
  assert.deepEqual(susp, { statut: "suspendue", statut_avant_suspension: "en_commercialisation" });
  assert.deepEqual(patchTransition(opp({ statut: "suspendue", statut_avant_suspension: "en_commercialisation" }), "en_commercialisation"), { statut: "en_commercialisation", statut_avant_suspension: null });
  assert.deepEqual(TRANSITIONS.archivee, []);
});
test("1c. un geste impossible reste visible avec sa raison", () => {
  const s = source();
  const g = gestesDisponibles({ opportunite: opp(), version: null, versionATravailler: brouillon(s.donnees), utilisateur: { id: "u-prep", role: "commercial" },
    checklist: evaluerChecklist({ donnees: s.donnees, opportunite: opp(), bien, manuel: casesOk, aujourdhui: JOUR }), aujourdhui: JOUR });
  const valider = g.find((x) => x.vers === "validee");
  assert.equal(valider.possible, false);
  assert.ok(valider.raisons.length >= 1);
  assert.ok(g.find((x) => x.vers === "en_preparation").possible);
});

// ─── 2. Checklist ────────────────────────────────────────────────────────────
const evalCl = (donnees, o = opp(), manuel = casesOk, b = bien) => evaluerChecklist({ donnees, opportunite: o, bien: b, manuel, aujourdhui: JOUR });
test("2. checklist complète quand tout est renseigné (0 accepté pour les postes optionnels)", () => {
  const s = source();
  assert.deepEqual(s.manquants, [], "aucun manquant avec les postes saisis");
  const c = evalCl(s.donnees);
  assert.equal(c.complete, true, JSON.stringify(c.manquants));
  assert.equal(c.items.length, 11); // 11e point « au moins une photo réelle » (tâche P2 réseaux)
});
test("2b. chaque point de la checklist bloque quand il manque", () => {
  const s = source();
  const sans = source("locatif", { ...POSTES, mobilier: "" });
  assert.equal(evalCl(sans.donnees).items.find((i) => i.cle === "postes_optionnels").ok, false);
  assert.deepEqual(postesOptionnelsManquants(sans.donnees), ["mobilier"]);
  const sansFin = source("locatif", { ...POSTES, honoraires: "" });
  assert.equal(evalCl(sansFin.donnees).items.find((i) => i.cle === "donnees_financieres").ok, false);
  assert.equal(evalCl(s.donnees, opp({ risques: [] })).items.find((i) => i.cle === "risques").ok, false);
  assert.equal(evalCl(s.donnees, opp(), []).complete, false);
  assert.equal(evalCl(s.donnees, opp({ selection: {} })).items.find((i) => i.cle === "droits_photos").ok, false);
  const sansLoyer = construireSource({ bien, simulation: { ...simulation(), donnees: { ...simDonnees, lots: [{ type: "T2", loyer: 0 }] } }, strategie: "locatif", saisies: POSTES });
  assert.equal(evalCl(sansLoyer.donnees).items.find((i) => i.cle === "hypotheses_locatives").ok, false);
  const ar = source("achat_revente", { ...POSTES, prixRevente: "300000", dureeMois: "12" });
  assert.equal(evalCl(ar.donnees).items.find((i) => i.cle === "hypotheses_locatives").ok, true, "non applicable à l'achat-revente");
});
test("2c. disponibilité : case datée, valable moins de 7 jours", () => {
  const s = source();
  const avec = (jours) => evalCl(s.donnees, opp(), [...casesOk.filter((c) => c.cle !== "disponibilite_verifiee"), { cle: "disponibilite_verifiee", coche: true, date: ajouterJours(JOUR, -jours) }]).items.find((i) => i.cle === "disponibilite_verifiee");
  assert.equal(avec(0).ok, true); assert.equal(avec(6).ok, true);
  assert.equal(avec(7).ok, false); assert.equal(avec(30).ok, false);
  assert.equal(avec(-1).ok, false, "date dans le futur");
  const m = majCaseManuelle([], "disponibilite_verifiee", true, JOUR);
  assert.deepEqual(m, [{ cle: "disponibilite_verifiee", coche: true, date: JOUR }]);
});
test("2d. contrôle « aucune donnée confidentielle » sur les textes", () => {
  const s = source();
  const essai = (patch) => controlerConfidentialite({ opportunite: opp(patch), donnees: s.donnees, bien });
  assert.deepEqual(essai({}), []);
  assert.ok(essai({ description: "Situé 7 impasse des Lilas" }).some((x) => x.motif === "adresse du bien"));
  assert.ok(essai({ accroche: "Au 12 rue Victor, calme" }).some((x) => x.motif === "numéro et nom de rue"));
  assert.ok(essai({ description: "Appeler le 06 12 34 56 78" }).some((x) => x.motif === "numéro de téléphone"));
  assert.ok(essai({ description: "Tel +33 6 12 34 56 78" }).some((x) => x.motif === "numéro de téléphone"));
  assert.ok(essai({ description: "écrire à jean.test@exemple.fr" }).some((x) => x.motif === "adresse e-mail"));
  assert.ok(essai({ points_forts: ["Vendu par Agence Modèle"] }).some((x) => x.motif === "nom de l'agence"));
  assert.ok(essai({ description: "voir https://annonces.example/abc123" }).some((x) => x.motif === "lien (annonce ou site)"));
  assert.ok(essai({ description: "voir www.exemple.fr" }).some((x) => x.motif === "lien (annonce ou site)"));
  assert.ok(essai({ risques: ["quartier des lilas"] }).length >= 1, "mot de l'adresse");
  const dans = JSON.stringify(essai({ description: "Appeler le 06 12 34 56 78, 7 impasse des Lilas" }));
  assert.ok(!dans.includes("06 12") && !dans.includes("Lilas") && !dans.includes("lilas"), "le résultat ne recopie jamais la donnée");
  const bloquee = evalCl(s.donnees, opp({ description: "Appeler le 06 12 34 56 78" }));
  assert.equal(bloquee.complete, false);
  assert.equal(bloquee.items.find((i) => i.cle === "confidentialite").ok, false);
});

test("2e. point « Textes rédigés pour l'investisseur » : vide, TEST, trop court ou copie du Simulateur = échec", () => {
  const s = source();
  const bienNotes = { ...bien, visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: { ...simDonnees,
    descriptions: { description: "Pas intéressant / catastrophe (note de test)", atouts: "Atout interne de test", travaux: "Travaux internes de test" }, note_interne: "Note interne de test longue" } }] } };
  const simNotes = simulationsDuBien(bienNotes)[0];
  const item = (patch, avecSim = true) => evaluerChecklist({ donnees: s.donnees, opportunite: opp(patch), bien: bienNotes, simulation: avecSim ? simNotes : null, manuel: casesOk, aujourdhui: JOUR }).items.find((i) => i.cle === "textes_rediges");
  assert.equal(item({}).ok, true);
  assert.equal(item({}).mode, "auto");
  for (const patch of [{ titre: "" }, { titre: "  " }, { accroche: "" }, { accroche: null }, { description: "" }, { description: null }, { description: "TEST" }, { description: "test" }, { description: "Trop bref" }]) {
    assert.equal(item(patch).ok, false, JSON.stringify(patch));
  }
  assert.equal(item({ description: "Bien décrit pour l'investisseur." }).ok, true);
  assert.equal(item({ description: "Pas intéressant / catastrophe (note de test)" }).ok, false, "copie de la description du Simulateur");
  assert.equal(item({ description: "  PAS intéressant /   catastrophe (note de test) " }).ok, false, "casse et espaces ignorés");
  assert.equal(item({ description: "Travaux internes de test" }).ok, false, "copie des travaux du Simulateur");
  assert.equal(item({ accroche: "Atout interne de test" }).ok, false, "accroche copiée d'un atout");
  assert.equal(item({ titre: "Note interne de test longue" }).ok, false, "titre copié de la note interne");
  assert.equal(item({ description: "Pas intéressant / catastrophe (note de test)" }, false).ok, true, "sans simulation, seules les règles de contenu s'appliquent");
  const c = evaluerChecklist({ donnees: s.donnees, opportunite: opp({ description: "TEST" }), bien, manuel: casesOk, aujourdhui: JOUR });
  assert.equal(c.complete, false, "une description « TEST » bloque l'envoi en validation");
  assert.ok(!JSON.stringify(item({ description: "Pas intéressant / catastrophe (note de test)" })).includes("catastrophe"), "le résultat ne recopie jamais le texte");
});

// ─── 3. Validation : rôles, préparateur ≠ validateur, version figée ─────────
const ctxValidation = (utilisateur, b = brouillon(source().donnees), o = opp(), sim = simulation(), bi = bien) => {
  const checklist = evaluerChecklist({ donnees: b.donnees, opportunite: o, bien: bi, manuel: b.checklist, aujourdhui: JOUR });
  return { opportunite: o, version: b, bien: bi, simulation: sim, utilisateur, checklist, maintenant: INSTANT };
};
test("3. seuls admin et direction valident (commercial, conseiller, ouvrier refusés)", () => {
  for (const role of ["admin", "direction", "Direction", "super_admin", "Super Admin"]) assert.equal(peutValider(role), true, role);
  for (const role of ["commercial", "conseiller", "ouvrier", "conducteur", "", null, undefined]) assert.equal(peutValider(role), false, String(role));
  assert.equal(preparerValidation(ctxValidation({ id: "u-x", role: "commercial" })).ok, false);
  assert.equal(preparerValidation(ctxValidation({ id: "u-x", role: "conseiller" })).ok, false);
  assert.equal(preparerValidation(ctxValidation({ id: "u-x", role: "direction" })).ok, true);
  assert.equal(preparerValidation(ctxValidation(admin)).ok, true);
});
test("3b. tâche 8b : le préparateur admin valide sa version avec confirmation ; direction, commercial, conseiller refusés", () => {
  // sans confirmation : refusé avec une raison explicite
  const sans = preparerValidation(ctxValidation({ id: "u-prep", role: "admin" }));
  assert.equal(sans.ok, false);
  assert.ok(sans.raisons.some((x) => /confirmez/.test(x)));
  // avec confirmation : accepté, signalé « par le préparateur »
  const avec = preparerValidation({ ...ctxValidation({ id: "u-prep", role: "admin" }), confirmationPreparateur: true });
  assert.equal(avec.ok, true);
  assert.equal(avec.parPreparateur, true);
  assert.equal(preparerValidation({ ...ctxValidation({ id: "u-prep", role: "Super Admin" }), confirmationPreparateur: true }).ok, true);
  // un autre admin : pas de trace « par le préparateur »
  assert.equal(preparerValidation(ctxValidation(admin)).parPreparateur, false);
  // direction préparatrice : refusée même avec confirmation
  const dir = preparerValidation({ ...ctxValidation({ id: "u-prep", role: "direction" }), confirmationPreparateur: true });
  assert.equal(dir.ok, false); assert.ok(dir.raisons.some((x) => /préparé/.test(x)));
  // commercial et conseiller préparateurs : refusés
  for (const role of ["commercial", "conseiller"]) assert.equal(preparerValidation({ ...ctxValidation({ id: "u-prep", role }), confirmationPreparateur: true }).ok, false, role);
  assert.equal(validationParPreparateur(brouillon({}), { id: "u-prep", role: "direction" }), false);
  // à l'écran : le geste est possible pour l'admin préparateur et demande une confirmation
  const s = source();
  const geste = (role) => gestesDisponibles({ opportunite: opp({ statut: "en_attente_validation" }), version: null, versionATravailler: brouillon(s.donnees), utilisateur: { id: "u-prep", role },
    checklist: evaluerChecklist({ donnees: s.donnees, opportunite: opp(), bien, manuel: casesOk, aujourdhui: JOUR }), aujourdhui: JOUR }).find((x) => x.vers === "validee");
  assert.equal(geste("admin").possible, true); assert.equal(geste("admin").confirmationRequise, true);
  assert.equal(geste("direction").possible, false);
});
test("3c. checklist incomplète : validation refusée avec la liste", () => {
  const s = source();
  const r = preparerValidation(ctxValidation(admin, brouillon(s.donnees, { checklist: [] })));
  assert.equal(r.ok, false);
  assert.ok(r.raisons.some((x) => /Checklist incomplète/.test(x)));
});
test("3d. la validation fige : validateur, date, +30 jours, empreinte, checklist complète", () => {
  const r = preparerValidation(ctxValidation(admin));
  assert.equal(r.ok, true, JSON.stringify(r.raisons));
  assert.equal(r.version.validee_par, "u-admin");
  assert.equal(r.version.validee_le, INSTANT);
  assert.equal(DUREE_VALIDITE_JOURS, 30);
  assert.equal(r.version.valide_jusquau, "2026-12-31");
  assert.equal(r.version.empreinte_source, empreinteSource(bien, simulation()));
  assert.equal(r.version.checklist.length, 11);
  assert.ok(r.version.checklist.every((i) => i.ok === true));
  assert.deepEqual(r.version.donnees.source_champs, champsSource(bien, simulation()));
  const conf = r.version.checklist.find((i) => i.cle === "confidentialite");
  assert.ok(!("detail" in conf), "rien de confidentiel recopié");
});
test("3e. une source qui a bougé depuis la préparation refuse la validation", () => {
  const b = brouillon(source().donnees);
  const biens2 = { ...bien, prix_travaux: 70000 };
  const r = preparerValidation(ctxValidation(admin, b, opp(), simulation(), biens2));
  assert.equal(r.ok, false);
  assert.ok(r.ecarts.some((e) => e.champ === "bien_prix_travaux"));
});

// ─── 4. Passage en commercialisation ─────────────────────────────────────────
const validee = (patch = {}) => ({ id: "v1", numero: 1, validee_le: INSTANT, valide_jusquau: "2026-12-31", validee_par: "u-admin", preparee_par: "u-prep", ...patch });
test("4. en commercialisation : version validée, non expirée, sans écart", () => {
  const base = { opportunite: opp({ statut: "validee" }), version: validee(), utilisateur: { id: "u-x", role: "commercial" }, aujourdhui: JOUR };
  assert.equal(verifierTransition(base, "en_commercialisation").ok, true);
  assert.equal(verifierTransition({ ...base, version: { ...validee(), validee_le: null } }, "en_commercialisation").ok, false);
  assert.equal(verifierTransition({ ...base, version: null }, "en_commercialisation").ok, false);
  assert.equal(verifierTransition({ ...base, aujourdhui: "2026-12-31" }, "en_commercialisation").ok, true, "valable jusqu'au dernier jour inclus");
  const exp = verifierTransition({ ...base, aujourdhui: "2027-01-01" }, "en_commercialisation");
  assert.equal(exp.ok, false); assert.ok(exp.raisons.some((x) => /expiré/.test(x)));
  const ecart = verifierTransition({ ...base, opportunite: opp({ statut: "validee", a_actualiser: true, ecarts: [{ champ: "travaux" }] }) }, "en_commercialisation");
  assert.equal(ecart.ok, false); assert.ok(ecart.raisons.some((x) => /actualiser/.test(x)));
});
test("4b. expiration à la date de validité", () => {
  assert.equal(versionExpiree(validee(), "2026-12-31"), false);
  assert.equal(versionExpiree(validee(), "2027-01-01"), true);
  assert.equal(versionExpiree(validee({ valide_jusquau: null }), JOUR), true);
  assert.equal(versionExpiree({ validee_le: null }, "2099-01-01"), false, "un brouillon n'expire pas");
  assert.equal(ajouterJours("2026-12-15", 30), "2027-01-14");
  assert.equal(joursEntre("2026-12-01", "2026-12-08"), 7);
});

// ─── 5. Empreinte et écarts ──────────────────────────────────────────────────
test("5. l'empreinte est stable, et ne dépend pas de l'ordre ni des champs hors source", () => {
  const a = empreinteSource(bien, simulation());
  assert.equal(a, empreinteSource(bien, simulation()));
  assert.match(a, /^e1-[0-9a-f]{16}$/);
  assert.equal(empreinteChamps({ b: 1, a: "x" }), empreinteChamps({ a: "x", b: 1 }));
  const autre = { ...bien, commentaire: "autre", telephone_interlocuteur: "0600000000", updated_at: "2027-01-01" };
  assert.equal(empreinteSource(autre, simulation()), a, "un champ qui ne compte pas ne change pas l'empreinte");
  assert.notEqual(empreinteSource({ ...bien, prix_travaux: 50001 }, simulation()), a);
});
test("5b. travaux modifiés (fiche bien ou simulation) → écart, à actualiser, bloque la diffusion", () => {
  const s = source();
  const v = validee({ donnees: s.donnees });
  assert.deepEqual(ecartsSource(v.donnees, bien, simulation()), [], "aucun écart sur une source inchangée");
  const e1 = ecartsSource(v.donnees, { ...bien, prix_travaux: 65000 }, simulation());
  assert.deepEqual(e1.map((e) => [e.champ, e.avant, e.apres]), [["bien_prix_travaux", 50000, 65000]]);
  const simModifiee = { ...simulation(), donnees: { ...simDonnees, inputs: { ...simDonnees.inputs, budgetTravaux: 60000 } } };
  const e2 = ecartsSource(v.donnees, bien, simModifiee);
  assert.deepEqual(e2.map((e) => [e.champ, e.avant, e.apres]), [["travaux", 50000, 60000]]);
  const o = opp({ statut: "validee" });
  assert.equal(majEcartsNecessaire(o, e2), true, "à actualiser = vrai, écarts à écrire");
  assert.equal(majEcartsNecessaire({ ...o, a_actualiser: true, ecarts: e2 }, e2), false, "déjà écrit : pas de doublon d'événement");
  assert.equal(majEcartsNecessaire(o, []), false);
  const apres = { ...o, a_actualiser: true, ecarts: e2 };
  assert.equal(verifierTransition({ opportunite: apres, version: v, utilisateur: admin, aujourdhui: JOUR }, "en_commercialisation").ok, false);
  assert.equal(peutPreparerNouvelleVersion(apres), true);
  assert.equal(peutPreparerNouvelleVersion(o), false);
});
test("5c. autres champs qui comptent : lots et loyers, financement, statut du bien, simulation disparue", () => {
  const v = validee({ donnees: source().donnees });
  const simLoyer = { ...simulation(), donnees: { ...simDonnees, lots: [{ type: "T2", loyer: 700 }, { type: "T2", loyer: 650 }] } };
  assert.deepEqual(ecartsSource(v.donnees, bien, simLoyer).map((e) => e.champ), ["lots"]);
  const simFin = { ...simulation(), donnees: { ...simDonnees, inputs: { ...simDonnees.inputs, apport1: 40000, taux1: 4 } } };
  assert.deepEqual(ecartsSource(v.donnees, bien, simFin).map((e) => e.champ).sort(), ["apport", "taux_emprunt"]);
  assert.deepEqual(ecartsSource(v.donnees, { ...bien, statut: "Vendu" }, simulation()).map((e) => e.champ), ["bien_statut"]);
  assert.deepEqual(ecartsSource(v.donnees, { ...bien, prix_vente: 190000 }, simulation()).map((e) => e.champ), ["bien_prix_vente"]);
  const disparue = ecartsSource(v.donnees, bien, null);
  assert.equal(disparue[0].champ, "simulation");
});
test("5d. version créée avant la tâche 8 (sans relevé de la source) : seule la simulation est comparée", () => {
  const { source_champs, ...ancien } = source().donnees;
  assert.equal(source_champs !== undefined, true);
  assert.deepEqual(ecartsSource(ancien, { ...bien, statut: "Vendu" }, simulation()), []);
  const simModifiee = { ...simulation(), donnees: { ...simDonnees, inputs: { ...simDonnees.inputs, budgetTravaux: 60000 } } };
  assert.deepEqual(ecartsSource(ancien, bien, simModifiee).map((e) => e.champ), ["travaux"]);
});

// ─── 6. Compléter, valeur par lot, nouvelle version ──────────────────────────
test("6. division : la valeur de chaque lot comble la limite de la tâche 7", () => {
  const div = source("division", { ...POSTES, prixRevente: "", lotsExistants: "1", lotsProjetes: "2", surfaceExistante: "80", surfaceProjetee: "80" });
  assert.ok(div.donnees.manquants.some((m) => /valeur/i.test(m.libelle)), "valeur des lots à compléter");
  assert.equal(lotsActifsDeVersion(div.donnees).length, 2);
  const complete = completerDonnees(div.donnees, { valeursLots: ["150000", "170000"] });
  assert.deepEqual(lotsActifsDeVersion(complete).map((l) => l.valeur), [150000, 170000]);
  assert.equal(complete.resultat.achatRevente !== undefined, true);
  assert.ok(!complete.manquants.some((m) => /^Valeur du lot/.test(m.libelle)), "plus de valeur de lot manquante");
  assert.deepEqual(complete.valeurs_lots, [150000, 170000]);
  const partielle = completerDonnees(div.donnees, { valeursLots: ["150000", ""] });
  assert.ok(partielle.manquants.some((m) => m.libelle === "Valeur du lot 2"));
  assert.equal(div.donnees.entrees.lots.valeur[0].valeur, undefined, "la version d'origine n'est pas modifiée");
});
test("6b. compléter les postes recalcule ; un 0 saisi est un vrai 0 ; vide ignoré", () => {
  const s = source("locatif", { ...POSTES, mobilier: "", vacancePct: "" });
  assert.ok(s.donnees.manquants.length >= 2 || postesOptionnelsManquants(s.donnees).length === 2);
  const c = completerDonnees(s.donnees, { saisies: { mobilier: "0", vacancePct: "", chargesNonRecuperables: "120" } });
  assert.deepEqual(c.entrees.mobilier, { valeur: 0, nature: "estime" });
  assert.equal(c.entrees.vacancePct, undefined);
  assert.equal(c.entrees.chargesNonRecuperables.valeur, 120);
  assert.deepEqual(postesOptionnelsManquants(c), ["vacancePct"]);
});
test("6c. nouvelle version : numéro n+1, recalculée depuis la source, saisies reprises", () => {
  const ancien = source();
  const versions = [{ id: "v1", numero: 1, validee_le: INSTANT }, { id: "v2", numero: 2, validee_le: null }];
  assert.equal(numeroNouvelleVersion(versions), 3);
  assert.equal(brouillonEnCours(versions).id, "v2");
  assert.equal(brouillonEnCours([{ id: "v1", numero: 1, validee_le: INSTANT }]), null);
  const simModifiee = { ...simulation(), donnees: { ...simDonnees, inputs: { ...simDonnees.inputs, budgetTravaux: 60000 } } };
  const brutes = saisiesBrutesDeVersion(ancien.donnees);
  assert.equal(brutes.prixFAI, "fai");
  const nouvelle = construireSource({ bien: { ...bien, prix_travaux: 60000 }, simulation: simModifiee, strategie: "locatif", saisies: brutes });
  assert.equal(nouvelle.donnees.entrees.travaux.valeur, 60000);
  assert.equal(nouvelle.donnees.entrees.honoraires.valeur, 5000, "saisies reprises");
  assert.notEqual(nouvelle.donnees.resultat.investissement.investissementGlobal.valeur, ancien.donnees.resultat.investissement.investissementGlobal.valeur);
  assert.deepEqual(ecartsSource(nouvelle.donnees, { ...bien, prix_travaux: 60000 }, simModifiee), [], "la nouvelle version n'a plus d'écart");
});

// ─── 7. Contrôle en base (PGlite) ────────────────────────────────────────────
const MIG5 = "supabase/migrations/20261130150000_invest_opportunites.sql";
const MIG8 = "supabase/migrations/20261130170000_invest_opportunites_validation.sql";
const ROLLBACK8 = "sql/202611_invest_opportunites_validation_rollback.sql";
const MIG8B = "supabase/migrations/20261130180000_invest_opportunites_autovalidation.sql";
const ROLLBACK8B = "sql/202611_invest_opportunites_autovalidation_rollback.sql";
const HELPERS = "sql/202609_invest_securite_01_helpers.sql";

async function pret() {
  const { nouvelleBase, lire, ID } = await import("./lib/banc-invest.mjs");
  const db = await nouvelleBase([MIG5]);
  const m = lire(HELPERS).match(/CREATE OR REPLACE FUNCTION public\.invest_role_courant\(\)[\s\S]*?\$\$;/);
  assert.ok(m, "invest_role_courant introuvable dans le fichier de sécurité");
  await db.exec(m[0]);
  await db.exec(`grant execute on function public.invest_role_courant() to authenticated;
    create or replace function public.invest_peut_voir(p text) returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from utilisateurs where email = auth.email() and actif and role in ('admin','commercial','direction','conseiller')) $$;
    insert into public.utilisateurs (email, nom, role, actif) values ('direction@test.fr','Direction','direction',true), ('conseiller@test.fr','Conseiller','conseiller',true), ('superadmin@test.fr','Super','Super Admin',true);
    update public.utilisateurs set branches = '["invest"]'::jsonb;`);
  await db.exec(lire(MIG8));
  await db.exec(lire(MIG8B)); // tâche 8b : admin préparateur autorisé
  return db;
}

async function scenarioBase() {
  const { sous, jeton } = await import("./lib/banc-invest.mjs");
  const db = await pret();
  const id = async (email) => (await db.query(`select id from public.utilisateurs where email = $1`, [email])).rows[0].id;
  const U = { admin: await id("admin@test.fr"), commercial: await id("commercial@test.fr"), direction: await id("direction@test.fr"), conseiller: await id("conseiller@test.fr"), superadmin: await id("superadmin@test.fr") };
  const J = { admin: jeton(U.admin, "admin@test.fr"), commercial: jeton(U.commercial, "commercial@test.fr"), direction: jeton(U.direction, "direction@test.fr"), conseiller: jeton(U.conseiller, "conseiller@test.fr"), superadmin: jeton(U.superadmin, "superadmin@test.fr") };
  await db.query(`insert into public.invest_biens (id, adresse) values ('33333333-3333-3333-3333-333333333333', '1 rue Test')`);
  const o = (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ('33333333-3333-3333-3333-333333333333', 'locatif') returning id`)).rows[0].id;
  const version = async (numero, preparePar) => (await db.query(`insert into public.invest_opportunite_versions (opportunite_id, numero, donnees, preparee_par) values ($1, $2, '{"a":1}', $3) returning id`, [o, numero, preparePar])).rows[0].id;
  const valider = (jetonUtil, vid, par) => sous(db, "authenticated", jetonUtil, `update public.invest_opportunite_versions set validee_le = now(), validee_par = $2, valide_jusquau = current_date + 30 where id = $1`, [vid, par]);
  const etat = async (vid) => (await db.query(`select validee_le, validee_par from public.invest_opportunite_versions where id = $1`, [vid])).rows[0];
  return { db, U, J, o, version, valider, etat, sous };
}

test("7. base : le déclencheur existe, sans SECURITY DEFINER, et la migration est rejouable", async () => {
  const { db } = await scenarioBase();
  const f = (await db.query(`select prosecdef from pg_proc where proname = 'invest_opportunite_version_validation'`)).rows;
  assert.equal(f.length, 1); assert.equal(f[0].prosecdef, false, "pas de SECURITY DEFINER");
  assert.equal((await db.query(`select count(*)::int n from pg_trigger where tgname = 'invest_opportunite_versions_validation' and not tgisinternal`)).rows[0].n, 1);
  const { lire } = await import("./lib/banc-invest.mjs");
  await db.exec(lire(MIG8));
  assert.equal((await db.query(`select count(*)::int n from pg_trigger where tgname = 'invest_opportunite_versions_validation'`)).rows[0].n, 1);
});
test("7b. base : admin et direction valident une version préparée par un autre", async () => {
  const { db, U, J, version, valider, etat } = await scenarioBase();
  const v1 = await version(1, U.commercial);
  const r = await valider(J.admin, v1, U.admin);
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.ok((await etat(v1)).validee_le);
  const v2 = await version(2, U.commercial);
  assert.equal((await valider(J.direction, v2, U.direction)).erreur, null);
  assert.ok((await etat(v2)).validee_le);
  const v3 = await version(3, U.commercial);
  assert.equal((await valider(J.superadmin, v3, U.superadmin)).erreur, null, "Super Admin accepté (variante d'admin)");
  assert.ok(db);
});
test("7c. base : un commercial ou un conseiller ne peut pas valider", async () => {
  const { U, J, version, valider, etat } = await scenarioBase();
  const v = await version(1, U.admin);
  for (const [nom, jeton, qui] of [["commercial", J.commercial, U.commercial], ["conseiller", J.conseiller, U.conseiller]]) {
    const r = await valider(jeton, v, qui);
    assert.ok(r.erreur, `${nom} : refus attendu`);
    assert.equal((await etat(v)).validee_le, null);
  }
});
test("7d. base (8b) : l'admin valide sa propre version ; direction, commercial, conseiller préparateurs refusés", async () => {
  const { U, J, version, valider, etat } = await scenarioBase();
  const v = await version(1, U.admin);
  assert.equal((await valider(J.admin, v, U.admin)).erreur, null, "admin préparateur accepté");
  assert.ok((await etat(v)).validee_le);
  const s = await version(2, U.superadmin);
  assert.equal((await valider(J.superadmin, s, U.superadmin)).erreur, null, "Super Admin préparateur accepté");
  const w = await version(3, U.direction);
  const r = await valider(J.direction, w, U.direction);
  assert.ok(r.erreur); assert.match(r.erreur.message, /préparé/);
  assert.equal((await etat(w)).validee_le, null);
  assert.equal((await valider(J.admin, w, U.admin)).erreur, null, "un autre admin peut valider");
  const x = await version(4, U.commercial);
  assert.ok((await valider(J.commercial, x, U.commercial)).erreur, "commercial préparateur refusé");
  const y = await version(5, U.conseiller);
  assert.ok((await valider(J.conseiller, y, U.conseiller)).erreur, "conseiller préparateur refusé");
  assert.equal((await etat(x)).validee_le, null); assert.equal((await etat(y)).validee_le, null);
});
test("7d2. base (8b) : la fonction reste sans SECURITY DEFINER, migration rejouable, retour arrière = règle de la tâche 8", async () => {
  const { db, U, J, version, valider } = await scenarioBase();
  const { lire } = await import("./lib/banc-invest.mjs");
  await db.exec(lire(MIG8B));
  assert.equal((await db.query(`select prosecdef from pg_proc where proname = 'invest_opportunite_version_validation'`)).rows[0].prosecdef, false);
  await db.exec(lire(ROLLBACK8B));
  const v = await version(1, U.admin);
  const r = await valider(J.admin, v, U.admin);
  assert.ok(r.erreur && /préparé/.test(r.erreur.message), "après retour arrière : le préparateur, même admin, est refusé");
});
test("7e. base : le validateur enregistré doit être l'utilisateur connecté", async () => {
  const { U, J, version, valider, sous, db } = await scenarioBase();
  const v = await version(1, U.commercial);
  assert.ok((await valider(J.admin, v, U.direction)).erreur, "validee_par usurpé");
  assert.ok((await valider(J.admin, v, null)).erreur, "validee_par vide");
  const w = (await sous(db, "authenticated", J.commercial, `insert into public.invest_opportunite_versions (opportunite_id, numero, donnees, preparee_par, validee_le, validee_par)
     select id, 9, '{}', $1, now(), $1 from public.invest_opportunites limit 1`, [U.commercial]));
  assert.ok(w.erreur, "insertion d'une version déjà validée par un commercial");
});
test("7f. base : modifier une version brouillon sans la valider reste possible ; une version validée reste figée", async () => {
  const { U, J, version, valider, sous, db } = await scenarioBase();
  const v = await version(1, U.commercial);
  const m = await sous(db, "authenticated", J.commercial, `update public.invest_opportunite_versions set donnees = '{"b":2}' where id = $1`, [v]);
  assert.equal(m.erreur, null);
  assert.equal((await valider(J.admin, v, U.admin)).erreur, null);
  const figee = await sous(db, "authenticated", J.admin, `update public.invest_opportunite_versions set donnees = '{"c":3}' where id = $1`, [v]);
  assert.ok(figee.erreur, "version validée : plus modifiable");
  const rempl = await version(2, U.commercial);
  const r = await sous(db, "authenticated", J.admin, `update public.invest_opportunite_versions set remplacee_par = $2 where id = $1`, [v, rempl]);
  assert.equal(r.erreur, null, "seul remplacee_par peut changer");
});
test("7g. base : sans session utilisateur (éditeur SQL, clé de service) le contrôle ne bloque pas ; retour arrière propre", async () => {
  const { db, U, version } = await scenarioBase();
  const v = await version(1, U.commercial);
  await db.query(`update public.invest_opportunite_versions set validee_le = now() where id = $1`, [v]);
  assert.ok((await db.query(`select validee_le from public.invest_opportunite_versions where id = $1`, [v])).rows[0].validee_le);
  const { lire } = await import("./lib/banc-invest.mjs");
  await db.exec(lire(ROLLBACK8));
  assert.equal((await db.query(`select count(*)::int n from pg_trigger where tgname = 'invest_opportunite_versions_validation'`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int n from pg_proc where proname = 'invest_opportunite_version_validation'`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int n from pg_trigger where tgname = 'invest_opportunite_versions_figee'`)).rows[0].n, 1, "le déclencheur de la tâche 5 reste");
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok  ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes`);
process.exit(echecs ? 1 : 0);
