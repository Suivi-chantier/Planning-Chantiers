#!/usr/bin/env node
// Vérifie la tâche 14 des Opportunités investisseurs : intérêts des investisseurs
// et rapprochement sans doublon. Partie base : migration
// 20261201150000_invest_opportunite_interets.sql sur PostgreSQL en mémoire
// (PGlite). Partie règles : modules purs rapprochement.mjs et interets.mjs.
// Partie parcours : accès base simulé (aucune base réelle).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-interets.mjs
import assert from "node:assert/strict";
import { nouvelleBase, sous, J, lanceur, lire } from "./lib/banc-invest.mjs";
import { normaliserNom, memeNomPrenom, chercherCandidats } from "../src/Invest/crm/rapprochement.mjs";
import {
  validerSaisieInteret, ligneInteret, prospectDepuisSaisie, ligneHistorique, compterInteresses, CANAUX_INTERET, STATUTS_COMMERCIAUX, FINANCEMENTS,
} from "../src/Invest/opportunites/interets.mjs";
import { rechercherCandidats, ajouterInteresse, modifierInteret } from "../src/Invest/opportunites/interetsSupabase.js";

const M5 = "supabase/migrations/20261130150000_invest_opportunites.sql";
const M13 = "supabase/migrations/20261130210000_invest_opportunites_registre.sql";
const MIGRATION = "supabase/migrations/20261201150000_invest_opportunite_interets.sql";
// Tâche 6 du projet « réseaux sociaux » : canaux Facebook et Instagram (élargissement de la contrainte canal).
const M_CANAUX = "supabase/migrations/20261210230000_invest_opportunites_canaux_reseaux.sql";
const TABLE = "invest_opportunite_interets";
const BIEN = "33333333-3333-3333-3333-333333333333";
const { test, lancer } = lanceur();

async function base() {
  const db = await nouvelleBase([M5, M13, MIGRATION, M_CANAUX]);
  await db.query(`insert into public.invest_biens (id, adresse) values ($1, '1 rue Test')`, [BIEN]);
  const o = (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, 'locatif') returning id`, [BIEN])).rows[0].id;
  const o2 = (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, 'locatif') returning id`, [BIEN])).rows[0].id;
  const p = (await db.query(`insert into public.invest_prospects (nom, prenom, email) values ('Dupont', 'Alice', 'alice@exemple.fr') returning id`)).rows[0].id;
  const c = (await db.query(`insert into public.invest_clients (id, nom, prenom, email) values (gen_random_uuid(), 'Martin', 'Bruno', 'bruno@exemple.fr') returning id`)).rows[0].id;
  return { db, o, o2, p, c };
}
const ins = (o, { p = null, c = null, canal = "whatsapp", extra = "" } = {}) =>
  `insert into public.${TABLE} (opportunite_id, prospect_id, client_id, canal${extra ? ", " + extra.split("=")[0] : ""}) values ('${o}', ${p ? `'${p}'` : "null"}, ${c ? `'${c}'` : "null"}, '${canal}'${extra ? ", " + extra.split("=")[1] : ""}) returning id`;

test("1. table créée, RLS active, migration rejouable, aucune fonction ni SECURITY DEFINER", async () => {
  const { db } = await base();
  assert.equal((await db.query(`select relrowsecurity from pg_class where oid = ('public.' || $1)::regclass`, [TABLE])).rows[0]?.relrowsecurity, true);
  await db.exec(lire(MIGRATION));
  const sql = lire(MIGRATION).replace(/--[^\n]*/g, "");
  assert.ok(!/security\s+definer/i.test(sql), "aucun SECURITY DEFINER");
  assert.ok(!/create\s+(or\s+replace\s+)?function/i.test(sql), "aucune fonction créée");
});

test("2. une RESTRICTIVE profero_collaborateurs_seulement + une PERMISSIVE invest_peut_voir", async () => {
  const { db } = await base();
  const r = (await db.query(`select policyname, permissive, qual, with_check from pg_policies where schemaname = 'public' and tablename = $1`, [TABLE])).rows;
  assert.equal(r.length, 2);
  const restr = r.filter((p) => p.permissive === "RESTRICTIVE"), perm = r.filter((p) => p.permissive === "PERMISSIVE");
  assert.equal(restr.length, 1); assert.equal(perm.length, 1);
  assert.equal(restr[0].policyname, "profero_collaborateurs_seulement");
  assert.match(restr[0].qual, /est_collaborateur_actif/); assert.match(restr[0].with_check, /est_collaborateur_actif/);
  assert.match(perm[0].qual, /invest_peut_voir/); assert.match(perm[0].qual, /opportunites/);
});

