// ─────────────────────────────────────────────────────────────────────────────
// verif-controles-situation — contrôles « À vérifier avant la réunion » du
// tableau d'avancement des situations, tâche 2
// (docs/projets/tableau-avancement-situations.md, étape 2).
//
//   1. Module pur controlesSituation.mjs (ni Supabase, ni horloge) + façade.
//   2. Chaque type d'alerte de l'étape 2, avec son niveau et la clé de ligne.
//   3. Seuils repris de chantierFinance (SEUIL_RATIO_DERIVE,
//      ecartVenduDepasseSeuil) : juste en dessous → pas d'alerte.
//   4. Sans situation précédente validée : pas d'alerte de baisse, mais le
//      contrôle est « impossible » avec la mention, jamais « rien à signaler ».
//   5. Alertes du calcul reprises sans doublon.
//   6. Bandeau branché au-dessus du tableau, workflow, journal des MAJ.
//
// Exemple issu des tests, données fictives : aucun chantier, devis ni montant
// réel.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  controlerSituation, dateDebutPeriode, TYPE_CONTROLE, NIVEAU_ALERTE, CONTROLES, MENTION_PAS_DE_PRECEDENTE,
} from "../src/Renovation/controlesSituation.mjs";
import { ETAT_VALEUR, CODE_MOTIF, calculerSituationAvancement } from "../src/Renovation/situationAvancement.mjs";
import { SEUIL_RATIO_DERIVE, ecartVenduDepasseSeuil, SEUIL_ECART_VENDU_EUR } from "../src/chantierFinance.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// ─── Fabrique de données fictives ───────────────────────────────────────────
const K = (v) => ({ valeur: v, etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source: "fictif" });
const X = (code, motif) => ({ valeur: null, etat: ETAT_VALEUR.INCONNUE, code, motif, source: motif });
const NA = { valeur: null, etat: ETAT_VALEUR.NON_APPLICABLE, code: "x", motif: "—", source: "—" };
function ligne({ cle, chantierId, nom, devisId = 1, avenant = false, C = 10000, D = null, E = 0.5, O = 0.4, base = null, baseRequise = false }) {
  const c = {};
  c.C = typeof C === "number" ? K(C) : C;
  c.D = D == null ? X(CODE_MOTIF.PAS_DE_SITUATION_PRECEDENTE, "pas de situation précédente validée") : K(D);
  c.E = typeof E === "number" ? K(E) : E;
  c.O = typeof O === "number" ? K(O) : O;
  const ok = (v) => v.etat === ETAT_VALEUR.CONNUE;
  c.H = ok(c.E) && ok(c.D) ? K(c.E.valeur - c.D.valeur) : X("depend_de", c.D.motif);
  c.P = ok(c.E) && ok(c.O) ? K(c.E.valeur - c.O.valeur) : X("depend_de", "inconnu");
  c.Q = ok(c.P) && ok(c.C) ? K(c.P.valeur * c.C.valeur) : X("depend_de", "inconnu");
  ["A", "B", "F", "G", "I", "J", "K", "L", "M", "N", "R"].forEach((k) => { c[k] = NA; });
  return { cle, chantierId, chantierNom: nom, devisId, avenant, libelle: avenant ? `AVENANT – ${nom}` : nom, base, baseRequise, cellules: c };
}
const etat = ({ av = 0.5, h = 100, L = 200, vendu = 10000 } = {}) => ({
  avancement: av == null ? X(CODE_MOTIF.AVANCEMENT_INCONNU, "inconnu") : K(av),
  heuresReelles: K(h), heuresPrevues: L == null ? X(CODE_MOTIF.HEURES_PREVUES_ABSENTES, "heures prévues absentes") : K(L),
  vendu: vendu == null ? X(CODE_MOTIF.PAS_DE_PHASAGE, "pas de phasage") : K(vendu),
});
const situationDe = (lignes, alertes = []) => ({ date: "2026-11-30", groupes: [{ id: "g", nom: "OP TEST", lignes }], alertes });
// Messages lus avec des espaces ordinaires (fr-FR sépare les milliers par
// une espace fine insécable).
const espaces = (t) => String(t).replace(/[\u202f\u00a0]/g, " ");
const types = (r, t) => r.alertes.filter((a) => a.type === t).map((a) => ({ ...a, message: espaces(a.message) }));

