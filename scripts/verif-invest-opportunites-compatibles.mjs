#!/usr/bin/env node
// Vérifie la tâche 16 des Opportunités investisseurs : « Investisseurs
// compatibles » d'une opportunité (module pur compatibilite.mjs, lectures
// simulées, proposition). Aucune base réelle, aucune migration.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-compatibles.mjs
import assert from "node:assert/strict";
import { lanceur, lire } from "./lib/banc-invest.mjs";
import {
  critereBudget, critereFinancement, critereZone, critereStrategie, critereTypeBien, calculerScore, cibleOpportunite, evaluerPersonne,
  personneDepuisProspect, personneDepuisClient, investisseursCompatibles, departementDeCodePostal, strategiesReconnues, peutProposer, POIDS, FOURCHETTE_BUDGET,
} from "../src/Invest/opportunites/compatibilite.mjs";
import { chercherCompatibles } from "../src/Invest/opportunites/compatiblesSupabase.js";
import { proposerOpportunite } from "../src/Invest/opportunites/carteCrmSupabase.js";

const { test, lancer } = lanceur();
const P = (budget, extra = {}) => ({ budget, apport: null, capacite: null, zone: "", strategie: "", type_bien: "", ...extra });

test("1. budget : ±15 % = fort (bornes comprises), au-dessus = moyen, 15 à 30 % en dessous = moyen, plus bas = faible", () => {
  assert.equal(FOURCHETTE_BUDGET, 0.15);
  const I = 300000;
  for (const [b, etat] of [[300000, "fort"], [255000, "fort"], [345000, "fort"], [345001, "moyen"], [600000, "moyen"], [254999, "moyen"], [210000, "moyen"], [209999, "faible"], [50000, "faible"]]) {
    assert.equal(critereBudget(P(b), I).etat, etat, String(b));
  }
  assert.match(critereBudget(P(300000), I).texte, /±15 %/);
});

test("2. budget : absent ou 0 = non renseigné ; investissement à confirmer = non évaluable ; jamais fort ni faible", () => {
  for (const b of [null, undefined, "", 0, -5, "abc"]) assert.equal(critereBudget(P(b), 300000).etat, "non_renseigne", String(b));
  for (const i of [null, 0, undefined]) assert.equal(critereBudget(P(250000), i).etat, "non_evaluable");
  assert.equal(critereBudget(P(null), null).etat, "non_renseigne", "personne d'abord");
});

