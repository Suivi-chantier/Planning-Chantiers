#!/usr/bin/env node
// Vérifie que le téléphone saisi par le client dans son espace ATTEND la validation du conseiller
// (migration 20261209180000) sur un VRAI PostgreSQL (PGlite), plus la logique d'écran et le câblage.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-portail-telephone.mjs
import assert from "node:assert/strict";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import { etatDemandeTelephone } from "../src/Portail/portailVue.mjs";
import * as F from "../src/Invest/crm/ficheOffres.mjs";

const { test, lancer } = lanceur();
const LIAISON = "supabase/migrations/20261001190000_portail_client_invest_liaison.sql";
const REPONSES = "supabase/migrations/20261002180000_portail_client_invest_reponses.sql";
const TEL = "supabase/migrations/20261209180000_portail_client_invest_telephone_a_verifier.sql";
const SQL = lire(TEL);
const CODE_SQL = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire("sql/202612_portail_client_invest_telephone_rollback.sql");
const sansCommentaires = (s) => s.replace(/\/\/.*$/gm, "");
const CLIENT_B = "00000000-0000-0000-0000-0000000000b9";
const CB = "11111111-1111-1111-1111-1111111111b9";
const JB = jeton(CLIENT_B, "b@exemple.fr", "client_invest");
const TEL_A = "01 00 00 00 01";

async function base() {
  const db = await nouvelleBase([LIAISON]);
  await db.exec(`alter table public.invest_clients add column if not exists telephone text; alter table public.invest_clients add column if not exists email text;
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    grant all on public.invest_structuration_patrimoniale to authenticated, service_role;
    insert into auth.users (id, email) values ('${CLIENT_B}','b@exemple.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${CLIENT_B}');
    update public.invest_clients set telephone = '${TEL_A}' where id = '${ID.cA}';
    update public.invest_clients set telephone = '02 00 00 00 02' where id = '${CB}';`);
  await db.exec(lire(REPONSES));
  await db.exec(SQL);
  return db;
}
const saisir = (db, jt, tel) => sous(db, "authenticated", jt, `select public.portail_maj_telephone($1)`, [tel]);
const traiter = (db, jt, id, accepter, note = null, role = "authenticated") =>
  sous(db, role, jt, `select public.invest_traiter_telephone_portail($1::uuid, $2, $3) as r`, [id, accepter, note]);
const telDe = async (db, id) => (await db.query(`select telephone from public.invest_clients where id = $1`, [id])).rows[0].telephone;
const enAttente = async (db, cid = ID.cA) => (await db.query(`select id, donnees->>'telephone' t from public.invest_portail_reponses where client_id = $1 and section = 'telephone' and statut = 'soumis'`, [cid])).rows;
const vueClient = async (db, jt) => (await sous(db, "authenticated", jt, `select statut, donnees->>'telephone' t, note_traitement from public.portail_reponses where section = 'telephone'`)).rows;

// ── Migration ─────────────────────────────────────────────────────────────────────────────────
test("1. migration : ni table, ni vue, ni policy ; seules la contrainte de section, un index et deux fonctions changent", () => {
  const creations = [...CODE_SQL.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(\w+)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["index invest_portail_reponses_telephone_attente_uniq", "function public.portail_maj_telephone", "function public.invest_traiter_telephone_portail"]);
  assert.ok(!/\b(policy|create\s+table|create\s+view|drop\s+table|drop\s+view|drop\s+function|truncate|delete\s+from)\b/i.test(CODE_SQL));
  assert.ok(!/invest_dossier_etapes/.test(CODE_SQL), "aucune écriture dans invest_dossier_etapes");
  assert.equal((CODE_SQL.match(/security definer/g) || []).length, 1, "seule portail_maj_telephone (déjà existante) reste SECURITY DEFINER");
  assert.match(CODE_SQL, /invest_traiter_telephone_portail[\s\S]*?language plpgsql\s+security invoker\s+set search_path = ''/);
  assert.match(CODE_SQL, /portail_maj_telephone[\s\S]*?security definer\s+set search_path = ''/);
  for (const f of ["portail_maj_telephone\\(text\\)", "invest_traiter_telephone_portail\\(uuid, boolean, text\\)"]) {
    assert.match(CODE_SQL, new RegExp(`revoke all on function public\\.${f} from public, anon;`));
    assert.match(CODE_SQL, new RegExp(`grant execute on function public\\.${f} to authenticated;`));
  }
  const corpsClient = (CODE_SQL.match(/function public\.portail_maj_telephone[\s\S]*?\$\$;/) || [""])[0];
  assert.ok(!/update public\.invest_clients/.test(corpsClient), "la fonction du client n'écrit plus dans la fiche");
});

