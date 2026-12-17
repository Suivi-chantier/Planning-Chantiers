// Vérifie la tâche 1 du projet « relances-cycle-vie-responsables » : les
// relances du cycle de vie partent au RESPONSABLE de la famille (Devis,
// Facturation, Phasage) réglé dans Réglages → Relances, plus au chargé
// d'affaires. Personne réglé, compte supprimé, inactif, ouvrier ou sans
// adresse → « relance impossible : … » (jamais d'envoi silencieux ailleurs).
// Interrupteur éteint → aucun envoi. L'écran propose Loris / Camille /
// François sans rien enregistrer ; le module ne devine personne.
// Aucun réseau, aucune base, aucun e-mail : exemples issus des tests, données
// fictives (base simulée en mémoire pour la tâche planifiée).
//   node scripts/verif-relances-responsables.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  FAMILLES_RELANCE, FAMILLE_PAR_TYPE_RELANCE, LIBELLES_FAMILLES_RELANCE, RESPONSABLES_PROPOSES,
  lireReglagesRelances, responsableRelance, decisionRelance, planifierRelances, contenuEmailRelance,
  proposerResponsables, utilisateursResponsables,
} from "../src/Renovation/relancesCycleVie.mjs";
import { evaluerEtape, getEtape } from "../src/Renovation/cycleVie.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*(\/\/|--)/.test(l)).join("\n");
const require = createRequire(import.meta.url);

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// Exemple issu des tests, données fictives.
const JOUR = "2026-11-20";
const UTILISATEURS = [
  { id: "d1", nom: "Devis Fictif", email: "devis@exemple.fr", actif: true, role: "admin" },
  { id: "f1", nom: "Factu Fictive", email: "factu@exemple.fr", actif: true, role: "admin" },
  { id: "p1", nom: "Phasage Fictif", email: "phasage@exemple.fr", actif: true, role: "admin" },
  { id: "x1", nom: "Ancien Compte", email: "ancien@exemple.fr", actif: false, role: "conducteur" },
  { id: "o1", nom: "Ouvrier Fictif", email: "ouvrier@exemple.fr", actif: true, role: "ouvrier" },
  { id: "l1", nom: "Sans Adresse", email: "sans@profero.local", actif: true, role: "conducteur" },
  { id: "ca", nom: "Chargé Affaires", email: "ca@exemple.fr", actif: true, role: "conducteur" },
];
const RESP = { devis: "d1", facturation: "f1", phasage: "p1" };
const reglages = (val = {}) => lireReglagesRelances({ actif: true, delai_jours: 7, responsables: RESP, ...val });
const DOSSIER = {
  chantierId: "c1", chantierNom: "Chantier fictif", operationNom: "Opération fictive", perdu: false,
  chargeAffaires: { id: "ca", nom: "Chargé Affaires", email: "ca@exemple.fr" },
  devis: { reference: "2026-11-10", termine: false, quoteId: 1 },
  acompte: { reference: "2026-11-10", termine: false, billId: 2, numero: "FA-1" },
};

await test("1. familles : devis → Devis, acompte → Facturation ; trois familles réglables", () => {
  assert.deepEqual([...FAMILLES_RELANCE], ["devis", "facturation", "phasage"]);
  assert.equal(FAMILLE_PAR_TYPE_RELANCE.devis, "devis");
  assert.equal(FAMILLE_PAR_TYPE_RELANCE.acompte, "facturation");
  assert.deepEqual({ ...LIBELLES_FAMILLES_RELANCE }, { devis: "Devis", facturation: "Facturation", phasage: "Phasage" });
});

