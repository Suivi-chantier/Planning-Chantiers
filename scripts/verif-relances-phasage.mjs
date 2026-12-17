// Vérifie la tâche 3 du projet « relances-cycle-vie-responsables » : relance
// Phasage au responsable Phasage réglé dans Réglages → Relances.
//   - concernés : chantiers Planifié / En cours / En pause, non perdus, non
//     archivés ; à l'étude ou terminé → sans objet (raison affichée) ;
//   - référence = date de début du chantier = première date prévue du
//     phasage (même fonction que les alertes de la fiche sécurité) ;
//   - première relance le délai réglé AVANT cette date, puis chaque semaine,
//     y compris une fois le chantier commencé ;
//   - terminé = étape « Phasage créé » validée, par la MÊME évaluation que
//     la fiche chantier (evaluerEtape + etatPhasageMateriaux) ;
//   - date inconnue → « relance impossible : date de début du chantier
//     inconnue » (jamais une date de remplacement) ;
//   - date de début modifiée : jamais deux relances à moins de 7 jours ;
//   - e-mail dédié avec le lien vers la fiche chantier dans l'application ;
//   - aucune étape ajoutée au cycle de vie.
// Tâche 7 (décision de François du 17/12/2026, « prends le planning ») :
//   - date du phasage prioritaire ; sinon premier jour où le chantier est
//     posé au planning (case remplie au sens de la grille, celluleRemplie) ;
//   - le texte dit d'où vient la date (« début prévu au phasage le … » /
//     « premier jour au planning le … ») ;
//   - aucune des deux → « relance impossible », les deux raisons citées ;
//     planning non lu → « planning non lu », jamais « aucun jour » ;
//   - fiche chantier et tâche planifiée lisent la même source.
// Aucun réseau, aucune base, aucun e-mail : exemples issus des tests, données
// fictives (base simulée en mémoire pour la tâche planifiée).
//   node scripts/verif-relances-phasage.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  TYPES_RELANCE, FAMILLE_PAR_TYPE_RELANCE, LIBELLES_RELANCE, STATUTS_RELANCE_PHASAGE,
  lireReglagesRelances, responsableRelance, decisionRelance, referencePhasage, construireDossiersRelances,
  planifierRelances, contenuEmailRelance, lienRelance, lienFicheChantier, URL_APPLICATION_DEFAUT,
  premierJourPlanning, COLONNES_PLANNING_RELANCE_PHASAGE,
} from "../src/Renovation/relancesCycleVie.mjs";
import { CYCLE_VIE_PHASES, getEtape, evaluerEtape, etatPhasageMateriaux } from "../src/Renovation/cycleVie.mjs";
import { premiereDatePrevuePhasage } from "../src/Renovation/securiteAlertesPush.mjs";
import { lienProgbat } from "../src/Renovation/progbatLiens.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*(\/\/|--)/.test(l)).join("\n");
const require = createRequire(import.meta.url);

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// Exemple issu des tests, données fictives.
const UTILISATEURS = [
  { id: "d1", nom: "Devis Fictif", email: "devis@exemple.fr", actif: true, role: "admin" },
  { id: "f1", nom: "Factu Fictive", email: "factu@exemple.fr", actif: true, role: "admin" },
  { id: "p1", nom: "Phasage Fictif", email: "phasage@exemple.fr", actif: true, role: "admin" },
];
const RESP = { devis: "d1", facturation: "f1", phasage: "p1" };
const NOMS = { devis: "Devis Fictif", facturation: "Factu Fictive", phasage: "Phasage Fictif" };
const ACTIF = lireReglagesRelances({ actif: true, delai_jours: 7, responsables: RESP, responsables_noms: NOMS });
const ETEINT = lireReglagesRelances({ actif: false, delai_jours: 7, responsables: RESP, responsables_noms: NOMS });
const RESP_PH = responsableRelance({ type: "phasage", reglages: ACTIF, utilisateurs: UTILISATEURS });
const DEBUT = "2026-12-01";
// Phasage avec des heures mais sans matériaux (étape non validée), tâches datées.
const PH_SANS_MAT = { chantier_id: "c1", chantier_nom: "Chantier fictif", ouvrages: [
  { libelle: "Cloisons", taches: [{ date_prevue: "2026-12-03" }, { date_prevue: DEBUT }] },
  { libelle: "Peinture", taches: [{ date_prevue: "2026-12-10" }, { date_prevue: "" }] },
] };
const PH_AVEC_MAT = { ...PH_SANS_MAT, ouvrages: [{ ...PH_SANS_MAT.ouvrages[0], cout_materiaux: 120 }] };
const PH_SANS_DATE = { chantier_id: "c1", ouvrages: [{ libelle: "Cloisons", taches: [{ date_prevue: null }] }] };
const ch = (statut, extra = {}) => ({ id: "c1", nom: "Chantier fictif", statut, ...extra });
const dec = (ref, todayISO, extra = {}) => decisionRelance({
  type: "phasage", chantierId: "c1", reference: ref.reference, termine: ref.termine, impossible: ref.impossible,
  sansObjet: ref.sansObjet, libelleReference: ref.libelleReference, responsable: RESP_PH, reglages: ACTIF, todayISO, ...extra,
});