// ── Base ──────────────────────────────────────────────────────────────────────────────────────
test("2. le client saisit un numéro : la fiche garde l'ancien, la demande est « soumis » et visible pour lui seul", async () => {
  const db = await base();
  assert.equal((await saisir(db, J.client, " 06 11 11 11 11 ")).erreur, null);
  assert.equal(await telDe(db, ID.cA), TEL_A, "fiche inchangée");
  assert.deepEqual((await enAttente(db)).map((r) => r.t), ["06 11 11 11 11"]);
  assert.deepEqual(await vueClient(db, J.client), [{ statut: "soumis", t: "06 11 11 11 11", note_traitement: null }]);
  assert.deepEqual(await vueClient(db, JB), [], "B ne voit pas la demande de A");
});
test("3. saisies successives : la dernière remplace la demande en attente (une seule en attente)", async () => {
  const db = await base();
  await saisir(db, J.client, "06 11 11 11 11"); await saisir(db, J.client, "06 22 22 22 22");
  const t = await db.query(`select statut, donnees->>'telephone' t from public.invest_portail_reponses where section = 'telephone' order by cree_le`);
  assert.deepEqual(t.rows, [{ statut: "remplace", t: "06 11 11 11 11" }, { statut: "soumis", t: "06 22 22 22 22" }]);
  assert.deepEqual((await vueClient(db, J.client)).map((r) => r.t), ["06 22 22 22 22"]);
});
test("4. numéro identique à celui de la fiche : aucune demande (et la demande en attente est annulée)", async () => {
  const db = await base();
  await saisir(db, J.client, "06 11 11 11 11"); await saisir(db, J.client, TEL_A);
  assert.equal((await enAttente(db)).length, 0);
});
test("5. numéro invalide : erreur 22023, rien d'enregistré", async () => {
  const db = await base();
  for (const mauvais of ["abc", "'; drop table x;--", "1", ""]) assert.equal((await saisir(db, J.client, mauvais)).erreur?.code, "22023", mauvais);
  assert.equal((await db.query(`select count(*)::int c from public.invest_portail_reponses`)).rows[0].c, 0);
});
test("6. le client ne peut ni accepter sa demande, ni traiter celle d'un autre ; B ne voit rien de A", async () => {
  const db = await base();
  await saisir(db, J.client, "06 11 11 11 11");
  const [{ id }] = await enAttente(db);
  for (const jt of [J.client, JB, J.commercialFalsifie]) assert.equal((await traiter(db, jt, id, true)).erreur?.code, "42501");
  assert.equal((await sous(db, "authenticated", J.client, `update public.invest_portail_reponses set statut = 'valide' returning id`)).rows.length, 0);
  assert.equal(await telDe(db, ID.cA), TEL_A);
  assert.equal((await sous(db, "authenticated", JB, `select * from public.portail_reponses`)).rows.length, 0);
});
test("7. refusés : ouvrier, compte libre, visiteur anonyme ; la fiche ne change pas", async () => {
  const db = await base();
  await saisir(db, J.client, "06 11 11 11 11");
  const [{ id }] = await enAttente(db);
  assert.equal((await traiter(db, J.ouvrier, id, true)).erreur?.code, "42501");
  assert.equal((await traiter(db, J.libre, id, true)).erreur?.code, "42501");
  assert.ok((await traiter(db, { role: "anon" }, id, true, null, "anon")).erreur, "anon refusé");
  assert.ok((await saisir(db, J.admin, "0600000000")).erreur, "un collaborateur n'a pas de compte portail");
  assert.equal(await telDe(db, ID.cA), TEL_A);
  assert.equal((await enAttente(db)).length, 1);
});
test("8. refus par un collaborateur (motif) : ancien numéro conservé ; le client voit le refus et le motif", async () => {
  const db = await base();
  await saisir(db, J.client, "06 11 11 11 11");
  const [{ id }] = await enAttente(db);
  const r = await traiter(db, J.commercial, id, false, "  Motif fictif  ");
  assert.equal(r.erreur, null); assert.equal(r.rows[0].r.statut, "refuse");
  assert.equal(await telDe(db, ID.cA), TEL_A);
  assert.deepEqual(await vueClient(db, J.client), [{ statut: "refuse", t: "06 11 11 11 11", note_traitement: "Motif fictif" }]);
  assert.equal((await db.query(`select traite_par from public.invest_portail_reponses where id = $1`, [id])).rows[0].traite_par, "Commercial");
  assert.equal((await traiter(db, J.commercial, id, true)).erreur?.code, "P0002", "une demande traitée ne se retraite pas");
});
test("9. acceptation par un collaborateur autorisé : le téléphone de CE client change, lui seul ; le client voit « valide »", async () => {
  const db = await base();
  await saisir(db, J.client, "06 33 33 33 33");
  const [{ id }] = await enAttente(db);
  const r = await traiter(db, J.admin, id, true);
  assert.equal(r.erreur, null); assert.equal(r.rows[0].r.statut, "valide");
  assert.equal(await telDe(db, ID.cA), "06 33 33 33 33");
  assert.equal(await telDe(db, CB), "02 00 00 00 02", "l'autre fiche ne bouge pas");
  assert.deepEqual((await vueClient(db, J.client)).map((x) => x.statut), ["valide"]);
  assert.deepEqual((await sous(db, "authenticated", J.client, `select telephone from public.portail_client`)).rows, [{ telephone: "06 33 33 33 33" }]);
});
test("10. une seule demande en attente par client, garantie par la base", async () => {
  const db = await base();
  await saisir(db, J.client, "06 11 11 11 11");
  await assert.rejects(db.query(`insert into public.invest_portail_reponses (client_id, section, donnees, statut) values ('${ID.cA}','telephone','{"telephone":"0600000000"}','soumis')`));
  assert.ok((await sous(db, "authenticated", J.client, `select public.portail_enregistrer_reponse('telephone', '{"telephone":"0600000000"}'::jsonb, true)`)).erreur,
    "la section « telephone » ne passe que par portail_maj_telephone");
});
test("11. retour arrière : le client corrige de nouveau directement sa fiche ; plus de fonction de traitement", async () => {
  const db = await base();
  await saisir(db, J.client, "06 11 11 11 11");
  await db.exec(ROLLBACK);
  assert.equal((await db.query(`select count(*)::int c from pg_proc where proname = 'invest_traiter_telephone_portail'`)).rows[0].c, 0);
  assert.equal((await db.query(`select count(*)::int c from public.invest_portail_reponses where section = 'telephone'`)).rows[0].c, 0);
  assert.equal((await saisir(db, J.client, "06 44 44 44 44")).erreur, null);
  assert.equal(await telDe(db, ID.cA), "06 44 44 44 44");
});

