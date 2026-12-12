#!/usr/bin/env node
// Vérifie la migration des tables des situations d'avancement (projet
// « Tableau d'avancement des situations », tâche 3a ;
// docs/projets/tableau-avancement-situations.md) sur un VRAI PostgreSQL
// embarqué (PGlite, en mémoire), avec le minimum de schéma Supabase reconstruit
// ici (rôles, est_collaborateur_actif() simplifiée).
//
// Contrôles :
//   1. lecture du fichier : purement additif (aucun drop, alter d'une table
//      existante, insert / update / delete, fonction, trigger, security
//      definer, grant) ; seule policy : profero_collaborateurs_seulement ;
//   2. application : les 7 tables, RLS activée, policy RESTRICTIVE sur chacune,
//      aucune autre policy ;
//   3. contraintes : date 15 / fin de mois, une seule version validée courante
//      par date, un brouillon par date, validation sans auteur refusée,
//      motif de valeur forcée obligatoire et non vide, case inconnue sans
//      chiffre, base : exactement une clé, litige : un seul ouvert ;
//   4. suppressions : une situation validée avec valeurs figées ne peut pas
//      être supprimée (RESTRICT) ; un brouillon emporte ses forçages et lignes
//      manuelles (CASCADE) ;
//   5. droits : sans policy permissive, un collaborateur connecté ne lit ni
//      n'écrit rien (ouverture = tâche 3a-bis) ; service_role oui.
// Données : fictives, générées ici. Aucun réseau, aucune base Supabase.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-situations-tables.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const nomMigration = readdirSync(join(racine, "supabase/migrations")).find((f) => /^\d{14}_situations_avancement_tables\.sql$/.test(f));
assert.ok(nomMigration, "migration *_situations_avancement_tables.sql versionnée");
const MIGRATION = readFileSync(join(racine, "supabase/migrations", nomMigration), "utf8");
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };
const sansCommentaires = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

const TABLES = [
  "situations_avancement", "situations_avancement_lignes", "situations_avancement_valeurs",
  "situations_avancement_forcages", "situations_avancement_lignes_manuelles", "situations_avancement_bases",
  "chantiers_litiges",
].sort();

// ── 1. Lecture du fichier ───────────────────────────────────────────────────
{
  const sql = sansCommentaires(MIGRATION).toLowerCase();
  ok(!/\bdrop\b/.test(sql), "aucun drop");
  ok(!/\b(insert\s+into|update\s+\w|delete\s+from|truncate)\b/.test(sql), "aucune écriture de données");
  ok(!/\bsecurity\s+definer\b/.test(sql) && !/\bcreate\s+(or\s+replace\s+)?(function|trigger)\b/.test(sql), "aucune fonction ni trigger");
  ok(!/\b(grant|revoke)\b/.test(sql), "aucun grant / revoke");
  const alters = [...sql.matchAll(/alter\s+table\s+(?:public\.)?(\w+)\s+(.*?);/gs)];
  ok(alters.every(([, t, reste]) => TABLES.includes(t) && /^enable row level security$/.test(reste.trim())),
    "alter table seulement pour activer la RLS des nouvelles tables");
  const crees = [...sql.matchAll(/create\s+table\s+public\.(\w+)/g)].map((m) => m[1]).sort();
  ok(JSON.stringify(crees) === JSON.stringify(TABLES), "les 7 tables créées, aucune autre");
  const policies = [...sql.matchAll(/create\s+policy\s+(\w+)\s+on\s+public\.(\w+)\s+as\s+(\w+)/g)];
  ok(policies.length === TABLES.length && policies.every(([, n, , m]) => n === "profero_collaborateurs_seulement" && m === "restrictive"),
    "une seule policy par table : profero_collaborateurs_seulement, RESTRICTIVE");
  ok(TABLES.every((t) => policies.some(([, , tt]) => tt === t)), "chaque table reçoit la policy");
  ok(/motif\s+text\s+not\s+null\s+check\s*\(length\(btrim\(motif\)\)\s*>\s*0\)/.test(sql), "motif de valeur forcée obligatoire et non vide");
}

// ── 2. Application sur PGlite ───────────────────────────────────────────────
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create table public.utilisateurs (email text primary key, actif boolean);
  insert into public.utilisateurs values ('bureau@test.fr', true);
  grant select on public.utilisateurs to authenticated;
  create function public.est_collaborateur_actif() returns boolean language sql stable as $$
    select exists (select 1 from public.utilisateurs u
      where u.actif and u.email = current_setting('request.jwt.claims', true)::jsonb ->> 'email') $$;
  grant execute on function public.est_collaborateur_actif() to authenticated;
