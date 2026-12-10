#!/usr/bin/env node
// Vérifie la tâche 3 du projet « Opportunités — réseaux sociaux » : point de
// checklist « Aucune photo ne permet de retrouver l'adresse » (décision de
// Matthieu du 09/12/2026), coché à la main par le préparateur.
//  - non coché : envoi en validation (et validation) refusé, avec ce motif ;
//  - coché : le point passe, l'envoi en validation est possible ;
//  - photos retenues modifiées après la coche : la case redevient décochée ;
//  - version déjà validée sans ce point : non touchée (non applicable) ;
//  - le point ne déclenche pas « à actualiser » (empreinte de la source inchangée) ;
//  - affiché à l'étape « Photos » du parcours.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-photos-adresse.mjs
import assert from "node:assert/strict";
import { evaluerChecklist, majCaseManuelle, empreintePhotosRetenues, ITEMS_MANUELS } from "../src/Invest/opportunites/checklist.mjs";
import { verifierTransition, gestesDisponibles } from "../src/Invest/opportunites/transitions.mjs";
import { preparerValidation } from "../src/Invest/opportunites/validation.mjs";
import { champsSource, empreinteChamps, ecartsSource } from "../src/Invest/opportunites/empreinte.mjs";
import { evaluerParcours } from "../src/Invest/opportunites/parcours.mjs";
import { simulationsDuBien, construireSource } from "../src/Invest/opportunites/sourceOpportunite.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

