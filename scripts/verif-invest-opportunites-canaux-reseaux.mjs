#!/usr/bin/env node
// Vérifie la tâche 6 du projet « Opportunités — réseaux sociaux » : canaux
// Facebook et Instagram dans le registre des diffusions et les intérêts.
// Partie base : migrations sur PostgreSQL en mémoire (PGlite), aucune base réelle.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-canaux-reseaux.mjs
//
//  1. migration : seulement drop/add des deux contraintes nommées, ancienne liste + facebook + instagram,
//     pas de TikTok, aucune policy, fonction, droit ni donnée touchés ;
//  2. base : anciennes valeurs toujours acceptées, lignes existantes intactes, nouveaux canaux acceptés,
//     TikTok et valeurs inconnues refusés, migration rejouable ;
//  3. retour arrière : remet les définitions exactes d'avant, échoue s'il existe une ligne facebook/instagram ;
//  4. front : canaux et libellés, même liste que la base ; 5. saisies « J'ai diffusé » / « Ajouter un intéressé » ;
//  6. tableau de bord par canal : lignes Facebook et Instagram (vrai zéro) ; 7. module pur, journal, workflow.
import assert from "node:assert/strict";
import { nouvelleBase, lire } from "./lib/banc-invest.mjs";
import { CANAUX, LIBELLES_CANAUX, ligneDiffusion } from "../src/Invest/opportunites/registre.mjs";
import { CANAUX_SAISIE, CANAUX_INTERET, LIBELLES_CANAUX_INTERET, validerSaisieInteret } from "../src/Invest/opportunites/interets.mjs";
import { analyser } from "../src/Invest/opportunites/tableauBordOpportunites.mjs";

const M5 = "supabase/migrations/20261130150000_invest_opportunites.sql";
const M13 = "supabase/migrations/20261130210000_invest_opportunites_registre.sql";
const M14 = "supabase/migrations/20261201150000_invest_opportunite_interets.sql";
const MIGRATION = "supabase/migrations/20261210230000_invest_opportunites_canaux_reseaux.sql";
const RETOUR = "sql/202612_invest_opportunites_canaux_reseaux_rollback.sql";
const ANCIENS_DIFF = ["whatsapp", "linkedin", "email", "groupe", "salon", "autre"];
const ANCIENS_INT = [...ANCIENS_DIFF, "page"];
const NOUVEAUX = ["facebook", "instagram"];
const C_DIFF = "invest_opportunite_diffusions_canal_check", C_INT = "invest_opportunite_interets_canal_check";
const BIEN = "33333333-3333-3333-3333-333333333333";

const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const sansCommentaires = (s) => s.replace(/--[^\n]*/g, "");
const listeDe = (def) => [...def.matchAll(/'([a-z_]+)'(?:::text)?/g)].map((m) => m[1]);

