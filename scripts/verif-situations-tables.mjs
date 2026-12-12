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
//      n'écrit rien (ouverture = tâche 3a-bis) ; service_role oui ;
//   6. tâche 3a-bis (migration *_situations_avancement_bureau.sql, accord de
//      François du 12/12/2026) : lecture du fichier (seulement des policies
//      PERMISSIVE « not est_ouvrier() » sur les 7 tables, rien d'autre),
//      opérations ouvertes table par table, RESTRICTIVE intacte ; puis
//      simulation : un collaborateur du bureau lit et écrit, une valeur ou
//      ligne figée ne peut être ni modifiée ni supprimée, une situation
//      validée ne peut pas être supprimée (un brouillon oui), un ouvrier ne
//      voit rien et n'écrit rien, un compte non collaborateur non plus.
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
const nomBureau = readdirSync(join(racine, "supabase/migrations")).find((f) => /^\d{14}_situations_avancement_bureau\.sql$/.test(f));
assert.ok(nomBureau, "migration *_situations_avancement_bureau.sql versionnée (tâche 3a-bis)");
const MIGRATION_BUREAU = readFileSync(join(racine, "supabase/migrations", nomBureau), "utf8");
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
  create table public.utilisateurs (email text primary key, actif boolean, role text);
  insert into public.utilisateurs values ('bureau@test.fr', true, 'comptable'), ('ouvrier@test.fr', true, 'ouvrier'),
    ('ancien@test.fr', false, 'comptable');
  grant select on public.utilisateurs to authenticated;
  create function public.est_collaborateur_actif() returns boolean language sql stable as $$
    select exists (select 1 from public.utilisateurs u
      where u.actif and u.email = current_setting('request.jwt.claims', true)::jsonb ->> 'email') $$;
  grant execute on function public.est_collaborateur_actif() to authenticated;
  -- est_ouvrier() simplifiée (en base : security definer, mon_role() = 'ouvrier')
  create function public.est_ouvrier() returns boolean language sql stable security definer as $$
    select (select u.role from public.utilisateurs u
      where u.actif and u.email = current_setting('request.jwt.claims', true)::jsonb ->> 'email' limit 1) = 'ouvrier' $$;
  grant execute on function public.est_ouvrier() to authenticated;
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

