// ─────────────────────────────────────────────────────────────────────────────
// verif-avenants — avenants rattachés à leur chantier initial, tâche 1
// (docs/projets/avenants-en-branche.md).
//
//   1. Module pur avenants.mjs (ni Supabase, ni horloge) et sa façade .js.
//   2. Règles : devis classique par défaut, avenants d'un chantier dans l'ordre
//      de création, numéro, nom automatique, logements hors avenants, état de
//      rattachement explicite (introuvable / archivé jamais lus « devis
//      classique »).
//   3. chantiersTables.mjs lit et écrit chantier_parent_id comme les autres
//      colonnes facultatives (écrite seulement si présente, "" → null).
//   4. La migration ne fait que créer (colonne, contrainte, index, fonction
//      SECURITY INVOKER et son déclencheur) ; aucune policy, aucun droit.
//   5. Migration jouée dans PostgreSQL embarqué (PGlite) : chantiers existants
//      inchangés, pas soi-même, pas d'avenant d'avenant, même opération,
//      suppression du chantier initial bloquée.
//
// Toutes les données ci-dessous sont fictives (exemple issu des tests,
// données fictives).
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CHAMP_PARENT, ETATS_RATTACHEMENT as E, parentIdDe, estAvenant, avenantsDe, numeroAvenant,
  prochainNumeroAvenant, nomAvenant, logementsDe, etatRattachement,
} from "../src/Renovation/avenants.mjs";
import {
  calculerEcritures, depuisLigneChantier, versChampsChantier,
  COLONNES_LECTURE_CHANTIERS, COLONNES_CHANTIER, COLONNES_CHANTIER_AVENANT,
} from "../src/Renovation/chantiersTables.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
const sansCommentairesSql = (s) => s.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// ─── 1. Module pur ──────────────────────────────────────────────────────────
await test("1. module pur (ni Supabase, ni horloge, ni accès base) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/avenants.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\s*\(/.test(s), "aucune horloge");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(|fetch\s*\(|import\s/.test(s), "aucun accès base ni réseau, aucune dépendance");
  assert.match(lire("src/Renovation/avenants.js"), /export \* from "\.\/avenants\.mjs"/);
  assert.equal(CHAMP_PARENT, "chantier_parent_id");
});

// ─── 2. Règles ──────────────────────────────────────────────────────────────
// Opération fictive : un logement, ses deux avenants, un autre logement.
const T2 = { id: "t2", nom: "LOGEMENT A", operation_id: "op1", created_at: "2026-10-01T08:00:00Z" };
const T3 = { id: "t3", nom: "LOGEMENT B", operation_id: "op1", created_at: "2026-10-02T08:00:00Z" };
const AV2 = { id: "a-zz", nom: "LOGEMENT A — Avenant 2 — Peinture", operation_id: "op1", chantier_parent_id: "t2", created_at: "2026-11-20T08:00:00Z" };
const AV1 = { id: "a-zz-premier", nom: "LOGEMENT A — Avenant 1 — Faux plafond", operation_id: "op1", chantier_parent_id: "t2", created_at: "2026-11-05T08:00:00Z" };
const OPE = [AV2, T2, T3, AV1];

await test("2. chantier sans lien, lien vide ou sur lui-même : pas un avenant", () => {
  assert.equal(estAvenant(T2), false);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: null }), false);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: "  " }), false);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: "x" }), false, "lui-même");
  assert.equal(estAvenant(null), false);
  assert.equal(estAvenant("t2"), false);
  assert.equal(estAvenant(AV1), true);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: " t2 " }), true, "espaces ignorés");
  assert.equal(parentIdDe({ chantier_parent_id: " t2 " }), "t2");
  assert.equal(parentIdDe({}), null);
});

