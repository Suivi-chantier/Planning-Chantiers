#!/usr/bin/env node
// Vérifie la source publique des « Actualités » du site www.groupe-profero.com (tâche 17b du projet
// portail-client-invest) : GET /api/opportunite-publique?actualites=1, lu côté serveur par le site.
//   - interrupteur planning_config « site_actualites_public » FERMÉ par défaut : ouvert seulement pour exactement
//     {"visible_public": true} ; fermé = aucun article, et la table des articles n'est même pas lue ;
//   - ouvert : seulement les articles au statut « valide » (jamais un brouillon ni un refusé) ;
//   - colonnes privées jamais servies (decide_par_email, motif_refus, alertes, element_ids, rubriques,
//     valideur_requis, redaction_id, cree_le, statut), jamais lues non plus (select listé, jamais *) ;
//   - mention « Information générale, ne constitue pas un conseil personnalisé. » imposée ; sources réduites à
//     nom / lien http(s) / date, une donnée manquante reste visible (null, jamais inventée) ;
//   - route : lecture seule, aucun paramètre du visiteur lu, erreurs = 503 sans cache, cache court sinon ;
//   - aucune nouvelle fonction Vercel, aucune migration, aucun droit pour anon ; module pur ; workflow ; journal.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci
//   node scripts/verif-actualites-publiques.mjs
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { lire, lanceur } from "./lib/banc-invest.mjs";
import {
  interrupteurSiteOuvert, reponsePublique, reponseFermee, articlePublic, sourcePublique, slugArticle, slugTexte, dateIso,
  CLE_INTERRUPTEUR_SITE, COLONNES_LUES, COLONNES_PRIVEES, MENTION_PUBLIQUE, ARTICLES_PUBLICS_MAX, FORME_SLUG,
} from "../src/Invest/quotidien/actualitesPubliques.mjs";

const { test, lancer } = lanceur();
const require = createRequire(import.meta.url);
const { creerHandler } = require("../api/opportunite-publique.js");
const { lireActualitesPubliques, CACHE_ACTUALITES } = require("../api/_lib/actualitesPubliquesRoute.js");
const { creerLimiteur } = require("../api/_lib/limiteDebit.js");
const mod = await import("../src/Invest/quotidien/actualitesPubliques.mjs");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

// ── Données fictives ──────────────────────────────────────────────────────────────────────────────
const OUVERT = { visible_public: true };
const SECRET_EMAIL = "valideur.secret@example.test";
const SECRET_MOTIF = "MOTIF-REFUS-SECRET";
const prive = () => ({
  decide_par_email: SECRET_EMAIL, motif_refus: SECRET_MOTIF, alertes: { a_verifier: ["ALERTE-SECRETE"] },
  element_ids: ["00000000-0000-4000-8000-00000000e1e1"], rubriques: ["RUBRIQUE-SECRETE"], valideur_requis: "VALIDEUR-SECRET",
  redaction_id: "00000000-0000-4000-8000-0000000000aa", cree_le: "2026-01-01T00:00:00Z",
});
const article = (n, statut, extra = {}) => ({
  id: `0000000${n}-1111-4222-8333-44445555666${n}`, edition: `2026-03-0${n}`, sujet: "taux",
  titre: `Titre fictif n° ${n} — élévation`, chapo: `Chapô fictif ${n}.`, corps: `Paragraphe A ${n}.\n\nParagraphe B ${n}.`,
  impact: `Impact fictif ${n}.`, mention: MENTION_PUBLIQUE, decide_le: statut === "brouillon" ? null : `2026-03-0${n}T08:00:00Z`,
  sources: [{ nom: "Source fictive", lien: "https://www.example.org/texte", date_publication: "2026-03-01", interne: "SOURCE-INTERNE" }],
  statut, ...prive(), ...extra,
});
const LIGNES = [article(1, "valide"), article(2, "brouillon"), article(3, "refuse"), article(4, "valide")];