// ── 6. Tâche 3a-bis : ouverture au bureau ──────────────────────────────────
// Opérations attendues par table (au plus étroit pour protéger l'historique).
const ATTENDU = {
  situations_avancement: ["DELETE", "INSERT", "SELECT", "UPDATE"],
  situations_avancement_lignes: ["INSERT", "SELECT"],
  situations_avancement_valeurs: ["INSERT", "SELECT"],
  situations_avancement_forcages: ["ALL"],
  situations_avancement_lignes_manuelles: ["ALL"],
  situations_avancement_bases: ["ALL"],
  chantiers_litiges: ["ALL"],
};
{
  const sql = sansCommentaires(MIGRATION_BUREAU).toLowerCase();
  const instructions = sql.split(";").map((x) => x.trim()).filter(Boolean);
  ok(instructions.length > 0 && instructions.every((i) => /^create policy "[^"]+" on public\.\w+\s+as permissive for (select|insert|update|delete|all) to authenticated\b/.test(i)),
    "3a-bis : uniquement des create policy PERMISSIVE pour authenticated");
  ok(!/\b(drop|alter|grant|revoke|security\s+definer|function|trigger|insert\s+into|update\s+\w+\s+set|delete\s+from|truncate|restrictive)\b/.test(sql),
    "3a-bis : aucun drop / alter / grant / fonction / trigger / écriture de données");
  ok(instructions.every((i) => TABLES.includes(i.match(/on public\.(\w+)/)[1])), "3a-bis : seulement les 7 tables des situations");
  ok(instructions.every((i) => /\(select not public\.est_ouvrier\(\)\)/.test(i)), "3a-bis : chaque policy exige (select not est_ouvrier())");
}
await db.exec(MIGRATION_BUREAU);
{
  const pol = await db.query(`select tablename, policyname, permissive, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 4`);
  const restrictives = pol.rows.filter((p) => p.permissive === "RESTRICTIVE");
  ok(restrictives.length === TABLES.length && restrictives.every((p) => p.policyname === "profero_collaborateurs_seulement" && p.cmd === "ALL"),
    "3a-bis : profero_collaborateurs_seulement RESTRICTIVE intacte sur les 7 tables");
  for (const t of TABLES) {
    const cmds = pol.rows.filter((p) => p.tablename === t && p.permissive === "PERMISSIVE").map((p) => p.cmd).sort();
    assert.deepEqual(cmds, ATTENDU[t], `${t} : opérations ouvertes ${cmds}`);
  }
  ok(true, "3a-bis : opérations ouvertes conformes (situations sans suppression libre, lignes / valeurs figées en lecture + création)");
  const supp = pol.rows.find((p) => p.tablename === "situations_avancement" && p.cmd === "DELETE");
  ok(/statut = 'brouillon'/.test(supp.qual), "3a-bis : suppression d'une situation limitée aux brouillons");
}
{
  const en = async (email) => {
    await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify({ email })}', false); set role authenticated;`);
  };
  const compte = async (sql) => (await db.query(sql)).rows[0].n;
  const nbLignes = async (sql) => (await db.query(sql)).affectedRows ?? 0;
  const refuseRls = async (sql, msg) => {
    let erreur = null;
    try { await db.exec(sql); } catch (e) { erreur = e; }
    ok(erreur && /row-level security/.test(String(erreur.message)), msg);
  };

  // Collaborateur du bureau (comptable)
  await en("bureau@test.fr");
  ok(await compte(`select count(*)::int n from situations_avancement`) > 0, "bureau : lit les situations");
  ok(await compte(`select count(*)::int n from situations_avancement_valeurs`) === 1, "bureau : lit les valeurs figées");
  await db.exec(`insert into situations_avancement (id, date_situation, cree_par) values ('00000000-0000-0000-0000-000000000010', '2027-01-15', 'bureau@test.fr');
    insert into situations_avancement_lignes (id, situation_id, bloc, nature, cle_ligne, ordre) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000010', 'en_cours', 'devis', 'devis:102', 1);
    insert into situations_avancement_valeurs (ligne_id, colonne, valeur, etat) values ('00000000-0000-0000-0000-0000000000b1', 'E', 0.4, 'connue');
    insert into situations_avancement_forcages (situation_id, cle_ligne, colonne, valeur, motif, auteur) values ('00000000-0000-0000-0000-000000000010', 'devis:102', 'E', 0.45, 'relevé oublié', 'bureau@test.fr');
    insert into situations_avancement_lignes_manuelles (situation_id, col_b_nom_chantier, auteur) values ('00000000-0000-0000-0000-000000000010', 'CHANTIER FICTIF', 'bureau@test.fr');
    insert into situations_avancement_bases (chantier_id, date_base) values ('c10', '2027-01-15');
    insert into chantiers_litiges (chantier_id, du, motif, auteur) values ('c10', '2027-01-01', 'protocole', 'bureau@test.fr');`);
  ok(true, "bureau : crée dans les 7 tables");
  ok(await nbLignes(`update situations_avancement set statut = 'validee', valide_le = now(), valide_par = 'bureau@test.fr', total_a_provisionner_etat = 'inconnue'
    where id = '00000000-0000-0000-0000-000000000010'`) === 1, "bureau : valide une situation");
  ok(await nbLignes(`update situations_avancement_forcages set motif = 'relevé corrigé' where situation_id = '00000000-0000-0000-0000-000000000010'`) === 1
    && await nbLignes(`update chantiers_litiges set motif = 'protocole signé' where chantier_id = 'c10'`) === 1
    && await nbLignes(`delete from situations_avancement_bases where chantier_id = 'c10'`) === 1, "bureau : modifie / supprime forçages, litiges, bases");
  ok(await nbLignes(`update situations_avancement_valeurs set valeur = 0.9`) === 0 && await nbLignes(`delete from situations_avancement_valeurs`) === 0,
    "bureau : une valeur figée ne peut être ni modifiée ni supprimée");
  ok(await nbLignes(`update situations_avancement_lignes set libelle = 'x'`) === 0 && await nbLignes(`delete from situations_avancement_lignes`) === 0,
    "bureau : une ligne figée ne peut être ni modifiée ni supprimée");
  ok(await nbLignes(`delete from situations_avancement where statut = 'validee'`) === 0, "bureau : une situation validée ne peut pas être supprimée");
  await db.exec(`insert into situations_avancement (id, date_situation) values ('00000000-0000-0000-0000-000000000011', '2027-02-15')`);
  ok(await nbLignes(`delete from situations_avancement where id = '00000000-0000-0000-0000-000000000011'`) === 1, "bureau : un brouillon peut être supprimé");

  // Ouvrier : rien
  await en("ouvrier@test.fr");
  for (const t of TABLES) assert.equal(await compte(`select count(*)::int n from public.${t}`), 0, `${t} : rien pour un ouvrier`);
  ok(true, "ouvrier : aucune ligne visible dans les 7 tables");
  await refuseRls(`insert into chantiers_litiges (chantier_id, du, motif, auteur) values ('c11', '2027-01-01', 'x', 'y')`, "ouvrier : création de litige refusée");
  await refuseRls(`insert into situations_avancement (date_situation) values ('2027-03-15')`, "ouvrier : création de situation refusée");
  ok(await nbLignes(`update situations_avancement_forcages set motif = 'x'`) === 0 && await nbLignes(`delete from chantiers_litiges`) === 0,
    "ouvrier : aucune modification ni suppression");

  // Compte non collaborateur actif : la RESTRICTIVE s'applique toujours
  await en("ancien@test.fr");
  for (const t of TABLES) assert.equal(await compte(`select count(*)::int n from public.${t}`), 0, `${t} : rien pour un compte inactif`);
  ok(true, "compte non collaborateur actif : aucune ligne visible (RESTRICTIVE)");
  await refuseRls(`insert into chantiers_litiges (chantier_id, du, motif, auteur) values ('c12', '2027-01-01', 'x', 'y')`, "compte non collaborateur actif : écriture refusée");
  await db.exec(`reset role;`);
}

console.log(`\n${nb} contrôles OK — tables des situations (tâches 3a et 3a-bis), données fictives.`);