await test("1. type « phasage », famille Phasage, relance AVANT la référence ; aucune étape ajoutée au cycle", () => {
  assert.ok(TYPES_RELANCE.includes("phasage"));
  assert.equal(FAMILLE_PAR_TYPE_RELANCE.phasage, "phasage");
  const lib = LIBELLES_RELANCE.phasage;
  for (const k of ["objet", "etape", "reference", "depuis", "jusqua", "termine", "sansObjet", "titre"]) assert.ok(lib[k], `phasage.${k}`);
  assert.equal(lib.avant, true);
  assert.deepEqual([...STATUTS_RELANCE_PHASAGE], ["planifie", "en_cours", "en_pause"]);
  const prep = CYCLE_VIE_PHASES.find((p) => p.id === "cv_preparation").etapes.map((e) => e.id);
  assert.deepEqual(prep, ["visite_conducteur_ca", "plans_techniques", "phasage_cree", "planning_previsionnel", "visite_conducteur_chef", "fiche_securite", "preparation_finalisee"]);
  assert.deepEqual(getEtape("phasage_cree").relances, ["phasage"]);
});

await test("2. référence = première date prévue du phasage ; terminé = MÊME évaluation que la fiche", () => {
  const r = referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_MAT });
  assert.equal(r.reference, DEBUT);
  assert.equal(r.reference, premiereDatePrevuePhasage(PH_SANS_MAT.ouvrages), "même fonction que les alertes sécurité");
  assert.equal(r.termine, false);
  assert.equal(r.impossible, null);
  for (const ph of [null, PH_SANS_MAT, PH_AVEC_MAT, PH_SANS_DATE]) {
    const fiche = evaluerEtape(getEtape("phasage_cree"), { phasage: etatPhasageMateriaux(ph) });
    assert.equal(referencePhasage({ chantier: ch("en_cours"), phasage: ph }).termine, fiche.fait, "écran et relance disent la même chose");
  }
  assert.equal(referencePhasage({ chantier: ch("planifie"), phasage: PH_AVEC_MAT }).termine, true);
});

