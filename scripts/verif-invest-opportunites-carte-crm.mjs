#!/usr/bin/env node
// Vérifie la tâche 15 des Opportunités investisseurs : carte « Opportunités » des
// fiches prospect et client, « Proposer une opportunité » et rattachement des
// intérêts d'un prospect à son client à la conversion.
// Partie base : tables de la tâche 14 sur PostgreSQL en mémoire (PGlite), pour
// prouver que la mise à jour prospect → client respecte « un seul des deux » et
// l'unicité. Partie règles : module pur carteCrm.mjs. Partie parcours : accès
// base simulé. Aucune base réelle, aucune migration nouvelle.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-carte-crm.mjs
import assert from "node:assert/strict";
import { nouvelleBase, lanceur, lire } from "./lib/banc-invest.mjs";
import {
  ligneCarte, opportunitesProposables, planRattachement, texteRattachement, texteDoublon, messageRattachement, SAISIE_PROPOSITION, STATUT_PROPOSABLE,
} from "../src/Invest/opportunites/carteCrm.mjs";
import { chargerCarte, chargerProposables, proposerOpportunite, rattacherInteretsAuClient } from "../src/Invest/opportunites/carteCrmSupabase.js";
import { modifierInteret } from "../src/Invest/opportunites/interetsSupabase.js";

const M5 = "supabase/migrations/20261130150000_invest_opportunites.sql";
const M13 = "supabase/migrations/20261130210000_invest_opportunites_registre.sql";
const M14 = "supabase/migrations/20261201150000_invest_opportunite_interets.sql";
const BIEN = "33333333-3333-3333-3333-333333333333";
const { test, lancer } = lanceur();

