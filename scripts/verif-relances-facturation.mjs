// Vérifie la tâche 2 du projet « relances-cycle-vie-responsables » : trois
// nouvelles relances de la famille Facturation, au responsable Facturation
// réglé dans Réglages → Relances :
//   - acompte_non_facture : devis signé (date saisie), aucune facture d'acompte ;
//   - solde_non_emis      : réception + PV (date saisie), facture de solde pas émise ;
//   - solde_non_regle     : facture de solde émise, pas réglée.
// Mêmes règles que l'existant (délai puis une par semaine, anti-doublon,
// interrupteur, chantier perdu / archivé), aucune détection réécrite (l'état
// « solde émis » est celui de l'étape « Facture de solde »), impossibilités
// visibles (date non saisie, échéance « solde » absente), et AUCUNE étape
// ajoutée au cycle de vie (progression et reprise inchangées).
// Aucun réseau, aucune base, aucun e-mail : exemples issus des tests, données
// fictives.
//   node scripts/verif-relances-facturation.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TYPES_RELANCE, FAMILLE_PAR_TYPE_RELANCE, LIBELLES_RELANCE,
  lireReglagesRelances, decisionRelance, referencesRelances, construireDossiersRelances,
  planifierRelances, contenuEmailRelance, lienRelance,
} from "../src/Renovation/relancesCycleVie.mjs";
import {
  CYCLE_VIE_PHASES, getEtape, evaluerEtape, etatAcompteChantier, etatSoldeChantier, etatReglementFacture,
} from "../src/Renovation/cycleVie.mjs";
import { etatFacturation, facturationParLigne, ECHEANCIER_DEFAUT } from "../src/Renovation/facturationClient.mjs";
import { lienProgbat } from "../src/Renovation/progbatLiens.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*(\/\/|--)/.test(l)).join("\n");

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// Exemple issu des tests, données fictives.
const JOUR = "2026-11-20";
const NOUVEAUX = ["acompte_non_facture", "solde_non_emis", "solde_non_regle"];
const UTILISATEURS = [
  { id: "d1", nom: "Devis Fictif", email: "devis@exemple.fr", actif: true, role: "admin" },
  { id: "f1", nom: "Factu Fictive", email: "factu@exemple.fr", actif: true, role: "admin" },
];
const RESP = { devis: "d1", facturation: "f1", phasage: null };
const ACTIF = lireReglagesRelances({ actif: true, delai_jours: 7, responsables: RESP, responsables_noms: { devis: "Devis Fictif", facturation: "Factu Fictive" } });
const ETEINT = lireReglagesRelances({ actif: false, delai_jours: 7, responsables: RESP });
const ligne = (chantier_id, etape_id, etat) => ({ chantier_id, etape_id, etat });
const factureSolde = (extra = {}) => ({ id: "fs", chantier_id: "c1", ligne_id: "solde", source: "manuel", statut: "emise", numero: "FS-1", date_facture: "2026-11-05", montant_ht: 100, ...extra });

await test("1. trois nouveaux types, tous de la famille Facturation ; libellés et textes complets", () => {
  for (const t of NOUVEAUX) {
    assert.ok(TYPES_RELANCE.includes(t), `${t} est un type de relance`);
    assert.equal(FAMILLE_PAR_TYPE_RELANCE[t], "facturation", `${t} → responsable Facturation`);
    const lib = LIBELLES_RELANCE[t];
    for (const k of ["objet", "etape", "reference", "depuis", "jusqua", "termine", "sansObjet", "titre"]) assert.ok(lib[k], `${t}.${k}`);
  }
  assert.deepEqual(TYPES_RELANCE.slice(0, 2), ["devis", "acompte"], "les deux anciennes relances inchangées");
});