test("3. un collaborateur lit et écrit ; client du portail, jeton falsifié, compte inconnu et anonyme n'ont rien", async () => {
  const { db, o, p } = await base();
  const e = await sous(db, "authenticated", J.commercial, ins(o, { p }));
  assert.equal(e.erreur, null, e.erreur?.message);
  assert.equal((await sous(db, "authenticated", J.commercial, `select id from public.${TABLE}`)).rows.length, 1);
  for (const [nom, j] of [["client", J.client], ["falsifié", J.commercialFalsifie], ["libre", J.libre]]) assert.equal((await sous(db, "authenticated", j, `select id from public.${TABLE}`)).rows.length, 0, nom);
  assert.equal((await sous(db, "anon", { role: "anon" }, `select id from public.${TABLE}`)).rows.length, 0, "anon");
  assert.ok((await sous(db, "authenticated", J.client, ins(o, { p }))).erreur, "écriture client refusée");
});

test("4. exactement un des deux : prospect seul ou client seul ; aucun ou les deux refusés", async () => {
  const { db, o, o2, p, c } = await base();
  await db.query(ins(o, { p })); await db.query(ins(o, { c }));
  await assert.rejects(db.query(ins(o2, {})), /check/i, "aucun des deux");
  await assert.rejects(db.query(ins(o2, { p, c })), /check/i, "les deux");
});

test("5. unicité : une personne = un intérêt par opportunité (prospect et client) ; possible sur une autre opportunité", async () => {
  const { db, o, o2, p, c } = await base();
  await db.query(ins(o, { p })); await db.query(ins(o, { c }));
  await assert.rejects(db.query(ins(o, { p, canal: "email" })), /unique|duplicate/i, "prospect en double");
  await assert.rejects(db.query(ins(o, { c, canal: "email" })), /unique|duplicate/i, "client en double");
  await db.query(ins(o2, { p })); await db.query(ins(o2, { c }));
  assert.equal((await db.query(`select count(*)::int n from public.${TABLE}`)).rows[0].n, 4);
});

test("6. contraintes : canal (liste des diffusions + page), financement, statut, budget ; défauts", async () => {
  const { db, o, p } = await base();
  const autres = (await db.query(`insert into public.invest_prospects (nom, prenom) select 'X' || g, 'Y' from generate_series(1, 20) g returning id`)).rows.map((r) => r.id);
  let k = 0;
  for (const canal of CANAUX_INTERET) await db.query(ins(o, { p: autres[k++], canal }));
  await assert.rejects(db.query(ins(o, { p, canal: "sms" })), /check/i);
  for (const f of FINANCEMENTS) await db.query(ins(o, { p: autres[k++], extra: `financement='${f}'` }));
  await assert.rejects(db.query(ins(o, { p, extra: "financement='virement'" })), /check/i);
  for (const s of STATUTS_COMMERCIAUX) await db.query(ins(o, { p: autres[k++], extra: `statut_commercial='${s}'` }));
  await assert.rejects(db.query(ins(o, { p, extra: "statut_commercial='gagne'" })), /check/i);
  await assert.rejects(db.query(ins(o, { p, extra: "budget=-1" })), /check/i);
  const d = (await db.query(`select statut_commercial, financement, budget, version_id, diffusion_id, date_interet from public.${TABLE} limit 1`)).rows[0];
  assert.equal(d.statut_commercial, "nouveau"); assert.equal(d.financement, null); assert.equal(d.budget, null); assert.ok(d.date_interet);
});

