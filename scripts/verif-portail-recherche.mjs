#!/usr/bin/env node
// Vérifie la carte « Votre recherche » de l'espace client (tâche 7 du projet portail-client-invest) :
//   - la migration 20261210090000 : une vue client listant ses colonnes une par une (champs présentables
//     seulement, jamais le JSON strategie_data entier ni une clé interne), la fonction d'aperçu redéfinie ;
//   - sur un VRAI PostgreSQL (PGlite) : chaque client ne voit que SES critères ; aucune colonne ni valeur
//     interne ; anon, compte sans portail, collaborateur non admin refusés ; aperçu admin = écran du client ;
//     fiche client inchangée ; retour arrière propre ;
//   - l'affichage : vide, erreur, partiel, complet ; aucun « 0 € » ni « — » ; aucun mot interdit ;
//     lecture seule (aucun champ, aucun bouton) ; lien vers le conseiller seulement s'il est affiché ;
//   - le code : l'écran ne lit que les colonnes présentables ; module pur ; branché.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-recherche.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import { criteresRecherche, montantFr, pourcentageFr, COLONNES_RECHERCHE, TEXTES_RECHERCHE } from "../src/Portail/rechercheVue.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION = "supabase/migrations/20261210090000_portail_client_invest_recherche.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_recherche_rollback.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire(ROLLBACK_F);
const PORTAIL = lire("src/Portail/PortailClient.jsx");
const ECRAN = lire("src/Portail/PortailEcran.jsx");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const S = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });
// Clés de strategie_data que la vue a le droit de lire ; toutes les autres sont internes.
const CLES_PRESENTABLES = ["apport", "budget_max", "objectif", "rendement_min", "travaux_acceptes", "zones"];
const CLES_INTERNES = ["remarques", "urgence", "fiscalite", "honoraires_estimes_ht", "responsable", "prospect_id", "origine", "documents_checklist", "documents_demandes", "crm_next_stage_date", "crm_next_stage_label", "strategie"];
const COLONNES_INTERNES_CLIENT = ["notes_rapides", "niveau", "avancement", "prochaine_action", "date_prochaine_action", "source", "statut", "conseiller", "email", "telephone", "etape", "sujet_structuration"];

