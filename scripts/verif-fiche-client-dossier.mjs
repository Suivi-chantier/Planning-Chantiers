#!/usr/bin/env node
// Projet fiche-client-salesforce, tâche 3 : onglet « Dossier » de la fiche client (missions empilées, Informations de
// la mission modifiables sur place, Financement à partir de la phase Achat, Tâches de l'étape).
//
//   node scripts/verif-fiche-client-dossier.mjs
//
// Sans base (Node pur), exemple issu des tests, données fictives :
//   1. module pur, écran sans calcul, écritures sans suppression ; Dossier = onglet par défaut ;
//   2. le Financement coche les jalons « Dossier bancaire » et « Offre de prêt » par la SOURCE UNIQUE : les lignes
//      lues par le chargement des phases (sourcesPhases) → vueJalons ; le bloc affiche ces mêmes lignes et les mêmes
//      états que le chemin des 4 phases, sans recalcul ;
//   3. rien n'est supprimé : aucune écriture .delete(), une valeur vide est refusée, une banque modifiée garde ses
//      autres colonnes (contact, garantie, conditions…) ;
//   4. « non renseigné », jamais 0 € ; courtier : colonne du financement, sinon suggestion du questionnaire (jamais
//      recopiée), sinon « non renseigné » ;
//   5. Financement masqué avant la phase Achat (sauf s'il a déjà des données : rien n'est caché) ;
//   6. Informations de la mission : préparations existantes (patchLettre, preparerGeste) ; mission close = lecture seule ;
//   7. Tâches de l'étape : même étape que la prochaine action ; cocher = « faite », décocher = « rouvrir » ;
//   8. migration additive (colonne courtier), journal des mises à jour, une étape d'un lot « rapides-* ».
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as V from "../src/Invest/crm/ficheClientVue.mjs";
import * as S from "../src/Invest/crm/sourcesPhases.mjs";
import { vueJalons } from "../src/Invest/crm/jalonsCoches.mjs";
import { patchLettre } from "../src/Invest/dossiers/offres.mjs";
import { preparerGeste } from "../src/Invest/dossiers/transitions.mjs";
import { actionDuJour, pilotageDossier } from "../src/Invest/dossiers/pilotage.mjs";
import { ligneBanqueAEcrire } from "../src/Invest/dossiers/calculFinancement.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.stack || e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-17";
const ORDRE = ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites", "financement", "structuration", "acquisition", "suivi"];
let n = 0;
const e = (dossier_id, etape, statut, extra = {}) => ({ id: `e${++n}`, dossier_id, operation_id: null, etape, statut, date_fin: statut === "terminee" ? "2026-06-01" : null,
  balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "profero" : null, ...extra });
