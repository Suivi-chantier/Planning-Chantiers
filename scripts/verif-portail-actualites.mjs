#!/usr/bin/env node
// Vérifie la rubrique « Actualités immobilières » de l'espace client (tâche 17 du projet portail-client-invest) :
//   - migration 20261214200000 : une seule fonction, lecture seule (STABLE), SECURITY DEFINER sans aucune écriture
//     (jamais invest_dossier_etapes), search_path vide, colonnes publiables listées une par une, statut « valide »,
//     interrupteur lu et jamais écrit, exécutable par authenticated seulement ;
//   - sur un VRAI PostgreSQL (PGlite) : interrupteur absent ou fermé = le client ne reçoit RIEN ({ visible: false }) ;
//     ouvert = seulement les articles validés (jamais un brouillon ni un refusé), colonnes publiables seulement ;
//     deux clients reçoivent le même contenu, sans aucune donnée de l'un ou de l'autre ; anon, compte sans portail,
//     collaborateur non admin refusés ; aperçu admin même fermé ; aucune écriture ; retour arrière propre ;
//   - logique pure (actualitesVue.mjs) : états masqué / chargement / erreur / indisponible / vide / prêt, double filet
//     sur le statut, mention obligatoire, liens de source http(s) seulement ;
//   - affichage (rendu réel) : rien du tout tant que la rubrique est masquée, mention sous chaque article, sources avec
//     lien, aucun bouton, aucun mot interdit ; branchement client / aperçu ; workflow ; journal des mises à jour.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-actualites.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  sectionActualites, articleClient, lienSourceSur, libelleRubrique, interrupteurOuvert, dateCourte,
  CLE_INTERRUPTEUR_ACTUALITES, MENTION_ACTUALITES, TEXTES_ACTUALITES, ARTICLES_MAX,
  resumeCourt, apercuActualites, ARTICLES_APERCU, RESUME_MAX,
} from "../src/Portail/actualitesVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261214200000_portail_client_invest_actualites.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire("sql/202612_portail_client_invest_actualites_rollback.sql");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const MATTHIEU = "matthieu.fumoleau@groupe-profero.com";
const COLONNES = ["id", "edition", "sujet", "titre", "chapo", "corps", "impact", "mention", "decide_le", "statut", "sources"];