async function base({ avecMigration = true } = {}) {
  const db = await nouvelleBase([M5, M13, M14]);
  await db.query(`insert into public.invest_biens (id, adresse) values ($1, '1 rue Test')`, [BIEN]);
  const o = (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, 'locatif') returning id`, [BIEN])).rows[0].id;
  const v = (await db.query(`insert into public.invest_opportunite_versions (opportunite_id, numero, donnees) values ($1, 1, '{}') returning id`, [o])).rows[0].id;
  const prospects = (await db.query(`insert into public.invest_prospects (nom, prenom) select 'Fictif' || g, 'Test' from generate_series(1, 30) g returning id`)).rows.map((r) => r.id);
  let k = 0;
  const diff = (canal) => db.query(`insert into public.invest_opportunite_diffusions (opportunite_id, version_id, canal, cible) values ($1, $2, $3, 'Cible fictive')`, [o, v, canal]);
  const inter = (canal) => db.query(`insert into public.invest_opportunite_interets (opportunite_id, prospect_id, canal) values ($1, $2, $3)`, [o, prospects[k++], canal]);
  // Lignes « existantes » : toutes les anciennes valeurs, posées AVANT la migration.
  for (const c of ANCIENS_DIFF) await diff(c);
  for (const c of ANCIENS_INT) await inter(c);
  if (avecMigration) await db.exec(lire(MIGRATION));
  return { db, diff, inter };
}
const defs = async (db) => Object.fromEntries((await db.query(
  `select conname, pg_get_constraintdef(oid) as def from pg_constraint where conname in ($1, $2)`, [C_DIFF, C_INT])).rows.map((r) => [r.conname, r.def]));
const compte = async (db, t) => (await db.query(`select canal, count(*)::int n from public.${t} group by canal order by canal`)).rows.map((r) => `${r.canal}:${r.n}`).join(",");

// ─── 1. Le SQL de la migration ──────────────────────────────────────────────
test("1. migration : seulement drop/add des deux contraintes nommées (ancienne liste + facebook + instagram), sans TikTok ni droit", () => {
  const sql = sansCommentaires(lire(MIGRATION));
  const instr = sql.split(";").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  assert.equal(instr.length, 4, "exactement 4 instructions");
  assert.equal(instr[0], `alter table public.invest_opportunite_diffusions drop constraint if exists ${C_DIFF}`);
  assert.equal(instr[1], `alter table public.invest_opportunite_diffusions add constraint ${C_DIFF} check (canal in (${[...ANCIENS_DIFF, ...NOUVEAUX].map((c) => `'${c}'`).join(", ")}))`);
  assert.equal(instr[2], `alter table public.invest_opportunite_interets drop constraint if exists ${C_INT}`);
  assert.equal(instr[3], `alter table public.invest_opportunite_interets add constraint ${C_INT} check (canal in (${[...ANCIENS_INT, ...NOUVEAUX].map((c) => `'${c}'`).join(", ")}))`);
  assert.equal(/tiktok/i.test(sql), false, "pas de TikTok (hors périmètre)");
  assert.equal(/\b(policy|grant|revoke|function|security|trigger|role|insert|update|delete|truncate|create)\b/i.test(sql), false, "aucune policy, fonction, droit ni donnée");
});

// ─── 2. Sur une vraie base PostgreSQL en mémoire ────────────────────────────
test("2. base : lignes existantes intactes, anciennes valeurs toujours acceptées, facebook/instagram acceptés, TikTok refusé, rejouable", async () => {
  const sansM = await base({ avecMigration: false });
  for (const c of NOUVEAUX) {
    await assert.rejects(sansM.diff(c), /check/i, `avant la migration, ${c} est refusé (diffusions)`);
    await assert.rejects(sansM.inter(c), /check/i, `avant la migration, ${c} est refusé (intérêts)`);
  }
  const avant = { d: await compte(sansM.db, "invest_opportunite_diffusions"), i: await compte(sansM.db, "invest_opportunite_interets") };
  const avantDefs = await defs(sansM.db);
  assert.deepEqual(listeDe(avantDefs[C_DIFF]), ANCIENS_DIFF); assert.deepEqual(listeDe(avantDefs[C_INT]), ANCIENS_INT);

  const { db, diff, inter } = await base();
  assert.equal(await compte(db, "invest_opportunite_diffusions"), avant.d, "diffusions existantes intactes");
  assert.equal(await compte(db, "invest_opportunite_interets"), avant.i, "intérêts existants intacts");
  const d = await defs(db);
  assert.deepEqual(listeDe(d[C_DIFF]), [...ANCIENS_DIFF, ...NOUVEAUX], "même nom, liste élargie (diffusions)");
  assert.deepEqual(listeDe(d[C_INT]), [...ANCIENS_INT, ...NOUVEAUX], "même nom, liste élargie (intérêts)");
  for (const c of [...ANCIENS_DIFF, ...NOUVEAUX]) await diff(c);
  for (const c of [...ANCIENS_INT, ...NOUVEAUX]) await inter(c);
  for (const c of ["tiktok", "sms", "Facebook"]) { await assert.rejects(diff(c), /check/i, c); await assert.rejects(inter(c), /check/i, c); }
  await assert.rejects(diff("page"), /check/i, "« page » reste réservé aux intérêts");
  await db.exec(lire(MIGRATION));
  assert.deepEqual(await defs(db), d, "migration rejouable, même résultat");
  const n = (await db.query(`select count(*)::int n from pg_constraint where conrelid in ('public.invest_opportunite_diffusions'::regclass, 'public.invest_opportunite_interets'::regclass) and contype = 'c' and pg_get_constraintdef(oid) ilike '%canal%'`)).rows[0].n;
  assert.equal(n, 2, "une seule contrainte canal par table");
});

// ─── 3. Retour arrière ──────────────────────────────────────────────────────
test("3. retour arrière : définitions exactes d'avant ; échoue (rien changé) s'il existe une ligne facebook ou instagram", async () => {
  const sql = lire(RETOUR);
  assert.ok(sql.includes("20261210230000_invest_opportunites_canaux_reseaux.sql"));
  assert.ok(/select[\s\S]*invest_opportunite_diffusions[\s\S]*'facebook', 'instagram'[\s\S]*invest_opportunite_interets/.test(sql), "requête de comptage fournie");
  assert.equal(/tiktok|policy|grant|delete|update/i.test(sansCommentaires(sql)), false);
  const propre = await base();
  const avant = await base({ avecMigration: false });
  await propre.db.exec(sql);
  assert.deepEqual(await defs(propre.db), await defs(avant.db), "définitions identiques à celles d'avant la migration");
  const sale = await base();
  await sale.diff("facebook");
  const d = await defs(sale.db);
  await assert.rejects(sale.db.exec(sql), /check|violat/i, "refusé tant qu'une ligne facebook existe");
  await sale.db.exec("rollback").catch(() => {});
  assert.deepEqual(await defs(sale.db), d, "contraintes élargies conservées après l'échec");
});

// ─── 4. Front : canaux et libellés ──────────────────────────────────────────
test("4. front : Facebook et Instagram dans les canaux, avec libellés ; anciennes valeurs gardées ; même liste que la base", () => {
  for (const c of ANCIENS_DIFF) assert.ok(CANAUX.includes(c), c);
  assert.equal(LIBELLES_CANAUX.facebook, "Facebook"); assert.equal(LIBELLES_CANAUX.instagram, "Instagram");
  assert.equal(LIBELLES_CANAUX_INTERET.facebook, "Facebook"); assert.equal(LIBELLES_CANAUX_INTERET.instagram, "Instagram");
  assert.equal(LIBELLES_CANAUX_INTERET.page, "Page individuelle");
  for (const c of CANAUX_INTERET) assert.ok(typeof LIBELLES_CANAUX_INTERET[c] === "string" && LIBELLES_CANAUX_INTERET[c], `libellé ${c}`);
  assert.equal(CANAUX.includes("tiktok") || CANAUX_INTERET.includes("tiktok"), false);
  const sql = sansCommentaires(lire(MIGRATION));
  const [lDiff, lInt] = [...sql.matchAll(/check \(canal in \(([^)]*)\)\)/g)].map((m) => listeDe(m[1]));
  assert.deepEqual([...CANAUX].sort(), [...lDiff].sort(), "canaux de diffusion = contrainte en base");
  assert.deepEqual([...CANAUX_INTERET].sort(), [...lInt].sort(), "canaux d'intérêt = contrainte en base");
  assert.deepEqual(CANAUX_SAISIE, CANAUX);
  assert.deepEqual(CANAUX.slice(0, 4), ["whatsapp", "linkedin", "facebook", "instagram"], "réseaux en tête de liste");
  // Mêmes identifiants que les textes par réseau (tâche 5).
  const tr = lire("src/Invest/opportunites/supports/textesReseaux.mjs");
  for (const c of ["linkedin", "facebook", "instagram", "whatsapp"]) assert.ok(tr.includes(`id: "${c}"`), `texte ${c}`);
});

// ─── 5. Saisies ─────────────────────────────────────────────────────────────
test("5. « J'ai diffusé » et « Ajouter un intéressé » acceptent Facebook et Instagram, refusent TikTok", () => {
  const opportunite = { id: "o1", statut: "en_commercialisation", version_courante_id: "v1", ecarts: [] };
  const supports = [{ id: "s1", version_id: "v1", diffusable: true }];
  const saisie = (canal) => ({ canal, cible: "Groupe fictif", date: "2026-12-10", support_id: "s1" });
  for (const c of [...ANCIENS_DIFF, ...NOUVEAUX]) {
    const r = ligneDiffusion({ opportunite, supports, version: {}, saisie: saisie(c), auteurId: "u1", aujourdhui: "2026-12-10" });
    assert.equal(r.ok, true, c); assert.equal(r.ligne.canal, c);
  }
  assert.equal(ligneDiffusion({ opportunite, supports, version: {}, saisie: saisie("tiktok"), aujourdhui: "2026-12-10" }).ok, false);
  for (const c of NOUVEAUX) assert.equal(validerSaisieInteret({ nom: "Fictif", canal: c }).ok, true, c);
  assert.equal(validerSaisieInteret({ nom: "Fictif", canal: "tiktok" }).ok, false);
  assert.equal(validerSaisieInteret({ nom: "Fictif", canal: "page" }).ok, false, "« page » n'est pas proposé à la saisie");
});

// ─── 6. Tableau de bord par canal ───────────────────────────────────────────
test("6. tableau de bord « Canal de diffusion » : lignes Facebook et Instagram, vrai zéro sans activité", () => {
  const base0 = { lignes: [{ id: 1, reference: "OPP-2026-0001", statut: "en_commercialisation" }], supports: [], aujourdhui: "2026-12-10", periode: "tout" };
  const a = analyser({ ...base0, interets: [], diffusions: [], dimension: "canal" });
  const fb = a.lignes.find((l) => l.cle === "facebook"), ig = a.lignes.find((l) => l.cle === "instagram");
  assert.ok(fb && ig); assert.equal(fb.libelle, "Facebook"); assert.equal(ig.libelle, "Instagram");
  assert.equal(fb.diffusions, 0); assert.equal(fb.interesses, 0);
  const b = analyser({ ...base0, dimension: "canal",
    diffusions: [{ id: "d1", opportunite_id: 1, canal: "instagram", diffuse_le: "2026-12-09T12:00:00.000Z" }],
    interets: [{ id: "i1", opportunite_id: 1, canal: "instagram", statut_commercial: "nouveau", date_interet: "2026-12-09", diffusion_id: "d1" }] });
  const ig2 = b.lignes.find((l) => l.cle === "instagram");
  assert.equal(ig2.diffusions, 1); assert.equal(ig2.interesses, 1); assert.equal(ig2.interesLies, 1);
});

// ─── 7. Module pur, journal, workflow ───────────────────────────────────────
test("7. module pur + façade ; journal (juste après les textes par réseau) ; workflow", () => {
  const src = lire("src/Invest/opportunites/registre.mjs").replace(/\/\/.*$/gm, "");
  assert.equal(/supabase|Date\.now|new Date|Math\.random|fetch\(|window\.|document\./.test(src), false, "registre.mjs : module pur");
  assert.equal(lire("src/Invest/opportunites/registre.js").trim(), 'export * from "./registre.mjs";');
  const j = lire("src/Renovation/journalMaj.js");
  const iT = j.indexOf("un texte de publication par réseau"), iN = j.indexOf("Facebook et Instagram ajoutés aux canaux");
  assert.ok(iT > 0 && iN > iT, "entrée après celle des textes par réseau");
  assert.equal(j.slice(iT, iN).split("\n  {\n").length, 2, "juste après l'entrée des textes par réseau");
  const debut = j.lastIndexOf("\n  {\n", iN);
  assert.ok(j.slice(debut, iN).includes('date: "2026-12-10"') && j.slice(debut, iN).includes('type: "nouveaute"'));
  const wf = lire(".github/workflows/verify-invest-opportunites-canaux-reseaux.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-canaux-reseaux.mjs"));
  assert.equal(/^\s*- name: [^'\s]/m.test(wf), false, "noms d'étapes entre guillemets simples");
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