test("3. financement : apport + capacité comparés seulement s'ils sont tous deux renseignés", () => {
  assert.equal(critereFinancement(P(null, { apport: 50000, capacite: 260000 }), 300000).etat, "fort");
  assert.equal(critereFinancement(P(null, { apport: 40000, capacite: 220000 }), 300000).etat, "moyen");
  assert.equal(critereFinancement(P(null, { apport: 10000, capacite: 100000 }), 300000).etat, "faible");
  const seul = critereFinancement(P(null, { apport: 50000 }), 300000);
  assert.equal(seul.etat, "non_renseigne"); assert.match(seul.texte, /capacité d'emprunt non renseigné/);
  assert.equal(critereFinancement(P(null, { capacite: 250000 }), 300000).etat, "non_renseigne");
  assert.equal(critereFinancement(P(null), 300000).etat, "non_renseigne");
  assert.equal(critereFinancement(P(null, { apport: 1, capacite: 1 }), null).etat, "non_evaluable");
});

test("4. zone : ville (casse, accents, abréviation), code postal, département, « France entière », aucune correspondance", () => {
  const bien = { ville: "Saint-Étienne", code_postal: "42000" };
  const z = (zone, b = bien) => critereZone(P(null, { zone }), b);
  assert.equal(z("saint etienne").etat, "fort"); assert.equal(z("ST ETIENNE").etat, "fort"); assert.equal(z("Lyon, Saint-Étienne et Grenoble").etat, "fort");
  assert.equal(z("42000").etat, "fort"); assert.match(z("42000").texte, /code postal/);
  assert.equal(z("42").etat, "moyen"); assert.match(z("42").texte, /département/);
  assert.equal(z("42100 Roanne").etat, "moyen", "code postal voisin = même département");
  assert.equal(z("Lyon 3e, 69").etat, "faible");
  assert.equal(z("France entière").etat, "moyen");
  assert.equal(z("Lyon, 69, 13").etat, "faible");
  assert.equal(z("Auvergne-Rhône-Alpes").etat, "faible"); assert.match(z("Auvergne-Rhône-Alpes").texte, /régions ne sont pas reconnus|région/);
  assert.equal(critereZone(P(null, { zone: "Lyon 3e" }), { ville: "Lyon", code_postal: "69003" }).etat, "fort", "« Lyon 3e » contient la ville");
  assert.equal(critereZone(P(null, { zone: "97400" }), { ville: "Saint-Denis", code_postal: "97400" }).etat, "fort");
  assert.equal(critereZone(P(null, { zone: "974" }), { ville: "Saint-Denis", code_postal: "97400" }).etat, "moyen");
  assert.equal(critereZone(P(null, { zone: "2B" }), { ville: "Bastia", code_postal: "20200" }).etat, "moyen");
});

test("5. zone : absente = non renseignée ; ville et code postal du bien absents = non évaluable", () => {
  for (const zone of ["", "   ", null, undefined]) assert.equal(critereZone(P(null, { zone }), { ville: "Lyon", code_postal: "69003" }).etat, "non_renseigne");
  assert.equal(critereZone(P(null, { zone: "Lyon" }), { ville: "", code_postal: "" }).etat, "non_evaluable");
  assert.equal(critereZone(P(null, { zone: "Lyon" }), null).etat, "non_evaluable");
  assert.equal(critereZone(P(null, { zone: "69" }), { ville: null, code_postal: "69003" }).etat, "moyen", "le code postal suffit");
  assert.equal(departementDeCodePostal("69003"), "69"); assert.equal(departementDeCodePostal("97400"), "974"); assert.equal(departementDeCodePostal("20000"), "2a"); assert.equal(departementDeCodePostal("abc"), null);
});

test("6. stratégie et type de bien : reconnus, comparés ; non reconnus ou absents = non comparés", () => {
  assert.deepEqual(strategiesReconnues("Locatif et achat-revente"), ["achat_revente", "locatif"]);
  assert.deepEqual(strategiesReconnues("Division"), ["division"]); assert.deepEqual(strategiesReconnues("on verra"), []);
  assert.equal(critereStrategie(P(null, { strategie: "Locatif" }), "locatif").etat, "fort");
  assert.equal(critereStrategie(P(null, { strategie: "Locatif / achat-revente" }), "achat_revente").etat, "fort");
  assert.equal(critereStrategie(P(null, { strategie: "Division" }), "locatif").etat, "faible");
  assert.equal(critereStrategie(P(null, { strategie: "on verra" }), "locatif").etat, "non_renseigne");
  assert.equal(critereStrategie(P(null, {}), "locatif").etat, "non_renseigne");
  assert.equal(critereStrategie(P(null, { strategie: "Locatif" }), null).etat, "non_evaluable");
  assert.equal(critereTypeBien(P(null, { type_bien: "Immeuble" }), "Immeuble de rapport").etat, "fort");
  assert.equal(critereTypeBien(P(null, { type_bien: "Maison, Appartement" }), "Appartement").etat, "fort");
  assert.equal(critereTypeBien(P(null, { type_bien: "Maison" }), "Appartement").etat, "faible");
  assert.equal(critereTypeBien(P(null, { type_bien: "" }), "Appartement").etat, "non_renseigne");
  assert.equal(critereTypeBien(P(null, { type_bien: "Maison" }), null).etat, "non_evaluable");
});

test("7. score : seulement les critères comparés ; rien de comparé = pas de score (jamais 0) ; un critère = indicatif", () => {
  const c = (cle, etat) => ({ cle, etat, texte: "" });
  assert.deepEqual(calculerScore([c("budget", "non_renseigne"), c("zone", "non_renseigne"), c("strategie", "non_evaluable")]), { score: null, niveau: null, compares: 0, total: 3 });
  const un = calculerScore([c("budget", "fort"), c("zone", "non_renseigne")]);
  assert.equal(un.score, 100); assert.equal(un.niveau, "indicatif"); assert.equal(un.compares, 1);
  const deux = calculerScore([c("budget", "fort"), c("zone", "faible")]);
  assert.equal(deux.score, Math.round((100 * POIDS.budget) / (POIDS.budget + POIDS.zone))); assert.equal(deux.niveau, "moyen");
  assert.equal(calculerScore([c("budget", "fort"), c("zone", "fort"), c("strategie", "moyen")]).niveau, "fort");
  assert.equal(calculerScore([c("budget", "faible"), c("zone", "faible")]).niveau, "faible");
  // Ajouter une donnée absente ne change pas le score.
  assert.equal(calculerScore([c("budget", "fort"), c("zone", "faible"), c("type_bien", "non_renseigne")]).score, deux.score);
});

// ─── Cible et filtres ───────────────────────────────────────────────────────
const VERSION = { validee_le: "2026-11-01T10:00:00Z", donnees: { resultat: { investissement: { investissementGlobal: { valeur: 300000, nature: "calcule" } } } } };
const OPP = { id: "o1", strategie: "locatif", statut: "en_commercialisation", version_courante_id: "v1" };
const BIEN = { id: "b1", adresse: "12 rue Secrète", ville: "Lyon", code_postal: "69003", visite_data: { general: { type_bien: "Appartement" } } };

test("8. cible : investissement de la version validée (même chiffre que la liste), ville, code postal, type ; jamais l'adresse ; version non validée = à confirmer", () => {
  const c = cibleOpportunite({ opportunite: OPP, version: VERSION, bien: BIEN });
  assert.deepEqual(c, { strategie: "locatif", investissement: 300000, ville: "Lyon", code_postal: "69003", type_bien: "Appartement" });
  assert.ok(!JSON.stringify(c).includes("Secrète"));
  assert.equal(cibleOpportunite({ opportunite: OPP, version: { ...VERSION, validee_le: null }, bien: BIEN }).investissement, null);
  assert.equal(cibleOpportunite({ opportunite: OPP, version: null, bien: null }).investissement, null);
  assert.equal(cibleOpportunite({ opportunite: OPP, version: VERSION, bien: { ville: "Lyon" } }).type_bien, null);
  assert.equal(peutProposer({ statut: "validee" }), true); assert.equal(peutProposer({ statut: "en_commercialisation" }), true); assert.equal(peutProposer({ statut: "en_preparation" }), false);
});

const pr = (id, nom, extra = {}) => ({ id, nom, prenom: "X", statut: "nouveau", is_deleted: false, converted_client_id: null, budget_global: null, apport: null, capacite_emprunt: null, zone_recherche: null, strategie: null, type_bien: null, ...extra });
const cl = (id, nom, extra = {}) => ({ id, nom, prenom: "Y", statut: "Actif", budget: 0, strategie_data: {}, ...extra });
const CIBLE = cibleOpportunite({ opportunite: OPP, version: VERSION, bien: BIEN });

test("9. exclusions : prospects supprimés, perdus, convertis, signés ou déjà clients ; clients inactifs ou terminés ; personnes déjà intéressées", () => {
  const prospects = [
    pr("p-ok", "Ok", { budget_global: 300000 }), pr("p-del", "Supprimé", { is_deleted: true }), pr("p-perdu", "Perdu", { statut: "perdu" }),
    pr("p-conv", "Converti", { statut: "converti" }), pr("p-sign", "Signé", { statut: "signe" }), pr("p-lie", "Lié", { converted_client_id: "c-ok" }), pr("p-int", "Intéressé", { budget_global: 300000 }),
  ];
  const clients = [cl("c-ok", "Ok", { budget: 300000 }), cl("c-inactif", "Inactif", { statut: "Inactif" }), cl("c-fini", "Fini", { statut: "Terminé" }), cl("c-int", "Intéressé", { budget: 300000 }), cl("c-prospect", "Prospect", { statut: "Prospect" })];
  const r = investisseursCompatibles({ cible: CIBLE, prospects, clients, interets: [{ prospect_id: "p-int", client_id: null }, { prospect_id: null, client_id: "c-int" }] });
  assert.deepEqual(r.resultats.map((x) => x.personne.id).sort(), ["c-ok", "c-prospect", "p-ok"]);
  assert.equal(r.dejaInteresses, 2); assert.equal(r.ecartes, 7); assert.deepEqual(r.lus, { prospects: 7, clients: 5 });
  assert.equal(personneDepuisProspect(pr("x", "X", { statut: "PERDU" })), null, "casse du statut");
});

test("10. client : budget maximum de la stratégie, sinon budget ; 0 = non renseigné ; capacité et type de bien non renseignés", () => {
  assert.equal(personneDepuisClient(cl("a", "A", { budget: 200000, strategie_data: { budget_max: 350000, apport: 40000, zones: "Lyon", strategie: "Locatif" } })).budget, 350000);
  assert.equal(personneDepuisClient(cl("a", "A", { budget: 200000 })).budget, 200000);
  const sans = personneDepuisClient(cl("a", "A", { budget: 0 }));
  assert.equal(sans.budget, null); assert.equal(sans.capacite, null); assert.equal(sans.type_bien, ""); assert.equal(sans.zone, "");
  assert.equal(personneDepuisClient(cl("a", "A", { strategie_data: null })).budget, null);
});

test("11. liste triée : score décroissant, puis critères comparés ; sans donnée comparable en fin de liste, sans score ; les raisons sont là", () => {
  const prospects = [
    pr("faible", "Faible", { budget_global: 90000, zone_recherche: "Marseille" }),
    pr("vide", "Vide"),
    pr("fort", "Fort", { budget_global: 310000, zone_recherche: "Lyon", strategie: "Locatif", type_bien: "Appartement", apport: 40000, capacite_emprunt: 280000 }),
    pr("moyen", "Moyen", { budget_global: 300000, zone_recherche: "Marseille" }),
    pr("indicatif", "Indicatif", { zone_recherche: "Lyon" }),
  ];
  const r = investisseursCompatibles({ cible: CIBLE, prospects, clients: [], interets: [] });
  assert.deepEqual(r.resultats.map((x) => x.personne.id), ["fort", "indicatif", "moyen", "faible", "vide"]);
  const fort = r.resultats[0];
  assert.equal(fort.score, 100); assert.equal(fort.niveau, "fort"); assert.equal(fort.compares, 5);
  assert.ok(fort.criteres.every((c) => c.texte.length > 10), "chaque critère a sa raison");
  const vide = r.resultats.at(-1);
  assert.equal(vide.score, null); assert.equal(vide.niveau, null); assert.ok(vide.criteres.every((c) => c.etat === "non_renseigne"));
  assert.equal(r.resultats.find((x) => x.personne.id === "indicatif").niveau, "indicatif");
});

test("12. opportunité sans investissement confirmé : le budget n'est jamais noté, la zone l'est toujours", () => {
  const cible = cibleOpportunite({ opportunite: OPP, version: { ...VERSION, validee_le: null }, bien: BIEN });
  const e = evaluerPersonne(personneDepuisProspect(pr("a", "A", { budget_global: 300000, zone_recherche: "Lyon" })), cible);
  assert.equal(e.criteres.find((c) => c.cle === "budget").etat, "non_evaluable");
  assert.equal(e.criteres.find((c) => c.cle === "zone").etat, "fort"); assert.equal(e.compares, 1);
});

// ─── Lectures et proposition simulées ────────────────────────────────────────
function faux({ echec = {}, tables: init = {} } = {}) {
  const tables = { invest_prospects: [], invest_clients: [], invest_opportunite_interets: [], invest_notes: [], invest_prospect_actions: [], ...init };
  let n = 0;
  const from = (t) => {
    const e = { op: "select", filtres: [], ligne: null };
    const ok = (r) => e.filtres.every(([c, v]) => r[c] === v);
    const q = {
      select: () => q, order: () => q, eq: (c, v) => { e.filtres.push([c, v]); return q; },
      insert: (l) => { e.op = "insert"; e.ligne = { id: `n${++n}`, ...l }; return q; },
      range: () => q.exec(), single: () => q.exec(), then: (a, b) => q.exec().then(a, b),
      exec: async () => {
        if (echec[`${t}.${e.op}`]) return { error: { message: echec[`${t}.${e.op}`] } };
        if (e.op === "insert") {
          if (t === "invest_opportunite_interets" && tables[t].some((r) => r.opportunite_id === e.ligne.opportunite_id && ((r.prospect_id && r.prospect_id === e.ligne.prospect_id) || (r.client_id && r.client_id === e.ligne.client_id)))) return { error: { message: "duplicate key" } };
          tables[t].push(e.ligne); return { data: { ...e.ligne } };
        }
        return { data: tables[t].filter(ok).map((r) => ({ ...r })) };
      },
    };
    return q;
  };
  return { from, tables };
}

test("13. lecture : prospects et clients lus, intérêts exclus ; une lecture en échec est une erreur, pas « aucun compatible »", async () => {
  const sb = faux({ tables: { invest_prospects: [pr("p1", "Un", { budget_global: 300000 }), pr("p2", "Deux", { is_deleted: true })], invest_clients: [cl("c1", "Trois", { budget: 300000 })], invest_opportunite_interets: [{ id: "i", opportunite_id: "o1", prospect_id: null, client_id: "c1" }] } });
  const r = await chercherCompatibles(sb, { opportunite: OPP, version: VERSION, bien: BIEN });
  assert.equal(r.ok, true); assert.deepEqual(r.resultats.map((x) => x.personne.id), ["p1"]); assert.equal(r.cible.investissement, 300000);
  for (const t of ["invest_prospects", "invest_clients", "invest_opportunite_interets"]) {
    const ko = await chercherCompatibles(faux({ echec: { [`${t}.select`]: "droits insuffisants" } }), { opportunite: OPP, version: VERSION, bien: BIEN });
    assert.equal(ko.ok, false, t); assert.match(ko.erreur, /droits/);
  }
});

test("14. « Proposer » : crée l'intérêt (canal « autre », version courante) et l'historique ; la personne n'est plus proposée ; doublon refusé", async () => {
  const sb = faux({ tables: { invest_prospects: [pr("p1", "Un", { budget_global: 300000 })], invest_clients: [cl("c1", "Trois", { budget: 300000 })] } });
  const r = await chercherCompatibles(sb, { opportunite: OPP, version: VERSION, bien: BIEN });
  assert.equal(r.resultats.length, 2);
  const p = await proposerOpportunite(sb, { opportunite: OPP, personne: { type: "prospect", id: "p1" }, utilisateur: { id: "u1", nom: "Consultant" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(p.ok, true);
  const i = sb.tables.invest_opportunite_interets[0];
  assert.equal(i.canal, "autre"); assert.equal(i.prospect_id, "p1"); assert.equal(i.client_id, null); assert.equal(i.version_id, "v1"); assert.equal(i.statut_commercial, "nouveau");
  assert.equal(sb.tables.invest_prospect_actions.length, 1); assert.equal(sb.tables.invest_prospect_actions[0].prospect_id, "p1");
  const c = await proposerOpportunite(sb, { opportunite: OPP, personne: { type: "client", id: "c1" }, utilisateur: { id: "u1" }, auteur: "c@exemple.fr", aujourdhui: "2026-12-01" });
  assert.equal(c.ok, true); assert.equal(sb.tables.invest_notes.length, 1); assert.equal(sb.tables.invest_notes[0].client_id, "c1", "client : historique dans les notes");
  const apres = await chercherCompatibles(sb, { opportunite: OPP, version: VERSION, bien: BIEN });
  assert.equal(apres.resultats.length, 0); assert.equal(apres.dejaInteresses, 2);
  const dbl = await proposerOpportunite(sb, { opportunite: OPP, personne: { type: "prospect", id: "p1" }, utilisateur: { id: "u1" }, auteur: "x", aujourdhui: "2026-12-01" });
  assert.equal(dbl.ok, false); assert.equal(dbl.doublon, true);
});

test("15. pureté et branchements : module sans base ni horloge ; section dans le détail ; adresse jamais lue ; aucune migration", () => {
  const src = lire("src/Invest/opportunites/compatibilite.mjs").replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/supabase|Date\.now|new Date|Math\.random|fetch\(/.test(src), "module pur");
  assert.ok(!/adresse/.test(src), "l'adresse n'entre pas dans le module");
  assert.ok(!/adresse/.test(lire("src/Invest/opportunites/compatiblesSupabase.js").replace(/\/\/[^\n]*/g, "")), "l'adresse n'est pas lue");
  assert.match(lire("src/Invest/opportunites/DetailOpportunite.jsx"), /<InvestisseursCompatibles[^>]*version=\{courante\}[^>]*bien=\{bien\}/);
  assert.equal(lire("src/Invest/opportunites/compatibilite.js").trim(), 'export * from "./compatibilite.mjs";');
});

await lancer();