test("7. liens : diffusion liée de l'opportunité ; supprimer un prospect supprime ses intérêts ; opportunité protégée", async () => {
  const { db, o, p } = await base();
  const v = (await db.query(`insert into public.invest_opportunite_versions (opportunite_id, numero, donnees) values ($1, 1, '{}') returning id`, [o])).rows[0].id;
  const d = (await db.query(`insert into public.invest_opportunite_diffusions (opportunite_id, version_id, canal, cible) values ($1, $2, 'groupe', 'Groupe fictif') returning id`, [o, v])).rows[0].id;
  await db.query(ins(o, { p, extra: `diffusion_id='${d}'` }));
  await assert.rejects(db.query(`delete from public.invest_opportunites where id = $1`, [o]), /violates|foreign|restrict|ajout seul/i);
  await db.query(`delete from public.invest_prospects where id = $1`, [p]);
  assert.equal((await db.query(`select count(*)::int n from public.${TABLE}`)).rows[0].n, 0);
});

test("8. retour arrière : supprime la table, rejouable, tables d'origine intactes", async () => {
  const { db } = await base();
  const rb = lire("sql/202611_invest_opportunite_interets_rollback.sql");
  await db.exec(rb); await db.exec(rb);
  assert.equal((await db.query(`select to_regclass('public.${TABLE}') t`)).rows[0].t, null);
  for (const t of ["invest_opportunites", "invest_prospects", "invest_clients", "invest_opportunite_diffusions"]) assert.ok((await db.query(`select to_regclass('public.${t}') t`)).rows[0].t, t);
});

// ─── Rapprochement (module pur) ─────────────────────────────────────────────
const P = (id, nom, prenom, email, telephone, extra = {}) => ({ id, nom, prenom, email, telephone, is_deleted: false, ...extra });

test("9. nom normalisé : casse, accents, tirets, espaces ; ordre nom / prénom inversé toléré ; nom seul trop vague", () => {
  assert.equal(normaliserNom("  Éloïse-Marie  "), "eloise marie");
  assert.equal(normaliserNom("O'Brien"), "o brien");
  assert.equal(normaliserNom("   "), null); assert.equal(normaliserNom(null), null);
  assert.equal(memeNomPrenom({ nom: "DUPONT", prenom: "Élodie" }, { nom: "dupont", prenom: "elodie" }), true);
  assert.equal(memeNomPrenom({ nom: "Dupont", prenom: "Alice" }, { nom: "Alice", prenom: "Dupont" }), true);
  assert.equal(memeNomPrenom({ nom: "Dupont", prenom: "" }, { nom: "Dupont", prenom: "" }), false, "nom seul : jamais un doublon");
  assert.equal(memeNomPrenom({ nom: "Dupont", prenom: "Alice" }, { nom: "Dupont", prenom: "Anne" }), false);
});

test("10. doublons : téléphone écrit autrement, e-mail avec une autre casse, prospect ou client", () => {
  const prospects = [P("p1", "Dupont", "Alice", "alice@exemple.fr", "06 12 34 56 78"), P("p2", "Autre", "Zoé", "zoe@exemple.fr", "07 00 00 00 01")];
  const clients = [P("c1", "Martin", "Bruno", "Bruno@Exemple.FR", "+33 6 98 76 54 32")];
  for (const tel of ["0612345678", "06.12.34.56.78", "+33612345678", "0033 6 12 34 56 78", "+33 (0)6 12 34 56 78"]) {
    const r = chercherCandidats({ nom: "Inconnu", prenom: "X", telephone: tel }, { prospects, clients });
    assert.deepEqual(r.map((c) => [c.type, c.id, c.raisons.join()]), [["prospect", "p1", "telephone"]], tel);
  }
  const rc = chercherCandidats({ nom: "Autre", prenom: "Nom", email: "  BRUNO@exemple.fr " }, { prospects, clients });
  assert.deepEqual(rc.map((c) => [c.type, c.id, c.raisons.join()]), [["client", "c1", "email"]], "client trouvé, casse et espaces");
  assert.deepEqual(chercherCandidats({ nom: "Nouveau", prenom: "Nom", email: "n@exemple.fr", telephone: "0799999999" }, { prospects, clients }), [], "aucun doublon");
});