// ─── 1. Pureté, façade ──────────────────────────────────────────────────────
test("module pur + façade", () => {
  const src = sansCommentaires(lire("src/Renovation/controlesSituation.mjs"));
  assert.ok(!/supabase/i.test(src), "aucun accès Supabase");
  assert.ok(!/new Date\(\s*\)|Date\.now/.test(src), "aucune horloge");
  assert.ok(!/fetch\(|document\.|window\./.test(src), "aucun effet de bord");
  assert.ok(/export \* from "\.\/controlesSituation\.mjs"/.test(lire("src/Renovation/controlesSituation.js")), "façade");
  assert.ok(/import \{[^}]*SEUIL_RATIO_DERIVE[^}]*ecartVenduDepasseSeuil[^}]*\} from "\.\.\/chantierFinance\.mjs"/.test(src), "seuils repris de chantierFinance");
  assert.ok(/import \{ ratioDerive \} from "\.\/mesPhasesV1\.mjs"/.test(src), "formule de dérive existante");
  assert.ok(/ecartVenduDepasseSeuil\(ecartVenduVal, montantDevis\)/.test(lire("src/chantierFinance.mjs")), "même règle dans computeChantierFinance");
});

test("début de période : situation précédente, sinon date calendaire précédente", () => {
  assert.equal(dateDebutPeriode("2026-11-30"), "2026-11-15");
  assert.equal(dateDebutPeriode("2026-12-15"), "2026-11-30");
  assert.equal(dateDebutPeriode("2026-03-15"), "2026-02-28");
  assert.equal(dateDebutPeriode("2026-01-15"), "2025-12-31");
  assert.equal(dateDebutPeriode("2026-11-30", { date: "2026-10-31" }), "2026-10-31");
});

// ─── 2. Chaque type ─────────────────────────────────────────────────────────
test("heures pointées dans la période, avancement inchangé → à vérifier, clé de la ligne principale", () => {
  const l1 = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A" });
  const l2 = ligne({ cle: "devis:2", chantierId: "a", nom: "LOGT A", avenant: true, devisId: 2, C: 500 });
  const r = controlerSituation({ situation: situationDe([l2, l1]), etatsParChantier: {
    a: { debut: etat({ av: 0.5, h: 80 }), fin: etat({ av: 0.5, h: 100, vendu: 10500 }) } } });
  const al = types(r, TYPE_CONTROLE.HEURES_SANS_AVANCEMENT);
  assert.equal(al.length, 1);
  assert.equal(al[0].niveau, NIVEAU_ALERTE.A_VERIFIER);
  assert.equal(al[0].cle, "devis:1", "ligne du devis principal");
  assert.equal(al[0].cible, "ligne");
  assert.match(al[0].message, /20 h pointées entre le 15\/11\/2026 et le 30\/11\/2026/);
  // Avancement qui bouge ou aucune heure : pas d'alerte
  const r2 = controlerSituation({ situation: situationDe([l1]), etatsParChantier: { a: { debut: etat({ av: 0.4, h: 80 }), fin: etat({ av: 0.5, h: 100 }) } } });
  assert.equal(types(r2, TYPE_CONTROLE.HEURES_SANS_AVANCEMENT).length, 0);
  const r3 = controlerSituation({ situation: situationDe([l1]), etatsParChantier: { a: { debut: etat({ h: 100 }), fin: etat({ h: 100 }) } } });
  assert.equal(types(r3, TYPE_CONTROLE.HEURES_SANS_AVANCEMENT).length, 0);
  // Avancement inconnu au début : non contrôlé, et dit
  const r4 = controlerSituation({ situation: situationDe([l1]), etatsParChantier: { a: { debut: etat({ av: null }), fin: etat() } } });
  const c4 = r4.controles.find((c) => c.type === TYPE_CONTROLE.HEURES_SANS_AVANCEMENT);
  assert.equal(c4.nonControles.length, 1);
  assert.match(c4.nonControles[0], /avancement inconnu au 15\/11\/2026/);
});

test("avancement en baisse : seulement avec une situation précédente validée", () => {
  const l = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A", D: 0.6, E: 0.55 });
  const r = controlerSituation({ situation: situationDe([l]), situationPrecedente: { date: "2026-11-15", lignes: [] },
    etatsParChantier: { a: { debut: etat({ av: 0.55 }), fin: etat({ av: 0.55 }) } } });
  const al = types(r, TYPE_CONTROLE.AVANCEMENT_EN_BAISSE);
  assert.equal(al.length, 1);
  assert.equal(al[0].cle, "devis:1");
  assert.match(al[0].message, /55 %.*60 %/);
  assert.equal(r.mentions.length, 0);
  // Sans situation précédente : pas d'alerte, mention, contrôle « impossible »
  const sans = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A", E: 0.55 });
  const r2 = controlerSituation({ situation: situationDe([sans]), etatsParChantier: { a: { debut: etat(), fin: etat() } } });
  assert.equal(types(r2, TYPE_CONTROLE.AVANCEMENT_EN_BAISSE).length, 0);
  const c = r2.controles.find((x) => x.type === TYPE_CONTROLE.AVANCEMENT_EN_BAISSE);
  assert.equal(c.statut, "impossible", "jamais un faux « rien à signaler »");
  assert.equal(c.raison, MENTION_PAS_DE_PRECEDENTE);
  assert.ok(r2.mentions.some((m) => m.includes(MENTION_PAS_DE_PRECEDENTE)));
});

