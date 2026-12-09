#!/usr/bin/env node
// Vérifie le classement « pas de justificatif attendu » (projet
// banque-et-factures, tâche 5) : module pur src/Renovation/classementMouvements.mjs,
// migrations (tables additives + ouverture admin), branchements de la page.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// comptes, IBAN, contreparties, montants et dates inventés.
//   node scripts/verif-banque-justificatif.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  classerMouvements, classerMouvement, preparerContexte, preparerRegles, regleCorrespond, compterEtats,
  decisionAEnregistrer, regleAEnregistrer, ibanContrepartie, normaliserTexte, ETATS, SOURCES, LIBELLES_ETATS,
  lireDebutSuivi, dateSuiviLisible, CLE_DEBUT_SUIVI,
} from "../src/Renovation/classementMouvements.mjs";
import { filtrerMouvements, totauxSelection } from "../src/Renovation/banquePage.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const sansCommentairesSql = (src) => src.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
const migration = (suffixe) => {
  const f = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((x) => x.endsWith(`_${suffixe}.sql`));
  assert.equal(f.length, 1, suffixe);
  return lire(`supabase/migrations/${f[0]}`);
};
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── FIXTURES (données fictives) ─────────────────────────────────────────────
const COMPTES = [
  { id: "A", nom: "COURANT FICTIF", iban: "FR76 0000 0000 0000 0000 0000 111" },
  { id: "B", nom: "EPARGNE FICTIVE", iban: "FR7600000000000000000000222" },
  { id: "C", nom: "BANQUE EXTERNE FICTIVE", iban: "FR7699999000000000000000333" },
];
const REGLES = [
  { id: "r-frais", critere: "type_operation", valeur: "qonto_fee", motif: "Frais bancaires fictifs", application: "automatique", actif: true, ordre: 10 },
  { id: "r-sal", critere: "texte", valeur: "SALAIRE", seulement_type_operation: "transfer", motif: "Salaire", application: "proposition", actif: true, ordre: 40 },
  { id: "r-cat", critere: "categorie_qonto", valeur: "tax", motif: "Impôts (catégorie)", application: "proposition", actif: true, ordre: 60 },
  { id: "r-org", critere: "texte", valeur: "ORGANISME SOCIAL FICTIF", motif: "Cotisations sociales", application: "proposition", actif: true, ordre: 50 },
  { id: "r-pret", critere: "expression", valeur: "^\\d{8,}\\s+\\d{2}/\\d{2}/\\d{2}\\s+(CAPITAL|INTERETS)\\b", motif: "Échéance d'emprunt", application: "proposition", actif: true, ordre: 70 },
  { id: "r-off", critere: "texte", valeur: "MAGASIN FICTIF", motif: "règle désactivée", application: "automatique", actif: false, ordre: 1 },
  { id: "r-bad", critere: "expression", valeur: "(", motif: "expression cassée", application: "automatique", actif: true, ordre: 2 },
  { id: "r-inc", critere: "montant", valeur: "12", motif: "critère inconnu", application: "automatique", actif: true, ordre: 3 },
];
const d = (jour) => `2026-03-${String(jour).padStart(2, "0")}T10:00:00Z`;
const M = (o) => ({ sens: "debit", attachment_ids: [], type_operation: "card", ...o, qonto_transaction_id: o.qonto_transaction_id ?? `q-${o.id}` });
const MVTS = [
  M({ id: "carte", compte_id: "A", montant: -42.1, settled_at: d(2), contrepartie: "MAGASIN FICTIF" }),
  M({ id: "pj", compte_id: "A", montant: -10, settled_at: d(2), contrepartie: "MAGASIN FICTIF", attachment_ids: ["x"] }),
  M({ id: "vir-iban", compte_id: "A", montant: -500, settled_at: d(3), type_operation: "transfer", contrepartie: "EPARGNE", iban_virement: "fr76 0000 0000 0000 0000 0000 222" }),
  M({ id: "ext-deb", compte_id: "C", montant: -1200, settled_at: d(5), type_operation: "transfer", contrepartie: "VIR VERS NOUS" }),
  M({ id: "ext-cre", compte_id: "A", sens: "credit", montant: 1200, settled_at: d(6), type_operation: "income", iban_recu: "FR7699999000000000000000333" }),
  M({ id: "pair-deb", compte_id: "C", montant: -300, settled_at: d(10), type_operation: "transfer", contrepartie: "VIR DIVERS" }),
  M({ id: "pair-cre", compte_id: "B", sens: "credit", montant: 300, settled_at: d(11), type_operation: "income" }),
  M({ id: "coinc-carte", compte_id: "C", montant: -75, settled_at: d(12), type_operation: "card", contrepartie: "RESTAURANT FICTIF" }),
  M({ id: "coinc-cre", compte_id: "A", sens: "credit", montant: 75, settled_at: d(12), type_operation: "income", contrepartie: "CLIENT FICTIF" }),
  M({ id: "amb-1", compte_id: "C", montant: -1000, settled_at: d(15), type_operation: "transfer" }),
  M({ id: "amb-2", compte_id: "C", montant: -1000, settled_at: d(15), type_operation: "transfer" }),
  M({ id: "amb-cre", compte_id: "A", sens: "credit", montant: 1000, settled_at: d(16), type_operation: "income", iban_recu: "FR7699999000000000000000333" }),
  M({ id: "frais", compte_id: "A", montant: -9, settled_at: d(1), type_operation: "qonto_fee", contrepartie: "BANQUE FICTIVE" }),
  M({ id: "salaire", compte_id: "C", montant: -1800, settled_at: d(28), type_operation: "transfer", contrepartie: "PERSONNE FICTIVE", reference: "VIREMENT EMIS SALAIRE 03/26" }),
  M({ id: "salaire-carte", compte_id: "C", montant: -18, settled_at: d(28), type_operation: "card", contrepartie: "SALAIRE BURGER FICTIF" }),
  M({ id: "impot", compte_id: "A", montant: -250, settled_at: d(20), type_operation: "direct_debit", categorie_qonto: "tax", contrepartie: "ADMINISTRATION FICTIVE" }),
  M({ id: "urssaf", compte_id: "C", montant: -900, settled_at: d(21), type_operation: "direct_debit", contrepartie: "Organisme  social-fictif" }),
  M({ id: "urssaf-mot", compte_id: "C", montant: -1, settled_at: d(21), type_operation: "direct_debit", contrepartie: "ORGANISME SOCIAL FICTIFS" }),
  M({ id: "pret", compte_id: "C", montant: -650, settled_at: d(10), type_operation: "direct_debit", contrepartie: "12345678901 10/03/26 CAPITAL", libelle: "12345678901 10/03/26 CAPITAL" }),
  M({ id: "credit", compte_id: "A", sens: "credit", montant: 50, settled_at: d(4), type_operation: "income", contrepartie: "CLIENT FICTIF" }),
];
const DECISIONS = [];
const classer = (decisions = DECISIONS, mouvements = MVTS, regles = REGLES) => classerMouvements({ mouvements, comptes: COMPTES, regles, decisions }).parId;
const etat = (parId, id) => parId.get(id).etat;

