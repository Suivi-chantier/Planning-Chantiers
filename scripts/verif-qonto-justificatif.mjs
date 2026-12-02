#!/usr/bin/env node
// Vérifie l'affichage des justificatifs déjà déposés dans Qonto (projet
// « Banque connectée et toutes les factures », tâche 10).
//
// Trois parties :
//   1. les règles pures de supabase/functions/qonto-justificatif/qontoJustificatif.mjs,
//      exécutées pour de vrai sur des réponses Qonto FICTIVES (exemple issu des
//      tests, données fictives) ;
//   2. l'analyse statique de la fonction : appelant admin contrôlé avant toute
//      lecture, pièce vérifiée sur le mouvement en base avant l'appel à Qonto,
//      uniquement des GET, rien d'enregistré, clé jamais renvoyée ;
//   3. l'écran (page Banque), la configuration, le workflow et le Journal des MAJ.
//
// Aucun réseau, aucune base, aucun déploiement.
//   node scripts/verif-qonto-justificatif.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DUREE_LIEN_DEFAUT_MIN, MARGE_EXPIRATION_S, PIECES_MAX, adresseSure, cheminPiece, estIdentifiant,
  expirationDansAdresse, lienExpire, miseEnFormePiece, nbPiecesQonto, pieceEnErreur, piecesAutorisees,
  piecesDuMouvement, reponseJustificatifs, tailleLisible, typeLisible, validerDemande,
} from "../supabase/functions/qonto-justificatif/qontoJustificatif.mjs";