test("dérive : au-delà du seuil existant → alerte ; au seuil → rien", () => {
  const l = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A" });
  // 200 h prévues, 50 % → 100 h attendues
  const au = 100 * SEUIL_RATIO_DERIVE;
  const r = controlerSituation({ situation: situationDe([l]), etatsParChantier: { a: { debut: etat({ h: au + 1 }), fin: etat({ h: au + 1 }) } } });
  const al = types(r, TYPE_CONTROLE.DERIVE_HEURES);
  assert.equal(al.length, 1);
  assert.match(al[0].message, /on en attendait 100 h \(200 h prévues × 50 %\)/);
  const r2 = controlerSituation({ situation: situationDe([l]), etatsParChantier: { a: { debut: etat({ h: au }), fin: etat({ h: au }) } } });
  assert.equal(types(r2, TYPE_CONTROLE.DERIVE_HEURES).length, 0);
  const r3 = controlerSituation({ situation: situationDe([l]), etatsParChantier: { a: { debut: etat({ L: null }), fin: etat({ L: null }) } } });
  assert.deepEqual(r3.controles.find((c) => c.type === TYPE_CONTROLE.DERIVE_HEURES).nonControles, ["LOGT A : heures prévues absentes"]);
});

test("devis ProGBat ≠ prix vendu du phasage : seuils existants, principal + avenants", () => {
  const l1 = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A", C: 10000 });
  const l2 = ligne({ cle: "devis:2", chantierId: "a", nom: "LOGT A", avenant: true, devisId: 2, C: 1000 });
  const ok = controlerSituation({ situation: situationDe([l1, l2]), etatsParChantier: { a: { debut: etat(), fin: etat({ vendu: 11000 }) } } });
  assert.equal(types(ok, TYPE_CONTROLE.ECART_DEVIS_PHASAGE).length, 0);
  const ko = controlerSituation({ situation: situationDe([l1, l2]), etatsParChantier: { a: { debut: etat(), fin: etat({ vendu: 10000 }) } } });
  const al = types(ko, TYPE_CONTROLE.ECART_DEVIS_PHASAGE);
  assert.equal(al.length, 1);
  assert.equal(al[0].cle, "devis:1");
  assert.match(al[0].message, /11 000,00 €.*2 devis.*10 000,00 €/);
  assert.ok(!ecartVenduDepasseSeuil(SEUIL_ECART_VENDU_EUR, 1e9) && ecartVenduDepasseSeuil(SEUIL_ECART_VENDU_EUR + 1, 1e9), "seuil en euros");
  assert.ok(ecartVenduDepasseSeuil(101, 10000) && !ecartVenduDepasseSeuil(100, 10000), "seuil en %");
});

test("avancement inconnu à la date ; base à reprendre en information", () => {
  const l = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A", E: X(CODE_MOTIF.AVANCEMENT_INCONNU, "inconnu au 30/11") });
  const b = ligne({ cle: "devis:7", chantierId: "b", nom: "APPT 7", devisId: 7, E: X(CODE_MOTIF.BASE_A_REPRENDRE, "base intervenante à reprendre"), baseRequise: true });
  const r = controlerSituation({ situation: situationDe([l, b]), etatsParChantier: { a: { debut: etat({ av: null }), fin: etat({ av: null }) }, b: { debut: etat(), fin: etat() } } });
  const al = types(r, TYPE_CONTROLE.AVANCEMENT_INCONNU);
  assert.equal(al.length, 2);
  assert.equal(al.find((a) => a.cle === "devis:1").niveau, NIVEAU_ALERTE.A_VERIFIER);
  assert.equal(al.find((a) => a.cle === "devis:7").niveau, NIVEAU_ALERTE.INFORMATION);
  assert.equal(types(r, TYPE_CONTROLE.FACTURE_AU_DELA).length, 0, "inconnu : pas de faux « facturé d'avance »");
});