await test("3. avenants d'un chantier : ordre de création, puis id ; sans date en dernier", () => {
  assert.deepEqual(avenantsDe(OPE, "t2").map((c) => c.id), ["a-zz-premier", "a-zz"], "date d'abord, pas l'ordre alphabétique des id");
  assert.deepEqual(avenantsDe(OPE, "t3"), []);
  assert.deepEqual(avenantsDe(OPE, ""), []);
  assert.deepEqual(avenantsDe(null, "t2"), []);
  const memeDate = [{ id: "b", chantier_parent_id: "p", created_at: "2026-01-01" }, { id: "a", chantier_parent_id: "p", created_at: "2026-01-01" }];
  assert.deepEqual(avenantsDe(memeDate, "p").map((c) => c.id), ["a", "b"], "même date : id");
  const sansDate = [{ id: "a", chantier_parent_id: "p" }, { id: "z", chantier_parent_id: "p", created_at: "2026-01-01" }];
  assert.deepEqual(avenantsDe(sansDate, "p").map((c) => c.id), ["z", "a"], "créé à l'instant (pas encore relu) : en dernier");
  const avecArchive = [...OPE, { id: "a3", chantier_parent_id: "t2", created_at: "2026-11-10T00:00:00Z", archive_le: "2026-12-01T00:00:00Z" }];
  assert.deepEqual(avenantsDe(avecArchive, "t2").map((c) => c.id), ["a-zz-premier", "a3", "a-zz"], "archivés compris (numéros stables)");
});

await test("4. numéro d'avenant et prochain numéro", () => {
  assert.equal(numeroAvenant(OPE, "a-zz-premier"), 1);
  assert.equal(numeroAvenant(OPE, "a-zz"), 2);
  assert.equal(numeroAvenant(OPE, "t2"), null, "chantier initial");
  assert.equal(numeroAvenant(OPE, "inconnu"), null);
  assert.equal(prochainNumeroAvenant(OPE, "t2"), 3);
  assert.equal(prochainNumeroAvenant(OPE, "t3"), 1);
});

await test("5. nom automatique « NOM INITIAL — Avenant n — libellé »", () => {
  assert.equal(nomAvenant("LOGEMENT A", 1, "Faux plafond entrée"), "LOGEMENT A — Avenant 1 — Faux plafond entrée");
  assert.equal(nomAvenant("  LOGEMENT A ", "2", "  Peinture  "), "LOGEMENT A — Avenant 2 — Peinture");
  assert.equal(nomAvenant("LOGEMENT A", 3, ""), "LOGEMENT A — Avenant 3", "sans libellé");
  assert.equal(nomAvenant("LOGEMENT A", 0, "x"), null);
  assert.equal(nomAvenant("LOGEMENT A", 1.5, "x"), null);
  assert.equal(nomAvenant("LOGEMENT A", null, "x"), null);
  assert.equal(nomAvenant("", 1, "x"), null);
});

await test("6. logements : hors avenants (même rattachés à un chantier introuvable)", () => {
  assert.deepEqual(logementsDe(OPE).map((c) => c.id), ["t2", "t3"]);
  assert.deepEqual(logementsDe([T2, { id: "orph", chantier_parent_id: "disparu" }]).map((c) => c.id), ["t2"]);
  assert.deepEqual(logementsDe(null), []);
  assert.deepEqual(logementsDe([T2, T3]).map((c) => c.id), ["t2", "t3"], "sans avenant : inchangé");
});