await test("3. concernés : Planifié / En cours / En pause ; à l'étude et terminé sans objet, avec la raison", () => {
  for (const s of ["planifie", "en_cours", "en_pause"]) assert.equal(referencePhasage({ chantier: ch(s), phasage: PH_SANS_MAT }).reference, DEBUT, s);
  const etude = referencePhasage({ chantier: ch("a_l_etude"), phasage: PH_SANS_MAT });
  assert.equal(etude.reference, null);
  assert.equal(etude.impossible, null);
  assert.match(etude.sansObjet, /devis n'est pas signé/);
  const d = dec(etude, "2026-11-30");
  assert.equal(d.statut, "sans_objet");
  assert.match(d.raison, /devis n'est pas signé/);
  assert.match(dec(referencePhasage({ chantier: ch("termine"), phasage: PH_SANS_MAT }), "2026-11-30").raison, /chantier terminé/);
});

await test("4. date de début inconnue → « relance impossible : date de début du chantier inconnue », jamais une date", () => {
  const sansPh = dec(referencePhasage({ chantier: ch("planifie"), phasage: null }), "2026-11-30");
  assert.equal(sansPh.statut, "impossible");
  assert.match(sansPh.raison, /^relance impossible : date de début du chantier inconnue — aucun phasage/);
  const sansDate = dec(referencePhasage({ chantier: ch("en_cours"), phasage: PH_SANS_DATE }), "2026-11-30");
  assert.equal(sansDate.statut, "impossible");
  assert.match(sansDate.raison, /date de début du chantier inconnue — aucune tâche du phasage n'a de date prévue/);
  // Phasage validé : terminé, même sans date.
  assert.equal(dec(referencePhasage({ chantier: ch("en_cours"), phasage: { ouvrages: [{ cout_materiaux: 5, taches: [] }] } }), "2026-11-30").statut, "terminee");
});

await test("5. calendrier : délai AVANT le début, puis chaque semaine, y compris chantier commencé", () => {
  const ref = referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_MAT });
  const att = dec(ref, "2026-11-20");
  assert.equal(att.statut, "en_attente");
  assert.equal(att.prochaineLe, "2026-11-24");
  assert.match(att.raison, /Première relance prévue le 24\/11\/2026 \(début prévu au phasage le 01\/12\/2026 − 7 jours\)/);
  const p0 = dec(ref, "2026-11-24");
  assert.equal(p0.statut, "a_envoyer");
  assert.equal(p0.periode, 0);
  assert.equal(p0.destinataire, "phasage@exemple.fr");
  assert.equal(p0.destinataireNom, "Phasage Fictif");
  assert.match(p0.raison, /phasage pas encore créé, début prévu au phasage le 01\/12\/2026/);
  assert.equal(dec(ref, "2026-12-01").periode, 1, "jour du début : 2e relance");
  const apres = dec(ref, "2026-12-17");
  assert.equal(apres.statut, "a_envoyer", "chantier commencé : on continue");
  assert.equal(apres.periode, 3);
  assert.equal(dec(ref, "2026-11-24", { reglages: ETEINT }).statut, "desactivee");
  assert.equal(dec(ref, "2026-11-24", { perdu: true }).statut, "perdu");
  // Délai réglé : 14 jours → première relance 14 jours avant.
  const reg14 = lireReglagesRelances({ actif: true, delai_jours: 14, responsables: RESP });
  assert.equal(dec(ref, "2026-11-16", { reglages: reg14 }).statut, "en_attente");
  assert.equal(dec(ref, "2026-11-17", { reglages: reg14 }).statut, "a_envoyer");
});

await test("6. anti-doublon : même semaine = déjà envoyée ; date de début modifiée = jamais deux relances à moins de 7 jours", () => {
  const ref = referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_MAT });
  const journal = [{ chantier_id: "c1", type: "phasage", reference: DEBUT, periode: 0, statut: "envoyee", envoye_le: "2026-11-24T07:00:00Z" }];
  assert.equal(dec(ref, "2026-11-26", { journal }).statut, "deja_envoyee");
  // Le début glisse au 02/12 : nouvelle référence, mais une relance est partie il y a 2 jours.
  const glisse = { ...ref, reference: "2026-12-02" };
  const d = dec(glisse, "2026-11-26", { journal });
  assert.equal(d.statut, "deja_envoyee");
  assert.match(d.raison, /déjà envoyée le 24\/11\/2026 ; prochaine au plus tôt le 01\/12\/2026/);
  assert.equal(dec(glisse, "2026-12-01", { journal }).statut, "a_envoyer", "7 jours plus tard : la série de la nouvelle date reprend");
  // Une relance « echec » ne compte pas comme envoyée.
  assert.equal(dec(glisse, "2026-11-26", { journal: [{ ...journal[0], statut: "echec" }] }).statut, "a_envoyer");
});