// ── 1. Migration ─────────────────────────────────────────────────────────────────────────────────
test("1. migration purement additive : une seule fonction ; aucune table, vue, policy ; aucune donnée ni réglage écrits", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(table|view|function|policy|trigger)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["function public.portail_actualites"]);
  assert.ok(!/\b(drop|truncate|delete|insert|update|alter|merge)\b/i.test(CODE), "ni suppression, ni écriture, ni modification");
  assert.ok(!/invest_dossier_etapes|invest_quotidien_elements|cron\./i.test(CODE), "ni étapes de dossier, ni éléments bruts de collecte, ni tâche planifiée");
});
test("2. fonction : SECURITY DEFINER en lecture seule (STABLE), search_path vide, contrôle avant lecture, droits d'exécution étroits", () => {
  const f = CODE.match(/create or replace function public\.portail_actualites\(p_apercu boolean default false\)\s+returns jsonb\s+language plpgsql\s+stable\s+security definer\s+set search_path = ''\s+as \$\$([\s\S]*?)\$\$;/);
  assert.ok(f, "en-tête attendu");
  const corps = f[1];
  assert.ok(corps.indexOf("public.portail_client_id()") < corps.indexOf("planning_config"), "client reconnu avant toute lecture");
  assert.ok(corps.indexOf("raise exception 'Accès refusé'") < corps.indexOf("planning_config"), "refus avant toute lecture");
  assert.match(corps, /coalesce\(public\.is_admin\(\), false\)\s+and coalesce\(public\.est_collaborateur_actif\(\), false\)/, "aperçu : administrateur collaborateur actif");
  assert.match(corps, /where c\.key = 'portail_actualites_clients'/);
  assert.match(corps, /\(v_reglage -> 'visible_clients'\) = 'true'::jsonb/, "ouvert seulement pour visible_clients = true");
  assert.match(corps, /if not v_ouvert and not v_apercu then\s+return jsonb_build_object\('visible', false\);/, "fermé : rien d'autre que visible = false");
  assert.match(corps, /where a\.statut = 'valide'/, "articles validés seulement");
  assert.ok(!/\*/.test(corps.replace(/\/\*[\s\S]*?\*\//g, "")), "jamais select *");
  for (const interdit of ["decide_par_email", "motif_refus", "alertes", "element_ids", "rubriques", "valideur_requis", "redaction_id", "cree_le"])
    assert.ok(!new RegExp(`\\b${interdit}\\b`).test(corps), `colonne interne servie : ${interdit}`);
  const cols = [...corps.matchAll(/'(\w+)', x\.\w+/g)].map((m) => m[1]);
  assert.deepEqual(cols, COLONNES, "colonnes publiables, une par une");
  assert.match(corps, /'nom', s\.v ->> 'nom', 'lien', s\.v ->> 'lien', 'date_publication', s\.v ->> 'date_publication'/, "sources réduites à nom, lien, date");
  assert.match(corps, /limit 20/);
  assert.match(CODE, /revoke all on function public\.portail_actualites\(boolean\) from public, anon;\s+grant execute on function public\.portail_actualites\(boolean\) to authenticated;/);
  assert.equal(CLE_INTERRUPTEUR_ACTUALITES, "portail_actualites_clients", "même clé à l'écran et en base");
  assert.equal(ARTICLES_MAX, 20);
});

// ── 2. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
const CB = "11111111-1111-1111-1111-1111111111b7", UB = "00000000-0000-0000-0000-0000000000b7";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const ID_M = "00000000-0000-0000-0000-0000000000d1";
const JM = jeton(ID_M, MATTHIEU);
const PRE = `
create schema if not exists cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
create or replace function public.invest_role_courant() returns text language sql stable security definer set search_path = public as $$
  select role from utilisateurs where email = auth.email() and actif limit 1 $$;
create table public.planning_config (key text primary key, value jsonb, updated_at timestamptz default now());
alter table public.planning_config enable row level security;
create policy profero_collaborateurs_seulement on public.planning_config as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy lecture on public.planning_config for select to authenticated using (true);
grant select on public.planning_config to authenticated;
insert into auth.users (id, email) values ('${ID_M}', '${MATTHIEU}'), ('${UB}', 'b@exemple.fr');
insert into public.utilisateurs (email, nom, role, actif) values ('${MATTHIEU}', 'Matthieu', 'admin', true);
insert into public.invest_clients (id, prenom, nom) values ('${CB}', 'Bob', 'Client B');
`;
// Exemple issu des tests, données fictives : un brouillon, un refusé, deux validés (taux par un conseiller, loi par Matthieu).
const ARTICLES = `
insert into public.invest_quotidien_articles (id, edition, sujet, rubriques, valideur_requis, titre, chapo, corps, impact, sources, alertes, statut, decide_par_email, decide_le, motif_refus) values
 ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-14', 'taux', '{taux}', 'conseiller', 'Titre fictif brouillon', 'Chapo brouillon', 'Corps brouillon', 'Impact brouillon',
  '[{"nom":"Source fictive","lien":"https://exemple.invalid/b","date_publication":"2026-12-10"}]', '{}', 'brouillon', null, null, null),
 ('aaaaaaaa-0000-0000-0000-000000000002', '2026-12-14', 'marche', '{marche}', 'conseiller', 'Titre fictif refusé', 'Chapo refusé', 'Corps refusé', 'Impact refusé',
  '[{"nom":"Source fictive","lien":"https://exemple.invalid/r","date_publication":"2026-12-10"}]', '{}', 'refuse', 'commercial@test.fr', '2026-12-14 08:00+00', 'Motif fictif secret'),
 ('aaaaaaaa-0000-0000-0000-000000000003', '2026-12-11', 'taux', '{taux}', 'conseiller', 'Titre fictif taux validé', 'Chapo fictif du taux.', 'Premier paragraphe fictif.\n\nSecond paragraphe fictif.', 'Impact fictif prudent.',
  '[{"nom":"Banque de France (fictif)","lien":"https://exemple.invalid/taux","date_publication":"2026-12-01","interne":"note cachée"}]', '{"chiffres":"alerte interne fictive"}', 'valide', 'commercial@test.fr', '2026-12-11 08:00+00', null),
 ('aaaaaaaa-0000-0000-0000-000000000004', '2026-12-12', 'lois', '{lois}', 'matthieu', 'Titre fictif loi validée', 'Chapo fictif de la loi.', 'Corps fictif de la loi.', 'Impact fictif de la loi.',
  '[{"nom":"Légifrance (fictif)","lien":"https://exemple.invalid/loi","date_publication":null}]', '{}', 'valide', '${MATTHIEU}', '2026-12-12 08:00+00', null);
`;
let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(PRE);
  await d.exec(lire("supabase/migrations/20261214180000_quotidien_brouillons.sql"));
  await d.exec(ARTICLES);
  await d.exec(`insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');`);
  await d.exec(SQL);
  return d;
}
const appel = async (jt, apercu = null, role = "authenticated") => {
  const r = await sous(db, role, jt, apercu === null ? `select public.portail_actualites() as v` : `select public.portail_actualites($1) as v`, apercu === null ? [] : [apercu]);
  return r.erreur ? { erreur: r.erreur } : { v: r.rows[0].v };
};
const reglage = (valeur) => valeur === undefined
  ? db.exec(`delete from public.planning_config where key = 'portail_actualites_clients'`)
  : db.query(`insert into public.planning_config (key, value) values ('portail_actualites_clients', $1::jsonb) on conflict (key) do update set value = excluded.value`, [JSON.stringify(valeur)]);

test("3. banc : interrupteur ABSENT (cas livré) = le client ne reçoit rien d'autre que { visible: false }", async () => {
  db = await base();
  for (const jt of [J.client, JB]) {
    const r = await appel(jt);
    assert.equal(r.erreur, undefined, r.erreur?.message);
    assert.deepEqual(r.v, { visible: false });
  }
  assert.equal((await db.query(`select count(*)::int as n from public.planning_config`)).rows[0].n, 0, "la migration n'écrit aucun réglage");
});
test("4. banc : interrupteur présent mais pas exactement ouvert = fermé (false, chaîne, tableau, autre clé, null)", async () => {
  for (const v of [{ visible_clients: false }, { visible_clients: "true" }, [true], { envoi_reel: true }, "true", null, {}]) {
    await reglage(v);
    assert.deepEqual((await appel(J.client)).v, { visible: false }, `réglage ${JSON.stringify(v)}`);
    assert.equal(interrupteurOuvert(v), false, `module pur : ${JSON.stringify(v)}`);
  }
  assert.deepEqual((await appel(J.client, true)).v, { visible: false }, "un client qui demande l'aperçu reste soumis à l'interrupteur");
});
test("5. banc : interrupteur ouvert = articles VALIDÉS seulement, colonnes publiables seulement, plus récents d'abord", async () => {
  await reglage({ visible_clients: true });
  assert.equal(interrupteurOuvert({ visible_clients: true }), true);
  const r = await appel(J.client);
  assert.equal(r.erreur, undefined, r.erreur?.message);
  assert.equal(r.v.visible, true);
  assert.equal(r.v.ouvert_aux_clients, true);
  assert.equal(r.v.apercu, false);
  assert.deepEqual(r.v.articles.map((a) => a.titre), ["Titre fictif loi validée", "Titre fictif taux validé"]);
  for (const a of r.v.articles) {
    assert.deepEqual(Object.keys(a).sort(), [...COLONNES].sort());
    assert.equal(a.statut, "valide");
    for (const s of a.sources) assert.deepEqual(Object.keys(s).sort(), ["date_publication", "lien", "nom"]);
  }
  const brut = JSON.stringify(r.v);
  for (const interdit of ["brouillon", "refusé", "Motif fictif secret", "commercial@test.fr", MATTHIEU, "note cachée", "alerte interne fictive", "matthieu\"", "conseiller"])
    assert.ok(!brut.includes(interdit), `donnée non publiable servie : ${interdit}`);
});
test("6. banc : deux clients reçoivent le MÊME contenu, sans aucune donnée de l'un ni de l'autre (étanchéité)", async () => {
  const a = await appel(J.client), b = await appel(JB);
  assert.deepEqual(a.v, b.v, "même contenu pour tous");
  for (const t of ["Alice", "Client A", "Bob", "Client B", ID.cA, CB, "client@exemple.fr", "b@exemple.fr"]) assert.ok(!JSON.stringify(a.v).includes(t), `donnée de client : ${t}`);
});
test("7. banc : anon, compte sans portail, collaborateur non admin (même étiqueté client), admin sans aperçu : refusés", async () => {
  const anon = await appel({ role: "anon" }, null, "anon");
  assert.ok(anon.erreur && /permission denied/.test(anon.erreur.message), "anon : exécution refusée");
  for (const [nom, jt, ap] of [["compte sans portail", J.libre, null], ["commercial", J.commercial, true], ["commercial étiqueté client", J.commercialFalsifie, true],
    ["admin sans aperçu", J.admin, null], ["admin, aperçu false", J.admin, false], ["admin étiqueté client", { ...J.admin, profero_population: "client_invest" }, true]]) {
    const r = await appel(jt, ap);
    assert.ok(r.erreur && r.erreur.code === "42501", `${nom} : ${r.erreur ? r.erreur.message : "accepté"}`);
  }
});
test("8. banc : aperçu administrateur même FERMÉ (bandeau), articles validés seulement ; ouvert = ouvert_aux_clients", async () => {
  await reglage(undefined);
  const r = await appel(JM, true);
  assert.equal(r.erreur, undefined, r.erreur?.message);
  assert.equal(r.v.visible, true);
  assert.equal(r.v.ouvert_aux_clients, false);
  assert.equal(r.v.apercu, true);
  assert.deepEqual(r.v.articles.map((a) => a.statut), ["valide", "valide"]);
  const s = sectionActualites({ data: r.v, error: null }, { apercu: true });
  assert.equal(s.etat, "pret");
  assert.equal(s.bandeau, TEXTES_ACTUALITES.bandeauFerme);
  assert.equal(sectionActualites({ data: (await appel(J.client)).v, error: null }).etat, "masque", "même moment, côté client : rien");
  await reglage({ visible_clients: true });
  assert.equal((await appel(J.admin, true)).v.ouvert_aux_clients, true);
});
test("9. banc : la fonction est STABLE et SECURITY DEFINER, n'écrit rien ; le client ne lit ni les articles ni le réglage directement", async () => {
  const p = (await db.query(`select provolatile, prosecdef, proconfig from pg_proc where proname = 'portail_actualites'`)).rows;
  assert.equal(p.length, 1);
  assert.equal(p[0].provolatile, "s", "STABLE : toute écriture est refusée par PostgreSQL");
  assert.equal(p[0].prosecdef, true);
  assert.deepEqual(p[0].proconfig, ['search_path=""']);
  const empreinte = async () => (await db.query(`select md5(string_agg(to_jsonb(a)::text, '|' order by id)) as h from public.invest_quotidien_articles a`)).rows[0].h;
  const avant = await empreinte();
  for (let i = 0; i < 3; i++) { await appel(J.client); await appel(J.admin, true); }
  assert.equal(await empreinte(), avant, "aucune ligne modifiée");
  for (const t of ["invest_quotidien_articles", "planning_config"]) {
    const r = await sous(db, "authenticated", J.client, `select count(*)::int as n from public.${t}`);
    assert.ok(r.erreur || r.rows[0].n === 0, `client : ${t} lisible directement`);
  }
  await sous(db, "authenticated", J.client, `update public.invest_quotidien_articles set statut = 'valide'`);
  assert.equal(await empreinte(), avant, "client : aucune écriture possible");
});
test("10. banc : de la base à l'écran — un brouillon passé à « valide » apparaît, un validé passé ailleurs disparaît", async () => {
  await db.exec(`update public.invest_quotidien_articles set statut = 'valide', decide_par_email = 'commercial@test.fr', decide_le = '2026-12-14 09:00+00' where id = 'aaaaaaaa-0000-0000-0000-000000000001'`);
  const s = sectionActualites({ data: (await appel(J.client)).v, error: null });
  assert.deepEqual(s.articles.map((a) => a.titre), ["Titre fictif brouillon", "Titre fictif loi validée", "Titre fictif taux validé"]);
  assert.ok(s.articles.every((a) => a.mention === MENTION_ACTUALITES));
  const loi = s.articles.find((a) => a.rubrique === "Lois et réglementation");
  assert.deepEqual(loi.sources, [{ nom: "Légifrance (fictif)", lien: "https://exemple.invalid/loi", date: TEXTES_ACTUALITES.sansDate }]);
});
test("11. banc : retour arrière propre (fonction retirée, réglage et articles intacts)", async () => {
  await db.exec(ROLLBACK);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname = 'portail_actualites'`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_quotidien_articles`)).rows[0].n, 4);
  assert.equal((await db.query(`select count(*)::int as n from public.planning_config`)).rows[0].n, 1, "le réglage n'est pas touché");
  assert.ok(!/planning_config|delete|update|insert/i.test(ROLLBACK.replace(/--.*$/gm, "")));
});