// ─── Données fictives ────────────────────────────────────────────────────────
const simDonnees = {
  inputs: { prixAffiche: 200000, prixNegocie: 180000, budgetTravaux: 50000, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0,
    taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
  selects: { gestionActive: true },
  lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
};
const bien = {
  id: "bien-fictif", adresse: "7 impasse des Lilas", ville: "Exempleville", code_postal: "99999",
  agence: "Agence Modèle", lien_annonce: "https://annonces.example/abc123", prix_vente: 200000, prix_travaux: 50000, statut: "À analyser",
  visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] },
};
const simulation = simulationsDuBien(bien)[0];
const POSTES = { fraisAgence: "0", honoraires: "5000", raccordements: "0", mobilier: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0,3", prixFAI: "fai" };
const donnees = construireSource({ bien, simulation, strategie: "locatif", saisies: POSTES }).donnees;
const JOUR = "2026-12-09", INSTANT = "2026-12-09T10:00:00.000Z";
const PHOTOS = { photos: [
  { chemin: "o/facade.jpg", ordre: 1, principale: true, droits_verifies: true, origine: "propre" },
  { chemin: "o/sejour.jpg", ordre: 2, principale: false, droits_verifies: true, origine: "propre" },
] };
const opp = (patch = {}) => ({
  id: "opp-fictive", bien_id: "bien-fictif", simulation_id: "sim1", statut: "en_preparation", strategie: "locatif", titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare",
  description: "Deux appartements loués.", points_forts: ["Proche de la gare"], risques: ["Vacance possible"], secteur_public: "Exempleville",
  a_actualiser: false, ecarts: [], statut_avant_suspension: null, selection: PHOTOS, ...patch,
});
const dispo = majCaseManuelle([], "disponibilite_verifiee", true, JOUR);
const coche = (selection = PHOTOS, base = dispo) => majCaseManuelle(base, "photos_sans_adresse", true, JOUR, selection);
const evalCl = (o, manuel, extra = {}) => evaluerChecklist({ donnees, opportunite: o, bien, simulation, manuel, aujourdhui: JOUR, ...extra });
const point = (cl) => cl.items.find((i) => i.cle === "photos_sans_adresse");
const LIBELLE = "Aucune photo ne permet de retrouver l'adresse";
const envoi = (o, cl) => verifierTransition({ opportunite: o, version: null, versionATravailler: { id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null }, utilisateur: { id: "u-prep", role: "commercial" }, checklist: cl, aujourdhui: JOUR }, "en_attente_validation");

// ─── Tests ───────────────────────────────────────────────────────────────────
test("le point existe, est manuel, avec son libellé et son aide ; dix points en tout", () => {
  const def = ITEMS_MANUELS.find((d) => d.cle === "photos_sans_adresse");
  assert.ok(def, "point déclaré parmi les cases manuelles");
  assert.equal(def.libelle, LIBELLE);
  assert.equal(def.aide, "Vérifiez qu'aucune photo ne montre un numéro de rue, une plaque, une enseigne ou une vue qui permettrait de retrouver l'adresse.");
  const cl = evalCl(opp(), coche());
  assert.equal(cl.items.length, 11); // 11e point « au moins une photo réelle » (tâche P2 réseaux)
  const i = point(cl);
  assert.equal(i.mode, "manuel");
  assert.equal(i.aide, def.aide);
  const cles = cl.items.map((x) => x.cle);
  assert.equal(cles.indexOf("photos_sans_adresse"), cles.indexOf("droits_photos") + 1, "placé juste après les points photos");
});

test("non coché : point en échec, envoi en validation refusé avec ce motif", () => {
  const cl = evalCl(opp(), dispo);
  const i = point(cl);
  assert.equal(i.ok, false); assert.equal(i.coche, false); assert.equal(i.detail, "case à cocher");
  assert.equal(cl.complete, false);
  assert.deepEqual(cl.manquants, [LIBELLE], "seul ce point manque");
  const r = envoi(opp(), cl);
  assert.equal(r.ok, false);
  assert.ok(r.raisons.some((x) => x.includes("Checklist incomplète") && x.includes(LIBELLE)), JSON.stringify(r.raisons));
  const g = gestesDisponibles({ opportunite: opp(), version: null, versionATravailler: { id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null }, utilisateur: { id: "u-prep", role: "commercial" }, checklist: cl, aujourdhui: JOUR })
    .find((x) => x.vers === "en_attente_validation");
  assert.equal(g.possible, false, "le bouton reste visible mais impossible");
  assert.ok(g.raisons.join(" ").includes(LIBELLE));
});

test("décoché explicitement : même refus", () => {
  const m = majCaseManuelle(coche(), "photos_sans_adresse", false, JOUR, PHOTOS);
  assert.deepEqual(m.find((x) => x.cle === "photos_sans_adresse"), { cle: "photos_sans_adresse", coche: false, photos: null });
  assert.equal(envoi(opp(), evalCl(opp(), m)).ok, false);
});

test("coché : le point passe, la checklist est complète, l'envoi en validation est possible", () => {
  const m = coche();
  assert.deepEqual(m.find((x) => x.cle === "photos_sans_adresse"), { cle: "photos_sans_adresse", coche: true, photos: "o/facade.jpg|o/sejour.jpg" });
  const cl = evalCl(opp(), m);
  assert.equal(point(cl).ok, true); assert.equal(point(cl).coche, true);
  assert.equal(cl.complete, true, JSON.stringify(cl.manquants));
  assert.equal(envoi(opp(), cl).ok, true);
});

test("photos retenues modifiées après la coche : la case redevient décochée, avec l'explication", () => {
  const m = coche();
  const ajout = { photos: [...PHOTOS.photos, { chemin: "o/rue.jpg", ordre: 3, principale: false, droits_verifies: true, origine: "propre" }] };
  const retrait = { photos: [PHOTOS.photos[0]] };
  for (const selection of [ajout, retrait]) {
    const i = point(evalCl(opp({ selection }), m));
    assert.equal(i.ok, false); assert.equal(i.coche, false);
    assert.match(i.detail, /photos retenues ont changé/);
    assert.equal(envoi(opp({ selection }), evalCl(opp({ selection }), m)).ok, false);
  }
  // Simple changement d'ordre ou de photo principale : mêmes photos, la coche tient.
  const reordonne = { photos: [{ ...PHOTOS.photos[1], ordre: 1, principale: true }, { ...PHOTOS.photos[0], ordre: 2, principale: false }] };
  assert.equal(point(evalCl(opp({ selection: reordonne }), m)).ok, true);
  assert.equal(empreintePhotosRetenues(reordonne), empreintePhotosRetenues(PHOTOS));
  // Recocher après vérification : la coche reprend la nouvelle sélection.
  assert.equal(point(evalCl(opp({ selection: ajout }), coche(ajout, m))).ok, true);
});

test("la validation refuse sans la coche et fige le point quand il est coché", () => {
  const admin = { id: "u-admin", role: "admin" };
  const o = opp({ statut: "en_attente_validation" });
  const version = (manuel) => ({ id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null, checklist: manuel });
  const sans = preparerValidation({ opportunite: o, version: version(dispo), bien, simulation, utilisateur: admin, checklist: evalCl(o, dispo), maintenant: INSTANT });
  assert.equal(sans.ok, false);
  assert.ok(sans.raisons.some((x) => x.includes(LIBELLE)));
  const avec = preparerValidation({ opportunite: o, version: version(coche()), bien, simulation, utilisateur: admin, checklist: evalCl(o, coche()), maintenant: INSTANT });
  assert.equal(avec.ok, true, JSON.stringify(avec.raisons));
  const fige = avec.version.checklist.find((i) => i.cle === "photos_sans_adresse");
  assert.deepEqual({ ok: fige.ok, coche: fige.coche, mode: fige.mode }, { ok: true, coche: true, mode: "manuel" });
  assert.equal(avec.version.checklist.length, 11);
  // Une fois validée, la checklist figée est relue telle quelle : plus d'empreinte de photos à comparer.
  const relue = evalCl(opp({ statut: "validee", selection: { photos: [] } }), avec.version.checklist, { versionValidee: true });
  assert.equal(point(relue).ok, true);
});

test("version déjà validée avant ce point : non touchée (non applicable), aucune reprise", () => {
  // Checklist figée d'une ancienne version : neuf points, sans « photos_sans_adresse ».
  const ancienne = [{ cle: "disponibilite_verifiee", libelle: "Disponibilité", mode: "manuel", ok: true, coche: true, date: JOUR }];
  const o = opp({ statut: "en_commercialisation" });
  const cl = evalCl(o, ancienne, { versionValidee: true });
  const i = point(cl);
  assert.equal(i.ok, true); assert.equal(i.applicable, false);
  assert.match(i.detail, /prochaine version/);
  assert.ok(!cl.manquants.includes(LIBELLE));
  const p = evaluerParcours({ opportunite: o, donnees, checklist: cl });
  assert.ok(!p.etapes.find((e) => e.cle === "photos").manquants.some((x) => /Adresse/.test(x)), "le parcours ne le réclame pas");
  // Une nouvelle version (brouillon) l'exige de nouveau.
  assert.equal(point(evalCl(opp(), ancienne)).ok, false);
  // Le passage en commercialisation d'une version déjà validée ne lit pas la checklist : inchangé.
  const r = verifierTransition({ opportunite: opp({ statut: "validee" }), version: { id: "v0", numero: 1, validee_le: INSTANT, valide_jusquau: "2026-12-31" }, checklist: null, aujourdhui: JOUR }, "en_commercialisation");
  assert.equal(r.ok, true, JSON.stringify(r.raisons));
});

test("l'ajout du point ne déclenche pas « à actualiser » (empreinte de la source inchangée)", () => {
  const champs = champsSource(bien, simulation);
  const avant = empreinteChamps(champs);
  const d = { ...donnees, source_champs: champs };
  evalCl(opp(), coche()); majCaseManuelle(dispo, "photos_sans_adresse", true, JOUR, PHOTOS);
  assert.equal(empreinteChamps(champsSource(bien, simulation)), avant);
  assert.deepEqual(ecartsSource(d, bien, simulation), []);
  assert.ok(!Object.keys(champs).some((k) => /photo|checklist|adresse/i.test(k)), "aucun champ photo ni checklist dans l'empreinte");
});

test("parcours : le point est réclamé à l'étape « Photos »", () => {
  const sans = evaluerParcours({ opportunite: opp(), donnees, checklist: evalCl(opp(), dispo) });
  const photos = sans.etapes.find((e) => e.cle === "photos");
  assert.ok(photos.manquants.some((x) => x.startsWith("Adresse à vérifier sur les photos")), JSON.stringify(photos.manquants));
  assert.notEqual(photos.etat, "faite");
  const avec = evaluerParcours({ opportunite: opp(), donnees, checklist: evalCl(opp(), coche()) });
  assert.deepEqual(avec.etapes.find((e) => e.cle === "photos").manquants, []);
});

console.log(`\n${ok} contrôles réussis (exemple issu des tests, données fictives).`);
