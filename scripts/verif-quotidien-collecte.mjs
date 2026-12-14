#!/usr/bin/env node
// Vérifie la tâche 15 du projet portail-client-invest : collecte des sources du quotidien immobilier.
//   - migration 20261211130000 : 3 tables avec profero_collaborateurs_seulement, lecture collaborateurs Invest
//     ayant la page « actualites », écriture service_role seulement, unicité par élément de source, motif obligatoire
//     pour un échec ou une source non configurée, aucune fonction, créneau pg_cron lun-ven 6 h 15 Paris ; page
//     « actualites » ajoutée à chaque rôle de planning_config.access_pages_invest APRÈS sauvegarde datée, rejouable ;
//     retour arrière avec sauvegarde et remise de la configuration d'accès ;
//   - module pur : lecture des échantillons figés (aucun appel réseau), dates, fenêtre, week-end, filtre INSEE,
//     réponse inattendue = ÉCHEC (jamais « rien de nouveau »), clé absente = « non configurée », aucun secret
//     dans un motif ;
//   - job du dispatcher : une ligne par source et par passage, sources indépendantes, doublons jamais réenregistrés ;
//   - page « Actualités immobilières » (espace Invest, décision de Matthieu du 14/12/2026) : dans PAGES_INVEST et
//     chaque liste par défaut Invest, absente de Rénovation ; onglet retiré des Réglages Invest ; panneau technique
//     réservé au rôle administrateur ; états distincts ; rendu du vrai composant ;
//   - panneau « État des sources (administrateurs) » : états distincts, rendu du vrai composant ;
//   - filtre thématique du Journal officiel (14/12/2026) : textes du thème gardés, textes génériques écartés et comptés
//     « hors_sujet », tout hors thème = « source lue, rien de nouveau dans le thème » ; pagination Légifrance /
//     Judilibre (limite de pages et de temps, textes non lus signalés) ; nettoyage sql/20261214_quotidien_nettoyage_
//     legifrance.sql (liste = ce que le filtre écarte, sauvegarde datée protégée, copie avant suppression) ;
//   - banc sur un VRAI PostgreSQL (PGlite) : droits, contraintes, unicité, retour arrière, nettoyage.
//   - Banque de France via le portail de données de la BCE (décision de Matthieu du 14/12/2026, remplace l'ancienne
//     source à clé) : sans clé, titre français avec variation sur un mois, clé « série:mois », réponse vide / 404 /
//     valeur non numérique = ÉCHEC ; encart « Taux du mois » de la page ; plus aucune trace de l'ancienne clé.
//   - marché et presse (décision de Matthieu du 14/12/2026) : presse immobilière nationale et
//     indicateurs INSEE (Le Monde et Google Actualités retirés le 14/12/2026 : conditions d'utilisation) ; titre + lien + journal + visuel du flux seulement (aucune description stockée), filtre
//     thématique, doublons entre sources, une série INSEE en échec visible sans masquer les autres, migration
//     20261214130000 additive et job qui fonctionne avant son application, encart et cartes de la page.
//     ÉCHANTILLONS RÉELS du 14/12/2026 : presse-*.xml (descriptions retirées), insee-bdm-*.xml.
//   - taux de référence (décisions de Matthieu du 14/12/2026) : Euribor 3 mois, moyenne mensuelle BCE (parseur bce_csv,
//     autre série) et Observatoire Crédit Logement / CSA (page HTML, parseur strict) ; titres exacts, variations, clés ;
//     page sans le bloc, taux illisible, CSV Euribor vide ou 404 = ÉCHEC ; encarts « Taux du mois » (Crédit Logement
//     puis Banque de France) et « Euribor 3 mois » (bouton EMMI) ; aucune adresse EMMI dans le catalogue collecté.
//     ÉCHANTILLONS RÉELS du 14/12/2026 : bce-euribor-3m-20261214.csv, credit-logement-20261214.html (réduit au bloc utile).
//   - corrections de la page (14/12/2026) : « week_end » seulement pour un élément PUBLIÉ un samedi ou un dimanche, quel
//     que soit le jour du passage, jamais sans date (module pur + job) ; filtre thématique immobilier sur service-public.fr
//     (ÉCHANTILLON RÉEL du 14/12/2026 : service-public-20261214.html, réduit aux 22 cartes) ; ANIL non filtrée ; presse
//     affichée par tranches de 30 avec « Voir plus d'articles », plafond de lecture signalé ; migrations NON appliquées
//     20261214160000 (période, sauvegarde datée sauvegarde_20261214_quotidien_periode) et 20261214160100 (nettoyage
//     service-public, sauvegarde réutilisée) : sauvegarde avant modification, garde-fou du nombre de lignes, policy,
//     rejouables ; banc PGlite.
// Données : exemple issu des tests, données fictives — SAUF deux ÉCHANTILLONS RÉELS : legifrance-jo-20261214.json (50
// textes publics du Journal officiel du premier passage du 14/12/2026) et bce-mir-fr-20261214.csv (réponse de la BCE
// du 14/12/2026, taux moyens d'août à octobre 2026). Aucun appel réseau.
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
import * as A from "../src/Invest/quotidien/actualites.mjs";
import { LECTURES_ACTUALITES as LA, LECTURES_MARCHE as LM } from "./lib/actualitesExemples.mjs";
import { ECHANTILLON_URL, ECHANTILLONS_PRESSE, ECHANTILLONS_INSEE } from "./lib/quotidienMarcheExemples.mjs";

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
test("1. migration : 3 tables et leurs index + la sauvegarde datée, aucune fonction, aucune suppression, jamais invest_dossier_etapes", () => {
  const creations = [...INSTRUCTIONS.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|trigger|index)\s+(if\s+not\s+exists\s+)?([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[5]}`);
  assert.deepEqual(creations, ["table public.invest_quotidien_passages", "index invest_quotidien_passages_debut_idx",
    "table public.invest_quotidien_collectes", "index invest_quotidien_collectes_source_idx",
    "table public.invest_quotidien_elements", "index invest_quotidien_elements_edition_idx",
    "table public.sauvegarde_20261214_access_pages_invest"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(INSTRUCTIONS.replace(/\$cmd\$[\s\S]*?\$cmd\$/g, "")), "aucune suppression ni renommage");
  assert.ok(!/security\s+definer/i.test(INSTRUCTIONS), "aucune fonction SECURITY DEFINER");
  assert.ok(!/invest_dossier_etapes/.test(INSTRUCTIONS), "jamais invest_dossier_etapes");
  const ecritures = [...INSTRUCTIONS.matchAll(/\b(insert into|update)\s+public\.(\w+)/gi)].map((m) => `${m[1].toLowerCase()} ${m[2]}`);
  assert.deepEqual(ecritures, ["insert into sauvegarde_20261214_access_pages_invest", "update planning_config"], "seules écritures : la sauvegarde puis la configuration d'accès Invest");
  assert.ok(!/alter table public\.(?!(invest_quotidien_(passages|collectes|elements)|sauvegarde_20261214_access_pages_invest)\b)/i.test(INSTRUCTIONS), "aucune autre table modifiée");
  assert.ok(!/\bportail_|to anon\b/i.test(INSTRUCTIONS.replace(/revoke all[^;]*;/g, "")), "rien d'ouvert au portail client ni à anon");
});
test("2. RLS : RESTRICTIVE profero_collaborateurs_seulement + lecture invest_peut_voir('actualites') sur chaque table, écriture service_role seulement", () => {
  const b = blancs(CODE);
  for (const t of TABLES) {
    assert.match(b, new RegExp(`alter table public\\.${t} enable row level security;`));
    assert.match(b, new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t} as restrictive for all to authenticated using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`));
    assert.match(b, new RegExp(`create policy ${t}_lecture on public\\.${t} for select to authenticated using \\(\\(select public\\.invest_peut_voir\\('actualites'\\)\\)\\);`));
    assert.match(b, new RegExp(`revoke all on public\\.${t} from public, anon, authenticated;`));
  }
  const grants = [...b.matchAll(/grant ([\w, ]+) on public\.(\w+) to (\w+);/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`);
  assert.deepEqual(grants, TABLES.flatMap((t) => [`select ${t} authenticated`, `select, insert, update ${t} service_role`]));
  assert.equal([...b.matchAll(/invest_peut_voir\('actualites'\)/g)].length, 3, "les 3 lectures passent par la page « actualites »");
  assert.ok(!/invest_peut_voir\('(crm|structuration)'\)/.test(b), "plus de règle CRM / Structuration");
  assert.equal([...b.matchAll(/create policy /g)].length, 7, "aucune autre policy (3 tables × 2 + la sauvegarde)");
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

test("4b. accès : sauvegarde datée AVANT la réécriture, page « actualites » ajoutée à toute liste qui ne l'a pas, rejouable, une seule clé", () => {
  const b = blancs(CODE);
  const iSauv = b.indexOf("insert into public.sauvegarde_20261214_access_pages_invest (key, value) select key, value from public.planning_config where key = 'access_pages_invest' on conflict (key) do nothing;");
  const iMaj = b.indexOf("update public.planning_config set value");
  assert.ok(iSauv > 0 && iMaj > iSauv, "sauvegarde écrite avant la réécriture");
  assert.match(b, /create table if not exists public\.sauvegarde_20261214_access_pages_invest \( key text primary key, value jsonb, sauvegarde_le timestamptz not null default now\(\) \);/);
  assert.match(b, /alter table public\.sauvegarde_20261214_access_pages_invest enable row level security;/);
  assert.match(b, /create policy profero_collaborateurs_seulement on public\.sauvegarde_20261214_access_pages_invest as restrictive for all to authenticated/);
  assert.match(b, /revoke all on public\.sauvegarde_20261214_access_pages_invest from public, anon, authenticated;/);
  assert.ok(!/grant [^;]* on public\.sauvegarde_20261214_access_pages_invest/.test(b), "aucun droit pour anon / authenticated");
  assert.match(b, /when jsonb_typeof\(v\) = 'array' and not \(v \? 'actualites'\) then v \|\| '\["actualites"\]'::jsonb/);
  const cles = [...b.matchAll(/key = '(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(cles)], ["access_pages_invest"], "aucune autre clé de planning_config, rien côté Rénovation");
  const rb = blancs(lire(ROLLBACK_F).replace(/--.*$/gm, ""));
  assert.match(rb, /update public\.planning_config c set value = s\.value, updated_at = now\(\) from public\.sauvegarde_20261214_access_pages_invest s where c\.key = 'access_pages_invest' and s\.key = 'access_pages_invest'/);
  assert.ok(rb.indexOf("sauvegarde_20261214_access_pages_invest s") < rb.indexOf("drop table if exists public.invest_quotidien_elements"), "configuration remise avant la suppression des tables");
});

// ── 2. Module pur ───────────────────────────────────────────────────────────────────────────────
test("5. module pur : ni réseau, ni base, ni horloge ; façade front", () => {
  const code = sansCommentaires(lire("src/Invest/quotidien/quotidienCollecte.mjs"));
  assert.ok(!/supabase|fetch\s*\(|Date\.now|new Date\(\s*\)|process\.env|import\s/.test(code), "aucun accès extérieur");
  assert.equal(lire("src/Invest/quotidien/quotidienCollecte.js").trim().split("\n").pop(), 'export * from "./quotidienCollecte.mjs";');
});
test("6. catalogue : sources officielles de la skill (+ presse et indicateurs INSEE à part, 14/12/2026) ; clés pour Légifrance et Judilibre seulement", () => {
  assert.deepEqual(Q.SOURCES_QUOTIDIEN.filter((s) => Q.familleSource(s) === "officielle").map((s) => s.id), ["banque_de_france", "legifrance", "judilibre", "bofip", "service_public", "anil", "insee"]);
  for (const s of Q.SOURCES_QUOTIDIEN) {
    assert.ok(Q.RUBRIQUES_QUOTIDIEN.includes(s.rubrique), s.id);
    assert.ok(Q.FAMILLES.includes(Q.familleSource(s)), s.id);
    assert.match(s.id, /^[a-z][a-z_]{1,39}$/, `${s.id} : identifiant accepté par la base`);
    if (Q.familleSource(s) !== "officielle") continue;
    for (const u of [s.url, s.site].filter(Boolean)) assert.match(new URL(u).hostname, /(^|\.)(ecb\.europa\.eu|legifrance\.gouv\.fr|courdecassation\.fr|impots\.gouv\.fr|service-public\.gouv\.fr|anil\.org|insee\.fr)$/, `${s.id} : source officielle`);
  }
  assert.deepEqual(Q.sourceParId("banque_de_france").cles, [], "Banque de France via la BCE : sans clé");
  assert.deepEqual([Q.sourceParId("banque_de_france").format, Q.sourceParId("banque_de_france").site, Q.sourceParId("banque_de_france").verifie], ["bce_csv", "https://data.ecb.europa.eu/", true]);
  assert.equal(Q.sourceParId("banque_de_france").nom, "Banque de France (via BCE) — taux moyen des nouveaux crédits immobiliers aux particuliers");
  assert.deepEqual(Q.sourceParId("legifrance").cles, ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET"]);
  assert.deepEqual(Q.sourceParId("judilibre").cles, ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET"]);
  for (const id of ["bofip", "service_public", "anil", "insee"]) assert.deepEqual(Q.sourceParId(id).cles, [], `${id} ouverte`);
});
test("7. BOFiP (échantillon figé) : 2 retenus, 1 trop ancien ; dates « publié le » ; « week_end » = publié un samedi ou un dimanche", () => {
  const r = lireS("bofip", "bofip.xml");
  assert.deepEqual(r.compte, { lus: 3, retenus: 2, anciens: 1, hors_sujet: 0, illisibles: 0 });
  assert.deepEqual(r.elements.map((e) => [e.date_publication, e.periode, e.rubrique]), [["2026-12-10", "jour", "fiscalite"], ["2026-12-12", "week_end", "fiscalite"]],
    "passage du lundi : le jeudi 10 reste « jour », seul le samedi 12 est « week_end »");
  assert.equal(r.elements[0].titre, "RFPI - Précisions fictives sur les revenus fonciers d'un exemple");
  assert.equal(r.elements[0].lien, "https://bofip.impots.gouv.fr/bofip/99001-PGP.html/ACTU-2099-00001");
  const jeudi = lireS("bofip", "bofip.xml", JEUDI);
  assert.deepEqual(jeudi.elements.map((e) => e.periode), ["jour", "week_end"], "quel que soit le jour du passage : la date de publication décide");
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
  assert.deepEqual(sp.compte, { lus: 3, retenus: 1, anciens: 0, hors_sujet: 1, illisibles: 0 }, "« calendrier d'une aide » (badge Argent) : hors du thème immobilier");
  assert.equal(sp.elements[0].cle, "https://www.service-public.gouv.fr/particuliers/actualites/A99901");
  assert.equal(Q.lireDate("Publié le 1er décembre 2026"), "2026-12-01");
  const an = lireS("anil", "anil.html");
  assert.equal(an.elements.length, 2);
  assert.equal(an.elements[0].lien, "https://www.anil.org/actualites-evenements/details/exemple-fictif-encadrement-des-loyers/");
  assert.equal(an.elements[0].titre, "Exemple fictif : l'encadrement des LOYers prolongé", "balises en ligne retirées sans espace parasite");
  assert.equal(an.elements[0].resume, "Résumé fictif d'une actualité de l’ANIL…");
});
test("11. Légifrance, Judilibre (format documenté, contenu fictif) : lus", () => {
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
  assert.equal(Q.periodeElement("2026-12-12", JEUDI), "week_end", "le jour du passage ne compte pas");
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
  assert.equal(Q.requeteSource(Q.sourceParId("banque_de_france"), { edition: LUNDI }).auth, null, "BCE : aucune authentification");
  assert.deepEqual(Q.requeteSource(Q.sourceParId("bofip"), { edition: LUNDI }), { url: Q.sourceParId("bofip").url, methode: "GET", auth: null });
});

// Échantillon RÉEL (pas fictif) : réponse du portail de données de la BCE du 14/12/2026, série MIR.M.FR.B.A2C.A.R.A.2250.EUR.N
// (2026-08 : 3.2 ; 2026-09 : 3.19 ; 2026-10 : 3.23), gardée octet pour octet (scripts/lib/quotidien-echantillons/bce-mir-fr-20261214.csv).
const BCE_REEL = "bce-mir-fr-20261214.csv";
const BDF = () => Q.sourceParId("banque_de_france");
const enteteBce = () => ECH(BCE_REEL).split(/\r?\n/)[0];
const csvBce = (lignes) => [enteteBce(), ...lignes.map(([mois, v]) => `MIR.M.FR.B.A2C.A.R.A.2250.EUR.N,M,FR,B,A2C,A,R,A,2250,EUR,N,${mois},${v},A,F,,,P1M,,A,,,,,,,,,,4,,FR2,titre,"a, b",PCPA,0`)].join("\r\n");
test("11b. Banque de France via la BCE (ÉCHANTILLON RÉEL du 14/12/2026) : un élément, titre français exact, variation, clé série:mois, lien de la série, aucune date inventée", () => {
  const r = lireS("banque_de_france", BCE_REEL);
  assert.deepEqual(r.compte, { lus: 1, retenus: 1, anciens: 0, hors_sujet: 0, illisibles: 0 });
  const e = r.elements[0];
  assert.equal(e.titre, "Taux moyen des crédits immobiliers en France — octobre 2026 : 3,23 % (+0,04 point sur un mois)");
  assert.equal(e.cle, "MIR.M.FR.B.A2C.A.R.A.2250.EUR.N:2026-10");
  assert.equal(e.lien, "https://data.ecb.europa.eu/data/datasets/MIR/MIR.M.FR.B.A2C.A.R.A.2250.EUR.N");
  assert.equal(e.rubrique, "taux");
  assert.equal(e.date_publication, null, "la BCE ne donne pas de date de publication : aucune n'est inventée");
  assert.equal(e.periode, "jour");
  assert.match(e.resume, /octobre 2026 : 3,23 % ; septembre 2026 : 3,19 %\.$/);
  // Même réponse lue des semaines plus tard : jamais écartée comme « ancienne » ; c'est la clé qui évite le doublon.
  assert.equal(lireS("banque_de_france", BCE_REEL, "2027-02-01").elements[0].cle, e.cle);
  const rq = Q.requeteSource(BDF(), { edition: LUNDI });
  assert.deepEqual(rq, { url: "https://data-api.ecb.europa.eu/service/data/MIR/M.FR.B.A2C.A.R.A.2250.EUR.N?lastNObservations=3&format=csvdata", methode: "GET", auth: null });
  assert.deepEqual(Q.lireCsv('a,"b, ""c""",d\r\n1,2,3\n'), [["a", 'b, "c"', "d"], ["1", "2", "3"]]);
});
test("11c. BCE : variation signée en points, « stable », pluriel, mois en français, ordre des lignes indifférent (exemples issus des tests, données fictives)", () => {
  const titre = (l) => Q.lireSource(BDF(), csvBce(l), { edition: LUNDI }).elements[0].titre;
  assert.equal(titre([["2026-11", "3.5"], ["2026-12", "3.5"]]), "Taux moyen des crédits immobiliers en France — décembre 2026 : 3,50 % (stable sur un mois)");
  assert.equal(titre([["2027-02", "3.1"], ["2027-01", "3.35"]]), "Taux moyen des crédits immobiliers en France — février 2027 : 3,10 % (-0,25 point sur un mois)");
  assert.equal(titre([["2027-07", "1.2"], ["2027-08", "3.4"]]), "Taux moyen des crédits immobiliers en France — août 2027 : 3,40 % (+2,20 points sur un mois)");
  assert.equal(titre([["2027-03", "3.004"], ["2027-04", "3.001"]]), "Taux moyen des crédits immobiliers en France — avril 2027 : 3,00 % (stable sur un mois)", "variation calculée sur les valeurs affichées");
  assert.equal(titre([["2027-05", "3.2"]]), "Taux moyen des crédits immobiliers en France — mai 2027 : 3,20 % (variation sur un mois non disponible)");
  assert.equal(Q.lireSource(BDF(), csvBce([["2027-05", "3.2"], ["2027-06", "3.3"], ["2027-04", "3.1"]]), { edition: LUNDI }).elements[0].cle, "MIR.M.FR.B.A2C.A.R.A.2250.EUR.N:2027-06");
});
test("11d. BCE : réponse vide, 404, CSV illisible, autre série, valeur non numérique = ÉCHEC avec motif, jamais « rien de nouveau »", async () => {
  echoue(() => Q.lireSource(BDF(), "", { edition: LUNDI }), /réponse vide de la BCE/);
  echoue(() => Q.lireSource(BDF(), "  \r\n", { edition: LUNDI }), /réponse vide de la BCE/);
  echoue(() => Q.lireSource(BDF(), enteteBce(), { edition: LUNDI }), /série BCE introuvable ou vide : MIR\.M\.FR/);
  echoue(() => Q.lireSource(BDF(), '{"detail":"No Series was returned for the query"}', { edition: LUNDI }), /réponse BCE illisible/);
  echoue(() => Q.lireSource(BDF(), ECH("page-erreur.html"), { edition: LUNDI }), /illisible/);
  echoue(() => Q.lireSource(BDF(), csvBce([["2026-09", "3.19"], ["2026-10", "NaN"]]), { edition: LUNDI }), /valeur non numérique pour octobre 2026 \(« NaN »\)/);
  echoue(() => Q.lireSource(BDF(), csvBce([["2026-10", ""]]), { edition: LUNDI }), /valeur non numérique pour octobre 2026 \(« vide »\)/);
  echoue(() => Q.lireSource(BDF(), csvBce([["2026-13", "3.1"]]), { edition: LUNDI }), /mois illisible/);
  echoue(() => Q.lireSource(BDF(), csvBce([["2026-10", "3.1"]]).replace(/\r\nMIR\.M\.FR\.B\.A2C\.A\.R\.A\.2250/, "\r\nMIR.M.DE.B.A2C.A.R.A.2250"), { edition: LUNDI }), /série « MIR\.M\.DE/);
  echoue(() => Q.lireSource(BDF(), `${enteteBce()}\r\nMIR.M.FR.B.A2C.A.R.A.2250.EUR.N,"coupé`, { edition: LUNDI }), /coupée/);
  // Série introuvable : le portail répond 404 → la collecte est en ÉCHEC avec ce motif.
  const r404 = await collecterSource(BDF(), { Q, env: {}, edition: LUNDI, piste: {}, telecharger: async () => { throw new Error("la source a répondu HTTP 404"); } });
  assert.deepEqual([r404.statut, r404.motif, r404.elements.length], ["echec", "la source a répondu HTTP 404", 0]);
  const rVide = await collecterSource(BDF(), { Q, env: {}, edition: LUNDI, piste: {}, telecharger: async () => "" });
  assert.deepEqual([rVide.statut, rVide.motif], ["echec", "réponse vide de la BCE (série introuvable ou service indisponible)"]);
});
test("11e. plus aucune trace de l'ancienne source à clé (code, job, échantillons, écrans, skill, documentation)", () => {
  const ancienne = new RegExp(["WEB", "STAT"].join(""), "i");
  const { readdirSync, statSync } = require("node:fs");
  const fichiers = [];
  const parcourir = (rel) => { const abs = join(racine, rel); if (statSync(abs).isDirectory()) { for (const f of readdirSync(abs)) if (!["node_modules", ".git", "projets"].includes(f)) parcourir(join(rel, f)); } else fichiers.push(rel); };
  for (const r of ["src", "api", "scripts", "docs", "supabase/functions", ".claude/skills/quotidien-immobilier"]) { try { parcourir(r); } catch { /* dossier absent */ } }
  assert.ok(fichiers.length > 50);
  const traces = fichiers.filter((f) => /\.(m?js|jsx|json|md|sql|html|xml|csv)$/.test(f) && ancienne.test(readFileSync(join(racine, f), "utf8")));
  assert.deepEqual(traces, [], `traces restantes : ${traces.join(", ")}`);
});

