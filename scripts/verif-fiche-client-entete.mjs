#!/usr/bin/env node
// Projet fiche-client-salesforce, tâche 2 : en-tête chiffré + chemin des 4 phases + bouton du jalon en cours, branchés
// dans la fiche client (FicheClientV2 → FicheEntete), à la place de l'ancien bandeau.
//
//   node scripts/verif-fiche-client-entete.mjs
//
// Sans base (Node pur), exemple issu des tests, données fictives :
//   1. mêmes chiffres que la frise : le chemin de la fiche (dossierDeLaFiche → ligneDuDossier → enTeteFiche /
//      cheminFiche, phases lues pour la seule mission montrée) donne la même carte, la même phase, la même jauge et le
//      même jalon en cours que la frise calculée sur TOUS les dossiers comme dans le CRM ;
//   2. « non renseigné » jamais 0 € ; l'apport est celui de la fiche client, même si le questionnaire de la mission
//      en dit un autre (décision du 18/12/2026) ;
//   3. bouton « Cocher « jalon » » branché sur le geste existant : cheminFiche.cochage est l'argument que le bloc
//      « Jalons » passe à preparerJalon ; FicheEntete et JalonsDossier appellent tous deux enregistrerJalon
//      (jalonsEcriture.js), seul endroit qui écrit invest_dossier_jalons ; bouton absent → infobulle (boutonAbsent) ;
//   4. mission montrée : mise en avant si en cours, sinon la plus récente en cours, sinon la dernière archivée ;
//   5. écran : tout vient de ficheClientVue (aucun recalcul dans l'en-tête) ; Décaler / Clôturer = composants existants ;
//      rien de l'ancien bandeau n'est perdu (coordonnées, statut, gestes du menu) ;
//   6. journal des mises à jour ; une étape dans un lot « rapides-* ».
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as V from "../src/Invest/crm/ficheClientVue.mjs";
import * as F from "../src/Invest/crm/friseCartes.mjs";
import * as S from "../src/Invest/crm/sourcesPhases.mjs";
import { preparerJalon } from "../src/Invest/crm/jalonsCoches.mjs";
import { lignesAvancement } from "../src/Invest/crm/avancementVue.mjs";
import { champsOffre2 } from "../src/Invest/crm/ficheOffres.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.stack || e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-17";
const moins = (n) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const clients = [
  { id: "c1", nom: "Fictif-a", prenom: "Alice", budget: 210000, strategie_data: { apport: "25000" } },
  { id: "c2", nom: "Fictif-b", prenom: "Bruno", budget: 0, strategie_data: { budget_max: "", apport: "" } },
  { id: "c3", nom: "Fictif-c", prenom: "Chloé", budget: 300000 },
];
const dossier = (id, client_id, statut = "actif", extra = {}) => ({ id, client_id, reference: `REF-${id}`, statut, type_mission: "accompagnement_acquisition", conseiller_id: "u1", ...extra });
const dossiers = [
  // c1 : deux missions en cours (d1 plus ancienne, en Achat ; d1b plus récente) + une close. Le questionnaire de d1 dit un autre apport.
  dossier("d1", "c1", "actif", { date_ouverture: "2026-06-02", questionnaire_data: { apport: "40000" } }),
  dossier("d1b", "c1", "ouvert", { date_ouverture: "2026-11-01" }),
  dossier("d0", "c1", "clos", { date_ouverture: "2025-01-10", date_cloture: "2026-01-15", motif_cloture: "Projet terminé (bien loué / revendu)" }),
  dossier("d2", "c2", "actif"),
  // c3 : une seule mission, close.
  dossier("d3", "c3", "abandonne", { date_ouverture: "2025-05-01", date_cloture: "2026-03-01", motif_cloture: "Client renonce" }),
];
let n = 0;
const ORDRE = ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites", "financement", "structuration", "acquisition", "suivi"];
const e = (dossier_id, etape, statut, extra = {}) => ({ id: `e${++n}`, dossier_id, operation_id: null, etape, statut, date_fin: statut === "terminee" ? "2026-06-01" : null, balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "profero" : null, ...extra });
const finies = (d, jusqua) => ORDRE.slice(0, jusqua).map((k) => e(d, k, "terminee"));
const etapes = [
  ...finies("d1", 7), e("d1", "financement", "en_cours", { prochaine_action: "Relancer la banque fictive", echeance: moins(3), balle: "banque" }), e("d1", "acquisition", "a_venir"),
  ...finies("d1b", 1), e("d1b", "collecte", "en_cours", { prochaine_action: "Envoyer le questionnaire", echeance: moins(-5), balle: "client" }),
  ...finies("d2", 5), e("d2", "recherche", "en_cours"),
  ...finies("d0", 11),
];
const complements = dossiers.map((d) => ({ id: d.id, lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10", reprise: null, suivi_offre2: null }));
const sources = {
  dossiers: complements, taches: [], pieces: [], propositions: [], financements: [], banques: [], jalons: [],
  acquisitions: [{ dossier_id: "d1", offre_acceptee_le: "2026-10-20", compromis_signe_le: "2026-11-28", abandon_le: null }],
};
const utilisateurs = [{ id: "u1", nom: "Conseiller fictif" }];

// Côté CRM (frise) : tous les dossiers, toutes les lignes, phases de tous les dossiers en cours.
const lignesCrm = lignesAvancement({ dossiers, clients, etapes, taches: [], utilisateurs, aujourdhui: AUJ });
const ouverts = dossiers.filter((d) => ["ouvert", "actif", "suspendu"].includes(d.statut));
const phasesCrm = { erreurs: [], parDossier: S.donneesPhasesParDossier({ dossiers: ouverts, etapes, sources }) };
const frise = F.friseCartes({ lignes: lignesCrm, clients, aujourdhui: AUJ, phases: phasesCrm });
const carteFrise = (id) => frise.cartes.find((c) => c.dossierId === id);

// Côté fiche (FicheClientV2) : les dossiers DU client, la mission montrée, ses seules phases.
const sourcesDe = (ids) => Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, v.filter((l) => (l.dossier_id ? ids.includes(l.dossier_id) : l.id ? ids.includes(l.id) : true))]));
function fiche(clientId, enAvant = null) {
  const client = clients.find((c) => c.id === clientId);
  const siens = dossiers.filter((d) => d.client_id === clientId);
  const choix = V.dossierDeLaFiche({ dossiers: siens, enAvant }, AUJ);
  const phases = choix.dossier ? { erreurs: [], parDossier: S.donneesPhasesParDossier({ dossiers: [choix.dossier], etapes, sources: sourcesDe([choix.dossier.id]) }) } : null;
  const ligne = choix.enCours ? V.ligneDuDossier({ dossier: choix.dossier, client, etapes, taches: [], utilisateurs }, AUJ) : null;
  return {
    choix,
    tete: V.enTeteFiche({ client, ligne, structuration: null, phases }, AUJ),
    chemin: V.cheminFiche({ dossier: choix.dossier, phases, aujourdhui: AUJ }),
  };
}
const chiffre = (t, cle) => t.chiffres.find((c) => c.cle === cle);

