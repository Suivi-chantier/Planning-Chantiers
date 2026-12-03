#!/usr/bin/env node
// Vérifie la connexion Qonto (projet « Banque connectée et toutes les
// factures », tâche 1).
//
// Trois parties :
//   1. les règles pures de supabase/functions/qonto-connexion/qontoConnexion.mjs,
//      exécutées pour de vrai sur des réponses Qonto FICTIVES (exemples issus
//      des tests, données fictives) ;
//   2. l'analyse statique de la fonction : appelant admin contrôlé avant toute
//      lecture de la clé, uniquement des GET vers Qonto, clé jamais renvoyée ;
//   3. la migration (table fermée au navigateur, policy restrictive, aucun
//      SECURITY DEFINER), l'écran (admin seulement, aucune page ajoutée) et le
//      Journal des MAJ.
//
// Aucun réseau, aucune base, aucun déploiement.
//   node scripts/verif-qonto-connexion.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ACTIONS, PAGES_MAX, PAR_PAGE, QONTO_API, cheminTransactions, cleMasquee, debutFenetre, detailErreurQonto,
  enteteAuthorization, etatPublic, extraireComptes, finCle, masquerIban, messageErreurQonto, nettoyerMessage,
  nomOrganisation, pageSuivante, resultatCompte, resumeTest, texteMouvements, typeCompte, validerDemande,
} from "../supabase/functions/qonto-connexion/qontoConnexion.mjs";

const lire = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");
const sansCommentaires = (s) => s.split("\n").filter((l) => !/^\s*(\/\/|\*|--)/.test(l)).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// Données fictives (exemple issu des tests, données fictives).
const CLE = "cleFictiveAbcdef0123456789wxyz";
const ORGANISATION = {
  organization: {
    slug: "entreprise-fictive-0000",
    legal_name: "ENTREPRISE FICTIVE",
    bank_accounts: [
      { id: "c-1", name: "Compte principal", iban: "FR7616958000010000000000123", currency: "EUR", balance: 1234.5, status: "active" },
      { id: "c-2", name: "Compte externe", iban: "FR7612345000010000000000999", currency: "EUR", balance_cents: 50000, is_external_account: true },
    ],
  },
};

