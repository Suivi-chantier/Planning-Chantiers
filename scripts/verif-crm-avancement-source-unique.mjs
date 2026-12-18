#!/usr/bin/env node
// Vérifie la tâche 4 du projet completion-avancement : une seule source pour « où en est le client », les étapes de mission.
//
//   node scripts/verif-crm-avancement-source-unique.mjs
//
// Sans base ni réseau : modules purs exécutés (src/Invest/crm/avancementClient.mjs, ficheOffres.mjs, crmV2Vue.mjs) sur
// des clients, dossiers et étapes fictifs (exemple issu des tests, données fictives) + lecture statique des écrans.
//   - client avec mission → étape, qui doit agir, prochaine action et échéance lues dans la mission (etapeCourante) ;
//     l'ancien texte de la fiche (invest_clients.etape / prochaine_action / date_prochaine_action / crm_next_stage) n'y
//     apparaît jamais ;
//   - plusieurs missions → la 1re de construireMissions est mise en avant, les autres comptées (« + N autre(s) mission(s) ») ;
//   - sans mission → « Pas encore de mission » ; missions illisibles → dit, jamais « aucune » ;
//   - « Modifier le client » : avec mission, aucune saisie des anciens champs et renvoi vers « Faire le point » ; sans
//     mission, saisie libellée « Relance commerciale » ; l'ancien texte, s'il est montré, est « Ancienne note
//     d'avancement (avant les missions) » ;
//   - aucune écriture des anciens champs depuis les écrans d'avancement pour un client avec mission.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as A from "../src/Invest/crm/avancementClient.mjs";
import * as F from "../src/Invest/crm/ficheOffres.mjs";
import { construireClient } from "../src/Invest/crm/crmV2Vue.mjs";
import { etapeCourante } from "../src/Invest/dossiers/parcours.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "").replace(/\/\*[\s\S]*?\*\//g, "");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

// ── Données fictives (exemple issu des tests, données fictives) ───────────────────────────────────
const AUJ = "2026-12-16";
const U = [{ id: "u1", nom: "Conseiller Fictif", email: "c@example.test", actif: true }];
const CLIENT = { id: "c1", nom: "FICTIF", prenom: "Client", statut: "Actif", conseiller: "Conseiller Fictif",
  etape: "6 Offre d'achat", etape_num: 1, prochaine_action: "ANCIENNE action fictive", date_prochaine_action: "2026-08-24",
  strategie_data: { crm_next_stage_label: "ANCIEN point fictif", crm_next_stage_date: "2026-07-15" } };
const DOSSIER = { id: "d1", client_id: "c1", reference: "INV-TEST-0001", statut: "actif", type_mission: "offre2_accompagnement", conseiller_id: "u1",
  date_ouverture: "2026-09-01", created_at: "2026-09-01T09:00:00Z" };
const E = (etape, statut, x = {}) => ({ id: `e-${etape}`, dossier_id: "d1", operation_id: null, etape, statut, balle: null, balle_utilisateur_id: null,
  balle_tiers_libelle: null, prochaine_action: null, echeance: null, blocage_motif: null, bloquee_depuis: null, reprise_a_confirmer: false,
  updated_at: "2026-12-01T09:00:00Z", ...x });
const ETAPES = [
  ...["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites"].map((k) => E(k, "terminee")),
  E("financement", "terminee"), E("structuration", "a_venir"),
  E("acquisition", "en_cours", { balle: "profero", balle_utilisateur_id: "u1", prochaine_action: "Relancer le notaire fictif", echeance: "2026-12-20" }),
  E("suivi", "a_venir"),
];

const missionsDe = ({ client = CLIENT, dossiers = [DOSSIER], etapes = ETAPES } = {}) => {
  const vue = construireClient({ client, dossiers, etapes, taches: [], utilisateurs: U, collecte: {}, notes: [], evenements: [], aujourdhui: AUJ });
  return F.construireMissions({ vue, dossiers, etapes, acquisitions: [], structuration: null, client, aujourdhui: AUJ }).enCours;
};
const ANCIENS = [CLIENT.etape, CLIENT.prochaine_action, CLIENT.strategie_data.crm_next_stage_label, "2026-08-24", "2026-07-15"];

