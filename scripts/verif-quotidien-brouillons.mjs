#!/usr/bin/env node
// Vérifie la tâche 16 du projet portail-client-invest : brouillons du quotidien immobilier rédigés par l'IA, file de
// validation, e-mail du matin à la SEULE adresse Profero de Matthieu.
//   - matière : sources officielles et indicateurs INSEE seulement ; presse, taux de référence (Crédit Logement,
//     Euribor), sources inconnues, autres éditions et éléments déjà repris sont écartés ; récapitulatif du week-end le
//     lundi ; une relance ne refait pas un brouillon déjà écrit ;
//   - contrôle de la réponse du modèle : lien inventé, point d'exclamation, conseil personnalisé, adresse web dans le
//     texte → rejet ; chiffre absent des éléments → signalé « à vérifier » ; sources reconstruites depuis les éléments ;
//   - règle de validation (module pur ET fonction de base, sur un VRAI PostgreSQL PGlite) : loi, fiscalité,
//     jurisprudence par Matthieu seul ; taux, conditions bancaires, marché par un conseiller ; aucune écriture directe ;
//   - E-MAIL : destinataire unique et figé = adresse Profero de Matthieu ; verrou avant l'envoi ; aucune table de
//     clients lue par le job ; un seul envoi par passage ; une liste trafiquée n'envoie RIEN ; échecs, sources non lues,
//     collecte absente et coupe-circuit visibles dans l'e-mail ;
//   - migration (objets, droits, créneau 6 h 45 Paris), dispatcher, écran (états distincts, boutons grisés avec raison),
//     workflow, journal des mises à jour.
// Données : exemple issu des tests, données fictives (aucune donnée réelle, aucun appel réseau, aucun modèle appelé).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-quotidien-brouillons.mjs
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, statSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import * as B from "../src/Invest/quotidien/quotidienBrouillons.mjs";
import * as Q from "../src/Invest/quotidien/quotidienCollecte.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261214180000_quotidien_brouillons.sql";
const ROLLBACK = "sql/202612_quotidien_brouillons_rollback.sql";
const CRON = "api/_cron/cron-quotidien-brouillons.js";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const blancs = (t) => String(t || "").replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const MATTHIEU = "matthieu.fumoleau@groupe-profero.com";
const LUNDI = "2026-12-14", MARDI = "2026-12-15";

// Exemple issu des tests, données fictives : éléments collectés un lundi.
let n = 0;
const el = (source_id, rubrique, extra = {}) => ({ id: `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`, source_id, cle: `cle-${n}`,
  titre: `Exemple fictif ${n} : texte de ${source_id}`, lien: `https://exemple.invalid/${source_id}/${n}`, resume: `Résumé fictif ${n}, taux de 3,21 %.`,
  date_publication: "2026-12-11", rubrique, periode: "jour", edition: LUNDI, ...extra });
const ELEMENTS = [
  el("banque_de_france", "taux"),
  el("legifrance", "lois"),
  el("legifrance", "lois", { periode: "week_end", date_publication: "2026-12-13" }),
  el("bofip", "fiscalite"),
  el("insee_irl", "marche"),
  el("presse_bfm_immo", "marche", { resume: null }),
  el("presse_figaro_immobilier", "marche", { resume: null }),
  el("credit_logement_csa", "taux"),
  el("bce_euribor_trois_mois", "taux"),
  el("anil", "lois", { edition: "2026-12-11" }),
  el("le_monde", "marche"),
];
const PRESSE_ET_REFERENCE = ELEMENTS.filter((e) => /^presse_|credit_logement|euribor|le_monde/.test(e.source_id));

// ── 1. Matière ────────────────────────────────────────────────────────────────────────────────────────
test("1. matière : officielles + INSEE seulement ; presse, taux de référence, source inconnue, autre édition écartés ; récap du week-end le lundi", () => {
  assert.deepEqual(Q.SOURCES_QUOTIDIEN.filter((s) => B.estMatiereAutorisee(s.id)).map((s) => Q.familleSource(s)).filter((f) => !["officielle", "indicateur"].includes(f)), []);
  for (const s of Q.SOURCES_QUOTIDIEN) {
    const f = Q.familleSource(s);
    assert.equal(B.estMatiereAutorisee(s.id), f === "officielle" || f === "indicateur", s.id);
  }
  assert.equal(B.estMatiereAutorisee("credit_logement_csa"), false);
  assert.equal(B.estMatiereAutorisee("bce_euribor_trois_mois"), false);
  assert.equal(B.estMatiereAutorisee("presse_journal_agence"), false);
  assert.equal(B.estMatiereAutorisee("le_monde"), false);
  const m = B.choisirMatiere({ elements: ELEMENTS, edition: LUNDI });
  assert.deepEqual(m.sujets.map((s) => s.sujet), ["taux", "lois", "fiscalite", "marche", "recap_week_end"]);
  assert.deepEqual(m.ecartes, { presse: 2, reference: 2, inconnue: 1, deja_utilises: 0, autre_edition: 1 });
  const ids = new Set(m.sujets.flatMap((s) => s.elements.map((e) => e.source_id)));
  for (const e of PRESSE_ET_REFERENCE) assert.ok(!ids.has(e.source_id), `${e.source_id} jamais matière`);
  assert.deepEqual(m.sujets.find((s) => s.sujet === "recap_week_end").elements.map((e) => e.periode), ["week_end"]);
  // Un mardi, un élément « week_end » (édition du mardi) va dans sa rubrique : le récapitulatif n'existe que le lundi.
  const mardi = B.choisirMatiere({ elements: [el("legifrance", "lois", { edition: MARDI, periode: "week_end" })], edition: MARDI });
  assert.deepEqual(mardi.sujets.map((s) => s.sujet), ["lois"]);
});
test("2. relance à la main : sujet déjà rédigé non refait ; élément déjà repris écarté ; au plus 8 éléments par sujet, le reste compté", () => {
  const m = B.choisirMatiere({ elements: ELEMENTS, edition: LUNDI, sujetsExistants: ["taux", "lois"], dejaUtilises: [ELEMENTS[3].id] });
  assert.deepEqual(m.sujets.map((s) => s.sujet), ["marche", "recap_week_end"]);
  assert.deepEqual(m.deja_rediges, ["taux", "lois"]);
  assert.equal(m.ecartes.deja_utilises, 1);
  const beaucoup = Array.from({ length: 11 }, () => el("legifrance", "lois"));
  const g = B.choisirMatiere({ elements: beaucoup, edition: LUNDI });
  assert.equal(g.sujets[0].elements.length, B.MAX_ELEMENTS_SUJET);
  assert.equal(g.non_repris, 3);
  assert.equal(B.choisirMatiere({ elements: [], edition: LUNDI }).sujets.length, 0);
});
test("3. qui valide : règle la plus stricte ; loi / fiscalité / jurisprudence / inconnu = Matthieu", () => {
  for (const r of ["taux", "conditions_bancaires", "marche"]) assert.equal(B.valideurRequis([r]), "conseiller", r);
  for (const r of ["lois", "fiscalite", "jurisprudence", "autre"]) assert.equal(B.valideurRequis([r]), "matthieu", r);
  assert.equal(B.valideurRequis(["taux", "lois"]), "matthieu", "plusieurs rubriques : la plus stricte");
  assert.equal(B.valideurRequis([]), "matthieu");
  const m = B.choisirMatiere({ elements: ELEMENTS, edition: LUNDI });
  assert.deepEqual(Object.fromEntries(m.sujets.map((s) => [s.sujet, s.valideur])),
    { taux: "conseiller", lois: "matthieu", fiscalite: "matthieu", marche: "conseiller", recap_week_end: "matthieu" });
});