test("11. classement : même e-mail > même téléphone > même nom + prénom ; prospect supprimé ignoré", () => {
  const prospects = [
    P("n", "Dupont", "Alice", "autre@exemple.fr", "0700000000"),                 // nom seul
    P("t", "Durand", "Luc", "luc@exemple.fr", "0611111111"),                      // téléphone
    P("e", "Petit", "Eve", "alice@exemple.fr", "0722222222"),                     // e-mail
    P("s", "Supprimé", "Alice", "alice@exemple.fr", "0611111111", { is_deleted: true }),
  ];
  const clients = [P("cn", "DUPONT", "alice", null, null)];
  const r = chercherCandidats({ nom: "Dupont", prenom: "Alice", email: "ALICE@exemple.fr", telephone: "06 11 11 11 11" }, { prospects, clients });
  assert.deepEqual(r.map((c) => c.id), ["e", "t", "cn", "n"].sort((a, b) => ({ e: 0, t: 1, cn: 2, n: 3 })[a] - ({ e: 0, t: 1, cn: 2, n: 3 })[b]));
  assert.deepEqual(r.map((c) => c.rang), [1, 2, 3, 3]);
  assert.ok(!r.some((c) => c.id === "s"));
  const plusieurs = chercherCandidats({ nom: "Dupont", prenom: "Alice", email: "alice@exemple.fr" }, { prospects: [P("a", "Dupont", "Alice", "alice@exemple.fr", null), P("b", "X", "Y", "alice@exemple.fr", null)], clients: [] });
  assert.deepEqual(plusieurs.map((c) => c.id), ["a", "b"], "plus de raisons d'abord");
});

// ─── Règles de saisie et d'historique (modules purs) ─────────────────────────
const opp = { id: "o1", reference: "OPP-2026-0001", version_courante_id: "v1" };

test("12. saisie : nom, canal, e-mail, budget, diffusion et financement contrôlés ; budget absent = null (pas 0)", () => {
  const diffusions = [{ id: "d1" }];
  const base = { nom: " Dupont ", prenom: "Alice", email: "a@exemple.fr", telephone: "06 12 34 56 78", canal: "linkedin", diffusion_id: "d1", budget: "250 000", financement: "accord_principe", commentaire: " ok " };
  const ok = validerSaisieInteret(base, diffusions);
  assert.equal(ok.ok, true); assert.equal(ok.saisie.nom, "Dupont"); assert.equal(ok.saisie.budget, 250000); assert.equal(ok.saisie.commentaire, "ok");
  assert.equal(validerSaisieInteret({ ...base, budget: "" }, diffusions).saisie.budget, null);
  for (const [nom, patch] of [["nom", { nom: " " }], ["canal", { canal: "page" }], ["email", { email: "pas un mail" }], ["budget", { budget: "-5" }], ["diffusion", { diffusion_id: "zz" }], ["financement", { financement: "x" }], ["téléphone", { telephone: "abc" }]]) {
    assert.equal(validerSaisieInteret({ ...base, ...patch }, diffusions).ok, false, nom);
  }
});

test("13. ligne d'intérêt : prospect OU client ; nouveau prospect avec source = canal, responsable = consultant, sans champ inventé", () => {
  const s = validerSaisieInteret({ nom: "Dupont", prenom: "Alice", canal: "linkedin", budget: "100000", commentaire: "Vu sur LinkedIn" }).saisie;
  const lp = ligneInteret({ opportunite: opp, personne: { type: "prospect", id: "p1" }, saisie: s, consultantId: "u1", aujourdhui: "2026-12-01" }).ligne;
  assert.equal(lp.prospect_id, "p1"); assert.equal(lp.client_id, null); assert.equal(lp.statut_commercial, "nouveau"); assert.equal(lp.version_id, "v1"); assert.equal(lp.date_interet, "2026-12-01");
  const lc = ligneInteret({ opportunite: opp, personne: { type: "client", id: "c1" }, saisie: s }).ligne;
  assert.equal(lc.client_id, "c1"); assert.equal(lc.prospect_id, null);
  assert.equal(ligneInteret({ opportunite: opp, personne: { type: "autre", id: "x" }, saisie: s }).ok, false);
  const p = prospectDepuisSaisie(s, { responsable: "Consultant Fictif", auteur: "c@exemple.fr" });
  assert.equal(p.source, "LinkedIn"); assert.equal(p.responsable, "Consultant Fictif"); assert.equal(p.budget_global, 100000);
  const colonnes = Object.keys(lire("sql/202611_invest_schema_origine_description.sql").match(/create table if not exists public\.invest_prospects \(([\s\S]*?)\n\);/)[1].match(/^\s{2}([a-z_]+)\s/gm).reduce((a, m) => ({ ...a, [m.trim().split(/\s/)[0]]: 1 }), {}));
  for (const k of Object.keys(p)) assert.ok(colonnes.includes(k), `colonne inexistante : ${k}`);
});