// ─── 1. Ordre de décision ───────────────────────────────────────────────────
test("1. crédit sans objet ; justificatif Qonto ; débit sans règle → à justifier", () => {
  const p = classer();
  assert.equal(etat(p, "credit"), ETATS.SANS_OBJET);
  assert.equal(etat(p, "pj"), ETATS.JUSTIFIE_QONTO);
  assert.deepEqual(p.get("carte"), { etat: ETATS.A_JUSTIFIER, motif: null, source: SOURCES.AUCUNE });
  assert.equal(LIBELLES_ETATS.non_requis, "pas de justificatif attendu");
});

test("2. virement vers l'IBAN d'un de nos comptes : non requis SANS confirmation (espaces et casse ignorés)", () => {
  const c = classer().get("vir-iban");
  assert.equal(c.etat, ETATS.NON_REQUIS);
  assert.equal(c.source, SOURCES.IBAN);
  assert.match(c.motif, /EPARGNE FICTIVE.*IBAN reconnu/);
  assert.equal(ibanContrepartie({ iban_prelevement: " fr76 1 " }), "FR761");
  assert.equal(ibanContrepartie({}), null);
  // IBAN inconnu : rien de prouvé.
  const autre = classer(DECISIONS, [M({ id: "x", compte_id: "A", montant: -5, settled_at: d(1), type_operation: "transfer", iban_virement: "FR7612345" })]).get("x");
  assert.equal(autre.etat, ETATS.A_JUSTIFIER);
});