await test("2. réglage tolérant : absent ou illisible = aucun responsable (rien n'est deviné)", () => {
  for (const v of [null, undefined, "x", [], { responsables: "d1" }, { responsables: { devis: 12 } }]) {
    const r = lireReglagesRelances(v);
    assert.equal(r.actif, false);
    for (const f of FAMILLES_RELANCE) assert.ok(r.responsables[f] === null || r.responsables[f] === "12");
  }
  assert.deepEqual(lireReglagesRelances(null).responsables, { devis: null, facturation: null, phasage: null });
  assert.equal(lireReglagesRelances({ responsables: { devis: 12 } }).responsables.devis, "12", "identifiant numérique accepté");
  const r = lireReglagesRelances({ responsables: { devis: " d1 ", facturation: "" }, responsables_noms: { devis: "Devis Fictif", phasage: "Orphelin" } });
  assert.equal(r.responsables.devis, "d1");
  assert.equal(r.responsables.facturation, null);
  assert.equal(r.nomsResponsables.devis, "Devis Fictif");
  assert.equal(r.nomsResponsables.phasage, null, "un nom sans identifiant ne vaut rien");
});

await test("3. responsable absent → relance impossible, affichée avec la famille", () => {
  const sans = lireReglagesRelances({ actif: true, responsables: { devis: null, facturation: "f1" } });
  const resp = responsableRelance({ type: "devis", reglages: sans, utilisateurs: UTILISATEURS });
  const d = decisionRelance({ type: "devis", chantierId: "c1", reference: "2026-11-10", responsable: resp, reglages: sans, todayISO: JOUR });
  assert.equal(d.statut, "impossible");
  assert.equal(d.raison, "relance impossible : aucun responsable Devis réglé dans Réglages → Relances");
  const plan = planifierRelances({ dossiers: [DOSSIER], reglages: sans, todayISO: JOUR, utilisateurs: UTILISATEURS });
  assert.deepEqual(plan.aEnvoyer.map((a) => a.type), ["acompte"], "seule la famille réglée part");
  assert.ok(!plan.aEnvoyer.some((a) => a.destinataire === "ca@exemple.fr"), "jamais de repli sur le chargé d'affaires");
});