test("devis signés absents : chantier sans devis, devis non rattachés (liste), devis sur chantier à l'étude", () => {
  const sansDevis = ligne({ cle: "chantier:c", chantierId: "c", nom: "SANS DEVIS", devisId: null, C: X(CODE_MOTIF.DEVIS_INCONNU, "pas de devis lié") });
  const r = controlerSituation({
    situation: situationDe([sansDevis]),
    etatsParChantier: { c: { debut: etat(), fin: etat() } },
    preparation: {
      nonRattaches: [{ id: 9, code: "D-9", montant_ht: 1000 }, { id: 8, code: "D-8", montant_ht: 500.5, ambigu: true }],
      horsTableau: [
        { id: 5, code: "D-5", affaire: "40", montant_ht: 300, signeLe: "2026-10-01", chantierId: "e" },
        { id: 6, code: "D-6", montant_ht: 300, chantierId: "t" },
      ],
    },
    chantiers: [{ id: "e", nom: "ÉTUDE", statut: "a_l_etude" }, { id: "t", nom: "FINI", statut: "termine" }],
  });
  const al = types(r, TYPE_CONTROLE.DEVIS_ABSENT_TABLEAU);
  assert.equal(al.length, 3);
  assert.equal(al.find((a) => a.cle === "chantier:c").cible, "ligne");
  const nr = al.find((a) => a.cible === "devis_non_rattaches");
  assert.match(nr.message, /^2 devis signés.*1 500,50 € HT.*dont 1 ambigu/);
  const et = al.find((a) => a.cible === "devis_hors_tableau");
  assert.match(et.message, /D-5 \(affaire #40\).*« ÉTUDE » est « à l'étude »/);
  assert.ok(!al.some((a) => /D-6/.test(a.message)), "chantier terminé : pas d'alerte");
  assert.equal(types(r, TYPE_CONTROLE.ECART_DEVIS_PHASAGE).length, 0);
  assert.deepEqual(r.controles.find((c) => c.type === TYPE_CONTROLE.ECART_DEVIS_PHASAGE).nonControles, ["SANS DEVIS : pas de devis lié"]);
});

test("factures non comptées : sans chantier + alertes du calcul, sans doublon", () => {
  const l = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A" });
  const alerteCalcul = { code: "facture_sans_devis", chantierId: "a", message: "Document ProGBat F-1 du 01/11/2026 sans devis : non compté dans les % facturés." };
  const r = controlerSituation({
    situation: situationDe([l], [alerteCalcul, { ...alerteCalcul }]),
    etatsParChantier: { a: { debut: etat(), fin: etat() } },
    factures: [
      { id: 1, chantier_id: null, source: "progbat", numero: "F-2", date_facture: "2026-11-10", progbat_net_total: 1200 },
      { id: 2, chantier_id: null, source: "progbat", numero: "F-3", date_facture: "2026-12-10", progbat_net_total: 99 },
      { id: 3, chantier_id: "a", source: "progbat", numero: "F-4", date_facture: "2026-11-10" },
    ],
  });
  const al = types(r, TYPE_CONTROLE.FACTURE_NON_RATTACHEE);
  assert.equal(al.length, 2, "F-2 (sans chantier) + F-1 (une seule fois) ; F-3 après la date ignorée");
  assert.ok(al.some((a) => /F-2.*1 200,00 € HT.*aucun chantier/.test(a.message) && a.cle == null));
  assert.ok(al.some((a) => /^LOGT A : Document ProGBat F-1/.test(a.message) && a.cle === "devis:1"));
});

test("facturé au-delà de l'avancement : information, par ligne", () => {
  const l = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A", E: 0.5, O: 0.7, C: 10000 });
  const r = controlerSituation({ situation: situationDe([l]), etatsParChantier: { a: { debut: etat(), fin: etat() } } });
  const al = types(r, TYPE_CONTROLE.FACTURE_AU_DELA);
  assert.equal(al.length, 1);
  assert.equal(al[0].niveau, NIVEAU_ALERTE.INFORMATION);
  assert.match(al[0].message, /facturé 70 % pour 50 %.*20 %.*-2 000,00 €/);
});

test("Briollay : points en baisse depuis la base (alerte du calcul) → à vérifier ; plafond → information", () => {
  const l = ligne({ cle: "devis:61", chantierId: "b", nom: "APPT 1", devisId: 61, base: { date: "2026-11-30", libelle: "Base" }, baseRequise: true });
  const r = controlerSituation({
    situation: situationDe([l], [
      { code: "base_points_en_baisse", cle: "devis:61", message: "Base 30/11/2026 : les points d'avancement de l'appli ont baissé depuis le 30/11/2026 (-2 points)." },
      { code: "base_plafonnee", cle: "devis:61", message: "Base 30/11/2026 + points gagnés dépasse 100 %." },
    ]),
    etatsParChantier: { b: { debut: etat(), fin: etat() } },
  });
  const al = types(r, TYPE_CONTROLE.BASE_POINTS_EN_BAISSE);
  assert.equal(al.length, 2);
  assert.equal(al.find((a) => /baissé/.test(a.message)).niveau, NIVEAU_ALERTE.A_VERIFIER);
  assert.equal(al.find((a) => /100 %/.test(a.message)).niveau, NIVEAU_ALERTE.INFORMATION);
  assert.ok(al.every((a) => a.cle === "devis:61" && /^APPT 1 : /.test(a.message)));
  // Base requise mais pas reprise : contrôle impossible, dit
  const l2 = ligne({ cle: "devis:61", chantierId: "b", nom: "APPT 1", devisId: 61, baseRequise: true, E: X(CODE_MOTIF.BASE_A_REPRENDRE, "base intervenante à reprendre") });
  const r2 = controlerSituation({ situation: situationDe([l2]), etatsParChantier: { b: { debut: etat(), fin: etat() } } });
  assert.equal(r2.controles.find((c) => c.type === TYPE_CONTROLE.BASE_POINTS_EN_BAISSE).statut, "impossible");
});

test("aucune alerte : chaque contrôle dit « fait » ou pourquoi il ne l'est pas", () => {
  const l = ligne({ cle: "devis:1", chantierId: "a", nom: "LOGT A", E: 0.5, O: 0.4 });
  const r = controlerSituation({ situation: situationDe([l]), etatsParChantier: { a: { debut: etat({ av: 0.4, h: 90 }), fin: etat({ h: 100 }) } } });
  assert.equal(r.alertes.length, 0);
  assert.equal(r.controles.length, CONTROLES.length);
  assert.ok(r.controles.every((c) => ["fait", "impossible", "sans_objet"].includes(c.statut)));
  assert.equal(r.controles.find((c) => c.type === TYPE_CONTROLE.AVANCEMENT_EN_BAISSE).statut, "impossible");
  assert.equal(r.nbChantiers, 1);
});

test("branché sur la vraie sortie du calcul (calculerSituationAvancement)", () => {
  const sit = calculerSituationAvancement({ dateSituation: "2026-11-30", chantiers: [{ id: "z", nom: "SANS PHASAGE" }],
    devis: [{ id: 1, chantier_id: "z", code: "D-1", montant_ht: 1000 }] });
  const r = controlerSituation({ situation: sit, etatsParChantier: {} });
  assert.equal(types(r, TYPE_CONTROLE.AVANCEMENT_INCONNU).length, 1);
  assert.match(types(r, TYPE_CONTROLE.AVANCEMENT_INCONNU)[0].message, /pas de phasage/);
  assert.equal(r.controles.find((c) => c.type === TYPE_CONTROLE.HEURES_SANS_AVANCEMENT).nonControles.length, 1);
});

// ─── 3. Écran, workflow, journal ────────────────────────────────────────────
test("bandeau au-dessus du tableau, alertes cliquables", () => {
  const t = lire("src/Renovation/TableauAvancementSituation.jsx");
  const b = lire("src/Renovation/BandeauControlesSituation.jsx");
  assert.ok(/<BandeauControlesSituation[^>]*onAllerLigne=\{allerLigne\}[^>]*onOuvrirListe=\{ouvrirListe\}/.test(t));
  assert.ok(t.indexOf("<BandeauControlesSituation") < t.indexOf("minWidth: 1800 }}>"), "au-dessus du tableau principal");
  assert.ok(/data-cle=\{l\.cle\}/.test(t), "lignes repérables");
  assert.ok(/id="liste-devis_non_rattaches"/.test(t) && /id="liste-devis_hors_tableau"/.test(t), "listes ouvrables");
  assert.ok(/etatChantierALaDate/.test(t) && /controlerSituation\(/.test(t));
  assert.ok(/À vérifier avant la réunion/.test(b));
  assert.ok(/rien à signaler/.test(b) && /contrôle impossible/.test(b));
  assert.ok(!/supabase/.test(sansCommentaires(b)), "le bandeau ne lit rien");
});

test("workflow GitHub + journal des MAJ", () => {
  const wf = ".github/workflows/verify-controles-situation.yml";
  assert.ok(existsSync(join(racine, wf)));
  assert.ok(lire(wf).includes("node scripts/verif-controles-situation.mjs"));
  assert.ok(/À vérifier avant la réunion/.test(lire("src/Renovation/journalMaj.js")));
});

console.log(`\n${n} vérifications OK (exemple issu des tests, données fictives).`);