test("3. paire prouvée : le crédit désigne par IBAN le compte débité (Crédit Agricole → Qonto) → non requis", () => {
  const c = classer().get("ext-deb");
  assert.equal(c.etat, ETATS.NON_REQUIS);
  assert.equal(c.source, SOURCES.PAIRE_IBAN);
  assert.match(c.motif, /COURANT FICTIF.*IBAN reconnu/);
});

test("4. paire non prouvée (virement émis, même montant, autre compte, ≤ 3 jours, unique) → à confirmer ; carte = coïncidence", () => {
  const p = classer();
  const c = p.get("pair-deb");
  assert.equal(c.etat, ETATS.A_CONFIRMER);
  assert.equal(c.source, SOURCES.PAIRE);
  assert.match(c.proposition, /Virement entre nos comptes/);
  assert.equal(etat(p, "coinc-carte"), ETATS.A_JUSTIFIER, "un paiement carte du même montant qu'un encaissement n'est pas un virement interne");
  // Au-delà de 3 jours : plus de paire.
  const loin = [M({ id: "d", compte_id: "C", montant: -300, settled_at: d(1), type_operation: "transfer" }), M({ id: "c", compte_id: "B", sens: "credit", montant: 300, settled_at: d(5) })];
  assert.equal(etat(classer(DECISIONS, loin, []), "d"), ETATS.A_JUSTIFIER);
  // Même compte : jamais une paire.
  const meme = [M({ id: "d", compte_id: "B", montant: -300, settled_at: d(1), type_operation: "transfer" }), M({ id: "c", compte_id: "B", sens: "credit", montant: 300, settled_at: d(1) })];
  assert.equal(etat(classer(DECISIONS, meme, []), "d"), ETATS.A_JUSTIFIER);
});

test("5. plusieurs possibilités (deux débits pour un crédit prouvé) → jamais classé seul : à confirmer", () => {
  const p = classer();
  for (const id of ["amb-1", "amb-2"]) {
    const c = p.get(id);
    assert.equal(c.etat, ETATS.A_CONFIRMER, id);
    assert.match(c.motif, /plusieurs possibilités/);
  }
});

test("6. règles : automatique (frais), proposition (salaire, catégorie, organisme, emprunt) ; mots entiers, accents et ponctuation ignorés", () => {
  const p = classer();
  assert.deepEqual(p.get("frais"), { etat: ETATS.NON_REQUIS, motif: "Frais bancaires fictifs", source: SOURCES.REGLE, regleId: "r-frais" });
  assert.equal(p.get("salaire").etat, ETATS.A_CONFIRMER);
  assert.equal(p.get("salaire").regleId, "r-sal");
  assert.equal(etat(p, "salaire-carte"), ETATS.A_JUSTIFIER, "règle limitée aux virements");
  assert.equal(p.get("impot").regleId, "r-cat");
  assert.equal(p.get("urssaf").regleId, "r-org", "« Organisme  social-fictif » = ORGANISME SOCIAL FICTIF");
  assert.equal(etat(p, "urssaf-mot"), ETATS.A_JUSTIFIER, "FICTIFS ≠ FICTIF : mot entier");
  assert.equal(p.get("pret").regleId, "r-pret");
  assert.equal(p.get("pret").etat, ETATS.A_CONFIRMER);
  assert.equal(normaliserTexte("Échéance d'emprunt"), "ECHEANCE D EMPRUNT");
});

test("7. règles désactivées ou illisibles : jamais appliquées, et signalées (impossibilité visible)", () => {
  const { regles, ignorees } = preparerRegles(REGLES);
  assert.ok(!regles.some((r) => r.id === "r-off"), "désactivée : ignorée sans bruit");
  assert.deepEqual(ignorees.map((r) => r.id).sort(), ["r-bad", "r-inc"]);
  assert.match(ignorees.find((r) => r.id === "r-bad").raison, /expression illisible/);
  assert.equal(classerMouvements({ mouvements: MVTS, comptes: COMPTES, regles: REGLES }).reglesIgnorees.length, 2);
  assert.equal(etat(classer(), "carte"), ETATS.A_JUSTIFIER, "MAGASIN FICTIF : règle désactivée");
  assert.deepEqual(preparerRegles(null), { regles: [], ignorees: [] });
  assert.equal(preparerRegles([{ critere: "texte", valeur: "  ", motif: "x", application: "automatique" }]).ignorees[0].raison, "valeur vide");
  assert.equal(regleCorrespond({ critere: "type_operation", valeur: "card" }, { type_operation: "card" }), true);
});