test("1. client avec mission : étape, qui doit agir, prochaine action, échéance lues dans la mission (etapeCourante), jamais dans la fiche", () => {
  const missions = missionsDe();
  assert.equal(missions.length, 1);
  const av = A.avancementClient({ missions });
  const c = etapeCourante(ETAPES);
  assert.equal(av.etat, "mission");
  assert.equal(av.etape, c.libelle, "même étape que etapeCourante (chemin de la mission, vue Avancement)");
  assert.equal(av.prochaineAction, c.prochaine_action);
  assert.equal(av.echeance, c.echeance);
  assert.equal(av.qui, missions[0].balle, "qui doit agir = balle de la carte de mission");
  assert.ok(av.qui, "qui doit agir renseigné");
  assert.equal(av.autres, 0); assert.equal(av.autresLibelle, null);
  const b = F.bandeauClient({ entete: { nom: "x" }, client: CLIENT, missions, actions: { tout: [{ titre: "Tâche fictive", echeance: null }] } });
  assert.equal(b.etape.libelle, c.libelle); assert.equal(b.etape.qui, av.qui);
  assert.equal(b.prochaineAction.libelle, c.prochaine_action, "bandeau : prochaine action de l'étape, pas une autre tâche");
  assert.equal(b.prochaineAction.echeance, c.echeance);
  const texte = JSON.stringify([av, b.etape, b.prochaineAction]);
  for (const ancien of ANCIENS) assert.ok(!texte.includes(ancien), `ancien champ présenté comme avancement : ${ancien}`);
});

test("2. plusieurs missions : la 1re de construireMissions est mise en avant, les autres comptées", () => {
  const cartes = [{ dossierId: "d1", intitule: "Projet A", etape: "Recherche", balle: "Profero", prochaineAction: "Visiter", echeance: "2026-12-18" },
    { dossierId: "d2", intitule: "Projet B", etape: "Financement" }, { dossierId: null, intitule: "Étude patrimoniale", etape: "Collecte" }];
  const av = A.avancementClient({ missions: cartes });
  assert.deepEqual([av.etape, av.mission, av.prochaineAction, av.autres, av.autresLibelle], ["Recherche", "Projet A", "Visiter", 2, "+ 2 autres missions"]);
  assert.equal(A.avancementClient({ missions: cartes.slice(0, 2) }).autresLibelle, "+ 1 autre mission");
  const b = F.bandeauClient({ entete: {}, client: {}, missions: cartes, actions: { tout: [] } });
  assert.equal(b.etape.autresLibelle, "+ 2 autres missions"); assert.equal(b.etape.libelle, "Recherche");
  assert.equal(A.autresMissionsLibelle(0), null);
});

test("3. sans mission : « Pas encore de mission » ; missions illisibles : dit, jamais « aucune »", () => {
  const sans = A.avancementClient({ missions: missionsDe({ dossiers: [] }) });
  assert.equal(sans.etat, "sans_mission"); assert.equal(sans.libelle, "Pas encore de mission");
  for (const ancien of ANCIENS) assert.ok(!JSON.stringify(sans).includes(ancien), "l'ancienne étape ne remplace jamais l'absence de mission");
  const b = F.bandeauClient({ entete: {}, client: CLIENT, missions: [], actions: { tout: [] } });
  assert.deepEqual(b.etape, { etat: "aucune", libelle: "Pas encore de mission" });
  const clos = A.avancementClient({ missions: missionsDe({ dossiers: [{ ...DOSSIER, statut: "clos" }] }) });
  assert.equal(clos.etat, "sans_mission", "mission close : plus de mission en cours");
  const ill = A.avancementClient({ missions: [{ dossierId: "d1", etape: "Recherche" }], illisible: true });
  assert.equal(ill.etat, "illisible");
  assert.equal(F.bandeauClient({ missions: [], illisible: true }).etape.etat, "illisible");
  const sansEtape = A.avancementClient({ missions: missionsDe({ etapes: ETAPES.map((e) => ({ ...e, statut: e.statut === "en_cours" ? "terminee" : e.statut })) }) });
  assert.equal(sansEtape.etat, "mission"); assert.equal(sansEtape.etapeInconnue, true, "mission sans étape active : dit, jamais remplacé par l'ancienne étape");
  assert.ok(!JSON.stringify(sansEtape).includes(CLIENT.etape));
});