await test("7. état de rattachement explicite (jamais confondu avec devis classique)", () => {
  assert.equal(etatRattachement(T2, OPE).etat, E.DEVIS_CLASSIQUE);
  assert.equal(etatRattachement(T2, OPE).libelle, "Devis classique");
  const av = etatRattachement(AV1, OPE);
  assert.equal(av.etat, E.AVENANT);
  assert.equal(av.parent, T2);
  assert.equal(av.libelle, "Avenant de LOGEMENT A");
  const orph = etatRattachement({ id: "o", chantier_parent_id: "disparu" }, OPE);
  assert.equal(orph.etat, E.INITIAL_INTROUVABLE);
  assert.equal(orph.parentId, "disparu");
  assert.match(orph.libelle, /introuvable/);
  const arch = etatRattachement(AV1, [{ ...T2, archive_le: "2026-12-01T00:00:00Z" }, AV1]);
  assert.equal(arch.etat, E.INITIAL_ARCHIVE);
  assert.match(arch.libelle, /archivé/);
  assert.equal(etatRattachement({ id: "s", chantier_parent_id: "s" }, OPE).etat, E.RATTACHEMENT_INVALIDE, "lui-même");
  assert.equal(etatRattachement({ id: "b", chantier_parent_id: "a-zz" }, OPE).etat, E.RATTACHEMENT_INVALIDE, "avenant d'avenant");
  assert.equal(etatRattachement({ id: "o", chantier_parent_id: "t2" }, null).etat, E.INITIAL_INTROUVABLE, "liste absente : introuvable, pas devis classique");
  for (const etat of Object.values(E).filter((x) => x !== E.DEVIS_CLASSIQUE)) assert.notEqual(etat, E.DEVIS_CLASSIQUE);
});

// ─── 3. Lecture / écriture de la colonne ────────────────────────────────────
const ligne = (id, extra = {}) => ({ id, operation_id: "op1", nom: id.toUpperCase(), couleur: "#111111", statut: null, ordre: 0, donnees: {}, created_at: "2026-12-12T00:00:00Z", mode_execution: "interne", ...extra });

await test("8. colonne lue, rangée hors de donnees ; date de création exposée en lecture seule", () => {
  assert.deepEqual([...COLONNES_CHANTIER_AVENANT], ["chantier_parent_id"]);
  assert.ok(COLONNES_LECTURE_CHANTIERS.split(",").map((s) => s.trim()).includes("chantier_parent_id"), "lue");
  assert.ok(COLONNES_CHANTIER.includes("chantier_parent_id"), "hors de donnees");
  const o = depuisLigneChantier(ligne("av", { chantier_parent_id: "t2" }));
  assert.equal(o.chantier_parent_id, "t2");
  assert.equal(o.created_at, "2026-12-12T00:00:00Z");
  assert.deepEqual(versChampsChantier(o).donnees, {}, "ni le lien ni la date dans donnees");
  assert.equal("created_at" in versChampsChantier(o), false, "date jamais écrite");
  const classique = depuisLigneChantier(ligne("c", { chantier_parent_id: null }));
  assert.equal("chantier_parent_id" in classique, false, "devis classique : clé absente");
  assert.equal(etatRattachement(classique, [classique]).etat, E.DEVIS_CLASSIQUE, "chantiers existants : devis classique");
});

await test("9. chantiers existants : aucune écriture ; objet ancien sans la clé : lien jamais effacé", () => {
  const connues = new Map([["t2", ligne("t2")], ["av", ligne("av", { chantier_parent_id: "t2", ordre: 1 })]]);
  const liste = [...connues.values()].map(depuisLigneChantier);
  assert.deepEqual(calculerEcritures(connues, liste), { inserts: [], updates: [] });
  const ancien = liste.map(({ chantier_parent_id, created_at, ...reste }) => reste);
  assert.deepEqual(calculerEcritures(connues, ancien), { inserts: [], updates: [] }, "copie planning_config : rien d'effacé");
});