const finies = (d, jusqua) => ORDRE.slice(0, jusqua).map((k) => e(d, k, "terminee"));
const dossier = (id, statut = "actif", extra = {}) => ({ id, client_id: "c1", reference: `REF-${id}`, statut, type_mission: "accompagnement_acquisition", conseiller_id: "u1",
  lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10", ...extra });
const dossiers = [
  // dA : en Achat (financement en cours, compromis signé). Questionnaire : courtier déclaré « Courtier fictif ».
  dossier("dA", "actif", { libelle: "T3 fictif", date_ouverture: "2026-06-02",
    questionnaire_data: { banque__courtier: { valeur: "oui" }, banque__courtier_nom: { valeur: "Courtier fictif" } } }),
  // dR : en Recherche, sans financement.
  dossier("dR", "ouvert", { date_ouverture: "2026-11-01" }),
  // dX : clos.
  dossier("dX", "clos", { date_ouverture: "2025-01-10", date_cloture: "2026-01-15", motif_cloture: "Projet terminé (bien loué / revendu)" }),
];
const etapes = [
  ...finies("dA", 7), e("dA", "financement", "en_cours", { prochaine_action: "Relancer la banque fictive", echeance: "2026-12-14" }), e("dA", "acquisition", "a_venir"),
  ...finies("dR", 5), e("dR", "recherche", "en_cours"),
  ...finies("dX", 11),
];
const etapeFin = etapes.find((x) => x.dossier_id === "dA" && x.etape === "financement");
const taches = [
  { id: "t1", dossier_id: "dA", etape: "financement", action_title: "Constituer le dossier bancaire fictif", status: "fait", due_date: "2026-12-01" },
  { id: "t2", dossier_id: "dA", etape: "financement", action_title: "Recevoir l'offre fictive", status: "a_faire", due_date: "2026-12-10" },
  { id: "t3", dossier_id: "dA", etape: "financement", action_title: "Tâche sans objet", status: "non_concerne", due_date: null },
  { id: "t4", dossier_id: "dA", etape: "acquisition", action_title: "Prévenir le notaire", status: "a_faire", due_date: null },
];
const utilisateurs = [{ id: "u1", nom: "Conseiller fictif" }];
const sourcesBase = {
  dossiers: dossiers.map((d) => ({ id: d.id, lettre_mission_statut: d.lettre_mission_statut, lettre_mission_signee_le: d.lettre_mission_signee_le, reprise: null, suivi_offre2: null })),
  taches: [], pieces: [], propositions: [], jalons: [],
  acquisitions: [{ dossier_id: "dA", offre_acceptee_le: "2026-10-20", compromis_signe_le: "2026-11-28", abandon_le: null }],
  financements: [], banques: [],
};
const phasesAvec = (extra = {}) => ({ erreurs: [], parDossier: S.donneesPhasesParDossier({ dossiers, etapes, sources: { ...sourcesBase, ...extra } }) });
const dA = dossiers[0], dR = dossiers[1], dX = dossiers[2];
const banque = (id, statut, extra = {}) => ({ id, dossier_id: "dA", banque: `Banque fictive ${id}`, statut, montant_demande: null, montant_accorde: null, taux_pct: null,
  demande_le: null, reponse_le: null, validite_offre_le: null, retenue: false, created_at: `2026-12-0${id.length}T10:00:00Z`, ...extra });

test("1. module pur, écran sans calcul, écritures sans suppression ; Dossier = onglet par défaut", () => {
  const code = sansCommentaires(lire("src/Invest/crm/ficheClientVue.mjs"));
  assert.ok(!/supabase/i.test(code) && !/new Date\(\s*\)|Date\.now\(/.test(code), "ni Supabase ni horloge");
  for (const f of ["informationsMission", "preparerChampMission", "financementMission", "courtierFinancement", "preparerBanque", "preparerFinancement", "tachesEtape"]) assert.equal(typeof V[f], "function", f);
  const ecran = sansCommentaires(lire("src/Invest/crm/OngletDossierFiche.jsx"));
  assert.ok(!/supabase|vueJalons|jaugePhase|pilotageDossier|etapeAAgir|preparerGeste|patchLettre|erreursBanque/.test(ecran), "l'écran ne lit ni ne calcule rien");
  assert.match(ecran, /missionsEmpilees\(donnees\.dossiers, aujourdhui\)/);
  assert.match(ecran, /informationsMission\(/); assert.match(ecran, /financementMission\(\{ dossier, phases \}\)/); assert.match(ecran, /tachesEtape\(/);
  const ecr = sansCommentaires(lire("src/Invest/crm/ficheDossierEcriture.js"));
  assert.ok(!/\.delete\(/.test(ecr + ecran), "aucune suppression");
  for (const t of (ecr.match(/from\("([a-z_]+)"\)/g) || [])) assert.ok(/invest_mission_actions|invest_dossier_banques|invest_dossier_financements/.test(t) || /from\(p\.table\)/.test(t), t);
  assert.match(ecr, /from\(p\.table\)\.update\(p\.patch\)/, "Informations : table et patch donnés par preparerChampMission");
  const C = lire("src/Invest/crm/crmV2Vue.mjs");
  assert.match(C, /export const ONGLET_PAR_DEFAUT = "dossier";/);
  assert.match(C, /\{ cle: "dossier", libelle: "Dossier" \},[\s\S]*?\{ cle: "biens", libelle: "Biens" \},[\s\S]*?\{ cle: "documents", libelle: "Documents" \},[\s\S]*?\{ cle: "profil", libelle: "Profil" \},\s*\]\);/, "Dossier d'abord (puis Biens, tâche 5 ; Documents, tâche 6 ; Profil, tâche 7) ; Suivi retiré, son contenu est dans Dossier");
  const fc = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  assert.match(fc, /onglet === "dossier" && \(\s*<OngletDossierFiche [^>]*phases=\{phasesFiche\}/);
  assert.match(fc, /chargerSourcesPhases\(donnees\.dossiers\)/, "phases de toutes les missions, même chargement groupé que la frise");
});

test("2. le Financement coche « Dossier bancaire » et « Offre de prêt » par la source unique (sourcesPhases → vueJalons)", () => {
  // Les colonnes affichées par le bloc sont lues par le chargement des phases : une seule lecture, une seule source.
  const fin = S.SOURCES_PHASES.find((s) => s.cle === "financements").colonnes.split(",");
  const ban = S.SOURCES_PHASES.find((s) => s.cle === "banques").colonnes.split(",");
  for (const c of ["dossier_statut", "transmis_le", "courtier", "updated_by"]) assert.ok(fin.includes(c), `financements.${c}`);
  for (const c of ["id", "banque", "statut", "montant_demande", "montant_accorde", "taux_pct", "reponse_le", "validite_offre_le"]) assert.ok(ban.includes(c), `banques.${c}`);

  const avant = V.financementMission({ dossier: dA, phases: phasesAvec() });
  assert.deepEqual(avant.jalons.map((j) => [j.cle, j.fait]), [["dossier_bancaire", false], ["offre_pret", false]]);
  const phases = phasesAvec({
    financements: [{ dossier_id: "dA", dossier_statut: "transmis", transmis_le: "2026-12-03", courtier: null, updated_by: "Conseiller fictif", updated_at: "2026-12-03T09:00:00Z" }],
    banques: [banque("b1", "offre_recue", { montant_accorde: 185000, taux_pct: 3.4, reponse_le: "2026-12-12", validite_offre_le: "2027-01-12" }), banque("b22", "refus", { montant_demande: 185000, reponse_le: "2026-12-08" })],
  });
  const apres = V.financementMission({ dossier: dA, phases });
  // Mêmes états et dates que vueJalons sur les mêmes lignes (le chemin des 4 phases, la frise).
  const lu = phases.parDossier.get("dA");
  const v = vueJalons(lu.donnees, lu.lignes).phases.flatMap((p) => p.jalons);
  for (const j of apres.jalons) {
    const ref = v.find((x) => x.cle === j.cle);
    assert.equal(j.fait, ref.etat === "fait", j.cle); assert.equal(j.date, ref.date, j.cle); assert.equal(j.source, ref.source, j.cle);
  }
  assert.deepEqual(apres.jalons.map((j) => [j.cle, j.fait, j.date]), [["dossier_bancaire", true, "2026-12-03"], ["offre_pret", true, "2026-12-12"]]);
  const chemin = V.cheminFiche({ dossier: dA, phases, aujourdhui: AUJ });
  assert.equal(chemin.jalons.find((j) => j.cle === "offre_pret").etat, "fait", "le chemin de l'en-tête dit la même chose");
  // Le bloc affiche exactement les lignes qui ont coché les jalons.
  assert.deepEqual(apres.banques.map((b) => b.ligne), lu.donnees.banques);
  assert.equal(apres.dossierBancaire.texte, "Transmis aux banques");
  assert.match(apres.offrePret.texte, /Banque fictive b1 le 12\/12\/2026, valable jusqu'au 12\/01\/2027/);
  // Le bloc ne coche rien lui-même : aucune écriture dans invest_dossier_jalons depuis l'onglet.
  assert.ok(!/invest_dossier_jalons|enregistrerJalon|preparerJalon/.test(sansCommentaires(lire("src/Invest/crm/ficheDossierEcriture.js") + lire("src/Invest/crm/OngletDossierFiche.jsx"))));
  // Même préparation de ligne que l'onglet Financement de la mission.
  assert.match(lire("src/Invest/dossiers/FinancementMission.jsx"), /ligneBanqueAEcrire\(b, \{ dossierId: dossier\.id, clientId: client\.id, maintenant \}\)/);
});

test("3. rien n'est supprimé : valeur vide refusée, une banque modifiée garde ses autres colonnes", () => {
  const existante = banque("b1", "dossier_depose", { contact: "Contact fictif", garantie: "Caution fictive", conditions: "Conditions fictives", montant_demande: 185000 });
  const p = V.preparerBanque({ dossier: dA, existante, patch: { statut: "accord_principe" }, maintenant: "2026-12-17T10:00:00Z" });
  assert.deepEqual(p.erreurs, []);
  assert.deepEqual(Object.keys(p.ligne), [...V.COLONNES_BANQUE_FICHE]);
  for (const k of ["contact", "garantie", "conditions", "commentaire", "duree_ans", "assurance_mensuelle", "frais_dossier", "frais_garantie"]) assert.ok(!(k in p.ligne), `${k} non réécrit`);
  assert.equal(p.ligne.montant_demande, 185000); assert.equal(p.ligne.statut, "accord_principe");
  const complete = ligneBanqueAEcrire({ ...existante, statut: "accord_principe" }, { dossierId: "dA", clientId: "c1", maintenant: "2026-12-17T10:00:00Z" });
  for (const k of V.COLONNES_BANQUE_FICHE) assert.deepEqual(p.ligne[k], complete[k], `même valeur que l'onglet Financement : ${k}`);
  assert.ok(V.preparerBanque({ dossier: dA, existante, patch: { banque: "  " }, maintenant: "x" }).erreurs.length, "nom vide refusé");
  assert.ok(V.preparerBanque({ dossier: dX, existante, patch: { statut: "refus" }, maintenant: "x" }).erreurs.length, "mission close : rien");
  assert.ok(V.preparerFinancement({ dossier: dA, saisie: { courtier: " " }, maintenant: "x" }, AUJ).erreurs.length, "courtier vide refusé");
  const info = V.informationsMission({ dossier: dA, etapes, taches, utilisateurs, phases: phasesAvec() }, AUJ);
  for (const cle of ["projet", "signee_le", "prochaine_action", "echeance"]) {
    const c = info.champs.find((x) => x.cle === cle);
    assert.ok(V.preparerChampMission({ dossier: dA, etapes, champ: c, saisie: "" }, AUJ).erreurs.length, `${cle} vide refusé`);
  }
});

test("4. « non renseigné », jamais 0 € ; courtier : colonne, sinon suggestion du questionnaire (jamais recopiée)", () => {
  const f = V.financementMission({ dossier: dA, phases: phasesAvec({ banques: [banque("b1", "a_consulter")] }) });
  const b = f.banques[0];
  assert.equal(b.montantTexte, V.NON_RENSEIGNE); assert.equal(b.tauxTexte, V.NON_RENSEIGNE); assert.equal(b.depuisTexte, V.NON_RENSEIGNE);
  assert.equal(f.dossierBancaire.texte, V.NON_RENSEIGNE);
  assert.ok(!JSON.stringify(f).includes("0 €"), "aucun 0 €");
  assert.equal(f.accordPrincipe.texte, "aucun accord pour l'instant"); assert.equal(f.offrePret.texte, "aucune offre pour l'instant");
  const vide = V.financementMission({ dossier: dA, phases: phasesAvec() });
  assert.equal(vide.accordPrincipe.texte, V.NON_RENSEIGNE); assert.equal(vide.offrePret.texte, V.NON_RENSEIGNE);
  // Courtier : colonne vide → « non renseigné » + suggestion lue dans le questionnaire, pas recopiée.
  assert.equal(vide.courtier.texte, V.NON_RENSEIGNE); assert.equal(vide.courtier.valeur, null);
  assert.equal(vide.courtier.suggestion.texte, "indiqué dans le questionnaire : Courtier fictif");
  const saisi = V.courtierFinancement({ courtier: "Cabinet fictif" }, dA);
  assert.deepEqual([saisi.texte, saisi.suggestion], ["Cabinet fictif", null]);
  const rien = V.courtierFinancement(null, dR);
  assert.deepEqual([rien.texte, rien.suggestion], [V.NON_RENSEIGNE, null]);
  assert.equal(V.courtierFinancement(null, { questionnaire_data: { banque__courtier: { valeur: "non" }, banque__courtier_nom: { valeur: "X" } } }).suggestion, null, "client sans courtier : pas de suggestion");
  const ecr = V.preparerFinancement({ dossier: dA, saisie: { courtier: "Cabinet fictif" }, auteur: "Conseiller fictif", maintenant: "2026-12-17T10:00:00Z" }, AUJ);
  assert.deepEqual(ecr.ligne, { dossier_id: "dA", client_id: "c1", updated_by: "Conseiller fictif", updated_at: "2026-12-17T10:00:00Z", courtier: "Cabinet fictif" }, "seule la colonne courtier est écrite (+ trace)");
  // Montants à 0 : écrits 0, jamais confondus avec « non renseigné » (et réciproquement).
  const zero = V.financementMission({ dossier: dA, phases: phasesAvec({ banques: [banque("b1", "dossier_depose", { montant_demande: 0 })] }) });
  assert.equal(zero.banques[0].montantTexte, "0 € demandés");
});

test("5. Financement masqué avant la phase Achat (sauf données déjà saisies) ; visible à partir d'Achat", () => {
  const phases = phasesAvec();
  assert.equal(V.cheminFiche({ dossier: dA, phases, aujourdhui: AUJ }).phase.cle, "achat");
  assert.equal(V.cheminFiche({ dossier: dR, phases, aujourdhui: AUJ }).phase.cle, "recherche");
  assert.equal(V.financementMission({ dossier: dA, phases }).visible, true);
  const r = V.financementMission({ dossier: dR, phases });
  assert.equal(r.visible, false);
  assert.match(r.raison, /à partir de la phase Achat \(phase actuelle : Recherche\)/);
  const avecDonnees = V.financementMission({ dossier: dR, phases: phasesAvec({ banques: [{ ...banque("b1", "a_consulter"), dossier_id: "dR" }] }) });
  assert.equal(avecDonnees.visible, true, "des données existent : rien n'est caché");
  assert.match(avecDonnees.raison, /données de financement existent déjà/);
  const illisible = V.financementMission({ dossier: dA, phases: { erreurs: ["banques : refus"], parDossier: phases.parDossier } });
  assert.equal(illisible.visible, false); assert.match(illisible.raison, /lecture impossible/, "lecture impossible ≠ absence");
  assert.equal(V.financementMission({ dossier: dA, phases: null }).visible, false);
  assert.match(sansCommentaires(lire("src/Invest/crm/OngletDossierFiche.jsx")), /fin\.visible \? \([\s\S]*?: <div data-financement-masque="oui"><Discret T=\{T\}>Financement : \{fin\.raison\}\.<\/Discret><\/div>\}/, "masqué : la raison est dite");
});

test("6. Informations de la mission : préparations existantes ; prochaine action = celle de la carte ; mission close en lecture seule", () => {
  const phases = phasesAvec();
  const info = V.informationsMission({ dossier: dA, etapes, taches, utilisateurs, phases }, AUJ);
  const ch = Object.fromEntries(info.champs.map((c) => [c.cle, c]));
  assert.deepEqual(info.champs.map((c) => c.cle), ["mission", "projet", "signee_le", "compromis", "etape", "prochaine_action", "echeance"]);
  assert.equal(ch.mission.texte, "REF-dA · Offre 2");
  assert.equal(ch.projet.texte, "T3 fictif"); assert.equal(ch.signee_le.texte, "10/01/2026");
  assert.equal(ch.compromis.texte, "28/11/2026", "compromis = jalon « Compromis signé » (vueJalons)");
  assert.equal(ch.compromis.modifiable, null);
  // Même prochaine action et même échéance que la carte (actionDuJour sur le même pilotage).
  const ajd = actionDuJour(pilotageDossier({ dossier: dA, etapes, taches, utilisateurs, aujourdhui: AUJ }));
  assert.equal(ch.prochaine_action.texte, ajd.action); assert.equal(ch.echeance.valeur, "14/12/2026"); assert.equal(ajd.echeance, "2026-12-14");
  assert.equal(ch.echeance.attention, true, "échéance dépassée en rouge");
  // Préparations existantes, résultat identique.
  const l = V.preparerChampMission({ dossier: dA, etapes, champ: ch.signee_le, saisie: "2026-02-01" }, AUJ);
  assert.deepEqual(l, { table: "invest_dossiers", id: "dA", patch: patchLettre(dA, "signee", "2026-02-01", AUJ), erreurs: [] });
  const a = V.preparerChampMission({ dossier: dA, etapes, champ: ch.prochaine_action, saisie: "Appeler la banque fictive" }, AUJ);
  assert.deepEqual(a, { table: "invest_dossier_etapes", id: etapeFin.id, patch: preparerGeste(etapeFin, "prochaine_action", { prochaine_action: "Appeler la banque fictive", prochaine_action_id: "" }, AUJ).patch, erreurs: [] });
  const ech = V.preparerChampMission({ dossier: dA, etapes, champ: ch.echeance, saisie: "2026-12-20" }, AUJ);
  assert.deepEqual(ech.patch, { echeance: "2026-12-20" });
  assert.ok(V.preparerChampMission({ dossier: dA, etapes, champ: ch.signee_le, saisie: "2027-01-01" }, AUJ).erreurs.length, "date future refusée (patchLettre)");
  assert.deepEqual(V.preparerChampMission({ dossier: dA, etapes, champ: ch.projet, saisie: " T2 fictif " }, AUJ).patch, { libelle: "T2 fictif" });
  // Mission close : rien de modifiable.
  const clos = V.informationsMission({ dossier: dX, etapes, taches, utilisateurs, phases }, AUJ);
  assert.ok(clos.champs.every((c) => c.modifiable === null)); assert.equal(clos.raison, "mission close : consultation seule");
  assert.ok(V.preparerChampMission({ dossier: dX, etapes, champ: ch.projet, saisie: "x" }, AUJ).erreurs.length);
  // Sans lettre signée : « non renseigné ».
  const sans = V.informationsMission({ dossier: { ...dR, lettre_mission_statut: "a_emettre", lettre_mission_signee_le: null }, etapes, taches, utilisateurs, phases }, AUJ);
  assert.equal(sans.champs.find((c) => c.cle === "signee_le").texte, V.NON_RENSEIGNE);
  assert.equal(sans.champs.find((c) => c.cle === "projet").texte, V.NON_RENSEIGNE);
});

test("7. Tâches de l'étape : étape de la prochaine action ; cocher = « faite », décocher = « rouvrir » ; missions empilées", () => {
  const t = V.tachesEtape({ dossier: dA, etapes, taches, utilisateurs }, AUJ);
  assert.equal(t.etape.cle, "financement");
  assert.deepEqual(t.taches.map((x) => [x.id, x.geste]), [["t2", "faite"], ["t1", "rouvrir"], ["t3", "rouvrir"]]);
  assert.deepEqual([t.faites, t.total, t.autresOuvertes], [1, 2, 1], "non concernée hors compte ; tâche d'une autre étape signalée");
  assert.equal(t.taches[0].enRetard, true);
  assert.equal(V.tachesEtape({ dossier: dX, etapes, taches, utilisateurs }, AUJ).texte, "mission close : consultation seule");
  assert.match(sansCommentaires(lire("src/Invest/crm/ficheDossierEcriture.js")), /preparerGesteTache\(tache, geste, new Date\(\)\.toISOString\(\)\)/);
  const pile = V.missionsEmpilees(dossiers, AUJ);
  assert.deepEqual(pile.map((m) => [m.dossierId, m.enCours, m.depliee]), [["dR", true, true], ["dA", true, true], ["dX", false, false]], "en cours d'abord, la plus récente en haut ; archivées repliées");
});

test("8. migration additive (courtier), journal des mises à jour, une étape d'un lot rapides-*", () => {
  const migr = readdirSync(join(racine, "supabase/migrations")).filter((f) => /fiche_client_courtier_financement/.test(f));
  assert.equal(migr.length, 1); assert.match(migr[0], /^\d{14}_/);
  const sql = sansCommentaires(lire(`supabase/migrations/${migr[0]}`)).replace(/--.*$/gm, "");
  assert.match(sql, /alter table public\.invest_dossier_financements add column if not exists courtier text;/);
  assert.ok(!/\b(drop|delete|update|insert|truncate|policy|grant|revoke|security definer)\b/i.test(sql), "purement additive, aucun droit touché");
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("onglet « Dossier »");
  assert.ok(i > 0 && i < j.indexOf("chemin des 4 phases"), "entrée en tête, avant celle de la tâche 2");
  const wf = lire(".github/workflows/verifications.yml");
  const lignes = wf.split("\n");
  const k = lignes.findIndex((l) => l.includes("node scripts/verif-fiche-client-dossier.mjs"));
  assert.ok(k > 0, "étape branchée");
  assert.match(lignes.slice(Math.max(0, k - 3), k).join("\n"), /if: \$\{\{ !cancelled\(\) \}\}/);
  const lot = lignes.slice(0, k).reverse().find((l) => /^  [a-z0-9-]+:\s*$/.test(l));
  assert.match(lot, /^  rapides-/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec.`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