test("1. mêmes chiffres que la frise : carte, prochaine action, retard, qui agit, conseiller, phase, jauge, jalon en cours", () => {
  for (const [cid, enAvant, id] of [["c1", "d1", "d1"], ["c1", null, "d1b"], ["c2", null, "d2"]]) {
    const f = fiche(cid, enAvant);
    assert.equal(f.choix.dossier.id, id, `${cid} : mission montrée`);
    const c = carteFrise(id);
    assert.ok(c, `carte de la frise pour ${id}`);
    assert.deepEqual(f.tete.carte, c, `${id} : carte identique à la frise`);
    assert.equal(chiffre(f.tete, "conseiller").valeur, c.conseiller);
    if (chiffre(f.tete, "qui_agit").renseigne) assert.equal(chiffre(f.tete, "qui_agit").valeur, c.quiDoitAgir);
    assert.equal(f.tete.prochaineAction.action, c.action);
    assert.equal(f.tete.prochaineAction.retardJours, F.joursDeRetard(lignesCrm.find((l) => l.dossierId === id), AUJ));
    assert.equal(f.chemin.phase?.cle ?? null, c.phase?.cle ?? null, `${id} : phase`);
    assert.equal(f.chemin.phase ? `${f.chemin.phase.atteints}/${f.chemin.phase.total}` : null, c.jauge ? `${c.jauge.atteints}/${c.jauge.total}` : null, `${id} : jauge`);
    assert.equal(f.chemin.enCours?.cle ?? null, c.jalonEnCours?.cle ?? null, `${id} : jalon en cours`);
    assert.equal(f.tete.reference, `REF-${id}`);
  }
  const d1 = fiche("c1", "d1");
  assert.equal(d1.tete.prochaineAction.enRetard, true);
  assert.equal(d1.tete.prochaineAction.retardJours, 3);
  assert.equal(chiffre(d1.tete, "prochaine_action").enRetard, true, "prochaine action en rouge (retard)");
  assert.deepEqual(d1.chemin.phases.map((p) => p.etat), ["fait", "fait", "en_cours", "a_venir"]);
  // ligneDuDossier = la ligne de lignesAvancement du CRM pour ce dossier (même fonction, mêmes valeurs affichées).
  const l = V.ligneDuDossier({ dossier: dossiers[0], client: clients[0], etapes, taches: [], utilisateurs }, AUJ);
  const lc = lignesCrm.find((x) => x.dossierId === "d1");
  for (const k of ["action", "echeance", "retardJours", "conseiller", "reference"]) assert.deepEqual(l[k], lc[k], `ligne : ${k}`);
});