// ── 2. Prompt et contrôle de la réponse ──────────────────────────────────────────────────────────────
const SUJET_TAUX = B.choisirMatiere({ elements: ELEMENTS, edition: LUNDI }).sujets[0];
const bon = (extra = {}) => ({ titre: "Exemple fictif : le taux moyen se stabilise", chapo: "Selon la Banque de France, le taux est de 3,21 % (publié le 11 décembre 2026).",
  corps: "Explication fictive.\n\nDeuxième paragraphe.", impact: "Pour un investisseur, rien ne change à court terme.", sources: [SUJET_TAUX.elements[0].lien], ...extra });
test("4. prompt : consignes de la ligne éditoriale, seuls les éléments fournis, aucun titre de presse", () => {
  const p = B.construirePrompt(SUJET_TAUX, { edition: LUNDI });
  assert.match(p.system, /QUE les faits contenus dans les éléments fournis/);
  assert.match(p.system, /Aucune promesse de rendement/);
  assert.match(p.system, /UNIQUEMENT par un objet JSON/);
  assert.match(p.messages[0].content, /Édition du lundi 14 décembre 2026/);
  assert.ok(p.messages[0].content.includes(SUJET_TAUX.elements[0].lien));
  for (const e of PRESSE_ET_REFERENCE) assert.ok(!p.messages[0].content.includes(e.lien));
  const tous = B.choisirMatiere({ elements: ELEMENTS, edition: LUNDI }).sujets.map((s) => B.construirePrompt(s, { edition: LUNDI }).messages[0].content).join("\n");
  assert.ok(!/presse|Figaro|BFM|Crédit Logement|Euribor/i.test(tous), "aucune trace de presse ni de taux de référence dans la matière");
});
test("5. contrôle : brouillon conforme accepté ; lien inventé, « ! », conseil, adresse web, champ manquant rejetés ; chiffre absent signalé", () => {
  assert.deepEqual(B.verifierBrouillon(bon(), SUJET_TAUX), { ok: true, erreurs: [], alertes: {} });
  assert.match(B.verifierBrouillon(bon({ sources: ["https://inventé.invalid/x"] }), SUJET_TAUX).erreurs.join(), /lien cité absent/);
  assert.match(B.verifierBrouillon(bon({ sources: [] }), SUJET_TAUX).erreurs.join(), /aucune source/);
  assert.match(B.verifierBrouillon(bon({ titre: "Les taux baissent !" }), SUJET_TAUX).erreurs.join(), /point d'exclamation/);
  assert.match(B.verifierBrouillon(bon({ impact: "Vous devriez acheter maintenant." }), SUJET_TAUX).erreurs.join(), /conseil personnalisé/);
  assert.match(B.verifierBrouillon(bon({ impact: "Un rendement garanti." }), SUJET_TAUX).erreurs.join(), /rendement/);
  assert.match(B.verifierBrouillon(bon({ corps: "Voir https://exemple.invalid" }), SUJET_TAUX).erreurs.join(), /adresse web/);
  assert.match(B.verifierBrouillon(bon({ chapo: "" }), SUJET_TAUX).erreurs.join(), /chapo/);
  assert.equal(B.verifierBrouillon(null, SUJET_TAUX).ok, false);
  const v = B.verifierBrouillon(bon({ corps: "Le taux pourrait atteindre 4,75 % en 2027." }), SUJET_TAUX);
  assert.equal(v.ok, true);
  assert.deepEqual(v.alertes.chiffres_non_retrouves, ["4.75", "2027"]);
  assert.deepEqual(B.lireSortieModele("```json\n{\"titre\":\"x\"}\n```"), { titre: "x" });
  assert.equal(B.lireSortieModele("pas de JSON"), null);
});
test("6. ligne en base : sources reconstruites depuis les éléments (nom, lien, date), mention obligatoire, valideur calculé", () => {
  const a = B.articlePourBase(bon(), SUJET_TAUX, { edition: LUNDI });
  assert.deepEqual(a.sources, [{ nom: Q.sourceParId("banque_de_france").nom, lien: SUJET_TAUX.elements[0].lien, date_publication: "2026-12-11" }]);
  assert.equal(a.mention, "Information générale, ne constitue pas un conseil personnalisé.");
  assert.equal(a.statut, "brouillon");
  assert.equal(a.valideur_requis, "conseiller");
  const t = B.texteArticle(a);
  assert.ok(t.includes("Ce que ça change pour un investisseur") && t.endsWith("Information générale, ne constitue pas un conseil personnalisé."));
});

// ── 3. Validation (module pur) ───────────────────────────────────────────────────────────────────────
test("7. peutDecider : Matthieu tout ; conseiller seulement taux / banques / marché ; agent_edl, sans accès, déjà décidé refusés", () => {
  const art = (rubriques, statut = "brouillon") => ({ rubriques, valideur_requis: B.valideurRequis(rubriques), statut });
  const u = (email, role, peutVoirActualites = true) => ({ email, role, peutVoirActualites });
  assert.equal(B.peutDecider({ article: art(["lois"]), utilisateur: u(MATTHIEU, "admin") }).ok, true);
  assert.equal(B.peutDecider({ article: art(["lois"]), utilisateur: u(" Matthieu.Fumoleau@groupe-profero.com ", "commercial") }).ok, true);
  for (const r of ["lois", "fiscalite", "jurisprudence"]) {
    for (const role of ["commercial", "conseiller", "direction", "admin"]) {
      const d = B.peutDecider({ article: art([r]), utilisateur: u("autre@groupe-profero.com", role) });
      assert.deepEqual(d, { ok: false, motif: "Seul Matthieu peut valider un article de loi, de fiscalité ou de jurisprudence." }, `${r} / ${role}`);
    }
  }
  for (const role of ["commercial", "conseiller", "direction", "admin", "Super Admin"]) assert.equal(B.peutDecider({ article: art(["taux"]), utilisateur: u("x@groupe-profero.com", role) }).ok, true, role);
  assert.equal(B.peutDecider({ article: art(["marche"]), utilisateur: u("x@groupe-profero.com", "agent_edl") }).ok, false);
  assert.equal(B.peutDecider({ article: art(["marche"]), utilisateur: u("x@groupe-profero.com", "commercial", false) }).ok, false);
  assert.equal(B.peutDecider({ article: art(["taux"], "valide"), utilisateur: u(MATTHIEU, "admin") }).ok, false);
  // Article incohérent (valideur « conseiller » sur une loi) : la règle la plus stricte s'applique quand même.
  assert.equal(B.peutDecider({ article: { rubriques: ["lois"], valideur_requis: "conseiller", statut: "brouillon" }, utilisateur: u("x@groupe-profero.com", "admin") }).ok, false);
});

// ── 4. E-mail : destinataire unique ──────────────────────────────────────────────────────────────────
test("8. e-mail : TOUJOURS et SEULEMENT l'adresse Profero de Matthieu ; verrou refusant toute autre liste", () => {
  assert.equal(B.ADRESSE_MATTHIEU, MATTHIEU);
  assert.deepEqual([...B.DESTINATAIRES_QUOTIDIEN], [MATTHIEU]);
  assert.ok(Object.isFrozen(B.DESTINATAIRES_QUOTIDIEN));
  assert.deepEqual(B.verrouDestinataires([MATTHIEU]), [MATTHIEU]);
  for (const l of [[], ["client@exemple.fr"], [MATTHIEU, "client@exemple.fr"], ["autre@groupe-profero.com"], [`${MATTHIEU}.exemple.fr`], null, undefined, "client@exemple.fr"]) {
    assert.throws(() => B.verrouDestinataires(l), /seul destinataire autorisé/, JSON.stringify(l));
  }
  const cas = [
    { articles: [B.articlePourBase(bon(), SUJET_TAUX, { edition: LUNDI })] }, {}, { echecs: [{ sujet: "lois", motif: "x" }] },
    { coupure: "coupe-circuit" }, { collecte: { etat: "absente", non_lues: [] } }, { collecte: { etat: "terminee", non_lues: ["ANIL"] } },
  ];
  for (const c of cas) assert.deepEqual(B.construireEmailQuotidien({ edition: LUNDI, ...c }).to, [MATTHIEU]);
  const src = sansCommentaires(lire("src/Invest/quotidien/quotidienBrouillons.mjs"));
  assert.deepEqual([...new Set(src.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || [])], [MATTHIEU], "une seule adresse e-mail dans le module");
});
test("9. e-mail : chaque situation dit la vérité (brouillons, échec, coupe-circuit, collecte absente, source indisponible, rien de nouveau)", () => {
  const a = B.articlePourBase(bon({ corps: "Un chiffre inventé : 9,99 %." }), SUJET_TAUX, { edition: LUNDI, alertes: { chiffres_non_retrouves: ["9.99"] } });
  const e1 = B.construireEmailQuotidien({ edition: LUNDI, articles: [a] });
  assert.match(e1.subject, /^\[Essai interne\] Quotidien immobilier — 1 brouillon à valider — lundi 14 décembre 2026$/);
  assert.ok(e1.text.includes("À valider par un conseiller") && e1.text.includes("Chiffres à vérifier") && e1.text.includes(SUJET_TAUX.elements[0].lien));
  assert.ok(e1.html.includes("Information générale, ne constitue pas un conseil personnalisé.") && e1.html.includes("n&#39;est envoyé qu&#39;à l&#39;adresse Profero de Matthieu"), "mention et avertissement dans le HTML");
  const vide = B.construireEmailQuotidien({ edition: LUNDI, collecte: { etat: "terminee", non_lues: [] } });
  assert.match(vide.text, /aucune nouvelle publication officielle collectée/);
  const echec = B.construireEmailQuotidien({ edition: LUNDI, echecs: [{ sujet: "lois", motif: "pas de réponse du modèle en 40 s" }] });
  assert.match(echec.text, /la rédaction n'a pas abouti/);
  assert.match(echec.text, /Rédaction en échec — Lois et réglementation : pas de réponse du modèle en 40 s/);
  assert.ok(!/aucune nouvelle publication/.test(echec.text), "un échec n'est jamais « rien de nouveau »");
  assert.match(B.construireEmailQuotidien({ edition: LUNDI, coupure: "fonctions IA coupées par l'administrateur (coupe-circuit)" }).text, /Rédaction automatique non lancée : fonctions IA coupées/);
  const abs = B.construireEmailQuotidien({ edition: LUNDI, collecte: { etat: "absente", non_lues: [] } });
  assert.match(abs.text, /collecte des sources n'est pas disponible/);
  assert.match(abs.text, /n'a pas eu lieu/);
  assert.match(B.construireEmailQuotidien({ edition: LUNDI, collecte: { etat: "terminee", non_lues: ["ANIL — actualités du logement"] } }).text, /Source indisponible ce matin \(cela ne veut pas dire qu'il n'y a rien de nouveau\) : ANIL/);
  const xss = B.construireEmailQuotidien({ edition: LUNDI, articles: [{ ...a, titre: "<script>alert(1)</script>" }] });
  assert.ok(!xss.html.includes("<script>") && xss.html.includes("&lt;script&gt;"));
  assert.deepEqual(B.sourcesMatiereNonLues([{ source_id: "anil", statut: "echec" }]).length, Q.SOURCES_QUOTIDIEN.filter((s) => B.estMatiereAutorisee(s.id)).length,
    "une source absente du passage compte comme non lue");
});

// ── 5. Le job (simulation complète, sans réseau ni modèle) ───────────────────────────────────────────
function fausseBase(tables = {}, erreurs = {}) {
  const ecrits = [];
  const from = (table) => {
    const e = { op: "select", filtres: [], val: null, single: false, lim: null, opts: null };
    const b = {
      select() { return b; }, order() { return b; },
      eq(c, v) { e.filtres.push((r) => r[c] === v); return b; },
      gte(c, v) { e.filtres.push((r) => String(r[c]) >= String(v)); return b; },
      limit(k) { e.lim = k; return b; }, single() { e.single = true; return b; },
      insert(v) { e.op = "insert"; e.val = v; return b; }, upsert(v, o) { e.op = "upsert"; e.val = v; e.opts = o; return b; }, update(v) { e.op = "update"; e.val = v; return b; },
      then(ok, ko) { return Promise.resolve().then(executer).then(ok, ko); },
    };
    function executer() {
      const rows = (tables[table] ||= []);
      if (erreurs[table] && erreurs[table].op === e.op) return { data: null, error: { message: erreurs[table].message } };
      if (e.op === "insert" || e.op === "upsert") {
        const arr = (Array.isArray(e.val) ? e.val : [e.val]).map((r) => ({ id: `${table}-${rows.length + 1}-${Math.random().toString(16).slice(2, 8)}`, ...r }));
        rows.push(...arr); ecrits.push({ table, op: e.op, rows: arr, opts: e.opts });
        return { data: e.single ? arr[0] : arr, error: null };
      }
      if (e.op === "update") { const vis = rows.filter((r) => e.filtres.every((f) => f(r))); vis.forEach((r) => Object.assign(r, e.val)); ecrits.push({ table, op: "update", rows: vis }); return { data: null, error: null }; }
      let res = rows.filter((r) => e.filtres.every((f) => f(r)));
      if (e.lim) res = res.slice(0, e.lim);
      return { data: res, error: null };
    }
    return b;
  };
  return { from, ecrits, tables, lus: new Set() };
}
const tracer = (base) => ({ ...base, from: (t) => { base.lus.add(t); return base.from(t); } });
function fauxModele({ echoue = [] } = {}) {
  const appels = [];
  return {
    appels,
    messages: {
      async create(p, opts) {
        appels.push({ p, opts });
        const contenu = p.messages[0].content;
        const sujet = (contenu.match(/rubrique « ([^»]+) »/) || [])[1] || "recap";
        if (echoue.some((s) => contenu.includes(s))) throw Object.assign(new Error("Request timed out."), { name: "APIConnectionTimeoutError" });
        const lien = (contenu.match(/ {2}Lien : (\S+)/) || [])[1];
        const texte = JSON.stringify({ titre: `Exemple fictif : ${sujet}`, chapo: "Fait fictif publié le 11 décembre 2026.", corps: "Explication fictive.", impact: "Rien de concret à ce stade.", sources: [lien] });
        return { stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 500 }, content: [{ type: "text", text: texte }] };
      },
    },
  };
}
const passage = (supabase, { modele = fauxModele(), envoyer, env = { ANTHROPIC_API_KEY: "cle-fictive", RESEND_KEY: "cle-fictive" }, ia, Bmod = B } = {}) => {
  const { passageBrouillons } = require(join(racine, CRON));
  const envois = [];
  const o = {
    B: Bmod, Q, edition: LUNDI, declencheur: "manuel", env, modele: "modele-fictif", creerModele: () => modele,
    ia: ia || { chargerConfigIA: async () => ({ active: true, plafond_eur_global_mois: 200 }), statsJobs: async () => ({ count: 0, cout: 0 }), calculerCout: () => 0.01 },
    envoyer: envoyer || (async (message, idem) => { envois.push({ message, idem }); return { ok: true, id: "fictif" }; }),
  };
  return passageBrouillons(supabase, o).then((r) => ({ r, envois, modele }));
};
const baseDuLundi = () => fausseBase({
  invest_quotidien_elements: ELEMENTS.map((e) => ({ ...e })),
  invest_quotidien_passages: [{ id: "p1", edition: LUNDI, statut: "termine", debut_le: "2026-12-14T05:15:00Z" }],
  invest_quotidien_collectes: Q.SOURCES_QUOTIDIEN.map((s) => ({ passage_id: "p1", source_id: s.id, statut: s.id === "anil" ? "echec" : "reussie" })),
});

test("10. passage complet : 5 brouillons, presse et taux de référence jamais envoyés au modèle, UN e-mail à Matthieu seul, journal IA", async () => {
  const base = baseDuLundi(); const sb = tracer(base);
  const { r, envois, modele } = await passage(sb);
  assert.equal(r.rediges, 5); assert.equal(r.echecs, 0);
  assert.equal(modele.appels.length, 5);
  for (const a of modele.appels) {
    for (const e of PRESSE_ET_REFERENCE) assert.ok(!a.p.messages[0].content.includes(e.lien), "matière sans presse ni référence");
    assert.equal(a.opts.maxRetries, 0); assert.ok(a.opts.timeout <= 45000);
  }
  assert.equal(envois.length, 1, "un seul e-mail");
  assert.deepEqual(envois[0].message.to, [MATTHIEU]);
  assert.ok(!("cc" in envois[0].message) && !("bcc" in envois[0].message));
  assert.match(envois[0].message.subject, /5 brouillons à valider/);
  assert.match(envois[0].message.text, /Source indisponible ce matin .* ANIL/);
  const arts = base.tables.invest_quotidien_articles;
  assert.equal(arts.length, 5);
  assert.ok(arts.every((a) => a.statut === "brouillon" && a.mention === B.MENTION_ARTICLE && a.sources.length >= 1));
  assert.deepEqual(arts.map((a) => [a.sujet, a.valideur_requis]), [["taux", "conseiller"], ["lois", "matthieu"], ["fiscalite", "matthieu"], ["marche", "conseiller"], ["recap_week_end", "matthieu"]]);
  assert.equal(base.ecrits.find((w) => w.table === "invest_quotidien_articles").opts.onConflict, "edition,sujet");
  const jobs = base.tables.ia_jobs;
  assert.equal(jobs.length, 5);
  assert.ok(jobs.every((j) => j.tache === "quotidien_brouillons" && j.statut === "en_attente_validation" && j.utilisateur_email === null && j.cout_eur === 0.01));
  const red = base.tables.invest_quotidien_redactions[0];
  assert.deepEqual([red.statut, red.email_statut, red.email_motif], ["termine", "envoye", null]);
  assert.equal(red.resume.email, `envoyé à ${MATTHIEU}`);
  const lus = [...base.lus].sort();
  assert.deepEqual(lus, ["ia_jobs", "invest_quotidien_articles", "invest_quotidien_collectes", "invest_quotidien_elements", "invest_quotidien_passages", "invest_quotidien_redactions"],
    "aucune table de clients, d'utilisateurs ni du portail n'est lue");
  // Relance le même jour : rien n'est refait, l'e-mail dit pourquoi.
  const re = await passage(sb);
  assert.equal(re.modele.appels.length, 0);
  assert.match(re.envois[0].message.text, /déjà été reprises dans des brouillons/);
});
test("11. une liste de destinataires trafiquée n'envoie RIEN (verrou avant l'envoi) ; l'échec est noté", async () => {
  const base = baseDuLundi();
  const Btrafique = { ...B, construireEmailQuotidien: (p) => ({ ...B.construireEmailQuotidien(p), to: [MATTHIEU, "client@exemple.fr"] }) };
  const { envois, r } = await passage(base, { Bmod: Btrafique });
  assert.equal(envois.length, 0, "aucun envoi");
  assert.match(r.email, /^echec : Quotidien : envoi refusé/);
  assert.equal(base.tables.invest_quotidien_redactions[0].email_statut, "echec");
  const Bclient = { ...B, construireEmailQuotidien: (p) => ({ ...B.construireEmailQuotidien(p), to: ["client@exemple.fr"] }) };
  assert.equal((await passage(baseDuLundi(), { Bmod: Bclient })).envois.length, 0);
});
test("12. échec d'un sujet visible ; coupe-circuit IA : aucun appel, e-mail qui le dit ; clé absente ; quotas illisibles = pas d'appel", async () => {
  const echec = await passage(baseDuLundi(), { modele: fauxModele({ echoue: ["Fiscalité"] }) });
  assert.equal(echec.r.rediges, 4); assert.equal(echec.r.echecs, 1);
  assert.match(echec.envois[0].message.text, /Rédaction en échec — Fiscalité : pas de réponse du modèle en 40 s/);
  const coupe = await passage(baseDuLundi(), { ia: { chargerConfigIA: async () => ({ active: false }), statsJobs: async () => ({ cout: 0 }), calculerCout: () => 0 } });
  assert.equal(coupe.modele.appels.length, 0);
  assert.match(coupe.envois[0].message.text, /coupe-circuit/);
  assert.deepEqual(coupe.envois[0].message.to, [MATTHIEU]);
  const plafond = await passage(baseDuLundi(), { ia: { chargerConfigIA: async () => ({ active: true, plafond_eur_global_mois: 10 }), statsJobs: async () => ({ cout: 10 }), calculerCout: () => 0 } });
  assert.equal(plafond.modele.appels.length, 0); assert.match(plafond.envois[0].message.text, /plafond mensuel IA de 10 € atteint/);
  const sansCle = await passage(baseDuLundi(), { env: { RESEND_KEY: "x" } });
  assert.equal(sansCle.modele.appels.length, 0); assert.match(sansCle.envois[0].message.text, /clé du service IA absente/);
  const illisible = await passage(baseDuLundi(), { ia: { chargerConfigIA: async () => { throw new Error("panne"); }, statsJobs: async () => ({ cout: 0 }), calculerCout: () => 0 } });
  assert.equal(illisible.modele.appels.length, 0, "fail-closed comme /api/ai");
});
test("13. collecte absente, lecture impossible, rien de nouveau : e-mail distinct à chaque fois ; envoi Resend refusé noté", async () => {
  const sansCollecte = fausseBase({ invest_quotidien_elements: [] });
  assert.match((await passage(sansCollecte)).envois[0].message.text, /La collecte des sources de ce matin n'a pas eu lieu/);
  const ko = fausseBase({}, { invest_quotidien_elements: { op: "select", message: "délai dépassé" } });
  const k = await passage(ko);
  assert.equal(k.modele.appels.length, 0);
  assert.match(k.envois[0].message.text, /lecture des éléments collectés impossible/);
  const rien = fausseBase({ invest_quotidien_elements: [], invest_quotidien_passages: [{ id: "p", edition: LUNDI, statut: "termine" }], invest_quotidien_collectes: Q.SOURCES_QUOTIDIEN.map((s) => ({ passage_id: "p", source_id: s.id, statut: "reussie" })) });
  assert.match((await passage(rien)).envois[0].message.text, /aucune nouvelle publication officielle collectée/);
  const refus = fausseBase({ invest_quotidien_elements: [] });
  const rr = await passage(refus, { envoyer: async () => ({ ok: false, code: "cle" }) });
  assert.equal(refus.tables.invest_quotidien_redactions[0].email_statut, "echec");
  assert.match(rr.r.email, /clé d'envoi d'e-mails absente/);
});
test("14. job : garde du créneau (6 h Paris seulement pour le passage planifié), week-end sans passage sauf force=1 ; aucune autre voie d'envoi", () => {
  const c = sansCommentaires(lire(CRON));
  assert.match(c, /if \(!Q\.estJourOuvre\(edition\) && !force\)/);
  assert.match(c, /if \(declencheur === "planifie" && t && Number\.isInteger\(t\.hour\) && t\.hour !== 6\)/);
  assert.equal([...c.matchAll(/o\.envoyer\(/g)].length, 1, "un seul envoi");
  assert.match(c, /const to = B\.verrouDestinataires\(email\.to\);\s+const r = await o\.envoyer\(\{ from: [^,]+, to, subject/);
  assert.ok(!/functions\.invoke|\/api\/send-email|gmail|GOOGLE_APPS_SCRIPT|api\.resend\.com/.test(c), "aucun autre canal");
  assert.ok(!/invest_clients|portail_|utilisateurs|invest_prospects|clients\b/.test(c.replace(/invest_quotidien_\w+/g, "")), "aucune table de clients ni d'utilisateurs");
  assert.ok(!/@[\w-]+\.\w/.test(c.replace(/onboarding@resend\.dev/, "")), "aucune adresse en dur dans le job (elle vient du module)");
  assert.match(c, /modele: require\("\.\.\/_ia\/taches\/ping"\)\.modele/, "modèle de la tâche de référence du socle IA");
  assert.match(c, /require\("@anthropic-ai\/sdk"\)/);
  assert.match(c, /chargerConfigIA: ai\.chargerConfigIA, statsJobs: ai\.statsJobs, calculerCout: ai\.calculerCout/);
  const ai = lire("api/ai.js");
  assert.match(ai, /module\.exports\.calculerCout = calculerCout;\nmodule\.exports\.chargerConfigIA = chargerConfigIA;\nmodule\.exports\.statsJobs = statsJobs;/);
  // Le constructeur de l'e-mail n'est utilisé que par ce job.
  const fichiers = (d) => readdirSync(join(racine, d)).flatMap((f) => { const p = join(racine, d, f); return statSync(p).isDirectory() ? (f === "node_modules" ? [] : fichiers(relative(racine, p))) : [relative(racine, p)]; });
  const usages = ["src", "api", "supabase/functions"].flatMap(fichiers).filter((f) => /\.(m?js|jsx|ts)$/.test(f) && readFileSync(join(racine, f), "utf8").includes("construireEmailQuotidien("));
  assert.deepEqual(usages.sort(), [CRON, "src/Invest/quotidien/quotidienBrouillons.mjs"].sort());
});
test("15. module pur : ni base, ni horloge, ni réseau ; façade .js", () => {
  const m = sansCommentaires(lire("src/Invest/quotidien/quotidienBrouillons.mjs"));
  assert.ok(!/supabase|new Date\(|Date\.now|fetch\(|process\.env|require\(/.test(m));
  assert.equal(lire("src/Invest/quotidien/quotidienBrouillons.js").trim().split("\n").pop(), 'export * from "./quotidienBrouillons.mjs";');
});

// ── 6. Migration ─────────────────────────────────────────────────────────────────────────────────────
const INSTR = CODE.replace(/comment on [\s\S]*?';\n/g, "");
test("16. migration : 2 tables, 2 index, 1 fonction, 4 policies ; aucune suppression ; aucune écriture directe des utilisateurs ; jamais invest_dossier_etapes", () => {
  const creations = [...INSTR.matchAll(/\bcreate\s+(or\s+replace\s+)?(table|view|function|policy|index)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["table public.invest_quotidien_redactions", "index invest_quotidien_redactions_debut_idx", "table public.invest_quotidien_articles",
    "index invest_quotidien_articles_file_idx", "policy profero_collaborateurs_seulement", "policy invest_quotidien_redactions_lecture",
    "policy profero_collaborateurs_seulement", "policy invest_quotidien_articles_lecture", "function public.invest_quotidien_decider_article"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(INSTR), "aucune suppression");
  assert.ok(!/invest_dossier_etapes|invest_clients|portail_client_id/.test(INSTR));
  for (const t of ["invest_quotidien_redactions", "invest_quotidien_articles"]) {
    const b = blancs(INSTR);
    assert.ok(b.includes(`alter table public.${t} enable row level security;`));
    assert.ok(b.includes(`create policy profero_collaborateurs_seulement on public.${t} as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));`));
    assert.ok(b.includes(`for select to authenticated using ((select public.invest_peut_voir('actualites')));`));
    assert.ok(b.includes(`revoke all on public.${t} from public, anon, authenticated; grant select on public.${t} to authenticated; grant select, insert, update on public.${t} to service_role;`));
  }
  assert.ok(!/grant (insert|update|delete|all)[^;]*to authenticated/i.test(INSTR), "aucun droit d'écriture pour authenticated");
  assert.equal([...INSTR.matchAll(/security definer/gi)].length, 1, "une seule fonction SECURITY DEFINER");
  assert.match(blancs(INSTR), /language plpgsql security definer set search_path = public as \$\$/);
  assert.match(blancs(INSTR), /revoke all on function public\.invest_quotidien_decider_article\(uuid, text, text\) from public, anon; grant execute on function public\.invest_quotidien_decider_article\(uuid, text, text\) to authenticated;/);
  const f = INSTR.slice(INSTR.indexOf("create or replace function"), INSTR.indexOf("$$;", INSTR.indexOf("create or replace function")));
  assert.deepEqual([...f.matchAll(/(insert into|update|delete from) public\.(\w+)/g)].map((m) => `${m[1]} ${m[2]}`), ["update invest_quotidien_articles"]);
  assert.ok(!/\bexecute\s/i.test(f), "aucun SQL dynamique");
});
test("17. migration : créneau lun-ven 6 h 45 Paris (4h45 et 5h45 UTC, garde sur l'heure de Paris), clé du Vault, URL du dispatcher ; retour arrière", () => {
  const b = blancs(CODE);
  assert.match(b, /select cron\.schedule\( 'quotidien_brouillons', '45 4,5 \* \* 1-5',/);
  assert.match(b, /if extract\(hour from \(now\(\) at time zone 'Europe\/Paris'\)\) <> 6 then return;/);
  assert.match(CODE, /url := 'https:\/\/planning-chantiers\.vercel\.app\/api\/cron-dispatcher\?job=quotidien_brouillons'/);
  assert.match(CODE, /where name = 'cron_secret'/);
  const rb = blancs(lire(ROLLBACK));
  assert.ok(rb.indexOf("cron.unschedule") < rb.indexOf("sauvegarde_20261214b as") && rb.indexOf("sauvegarde_20261214b as") < rb.indexOf("drop table if exists public.invest_quotidien_articles"));
  assert.match(rb, /drop function if exists public\.invest_quotidien_decider_article\(uuid, text, text\);/);
  assert.match(rb, /create policy profero_collaborateurs_seulement on public\.%I as restrictive/);
});

// ── 7. Sur un VRAI PostgreSQL (PGlite) ───────────────────────────────────────────────────────────────
const ID_M = "00000000-0000-0000-0000-0000000000d1", ID_EDL = "00000000-0000-0000-0000-0000000000d2";
const JM = jeton(ID_M, MATTHIEU), JEDL = jeton(ID_EDL, "edl@test.fr");
const PRE = `
create schema if not exists cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
create or replace function public.invest_role_courant() returns text language sql stable security definer set search_path = public as $$
  select role from utilisateurs where email = auth.email() and actif limit 1 $$;
insert into auth.users (id, email) values ('${ID_M}', '${MATTHIEU}'), ('${ID_EDL}', 'edl@test.fr');
insert into public.utilisateurs (email, nom, role, actif) values ('${MATTHIEU}', 'Matthieu', 'admin', true), ('edl@test.fr', 'EDL', 'agent_edl', true);
`;
let DB = null;
async function base() {
  if (DB) return DB;
  const db = await nouvelleBase([]);
  await db.exec(PRE);
  await db.exec(SQL);
  DB = db; return db;
}
let jourArticle = 0;
/** Insère un brouillon (en tant que serveur) ; chaque appel prend une édition différente (unicité édition × sujet). */
const insererArticle = (db, sujet, rubriques) => {
  const edition = Q.ajouterJours("2027-01-01", jourArticle++);
  return db.query(`insert into public.invest_quotidien_articles (edition, sujet, rubriques, valideur_requis, titre, chapo, corps, impact, sources)
    values ($1, $2, $3, case when $3::text[] && array['lois','fiscalite','jurisprudence'] then 'matthieu' else 'conseiller' end, 'Titre fictif', 'Chapô fictif', 'Corps fictif', 'Impact fictif',
    '[{"nom":"Source fictive","lien":"https://exemple.invalid/1","date_publication":"2026-12-11"}]'::jsonb) returning id`, [edition, sujet, rubriques]).then((r) => r.rows[0].id);
};
const decider = (db, j, id, d, motif = null) => sous(db, "authenticated", j, `select public.invest_quotidien_decider_article($1, $2, $3) as r`, [id, d, motif]);

test("18. base : lecture pour les collaborateurs Invest, rien pour un client ni un anonyme ; aucune écriture directe", async () => {
  const db = await base();
  const id = await insererArticle(db, "taux", ["taux"]);
  assert.equal((await sous(db, "authenticated", J.commercial, `select id from public.invest_quotidien_articles`)).rows.length, 1);
  assert.equal((await sous(db, "authenticated", J.client, `select id from public.invest_quotidien_articles`)).rows.length, 0);
  assert.ok((await sous(db, "anon", null, `select id from public.invest_quotidien_articles`)).erreur, "anonyme refusé");
  assert.ok((await sous(db, "authenticated", JM, `update public.invest_quotidien_articles set statut = 'valide', decide_le = now(), decide_par_email = '${MATTHIEU}' where id = $1`, [id])).erreur, "pas d'UPDATE direct, même pour Matthieu");
  assert.ok((await sous(db, "authenticated", J.admin, `insert into public.invest_quotidien_articles (edition, sujet, rubriques, valideur_requis, titre, chapo, corps, impact, sources) values ('2026-12-15','taux','{taux}','conseiller','t','c','c','i','[{}]')`)).erreur);
  assert.ok((await sous(db, "authenticated", J.admin, `insert into public.invest_quotidien_redactions (edition) values ('2026-12-15')`)).erreur);
  assert.ok((await sous(db, "anon", null, `select public.invest_quotidien_decider_article($1, 'valide', null)`, [id])).erreur, "fonction refusée à anon");
});
test("19. base : un conseiller (commercial) valide un article de taux ; il ne peut ni valider ni refuser une loi, une fiscalité, une jurisprudence", async () => {
  const db = await base();
  const taux = await insererArticle(db, "conditions_bancaires", ["conditions_bancaires"]);
  assert.deepEqual((await decider(db, J.commercial, taux, "valide")).rows, [{ r: "valide" }]);
  const ligne = (await db.query(`select statut, decide_par_email, decide_le is not null as date from public.invest_quotidien_articles where id = $1`, [taux])).rows[0];
  assert.deepEqual(ligne, { statut: "valide", decide_par_email: "commercial@test.fr", date: true });
  for (const r of ["lois", "fiscalite", "jurisprudence"]) {
    const id = await insererArticle(db, r, [r]);
    for (const j of [J.commercial, J.admin]) {
      const v = await decider(db, j, id, "valide");
      assert.match(String(v.erreur?.message), /Seul Matthieu peut valider un article de loi, de fiscalité ou de jurisprudence/, `${r} validé par un autre que Matthieu`);
      assert.match(String((await decider(db, j, id, "refuse", "motif fictif")).erreur?.message), /Seul Matthieu/);
    }
    assert.equal((await db.query(`select statut from public.invest_quotidien_articles where id = $1`, [id])).rows[0].statut, "brouillon");
  }
  const multi = await insererArticle(db, "recap_week_end", ["taux", "lois"]);
  assert.match(String((await decider(db, J.commercial, multi, "valide")).erreur?.message), /Seul Matthieu/, "plusieurs rubriques : la plus stricte");
});
test("20. base : Matthieu valide une loi ; refus avec motif obligatoire ; déjà décidé ; agent EDL, ouvrier, client refusés", async () => {
  const db = await base();
  const loi = await insererArticle(db, "lois", ["lois"]);
  assert.deepEqual((await decider(db, JM, loi, "valide")).rows, [{ r: "valide" }]);
  assert.equal((await db.query(`select decide_par_email from public.invest_quotidien_articles where id = $1`, [loi])).rows[0].decide_par_email, MATTHIEU);
  assert.match(String((await decider(db, JM, loi, "refuse", "x")).erreur?.message), /déjà décidé/);
  const fisc = await insererArticle(db, "fiscalite", ["fiscalite"]);
  assert.match(String((await decider(db, JM, fisc, "refuse")).erreur?.message), /motif/);
  assert.deepEqual((await decider(db, JM, fisc, "refuse", "  Source trop succincte (fictif)  ")).rows, [{ r: "refuse" }]);
  assert.equal((await db.query(`select motif_refus from public.invest_quotidien_articles where id = $1`, [fisc])).rows[0].motif_refus, "Source trop succincte (fictif)");
  const marche = await insererArticle(db, "marche", ["marche"]);
  assert.match(String((await decider(db, JEDL, marche, "valide")).erreur?.message), /pas d'accès|rôle non autorisé/);
  assert.ok((await decider(db, J.ouvrier, marche, "valide")).erreur);
  assert.ok((await decider(db, J.client, marche, "valide")).erreur, "client du portail refusé");
  assert.ok((await decider(db, J.libre, marche, "valide")).erreur);
  assert.match(String((await decider(db, J.commercial, marche, "publier")).erreur?.message), /Décision inconnue/);
  assert.equal((await db.query(`select statut from public.invest_quotidien_articles where id = $1`, [marche])).rows[0].statut, "brouillon");
});
test("21. base : les contraintes tiennent même pour le serveur (valideur calculé, loi validée par Matthieu seul, mention, source, « ! »)", async () => {
  const db = await base();
  const essai = (sql) => db.query(sql).then(() => null, (e) => e.message);
  const v = `'2026-12-16', 'Titre', 'Chapô', 'Corps', 'Impact', '[{"lien":"https://exemple.invalid"}]'::jsonb`;
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis) values (${v}, 'lois', '{lois}', 'conseiller')`)), /invest_quotidien_articles_valideur/);
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis, statut, decide_le, decide_par_email) values (${v}, 'lois', '{lois}', 'matthieu', 'valide', now(), 'commercial@test.fr')`)), /validation_matthieu/);
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis, statut) values (${v}, 'taux', '{taux}', 'conseiller', 'valide')`)), /invest_quotidien_articles_decision/);
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis, mention) values (${v}, 'taux', '{taux}', 'conseiller', 'autre mention')`)), /mention/);
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis) values ('2026-12-16', 'Titre', 'c', 'c', 'i', '[]'::jsonb, 'taux', '{taux}', 'conseiller')`)), /sources/);
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis) values ('2026-12-16', 'Titre !', 'c', 'c', 'i', '[{}]'::jsonb, 'taux', '{taux}', 'conseiller')`)), /textes/);
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis) values (${v}, 'presse', '{marche}', 'conseiller')`)), /sujet/);
  await db.query(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis) values (${v}, 'taux', '{taux}', 'conseiller')`);
  assert.match(String(await essai(`insert into public.invest_quotidien_articles (edition, titre, chapo, corps, impact, sources, sujet, rubriques, valideur_requis) values (${v}, 'taux', '{taux}', 'conseiller')`)), /un_par_sujet/);
  const job = (await db.query(`select schedule from cron.job where jobname = 'quotidien_brouillons'`)).rows;
  assert.deepEqual(job, [{ schedule: "45 4,5 * * 1-5" }]);
});

// ── 8. Branchements : dispatcher, écran, workflow, journal, accès ───────────────────────────────────
test("22. dispatcher : job quotidien_brouillons par ?job= seulement ; accès inchangé (aucune nouvelle page)", () => {
  const d = lire("api/cron-dispatcher.js");
  assert.match(d, /const \{ runQuotidienBrouillons \} = require\("\.\/_cron\/cron-quotidien-brouillons\.js"\);/);
  assert.match(d, /quotidien_brouillons: \{\s+fenetre: null,\s+run: \(req, supabase, t\) => runQuotidienBrouillons\(req, supabase, t\),/);
  assert.ok(!/quotidien_brouillons|brouillon/i.test(lire("src/access.js")), "src/access.js inchangé");
});
test("23. écran : file en tête de la page, états distincts, boutons grisés avec la raison, décision par la fonction de base seulement", async () => {
  const page = sansCommentaires(lire("src/Invest/quotidien/Actualites.jsx"));
  assert.match(page, /fileValidation=\{<FileValidation T=\{T\} profil=\{profil\} \/>\}/);
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(page));
  const fv = sansCommentaires(lire("src/Invest/quotidien/FileValidation.jsx"));
  assert.deepEqual([...fv.matchAll(/\.(insert|update|upsert|delete|rpc)\(/g)].map((m) => m[0]), [".rpc("]);
  assert.match(fv, /supabase\.rpc\("invest_quotidien_decider_article", \{ p_article: id, p_decision: decision, p_motif: motif \|\| null \}\)/);
  assert.match(sansCommentaires(lire("src/Invest/quotidien/ActualitesEcran.jsx")), /\{fileValidation\}/);
  const ecr = sansCommentaires(lire("src/Invest/quotidien/FileValidationEcran.jsx"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(/.test(ecr), "écran : ni base ni horloge");
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-quotidien-brouillons");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "file-validation.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/quotidien/FileValidationEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node", packages: "external", logLevel: "silent", jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666", surface: "#fff", border: "#eee", accent: "#d6a84c" };
  const rendu = (lecture, utilisateur) => renderToStaticMarkup(React.createElement(M.default, { T, etat: B.etatFileValidation(lecture, utilisateur) }));
  assert.match(rendu(undefined, {}), /data-file-validation="chargement"/);
  assert.match(rendu({ data: null, error: { code: "42P01", message: "relation \"public.invest_quotidien_articles\" does not exist" } }, {}), /data-file-validation="base_pas_a_jour"/);
  const err = rendu({ data: null, error: { message: "Failed to fetch" } }, {});
  assert.ok(err.includes('data-file-validation="erreur"') && err.includes('role="alert"') && err.includes("Cela ne veut pas dire qu&#x27;il n&#x27;y en a pas"), err);
  assert.match(rendu({ data: [], error: null }, {}), /data-file-validation="vide"/);
  const arts = [
    { id: "a1", edition: LUNDI, sujet: "lois", rubriques: ["lois"], valideur_requis: "matthieu", titre: "Exemple fictif : loi", chapo: "c", corps: "c", impact: "i", mention: B.MENTION_ARTICLE, sources: [{ nom: "Légifrance", lien: "https://exemple.invalid/l", date_publication: "2026-12-11" }], alertes: { chiffres_non_retrouves: ["4.75"] }, statut: "brouillon" },
    { id: "a2", edition: LUNDI, sujet: "taux", rubriques: ["taux"], valideur_requis: "conseiller", titre: "Exemple fictif : taux", chapo: "c", corps: "c", impact: "i", mention: B.MENTION_ARTICLE, sources: [{ nom: "Banque de France", lien: "https://exemple.invalid/t", date_publication: null }], alertes: {}, statut: "brouillon" },
  ];
  const conseiller = rendu({ data: arts, error: null }, { email: "x@groupe-profero.com", role: "commercial", peutVoirActualites: true });
  assert.ok(conseiller.includes('data-file-validation="brouillons"'), conseiller.slice(0, 300));
  // Ordre de la file : édition, puis rubriques dans l'ordre (taux avant lois).
  assert.ok(conseiller.indexOf('data-brouillon="taux"') < conseiller.indexOf('data-brouillon="lois"'), "taux avant lois");
  const loi = conseiller.slice(conseiller.indexOf('data-brouillon="lois"'));
  assert.ok(loi.includes("À valider par Matthieu") && loi.includes("Seul Matthieu peut valider") && /<button type="button" data-valider="true" disabled=""/.test(loi), loi);
  assert.ok(loi.includes("Chiffres à vérifier") && loi.includes("Information générale, ne constitue pas un conseil personnalisé."), "alerte et mention");
  const tx = conseiller.slice(conseiller.indexOf('data-brouillon="taux"'), conseiller.indexOf('data-brouillon="lois"'));
  assert.ok(tx.includes("À valider par un conseiller") && /<button type="button" data-valider="true"(?! disabled)/.test(tx) && tx.includes("date de publication non indiquée par la source"), tx);
  const m = rendu({ data: arts, error: null }, { email: MATTHIEU, role: "admin", peutVoirActualites: true });
  assert.ok(m.includes('data-valider="true"') && !m.includes('data-valider="true" disabled'), "Matthieu peut décider des deux");
});
test("24. workflow (une étape dans un lot existant) et journal des mises à jour (en tête, langage métier)", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.equal([...wf.matchAll(/run: node scripts\/verif-quotidien-brouillons\.mjs/g)].length, 1);
  const i = wf.indexOf("run: node scripts/verif-quotidien-brouillons.mjs");
  assert.ok(i > wf.indexOf("\n  dependances-1:") && i < wf.indexOf("\n  dependances-2:"), "lot dependances-1 (npm ci + PGlite)");
  assert.match(wf.slice(wf.lastIndexOf("- name:", i), i), /if: \$\{\{ !cancelled\(\) \}\}/);
  const j = lire("src/Renovation/journalMaj.js");
  // Entrée repérée par son contenu, pas par sa position : une mise à jour plus récente peut la précéder.
  const ancre = j.indexOf("brouillons d'articles rédigés chaque matin", j.indexOf("export const JOURNAL_MAJ"));
  assert.ok(ancre > 0, "entrée « brouillons d'articles » présente");
  const d0 = j.lastIndexOf("date:", ancre), d1 = j.indexOf("date:", d0 + 5);
  const e = j.slice(d0, d1);
  assert.match(e, /^date: "2026-12-14",\s+type: "nouveaute"/);
  for (const m of ["brouillons d'articles", "avant 7 h", "à l'adresse Profero de Matthieu, et à elle seule", "lois, fiscalité et jurisprudence par Matthieu seulement", "Brouillons à valider", "titres de presse et les taux de référence"]) assert.ok(e.includes(m), m);
  assert.ok(!/\.mjs|supabase|policy|SECURITY|rpc|pg_cron/i.test(e), "langage métier");
});

await lancer();