await test("7. responsable Phasage : personne réglée → impossible, visible ; la fiche affiche la relance sur « Phasage créé »", () => {
  const ref = referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_MAT });
  const sans = dec(ref, "2026-11-24", { responsable: responsableRelance({ type: "phasage", reglages: lireReglagesRelances({ actif: true }) , utilisateurs: UTILISATEURS }) });
  assert.equal(sans.statut, "impossible");
  assert.match(sans.raison, /aucun responsable Phasage réglé/);
  const etape = getEtape("phasage_cree");
  const ctx = { phasage: etatPhasageMateriaux(PH_SANS_MAT) };
  const nu = evaluerEtape(etape, ctx);
  const avec = evaluerEtape(etape, { ...ctx, relances: { phasage: dec(ref, "2026-11-24") } });
  assert.equal(avec.fait, nu.fait, "la validation de l'étape ne change pas");
  assert.ok(avec.raison.startsWith(nu.raison));
  assert.match(avec.raison, /Relance phasage : → Phasage Fictif \(responsable Phasage\)/);
  const imp = evaluerEtape(etape, { ...ctx, relances: { phasage: dec(referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_DATE }), "2026-11-24") } });
  assert.equal(imp.relance.statut, "impossible", "signalement orange sur la fiche");
  assert.match(imp.raison, /relance impossible : date de début du chantier inconnue/);
});

await test("8. dossiers et plan : phasage attribué comme sur la fiche, archivé exclu, perdu sans relance", () => {
  const dossiers = construireDossiersRelances({
    chantiers: [ch("planifie"), { id: "c2", nom: "Archivé", statut: "planifie", archive_le: "2026-10-01" }, { id: "c3", nom: "Perdu", statut: "perdu" }],
    phasages: [PH_SANS_MAT, { chantier_id: "c2", ouvrages: PH_SANS_MAT.ouvrages }, { chantier_id: "c3", ouvrages: PH_SANS_MAT.ouvrages }],
    utilisateurs: UTILISATEURS,
  });
  assert.deepEqual(dossiers.map((d) => d.chantierId), ["c1", "c3"]);
  assert.equal(dossiers[0].phasage.reference, DEBUT);
  const plan = planifierRelances({ dossiers, reglages: ACTIF, todayISO: "2026-11-24", utilisateurs: UTILISATEURS });
  const ph = plan.aEnvoyer.filter((r) => r.type === "phasage");
  assert.deepEqual(ph.map((r) => [r.chantierId, r.destinataire, r.reference, r.periode]), [["c1", "phasage@exemple.fr", DEBUT, 0]]);
  assert.equal(plan.decisions.find((d) => d.chantierId === "c3" && d.type === "phasage").statut, "perdu");
  assert.equal(planifierRelances({ dossiers, reglages: ETEINT, todayISO: "2026-11-24", utilisateurs: UTILISATEURS }).aEnvoyer.length, 0, "éteint : rien ne part");
});

await test("9. e-mail dédié, lien vers la fiche chantier dans l'application (pas ProGBat)", () => {
  const [d] = construireDossiersRelances({ chantiers: [ch("planifie")], phasages: [PH_SANS_MAT] });
  const lien = lienRelance({ type: "phasage", dossier: d, lienProgbat });
  assert.equal(lien.url, `${URL_APPLICATION_DEFAUT}/?page=chantiers&chantier=c1`);
  assert.equal(lienRelance({ type: "phasage", dossier: d, lienProgbat, urlApplication: "https://exemple.fr/" }).url, "https://exemple.fr/?page=chantiers&chantier=c1");
  assert.equal(lienFicheChantier(null).url, URL_APPLICATION_DEFAUT);
  const avant = contenuEmailRelance({ type: "phasage", dossier: d, periode: 0, lien, delaiJours: 7, todayISO: "2026-11-24" });
  assert.equal(avant.subject, "Relance phasage pas encore créé — Chantier fictif");
  assert.match(avant.html, /Le chantier fictif|Chantier fictif/);
  assert.match(avant.html, /commence le <strong>01\/12\/2026<\/strong> \(dans 7 jours\)/);
  assert.match(avant.html, /Phasage incomplet/);
  assert.match(avant.html, /responsable Phasage/);
  assert.match(avant.html, /première relance 7 jours avant le début du chantier/);
  assert.match(avant.html, /Ouvrir la fiche chantier dans Profero/);
  assert.ok(!/ProGBat/.test(avant.html), "aucune mention ProGBat");
  const apres = contenuEmailRelance({ type: "phasage", dossier: d, periode: 2, lien, todayISO: "2026-12-10" });
  assert.match(apres.html, /a commencé le <strong>01\/12\/2026<\/strong> \(il y a 9 jours\)/);
  // Les autres relances gardent ProGBat.
  assert.match(contenuEmailRelance({ type: "devis", dossier: { devis: { reference: "2026-11-01" } }, lien: lienProgbat("devis", 1), todayISO: "2026-11-20" }).html, /PROFERO RENOVATION/);
});