// ── 1. Migration ─────────────────────────────────────────────────────────────────────────────────
const VUE = (CODE.match(/create view public\.portail_recherche with \(security_barrier = true\) as([\s\S]*?);/) || [])[1] || "";
test("1. migration : une seule vue créée et l'aperçu redéfini ; aucune table, policy, suppression ni écriture", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["view public.portail_recherche", "function public.portail_apercu_client"]);
  assert.ok(!/\b(drop|truncate|alter|delete\s+from|insert\s+into|update\s+public)\b/i.test(CODE), "ni modification d'objet existant, ni écriture de données");
});
test("2. vue client : security_barrier, colonnes présentables listées une par une, filtre sur portail_client_id(), jamais select *", () => {
  assert.ok(VUE, "vue security_barrier");
  assert.ok(!/select\s+(\w+\.)?\*/i.test(VUE), "jamais select *");
  const cols = [...VUE.matchAll(/\bas (\w+)\s*(?:,|\n\s*from)/g)].map((m) => m[1]);
  assert.deepEqual(cols, COLONNES_RECHERCHE, "mêmes colonnes que l'écran, dans le même ordre");
  assert.match(VUE, /from public\.invest_clients c\s+where c\.id = \(select public\.portail_client_id\(\)\)$/, "filtré sur le client de la connexion, jamais un identifiant passé par l'écran");
  assert.match(CODE, /revoke all on public\.portail_recherche from public, anon, authenticated;\s+grant select on public\.portail_recherche to authenticated;/);
});
test("3. aucun champ interne lu : seules les clés présentables de strategie_data, jamais le JSON entier ni une colonne interne", () => {
  const cles = [...new Set([...VUE.matchAll(/strategie_data\s*->>?\s*'(\w+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(cles, CLES_PRESENTABLES);
  assert.equal((VUE.match(/strategie_data/g) || []).length, (VUE.match(/strategie_data\s*->>?\s*'\w+'/g) || []).length, "strategie_data n'est jamais lu en entier");
  for (const k of CLES_INTERNES) assert.ok(!new RegExp(`'${k}'`).test(VUE), `clé interne lue : ${k}`);
  const colonnes = [...VUE.matchAll(/\bc\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(colonnes)].sort(), ["budget", "id", "strategie_data"], "colonnes de la fiche client lues");
  for (const c of COLONNES_INTERNES_CLIENT) assert.ok(!colonnes.includes(c), `colonne interne lue : ${c}`);
  assert.match(VUE, /'Cash-flow', 'Patrimoine', 'Fiscalité', 'Revente à terme', 'Diversification', 'Premier investissement'/, "stratégie : liste du bureau seulement (jamais un texte libre)");
  assert.match(VUE, /in \('Léger', 'Moyen', 'Lourd', 'Création de lots', 'À éviter'\)/, "travaux : liste du bureau, « À préciser » exclu");
});
test("4. aperçu : la clé « recherche » lit la vue avec les colonnes de l'écran ; administrateurs seulement, STABLE, search_path vide", () => {
  const corps = CODE.slice(CODE.indexOf("create or replace function public.portail_apercu_client"));
  assert.match(corps, /language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.match(corps, /if not \(coalesce\(public\.is_admin\(\), false\) and coalesce\(public\.est_collaborateur_actif\(\), false\)\) then\s+raise exception 'Accès refusé' using errcode = '42501';/);
  const m = corps.match(/'recherche', \(select coalesce\(jsonb_agg\(to_jsonb\(x\)\), '\[\]'::jsonb\) from \(\s+select ([^\n]+)\s+from public\.portail_recherche v\) x\)/);
  assert.ok(m, "clé recherche");
  assert.deepEqual(m[1].split(",").map((c) => c.trim().replace(/^v\./, "")), COLONNES_RECHERCHE);
  assert.match(corps, /revoke all on function public\.portail_apercu_client\(uuid\) from public, anon, authenticated;\s+grant execute on function public\.portail_apercu_client\(uuid\) to authenticated;/);
  assert.match(ROLLBACK, /drop view public\.portail_recherche;/);
  assert.ok(!/portail_recherche v\)/.test(ROLLBACK), "retour arrière : aperçu sans la clé");
});

// ── 2. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
const MIG = ["20261001200000_portail_client_invest_lecture", "20261001210000_portail_client_invest_documents", "20261001220000_portail_client_invest_ecran",
  "20261002180000_portail_client_invest_reponses", "20261002200000_portail_client_invest_depots", "20261209160000_portail_client_invest_apercu",
  "20261209210000_portail_client_invest_conseiller", "20261209220000_portail_client_invest_client_doit_agir"].map((f) => `supabase/migrations/${f}.sql`);
const CB = "11111111-1111-1111-1111-1111111111b8", UB = "00000000-0000-0000-0000-0000000000b8", CC = "11111111-1111-1111-1111-1111111111c8", UC = "00000000-0000-0000-0000-0000000000c8";
const CSANS = "11111111-1111-1111-1111-1111111111d8";
const JB = jeton(UB, "b@exemple.fr", "client_invest"), JC = jeton(UC, "c@exemple.fr", "client_invest");
const LIRE = `select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) as v from (select ${COLONNES_RECHERCHE.join(", ")} from public.portail_recherche) x`;
// Exemple issu des tests, données fictives. A : critères complets + champs internes ; B : budget seul dans
// la colonne, budget_max illisible, stratégie en texte libre, travaux « À préciser » ; C : rien de renseigné
// (budget à 0) ; Sans : client sans compte portail.
const STRAT_A = { budget_max: "250000", apport: 40000, rendement_min: "6.5", zones: "  Ville fictive A  ", objectif: "Cash-flow", travaux_acceptes: "Lourd",
  remarques: "NOTE INTERNE A", urgence: "Immédiate", fiscalite: "SCI IS", honoraires_estimes_ht: 9999, responsable: "Responsable fictif",
  prospect_id: "33333333-3333-3333-3333-333333333333", origine: "CRM Prospection", documents_checklist: { identite: "recu" }, strategie: "TEXTE LIBRE INTERNE" };
const STRAT_B = { budget_max: "250 000", apport: "", rendement_min: "0", zones: "", objectif: "client pressé, veut du rendement", travaux_acceptes: "À préciser", remarques: "NOTE INTERNE B" };
const STRAT_C = { budget_max: 0, apport: "0", rendement_min: "", zones: "   ", objectif: "", travaux_acceptes: "" };
const VIDE = { budget: null, apport: null, rendement_vise: null, zones: null, strategie: null, travaux_acceptes: null };
const empreinte = async () => (await db.query(`select count(*)::int as n, md5(string_agg(id::text || coalesce(budget::text, '') || strategie_data::text, '|' order by id)) as h from public.invest_clients`)).rows[0];

let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(`
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text,
      balle text, balle_utilisateur_id uuid, balle_tiers_libelle text);
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid, dossier_id uuid, step_label text, action_title text, status text, due_date date, completed_at timestamptz, commentaire text);
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_clients','invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (true) with check (true)', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr'), ('${UC}','c@exemple.fr');
    insert into public.invest_clients (id, prenom, nom, budget, strategie_data) values
      ('${CB}','Bob','Client B', 180000, '${JSON.stringify(STRAT_B).replace(/'/g, "''")}'::jsonb),
      ('${CC}','Cid','Client C', 0, '${JSON.stringify(STRAT_C)}'::jsonb),
      ('${CSANS}','Sans','Compte', 300000, '{"budget_max": 300000, "zones": "Ville fictive Sans"}'::jsonb);
    update public.invest_clients set budget = 1, strategie_data = '${JSON.stringify(STRAT_A).replace(/'/g, "''")}'::jsonb where id = '${ID.cA}';
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}'), ('${CC}','${UC}');`);
  for (const m of MIG) await d.exec(lire(m));
  return d;
}
const vu = async (jt, role = "authenticated") => { const r = await sous(db, role, jt, LIRE); return r.erreur ? { erreur: r.erreur } : { v: r.rows[0].v }; };
let avant;

test("5. banc : chaque client voit SES critères, et eux seuls ; montants et pourcentages lus comme dans le bureau", async () => {
  db = await base();
  avant = await empreinte();
  await db.exec(SQL);
  const a = await vu(J.client), b = await vu(JB), c = await vu(JC);
  assert.equal(a.erreur, undefined, a.erreur?.message);
  assert.deepEqual(a.v, [{ budget: 250000, apport: 40000, rendement_vise: 6.5, zones: "Ville fictive A", strategie: "Cash-flow", travaux_acceptes: "Lourd" }], "client A");
  assert.deepEqual(b.v, [{ ...VIDE, budget: 180000 }], "client B : budget_max illisible → budget de la fiche (même règle que le bureau) ; texte libre et « À préciser » non montrés");
  assert.deepEqual(c.v, [VIDE], "client C : rien de renseigné, aucun 0");
  for (const autre of ["Ville fictive Sans", "300000", "180000"]) assert.ok(!JSON.stringify(a.v).includes(autre), `client A voit ${autre}`);
  assert.ok(!JSON.stringify(b.v).includes("250000") && !JSON.stringify(b.v).includes("Ville fictive"), "client B voit les critères d'un autre");
});
test("6. banc : aucune colonne ni valeur interne exposée (remarques, urgence, fiscalité, honoraires, responsable, texte libre)", async () => {
  const cols = await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'portail_recherche' order by ordinal_position`);
  assert.deepEqual(cols.rows.map((r) => r.column_name), COLONNES_RECHERCHE);
  for (const [jt, client] of [[J.client, ID.cA], [JB, CB]]) {
    const tout = await sous(db, "authenticated", jt, `select to_jsonb(v) as v from public.portail_recherche v`);
    assert.deepEqual(Object.keys(tout.rows[0].v).sort(), [...COLONNES_RECHERCHE].sort());
    const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [client]);
    const texte = JSON.stringify(tout.rows) + JSON.stringify(ap.rows[0].v.recherche);
    for (const interdit of ["NOTE INTERNE", "Immédiate", "SCI IS", "9999", "Responsable fictif", "33333333", "CRM Prospection", "identite", "TEXTE LIBRE", "pressé", "À préciser"])
      assert.ok(!texte.includes(interdit), `fuite : ${interdit}`);
  }
});
test("7. banc : anon refusé ; compte sans portail, collaborateur non admin, admin et jetons étiquetés client ne voient aucun critère ; vue non modifiable", async () => {
  const anon = await sous(db, "anon", { role: "anon" }, `select count(*) from public.portail_recherche`);
  assert.ok(anon.erreur && /permission denied/.test(anon.erreur.message), "anon : accès refusé");
  for (const [nom, jt] of [["compte sans portail", J.libre], ["commercial", J.commercial], ["admin", J.admin], ["admin étiqueté client", { ...J.admin, profero_population: "client_invest" }], ["commercial étiqueté client", J.commercialFalsifie]]) {
    const r = await vu(jt);
    assert.ok(r.erreur || r.v.length === 0, `${nom} : voit des critères`);
  }
  const w = await sous(db, "authenticated", J.client, `update public.portail_recherche set budget = 1`);
  assert.ok(w.erreur, "vue non modifiable par le client");
  const t = await sous(db, "authenticated", J.client, `update public.invest_clients set budget = 1 where id = '${ID.cA}' returning id`);
  assert.ok(t.erreur || t.rows.length === 0, "fiche client non modifiable par le client");
});
test("8. banc : l'aperçu admin montre les MÊMES critères que le client ; refusé au commercial, au client et à anon", async () => {
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB], [CC, JC]]) {
    const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [client]);
    assert.equal(ap.erreur, null, ap.erreur?.message);
    assert.deepEqual(ap.rows[0].v.recherche, (await vu(jt)).v, `client ${client} : aperçu ≠ écran du client`);
    assert.deepEqual(criteresRecherche(propsApercu({ data: ap.rows[0].v, error: null }).espace.recherche), criteresRecherche(S((await vu(jt)).v)), "même carte");
  }
  for (const [role, jt] of [["authenticated", J.commercial], ["authenticated", J.client], ["anon", { role: "anon" }]]) {
    const r = await sous(db, role, jt, `select public.portail_apercu_client($1) as v`, [ID.cA]);
    assert.ok(r.erreur, "aperçu refusé hors administrateurs");
  }
});
test("9. banc : la fiche client est inchangée (comptage et empreinte avant / après lectures)", async () => {
  assert.deepEqual(await empreinte(), avant);
});
test("10. banc : retour arrière propre (vue retirée ; aperçu sans critères = erreur affichée ; écran du client intact)", async () => {
  await db.exec(ROLLBACK);
  assert.equal((await db.query(`select to_regclass('public.portail_recherche') as v`)).rows[0].v, null);
  const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [ID.cA]);
  assert.equal(ap.erreur, null, ap.erreur?.message);
  assert.ok(!("recherche" in ap.rows[0].v) && "conseiller" in ap.rows[0].v, "aperçu de la tâche 5b");
  assert.equal(criteresRecherche(propsApercu({ data: ap.rows[0].v, error: null }).espace.recherche).etat, "erreur", "jamais « aucun critère »");
  const r = await vu(J.client);
  assert.ok(r.erreur, "vue absente : erreur de lecture (affichée comme telle à l'écran)");
  assert.deepEqual(await empreinte(), avant);
});

// ── 3. Logique pure ───────────────────────────────────────────────────────────────────────────────
const COMPLET = { budget: 250000, apport: 40000, rendement_vise: 6.5, zones: "Ville fictive", strategie: "Patrimoine", travaux_acceptes: "À éviter" };
test("11. états : chargement, erreur, vide, prêt distincts ; une erreur n'est jamais « aucun critère »", () => {
  assert.equal(criteresRecherche(undefined).etat, "chargement");
  for (const err of [S(null, { message: "relation portail_recherche does not exist" }), S([], { message: "x" }), { etat: "ok" }]) assert.deepEqual(criteresRecherche(err), { etat: "erreur", texte: TEXTES_RECHERCHE.erreur });
  for (const vide of [S([]), S([VIDE]), S([{ ...VIDE, budget: 0, apport: "0", rendement_vise: 0, zones: "  ", strategie: "" }])])
    assert.deepEqual(criteresRecherche(vide), { etat: "vide", texte: "Vos critères seront précisés avec votre conseiller." });
  assert.deepEqual(criteresRecherche(S([COMPLET])), { etat: "pret", criteres: [
    { cle: "budget", libelle: "Budget", valeur: "250 000 €" }, { cle: "zones", libelle: "Zone recherchée", valeur: "Ville fictive" },
    { cle: "rendement_vise", libelle: "Rendement visé", valeur: "6,5 % minimum" }, { cle: "strategie", libelle: "Stratégie", valeur: "Patrimoine" },
    { cle: "travaux_acceptes", libelle: "Travaux", valeur: "Sans travaux" }, { cle: "apport", libelle: "Apport prévu", valeur: "40 000 €" }] });
});
test("12. partiel : seuls les critères renseignés ; jamais « 0 € », « — » ni valeur incohérente", () => {
  const p = criteresRecherche(S([{ ...VIDE, budget: 180000, apport: 0, rendement_vise: 250 }]));
  assert.deepEqual(p, { etat: "pret", criteres: [{ cle: "budget", libelle: "Budget", valeur: "180 000 €" }] });
  assert.deepEqual([0, "0", "", null, undefined, -5, "abc", true].map(montantFr), [null, null, null, null, null, null, null, null]);
  assert.deepEqual([1234567.4, "250000"].map(montantFr), ["1 234 567 €", "250 000 €"]);
  assert.deepEqual([6.5, "7", 0, 101, null].map(pourcentageFr), ["6,5 %", "7 %", null, null, null]);
});

// ── 4. Rendu réel (react-dom/server) ─────────────────────────────────────────────────────────────
const require = createRequire(import.meta.url);
let M2 = null;
test("13. l'écran se construit avec la carte (bundle esbuild, sans supabase)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-recherche");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit : ${a.path}` }] })); } }] });
  M2 = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
});
const CONSEILLER = S([{ nom_complet: "Conseiller fictif", photo: null, telephone: "06 00 00 00 01", whatsapp: null, lien_rdv: null }]);
const ESPACE = { client: { prenom: "Alice" }, dossiers: S([]), etapes: S([]), taches: S([]), documents: S([]), evenements: S([]), conseiller: CONSEILLER };
const html = (recherche, { lectureSeule = false, conseiller = CONSEILLER } = {}) => {
  if (!M2) throw new Error("rendu indisponible (contrôle 13 en échec)");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return renderToStaticMarkup(React.createElement(M2.EspaceClientEcran, { espace: { ...ESPACE, conseiller, recherche }, infos: { etat: "chargement" }, pieces: { etat: "chargement" },
    aujourdhui: "2026-12-10", lectureSeule, actions: {} })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
};
// Lancement 4b : vide = une ligne du bloc « Bientôt dans votre espace » (même id, même texte) ; sinon la carte.
const carte = (h) => { const m = h.match(/<section class="pc-carte" id="pc-recherche"[\s\S]*?<\/section>/) || h.match(/<li class="pc-bientot-ligne" id="pc-recherche"[\s\S]*?<\/li>/); assert.ok(m, "carte rendue"); return m[0]; };
const texteVisible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/[ \t\r\n]+/g, " "); // espaces insécables conservés
const CAS = {
  complet: S([COMPLET]),
  partiel: S([{ ...VIDE, budget: 180000, zones: "Ville fictive" }]),
  zeros: S([{ ...VIDE, budget: 0, apport: 0, rendement_vise: 0 }]),
  vide: S([VIDE]),
  aucuneLigne: S([]),
  erreur: S(null, { message: "relation portail_recherche does not exist" }),
  chargement: undefined,
};
test("14. carte en tête de « Préparé pour vous » (lancement 4l) ; critères complets lisibles ; renvoi vers le conseiller", () => {
  const h = html(CAS.complet);
  assert.match(h, /<h2 class="pc-groupe">Préparé pour vous<\/h2><section class="pc-carte" id="pc-recherche"/, "en tête de « Préparé pour vous »");
  assert.ok(h.indexOf('id="pc-recherche"') < h.indexOf('id="pc-conseiller"'), "avant la carte du conseiller");
  const c = texteVisible(carte(h));
  for (const t of ["Votre recherche", "Budget", "250 000 €", "Zone recherchée", "Ville fictive", "Rendement visé", "6,5 % minimum", "Stratégie", "Patrimoine", "Sans travaux", "Apport prévu", "40 000 €", "Un changement ? Parlez-en à votre conseiller."])
    assert.ok(c.includes(t), `attendu : ${t}`);
  const liens = [...carte(h).matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[2], m[1]]);
  assert.deepEqual(liens, [["Contacter votre conseiller", "#pc-conseiller"]]);
});
test("15. partiel, vide, erreur, chargement : textes distincts ; l'erreur est annoncée comme telle ; aucun « 0 € » ni « — »", () => {
  const partiel = texteVisible(carte(html(CAS.partiel)));
  assert.ok(partiel.includes("180 000 €") && partiel.includes("Ville fictive"));
  for (const absent of ["Apport", "Rendement", "Stratégie", "Travaux"]) assert.ok(!partiel.includes(absent), `critère absent affiché : ${absent}`);
  for (const k of ["zeros", "vide", "aucuneLigne"]) {
    const c = carte(html(CAS[k]));
    // Aucun dossier affiché (stratégie pas commencée) : le texte suit l'étape (tâche 4a du lancement).
    assert.ok(texteVisible(c).includes(TEXTES_RECHERCHE.avantStrategie) && !/role="alert"/.test(c), `${k} : texte « vide »`);
  }
  const err = carte(html(CAS.erreur));
  assert.match(err, /role="alert"[^>]*>Impossible d'afficher vos critères de recherche pour le moment/);
  assert.ok(!err.includes("précisés") && !err.includes("seront définis") && !/<a\b/.test(err), "erreur jamais présentée comme une carte vide");
  assert.ok(carte(html(CAS.chargement)).includes("Chargement de vos critères de recherche…"));
  for (const [k, s] of Object.entries(CAS)) {
    const t = texteVisible(carte(html(s)));
    assert.ok(!/(^|[^\d\s  ])\s*0[\s ]*€/.test(t) && !/\b0\s*%/.test(t), `${k} : « 0 € » ou « 0 % » affiché`);
    assert.ok(!/[—–]/.test(t) && !/undefined|null|NaN/.test(t), `${k} : tiret ou valeur technique affichée`);
  }
});
test("16. lecture seule : aucun champ ni bouton dans la carte, identique dans l'aperçu ; aucun mot interdit", () => {
  for (const [k, s] of Object.entries(CAS)) {
    const client = carte(html(s, { lectureSeule: false })), apercu = carte(html(s, { lectureSeule: true }));
    assert.equal(apercu, client, `${k} : aperçu ≠ écran du client`);
    assert.ok(!/<button|<input|<form|<select|<textarea|contenteditable/.test(client), `${k} : champ ou bouton de saisie`);
    assert.deepEqual(motsInterditsTrouves(texteVisible(client)), [], `${k} : mot interdit`);
  }
});
test("17. sans conseiller affiché (aucun, erreur, chargement) : la phrase reste, sans lien (jamais un lien mort)", () => {
  for (const conseiller of [S([]), S(null, { message: "x" }), { etat: "chargement" }]) {
    const c = carte(html(CAS.complet, { conseiller }));
    assert.ok(texteVisible(c).includes("Un changement ? Parlez-en à votre conseiller.") && !/<a\b/.test(c));
  }
});

// ── 5. Code ───────────────────────────────────────────────────────────────────────────────────────
test("18. l'écran du client ne lit que les colonnes présentables ; erreur de lecture conservée ; affichage pur", () => {
  const m = PORTAIL.match(/lire\("portail_recherche", "([^"]+)"\)/);
  assert.ok(m, "chargement dans PortailClient.jsx");
  assert.deepEqual(m[1].split(","), COLONNES_RECHERCHE);
  assert.ok(!/strategie_data|invest_clients/.test(sansCommentaires(PORTAIL)), "le portail ne lit jamais la fiche client");
  assert.match(sansCommentaires(PORTAIL), /recherche: etatSection\(re\)/, "vue absente = erreur affichée");
  const pur = lire("src/Portail/rechercheVue.mjs");
  assert.ok(!/\bimport\b|supabase|fetch\(|Date\.now|new Date/.test(pur.replace(/\/\/.*$/gm, "")), "module pur, sans import ni horloge");
  assert.equal(lire("src/Portail/rechercheVue.js").trim(), 'export * from "./rechercheVue.mjs";', "façade .js");
  assert.match(sansCommentaires(ECRAN), /<CarteRecherche section=\{espace\.recherche\} conseiller=\{espace\.conseiller\} repere=\{repere\} \/>/);
  assert.match(lire("src/Portail/apercuVue.mjs"), /const SECTIONS = \[[^\]]*"recherche"[,\]]/, "aperçu : même section");
});
test("19. branché : workflow, journal des mises à jour", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-recherche\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Portail client Invest : le client retrouve ses critères de recherche/);
});

await lancer();