test("14. historique CRM : prospect → actions du prospect ; client → notes du client ; une ligne par événement", () => {
  const interet = { canal: "whatsapp", statut_commercial: "qualifie", prochaine_action: "Appeler", date_prochaine_action: "2026-12-10" };
  const hp = ligneHistorique({ personne: { type: "prospect", id: "p1" }, evenement: "ajout", opportunite: opp, interet, auteur: "c@exemple.fr" });
  assert.equal(hp.table, "invest_prospect_actions"); assert.equal(hp.ligne.prospect_id, "p1"); assert.match(hp.ligne.resume, /OPP-2026-0001/);
  const hc = ligneHistorique({ personne: { type: "client", id: "c1" }, evenement: "statut", opportunite: opp, interet, avant: "nouveau" });
  assert.equal(hc.table, "invest_notes"); assert.equal(hc.ligne.client_id, "c1"); assert.match(hc.ligne.contenu, /Nouveau.*Qualifié/);
  const ha = ligneHistorique({ personne: { type: "prospect", id: "p1" }, evenement: "prochaine_action", opportunite: opp, interet });
  assert.equal(ha.ligne.prochaine_action, "Appeler"); assert.equal(ha.ligne.date_prochaine_action, "2026-12-10"); assert.match(ha.ligne.resume, /10\/12\/2026/);
});

test("15. compteur : zéro quand aucune ligne, null (« — ») quand la lecture a échoué", () => {
  const m = compterInteresses([{ opportunite_id: "a" }, { opportunite_id: "a" }, { opportunite_id: "b" }], ["a", "b", "c"]);
  assert.deepEqual([m.get("a"), m.get("b"), m.get("c")], [2, 1, 0]);
  assert.equal(compterInteresses(null, ["a"]), null);
});

// ─── Parcours avec accès base simulé ─────────────────────────────────────────
function fauxSupabase({ prospects = [], clients = [], echecLecture = false } = {}) {
  const tables = { invest_prospects: [...prospects], invest_clients: [...clients], invest_opportunite_interets: [], invest_prospect_actions: [], invest_notes: [] };
  let n = 0;
  const from = (t) => {
    const etat = { t, filtres: [], op: "select", ligne: null, patch: null };
    const q = {
      select: () => q, order: () => q, eq: (c, v) => { etat.filtres.push([c, v]); return q; }, in: () => q,
      insert: (l) => { etat.op = "insert"; etat.ligne = { id: `n${++n}`, ...l }; return q; },
      update: (p) => { etat.op = "update"; etat.patch = p; return q; },
      range: async () => (echecLecture ? { error: { message: "lecture impossible" } } : { data: tables[t].filter((r) => etat.filtres.every(([c, v]) => r[c] === v)) }),
      single: async () => {
        if (etat.op === "insert") {
          if (t === "invest_opportunite_interets" && tables[t].some((r) => r.opportunite_id === etat.ligne.opportunite_id && ((r.prospect_id && r.prospect_id === etat.ligne.prospect_id) || (r.client_id && r.client_id === etat.ligne.client_id)))) return { error: { message: "duplicate key value violates unique constraint" } };
          tables[t].push(etat.ligne); return { data: etat.ligne };
        }
        const r = tables[t].find((x) => etat.filtres.every(([c, v]) => x[c] === v)); Object.assign(r, etat.patch); return { data: r };
      },
      then: (ok, ko) => { if (etat.op === "insert") { tables[t].push(etat.ligne); } return Promise.resolve({ error: null }).then(ok, ko); },
    };
    return q;
  };
  return { from, tables };
}
const SAISIE = { nom: "Dupont", prenom: "Alice", email: "alice@exemple.fr", telephone: "0612345678", canal: "whatsapp", diffusion_id: null, budget: 200000, financement: null, commentaire: "" };