test("4. saisie : avec mission → « Faire le point », anciens champs ni écrits ni vidés ; sans mission → « Relance commerciale »", () => {
  const avec = A.saisieAvancementClient({ missions: missionsDe() });
  assert.equal(avec.mode, "faire_le_point"); assert.equal(avec.dossierId, "d1"); assert.equal(avec.libelle, "Faire le point");
  const saisi = { nom: "FICTIF", statut: "Actif", prochaine_action: "Saisie fictive", date_prochaine_action: "2027-01-05", etape: "x", etape_num: 3, avancement: 10, notes_rapides: "n" };
  const ecrit = A.champsClientAEcrire(saisi, avec);
  for (const k of A.ANCIENS_CHAMPS_AVANCEMENT) assert.ok(!(k in ecrit), `client avec mission : ${k} ne doit pas être écrit`);
  assert.deepEqual(ecrit, { nom: "FICTIF", statut: "Actif", notes_rapides: "n" }, "le reste de la fiche s'enregistre normalement");
  const sans = A.saisieAvancementClient({ missions: [] });
  assert.equal(sans.mode, "relance_commerciale"); assert.equal(sans.libelle, "Relance commerciale");
  assert.deepEqual(A.champsClientAEcrire(saisi, sans), saisi, "prospect / client sans mission : relance commerciale conservée");
  const etudeSeule = A.saisieAvancementClient({ missions: [{ dossierId: null, intitule: "Étude patrimoniale" }] });
  assert.equal(etudeSeule.mode, "relance_commerciale", "étude patrimoniale seule : pas d'étape de mission où faire le point");
  const ill = A.saisieAvancementClient({ missions: null });
  assert.equal(ill.mode, "illisible");
  assert.ok(!("prochaine_action" in A.champsClientAEcrire(saisi, ill)), "missions illisibles : rien d'écrit sur les anciens champs");
  const deux = A.saisieAvancementClient({ missions: [{ dossierId: "d1", intitule: "A" }, { dossierId: "d2", intitule: "B" }] });
  assert.deepEqual([deux.dossierId, deux.autresLibelle], ["d1", "+ 1 autre mission"]);
});

test("5. ancien texte : libellé « Ancienne note d'avancement (avant les missions) », jamais seul comme avancement", () => {
  const n = A.ancienneNote(CLIENT);
  assert.equal(n.libelle, "Ancienne note d'avancement (avant les missions)");
  for (const morceau of ["6 Offre d'achat", "ANCIENNE action fictive", "ANCIEN point fictif"]) assert.ok(n.texte.includes(morceau), morceau);
  assert.equal(A.ancienneNote({ nom: "X" }), null, "rien d'ancien : rien d'affiché");
});

// ── Écrans ───────────────────────────────────────────────────────────────────────────────────────
const CRM = lire("src/Invest/CRM.jsx");
const debut = CRM.indexOf("function FormulaireClient(");
const FORM = sansCommentaires(CRM.slice(debut, CRM.indexOf("\n}\n", debut)));
const ENTETE = sansCommentaires(lire("src/Invest/crm/FicheEntete.jsx"));
const FICHE = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
const SYNTHESE = sansCommentaires(lire("src/Invest/crm/CrmSynthese.jsx"));
const OFFRES = sansCommentaires(lire("src/Invest/crm/ficheOffres.mjs"));
const MODULE = sansCommentaires(lire("src/Invest/crm/avancementClient.mjs"));