// ── Écran du client (logique pure) ────────────────────────────────────────────────────────────
test("12. message du client : en attente, vérifié, refusé (avec motif), statut inconnu lisible, rien sans demande", () => {
  assert.equal(etatDemandeTelephone(undefined), null);
  const att = etatDemandeTelephone({ statut: "soumis", donnees: { telephone: "07 00 00 00 07" } });
  assert.equal(att.ton, "attente");
  assert.match(att.texte, /^Votre nouveau numéro \(07 00 00 00 07\) est en cours de vérification par votre conseiller/);
  assert.match(etatDemandeTelephone({ statut: "valide", donnees: { telephone: "07" }, traite_le: "2026-12-10T10:00:00Z" }).texte, /vérifié et enregistré le 10\/12\/2026/);
  const ref = etatDemandeTelephone({ statut: "refuse", donnees: { telephone: "07 00 00 00 07" }, note_traitement: "Motif fictif" });
  assert.equal(ref.ton, "refuse"); assert.match(ref.texte, /n'a pas retenu le numéro 07 00 00 00 07 : « Motif fictif »/); assert.match(ref.texte, /numéro actuel est conservé/);
  assert.match(etatDemandeTelephone({ statut: "refuse", donnees: {} }).texte, /n'a pas retenu le numéro\. Votre numéro actuel/);
  const inc = etatDemandeTelephone({ statut: "bizarre" });
  assert.equal(inc.ton, "inconnu"); assert.match(inc.texte, /bizarre/);
});

// ── Bureau : bandeau « à vérifier » et câblage ────────────────────────────────────────────────
test("13. fiche client : la demande est comptée « à vérifier » ; une lecture impossible est une erreur, jamais « 0 »", () => {
  const completude = { vide: true }, docs = { recus: 0, total: 0, aDemander: [] }, client = { email: "a@exemple.fr", telephone: "0600000000" };
  const codes = (t) => F.etatDossier({ patrimoine: completude, documents: docs, portail: "actif", missions: [], client, telephoneAVerifier: t }).anomalies.map((a) => a.code);
  assert.deepEqual(codes(1), ["telephone_a_verifier"]);
  assert.deepEqual(codes(null), ["telephone_illisibles"]);
  assert.deepEqual(codes(0), []);
  assert.deepEqual(F.actionsAFaire({ aVerifier: { depots: 0, reponses: 0, telephone: 1 }, aujourdhui: "2026-12-09" }).tout.map((a) => a.id), ["telephone"]);
  assert.deepEqual(F.actionsAFaire({ aVerifier: { depots: 0, reponses: 0, telephone: null }, aujourdhui: "2026-12-09" }).tout.map((a) => a.id), ["telephone-illisible"]);
  assert.equal(F.actionsAFaire({ aVerifier: { depots: 0, reponses: 0 }, aujourdhui: "2026-12-09" }).total, 0);
});
test("14. câblage : bloc Accepter / Refuser par la fonction de base ; aucune écriture directe ; demandes de téléphone hors de l'écran des réponses", () => {
  const bloc = sansCommentaires(lire("src/Invest/crm/DemandeTelephoneClient.jsx"));
  assert.match(bloc, /supabase\.rpc\("invest_traiter_telephone_portail", \{ p_reponse_id: d\.id, p_accepter: accepter, p_note: note \}\)/);
  assert.ok(bloc.includes(">Accepter<") && bloc.includes(">Refuser<") && bloc.includes("Ancien") && bloc.includes("Nouveau"));
  assert.ok(!/from\("invest_clients"\)|from\("invest_portail_reponses"\)/.test(bloc), "aucune écriture directe en table");
  assert.match(bloc, /demandes === null/, "lecture impossible affichée");
  const fiche = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  assert.match(fiche, /\.eq\("section", "telephone"\)\.eq\("statut", "soumis"\)\.then\(\(r\) => setDemandesTel\(r\.error \? null :/);
  assert.match(fiche, /\.eq\("statut", "soumis"\)\.neq\("section", "telephone"\)\.then\(\(r\) => setReponsesClient/);
  assert.match(fiche, /<DemandeTelephoneClient /);
  assert.match(sansCommentaires(lire("src/Invest/StructurationReponsesClient.jsx")), /\.neq\("section", "telephone"\)/);
  const ecran = sansCommentaires(lire("src/Portail/MonDossierEcran.jsx"));
  assert.match(ecran, /etatDemandeTelephone\(reponses\.telephone\)/);
  assert.ok(!/supabase/.test(ecran), "l'affichage du portail n'appelle pas la base");
  const chargement = sansCommentaires(lire("src/Portail/MonDossier.jsx"));
  assert.ok(!/invest_traiter_telephone_portail|invest_portail_reponses/.test(chargement), "le portail n'appelle jamais la fonction du conseiller");
});

await lancer();