test("2. « non renseigné » jamais 0 € ; apport = fiche client même si le questionnaire de la mission diffère", () => {
  const b = fiche("c2");
  for (const cle of ["budget", "apport", "capacite"]) {
    assert.equal(chiffre(b.tete, cle).valeur, null, cle);
    assert.equal(chiffre(b.tete, cle).texte, "non renseigné", cle);
  }
  for (const f of [b, fiche("c1", "d1"), fiche("c3")]) for (const c of f.tete.chiffres) assert.ok(!/^0\s*€$|^0$/.test(String(c.texte)), `jamais 0 (${c.cle})`);
  const a = fiche("c1", "d1");
  const questionnaire = champsOffre2({ dossier: dossiers[0], acquisitions: [], client: clients[0], structuration: null }).find((x) => x.cle === "apport");
  assert.ok(questionnaire, "le questionnaire de la mission a bien un apport (40 000 €) dans cet exemple");
  assert.equal(chiffre(a.tete, "apport").texte, "25 000 €", "l'en-tête garde l'apport de la fiche client");
  assert.equal(chiffre(a.tete, "apport").source, V.SOURCE_APPORT);
  assert.equal(V.SOURCE_APPORT, "fiche client");
  // Client sans mission en cours (seulement une mission close) : pas d'action inventée, chemin en lecture seule.
  const c3 = fiche("c3");
  assert.equal(c3.choix.dossier.id, "d3");
  assert.equal(c3.choix.enCours, false);
  assert.equal(chiffre(c3.tete, "prochaine_action").texte, "aucune mission en cours");
  assert.equal(c3.chemin.etat, "archive");
  assert.equal(c3.chemin.bouton, null);
  assert.match(c3.chemin.boutonAbsent, /consultation seule/);
});

