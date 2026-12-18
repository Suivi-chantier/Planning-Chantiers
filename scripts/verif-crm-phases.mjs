#!/usr/bin/env node
// Projet « CRM Clients — frise en 4 phases », tâche 1 : module pur des phases et jalons.
//
//   node scripts/verif-crm-phases.mjs
//
// Vérifie, sans base (Node pur), sur des données fictives (exemple issu des tests, données fictives) :
//   1. 4 phases, 15 jalons, libellés exacts du fichier projet docs/projets/crm-frise-4-phases.md ;
//      critère de sortie = dernier jalon (Suivi : clôture manuelle) ;
//   2. chaque étape du parcours (ETAPES_PARCOURS) tombe dans exactement une phase ;
//   3. le compromis signé est rangé en phase Recherche, même porté par l'étape Acquisition (après Financement) ;
//   4. un jalon sans source = « non renseigné », jamais « fait » ; une tâche cochée sans date ne prouve rien ;
//   5. dossier clos / abandonné hors frise ; mission non signée hors frise ; données contradictoires = phase indéterminée ;
//   6. jalon coché à la main = fait ; mini-jauge : jalon en cours nommé ;
//   7. retour à la recherche : les preuves de l'ancien projet ne comptent plus ;
//   8. décisions de Matthieu du 17/12/2026 : l'ancienne étape client ne prouve pas le compromis ; Travaux, Mise en
//      location et Bien loué jamais déduits de l'acte ; Visites datées de la première visite ;
//   9. module pur (ni Supabase, ni horloge), façade .js, branché sur le bloc Jalons de la fiche et sur la frise (tâche 3), workflow.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../src/Invest/crm/phasesCrm.mjs";
import { ETAPES_PARCOURS, CLES_ETAPES } from "../src/Invest/dossiers/parcours.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ── Dossier fictif ──────────────────────────────────────────────────────────
const D = "dossier-fictif";
const etapes = (statuts) => CLES_ETAPES.map((cle) => ({ dossier_id: D, operation_id: null, etape: cle, statut: statuts[cle] ?? "a_venir", date_fin: statuts[cle] === "terminee" ? "2026-06-01" : null }));
const T = "terminee";
const dossier = (extra = {}) => ({ id: D, statut: "actif", lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10", reprise: null, suivi_offre2: null, ...extra });
const donnees = (statuts, extra = {}) => ({ dossier: dossier(extra.dossier), etapes: etapes(statuts), taches: [], pieces: [], propositions: [], acquisitions: [], financement: null, banques: [], ...extra, ...(extra.dossier ? { dossier: dossier(extra.dossier) } : {}) });
const PHASE1 = { signature: T, collecte: T, documents: T, analyse: T, strategie: T };

test("4 phases, 15 jalons, libellés exacts du fichier projet, sortie = dernier jalon", () => {
  assert.deepEqual(P.PHASES_CRM.map((p) => p.libelle), ["Mission & stratégie", "Recherche", "Achat", "Suivi"]);
  assert.equal(P.JALONS_CRM.length, 15);
  const projet = lire("docs/projets/crm-frise-4-phases.md");
  for (const p of P.PHASES_CRM) {
    const ligne = projet.split("\n").find((l) => l.startsWith(`| ${p.numero} ${p.libelle} |`));
    assert.ok(ligne, `ligne du tableau du fichier projet pour ${p.libelle}`);
    const [, , jalons, sortie] = ligne.split("|").map((s) => s.trim());
    assert.deepEqual(p.jalons.map((j) => j.libelle), jalons.split(" · "), `jalons de ${p.libelle}`);
    if (p.sortie.type === "jalon") {
      assert.equal(p.sortie.jalon, p.jalons.at(-1).cle, `sortie de ${p.libelle} = dernier jalon`);
      assert.equal(sortie, p.jalons.at(-1).libelle);
    } else {
      assert.equal(p.sortie.type, "cloture_manuelle"); assert.equal(sortie, "Clôture manuelle avec motif");
    }
    for (const j of p.jalons) assert.ok(j.sources.length > 0, `source décrite pour ${j.libelle}`);
  }
});

test("chaque étape du parcours tombe dans exactement une phase", () => {
  for (const e of ETAPES_PARCOURS) {
    assert.equal(P.PHASES_CRM.filter((p) => p.etapes.includes(e.cle)).length, 1, e.cle);
    assert.ok(P.phaseDeLEtape(e.cle));
  }
  assert.equal(P.PHASES_CRM.flatMap((p) => p.etapes).length, CLES_ETAPES.length);
  assert.equal(P.phaseDeLEtape("inconnue"), null);
});

test("compromis signé rangé en Recherche, même porté par l'étape Acquisition (après Financement)", () => {
  assert.equal(P.JALONS_CRM.find((j) => j.cle === "compromis_signe").phase, "recherche");
  // Compromis daté dans l'onglet Acquisition, étape Acquisition encore en cours : la phase devient Achat.
  const d = donnees({ ...PHASE1, recherche: T, opportunites: T, acquisition: "en_cours" },
    { acquisitions: [{ compromis_signe_le: "2026-07-01" }] });
  const r = P.jaugePhase(d);
  assert.equal(r.jalons.compromis_signe.etat, "fait");
  assert.equal(r.phase.cle, "achat");
  // Sans preuve, étape Acquisition en cours : non renseigné, le dossier reste en Recherche.
  const sans = P.jaugePhase(donnees({ ...PHASE1, recherche: T, opportunites: T, acquisition: "en_cours", financement: "en_cours" }));
  assert.equal(sans.jalons.compromis_signe.etat, "non_renseigne");
  assert.equal(sans.phase.cle, "recherche");
  assert.equal(sans.jauge.jalonEnCours.libelle, "Offre acceptée");
});

test("un jalon sans source = « non renseigné », jamais « fait » ; tâche cochée sans date ignorée", () => {
  const d = donnees({ ...PHASE1, recherche: "en_cours" }, {
    taches: [{ action_title: "Archiver le compromis dans le Drive", status: "fait", completed_at: null }],
  });
  const j = P.jalonsDuDossier(d);
  assert.equal(j.visites.etat, "non_renseigne");
  assert.equal(j.compromis_signe.etat, "a_faire", "Acquisition à venir : à faire, la tâche sans date ne compte pas");
  // Suivi : étape terminée sans donnée saisie ≠ bien loué.
  const s = P.jalonsDuDossier(donnees({ ...PHASE1, recherche: T, opportunites: T, financement: T, acquisition: T, suivi: T }));
  assert.equal(s.bien_loue.etat, "non_renseigne");
  assert.equal(s.mise_en_location.etat, "non_renseigne");
  for (const x of Object.values(s)) assert.ok(Object.keys(P.ETATS_JALON).includes(x.etat));
  // Tâche datée : compte.
  const t = P.jalonsDuDossier(donnees({ ...PHASE1, recherche: T, opportunites: T, acquisition: "en_cours" }, {
    taches: [{ action_title: "Archiver le compromis dans le Drive", status: "fait", completed_at: "2026-07-02T10:00:00Z" }],
  }));
  assert.equal(t.compromis_signe.etat, "fait"); assert.equal(t.compromis_signe.date, "2026-07-02");
  // Étape absente : non renseigné.
  const a = P.jalonsDuDossier({ dossier: dossier(), etapes: [] });
  assert.equal(a.documents_recus.etat, "non_renseigne");
});

test("dossier clos ou abandonné hors frise ; mission non signée hors frise", () => {
  for (const statut of ["clos", "abandonne"]) {
    const r = P.phaseDuDossier(donnees({ ...PHASE1 }, { dossier: { statut, motif_cloture: "Acte signé, suivi fini" } }));
    assert.equal(r.phase, null); assert.equal(r.horsFrise.cle, "archive");
  }
  const ns = P.phaseDuDossier(donnees({}, { dossier: { lettre_mission_statut: "a_emettre" } }));
  assert.equal(ns.phase, null); assert.equal(ns.horsFrise.cle, "mission_non_signee");
  const inc = P.phaseDuDossier(donnees({ signature: "en_cours" }, { dossier: { lettre_mission_statut: "inconnu" } }));
  assert.equal(inc.horsFrise.cle, "mission_non_renseignee");
});

test("données contradictoires = phase indéterminée ; sortie non renseignée dépassée = franchie avec remarque", () => {
  // Acte authentique déposé alors que l'Acquisition est « à venir » (compromis à faire) : contradiction visible.
  const c = P.jaugePhase(donnees({ ...PHASE1, recherche: T, opportunites: T }, { pieces: [{ categorie: "acte_authentique", statut: "recue", recu_le: "2026-11-01" }] }));
  assert.equal(c.indeterminee, true); assert.equal(c.phase, null); assert.equal(c.jauge, null);
  assert.match(c.raison, /Phase indéterminée/);
  // Acte déposé, Acquisition en cours sans preuve du compromis : Suivi, compromis reste « non renseigné ».
  const f = P.jaugePhase(donnees({ ...PHASE1, recherche: T, opportunites: T, acquisition: "en_cours" }, { pieces: [{ categorie: "acte_authentique", statut: "recue", recu_le: "2026-11-01" }] }));
  assert.equal(f.phase.cle, "suivi"); assert.equal(f.jalons.compromis_signe.etat, "non_renseigne");
  assert.ok(f.remarques.some((r) => /Compromis signé/.test(r)));
});

test("étape non applicable = sans objet (ne bloque pas) ; coché à la main = fait ; jauge nomme le jalon en cours", () => {
  const na = P.jaugePhase(donnees({ signature: T, collecte: T, documents: "non_applicable", analyse: "non_applicable", strategie: "non_applicable", recherche: "en_cours" }));
  assert.equal(na.phase.cle, "recherche");
  assert.equal(na.jalons.strategie_validee.etat, "sans_objet");
  const coche = P.jaugePhase(donnees({ ...PHASE1, recherche: "en_cours" }), [{ jalon: "visites", coche_le: "2026-12-01" }]);
  assert.equal(coche.jalons.visites.etat, "fait"); assert.equal(coche.jalons.visites.source, "coché à la main");
  assert.equal(coche.jauge.jalonEnCours.libelle, "Projet présenté");
  assert.equal(coche.jauge.atteints, 1); assert.equal(coche.jauge.total, 4);
  // Coche inconnue ignorée ; liste vide = aucun effet.
  assert.deepEqual(P.jalonsDuDossier(donnees(PHASE1), [{ jalon: "inconnu" }]), P.jalonsDuDossier(donnees(PHASE1), []));
  const p1 = P.jaugePhase(donnees({ signature: T, collecte: T, documents: "en_cours" }));
  assert.equal(p1.phase.cle, "mission_strategie"); assert.equal(p1.jauge.jalonEnCours.libelle, "Documents reçus");
});

test("retour à la recherche : les preuves de l'ancien projet ne comptent plus ; acquisition abandonnée ignorée", () => {
  const ancien = {
    taches: [{ action_title: "Archiver le compromis dans le Drive", status: "fait", completed_at: "2026-06-15T09:00:00Z" },
      { action_title: "Constituer le dossier bancaire", status: "fait", completed_at: "2026-06-15T09:00:00Z" }],
    dossier: { reprise: { client_etape: "10 Obtention du financement" } },
    acquisitions: [{ compromis_signe_le: "2026-06-01", abandon_le: "2026-12-01" }],
  };
  const avant = P.phaseDuDossier(donnees({ ...PHASE1, recherche: T, opportunites: T, financement: "bloquee", acquisition: "en_cours" }, ancien));
  assert.equal(avant.phase.cle, "achat");
  const apres = P.phaseDuDossier(donnees({ ...PHASE1, recherche: "en_cours" }, ancien));
  assert.equal(apres.phase.cle, "recherche");
  assert.equal(apres.jalons.compromis_signe.etat, "a_faire");
  assert.equal(apres.jalons.dossier_bancaire.etat, "a_faire");
  // Ancienne étape client 8 (« Signature du compromis », en cours) ne prouve pas le compromis.
  const p8 = P.jalonsDuDossier(donnees({ ...PHASE1, recherche: T, opportunites: T, acquisition: "en_cours" }, { dossier: { reprise: { client_etape: "8 Signature du compromis" } } }));
  assert.equal(p8.compromis_signe.etat, "non_renseigne");
});

// Réponses de Matthieu du 17/12/2026 aux questions de la tâche 1 (intégrées à la tâche 3). Données fictives.
test("décisions du 17/12 : ancienne étape client ≠ compromis ; Suivi jamais déduit de l'acte ; Visites = date de la première visite", () => {
  // 1. « NON, … le dossier n'a pas abouti, manque de financement » : l'ancienne étape client 9 à 13 ne prouve rien.
  for (const ancienne of ["9 Réalisation du dossier bancaire", "10 Obtention du financement", "12 Validation des conditions suspensives d'achat", "13 Signature Notaire", "Finalisé"]) {
    const r = P.jaugePhase(donnees({ ...PHASE1, recherche: T, opportunites: T, financement: "bloquee", acquisition: "en_cours" }, { dossier: { reprise: { client_etape: ancienne } } }));
    assert.equal(r.jalons.compromis_signe.etat, "non_renseigne", `${ancienne} : compromis non prouvé`);
    assert.ok(!/ancienne étape/.test(r.jalons.compromis_signe.source), "source jamais l'ancienne étape");
    assert.equal(r.phase.cle, "recherche", `${ancienne} : le dossier reste en Recherche`);
  }
  assert.ok(!P.JALONS_CRM.some((j) => j.sources.some((x) => /ancienne étape/.test(x))), "aucune source « ancienne étape client »");
  assert.ok(!/lireEtapeClient|client_etape/.test(sansCommentaires(lire("src/Invest/crm/phasesCrm.mjs"))), "l'ancienne étape n'est plus lue");
  // 2. « Il faut dissocier la signature notaire de la possible date de mise en location » : acte signé, acquisition et
  //    Suivi terminés, sans autre donnée → Travaux / Mise en location / Bien loué jamais « fait ».
  const tout = { ...PHASE1, recherche: T, opportunites: T, financement: T, acquisition: T, suivi: T };
  const acte = { pieces: [{ categorie: "acte_authentique", statut: "recue", recu_le: "2026-11-01" }], acquisitions: [{ compromis_signe_le: "2026-08-01", acte_signe_le: "2026-11-01", cles_remises_le: "2026-11-01" }] };
  const s = P.jaugePhase(donnees(tout, acte));
  assert.equal(s.phase.cle, "suivi");
  for (const k of ["travaux", "mise_en_location", "bien_loue"]) assert.notEqual(s.jalons[k].etat, "fait", `${k} jamais déduit de l'acte`);
  assert.equal(s.jalons.bien_loue.etat, "non_renseigne");
  assert.equal(s.jalons.mise_en_location.etat, "non_renseigne");
  // Seule leur propre donnée datée les prouve.
  const loue = P.jalonsDuDossier(donnees(tout, { ...acte, acquisitions: [{ ...acte.acquisitions[0], mise_location_le: "2026-12-05" }] }));
  assert.equal(loue.bien_loue.etat, "fait"); assert.equal(loue.bien_loue.date, "2026-12-05");
  assert.equal(loue.mise_en_location.etat, "non_renseigne", "bien loué ne coche pas la mise en location");
  const transmis = P.jalonsDuDossier(donnees(tout, { ...acte, dossier: { suivi_offre2: { transmission: { date: "2026-11-20" } } } }));
  assert.equal(transmis.mise_en_location.etat, "fait"); assert.equal(transmis.mise_en_location.date, "2026-11-20");
  const sansDate = P.jalonsDuDossier(donnees(tout, { ...acte, dossier: { suivi_offre2: { transmission: { destinataire: "Gestion" } } } }));
  assert.equal(sansDate.mise_en_location.etat, "non_renseigne", "transmission sans date : rien");
  const finTravaux = P.jalonsDuDossier(donnees(tout, { ...acte, acquisitions: [{ ...acte.acquisitions[0], travaux_fin_le: "2026-12-01" }] }));
  assert.equal(finTravaux.travaux.etat, "fait"); assert.equal(finTravaux.travaux.date, "2026-12-01");
  // 3. Visites : fait dès qu'un bien est « visité », date = la PREMIÈRE ; sinon cochable à la main.
  const v = P.jalonsDuDossier(donnees({ ...PHASE1, recherche: "en_cours" }, { propositions: [
    { statut: "visité", date_proposition: "2026-10-20" }, { statut: "visité", date_proposition: "2026-09-03" }, { statut: "proposé", date_proposition: "2026-08-01" }] }));
  assert.equal(v.visites.etat, "fait"); assert.equal(v.visites.date, "2026-09-03");
  // 4. « ok » : étape non applicable = sans objet (test ci-dessus, inchangé).
});

test("module pur, façade .js, branché sur le bloc Jalons de la fiche et sur la frise du CRM (tâche 3), une étape rapides-* du workflow", () => {
  const src = sansCommentaires(lire("src/Invest/crm/phasesCrm.mjs"));
  assert.ok(!/supabase/i.test(src), "aucun accès Supabase");
  assert.ok(!/new Date\(|Date\.now\(/.test(src), "aucune horloge");
  assert.match(lire("src/Invest/crm/phasesCrm.js"), /export \* from "\.\/phasesCrm\.mjs";/);
  const fichiers = [];
  const parcourir = (dir) => { for (const n of readdirSync(join(racine, dir))) { const rel = `${dir}/${n}`; if (statSync(join(racine, rel)).isDirectory()) parcourir(rel); else if (/\.jsx$/.test(n)) fichiers.push(rel); } };
  parcourir("src");
  // Écrans qui lisent les phases : le bloc « Jalons » de la fiche (jalonsCoches) et, depuis la tâche 3, la frise du CRM
  // (CrmFriseCartes → friseCartes.mjs → jaugePhase), avec le même chargement (phasesChargement.js) et le même
  // regroupement (sourcesPhases.mjs). Depuis la tâche 4, la vue « Archives » (CrmArchive) lit la phase atteinte par le
  // même chargement et le même regroupement (calcul dans clotureDossier.mjs → jaugePhase). Aucun autre écran ne calcule une phase.
  const branches = fichiers.filter((f) => /phasesCrm|jalonsCoches|sourcesPhases|phasesChargement/.test(lire(f)));
  // Projet fiche-client-salesforce, tâche 2 : la fiche client lit la phase de la mission montrée par le même chargement
  // (FicheClientV2 : phasesChargement + sourcesPhases), calcul dans ficheClientVue.mjs → vueJalons / friseCartes.
  assert.deepEqual(branches, ["src/Invest/crm/CrmArchive.jsx", "src/Invest/crm/CrmFriseCartes.jsx", "src/Invest/crm/CrmV2.jsx", "src/Invest/crm/FicheClientV2.jsx", "src/Invest/dossiers/JalonsDossier.jsx"], "seuls la frise (chargement dans CrmV2), l'archive, la fiche client et le bloc Jalons");
  assert.match(lire("src/Invest/crm/clotureDossier.mjs"), /import \{ jaugePhase \} from "\.\/phasesCrm\.mjs";/, "archive : même module de phase");
  assert.match(sansCommentaires(lire("src/Invest/crm/friseCartes.mjs")), /import \{ PHASES_CRM, jaugePhase, phaseDeLEtape \} from "\.\/phasesCrm\.mjs";/, "la frise passe par jaugePhase");
  assert.match(lire("src/Invest/crm/CrmFriseCartes.jsx"), /from "\.\/friseCartes";/);
  const WF = lire(".github/workflows/verifications.yml");
  const i = WF.indexOf("run: node scripts/verif-crm-phases.mjs");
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
