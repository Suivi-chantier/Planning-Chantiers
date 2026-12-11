#!/usr/bin/env node
// Vérifie la tâche 15 du projet portail-client-invest : collecte des sources du quotidien immobilier.
//   - migration 20261211130000 : 3 tables avec profero_collaborateurs_seulement, lecture collaborateurs Invest
//     (CRM ou Structuration), écriture service_role seulement, unicité par élément de source, motif obligatoire
//     pour un échec ou une source non configurée, aucune fonction, créneau pg_cron lun-ven 6 h 15 Paris ;
//     retour arrière avec sauvegarde ;
//   - module pur : lecture des échantillons figés (aucun appel réseau), dates, fenêtre, week-end, filtre INSEE,
//     réponse inattendue = ÉCHEC (jamais « rien de nouveau »), clé absente = « non configurée », aucun secret
//     dans un motif ;
//   - job du dispatcher : une ligne par source et par passage, sources indépendantes, doublons jamais réenregistrés ;
//   - écran (onglet « Quotidien » des Réglages Invest) : états distincts, rendu du vrai composant ;
//   - banc sur un VRAI PostgreSQL (PGlite) : droits, contraintes, unicité, retour arrière.
// Données : exemple issu des tests, données fictives (aucune donnée réelle). Aucun appel réseau.
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-quotidien-collecte.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ID, J, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import * as Q from "../src/Invest/quotidien/quotidienCollecte.mjs";
import { LECTURES, MAINTENANT } from "./lib/quotidienCollecteExemples.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261211130000_quotidien_collecte.sql";
const ROLLBACK_F = "sql/202612_quotidien_collecte_rollback.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const INSTRUCTIONS = CODE.replace(/comment on [\s\S]*?';\n/g, "");
const blancs = (t) => String(t || "").replace(/\s+/g, " ").trim();
const ECH = (f) => readFileSync(join(racine, "scripts/lib/quotidien-echantillons", f), "utf8");
const LUNDI = "2026-12-14", JEUDI = "2026-12-10";
const TABLES = ["invest_quotidien_passages", "invest_quotidien_collectes", "invest_quotidien_elements"];
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const lireS = (id, f, edition = LUNDI) => Q.lireSource(Q.sourceParId(id), ECH(f), { edition });
const echoue = (fn, motif) => { let e = null; try { fn(); } catch (x) { e = x; } assert.ok(e, "aurait dû échouer"); if (motif) assert.match(e.message, motif); return e; };