test("8. décisions humaines : confirmées, refusées (la proposition ne revient pas), forcées ; l'IBAN ne les écrase pas", () => {
  const dec = [
    { qonto_transaction_id: "q-salaire", decision: "non_requis", motif: "Salaire" },
    { qonto_transaction_id: "q-impot", decision: "a_justifier", motif: "justificatif attendu" },
    { qonto_transaction_id: "q-carte", decision: "non_requis", motif: "Remboursement fictif" },
    { qonto_transaction_id: "q-pj", decision: "non_requis", motif: "x" },
    { qonto_transaction_id: "q-pret", decision: "valeur_inconnue", motif: "x" },
  ];
  const p = classer(dec);
  assert.deepEqual(p.get("salaire"), { etat: ETATS.NON_REQUIS, motif: "Salaire", source: SOURCES.DECISION });
  assert.deepEqual(p.get("impot"), { etat: ETATS.A_JUSTIFIER, motif: "Proposition refusée : justificatif attendu", source: SOURCES.DECISION });
  assert.equal(p.get("carte").motif, "Remboursement fictif");
  assert.equal(etat(p, "pj"), ETATS.JUSTIFIE_QONTO, "un justificatif Qonto reste « justifié »");
  assert.equal(etat(p, "pret"), ETATS.A_CONFIRMER, "décision illisible ignorée");
});

// ─── 2. Préparation des écritures ───────────────────────────────────────────
test("9. decisionAEnregistrer : confirmer / refuser seulement une proposition ; « pas de justificatif » exige un motif", () => {
  const p = classer();
  const sal = MVTS.find((m) => m.id === "salaire");
  assert.deepEqual(decisionAEnregistrer(sal, p.get("salaire"), "confirmer"),
    { ok: true, ligne: { qonto_transaction_id: "q-salaire", decision: "non_requis", motif: "Salaire", proposition: "Salaire" } });
  assert.equal(decisionAEnregistrer(sal, p.get("salaire"), "refuser").ligne.decision, "a_justifier");
  const carte = MVTS.find((m) => m.id === "carte");
  assert.equal(decisionAEnregistrer(carte, p.get("carte"), "confirmer").ok, false, "rien à confirmer");
  assert.match(decisionAEnregistrer(carte, p.get("carte"), "non_requis", " ").raison, /Indiquez pourquoi/);
  assert.deepEqual(decisionAEnregistrer(carte, p.get("carte"), "non_requis", " Remboursement de frais "),
    { ok: true, ligne: { qonto_transaction_id: "q-carte", decision: "non_requis", motif: "Remboursement de frais", proposition: null } });
  assert.equal(decisionAEnregistrer(carte, p.get("carte"), "non_requis", "x".repeat(301)).ok, false);
  const vir = MVTS.find((m) => m.id === "vir-iban");
  assert.equal(decisionAEnregistrer(vir, p.get("vir-iban"), "non_requis", "abc").ok, false, "déjà non requis");
  assert.equal(decisionAEnregistrer(MVTS.find((m) => m.id === "credit"), p.get("credit"), "non_requis", "abc").ok, false);
  assert.equal(decisionAEnregistrer({ ...carte, qonto_transaction_id: null }, p.get("carte"), "non_requis", "abc").ok, false);
  assert.equal(decisionAEnregistrer(carte, p.get("carte"), "supprimer").ok, false);
});

test("10. regleAEnregistrer : critère connu, valeur, motif, expression lisible ; proposition par défaut", () => {
  assert.deepEqual(regleAEnregistrer({ critere: "texte", valeur: " MUTUELLE FICTIVE ", motif: "Mutuelle" }),
    { ok: true, regle: { critere: "texte", valeur: "MUTUELLE FICTIVE", motif: "Mutuelle", application: "proposition", seulement_type_operation: null, actif: true, ordre: 100 } });
  assert.equal(regleAEnregistrer({ critere: "expression", valeur: "(", motif: "abc" }).ok, false);
  assert.equal(regleAEnregistrer({ critere: "montant", valeur: "1", motif: "abc" }).ok, false);
  assert.equal(regleAEnregistrer({ critere: "texte", valeur: "", motif: "abc" }).ok, false);
  assert.equal(regleAEnregistrer({ critere: "texte", valeur: "---", motif: "abc" }).ok, false);
  assert.equal(regleAEnregistrer({ critere: "texte", valeur: "ok", motif: "a" }).ok, false);
  assert.equal(regleAEnregistrer({ critere: "texte", valeur: "ok", motif: "abc", application: "automatique" }).regle.application, "automatique");
});