// ─── Base réelle (PGlite) : la mise à jour de rattachement ──────────────────
async function base() {
  const db = await nouvelleBase([M5, M13, M14]);
  await db.query(`insert into public.invest_biens (id, adresse) values ($1, '1 rue Test')`, [BIEN]);
  const opp = async () => (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, 'locatif') returning id`, [BIEN])).rows[0].id;
  const o1 = await opp(), o2 = await opp();
  const p = (await db.query(`insert into public.invest_prospects (nom, prenom) values ('Dupont', 'Alice') returning id`)).rows[0].id;
  const c = (await db.query(`insert into public.invest_clients (id, nom, prenom) values (gen_random_uuid(), 'Dupont', 'Alice') returning id`)).rows[0].id;
  return { db, o1, o2, p, c };
}
const interet = (o, { p = null, c = null }) =>
  `insert into public.invest_opportunite_interets (opportunite_id, prospect_id, client_id, canal) values ('${o}', ${p ? `'${p}'` : "null"}, ${c ? `'${c}'` : "null"}, 'autre') returning id`;

test("1. base : un UPDATE prospect_id → null ET client_id → client passe ; changer un seul des deux est refusé par la contrainte", async () => {
  const { db, o1, p, c } = await base();
  const id = (await db.query(interet(o1, { p }))).rows[0].id;
  await assert.rejects(db.query(`update public.invest_opportunite_interets set client_id = $1 where id = $2`, [c, id]), /check/i, "client sans retirer le prospect : refusé");
  await db.query(`update public.invest_opportunite_interets set client_id = $1, prospect_id = null where id = $2`, [c, id]);
  const r = (await db.query(`select prospect_id, client_id from public.invest_opportunite_interets where id = $1`, [id])).rows[0];
  assert.equal(r.prospect_id, null); assert.equal(r.client_id, c);
});

test("2. base : si le client a déjà un intérêt pour la même opportunité, le déplacement est refusé par l'unicité (d'où la règle « garder celui du client »)", async () => {
  const { db, o1, p, c } = await base();
  const idP = (await db.query(interet(o1, { p }))).rows[0].id;
  await db.query(interet(o1, { c }));
  await assert.rejects(db.query(`update public.invest_opportunite_interets set client_id = $1, prospect_id = null where id = $2`, [c, idP]), /unique|duplicate/i);
  assert.equal((await db.query(`select count(*)::int n from public.invest_opportunite_interets`)).rows[0].n, 2, "rien n'a bougé");
});

// ─── Règles (module pur) ─────────────────────────────────────────────────────
const I = (id, opp, extra = {}) => ({ id, opportunite_id: opp, prospect_id: null, client_id: null, statut_commercial: "nouveau", canal: "whatsapp", ...extra });

test("3. proposables : seulement « en commercialisation », sans celles déjà proposées, triées par référence", () => {
  const opps = [
    { id: "a", reference: "OPP-2026-0003", statut: "en_commercialisation" },
    { id: "b", reference: "OPP-2026-0001", statut: "en_commercialisation" },
    { id: "c", reference: "OPP-2026-0002", statut: "validee" },
    { id: "d", reference: "OPP-2026-0004", statut: "archivee" },
    { id: "e", reference: "OPP-2026-0005", statut: "en_commercialisation" },
  ];
  assert.equal(STATUT_PROPOSABLE, "en_commercialisation");
  assert.deepEqual(opportunitesProposables(opps, [I("i", "e")]).map((o) => o.id), ["b", "a"]);
  assert.deepEqual(opportunitesProposables(opps, []).map((o) => o.id), ["b", "a", "e"]);
  assert.deepEqual(opportunitesProposables(null, null), []);
  assert.equal(SAISIE_PROPOSITION.canal, "autre");
});

test("4. ligne de la carte : ville sans adresse, stratégie, statut commercial ; opportunité illisible reste visible", () => {
  const l = ligneCarte(I("i", "a", { statut_commercial: "rendez_vous" }), { reference: "OPP-2026-0001", strategie: "locatif", statut: "en_commercialisation" }, { ville: " Lyon ", adresse: "1 rue Secrète" });
  assert.equal(l.reference, "OPP-2026-0001"); assert.equal(l.ville, "Lyon"); assert.equal(l.strategie, "Locatif"); assert.equal(l.statutCommercial, "Rendez-vous");
  assert.ok(!JSON.stringify(l).includes("Secrète"), "l'adresse n'est jamais reprise");
  const x = ligneCarte(I("i", "z"), undefined, undefined);
  assert.equal(x.reference, "Opportunité introuvable"); assert.equal(x.ville, null);
});

test("5. plan de rattachement : déplacer ce que le client n'a pas, doublon = garder celui du client ; deux intérêts du prospect jamais en conflit", () => {
  const prospect = [I("p1", "o1", { prospect_id: "P" }), I("p2", "o2", { prospect_id: "P", statut_commercial: "qualifie" }), I("p3", "o3", { prospect_id: "P" })];
  const client = [I("c2", "o2", { client_id: "C", statut_commercial: "reserve" })];
  const plan = planRattachement({ interetsProspect: prospect, interetsClient: client });
  assert.deepEqual(plan.aDeplacer.map((i) => i.id), ["p1", "p3"]);
  assert.deepEqual(plan.doublons.map((d) => [d.retire.id, d.garde.id]), [["p2", "c2"]]);
  assert.deepEqual(planRattachement({ interetsProspect: [], interetsClient: [] }), { aDeplacer: [], doublons: [] });
  assert.deepEqual(planRattachement({ interetsProspect: [I("x", "o1", { client_id: "C" })], interetsClient: [] }).aDeplacer, [], "un intérêt déjà côté client n'est jamais touché");
});

test("6. textes : rattachement, doublon (les deux statuts sont dits) et message de conversion", () => {
  const refs = new Map([["o1", "OPP-2026-0001"], ["o2", "OPP-2026-0002"]]);
  assert.match(texteRattachement([I("p1", "o1")], refs), /OPP-2026-0001/);
  assert.match(texteRattachement([I("p1", "o1"), I("p2", "o2")], refs), /OPP-2026-0001, OPP-2026-0002/);
  const t = texteDoublon({ retire: I("p2", "o2", { statut_commercial: "qualifie", prochaine_action: "Appeler" }), garde: I("c2", "o2", { statut_commercial: "reserve" }) }, refs);
  assert.match(t, /OPP-2026-0002/); assert.match(t, /Réservé/); assert.match(t, /Qualifié/); assert.match(t, /Appeler/);
  assert.equal(messageRattachement({ deplaces: 0, doublons: 0, avertissements: [] }), null);
  assert.match(messageRattachement({ deplaces: 2, doublons: 1, avertissements: ["Alerte."] }), /2 intérêts.*1 doublon.*Alerte\./);
});

// ─── Accès base simulé ───────────────────────────────────────────────────────
// Reproduit les règles de la base : un seul des deux, unicité par opportunité.
function faux({ tables: init = {}, echec = {} } = {}) {
  const tables = { invest_opportunite_interets: [], invest_opportunites: [], invest_biens: [], invest_notes: [], invest_prospect_actions: [], utilisateurs: [], ...init };
  let n = 0;
  const viole = (t, ligne, ignorerId) => {
    if (t !== "invest_opportunite_interets") return null;
    if (!!ligne.prospect_id === !!ligne.client_id) return "violates check constraint invest_opportunite_interets_une_personne";
    const pers = ligne.prospect_id ? "prospect_id" : "client_id";
    if (tables[t].some((r) => r.id !== ignorerId && r.opportunite_id === ligne.opportunite_id && r[pers] && r[pers] === ligne[pers])) return "duplicate key value violates unique constraint";
    return null;
  };
  const from = (t) => {
    const e = { op: "select", filtres: [], ligne: null, patch: null };
    const ok = (r) => e.filtres.every(([c, v, k]) => (k === "in" ? v.includes(r[c]) : r[c] === v));
    const q = {
      select: () => q, order: () => q, eq: (c, v) => { e.filtres.push([c, v, "eq"]); return q; }, in: (c, v) => { e.filtres.push([c, v, "in"]); return q; },
      insert: (l) => { e.op = "insert"; e.ligne = { id: `n${++n}`, ...l }; return q; },
      update: (p) => { e.op = "update"; e.patch = p; return q; },
      delete: () => { e.op = "delete"; return q; },
      exec: async () => {
        if (echec[`${t}.${e.op}`]) return { error: { message: echec[`${t}.${e.op}`] } };
        if (e.op === "select") return { data: tables[t].filter(ok).map((r) => ({ ...r })) };
        if (e.op === "insert") { const v = viole(t, e.ligne); if (v) return { error: { message: v } }; tables[t].push(e.ligne); return { data: { ...e.ligne } }; }
        if (e.op === "update") {
          const r = tables[t].find(ok); if (!r) return { error: { message: "introuvable" } };
          const apres = { ...r, ...e.patch }; const v = viole(t, apres, r.id); if (v) return { error: { message: v } };
          Object.assign(r, e.patch); return { data: { ...r } };
        }
        tables[t] = tables[t].filter((r) => !ok(r)); return { error: null };
      },
      single: () => q.exec(), then: (a, b) => q.exec().then(a, b),
    };
    return q;
  };
  return { from, tables };
}
const OPPS = [
  { id: "o1", reference: "OPP-2026-0001", strategie: "locatif", statut: "en_commercialisation", bien_id: "b1", version_courante_id: "v1" },
  { id: "o2", reference: "OPP-2026-0002", strategie: "division", statut: "en_commercialisation", bien_id: "b2", version_courante_id: "v2" },
  { id: "o3", reference: "OPP-2026-0003", strategie: "locatif", statut: "validee", bien_id: "b1", version_courante_id: "v3" },
];
const BIENS = [{ id: "b1", ville: "Lyon", adresse: "1 rue Secrète" }, { id: "b2", ville: "Nantes" }];
const avecOpps = (extra = {}) => ({ tables: { invest_opportunites: OPPS.map((o) => ({ ...o })), invest_biens: BIENS.map((b) => ({ ...b })), ...extra } });

test("7. carte : les intérêts de la personne, avec référence et ville ; aucun intérêt d'un autre ; lecture en échec = erreur, jamais « aucune opportunité »", async () => {
  const sb = faux(avecOpps({ invest_opportunite_interets: [I("i1", "o1", { prospect_id: "P" }), I("i2", "o2", { prospect_id: "Q" })] }));
  const r = await chargerCarte(sb, { type: "prospect", id: "P" });
  assert.equal(r.ok, true); assert.deepEqual(r.lignes.map((l) => [l.reference, l.ville]), [["OPP-2026-0001", "Lyon"]]);
  const ko = await chargerCarte(faux({ echec: { "invest_opportunite_interets.select": "droits insuffisants" } }), { type: "client", id: "C" });
  assert.equal(ko.ok, false); assert.match(ko.erreur, /droits/);
});

test("8. « Proposer une opportunité » : liste des seules opportunités en commercialisation non proposées ; crée l'intérêt (canal « autre », version courante) et l'historique", async () => {
  const sb = faux(avecOpps({ invest_opportunite_interets: [I("i1", "o1", { prospect_id: "P" })] }));
  const l = await chargerProposables(sb, sb.tables.invest_opportunite_interets);
  assert.deepEqual(l.proposables.map((o) => [o.reference, o.ville]), [["OPP-2026-0002", "Nantes"]], "o1 déjà proposée, o3 pas en commercialisation");
  const r = await proposerOpportunite(sb, { opportunite: l.proposables[0], personne: { type: "prospect", id: "P" }, utilisateur: { id: "u1", nom: "Consultant" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(r.ok, true);
  const cree = sb.tables.invest_opportunite_interets.find((i) => i.opportunite_id === "o2");
  assert.equal(cree.canal, "autre"); assert.equal(cree.prospect_id, "P"); assert.equal(cree.client_id, null); assert.equal(cree.version_courante_id ?? cree.version_id, "v2");
  assert.equal(sb.tables.invest_prospect_actions.length, 1); assert.match(sb.tables.invest_prospect_actions[0].resume, /OPP-2026-0002/);
  const dbl = await proposerOpportunite(sb, { opportunite: l.proposables[0], personne: { type: "prospect", id: "P" }, utilisateur: { id: "u1" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(dbl.ok, false); assert.equal(dbl.doublon, true);
  const c = await proposerOpportunite(sb, { opportunite: OPPS[0], personne: { type: "client", id: "C" }, utilisateur: { id: "u1" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(c.ok, true); assert.equal(sb.tables.invest_notes.length, 1); assert.equal(sb.tables.invest_notes[0].client_id, "C", "client : historique dans les notes");
});

test("9. statut et prochaine action depuis la carte : même écriture d'historique que dans l'opportunité (prospect = actions, client = notes)", async () => {
  const sb = faux(avecOpps({ invest_opportunite_interets: [I("i1", "o1", { prospect_id: "P" }), I("i2", "o2", { client_id: "C" })] }));
  const m1 = await modifierInteret(sb, { opportunite: OPPS[0], interet: sb.tables.invest_opportunite_interets[0], patch: { statut_commercial: "qualifie" }, auteur: "c@exemple.fr" });
  assert.equal(m1.ok, true); assert.equal(sb.tables.invest_prospect_actions.length, 1); assert.match(sb.tables.invest_prospect_actions[0].resume, /Qualifié/);
  const m2 = await modifierInteret(sb, { opportunite: OPPS[1], interet: sb.tables.invest_opportunite_interets[1], patch: { prochaine_action: "Envoyer le dossier", date_prochaine_action: "2026-12-10" }, auteur: "c@exemple.fr" });
  assert.equal(m2.ok, true); assert.equal(sb.tables.invest_notes.length, 1); assert.match(sb.tables.invest_notes[0].contenu, /Envoyer le dossier/);
});

test("10. conversion : les intérêts du prospect passent au client, un par un, sans violer « un seul des deux » ; historique du client", async () => {
  const sb = faux(avecOpps({ invest_opportunite_interets: [I("i1", "o1", { prospect_id: "P" }), I("i2", "o2", { prospect_id: "P", statut_commercial: "rendez_vous" })] }));
  const r = await rattacherInteretsAuClient(sb, { prospectId: "P", clientId: "C", auteur: "c@exemple.fr" });
  assert.equal(r.ok, true); assert.equal(r.deplaces, 2); assert.equal(r.doublons, 0); assert.deepEqual(r.avertissements, []);
  for (const i of sb.tables.invest_opportunite_interets) { assert.equal(i.client_id, "C"); assert.equal(i.prospect_id, null); }
  assert.equal(sb.tables.invest_opportunite_interets.find((i) => i.id === "i2").statut_commercial, "rendez_vous", "statut conservé");
  assert.equal(sb.tables.invest_notes.length, 1); assert.match(sb.tables.invest_notes[0].contenu, /OPP-2026-0001, OPP-2026-0002/);
  const encore = await rattacherInteretsAuClient(sb, { prospectId: "P", clientId: "C", auteur: "c@exemple.fr" });
  assert.deepEqual([encore.deplaces, encore.doublons], [0, 0], "rejouable : plus rien à faire");
  assert.equal(sb.tables.invest_notes.length, 1);
});

test("11. conversion avec doublon : on garde l'intérêt du client, celui du prospect est retiré APRÈS avoir été noté ; l'autre intérêt est déplacé", async () => {
  const sb = faux(avecOpps({ invest_opportunite_interets: [
    I("p1", "o1", { prospect_id: "P", statut_commercial: "qualifie" }), I("p2", "o2", { prospect_id: "P" }), I("c1", "o1", { client_id: "C", statut_commercial: "reserve" })] }));
  const r = await rattacherInteretsAuClient(sb, { prospectId: "P", clientId: "C", auteur: "c@exemple.fr" });
  assert.equal(r.ok, true); assert.equal(r.deplaces, 1); assert.equal(r.doublons, 1); assert.deepEqual(r.avertissements, []);
  const ids = sb.tables.invest_opportunite_interets.map((i) => i.id).sort();
  assert.deepEqual(ids, ["c1", "p2"]);
  assert.equal(sb.tables.invest_opportunite_interets.find((i) => i.id === "c1").statut_commercial, "reserve", "celui du client est intact");
  assert.equal(sb.tables.invest_notes.length, 2);
  assert.ok(sb.tables.invest_notes.some((n) => /conservé/.test(n.contenu) && /Qualifié/.test(n.contenu)), "le doublon retiré est consigné");
  assert.match(messageRattachement(r), /1 doublon/);
});

test("12. conversion : note impossible = le doublon reste (rien n'est supprimé) ; lecture impossible = avertissement ; mise à jour refusée = l'intérêt reste sur le prospect", async () => {
  const dbl = () => [I("p1", "o1", { prospect_id: "P" }), I("c1", "o1", { client_id: "C" })];
  const a = faux({ ...avecOpps({ invest_opportunite_interets: dbl() }), echec: { "invest_notes.insert": "refusé" } });
  const ra = await rattacherInteretsAuClient(a, { prospectId: "P", clientId: "C", auteur: "x" });
  assert.equal(a.tables.invest_opportunite_interets.length, 2, "aucune suppression sans note"); assert.equal(ra.doublons, 0); assert.match(ra.avertissements.join(" "), /reste sur la fiche prospect/);
  const b = faux({ ...avecOpps(), echec: { "invest_opportunite_interets.select": "illisible" } });
  const rb = await rattacherInteretsAuClient(b, { prospectId: "P", clientId: "C", auteur: "x" });
  assert.equal(rb.ok, false); assert.match(rb.avertissements[0], /non rattachés/);
  const c = faux({ ...avecOpps({ invest_opportunite_interets: [I("p1", "o1", { prospect_id: "P" })] }), echec: { "invest_opportunite_interets.update": "droits" } });
  const rc = await rattacherInteretsAuClient(c, { prospectId: "P", clientId: "C", auteur: "x" });
  assert.equal(rc.deplaces, 0); assert.equal(c.tables.invest_opportunite_interets[0].prospect_id, "P"); assert.match(rc.avertissements[0], /reste sur la fiche prospect/);
});

// ─── Branchement dans les écrans (lecture des sources) ───────────────────────
test("13. branchements : carte dans la fiche prospect et la fiche client ; rattachement dans la conversion existante ; aucune nouvelle migration", () => {
  const prosp = lire("src/Invest/Prospection.jsx");
  assert.match(prosp, /<CarteOpportunitesCrm[\s\S]{0,200}type: "prospect"/);
  const conv = prosp.slice(prosp.indexOf("const markProspectAsConverted"), prosp.indexOf("const convertClient"));
  assert.match(conv, /rattacherInteretsAuClient\(supabase, \{ prospectId: selected\.id, clientId/);
  assert.ok(conv.indexOf("converted_client_id: clientId") < conv.indexOf("rattacherInteretsAuClient"), "après le marquage « converti »");
  assert.match(lire("src/Invest/crm/FicheClientV2.jsx"), /<CarteOpportunitesCrm[\s\S]{0,200}type: "client"/);
  assert.match(lire("src/Invest/PageInvest.jsx"), /peutOpportunites=\{canSee\("opportunites"\)\}[\s\S]{0,10}\/>/);
  assert.ok(!/carte-crm|carteCrm/.test(lire("supabase/migrations/20261201150000_invest_opportunite_interets.sql")), "la migration de la tâche 14 n'a pas été touchée");
  const carte = lire("src/Invest/opportunites/carteCrmSupabase.js");
  assert.ok(!/adresse/.test(carte.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "")), "l'adresse du bien n'est jamais lue");
});

await lancer();