await test("10. rattacher / détacher : seul le lien part ; nouvel avenant inséré avec son lien", () => {
  const connues = new Map([["t2", ligne("t2")], ["x", ligne("x", { ordre: 1 })]]);
  const [t2, x] = [...connues.values()].map(depuisLigneChantier);
  assert.deepEqual(calculerEcritures(connues, [t2, { ...x, chantier_parent_id: "t2" }]).updates,
    [{ id: "x", patch: { chantier_parent_id: "t2" } }]);
  const c2 = new Map([["x", ligne("x", { chantier_parent_id: "t2" })]]);
  const [xa] = [...c2.values()].map(depuisLigneChantier);
  assert.deepEqual(calculerEcritures(c2, [{ ...xa, chantier_parent_id: "" }]).updates,
    [{ id: "x", patch: { chantier_parent_id: null } }], "détacher : null");
  const { inserts } = calculerEcritures(connues, [t2, x, { id: "nv", nom: "LOGEMENT A — Avenant 1 — X", operation_id: "op1", chantier_parent_id: "t2" }]);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].chantier_parent_id, "t2");
  const { inserts: i2 } = calculerEcritures(new Map(), [{ id: "n", nom: "N" }]);
  assert.equal("chantier_parent_id" in i2[0], false, "devis classique : rien envoyé");
});

// ─── 4. Migration : uniquement des créations ────────────────────────────────
const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /^\d{14}_chantiers_avenant_parent\.sql$/.test(f));
const BRUT = lire(`supabase/migrations/${fichiers[0] || "absent"}`);

await test("11. migration purement additive, fonction SECURITY INVOKER, aucune policy ni droit", () => {
  assert.equal(fichiers.length, 1, "une seule migration chantiers_avenant_parent");
  assert.ok(fichiers[0] > "20261212092942_", "horodatée après les migrations existantes");
  const sql = sansCommentairesSql(BRUT).toLowerCase();
  const sansFk = sql.replace(/on\s+update\s+cascade\s+on\s+delete\s+restrict/g, "")
    .replace(/after\s+insert\s+or\s+update\s+of/g, "");
  const interdits = [
    [/\bdrop\b/, "drop"], [/\bdelete\b/, "delete"], [/\bupdate\b/, "update"], [/\btruncate\b/, "truncate"],
    [/\binsert\b/, "insert"], [/\brename\b/, "rename"], [/\balter\s+column\b/, "alter column"],
    [/\bpolicy\b/, "policy"], [/\bgrant\b/, "grant"], [/\brevoke\b/, "revoke"],
    [/security\s+definer/, "security definer"], [/\bcreate\s+table\b/, "nouvelle table"],
    [/\bor\s+replace\b/, "remplacement d'un objet existant"], [/\brow\s+level\s+security\b/, "RLS"],
    [/invest_dossier_etapes/, "dossier Invest"], [/\bset\s+not\s+null\b|\bnot\s+null\s+default\b/, "colonne obligatoire"],
  ];
  for (const [re, nom] of interdits) assert.ok(!re.test(sansFk), `migration : « ${nom} » interdit`);
  assert.match(sql, /add column if not exists chantier_parent_id text null\s+references public\.chantiers\(id\) on update cascade on delete restrict/);
  assert.match(sql, /add constraint chantiers_parent_pas_soi_meme\s+check \(chantier_parent_id is null or chantier_parent_id <> id\)/);
  assert.match(sql, /create index if not exists chantiers_chantier_parent_id_idx on public\.chantiers \(chantier_parent_id\)/);
  assert.match(sql, /create function public\.chantiers_avenant_garde_fous\(\)[\s\S]*?security invoker[\s\S]*?set search_path = ''/);
  assert.equal((sql.match(/create function/g) || []).length, 1, "une seule fonction");
  assert.match(sql, /create constraint trigger chantiers_avenant_garde_fous\s+after insert or update of chantier_parent_id, operation_id on public\.chantiers\s+deferrable initially deferred/);
  assert.ok(!/\b(insert|update|delete)\s+(into|public\.|from)/.test(sql), "la fonction n'écrit rien");
});