/** Faux client Supabase (clé de service) : journalise chaque lecture, refuse toute écriture. */
function fausseBase({ reglage, lignes = LIGNES, erreurCfg = false, erreurArticles = false } = {}) {
  const journal = [];
  const admin = {
    journal,
    from(table) {
      const q = { table, select: null, filtres: [], ordres: [], limite: null };
      journal.push(q);
      const b = {
        select(c) { q.select = c; return b; },
        eq(c, v) { q.filtres.push([c, v]); return b; },
        order(c, o) { q.ordres.push([c, o]); return b; },
        limit(n) { q.limite = n; return b; },
        async maybeSingle() {
          if (erreurCfg) return { data: null, error: { message: "panne" } };
          return { data: reglage === undefined ? null : { value: reglage }, error: null };
        },
        then(ok, ko) {
          const r = erreurArticles ? { data: null, error: { message: "panne" } } : { data: lignes, error: null };
          return Promise.resolve(r).then(ok, ko);
        },
        insert() { throw new Error("écriture interdite"); }, update() { throw new Error("écriture interdite"); },
        upsert() { throw new Error("écriture interdite"); }, delete() { throw new Error("écriture interdite"); },
      };
      return b;
    },
    rpc() { throw new Error("aucune fonction de base appelée"); },
  };
  return admin;
}
function fausseReponse() {
  const r = { statut: null, entetes: {}, corps: undefined };
  return Object.assign(r, {
    setHeader(k, v) { r.entetes[k.toLowerCase()] = v; },
    status(s) { r.statut = s; return r; },
    send(c) { r.corps = c; return r; },
    end() { return r; },
  });
}
async function appeler(base, { method = "GET", query = { actualites: "1" }, configure = true, limiteur = creerLimiteur() } = {}) {
  const h = creerHandler({ configure, admin: () => base, limiteur, maintenant: () => new Date("2026-03-10T00:00:00Z"), chargerApp: async () => null });
  const res = fausseReponse();
  await h({ method, query, headers: { "x-real-ip": "203.0.113.7" } }, res);
  return res;
}

// ── 1. Interrupteur ──────────────────────────────────────────────────────────────────────────────
test("1. interrupteur fermé par défaut : ouvert SEULEMENT pour exactement {\"visible_public\": true}", () => {
  assert.equal(CLE_INTERRUPTEUR_SITE, "site_actualites_public");
  assert.equal(interrupteurSiteOuvert(OUVERT), true);
  for (const v of [undefined, null, {}, true, "true", 1, [], [OUVERT], { visible_public: "true" }, { visible_public: 1 },
    { visible_public: false }, { visible_public: true, autre: 1 }, { visible_clients: true }, { Visible_public: true }])
    assert.equal(interrupteurSiteOuvert(v), false, JSON.stringify(v));
});
test("2. fermé (ligne absente ou autre valeur) : aucun article, aucun compte, même si des articles validés existent", () => {
  for (const reglage of [undefined, null, { visible_public: false }, { visible_clients: true }]) {
    assert.deepEqual(reponsePublique({ reglage, lignes: LIGNES }), { ouvert: false, articles: [] });
  }
  assert.deepEqual(reponseFermee(), { ouvert: false, articles: [] });
});
test("3. route fermée : la table des articles n'est JAMAIS lue ; seule la clé de l'interrupteur est demandée", async () => {
  const base = fausseBase({ reglage: undefined });
  const r = await lireActualitesPubliques({ admin: base, mod });
  assert.deepEqual(r, { ok: true, reponse: { ouvert: false, articles: [] } });
  assert.deepEqual(base.journal.map((q) => q.table), ["planning_config"]);
  assert.deepEqual(base.journal[0].filtres, [["key", "site_actualites_public"]]);
  assert.equal(base.journal[0].select, "value");
});