// ── 1. Module pur ───────────────────────────────────────────────────────────
test("1. module pur : ni Supabase, ni réseau, ni horloge ; façade .js", () => {
  const m = sansCommentaires(lire("supabase/functions/qonto-connexion/qontoConnexion.mjs"));
  assert.doesNotMatch(m, /supabase|fetch\(|Deno\.|Date\.now|new Date\(\)/);
  assert.match(lire("supabase/functions/qonto-connexion/qontoConnexion.js"), /export \* from "\.\/qontoConnexion\.mjs"/);
});

test("2. demandes : trois actions, saisie contrôlée", () => {
  assert.deepEqual([...ACTIONS], ["etat", "enregistrer", "tester"]);
  assert.equal(validerDemande({ action: "supprimer" }).ok, false);
  assert.equal(validerDemande({}).ok, false);
  assert.deepEqual(validerDemande({ action: "tester" }), { ok: true, action: "tester" });
  assert.equal(validerDemande({ action: "enregistrer", login: "", cle: CLE }).ok, false);
  assert.equal(validerDemande({ action: "enregistrer", login: "a b", cle: CLE }).ok, false);
  assert.equal(validerDemande({ action: "enregistrer", login: "a:b", cle: CLE }).ok, false);
  assert.equal(validerDemande({ action: "enregistrer", login: "org-1", cle: "court" }).ok, false);
  assert.equal(validerDemande({ action: "enregistrer", login: "org-1", cle: "avec espace dedans" }).ok, false);
  const ok = validerDemande({ action: "enregistrer", login: "  org-fictive-1234 ", cle: ` ${CLE} ` });
  assert.deepEqual(ok, { ok: true, action: "enregistrer", login: "org-fictive-1234", cle: CLE });
});

test("3. la clé ne sort jamais : seulement ses 4 derniers caractères", () => {
  const e = etatPublic({ login: "org-1", cle_secrete: CLE, enregistre_le: "2026-12-02T10:00:00Z", enregistre_par: "a@b.fr" });
  assert.equal(e.connecte, true);
  assert.equal(e.cle_fin, "wxyz");
  assert.ok(!JSON.stringify(e).includes(CLE.slice(0, -4)));
  assert.equal("cle_secrete" in e, false);
  assert.equal(etatPublic(null).connecte, false);
  assert.equal(etatPublic({ login: "x", cle_secrete: "" }).connecte, false);
  assert.equal(finCle("abc"), "");
  assert.equal(cleMasquee("wxyz"), "•••• wxyz");
  assert.equal(enteteAuthorization("org-1", CLE), `org-1:${CLE}`);
});

test("4. messages de Qonto nettoyés : la clé et les longues chaînes sont masquées", () => {
  const msg = nettoyerMessage(`Invalid key ${CLE} for org-1`, [CLE]);
  assert.ok(!msg.includes(CLE));
  assert.match(msg, /\[masqué\]/);
  assert.ok(!nettoyerMessage("x".repeat(40)).includes("x".repeat(24)));
  assert.equal(detailErreurQonto({ errors: [{ code: "forbidden", detail: "nope" }] }), "forbidden : nope");
  assert.equal(detailErreurQonto({ message: "Unauthorized" }), "Unauthorized");
  assert.match(messageErreurQonto(401), /401/);
  assert.match(messageErreurQonto(0), /n'a pas répondu/);
  assert.match(messageErreurQonto(403, "nope"), /« nope »/);
});

test("5. fenêtre de 30 jours et pagination meta.next_page", () => {
  assert.equal(debutFenetre("2026-12-02T12:00:00.000Z"), "2026-11-02T12:00:00.000Z");
  assert.throws(() => debutFenetre("pas une date"));
  const ch = cheminTransactions({ compteId: "c-1", depuis: "2026-11-02T12:00:00.000Z", page: 2 });
  assert.match(ch, /^\/transactions\?bank_account_id=c-1&settled_at_from=2026-11-02T12%3A00%3A00\.000Z&per_page=100&current_page=2$/);
  assert.match(cheminTransactions({ iban: "FR76X", depuis: "d", page: 1 }), /iban=FR76X/);
  assert.equal(pageSuivante({ current_page: 1, next_page: 2 }, 1), 2);
  assert.equal(pageSuivante({ current_page: 3, next_page: null }, 3), null);
  assert.equal(pageSuivante({ total_pages: 3 }, 1), 2);
  assert.equal(pageSuivante({ total_pages: 3 }, 3), null);
  assert.equal(pageSuivante(null, 1), null);
  assert.equal(pageSuivante({ next_page: 1 }, 1), null, "jamais de boucle sur la même page");
  assert.equal(QONTO_API, "https://thirdparty.qonto.com/v2");
});

test("6. comptes : Qonto / externe, IBAN masqué, solde", () => {
  const comptes = extraireComptes(ORGANISATION);
  assert.equal(nomOrganisation(ORGANISATION), "ENTREPRISE FICTIVE");
  assert.equal(comptes.length, 2);
  assert.equal(comptes[0].type, "qonto");
  assert.equal(comptes[0].iban_masque, "FR76 •••• 0123");
  assert.equal(comptes[0].solde, 1234.5);
  assert.equal(comptes[1].type, "externe");
  assert.equal(comptes[1].solde, 500);
  assert.equal(typeCompte({ iban: "FR7616958000" }), "qonto");
  assert.equal(typeCompte({ iban: "FR7630006000" }), "externe");
  assert.equal(typeCompte({ is_external_account: false, iban: "FR7630006000" }), "qonto");
  assert.equal(typeCompte({}), "inconnu");
  assert.equal(masquerIban(""), "");
  // Doublon entre deux listes : compté une fois.
  const double = extraireComptes({ organization: { bank_accounts: [{ id: "x" }], external_accounts: [{ id: "x" }, { id: "y", is_external_account: true }] } });
  assert.equal(double.length, 2);
  assert.equal(extraireComptes({}).length, 0);
});

test("7. une impossibilité reste visible : compte illisible ≠ 0 mouvement", () => {
  const [qonto, externe] = extraireComptes(ORGANISATION);
  const illisible = resultatCompte(externe, { ok: false, statut: 403, message: messageErreurQonto(403, "forbidden") });
  assert.equal(illisible.lisible, false);
  assert.equal(illisible.mouvements, null);
  assert.equal(illisible.qonto_status, 403);
  assert.match(texteMouvements(illisible), /^Illisible : .*403/);
  assert.doesNotMatch(texteMouvements(illisible), /0 mouvement/);
  // Lecture absente : illisible aussi, jamais 0.
  assert.equal(resultatCompte(qonto, undefined).mouvements, null);

  const externeVide = resultatCompte(externe, { ok: true, nombre: 0 });
  assert.equal(externeVide.a_verifier, true);
  assert.match(texteMouvements(externeVide), /à vérifier/);
  const qontoVide = resultatCompte(qonto, { ok: true, nombre: 0 });
  assert.equal(qontoVide.a_verifier, false);

  const lu = resultatCompte(qonto, { ok: true, nombre: 12, total: 12 });
  assert.equal(texteMouvements(lu), "12 mouvements");
  assert.ok(!("id" in lu) && !("iban" in lu), "ni identifiant interne ni IBAN complet en sortie");
  const ecart = resultatCompte(qonto, { ok: true, nombre: 12, total: 13 });
  assert.match(texteMouvements(ecart), /Qonto en annonce 13/);
  const tronque = resultatCompte(qonto, { ok: true, nombre: PAGES_MAX * PAR_PAGE, tronque: true });
  assert.match(texteMouvements(tronque), /au moins/);

  const resume = resumeTest([lu, illisible, externeVide]);
  assert.equal(resume.nb_comptes, 3);
  assert.equal(resume.illisibles, 1);
  assert.equal(resume.a_verifier, 1);
  assert.equal(resume.mouvements, 12);
  assert.match(resume.texte, /1 compte illisible/);
});

// ── 2. Fonction Edge ────────────────────────────────────────────────────────
const INDEX = sansCommentaires(lire("supabase/functions/qonto-connexion/index.ts"));

test("8. fonction : admin actif vérifié avant toute lecture de la clé", () => {
  assert.match(INDEX, /from "\.\.\/admin-users\/autorisation\.mjs"/);
  const iDecision = INDEX.indexOf("decisionAppelant(");
  const iRefus = INDEX.indexOf("if (!decision.autorise) return");
  const iTable = INDEX.indexOf('from("qonto_connexion")');
  assert.ok(iDecision > 0 && iDecision < iRefus && iRefus < iTable, "contrôle de l'appelant avant la table");
});

test("9. fonction : uniquement des GET vers Qonto, rien d'autre enregistré", () => {
  assert.match(INDEX, /method: "GET"/);
  assert.doesNotMatch(INDEX, /method: "(POST|PUT|PATCH|DELETE)"/);
  const fetchs = INDEX.match(/fetch\(/g) || [];
  assert.equal(fetchs.length, 1, "un seul appel réseau, celui de qontoGet");
  const tables = [...INDEX.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(tables)].sort(), ["qonto_connexion", "utilisateurs"]);
  assert.doesNotMatch(INDEX, /\.from\("utilisateurs"\)\s*\.(insert|update|upsert|delete)/);
  assert.match(INDEX, /include_external_accounts=true/);
});

test("10. fonction : la clé n'est jamais renvoyée ni journalisée", () => {
  assert.doesNotMatch(INDEX, /console\./);
  // Chaque appel json(…) est découpé en comptant les parenthèses.
  const appels = [];
  for (let i = INDEX.indexOf("json({"); i >= 0; i = INDEX.indexOf("json({", i + 1)) {
    let prof = 0, j = i + 4;
    for (; j < INDEX.length; j++) {
      if (INDEX[j] === "(") prof++;
      else if (INDEX[j] === ")" && --prof === 0) break;
    }
    appels.push(INDEX.slice(i, j + 1));
  }
  assert.ok(appels.length >= 8, `${appels.length} réponses trouvées`);
  for (const a of appels) {
    assert.doesNotMatch(a, /cle_secrete|demande\.cle|ligne\.cle|\bauth\b|secrets/, `réponse suspecte : ${a.slice(0, 80)}`);
  }
  assert.match(INDEX, /etatPublic\(await lireLigne\(\)\)/);
  assert.match(lire("supabase/config.toml"), /\[functions\.qonto-connexion\]\s*\nverify_jwt = true/);
});

// ── 3. Migration, écran, journal ────────────────────────────────────────────
test("11. migration : table fermée au navigateur, policy restrictive, aucun SECURITY DEFINER", () => {
  const noms = readdirSync(fileURLToPath(new URL("../supabase/migrations", import.meta.url))).filter((f) => /_qonto_connexion\.sql$/.test(f));
  assert.equal(noms.length, 1);
  const sql = lire(`supabase/migrations/${noms[0]}`).replace(/--[^\n]*/g, "").toLowerCase();
  assert.match(sql, /create table if not exists public\.qonto_connexion/);
  assert.match(sql, /check \(id = 1\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.%i as restrictive for all to authenticated/);
  assert.match(sql, /array\['qonto_connexion'\]/);
  assert.match(sql, /revoke all on table public\.%i from anon, authenticated/);
  const policies = sql.match(/create policy/g) || [];
  assert.equal(policies.length, 1, "aucune policy permissive");
  assert.doesNotMatch(sql, /security definer|create (or replace )?function|grant |drop table|alter table public\.(?!%i)|delete from|update public/);
  assert.match(lire("sql/202612_qonto_connexion_rollback.sql"), /drop table if exists public\.qonto_connexion/);
});

test("12. écran : bloc dans Réglages › Maintenance, admin seulement, aucune page Qonto ajoutée", () => {
  const admin = lire("src/Renovation/Admin.jsx");
  assert.match(admin, /import ConnexionQontoAdmin from "\.\/ConnexionQontoAdmin\.jsx";/);
  assert.match(admin, /\{isAdmin && <ConnexionQontoAdmin T=\{T\} acc=\{acc\} \/>\}/);
  // La connexion n'ajoute aucune page. La page « Banque » (tâche 4, admin
  // seulement) est vérifiée par scripts/verif-banque-page.mjs.
  assert.doesNotMatch(lire("src/access.js"), /qonto/i);
  const ecran = sansCommentaires(lire("src/Renovation/ConnexionQontoAdmin.jsx"));
  assert.match(ecran, /qonto-connexion\/qontoConnexion\.js"/);
  assert.doesNotMatch(ecran, /\.from\(/, "aucune lecture directe de table");
  assert.match(ecran, /Paramètres → Intégrations et partenaires → API/);
  assert.match(ecran, /type="password"/);
  assert.match(ecran, /texteMouvements\(c\)/);
  assert.match(ecran, /État de la connexion inconnu/, "état illisible distinct de « non connecté »");
});

test("13. Journal des MAJ : entrée de la connexion Qonto", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Réglages : connexion à la banque Qonto \(administrateurs\)"/);
});

// ═══════════════════════════════════════════════════════════════════════════
let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`  ✓ ${nom}`); }
  catch (e) { echecs++; console.log(`  ✗ ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
process.exit(echecs ? 1 : 0);
