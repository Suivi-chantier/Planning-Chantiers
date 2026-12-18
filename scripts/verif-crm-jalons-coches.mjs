#!/usr/bin/env node
// Projet « CRM Clients — frise en 4 phases », tâche 2 : jalons cochés à la main.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-crm-jalons-coches.mjs
//
// Vérifie (exemple issu des tests, données fictives — aucune donnée réelle) :
//   1. la migration 20261217123355 est purement additive : create table / policy seulement, aucun drop, aucun alter
//      d'une table existante, aucune fonction SECURITY DEFINER, aucune reprise (aucun insert), aucun droit de
//      suppression ; policy RESTRICTIVE profero_collaborateurs_seulement ; liste du check = les 15 clés de JALONS_CRM ;
//   2. sur un VRAI PostgreSQL (PGlite, banc commun Invest) : RLS, policies sur le modèle invest_dossier_* (CRM +
//      restrictive), collaborateurs CRM oui, ouvrier / client / sans fiche / anon non ; jalon inconnu, « fait » sans
//      date, doublon refusés ; suppression refusée même pour l'admin ; décocher = état « annule » daté ;
//   3. préparation d'un cochage : date future refusée, jalon déjà prouvé par les données non cochable, dossier clos
//      en consultation seule, décocher sans cochage refusé ; insert puis update de la même ligne ;
//   4. cocher le dernier jalon d'une phase fait passer à la phase suivante (calculé, rien d'autre écrit) ; décocher
//      revient en arrière ; « sans objet » à la main ne bloque pas ;
//   5. bloc « Jalons » de la fiche : branché dans les deux fiches, n'écrit que invest_dossier_jalons (jamais de
//      suppression, jamais la phase), lecture impossible dite, pas de débordement horizontal ; workflow, journal.
import assert from "node:assert/strict";
import { ID, J, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import * as P from "../src/Invest/crm/phasesCrm.mjs";
import * as C from "../src/Invest/crm/jalonsCoches.mjs";
import { CLES_ETAPES } from "../src/Invest/dossiers/parcours.mjs";

const FICHIER = "supabase/migrations/20261217123355_invest_dossier_jalons.sql";
const MIG = lire(FICHIER);
const sansCommentaires = (src) => src.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const SQL = sansCommentaires(MIG).toLowerCase();
const T = "public.invest_dossier_jalons";
const { test, lancer } = lanceur();

// ── 1. Lecture de la migration ──────────────────────────────────────────────
test("1. migration purement additive, restrictive 3a, check = les 15 clés de JALONS_CRM, aucune reprise", () => {
  assert.ok(!/retour/i.test(FICHIER), "le mot « retour » est interdit dans le nom");
  for (const interdit of [/\bdrop\b/, /security\s+definer/, /\binsert\s+into\b/, /\bupdate\s+public\./, /\bdelete\s+from\b/, /\btruncate\b/, /create\s+or\s+replace/]) {
    assert.ok(!interdit.test(SQL), `interdit : ${interdit}`);
  }
  for (const m of SQL.matchAll(/alter\s+table\s+([\w.]+)/g)) assert.equal(m[1], T, "alter seulement sur la nouvelle table");
  assert.match(SQL, /create table public\.invest_dossier_jalons/);
  assert.match(SQL, /grant select, insert, update on public\.invest_dossier_jalons to authenticated;/);
  assert.ok(!/grant[^;]*delete/.test(SQL), "aucun droit de suppression");
  assert.match(SQL, /create policy profero_collaborateurs_seulement on public\.invest_dossier_jalons as restrictive for all to authenticated\s+using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(SQL, /create policy invest_dossier_jalons_crm on public\.invest_dossier_jalons for all to authenticated\s+using \(\(select public\.invest_peut_voir\('crm'\)\)\) with check \(\(select public\.invest_peut_voir\('crm'\)\)\);/);
  const liste = SQL.match(/jalon\s+text not null check \(jalon in \(([^)]*)\)\)/);
  assert.ok(liste, "check sur la liste des jalons");
  const cles = [...liste[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(cles, P.JALONS_CRM.map((j) => j.cle));
});

// ── 2. Base réelle embarquée ────────────────────────────────────────────────
const base = () => nouvelleBase([FICHIER]);
const coche = (db, j, jalon, cols = "etat, date_jalon", vals = "'fait', '2026-12-01'") =>
  sous(db, "authenticated", j, `insert into ${T} (dossier_id, jalon, ${cols}) values ('${ID.d2}', '${jalon}', ${vals}) returning id`);
const n = async (db) => (await db.query(`select count(*)::int n from ${T}`)).rows[0].n;

test("2. accès : admin et commercial cochent et lisent ; ouvrier, sans fiche, client, jeton falsifié, anon : rien", async () => {
  const db = await base();
  assert.equal((await coche(db, J.admin, "visites")).erreur, null);
  assert.equal((await coche(db, J.commercial, "offre_pret")).erreur, null);
  for (const j of [J.admin, J.commercial]) assert.equal((await sous(db, "authenticated", j, `select * from ${T}`)).rows.length, 2);
  for (const [nom, j] of [["ouvrier", J.ouvrier], ["sans fiche", J.libre], ["client", J.client], ["jeton falsifié", J.commercialFalsifie]]) {
    assert.equal((await sous(db, "authenticated", j, `select * from ${T}`)).rows.length, 0, `lecture : ${nom}`);
    assert.ok((await coche(db, j, "travaux")).erreur, `cochage : ${nom}`);
  }
  assert.ok((await sous(db, "anon", null, `select * from ${T}`)).erreur, "anon");
  assert.equal(await n(db), 2);
});

test("3. règles de la table : jalon inconnu, « fait » sans date, doublon refusés ; décocher = « annule » daté ; suppression refusée", async () => {
  const db = await base();
  assert.ok((await coche(db, J.admin, "inconnu")).erreur, "jalon inconnu");
  assert.ok((await coche(db, J.admin, "visites", "etat", "'fait'")).erreur, "fait sans date");
  assert.ok((await coche(db, J.admin, "visites", "etat, date_jalon", "'termine', '2026-12-01'")).erreur, "état inconnu");
  assert.equal((await coche(db, J.admin, "travaux", "etat", "'sans_objet'")).erreur, null, "sans objet sans date accepté");
  assert.equal((await coche(db, J.admin, "visites")).erreur, null);
  assert.ok((await coche(db, J.admin, "visites")).erreur, "une ligne au plus par mission et par jalon");
  assert.ok((await sous(db, "authenticated", J.admin, `update ${T} set etat='annule' where jalon='visites'`)).erreur, "annule sans date d'annulation");
  assert.equal((await sous(db, "authenticated", J.admin, `update ${T} set etat='annule', annule_le=now() where jalon='visites' returning id`)).rows.length, 1);
  assert.ok((await sous(db, "authenticated", J.admin, `delete from ${T}`)).erreur, "suppression refusée");
  assert.equal(await n(db), 2);
  const pol = (await db.query(`select policyname, permissive from pg_policies where tablename='invest_dossier_jalons' order by 1`)).rows.map((r) => `${r.policyname}:${r.permissive}`);
  assert.deepEqual(pol, ["invest_dossier_jalons_crm:PERMISSIVE", "profero_collaborateurs_seulement:RESTRICTIVE"]);
  assert.equal((await db.query(`select relrowsecurity r from pg_class where oid='${T}'::regclass`)).rows[0].r, true);
  assert.equal((await db.query(`select has_table_privilege('anon','${T}','select') a`)).rows[0].a, false);
  assert.equal((await db.query(`select count(*)::int n from pg_proc where prosecdef and proname ilike '%jalon%'`)).rows[0].n, 0);
});

// ── Dossier fictif (exemple issu des tests, données fictives) ───────────────
const D = "dossier-fictif";
const TE = "terminee";
const etapes = (statuts) => CLES_ETAPES.map((cle) => ({ dossier_id: D, operation_id: null, etape: cle, statut: statuts[cle] ?? "a_venir", date_fin: statuts[cle] === TE ? "2026-06-01" : null }));
const PHASE1 = { signature: TE, collecte: TE, documents: TE, analyse: TE, strategie: TE };
const donnees = (statuts, statut = "actif") => ({ dossier: { id: D, statut, lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10" },
  etapes: etapes(statuts), taches: [], pieces: [], propositions: [], acquisitions: [], financement: null, banques: [] });
const AUJ = "2026-12-17";
const dossierPour = (d, lignes = []) => ({ id: D, statut: d.dossier.statut, jalons: P.jalonsDuDossier(d, lignes), lignes });

test("4. préparation : date future refusée, « fait » sans date refusé, jalon prouvé par les données non cochable, dossier clos en lecture seule", () => {
  const d = donnees({ ...PHASE1, recherche: "en_cours" });
  const dos = dossierPour(d);
  assert.match(C.preparerJalon(dos, "visites", "fait", "2026-12-18", AUJ).erreurs.join(), /futur/);
  assert.match(C.preparerJalon(dos, "visites", "fait", null, AUJ).erreurs.join(), /date/);
  assert.match(C.preparerJalon(dos, "visites", "fait", "2026-02-30", AUJ).erreurs.join(), /invalide/);
  assert.match(C.preparerJalon(dos, "inconnu", "fait", AUJ, AUJ).erreurs.join(), /inconnu/);
  const auto = C.preparerJalon(dos, "strategie_validee", "fait", AUJ, AUJ);
  assert.equal(auto.ligne, null);
  assert.match(auto.erreurs.join(), /déjà fait d'après les données \(étape Stratégie terminée\)/);
  assert.equal(C.jalonCochable(dos.jalons.strategie_validee, "actif"), false);
  assert.equal(C.jalonCochable(dos.jalons.visites, "actif"), true);
  const clos = donnees({ ...PHASE1, recherche: "en_cours" }, "clos");
  assert.match(C.preparerJalon(dossierPour(clos), "visites", "fait", AUJ, AUJ).erreurs.join(), /consultation seule/);
  assert.match(C.preparerJalon(dos, "visites", "annule", null, AUJ).erreurs.join(), /rien à décocher/);
  const ok = C.preparerJalon(dos, "visites", "fait", "2026-12-10", AUJ, { commentaire: "  3 visites  ", parId: "u1" });
  assert.deepEqual(ok.erreurs, []);
  assert.equal(ok.operation, "insert");
  assert.deepEqual(ok.ligne, { dossier_id: D, jalon: "visites", etat: "fait", date_jalon: "2026-12-10", commentaire: "3 visites", coche_par_id: "u1", annule_le: null, annule_par_id: null });
  assert.equal(C.preparerJalon(dos, "visites", "fait", AUJ, AUJ).erreurs.length, 0, "aujourd'hui accepté");
});

test("5. cocher le dernier jalon d'une phase fait passer à la phase suivante ; décocher revient en arrière", () => {
  // Phase 1 : stratégie en cours → cocher « Stratégie validée » (sortie) → Recherche.
  const d1 = donnees({ signature: TE, collecte: TE, documents: TE, analyse: TE, strategie: "en_cours" });
  assert.equal(P.phaseDuDossier(d1).phase.cle, "mission_strategie");
  const p1 = C.preparerJalon(dossierPour(d1), "strategie_validee", "fait", "2026-12-15", AUJ);
  assert.deepEqual(p1.erreurs, []);
  assert.equal(P.phaseDuDossier(d1, [p1.ligne]).phase.cle, "recherche");
  // Phase 2 : compromis non prouvé → cocher « Compromis signé » → Achat.
  const d2 = donnees({ ...PHASE1, recherche: "en_cours" });
  const v2 = C.vueJalons(d2, []);
  assert.equal(v2.phase.cle, "recherche");
  assert.equal(v2.points, "○○○○");
  const lignes = [];
  for (const cle of ["visites", "projet_presente", "offre_acceptee"]) lignes.push(C.preparerJalon(dossierPour(d2, lignes), cle, "fait", "2026-12-10", AUJ).ligne);
  const v3 = C.vueJalons(d2, lignes);
  assert.equal(v3.phase.cle, "recherche");
  assert.equal(v3.points, "●●●○");
  assert.equal(v3.enCours.libelle, "Compromis signé");
  const compromis = C.preparerJalon(dossierPour(d2, lignes), "compromis_signe", "fait", "2026-12-16", AUJ).ligne;
  const v4 = C.vueJalons(d2, [...lignes, { ...compromis, id: "l4" }]);
  assert.equal(v4.phase.cle, "achat", "phase suivante, calculée");
  assert.equal(v4.phase.numero, 3);
  // Décocher : la ligne reste (état « annule »), la phase revient en Recherche.
  const avec = [...lignes, { ...compromis, id: "l4" }];
  const dec = C.preparerJalon(dossierPour(d2, avec), "compromis_signe", "annule", null, AUJ, { parId: "u2", maintenant: "2026-12-17T10:00:00Z" });
  assert.deepEqual(dec.erreurs, []);
  assert.equal(dec.operation, "update");
  assert.deepEqual(dec.ligne, { etat: "annule", annule_le: "2026-12-17T10:00:00Z", annule_par_id: "u2", updated_at: "2026-12-17T10:00:00Z" });
  const apres = avec.map((l) => (l.jalon === "compromis_signe" ? { ...l, ...dec.ligne } : l));
  assert.equal(C.vueJalons(d2, apres).phase.cle, "recherche");
  // Recocher réutilise la même ligne (update).
  const re = C.preparerJalon(dossierPour(d2, apres), "compromis_signe", "fait", "2026-12-17", AUJ);
  assert.equal(re.operation, "update");
  assert.equal(re.ligne.annule_le, null);
});

test("6. lecture des lignes : « sans objet » à la main ne bloque pas ; « annule » ignoré ; un jalon prouvé garde sa source", () => {
  const d = donnees({ ...PHASE1, recherche: "en_cours" });
  const j = P.jalonsDuDossier(d, [{ jalon: "compromis_signe", etat: "sans_objet", date_jalon: null }, { jalon: "visites", etat: "annule", date_jalon: "2026-12-01", annule_le: "x" },
    { jalon: "strategie_validee", etat: "fait", date_jalon: "2026-12-01" }]);
  assert.equal(j.compromis_signe.etat, "sans_objet");
  assert.equal(j.visites.etat, "non_renseigne");
  assert.equal(j.visites.manuel, null);
  assert.equal(j.strategie_validee.source, "étape Stratégie terminée");
  assert.equal(j.strategie_validee.manuel, null);
  assert.equal(P.phaseDuDossier(d, [{ jalon: "compromis_signe", etat: "sans_objet" }]).phase.cle, "achat");
  const v = C.vueJalons(d, [{ jalon: "visites", etat: "fait", date_jalon: "2026-12-05", commentaire: "Lille" }]);
  const vis = v.phases[1].jalons[0];
  assert.equal(vis.etat, "fait"); assert.equal(vis.source, "coché à la main"); assert.equal(vis.date, "2026-12-05");
  assert.equal(vis.manuel.commentaire, "Lille"); assert.equal(vis.decochable, true);
  assert.equal(C.pointsJauge(2, 4), "●●○○");
});

test("7. bloc « Jalons » : dans les deux fiches, n'écrit que invest_dossier_jalons, jamais de suppression ni de phase, lecture impossible dite", () => {
  const bloc = lire("src/Invest/dossiers/JalonsDossier.jsx");
  // Projet fiche-client-salesforce, tâche 2 : l'écriture est sortie dans le geste partagé jalonsEcriture.js (même
  // preparerJalon, mêmes insert / update), utilisé par le bloc « Jalons » ET le bouton « Cocher » de la fiche client.
  const geste = lire("src/Invest/crm/jalonsEcriture.js");
  const ui = `${bloc}\n${geste}`;
  const fiche = lire("src/Invest/dossiers/FicheDossier.jsx");
  assert.equal((fiche.match(/<JalonsDossier /g) || []).length, 2, "fiche Offre 2 et fiche historique");
  const ecrits = [...ui.matchAll(/from\("([a-z_]+)"\)\.(insert|update|delete|upsert)\(/g)].map((m) => `${m[1]}.${m[2]}`);
  assert.deepEqual([...new Set(ecrits)].sort(), ["invest_dossier_jalons.insert", "invest_dossier_jalons.update"]);
  assert.ok(!/from\("/.test(bloc), "le bloc n'écrit plus lui-même : il passe par le geste partagé");
  assert.match(bloc, /await enregistrerJalon\(\{ cochage: \{ id: dossier\.id, statut: dossier\.statut, jalons: lus, lignes: etat\.lignes \}/);
  assert.match(lire("src/Invest/crm/FicheEntete.jsx"), /await enregistrerJalon\(\{ cochage: chemin\.cochage, cle: chemin\.bouton\.jalon, etat: "fait"/, "fiche client : même geste");
  assert.ok(!/\.delete\(/.test(ui), "jamais de suppression");
  assert.match(ui, /lecture impossible/);
  assert.match(ui, /aucune case n'est proposée/);
  assert.match(ui, /minmax\(0,1fr\)/);
  assert.match(ui, /preparerJalon\(/);
  const mod = lire("src/Invest/crm/jalonsCoches.mjs").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.ok(!/supabase/i.test(mod) && !/new Date\(|Date\.now\(|Date\.parse\(/.test(mod), "module pur, sans horloge");
  assert.match(lire("src/Invest/crm/jalonsCoches.js"), /export \* from "\.\/jalonsCoches\.mjs";/);
});

test("8. une étape base-embarquee-* du workflow ; entrée du journal des mises à jour", () => {
  const WF = lire(".github/workflows/verifications.yml");
  const i = WF.indexOf("run: node scripts/verif-crm-jalons-coches.mjs");
  assert.ok(i > 0, "branché dans verifications.yml");
  const avant = WF.slice(0, i);
  assert.ok(avant.lastIndexOf("\n  base-embarquee-") > Math.max(avant.lastIndexOf("\n  rapides-"), avant.lastIndexOf("\n  dependances-")), "dans un lot base-embarquee-*");
  assert.match(avant.slice(avant.lastIndexOf("- name:")), /^- name: '[^\n]+'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+$/);
  const journal = lire("src/Renovation/journalMaj.js");
  assert.match(journal, /Jalons/);
});

await lancer();