`);
await db.exec(MIGRATION);
{
  const { rows } = await db.query(`select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and relkind = 'r' and relname <> 'utilisateurs' order by 1`);
  ok(JSON.stringify(rows.map((r) => r.relname)) === JSON.stringify(TABLES), "application : les 7 tables existent");
  ok(rows.every((r) => r.relrowsecurity), "RLS activée sur chaque table");
  const pol = await db.query(`select tablename, policyname, permissive from pg_policies where schemaname = 'public' order by 1`);
  ok(pol.rows.length === TABLES.length && pol.rows.every((p) => p.policyname === "profero_collaborateurs_seulement" && p.permissive === "RESTRICTIVE"),
    "pg_policies : une policy RESTRICTIVE par table, aucune autre");
}

// ── 3. Contraintes ──────────────────────────────────────────────────────────
const refuse = async (sql, msg) => {
  let erreur = null;
  try { await db.exec(`begin; ${sql}; rollback;`); } catch (e) { erreur = e; await db.exec("rollback"); }
  ok(erreur, msg);
};
const accepte = async (sql, msg) => { await db.exec(sql); ok(true, msg); };

await refuse(`insert into situations_avancement (date_situation) values ('2026-11-14')`, "date ni 15 ni fin de mois refusée");
await accepte(`insert into situations_avancement (id, date_situation) values ('00000000-0000-0000-0000-000000000001', '2026-11-30')`, "brouillon au 30/11 accepté");
await accepte(`insert into situations_avancement (date_situation) values ('2026-02-28'), ('2026-11-15')`, "fin février et 15 acceptés");
await refuse(`insert into situations_avancement (date_situation, version, corrige_situation_id) values ('2026-11-30', 2, '00000000-0000-0000-0000-000000000001')`,
  "second brouillon à la même date refusé");
await refuse(`update situations_avancement set statut = 'validee' where id = '00000000-0000-0000-0000-000000000001'`, "validation sans date ni auteur refusée");
await refuse(`update situations_avancement set statut = 'validee', valide_le = now(), valide_par = 'bureau@test.fr', total_a_provisionner_etat = 'inconnue', total_a_provisionner = 12
  where id = '00000000-0000-0000-0000-000000000001'`, "total inconnu portant un chiffre refusé");
await accepte(`update situations_avancement set statut = 'validee', valide_le = now(), valide_par = 'bureau@test.fr',
  total_a_provisionner_etat = 'connue', total_a_provisionner = 1234.5 where id = '00000000-0000-0000-0000-000000000001'`, "validation complète acceptée");
await refuse(`insert into situations_avancement (date_situation, version, corrige_situation_id, statut, valide_le, valide_par, total_a_provisionner_etat)
  values ('2026-11-30', 3, '00000000-0000-0000-0000-000000000001', 'validee', now(), 'x@test.fr', 'inconnue')`, "deux versions courantes validées à la même date refusées");
await refuse(`insert into situations_avancement (date_situation, version) values ('2026-11-30', 2)`, "version 2 sans version corrigée refusée");
// Version corrigée : brouillon v2, puis ancienne remplacée et nouvelle validée.
await accepte(`insert into situations_avancement (id, date_situation, version, corrige_situation_id)
  values ('00000000-0000-0000-0000-000000000002', '2026-11-30', 2, '00000000-0000-0000-0000-000000000001');
  begin;
  update situations_avancement set remplacee_par_id = '00000000-0000-0000-0000-000000000002' where id = '00000000-0000-0000-0000-000000000001';
  update situations_avancement set statut = 'validee', valide_le = now(), valide_par = 'bureau@test.fr', total_a_provisionner_etat = 'partielle', total_a_provisionner = 99
    where id = '00000000-0000-0000-0000-000000000002';
  commit;`, "version corrigée validée, l'ancienne marquée remplacée");

// Lignes et valeurs figées
await accepte(`insert into situations_avancement_lignes (id, situation_id, bloc, nature, cle_ligne, ordre, libelle)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'en_cours', 'devis', 'devis:101', 1, 'Chantier fictif')`, "ligne figée acceptée");
await accepte(`insert into situations_avancement_valeurs (ligne_id, colonne, valeur, etat, source)
  values ('00000000-0000-0000-0000-0000000000a1', 'E', 0.5, 'connue', 'journal')`, "case connue acceptée");
await refuse(`insert into situations_avancement_valeurs (ligne_id, colonne, valeur, etat, motif)
  values ('00000000-0000-0000-0000-0000000000a1', 'K', 0, 'inconnue', 'inconnu au 30/11')`, "case inconnue portant un chiffre (0) refusée");
await refuse(`insert into situations_avancement_valeurs (ligne_id, colonne, valeur, etat, forcee, forcage_motif)
  values ('00000000-0000-0000-0000-0000000000a1', 'C', 10, 'connue', true, '  ')`, "case forcée sans motif refusée");
await refuse(`insert into situations_avancement_valeurs (ligne_id, colonne, valeur, etat) values ('00000000-0000-0000-0000-0000000000a1', 'Z', 1, 'connue')`, "colonne hors A..R refusée");

// Valeurs forcées
await refuse(`insert into situations_avancement_forcages (situation_id, cle_ligne, colonne, valeur, motif, auteur)
  values ('00000000-0000-0000-0000-000000000002', 'devis:101', 'E', 0.6, '   ', 'bureau@test.fr')`, "valeur forcée au motif blanc refusée");
await refuse(`insert into situations_avancement_forcages (situation_id, cle_ligne, colonne, valeur, auteur)
  values ('00000000-0000-0000-0000-000000000002', 'devis:101', 'E', 0.6, 'bureau@test.fr')`, "valeur forcée sans motif refusée");
await refuse(`insert into situations_avancement_forcages (situation_id, cle_ligne, colonne, motif, auteur)
  values ('00000000-0000-0000-0000-000000000002', 'devis:101', 'E', 'relevé oublié', 'bureau@test.fr')`, "valeur forcée sans valeur refusée");

// Bases recalées
await refuse(`insert into situations_avancement_bases (cle_ligne, chantier_id, date_base) values ('devis:1', 'c1', '2026-11-30')`, "base avec deux clés refusée");
await refuse(`insert into situations_avancement_bases (date_base) values ('2026-11-30')`, "base sans clé refusée");
await accepte(`insert into situations_avancement_bases (progbat_quote_id, date_base, avancement, pct_facture, pct_acompte, libelle)
  values (101, '2026-11-30', 0.78, 0.5, 0.3, 'Base intervenante')`, "base complète acceptée");
await refuse(`insert into situations_avancement_bases (cle_ligne, date_base) values ('devis:101', '2026-11-15')`, "deuxième base pour la même ligne refusée");
await refuse(`insert into situations_avancement_bases (chantier_id, date_base, avancement) values ('c2', '2026-11-30', 1.2)`, "avancement de base > 100 % refusé");
await accepte(`insert into situations_avancement_bases (chantier_id, date_base) values ('c3', '2026-11-30')`, "base attendue (avancement vide) acceptée");

// Litiges
await accepte(`insert into chantiers_litiges (chantier_id, du, motif, auteur) values ('c4', '2026-01-01', 'protocole', 'bureau@test.fr')`, "litige ouvert accepté");
await refuse(`insert into chantiers_litiges (chantier_id, du, motif, auteur) values ('c4', '2026-06-01', 'autre', 'bureau@test.fr')`, "deuxième litige ouvert refusé");
await refuse(`insert into chantiers_litiges (chantier_id, du, au, motif, auteur) values ('c5', '2026-06-01', '2026-05-01', 'x', 'b')`, "période inversée refusée");
await refuse(`insert into chantiers_litiges (chantier_id, du, motif, auteur) values ('c6', '2026-06-01', '', 'b')`, "litige sans motif refusé");

// ── 4. Suppressions ─────────────────────────────────────────────────────────
await refuse(`delete from situations_avancement where id = '00000000-0000-0000-0000-000000000001'`,
  "situation validée avec valeurs figées : suppression refusée (aucune cascade)");
await refuse(`delete from situations_avancement_lignes where id = '00000000-0000-0000-0000-0000000000a1'`,
  "ligne figée avec valeurs : suppression refusée");
{
  await db.exec(`insert into situations_avancement (id, date_situation) values ('00000000-0000-0000-0000-000000000003', '2026-12-15');
    insert into situations_avancement_forcages (situation_id, cle_ligne, colonne, valeur, motif, auteur)
      values ('00000000-0000-0000-0000-000000000003', 'devis:101', 'E', 0.6, 'relevé oublié', 'bureau@test.fr');
    insert into situations_avancement_lignes_manuelles (situation_id, col_b_nom_chantier, litige, auteur)
      values ('00000000-0000-0000-0000-000000000003', 'CHANTIER FICTIF', true, 'bureau@test.fr');
    delete from situations_avancement where id = '00000000-0000-0000-0000-000000000003';`);
  const f = await db.query(`select count(*)::int n from situations_avancement_forcages where situation_id = '00000000-0000-0000-0000-000000000003'`);
  const m = await db.query(`select count(*)::int n from situations_avancement_lignes_manuelles where situation_id = '00000000-0000-0000-0000-000000000003'`);
  ok(f.rows[0].n === 0 && m.rows[0].n === 0, "brouillon supprimé : ses forçages et lignes manuelles partent avec lui");
}

// ── 5. Droits : rien pour un collaborateur tant que 3a-bis n'a pas ouvert ───
{
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '{"email":"bureau@test.fr"}', false);`);
  for (const t of TABLES) {
    const { rows } = await db.query(`select count(*)::int n from public.${t}`);
    assert.equal(rows[0].n, 0, `${t} : rien de visible pour un collaborateur`);
  }
  ok(true, "collaborateur connecté : aucune ligne visible (aucune policy permissive)");
  let erreur = null;
  try { await db.exec(`insert into chantiers_litiges (chantier_id, du, motif, auteur) values ('c9', '2026-01-01', 'x', 'y')`); } catch (e) { erreur = e; }
  ok(erreur, "collaborateur connecté : écriture refusée");
  await db.exec(`reset role; set role service_role;`);
  const { rows } = await db.query(`select count(*)::int n from public.situations_avancement`);
  ok(rows[0].n > 0, "service_role : lecture possible");
  await db.exec(`reset role;`);
}

console.log(`\n${nb} contrôles OK — tables des situations (tâche 3a), données fictives.`);