await test("10. tâche planifiée (base simulée) : e-mail au responsable Phasage, une seule fois", async () => {
  const { runRelancesCycleVie } = require("../api/_cron/cron-relances-cycle-vie.js");
  const tables = {
    planning_config: [{ key: "relances_cycle_vie", value: { actif: true, delai_jours: 7, responsables: RESP, responsables_noms: NOMS } }],
    chantiers: [ch("planifie", { operation_id: "op" })], operations: [{ id: "op", nom: "Opération fictive" }],
    chantier_cycle_vie: [], phasages: [{ id: "ph1", ...PH_SANS_MAT }], chantier_factures_client: [], chantier_factures_reglements: [],
    chantier_projets: [], profero_projets: [], utilisateurs: UTILISATEURS, relances_cycle_vie: [],
  };
  const colonnes = {};
  const from = (table) => {
    const q = { action: "select", valeurs: null, filtres: [], plage: null };
    const exec = () => {
      const lignes = tables[table] || (tables[table] = []);
      if (q.action === "insert") {
        if (table === "relances_cycle_vie" && lignes.some((l) => l.chantier_id === q.valeurs.chantier_id && l.type === q.valeurs.type && l.reference === q.valeurs.reference && Number(l.periode) === Number(q.valeurs.periode))) {
          return { data: null, error: { code: "23505", message: "doublon" } };
        }
        lignes.push({ ...q.valeurs, envoye_le: "2026-11-24T07:00:00Z" }); return { data: { id: lignes.length }, error: null };
      }
      const ok = lignes.filter((l) => q.filtres.every(([c, v]) => String(l[c]) === String(v)));
      if (q.action === "update") { ok.forEach((l) => Object.assign(l, q.valeurs)); return { data: ok, error: null }; }
      return { data: q.plage ? ok.slice(q.plage[0], q.plage[1] + 1) : ok, error: null };
    };
    const api = {
      select: (c) => { if (c && q.action === "select") colonnes[table] = c; return api; },
      eq: (c, v) => { q.filtres.push([c, v]); return api; }, in: () => api,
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
  const db = { from };
  const envoyes = [];
  const envoyer = async (req, to, subject, html) => { envoyes.push({ to, subject, html }); return { ok: true }; };
  const r = await runRelancesCycleVie({}, db, { dateIso: "2026-11-24" }, envoyer);
  assert.match(colonnes.phasages, /ouvrages/);
  assert.match(colonnes.phasages, /chantier_nom/);
  assert.equal(r.envoyees, 1);
  assert.equal(envoyes[0].to, "phasage@exemple.fr");
  assert.match(envoyes[0].subject, /Relance phasage pas encore créé — Opération fictive › Chantier fictif/);
  assert.match(envoyes[0].html, /\?page=chantiers&amp;chantier=c1/);
  assert.deepEqual(tables.relances_cycle_vie.map((l) => [l.type, l.reference, l.periode, l.statut]), [["phasage", DEBUT, 0, "envoyee"]]);
  await runRelancesCycleVie({}, db, { dateIso: "2026-11-25" }, envoyer);
  assert.equal(envoyes.length, 1, "le lendemain : rien de plus");
});

await test("11. branchements : fiche chantier, Réglages, tâche planifiée (23514 toléré), migration (contrainte élargie seulement), journal des MAJ", () => {
  const page = sansCommentaires(lire("src/Renovation/PageChantiers.jsx"));
  assert.match(page, /phasage: referencePhasage\(\{ chantier: selectedChantier, phasage: selectedPhasage \|\| null, cellulesPlanning: cvD\.charge \? \(cvD\.cellulesPlanning \?\? null\) : null \}\)/);
  assert.match(page, /libelleReference: refsRelances\[type\]\.libelleReference/);
  assert.match(page, /sansObjet: refsRelances\[type\]\.sansObjet/);
  const reg = lire("src/Renovation/ReglagesRelancesAdmin.jsx");
  assert.ok(!/prochaine mise à jour/.test(reg), "plus de « arrive dans une prochaine mise à jour »");
  assert.match(reg, /avant<\/strong> la date de début du chantier/);
  const cron = sansCommentaires(lire("api/_cron/cron-relances-cycle-vie.js"));
  assert.match(cron, /"23514"/);
  assert.match(cron, /APP_BASE_URL/);
  const nom = readdirSync(join(racine, "supabase/migrations")).find((f) => /_relances_cycle_vie_type_phasage\.sql$/.test(f));
  assert.ok(nom, "migration versionnée");
  const sql = sansCommentaires(lire(`supabase/migrations/${nom}`)).toLowerCase();
  for (const t of TYPES_RELANCE) assert.ok(sql.includes(`'${t}'`), `${t} accepté par la base`);
  assert.ok(!/create table|create policy|grant|security definer|delete from|update public|truncate|drop table|drop policy/.test(sql), "contrainte élargie, rien d'autre");
  assert.equal((sql.match(/drop constraint/g) || []).length, 1);
  assert.match(sql, /drop constraint if exists relances_cycle_vie_type_valide/);
  assert.match(lire("src/Renovation/journalMaj.js"), /Relance Phasage/);
});

// ─── Tâche 7 : repli sur le planning (exemples issus des tests, données fictives) ───
// Semaine 2026-W49 : lundi 30/11/2026 ; W50 : lundi 07/12/2026.
const CASES = [
  { chantier_id: "c1", week_id: "2026-W50", jour: "Mercredi", ouvriers: ["Ouvrier fictif"] },
  { chantier_id: "c1", week_id: "2026-W49", jour: "Jeudi", planifie: "Démolition" },
  { chantier_id: "c1", week_id: "2026-W49", jour: "Lundi", ouvriers: [], taches: [], planifie: "", reel: "" }, // case vide : ignorée
  { chantier_id: "c1", week_id: "2026-W99", jour: "Lundi", ouvriers: ["Ouvrier fictif"] }, // semaine illisible : ignorée
];

await test("12. premier jour au planning : cases remplies seulement (même définition que la grille), date de la semaine + jour", () => {
  assert.equal(premierJourPlanning(CASES), "2026-12-03");
  assert.equal(premierJourPlanning([{ week_id: "2026-W49", jour: "Mardi", vehicules: ["Camion fictif"] }]), "2026-12-01");
  assert.equal(premierJourPlanning([{ week_id: "2026-W49", jour: "Mardi", reel: "fait" }]), "2026-12-01");
  assert.equal(premierJourPlanning([CASES[2]]), null, "case vide : pas un jour de chantier");
  assert.equal(premierJourPlanning([]), null);
  assert.equal(premierJourPlanning(null), null);
  for (const c of ["week_id", "jour", "planifie", "reel", "ouvriers", "vehicules", "chantier_id"]) assert.ok(COLONNES_PLANNING_RELANCE_PHASAGE.includes(c), c);
});

await test("13. date du phasage prioritaire ; sinon premier jour au planning ; le texte dit d'où vient la date", () => {
  // Phasage daté : sa date l'emporte, même si le planning commence avant.
  const avecPh = referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_MAT, cellulesPlanning: [{ week_id: "2026-W48", jour: "Lundi", ouvriers: ["x"] }] });
  assert.equal(avecPh.reference, DEBUT);
  assert.equal(avecPh.source, "phasage");
  assert.equal(avecPh.libelleReference, "début prévu au phasage");
  assert.equal(avecPh.debutPlanning, "2026-11-23");
  // Phasage sans date : premier jour au planning.
  const repli = referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_DATE, cellulesPlanning: CASES });
  assert.equal(repli.reference, "2026-12-03");
  assert.equal(repli.source, "planning");
  assert.equal(repli.impossible, null);
  const att = dec(repli, "2026-11-20");
  assert.equal(att.statut, "en_attente");
  assert.match(att.raison, /Première relance prévue le 26\/11\/2026 \(premier jour au planning le 03\/12\/2026 − 7 jours\)/);
  assert.match(dec(repli, "2026-11-26").raison, /phasage pas encore créé, premier jour au planning le 03\/12\/2026/);
  // Aucun phasage du tout : le planning suffit aussi.
  assert.equal(referencePhasage({ chantier: ch("en_cours"), phasage: null, cellulesPlanning: CASES }).reference, "2026-12-03");
  // Premier jour passé (chantier commencé) : relance chaque semaine.
  const commence = dec(repli, "2026-12-17");
  assert.equal(commence.statut, "a_envoyer");
  assert.equal(commence.periode, 3);
  // Étude / terminé : toujours sans objet, même posé au planning.
  assert.equal(dec(referencePhasage({ chantier: ch("a_l_etude"), phasage: PH_SANS_DATE, cellulesPlanning: CASES }), "2026-12-17").statut, "sans_objet");
  assert.equal(dec(referencePhasage({ chantier: ch("termine"), phasage: PH_SANS_DATE, cellulesPlanning: CASES }), "2026-12-17").statut, "sans_objet");
  // E-mail : la source est dite.
  const [d] = construireDossiersRelances({ chantiers: [ch("planifie")], phasages: [PH_SANS_DATE], cellulesPlanning: CASES });
  assert.equal(d.phasage.source, "planning");
  const lien = lienRelance({ type: "phasage", dossier: d, lienProgbat });
  assert.match(contenuEmailRelance({ type: "phasage", dossier: d, periode: 0, lien, todayISO: "2026-11-26" }).html, /premier jour posé au planning ; aucune date prévue au phasage/);
  const [dPh] = construireDossiersRelances({ chantiers: [ch("planifie")], phasages: [PH_SANS_MAT], cellulesPlanning: CASES });
  assert.match(contenuEmailRelance({ type: "phasage", dossier: dPh, periode: 0, lien, todayISO: "2026-11-24" }).html, /première date prévue au phasage/);
});