// ── 1. Migration (lecture du SQL) ───────────────────────────────────────────────────────────────
test("1. migration : 3 tables et leurs index, aucune fonction, aucune suppression, jamais invest_dossier_etapes", () => {
  const creations = [...INSTRUCTIONS.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["table public.invest_quotidien_passages", "index invest_quotidien_passages_debut_idx",
    "table public.invest_quotidien_collectes", "index invest_quotidien_collectes_source_idx",
    "table public.invest_quotidien_elements", "index invest_quotidien_elements_edition_idx"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(INSTRUCTIONS.replace(/\$cmd\$[\s\S]*?\$cmd\$/g, "")), "aucune suppression ni renommage");
  assert.ok(!/security\s+definer/i.test(INSTRUCTIONS), "aucune fonction SECURITY DEFINER");
  assert.ok(!/invest_dossier_etapes/.test(INSTRUCTIONS), "jamais invest_dossier_etapes");
  assert.ok(!/\b(insert into|update)\s+public\./i.test(INSTRUCTIONS), "aucune donnée écrite par la migration");
  assert.ok(!/alter table public\.(?!invest_quotidien_(passages|collectes|elements)\b)/i.test(INSTRUCTIONS), "aucune autre table modifiée");
  assert.ok(!/\bportail_|to anon\b/i.test(INSTRUCTIONS.replace(/revoke all[^;]*;/g, "")), "rien d'ouvert au portail client ni à anon");
});
test("2. RLS : RESTRICTIVE profero_collaborateurs_seulement + lecture CRM / Structuration sur chaque table, écriture service_role seulement", () => {
  const b = blancs(CODE);
  for (const t of TABLES) {
    assert.match(b, new RegExp(`alter table public\\.${t} enable row level security;`));
    assert.match(b, new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t} as restrictive for all to authenticated using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`));
    assert.match(b, new RegExp(`create policy ${t}_lecture on public\\.${t} for select to authenticated using \\(\\(select public\\.invest_peut_voir\\('crm'\\)\\) or \\(select public\\.invest_peut_voir\\('structuration'\\)\\)\\);`));
    assert.match(b, new RegExp(`revoke all on public\\.${t} from public, anon, authenticated;`));
  }
  const grants = [...b.matchAll(/grant ([\w, ]+) on public\.(\w+) to (\w+);/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`);
  assert.deepEqual(grants, TABLES.flatMap((t) => [`select ${t} authenticated`, `select, insert, update ${t} service_role`]));
  assert.equal([...b.matchAll(/create policy /g)].length, 6, "aucune autre policy");
});
test("3. contraintes : statuts, motif obligatoire hors réussite, unicité passage × source et source × élément, liens https", () => {
  const b = blancs(CODE);
  assert.match(b, /constraint invest_quotidien_collectes_une_par_passage unique \(passage_id, source_id\)/);
  assert.match(b, /constraint invest_quotidien_elements_unique unique \(source_id, cle\)/);
  assert.match(b, /check \(statut in \('reussie', 'echec', 'non_configuree'\)\)/);
  assert.deepEqual(Q.STATUTS_COLLECTE, ["reussie", "echec", "non_configuree"]);
  assert.match(b, /check \(statut = 'reussie' or length\(btrim\(coalesce\(motif, ''\)\)\) > 0\)/);
  assert.match(b, /check \(statut = 'reussie' or \(nb_retenus = 0 and nb_nouveaux = 0\)\)/);
  assert.match(b, /check \(statut in \('en_cours', 'termine'\)\)/);
  assert.match(b, /check \(lien ~ '\^https:\/\/' and length\(lien\) <= 600\)/);
  const rub = (b.match(/check \(rubrique in \(([^)]*)\)\)/) || [])[1];
  assert.deepEqual(rub.split(",").map((x) => x.trim().replace(/'/g, "")), Q.RUBRIQUES_QUOTIDIEN, "rubriques = celles de la skill");
  for (const s of Q.SOURCES_QUOTIDIEN) assert.match(s.id, /^[a-z][a-z_]{1,39}$/, `identifiant de source ${s.id} accepté par la base`);
});
test("4. créneau : lun-ven 4 h 15 et 5 h 15 UTC, n'agit qu'à 6 h Paris, clé du Vault, ?job=quotidien_collecte", () => {
  assert.match(SQL, /select cron\.schedule\(\s+'quotidien_collecte',\s+'15 4,5 \* \* 1-5',/);
  assert.match(SQL, /if extract\(hour from \(now\(\) at time zone 'Europe\/Paris'\)\) <> 6 then\s+return;/);
  assert.match(SQL, /from vault\.decrypted_secrets where name = 'cron_secret'/);
  assert.match(SQL, /url := 'https:\/\/planning-chantiers\.vercel\.app\/api\/cron-dispatcher\?job=quotidien_collecte'/);
  assert.match(SQL, /select cron\.unschedule\(jobname\) from cron\.job where jobname = 'quotidien_collecte';/);
});

// ── 2. Module pur ───────────────────────────────────────────────────────────────────────────────
test("5. module pur : ni réseau, ni base, ni horloge ; façade front", () => {
  const code = sansCommentaires(lire("src/Invest/quotidien/quotidienCollecte.mjs"));
  assert.ok(!/supabase|fetch\s*\(|Date\.now|new Date\(\s*\)|process\.env|import\s/.test(code), "aucun accès extérieur");
  assert.equal(lire("src/Invest/quotidien/quotidienCollecte.js").trim().split("\n").pop(), 'export * from "./quotidienCollecte.mjs";');
});
test("6. catalogue : sources officielles de la skill, aucune presse ; clés pour Banque de France, Légifrance, Judilibre", () => {
  assert.deepEqual(Q.SOURCES_QUOTIDIEN.map((s) => s.id), ["banque_de_france", "legifrance", "judilibre", "bofip", "service_public", "anil", "insee"]);
  for (const s of Q.SOURCES_QUOTIDIEN) {
    assert.ok(Q.RUBRIQUES_QUOTIDIEN.includes(s.rubrique), s.id);
    for (const u of [s.url, s.site].filter(Boolean)) assert.match(new URL(u).hostname, /(^|\.)(banque-france\.fr|legifrance\.gouv\.fr|courdecassation\.fr|impots\.gouv\.fr|service-public\.gouv\.fr|anil\.org|insee\.fr)$/, `${s.id} : source officielle`);
  }
  assert.deepEqual(Q.sourceParId("banque_de_france").cles, ["WEBSTAT_API_KEY"]);
  assert.deepEqual(Q.sourceParId("legifrance").cles, ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET"]);
  assert.deepEqual(Q.sourceParId("judilibre").cles, ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET"]);
  for (const id of ["bofip", "service_public", "anil", "insee"]) assert.deepEqual(Q.sourceParId(id).cles, [], `${id} ouverte`);
});
test("7. BOFiP (échantillon figé) : 2 retenus, 1 trop ancien ; dates « publié le » ; lundi = récapitulatif du week-end", () => {
  const r = lireS("bofip", "bofip.xml");
  assert.deepEqual(r.compte, { lus: 3, retenus: 2, anciens: 1, hors_sujet: 0, illisibles: 0 });
  assert.deepEqual(r.elements.map((e) => [e.date_publication, e.periode, e.rubrique]), [["2026-12-10", "week_end", "fiscalite"], ["2026-12-12", "week_end", "fiscalite"]]);
  assert.equal(r.elements[0].titre, "RFPI - Précisions fictives sur les revenus fonciers d'un exemple");
  assert.equal(r.elements[0].lien, "https://bofip.impots.gouv.fr/bofip/99001-PGP.html/ACTU-2099-00001");
  const jeudi = lireS("bofip", "bofip.xml", JEUDI);
  assert.deepEqual(jeudi.elements.map((e) => e.periode), ["jour", "jour"], "un jeudi : jamais « week_end »");
});
test("8. flux RSS valide sans élément = source lue, rien de nouveau (0, pas une erreur)", () => {
  assert.deepEqual(lireS("bofip", "bofip-vide.xml"), { elements: [], compte: { lus: 0, retenus: 0, anciens: 0, hors_sujet: 0, illisibles: 0 } });
});
test("9. INSEE : filtre logement / loyers / construction compté (hors_sujet), heure GMT convertie en jour de Paris", () => {
  const r = lireS("insee", "insee.xml");
  assert.deepEqual(r.compte, { lus: 3, retenus: 2, anciens: 0, hors_sujet: 1, illisibles: 0 });
  assert.deepEqual(r.elements.map((e) => [e.date_publication, e.periode]), [["2026-12-12", "week_end"], ["2026-12-14", "jour"]]);
  assert.equal(r.elements[1].resume, "Indice fictif publié pour les tests.", "CDATA et balises retirés");
});
test("10. service-public.fr et ANIL (pages HTML figées) : cartes lues, doublons fusionnés, liens relatifs rendus absolus, « 1er décembre »", () => {
  const sp = lireS("service_public", "service-public.html");
  assert.deepEqual(sp.compte, { lus: 3, retenus: 1, anciens: 1, hors_sujet: 0, illisibles: 0 });
  assert.equal(sp.elements[0].cle, "https://www.service-public.gouv.fr/particuliers/actualites/A99901");
  assert.equal(Q.lireDate("Publié le 1er décembre 2026"), "2026-12-01");
  const an = lireS("anil", "anil.html");
  assert.equal(an.elements.length, 2);
  assert.equal(an.elements[0].lien, "https://www.anil.org/actualites-evenements/details/exemple-fictif-encadrement-des-loyers/");
  assert.equal(an.elements[0].titre, "Exemple fictif : l'encadrement des LOYers prolongé", "balises en ligne retirées sans espace parasite");
  assert.equal(an.elements[0].resume, "Résumé fictif d'une actualité de l’ANIL…");
});
test("11. Webstat, Légifrance, Judilibre (format documenté, contenu fictif) : lus ; série Webstat vide = ÉCHEC, jamais « rien de nouveau »", () => {
  const w = lireS("banque_de_france", "webstat.json");
  assert.equal(w.elements.length, 2);
  assert.match(w.elements[0].titre, /2026-10 : 9,99 %$/);
  assert.equal(w.elements[0].date_publication, null, "une période n'est pas une date de publication : jamais écartée comme ancienne");
  echoue(() => Q.lireSource(Q.sourceParId("banque_de_france"), '{"results": []}', { edition: LUNDI }), /série Webstat introuvable/);
  const l = lireS("legifrance", "legifrance.json");
  assert.deepEqual(l.elements.map((e) => [e.lien, e.date_publication, e.rubrique]), [["https://www.legifrance.gouv.fr/jorf/id/JORFTEXT999999999", "2026-12-10", "lois"]]);
  const j = lireS("judilibre", "judilibre.json");
  assert.deepEqual(j.elements.map((e) => [e.titre, e.lien, e.rubrique]), [["Cour de cassation, 3e chambre civile, 09/12/2026, n° 99-99.999", "https://www.courdecassation.fr/decision/999999999999999999999999", "jurisprudence"]]);
});
test("12. réponse inattendue = ÉCHEC avec motif (page d'erreur, JSON illisible, rien de lisible)", () => {
  for (const id of ["bofip", "insee", "service_public", "anil"]) assert.equal(echoue(() => lireS(id, "page-erreur.html")).name, "ErreurFormat", id);
  for (const id of ["banque_de_france", "legifrance", "judilibre"]) echoue(() => lireS(id, "page-erreur.html"), /illisible/);
  echoue(() => Q.lireSource(Q.sourceParId("legifrance"), '{"autre": 1}', { edition: LUNDI }), /inattendue/);
  echoue(() => Q.normaliserElements(Q.sourceParId("bofip"), [{ titre: "", lien: "" }, { titre: "x", lien: "javascript:alert(1)" }], { edition: LUNDI }), /aucun lisible/);
  echoue(() => Q.parserRss("<rss><channel><item><title>coupé"), /incomplet/);
});
test("13. dates, week-end et fenêtre de 7 jours", () => {
  assert.equal(Q.lireDate("Fri, 11 Dec 2026 23:30:00 GMT"), "2026-12-12", "jour de Paris");
  assert.equal(Q.lireDate("31/02/2026"), null);
  assert.equal(Q.lireDate("n'importe quoi"), null);
  assert.equal(Q.periodeElement("2026-12-13", LUNDI), "week_end");
  assert.equal(Q.periodeElement("2026-12-14", LUNDI), "jour");
  assert.equal(Q.periodeElement(null, LUNDI), "jour");
  assert.equal(Q.periodeElement("2026-12-09", JEUDI), "jour");
  assert.deepEqual(["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-18"].map(Q.estJourOuvre), [false, false, true, true]);
  const r = Q.normaliserElements(Q.sourceParId("bofip"), [{ titre: "a", lien: "https://bofip.impots.gouv.fr/a", date: "07/12/2026" }, { titre: "b", lien: "https://bofip.impots.gouv.fr/b", date: "06/12/2026" }], { edition: LUNDI });
  assert.deepEqual([r.compte.retenus, r.compte.anciens], [1, 1], "7 jours inclus, au-delà écarté et compté");
  assert.equal(Q.lienAbsolu("http://bofip.impots.gouv.fr/x#y"), "https://bofip.impots.gouv.fr/x");
  assert.equal(Q.lienAbsolu("ftp://exemple.fr/x"), "");
});
test("14. clé absente = « non configurée » avec la clé à obtenir ; aucun secret dans un motif", () => {
  const c = Q.etatConfiguration(Q.sourceParId("legifrance"), { PISTE_CLIENT_ID: "abc" });
  assert.deepEqual([c.configuree, c.manquantes], [false, ["PISTE_CLIENT_SECRET"]]);
  assert.match(c.motif, /PISTE_CLIENT_SECRET.*piste\.gouv\.fr/);
  assert.equal(Q.etatConfiguration(Q.sourceParId("bofip"), {}).configuree, true);
  assert.equal(Q.motifEchec(new Error("refus pour secret-tres-long-123"), ["secret-tres-long-123"]), "refus pour ***");
});
test("15. requêtes : fenêtre de 7 jours pour Légifrance et Judilibre, authentification ajoutée par le job", () => {
  const l = Q.requeteSource(Q.sourceParId("legifrance"), { edition: LUNDI });
  assert.deepEqual([l.methode, l.auth, l.corps.recherche.filtres[0].dates], ["POST", "piste", { start: "2026-12-07", end: LUNDI }]);
  const j = new URL(Q.requeteSource(Q.sourceParId("judilibre"), { edition: LUNDI }).url);
  assert.deepEqual([j.searchParams.get("date_start"), j.searchParams.get("date_end"), j.searchParams.get("chamber")], ["2026-12-07", LUNDI, "civ3"]);
  assert.equal(Q.requeteSource(Q.sourceParId("banque_de_france"), { edition: LUNDI }).auth, "webstat");
  assert.deepEqual(Q.requeteSource(Q.sourceParId("bofip"), { edition: LUNDI }), { url: Q.sourceParId("bofip").url, methode: "GET", auth: null });
});

// ── 3. Job du dispatcher (téléchargement et base simulés) ───────────────────────────────────────
function fausseBase() {
  const t = { invest_quotidien_passages: [], invest_quotidien_collectes: [], invest_quotidien_elements: [] };
  let n = 0;
  const ok = (data) => Promise.resolve({ data, error: null });
  return { t, from(nom) {
    const tab = t[nom];
    return {
      insert(ligne) {
        const l = { id: `id-${++n}`, ...ligne }; tab.push(l);
        const p = ok(null);
        return { select: () => ({ single: () => ok({ id: l.id }) }), then: (a, b) => p.then(a, b) };
      },
      upsert(lignes) {
        const nouv = lignes.filter((x) => !tab.some((y) => y.source_id === x.source_id && y.cle === x.cle)).map((x) => ({ id: `id-${++n}`, ...x }));
        tab.push(...nouv);
        return { select: () => ok(nouv.map((x) => ({ id: x.id }))) };
      },
      update(v) { return { eq: (c, val) => { tab.filter((x) => x[c] === val).forEach((x) => Object.assign(x, v)); return ok(null); } }; },
    };
  } };
}
const FICHIERS = { "bofip.impots.gouv.fr": "bofip.xml", "www.insee.fr": "insee.xml", "www.service-public.gouv.fr": "service-public.html", "www.anil.org": "anil.html" };
const { passageCollecte, collecterSource } = require("../api/_cron/cron-quotidien-collecte.js");
test("16. passage : une ligne par source ; clés absentes = non configurées ; source en panne = échec ; les autres continuent", async () => {
  const db = fausseBase();
  const appels = [];
  const telecharger = async (url) => { appels.push(url); const h = new URL(url).hostname; if (h === "www.anil.org") throw new Error("pas de réponse en 20 s"); return ECH(FICHIERS[h]); };
  const r = await passageCollecte(db, { Q, env: {}, edition: LUNDI, telecharger });
  assert.deepEqual(db.t.invest_quotidien_collectes.map((c) => [c.source_id, c.statut]).sort(), [
    ["anil", "echec"], ["banque_de_france", "non_configuree"], ["bofip", "reussie"], ["insee", "reussie"], ["judilibre", "non_configuree"], ["legifrance", "non_configuree"], ["service_public", "reussie"]].sort());
  assert.ok(!appels.some((u) => /piste|webstat/.test(u)), "aucun appel sans clé");
  assert.equal(db.t.invest_quotidien_collectes.find((c) => c.source_id === "anil").motif, "pas de réponse en 20 s");
  assert.equal(db.t.invest_quotidien_passages[0].statut, "termine");
  assert.deepEqual([r.reussies, r.echecs, r.non_configurees, r.nouveaux], [3, 1, 3, 5]);
  assert.equal(db.t.invest_quotidien_elements.length, 5);
  // Second passage : mêmes réponses → aucun doublon, « source lue, rien de nouveau ».
  const r2 = await passageCollecte(db, { Q, env: {}, edition: LUNDI, telecharger });
  assert.equal(db.t.invest_quotidien_elements.length, 5, "aucun élément enregistré deux fois");
  assert.equal(r2.nouveaux, 0);
  const bof = db.t.invest_quotidien_collectes.filter((c) => c.source_id === "bofip").map((c) => [c.statut, c.nb_lus, c.nb_retenus, c.nb_nouveaux]);
  assert.deepEqual(bof, [["reussie", 3, 2, 2], ["reussie", 3, 2, 0]]);
});
test("17. avec les clés : jeton PISTE demandé une fois, secrets jamais dans un motif ; réponse illisible = échec", async () => {
  const env = { PISTE_CLIENT_ID: "id-fictif-123", PISTE_CLIENT_SECRET: "secret-fictif-456", WEBSTAT_API_KEY: "cle-fictive-789" };
  let jetons = 0; const entetes = {};
  const telecharger = async (url, o = {}) => {
    const h = new URL(url).hostname;
    if (h === "oauth.piste.gouv.fr") { jetons++; assert.match(o.corps, /client_secret=secret-fictif-456/); return '{"access_token":"jeton-fictif"}'; }
    entetes[h] = o.entetes?.Authorization;
    if (h === "webstat.banque-france.fr") throw new Error("refus de la clé cle-fictive-789");
    if (url.includes("judilibre")) return ECH("page-erreur.html");
    return ECH("legifrance.json");
  };
  const piste = {};
  const res = await Promise.all(["legifrance", "judilibre", "banque_de_france"].map((id) => collecterSource(Q.sourceParId(id), { Q, env, edition: LUNDI, telecharger, piste })));
  assert.equal(jetons, 1);
  assert.equal(entetes["api.piste.gouv.fr"], "Bearer jeton-fictif");
  assert.deepEqual(res.map((r) => r.statut), ["reussie", "echec", "echec"]);
  assert.match(res[1].motif, /Judilibre illisible/);
  assert.equal(res[2].motif, "refus de la clé ***");
  for (const r of res) for (const s of Object.values(env)) assert.ok(!String(r.motif || "").includes(s), "aucun secret");
});
test("18. dispatcher : job quotidien_collecte par ?job= seulement ; week-end sans passage sauf force=1", () => {
  const d = lire("api/cron-dispatcher.js");
  assert.match(d, /const \{ runQuotidienCollecte \} = require\("\.\/_cron\/cron-quotidien-collecte\.js"\);/);
  assert.match(d, /quotidien_collecte: \{\s+fenetre: null,\s+run: \(req, supabase\) => runQuotidienCollecte\(req, supabase\),/);
  const c = lire("api/_cron/cron-quotidien-collecte.js");
  assert.match(c, /if \(!Q\.estJourOuvre\(edition\) && !force\)/);
  assert.match(c, /onConflict: "source_id,cle", ignoreDuplicates: true/);
});

// ── 4. Écran ───────────────────────────────────────────────────────────────────────────────────
test("19. états de l'écran distincts ; un échec ou une lecture impossible n'est jamais « rien de nouveau » ni « pas d'actualité »", () => {
  const e = (k) => Q.etatCollecteBureau(LECTURES[k], MAINTENANT);
  assert.equal(Q.etatCollecteBureau(undefined, MAINTENANT).etat, "chargement");
  assert.deepEqual(["lundi", "jamais", "erreur", "base", "interrompu", "ancien"].map((k) => e(k).etat), ["termine", "jamais", "erreur", "base_pas_a_jour", "interrompu", "ancien"]);
  const parSource = Object.fromEntries(e("lundi").sources.map((s) => [s.id, s]));
  assert.deepEqual(Object.fromEntries(Object.entries(parSource).map(([k, s]) => [k, s.etat])), {
    banque_de_france: "non_configuree", legifrance: "non_configuree", judilibre: "non_configuree", bofip: "nouveautes", service_public: "echec", anil: "rien_de_nouveau", insee: "echec" });
  assert.match(parSource.anil.ligne, /^source lue, rien de nouveau/);
  assert.match(parSource.service_public.ligne, /^SOURCE INDISPONIBLE — pas de réponse en 20 s/);
  assert.match(parSource.banque_de_france.ligne, /^NON CONFIGURÉE — .*WEBSTAT_API_KEY/);
  for (const s of [parSource.service_public, parSource.insee, parSource.legifrance]) assert.ok(!/rien de nouveau|pas d'actualité|aucune actualité/i.test(s.ligne));
  assert.ok(!/rien de nouveau/.test(e("erreur").entete.join(" ")));
  assert.match(e("pasLue").sources.find((s) => s.id === "anil").ligne, /pas lue au dernier passage/);
  assert.deepEqual(e("lundi").elements.map((x) => x.weekEnd), [true, false]);
});
test("20. rendu du vrai composant (react-dom/server) : un bloc par source avec son état", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-quotidien-collecte");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/quotidien/CollecteQuotidienEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666", surface: "#fff", border: "#eee" };
  const html = renderToStaticMarkup(React.createElement(M.default, { T, etat: Q.etatCollecteBureau(LECTURES.lundi, MAINTENANT) }));
  for (const [id, et] of [["insee", "echec"], ["anil", "rien_de_nouveau"], ["legifrance", "non_configuree"], ["bofip", "nouveautes"]]) assert.ok(html.includes(`data-source="${id}" data-source-etat="${et}"`), id);
  assert.ok(html.includes("SOURCE INDISPONIBLE"));
  const err = renderToStaticMarkup(React.createElement(M.default, { T, etat: Q.etatCollecteBureau(LECTURES.erreur, MAINTENANT) }));
  assert.ok(err.includes('role="alert"') && err.includes('data-collecte-quotidien="erreur"'));
  const ecran = sansCommentaires(lire("src/Invest/quotidien/CollecteQuotidienEcran.jsx"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(/.test(ecran), "écran : ni base ni horloge");
});
test("21. Réglages Invest → onglet « Quotidien » (lecture seule) ; src/access.js inchangé ; workflow ; journal au-dessus de la tâche 14", () => {
  const admin = sansCommentaires(lire("src/Invest/Admin.jsx"));
  assert.match(admin, /\["quotidien","📰 Quotidien"\]/);
  assert.match(admin, /\{onglet === "quotidien" && <CollecteQuotidien T=\{T\} \/>\}/);
  const chargeur = sansCommentaires(lire("src/Invest/quotidien/CollecteQuotidien.jsx"));
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(chargeur), "aucune écriture depuis l'application");
  assert.ok(!/quotidien/i.test(lire("src/access.js")), "aucune page ni droit ajouté");
  const wf = lire(".github/workflows/verify-quotidien.yml");
  assert.match(wf, /run: node scripts\/verif-quotidien-collecte\.mjs/);
  for (const f of [MIGRATION, ROLLBACK_F, "src/Invest/quotidien/**", "api/_cron/cron-quotidien-collecte.js", "scripts/verif-quotidien-collecte.mjs"]) assert.ok(wf.includes(`'${f}'`), `déclencheur ${f}`);
  const j = lire("src/Renovation/journalMaj.js");
  const a = j.indexOf("l'actualité immobilière est collectée chaque matin"), b = j.indexOf("un récapitulatif hebdomadaire par e-mail");
  assert.ok(a > 0 && a < b, "entrée au-dessus de celle de la tâche 14");
});

// ── 5. Banc PostgreSQL (PGlite) ────────────────────────────────────────────────────────────────
const DEPENDANCES = `
create schema cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
`;
let db;
const SR = { role: "service_role" };
const ok = (r) => { assert.equal(r.erreur, null, r.erreur?.message); return r.rows; };
const refuse = (r, code) => { assert.ok(r.erreur, "accepté au lieu d'être refusé"); assert.equal(r.erreur.code, code, r.erreur.message); };
test("22. banc : migration appliquée, rejouable pour le créneau ; aucune fonction créée", async () => {
  db = await nouvelleBase();
  await db.exec(DEPENDANCES);
  const avant = (await db.query(`select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'`)).rows[0].n;
  await db.exec(SQL);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'`)).rows[0].n, avant);
  assert.deepEqual((await db.query(`select jobname, schedule from cron.job`)).rows, [{ jobname: "quotidien_collecte", schedule: "15 4,5 * * 1-5" }]);
  await db.exec(SQL.slice(SQL.indexOf("-- 4. Créneau")));
  assert.equal((await db.query(`select count(*)::int as n from cron.job`)).rows[0].n, 1);
});
test("23. banc : écriture service_role ; unicité source × élément ; motif exigé ; lien https exigé", async () => {
  const p = ok(await sous(db, "service_role", SR, `insert into public.invest_quotidien_passages (edition) values ('${LUNDI}') returning id`))[0].id;
  const coll = (src, st, motif = null, n = 0) => sous(db, "service_role", SR, `insert into public.invest_quotidien_collectes (passage_id, source_id, statut, motif, nb_lus, nb_retenus, nb_nouveaux) values ($1, $2, $3, $4, $5, $5, $5)`, [p, src, st, motif, n]);
  ok(await coll("bofip", "reussie", null, 0));
  refuse(await coll("bofip", "reussie"), "23505");
  refuse(await coll("insee", "echec"), "23514");
  refuse(await coll("insee", "echec", "panne", 2), "23514");
  ok(await coll("insee", "echec", "pas de réponse en 20 s"));
  refuse(await coll("Mauvais id", "reussie"), "23514");
  refuse(await coll("anil", "parti"), "23514");
  const el = (cle, lien = "https://bofip.impots.gouv.fr/x") => sous(db, "service_role", SR, `insert into public.invest_quotidien_elements (source_id, cle, titre, lien, rubrique, edition, passage_id) values ('bofip', $1, 'Titre fictif', $2, 'fiscalite', '${LUNDI}', $3)`, [cle, lien, p]);
  ok(await el("A1"));
  refuse(await el("A1"), "23505");
  ok(await sous(db, "service_role", SR, `insert into public.invest_quotidien_elements (source_id, cle, titre, lien, rubrique, edition) values ('bofip', 'A1', 't', 'https://x.fr', 'fiscalite', '${LUNDI}') on conflict (source_id, cle) do nothing`));
  refuse(await el("A2", "http://bofip.impots.gouv.fr/x"), "23514");
  refuse(await sous(db, "service_role", SR, `insert into public.invest_quotidien_elements (source_id, cle, titre, lien, rubrique, edition) values ('bofip', 'A3', 't', 'https://x.fr', 'presse', '${LUNDI}')`), "23514");
  refuse(await sous(db, "service_role", SR, `update public.invest_quotidien_passages set statut = 'termine'`), "23514");
  ok(await sous(db, "service_role", SR, `update public.invest_quotidien_passages set statut = 'termine', fin_le = now()`));
});
test("24. banc : lecture collaborateurs Invest seulement ; aucune écriture pour authenticated ; anon refusé", async () => {
  for (const t of TABLES) {
    assert.ok(ok(await sous(db, "authenticated", J.admin, `select * from public.${t}`)).length >= 1, `${t} : admin lit`);
    assert.equal(ok(await sous(db, "authenticated", J.client, `select * from public.${t}`)).length, 0, `${t} : client Invest ne voit rien`);
    assert.equal(ok(await sous(db, "authenticated", J.ouvrier, `select * from public.${t}`)).length, 0, `${t} : hors Invest ne voit rien`);
    refuse(await sous(db, "authenticated", J.admin, `delete from public.${t}`), "42501");
    refuse(await sous(db, "anon", null, `select * from public.${t}`), "42501");
    const pol = (await db.query(`select policyname, permissive from pg_policies where tablename = $1 order by policyname`, [t])).rows;
    assert.deepEqual(pol.map((x) => [x.policyname, x.permissive]), [[`${t}_lecture`, "PERMISSIVE"], ["profero_collaborateurs_seulement", "RESTRICTIVE"]]);
  }
  refuse(await sous(db, "authenticated", J.admin, `insert into public.invest_quotidien_passages (edition) values ('${LUNDI}')`), "42501");
  refuse(await sous(db, "authenticated", J.admin, `update public.invest_quotidien_elements set titre = 'x'`), "42501");
});
test("25. banc : retour arrière — sauvegardes avec les données, puis plus rien", async () => {
  await db.exec(lire(ROLLBACK_F));
  for (const [t, n] of [["passages", 1], ["collectes", 2], ["elements", 1]]) {
    assert.equal((await db.query(`select count(*)::int as n from public.invest_quotidien_${t}_sauvegarde_20261211`)).rows[0].n, n, t);
    assert.equal((await db.query(`select count(*)::int as n from pg_class where relname = 'invest_quotidien_${t}'`)).rows[0].n, 0);
    const pol = (await db.query(`select policyname from pg_policies where tablename = $1 order by policyname`, [`invest_quotidien_${t}_sauvegarde_20261211`])).rows.map((x) => x.policyname);
    assert.deepEqual(pol, ["lecture_admin", "profero_collaborateurs_seulement"]);
  }
  assert.equal((await db.query(`select count(*)::int as n from cron.job`)).rows[0].n, 0);
});

await lancer();
