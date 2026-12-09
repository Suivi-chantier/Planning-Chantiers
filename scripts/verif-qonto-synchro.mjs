#!/usr/bin/env node
// Vérifie l'import des mouvements bancaires Qonto (projet « Banque connectée
// et toutes les factures », tâches 2+3).
//
// Trois parties :
//   1. les règles pures de supabase/functions/qonto-synchro/qontoSynchro.mjs,
//      exécutées pour de vrai sur des réponses Qonto FICTIVES (exemples issus
//      des tests, données fictives) ;
//   2. l'analyse statique de la fonction : porte (secret du cron ou admin
//      actif) avant toute lecture, uniquement des GET vers Qonto, upsert sans
//      suppression, verrou, arrêt sur 429, clé jamais renvoyée ;
//   3. la migration (tables fermées au navigateur, policy restrictive, aucun
//      SECURITY DEFINER), la planification toutes les 15 minutes et le
//      Journal des MAJ.
//
// Aucun réseau, aucune base, aucun déploiement.
//   node scripts/verif-qonto-synchro.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ACTIONS, DEBUT_HISTORIQUE, MARGE_JOURS, bilanCompte, contrepartie, debutLecture, etatSynchro, ligneTransaction,
  lignesComptes, lignesPage, limiteVerrou, messageNonLu429, montantSigne, resumeSynchro, validerDemande, verrouLibre,
} from "../supabase/functions/qonto-synchro/qontoSynchro.mjs";

const lire = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");
const sansCommentaires = (s) => s.split("\n").filter((l) => !/^\s*(\/\/|\*|--)/.test(l)).join("\n");
const migration = (suffixe) => {
  const noms = readdirSync(fileURLToPath(new URL("../supabase/migrations", import.meta.url))).filter((f) => f.endsWith(suffixe));
  assert.equal(noms.length, 1, `une seule migration *${suffixe}`);
  return lire(`supabase/migrations/${noms[0]}`);
};
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// Données fictives (exemple issu des tests, données fictives).
const MAINTENANT = "2026-06-15T10:00:00.000Z";
const ORGANISATION = {
  organization: {
    legal_name: "ENTREPRISE FICTIVE",
    bank_accounts: [
      { id: "c-1", name: "Compte principal", iban: "FR76 1695 8000 0100 0000 0000 123", currency: "EUR", balance_cents: 123450, updated_at: "2026-06-15T09:00:00Z", status: "active" },
      { id: "c-2", name: "Compte externe", iban: "FR7612345000010000000000999", currency: "EUR", balance: 500, is_external_account: true },
      { name: "Compte sans identifiant", iban: "FR7616958000010000000000777" },
      { id: "c-3", name: "Ancien compte", iban: "FR7616958000010000000000555", status: "closed" },
    ],
  },
};
const TX_DEBIT = {
  id: "tx-1", transaction_id: "fictif-1", amount: 42.5, amount_cents: 4250, side: "debit", currency: "EUR",
  label: "FOURNISSEUR FICTIF", clean_counterparty_name: "Fournisseur Fictif", settled_at: "2026-06-10T08:00:00Z",
  emitted_at: "2026-06-09T18:00:00Z", status: "completed", reference: "REF-FICTIVE", category: "supplies",
  operation_type: "card", attachment_ids: ["pj-1"],
};
const TX_CREDIT = { id: "tx-2", amount: "1000.00", side: "credit", currency: "EUR", label: "CLIENT FICTIF", settled_at: "2026-06-11T08:00:00Z", status: "completed" };