await test("14. aucune des deux dates → impossible, les deux raisons ; planning non lu ≠ aucun jour", () => {
  const vide = dec(referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_DATE, cellulesPlanning: [CASES[2]] }), "2026-11-30");
  assert.equal(vide.statut, "impossible");
  assert.match(vide.raison, /^relance impossible : date de début du chantier inconnue — aucune tâche du phasage n'a de date prévue, et le chantier n'est posé sur aucun jour du planning\.$/);
  const sansPh = dec(referencePhasage({ chantier: ch("planifie"), phasage: null, cellulesPlanning: [] }), "2026-11-30");
  assert.match(sansPh.raison, /aucun phasage n'est lié à ce chantier, et le chantier n'est posé sur aucun jour du planning/);
  const nonLu = dec(referencePhasage({ chantier: ch("planifie"), phasage: PH_SANS_DATE, cellulesPlanning: null }), "2026-11-30");
  assert.equal(nonLu.statut, "impossible");
  assert.match(nonLu.raison, /le planning du chantier n'a pas pu être lu/);
  // Dossiers sans planning fourni : « non lu » pour tous, jamais « aucun jour ».
  const [d] = construireDossiersRelances({ chantiers: [ch("planifie")], phasages: [PH_SANS_DATE] });
  assert.match(d.phasage.impossible, /n'a pas pu être lu/);
  // Planning fourni : chaque chantier ne voit que SES cases.
  const ds = construireDossiersRelances({ chantiers: [ch("planifie"), { id: "c2", nom: "Autre fictif", statut: "planifie" }], phasages: [PH_SANS_DATE], cellulesPlanning: CASES });
  assert.equal(ds.find((x) => x.chantierId === "c1").phasage.reference, "2026-12-03");
  assert.match(ds.find((x) => x.chantierId === "c2").phasage.impossible, /aucun jour du planning/);
});