// ── 3. Logique pure ─────────────────────────────────────────────────────────────────────────────
const VALIDE = { id: "v1", statut: "valide", sujet: "taux", edition: "2026-12-11", titre: "Titre fictif", chapo: "Chapô fictif.", corps: "A.\n\nB.", impact: "Impact fictif.",
  mention: "autre texte", sources: [{ nom: "Source fictive", lien: "https://exemple.invalid/x", date_publication: "2026-12-01" }] };
test("12. états : client = rien tant que la base n'a pas confirmé l'ouverture ; aperçu = chargement, erreur, indisponible distincts", () => {
  assert.equal(sectionActualites(undefined).etat, "masque", "client, chargement : rien");
  assert.equal(sectionActualites({ data: null, error: { message: "réseau" } }).etat, "masque", "client, erreur : la rubrique n'est pas révélée");
  assert.equal(sectionActualites({ data: { visible: false }, error: null }).etat, "masque");
  assert.equal(sectionActualites({ data: { visible: true, ouvert_aux_clients: false, articles: [VALIDE] }, error: null }).etat, "masque", "client : jamais montré si non ouvert");
  assert.equal(sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: [] }, error: null }).etat, "vide");
  assert.equal(sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: [VALIDE] }, error: null }).etat, "pret");
  const ap = (r) => sectionActualites(r, { apercu: true });
  assert.equal(ap(undefined).etat, "chargement");
  assert.equal(ap({ data: null, error: { message: "réseau" } }).etat, "erreur");
  assert.equal(ap({ data: null, error: { code: "PGRST202", message: "Could not find the function public.portail_actualites" } }).etat, "indisponible");
  assert.equal(ap({ data: { visible: true, ouvert_aux_clients: false, articles: null }, error: null }).etat, "erreur", "articles illisibles = erreur, jamais vide");
  assert.equal(ap({ data: { visible: true, ouvert_aux_clients: false, articles: [] }, error: null }).etat, "vide");
  for (const e of ["erreur", "indisponible", "vide", "chargement"]) assert.ok(Object.values(TEXTES_ACTUALITES).length && e);
  assert.notEqual(TEXTES_ACTUALITES.erreur, TEXTES_ACTUALITES.vide);
});
test("13. double filet : un brouillon ou un refusé reçu par erreur n'est JAMAIS affiché ; mention toujours imposée", () => {
  const s = sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: [{ ...VALIDE, id: "b", statut: "brouillon" }, { ...VALIDE, id: "r", statut: "refuse" }, { ...VALIDE, id: "x" }, { ...VALIDE, id: "y", statut: undefined }] }, error: null });
  assert.deepEqual(s.articles.map((a) => a.id), ["x"]);
  assert.equal(s.articles[0].mention, MENTION_ACTUALITES);
  assert.equal(articleClient({ ...VALIDE, titre: "  " }), null);
  const only = sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: [{ ...VALIDE, statut: "brouillon" }] }, error: null });
  assert.equal(only.etat, "vide");
  const beaucoup = sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: Array.from({ length: 30 }, (_, i) => ({ ...VALIDE, id: `a${i}` })) }, error: null });
  assert.equal(beaucoup.articles.length, ARTICLES_MAX);
});
test("14. mise en forme : liens http(s) seulement, dates, paragraphes, rubrique inconnue lisible", () => {
  assert.equal(lienSourceSur("https://www.legifrance.gouv.fr/jorf/id/X"), "https://www.legifrance.gouv.fr/jorf/id/X");
  for (const l of ["javascript:alert(1)", "data:text/html,x", "ftp://x", "", null, "https://a b", "//exemple.invalid"]) assert.equal(lienSourceSur(l), null, String(l));
  assert.equal(dateCourte("2026-12-14"), "14/12/2026");
  assert.equal(dateCourte(null), "");
  const a = articleClient(VALIDE);
  assert.deepEqual(a.corps, ["A.", "B."]);
  assert.equal(a.edition, "11/12/2026");
  assert.equal(a.sources[0].date, "publié le 01/12/2026");
  assert.equal(libelleRubrique("recap_week_end"), "Récapitulatif du week-end");
  assert.equal(libelleRubrique("inconnu"), "Actualité");
  assert.equal(articleClient({ ...VALIDE, sources: [{ nom: "", lien: "javascript:x" }] }).sources[0].lien, null);
});

