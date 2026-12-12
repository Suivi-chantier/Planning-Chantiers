// ─────────────────────────────────────────────────────────────────────────────
// verif-progbat-devis — lecture seule des devis ProGBat, tâche 1a-bis du
// tableau d'avancement des situations (docs/projets/tableau-avancement-situations.md).
//
//   1. Module pur progbatDevis.mjs (ni Supabase, ni horloge, ni réseau) + façade.
//   2. Transformation d'un devis ProGBat en ligne de progbat_devis : code,
//      libellé, affaire / chantier ProGBat, montants, statut, dates ; 0 → null,
//      montant absent → null (jamais 0), aucune coordonnée reprise.
//   3. Principal / avenant d'après le libellé, avec son motif.
//   4. Lecture paginée : complète, incomplète (erreur de page, garde), refus
//      en première page ; aucun devis marqué absent sur une lecture incomplète.
//   5. Exécution : upsert par paquets, marquage des absents, erreurs comptées.
//   6. Rattachement au chantier de l'application (yard, puis affaire).
//   7. Edge Function : GET uniquement ; copie serveur à jour ; migration
//      additive avec profero_collaborateurs_seulement ; workflow branché.
//
// Toutes les données ci-dessous sont fictives (exemple issu des tests,
// données fictives) : aucun devis, client ni montant réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as D from "../src/Renovation/progbatDevis.mjs";
import { verifierCopies, CIBLES } from "./sync-progbat-edge-lib.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*(\/\/|--)/.test(l)).join("\n");

let echecs = 0;
const test = async (nom, fn) => {
  try { await fn(); console.log(`  ok  ${nom}`); } catch (e) { echecs++; console.error(`  ÉCHEC  ${nom}\n        ${e.message}`); }
};
const MAINTENANT = "2030-01-15T10:00:00.000Z";

// Devis fictif au format de GET /company/quotes.
const devisFictif = (o = {}) => ({
  id: 7001, code: "D-300001", object: "Rénovation appartement fictif",
  businessId: 901, businessLabel: "AFFAIRE FICTIVE", yardId: 902, yardLabel: "CHANTIER FICTIF",
  thirdId: 903, clientName: "CLIENT FICTIF", clientBusinessName: "",
  clientAddress: "1 rue Imaginaire", clientCity: "Nulle-Part", clientSiret: "00000000000000",
  dealNetTotal: 12345.678, dealTaxes: 1234.57, dealAtiTotal: 13580.25,
  status: 1, statusDate: "2030-01-02T00:00:00+01:00", documentDate: "2029-12-20", validityDate: "2030-01-20",
  revisionNumber: null, workStatus: 0,
  ...o,
});

console.log("verif-progbat-devis (exemple issu des tests, données fictives)");