// ── 2. Articles validés seulement, colonnes publiables seulement ─────────────────────────────────
test("4. ouvert : seulement les articles « valide » (jamais un brouillon ni un refusé), même si la lecture en renvoyait", () => {
  const r = reponsePublique({ reglage: OUVERT, lignes: LIGNES });
  assert.equal(r.ouvert, true);
  assert.deepEqual(r.articles.map((a) => a.titre), ["Titre fictif n° 1 — élévation", "Titre fictif n° 4 — élévation"]);
  for (const statut of ["brouillon", "refuse", "en_attente", "VALIDE", "", null, undefined]) assert.equal(articlePublic(article(5, "valide", { statut })), null, String(statut));
  assert.equal(articlePublic(article(5, "valide", { titre: "  " })), null, "titre vide");
  assert.equal(articlePublic(article(5, "valide", { id: "pas-un-uuid" })), null, "identifiant illisible");
});
test("5. colonnes privées jamais servies : liste blanche exacte, aucune valeur interne dans le JSON", () => {
  const r = reponsePublique({ reglage: OUVERT, lignes: LIGNES });
  const cles = ["chapo", "corps", "edition", "impact", "mention", "publie_le", "rubrique", "slug", "sources", "sujet", "titre"];
  for (const a of r.articles) {
    assert.deepEqual(Object.keys(a).sort(), cles);
    for (const s of a.sources) assert.deepEqual(Object.keys(s).sort(), ["date_publication", "lien", "nom"]);
  }
  const json = JSON.stringify(r);
  for (const c of [...COLONNES_PRIVEES, "statut", "interne"]) assert.ok(!json.includes(`"${c}"`), `clé privée servie : ${c}`);
  for (const v of [SECRET_EMAIL, SECRET_MOTIF, "ALERTE-SECRETE", "RUBRIQUE-SECRETE", "VALIDEUR-SECRET", "SOURCE-INTERNE", "e1e1", "0000000000aa", "brouillon", "refuse"])
    assert.ok(!json.includes(v), `valeur interne servie : ${v}`);
});
test("6. route ouverte : select listé (jamais *), aucune colonne privée lue, statut = valide, plus récents d'abord, plafond", async () => {
  const base = fausseBase({ reglage: OUVERT });
  const r = await lireActualitesPubliques({ admin: base, mod });
  assert.equal(r.ok, true);
  assert.equal(r.reponse.articles.length, 2);
  assert.deepEqual(base.journal.map((q) => q.table), ["planning_config", "invest_quotidien_articles"]);
  const q = base.journal[1];
  assert.equal(q.select, COLONNES_LUES);
  assert.ok(!q.select.includes("*"));
  const lues = q.select.split(",").map((c) => c.trim());
  assert.deepEqual(lues, ["id", "edition", "sujet", "titre", "chapo", "corps", "impact", "mention", "sources", "decide_le", "statut"]);
  for (const c of COLONNES_PRIVEES) assert.ok(!lues.includes(c), c);
  assert.deepEqual(q.filtres, [["statut", "valide"]]);
  assert.deepEqual(q.ordres, [["edition", { ascending: false }], ["decide_le", { ascending: false }]]);
  assert.equal(q.limite, ARTICLES_PUBLICS_MAX);
  const beaucoup = Array.from({ length: ARTICLES_PUBLICS_MAX + 5 }, (_, i) => article(1, "valide", { id: `${String(i).padStart(8, "0")}-1111-4222-8333-444455556661` }));
  assert.equal(reponsePublique({ reglage: OUVERT, lignes: beaucoup }).articles.length, ARTICLES_PUBLICS_MAX);
});