// ── 4. Affichage (rendu réel) ───────────────────────────────────────────────────────────────────
let R = null;
const rendre = async () => {
  if (R) return R;
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-actualites");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({
    entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (x) => ({ errors: [{ text: `import interdit : ${x.path}` }] })); } }],
  });
  const sortie2 = join(cache, "actu.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/ActualitesEcran.jsx")], outfile: sortie2, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"] });
  const E = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
  const A = await import(`file://${sortie2.replace(/\\/g, "/")}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const dec = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  R = { E, A, carte: (section) => dec(renderToStaticMarkup(React.createElement(A.default, { section }))),
    espace: (props) => dec(renderToStaticMarkup(React.createElement(E.EspaceClientEcran, props))) };
  return R;
};
const texteVisible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const PRET = sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: [VALIDE, { ...VALIDE, id: "v2", sujet: "lois", titre: "Second titre fictif", sources: [{ nom: "Légifrance (fictif)", lien: "javascript:alert(1)" }] }] }, error: null });
test("15. rendu : rubrique masquée = RIEN (pas de carte vide) ; prête = mention sous chaque article, sources avec lien, aucun bouton", async () => {
  const { carte } = await rendre();
  assert.equal(carte(sectionActualites({ data: { visible: false }, error: null })), "");
  assert.equal(carte(undefined), "");
  const h = carte(PRET);
  // Lancement 4l : dans chaque article déplié (2) et une fois sous la liste.
  assert.equal((h.match(/Information générale, ne constitue pas un conseil personnalisé\./g) || []).length, 3, "mention sur chaque article et sous la liste");
  assert.equal((h.match(/<p class="pc-actu-mention">Information générale/g) || []).length, 2, "une mention dans chaque article");
  assert.match(h, /<\/ul><p class="pc-actu-mention-liste">Information générale, ne constitue pas un conseil personnalisé\.<\/p><\/section>/, "rappel unique sous la liste");
  assert.equal((h.match(/<li class="pc-actu"[^>]*><p class="pc-actu-meta">[^<]*<\/p><h3 class="pc-actu-titre">[^<]*<\/h3><details><summary>Lire l'article<\/summary>/g) || []).length, 2, "actualités courtes : catégorie, date, titre, puis « Lire l'article »");
  assert.ok(h.includes('<a href="https://exemple.invalid/x" target="_blank" rel="noopener noreferrer">Source fictive</a>'), "source avec lien");
  assert.ok(!h.includes("javascript:"), "lien dangereux jamais rendu");
  assert.ok(h.includes("Légifrance (fictif)") && h.includes(TEXTES_ACTUALITES.sansDate));
  for (const t of ["Taux · Édition du 11/12/2026", "Lois et réglementation", "Ce que ça change pour un investisseur", "Lire l'article", "Chapô fictif."]) assert.ok(h.includes(t), t);
  assert.ok(!/<button|<input|<form|<textarea/.test(h), "aucune action dans la rubrique");
  assert.deepEqual(motsInterditsTrouves(texteVisible(h)), [], "aucun mot interdit");
});
test("16. rendu : erreur, vide, chargement, indisponible distincts dans l'aperçu ; bandeau « pas encore visible des clients »", async () => {
  const { carte } = await rendre();
  const ap = (r) => carte(sectionActualites(r, { apercu: true }));
  assert.match(ap({ data: null, error: { message: "x" } }), /role="alert"[^>]*>Impossible de charger les actualités/);
  assert.ok(ap(undefined).includes(TEXTES_ACTUALITES.chargement));
  assert.ok(ap({ data: null, error: { code: "PGRST202" } }).includes(TEXTES_ACTUALITES.indisponible));
  const vide = ap({ data: { visible: true, ouvert_aux_clients: false, articles: [] }, error: null });
  assert.ok(vide.includes(TEXTES_ACTUALITES.vide) && vide.includes(TEXTES_ACTUALITES.bandeauFerme) && !/role="alert"/.test(vide));
  for (const h of [vide, ap({ data: null, error: { message: "x" } })]) assert.deepEqual(motsInterditsTrouves(texteVisible(h)), []);
});
test("17. écran du client complet : sans section ou masquée, aucune trace de la rubrique ; ouverte, en fin de page", async () => {
  const { espace } = await rendre();
  const S = (l) => ({ etat: l.length ? "ok" : "vide", lignes: l });
  const base = { client: { prenom: "Alice" }, dossiers: S([]), etapes: S([]), taches: S([]), documents: S([]), evenements: S([]),
    conseiller: S([]), recherche: S([]), biens: S([]), propositions: S([]), memorandums: null };
  const props = { infos: { etat: "chargement" }, pieces: { etat: "pret", demandees: [], depots: [] }, aujourdhui: "2026-12-14", lectureSeule: true };
  for (const actualites of [undefined, sectionActualites(undefined), sectionActualites({ data: { visible: false }, error: null }), sectionActualites({ data: null, error: { message: "x" } })])
    assert.ok(!/Actualités immobilières|pc-actualites/.test(espace({ espace: { ...base, actualites }, ...props })), "rubrique révélée alors qu'elle est fermée");
  const h = espace({ espace: { ...base, actualites: PRET }, ...props });
  // Lancement 4b (U5) : après les rubriques qui ont du contenu, avant le bloc « Bientôt dans votre espace ».
  assert.ok(h.indexOf('id="pc-actualites"') > h.indexOf('id="pc-conseiller"'), "après la carte du conseiller");
  assert.ok(h.indexOf('id="pc-actualites"') < h.indexOf('id="pc-bientot"'), "avant « Bientôt dans votre espace »");
});

// ── 5. Branchement, workflow, journal ───────────────────────────────────────────────────────────
// ── Lancement 4b (U5) : aperçu des actualités, résumés courts sans couper un mot ─────────────────
// Exemples issus des tests, données fictives.
test("17b. résumé court : texte court inchangé ; phrases entières quand elles tiennent ; sinon dernier mot entier suivi de « … »", () => {
  assert.equal(resumeCourt("Chapô fictif."), "Chapô fictif.");
  assert.equal(resumeCourt(""), "");
  assert.equal(resumeCourt(null), "");
  const deux = `${"Première phrase fictive assez longue pour compter. ".repeat(2).trim()} ${"Mot ".repeat(60).trim()}.`;
  const r = resumeCourt(deux);
  assert.equal(r, "Première phrase fictive assez longue pour compter. Première phrase fictive assez longue pour compter.", "phrases entières");
  const long = `Un ${"mot-fictif ".repeat(40).trim()} final.`;
  const c = resumeCourt(long, 60);
  assert.ok(c.endsWith("…") && c.length <= 61, c);
  const sans = c.slice(0, -1);
  assert.ok(long.startsWith(sans) && /\s/.test(long[sans.length]), "coupé entre deux mots, jamais au milieu");
  for (let max = 20; max <= RESUME_MAX; max += 7) {
    const x = resumeCourt(long, max);
    const corps = x.endsWith("…") ? x.slice(0, -1) : x;
    assert.ok(corps.length <= max && long.startsWith(corps) && (corps.length === long.length || /[\s]/.test(long[corps.length])), `max ${max} : ${x}`);
  }
});
test("17c. aperçu : les 3 plus récents d'abord, le reste derrière « Voir toutes les actualités » ; aucun bouton, mention sur chaque article", async () => {
  const art = (id, edition) => ({ ...VALIDE, id, edition, titre: `Titre ${id}`, chapo: `Résumé ${id}. ${"Suite fictive du résumé. ".repeat(12)}` });
  const S = sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: [art("a", "2026-12-10"), art("b", "2026-12-14"), art("c", "2026-12-12"), art("d", "2026-12-14"), art("e", "2026-12-01")] }, error: null });
  const { premiers, suite } = apercuActualites(S.articles);
  assert.equal(ARTICLES_APERCU, 3);
  assert.deepEqual(premiers.map((a) => a.id), ["b", "d", "c"], "plus récents d'abord, ordre de la base à date égale");
  assert.deepEqual(suite.map((a) => a.id), ["a", "e"]);
  for (const a of premiers) assert.ok(a.resume.length <= RESUME_MAX && a.resumeCoupe && a.chapo.startsWith(a.resume.replace(/…$/, "")));
  const { carte } = await rendre();
  const h = carte(S);
  assert.equal((h.match(/Information générale, ne constitue pas un conseil personnalisé\./g) || []).length, 6, "mention sur chaque article (5) et une fois sous la liste");
  assert.ok(h.indexOf("Titre d") < h.indexOf(TEXTES_ACTUALITES.voirTout) && h.indexOf(TEXTES_ACTUALITES.voirTout) < h.indexOf("Titre a"), "les plus anciens derrière « Voir toutes les actualités »");
  assert.match(h, /<details class="pc-actu-tout"[^>]*><summary class="pc-btn">/, "dépliable, replié par défaut");
  assert.ok(!/<details[^>]*\sopen/.test(h) && !/<button|<input|<form|<textarea/.test(h), "aucune action, rien d'ouvert d'office");
  assert.ok(h.includes(art("b").chapo.trim()), "chapô complet gardé dans « Lire l'article »");
  const peu = carte(PRET);
  assert.ok(!peu.includes(TEXTES_ACTUALITES.voirTout), "3 articles ou moins : pas de lien");
});
test("18. branchement : une seule lecture (portail_actualites), client sans aperçu, aperçu admin avec p_apercu ; aucune écriture, aucun e-mail", () => {
  const lect = sansCommentaires(lire("src/Portail/lectureActualites.js"));
  assert.deepEqual([...lect.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]), ["portail_actualites"]);
  assert.ok(!/\.(from|insert|update|upsert|delete|invoke)\(|storage|client_id/.test(lect), "lecture seule, aucun identifiant envoyé");
  const client = sansCommentaires(lire("src/Portail/PortailClient.jsx"));
  assert.match(client, /lireActualites\(\)\.then\(\(r\) => \{ if \(actif\) setActualites\(sectionActualites\(r\)\); \}/, "client : sans aperçu");
  assert.match(client, /const espace = espaceCharge \? \{ \.\.\.espaceCharge, actualites \} : null;/);
  assert.match(client, /espace=\{espace \? \{ \.\.\.espace, messages \} : null\}/);
  const apercu = sansCommentaires(lire("src/Invest/crm/ApercuClient.jsx"));
  assert.match(apercu, /espace: \{ \.\.\.vue\.espace, actualites: actualites \?\? sectionActualites\(undefined, \{ apercu: true \}\) \}/);
  assert.match(apercu, /lireActualites\(\{ apercu: true \}\)\.then\(\(r\) => \{ if \(actif\) setActualites\(sectionActualites\(r, \{ apercu: true \}\)\); \}/);
  const ecran = sansCommentaires(lire("src/Portail/PortailEcran.jsx"));
  assert.match(ecran, /<CarteActualites section=\{espace\.actualites\}( nouveau=\{!!nouveautes\.rubriques\.actualites\} nouveaux=\{nouveautes\.elements\.actualites\})? \/>/);
  for (const f of ["src/Portail/actualitesVue.mjs", "src/Portail/ActualitesEcran.jsx", "src/Portail/lectureActualites.js", MIGRATION])
    assert.ok(!/send-email|resend|sendMail|net\.http/i.test(lire(f)), `${f} : aucun e-mail`);
  const pur = sansCommentaires(lire("src/Portail/actualitesVue.mjs"));
  assert.ok(!/supabase|\bimport\b|Date\.now|new Date\(|fetch\(/.test(pur), "module pur : aucun accès, aucune horloge, aucun import");
  assert.equal(lire("src/Portail/actualitesVue.js").trim(), 'export * from "./actualitesVue.mjs";');
});
test("19. workflow : une étape dans le lot dependances-4 (npm ci + PGlite), jamais en double ; journal des mises à jour en langage métier", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.equal([...wf.matchAll(/run: node scripts\/verif-portail-actualites\.mjs/g)].length, 1);
  const i = wf.indexOf("run: node scripts/verif-portail-actualites.mjs");
  assert.ok(i > wf.indexOf("\n  dependances-4:") && i < wf.indexOf("\n  pglite-0-3:"), "lot dependances-4");
  assert.match(wf.slice(wf.lastIndexOf("- name:", i), i), /^- name: '[^\n]*'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+$/);
  const j = lire("src/Renovation/journalMaj.js");
  const t = j.indexOf("rubrique « Actualités immobilières » prête, fermée aux clients");
  assert.ok(t > j.indexOf("export const JOURNAL_MAJ"), "entrée présente");
  const e = j.slice(j.lastIndexOf("{", t), j.indexOf("\n  },", t));
  assert.match(e, /date: "2026-12-14",\s+type: "nouveaute"/);
  for (const m of ["seulement les articles validés", "Information générale, ne constitue pas un conseil personnalisé.", "Voir comme le client", "n'en voient rien"]) assert.ok(e.includes(m), m);
  assert.ok(!/\.mjs|supabase|policy|SECURITY|rpc|planning_config|portail_/i.test(e), "langage métier");
});

await lancer();