// ── 2 bis. Taux de référence : Euribor 3 mois (BCE) et Observatoire Crédit Logement / CSA (14/12/2026) ─────────
// ÉCHANTILLONS RÉELS (pas fictifs) du 14/12/2026 : bce-euribor-3m-20261214.csv (2026-09 : 2.6350455 ; 2026-10 : 2.6346818 ;
// 2026-11 : 2.7874762), gardé octet pour octet ; credit-logement-20261214.html, page d'accueil de l'Observatoire réduite
// au bloc « Dernière publication mensuelle » (novembre 2026 : 3,66 %, + 0,18 vs octobre, 256 mois). Les variantes
// modifiées ci-dessous sont des exemples issus des tests, données fictives.
const EURIBOR_REEL = "bce-euribor-3m-20261214.csv", CL_REEL = "credit-logement-20261214.html";
const EUR = () => Q.sourceParId("bce_euribor_trois_mois"), CL = () => Q.sourceParId("credit_logement_csa");
test("11f. catalogue des taux de référence : identifiants acceptés par la base, rubrique taux, sans clé, famille « reference » ; aucune adresse EMMI collectée", () => {
  assert.deepEqual(Q.SOURCES_QUOTIDIEN.filter((s) => s.famille === "reference").map((s) => [s.id, s.rubrique, s.format, s.url || null, s.site]), [
    ["credit_logement_csa", "taux", "html_credit_logement", "https://lobservatoire.creditlogement.fr/", "https://lobservatoire.creditlogement.fr/"],
    ["bce_euribor_trois_mois", "taux", "bce_csv", null, "https://data.ecb.europa.eu/"]]);
  for (const s of [EUR(), CL()]) {
    assert.match(s.id, /^[a-z][a-z_]{1,39}$/, `${s.id} : contrainte invest_quotidien_*_source`);
    assert.deepEqual([s.cles, s.verifie, Q.estPresse(s)], [[], true, false], s.id);
  }
  // Contraintes de la migration : identifiant et rubrique acceptés, aucune migration nécessaire.
  assert.match(CODE, /check \(source_id ~ '\^\[a-z\]\[a-z_\]\{1,39\}\$'\)/);
  assert.match(CODE, /rubrique in \('taux',/);
  // Licence EMMI : le taux du jour n'est jamais lu ; seule la page renvoie vers le site officiel.
  assert.ok(!/emmi-benchmarks|emmi/i.test(JSON.stringify(Q.SOURCES_QUOTIDIEN.map((s) => [s.url, s.site, s.serie?.page]))), "aucune adresse EMMI dans le catalogue collecté");
  assert.ok(!/emmi-benchmarks/.test(sansCommentaires(lire("src/Invest/quotidien/quotidienCollecte.mjs"))) && !/emmi-benchmarks/.test(lire("api/_cron/cron-quotidien-collecte.js")), "ni le module de collecte ni le job ne lisent l'EMMI");
  assert.ok(!/EURIBOR3MD_\.HSTA/.test(JSON.stringify(Q.SOURCES_QUOTIDIEN.map((s) => s.url || ""))) && !/FM\/D\./.test(Q.requeteSource(EUR(), { edition: LUNDI }).url), "série quotidienne (404) non utilisée");
});
test("11g. Euribor 3 mois (ÉCHANTILLON RÉEL BCE du 14/12/2026) : titre exact, variation en points, clé série:mois, lien de la série, aucune date inventée", () => {
  const r = lireS("bce_euribor_trois_mois", EURIBOR_REEL);
  assert.deepEqual(r.compte, { lus: 1, retenus: 1, anciens: 0, hors_sujet: 0, illisibles: 0 });
  const e = r.elements[0];
  assert.equal(e.titre, "Euribor 3 mois, moyenne mensuelle — novembre 2026 : 2,79 % (+0,16 point sur un mois)");
  assert.equal(e.cle, "FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA:2026-11");
  assert.equal(e.lien, "https://data.ecb.europa.eu/data/datasets/FM/FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA");
  assert.deepEqual([e.rubrique, e.date_publication, e.periode, e.source_id], ["taux", null, "jour", "bce_euribor_trois_mois"]);
  assert.equal(e.resume, "Statistique publiée par la BCE (série FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA) : Euribor 3 mois, moyenne mensuelle des valeurs quotidiennes, novembre 2026 : 2,79 % ; octobre 2026 : 2,63 %.");
  assert.deepEqual(Q.requeteSource(EUR(), { edition: LUNDI }), { url: "https://data-api.ecb.europa.eu/service/data/FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA?lastNObservations=3&format=csvdata", methode: "GET", auth: null });
  // La Banque de France garde sa série et son texte (parseur partagé).
  assert.equal(lireS("banque_de_france", BCE_REEL).elements[0].titre, "Taux moyen des crédits immobiliers en France — octobre 2026 : 3,23 % (+0,04 point sur un mois)");
  // Variation négative et taux négatif (exemples issus des tests, données fictives).
  const csv = (l) => [ECH(EURIBOR_REEL).split(/\r?\n/)[0], ...l.map(([m, v]) => `FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA,M,U2,EUR,RT,MM,EURIBOR3MD_,HSTA,${m},${v},A,F,,,P1M,,A,,,EURIBOR3MD=,,,,,,,,,,,,,,7,,,"t","t",PCPA,0`)].join("\r\n");
  assert.equal(Q.lireSource(EUR(), csv([["2021-05", "-0.5401"], ["2021-06", "-0.5431"]]), { edition: LUNDI }).elements[0].titre, "Euribor 3 mois, moyenne mensuelle — juin 2021 : -0,54 % (stable sur un mois)");
  assert.equal(Q.lireSource(EUR(), csv([["2027-01", "2.79"], ["2027-02", "2.51"]]), { edition: LUNDI }).elements[0].titre, "Euribor 3 mois, moyenne mensuelle — février 2027 : 2,51 % (-0,28 point sur un mois)");
});
test("11h. Euribor : CSV vide, en-tête seul, autre série, 404 = ÉCHEC avec motif, jamais « rien de nouveau »", async () => {
  echoue(() => Q.lireSource(EUR(), "", { edition: LUNDI }), /réponse vide de la BCE/);
  echoue(() => Q.lireSource(EUR(), ECH(EURIBOR_REEL).split(/\r?\n/)[0], { edition: LUNDI }), /série BCE introuvable ou vide : FM\.M\.U2\.EUR\.RT\.MM\.EURIBOR3MD_\.HSTA/);
  echoue(() => Q.lireSource(EUR(), ECH(BCE_REEL), { edition: LUNDI }), /série « MIR\.M\.FR\.B\.A2C\.A\.R\.A\.2250\.EUR\.N » au lieu de FM\.M\.U2/);
  echoue(() => Q.lireSource(EUR(), ECH("page-erreur.html"), { edition: LUNDI }), /illisible/);
  const r404 = await collecterSource(EUR(), { Q, env: {}, edition: LUNDI, piste: {}, telecharger: async () => { throw new Error("la source a répondu HTTP 404"); } });
  assert.deepEqual([r404.statut, r404.motif, r404.elements.length], ["echec", "la source a répondu HTTP 404", 0]);
  const rVide = await collecterSource(EUR(), { Q, env: {}, edition: LUNDI, piste: {}, telecharger: async () => "" });
  assert.deepEqual([rVide.statut, rVide.motif], ["echec", "réponse vide de la BCE (série introuvable ou service indisponible)"]);
});
test("11i. Observatoire Crédit Logement / CSA (ÉCHANTILLON RÉEL du 14/12/2026) : titre exact, clé credit_logement:mois, lien de l'Observatoire, aucun texte de la page recopié", () => {
  const r = lireS("credit_logement_csa", CL_REEL);
  assert.deepEqual(r.compte, { lus: 1, retenus: 1, anciens: 0, hors_sujet: 0, illisibles: 0 });
  assert.deepEqual(r.elements, [{ source_id: "credit_logement_csa", cle: "credit_logement:2026-11",
    titre: "Taux moyen des crédits immobiliers (Observatoire Crédit Logement / CSA) — novembre 2026 : 3,66 % (+0,18 point sur un mois ; durée moyenne 256 mois)",
    lien: "https://lobservatoire.creditlogement.fr/", resume: null, date_publication: null, rubrique: "taux", periode: "jour", edition: LUNDI }]);
  assert.ok(ECH(CL_REEL).startsWith("<!-- ÉCHANTILLON RÉEL"), "échantillon marqué ÉCHANTILLON RÉEL");
  assert.equal(lireS("credit_logement_csa", CL_REEL, "2027-02-01").elements[0].cle, "credit_logement:2026-11", "jamais écarté comme ancien : la clé évite le doublon");
  // Variantes (exemples issus des tests, données fictives) : baisse, stable, janvier comparé à décembre.
  const titre = (h) => Q.parserCreditLogement(h)[0].titre;
  assert.equal(titre(ECH(CL_REEL).replace("+ 0,18", "- 0,05").replace("▲", "▼")), "Taux moyen des crédits immobiliers (Observatoire Crédit Logement / CSA) — novembre 2026 : 3,66 % (-0,05 point sur un mois ; durée moyenne 256 mois)");
  assert.equal(titre(ECH(CL_REEL).replace("+ 0,18", "0,00")), "Taux moyen des crédits immobiliers (Observatoire Crédit Logement / CSA) — novembre 2026 : 3,66 % (stable sur un mois ; durée moyenne 256 mois)");
  assert.equal(Q.parserCreditLogement(ECH(CL_REEL).replace("Novembre 2026", "Janvier 2027").replace(/vs octobre/g, "vs décembre"))[0].guid, "credit_logement:2027-01");
});
test("11j. Observatoire Crédit Logement / CSA : page sans le bloc, taux illisible, mois ou durée illisibles = ÉCHEC « présentation de la page modifiée », jamais un taux deviné", async () => {
  const H = ECH(CL_REEL);
  const modifiee = /^présentation de la page de l'Observatoire Crédit Logement \/ CSA modifiée/;
  echoue(() => Q.lireSource(CL(), "", { edition: LUNDI }), /page de l'Observatoire Crédit Logement \/ CSA vide/);
  echoue(() => Q.lireSource(CL(), ECH("page-erreur.html"), { edition: LUNDI }), /bloc « Dernière publication mensuelle » introuvable/);
  echoue(() => Q.lireSource(CL(), H.replace(/Dernière publication mensuelle/g, "Publication"), { edition: LUNDI }), modifiee);
  echoue(() => Q.parserCreditLogement(H.replace("3,66 <span>%</span>", "3.66 <span>%</span>")), /taux moyen ou variation illisible/);
  echoue(() => Q.parserCreditLogement(H.replace("3,66 <span>%</span>", "<span>—</span>")), /taux moyen ou variation illisible/);
  echoue(() => Q.parserCreditLogement(H.replace("+ 0,18", "")), /taux moyen ou variation illisible/);
  echoue(() => Q.parserCreditLogement(H.replace("+ 0,18", "0,18")), /variation du taux sans signe/);
  echoue(() => Q.parserCreditLogement(H.replace("vs octobre", "vs septembre")), /comparée à « septembre » au lieu de octobre/);
  echoue(() => Q.parserCreditLogement(H.replace("Novembre 2026", "")), /mois de la publication illisible/);
  echoue(() => Q.parserCreditLogement(H.replace("256 <span>mois</span>", "<span></span>")), /durée moyenne illisible/);
  const r = await collecterSource(CL(), { Q, env: {}, edition: LUNDI, piste: {}, telecharger: async () => H.replace("Taux moyen", "Taux") });
  assert.deepEqual([r.statut, r.elements.length], ["echec", 0]);
  assert.match(r.motif, modifiee);
  assert.ok(!/rien de nouveau/.test(r.motif));
  const r404 = await collecterSource(CL(), { Q, env: {}, edition: LUNDI, piste: {}, telecharger: async () => { throw new Error("la source a répondu HTTP 404"); } });
  assert.deepEqual([r404.statut, r404.motif], ["echec", "la source a répondu HTTP 404"]);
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
const { passageCollecte, collecterSource } = require("../api/_cron/cron-quotidien-collecte.js");
// Téléchargement simulé : chaque adresse → son échantillon figé (ANIL = source muette). Presse et INSEE : ÉCHANTILLONS RÉELS.
const telechargerEchantillons = (appels = []) => async (url) => { appels.push(url); const f = ECHANTILLON_URL(url, { sources: Q.SOURCES_QUOTIDIEN }); if (f === "PANNE") throw new Error("pas de réponse en 20 s"); return ECH(f); };
test("16. passage : une ligne par source ; clés absentes = non configurées ; source en panne = échec ; les autres continuent ; mois de taux enregistré une fois", async () => {
  const db = fausseBase();
  const appels = [];
  const telecharger = telechargerEchantillons(appels);
  const r = await passageCollecte(db, { Q, env: {}, edition: LUNDI, telecharger });
  const attendus = Object.fromEntries(Q.SOURCES_QUOTIDIEN.map((s) => [s.id, "reussie"]));
  Object.assign(attendus, { anil: "echec", judilibre: "non_configuree", legifrance: "non_configuree" });
  assert.deepEqual(Object.fromEntries(db.t.invest_quotidien_collectes.map((c) => [c.source_id, c.statut])), attendus);
  assert.equal(db.t.invest_quotidien_collectes.length, Q.SOURCES_QUOTIDIEN.length, "une ligne par source");
  assert.ok(!appels.some((u) => /piste/.test(u)), "aucun appel sans clé");
  assert.ok(appels.some((u) => u.startsWith("https://data-api.ecb.europa.eu/")), "la BCE est lue sans clé");
  assert.equal(db.t.invest_quotidien_collectes.find((c) => c.source_id === "anil").motif, "pas de réponse en 20 s");
  assert.equal(db.t.invest_quotidien_passages[0].statut, "termine");
  assert.deepEqual([r.reussies, r.echecs, r.non_configurees, r.nouveaux], [16, 1, 2, 27]);
  assert.equal(db.t.invest_quotidien_elements.length, 27);
  assert.deepEqual(db.t.invest_quotidien_elements.filter((e) => e.rubrique === "taux").map((e) => e.cle),
    ["MIR.M.FR.B.A2C.A.R.A.2250.EUR.N:2026-10", "credit_logement:2026-11", "FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA:2026-11"]);
  assert.ok(appels.includes("https://data-api.ecb.europa.eu/service/data/FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA?lastNObservations=3&format=csvdata"), "Euribor lu sans clé");
  assert.ok(appels.includes("https://lobservatoire.creditlogement.fr/"), "Observatoire Crédit Logement / CSA lu");
  // Second passage : mêmes réponses → aucun doublon, « source lue, rien de nouveau ».
  const r2 = await passageCollecte(db, { Q, env: {}, edition: LUNDI, telecharger });
  assert.equal(db.t.invest_quotidien_elements.length, 27, "aucun élément enregistré deux fois (le mois d'octobre non plus)");
  assert.deepEqual(db.t.invest_quotidien_collectes.filter((c) => c.source_id === "banque_de_france").map((c) => [c.statut, c.nb_nouveaux]), [["reussie", 1], ["reussie", 0]]);
  assert.equal(r2.nouveaux, 0);
  const bof = db.t.invest_quotidien_collectes.filter((c) => c.source_id === "bofip").map((c) => [c.statut, c.nb_lus, c.nb_retenus, c.nb_nouveaux]);
  assert.deepEqual(bof, [["reussie", 3, 2, 2], ["reussie", 3, 2, 0]]);
});
test("17. avec les clés : jeton PISTE demandé une fois, secrets jamais dans un motif ; réponse illisible = échec", async () => {
  const env = { PISTE_CLIENT_ID: "id-fictif-123", PISTE_CLIENT_SECRET: "secret-fictif-456" };
  let jetons = 0; const entetes = {};
  const telecharger = async (url, o = {}) => {
    const h = new URL(url).hostname;
    if (h === "oauth.piste.gouv.fr") { jetons++; assert.match(o.corps, /client_secret=secret-fictif-456/); return '{"access_token":"jeton-fictif"}'; }
    entetes[h] = o.entetes?.Authorization;
    if (url.includes("judilibre")) return ECH("page-erreur.html");
    return ECH("legifrance.json");
  };
  const piste = {};
  const res = await Promise.all(["legifrance", "judilibre"].map((id) => collecterSource(Q.sourceParId(id), { Q, env, edition: LUNDI, telecharger, piste })));
  assert.equal(jetons, 1);
  assert.equal(entetes["api.piste.gouv.fr"], "Bearer jeton-fictif");
  assert.deepEqual(res.map((r) => r.statut), ["reussie", "echec"]);
  assert.match(res[1].motif, /Judilibre illisible/);
  const refus = await collecterSource(Q.sourceParId("legifrance"), { Q, env, edition: LUNDI, piste: {}, telecharger: async () => { throw new Error("refus de la clé secret-fictif-456"); } });
  assert.deepEqual([refus.statut, refus.motif], ["echec", "refus de la clé ***"]);
  for (const r of [...res, refus]) for (const s of Object.values(env)) assert.ok(!String(r.motif || "").includes(s), "aucun secret");
});
test("18. dispatcher : job quotidien_collecte par ?job= seulement ; week-end sans passage sauf force=1", () => {
  const d = lire("api/cron-dispatcher.js");
  assert.match(d, /const \{ runQuotidienCollecte \} = require\("\.\/_cron\/cron-quotidien-collecte\.js"\);/);
  assert.match(d, /quotidien_collecte: \{\s+fenetre: null,\s+run: \(req, supabase\) => runQuotidienCollecte\(req, supabase\),/);
  const c = lire("api/_cron/cron-quotidien-collecte.js");
  assert.match(c, /if \(!Q\.estJourOuvre\(edition\) && !force\)/);
  assert.match(c, /onConflict: "source_id,cle", ignoreDuplicates: true/);
});

// ── 3 bis. Filtre thématique Légifrance, pagination, nettoyage (14/12/2026) ─────────────────────
// Échantillon RÉEL (pas fictif) : les 50 textes du Journal officiel du premier passage réel de Légifrance (14/12/2026),
// données publiques du JO (scripts/lib/quotidien-echantillons/legifrance-jo-20261214.json).
const JO_REEL = "legifrance-jo-20261214.json";
const GARDES_REELS = ["JORFTEXT000055241874", "JORFTEXT000055240167", "JORFTEXT000055233672", "JORFTEXT000055223129", "JORFTEXT000055223119", "JORFTEXT000055222479"];
test("18b. Légifrance (échantillon RÉEL du JO, 14/12/2026) : 6 textes du thème gardés, 44 écartés et comptés hors_sujet", () => {
  const r = lireS("legifrance", JO_REEL);
  assert.deepEqual(r.compte, { lus: 50, retenus: 6, anciens: 0, hors_sujet: 44, illisibles: 0 });
  assert.deepEqual(r.elements.map((e) => e.cle).sort(), [...GARDES_REELS].sort());
  const titres = r.elements.map((e) => e.titre).join(" | ");
  for (const m of [/autorisations d'urbanisme/, /dispense de formalités d'urbanisme/, /Fonds national des aides à la pierre/, /certificats d'économies d'énergie/,
    /adaptation au changement climatique/, /accompagnement vers et dans le logement/]) assert.match(titres, m);
  assert.ok(r.elements.every((e) => e.rubrique === "lois" && /^https:\/\/www\.legifrance\.gouv\.fr\/jorf\/id\/JORFTEXT\d+$/.test(e.lien)));
  // Les génériques sont écartés AVANT les mots du thème (« … de l'aménagement et du logement » dans un avis de vacance).
  const items = Q.parserLegifrance(ECH(JO_REEL));
  const raison = (t) => { const it = items.find((x) => Q.nettoyerTexte(x.titre) === t || x.titre.startsWith(t)); assert.ok(it, t); return Q.estDansLeThemeJo({ titre: it.titre, nature: it.categorie }).raison; };
  for (const t of ["Documents et publications", "Documents déposés", "Documents publiés", "Conférence des présidents", "Avis de vacance d'un emploi de directeur régional adjoint de l'environnement",
    "Décision du 10 décembre 2026 portant délégation de signature", "Arrêté du 7 décembre 2026 portant nomination au conseil d'administration du Fonds national des aides à la pierre",
    "Arrêté du 7 décembre 2026 fixant le nombre de postes offerts aux concours", "Arrêté du 10 décembre 2026 portant ouverture de crédits", "Arrêté du 26 juin 2026 portant désaffectation",
    "Arrêté du 16 novembre 2026 portant approbation de l'extension de la participation financière"]) assert.equal(raison(t), "generique", t);
  for (const t of ["Arrêté du 4 décembre 2026 relatif à la mise en œuvre d'un plan de sortie de flotte", "Arrêté du 3 novembre 2026 délimitant la zone nucléaire",
    "Décret n° 2026-1142 du 9 décembre 2026 pris pour l'application de l'article L. 312-70"]) assert.equal(raison(t), "hors_theme", t);
});
test("18c. filtre du JO : accents et majuscules indifférents ; nature « informations parlementaires » toujours écartée (exemples issus des tests, données fictives)", () => {
  const g = (titre, nature = "DECRET") => Q.estDansLeThemeJo({ titre, nature }).garde;
  assert.equal(g("DÉCRET FICTIF RELATIF AU DIAGNOSTIC DE PERFORMANCE ÉNERGÉTIQUE"), true);
  assert.equal(g("Arrêté fictif relatif à la copropriété des immeubles bâtis"), true);
  assert.equal(g("Avis fictif relatif aux seuils de l'usure", "AVIS"), true);
  assert.equal(g("Arrêté fictif relatif à la taxe foncière"), true);
  assert.equal(g("Arrêté fictif portant nomination au conseil d'administration de l'Agence nationale de l'habitat"), false, "nomination = générique, même dans le thème");
  assert.equal(g("Ordre du jour", "INFORMATIONS_PARLEMENTAIRES"), false);
  assert.equal(g("Proposition de loi fictive relative au logement", "INFORMATIONS_PARLEMENTAIRES"), false);
  assert.equal(g("Arrêté fictif relatif aux immobilisations comptables"), false, "« immobilisations » n'est pas « immobilier »");
  assert.equal(g(""), false);
  // Le filtre est celui de la source : rien d'autre que Légifrance n'est filtré par titre (Judilibre : requête déjà restreinte).
  assert.equal(typeof Q.sourceParId("legifrance").filtre, "function");
  assert.equal(Q.sourceParId("judilibre").filtre, undefined);
  const j = new URL(Q.requeteSource(Q.sourceParId("judilibre"), { edition: LUNDI }).url);
  assert.deepEqual([j.searchParams.get("jurisdiction"), j.searchParams.get("chamber")], ["cc", "civ3"], "Judilibre restreint à la 3e chambre civile");
});
test("18d. tout hors du thème = source lue, rien de nouveau DANS LE THÈME (réussie, jamais un échec) ; l'écran le dit", async () => {
  const jo = JSON.stringify({ totalResultNumber: 2, results: [
    { titles: [{ id: "JORFTEXT999999901", cid: "JORFTEXT999999901", title: "Conférence des présidents" }], nature: "INFORMATIONS_PARLEMENTAIRES", datePublication: "2026-12-12" },
    { titles: [{ id: "JORFTEXT999999902", cid: "JORFTEXT999999902", title: "Avis de vacance d'un emploi fictif" }], nature: "AVIS", datePublication: "2026-12-12" }] });
  assert.deepEqual(Q.lireSource(Q.sourceParId("legifrance"), jo, { edition: LUNDI }), { elements: [], compte: { lus: 2, retenus: 0, anciens: 0, hors_sujet: 2, illisibles: 0 } });
  const env = { PISTE_CLIENT_ID: "id-fictif-123", PISTE_CLIENT_SECRET: "secret-fictif-456" };
  const telecharger = async (url) => (new URL(url).hostname === "oauth.piste.gouv.fr" ? '{"access_token":"jeton-fictif"}' : jo);
  const r = await collecterSource(Q.sourceParId("legifrance"), { Q, env, edition: LUNDI, telecharger, piste: {} });
  assert.deepEqual([r.statut, r.elements.length, r.compte.hors_sujet, r.compte.tronque], ["reussie", 0, 2, false]);
  const P = "00000000-0000-0000-0000-00000000f001";
  const lecture = (details, nb = { nb_lus: 50, nb_retenus: 0, nb_nouveaux: 0 }) => ({ passages: { data: [{ id: P, edition: LUNDI, statut: "termine", debut_le: "2026-12-14T05:15:02Z" }], error: null },
    collectes: { data: [{ passage_id: P, source_id: "legifrance", statut: "reussie", motif: null, cree_le: "2026-12-14T05:15:08Z", ...nb, details }], error: null }, elements: { data: [], error: null } });
  const ligne = (l) => Q.etatCollecteBureau(l, MAINTENANT).sources.find((s) => s.id === "legifrance");
  const tout = ligne(lecture({ hors_sujet: 50 }));
  assert.equal(tout.etat, "rien_de_nouveau");
  assert.equal(tout.ligne, "source lue, rien de nouveau dans le thème (50 éléments lus, tous hors du thème immobilier)");
  assert.equal(ligne(lecture({ hors_sujet: 44 }, { nb_lus: 50, nb_retenus: 6, nb_nouveaux: 6 })).ligne, "6 nouveaux éléments (50 éléments lus, 44 écartés car hors du thème immobilier)");
  const tronque = ligne(lecture({ hors_sujet: 40, tronque: true, non_lus: 600 }));
  assert.match(tronque.ligne, /ATTENTION : 600 textes non lus \(limite de pages atteinte\)$/);
  assert.equal(tronque.ton, "attention");
  assert.equal(ligne(lecture({})).ligne, "source lue, rien de nouveau (50 éléments lus, tous déjà collectés ou hors période)", "sans détail : texte d'avant");
  assert.match(lire("src/Invest/quotidien/CollecteQuotidien.jsx"), /nb_nouveaux,motif,details,cree_le/, "le panneau lit les détails");
});
const pageJo = (debut, n, total) => JSON.stringify({ ...(total === undefined ? {} : { totalResultNumber: total }), results: Array.from({ length: n }, (_, i) => {
  const id = `JORFTEXT${String(900000000 + debut + i).padStart(12, "0")}`;
  return { titles: [{ id, cid: id, title: `Décret fictif n° ${debut + i} relatif au logement` }], nature: "DECRET", datePublication: "2026-12-11" };
}) });
test("18e. pagination Légifrance / Judilibre : pages suivantes lues, limite de pages et de temps, textes non lus comptés, page en panne = échec (exemples issus des tests, données fictives)", async () => {
  const l2 = Q.requeteSource(Q.sourceParId("legifrance"), { edition: LUNDI, page: 2 });
  assert.deepEqual([l2.corps.recherche.pageNumber, l2.corps.recherche.pageSize, l2.corps.recherche.sort, l2.corps.fond], [2, 50, "PUBLICATION_DATE_DESC", "JORF"]);
  assert.equal(Q.requeteSource(Q.sourceParId("legifrance"), { edition: LUNDI }).corps.recherche.pageNumber, 1);
  assert.deepEqual(["page", "page_size"].map((k) => new URL(Q.requeteSource(Q.sourceParId("judilibre"), { edition: LUNDI, page: 3 }).url).searchParams.get(k)), ["2", "50"], "Judilibre compte ses pages à partir de 0");
  assert.equal(Q.totalAnnonce(Q.sourceParId("legifrance"), '{"totalResultNumber": 120, "results": []}'), 120);
  assert.equal(Q.totalAnnonce(Q.sourceParId("judilibre"), '{"total": 7, "results": []}'), 7);
  assert.equal(Q.totalAnnonce(Q.sourceParId("legifrance"), "pas du JSON"), null);
  assert.deepEqual(Q.bilanPagination({ recus: 400, total: 1000, derniereComplete: true, arret: true }), { non_lus: 600, tronque: true });
  assert.deepEqual(Q.bilanPagination({ recus: 400, total: null, derniereComplete: true, arret: true }), { non_lus: null, tronque: true });
  assert.deepEqual(Q.bilanPagination({ recus: 60, total: null, derniereComplete: false, arret: false }), { non_lus: null, tronque: false });
  const env = { PISTE_CLIENT_ID: "id-fictif-123", PISTE_CLIENT_SECRET: "secret-fictif-456" };
  const faux = (pages, panne) => { const appels = []; return { appels, telecharger: async (url, o = {}) => {
    if (new URL(url).hostname === "oauth.piste.gouv.fr") return '{"access_token":"jeton-fictif"}';
    const n = JSON.parse(o.corps).recherche.pageNumber; appels.push(n);
    if (n === panne) throw new Error("la source a répondu HTTP 503");
    return pages(n);
  } }; };
  // 110 textes annoncés : 3 pages (50, 50, 10), tout lu.
  let f = faux((n) => pageJo((n - 1) * 50, n < 3 ? 50 : 10, 110));
  let r = await collecterSource(Q.sourceParId("legifrance"), { Q, env, edition: LUNDI, telecharger: f.telecharger, piste: {} });
  assert.deepEqual(f.appels, [1, 2, 3]);
  assert.deepEqual([r.statut, r.compte.lus, r.compte.retenus, r.compte.pages, r.compte.non_lus, r.compte.tronque], ["reussie", 110, 110, 3, 0, false]);
  // 1000 annoncés : arrêt à la limite de pages (8 × 50), 600 non lus comptés.
  f = faux((n) => pageJo((n - 1) * 50, 50, 1000));
  r = await collecterSource(Q.sourceParId("legifrance"), { Q, env, edition: LUNDI, telecharger: f.telecharger, piste: {} });
  assert.deepEqual([f.appels.length, r.compte.lus, r.compte.non_lus, r.compte.tronque], [Q.sourceParId("legifrance").pagination.pagesMax, 400, 600, true]);
  // Limite de temps : l'horloge (fournie) dépasse le budget après la 2e page.
  let t = 0;
  f = faux((n) => { t += 20000; return pageJo((n - 1) * 50, 50, 1000); });
  r = await collecterSource(Q.sourceParId("legifrance"), { Q, env, edition: LUNDI, telecharger: f.telecharger, piste: {}, horloge: () => t });
  assert.deepEqual([f.appels, r.compte.tronque, r.compte.non_lus], [[1, 2], true, 900]);
  // Page 2 en panne : la source est en ÉCHEC avec motif (jamais « rien de nouveau »).
  f = faux((n) => pageJo((n - 1) * 50, 50, 120), 2);
  r = await collecterSource(Q.sourceParId("legifrance"), { Q, env, edition: LUNDI, telecharger: f.telecharger, piste: {} });
  assert.deepEqual([r.statut, r.motif], ["echec", "page 2 : la source a répondu HTTP 503"]);
  // Le passage écrit pages / non lus / tronqué dans les détails de la collecte.
  const db = fausseBase();
  const tel = async (url, o = {}) => { const h = new URL(url).hostname; if (h === "oauth.piste.gouv.fr") return '{"access_token":"jeton-fictif"}';
    if (url.includes("legifrance")) return pageJo((JSON.parse(o.corps).recherche.pageNumber - 1) * 50, 50, 1000);
    if (url.includes("judilibre")) return ECH("judilibre.json"); return telechargerEchantillons()(url); };
  await passageCollecte(db, { Q, env, edition: LUNDI, telecharger: tel });
  const lf = db.t.invest_quotidien_collectes.find((c) => c.source_id === "legifrance");
  assert.deepEqual(lf.details, { anciens: 0, hors_sujet: 0, illisibles: 0, pages: 8, non_lus: 600, tronque: true });
  assert.deepEqual(db.t.invest_quotidien_collectes.find((c) => c.source_id === "judilibre").details, { anciens: 0, hors_sujet: 0, illisibles: 0, pages: 1, non_lus: 0, tronque: false });
  assert.deepEqual(db.t.invest_quotidien_collectes.find((c) => c.source_id === "bofip").details, { anciens: 1, hors_sujet: 0, illisibles: 0 }, "source non paginée : détails inchangés");
});
test("18f. nettoyage (sql/20261214_quotidien_nettoyage_legifrance.sql, NON appliqué) : liste = ce que le filtre écarte de l'échantillon réel ; sauvegarde datée protégée ; copie avant suppression", async () => {
  const F = "sql/20261214_quotidien_nettoyage_legifrance.sql";
  const sql = lire(F), b = blancs(sql.replace(/--.*$/gm, ""));
  const paires = [...sql.matchAll(/\('([0-9a-f-]{36})'::uuid, '(JORFTEXT\d+)'\)/g)].map((m) => [m[1], m[2]]);
  assert.equal(paires.length, 44);
  assert.equal(new Set(paires.map((p) => p[0])).size, 44, "identifiants distincts");
  const ecartes = Q.parserLegifrance(ECH(JO_REEL)).map((it) => it.guid).filter((c) => !GARDES_REELS.includes(c));
  assert.deepEqual(paires.map((p) => p[1]).sort(), ecartes.sort(), "les 44 clés du script = exactement les textes que le filtre écarte");
  assert.ok(!paires.some((p) => GARDES_REELS.includes(p[1])), "aucun texte gardé n'est supprimé");
  // Le script d'aide applique le même module pur.
  const { partager, natureDuResume } = await import(pathToFileURL(join(racine, "scripts/quotidien-nettoyage-liste.mjs")).href);
  assert.equal(natureDuResume("Nature : INFORMATIONS_PARLEMENTAIRES"), "INFORMATIONS_PARLEMENTAIRES");
  const lignes = Q.parserLegifrance(ECH(JO_REEL)).map((it, i) => ({ id: `l${i}`, source_id: "legifrance", titre: it.titre, resume: `Nature : ${it.categorie}` }));
  lignes.push({ id: "j1", source_id: "judilibre", titre: "Cour de cassation, 3e chambre civile, 10/12/2026, n° 99-99.999", resume: "Résumé fictif" });
  const p = partager(lignes);
  assert.deepEqual([p.gardes.length, p.ecartes.length], [7, 44], "6 textes du JO + la décision Judilibre gardés");
  // Sauvegarde : RLS + RESTRICTIVE profero_collaborateurs_seulement, aucun droit anon / authenticated.
  const T = "public.sauvegarde_20261214_quotidien_elements";
  assert.match(b, /^begin;.*commit;$/);
  assert.match(b, new RegExp(`create table if not exists ${T.replace(".", "\\.")} \\( id uuid primary key, source_id text not null, cle text not null, titre text not null, lien text not null, resume text, date_publication date, rubrique text not null, periode text not null, edition date not null, passage_id uuid, cree_le timestamptz not null, sauvegarde_le timestamptz not null default now\\(\\) \\);`));
  assert.match(b, /alter table public\.sauvegarde_20261214_quotidien_elements enable row level security;/);
  assert.match(b, /create policy profero_collaborateurs_seulement on public\.sauvegarde_20261214_quotidien_elements as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(b, /revoke all on public\.sauvegarde_20261214_quotidien_elements from public, anon, authenticated;/);
  assert.ok(!/\bgrant\b/i.test(b), "aucun droit accordé");
  assert.ok(!/security definer|invest_dossier_etapes/i.test(b));
  // Garde-fou du nombre de lignes, copie AVANT suppression, suppression des seules lignes sauvegardées et nommées.
  assert.match(b, /if n not in \(0, 44\) then raise exception/);
  const iCopie = b.indexOf("insert into public.sauvegarde_20261214_quotidien_elements"), iSuppr = b.indexOf("delete from public.invest_quotidien_elements");
  assert.ok(iCopie > 0 && iSuppr > iCopie, "copie avant suppression");
  assert.match(b, /delete from public\.invest_quotidien_elements e using _quotidien_a_retirer l where l\.id = e\.id and l\.cle = e\.cle and e\.source_id = 'legifrance' and exists \(select 1 from public\.sauvegarde_20261214_quotidien_elements s where s\.id = e\.id\);/);
  assert.equal([...b.matchAll(/\bdelete from\b/g)].length, 1, "une seule suppression");
  assert.ok(!lire(MIGRATION).includes("sauvegarde_20261214_quotidien_elements"), "pas dans les migrations : appliqué à la main, après accord");
});
test("18g. banc PGlite : le nettoyage retire les 44 textes nommés, garde les autres, sauvegarde lisible du seul serveur, rejouable", async () => {
  const base = await nouvelleBase();
  await base.exec(DEPENDANCES); await base.exec(SQL);
  const ins = (id, cle, source = "legifrance") => base.query(`insert into public.invest_quotidien_elements (id, source_id, cle, titre, lien, rubrique, edition) values ($1, $2, $3, 'Titre', 'https://www.legifrance.gouv.fr/jorf/id/' || $3, 'lois', '2026-12-14')`, [id, source, cle]);
  const paires = [...lire("sql/20261214_quotidien_nettoyage_legifrance.sql").matchAll(/\('([0-9a-f-]{36})'::uuid, '(JORFTEXT\d+)'\)/g)].map((m) => [m[1], m[2]]);
  for (const [id, cle] of paires) await ins(id, cle);
  await ins("00000000-0000-0000-0000-0000000000a1", "JORFTEXT000055241874");
  await ins("00000000-0000-0000-0000-0000000000a2", paires[0][1], "judilibre"); // même clé qu'un texte de la liste, autre source et autre identifiant : jamais touché
  await base.exec(lire("sql/20261214_quotidien_nettoyage_legifrance.sql"));
  const n = async (t) => (await base.query(`select count(*)::int as n from public.${t}`)).rows[0].n;
  assert.deepEqual([await n("invest_quotidien_elements"), await n("sauvegarde_20261214_quotidien_elements")], [2, 44]);
  await base.exec(lire("sql/20261214_quotidien_nettoyage_legifrance.sql"));
  assert.deepEqual([await n("invest_quotidien_elements"), await n("sauvegarde_20261214_quotidien_elements")], [2, 44], "second passage : rien de plus");
  refuse(await sous(base, "authenticated", J.admin, `select * from public.sauvegarde_20261214_quotidien_elements`), "42501");
  // Garde-fou : une partie seulement des lignes présente (ici 43 sur 44) = arrêt sans rien changer.
  const b2 = await nouvelleBase();
  await b2.exec(DEPENDANCES); await b2.exec(SQL);
  for (const [id, cle] of paires.slice(1)) await b2.query(`insert into public.invest_quotidien_elements (id, source_id, cle, titre, lien, rubrique, edition) values ($1, 'legifrance', $2, 'Titre', 'https://x.gouv.fr/', 'lois', '2026-12-14')`, [id, cle]);
  let err = null;
  try { await b2.exec(lire("sql/20261214_quotidien_nettoyage_legifrance.sql")); } catch (e) { err = e; }
  assert.ok(err && /Nettoyage arrêté : 43 ligne/.test(err.message), err?.message);
  await b2.exec("rollback").catch(() => {});
  assert.equal((await b2.query(`select count(*)::int as n from public.invest_quotidien_elements`)).rows[0].n, 43, "rien supprimé");
});

// ── 3 ter. Corrections de la page du 14/12/2026 ──────────────────────────────────────────────────
test("44. période : jour de semaine de la date de publication → « jour » ou « week_end », quel que soit le passage ; sans date = « jour » (exemples issus des tests, données fictives)", async () => {
  // Semaine du lundi 07 au dimanche 13/12/2026, puis le lundi 14.
  const semaine = { "2026-12-07": "jour", "2026-12-08": "jour", "2026-12-09": "jour", "2026-12-10": "jour", "2026-12-11": "jour", "2026-12-12": "week_end", "2026-12-13": "week_end", "2026-12-14": "jour" };
  for (const edition of [LUNDI, "2026-12-15", JEUDI, "2026-12-18"]) {
    for (const [d, attendu] of Object.entries(semaine)) assert.equal(Q.periodeElement(d, edition), attendu, `${d} lu le ${edition}`);
    for (const sansDate of [null, undefined, "", "pas une date", "2026-02-30"]) assert.equal(Q.periodeElement(sansDate, edition), "jour", `sans date (${sansDate}) : jamais « week_end »`);
  }
  // Élément sans date (taux BCE, INSEE) lu par le passage du lundi : « jour ».
  assert.deepEqual(lireS("banque_de_france", BCE_REEL).elements.map((e) => [e.date_publication, e.periode]), [[null, "jour"]]);
  // Passage du lundi (le cas du 14/12/2026) : un texte publié du mardi au vendredi n'est plus « week_end ».
  const items = ["08/12/2026", "09/12/2026", "11/12/2026", "12/12/2026", "13/12/2026", ""].map((date, i) => ({ titre: `Exemple fictif ${i}`, lien: `https://bofip.impots.gouv.fr/x${i}`, date }));
  assert.deepEqual(Q.normaliserElements(Q.sourceParId("bofip"), items, { edition: LUNDI }).elements.map((e) => e.periode), ["jour", "jour", "jour", "week_end", "week_end", "jour"]);
  // Le job écrit la période recalculée par le module pur (une ligne publiée un jeudi ne part jamais « week_end »).
  const job = lire("api/_cron/cron-quotidien-collecte.js");
  assert.match(job, /periode: Q\.periodeElement\(el\.date_publication\), passage_id: passage\.id/);
  const db = fausseBase();
  await passageCollecte(db, { Q, env: {}, edition: LUNDI, telecharger: telechargerEchantillons() });
  const mauvais = db.t.invest_quotidien_elements.filter((e) => (e.periode === "week_end") !== Boolean(e.date_publication && !Q.estJourOuvre(e.date_publication)));
  assert.deepEqual(mauvais.map((e) => [e.source_id, e.date_publication, e.periode]), [], "chaque ligne écrite : « week_end » ⇔ publiée un samedi ou un dimanche");
  assert.ok(db.t.invest_quotidien_elements.some((e) => e.periode === "week_end") && db.t.invest_quotidien_elements.some((e) => e.date_publication && e.periode === "jour"));
});

// ÉCHANTILLON RÉEL (pas fictif) : page https://www.service-public.gouv.fr/particuliers/actualites lue le 14/12/2026,
// réduite à ses 22 cartes (scripts/lib/quotidien-echantillons/service-public-20261214.html). Données publiques.
const SP_REEL = "service-public-20261214.html";
const SP_GARDES = ["Loyers impayés et aides au logement : les règles vont évoluer", "Estimez la valeur de votre bien immobilier"];
const SP_ECARTES = ["Une date limite est instaurée pour le dépôt des demandes de procuration", "Pensions de retraite : le calendrier des paiements en 2027",
  "Le prix repère de vente de gaz va augmenter de 3,9 % TTC au 1er janvier 2027", "Un nouveau simulateur pour convertir facilement ses kilowatts en chevaux fiscaux",
  "Quels seront les nouveaux tarifs des transports en Île-de-France à partir du 1er janvier ?", "Quelles sont les dates des soldes d'hiver 2027 ?",
  "Les prix du tabac vont augmenter le 1er janvier 2027", "Apa à domicile : la participation financière des bénéficiaires recalculée à partir du 1er janvier 2027",
  "Quels tarifs pour les timbres et les colis en 2027 ?", "De nouvelles règles pour signaler l’utilisation de l’intelligence artificielle dans un contenu",
  "Comment bénéficier du chèque énergie en 2027 ?", "Ce qui change en décembre 2026",
  "Vous pouvez désormais utiliser l’application carte Vitale pour vous identifier sur FranceConnect", "Le téléphone portable personnel peut-il être interdit sur le lieu de travail ?",
  "Arnaque en ligne : la banque doit-elle vous rembourser si vous avez transmis vos coordonnées bancaires ?", "Sécurité sociale : quel sera le plafond annuel en 2027 ?",
  "Quelle revalorisation pour le Smic à compter du 1er décembre ?", "TrouveTaMission, un nouveau site pour trouver une mission bénévole, volontaire ou réserviste",
  "Les dates des vacances scolaires de Noël 2026"];
test("45. service-public.fr (ÉCHANTILLON RÉEL du 14/12/2026) : filtre thématique immobilier du JO, 2 actualités gardées sur 22, écartées comptées hors_sujet ; ANIL non filtrée", () => {
  const items = Q.parserServicePublic(ECH(SP_REEL));
  assert.equal(items.length, 22);
  const garde = (it) => Q.passeFiltre(Q.sourceParId("service_public"), { titre: Q.nettoyerTexte(it.titre), categorie: Q.nettoyerTexte(it.categorie) });
  assert.deepEqual([...new Set(items.filter(garde).map((it) => Q.nettoyerTexte(it.titre)))].sort(), [...SP_GARDES].sort());
  assert.deepEqual([...new Set(items.filter((it) => !garde(it)).map((it) => Q.nettoyerTexte(it.titre)))].sort(), [...SP_ECARTES].sort());
  // Passage du lundi 14/12 : « Estimez la valeur… » (23/11) est hors de la fenêtre de 7 jours ; « soldes » apparaît deux fois.
  const r = lireS("service_public", SP_REEL);
  assert.deepEqual(r.compte, { lus: 22, retenus: 1, anciens: 1, hors_sujet: 20, illisibles: 0 });
  assert.deepEqual(r.elements.map((e) => [e.titre, e.date_publication, e.periode, e.rubrique]), [["Loyers impayés et aides au logement : les règles vont évoluer", "2026-12-08", "jour", "lois"]]);
  // Même filtre que le Journal officiel ; le thème affiché sur la carte peut faire garder (exemples issus des tests, données fictives).
  assert.equal(Q.estDansLeThemeServicePublic({ titre: "Exemple fictif : ce qui change au 1er janvier", categorie: "Dette locative" }).garde, true);
  assert.equal(Q.estDansLeThemeServicePublic({ titre: "Exemple fictif : ce qui change au 1er janvier", categorie: "Argent" }).garde, false);
  assert.equal(Q.estDansLeThemeServicePublic({ titre: "Exemple fictif : nomination d'un délégué", categorie: "Logement" }).garde, false, "titre générique : écarté même avec un badge du thème");
  assert.equal(Q.estDansLeThemeServicePublic({ titre: "Exemple fictif : réforme du bail d'habitation" }).garde, true);
  assert.equal(typeof Q.sourceParId("service_public").filtre, "function");
  // ANIL : spécialisée logement, pas de filtre (il écarterait à tort « Pompe à chaleur : une nouvelle aide… », titre réel du 14/12/2026).
  assert.equal(Q.sourceParId("anil").filtre, undefined);
  assert.equal(Q.estDansLeThemeJo({ titre: "Pompe à chaleur : une nouvelle aide disponible pour faciliter le remplacement de son chauffage" }).garde, false);
});

// Plafond de presse : exemple issu des tests, données fictives (70 cartes de presse inventées).
const cartesFictives = (n) => Array.from({ length: n }, (_, i) => ({ source_id: "presse_bfm_immo", titre: `Exemple fictif : titre de presse numéro ${i + 1}`,
  lien: `https://www.bfmtv.com/immobilier/exemple-fictif-${i + 1}`, date_publication: `2026-12-${String(14 - (i % 7)).padStart(2, "0")}`, edition: LUNDI, cree_le: "2026-12-14T05:15:08Z", journal: "BFM Immo" }));
test("46. presse : toutes les cartes de la semaine gardées, affichées par tranches de 30 avec « Voir plus d'articles » ; plafond de lecture signalé (exemples issus des tests, données fictives)", async () => {
  const ok = (d, limite) => ({ data: d, error: null, ...(limite ? { limite } : {}) });
  const base = LM.complet;
  const etat = (presse, elements = base.elements) => A.etatActualites({ ...base, elements, presse }, MAINTENANT);
  const bloc = etat(ok(cartesFictives(70), A.LECTURE_PRESSE_MAX)).presse;
  assert.equal(bloc.cartes.length, 70, "aucune carte de la semaine retirée en silence");
  assert.equal(bloc.plafond, false);
  assert.ok(!bloc.lignes.some((l) => /Seuls les/.test(l)));
  assert.equal(A.PRESSE_TRANCHE, 30);
  const v1 = A.cartesAffichees(bloc);
  assert.deepEqual([v1.cartes.length, v1.restantes, v1.bouton.libelle, v1.bouton.suivant], [30, 40, "Voir plus d'articles (40 restants)", 60]);
  const v2 = A.cartesAffichees(bloc, v1.bouton.suivant);
  assert.deepEqual([v2.cartes.length, v2.restantes, v2.bouton.libelle, v2.bouton.suivant], [60, 10, "Voir plus d'articles (10 restants)", 90]);
  const v3 = A.cartesAffichees(bloc, v2.bouton.suivant);
  assert.deepEqual([v3.cartes.length, v3.restantes, v3.bouton], [70, 0, null], "tout affiché : plus de bouton");
  assert.equal(A.cartesAffichees(etat(ok(cartesFictives(31))).presse).bouton.libelle, "Voir plus d'articles (1 restant)");
  assert.equal(A.cartesAffichees(etat(ok(cartesFictives(30))).presse).bouton, null, "30 cartes : pas de bouton");
  assert.deepEqual(v1.cartes.map((c) => c.titre), bloc.cartes.slice(0, 30).map((c) => c.titre), "plus récentes d'abord, dans l'ordre");
  // Plafond de LECTURE atteint (autant de lignes que la limite) : la page le dit, ton « attention ».
  const plein = etat(ok(cartesFictives(40), 40)).presse;
  assert.deepEqual([plein.plafond, plein.ton, plein.lignes.at(-1)], [true, "attention", "Seuls les 40 titres les plus récents ont pu être lus : des titres plus anciens de la semaine ne sont pas affichés."]);
  // Actualités officielles : plafond de lecture atteint = ligne d'en-tête.
  const els = LA.actualites.elements.data;
  const e1 = A.etatActualites({ ...LA.actualites, elements: ok(els, els.length) }, MAINTENANT);
  assert.ok(e1.entete.includes(`Seules les ${els.length} actualités les plus récentes ont pu être lues : d'autres actualités de la semaine ne sont pas affichées.`));
  assert.equal(e1.ton, "attention");
  assert.ok(!A.etatActualites({ ...LA.actualites, elements: ok(els, els.length + 1) }, MAINTENANT).entete.some((l) => /Seules les/.test(l)));
  // Lecture de la page : plafonds transmis à l'état.
  const page = sansCommentaires(lire("src/Invest/quotidien/Actualites.jsx"));
  assert.match(page, /elements: \{ \.\.\.els, limite: LECTURE_ELEMENTS_MAX \}/);
  assert.match(page, /presse: \{ \.\.\.pr, limite: LECTURE_PRESSE_MAX \}/);
  assert.match(page, /\.limit\(LECTURE_ELEMENTS_MAX\)/);
  assert.ok(!/slice\(0, PRESSE_MAX\)/.test(lire("src/Invest/quotidien/actualites.mjs")), "plus de coupe silencieuse à 30");
  // Rendu du vrai composant : 30 cartes, puis le bouton avec le nombre restant.
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-quotidien-collecte");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "actualites-voir-plus.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/quotidien/ActualitesEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node", packages: "external", logLevel: "silent", jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666", surface: "#fff", border: "#eee", accent: "#d6a84c" };
  const html = renderToStaticMarkup(React.createElement(M.default, { T, etat: etat(ok(cartesFictives(70), A.LECTURE_PRESSE_MAX)) }));
  assert.ok(html.includes('data-presse-cartes="30"'));
  assert.equal([...html.matchAll(/Exemple fictif : titre de presse numéro/g)].length, 30);
  assert.match(html, /<button type="button" data-presse-voir-plus="40"[^>]*>Voir plus d&#x27;articles \(40 restants\)<\/button>/);
  const peu = renderToStaticMarkup(React.createElement(M.default, { T, etat: etat(ok(cartesFictives(12))) }));
  assert.ok(peu.includes('data-presse-cartes="12"') && !peu.includes("data-presse-voir-plus"), "12 cartes : pas de bouton");
  const ecran = sansCommentaires(lire("src/Invest/quotidien/ActualitesEcran.jsx"));
  assert.match(ecran, /onClick=\{\(\) => setNbVisibles\(vue\.bouton\.suivant\)\}/);
});

// ── Migrations NON appliquées du 14/12/2026 : période et nettoyage service-public ─────────────────────────────
const M_PERIODE = "supabase/migrations/20261214160000_quotidien_periode_correction.sql", S_PERIODE = "sql/20261214_quotidien_periode_correction.sql";
const M_SP = "supabase/migrations/20261214160100_quotidien_nettoyage_service_public.sql", S_SP = "sql/20261214_quotidien_nettoyage_service_public.sql";
const PERIODE_ATTENDUES = 53, SP_ATTENDUES = 12;
const policyProfero = (t) => new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t} as restrictive for all to authenticated using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`);
test("47. migration 20261214160000 (période, NON appliquée) : identique au script sql/, sauvegarde datée protégée, garde-fou 53, copie AVANT modification, rien d'autre", () => {
  assert.equal(lire(M_PERIODE), lire(S_PERIODE), "contenu identique");
  const b = blancs(lire(M_PERIODE).replace(/--.*$/gm, ""));
  assert.match(b, /create table if not exists public\.sauvegarde_20261214_quotidien_periode \( id uuid primary key, periode_avant text not null, sauvegarde_le timestamptz not null default now\(\) \);/);
  assert.match(b, /alter table public\.sauvegarde_20261214_quotidien_periode enable row level security;/);
  assert.match(b, policyProfero("sauvegarde_20261214_quotidien_periode"));
  assert.match(b, /revoke all on public\.sauvegarde_20261214_quotidien_periode from public, anon, authenticated;/);
  assert.ok(!/\bgrant\b/i.test(b), "aucun droit accordé (ni anon ni authenticated)");
  assert.match(b, new RegExp(`if n not in \\(0, ${PERIODE_ATTENDUES}\\) then raise exception`));
  const cond = "e.periode = 'week_end' and (e.date_publication is null or extract(isodow from e.date_publication) not in (6, 7))";
  assert.equal(b.split(cond).length - 1, 3, "même condition pour compter, sauvegarder et corriger");
  const iCompte = b.indexOf("select count(*) into n"), iCopie = b.indexOf("insert into public.sauvegarde_20261214_quotidien_periode"), iMaj = b.indexOf("update public.invest_quotidien_elements");
  assert.ok(iCompte > 0 && iCopie > iCompte && iMaj > iCopie, "garde-fou, puis sauvegarde, puis modification");
  assert.match(b, /on conflict \(id\) do nothing;/);
  assert.match(b, /update public\.invest_quotidien_elements e set periode = 'jour' where .* and exists \(select 1 from public\.sauvegarde_20261214_quotidien_periode s where s\.id = e\.id\);/);
  assert.ok(!/\b(delete|drop|truncate|rename)\b/i.test(b), "aucune suppression");
  assert.equal([...b.matchAll(/\bupdate public\./g)].length, 1, "une seule modification");
  assert.ok(!/security definer|invest_dossier_etapes|set periode = 'week_end'/i.test(b));
});
test("48. migration 20261214160100 (nettoyage service-public, NON appliquée) : identique au script sql/, liste = ce que le filtre écarte de l'échantillon réel, sauvegarde réutilisée protégée, garde-fou 12, copie AVANT suppression", async () => {
  assert.equal(lire(M_SP), lire(S_SP), "contenu identique");
  const sql = lire(M_SP), b = blancs(sql.replace(/--.*$/gm, ""));
  const paires = [...sql.matchAll(/\('([0-9a-f-]{36})'::uuid, '(https:\/\/www\.service-public\.gouv\.fr\/particuliers\/actualites\/A\d+)'\)/g)].map((m) => [m[1], m[2]]);
  assert.equal(paires.length, SP_ATTENDUES);
  assert.equal(new Set(paires.map((p) => p[0])).size, SP_ATTENDUES, "identifiants distincts");
  // Chaque clé de la liste est une actualité de l'échantillon réel que le filtre écarte (badge compris) ; la gardée n'y est pas.
  const items = Q.parserServicePublic(ECH(SP_REEL));
  for (const [, cle] of paires) {
    const it = items.find((x) => x.lien === cle);
    assert.ok(it, `${cle} : dans l'échantillon réel`);
    assert.equal(Q.passeFiltre(Q.sourceParId("service_public"), { titre: Q.nettoyerTexte(it.titre), categorie: Q.nettoyerTexte(it.categorie) }), false, cle);
  }
  assert.ok(!paires.some((p) => p[1].endsWith("/A18832")), "« Loyers impayés et aides au logement » n'est jamais supprimée");
  // Le script d'aide (même module pur, titre seul : la base ne garde pas le badge) trouve la même liste.
  const { partager } = await import(pathToFileURL(join(racine, "scripts/quotidien-nettoyage-liste.mjs")).href);
  const enBase = [...paires.map(([id, cle]) => ({ id, cle })), { id: "00000000-0000-0000-0000-0000000000c1", cle: "https://www.service-public.gouv.fr/particuliers/actualites/A18832" }]
    .map((l) => ({ ...l, source_id: "service_public", titre: Q.nettoyerTexte(items.find((x) => x.lien === l.cle).titre), resume: null }));
  const p = partager(enBase);
  assert.deepEqual([p.gardes.map((g) => g.cle), p.ecartes.map((e) => e.cle).sort()], [["https://www.service-public.gouv.fr/particuliers/actualites/A18832"], paires.map((x) => x[1]).sort()]);
  // Sauvegarde réutilisée (créée à l'identique si absente), protégée ; garde-fou ; copie avant suppression.
  assert.match(b, /create table if not exists public\.sauvegarde_20261214_quotidien_elements \( id uuid primary key, source_id text not null, cle text not null, titre text not null, lien text not null, resume text, date_publication date, rubrique text not null, periode text not null, edition date not null, passage_id uuid, cree_le timestamptz not null, sauvegarde_le timestamptz not null default now\(\) \);/);
  assert.match(b, /alter table public\.sauvegarde_20261214_quotidien_elements enable row level security;/);
  assert.match(b, policyProfero("sauvegarde_20261214_quotidien_elements"));
  assert.match(b, /revoke all on public\.sauvegarde_20261214_quotidien_elements from public, anon, authenticated;/);
  assert.ok(!/\bgrant\b/i.test(b), "aucun droit accordé");
  assert.match(b, new RegExp(`if n not in \\(0, ${SP_ATTENDUES}\\) then raise exception`));
  const iCompte = b.indexOf("select count(*) into n"), iCopie = b.indexOf("insert into public.sauvegarde_20261214_quotidien_elements"), iSuppr = b.indexOf("delete from public.invest_quotidien_elements");
  assert.ok(iCompte > 0 && iCopie > iCompte && iSuppr > iCopie, "garde-fou, puis sauvegarde, puis suppression");
  assert.match(b, /on conflict \(id\) do nothing;/);
  assert.match(b, /delete from public\.invest_quotidien_elements e using _quotidien_sp_a_retirer l where l\.id = e\.id and l\.cle = e\.cle and e\.source_id = 'service_public' and exists \(select 1 from public\.sauvegarde_20261214_quotidien_elements s where s\.id = e\.id\);/);
  assert.equal([...b.matchAll(/\bdelete from\b/g)].length, 1, "une seule suppression");
  assert.ok(!/security definer|invest_dossier_etapes|\bupdate public\./i.test(b));
});
test("49. banc PGlite : période corrigée (53 lignes), sauvegarde avant modification lisible du seul serveur, rejouable ; garde-fou = arrêt sans rien changer", async () => {
  const base = await nouvelleBase();
  await base.exec(DEPENDANCES); await base.exec(SQL);
  const ins = (b, i, date, periode) => b.query(`insert into public.invest_quotidien_elements (id, source_id, cle, titre, lien, rubrique, edition, date_publication, periode)
    values ($1, 'bofip', $2, 'Titre fictif', 'https://bofip.impots.gouv.fr/x', 'fiscalite', '2026-12-14', $3, $4)`, [`00000000-0000-0000-0000-${String(i).padStart(12, "0")}`, `cle-${i}`, date, periode]);
  const jours = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
  const remplir = async (b, nAcorriger) => {
    for (let i = 0; i < nAcorriger; i++) await ins(b, i + 1, jours[i % 5], "week_end"); // publiés du lundi au vendredi
    await ins(b, 901, "2026-12-12", "week_end"); await ins(b, 902, "2026-12-13", "week_end"); // vrais samedi / dimanche : gardés
    await ins(b, 903, "2026-12-09", "jour"); await ins(b, 904, null, "jour");
  };
  await remplir(base, PERIODE_ATTENDUES);
  await base.exec(lire(M_PERIODE));
  const compte = async (b, w) => (await b.query(`select count(*)::int as n from public.invest_quotidien_elements where ${w}`)).rows[0].n;
  const sauv = async (b) => (await b.query(`select count(*)::int as n from public.sauvegarde_20261214_quotidien_periode where periode_avant = 'week_end'`)).rows[0].n;
  assert.deepEqual([await compte(base, "periode = 'week_end'"), await compte(base, "periode = 'jour'"), await sauv(base)], [2, PERIODE_ATTENDUES + 2, PERIODE_ATTENDUES]);
  assert.equal(await compte(base, "periode = 'week_end' and extract(isodow from date_publication) in (6, 7)"), 2, "samedi et dimanche restent « week_end »");
  await base.exec(lire(M_PERIODE));
  assert.deepEqual([await compte(base, "periode = 'week_end'"), await sauv(base)], [2, PERIODE_ATTENDUES], "second passage : rien de plus");
  refuse(await sous(base, "authenticated", J.admin, `select * from public.sauvegarde_20261214_quotidien_periode`), "42501");
  refuse(await sous(base, "anon", null, `select * from public.sauvegarde_20261214_quotidien_periode`), "42501");
  // Garde-fou : un autre nombre que 53 (ici 52) = arrêt, rien de modifié, rien de sauvegardé.
  const b2 = await nouvelleBase();
  await b2.exec(DEPENDANCES); await b2.exec(SQL);
  await remplir(b2, PERIODE_ATTENDUES - 1);
  let err = null;
  try { await b2.exec(lire(M_PERIODE)); } catch (e) { err = e; }
  assert.ok(err && /Correction de la période arrêtée : 52 ligne/.test(err.message), err?.message);
  await b2.exec("rollback").catch(() => {});
  assert.equal(await compte(b2, "periode = 'week_end'"), PERIODE_ATTENDUES - 1 + 2, "rien modifié");
});
test("50. banc PGlite : nettoyage service-public — 12 actualités nommées retirées, les autres gardées, sauvegarde réutilisée, rejouable ; garde-fou", async () => {
  const paires = [...lire(M_SP).matchAll(/\('([0-9a-f-]{36})'::uuid, '(https:[^']+)'\)/g)].map((m) => [m[1], m[2]]);
  const prep = async (liste) => {
    const b = await nouvelleBase();
    await b.exec(DEPENDANCES); await b.exec(SQL);
    const ins = (id, cle, source = "service_public") => b.query(`insert into public.invest_quotidien_elements (id, source_id, cle, titre, lien, rubrique, edition, periode)
      values ($1, $2, $3, 'Titre', $3, 'lois', '2026-12-14', 'week_end')`, [id, source, cle]);
    for (const [id, cle] of liste) await ins(id, cle);
    await ins("00000000-0000-0000-0000-0000000000b1", "https://www.service-public.gouv.fr/particuliers/actualites/A18832"); // gardée
    await ins("00000000-0000-0000-0000-0000000000b2", paires[0][1], "anil"); // même clé, autre source : jamais touchée
    return b;
  };
  // La sauvegarde existe déjà (nettoyage Légifrance appliqué) : elle est réutilisée, ses lignes gardées.
  const base = await prep(paires);
  await base.exec(lire(M_SP).split("-- 2. Garde-fou")[0]); // seulement la création de la sauvegarde
  await base.query(`insert into public.sauvegarde_20261214_quotidien_elements (id, source_id, cle, titre, lien, rubrique, periode, edition, cree_le)
    values ('00000000-0000-0000-0000-0000000000d1', 'legifrance', 'JORFTEXT000055207752', 'Titre', 'https://www.legifrance.gouv.fr/x', 'lois', 'jour', '2026-12-14', now())`);
  await base.exec(lire(M_SP));
  const n = async (b, t, w = "true") => (await b.query(`select count(*)::int as n from public.${t} where ${w}`)).rows[0].n;
  assert.deepEqual([await n(base, "invest_quotidien_elements"), await n(base, "sauvegarde_20261214_quotidien_elements", "source_id = 'service_public'"), await n(base, "sauvegarde_20261214_quotidien_elements", "source_id = 'legifrance'")], [2, SP_ATTENDUES, 1]);
  assert.equal(await n(base, "invest_quotidien_elements", "cle like '%/A18832'"), 1, "l'actualité immobilière reste");
  await base.exec(lire(M_SP));
  assert.deepEqual([await n(base, "invest_quotidien_elements"), await n(base, "sauvegarde_20261214_quotidien_elements")], [2, SP_ATTENDUES + 1], "second passage : rien de plus");
  refuse(await sous(base, "authenticated", J.admin, `select * from public.sauvegarde_20261214_quotidien_elements`), "42501");
  // Base neuve (sauvegarde absente) : créée à l'identique.
  const neuve = await prep(paires);
  await neuve.exec(lire(M_SP));
  assert.equal(await n(neuve, "sauvegarde_20261214_quotidien_elements"), SP_ATTENDUES);
  // Garde-fou : 11 sur 12 = arrêt sans rien changer.
  const b2 = await prep(paires.slice(1));
  let err = null;
  try { await b2.exec(lire(M_SP)); } catch (e) { err = e; }
  assert.ok(err && /Nettoyage service-public arrêté : 11 ligne/.test(err.message), err?.message);
  await b2.exec("rollback").catch(() => {});
  assert.equal(await n(b2, "invest_quotidien_elements"), SP_ATTENDUES - 1 + 2, "rien supprimé");
});

// ── 4. Écran ───────────────────────────────────────────────────────────────────────────────────
test("19. états de l'écran distincts ; un échec ou une lecture impossible n'est jamais « rien de nouveau » ni « pas d'actualité »", () => {
  const e = (k) => Q.etatCollecteBureau(LECTURES[k], MAINTENANT);
  assert.equal(Q.etatCollecteBureau(undefined, MAINTENANT).etat, "chargement");
  assert.deepEqual(["lundi", "jamais", "erreur", "base", "interrompu", "ancien"].map((k) => e(k).etat), ["termine", "jamais", "erreur", "base_pas_a_jour", "interrompu", "ancien"]);
  const parSource = Object.fromEntries(e("lundi").sources.map((s) => [s.id, s]));
  assert.deepEqual(Object.fromEntries(Object.entries(parSource).map(([k, s]) => [k, s.etat])), {
    banque_de_france: "echec", legifrance: "non_configuree", judilibre: "non_configuree", bofip: "nouveautes", service_public: "echec", anil: "rien_de_nouveau", insee: "echec",
    ...Object.fromEntries(Q.SOURCES_QUOTIDIEN.filter((s) => s.famille).map((s) => [s.id, "nouveautes"])) });
  assert.match(parSource.anil.ligne, /^source lue, rien de nouveau/);
  assert.match(parSource.service_public.ligne, /^SOURCE INDISPONIBLE — pas de réponse en 20 s/);
  assert.match(parSource.legifrance.ligne, /^NON CONFIGURÉE — .*PISTE_CLIENT_ID/);
  assert.match(parSource.banque_de_france.ligne, /^SOURCE INDISPONIBLE — la source a répondu HTTP 404/);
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
test("21. panneau des administrateurs (lecture seule) ; onglet « Quotidien » retiré des Réglages Invest ; workflow ; journal", () => {
  const admin = sansCommentaires(lire("src/Invest/Admin.jsx"));
  assert.ok(!/quotidien|CollecteQuotidien/i.test(admin), "plus d'onglet « Quotidien » dans les Réglages Invest");
  for (const f of ["src/Invest/quotidien/CollecteQuotidien.jsx", "src/Invest/quotidien/Actualites.jsx"]) {
    assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(sansCommentaires(lire(f))), `${f} : aucune écriture depuis l'application`);
  }
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-quotidien-collecte\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  const j = lire("src/Renovation/journalMaj.js");
  const a = j.indexOf("l'actualité immobilière est collectée chaque matin"), b = j.indexOf("un récapitulatif hebdomadaire par e-mail");
  assert.ok(a > 0 && a < b, "entrée de la tâche 15 au-dessus de celle de la tâche 14");
  const n = j.indexOf("nouvelle page « Actualités immobilières » dans la barre principale");
  assert.ok(n > j.indexOf("export const JOURNAL_MAJ"), "entrée « Actualités immobilières » présente dans le journal");
  assert.match(j.slice(j.lastIndexOf("date:", n), n), /date: "2026-12-14"/);
  // Filtre thématique du Journal officiel (14/12/2026) : entrée présente, datée du 14/12/2026.
  const f = j.indexOf("seulement les textes du Journal officiel qui parlent d'immobilier");
  assert.ok(f > j.indexOf("export const JOURNAL_MAJ"), "entrée « filtre du Journal officiel » présente");
  assert.match(j.slice(j.lastIndexOf("date:", f), f), /date: "2026-12-14"/);
  // Banque de France via la BCE (14/12/2026) : entrée présente, datée du 14/12/2026.
  const t = j.indexOf("le taux moyen des crédits immobiliers du mois, en tête de page");
  assert.ok(t > j.indexOf("export const JOURNAL_MAJ"), "entrée « taux du mois » présente");
  assert.match(j.slice(j.lastIndexOf("date:", t), t), /date: "2026-12-14"/);
  assert.ok(j.includes("Source : Banque de France, publiée par la BCE — environ deux mois de décalage"));
  // Corrections de la page (14/12/2026) : entrée EN TÊTE du journal ; taux de référence, puis marché immobilier et presse.
  // Brouillons du quotidien (tâche 16) : leur entrée peut précéder celle-ci (verif-quotidien-brouillons) ; on part de
  // l'entrée « corrections de la page », qui doit rester parmi les deux premières du journal.
  const d00 = j.indexOf("date:", j.indexOf("export const JOURNAL_MAJ")), d01 = j.indexOf("date:", d00 + 5);
  const cp0 = j.indexOf("badge « week-end » juste, service-public limité à l'immobilier");
  assert.ok(cp0 > d00 && cp0 < j.indexOf("date:", d01 + 5), "entrée « corrections de la page » parmi les deux premières");
  const d0 = j.lastIndexOf("date:", cp0), d1 = j.indexOf("date:", d0 + 5), d2 = j.indexOf("date:", d1 + 5), d3 = j.indexOf("date:", d2 + 5);
  const cp = j.indexOf("badge « week-end » juste, service-public limité à l'immobilier, et « Voir plus d'articles » pour la presse");
  assert.ok(cp > d0 && cp < d1, "entrée « corrections de la page » repérée");
  assert.match(j.slice(d0, cp), /date: "2026-12-14",\s+type: "correctif"/);
  for (const m of ["publié un samedi ou un dimanche", "Loyers impayés et aides au logement", "Voir plus d'articles", "à valider"]) assert.ok(j.slice(d0, d1).includes(m), m);
  const tr = j.indexOf("le dernier taux immobilier publié (Crédit Logement / CSA) et l'Euribor 3 mois");
  assert.ok(tr > d1 && tr < d2, "entrée « Crédit Logement et Euribor » juste après");
  assert.match(j.slice(d1, tr), /date: "2026-12-14"/);
  for (const m of ["Source : Observatoire Crédit Logement / CSA", "Euribor du jour (site officiel EMMI)", "crédits marchands de biens"]) assert.ok(j.slice(d1, d2).includes(m), m);
  const mp = j.indexOf("les titres de la presse immobilière, avec leur photo");
  assert.ok(mp > d2 && mp < d3, "entrée « presse et marché » ensuite");
  assert.match(j.slice(d2, mp), /date: "2026-12-14"/);
});

// ── 4 bis. Page « Actualités immobilières » ──────────────────────────────────────────────────────
const bloc = (src, debut, fin) => { const i = src.indexOf(debut); assert.ok(i >= 0, debut); const k = src.indexOf(fin, i + debut.length); return src.slice(i, k < 0 ? undefined : k); };
const ACCES = sansCommentaires(lire("src/access.js"));
test("26. accès : page « actualites » dans PAGES_INVEST et dans CHAQUE liste par défaut Invest (admin compris), absente de Rénovation", () => {
  assert.match(bloc(ACCES, "export const PAGES_INVEST", "];"), /\{ id: "actualites",\s+label: "Actualités immobilières" \}/);
  assert.ok(!/actualites/.test(bloc(ACCES, "export const PAGES_RENOVATION", "export const PAGES_INVEST")), "pas de page Rénovation");
  assert.ok(!/actualites/.test(bloc(ACCES, "export const ROLE_PAGES_DEFAULT_RENOVATION", "const INVEST_ADMIN_PAGES")), "aucun rôle Rénovation");
  for (const l of ["INVEST_ADMIN_PAGES", "INVEST_DIRECTION_PAGES", "INVEST_COMMERCIAL_PAGES", "INVEST_CONSEILLER_PAGES"]) {
    assert.equal([...bloc(ACCES, `const ${l} = [`, "];").matchAll(/"actualites"/g)].length, 1, `${l} contient « actualites » une fois`);
  }
  const matrice = bloc(ACCES, "export const ROLE_PAGES_DEFAULT_INVEST = {", "};");
  const valeurs = [...matrice.matchAll(/^\s*("?[\w ]+"?):\s*(\w+),/gm)].map((m) => m[2]);
  assert.ok(valeurs.length >= 8 && valeurs.every((v) => /^INVEST_(ADMIN|DIRECTION|COMMERCIAL|CONSEILLER)_PAGES$/.test(v)), "chaque rôle par défaut Invest pointe vers une liste qui contient la page");
  const page = lire("src/Invest/PageInvest.jsx");
  assert.match(bloc(page, "const INVEST_PAGES_BASE = [", "];"), /\{ id: "actualites", label: "Actualités immobilières" \}/);
  assert.match(page, /actualites: Newspaper,/);
  assert.match(page, /\{p === "actualites" && \(canSee\("actualites"\) \? <Actualites profil=\{profil\} T=\{T\} \/> : <AccesRefuseInvest T=\{T\} page="actualites"\/>\)\}/);
  assert.ok(!/actualites|Actualites/.test(lire("src/App.jsx")), "rien dans l'application Rénovation");
});
test("27. panneau technique (état des sources : motifs, clés) rendu pour le SEUL rôle administrateur Invest", () => {
  const page = sansCommentaires(lire("src/Invest/quotidien/Actualites.jsx"));
  assert.match(page, /const admin = estAdministrateurInvest\(profil\?\.role\);/);
  assert.match(page, /panneauAdmin=\{admin \? <CollecteQuotidien T=\{T\} \/> : null\}/);
  assert.equal([...page.matchAll(/<CollecteQuotidien\b/g)].length, 1, "aucun autre rendu du panneau");
  assert.ok(!/motif/.test(bloc(page, 'from("invest_quotidien_collectes")', ")")), "la page ne lit pas les motifs techniques");
  assert.deepEqual(["admin", "Admin", "Super Admin", "super_admin", "administrateur"].map(A.estAdministrateurInvest), [true, true, true, true, true]);
  assert.deepEqual(["direction", "commercial", "conseiller", "agent_edl", "", null, "admin_bis"].map(A.estAdministrateurInvest), [false, false, false, false, false, false, false]);
});
test("28. états distincts de la page ; une impossibilité n'est jamais affichée comme « aucune nouvelle actualité »", () => {
  const e = (k) => A.etatActualites(LA[k], MAINTENANT);
  assert.equal(A.etatActualites(undefined, MAINTENANT).etat, "chargement");
  assert.deepEqual(Object.fromEntries(Object.keys(LA).map((k) => [k, e(k).etat])), {
    actualites: "actualites", actualitesSourcesNonLues: "actualites", aucuneNouveaute: "aucune_nouveaute", aucuneNouveauteToutLu: "aucune_nouveaute",
    enRetard: "en_retard", pasEnRetard: "aucune_nouveaute", interrompu: "interrompu", enCours: "en_cours", jamais: "jamais", erreur: "erreur", base: "base_pas_a_jour" });
  for (const k of ["enRetard", "interrompu", "jamais", "erreur", "base", "enCours"]) assert.ok(!/aucune nouvelle actualité/i.test(e(k).entete.join(" ")), `${k} : jamais « aucune nouvelle actualité »`);
  assert.match(e("base").entete[0], /pas encore installée/);
  assert.match(e("erreur").entete[0], /ne veut pas dire qu'il n'y en a pas/);
  assert.match(e("enRetard").entete[0], /^Collecte en retard : aucun passage depuis le lundi 07\/12\/2026, soit plus de 4 jours ouvrés/);
  assert.equal(e("enRetard").ton, "erreur");
  assert.equal(A.joursOuvresEntre("2026-12-08", "2026-12-14"), 4, "mardi → lundi suivant : 4 jours ouvrés, pas encore en retard");
  assert.equal(A.joursOuvresEntre("2026-12-07", "2026-12-14"), 5);
  assert.match(e("interrompu").entete[0], /a été interrompu/);
  assert.match(e("aucuneNouveaute").entete[0], /^Aucune nouvelle actualité dans les sources lues/);
  assert.equal(e("aucuneNouveaute").nonLues, 5);
  assert.match(e("aucuneNouveaute").entete.join(" "), new RegExp(`5 sources sur ${Q.SOURCES_QUOTIDIEN.length} n'ont pas pu être lues lors du dernier passage`));
  assert.equal(e("aucuneNouveauteToutLu").entete.length, 1, "toutes les sources lues : pas de ligne de sources non lues");
  for (const k of ["aucuneNouveaute", "actualitesSourcesNonLues"]) assert.ok(!/PISTE|HTTP|motif|pas de réponse|flux RSS/.test(e(k).entete.join(" ")), `${k} : aucun détail technique pour tous`);
});
test("29. contenu : dernière édition puis reste de la semaine, groupés par rubrique ; week-end ; fenêtre de 7 jours ; lien source", () => {
  const e = A.etatActualites(LA.actualites, MAINTENANT);
  assert.deepEqual(e.sections.map((s) => s.titre), ["Édition du lundi 14/12/2026", "Plus tôt cette semaine"]);
  assert.deepEqual(e.sections[0].groupes.map((g) => [g.libelle, g.elements.length]), [["Lois et réglementation", 1], ["Fiscalité", 2], ["Marché", 1]]);
  assert.deepEqual(e.sections[1].groupes.map((g) => g.rubrique), ["lois", "marche"]);
  const tous = e.sections.flatMap((s) => s.groupes.flatMap((g) => g.elements));
  assert.ok(!tous.some((x) => /hors de la fenêtre/.test(x.titre)), "rien de plus de 7 jours");
  assert.deepEqual(tous.filter((x) => x.weekEnd).map((x) => x.titre), ["Exemple fictif : précisions sur les revenus fonciers", "Exemple fictif : indice des loyers du trimestre"]);
  assert.ok(tous.every((x) => x.lien.startsWith("https://") && x.resume && x.source));
  assert.equal(tous.find((x) => /encadrement/.test(x.titre)).date, null, "date absente : jamais inventée");
  assert.deepEqual(Object.keys(A.LIBELLES_RUBRIQUES), Q.RUBRIQUES_QUOTIDIEN, "une rubrique par rubrique de la skill");
  const code = sansCommentaires(lire("src/Invest/quotidien/actualites.mjs"));
  assert.ok(!/supabase|fetch\s*\(|Date\.now|new Date\(\s*\)|process\.env/.test(code), "module pur : ni base ni horloge");
  assert.equal(lire("src/Invest/quotidien/actualites.js").trim().split("\n").pop(), 'export * from "./actualites.mjs";');
});
test("30. rendu du vrai composant : liens dans un nouvel onglet, mention « week-end », ligne « résumés tels que publiés », panneau admin seulement s'il est fourni", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-quotidien-collecte");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "actualites.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/quotidien/ActualitesEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666", surface: "#fff", border: "#eee", accent: "#d6a84c" };
  const rendu = (k, panneauAdmin = null) => renderToStaticMarkup(React.createElement(M.default, { T, etat: A.etatActualites(LA[k], MAINTENANT), panneauAdmin }));
  const html = rendu("actualites");
  assert.ok(html.includes('data-actualites="actualites"'));
  assert.ok(html.includes("Sources officielles, résumés tels que publiés. Les articles rédigés par Profero arriveront plus tard."));
  assert.ok(html.includes("Date de publication non indiquée par la source") && !html.includes("Publié le Date"));
  assert.equal([...html.matchAll(/data-week-end/g)].length, 2);
  const liens = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
  assert.ok(liens.length >= 10 && liens.every((l) => l.includes('target="_blank"') && l.includes('rel="noopener noreferrer"')), "chaque lien ouvre la source dans un nouvel onglet");
  assert.ok(!html.includes("data-panneau-admin"), "pas de panneau technique sans rôle administrateur");
  assert.ok(rendu("actualites", React.createElement("div", null, "panneau")).includes("État des sources (administrateurs)"));
  for (const [k, et] of [["base", "base_pas_a_jour"], ["erreur", "erreur"], ["jamais", "jamais"], ["interrompu", "interrompu"], ["enRetard", "en_retard"], ["aucuneNouveaute", "aucune_nouveaute"]]) {
    assert.ok(rendu(k).includes(`data-actualites="${et}"`), k);
  }
  assert.ok(rendu("erreur").includes('role="alert"'));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(/.test(sansCommentaires(lire("src/Invest/quotidien/ActualitesEcran.jsx"))), "écran : ni base ni horloge");
});

test("31. encart « Taux du mois » (élément tiré de l'ÉCHANTILLON RÉEL BCE) : en tête, mention de source, non répété dans les sections ; lecture impossible visible ; absent sans taux", async () => {
  const brut = lireS("banque_de_france", BCE_REEL).elements[0];
  const ligne = { ...brut, cree_le: "2026-12-14T05:15:08Z" };
  const ok = (d) => ({ data: d, error: null });
  // Élément de la semaine (édition du jour) : encart, et pas de doublon dans la rubrique Taux.
  const avec = A.etatActualites({ ...LA.actualites, elements: ok([...LA.actualites.elements.data, ligne]) }, MAINTENANT);
  assert.deepEqual(avec.taux, { lignes: [{ id: "banque_de_france", titre: brut.titre, resume: brut.resume, lien: brut.lien, source: Q.sourceParId("banque_de_france").nom,
    alerte: null, ton: "neutre", mention: "Source : Banque de France, publiée par la BCE — environ deux mois de décalage" }] });
  assert.ok(!avec.sections.some((s) => s.groupes.some((g) => g.rubrique === "taux")), "non répété dans les sections");
  assert.equal(avec.etat, "actualites");
  // Élément d'un mois plus ancien que la semaine : lu à part (lecture « taux »), toujours affiché ; le plus récent l'emporte.
  const ancien = { ...ligne, edition: "2026-11-16", cle: "MIR.M.FR.B.A2C.A.R.A.2250.EUR.N:2026-09", titre: "ancien" };
  const horsSemaine = A.etatActualites({ ...LA.aucuneNouveauteToutLu, taux: ok([ancien]) }, MAINTENANT);
  assert.equal(horsSemaine.taux.lignes[0].titre, "ancien");
  assert.equal(horsSemaine.etat, "aucune_nouveaute");
  assert.equal(A.tauxDuMois(ok([ancien]), [ligne]).lignes[0].titre, brut.titre, "le plus récent l'emporte");
  // Lecture du taux impossible : encart d'erreur, jamais « pas de taux ».
  const err = A.etatActualites({ ...LA.actualites, taux: { data: null, error: { message: "x" } } }, MAINTENANT);
  assert.match(err.taux.erreur, /lecture impossible/);
  // Aucun élément taux : pas d'encart.
  assert.equal(A.etatActualites(LA.actualites, MAINTENANT).taux, null);
  assert.equal(A.etatActualites(LA.erreur, MAINTENANT).taux, null);
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-quotidien-collecte");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "actualites-taux.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/quotidien/ActualitesEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666", surface: "#fff", border: "#eee", accent: "#d6a84c" };
  const html = renderToStaticMarkup(React.createElement(M.default, { T, etat: avec }));
  assert.ok(html.includes('data-taux-du-mois="valeur"'));
  assert.equal(html.indexOf("<section"), html.indexOf('<section data-taux-du-mois="valeur"'), "encart en tête, avant les sections d'actualités");
  assert.ok(html.includes("Taux du mois") && html.includes("Taux moyen des crédits immobiliers en France — octobre 2026 : 3,23 % (+0,04 point sur un mois)"));
  assert.ok(html.includes("Source : Banque de France, publiée par la BCE — environ deux mois de décalage"));
  assert.ok(html.includes('href="https://data.ecb.europa.eu/data/datasets/MIR/MIR.M.FR.B.A2C.A.R.A.2250.EUR.N" target="_blank" rel="noopener noreferrer"'));
  const htmlErr = renderToStaticMarkup(React.createElement(M.default, { T, etat: err }));
  assert.ok(htmlErr.includes('data-taux-du-mois="erreur"') && htmlErr.includes('role="alert"'));
  assert.ok(!renderToStaticMarkup(React.createElement(M.default, { T, etat: A.etatActualites(LA.actualites, MAINTENANT) })).includes("data-taux-du-mois"));
  const page = sansCommentaires(lire("src/Invest/quotidien/Actualites.jsx"));
  assert.match(page, /\.in\("source_id", SOURCES_ENCARTS_TAUX\)\.order\("edition", \{ ascending: false \}\)\.order\("cle", \{ ascending: false \}\)\.limit\(36\)/);
});

test("31b. encarts « Taux du mois » (Crédit Logement / CSA puis Banque de France) et « Euribor 3 mois » (bouton EMMI) — ÉCHANTILLONS RÉELS ; absent si jamais collecté ; erreur visible", async () => {
  const ok = (d) => ({ data: d, error: null });
  const reel = (id, f) => ({ ...lireS(id, f).elements[0], cree_le: "2026-12-14T05:15:08Z" });
  const bdf = reel("banque_de_france", BCE_REEL), cl = reel("credit_logement_csa", CL_REEL), eur = reel("bce_euribor_trois_mois", EURIBOR_REEL);
  const etat = A.etatActualites({ ...LA.actualites, taux: ok([eur, bdf, cl]) }, MAINTENANT);
  assert.deepEqual(etat.taux.lignes.map((l) => [l.id, l.titre, l.mention, l.alerte]), [
    ["credit_logement_csa", "Taux moyen des crédits immobiliers (Observatoire Crédit Logement / CSA) — novembre 2026 : 3,66 % (+0,18 point sur un mois ; durée moyenne 256 mois)", "Source : Observatoire Crédit Logement / CSA", null],
    ["banque_de_france", "Taux moyen des crédits immobiliers en France — octobre 2026 : 3,23 % (+0,04 point sur un mois)", "Source : Banque de France, publiée par la BCE — environ deux mois de décalage", null]]);
  assert.deepEqual([etat.euribor.titre, etat.euribor.mention, etat.euribor.bouton, etat.euribor.note, etat.euribor.alerte], [
    "Euribor 3 mois, moyenne mensuelle — novembre 2026 : 2,79 % (+0,16 point sur un mois)",
    "Taux de référence des crédits marchands de biens — moyenne mensuelle, source BCE",
    { libelle: "Euribor du jour (site officiel EMMI)", url: "https://www.emmi-benchmarks.eu/benchmarks/euribor/rate/" },
    "Taux quotidien consultable sur le site de l'EMMI (inscription gratuite, 24 h de décalage)", null]);
  assert.ok(!etat.sections.some((s) => s.groupes.some((g) => g.rubrique === "taux")), "taux hors des sections d'actualités");
  // Jamais collecté : encart Euribor absent ; seule la Banque de France reste dans « Taux du mois ».
  const sansEur = A.etatActualites({ ...LA.actualites, taux: ok([bdf]) }, MAINTENANT);
  assert.equal(sansEur.euribor, null);
  assert.deepEqual(sansEur.taux.lignes.map((l) => l.id), ["banque_de_france"]);
  assert.equal(A.etatActualites(LA.actualites, MAINTENANT).euribor, null, "lecture des taux non demandée : pas d'encart");
  // Lecture impossible : les deux encarts en erreur, jamais « pas de taux ».
  const err = A.etatActualites({ ...LA.actualites, taux: { data: null, error: { message: "Failed to fetch" } } }, MAINTENANT);
  assert.match(err.euribor.erreur, /^Euribor 3 mois : lecture impossible/);
  assert.match(err.taux.erreur, /lecture impossible/);
  // Source en échec au dernier passage (exemple issu des tests, données fictives : statuts modifiés) : signalée sur sa ligne.
  const enPanne = (ids) => ok(LA.actualites.collectes.data.map((c) => (ids.includes(c.source_id) ? { ...c, statut: "echec", motif: "présentation de la page modifiée" } : c)));
  const panne = A.etatActualites({ ...LA.actualites, collectes: enPanne(["credit_logement_csa", "bce_euribor_trois_mois"]), taux: ok([bdf, cl]) }, MAINTENANT);
  assert.deepEqual(panne.taux.lignes.map((l) => [l.id, l.alerte]), [["credit_logement_csa", "lecture impossible au dernier passage (source indisponible) — dernière valeur connue"], ["banque_de_france", null]]);
  assert.deepEqual([panne.euribor.titre, panne.euribor.alerte, panne.euribor.ton], [undefined, "lecture impossible au dernier passage (source indisponible)", "erreur"], "Euribor jamais lu mais en panne : visible");
  // Rendu du vrai composant.
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-quotidien-collecte");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "actualites-taux-reference.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/quotidien/ActualitesEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666", surface: "#fff", border: "#eee", accent: "#d6a84c" };
  const rendu = (e) => renderToStaticMarkup(React.createElement(M.default, { T, etat: e }));
  const html = rendu(etat);
  assert.ok(html.indexOf('data-taux-source="credit_logement_csa"') > 0 && html.indexOf('data-taux-source="credit_logement_csa"') < html.indexOf('data-taux-source="banque_de_france"'), "Crédit Logement en premier");
  assert.ok(html.includes("Source : Observatoire Crédit Logement / CSA") && html.includes("Source : Banque de France, publiée par la BCE — environ deux mois de décalage"));
  assert.ok(html.includes('data-euribor="valeur"') && html.includes("Euribor 3 mois, moyenne mensuelle — novembre 2026 : 2,79 % (+0,16 point sur un mois)"));
  assert.ok(html.includes("Taux de référence des crédits marchands de biens — moyenne mensuelle, source BCE"));
  assert.ok(html.includes("Taux quotidien consultable sur le site de l&#x27;EMMI (inscription gratuite, 24 h de décalage)"));
  const emmi = [...html.matchAll(/<a [^>]*emmi-benchmarks[^>]*>([\s\S]*?)<\/a>/g)];
  assert.equal(emmi.length, 1, "un seul lien EMMI : le bouton");
  assert.ok(emmi[0][0].includes('href="https://www.emmi-benchmarks.eu/benchmarks/euribor/rate/"') && emmi[0][0].includes('target="_blank"') && emmi[0][0].includes('rel="noopener noreferrer"'));
  assert.match(emmi[0][1], /^Euribor du jour \(site officiel EMMI\)/);
  assert.ok(html.indexOf("data-taux-du-mois") < html.indexOf("data-euribor"), "Euribor après « Taux du mois »");
  assert.ok(!rendu(sansEur).includes("data-euribor"), "jamais collecté : encart absent");
  const htmlErr = rendu(err);
  assert.ok(htmlErr.includes('data-euribor="erreur"') && htmlErr.includes("Euribor 3 mois : lecture impossible") && !htmlErr.includes("emmi-benchmarks"));
  const htmlPanne = rendu(panne);
  assert.ok(htmlPanne.includes('data-taux-source="credit_logement_csa" data-taux-etat="echec"') && htmlPanne.includes('role="alert"'));
  // Écran : aucune valeur quotidienne EMMI ; la page lit les sources de taux à part.
  const ecran = sansCommentaires(lire("src/Invest/quotidien/ActualitesEcran.jsx"));
  assert.ok(!/emmi-benchmarks/.test(ecran), "l'adresse EMMI vient du module pur, pas d'une valeur codée dans l'écran");
  assert.deepEqual(A.SOURCES_ENCARTS_TAUX, ["credit_logement_csa", "banque_de_france", "bce_euribor_trois_mois"]);
});

// ── 3 ter. Presse et indicateurs INSEE (décision de Matthieu du 14/12/2026) ──────────
// Données : ÉCHANTILLONS RÉELS du 14/12/2026 (presse-*, insee-bdm-* ; descriptions retirées des flux) ;
// les cas limites portent la mention « exemples issus des tests, données fictives ».
const lireP = (id, edition = LUNDI) => Q.lireSource(Q.sourceParId(id), ECH(ECHANTILLONS_PRESSE[id] || ECHANTILLONS_INSEE[id]), { edition });
const PRESSE_IDS = Object.keys(ECHANTILLONS_PRESSE), INSEE_IDS = Object.keys(ECHANTILLONS_INSEE);
test("32. catalogue presse et INSEE : une source par journal et par série ; Le Monde et Google Actualités absents ; rubrique Marché ; sans clé ; refusés non branchés", () => {
  assert.deepEqual(Q.SOURCES_QUOTIDIEN.filter((s) => s.famille === "presse").map((s) => [s.id, s.journal, s.url]), [
    ["presse_figaro_immobilier", "Le Figaro Immobilier", "https://www.lefigaro.fr/rss/figaro_immobilier.xml"],
    ["presse_bfm_immo", "BFM Immo", "https://www.bfmtv.com/rss/immobilier/"],
    ["presse_journal_agence", "Journal de l'Agence", "https://www.journaldelagence.com/feed"],
    ["presse_vingt_minutes", "20 Minutes Immobilier", "https://www.20minutes.fr/feeds/rss-immobilier.xml"]]);
  // Décision de Matthieu du 14/12/2026 : Le Monde (« usage strictement personnel, non professionnel et non collectif ») et
  // Google Actualités (lecteur personnel, non commercial) sont retirés pour leurs conditions d'utilisation. Leur retour
  // au catalogue (adresse, site, nom ou famille) fait échouer ce contrôle.
  for (const s of Q.SOURCES_QUOTIDIEN) {
    const hotes = [s.url, s.site].filter(Boolean).map((u) => new URL(u).hostname);
    assert.ok(!hotes.some((h) => h === "lemonde.fr" || h.endsWith(".lemonde.fr") || h === "lemde.fr" || h.endsWith(".lemde.fr")), `${s.id} : Le Monde retiré (conditions d'utilisation du flux)`);
    assert.ok(!hotes.some((h) => h === "news.google.com" || /(^|\.)google\./.test(h)), `${s.id} : Google Actualités retiré (conditions d'utilisation du flux)`);
    assert.ok(!/le monde|google/i.test(`${s.nom} ${s.journal || ""}`), `${s.id} : ni Le Monde ni Google Actualités`);
  }
  assert.deepEqual(Q.FAMILLES, ["officielle", "presse", "indicateur", "reference"], "pas de famille presse locale");
  assert.ok(!Object.keys(Q.PARSEURS).includes("rss_google"), "parseur Google Actualités retiré");
  assert.deepEqual(Object.keys(ECHANTILLONS_PRESSE), ["presse_figaro_immobilier", "presse_bfm_immo", "presse_journal_agence", "presse_vingt_minutes"]);
  const { readdirSync } = require("node:fs");
  assert.deepEqual(readdirSync(join(racine, "scripts/lib/quotidien-echantillons")).filter((f) => /monde|google/i.test(f)), [], "échantillons du Monde et de Google retirés du dépôt");
  assert.deepEqual(Q.SOURCES_QUOTIDIEN.filter((s) => s.famille === "indicateur").map((s) => [s.id, s.serie.idbank, s.serie.frequence]), [
    ["insee_irl", "001515333", "T"], ["insee_prix_anciens", "010567059", "T"], ["insee_prix_anciens_province", "010567073", "T"],
    ["insee_icc", "000008630", "T"], ["insee_index_batiment", "001710986", "M"], ["insee_ilc", "001532540", "T"]]);
  for (const s of Q.SOURCES_QUOTIDIEN.filter((x) => ["presse", "indicateur"].includes(x.famille))) { assert.equal(s.rubrique, "marche", s.id); assert.deepEqual(s.cles, [], s.id); }
  const tout = JSON.stringify(Q.SOURCES_QUOTIDIEN.map((s) => s.url || ""));
  for (const refuse of ["lesechos.fr", "capital.fr", "courrierdelouest", "lanouvellerepublique", "lagazettedescommunes", "lemoniteur", "actu.fr", "ouest-france.fr/rss"]) assert.ok(!tout.includes(refuse), `${refuse} non branché`);
  assert.equal(new URL(Q.requeteSource(Q.sourceParId("insee_irl"), { edition: LUNDI }).url).href, "https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/001515333?lastNObservations=5");
  assert.equal(Q.requeteSource(Q.sourceParId("insee_index_batiment"), { edition: LUNDI }).url, "https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/001710986?lastNObservations=13", "mensuel : 13 mois pour la variation sur un an");
});
test("33. presse nationale (ÉCHANTILLONS RÉELS) : titre, lien, journal, date, visuel du flux ; AUCUN texte d'article (resume null)", () => {
  const f = lireP("presse_figaro_immobilier");
  assert.deepEqual(f.compte, { lus: 6, retenus: 5, anciens: 1, hors_sujet: 0, illisibles: 0 });
  assert.deepEqual(f.elements[0], { source_id: "presse_figaro_immobilier",
    cle: "https://immobilier.lefigaro.fr/article/en-cas-de-pannes-d-ascenseur-a-repetition-voici-les-recours-et-les-indemnisations-auxquels-on-peut-pretendre-20261214",
    titre: "En cas de pannes d’ascenseur à répétition, voici les recours et les indemnisations auxquels on peut prétendre",
    lien: "https://immobilier.lefigaro.fr/article/en-cas-de-pannes-d-ascenseur-a-repetition-voici-les-recours-et-les-indemnisations-auxquels-on-peut-pretendre-20261214",
    resume: null, date_publication: "2026-12-14", rubrique: "marche", periode: "jour", edition: LUNDI,
    image_url: "https://i.f1g.fr/media/cms/3000x2003_crop/2026/12/11/e07ccc2f4f558a57d57c60920ce913488acd488ff5afe4d0ab9a9c133cae5111.jpg", journal: "Le Figaro Immobilier" });
  assert.deepEqual(f.elements.map((e) => Boolean(e.image_url)), [true, true, false, true, true], "media:content quand le flux le donne, sinon aucun visuel");
  assert.match(lireP("presse_bfm_immo").elements[0].image_url, /^https:\/\/io-fsly-bfmtv\.cdn\.nextradiotv\.com\/.*\.jpg$/, "enclosure type image/jpg");
  const vm = lireP("presse_vingt_minutes");
  assert.equal(vm.elements[0].image_url, "https://img.20mn.fr/vZCWdYBqR1m3k0Vpq30fiik/1200x768_juge-maillet-encheres", "enclosure type image/jpeg");
  assert.ok(!vm.elements[0].lien.includes("at_medium") && !vm.elements[0].lien.includes("at_campaign"), "paramètres de suivi retirés");
  assert.ok(lireP("presse_journal_agence").elements.every((e) => e.image_url === null), "Journal de l'Agence : pas d'image dans le flux → visuel neutre");
  for (const id of PRESSE_IDS) for (const e of lireP(id).elements) {
    assert.equal(e.resume, null, `${id} : aucune description stockée`);
    assert.deepEqual(Object.keys(e).sort(), ["cle", "date_publication", "edition", "image_url", "journal", "lien", "periode", "resume", "rubrique", "source_id", "titre"], id);
    assert.ok(e.image_url === null || /^https:\/\//.test(e.image_url), id);
  }
});
test("34. visuel (exemples issus des tests, données fictives) : https seulement, vidéo ignorée, miniature, enclosure image seulement, longueur bornée", () => {
  assert.equal(Q.visuelItem('<media:content medium="video" url="https://v.exemple.fr/a.mp4"/><media:content url="https://i.exemple.fr/a.jpg?x=1&amp;y=2"/>'), "https://i.exemple.fr/a.jpg?x=1&y=2");
  assert.equal(Q.visuelItem('<media:thumbnail url="https://i.exemple.fr/t.jpg"/>'), "https://i.exemple.fr/t.jpg");
  assert.equal(Q.visuelItem('<enclosure url="https://p.exemple.fr/a.mp3" type="audio/mpeg"/>'), "");
  assert.equal(Q.visuelItem("<description>&lt;img src=\"https://i.exemple.fr/dans-le-texte.jpg\"&gt;</description>"), "", "jamais deviné dans le texte");
  assert.equal(Q.imageSure("http://i.exemple.fr/a.jpg"), null);
  assert.equal(Q.imageSure("javascript:alert(1)"), null);
  assert.equal(Q.imageSure("//i.exemple.fr/a.jpg"), null);
  assert.equal(Q.imageSure(`https://i.exemple.fr/${"a".repeat(600)}.jpg`), null);
  assert.equal(Q.imageSure("https://i.exemple.fr/a.jpg"), "https://i.exemple.fr/a.jpg");
});
test("36. filtre thématique de la presse (titres RÉELS du 14/12/2026) : marché, logement, construction gardés ; faits divers et hors sujet écartés ; presse spécialisée non filtrée", () => {
  const gen = (t) => Q.estDansLeThemePresse(t).garde;
  for (const t of ["Crédit immobilier à 4 % : La hausse des taux va « priver certains d’accès à la propriété et gripper le marché »",
    "La Roche-sur-Yon : 284 logements prévus sur la friche Iveco, route des Sables", "Ain : Le nombre de meublés touristiques a presque doublé en six ans",
    "Sigilio, l’entreprise privée qui fiche les locataires mauvais payeurs", "Paris : Les copropriétaires de la tour Montparnasse valident un nouveau projet de rénovation, moins ambitieux",
    "Immobilier en Vendée : avec le retour du prêt à taux zéro, les mises en chantier connaissent une légère reprise",
    "Projet du groupe Gambetta à Cholet : la Ville va vendre le terrain au promoteur immobilier pour un million d’euros",
    "DECRYPTAGE. Logement social : on vous explique pourquoi près des deux tiers des communes des Pays de la Loire échouent face à la loi SRU",
    "Angers : un 2 pièces dès 90.000 €, mais jusqu'à 85 % plus cher selon le quartier"]) assert.ok(gen(t), `gardé : ${t}`);
  for (const t of ["Miss France 2027 : Maëlle Hamon, 23 ans, Miss Pays de la Loire, raconte le jour où elle s’est fait voler sa couronne",
    "Grippe : les Pays de la Loire en phase épidémique, les passages aux urgences en hausse", "Ligue 1 : Thauvin brille, Angers respire et Brest déçoit en multiplex",
    "Deux réacteurs EPR2 prévus à Chinon : quelles sont les retombées et les défis attendus en Maine-et-Loire ?",
    "Suicide ou féminicide ? Ce que l'on sait de la mort de Margaux Tinel, décédée d'une balle dans le thorax en août à Soissons",
    "Un incendie ravage une maison de 230 m² en Vendée, 23 pompiers mobilisés", "Pêche à la civelle, les Pays de la Loire et la Galice réfléchissent à une démarche commune",
    "Quatre chambres, trois salles de bains, terrasse… Lady Gaga vend son prestigieux penthouse pour 7 millions de dollars"]) assert.ok(!gen(t), `écarté : ${t}`);
  assert.equal(Q.estDansLeThemePresse("Exemple fictif : le bailleur condamné à rembourser", { generaliste: false }).garde, true, "spécialisée : pas de filtre faits divers");
  assert.equal(Q.estDansLeThemePresse("Exemple fictif : Miss France visite un appartement", { generaliste: false }).raison, "exclu", "exclusion évidente partout");
  const vm = lireP("presse_vingt_minutes");
  assert.deepEqual([vm.compte.hors_sujet, vm.compte.anciens, vm.compte.retenus], [8, 11, 1], "20 Minutes (généraliste) : écartés comptés hors_sujet");
  for (const id of ["presse_figaro_immobilier", "presse_bfm_immo", "presse_journal_agence"]) assert.equal(lireP(id).compte.hors_sujet, 0, `${id} spécialisée : rien d'écarté`);
});
test("37. doublons de presse entre sources (ÉCHANTILLONS RÉELS + exemples issus des tests, données fictives) : premier gardé, suivants comptés ; déjà en base par une autre source = doublon", () => {
  const res = PRESSE_IDS.map((id) => ({ source_id: id, statut: "reussie", ...lireP(id) }));
  const d = Q.dedoublonnerPresse(res);
  assert.deepEqual(Object.fromEntries(d.map((r) => [r.source_id, [r.compte.retenus, r.compte.doublons]])), {
    presse_figaro_immobilier: [5, 0], presse_bfm_immo: [4, 0], presse_journal_agence: [3, 0], presse_vingt_minutes: [1, 0] });
  const tous = d.flatMap((r) => r.elements.map((e) => Q.titreNormalise(e.titre)));
  assert.equal(new Set(tous).size, tous.length, "chaque article une seule fois");
  const fx = (source_id, titre, lien) => ({ source_id, statut: "reussie", compte: { lus: 1, retenus: 1 }, elements: [{ source_id, titre, lien, cle: lien }] });
  const r = Q.dedoublonnerPresse([fx("presse_figaro_immobilier", "Exemple fictif : les prix de l'ancien reculent", "https://a.exemple.fr/1"),
    fx("presse_bfm_immo", "EXEMPLE FICTIF — les prix de l’ancien reculent !", "https://d.exemple.fr/x"), fx("bofip", "Exemple fictif : les prix de l'ancien reculent", "https://bofip.impots.gouv.fr/x"),
    fx("presse_journal_agence", "Exemple fictif : déjà vu hier ailleurs", "https://b.exemple.fr/2"), fx("presse_vingt_minutes", "Exemple fictif : déjà vu hier ici", "https://c.exemple.fr/3")],
    [{ source_id: "presse_bfm_immo", titre: "Exemple fictif : déjà vu hier ailleurs", lien: "https://autre.exemple.fr" }, { source_id: "presse_vingt_minutes", titre: "Exemple fictif : déjà vu hier ici", lien: "https://c.exemple.fr/3" }]);
  assert.deepEqual(r.map((x) => [x.source_id, x.elements.length, x.compte.doublons]), [["presse_figaro_immobilier", 1, 0], ["presse_bfm_immo", 0, 1], ["bofip", 1, undefined],
    ["presse_journal_agence", 0, 1], ["presse_vingt_minutes", 1, 0]], "premier journal gardé, suivant retiré ; source officielle jamais touchée ; même source en base = pas un doublon (la base l'écarte)");
});
test("38. INSEE (ÉCHANTILLONS RÉELS du 14/12/2026) : un élément par nouvelle valeur, titre français, variations, clé idbank:période, lien de la série, aucune date inventée", () => {
  const titres = Object.fromEntries(INSEE_IDS.map((id) => [id, lireP(id).elements[0].titre]));
  assert.deepEqual(titres, {
    insee_irl: "Indice de référence des loyers (IRL) — 3e trimestre 2026 : 148,06 (+1,57 % sur un an, source INSEE)",
    insee_prix_anciens: "Prix des logements anciens (France métropolitaine) — 3e trimestre 2026 : −0,2 % sur un trimestre, −1,1 % sur un an (source INSEE, valeur provisoire)",
    insee_prix_anciens_province: "Prix des logements anciens (province) — 3e trimestre 2026 : −0,1 % sur un trimestre, −1,0 % sur un an (source INSEE, valeur provisoire)",
    insee_icc: "Indice du coût de la construction (ICC) — 2e trimestre 2026 : 2 103 (+0,81 % sur un an, source INSEE)",
    insee_index_batiment: "Index du bâtiment BT01 (tous corps d'état) — septembre 2026 : 139,1 (+4,35 % sur un an, source INSEE)",
    insee_ilc: "Indice des loyers commerciaux (ILC) — 2e trimestre 2026 : 137,16 (+0,26 % sur un an, source INSEE)" });
  const irl = lireP("insee_irl");
  assert.deepEqual(irl.compte, { lus: 1, retenus: 1, anciens: 0, hors_sujet: 0, illisibles: 0 });
  assert.deepEqual([irl.elements[0].cle, irl.elements[0].lien, irl.elements[0].date_publication, irl.elements[0].rubrique],
    ["001515333:2026-Q3", "https://www.insee.fr/fr/statistiques/serie/001515333", null, "marche"]);
  assert.equal(irl.elements[0].resume, "Série INSEE 001515333 (« Indice de référence des loyers (IRL) ») — 3e trimestre 2026 : 148,06 ; 2e trimestre 2026 : 148,37 ; 3e trimestre 2025 : 145,77.");
  assert.equal(lireP("insee_irl", "2027-03-01").elements[0].cle, "001515333:2026-Q3", "relue des mois plus tard : jamais « ancienne », la clé évite le doublon");
  // Exemples issus des tests, données fictives.
  const xml = (obs, id = "001515333") => `<message:DataSet><Series IDBANK="${id}" FREQ="T" TITLE_FR="Série fictive" DECIMALS="2">${obs.map(([p, v, st = "A"]) => `<Obs TIME_PERIOD="${p}" OBS_VALUE="${v}" OBS_STATUS="${st}"/>`).join("")}</Series></message:DataSet>`;
  const t = (obs, id = "insee_irl") => Q.lireSource(Q.sourceParId(id), xml(obs, Q.sourceParId(id).serie.idbank), { edition: LUNDI }).elements[0].titre;
  assert.equal(t([["2027-Q1", "150"]]), "Indice de référence des loyers (IRL) — 1er trimestre 2027 : 150,00 (variation sur un an non disponible, source INSEE)");
  assert.equal(t([["2026-Q1", "150"], ["2027-Q1", "150"]]), "Indice de référence des loyers (IRL) — 1er trimestre 2027 : 150,00 (stable sur un an, source INSEE)");
  assert.equal(t([["2027-Q2", "100"], ["2027-Q4", "101"]], "insee_prix_anciens"), "Prix des logements anciens (France métropolitaine) — 4e trimestre 2027 : variation sur un trimestre non disponible, variation sur un an non disponible (source INSEE)", "trimestre manquant : jamais comparé à une autre période");
  assert.equal(Q.periodeInseeFr("2026-Q1"), "1er trimestre 2026");
});
test("39. INSEE : série introuvable, réponse vide, autre série, valeur illisible = ÉCHEC avec motif ; une série en panne ne masque pas les autres", async () => {
  const s = Q.sourceParId("insee_icc");
  const erreurSdmx = '<?xml version="1.0" encoding="UTF-8"?><mes:Error xmlns:mes="m"><mes:ErrorMessage code="100"><com:Text xmlns:com="c">Aucun résultat ne correspond à cette requête.</com:Text></mes:ErrorMessage></mes:Error>';
  echoue(() => Q.lireSource(s, erreurSdmx, { edition: LUNDI }), /^série INSEE introuvable : 000008630 \(« Aucun résultat ne correspond à cette requête\. »\)$/);
  echoue(() => Q.lireSource(s, "", { edition: LUNDI }), /réponse vide de l'INSEE/);
  echoue(() => Q.lireSource(s, ECH(ECHANTILLONS_INSEE.insee_irl), { edition: LUNDI }), /série « 001515333 » au lieu de 000008630/);
  echoue(() => Q.lireSource(s, ECH(ECHANTILLONS_INSEE.insee_icc).replace('OBS_VALUE="2103"', 'OBS_VALUE="NaN"'), { edition: LUNDI }), /valeur non numérique pour 2e trimestre 2026/);
  echoue(() => Q.lireSource(s, ECH("page-erreur.html"), { edition: LUNDI }), /illisible/);
  const db = fausseBase();
  const base = telechargerEchantillons();
  await passageCollecte(db, { Q, env: {}, edition: LUNDI, telecharger: async (url) => { if (url.includes("000008630")) throw new Error("la source a répondu HTTP 404"); return base(url); } });
  const par = Object.fromEntries(db.t.invest_quotidien_collectes.filter((c) => c.source_id.startsWith("insee_")).map((c) => [c.source_id, [c.statut, c.motif]]));
  assert.deepEqual(par, { insee_irl: ["reussie", null], insee_prix_anciens: ["reussie", null], insee_prix_anciens_province: ["reussie", null],
    insee_icc: ["echec", "la source a répondu HTTP 404"], insee_index_batiment: ["reussie", null], insee_ilc: ["reussie", null] });
});
// Base simulée qui sait aussi LIRE (select … in … gte … limit), avec ou sans les colonnes de la migration 20261214130000.
function fausseBaseLecture({ colonnes = true, deja = [] } = {}) {
  const b = fausseBase();
  b.t.invest_quotidien_elements.push(...deja);
  const from0 = b.from.bind(b);
  b.from = (nom) => {
    const o = from0(nom);
    o.select = (cols) => {
      let rows = b.t[nom].slice();
      const err = !colonnes && /image_url|journal/.test(cols) ? { code: "42703", message: "column invest_quotidien_elements.image_url does not exist" } : null;
      const q = { in: (c, v) => { rows = rows.filter((x) => v.includes(x[c])); return q; }, gte: (c, v) => { rows = rows.filter((x) => x[c] >= v); return q; },
        limit: () => Promise.resolve(err ? { data: null, error: err } : { data: rows, error: null }) };
      return q;
    };
    return o;
  };
  return b;
}
test("40. job : visuel et journal écrits si les colonnes existent ; migration non appliquée = éléments enregistrés SANS ces champs (résumé du passage le dit) ; doublons de la semaine écartés", async () => {
  const avant = fausseBaseLecture({ colonnes: false });
  const r1 = await passageCollecte(avant, { Q, env: {}, edition: LUNDI, telecharger: telechargerEchantillons() });
  assert.match(r1.visuels, /^non enregistrés : colonnes image_url et journal absentes \(migration 20261214130000 non appliquée\)$/);
  assert.ok(avant.t.invest_quotidien_elements.length === 27 && avant.t.invest_quotidien_elements.every((e) => !("image_url" in e) && !("journal" in e)), "titres et liens enregistrés, sans les colonnes absentes");
  const deja = [{ id: "x", source_id: "presse_bfm_immo", cle: "k", titre: "En cas de pannes d’ascenseur à répétition, voici les recours et les indemnisations auxquels on peut prétendre", lien: "https://exemple.fr/deja", edition: "2026-12-11" }];
  const apres = fausseBaseLecture({ colonnes: true, deja });
  const r2 = await passageCollecte(apres, { Q, env: {}, edition: LUNDI, telecharger: telechargerEchantillons() });
  assert.equal(r2.visuels, "enregistrés");
  const fig = apres.t.invest_quotidien_elements.find((e) => e.source_id === "presse_figaro_immobilier");
  assert.deepEqual([fig.journal, /^https:\/\/i\.f1g\.fr\//.test(fig.image_url), fig.resume], ["Le Figaro Immobilier", true, null]);
  assert.ok(!apres.t.invest_quotidien_elements.some((e) => e.source_id === "presse_figaro_immobilier" && /pannes d’ascenseur/.test(e.titre)), "déjà enregistré cette semaine par un autre journal : pas réenregistré");
  assert.equal(apres.t.invest_quotidien_collectes.find((c) => c.source_id === "presse_figaro_immobilier").details.doublons, 1);
  assert.match(Q.etatCollecteBureau({ passages: { data: apres.t.invest_quotidien_passages, error: null }, collectes: { data: apres.t.invest_quotidien_collectes.map((c) => ({ ...c, cree_le: "2026-12-14T05:15:08Z" })), error: null }, elements: { data: [], error: null } }, MAINTENANT)
    .sources.find((s) => s.id === "presse_figaro_immobilier").ligne, /1 doublon d'un autre journal écarté/);
});
test("41. migration 20261214130000 : purement additive (2 colonnes, 2 contraintes, commentaires), NON appliquée par cette PR", () => {
  const m = lire("supabase/migrations/20261214130000_quotidien_visuels.sql");
  const code = m.replace(/--.*$/gm, "").replace(/comment on column [\s\S]*?';/g, "");
  const instr = code.split(";").map((x) => blancs(x)).filter(Boolean);
  assert.deepEqual(instr, [
    "alter table public.invest_quotidien_elements add column image_url text",
    "alter table public.invest_quotidien_elements add column journal text",
    "alter table public.invest_quotidien_elements add constraint invest_quotidien_elements_visuel check (image_url is null or (image_url ~ '^https://' and length(image_url) <= 600))",
    "alter table public.invest_quotidien_elements add constraint invest_quotidien_elements_journal check (journal is null or length(journal) <= 120)"]);
  assert.ok(!/\b(drop|delete|update|insert|grant|revoke|policy|function|create)\b/i.test(code), "rien d'autre que des ajouts");
});
test("42. page : encart « Marché immobilier », cartes de presse (visuel de l'éditeur ou neutre), états distincts ; aucun texte d'article (exemples issus des tests, données fictives)", async () => {
  const e = (k) => A.etatActualites(LM[k], MAINTENANT);
  const c = e("complet");
  assert.deepEqual(c.marche.lignes.map((l) => [l.id, l.titre || null, l.alerte]), [
    ["insee_irl", "Exemple fictif : indice de référence des loyers — 3e trimestre 2026", null], ["insee_prix_anciens", "Exemple fictif : prix des logements anciens — 3e trimestre 2026", null],
    ["insee_prix_anciens_province", null, "série lue, aucune valeur enregistrée pour le moment"], ["insee_icc", null, "série lue, aucune valeur enregistrée pour le moment"],
    ["insee_index_batiment", null, "série lue, aucune valeur enregistrée pour le moment"], ["insee_ilc", null, "série lue, aucune valeur enregistrée pour le moment"]]);
  assert.deepEqual(c.presse.cartes.map((x) => [x.titre, x.journal, x.image]), [
    ["Exemple fictif : les prix de l'ancien marquent une pause", "Le Figaro Immobilier", "https://images.exemple.fr/visuel-1.jpg"],
    ["Exemple fictif : le crédit immobilier se resserre", "BFM Immo", null], ["Exemple fictif : les agences face aux mandats exclusifs", "Journal de l'Agence", null]],
    "image http refusée ; même article (autre journal) une fois ; hors fenêtre absent");
  assert.ok(!("locale" in c), "pas de rubrique locale (Google Actualités retiré)");
  assert.ok(!c.sections.some((s) => s.groupes.some((g) => g.elements.some((x) => /presse|insee_/.test(x.source)))), "presse et indicateurs hors des sections officielles");
  const p = e("uneSerieEtUnJournalEnPanne");
  assert.deepEqual([p.marche.lignes.find((l) => l.id === "insee_icc").alerte, p.marche.lignes.find((l) => l.id === "insee_irl").titre],
    ["lecture impossible au dernier passage (source indisponible)", "Exemple fictif : indice de référence des loyers — 3e trimestre 2026"], "une série en échec ne masque pas les autres");
  assert.deepEqual([p.presse.ton, p.presse.lignes[0]], ["attention", "1 journal sur 4 n'a pas pu être lu lors du dernier passage (source indisponible)."]);
  assert.deepEqual([e("presseToutEnPanne").presse.ton, e("presseToutEnPanne").presse.lignes], ["erreur", ["Aucun journal n'a pu être lu lors du dernier passage : les titres manquent (sources indisponibles)."]]);
  assert.deepEqual(e("presseRienCetteSemaine").presse.lignes, ["Rien de nouveau cette semaine dans les journaux lus."]);
  assert.deepEqual(e("presseJamais").presse.lignes, ["Pas encore collecté : premier passage prévu un jour ouvré à 6 h 15 (heure de Paris)."]);
  assert.equal(e("presseJamais").nonLues, 0, "sources ajoutées après le dernier passage : jamais comptées « non lues »");
  assert.ok(e("lecturesImpossibles").presse.erreur && e("lecturesImpossibles").marche.erreur && !/Rien de nouveau/.test(JSON.stringify(e("lecturesImpossibles").presse)));
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-quotidien-collecte");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "actualites-marche.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/quotidien/ActualitesEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node", packages: "external", logLevel: "silent", jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666", surface: "#fff", border: "#eee", accent: "#d6a84c" };
  const rendu = (k) => renderToStaticMarkup(React.createElement(M.default, { T, etat: e(k) }));
  const html = rendu("complet");
  assert.ok(html.includes('data-marche-immobilier="valeurs"') && html.includes("Marché immobilier") && html.includes('data-indicateur="insee_irl" data-indicateur-etat="valeur"'));
  assert.ok(html.includes('data-presse="presse" data-presse-etat="titres"') && !html.includes("presse_locale"));
  assert.ok(html.includes("La presse immobilière") && !/Angers|Pays de la Loire|Google/.test(html), "aucune rubrique locale");
  const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
  assert.equal(imgs.length, 1, "un seul visuel d'éditeur dans l'exemple");
  assert.ok(imgs[0].includes('src="https://images.exemple.fr/visuel-1.jpg"') && imgs[0].includes('loading="lazy"') && /referrerpolicy="no-referrer"/i.test(imgs[0]) && imgs[0].includes('alt=""'));
  assert.equal([...html.matchAll(/data-visuel="neutre"/g)].length, 2, "presse sans visuel (ou visuel non https) : visuel neutre Profero");
  const liens = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
  assert.ok(liens.every((l) => l.includes('target="_blank"') && l.includes('rel="noopener noreferrer"')));
  assert.ok(html.indexOf('data-taux-du-mois') < 0 || html.indexOf("data-taux-du-mois") < html.indexOf("data-marche-immobilier"));
  assert.ok(html.indexOf("data-marche-immobilier") < html.indexOf('data-presse="presse"'));
  assert.ok(rendu("presseToutEnPanne").includes('data-presse-etat="vide"') && rendu("presseToutEnPanne").includes('role="alert"'));
  assert.ok(rendu("lecturesImpossibles").includes('data-marche-immobilier="erreur"') && rendu("lecturesImpossibles").includes('data-presse-etat="erreur"'));
  const ecran = sansCommentaires(lire("src/Invest/quotidien/ActualitesEcran.jsx"));
  assert.match(ecran, /onError=\{\(\) => setCasse\(true\)\}/, "image cassée → visuel neutre");
  assert.ok(!/resume|description/.test(ecran.slice(ecran.indexOf("function BlocPresse"), ecran.indexOf("export default"))), "aucun texte d'article dans les cartes");
});
test("43. lecture de la page : trois lectures distinctes ; repli SANS image_url / journal si la migration n'est pas appliquée ; jamais au portail client ni sur le site", () => {
  const page = sansCommentaires(lire("src/Invest/quotidien/Actualites.jsx"));
  assert.match(page, /const colonneAbsente = \(e\) => String\(e\?\.code \|\| ""\) === "42703"/);
  assert.match(page, /return r\.error && colonneAbsente\(r\.error\) \? enLecture\(construire\(COLONNES\)\) : r;/);
  assert.match(page, /\.in\("source_id", idsFamille\("officielle"\)\)/);
  assert.match(page, /\.in\("source_id", idsFamille\("indicateur"\)\)/);
  assert.match(page, /presse\("presse", LECTURE_PRESSE_MAX\),\s+\]\)/);
  assert.ok(!/presse_locale|locale:/.test(page), "pas de lecture de presse locale");
  const { readdirSync, statSync } = require("node:fs");
  const fichiers = [];
  const parcourir = (rel) => { const abs = join(racine, rel); if (!statSync(abs, { throwIfNoEntry: false })) return; if (statSync(abs).isDirectory()) { for (const f of readdirSync(abs)) parcourir(join(rel, f)); } else fichiers.push(rel); };
  for (const r of ["src/Portail", "supabase/functions"]) parcourir(r);
  const fuites = fichiers.filter((f) => /\.(m?js|jsx|ts|tsx)$/.test(f) && /invest_quotidien_elements|presse_figaro|image_url.*journal/.test(readFileSync(join(racine, f), "utf8")));
  assert.deepEqual(fuites, [], "rien côté portail client ni fonctions publiques");
});

// ── 5. Banc PostgreSQL (PGlite) ────────────────────────────────────────────────────────────────
const DEPENDANCES = `
create schema cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
create table public.planning_config (key text primary key, value jsonb, updated_at timestamptz default now());
-- Matrice d'accès Invest réduite (rôles fictifs pour les tests) : tableaux, une liste qui a déjà la page, une valeur
-- qui n'est pas un tableau (jamais touchée) ; une clé Rénovation (jamais touchée).
insert into public.planning_config (key, value) values
  ('access_pages_invest', '{"admin":["dashboard","crm","admin"],"commercial":["crm","biens"],"agent_edl":["etat_des_lieux"],"Super Admin":["dashboard","actualites"],"note":{"x":1}}'),
  ('access_pages_renovation', '{"admin":["dashboard","planning"]}');
-- invest_peut_voir réaliste pour ce banc : la page doit figurer dans la liste du rôle (clé exacte) de access_pages_invest.
create or replace function public.invest_peut_voir(p text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (c.value -> u.role) ? p from planning_config c, utilisateurs u
    where c.key = 'access_pages_invest' and u.email = auth.email() and coalesce(u.actif, false) limit 1), false) $$;
`;
const MATRICE_AVANT = {"admin":["dashboard","crm","admin"],"commercial":["crm","biens"],"agent_edl":["etat_des_lieux"],"Super Admin":["dashboard","actualites"],"note":{"x":1}};
const matrice = async () => (await db.query(`select value from public.planning_config where key = 'access_pages_invest'`)).rows[0].value;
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
test("22b. banc : « actualites » ajoutée une fois à chaque liste de rôle, valeur d'avant sauvegardée, rejouable sans doublon, rien d'autre touché", async () => {
  const apres = await matrice();
  assert.deepEqual(apres, { admin: ["dashboard", "crm", "admin", "actualites"], commercial: ["crm", "biens", "actualites"], agent_edl: ["etat_des_lieux", "actualites"], "Super Admin": ["dashboard", "actualites"], note: { x: 1 } });
  const sauv = (await db.query(`select key, value from public.sauvegarde_20261214_access_pages_invest`)).rows;
  assert.deepEqual(sauv, [{ key: "access_pages_invest", value: MATRICE_AVANT }], "valeur d'AVANT la migration");
  await db.exec(SQL.slice(SQL.indexOf("-- 5. Accès")));
  assert.deepEqual(await matrice(), apres, "rejouée : aucun doublon");
  assert.deepEqual((await db.query(`select value from public.sauvegarde_20261214_access_pages_invest`)).rows[0].value, MATRICE_AVANT, "rejouée : sauvegarde jamais écrasée");
  assert.deepEqual((await db.query(`select value from public.planning_config where key = 'access_pages_renovation'`)).rows[0].value, { admin: ["dashboard", "planning"] }, "Rénovation inchangée");
  const pol = (await db.query(`select policyname, permissive from pg_policies where tablename = 'sauvegarde_20261214_access_pages_invest'`)).rows;
  assert.deepEqual(pol, [{ policyname: "profero_collaborateurs_seulement", permissive: "RESTRICTIVE" }]);
  refuse(await sous(db, "authenticated", J.admin, `select * from public.sauvegarde_20261214_access_pages_invest`), "42501");
  refuse(await sous(db, "anon", null, `select * from public.sauvegarde_20261214_access_pages_invest`), "42501");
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
test("24. banc : lecture collaborateurs Invest ayant la page « actualites » seulement ; aucune écriture pour authenticated ; anon refusé", async () => {
  for (const t of TABLES) {
    assert.ok(ok(await sous(db, "authenticated", J.admin, `select * from public.${t}`)).length >= 1, `${t} : admin lit`);
    assert.ok(ok(await sous(db, "authenticated", J.commercial, `select * from public.${t}`)).length >= 1, `${t} : commercial Invest lit (page « actualites » reçue par la migration)`);
    assert.equal(ok(await sous(db, "authenticated", J.client, `select * from public.${t}`)).length, 0, `${t} : client Invest ne voit rien`);
    assert.equal(ok(await sous(db, "authenticated", J.ouvrier, `select * from public.${t}`)).length, 0, `${t} : hors Invest ne voit rien`);
    refuse(await sous(db, "authenticated", J.admin, `delete from public.${t}`), "42501");
    refuse(await sous(db, "anon", null, `select * from public.${t}`), "42501");
    const pol = (await db.query(`select policyname, permissive from pg_policies where tablename = $1 order by policyname`, [t])).rows;
    assert.deepEqual(pol.map((x) => [x.policyname, x.permissive]), [[`${t}_lecture`, "PERMISSIVE"], ["profero_collaborateurs_seulement", "RESTRICTIVE"]]);
  }
  refuse(await sous(db, "authenticated", J.admin, `insert into public.invest_quotidien_passages (edition) values ('${LUNDI}')`), "42501");
  refuse(await sous(db, "authenticated", J.admin, `update public.invest_quotidien_elements set titre = 'x'`), "42501");
  // Rôle dont la liste enregistrée ne contient pas la page (retirée dans Réglages → Accès) : plus rien.
  await db.query(`update public.planning_config set value = jsonb_set(value, '{commercial}', '["crm"]') where key = 'access_pages_invest'`);
  for (const t of TABLES) assert.equal(ok(await sous(db, "authenticated", J.commercial, `select * from public.${t}`)).length, 0, `${t} : sans la page, rien`);
});
test("24b. banc : migration 20261214130000 (visuel et journal) : colonnes facultatives, https exigé, longueurs bornées ; lignes existantes intactes", async () => {
  const avant = (await db.query(`select count(*)::int as n from public.invest_quotidien_elements`)).rows[0].n;
  await db.exec(lire("supabase/migrations/20261214130000_quotidien_visuels.sql"));
  assert.equal((await db.query(`select count(*)::int as n from public.invest_quotidien_elements where image_url is null and journal is null`)).rows[0].n, avant, "lignes existantes intactes, colonnes vides");
  const el = (cle, image, journal) => sous(db, "service_role", SR, `insert into public.invest_quotidien_elements (source_id, cle, titre, lien, rubrique, edition, image_url, journal) values ('presse_bfm_immo', $1, 'Titre fictif', 'https://www.bfmtv.com/x', 'marche', '${LUNDI}', $2, $3)`, [cle, image, journal]);
  ok(await el("P1", "https://i.exemple.fr/a.jpg", "BFM Immo"));
  ok(await el("P2", null, null));
  refuse(await el("P3", "http://i.exemple.fr/a.jpg", null), "23514");
  refuse(await el("P4", `https://i.exemple.fr/${"a".repeat(600)}`, null), "23514");
  refuse(await el("P5", null, "j".repeat(121)), "23514");
  refuse(await sous(db, "authenticated", J.admin, `update public.invest_quotidien_elements set image_url = 'https://x.fr/a.jpg'`), "42501");
  await db.query(`delete from public.invest_quotidien_elements where cle in ('P1', 'P2')`);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_quotidien_elements`)).rows[0].n, avant);
});
test("25. banc : retour arrière — sauvegardes avec les données, configuration d'accès remise, puis plus rien", async () => {
  await db.exec(lire(ROLLBACK_F));
  assert.deepEqual(await matrice(), MATRICE_AVANT, "access_pages_invest remise à la valeur sauvegardée");
  for (const [t, n] of [["passages", 1], ["collectes", 2], ["elements", 1]]) {
    assert.equal((await db.query(`select count(*)::int as n from public.invest_quotidien_${t}_sauvegarde_20261211`)).rows[0].n, n, t);
    assert.equal((await db.query(`select count(*)::int as n from pg_class where relname = 'invest_quotidien_${t}'`)).rows[0].n, 0);
    const pol = (await db.query(`select policyname from pg_policies where tablename = $1 order by policyname`, [`invest_quotidien_${t}_sauvegarde_20261211`])).rows.map((x) => x.policyname);
    assert.deepEqual(pol, ["lecture_admin", "profero_collaborateurs_seulement"]);
  }
  assert.equal((await db.query(`select count(*)::int as n from cron.job`)).rows[0].n, 0);
});

await lancer();