// ── 3. Contenu : mention, sources, adresses ──────────────────────────────────────────────────────
test("7. mention obligatoire imposée ; sources : lien http(s) seulement, donnée manquante = null (jamais inventée)", () => {
  const a = articlePublic(article(1, "valide", { mention: "autre chose", sources: [
    { nom: "A", lien: "javascript:alert(1)", date_publication: "2026-02-30" }, { nom: "", lien: "https://ok.example/x" }, "texte", null,
  ] }));
  assert.equal(a.mention, "Information générale, ne constitue pas un conseil personnalisé.");
  assert.deepEqual(a.sources, [{ nom: "A", lien: null, date_publication: null }, { nom: "Source", lien: "https://ok.example/x", date_publication: null }]);
  assert.deepEqual(sourcePublique({ nom: "B", lien: "http://x.example/y", date_publication: "2026-12-09" }), { nom: "B", lien: "http://x.example/y", date_publication: "2026-12-09" });
  assert.deepEqual(a.corps, ["Paragraphe A 1.", "Paragraphe B 1."]);
  assert.equal(a.rubrique, "Taux");
  assert.equal(articlePublic(article(1, "valide", { sujet: "inconnu" })).rubrique, "Actualité");
  assert.equal(articlePublic(article(1, "valide", { decide_le: null })).publie_le, null, "date de validation absente : null");
  assert.equal(dateIso("2026-02-29"), null);
  assert.equal(dateIso("2028-02-29"), "2028-02-29");
});
test("8. une adresse par article : stable, lisible, unique (8 caractères de l'identifiant), forme contrôlée", () => {
  const s = slugArticle({ id: "6a403bda-5f95-4370-bb80-7d03f378303d", edition: "2026-12-15", titre: "Un arrêté attribue le label « gestion des copropriétés en difficulté » — cœur" });
  assert.equal(s, "2026-12-15-un-arrete-attribue-le-label-gestion-des-coproprietes-en-difficulte-6a403bda", "coupé entre deux mots");
  assert.equal(slugTexte("cœur Æther"), "coeur-aether");
  assert.ok(FORME_SLUG.test(s), s);
  assert.equal(slugTexte("Crédit immobilier : le taux moyen à 3,23 % en octobre"), "credit-immobilier-le-taux-moyen-a-3-23-en-octobre");
  assert.ok(slugTexte("x".repeat(200)).length <= 70);
  assert.equal(slugArticle({ id: "6a403bda-5f95-4370-bb80-7d03f378303d", edition: "2026-12-15", titre: "!!!" }), "2026-12-15-article-6a403bda");
  assert.equal(slugArticle({ id: "abc", edition: "2026-12-15", titre: "t" }), null);
  const doublon = reponsePublique({ reglage: OUVERT, lignes: [article(1, "valide"), article(1, "valide")] });
  assert.equal(doublon.articles.length, 1, "même article lu deux fois : servi une fois");
  for (const non of ["../etc", "2026-12-15-x", "2026-12-15-Titre-6a403bda", "2026-12-15-a b-6a403bda"]) assert.equal(FORME_SLUG.test(non), false, non);
});

// ── 4. Route HTTP (fonction publique existante) ──────────────────────────────────────────────────
test("9. GET ?actualites=1 : fermé = 200 { ouvert: false, articles: [] } ; ouvert = articles validés ; cache court ; noindex", async () => {
  const f = await appeler(fausseBase({ reglage: undefined }));
  assert.equal(f.statut, 200);
  assert.deepEqual(JSON.parse(f.corps), { ouvert: false, articles: [] });
  assert.equal(f.entetes["cache-control"], CACHE_ACTUALITES);
  assert.match(CACHE_ACTUALITES, /^public, max-age=0, s-maxage=60, stale-while-revalidate=60$/);
  const o = await appeler(fausseBase({ reglage: OUVERT }));
  assert.equal(o.statut, 200);
  const r = JSON.parse(o.corps);
  assert.equal(r.ouvert, true);
  assert.deepEqual(r.articles.map((a) => a.slug.slice(-8)), ["00000001", "00000004"]);
  assert.match(o.entetes["x-robots-tag"], /noindex/);
  assert.equal(o.entetes["content-type"], "application/json; charset=utf-8");
  assert.equal(o.entetes["access-control-allow-origin"], undefined, "aucune ouverture aux navigateurs d'autres sites : lue de serveur à serveur");
});
test("10. impossibilité visible : base illisible = 503 sans cache (jamais « aucun article ») ; non configuré = 503 ; trop de requêtes = 429 ; autre méthode = 405", async () => {
  for (const base of [fausseBase({ erreurCfg: true }), fausseBase({ reglage: OUVERT, erreurArticles: true })]) {
    const r = await appeler(base);
    assert.equal(r.statut, 503);
    assert.equal(r.entetes["cache-control"], "no-store");
    assert.ok(!String(r.corps).includes("articles"));
  }
  assert.equal((await appeler(fausseBase({ reglage: OUVERT }), { configure: false })).statut, 503);
  const limiteur = creerLimiteur({ max: 1 });
  assert.equal((await appeler(fausseBase({ reglage: OUVERT }), { limiteur })).statut, 200);
  assert.equal((await appeler(fausseBase({ reglage: OUVERT }), { limiteur })).statut, 429);
  const p = await appeler(fausseBase({ reglage: OUVERT }), { method: "PUT" });
  assert.equal(p.statut, 405);
  const h = await appeler(fausseBase({ reglage: OUVERT }), { method: "HEAD" });
  assert.equal(h.statut, 200);
  assert.equal(h.corps, undefined);
});
test("11. aucun paramètre du visiteur n'entre dans les lectures ; la bibliothèque ne voit jamais la requête ; lecture seule", async () => {
  const base = fausseBase({ reglage: OUVERT });
  const r = await appeler(base, { query: { actualites: "1", statut: "brouillon", colonnes: "*", limite: "9999", jeton: "x" } });
  assert.equal(JSON.parse(r.corps).articles.length, 2);
  assert.deepEqual(base.journal[1].filtres, [["statut", "valide"]]);
  const lib = sansCommentaires(lire("api/_lib/actualitesPubliquesRoute.js"));
  assert.ok(!/req\.query|req\.body|req\.headers/.test(lib.replace(/deps\.ipDe\(req\)/, "")), "aucun paramètre lu");
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(lib), "aucune écriture, aucune fonction de base");
  assert.equal((lib.match(/\.from\(/g) || []).length, 2, "deux lectures : réglage, articles");
  const api = lire("api/opportunite-publique.js");
  assert.match(api, /if \(String\(\(req\.query && req\.query\.actualites\) \|\| ""\) === "1"\) return creerGestionnaireActualites/);
});