await test("15. même source pour la fiche et la tâche planifiée", () => {
  const page = sansCommentaires(lire("src/Renovation/PageChantiers.jsx"));
  assert.match(page, /from\("planning_cells"\)\.select\(COLONNES_PLANNING_RELANCE_PHASAGE\)\.eq\("chantier_id", cvCleChantier\)/, "fiche : cases du seul chantier affiché");
  assert.match(page, /cellulesPlanning: plCases\?\.error \? null/);
  const cron = sansCommentaires(lire("api/_cron/cron-relances-cycle-vie.js"));
  assert.match(cron, /"planning_cells", `id, \$\{R\.COLONNES_PLANNING_RELANCE_PHASAGE\}`, "id"\)/);
  assert.match(cron, /construireDossiersRelances\(\{[^}]*cellulesPlanning/);
  const mod = sansCommentaires(lire("src/Renovation/relancesCycleVie.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(\)/.test(mod), "module pur");
  assert.match(lire("src/Renovation/ReglagesRelancesAdmin.jsx"), /premier jour où le chantier est posé au planning/);
  assert.match(lire("src/Renovation/journalMaj.js"), /premier jour au planning/);
});

await test("16. tâche planifiée (base simulée) : phasage sans date, chantier posé au planning → e-mail", async () => {
  const { runRelancesCycleVie } = require("../api/_cron/cron-relances-cycle-vie.js");
  const tables = {
    planning_config: [{ key: "relances_cycle_vie", value: { actif: true, delai_jours: 7, responsables: RESP, responsables_noms: NOMS } }],
    chantiers: [ch("planifie", { operation_id: "op" })], operations: [{ id: "op", nom: "Opération fictive" }],
    chantier_cycle_vie: [], phasages: [{ id: "ph1", ...PH_SANS_DATE }], chantier_factures_client: [], chantier_factures_reglements: [],
    chantier_projets: [], profero_projets: [], utilisateurs: UTILISATEURS, relances_cycle_vie: [],
    planning_cells: CASES.map((c, i) => ({ id: `pc${i}`, ...c })),
  };
  const lu = {};
  const from = (table) => {
    const q = { action: "select", valeurs: null, plage: null };
    const exec = () => {
      const lignes = tables[table] || (tables[table] = []);
      if (q.action === "insert") { lignes.push({ ...q.valeurs, envoye_le: "2026-11-26T07:00:00Z" }); return { data: { id: lignes.length }, error: null }; }
      if (q.action === "update") return { data: [], error: null };
      lu[table] = true;
      return { data: q.plage ? lignes.slice(q.plage[0], q.plage[1] + 1) : lignes, error: null };
    };
    const api = {
      select: () => api, eq: () => api, in: () => api, match: () => api, order: () => api,
      range: (a, b) => { q.plage = [a, b]; return api; },
      insert: (v) => { q.action = "insert"; q.valeurs = v; return api; },
      update: (v) => { q.action = "update"; q.valeurs = v; return api; },
      maybeSingle: async () => { const r = exec(); return { ...r, data: Array.isArray(r.data) ? (r.data.find((l) => l.key === "relances_cycle_vie") || null) : r.data }; },
      then: (ok, ko) => Promise.resolve(exec()).then(ok, ko),
    };
    return api;
  };
  const envoyes = [];
  const r = await runRelancesCycleVie({}, { from }, { dateIso: "2026-11-26" }, async (req, to, subject, html) => { envoyes.push({ to, html }); return { ok: true }; });
  assert.ok(lu.planning_cells, "planning lu");
  assert.equal(r.envoyees, 1);
  assert.equal(envoyes[0].to, "phasage@exemple.fr");
  assert.match(envoyes[0].html, /premier jour posé au planning/);
  assert.deepEqual(tables.relances_cycle_vie.map((l) => [l.type, l.reference, l.periode]), [["phasage", "2026-12-03", 0]]);
});

console.log(`\n${n} vérifications de la relance Phasage passées (exemples issus des tests, données fictives).`);