// ─── 3. Comptage, filtres, totaux ───────────────────────────────────────────
test("11. compterEtats, filtre par état et totaux par état (débits seulement)", () => {
  const p = classer();
  const n = compterEtats(MVTS, p);
  const debits = MVTS.filter((m) => m.sens === "debit").length;
  assert.equal(n.a_justifier.nb + n.non_requis.nb + n.justifie_qonto.nb + n.a_confirmer.nb, debits);
  assert.equal(n.non_requis.nb, 3);
  assert.equal(n.nonRequisParMotif["Virement entre nos comptes (IBAN reconnu)"], 2);
  assert.equal(n.nonRequisParMotif["Frais bancaires fictifs"], 1);
  assert.equal(n.a_justifier.cts, 4210 + 7500 + 1800 + 100);
  assert.deepEqual(filtrerMouvements(MVTS, { etat: ETATS.NON_REQUIS }, p).map((m) => m.id).sort(), ["ext-deb", "frais", "vir-iban"]);
  assert.equal(filtrerMouvements(MVTS, { etat: "all" }, p).length, MVTS.length);
  const t = totauxSelection(MVTS, p);
  assert.equal(t.nbAJustifier, n.a_justifier.nb);
  assert.deepEqual(t.parEtat.a_confirmer, n.a_confirmer);
  assert.equal(t.parEtat.sans_objet, undefined, "les crédits ne sont pas comptés par état");
  assert.equal(totauxSelection(MVTS).parEtat, undefined, "sans classement : comportement de la tâche 4");
});

test("12. le classement ne dépend pas de l'ordre des mouvements ; données vides", () => {
  const a = classer(); const b = classer(DECISIONS, [...MVTS].reverse());
  for (const m of MVTS) assert.deepEqual(a.get(m.id), b.get(m.id), m.id);
  assert.equal(classerMouvements().parId.size, 0);
  assert.equal(classerMouvement({ sens: "debit" }, preparerContexte()).etat, ETATS.A_JUSTIFIER);
});