// ─── 5. Migration jouée dans PostgreSQL embarqué ────────────────────────────
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);
const db = new PGlite();
// Table chantiers réduite aux colonnes utiles (données fictives).
await db.exec(`
  create table public.operations (id text primary key);
  create table public.chantiers (
    id text primary key, nom text not null default '',
    operation_id text not null references public.operations(id) on update cascade on delete restrict
  );
  insert into public.operations values ('op1'), ('op2');
  insert into public.chantiers (id, nom, operation_id) values
    ('t2', 'LOGEMENT A', 'op1'), ('t3', 'LOGEMENT B', 'op1'), ('autre', 'AUTRE', 'op2');
`);
await db.exec(BRUT);

async function refuse(sql, motif, nom) {
  let erreur = null;
  try { await db.exec(sql); } catch (e) { erreur = e; }
  assert.ok(erreur, `${nom} : refusé`);
  assert.match(String(erreur.message), motif, `${nom} : message`);
}

await test("12. PGlite : chantiers existants restent des devis classiques", async () => {
  const r = await db.query("select count(*)::int n from public.chantiers where chantier_parent_id is not null");
  assert.equal(r.rows[0].n, 0);
  const f = await db.query("select prosecdef from pg_proc where proname = 'chantiers_avenant_garde_fous'");
  assert.equal(f.rows[0].prosecdef, false, "SECURITY INVOKER");
});

await test("13. PGlite : avenant accepté ; pas soi-même ; chantier initial inexistant refusé", async () => {
  await db.exec("insert into public.chantiers (id, nom, operation_id, chantier_parent_id) values ('av1', 'LOGEMENT A — Avenant 1 — X', 'op1', 't2')");
  await refuse("update public.chantiers set chantier_parent_id = 't3' where id = 't3'", /chantiers_parent_pas_soi_meme/, "lui-même");
  await refuse("insert into public.chantiers (id, operation_id, chantier_parent_id) values ('z', 'op1', 'inexistant')", /foreign key|clé étrangère|violates/i, "inexistant");
});

await test("14. PGlite : pas d'avenant d'avenant (dans les deux sens)", async () => {
  await refuse("insert into public.chantiers (id, operation_id, chantier_parent_id) values ('av-av', 'op1', 'av1')", /Avenant d'avenant interdit/, "avenant d'un avenant");
  await refuse("update public.chantiers set chantier_parent_id = 't3' where id = 't2'", /Avenant d'avenant interdit/, "chantier initial devenu avenant");
});

await test("15. PGlite : même opération que le chantier initial", async () => {
  await refuse("insert into public.chantiers (id, operation_id, chantier_parent_id) values ('av-op2', 'op2', 't2')", /opération de son chantier initial/, "autre opération");
  await refuse("update public.chantiers set operation_id = 'op2' where id = 'av1'", /opération de son chantier initial/, "avenant déplacé seul");
  await refuse("update public.chantiers set operation_id = 'op2' where id = 't2'", /changer d'opération sans ses avenants/, "chantier initial déplacé seul");
  await db.exec("begin; update public.chantiers set operation_id = 'op2' where id in ('t2', 'av1'); commit;");
  await db.exec("update public.operations set id = 'op2-renomme' where id = 'op2'");
  const r = await db.query("select id, operation_id from public.chantiers where id in ('t2', 'av1') order by id");
  assert.deepEqual(r.rows, [{ id: "av1", operation_id: "op2-renomme" }, { id: "t2", operation_id: "op2-renomme" }], "déplacés ensemble, renommage en cascade accepté");
});

await test("16. PGlite : chantier initial non supprimable tant qu'il a des avenants ; détacher puis supprimer", async () => {
  await refuse("delete from public.chantiers where id = 't2'", /foreign key|violates/i, "suppression bloquée");
  await db.exec("update public.chantiers set chantier_parent_id = null where id = 'av1'");
  await db.exec("delete from public.chantiers where id = 't2'");
  const r = await db.query("select count(*)::int n from public.chantiers where id = 'av1' and chantier_parent_id is null");
  assert.equal(r.rows[0].n, 1);
});

await db.close();
console.log(`\n${n} vérifications OK (avenants, tâche 1 — exemple issu des tests, données fictives)`);