test("6. « Modifier le client » : saisie des anciens champs seulement en relance commerciale ; renvoi vers « Faire le point » ; écriture filtrée", () => {
  assert.ok(debut > 0, "FormulaireClient introuvable");
  assert.match(FORM, /const saisieAv = saisieAvancementClient\(\{ missions: missionsEnCours \}\);/);
  const iRelance = FORM.indexOf('saisieAv.mode === "relance_commerciale" ? (');
  const iPoint = FORM.indexOf('saisieAv.mode === "faire_le_point" ? (');
  assert.ok(iRelance > 0 && iPoint > iRelance, "branches relance commerciale / faire le point");
  const champs = [...FORM.matchAll(/setForm\(\{\.\.\.form,(prochaine_action|date_prochaine_action):/g)].map((m) => m.index);
  assert.equal(champs.length, 2, "un champ action, un champ date");
  assert.ok(champs.every((i) => i > iRelance && i < iPoint), "les anciens champs ne se saisissent que dans la branche « Relance commerciale »");
  assert.match(FORM.slice(iRelance, iPoint), /\{LIBELLE_RELANCE\} — action/); assert.match(FORM.slice(iRelance, iPoint), /\{LIBELLE_RELANCE\} — date/);
  assert.match(FORM.slice(iPoint), /onClick=\{\(\) => onFaireLePoint\(saisieAv\.dossierId\)\}>\{LIBELLE_FAIRE_LE_POINT\} dans la mission<\/button>/);
  assert.match(FORM, /const payload = champsClientAEcrire\(payloadSaisi, saisieAv\);/, "écriture filtrée par champsClientAEcrire");
  assert.match(FORM, /let \{ error \} = await write\(payload\);/);
  assert.ok(!/Ancienne étape|Date prochaine action<|>Prochaine action</.test(FORM), "plus d'ancien libellé d'avancement");
  assert.ok(!/\betape:\s*form\./.test(FORM), "invest_clients.etape jamais écrite");
  assert.match(FORM, /\{noteAncienne\.libelle\}/, "ancien texte libellé « Ancienne note d'avancement (avant les missions) »");
  assert.match(FORM, /data-ancienne-note="oui" style=\{\{[^}]*color:T\.textMuted/, "ancien texte en gris");
  assert.match(CRM, /renderModifierClient=\{\(\{ client, missionsEnCours, onFaireLePoint, onFerme, onSauve \}\) => <FormulaireClient client=\{client\} missionsEnCours=\{missionsEnCours\} onFaireLePoint=\{onFaireLePoint\}/);
  assert.match(FICHE, /renderModifierClient\(\{ client, missionsEnCours: illisible \? null : modele\.missions\.enCours,/, "la fiche passe ses missions (null si illisibles)");
  assert.match(FICHE, /onFaireLePoint: \(dossierId\) => \{ setModifie\(false\); onOuvrirMission\(dossierId\); \}/, "« Faire le point » ouvre la mission");
});

test("7. bandeau, fiche, Synthèse : aucun ancien champ lu comme avancement ; « Pas encore de mission » et « + N autre(s) mission(s) » affichés", () => {
  const anciens = /\b(etape_num|date_prochaine_action|crm_next_stage\w*)\b|client\??\.(etape|prochaine_action|avancement)\b|\bc\.(etape|prochaine_action)\b/;
  for (const [nom, src] of [["FicheEntete", ENTETE], ["FicheClientV2", FICHE], ["CrmSynthese", SYNTHESE], ["ficheOffres", OFFRES]]) {
    assert.ok(!anciens.test(src), `${nom} lit un ancien champ d'avancement : ${(src.match(anciens) || [])[0]}`);
  }
  assert.match(OFFRES, /const av = avancementClient\(\{ missions, illisible \}\);/, "bandeau : avancement lu par avancementClient");
  // Maquette B (fiche-client-salesforce, tâche 2) : « + N autre(s) mission(s) en cours » et « Qui agit » viennent de
  // ficheClientVue.mjs (missions empilées ; carte de la frise), jamais d'un ancien champ du client.
  assert.match(ENTETE, /\{autresTexte && <span data-autres-missions="oui"/);
  assert.match(FICHE, /autresTexte=\{autresMissionsTexte\(choixFiche\?\.autresEnCours \?\? 0\)\}/);
  assert.match(ENTETE, /tete\.chiffres\.map\(\(c\) => <Chiffre /, "qui agit : un des chiffres de enTeteFiche");
  assert.match(SYNTHESE, /l\.nbProjetsEnCours === 0 \? <span data-sans-mission="oui"[^>]*>\{l\.nbProjetsTermines \? "Aucune mission en cours" : LIBELLE_SANS_MISSION\}/);
});

test("8. aucune écriture des anciens champs depuis les écrans d'avancement touchés ; module pur ; façade", () => {
  for (const [nom, src] of [["FicheEntete", ENTETE], ["FicheClientV2", FICHE], ["CrmSynthese", SYNTHESE]]) {
    assert.ok(!/from\("invest_clients"\)\.(update|upsert|insert)/.test(src), `${nom} écrit dans invest_clients`);
  }
  assert.ok(!/supabase|Date\.now|new Date\(/.test(MODULE), "avancementClient.mjs : module pur");
  assert.equal(lire("src/Invest/crm/avancementClient.js").trim(), 'export * from "./avancementClient.mjs";');
  const wf = lire(".github/workflows/verifications.yml");
  assert.equal((wf.match(/node scripts\/verif-crm-avancement-source-unique\.mjs/g) || []).length, 1, "branché une seule fois");
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