// ─── 4. Module pur, branchements ────────────────────────────────────────────
test("13. module pur (.mjs sans Supabase, sans horloge) + façade .js ; aucun libellé réel dans le code", () => {
  const m = sansCommentaires(lire("src/Renovation/classementMouvements.mjs"));
  // Seul import permis : le module pur de la liaison (tâche 8), lui-même vérifié
  // sans Supabase ni horloge par scripts/verif-banque-liaison.mjs.
  const imports = [...m.matchAll(/^import .* from "([^"]+)";$/gm)].map((x) => x[1]);
  assert.deepEqual(imports, ["./banqueLiaison.mjs"]);
  assert.doesNotMatch(m.replace(/^import .* from "\.\/banqueLiaison\.mjs";$/m, ""), /supabase|Date\.now|new Date\(\)|fetch\(|localStorage|import /);
  assert.equal(lire("src/Renovation/classementMouvements.js").trim(), 'export * from "./classementMouvements.mjs";');
  assert.doesNotMatch(m, /URSSAF|DGFIP|PRO ?BTP|CIBTP|LEROY/i, "les règles par contrepartie vivent en base, pas dans le code");
});

test("14. écritures : seulement décisions et règles, jamais les mouvements ni les comptes", () => {
  const e = sansCommentaires(lire("src/Renovation/banqueJustificatifDonnees.js"));
  const tables = [...e.matchAll(/from\("(\w+)"\)/g)].map((x) => x[1]);
  assert.deepEqual([...new Set(tables)].sort(), ["banque_justificatif_decisions", "banque_regles_justificatif"]);
  assert.doesNotMatch(e, /transactions_bancaires|comptes_bancaires|qonto_synchro|qonto_connexion/);
  const d = sansCommentaires(lire("src/Renovation/banqueDonnees.js"));
  assert.doesNotMatch(d, /\.(insert|update|upsert|delete)\(/);
  const page = lire("src/Renovation/PageBanque.jsx");
  assert.match(page, /classerMouvements\(/);
  assert.match(page, /data-banque-regles-erreur/, "règles illisibles : bandeau, pas « rien à confirmer »");
  assert.match(page, /data-banque-compteur-a-justifier/);
  assert.match(page, /data-banque-confirmer/);
  assert.match(page, /data-banque-refuser/);
  assert.match(page, /data-banque-pas-de-justificatif/);
  assert.match(page, /data-banque-filtre-etat/);
  assert.match(page, /from "\.\.\/ui"/, "composants partagés (Icon, Badge)");
});

// ─── 5. Migrations ──────────────────────────────────────────────────────────
test("15. migration des tables : purement additive, restrictive posée, fermée au navigateur, règles génériques seulement", () => {
  const sql = sansCommentairesSql(migration("banque_justificatif_regles_decisions")).toLowerCase();
  assert.match(sql, /create table if not exists public\.banque_regles_justificatif/);
  assert.match(sql, /create table if not exists public\.banque_justificatif_decisions/);
  assert.match(sql, /'banque_regles_justificatif', 'banque_justificatif_decisions'/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.%i as restrictive for all to authenticated/);
  assert.match(sql, /revoke all on table public\.%i from anon, authenticated/);
  assert.doesNotMatch(sql, /security definer|create (or replace )?function|drop table|alter table public\.(transactions|comptes)|delete from|update public|as permissive|grant /);
  // Seules les deux règles de frais posés par la banque sont automatiques.
  const auto = [...sql.matchAll(/\('(\w+)',\s+'([^']+)',[^\n]*'automatique'/g)].map((x) => `${x[1]}=${x[2]}`);
  assert.deepEqual(auto, ["type_operation=qonto_fee", "type_operation=external_fees"]);
});

test("16. migration d'ouverture admin (droits d'accès, séparée) : is_admin() existante, decide_par = utilisateur, rien d'autre", () => {
  const sql = sansCommentairesSql(migration("banque_justificatif_ecriture_admin")).toLowerCase();
  const pols = [...sql.matchAll(/create policy (\w+) on public\.(\w+)\s+as (\w+) for (\w+) to (\w+)/g)].map((p) => `${p[2]}:${p[3]}:${p[4]}:${p[5]}`);
  const attendu = [];
  for (const t of ["banque_justificatif_decisions", "banque_regles_justificatif"]) for (const op of ["select", "insert", "update", "delete"]) attendu.push(`${t}:permissive:${op}:authenticated`);
  assert.deepEqual(pols, attendu);
  assert.equal((sql.match(/public\.is_admin\(\)/g) || []).length, 10);
  assert.equal((sql.match(/decide_par = \(select auth\.uid\(\)\)/g) || []).length, 2);
  const grants = [...sql.matchAll(/grant ([\w, ]+) on table public\.(\w+) to (\w+);/g)].map((g) => `${g[1]} ${g[2]} ${g[3]}`);
  assert.deepEqual(grants, [
    "select, insert, update, delete banque_justificatif_decisions authenticated",
    "select, insert, update, delete banque_regles_justificatif authenticated",
  ]);
  assert.doesNotMatch(sql, /security definer|create (or replace )?function|anon|transactions_bancaires|comptes_bancaires|qonto_|alter table|drop table|revoke/);
  const rb = lire("sql/202612_banque_justificatif_ecriture_admin_rollback.sql");
  assert.equal((rb.match(/drop policy if exists/g) || []).length, 8);
  assert.match(lire("sql/202612_banque_justificatif_regles_decisions_rollback.sql"), /drop table if exists public\.banque_justificatif_decisions/);
});

test("17. branché dans le workflow factures-v2 ; Journal des MAJ", () => {
  const wf = lire(".github/workflows/factures-v2.yml");
  assert.match(wf, /node scripts\/verif-banque-justificatif\.mjs/);
  for (const f of ["src/Renovation/classementMouvements.mjs", "src/Renovation/classementMouvements.js", "src/Renovation/banqueJustificatifDonnees.js",
    "supabase/migrations/*_banque_justificatif_regles_decisions.sql", "supabase/migrations/*_banque_justificatif_ecriture_admin.sql", "scripts/verif-banque-justificatif.mjs"]) {
    assert.ok(wf.includes(`'${f}'`), f);
  }
  assert.match(lire("src/Renovation/journalMaj.js"), /sortent de « à justifier »/);
});

// ─── 6. Début du suivi des justificatifs (décision de François du 02/12/2026) ─
const classerSuivi = (debutSuivi, decisions = DECISIONS, mouvements = MVTS) =>
  classerMouvements({ mouvements, comptes: COMPTES, regles: REGLES, decisions, debutSuivi }).parId;

test("18. avant le début du suivi → « avant le suivi » ; Qonto, décisions et crédits restent tels quels ; après : inchangé", () => {
  const sans = classer();
  const p = classerSuivi("2026-03-10");
  assert.deepEqual(p.get("carte"), { etat: ETATS.AVANT_SUIVI, motif: "Antérieur au début du suivi des justificatifs (10/03/2026)", source: SOURCES.AVANT_SUIVI });
  assert.equal(etat(p, "frais"), ETATS.AVANT_SUIVI, "règle automatique : vient après la date");
  assert.equal(etat(p, "vir-iban"), ETATS.AVANT_SUIVI, "IBAN reconnu : vient après la date");
  assert.equal(etat(p, "ext-deb"), ETATS.AVANT_SUIVI);
  assert.equal(etat(p, "pj"), ETATS.JUSTIFIE_QONTO, "un justificatif Qonto ancien reste affiché");
  assert.equal(etat(p, "credit"), ETATS.SANS_OBJET);
  // À partir du jour du début (inclus) : classement inchangé.
  for (const id of ["pair-deb", "pret", "coinc-carte", "amb-1", "amb-2", "impot", "urssaf", "salaire"]) assert.deepEqual(p.get(id), sans.get(id), id);
  // Décision explicite sur un mouvement ancien : affichée telle quelle.
  const dec = classerSuivi("2026-03-10", [{ qonto_transaction_id: "q-carte", decision: "non_requis", motif: "Remboursement fictif" },
    { qonto_transaction_id: "q-frais", decision: "a_justifier", motif: "à voir" }]);
  assert.equal(dec.get("carte").source, SOURCES.DECISION);
  assert.equal(etat(dec, "carte"), ETATS.NON_REQUIS);
  assert.equal(etat(dec, "frais"), ETATS.A_JUSTIFIER);
  assert.equal(LIBELLES_ETATS.avant_suivi, "avant le suivi");
});

test("19. date du suivi : jour de Paris, date inconnue → suite normale, réglage absent ou illisible → aucun « avant le suivi »", () => {
  const minuitParis = [M({ id: "n", compte_id: "A", montant: -5, settled_at: "2026-11-30T23:30:00Z" }), M({ id: "v", compte_id: "A", montant: -5, settled_at: "2026-11-30T22:30:00Z" }),
    M({ id: "x", compte_id: "A", montant: -5, settled_at: null, emitted_at: null })];
  const p = classerSuivi("2026-12-01", DECISIONS, minuitParis);
  assert.equal(etat(p, "n"), ETATS.A_JUSTIFIER, "00 h 30 à Paris le 01/12 : suivi");
  assert.equal(etat(p, "v"), ETATS.AVANT_SUIVI, "23 h 30 à Paris le 30/11 : avant le suivi");
  assert.equal(etat(p, "x"), ETATS.A_JUSTIFIER, "date inconnue : jamais classée « avant le suivi » en silence");
  for (const v of [null, "", "01/12/2026", "2026-13-45x", 42]) {
    assert.ok(![...classerSuivi(v).values()].some((c) => c.etat === ETATS.AVANT_SUIVI), String(v));
  }
  assert.deepEqual(lireDebutSuivi("2026-12-01"), { date: "2026-12-01", erreur: null });
  assert.deepEqual(lireDebutSuivi({ date: "2026-12-01" }), { date: "2026-12-01", erreur: null });
  assert.match(lireDebutSuivi(null).erreur, /non réglée/);
  assert.match(lireDebutSuivi("01/12/2026").erreur, /illisible/);
  assert.equal(dateSuiviLisible("2026-12-01"), "01/12/2026");
  assert.equal(dateSuiviLisible(null), "date inconnue");
  assert.equal(CLE_DEBUT_SUIVI, "banque_debut_suivi_justificatifs");
});

test("20. comptage : « avant le suivi » séparé, jamais dans « à justifier » ni « rien à fournir » ; aucune action possible", () => {
  const p = classerSuivi("2026-03-10");
  const n = compterEtats(MVTS, p);
  const debits = MVTS.filter((m) => m.sens === "debit").length;
  assert.equal(n.a_justifier.nb + n.non_requis.nb + n.justifie_qonto.nb + n.a_confirmer.nb + n.avant_suivi.nb, debits);
  assert.equal(n.avant_suivi.nb, 4, "carte, vir-iban, ext-deb, frais (pj reste « justificatif dans Qonto »)");
  assert.equal(n.avant_suivi.cts, 4210 + 50000 + 120000 + 900);
  assert.equal(n.non_requis.nb, 0, "jamais compté « rien à fournir »");
  const t = totauxSelection(MVTS, p);
  assert.equal(t.nbAJustifier, n.a_justifier.nb);
  assert.deepEqual(t.parEtat.avant_suivi, n.avant_suivi);
  assert.deepEqual(filtrerMouvements(MVTS, { etat: ETATS.AVANT_SUIVI }, p).map((m) => m.id).sort(), Object.keys(Object.fromEntries([...p].filter(([, c]) => c.etat === ETATS.AVANT_SUIVI))).sort());
  const carte = MVTS.find((m) => m.id === "carte");
  for (const a of ["confirmer", "refuser"]) assert.equal(decisionAEnregistrer(carte, p.get("carte"), a).ok, false, a);
  assert.equal(decisionAEnregistrer(carte, p.get("carte"), "non_requis", "abc").ok, false);
});

test("21. page : onglet, compteur et bandeau « date illisible » ; date lue dans planning_config (lecture seule)", () => {
  const page = lire("src/Renovation/PageBanque.jsx");
  assert.match(page, /\[ETATS\.AVANT_SUIVI, "Avant le suivi"\]/);
  assert.match(page, /data-banque-compteur-avant-suivi/);
  assert.match(page, /data-banque-debut-suivi-erreur/);
  assert.match(page, /\[ETATS\.AVANT_SUIVI\]: \{ variant: "neutral"/, "gris neutre");
  assert.match(page, /debutSuivi: debutSuivi\.date/);
  const d = sansCommentaires(lire("src/Renovation/banqueDonnees.js"));
  assert.match(d, /from\("planning_config"\)\.select\("value"\)\.eq\("key", "banque_debut_suivi_justificatifs"\)/);
});

test("22. migrations : commission carte automatique (1 ligne, sauvegarde datée fermée) ; date du suivi (insertion seule)", () => {
  const sql = sansCommentairesSql(migration("banque_commission_carte_automatique")).toLowerCase();
  assert.match(sql, /create table public\.sauvegarde_20261202_banque_regle_commission_carte/);
  assert.match(sql, /alter table public\.sauvegarde_20261202_banque_regle_commission_carte enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.sauvegarde_20261202_banque_regle_commission_carte\s+as restrictive for all to authenticated/);
  assert.match(sql, /revoke all on table public\.sauvegarde_20261202_banque_regle_commission_carte from anon, authenticated/);
  assert.match(sql, /if n <> 1 then\s+raise exception/);
  const updates = [...sql.matchAll(/update public\.(\w+)/g)].map((x) => x[1]);
  assert.deepEqual(updates, ["banque_regles_justificatif"]);
  assert.match(sql, /set application = 'automatique'/);
  assert.match(sql, /valeur = 'frais carte a l etranger'/);
  assert.doesNotMatch(sql, /security definer|create (or replace )?function|as permissive|grant |delete from|drop /);
  const cfg = sansCommentairesSql(migration("banque_debut_suivi_justificatifs")).toLowerCase();
  assert.match(cfg, /insert into public\.planning_config \(key, value, updated_at\)\s+values \('banque_debut_suivi_justificatifs', '"2026-12-01"'::jsonb, now\(\)\)\s+on conflict \(key\) do nothing;/);
  assert.doesNotMatch(cfg, /update |delete |create |alter |drop |grant |policy/);
  assert.match(lire("src/Renovation/journalMaj.js"), /suivis à partir du 1er décembre 2026/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