// ── 5. Ce qui ne change pas : fonctions, base, droits ────────────────────────────────────────────
test("12. aucune nouvelle fonction Vercel ; aucune migration ; aucun droit pour anon ; le réglage n'est jamais écrit", () => {
  const fonctions = readdirSync(new URL("../api", import.meta.url)).filter((f) => f.endsWith(".js"));
  assert.equal(fonctions.length, 11, fonctions.join(", "));
  const migrations = readdirSync(new URL("../supabase/migrations", import.meta.url));
  for (const m of migrations) assert.ok(!lire(`supabase/migrations/${m}`).includes("site_actualites_public"), `migration touchant l'interrupteur du site : ${m}`);
  for (const f of ["api/_lib/actualitesPubliquesRoute.js", "src/Invest/quotidien/actualitesPubliques.mjs"]) {
    const s = sansCommentaires(lire(f));
    assert.ok(!/\banon\b|grant |service_role_key|SUPABASE_SERVICE/i.test(s), `${f} : ni droit ni clé`);
  }
});
test("13. module pur (.mjs, aucun accès, aucune horloge) et façade .js", () => {
  const pur = sansCommentaires(lire("src/Invest/quotidien/actualitesPubliques.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(\)|fetch\(|process\.|console\./.test(pur), "aucun accès, aucune horloge");
  assert.deepEqual([...pur.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["../../Portail/actualitesVue.mjs"]);
  assert.equal(lire("src/Invest/quotidien/actualitesPubliques.js").trim(), 'export * from "./actualitesPubliques.mjs";');
});
test("14. workflow : une étape dans le lot dependances-4, jamais en double ; journal des mises à jour en langage métier", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.equal([...wf.matchAll(/run: node scripts\/verif-actualites-publiques\.mjs/g)].length, 1);
  const i = wf.indexOf("run: node scripts/verif-actualites-publiques.mjs");
  assert.ok(i > wf.indexOf("\n  dependances-4:") && i < wf.indexOf("\n  pglite-0-3:"), "lot dependances-4");
  assert.match(wf.slice(wf.lastIndexOf("- name:", i), i), /^- name: '[^\n]*'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+$/);
  const j = lire("src/Renovation/journalMaj.js");
  const t = j.indexOf("Site www.groupe-profero.com : rubrique « Actualités » prête");
  assert.ok(t > j.indexOf("export const JOURNAL_MAJ"), "entrée présente");
  const e = j.slice(j.lastIndexOf("{", t), j.indexOf("\n  },", t));
  for (const m of ["seulement les articles validés", "Information générale, ne constitue pas un conseil personnalisé.", "fermée"]) assert.ok(e.includes(m), m);
  assert.ok(!/\.mjs|supabase|policy|SECURITY|rpc|planning_config|service_role/i.test(e), "langage métier");
});

await lancer();
