#!/usr/bin/env node
// Vérifie la tâche 13 des Opportunités investisseurs : registre des supports
// générés et des diffusions réelles. Partie base : migration
// 20261130210000_invest_opportunites_registre.sql sur PostgreSQL en mémoire
// (PGlite). Partie règles : module pur registre.mjs.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-registre.mjs
import assert from "node:assert/strict";
import { nouvelleBase, sous, J, ID, lanceur, lire } from "./lib/banc-invest.mjs";
import {
  ligneSupport, varianteDe, supportsDiffusables, peutDiffuser, ligneDiffusion, compteurs, diffusionsChronologiques, proposerCommercialisation, MESSAGE_AUCUN_SUPPORT_DIFFUSABLE,
} from "../src/Invest/opportunites/registre.mjs";

const M5 = "supabase/migrations/20261130150000_invest_opportunites.sql";
const MIGRATION = "supabase/migrations/20261130210000_invest_opportunites_registre.sql";
const TABLES = ["invest_opportunite_supports", "invest_opportunite_diffusions"];
const BIEN = "33333333-3333-3333-3333-333333333333";
const { test, lancer } = lanceur();

async function base() {
  const db = await nouvelleBase([M5, MIGRATION]);
  await db.query(`insert into public.invest_biens (id, adresse) values ($1, '1 rue Test')`, [BIEN]);
  const o = (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, 'locatif') returning id`, [BIEN])).rows[0].id;
  const v = (await db.query(`insert into public.invest_opportunite_versions (opportunite_id, numero, donnees) values ($1, 1, '{}') returning id`, [o])).rows[0].id;
  return { db, o, v };
}
const support = (o, v, type = "image", diffusable = true) =>
  `insert into public.invest_opportunite_supports (opportunite_id, version_id, type, variante, diffusable, genere_par) values ('${o}', '${v}', '${type}', 'A', ${diffusable}, '${ID.commercial}') returning id`;

test("1. tables créées, RLS active, migration rejouable, aucune fonction SECURITY DEFINER", async () => {
  const { db } = await base();
  for (const t of TABLES) assert.equal((await db.query(`select relrowsecurity from pg_class where oid = ('public.' || $1)::regclass`, [t])).rows[0]?.relrowsecurity, true, t);
  await db.exec(lire(MIGRATION));
  const f = await db.query(`select prosecdef from pg_proc where proname = 'invest_opportunite_registre_ajout_seul'`);
  assert.equal(f.rows.length, 1); assert.equal(f.rows[0].prosecdef, false);
  assert.ok(!/security\s+definer/i.test(lire(MIGRATION).replace(/--[^\n]*/g, "")), "aucun SECURITY DEFINER dans le SQL");
});

test("2. policy RESTRICTIVE profero_collaborateurs_seulement + policy métier sur chaque table", async () => {
  const { db } = await base();
  for (const t of TABLES) {
    const r = await db.query(`select policyname, permissive, qual, with_check from pg_policies where schemaname = 'public' and tablename = $1`, [t]);
    const restr = r.rows.find((p) => p.policyname === "profero_collaborateurs_seulement");
    assert.ok(restr, `${t} : restrictive absente`); assert.equal(restr.permissive, "RESTRICTIVE");
    assert.match(restr.qual, /est_collaborateur_actif/); assert.match(restr.with_check, /est_collaborateur_actif/);
    const m = r.rows.find((p) => p.policyname === `${t}_membres`);
    assert.ok(m, `${t} : policy métier absente`); assert.equal(m.permissive, "PERMISSIVE"); assert.match(m.qual, /invest_peut_voir/); assert.match(m.qual, /opportunites/);
  }
});

test("3. un collaborateur lit et écrit ; client du portail, jeton falsifié, compte inconnu et anonyme n'ont rien", async () => {
  const { db, o, v } = await base();
  const s = await sous(db, "authenticated", J.commercial, support(o, v));
  assert.equal(s.erreur, null, s.erreur?.message);
  const d = await sous(db, "authenticated", J.commercial, `insert into public.invest_opportunite_diffusions (opportunite_id, version_id, support_id, canal, cible) values ('${o}', '${v}', '${s.rows[0].id}', 'whatsapp', 'Groupe fictif') returning id`);
  assert.equal(d.erreur, null, d.erreur?.message);
  for (const t of TABLES) {
    assert.equal((await sous(db, "authenticated", J.commercial, `select id from public.${t}`)).rows.length, 1, `${t} : collaborateur`);
    for (const [nom, j] of [["client", J.client], ["falsifié", J.commercialFalsifie], ["libre", J.libre]]) assert.equal((await sous(db, "authenticated", j, `select id from public.${t}`)).rows.length, 0, `${t} ${nom}`);
    assert.equal((await sous(db, "anon", { role: "anon" }, `select id from public.${t}`)).rows.length, 0, `${t} anon`);
  }
  assert.ok((await sous(db, "authenticated", J.client, support(o, v))).erreur, "écriture client refusée");
});

test("4. ajout seul : un support ou une diffusion enregistrés ne se modifient ni ne se suppriment (même propriétaire)", async () => {
  const { db, o, v } = await base();
  const sid = (await db.query(support(o, v))).rows[0].id;
  const did = (await db.query(`insert into public.invest_opportunite_diffusions (opportunite_id, version_id, support_id, canal, cible) values ($1, $2, $3, 'email', 'X') returning id`, [o, v, sid])).rows[0].id;
  for (const sql of [
    `update public.invest_opportunite_supports set diffusable = false where id = '${sid}'`, `update public.invest_opportunite_supports set chemin = 'x' where id = '${sid}'`,
    `delete from public.invest_opportunite_supports where id = '${sid}'`, `update public.invest_opportunite_diffusions set cible = 'Y' where id = '${did}'`,
    `delete from public.invest_opportunite_diffusions where id = '${did}'`,
  ]) {
    assert.ok((await sous(db, "authenticated", J.admin, sql)).erreur, `admin : ${sql}`);
    await assert.rejects(db.query(sql), /ajout seul/, sql);
  }
  await assert.rejects(db.query(`delete from public.invest_opportunite_versions where id = $1`, [v]), /violates|foreign|restrict/i, "version référencée protégée");
});

test("5. contraintes : type, canal, variante et cible non vides ; diffusable faux par défaut ; chemin nul par défaut", async () => {
  const { db, o, v } = await base();
  await assert.rejects(db.query(`insert into public.invest_opportunite_supports (opportunite_id, version_id, type, variante) values ($1, $2, 'video', 'A')`, [o, v]), /check/i);
  await assert.rejects(db.query(`insert into public.invest_opportunite_supports (opportunite_id, version_id, type, variante) values ($1, $2, 'fiche', ' ')`, [o, v]), /check/i);
  for (const t of ["fiche", "image", "memorandum", "texte"]) await db.query(`insert into public.invest_opportunite_supports (opportunite_id, version_id, type, variante) values ($1, $2, $3, 'A')`, [o, v, t]);
  const r = (await db.query(`select diffusable, chemin from public.invest_opportunite_supports limit 1`)).rows[0];
  assert.equal(r.diffusable, false); assert.equal(r.chemin, null);
  await assert.rejects(db.query(`insert into public.invest_opportunite_diffusions (opportunite_id, version_id, canal, cible) values ($1, $2, 'sms', 'X')`, [o, v]), /check/i);
  await assert.rejects(db.query(`insert into public.invest_opportunite_diffusions (opportunite_id, version_id, canal, cible) values ($1, $2, 'salon', '  ')`, [o, v]), /check/i);
  for (const c of ["whatsapp", "linkedin", "email", "groupe", "salon", "autre"]) await db.query(`insert into public.invest_opportunite_diffusions (opportunite_id, version_id, canal, cible) values ($1, $2, $3, 'Cible fictive')`, [o, v, c]);
});

test("6. retour arrière : supprime les deux tables et la fonction, rejouable", async () => {
  const { db } = await base();
  const rb = lire("sql/202611_invest_opportunites_registre_rollback.sql");
  await db.exec(rb); await db.exec(rb);
  const r = await db.query(`select to_regclass('public.invest_opportunite_supports') a, to_regclass('public.invest_opportunite_diffusions') b`);
  assert.equal(r.rows[0].a, null); assert.equal(r.rows[0].b, null);
  assert.equal((await db.query(`select count(*)::int n from pg_proc where proname = 'invest_opportunite_registre_ajout_seul'`)).rows[0].n, 0);
  assert.equal((await db.query(`select to_regclass('public.invest_opportunites') t`)).rows[0].t, "invest_opportunites", "tables d'origine intactes");
});

// ─── Règles (module pur) ────────────────────────────────────────────────────
const opp = { id: "o1", statut: "validee", version_courante_id: "v1", a_actualiser: false, ecarts: [] };
const ver = { id: "v1", valide_jusquau: "2030-01-01" };
const sup = (id, diffusable, version_id = "v1") => ({ id, type: "image", variante: "A", diffusable, version_id, genere_le: "2026-12-01T10:00:00Z" });

test("7. enregistrement d'un support : brouillon = diffusable faux, chemin nul, type et variante contrôlés", () => {
  const brouillon = ligneSupport({ opportunite: opp, version: ver, type: "image", variante: "A", diffusable: false, auteurId: "u1" });
  assert.equal(brouillon.ok, true); assert.equal(brouillon.ligne.diffusable, false); assert.equal(brouillon.ligne.chemin, null);
  assert.equal(ligneSupport({ opportunite: opp, version: ver, type: "image", variante: "A", diffusable: undefined }).ligne.diffusable, false, "non précisé = non diffusable");
  assert.equal(ligneSupport({ opportunite: opp, version: ver, type: "pdf", variante: "A" }).ok, false);
  assert.equal(ligneSupport({ opportunite: opp, version: null, type: "fiche", variante: "A" }).ok, false);
  assert.equal(varianteDe("memorandum"), "C"); assert.equal(varianteDe("image"), "A"); assert.equal(varianteDe("fiche", { varianteFiche: "C" }), "C");
  assert.equal(varianteDe("texte", { formatTexte: "linkedin" }), "linkedin");
});

test("8. diffusion interdite sans support diffusable de la version courante", () => {
  const r = peutDiffuser({ opportunite: opp, supports: [sup("s1", false), sup("s2", true, "ancienne")], version: ver, aujourdhui: "2026-12-01" });
  assert.equal(r.ok, false); assert.ok(r.raisons.includes(MESSAGE_AUCUN_SUPPORT_DIFFUSABLE));
  assert.equal(peutDiffuser({ opportunite: opp, supports: [], version: ver, aujourdhui: "2026-12-01" }).ok, false);
  assert.equal(peutDiffuser({ opportunite: opp, supports: [sup("s1", true)], version: ver, aujourdhui: "2026-12-01" }).ok, true);
});

test("9. diffusion bloquée : à actualiser, version expirée, mauvais statut", () => {
  const s = [sup("s1", true)];
  assert.equal(peutDiffuser({ opportunite: { ...opp, a_actualiser: true }, supports: s, version: ver, aujourdhui: "2026-12-01" }).ok, false);
  assert.equal(peutDiffuser({ opportunite: opp, supports: s, version: { ...ver, valide_jusquau: "2026-11-01" }, aujourdhui: "2026-12-01" }).ok, false);
  for (const statut of ["a_preparer", "en_preparation", "en_attente_validation", "suspendue", "archivee"]) assert.equal(peutDiffuser({ opportunite: { ...opp, statut }, supports: s, version: ver, aujourdhui: "2026-12-01" }).ok, false, statut);
  assert.equal(peutDiffuser({ opportunite: { ...opp, statut: "en_commercialisation" }, supports: s, version: ver, aujourdhui: "2026-12-01" }).ok, true);
});

test("10. saisie : canal, cible, date et support diffusable obligatoires ; support brouillon refusé", () => {
  const s = [sup("s1", true), sup("s2", false)];
  const base = { canal: "whatsapp", cible: "Groupe fictif", date: "2026-12-01", support_id: "s1", commentaire: " ok " };
  const ok = ligneDiffusion({ opportunite: opp, supports: s, version: ver, saisie: base, auteurId: "u1", aujourdhui: "2026-12-01" });
  assert.equal(ok.ok, true); assert.equal(ok.ligne.version_id, "v1"); assert.equal(ok.ligne.commentaire, "ok"); assert.equal(ok.ligne.support_id, "s1");
  for (const [nom, patch] of [["canal", { canal: "sms" }], ["cible", { cible: " " }], ["date", { date: "" }], ["futur", { date: "2026-12-02" }], ["brouillon", { support_id: "s2" }], ["inconnu", { support_id: "zz" }]]) {
    assert.equal(ligneDiffusion({ opportunite: opp, supports: s, version: ver, saisie: { ...base, ...patch }, aujourdhui: "2026-12-01" }).ok, false, nom);
  }
});

test("11. compteurs séparés, liste chronologique, proposition de commercialisation à la première diffusion d'une opportunité validée", () => {
  const c = compteurs([sup("a", true), sup("b", false), sup("c", true)], [{ id: "d1" }]);
  assert.deepEqual(c, { supportsGeneres: 3, supportsDiffusables: 2, diffusionsReelles: 1 });
  assert.deepEqual(compteurs([sup("a", true)], []), { supportsGeneres: 1, supportsDiffusables: 1, diffusionsReelles: 0 }, "générer n'est pas diffuser");
  assert.deepEqual(diffusionsChronologiques([{ id: "1", diffuse_le: "2026-11-01" }, { id: "2", diffuse_le: "2026-12-01" }]).map((d) => d.id), ["2", "1"]);
  assert.equal(proposerCommercialisation(opp, []), true);
  assert.equal(proposerCommercialisation(opp, [{ id: "d" }]), false);
  assert.equal(proposerCommercialisation({ ...opp, statut: "en_commercialisation" }, []), false);
  assert.equal(supportsDiffusables([sup("a", true), sup("b", true, "autre")], "v1").length, 1);
});

await lancer();