test("3. bouton « Cocher » branché sur le geste existant (preparerJalon via enregistrerJalon), absent → infobulle", () => {
  const f = fiche("c1", "d1");
  assert.equal(f.chemin.bouton.libelle, "Cocher « Dossier bancaire »");
  assert.equal(f.chemin.cochage.id, "d1");
  // L'argument de preparerJalon est celui du bloc « Jalons » : tous les jalons lus (par clé) + lignes cochées.
  assert.equal(Object.keys(f.chemin.cochage.jalons).length, 15, "les 15 jalons, comme vue.phases.flatMap du bloc Jalons");
  const prep = preparerJalon(f.chemin.cochage, f.chemin.bouton.jalon, "fait", AUJ, AUJ, { parId: "u1", maintenant: `${AUJ}T10:00:00Z` });
  assert.deepEqual(prep.erreurs, []);
  assert.equal(prep.operation, "insert");
  assert.equal(prep.ligne.jalon, "dossier_bancaire");
  assert.equal(prep.ligne.dossier_id, "d1");
  // Jalon déjà prouvé par les données : refusé par le même module (le bouton n'est d'ailleurs pas proposé).
  assert.ok(preparerJalon(f.chemin.cochage, "compromis", "fait", AUJ, AUJ).erreurs.length > 0, "compromis prouvé : pas de cochage");
  // Écrans : un seul geste d'écriture.
  const geste = sansCommentaires(lire("src/Invest/crm/jalonsEcriture.js"));
  assert.match(geste, /const prep = preparerJalon\(cochage, cle, etat, date, aujourdhui,/);
  assert.match(geste, /supabase\.from\("invest_dossier_jalons"\)\.insert\(prep\.ligne\)/);
  assert.match(geste, /supabase\.from\("invest_dossier_jalons"\)\.update\(prep\.ligne\)/);
  const ent = sansCommentaires(lire("src/Invest/crm/FicheEntete.jsx"));
  assert.match(ent, /import \{ enregistrerJalon \} from "\.\/jalonsEcriture";/);
  assert.match(ent, /await enregistrerJalon\(\{ cochage: chemin\.cochage, cle: chemin\.bouton\.jalon, etat: "fait"/);
  assert.match(sansCommentaires(lire("src/Invest/dossiers/JalonsDossier.jsx")), /await enregistrerJalon\(\{ cochage: \{ id: dossier\.id, statut: dossier\.statut, jalons: lus, lignes: etat\.lignes \}/);
  // Bouton absent : bouton grisé, raison en infobulle (boutonAbsent).
  assert.match(ent, /<span title=\{c\.boutonAbsent \|\| undefined\}[^>]*>\s*<button [^>]*disabled data-cocher-absent="oui"/);
  assert.match(ent, /✓ \{c\.bouton\.libelle\}/);
});

test("4. mission montrée : mise en avant si en cours, sinon la plus récente en cours, sinon la dernière archivée", () => {
  const siens = dossiers.filter((d) => d.client_id === "c1");
  assert.equal(V.dossierDeLaFiche({ dossiers: siens }, AUJ).dossier.id, "d1b", "la plus récente en cours");
  assert.equal(V.dossierDeLaFiche({ dossiers: siens, enAvant: "d1" }, AUJ).dossier.id, "d1", "mise en avant");
  assert.equal(V.dossierDeLaFiche({ dossiers: siens, enAvant: "d0" }, AUJ).dossier.id, "d1b", "une mission close mise en avant ne remplace pas une mission en cours");
  assert.equal(V.dossierDeLaFiche({ dossiers: siens }, AUJ).autresEnCours, 1);
  assert.equal(V.autresMissionsTexte(1), "+ 1 autre mission en cours");
  assert.equal(V.autresMissionsTexte(2), "+ 2 autres missions en cours");
  assert.equal(V.autresMissionsTexte(0), null);
  assert.deepEqual(V.dossierDeLaFiche({ dossiers: [] }, AUJ), { dossier: null, enCours: false, enCoursIds: [], autresEnCours: 0 });
});

test("5. écran : tout vient de ficheClientVue, gestes existants, rien de l'ancien bandeau n'est perdu", () => {
  const fc = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  const ent = sansCommentaires(lire("src/Invest/crm/FicheEntete.jsx"));
  assert.match(fc, /import \{ enTeteFiche, cheminFiche, dernierEchange, dossierDeLaFiche, ligneDuDossier, autresMissionsTexte(?:, historiqueFiche)? \} from "\.\/ficheClientVue";/);
  assert.match(fc, /const tete = enTeteFiche\(\{ client: donnees\.client, ligne, structuration: donnees\.structuration, phases: phasesFiche, illisible: donnees\.dossiersIllisibles \}, aujourdhui\);/);
  assert.match(fc, /cheminFiche\(\{ dossier: choixFiche\.dossier, phases: phasesFiche, aujourdhui \}\)/);
  assert.match(fc, /const echange = dernierEchange\(donnees\.notesIllisibles \? null : donnees\.notes, /, "notes illisibles : « lecture impossible »");
  // Tâche 3 : la lecture couvre toutes les missions du client (onglet Dossier), la mission montrée comprise.
  assert.match(fc, /chargerSourcesPhases\(donnees\.dossiers\)/, "même lecture groupée que la frise, pour les missions du client");
  assert.match(fc, /donneesPhasesParDossier\(\{ dossiers: donnees\.dossiers, etapes: donnees\.etapes, sources \}\)/);
  // Aucun recalcul dans l'en-tête : ni montant, ni retard, ni phase.
  assert.ok(!/besoinClient|capaciteBancaire|joursDeRetard|vueJalons|jaugePhase|friseCartes|derniersContacts|pilotageDossier|missionPilotee|supabase/.test(ent), "l'en-tête ne calcule ni ne lit rien");
  assert.match(ent, /tete\.chiffres\.map\(\(c\) => <Chiffre /);
  assert.match(ent, /c\.phases\.map\(\(p\) => \(/);
  assert.match(ent, /c\.jalons\.map\(\(j\) => <Jalon /);
  assert.match(ent, /data-dernier-echange=\{echange\.etat\}/);
  // Gestes existants seulement.
  assert.match(ent, /<DecalageDossier T=\{T\} dossier=\{dossier\} monId=\{monId\}/);
  assert.match(ent, /<ClotureDossier T=\{T\} dossier=\{dossier\} profil=\{profil\}/);
  assert.match(sansCommentaires(lire("src/Invest/crm/DecalageDossier.jsx")), /const \[mode, setMode\] = useState\(modeInitial\);/);
  assert.match(sansCommentaires(lire("src/Invest/crm/ClotureDossier.jsx")), /const \[mode, setMode\] = useState\(modeInitial\);/);
  // Rien de l'ancien bandeau n'est perdu.
  for (const l of ['libelle="Appeler"', 'libelle="E-mail"', "b.telephone.lien", "b.email.lien", "{b.statut}", "data-autres-missions"]) assert.ok(ent.includes(l), l);
  for (const l of ["＋ Nouvelle mission", "＋ Note", "Clôturer le dossier", "Modifier le client", "Gérer l'accès au portail", "Voir comme le client", "Journal système", "Archiver le client"]) assert.ok(fc.includes(l), l);
  assert.deepEqual(V.CHIFFRES_EN_TETE.map((c) => c.libelle), ["Budget", "Apport", "Capacité d'emprunt", "Conseiller", "Qui agit", "Prochaine action"]);
});

test("6. journal des mises à jour ; une étape dans un lot « rapides-* »", () => {
  const j = lire("src/Renovation/journalMaj.js");
  // Tâche 3 : l'entrée de l'onglet Dossier passe en tête ; celle de l'en-tête reste dans le journal, juste après.
  const debut = j.indexOf("titre: \"Fiche client Invest : nouvel en-tête chiffré et chemin des 4 phases");
  assert.ok(debut > 0, "entrée présente dans le journal");
  const premier = j.slice(debut, j.indexOf("\n  },", debut));
  assert.match(premier, /pages: \[\{ id: "crm", label: "CRM Clients" \}\]/);
  const wf = lire(".github/workflows/verifications.yml");
  const i = wf.indexOf("run: node scripts/verif-fiche-client-entete.mjs");
  assert.ok(i > 0, "étape présente");
  assert.equal((wf.match(/run: node scripts\/verif-fiche-client-entete\.mjs/g) || []).length, 1, "une seule étape");
  const avant = wf.slice(0, i);
  const lot = [...avant.matchAll(/^  ([a-z0-9-]+):\s*$/gm)].at(-1)?.[1];
  assert.match(lot ?? "", /^rapides-/, `lot rapides-* (trouvé : ${lot})`);
  assert.match(avant.slice(avant.lastIndexOf("- name:")), /if: \$\{\{ !cancelled\(\) \}\}/);
});

if (echecs) { console.error(`\n${echecs} contrôle(s) en échec`); process.exit(1); }
console.log("\nfiche client (en-tête) : tous les contrôles passent");