await test("4. compte inactif, supprimé, ouvrier ou sans adresse → relance impossible (avec le nom)", () => {
  const cas = [
    ["x1", /le compte de Ancien Compte \(responsable Devis\) est inactif/],
    ["zz", /le compte du responsable Devis n'existe plus/],
    ["o1", /Ouvrier Fictif \(responsable Devis\) a le rôle ouvrier/],
    ["l1", /adresse e-mail de Sans Adresse \(responsable Devis\) introuvable/],
  ];
  for (const [id, attendu] of cas) {
    const r = reglages({ responsables: { ...RESP, devis: id } });
    const d = decisionRelance({ type: "devis", chantierId: "c1", reference: "2026-11-10", reglages: r, todayISO: JOUR,
      responsable: responsableRelance({ type: "devis", reglages: r, utilisateurs: UTILISATEURS }) });
    assert.equal(d.statut, "impossible", id);
    assert.match(d.raison, /^relance impossible : /);
    assert.match(d.raison, attendu);
    const plan = planifierRelances({ dossiers: [DOSSIER], reglages: r, todayISO: JOUR, utilisateurs: UTILISATEURS });
    assert.ok(!plan.aEnvoyer.some((a) => a.type === "devis"), `${id} : rien ne part`);
  }
  // Sans la liste des comptes, la tâche planifiée n'envoie rien.
  assert.equal(planifierRelances({ dossiers: [DOSSIER], reglages: reglages(), todayISO: JOUR }).aEnvoyer.length, 0);
});

await test("5. devis → responsable Devis ; acompte → responsable Facturation", () => {
  const plan = planifierRelances({ dossiers: [DOSSIER], reglages: reglages(), todayISO: JOUR, utilisateurs: UTILISATEURS });
  const par = Object.fromEntries(plan.aEnvoyer.map((a) => [a.type, a]));
  assert.equal(par.devis.destinataire, "devis@exemple.fr");
  assert.equal(par.devis.destinataireNom, "Devis Fictif");
  assert.equal(par.devis.famille, "devis");
  assert.equal(par.acompte.destinataire, "factu@exemple.fr");
  assert.equal(par.acompte.destinataireNom, "Factu Fictive");
  assert.equal(par.acompte.famille, "facturation");
  assert.ok(!plan.aEnvoyer.some((a) => a.destinataire === "ca@exemple.fr"), "le chargé d'affaires ne reçoit plus rien");
  const mail = contenuEmailRelance({ type: "acompte", dossier: DOSSIER, periode: 0, lien: null, todayISO: JOUR });
  assert.match(mail.html, /en tant que responsable Facturation/);
  assert.ok(!/chargé d'affaires/.test(mail.html));
  assert.match(contenuEmailRelance({ type: "devis", dossier: DOSSIER, periode: 0, lien: null, todayISO: JOUR }).html, /en tant que responsable Devis/);
});

await test("6. interrupteur éteint → aucun envoi, même avec des responsables réglés", () => {
  const eteint = lireReglagesRelances({ actif: false, responsables: RESP });
  const plan = planifierRelances({ dossiers: [DOSSIER], reglages: eteint, todayISO: JOUR, utilisateurs: UTILISATEURS });
  assert.equal(plan.aEnvoyer.length, 0);
  assert.equal(plan.parStatut.desactivee, 2, "l'écran dit toujours ce qui serait dû");
});

await test("7. fiche chantier : « → Devis Fictif (responsable Devis) » ; nom enregistré pour un non-administrateur", () => {
  const r = lireReglagesRelances({ actif: true, responsables: RESP, responsables_noms: { devis: "Devis Fictif", facturation: "Factu Fictive" } });
  // Non-administrateur : liste des comptes non lue → nom enregistré, adresse non vérifiée.
  const resp = responsableRelance({ type: "devis", reglages: r, utilisateurs: null });
  assert.equal(resp.nom, "Devis Fictif");
  assert.equal(resp.email, undefined);
  const d = decisionRelance({ type: "devis", chantierId: "c1", reference: "2026-11-10", responsable: resp, reglages: r, todayISO: JOUR });
  assert.equal(d.statut, "a_envoyer");
  const e = evaluerEtape(getEtape("relance_devis"), { relances: { devis: d } });
  assert.match(e.raison, /^→ Devis Fictif \(responsable Devis\)\. /);
  const imp = decisionRelance({ type: "acompte", chantierId: "c1", reference: "2026-11-10", reglages: lireReglagesRelances(null), todayISO: JOUR,
    responsable: responsableRelance({ type: "acompte", reglages: lireReglagesRelances(null), utilisateurs: null }) });
  const e2 = evaluerEtape(getEtape("relance_acompte"), { relances: { acompte: imp } });
  assert.match(e2.raison, /^relance impossible : aucun responsable Facturation réglé/);
});

await test("8. écran : proposition Loris / Camille / François par le nom, parmi les comptes actifs hors ouvriers", () => {
  assert.deepEqual({ ...RESPONSABLES_PROPOSES }, { devis: "Loris Bessonneau", facturation: "Camille Landais", phasage: "François Huet" });
  const comptes = [
    { id: "a", nom: "Loris Bessonneau", actif: true, role: "admin" },
    { id: "b", nom: "camille landais", actif: true, role: "admin" },
    { id: "c", nom: "Francois Huet", actif: true, role: "admin" },
    { id: "d", nom: "Inactif", actif: false, role: "admin" },
    { id: "e", nom: "Ouvrier", actif: true, role: "ouvrier" },
  ];
  assert.deepEqual(proposerResponsables(comptes), { devis: "a", facturation: "b", phasage: "c" }, "accents et majuscules ignorés");
  assert.deepEqual(proposerResponsables([]), { devis: null, facturation: null, phasage: null }, "introuvable = null");
  assert.deepEqual(utilisateursResponsables(comptes).map((u) => u.id).sort(), ["a", "b", "c"]);
  const ecran = lire("src/Renovation/ReglagesRelancesAdmin.jsx");
  assert.match(ecran, /FAMILLES_RELANCE\.map/);
  assert.match(ecran, /<select/);
  assert.match(ecran, /Proposé, pas encore enregistré/);
  assert.match(ecran, /proposerResponsables\(/);
  assert.match(lire("src/Renovation/cycleVieDonnees.js"), /responsables_noms/);
});

await test("9. branchements : tâche planifiée et fiche chantier suivent le responsable", () => {
  const cron = sansCommentaires(lire("api/_cron/cron-relances-cycle-vie.js"));
  assert.match(cron, /"utilisateurs", "id, nom, email, actif, role"/);
  assert.match(cron, /planifierRelances\(\{[^}]*utilisateurs/);
  const page = sansCommentaires(lire("src/Renovation/PageChantiers.jsx"));
  assert.match(page, /responsable: responsableRelance\(/);
  assert.ok(!/chargeAffaires:\s*chargeCV/.test(page), "la fiche ne relance plus le chargé d'affaires");
  const mod = sansCommentaires(lire("src/Renovation/relancesCycleVie.mjs"));
  assert.ok(!/RESPONSABLES_PROPOSES/.test(mod.slice(mod.indexOf("export function decisionRelance"))), "les décisions ne lisent jamais la proposition");
  assert.match(lire("src/Renovation/journalMaj.js"), /responsable/i);
});

await test("10. tâche planifiée (base simulée) : éteinte = rien ; allumée = e-mails au responsable de chaque famille", async () => {
  const { runRelancesCycleVie } = require("../api/_cron/cron-relances-cycle-vie.js");
  const base = (value) => {
    const tables = {
      planning_config: value ? [{ key: "relances_cycle_vie", value }] : [],
      chantiers: [{ id: "c1", operation_id: "op", nom: "Chantier fictif", statut: "a_l_etude", charge_affaires_id: "ca" }],
      operations: [{ id: "op", nom: "Opération fictive" }],
      chantier_cycle_vie: [{ chantier_id: "c1", etape_id: "devis_envoye", etat: { fait: true, date: "2026-11-10T09:00:00Z" } }],
      phasages: [], chantier_factures_reglements: [], chantier_projets: [], profero_projets: [],
      chantier_factures_client: [{ id: "f", chantier_id: "c1", progbat_type: "advance", montant_ttc: 100, date_facture: "2026-11-10", progbat_bill_id: 9, numero: "FA-1" }],
      utilisateurs: UTILISATEURS, relances_cycle_vie: [],
    };
    const lus = [];
    const from = (table) => {
      const q = { action: "select", valeurs: null, filtres: [], plage: null };
      const exec = () => {
        lus.push(table);
        const lignes = tables[table] || (tables[table] = []);
        if (q.action === "insert") { lignes.push({ ...q.valeurs }); return { data: { id: lignes.length }, error: null }; }
        const ok = lignes.filter((l) => q.filtres.every(([c, v]) => String(l[c]) === String(v)));
        if (q.action === "update") { ok.forEach((l) => Object.assign(l, q.valeurs)); return { data: ok, error: null }; }
        return { data: q.plage ? ok.slice(q.plage[0], q.plage[1] + 1) : ok, error: null };
      };
      const api = {
        select: () => api, eq: (c, v) => { q.filtres.push([c, v]); return api; }, in: () => api,
        match: (o) => { Object.entries(o).forEach(([c, v]) => q.filtres.push([c, v])); return api; },
        range: (a, b) => { q.plage = [a, b]; return api; },
        order: () => api,
        insert: (v) => { q.action = "insert"; q.valeurs = v; return api; },
        update: (v) => { q.action = "update"; q.valeurs = v; return api; },
        maybeSingle: async () => { const r = exec(); return { ...r, data: Array.isArray(r.data) ? (r.data[0] || null) : r.data }; },
        then: (ok, ko) => Promise.resolve(exec()).then(ok, ko),
      };
      return api;
    };
    return { from, lus, tables };
  };
  for (const v of [undefined, { actif: false, delai_jours: 7, responsables: RESP }]) {
    const db = base(v);
    let envois = 0;
    const r = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async () => { envois++; return { ok: true }; });
    assert.equal(envois, 0);
    assert.equal(r.actif, false);
    assert.deepEqual(db.lus, ["planning_config"], "rien d'autre n'est lu");
  }
  const db = base({ actif: true, delai_jours: 7, responsables: RESP });
  const envoyes = [];
  const r = await runRelancesCycleVie({}, db, { dateIso: JOUR }, async (req, to, subject) => { envoyes.push({ to, subject }); return { ok: true }; });
  assert.equal(r.envoyees, 2);
  const parObjet = Object.fromEntries(envoyes.map((e) => [/devis/.test(e.subject) ? "devis" : "acompte", e.to]));
  assert.deepEqual(parObjet, { devis: "devis@exemple.fr", acompte: "factu@exemple.fr" });
  assert.ok(db.tables.relances_cycle_vie.every((l) => l.destinataire !== "ca@exemple.fr"));
  // Sans responsable réglé : rien ne part, statut « impossible ».
  const db2 = base({ actif: true, delai_jours: 7 });
  let envois2 = 0;
  const r2 = await runRelancesCycleVie({}, db2, { dateIso: JOUR }, async () => { envois2++; return { ok: true }; });
  assert.equal(envois2, 0);
  assert.equal(r2.par_statut.impossible, 2);
});

await test("11. règle des 7 jours, TOUS types : envoi jeudi, nouvelle période lundi → déjà envoyée jusqu'au jeudi d'après", () => {
  // Exemple issu des tests, données fictives. Délai 7 jours ; la période 0
  // court du lundi 14/12/2026 au dimanche 20/12, la période 1 commence le
  // lundi 21/12. Premier envoi réel le jeudi 17/12 (milieu de période 0).
  const TOUS = ["devis", "acompte", "acompte_non_facture", "solde_non_emis", "solde_non_regle", "phasage"];
  for (const type of TOUS) {
    const famille = FAMILLE_PAR_TYPE_RELANCE[type];
    const responsable = responsableRelance({ famille, reglages: reglages(), utilisateurs: UTILISATEURS });
    // Phasage : première relance le délai AVANT le début → début le 21/12.
    const reference = type === "phasage" ? "2026-12-21" : "2026-12-07";
    const journal = [{ chantier_id: "c1", type, reference, periode: 0, statut: "envoyee", envoye_le: "2026-12-17T06:00:00Z" }];
    const dec = (todayISO, j = journal) => decisionRelance({ type, chantierId: "c1", reference, responsable, journal: j, reglages: reglages(), todayISO });
    assert.equal(dec("2026-12-17", []).statut, "a_envoyer", `${type} : due le jeudi 17/12 (période 0)`);
    assert.equal(dec("2026-12-21", []).periode, 1, `${type} : le lundi 21/12 ouvre la période 1`);
    const lendemain = dec("2026-12-18");
    assert.equal(lendemain.statut, "deja_envoyee", `${type} : même période`);
    assert.match(lendemain.raison, /déjà envoyée ; prochaine le 24\/12\/2026/, `${type} : la prochaine annoncée respecte les 7 jours`);
    for (const jour of ["2026-12-21", "2026-12-22", "2026-12-23"]) {
      const d = dec(jour);
      assert.equal(d.statut, "deja_envoyee", `${type} le ${jour} : moins de 7 jours après l'envoi du 17/12`);
      assert.match(d.raison, /Relance déjà envoyée le 17\/12\/2026 ; prochaine au plus tôt le 24\/12\/2026/);
      assert.equal(d.prochaineLe, "2026-12-24");
    }
    assert.equal(dec("2026-12-24").statut, "a_envoyer", `${type} : 7 jours plus tard, la période 1 part`);
    assert.equal(dec("2026-12-24").periode, 1);
    // Éteint : la règle des 7 jours passe avant (rien ne serait dû de toute façon).
    assert.equal(decisionRelance({ type, chantierId: "c1", reference, responsable, journal, reglages: lireReglagesRelances({ actif: false, responsables: RESP }), todayISO: "2026-12-21" }).statut, "deja_envoyee");
    // Autre chantier ou autre type : la règle ne s'applique pas.
    const autre = [{ ...journal[0], chantier_id: "c2" }, { ...journal[0], type: type === "devis" ? "acompte" : "devis" }];
    assert.equal(dec("2026-12-21", autre).statut, "a_envoyer", `${type} : la règle est par chantier ET par type`);
    // Envoi en échec : ne compte pas.
    assert.equal(dec("2026-12-21", [{ ...journal[0], statut: "echec" }]).statut, "a_envoyer", `${type} : un échec ne bloque pas`);
  }
});

console.log(`\n${n} vérifications des responsables de relances passées.`);
