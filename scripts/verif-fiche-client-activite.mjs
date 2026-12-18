#!/usr/bin/env node
// Projet fiche-client-salesforce, tâche 4 : colonne de droite « Activité » (saisie d'un échange, À venir, Passé) et
// onglet « Historique » de la fiche client.
//
//   node scripts/verif-fiche-client-activite.mjs
//
// Sans base (Node pur), exemple issu des tests, données fictives :
//   1. module pur ; l'écran ne calcule rien ; aucune suppression ;
//   2. saisie en une fois : la note (invest_notes, écriture unique ecrireNote) ET la prochaine action + date par le
//      geste d'étape existant (preparerChampMission → preparerGeste, même patch que l'onglet Dossier) ; un refus
//      n'écrit rien ; une prochaine action vide n'efface rien ; mission close / absente / illisible : refus expliqué ;
//   3. une note interne n'est pas un échange : seul appel / rendez-vous / relance fait bouger le « dernier échange » ;
//   4. À venir : les actions de actionsAFaire (rien recalculé) + rendez-vous futurs ; lecture impossible ≠ vide ;
//   5. Passé : 5 derniers événements hors techniques ; Historique complet trié du plus récent au plus ancien, avec les
//      jalons atteints lus par vueJalons ; jalons illisibles signalés ;
//   6. l'ancien onglet « Activité » est absorbé sans perte (filtres, journal système, « Afficher plus », anciennes clés) ;
//   7. après l'enregistrement la fiche est relue (en-tête : dernier échange, prochaine action) ;
//   8. journal des mises à jour, une étape d'un lot « rapides-* ».
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as V from "../src/Invest/crm/ficheClientVue.mjs";
import * as S from "../src/Invest/crm/sourcesPhases.mjs";
import * as C from "../src/Invest/crm/crmV2Vue.mjs";
import { vueJalons } from "../src/Invest/crm/jalonsCoches.mjs";
import { actionsAFaire, filtrerActivite, FILTRES_ACTIVITE } from "../src/Invest/crm/ficheOffres.mjs";
import { preparerGeste } from "../src/Invest/dossiers/transitions.mjs";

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
const client = { id: "c1", nom: "CLIENT FICTIF", prenom: "Test" };
const dossier = (id, statut = "actif", extra = {}) => ({ id, client_id: "c1", reference: `REF-${id}`, statut, type_mission: "accompagnement_acquisition", conseiller_id: "u1",
  lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10", ...extra });
const dA = dossier("dA", "actif", { libelle: "T3 fictif", date_ouverture: "2026-06-02" });
const dX = dossier("dX", "clos", { date_ouverture: "2025-01-10", date_cloture: "2026-01-15", motif_cloture: "Projet terminé (bien loué / revendu)" });
const dossiers = [dA, dX];
const etapes = [
  ...finies("dA", 7), e("dA", "financement", "en_cours", { prochaine_action: "Relancer la banque fictive", echeance: "2026-12-14" }), e("dA", "acquisition", "a_venir"),
  ...finies("dX", 11),
];
const etapeFin = etapes.find((x) => x.dossier_id === "dA" && x.etape === "financement");
const taches = [{ id: "t2", client_id: "c1", dossier_id: "dA", etape: "financement", action_title: "Recevoir l'offre fictive", status: "a_faire", due_date: "2026-12-10" }];
const utilisateurs = [{ id: "u1", nom: "Conseiller fictif" }];
const mission = { dossier: dA, etapes, taches, utilisateurs };
const sources = {
  dossiers: dossiers.map((d) => ({ id: d.id, lettre_mission_statut: d.lettre_mission_statut, lettre_mission_signee_le: d.lettre_mission_signee_le, reprise: null, suivi_offre2: null })),
  taches: [], pieces: [], propositions: [], jalons: [], banques: [], financements: [],
  acquisitions: [{ dossier_id: "dA", offre_acceptee_le: "2026-10-20", compromis_signe_le: "2026-11-28", abandon_le: null }],
};
const phases = { erreurs: [], parDossier: S.donneesPhasesParDossier({ dossiers, etapes, sources }) };
const note = (id, type, date, contenu) => ({ id, client_id: "c1", type, date, contenu, auteur: "Conseiller fictif" });

test("1. module pur ; l'écran ne calcule rien ; aucune suppression", () => {
  const code = sansCommentaires(lire("src/Invest/crm/ficheClientVue.mjs"));
  assert.ok(!/supabase/i.test(code) && !/new Date\(\s*\)|Date\.now\(/.test(code), "ni Supabase ni horloge");
  for (const f of ["cibleProchaineAction", "preparerEchange", "aVenirFiche", "historiqueFiche", "passeFiche", "estEchange"]) assert.equal(typeof V[f], "function", f);
  const col = sansCommentaires(lire("src/Invest/crm/FicheColonneActivite.jsx"));
  assert.ok(!/supabase|preparerGeste|preparerChampMission|pilotageDossier|etapeAAgir|vueJalons|derniersContacts/.test(col), "la colonne ne lit ni ne calcule rien elle-même");
  assert.match(col, /preparerEchange\(/); assert.match(col, /aVenirFiche\(/); assert.match(col, /passeFiche\(/);
  const tout = ["FicheColonneActivite.jsx", "FicheActivite.jsx", "ficheDossierEcriture.js", "FicheClientV2.jsx"].map((f) => sansCommentaires(lire(`src/Invest/crm/${f}`))).join("\n");
  assert.ok(!/\.delete\(/.test(tout), "aucune suppression");
});

test("2. saisie en une fois : note + prochaine action + date par le geste d'étape existant ; un refus n'écrit rien", () => {
  const p = V.preparerEchange({ client, auteur: "Conseiller fictif", type: "appel", contenu: "  Accord de principe fictif obtenu  ",
    prochaineAction: "Relancer la banque fictive B", echeance: "2026-12-20", ...mission }, AUJ);
  assert.deepEqual(p.erreurs, []);
  assert.deepEqual(p.note, { client_id: "c1", auteur: "Conseiller fictif", type: "appel", contenu: "Accord de principe fictif obtenu" });
  // Même patch que les deux gestes d'étape de l'onglet Dossier (preparerGeste), sur la même ligne (étape où agir).
  const g1 = preparerGeste(etapeFin, "prochaine_action", { prochaine_action: "Relancer la banque fictive B", prochaine_action_id: "" }, AUJ);
  const g2 = preparerGeste(etapeFin, "echeance", { echeance: "2026-12-20" }, AUJ);
  assert.deepEqual(p.etape, { table: "invest_dossier_etapes", id: etapeFin.id, patch: { ...g1.patch, ...g2.patch } });
  const info = V.informationsMission({ ...mission }, AUJ);
  const viaDossier = V.preparerChampMission({ dossier: dA, etapes, champ: info.champs.find((c) => c.cle === "prochaine_action"), saisie: "Relancer la banque fictive B" }, AUJ);
  assert.equal(viaDossier.id, p.etape.id, "même ligne que l'onglet Dossier");
  // Note seule, prochaine action seule.
  const seule = V.preparerEchange({ client, type: "relance", contenu: "Relance fictive", ...mission }, AUJ);
  assert.equal(seule.etape, null, "prochaine action vide : rien n'est effacé ni écrit sur l'étape");
  const pa = V.preparerEchange({ client, type: "appel", prochaineAction: "Appeler le notaire fictif", ...mission }, AUJ);
  assert.equal(pa.note, null); assert.equal(pa.etape.patch.prochaine_action, "Appeler le notaire fictif");
  // Refus : rien à écrire, type inconnu, mission close, sans mission, missions illisibles, date invalide.
  assert.ok(V.preparerEchange({ client, type: "appel", ...mission }, AUJ).erreurs.length);
  assert.ok(V.preparerEchange({ client, type: "inconnu", contenu: "x", ...mission }, AUJ).erreurs.length);
  const close = V.preparerEchange({ client, type: "appel", contenu: "x", prochaineAction: "y", dossier: dX, etapes, taches, utilisateurs }, AUJ);
  assert.equal(close.note, null, "un refus de la prochaine action n'écrit pas non plus la note"); assert.match(close.erreurs[0], /mission close/);
  assert.match(V.preparerEchange({ client, type: "appel", prochaineAction: "y", dossier: null, etapes }, AUJ).erreurs[0], /aucune mission en cours/);
  assert.match(V.preparerEchange({ client, type: "appel", prochaineAction: "y", ...mission, illisible: true }, AUJ).erreurs[0], /lecture impossible/);
  assert.ok(V.preparerEchange({ client, type: "appel", echeance: "20/12/2026", ...mission }, AUJ).erreurs.length, "date invalide refusée");
  const cible = V.cibleProchaineAction(mission, AUJ);
  assert.deepEqual([cible.possible, cible.etape.cle, cible.action, cible.echeance], [true, "financement", "Relancer la banque fictive", "2026-12-14"]);
  // Écritures : note par ecrireNote (seule écriture de note de la fiche), étape par enregistrerEtapeEchange.
  const act = lire("src/Invest/crm/FicheActivite.jsx");
  assert.equal((act.match(/from\("invest_notes"\)\.insert\(/g) || []).length, 1);
  assert.match(act, /export async function ecrireNote\(ligne\)/);
  const ecr = sansCommentaires(lire("src/Invest/crm/ficheDossierEcriture.js"));
  assert.match(ecr, /export async function enregistrerEtapeEchange\(etape\)[\s\S]*?from\(etape\.table\)\.update\(etape\.patch\)\.eq\("id", etape\.id\)/);
  const col = sansCommentaires(lire("src/Invest/crm/FicheColonneActivite.jsx"));
  const iP = col.indexOf("preparerEchange("), iN = col.indexOf("ecrireNote(p.note)"), iE = col.indexOf("enregistrerEtapeEchange(p.etape)");
  assert.ok(iP > 0 && iN > iP && iE > iN, "préparer (refus = rien écrit), puis note, puis étape");
  assert.match(col, /if \(p\.erreurs\.length\) \{ setErreur\(p\.erreurs\.join\(" "\)\); return; \}/);
});

test("3. une note interne n'est pas un échange", () => {
  assert.deepEqual(V.TYPES_SAISIE.filter((t) => t.echange).map((t) => t.cle), ["appel", "rendez-vous", "relance"]);
  assert.equal(V.TYPES_SAISIE.find((t) => t.cle === "commentaire").libelle, "Note interne");
  const avant = [note("n1", "appel", "2026-12-10T09:00:00Z", "Appel fictif")];
  const apresInterne = [...avant, note("n2", "commentaire", "2026-12-16T09:00:00Z", "Note interne fictive")];
  assert.equal(V.dernierEchange(apresInterne, "c1").date, "2026-12-10", "la note interne ne change pas le dernier échange");
  const apresRelance = [...apresInterne, note("n3", "relance", "2026-12-17T09:00:00Z", "Relance fictive")];
  assert.equal(V.dernierEchange(apresRelance, "c1").date, "2026-12-17");
  assert.equal(V.preparerEchange({ client, type: "commentaire", contenu: "x", ...mission }, AUJ).echange, false);
  assert.equal(V.preparerEchange({ client, type: "rendez-vous", contenu: "x", ...mission }, AUJ).echange, true);
  for (const t of V.TYPES_SAISIE) assert.equal(V.estEchange(t.cle), C.derniersContacts([{ client_id: "c1", type: t.cle, date: "2026-12-01" }]).has("c1"), `même règle que la Synthèse : ${t.cle}`);
});

test("4. À venir : actions de actionsAFaire + rendez-vous futurs ; lecture impossible ≠ vide", () => {
  const actions = actionsAFaire({ missions: [{ dossierId: "dA", reference: "REF-dA", prochaineAction: "Relancer la banque fictive", echeance: "2026-12-14", retardJours: 3, blocages: [] }],
    taches, dossiers, aujourdhui: AUJ });
  const notes = [note("r1", "rendez-vous", "2026-12-22T10:00:00Z", "Visite fictive"), note("r0", "rendez-vous", "2026-12-01T10:00:00Z", "Passé fictif"), note("c", "commentaire", "2026-12-30T10:00:00Z", "pas un rdv")];
  const a = V.aVenirFiche({ actions, notes }, AUJ);
  assert.deepEqual(a.actions, actions.tout, "les actions déjà calculées, sans recalcul ni tri nouveau");
  assert.deepEqual(a.rendezVous.map((r) => [r.id, r.date]), [["r1", "2026-12-22"]]);
  const ill = V.aVenirFiche({ actions, illisible: true, notes, notesIllisibles: true }, AUJ);
  assert.deepEqual([ill.etat, ill.rendezVousEtat, ill.total], ["illisible", "illisible", 0]);
  const col = lire("src/Invest/crm/FicheColonneActivite.jsx");
  assert.match(col, /avenir\.etat === "illisible" \? <Vide [^>]*titre="Actions indisponibles"/);
  assert.match(col, /Rendez-vous à venir : \{LECTURE_IMPOSSIBLE\}/);
  assert.match(col, /<LigneAction key=\{a\.id\} T=\{T\} a=\{a\} empile \{\.\.\.gestes\} \/>/, "gestes conservés : C'est fait, Reporter, Ouvrir, Demander…");
});

test("5. Passé (5 derniers) et Historique complet trié, avec les jalons atteints (vueJalons)", () => {
  const notes = [note("n1", "appel", "2026-12-10T09:00:00Z", "Appel fictif"), note("n2", "commentaire", "2026-12-16T09:00:00Z", "Note fictive")];
  const evenements = [
    { id: 1, ordre: 1, survenu_le: "2026-12-12T08:00:00Z", type: "etape_statut_change", resume: "Étape fictive démarrée", dossier_id: "dA" },
    { id: 2, ordre: 2, survenu_le: "2026-12-13T08:00:00Z", type: "etape_balle_change", resume: "technique", dossier_id: "dA" },
  ];
  const historique = C.historiqueClient({ notes, evenements, dossiers });
  const h = V.historiqueFiche({ historique, dossiers, phases });
  assert.equal(h.jalonsEtat, "ok");
  const quand = h.items.map((x) => String(x.quand || ""));
  assert.deepEqual(quand.filter(Boolean), [...quand.filter(Boolean)].sort().reverse(), "du plus récent au plus ancien");
  for (const x of historique) assert.ok(h.items.includes(x), "rien de l'historique existant n'est perdu");
  const lu = phases.parDossier.get("dA");
  const faits = vueJalons(lu.donnees, lu.lignes).phases.flatMap((p) => p.jalons).filter((j) => j.etat === "fait");
  const jalons = h.items.filter((x) => x.typeEvenement === "jalon_atteint" && x.mission === "REF-dA");
  assert.equal(jalons.length, faits.length, "un élément par jalon atteint");
  assert.ok(jalons.some((j) => /Compromis signé atteint/.test(j.texte) && j.quand === "2026-11-28"), "date du jalon = date de vueJalons");
  const p = V.passeFiche(h.items);
  assert.ok(p.items.length <= V.PASSE_NOMBRE && p.items.length === Math.min(V.PASSE_NOMBRE, p.total));
  assert.deepEqual(p.items, filtrerActivite(h.items, { filtre: "tout", technique: false }).slice(0, 5));
  assert.ok(!p.items.some((x) => x.typeEvenement === "etape_balle_change"), "événements techniques hors Passé");
  assert.equal(V.historiqueFiche({ historique, dossiers, phases: { erreurs: ["jalons cochés : refus"], parDossier: new Map() } }).jalonsEtat, "illisible");
  assert.equal(V.historiqueFiche({ historique, dossiers, phases: null }).jalonsEtat, "chargement");
  const hf = lire("src/Invest/crm/FicheActivite.jsx");
  assert.match(hf, /historique\.jalonsEtat === "illisible" && <Discret [^>]*>Jalons des missions : \{LECTURE_IMPOSSIBLE\}/);
  assert.match(hf, /notesIllisibles && <Discret [^>]*>Notes du client : \{LECTURE_IMPOSSIBLE\}/);
});

test("6. l'ancien onglet « Activité » est absorbé sans perte", () => {
  assert.ok(!C.ONGLETS_CLIENT.some((o) => o.cle === "activite"), "plus d'onglet Activité en bas");
  assert.deepEqual([C.cibleOnglet("activite"), C.cibleOnglet("historique")].map((c) => [c.onglet, c.colonne]), [["dossier", "historique"], ["dossier", "historique"]]);
  assert.equal(C.cibleOnglet("missions").colonne ?? null, null);
  const hf = lire("src/Invest/crm/FicheActivite.jsx");
  assert.match(hf, /FILTRES_ACTIVITE\.map/); assert.match(hf, /filtrerActivite\(historique\.items, \{ filtre, technique: journal \}\)/);
  assert.match(hf, /Afficher plus/); assert.match(hf, /Journal système affiché/);
  assert.deepEqual(FILTRES_ACTIVITE.map((f) => f.cle), ["tout", "notes", "appels", "emails", "rdv", "missions"]);
  const col = lire("src/Invest/crm/FicheColonneActivite.jsx");
  assert.match(col, /ONGLETS_COLONNE = Object\.freeze\(\[\{ cle: "activite", libelle: "Activité" \}, \{ cle: "historique", libelle: "Historique" \}\]\)/);
  assert.match(col, /<HistoriqueFiche T=\{T\} historique=\{historique\}/);
  assert.match(col, /typeInitial=\{typeNote\}/, "« Noter l'échange » (téléphone) garde son type présélectionné");
  const fc = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  assert.match(fc, /\{ cle: "journal", libelle: "Journal système", onClick: \(\) => \{ setJournal\(true\); allerA\("historique"\); \} \}/);
  assert.match(fc, /\{ cle: "note", libelle: "＋ Note", onClick: \(\) => \{ setColonne\("activite"\); setSignalNote\(\(n\) => n \+ 1\); \} \}/);
  assert.ok(!/<FicheActivite |onglet === "activite"/.test(fc), "plus d'ancien onglet monté");
  assert.match(fc, /<aside className="fiche-colonne" aria-label="Activité et historique">/);
});

test("7. après l'enregistrement la fiche est relue (en-tête : dernier échange, prochaine action)", () => {
  const fc = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  assert.match(fc, /<FicheColonneActivite [^>]*onAjoute=\{rafraichir\}/);
  assert.match(fc, /mission=\{\{ dossier: choixFiche\?\.enCours \? dossierFiche : null, etapes: donnees\.etapes, taches: donnees\.taches, utilisateurs: donnees\.utilisateurs, illisible \}\}/,
    "la prochaine action est écrite sur la mission montrée dans l'en-tête");
  assert.match(fc, /historiqueFiche\(\{ historique: vue\.historique, dossiers: donnees\.dossiers, phases: phasesFiche \}\)/);
  assert.match(fc, /const echange = dernierEchange\(/, "l'en-tête relit le dernier échange après rechargement");
  const col = sansCommentaires(lire("src/Invest/crm/FicheColonneActivite.jsx"));
  assert.ok((col.match(/onAjoute\(\);/g) || []).length >= 2, "relu après succès et après un enregistrement partiel");
});

test("8. journal des mises à jour, une étape d'un lot rapides-*", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Noter un échange");
  assert.ok(i > 0 && i < j.indexOf("onglet « Dossier »"), "entrée en tête, avant celle de la tâche 3");
  const wf = lire(".github/workflows/verifications.yml");
  const lignes = wf.split("\n");
  const k = lignes.findIndex((l) => l.includes("node scripts/verif-fiche-client-activite.mjs"));
  assert.ok(k > 0, "étape branchée");
  assert.match(lignes.slice(Math.max(0, k - 3), k).join("\n"), /if: \$\{\{ !cancelled\(\) \}\}/);
  const lot = lignes.slice(0, k).reverse().find((l) => /^  [a-z0-9-]+:\s*$/.test(l));
  assert.match(lot, /^  rapides-/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec.`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
