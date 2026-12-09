#!/usr/bin/env node
// Vérifie la page « Banque » (projet banque-et-factures, tâche 4) : module pur
// src/Renovation/banquePage.mjs, migration de lecture admin, branchements.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// comptes, contreparties, montants et dates inventés.
//   node scripts/verif-banque-page.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  etatSynchroCompte, enteteCompte, filtrerMouvements, totauxSelection, comptesNonCouverts, etatJustificatif,
  libelleCategorie, libelleBanque, periodeParDefaut, messageSynchro, texteDepuis, lireMontantSaisi, jourParis,
  euros, ETATS_SYNCHRO, ETATS_JUSTIFICATIF, SEUIL_SYNCHRO_MINUTES, MENTION_LIAISON,
  estCompteCloture, comptesEtMouvementsAffiches, tresorerieTotale, synchroGlobale, libellePeriode, eurosSigne,
} from "../src/Renovation/banquePage.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const sansCommentairesSql = (src) => src.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── FIXTURES (données fictives) ─────────────────────────────────────────────
const MAINTENANT = "2026-06-15T10:00:00.000Z"; // 12 h à Paris
const COMPTES = [
  { id: "cpt-a", nom: "COMPTE FICTIF A", banque: "qonto", iban: "FR7616958000010000000001234", solde: 1000.5, solde_le: "2026-06-15T09:00:00Z", derniere_synchro_le: "2026-06-15T09:50:00Z", derniere_synchro_erreur: null, actif: true },
  { id: "cpt-b", nom: "COMPTE FICTIF B", banque: "externe", iban: "FR7612345000010000000005678", solde: -20, solde_le: "2026-06-10T09:00:00Z", derniere_synchro_le: "2026-06-10T08:00:00Z", derniere_synchro_erreur: "Qonto refuse l'accès (403).", actif: true },
  { id: "cpt-c", nom: "COMPTE FICTIF C", banque: "qonto", iban: null, solde: null, derniere_synchro_le: null, derniere_synchro_erreur: null, actif: false, statut_qonto: "closed" },
];
const MVTS = [
  { id: "m1", compte_id: "cpt-a", montant: -120.5, sens: "debit", settled_at: "2026-06-14T08:00:00Z", libelle: "CB GRANDE SURFACE FICTIVE", contrepartie: "GRANDE SURFACE FICTIVE", categorie_qonto: "hardware_and_equipment", attachment_ids: [] },
  { id: "m2", compte_id: "cpt-a", montant: 2500, sens: "credit", settled_at: "2026-06-02T08:00:00Z", libelle: "VIR CLIENT EXEMPLE", contrepartie: "CLIENT ÉXEMPLE", categorie_qonto: "other_income", attachment_ids: [] },
  { id: "m3", compte_id: "cpt-b", montant: -45.99, sens: "debit", settled_at: "2026-06-05T08:00:00Z", libelle: "ABONNEMENT FICTIF", contrepartie: "OPERATEUR FICTIF", categorie_qonto: "subscription", attachment_ids: ["pj-1"] },
  { id: "m4", compte_id: "cpt-b", montant: -1000, sens: "debit", settled_at: "2026-05-31T21:30:00Z", libelle: "LOYER", contrepartie: "BAILLEUR FICTIF", categorie_qonto: null, attachment_ids: [] }, // 31/05 23 h 30 UTC+2 → 31/05 à Paris
  { id: "m5", compte_id: "cpt-b", montant: -10, sens: "debit", settled_at: "2026-05-31T22:30:00Z", libelle: "PEAGE", contrepartie: "AUTOROUTE FICTIVE", categorie_qonto: "transport", attachment_ids: [] },   // 01/06 0 h 30 à Paris
  { id: "m6", compte_id: "cpt-a", montant: 0.01, sens: "credit", settled_at: null, emitted_at: "2026-06-15T07:00:00Z", libelle: "INTERETS", contrepartie: "", categorie_qonto: "weird_new_code", attachment_ids: ["pj-2"] },
];