// ── 1. Module pur ───────────────────────────────────────────────────────────
test("1. module pur : ni Supabase, ni réseau, ni horloge ; façade .js ; réutilise la tâche 1", () => {
  const m = sansCommentaires(lire("supabase/functions/qonto-synchro/qontoSynchro.mjs"));
  assert.doesNotMatch(m, /supabase|fetch\(|Deno\.|Date\.now|new Date\(\)/);
  assert.match(m, /from "\.\.\/qonto-connexion\/qontoConnexion\.mjs"/);
  assert.match(lire("supabase/functions/qonto-synchro/qontoSynchro.js"), /export \* from "\.\/qontoSynchro\.mjs"/);
  assert.deepEqual([...ACTIONS], ["synchroniser"]);
  assert.equal(validerDemande({}).ok, true);
  assert.equal(validerDemande({ action: "supprimer" }).ok, false);
});

test("2. fenêtre : 01/01/2026 au premier passage, sinon dernière synchro − 3 jours", () => {
  assert.equal(DEBUT_HISTORIQUE, "2025-12-31T23:00:00.000Z", "01/01/2026 0 h, heure de Paris");
  assert.equal(MARGE_JOURS, 3);
  assert.equal(debutLecture(null), DEBUT_HISTORIQUE);
  assert.equal(debutLecture(undefined), DEBUT_HISTORIQUE);
  assert.equal(debutLecture("pas une date"), DEBUT_HISTORIQUE);
  assert.equal(debutLecture("2026-06-15T10:00:00Z"), "2026-06-12T10:00:00.000Z");
  assert.equal(debutLecture("2026-01-02T00:00:00Z"), DEBUT_HISTORIQUE, "jamais avant le 01/01/2026");
});

test("3. montants signés en euros : débit négatif, crédit positif, centimes exacts", () => {
  assert.deepEqual(montantSigne(TX_DEBIT), { montant: -42.5, sens: "debit" });
  assert.deepEqual(montantSigne(TX_CREDIT), { montant: 1000, sens: "credit" });
  assert.deepEqual(montantSigne({ side: "debit", amount_cents: 1 }), { montant: -0.01, sens: "debit" });
  assert.deepEqual(montantSigne({ side: "credit", amount: 0 }), { montant: 0, sens: "credit" });
  assert.equal(montantSigne({ side: "autre", amount: 10 }), null);
  assert.equal(montantSigne({ side: "debit" }), null);
});

test("4. comptes : upsert par identifiant Qonto, Qonto / externe, IBAN complet, solde daté", () => {
  const { lignes, ecartes } = lignesComptes(ORGANISATION, MAINTENANT);
  assert.equal(lignes.length, 3);
  assert.deepEqual(ecartes, ["Compte sans identifiant"], "un compte sans identifiant est écarté et compté");
  const [a, b, c] = lignes;
  assert.equal(a.qonto_id, "c-1");
  assert.equal(a.banque, "qonto");
  assert.equal(a.iban, "FR7616958000010000000000123", "IBAN complet, sans espace");
  assert.equal(a.solde, 1234.5);
  assert.equal(a.solde_le, "2026-06-15T09:00:00.000Z");
  assert.equal(a.actif, true);
  assert.equal(b.banque, "externe");
  assert.equal(b.solde, 500);
  assert.equal(b.solde_le, MAINTENANT, "sans date chez Qonto : heure de la lecture");
  assert.equal(c.actif, false, "compte clôturé : inactif, jamais supprimé");
  for (const l of lignes) {
    assert.ok(!("derniere_synchro_le" in l), "l'upsert des comptes ne touche jamais la date de synchro");
  }
});

test("5. mouvement Qonto → ligne : tous les champs, réponse brute conservée, importe_le jamais écrasé", () => {
  const r = ligneTransaction(TX_DEBIT, "uuid-compte", MAINTENANT);
  assert.equal(r.ok, true);
  const l = r.ligne;
  assert.equal(l.qonto_transaction_id, "tx-1");
  assert.equal(l.compte_id, "uuid-compte");
  assert.equal(l.montant, -42.5);
  assert.equal(l.sens, "debit");
  assert.equal(l.devise, "EUR");
  assert.equal(l.settled_at, "2026-06-10T08:00:00.000Z");
  assert.equal(l.emitted_at, "2026-06-09T18:00:00.000Z");
  assert.equal(l.statut_qonto, "completed");
  assert.equal(l.libelle, "FOURNISSEUR FICTIF");
  assert.equal(l.contrepartie, "Fournisseur Fictif");
  assert.equal(l.reference, "REF-FICTIVE");
  assert.equal(l.categorie_qonto, "supplies");
  assert.equal(l.type_operation, "card");
  assert.deepEqual(l.attachment_ids, ["pj-1"]);
  assert.equal(l.brut, TX_DEBIT);
  assert.equal(l.mis_a_jour_le, MAINTENANT);
  assert.ok(!("importe_le" in l), "importe_le garde la date du premier import");
  assert.deepEqual(ligneTransaction(TX_CREDIT, "u", MAINTENANT).ligne.attachment_ids, []);
  assert.equal(contrepartie({ counterparty: { name: "Nom objet" }, label: "L" }), "Nom objet");
  assert.equal(contrepartie({ label: "Libellé seul" }), "Libellé seul");
  assert.equal(ligneTransaction({ side: "debit", amount: 1 }, "u", MAINTENANT).ok, false, "sans identifiant");
  assert.equal(ligneTransaction({ id: "x", amount: 1 }, "u", MAINTENANT).ok, false, "sans sens");
  assert.equal(ligneTransaction(TX_DEBIT, null, MAINTENANT).ok, false, "sans compte");
});

test("6. page : aucun doublon, mouvements illisibles comptés (jamais ignorés en silence)", () => {
  const { lignes, erreurs } = lignesPage([TX_DEBIT, TX_CREDIT, { ...TX_DEBIT, label: "MODIFIÉ" }, { side: "debit" }], "u", MAINTENANT);
  assert.equal(lignes.length, 2);
  assert.equal(lignes.find((l) => l.qonto_transaction_id === "tx-1").libelle, "MODIFIÉ", "la dernière version l'emporte");
  assert.equal(erreurs.length, 1);
  assert.deepEqual(lignesPage(null, "u", MAINTENANT), { lignes: [], erreurs: [] });
});

test("7. une impossibilité reste visible : seule une lecture complète avance la date de synchro", () => {
  const ok = bilanCompte({ complet: true, lus: 3, ecrits: 3 }, MAINTENANT);
  assert.deepEqual(ok, { derniere_synchro_le: MAINTENANT, derniere_tentative_le: MAINTENANT, derniere_synchro_erreur: null });
  const ko = bilanCompte({ complet: false, message: "Qonto limite le nombre d'appels (429)" }, MAINTENANT);
  assert.ok(!("derniere_synchro_le" in ko), "une lecture interrompue ne touche pas la date de synchro");
  assert.match(ko.derniere_synchro_erreur, /429/);
  assert.match(bilanCompte(undefined, MAINTENANT).derniere_synchro_erreur, /raison inconnue/);
  assert.match(messageNonLu429(), /429.*passage suivant/);

  const f = (d) => d.slice(0, 10);
  assert.equal(etatSynchro({ derniere_synchro_le: "2026-06-15T10:00:00Z" }, f), "À jour au 2026-06-15");
  assert.match(etatSynchro({ derniere_synchro_le: "2026-06-14T10:00:00Z", derniere_synchro_erreur: "403" }, f), /^Synchronisation interrompue depuis le 2026-06-14/);
  assert.match(etatSynchro({ derniere_synchro_erreur: "401" }), /^Jamais synchronisé : 401/);
  assert.equal(etatSynchro({}), "Jamais synchronisé");
  assert.doesNotMatch(etatSynchro({ derniere_synchro_erreur: "x" }), /aucun mouvement|À jour/i);
});

test("8. verrou : libre, pris, libéré, abandonné après 10 minutes", () => {
  assert.equal(limiteVerrou(MAINTENANT), "2026-06-15T09:50:00.000Z");
  assert.equal(verrouLibre(null, MAINTENANT), true);
  assert.equal(verrouLibre({ pris_le: null }, MAINTENANT), true);
  assert.equal(verrouLibre({ pris_le: "2026-06-15T09:58:00Z" }, MAINTENANT), false, "passage en cours");
  assert.equal(verrouLibre({ pris_le: "2026-06-15T09:58:00Z", libere_le: "2026-06-15T09:59:00Z" }, MAINTENANT), true);
  assert.equal(verrouLibre({ pris_le: "2026-06-15T09:40:00Z" }, MAINTENANT), true, "passage abandonné");
});

test("9. résumé : uniquement des nombres agrégés", () => {
  const r = resumeSynchro([{ complet: true, lus: 5, ecrits: 5 }, { complet: false, lus: 2, ecrits: 1 }]);
  assert.deepEqual(r, { comptes: 2, complets: 1, en_erreur: 1, mouvements_lus: 7, mouvements_ecrits: 6 });
});

// ── 2. Fonction Edge ────────────────────────────────────────────────────────
const INDEX = sansCommentaires(lire("supabase/functions/qonto-synchro/index.ts"));

test("10. fonction : porte (secret du cron ou admin actif) avant le verrou et la clé", () => {
  assert.match(INDEX, /from "\.\.\/admin-users\/autorisation\.mjs"/);
  assert.match(INDEX, /Deno\.env\.get\("PROGBAT_BILLING_CRON_SECRET"\)/);
  assert.match(INDEX, /req\.headers\.get\("x-progbat-cron-secret"\)/);
  assert.match(INDEX, /await egal\(secretRecu, secretCron\)/);
  const iDecision = INDEX.indexOf("if (!decision.autorise) return");
  const iVerrou = INDEX.indexOf('from("qonto_synchro_verrou")');
  const iCle = INDEX.indexOf('from("qonto_connexion")');
  assert.ok(iDecision > 0 && iDecision < iVerrou && iVerrou < iCle, "porte, puis verrou, puis clé");
  assert.match(lire("supabase/config.toml"), /\[functions\.qonto-synchro\]\s*\nverify_jwt = false/);
});

test("11. fonction : uniquement des GET vers Qonto, upsert sans suppression", () => {
  assert.match(INDEX, /method: "GET"/);
  assert.doesNotMatch(INDEX, /method: "(POST|PUT|PATCH|DELETE)"/);
  assert.equal((INDEX.match(/fetch\(/g) || []).length, 1, "un seul appel réseau, celui de qontoGet");
  assert.match(INDEX, /include_external_accounts=true/);
  assert.doesNotMatch(INDEX, /\.delete\(/, "aucune suppression");
  assert.match(INDEX, /from\("transactions_bancaires"\)\.upsert\(lignes, \{ onConflict: "qonto_transaction_id" \}\)/);
  assert.match(INDEX, /\.upsert\(lignesC, \{ onConflict: "qonto_id" \}\)/);
  assert.doesNotMatch(INDEX, /\.from\("(utilisateurs|qonto_connexion)"\)\s*\.(insert|update|upsert)/);
});

test("12. fonction : verrou pris atomiquement et toujours rendu ; arrêt immédiat sur 429", () => {
  assert.match(INDEX, /\.or\(`pris_le\.is\.null,pris_le\.lt\."\$\{limiteVerrou\(debutPassage\)\}"`\)/);
  assert.match(INDEX, /deja_en_cours: true/);
  const iFinally = INDEX.lastIndexOf("finally {");
  assert.ok(INDEX.slice(iFinally).includes('from("qonto_synchro_verrou")'), "verrou rendu dans finally");
  assert.match(INDEX, /if \(r\.statut === 429\) arret429 = true/);
  assert.match(INDEX, /if \(arret429\) \{\s*lecture = \{ complet: false, message: messageNonLu429\(\)/);
  assert.match(INDEX, /bilanCompte\(lecture, new Date\(\)\.toISOString\(\)\)/);
});

test("13. fonction : la clé ne sort jamais, journal agrégé", () => {
  const journaux = INDEX.split("\n").filter((l) => /console\./.test(l));
  for (const l of journaux) assert.doesNotMatch(l, /cle_secrete|auth\b|iban|libelle|montant/, `journal suspect : ${l.trim()}`);
  for (let i = INDEX.indexOf("json({"); i >= 0; i = INDEX.indexOf("json({", i + 1)) {
    const a = INDEX.slice(i, INDEX.indexOf("\n", i));
    assert.doesNotMatch(a, /cle_secrete|connexion\.|\bauth\b|secrets\b(?!\))/, `réponse suspecte : ${a.slice(0, 80)}`);
  }
});

// ── 3. Migrations, journal ──────────────────────────────────────────────────
test("14. migration : 3 tables fermées au navigateur, policy restrictive, aucun SECURITY DEFINER", () => {
  const sql = migration("_banque_comptes_transactions.sql").replace(/--[^\n]*/g, "").toLowerCase();
  for (const t of ["comptes_bancaires", "transactions_bancaires", "qonto_synchro_verrou"]) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${t} \\(`));
  }
  assert.match(sql, /qonto_id\s+text not null unique/);
  assert.match(sql, /qonto_transaction_id\s+text not null unique/);
  assert.match(sql, /montant\s+numeric\(14,2\) not null/);
  assert.match(sql, /brut\s+jsonb not null/);
  assert.match(sql, /on public\.transactions_bancaires \(compte_id, settled_at desc\)/);
  assert.match(sql, /array\['comptes_bancaires', 'transactions_bancaires', 'qonto_synchro_verrou'\]/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.%i as restrictive for all to authenticated/);
  assert.match(sql, /revoke all on table public\.%i from anon, authenticated/);
  assert.equal((sql.match(/create policy/g) || []).length, 1, "aucune policy permissive");
  assert.doesNotMatch(sql, /security definer|create (or replace )?function|grant |drop table|delete from|update public/);
  assert.match(lire("sql/202612_banque_comptes_transactions_rollback.sql"), /drop table if exists public\.transactions_bancaires/);
});

test("15. planification : toutes les 15 minutes, même mécanisme que le cron ProGBat", () => {
  const sql = migration("_qonto_synchro_planifiee.sql").replace(/--[^\n]*/g, "");
  assert.match(sql, /cron\.schedule\(\s*'qonto-synchro',\s*'\*\/15 \* \* \* \*'/);
  assert.match(sql, /functions\/v1\/qonto-synchro/);
  assert.match(sql, /'x-progbat-cron-secret', \(select decrypted_secret from vault\.decrypted_secrets where name = 'progbat_billing_cron_secret'\)/);
  assert.match(sql, /"action":"synchroniser"/);
  assert.doesNotMatch(sql.toLowerCase(), /security definer|create (or replace )?function|create policy|grant |alter table/);
});

test("16. Journal des MAJ : entrée de l'import bancaire", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Banque : les mouvements Qonto et Crédit Agricole arrivent dans l'application"/);
  assert.match(j, /toutes les 15 minutes/);
});

// ═══════════════════════════════════════════════════════════════════════════
let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`  ✓ ${nom}`); }
  catch (e) { echecs++; console.log(`  ✗ ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
process.exit(echecs ? 1 : 0);