test("16. parcours : doublon trouvé → « C'est cette personne » rattache sans créer de prospect, et écrit l'historique", async () => {
  const sb = fauxSupabase({ prospects: [P("p1", "Dupont", "Alice", "ALICE@exemple.fr", "06 12 34 56 78")] });
  const r = await rechercherCandidats(sb, SAISIE);
  assert.equal(r.ok, true); assert.deepEqual(r.candidats.map((c) => c.id), ["p1"]);
  const a = await ajouterInteresse(sb, { opportunite: opp, saisie: SAISIE, choix: { type: "prospect", id: "p1" }, utilisateur: { id: "u1", nom: "Consultant" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(a.ok, true); assert.equal(a.prospectCree, false);
  assert.equal(sb.tables.invest_prospects.length, 1, "aucun prospect créé");
  assert.equal(sb.tables.invest_opportunite_interets.length, 1); assert.equal(sb.tables.invest_prospect_actions.length, 1);
  const b = await ajouterInteresse(sb, { opportunite: opp, saisie: SAISIE, choix: { type: "prospect", id: "p1" }, utilisateur: { id: "u1" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(b.ok, false); assert.equal(b.doublon, true, "même personne deux fois refusée");
  assert.equal(sb.tables.invest_prospect_actions.length, 1, "pas d'historique pour un ajout refusé");
});

test("17. parcours : « Nouvelle personne » crée un prospect (source, responsable) puis l'intérêt et l'historique ; client rattaché → note", async () => {
  const sb = fauxSupabase({ clients: [P("c1", "Martin", "Bruno", "bruno@exemple.fr", null)] });
  const a = await ajouterInteresse(sb, { opportunite: opp, saisie: { ...SAISIE, canal: "linkedin" }, choix: null, utilisateur: { id: "u1", nom: "Consultant Fictif" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(a.ok, true); assert.equal(a.prospectCree, true);
  const pr = sb.tables.invest_prospects[0];
  assert.equal(pr.source, "LinkedIn"); assert.equal(pr.responsable, "Consultant Fictif");
  assert.equal(sb.tables.invest_opportunite_interets[0].prospect_id, pr.id);
  const c = await ajouterInteresse(sb, { opportunite: opp, saisie: { ...SAISIE, nom: "Martin", prenom: "Bruno" }, choix: { type: "client", id: "c1" }, utilisateur: { id: "u1" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(c.ok, true); assert.equal(sb.tables.invest_notes.length, 1); assert.equal(sb.tables.invest_notes[0].client_id, "c1");
  assert.equal(sb.tables.invest_prospects.length, 1, "le client rattaché ne crée pas de prospect");
});

test("18. parcours : changement de statut et de prochaine action = une ligne d'historique chacun ; rien changé = rien écrit ; lecture en échec = erreur, pas « aucun doublon »", async () => {
  const sb = fauxSupabase({ prospects: [P("p1", "Dupont", "Alice", "a@exemple.fr", null)] });
  const a = await ajouterInteresse(sb, { opportunite: opp, saisie: SAISIE, choix: { type: "prospect", id: "p1" }, utilisateur: { id: "u1" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  const m1 = await modifierInteret(sb, { opportunite: opp, interet: a.interet, patch: { statut_commercial: "qualifie" }, auteur: "c@exemple.fr" });
  assert.equal(m1.ok, true); assert.equal(m1.interet.statut_commercial, "qualifie"); assert.equal(sb.tables.invest_prospect_actions.length, 2);
  const m2 = await modifierInteret(sb, { opportunite: opp, interet: m1.interet, patch: { prochaine_action: "Appeler", date_prochaine_action: "2026-12-10" }, auteur: "c@exemple.fr" });
  assert.equal(m2.ok, true); assert.equal(sb.tables.invest_prospect_actions.length, 3); assert.equal(sb.tables.invest_prospect_actions[2].prochaine_action, "Appeler");
  const m3 = await modifierInteret(sb, { opportunite: opp, interet: m2.interet, patch: { statut_commercial: "qualifie" }, auteur: "c@exemple.fr" });
  assert.equal(m3.ok, true); assert.equal(sb.tables.invest_prospect_actions.length, 3, "aucun changement, aucune ligne");
  const ko = await rechercherCandidats(fauxSupabase({ echecLecture: true }), SAISIE);
  assert.equal(ko.ok, false); assert.deepEqual(ko.candidats, []);
});

await lancer();