// ─── 1. État de synchronisation ─────────────────────────────────────────────
test("1. à jour / interrompue (erreur ou > 1 h) / jamais — jamais « aucun mouvement »", () => {
  assert.equal(SEUIL_SYNCHRO_MINUTES, 60);
  const a = etatSynchroCompte(COMPTES[0], MAINTENANT);
  assert.equal(a.etat, ETATS_SYNCHRO.A_JOUR);
  assert.equal(a.texte, "À jour (il y a 10 min)");
  assert.equal(a.raison, null);

  const b = etatSynchroCompte(COMPTES[1], MAINTENANT);
  assert.equal(b.etat, ETATS_SYNCHRO.INTERROMPUE);
  assert.equal(b.texte, "Synchronisation interrompue depuis le 10/06/2026 à 10:00");
  assert.equal(b.raison, "Qonto refuse l'accès (403).");

  // Pas d'erreur mais dernière synchro réussie de plus d'une heure.
  const vieux = etatSynchroCompte({ derniere_synchro_le: "2026-06-15T08:59:00Z" }, MAINTENANT);
  assert.equal(vieux.etat, ETATS_SYNCHRO.INTERROMPUE);
  assert.match(vieux.raison, /plus d'une heure \(dernière il y a 1 h 01\)/);
  assert.equal(etatSynchroCompte({ derniere_synchro_le: "2026-06-15T09:00:00Z" }, MAINTENANT).etat, ETATS_SYNCHRO.A_JOUR, "60 min pile : encore à jour");

  // Erreur récente : interrompue même si la synchro réussie date de 5 min.
  assert.equal(etatSynchroCompte({ derniere_synchro_le: "2026-06-15T09:55:00Z", derniere_synchro_erreur: "429" }, MAINTENANT).etat, ETATS_SYNCHRO.INTERROMPUE);

  const c = etatSynchroCompte(COMPTES[2], MAINTENANT);
  assert.equal(c.etat, ETATS_SYNCHRO.JAMAIS);
  assert.match(c.raison, /Aucune synchronisation complète/);
  assert.equal(etatSynchroCompte({ derniere_synchro_erreur: "401" }, MAINTENANT).raison, "401");

  // Heure inconnue : jamais « à jour ».
  assert.equal(etatSynchroCompte(COMPTES[0], null).etat, ETATS_SYNCHRO.INTERROMPUE);
  for (const s of [b, vieux, c]) assert.doesNotMatch(`${s.texte} ${s.raison}`, /aucun mouvement|à jour/i);
});

test("2. en-tête de compte : banque, IBAN masqué, solde, clôture", () => {
  const a = enteteCompte(COMPTES[0], MAINTENANT);
  assert.equal(a.banque, "Qonto");
  assert.equal(a.iban, "FR76 •••• 1234");
  assert.equal(a.solde, 1000.5);
  assert.equal(a.cloture, false);
  const b = enteteCompte(COMPTES[1], MAINTENANT);
  assert.equal(b.banque, "Crédit Agricole (via Qonto)");
  assert.doesNotMatch(b.iban, /12345000010000000005678/, "IBAN jamais en clair");
  const c = enteteCompte(COMPTES[2], MAINTENANT);
  assert.equal(c.iban, "IBAN non fourni");
  assert.equal(c.solde, null, "solde absent ≠ 0");
  assert.equal(c.cloture, true);
  assert.equal(enteteCompte({ id: "x", solde: "12.30" }, MAINTENANT).solde, 12.3);
  assert.equal(libelleBanque("inconnu"), "Banque non identifiée");
});

test("3. texte « il y a … »", () => {
  assert.equal(texteDepuis(0), "à l'instant");
  assert.equal(texteDepuis(5.9), "il y a 5 min");
  assert.equal(texteDepuis(120), "il y a 2 h");
  assert.equal(texteDepuis(130), "il y a 2 h 10");
  assert.equal(texteDepuis(60 * 24 * 3 + 5), "il y a 3 j");
});

// ─── 2. Filtres ─────────────────────────────────────────────────────────────
test("4. période par défaut = mois en cours ; jour à l'heure de Paris", () => {
  assert.deepEqual(periodeParDefaut("2026-06-15"), { du: "2026-06-01", au: "2026-06-15" });
  assert.deepEqual(periodeParDefaut(""), { du: "", au: "" });
  assert.equal(jourParis("2026-05-31T22:30:00Z"), "2026-06-01");
  assert.equal(jourParis("2026-05-31T21:30:00Z"), "2026-05-31");
  assert.equal(jourParis(null), null);
  const ids = filtrerMouvements(MVTS, periodeParDefaut("2026-06-15")).map((m) => m.id);
  assert.deepEqual(ids, ["m6", "m1", "m3", "m2", "m5"], "juin à Paris, du plus récent au plus ancien ; date d'émission si pas de passage en banque");
});

test("5. filtres compte, sens, texte (sans accents, plusieurs mots), montant (valeur absolue)", () => {
  assert.deepEqual(filtrerMouvements(MVTS, { compteId: "cpt-b" }).map((m) => m.id), ["m3", "m5", "m4"]);
  assert.deepEqual(filtrerMouvements(MVTS, { sens: "credit" }).map((m) => m.id), ["m6", "m2"]);
  assert.deepEqual(filtrerMouvements(MVTS, { texte: "client exemple" }).map((m) => m.id), ["m2"], "accent ignoré");
  assert.deepEqual(filtrerMouvements(MVTS, { texte: "abonnement" }).map((m) => m.id), ["m3"], "catégorie traduite cherchable");
  assert.deepEqual(filtrerMouvements(MVTS, { texte: "fictive peage" }).map((m) => m.id), ["m5"]);
  assert.deepEqual(filtrerMouvements(MVTS, { montantMin: "100", montantMax: "1 000,00" }).map((m) => m.id), ["m1", "m4"]);
  assert.deepEqual(filtrerMouvements(MVTS, { montantMin: "-45,99", montantMax: "45.99" }).map((m) => m.id), ["m3"], "signe ignoré, bornes incluses");
  assert.deepEqual(filtrerMouvements(MVTS, { montantMax: "10" }).map((m) => m.id), ["m6", "m5"]);
  assert.deepEqual(filtrerMouvements(MVTS, { compteId: "all", sens: "all", texte: "  " }).length, MVTS.length);
  assert.equal(lireMontantSaisi("abc"), null);
  assert.equal(lireMontantSaisi("1 234,5 €"), 1234.5);
  assert.deepEqual(filtrerMouvements(null, {}), []);
  assert.deepEqual(MVTS.map((m) => m.id), ["m1", "m2", "m3", "m4", "m5", "m6"], "la liste d'origine n'est pas modifiée");
});

test("6. totaux de la sélection, en centimes", () => {
  const t = totauxSelection(MVTS);
  assert.equal(t.nb, 6);
  assert.equal(t.nbDebits, 4);
  assert.equal(t.nbCredits, 2);
  assert.equal(t.debitsCts, 12050 + 4599 + 100000 + 1000);
  assert.equal(t.creditsCts, 250001);
  assert.equal(t.soldeCts, 250001 - 117649);
  assert.equal(t.nbAJustifier, 3, "m3 a un justificatif dans Qonto");
  assert.deepEqual(totauxSelection([]), { nb: 0, nbDebits: 0, nbCredits: 0, debitsCts: 0, creditsCts: 0, soldeCts: 0, nbAJustifier: 0 });
  assert.equal(euros(117649).replace(/\s/g, " "), "1 176,49 €");
});

// ─── 3. Justificatif ────────────────────────────────────────────────────────
test("7. justificatif : à justifier (débit), — (crédit), justificatif dans Qonto", () => {
  assert.deepEqual(etatJustificatif(MVTS[0]), { etat: ETATS_JUSTIFICATIF.A_JUSTIFIER, texte: "à justifier" });
  assert.deepEqual(etatJustificatif(MVTS[1]), { etat: ETATS_JUSTIFICATIF.SANS_OBJET, texte: "—" });
  assert.deepEqual(etatJustificatif(MVTS[2]), { etat: ETATS_JUSTIFICATIF.DANS_QONTO, texte: "justificatif dans Qonto" });
  assert.equal(etatJustificatif(MVTS[5]).etat, ETATS_JUSTIFICATIF.DANS_QONTO);
  assert.match(MENTION_LIAISON, /ne lient rien sans votre clic/);
  assert.doesNotMatch(MENTION_LIAISON, /prochaine étape/, "les propositions existent depuis la tâche 9");
  assert.equal(libelleCategorie("subscription"), "Abonnement");
  assert.equal(libelleCategorie(null), "non classé");
  assert.equal(libelleCategorie("weird_new_code"), "weird new code");
});

// ─── 4. Impossibilité visible ───────────────────────────────────────────────
test("8. comptes non couverts par la synchro sur la période : avertissement", () => {
  const juin = { du: "2026-06-01", au: "2026-06-15" };
  assert.deepEqual(comptesNonCouverts(COMPTES, juin, MAINTENANT).map((c) => c.id), ["cpt-b", "cpt-c"]);
  assert.deepEqual(comptesNonCouverts(COMPTES, { ...juin, compteId: "cpt-a" }, MAINTENANT), []);
  // Période terminée avant la dernière synchro réussie du compte B : rien ne manque.
  assert.deepEqual(comptesNonCouverts(COMPTES, { du: "2026-05-01", au: "2026-05-31", compteId: "cpt-b" }, MAINTENANT), []);
  assert.deepEqual(comptesNonCouverts(COMPTES, { du: "", au: "", compteId: "cpt-b" }, MAINTENANT).map((c) => c.id), ["cpt-b"]);
  const b = comptesNonCouverts(COMPTES, juin, MAINTENANT)[0];
  assert.match(b.texte, /^Synchronisation interrompue depuis le/);
  assert.equal(b.raison, "Qonto refuse l'accès (403).");
});

test("9. message après « Synchroniser maintenant »", () => {
  assert.match(messageSynchro({ ok: true, deja_en_cours: true }).texte, /déjà en cours/);
  assert.deepEqual(messageSynchro({ ok: true, resume: { comptes: 6, complets: 6, en_erreur: 0, mouvements_ecrits: 1 } }),
    { ok: true, texte: "Synchronisation terminée : 6 comptes lus, 1 mouvement enregistré ou mis à jour." });
  assert.equal(messageSynchro({ ok: false, resume: { comptes: 6, complets: 5, en_erreur: 1 } }).ok, false);
  assert.match(messageSynchro({ ok: false, error: "Aucune clé Qonto enregistrée" }).texte, /impossible : Aucune clé Qonto/);
  assert.equal(messageSynchro(null).ok, false);
});

// ─── 5. Module pur ──────────────────────────────────────────────────────────
test("10. module pur (.mjs sans Supabase, sans horloge) + façade .js", () => {
  const m = sansCommentaires(lire("src/Renovation/banquePage.mjs"));
  assert.doesNotMatch(m, /supabase\b(?!\/functions)|Date\.now|new Date\(\)|fetch\(|localStorage/);
  assert.equal(lire("src/Renovation/banquePage.js").trim(), 'export * from "./banquePage.mjs";');
  const d = sansCommentaires(lire("src/Renovation/banqueDonnees.js"));
  assert.doesNotMatch(d, /\.(insert|update|upsert|delete)\(/, "aucune écriture depuis le navigateur");
  // De la réponse brute de Qonto, seul l'IBAN de la contrepartie est lu (tâche 5).
  const lecturesBrut = [...d.matchAll(/\bbrut\b[^"]*/g)].map((x) => x[0]);
  assert.ok(lecturesBrut.length > 0);
  for (const l of lecturesBrut) assert.match(l, /^brut->(transfer|income|direct_debit)->>counterparty_account_number$/, l);
  assert.doesNotMatch(d, /qonto_synchro_verrou|qonto_connexion/);
  const page = lire("src/Renovation/PageBanque.jsx");
  assert.match(page, /data-banque-erreur/, "lecture en échec : message, pas une liste vide");
  assert.match(page, /data-banque-aucun-compte/, "aucun compte lisible ≠ aucun mouvement");
  assert.match(page, /data-banque-non-couverts/);
  assert.match(page, /appelerFonction\("qonto-synchro", \{ body: \{ action: "synchroniser" \} \}\)/);
  assert.match(page, /filtrerMouvements\(affiches\.mouvements, filtres, classements\.parId\)/);
});

// ─── 6. Migration : lecture admin seulement ─────────────────────────────────
test("11. migration : select seul, pour authenticated, via public.is_admin() existante ; verrou et clé restent fermés", () => {
  const fichiers = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => /_banque_lecture_admin\.sql$/.test(f));
  assert.equal(fichiers.length, 1);
  const sql = sansCommentairesSql(lire(`supabase/migrations/${fichiers[0]}`)).toLowerCase();
  const policies = [...sql.matchAll(/create policy (\w+) on public\.(\w+)\s+as (\w+) for (\w+) to (\w+)\s+using \(\(select public\.is_admin\(\)\)\);/g)];
  assert.deepEqual(policies.map((p) => [p[2], p[3], p[4], p[5]]), [
    ["comptes_bancaires", "permissive", "select", "authenticated"],
    ["transactions_bancaires", "permissive", "select", "authenticated"],
  ]);
  const grants = [...sql.matchAll(/grant (\w+) on table public\.(\w+) to (\w+);/g)].map((g) => g.slice(1).join(" "));
  assert.deepEqual(grants, ["select comptes_bancaires authenticated", "select transactions_bancaires authenticated"]);
  assert.doesNotMatch(sql, /security definer|create (or replace )?function|anon|qonto_synchro_verrou|qonto_connexion|insert|update|delete|alter table|drop table|revoke/);
  const rb = lire("sql/202612_banque_lecture_admin_rollback.sql");
  assert.match(rb, /drop policy if exists banque_comptes_lecture_admin/);
  assert.match(rb, /drop policy if exists banque_transactions_lecture_admin/);
});

// ─── 7. Droits d'accès : admin seulement ────────────────────────────────────
test("12. page enregistrée pour admin SEULEMENT (décision du 02/12/2026), auto-grant admin en place, menus et route", () => {
  const acc = lire("src/access.js");
  const pages = acc.slice(acc.indexOf("export const PAGES_RENOVATION"), acc.indexOf("export const PAGES_INVEST"));
  assert.match(pages, /\{ id: "banque",\s+label: "Banque"\s+\}/);
  const bloc = acc.match(/export const ROLE_PAGES_DEFAULT_RENOVATION = \{([\s\S]*?)\n\};/)[1];
  const roles = {};
  for (const m of bloc.matchAll(/(\w+): \[([\s\S]*?)\]/g)) roles[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual(Object.keys(roles).filter((r) => roles[r].includes("banque")), ["admin"]);
  assert.doesNotMatch(acc.slice(acc.indexOf("INVEST_ADMIN_PAGES")), /"banque"/, "rien côté Invest");
  assert.match(acc, /const adminMissing = adminDefault\.filter\(\(p\) => !adminSaved\.includes\(p\)\);/, "auto-grant admin en fin de loadAccessConfig");
  const nav = lire("src/Renovation/Navigation.jsx");
  const repli = nav.match(/const ROLE_PAGES = \{([\s\S]*?)\n\};/)[1];
  for (const m of repli.matchAll(/(\w+): \[([\s\S]*?)\]/g)) {
    assert.equal(m[2].includes('"banque"'), m[1] === "admin", `repli du menu ${m[1]}`);
  }
  for (const liste of ["ALL_NAV_ITEMS", "allNav"]) {
    assert.match(nav.match(new RegExp(`const ${liste} = \\[([\\s\\S]*?)\\n\\];`))[1], /id:"banque"/, liste);
  }
  assert.match(lire("src/App.jsx"), /p==="banque"\s+&& \(canAccess\(role,"banque"\)\s+\? <PageBanque T=\{T\} branch=\{branch\}\/> : <AccesRefuse T=\{T\} page="banque"\/>\)/);
});

test("14. comptes clôturés masqués à l'affichage seulement ; le classement reçoit toujours tous les comptes", () => {
  assert.equal(estCompteCloture(COMPTES[0]), false);
  assert.equal(estCompteCloture(COMPTES[2]), true);
  assert.equal(estCompteCloture({ id: "x", actif: true, statut_qonto: "closed" }), true);
  assert.equal(estCompteCloture({ id: "y", actif: false, statut_qonto: "active" }), true);
  const mvts = [...MVTS, { id: "m7", compte_id: "cpt-c", montant: -5, sens: "debit", settled_at: "2026-03-28T08:00:00Z", libelle: "VIR FICTIF", attachment_ids: [] }];
  const r = comptesEtMouvementsAffiches(COMPTES, mvts);
  assert.deepEqual(r.comptes.map((c) => c.id), ["cpt-a", "cpt-b"]);
  assert.ok(!r.mouvements.some((m) => m.compte_id === "cpt-c"));
  assert.equal(r.mouvements.length, MVTS.length);
  assert.deepEqual(r.masques, [{ id: "cpt-c", nom: "COMPTE FICTIF C", nbMouvements: 1 }]);
  assert.deepEqual(comptesEtMouvementsAffiches(null, null), { comptes: [], mouvements: [], masques: [] });
  const page = sansCommentaires(lire("src/Renovation/PageBanque.jsx"));
  assert.match(page, /classerMouvements\(\{\s*mouvements: donnees\?\.mouvements \|\| \[\], comptes: donnees\?\.comptes \|\| \[\]/, "classement sur tous les comptes et mouvements");
  assert.match(page, /comptesEtMouvementsAffiches\(donnees\?\.comptes, donnees\?\.mouvements\)/);
  for (const appel of ["filtrerMouvements(donnees.mouvements", "comptesNonCouverts(donnees.comptes", "donnees.comptes.map((c) => enteteCompte"]) {
    assert.ok(!page.includes(appel), `affichage sur les comptes visibles seulement : ${appel}`);
  }
  assert.match(page, /data-banque-comptes-clotures-masques/);
  assert.match(page, /clôturé\{[^}]*\} masqué/);
});

test("13. branché dans le workflow factures-v2 ; entrée au Journal des MAJ", () => {
  const wf = lire(".github/workflows/factures-v2.yml");
  assert.match(wf, /node scripts\/verif-banque-page\.mjs/);
  for (const f of ["src/Renovation/banquePage.mjs", "src/Renovation/PageBanque.jsx", "src/Renovation/banqueDonnees.js", "scripts/verif-banque-page.mjs"]) {
    assert.ok(wf.includes(`'${f}'`), f);
  }
  assert.match(lire("src/Renovation/journalMaj.js"), /\{ id: "banque", label: "Banque" \}/);
});

test("15. hero : trésorerie totale des comptes affichés, jamais présentée complète si elle ne l'est pas", () => {
  // Exemple issu des tests, données fictives.
  const a = enteteCompte(COMPTES[0], MAINTENANT); // 1 000,50 €, à jour, solde au 15/06 09:00 UTC
  const b = enteteCompte(COMPTES[1], MAINTENANT); // − 20,00 €, synchro interrompue, solde au 10/06
  const c = enteteCompte(COMPTES[2], MAINTENANT); // solde inconnu
  const aJour2 = { ...a, id: "cpt-d", nom: "COMPTE FICTIF D", solde: 99.5, soldeLe: "2026-06-15T08:00:00Z" };

  const ok = tresorerieTotale([a, aJour2]);
  assert.equal(ok.totalCts, 110000);
  assert.equal(ok.complet, true);
  assert.deepEqual(ok.alertes, []);
  assert.equal(ok.soldeLe, "2026-06-15T08:00:00Z", "date du solde le plus ancien");
  assert.equal(ok.nbComptes, 2);

  const ab = tresorerieTotale([a, b]);
  assert.equal(ab.totalCts, 98050, "somme signée en centimes");
  assert.equal(ab.complet, false);
  assert.deepEqual(ab.synchroInterrompue, ["COMPTE FICTIF B"]);
  assert.match(ab.alertes.join(" "), /Synchronisation interrompue pour COMPTE FICTIF B/);
  assert.equal(ab.soldeLe, "2026-06-10T09:00:00Z");

  const ac = tresorerieTotale([a, { ...c, synchro: a.synchro }]);
  assert.equal(ac.totalCts, 100050);
  assert.equal(ac.complet, false);
  assert.match(ac.alertes[0], /^Total incomplet : solde inconnu pour COMPTE FICTIF C\.$/);
  assert.equal(ac.nbSoldesConnus, 1);

  const sansDate = tresorerieTotale([{ ...a, soldeLe: null }]);
  assert.equal(sansDate.complet, false);
  assert.match(sansDate.alertes.join(" "), /Date du solde inconnue/);

  // Aucun solde connu / aucun compte : total inconnu, jamais 0 €.
  assert.equal(tresorerieTotale([{ ...c, synchro: a.synchro }]).totalCts, null);
  assert.equal(tresorerieTotale([]).totalCts, null);
  assert.equal(tresorerieTotale(null).complet, false);
  assert.match(tresorerieTotale([]).alertes[0], /trésorerie inconnue/);

  assert.equal(eurosSigne(-2000).replace(/\s/g, " "), "− 20,00 €");
  assert.equal(eurosSigne(98050).replace(/\s/g, " "), "980,50 €");
});

test("16. hero : synchro globale (un compte en retard suffit) et libellé de la période", () => {
  const a = enteteCompte(COMPTES[0], MAINTENANT);
  const b = enteteCompte(COMPTES[1], MAINTENANT);
  assert.deepEqual(synchroGlobale([a], MAINTENANT), { etat: ETATS_SYNCHRO.A_JOUR, texte: "À jour il y a 10 min" });
  const g = synchroGlobale([a, b], MAINTENANT);
  assert.equal(g.etat, ETATS_SYNCHRO.INTERROMPUE);
  assert.equal(g.texte, "Synchronisation interrompue (1 compte sur 2)");
  assert.equal(synchroGlobale([b], MAINTENANT).texte, "Synchronisation interrompue");
  assert.equal(synchroGlobale([], MAINTENANT).etat, ETATS_SYNCHRO.JAMAIS);
  assert.notEqual(synchroGlobale([a], null).etat, ETATS_SYNCHRO.A_JOUR, "heure inconnue : jamais « à jour »");

  assert.equal(libellePeriode("2026-06-01", "2026-06-15", "2026-06-15"), "Mois en cours");
  assert.equal(libellePeriode("", "", "2026-06-15"), "Toute la période");
  assert.equal(libellePeriode("2026-05-01", "2026-05-31", "2026-06-15"), "Du 01/05/2026 au 31/05/2026");
  assert.equal(libellePeriode("2026-05-01", "", "2026-06-15"), "Depuis le 01/05/2026");
  assert.equal(libellePeriode("", "2026-05-31", "2026-06-15"), "Jusqu'au 31/05/2026");
  assert.equal(libellePeriode("2026-05-04", "2026-05-04", "2026-06-15"), "Le 04/05/2026");
});

test("17. page : hero partagé du Tableau de bord, trésorerie et synchro lues dans le module, actions conservées", () => {
  const page = sansCommentaires(lire("src/Renovation/PageBanque.jsx"));
  assert.match(page, /import \{ MobileHero, StatusDot, CARD_SHADOW \} from "\.\.\/mobileUI";/, "même hero que le Tableau de bord");
  assert.match(page, /<MobileHero /);
  assert.match(page, /tresorerieTotale\(comptes\)/, "trésorerie sur les comptes affichés (clôturés exclus)");
  assert.match(page, /synchroGlobale\(comptes, maintenant\)/);
  assert.match(page, /data-banque-tresorerie-alertes/, "total incomplet : dit pourquoi");
  assert.match(page, /data-banque-synchroniser onClick=\{synchroniser\}/);
  for (const a of ["data-banque-compteur-a-justifier", "data-banque-compteur-justifies", "data-banque-compteur-avant-suivi", "data-banque-compte",
    "data-banque-lier", "data-banque-confirmer", "data-banque-refuser", "data-banque-pas-de-justificatif", "data-banque-annuler-decision",
    "data-banque-selection-vide", "data-banque-erreur", "data-banque-filtre-etat"]) {
    assert.ok(page.includes(a), a);
  }
  assert.match(page, /totauxSelection\(selectionTousEtats, classements\.parId\)/, "chiffres clés = mêmes totaux que les onglets");
  assert.ok(!/reduce\([^)]*solde/.test(page), "aucun recalcul du solde dans la page");
  // Retouches d'affichage : libellé non ambigu, explication courte + détail complet repliable.
  assert.match(page, /pluriel\(totaux\.nbDebits, "débit"\)\} · net de la période \$\{totaux\.soldeCts/, "tuile Sorties : « net de la période », pas « solde »");
  assert.doesNotMatch(page, /"débit"\)\} · solde /, "« solde » réservé aux soldes de compte");
  const explication = page.match(/<details className="bq-explication" data-banque-explication[\s\S]*?<\/details>/);
  assert.ok(explication, "explication sous les onglets : version courte + « En savoir plus »");
  const [court, detail] = explication[0].split("data-banque-explication-detail");
  assert.ok(detail, "détail complet derrière le lien");
  assert.match(court, /Rien n'est classé ni lié sans votre accord\./);
  assert.match(court, /En savoir plus/);
  for (const t of ["« À confirmer » : proposition d'une règle, rien n'est classé sans votre accord.", "rien n'est lié sans votre clic sur « Lier »",
    "Justificatifs exigés à partir du", "« avant le suivi » (ni justifiés, ni dispensés)", "{MENTION_LIAISON}"]) {
    assert.ok(detail.includes(t), `aucune information supprimée : ${t}`);
  }
  assert.match(page, /title=\{c\.nom\}/, "nom de compte complet au survol (carte)");
  assert.match(page, /title=\{nomCompte\[m\.compte_id\] \|\| "compte inconnu"\}/, "nom de compte complet au survol (tableau)");
  assert.match(lire("src/Renovation/journalMaj.js"), /Page Banque : nouvelle présentation/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