await test("2. acompte non facturé : référence = date de signature saisie ; terminé dès qu'une facture d'acompte est émise", () => {
  const signe = { devis_signe: { fait: true, date: "2026-11-12T10:00:00Z", donnees: { date: "2026-11-01" } } };
  const sansFacture = etatAcompteChantier({ factures: [] });
  let r = referencesRelances({ etats: signe, acompte: sansFacture }).acompte_non_facture;
  assert.equal(r.reference, "2026-11-01", "date de signature, pas la date d'import");
  assert.equal(r.termine, false);
  const avecFacture = etatAcompteChantier({ factures: [{ id: "a", progbat_type: "advance", montant_ttc: 10, date_facture: "2026-11-03", progbat_bill_id: 5 }] });
  assert.equal(referencesRelances({ etats: signe, acompte: avecFacture }).acompte_non_facture.termine, true, "même source que etatAcompteChantier");
  assert.equal(referencesRelances({ etats: { ...signe, acompte_encaisse: { fait: true } }, acompte: sansFacture }).acompte_non_facture.termine, true, "acompte encaissé coché : terminé");
  r = referencesRelances({ etats: { devis_signe: { fait: true, date: "2026-11-12T10:00:00Z", donnees: {} } }, acompte: sansFacture }).acompte_non_facture;
  assert.equal(r.reference, null, "aucune date inventée");
  const d = decisionRelance({ type: "acompte_non_facture", chantierId: "c1", ...r, responsable: { id: "f1", nom: "Factu Fictive", email: "factu@exemple.fr" }, reglages: ACTIF, todayISO: JOUR });
  assert.equal(d.statut, "impossible");
  assert.match(d.raison, /sans date de signature/);
  const pasSigne = referencesRelances({ etats: {}, acompte: sansFacture }).acompte_non_facture;
  const d2 = decisionRelance({ type: "acompte_non_facture", chantierId: "c1", ...pasSigne, responsable: { id: "f1", nom: "F", email: "f@exemple.fr" }, reglages: ACTIF, todayISO: JOUR });
  assert.equal(d2.statut, "sans_objet");
  assert.match(d2.raison, /devis n'est pas signé/);
});

await test("3. solde : « émis » = résultat de l'étape « Facture de solde » (aucune détection réécrite), réglé = règle de l'acompte", () => {
  const fact = (factures) => facturationParLigne(etatFacturation({ echeancier: ECHEANCIER_DEFAUT, factures }));
  for (const factures of [[], [factureSolde()], [factureSolde({ statut: "encaissee", date_encaissement: "2026-11-10" })], [factureSolde({ statut: "annulee" })]]) {
    const f = fact(factures);
    assert.equal(etatSoldeChantier({ facturation: f }).emise, evaluerEtape(getEtape("facture_solde"), { facturation: f }).fait, "même verdict que l'étape");
  }
  const s = etatSoldeChantier({ facturation: fact([factureSolde()]) });
  assert.equal(s.emiseLe, "2026-11-05");
  assert.equal(s.regle, false);
  assert.equal(s.numero, "FS-1");
  assert.equal(etatSoldeChantier({ facturation: fact([factureSolde({ statut: "encaissee" })]) }).regle, true);
  assert.equal(etatReglementFacture(factureSolde({ statut: "encaissee" })).encaisse, true, "règle partagée avec l'acompte");
  assert.equal(etatSoldeChantier({ facturation: null }).charge, false, "non chargé n'est jamais « pas émise »");
  const sansSolde = facturationParLigne(etatFacturation({ echeancier: ECHEANCIER_DEFAUT.filter((l) => l.id !== "solde"), factures: [] }));
  assert.equal(etatSoldeChantier({ facturation: sansSolde }).echeance, false);
  // etatAcompteChantier inchangé après l'extraction de la règle de règlement.
  const a = etatAcompteChantier({ factures: [{ id: "x", ligne_id: "acompte", statut: "encaissee", date_encaissement: "2026-11-02", date_facture: "2026-11-01" }] });
  assert.equal(a.encaisse, true);
  assert.match(a.raison, /encaissée le 02\/11\/2026/);
});

await test("4. solde non émis / non réglé : références, impossibilités visibles (date de réception non saisie, échéance absente)", () => {
  const pv = { reception_pv: { fait: true, date: "2026-11-09T08:00:00Z", donnees: { date: "2026-11-08" } } };
  const f = (factures) => etatSoldeChantier({ facturation: facturationParLigne(etatFacturation({ echeancier: ECHEANCIER_DEFAUT, factures })) });
  let r = referencesRelances({ etats: pv, solde: f([]) });
  assert.equal(r.solde_non_emis.reference, "2026-11-08", "date de réception saisie");
  assert.equal(r.solde_non_emis.termine, false);
  assert.equal(r.solde_non_regle.reference, null, "pas encore émise : sans objet");
  r = referencesRelances({ etats: pv, solde: f([factureSolde()]) });
  assert.equal(r.solde_non_emis.termine, true);
  assert.equal(r.solde_non_regle.reference, "2026-11-05");
  assert.equal(r.solde_non_regle.termine, false);
  assert.equal(referencesRelances({ etats: pv, solde: f([factureSolde({ statut: "encaissee" })]) }).solde_non_regle.termine, true);
  const sansDate = referencesRelances({ etats: { reception_pv: { fait: true, date: "2026-11-09T08:00:00Z" } }, solde: f([]) }).solde_non_emis;
  assert.equal(sansDate.reference, null, "aucune date inventée (pas la date d'import du PV)");
  assert.match(sansDate.impossible, /sans date de réception/);
  const sansEch = etatSoldeChantier({ facturation: facturationParLigne(etatFacturation({ echeancier: ECHEANCIER_DEFAUT.filter((l) => l.id !== "solde"), factures: [] })) });
  assert.match(referencesRelances({ etats: pv, solde: sansEch }).solde_non_emis.impossible, /pas d'échéance « solde »/);
  assert.match(referencesRelances({ etats: pv, solde: null }).solde_non_emis.impossible, /non lue/);
  assert.equal(referencesRelances({ etats: {}, solde: f([]) }).solde_non_emis.impossible, null, "pas de réception : simplement sans objet");
});

await test("5. décisions : délai réglé puis une par semaine, anti-doublon par type, éteint = rien, perdu = rien", () => {
  const resp = { id: "f1", nom: "Factu Fictive", email: "factu@exemple.fr" };
  for (const type of NOUVEAUX) {
    const base = { type, chantierId: "c1", responsable: resp, reglages: ACTIF, todayISO: JOUR };
    assert.equal(decisionRelance({ ...base, reference: "2026-11-15" }).statut, "en_attente");
    const due = decisionRelance({ ...base, reference: "2026-11-13" });
    assert.equal(due.statut, "a_envoyer");
    assert.equal(due.periode, 0);
    assert.equal(due.destinataire, "factu@exemple.fr");
    assert.equal(due.libelle, LIBELLES_RELANCE[type].etape);
    assert.equal(decisionRelance({ ...base, reference: "2026-11-06" }).periode, 1, "une semaine plus tard");
    const journal = [{ chantier_id: "c1", type, reference: "2026-11-13", periode: 0, statut: "envoyee", envoye_le: "2026-11-20T07:00:00Z" }];
    assert.equal(decisionRelance({ ...base, reference: "2026-11-13", journal }).statut, "deja_envoyee");
    const autreType = [{ ...journal[0], type: type === "solde_non_emis" ? "solde_non_regle" : "solde_non_emis" }];
    assert.equal(decisionRelance({ ...base, reference: "2026-11-13", journal: autreType }).statut, "a_envoyer", "l'anti-doublon distingue les types");
    assert.equal(decisionRelance({ ...base, reference: "2026-11-13", reglages: ETEINT }).statut, "desactivee");
    assert.equal(decisionRelance({ ...base, reference: "2026-11-13", perdu: true }).statut, "perdu");
    assert.equal(decisionRelance({ ...base, reference: "2026-11-13", responsable: null }).statut, "impossible");
    assert.equal(decisionRelance({ ...base, reference: "2026-11-01", termine: true }).statut, "terminee");
  }
});

await test("6. dossiers et plan (tâche planifiée) : responsable Facturation, chantier archivé exclu, interrupteur éteint = aucun envoi", () => {
  const dossiers = construireDossiersRelances({
    chantiers: [
      { id: "c1", nom: "Chantier fictif 1", operation_id: "o" },
      { id: "c2", nom: "Chantier fictif 2", operation_id: "o" },
      { id: "c3", nom: "Chantier archivé", operation_id: "o", archive_le: "2026-10-01" },
      { id: "c4", nom: "Chantier perdu", operation_id: "o", statut: "perdu" },
    ],
    operations: [{ id: "o", nom: "Opération fictive" }],
    lignesCycleVie: [
      ligne("c1", "devis_signe", { fait: true, donnees: { date: "2026-11-01" } }),
      ligne("c2", "devis_signe", { fait: true, donnees: { date: "2026-09-01" } }),
      ligne("c2", "reception_pv", { fait: true, donnees: { date: "2026-11-02" } }),
      ligne("c3", "devis_signe", { fait: true, donnees: { date: "2026-11-01" } }),
      ligne("c4", "devis_signe", { fait: true, donnees: { date: "2026-11-01" } }),
    ],
    factures: [
      { id: "a2", chantier_id: "c2", ligne_id: "acompte", source: "progbat", progbat_type: "advance", montant_ttc: 10, date_facture: "2026-09-05", progbat_bill_id: 7, statut: "emise" },
      // Facture ProGBat rattachée à « solde » : depuis la tâche 6, l'étape
      // « Facture de solde » la voit (facturationEtapesCycleVie) ; la relance
      // dit exactement la même chose que l'étape.
      { id: "s2", chantier_id: "c2", ligne_id: "solde", source: "progbat", progbat_type: "bill", montant_ttc: 10, date_facture: "2026-11-10", progbat_bill_id: 8, statut: "emise" },
    ],
    utilisateurs: UTILISATEURS,
  });
  assert.deepEqual(dossiers.map((d) => d.chantierId), ["c1", "c2", "c4"], "chantier archivé exclu");
  const c1 = dossiers.find((d) => d.chantierId === "c1");
  const c2 = dossiers.find((d) => d.chantierId === "c2");
  assert.equal(c1.acompte_non_facture.reference, "2026-11-01");
  assert.equal(c2.acompte_non_facture.termine, true, "facture d'acompte émise");
  assert.equal(c2.solde_non_emis.reference, "2026-11-02");
  assert.equal(c2.solde_non_emis.termine, true, "même verdict que l'étape « Facture de solde » (facture ProGBat rattachée au solde)");
  assert.equal(c2.solde_non_regle.reference, "2026-11-10", "solde ProGBat émis le 10/11, pas réglé");
  const plan = planifierRelances({ dossiers, reglages: ACTIF, todayISO: JOUR, utilisateurs: UTILISATEURS });
  const envoi = plan.aEnvoyer.map((a) => `${a.chantierId}:${a.type}`).sort();
  assert.deepEqual(envoi, ["c1:acompte_non_facture", "c2:acompte", "c2:solde_non_regle"], "c2 : acompte émis non réglé + solde ProGBat émis non réglé");
  assert.ok(plan.aEnvoyer.every((a) => a.destinataire === "factu@exemple.fr" && a.famille === "facturation"));
  assert.equal(plan.decisions.find((d) => d.chantierId === "c4" && d.type === "acompte_non_facture").statut, "perdu", "chantier perdu : aucune relance");
  assert.ok(!plan.aEnvoyer.some((a) => a.chantierId === "c4"));
  assert.equal(planifierRelances({ dossiers, reglages: ETEINT, todayISO: JOUR, utilisateurs: UTILISATEURS }).aEnvoyer.length, 0, "éteint : rien ne part");
  // Échéancier du réglage sans « solde » → impossible, pas d'envoi.
  const sansSolde = construireDossiersRelances({
    chantiers: [{ id: "c2", nom: "C2" }], lignesCycleVie: [ligne("c2", "reception_pv", { fait: true, donnees: { date: "2026-11-02" } })],
    echeancierDefaut: ECHEANCIER_DEFAUT.filter((l) => l.id !== "solde"),
  });
  assert.match(sansSolde[0].solde_non_emis.impossible, /pas d'échéance « solde »/);
  const p2 = planifierRelances({ dossiers: sansSolde, reglages: ACTIF, todayISO: JOUR, utilisateurs: UTILISATEURS });
  assert.equal(p2.decisions.find((d) => d.type === "solde_non_emis").statut, "impossible");
});

await test("7. e-mails dédiés : objet, titre et texte clairs ; lien ProGBat (devis pour créer la facture, facture de solde sinon liste)", () => {
  const dossier = {
    chantierId: "c1", chantierNom: "Chantier fictif", operationNom: "Opération fictive",
    acompte_non_facture: { reference: "2026-11-01", quoteId: 42 },
    solde_non_emis: { reference: "2026-11-02", quoteId: null },
    solde_non_regle: { reference: "2026-11-05", billId: null, numero: "FS-1" },
  };
  const attendu = {
    acompte_non_facture: [/facture d'acompte non émise/, /Devis signé, facture d(&#39;|')acompte pas encore émise/, /signé le <strong>01\/11\/2026/],
    solde_non_emis: [/facture de solde non émise/, /Réception faite, facture de solde pas encore émise/, /réception du chantier .* a eu lieu le <strong>02\/11\/2026/],
    solde_non_regle: [/facture de solde non réglée/, /Facture de solde émise, toujours pas réglée/, /FS-1/],
  };
  for (const type of NOUVEAUX) {
    const lien = lienRelance({ type, dossier, lienProgbat });
    const { subject, html } = contenuEmailRelance({ type, dossier, periode: 0, lien, delaiJours: 7, todayISO: JOUR });
    assert.match(subject, attendu[type][0]);
    assert.match(subject, /Opération fictive › Chantier fictif/);
    assert.match(html, attendu[type][1]);
    assert.match(html, attendu[type][2]);
    assert.match(html, /responsable Facturation/);
    assert.ok(!/l(&#39;|')(signature|réception)|la encaissement/.test(html), "phrases correctes");
  }
  assert.match(lienRelance({ type: "acompte_non_facture", dossier, lienProgbat }).libelle, /devis/);
  const repli = lienRelance({ type: "solde_non_emis", dossier, lienProgbat });
  assert.match(repli.raison, /Devis ProGBat du chantier inconnu/, "repli dit");
  assert.ok(repli.url, "liste des factures");
  assert.match(lienRelance({ type: "solde_non_regle", dossier, lienProgbat }).raison, /pas encore connue/, "facture de solde sans identifiant ProGBat : liste, et l'e-mail le dit");
});

await test("8. fiche chantier : relances visibles sur « Relance acompte » et « Facture de solde », AUCUNE étape ajoutée", () => {
  const ids = (p) => CYCLE_VIE_PHASES.find((x) => x.id === p).etapes.map((e) => e.id);
  assert.deepEqual(ids("cv_contrat"), ["devis_signe", "acompte_encaisse", "relance_acompte", "autorisation_recue"]);
  assert.deepEqual(ids("cv_reception"), ["pre_reception", "reception_pv", "levee_reserves", "facture_solde"]);
  assert.deepEqual(getEtape("relance_acompte").relances, ["acompte_non_facture", "acompte"]);
  assert.deepEqual(getEtape("facture_solde").relances, ["solde_non_emis", "solde_non_regle"]);
  const resp = { id: "f1", nom: "Factu Fictive", email: "factu@exemple.fr" };
  const dec = (type, extra) => decisionRelance({ type, chantierId: "c1", responsable: resp, reglages: ACTIF, todayISO: JOUR, ...extra });
  // Devis signé, pas de facture : la relance « facture d'acompte » est montrée.
  let e = evaluerEtape(getEtape("relance_acompte"), { relances: { acompte_non_facture: dec("acompte_non_facture", { reference: "2026-11-01" }), acompte: dec("acompte", {}) } });
  assert.equal(e.fait, false);
  assert.match(e.raison, /^Relance facture d'acompte : → Factu Fictive \(responsable Facturation\)\. Relance à envoyer/);
  // Facture émise : on passe à la relance d'encaissement.
  e = evaluerEtape(getEtape("relance_acompte"), { relances: { acompte_non_facture: dec("acompte_non_facture", { reference: "2026-11-01", termine: true }), acompte: dec("acompte", { reference: "2026-11-05" }) } });
  assert.match(e.raison, /^→ Factu Fictive .*facture d'acompte non réglée/);
  assert.equal(e.relance.type, "acompte");
  // Impossible : signalé (alerte de la fiche lue sur e.relance.statut).
  e = evaluerEtape(getEtape("relance_acompte"), { relances: { acompte_non_facture: dec("acompte_non_facture", { impossible: "relance impossible : « Devis signé » est validé sans date de signature" }), acompte: dec("acompte", {}) } });
  assert.equal(e.relance.statut, "impossible");
  assert.match(e.raison, /sans date de signature/);
  // Facture de solde : la validation de l'étape ne change pas, la relance s'ajoute au texte.
  const facturation = facturationParLigne(etatFacturation({ echeancier: ECHEANCIER_DEFAUT, factures: [factureSolde()] }));
  const sans = evaluerEtape(getEtape("facture_solde"), { facturation });
  const avec = evaluerEtape(getEtape("facture_solde"), { facturation, relances: { solde_non_emis: dec("solde_non_emis", { termine: true }), solde_non_regle: dec("solde_non_regle", { reference: "2026-11-05" }) } });
  assert.equal(avec.fait, sans.fait);
  assert.ok(avec.raison.startsWith(sans.raison));
  assert.match(avec.raison, /Relance règlement du solde : → Factu Fictive/);
  assert.equal(avec.relance.type, "solde_non_regle");
});

await test("9. branchements : tâche planifiée, fiche chantier, Réglages, migration (contrainte élargie seulement), journal des MAJ", () => {
  const cron = sansCommentaires(lire("api/_cron/cron-relances-cycle-vie.js"));
  assert.match(cron, /echeancier_facturation/);
  assert.match(cron, /construireDossiersRelances\(\{[^}]*echeancierDefaut/);
  assert.match(cron, /R\.lienRelance\(/);
  const page = sansCommentaires(lire("src/Renovation/PageChantiers.jsx"));
  assert.match(page, /TYPES_RELANCE\.map\(type/);
  // Depuis la tâche 6 : la carte des échéances vient de facturationEtapesCycleVie
  // (factures manuelles + ProGBat rattachées au solde), la même pour l'étape.
  assert.match(page, /facturationCV = [\s\S]{0,200}facturationEtapesCycleVie\(\{ etat: etatFact/);
  assert.match(page, /etatSoldeChantier\(\{\s*facturation: facturationCV/);
  assert.match(page, /impossible: refsRelances\[type\]\.impossible/);
  assert.match(page, /e\.relance\.statut === "impossible"/);
  const reg = lire("src/Renovation/ReglagesRelancesAdmin.jsx");
  assert.match(reg, /facture d'acompte pas émise/);
  assert.match(reg, /facture de solde pas émise/);
  assert.match(reg, /facture de solde pas réglée/);
  const nom = readdirSync(join(racine, "supabase/migrations")).find((f) => /_relances_cycle_vie_types_facturation\.sql$/.test(f));
  assert.ok(nom, "migration versionnée");
  const sql = sansCommentaires(lire(`supabase/migrations/${nom}`)).toLowerCase();
  // Types de la tâche 2 (le type « phasage » arrive par la migration de la tâche 3).
  for (const t of ["devis", "acompte", ...NOUVEAUX]) assert.ok(sql.includes(`'${t}'`), `${t} accepté par la base`);
  assert.ok(!/create table|create policy|grant|security definer|delete from|update public|truncate|drop table|drop policy/.test(sql), "contrainte élargie, rien d'autre");
  assert.equal((sql.match(/drop constraint/g) || []).length, 1);
  assert.match(sql, /drop constraint if exists relances_cycle_vie_type_valide/);
  assert.match(lire("src/Renovation/journalMaj.js"), /facture de solde/i);
});

console.log(`\n${n} vérifications des relances Facturation passées (exemples issus des tests, données fictives).`);