const lire = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");
const sansCommentaires = (s) => s.split("\n").filter((l) => !/^\s*(\/\/|\*|--|#)/.test(l)).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// Données fictives (exemple issu des tests, données fictives).
const MVT = "11111111-2222-4333-8444-555555555555";
const P1 = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const P2 = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const AUTRE = "cccccccc-dddd-4eee-8fff-000000000000";
const MOUVEMENT = { id: MVT, attachment_ids: [P1, P2.toUpperCase(), P1, "pas-un-id"] };
const OBTENU = "2026-12-02T10:00:00.000Z";

// ── 1. Module pur ───────────────────────────────────────────────────────────
test("1. module pur : ni Supabase, ni réseau, ni horloge ; façade .js", () => {
  const m = sansCommentaires(lire("supabase/functions/qonto-justificatif/qontoJustificatif.mjs"));
  assert.doesNotMatch(m, /supabase|fetch\(|Deno\.|Date\.now|new Date\(\)|localStorage/);
  assert.match(lire("supabase/functions/qonto-justificatif/qontoJustificatif.js"), /export \* from "\.\/qontoJustificatif\.mjs"/);
});

test("2. demande : mouvement obligatoire, identifiants valides seulement", () => {
  assert.equal(validerDemande({}).ok, false);
  assert.equal(validerDemande({ mouvement_id: "1; drop table" }).statut, 400);
  assert.deepEqual(validerDemande({ mouvement_id: MVT.toUpperCase() }), { ok: true, mouvementId: MVT, pieceId: null });
  assert.deepEqual(validerDemande({ mouvement_id: MVT, piece_id: P1 }), { ok: true, mouvementId: MVT, pieceId: P1 });
  assert.equal(validerDemande({ mouvement_id: MVT, piece_id: "../organization" }).ok, false);
  assert.equal(estIdentifiant(P1), true);
  assert.equal(estIdentifiant(42), false);
});

test("3. seules les pièces enregistrées sur CE mouvement peuvent être demandées", () => {
  assert.deepEqual(piecesDuMouvement(MOUVEMENT), [P1, P2]);
  assert.equal(nbPiecesQonto(MOUVEMENT), 2);
  assert.equal(nbPiecesQonto({ attachment_ids: [] }), 0);
  assert.equal(nbPiecesQonto({}), 0);
  assert.deepEqual(piecesAutorisees(MOUVEMENT), { ok: true, ids: [P1, P2], tronque: false });
  assert.deepEqual(piecesAutorisees(MOUVEMENT, P2), { ok: true, ids: [P2], tronque: false });
  const autre = piecesAutorisees(MOUVEMENT, AUTRE);
  assert.equal(autre.ok, false); assert.equal(autre.statut, 403);
  assert.equal(piecesAutorisees(null).statut, 404);
  assert.equal(piecesAutorisees({ id: MVT, attachment_ids: [] }).statut, 409);
  const beaucoup = { attachment_ids: Array.from({ length: PIECES_MAX + 2 }, (_, i) => `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`) };
  const r = piecesAutorisees(beaucoup);
  assert.equal(r.ids.length, PIECES_MAX); assert.equal(r.tronque, true);
});

test("4. chemin Qonto : GET /attachments/{id}, identifiant contrôlé", () => {
  assert.equal(cheminPiece(P1), `/attachments/${P1}`);
  assert.throws(() => cheminPiece("../transactions"));
});

test("5. réponse Qonto mise en forme : nom, type, taille, adresse temporaire", () => {
  const p = miseEnFormePiece(P1, {
    attachment: { id: P1, file_name: "facture-fictive.pdf", file_size: "245760", file_content_type: "application/pdf", created_at: "2026-11-30T08:00:00Z", url: "https://stockage.exemple.test/f.pdf?sig=abc" },
  }, OBTENU);
  assert.equal(p.ok, true);
  assert.equal(p.nom, "facture-fictive.pdf");
  assert.equal(p.type, "application/pdf");
  assert.equal(p.taille, 245760);
  assert.equal(p.url, "https://stockage.exemple.test/f.pdf?sig=abc");
  assert.equal(p.expire_le, new Date(Date.parse(OBTENU) + DUREE_LIEN_DEFAUT_MIN * 60_000).toISOString());
  assert.equal(p.expiration_lue, false);
  assert.equal(p.probante, null);
  // Variantes : pièce à la racine, temporary_url, filename.
  const v = miseEnFormePiece(P2, { filename: "ticket.jpg", temporary_url: "https://x.exemple.test/t.jpg", content_type: "image/jpeg", size: 1000 }, OBTENU);
  assert.equal(v.ok, true); assert.equal(v.nom, "ticket.jpg"); assert.equal(v.url, "https://x.exemple.test/t.jpg"); assert.equal(v.taille, 1000);
  // Pièce probante fournie à part.
  const pr = miseEnFormePiece(P1, { attachment: { file_name: "a.pdf", url: "https://x.exemple.test/a", probative_attachment: { status: "available", url: "https://x.exemple.test/p" } } }, OBTENU);
  assert.equal(pr.probante.url, "https://x.exemple.test/p");
});

test("6. sans adresse de téléchargement : erreur lisible, jamais un faux succès", () => {
  const sans = miseEnFormePiece(P1, { attachment: { file_name: "a.pdf" } }, OBTENU);
  assert.equal(sans.ok, false);
  assert.match(sans.erreur, /sans adresse de téléchargement/);
  assert.equal(sans.url, undefined);
  assert.equal(miseEnFormePiece(P1, null, OBTENU).ok, false);
  // Adresse non https refusée (javascript:, data:, http:).
  for (const u of ["javascript:alert(1)", "data:text/html,x", "http://x.exemple.test/a", "pas une adresse"]) {
    assert.equal(adresseSure(u), null, u);
    assert.equal(miseEnFormePiece(P1, { attachment: { url: u } }, OBTENU).ok, false, u);
  }
  // Toutes les pièces illisibles → réponse en échec avec le message de Qonto.
  const rep = reponseJustificatifs([pieceEnErreur(P1, "Qonto ne trouve pas cette ressource (404).")]);
  assert.equal(rep.ok, false);
  assert.match(rep.error, /404/);
  assert.equal(reponseJustificatifs([]).ok, false);
  const mixte = reponseJustificatifs([pieceEnErreur(P1, "x"), miseEnFormePiece(P2, { url: "https://x.exemple.test/b" }, OBTENU)], { tronque: true, obtenuLe: OBTENU });
  assert.equal(mixte.ok, true); assert.equal(mixte.lisibles, 1); assert.equal(mixte.illisibles, 1); assert.equal(mixte.tronque, true); assert.equal(mixte.error, null);
});

test("7. expiration : lue dans une adresse signée, sinon délai prudent ; « lien expiré »", () => {
  const signee = "https://s3.exemple.test/f.pdf?X-Amz-Date=20261202T100000Z&X-Amz-Expires=1800&X-Amz-Signature=abc";
  assert.equal(expirationDansAdresse(signee), "2026-12-02T10:30:00.000Z");
  assert.equal(expirationDansAdresse("https://x.exemple.test/f?Expires=1796205600"), new Date(1796205600 * 1000).toISOString());
  assert.equal(expirationDansAdresse("https://x.exemple.test/f"), null);
  const p = miseEnFormePiece(P1, { attachment: { url: signee } }, OBTENU);
  assert.equal(p.expiration_lue, true);
  assert.equal(p.expire_le, new Date(Date.parse("2026-12-02T10:30:00.000Z") - MARGE_EXPIRATION_S * 1000).toISOString());
  assert.equal(lienExpire(p, "2026-12-02T10:10:00.000Z"), false);
  assert.equal(lienExpire(p, "2026-12-02T10:29:30.000Z"), true);
  assert.equal(lienExpire({ ok: true, url: "https://x", expire_le: null }, OBTENU), true, "sans date connue : considéré expiré");
  assert.equal(lienExpire(pieceEnErreur(P1, "x"), OBTENU), true);
});

test("8. affichage : taille et type lisibles", () => {
  assert.equal(tailleLisible(500), "500 o");
  assert.equal(tailleLisible(245760), "240 ko");
  assert.equal(tailleLisible(1572864), "1,5 Mo");
  assert.equal(tailleLisible(null), null);
  assert.equal(typeLisible("application/pdf"), "PDF");
  assert.equal(typeLisible("image/jpeg"), "image JPG");
  assert.equal(typeLisible(null), null);
});

// ── 2. Fonction Edge ────────────────────────────────────────────────────────
const INDEX = sansCommentaires(lire("supabase/functions/qonto-justificatif/index.ts"));

test("9. fonction : admin actif vérifié avant toute lecture ; pièce vérifiée sur le mouvement avant Qonto", () => {
  assert.match(INDEX, /from "\.\.\/admin-users\/autorisation\.mjs"/);
  const iRefus = INDEX.indexOf("if (!decision.autorise) return");
  const iMvt = INDEX.indexOf('from("transactions_bancaires")');
  const iPieces = INDEX.indexOf("piecesAutorisees(mouvement, demande.pieceId)");
  const iRefusPiece = INDEX.indexOf("if (!autorisees.ok) return");
  const iCle = INDEX.indexOf('from("qonto_connexion")');
  const iQonto = INDEX.indexOf("qontoGet(cheminPiece(");
  assert.ok(INDEX.indexOf("decisionAppelant(") > 0 && iRefus > 0);
  assert.ok(iRefus < iMvt && iMvt < iPieces && iPieces < iRefusPiece && iRefusPiece < iCle && iCle < iQonto, "ordre des contrôles");
  assert.match(INDEX, /for \(const id of autorisees\.ids\)/, "seules les pièces autorisées sont demandées");
});

test("10. fonction : uniquement des GET vers Qonto, rien d'enregistré", () => {
  assert.match(INDEX, /method: "GET"/);
  assert.doesNotMatch(INDEX, /method: "(POST|PUT|PATCH|DELETE)"/);
  assert.equal((INDEX.match(/fetch\(/g) || []).length, 1, "un seul appel réseau, celui de qontoGet");
  const tables = [...INDEX.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(tables)].sort(), ["qonto_connexion", "transactions_bancaires", "utilisateurs"]);
  assert.doesNotMatch(INDEX, /\.(insert|update|upsert|delete)\(/);
  assert.doesNotMatch(INDEX, /\.storage\b|\.rpc\(/);
});

test("11. fonction : la clé n'est jamais renvoyée ni journalisée", () => {
  assert.doesNotMatch(INDEX, /console\./);
  const appels = [];
  for (let i = INDEX.indexOf("json("); i >= 0; i = INDEX.indexOf("json(", i + 1)) {
    let prof = 0, j = i + 4;
    for (; j < INDEX.length; j++) {
      if (INDEX[j] === "(") prof++;
      else if (INDEX[j] === ")" && --prof === 0) break;
    }
    appels.push(INDEX.slice(i, j + 1));
  }
  assert.ok(appels.length >= 8, `${appels.length} réponses trouvées`);
  for (const a of appels) assert.doesNotMatch(a, /cle_secrete|ligne\.|\bauth\b|secrets/, `réponse suspecte : ${a.slice(0, 80)}`);
  assert.match(INDEX, /nettoyerMessage\(detailErreurQonto/);
  assert.match(INDEX, /messageErreurQonto\(/);
  assert.match(lire("supabase/config.toml"), /\[functions\.qonto-justificatif\]\s*\nverify_jwt = true/);
});

// ── 3. Écran, workflow, journal ─────────────────────────────────────────────
test("12. écran : bouton sur la page Banque, ouverture dans un nouvel onglet, lien expiré géré", () => {
  const page = lire("src/Renovation/PageBanque.jsx");
  assert.match(page, /import JustificatifsQonto from "\.\/JustificatifsQonto\.jsx";/);
  assert.match(page, /<JustificatifsQonto key=\{`jq-\$\{m\.id\}`\} T=\{T\} mouvement=\{m\}/);
  const ecran = sansCommentaires(lire("src/Renovation/JustificatifsQonto.jsx"));
  assert.match(ecran, /qonto-justificatif\/qontoJustificatif\.js"/);
  assert.match(ecran, /appelerFonction\("qonto-justificatif", \{ body: \{ mouvement_id: mouvement\.id \} \}\)/);
  assert.match(ecran, /Voir le justificatif \(Qonto\)/);
  assert.match(ecran, /target="_blank" rel="noopener noreferrer"/);
  assert.match(ecran, /lienExpire\(p, maintenant\)/);
  assert.match(ecran, /Lien expiré/);
  assert.match(ecran, /Recharger/);
  assert.match(ecran, /Justificatif non affiché : /, "erreur visible, jamais une liste vide");
  assert.doesNotMatch(ecran, /\.from\(|localStorage|sessionStorage/, "rien d'enregistré côté navigateur");
  // Liaison : simple signalement, le classement ne change pas.
  const panneau = lire("src/Renovation/PanneauLiaisonBanque.jsx");
  assert.match(panneau, /data-banque-liaison-deja-qonto/);
  assert.match(page, /nbPiecesQonto=\{nbPiecesQonto\(mouvementPanneau\)\}/);
  assert.doesNotMatch(lire("src/access.js"), /qonto/i, "aucune page ajoutée");
});

test("13. branché dans le workflow factures-v2 ; entrée au Journal des MAJ", () => {
  const wf = lire(".github/workflows/factures-v2.yml");
  assert.match(wf, /node scripts\/verif-qonto-justificatif\.mjs/);
  for (const f of ["supabase/functions/qonto-justificatif/**", "src/Renovation/JustificatifsQonto.jsx", "scripts/verif-qonto-justificatif.mjs"]) {
    assert.ok(wf.includes(`'${f}'`), f);
  }
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Banque : voir les justificatifs déjà déposés dans Qonto"/);
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies.`);
if (echecs) process.exit(1);