await test("1. module pur + façade", () => {
  const src = sansCommentaires(lire("src/Renovation/progbatDevis.mjs"));
  assert.ok(!/\bimport\b/.test(src), "aucun import : module autonome, copiable seul");
  for (const interdit of [/createClient/, /\.from\(/, /\bfetch\s*\(/, /new Date\(\s*\)/, /Date\.now/, /process\./, /Deno\./]) assert.ok(!interdit.test(src), `interdit dans le module pur : ${interdit}`);
  assert.match(lire("src/Renovation/progbatDevis.js"), /export \* from "\.\/progbatDevis\.mjs"/);
});

await test("2. un devis ProGBat → une ligne de progbat_devis", () => {
  const r = D.normaliserDevis(devisFictif(), { maintenant: MAINTENANT });
  assert.equal(r.ok, true);
  const l = r.ligne;
  assert.equal(l.progbat_quote_id, 7001);
  assert.equal(l.code, "D-300001");
  assert.equal(l.objet, "Rénovation appartement fictif");
  assert.equal(l.progbat_business_id, 901);
  assert.equal(l.affaire_libelle, "AFFAIRE FICTIVE");
  assert.equal(l.progbat_yard_id, 902);
  assert.equal(l.client_nom, "CLIENT FICTIF");
  assert.equal(l.montant_ht, 12345.68, "arrondi au centime");
  assert.equal(l.montant_ttc, 13580.25);
  assert.equal(l.statut, 1);
  assert.equal(l.statut_le, "2030-01-02");
  assert.equal(l.date_document, "2029-12-20");
  assert.equal(l.revision_numero, null);
  assert.equal(l.present_dans_progbat, true);
  assert.equal(l.lu_le, MAINTENANT);
  assert.deepEqual(Object.keys(l).sort(), [...D.CHAMPS_ECRITS_DEVIS].sort(), "exactement les colonnes de la liste blanche");
  const texte = JSON.stringify(l);
  for (const perso of ["rue Imaginaire", "Nulle-Part", "00000000000000"]) assert.ok(!texte.includes(perso), `coordonnée non reprise : ${perso}`);
  assert.ok(D.estSigne(l));
});

await test("2b. valeurs absentes : null, jamais 0 ; refus explicites", () => {
  const l = D.normaliserDevis(devisFictif({ businessId: 0, yardId: 0, dealNetTotal: null, statusDate: "", clientBusinessName: "SCI FICTIVE" }), { maintenant: MAINTENANT }).ligne;
  assert.equal(l.progbat_business_id, null, "affaire 0 = aucune");
  assert.equal(l.progbat_yard_id, null, "chantier 0 = aucun");
  assert.equal(l.montant_ht, null, "montant absent ≠ 0");
  assert.equal(l.statut_le, null);
  assert.equal(l.client_nom, "SCI FICTIVE", "raison sociale prioritaire");
  assert.equal(D.normaliserDevis(devisFictif({ id: 0 })).ok, false);
  assert.equal(D.normaliserDevis(devisFictif({ code: " " })).ok, false);
  assert.equal(D.normaliserDevis(null).ok, false);
  assert.equal(D.dateJour("2030-02-30"), null, "date impossible refusée");
  assert.equal(D.dateJour("1970-01-01T00:00:00+01:00"), null, "date zéro de ProGBat = absente, jamais 01/01/1970");
  assert.equal(D.normaliserDevis(devisFictif({ statusDate: "1970-01-01" })).ligne.statut_le, null);
});

await test("3. principal / avenant d'après le libellé, motif enregistré", () => {
  for (const objet of ["AVENANT n°1 - faux plafond", "Avenant cuisine", "Travaux supplémentaires salle de bain", "TS 2 électricité", "Lot 3 - TS"]) {
    const n = D.natureDevis(objet);
    assert.equal(n.nature, "avenant", objet);
    assert.match(n.motif, /^Avenant : le libellé du devis contient/);
  }
  for (const objet of ["Rénovation complète T3", "Lots 1 à 4", "Appartements", "Électricité"]) {
    const n = D.natureDevis(objet);
    assert.equal(n.nature, "principal", objet);
    assert.match(n.motif, /aucune mention d'avenant/);
  }
  assert.match(D.natureDevis("").motif, /Principal par défaut : devis sans libellé/);
});

await test("3b. avenant par la date sur le même chantier ProGBat (règle 2)", () => {
  const l = (id, o) => D.normaliserDevis(devisFictif({ id, code: `D-30000${id}`, yardId: 902, ...o }), { maintenant: MAINTENANT }).ligne;
  const lignes = [
    l(1, { documentDate: "2030-01-10", object: "Lot 1 fictif" }),
    l(2, { documentDate: "2030-01-10", object: "Lot 2 fictif" }),
    l(3, { documentDate: "2030-03-01", object: "Modification sol fictive" }),
    l(4, { documentDate: "2030-04-01", object: "Re-chiffrage fictif", status: 2 }),
    l(5, { documentDate: "2030-05-01", object: "En attente fictif", status: 6 }),
    l(6, { documentDate: "2029-12-01", object: "Brouillon antérieur fictif", status: 0 }),
    l(7, { documentDate: "2030-01-10", object: "Avenant fictif" }),
    l(8, { documentDate: "2030-06-01", object: "Autre chantier fictif", yardId: 999 }),
  ];
  const q = new Map(D.qualifierNatures(lignes).map((x) => [x.progbat_quote_id, x]));
  assert.equal(q.get(1).nature, "principal", "premier devis accepté");
  assert.equal(q.get(2).nature, "principal", "même date que le premier : lots signés ensemble");
  assert.equal(q.get(3).nature, "avenant");
  assert.match(q.get(3).nature_motif, /après le premier devis accepté du même chantier ProGBat \(D-300001 du 10\/01\/2030\)/);
  assert.equal(q.get(4).nature, "principal", "refusé : jamais avenant par la date");
  assert.equal(q.get(5).nature, "avenant", "en attente, postérieur");
  assert.equal(q.get(6).nature, "principal", "antérieur au premier accepté");
  assert.equal(q.get(7).nature, "avenant", "le libellé prime");
  assert.match(q.get(7).nature_motif, /libellé du devis contient « avenant »/);
  assert.equal(q.get(8).nature, "principal", "autre chantier ProGBat");
  assert.equal(lignes[2].nature, "principal", "lignes reçues non modifiées");
  const plan = D.planifierDevis({ elements: [devisFictif({ id: 1, documentDate: "2030-01-01" }), devisFictif({ id: 2, documentDate: "2030-02-01" })], complet: true });
  assert.deepEqual(plan.lignes.map((x) => x.nature), ["principal", "avenant"], "le plan applique la règle 2");
});

const progbatPages = (pages, total = null) => {
  const appels = [];
  return {
    appels,
    lirePage: async ({ limit, offset }) => {
      appels.push({ limit, offset });
      const p = pages[offset / limit];
      if (p === undefined) return { ok: true, status: 200, data: [], total };
      if (p instanceof Error) return { ok: false, status: 503, message: "indisponible" };
      return { ok: true, status: 200, data: p, total };
    },
  };
};
const lot = (debut, n) => Array.from({ length: n }, (_, i) => devisFictif({ id: debut + i, code: `D-30${String(debut + i).padStart(4, "0")}` }));

await test("4. lecture paginée : complète, incomplète, refusée", async () => {
  const c = await D.lireTousLesDevis({ progbat: progbatPages([lot(1, 2), lot(3, 1)], 3), pageSize: 2 });
  assert.equal(c.ok, true); assert.equal(c.complet, true); assert.equal(c.elements.length, 3); assert.equal(c.pages, 2);
  const i = await D.lireTousLesDevis({ progbat: progbatPages([lot(1, 2), new Error()]), pageSize: 2 });
  assert.equal(i.ok, true); assert.equal(i.complet, false); assert.match(i.motif, /page 2 en erreur/);
  const g = await D.lireTousLesDevis({ progbat: progbatPages([lot(1, 2), lot(3, 2), lot(5, 2)]), pageSize: 2, maxPages: 2 });
  assert.equal(g.complet, false); assert.match(g.motif, /garde de 2 pages/);
  const t = await D.lireTousLesDevis({ progbat: progbatPages([lot(1, 1)], 5), pageSize: 2 });
  assert.equal(t.complet, false, "moins que le total annoncé");
  const r = await D.lireTousLesDevis({ progbat: progbatPages([new Error()]), pageSize: 2 });
  assert.equal(r.ok, false); assert.equal(r.status, 503);
});

await test("4b. aucun devis marqué absent si la lecture est incomplète", () => {
  const existants = [{ progbat_quote_id: 1, present_dans_progbat: true }, { progbat_quote_id: 99, present_dans_progbat: true }, { progbat_quote_id: 98, present_dans_progbat: false }];
  assert.deepEqual(D.planifierDevis({ elements: lot(1, 1), complet: false, existants }).absents, []);
  assert.deepEqual(D.planifierDevis({ elements: lot(1, 1), complet: true, existants }).absents, [99], "déjà absent : pas réécrit");
  const doublon = D.planifierDevis({ elements: [...lot(1, 1), ...lot(1, 1), devisFictif({ id: "x" })], complet: true });
  assert.equal(doublon.lignes.length, 1, "doublon de pagination : une ligne");
  assert.equal(doublon.refus.length, 1);
});

const depotFictif = ({ existants = [], echecEnregistrement = false } = {}) => {
  const ecrits = [], absents = [];
  return {
    ecrits, absents,
    chargerExistants: async () => existants,
    enregistrer: async (l) => { if (echecEnregistrement) return { ok: false, erreur: "refus fictif" }; ecrits.push(...l); return { ok: true, n: l.length }; },
    marquerAbsents: async (ids) => { absents.push(...ids); return { ok: true, n: ids.length }; },
  };
};

await test("5. exécution : upsert par paquets, absents, rapport", async () => {
  const depot = depotFictif({ existants: [{ progbat_quote_id: 500, present_dans_progbat: true }] });
  const progbat = progbatPages([lot(1, 3), lot(4, 2)], 5);
  const r = await D.executerLectureDevis({ depot, progbat, maintenant: MAINTENANT, pageSize: 3, lot: 2 });
  assert.equal(r.ok, true);
  assert.equal(r.recus, 5); assert.equal(r.enregistres, 5); assert.equal(r.marques_absents, 1);
  assert.deepEqual(depot.absents, [500]);
  assert.equal(r.ecritures.progbat, 0, "aucune écriture ProGBat");
  assert.equal(r.ecritures.supabase, 6);
  assert.ok(progbat.appels.every((a) => a.limit === 3));
  const e = await D.executerLectureDevis({ depot: depotFictif({ echecEnregistrement: true }), progbat: progbatPages([lot(1, 1)], 1), maintenant: MAINTENANT });
  assert.equal(e.ok, false); assert.equal(e.enregistres, 0); assert.match(e.erreurs[0], /refus fictif/);
  const inc = await D.executerLectureDevis({ depot: depotFictif(), progbat: progbatPages([lot(1, 2), new Error()]), maintenant: MAINTENANT, pageSize: 2 });
  assert.equal(inc.ok, false, "lecture incomplète : jamais ok"); assert.equal(inc.enregistres, 2);
  const ko = await D.executerLectureDevis({ depot: depotFictif(), progbat: progbatPages([new Error()]), maintenant: MAINTENANT });
  assert.equal(ko.ok, false); assert.equal(ko.ecritures.supabase, 0);
  await assert.rejects(() => D.executerLectureDevis({ depot: depotFictif(), progbat: progbatPages([]) }), /Date du serveur/);
});

await test("6. rattachement au chantier de l'application", () => {
  const yards = [{ progbat_yard_id: 902, chantier_id: "ch-a" }];
  const chantiers = [{ id: "ch-b", progbat_yard_id: 912, progbat_business_id: 911 }, { id: "ch-c", progbat_business_id: 921 }, { id: "ch-d", progbat_business_id: 921 }];
  assert.deepEqual(D.rattacherDevis({ progbat_yard_id: 902 }, { yards, chantiers }), { chantier_id: "ch-a", source: "yard" });
  assert.deepEqual(D.rattacherDevis({ progbat_yard_id: 912 }, { yards, chantiers }), { chantier_id: "ch-b", source: "yard_chantier" });
  assert.deepEqual(D.rattacherDevis({ progbat_yard_id: 999, progbat_business_id: 911 }, { yards, chantiers }), { chantier_id: "ch-b", source: "affaire" });
  assert.match(D.rattacherDevis({ progbat_business_id: 921 }, { yards, chantiers }).raison, /2 chantiers/, "ambigu : pas deviné");
  assert.match(D.rattacherDevis({}, { yards, chantiers }).raison, /sans chantier ProGBat/);
  assert.match(D.rattacherDevis({ progbat_yard_id: 777 }, { yards, chantiers }).raison, /non rattaché/);
});

await test("7. Edge Function : GET uniquement, copie à jour, action « devis »", () => {
  const src = sansCommentaires(lire("supabase/functions/progbat-devis-statut-cron/index.ts"));
  assert.ok(!/method:\s*"(POST|PUT|PATCH|DELETE)"/.test(src), "aucun verbe d'écriture vers ProGBat");
  assert.match(src, /action === "devis"/);
  assert.match(src, /executerLectureDevis\(/);
  assert.match(src, /\/company\/quotes\?limit=/);
  assert.ok(!/\.delete\(/.test(src), "aucune suppression en base");
  assert.ok(CIBLES["progbat-devis-statut-cron"].includes("progbatDevis.mjs"));
  const d = verifierCopies();
  assert.deepEqual(d, [], `copies serveur à jour (${d.join(", ")})`);
});

await test("7b. migration additive, policy profero_collaborateurs_seulement, tâche planifiée", () => {
  const nom = readdirSync(join(racine, "supabase/migrations")).find((f) => /_progbat_devis_lecture_seule\.sql$/.test(f));
  assert.ok(nom, "migration versionnée");
  const sql = sansCommentaires(lire(`supabase/migrations/${nom}`)).replace(/--.*$/gm, "").toLowerCase();
  for (const motif of [/\bdrop\b/, /\bdelete\s+from\b/, /\btruncate\b/, /\bupdate\s+public\./, /\brename\b/, /security\s+definer/, /\bgrant\b/, /\brevoke\b/]) assert.ok(!motif.test(sql), `interdit : ${motif}`);
  assert.match(sql, /create table public\.progbat_devis/);
  assert.match(sql, /alter table public\.progbat_devis enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.progbat_devis\s+as restrictive/);
  assert.ok(!/create policy (?!profero_collaborateurs_seulement)/.test(sql), "aucune autre policy");
  assert.match(sql, /cron\.schedule\(\s*'progbat-devis-lecture'/);
  assert.match(sql, /"action":"devis"/);
  for (const c of D.CHAMPS_ECRITS_DEVIS) assert.match(sql, new RegExp(`\\n\\s*${c}\\s`), `colonne ${c} créée`);
});

await test("7c. branché dans un workflow GitHub", () => {
  assert.match(lire(".github/workflows/verify-progbat-devis.yml"), /node scripts\/verif-progbat-devis\.mjs/);
});

if (echecs) { console.error(`\n${echecs} échec(s)`); process.exit(1); }
console.log("\nverif-progbat-devis : tout est vert");
