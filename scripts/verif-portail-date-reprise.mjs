#!/usr/bin/env node
// Vérifie la tâche 3c du projet crm-frise-4-phases : le client voit « en pause, reprise prévue le … » pour un
// dossier décalé, la date de reprise SEULE (jamais le motif ni l'auteur du décalage).
//   1. la migration 20261218083236 ne fait que redéfinir la vue portail_dossier (une colonne ajoutée à la fin)
//      et l'aperçu admin portail_apercu_client (une colonne ajoutée à la section « dossiers ») : mêmes droits,
//      même SECURITY DEFINER, même search_path, aucune policy, aucun autre objet ; retour arrière complet ;
//   2. écran : texte « en pause » avec date à venir, date passée (rien de promis), sans date (texte d'avant) ;
//   3. banc réel (PGlite) : deux clients fictifs aux dossiers décalés ; chacun lit SA date, jamais celle de
//      l'autre ; le motif n'est lisible par aucune colonne ; un décalage déjà repris ne montre plus sa date ;
//      anon refusé.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-date-reprise.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { textePause, TEXTE_PAUSE_SANS_DATE, ouEnEstLeProjet } from "../src/Portail/ouEnEst.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const VERSION = "20261218083236";
const MIGRATION = `supabase/migrations/${VERSION}_portail_dossier_date_reprise.sql`;
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const AVANT = lire("supabase/migrations/20261210220000_portail_client_invest_messages.sql").replace(/--.*$/gm, "");
const ROLLBACK = lire("sql/202612_portail_dossier_date_reprise_rollback.sql");
const fonction = (code) => code.slice(code.indexOf("create or replace function public.portail_apercu_client"));
const corps = (code) => (fonction(code).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
const VUE = (CODE.match(/create or replace view public\.portail_dossier[\s\S]*?grant select on public\.portail_dossier to authenticated;/) || [])[0] || "";
const INTERDITS = ["motif_decalage", "decale_par_id", "repris_par_id", "statut_avant_decalage"];

// ── 1. Migration ────────────────────────────────────────────────────────────────────────────────
test("1. fichier nommé avec la version enregistrée en base, une seule migration de ce nom", () => {
  const f = readdirSync(join(racine, "supabase/migrations")).filter((x) => /_portail_dossier_date_reprise\.sql$/.test(x));
  assert.deepEqual(f, [`${VERSION}_portail_dossier_date_reprise.sql`]);
});
test("2. ne redéfinit que la vue portail_dossier et l'aperçu admin : aucune table, policy, suppression, écriture", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(\w+)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["view public.portail_dossier", "function public.portail_apercu_client"]);
  assert.ok(!/\b(alter|drop|truncate|policy|rename)\b/i.test(CODE), "aucune modification d'autre objet");
  assert.ok(!/\b(insert\s+into|update\s+public|delete\s+from)\b/i.test(CODE), "aucune écriture de données");
  for (const c of INTERDITS) assert.ok(!CODE.includes(c), `${c} n'apparaît pas dans la migration`);
});
test("3. vue : mêmes 8 colonnes dans le même ordre, date_reprise_prevue ajoutée à la fin, même filtre, security_barrier, mêmes droits", () => {
  assert.ok(VUE, "vue trouvée");
  assert.match(VUE, /with \(security_barrier = true\)/);
  assert.match(VUE, /select d\.id, d\.reference, d\.libelle, d\.type_mission, d\.statut, d\.date_ouverture,\s+d\.lettre_mission_statut, d\.lettre_mission_signee_le,\s+case when/);
  assert.match(VUE, /then d\.date_reprise_prevue end as date_reprise_prevue\s+from public\.invest_dossiers d/);
  assert.match(VUE, /where d\.portail_visible is true\s+and d\.client_id = \(select public\.portail_client_id\(\)\);/);
  // Date du décalage EN COURS seulement (même règle que etatDecalage du bureau).
  assert.match(VUE, /d\.statut = 'suspendu'\s+and d\.decale_le is not null\s+and \(d\.repris_le is null or d\.decale_le > d\.repris_le\)/);
  const sortantes = VUE.slice(VUE.indexOf("select"), VUE.indexOf("from public.invest_dossiers")).match(/\bas (\w+)/g) || [];
  assert.deepEqual(sortantes, ["as date_reprise_prevue"], "une seule colonne ajoutée");
  assert.match(VUE, /revoke all on public\.portail_dossier from public, anon, authenticated;\s+grant select on public\.portail_dossier to authenticated;/);
});
test("4. aperçu admin : corps identique à la version en service (20261210220000) sauf la date dans « dossiers » ; mêmes droits, SECURITY DEFINER, search_path vide", () => {
  const avant = corps(AVANT), apres = corps(CODE);
  assert.ok(avant.length > 1000 && apres.length > 1000, "corps trouvés");
  const ligne = "select v.id, v.reference, v.libelle, v.statut, v.date_ouverture, v.lettre_mission_statut, v.lettre_mission_signee_le";
  assert.equal(apres, avant.replace(ligne, `${ligne}, v.date_reprise_prevue`), "seule différence : la date de reprise");
  assert.notEqual(apres, avant);
  assert.match(fonction(CODE), /returns jsonb\s+language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.match(fonction(CODE), /revoke all on function public\.portail_apercu_client\(uuid\) from public, anon, authenticated;\s+grant execute on function public\.portail_apercu_client\(uuid\) to authenticated;/);
  assert.match(apres, /if not \(coalesce\(public\.is_admin\(\), false\) and coalesce\(public\.est_collaborateur_actif\(\), false\)\) then/, "administrateurs seulement");
});
test("5. retour arrière : aperçu remis à l'identique de 20261210220000, vue remise à ses 8 colonnes avec les mêmes droits", () => {
  const r = ROLLBACK.replace(/--.*$/gm, "");
  assert.equal(corps(r), corps(AVANT));
  assert.match(r, /drop view public\.portail_dossier;\s+create view public\.portail_dossier with \(security_barrier = true\) as\s+select d\.id, d\.reference, d\.libelle, d\.type_mission, d\.statut, d\.date_ouverture,\s+d\.lettre_mission_statut, d\.lettre_mission_signee_le\s+from/);
  assert.match(r, /grant select on public\.portail_dossier to authenticated;/);
  assert.ok(!/date_reprise_prevue/.test(r));
});

// ── 2. Écran ────────────────────────────────────────────────────────────────────────────────────
const AUJ = "2026-12-18";
test("6. textes : date à venir / du jour = « reprise prévue le … » ; passée = rien de promis ; sans date = texte d'avant", () => {
  assert.equal(textePause("2027-03-01", AUJ), "Votre accompagnement est en pause, reprise prévue le 01/03/2027. Votre conseiller reprendra contact avec vous pour la suite.");
  assert.match(textePause(AUJ, AUJ), /reprise prévue le 18\/12\/2026/);
  const passe = textePause("2026-12-01", AUJ);
  assert.equal(passe, "Votre accompagnement est en pause. La reprise était prévue le 01/12/2026 : votre conseiller vous recontacte pour la suite.");
  assert.ok(!/reprise prévue le/.test(passe), "une date passée n'est pas présentée comme à venir");
  for (const vide of [null, undefined, "", "pas une date"]) assert.equal(textePause(vide, AUJ), TEXTE_PAUSE_SANS_DATE, `sans date : ${vide}`);
  assert.equal(TEXTE_PAUSE_SANS_DATE, "Votre accompagnement est en pause pour le moment. Votre conseiller reprendra contact avec vous pour la suite.");
  assert.match(textePause("2027-03-01", ""), /reprise prévue le 01\/03\/2027/, "date du jour inconnue : la date seule, sans conclusion");
});
test("7. accueil « Où en est votre projet ? » : le dossier en pause affiche sa date ; un dossier non suspendu ne l'affiche jamais", () => {
  const S = (l) => etatSection({ data: l, error: null });
  const etapes = S([{ id: "e1", dossier_id: "d1", etape: "recherche", statut: "en_cours" }]);
  const b = (d) => ouEnEstLeProjet({ dossiers: S([d]), etapes, taches: S([]), pieces: { etat: "pret", demandees: [], depots: [] }, infos: { etat: "pret", reponses: [] }, aujourdhui: AUJ })[0];
  assert.match(b({ id: "d1", statut: "suspendu", date_reprise_prevue: "2027-03-01" }).enAttente, /en pause, reprise prévue le 01\/03\/2027/);
  assert.equal(b({ id: "d1", statut: "suspendu", date_reprise_prevue: null }).enAttente, TEXTE_PAUSE_SANS_DATE);
  assert.ok(!/reprise/.test(b({ id: "d1", statut: "actif", date_reprise_prevue: "2027-03-01" }).enAttente || ""));
});
test("8. l'écran du client lit la date dans la vue ; aucun fichier du portail ne lit le motif", () => {
  assert.match(lire("src/Portail/PortailClient.jsx"), /lire\("portail_dossier", "id,reference,libelle,statut,date_ouverture,lettre_mission_statut,lettre_mission_signee_le,date_reprise_prevue"\)/);
  for (const f of readdirSync(join(racine, "src/Portail")).filter((x) => /\.(m?js|jsx)$/.test(x))) {
    for (const c of INTERDITS) assert.ok(!lire(`src/Portail/${f}`).includes(c), `src/Portail/${f} ne lit pas ${c}`);
  }
});

// ── 3. Banc réel (PGlite) : étanchéité entre deux clients ───────────────────────────────────────
const { ID, nouvelleBase, sous, jeton } = await import("./lib/banc-invest.mjs");
const CB = "11111111-1111-1111-1111-1111111111b7", UB = "00000000-0000-0000-0000-0000000000b7";
const DA = "22222222-2222-2222-2222-2222222222e1", DA_CACHE = "22222222-2222-2222-2222-2222222222e2";
const DB = "22222222-2222-2222-2222-2222222222e3", DB_REPRIS = "22222222-2222-2222-2222-2222222222e4";
const JA = jeton(ID.client, "client@exemple.fr", "client_invest"), JB = jeton(UB, "b@exemple.fr", "client_invest");
let db;
async function base() {
  if (db) return db;
  db = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql", "supabase/migrations/20261217150458_invest_dossiers_decalage.sql"]);
  await db.exec(`
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false;
    alter table public.invest_dossiers enable row level security;
    grant all on public.invest_dossiers to authenticated, service_role;
    create policy ouvert on public.invest_dossiers for all to authenticated using (true) with check (true);
    create policy profero_collaborateurs_seulement on public.invest_dossiers as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, date_reprise_prevue, motif_decalage, decale_le, repris_le) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','suspendu',true,'2027-03-01','MOTIF-SECRET-A',now(),null),
      ('${DA_CACHE}','${ID.cA}','INV-A-CACHE','Caché','suspendu',false,'2027-09-09','MOTIF-SECRET-C',now(),null),
      ('${DB}','${CB}','INV-B','Dossier fictif B','suspendu',true,'2027-05-15','MOTIF-SECRET-B',now(),null),
      ('${DB_REPRIS}','${CB}','INV-B-REPRIS','Repris B','actif',true,'2026-11-01','MOTIF-SECRET-D',now() - interval '30 days',now() - interval '1 day');`);
  await db.exec(VUE);
  return db;
}
const lecture = async (j) => {
  const r = await sous(await base(), "authenticated", j, "select * from public.portail_dossier order by reference");
  assert.equal(r.erreur, null, r.erreur?.message);
  return r.rows;
};
test("9. banc : colonnes de la vue = les 8 d'origine + date_reprise_prevue, rien d'autre", async () => {
  const r = await (await base()).query(`select attname from pg_attribute where attrelid = 'public.portail_dossier'::regclass and attnum > 0 order by attnum`);
  assert.deepEqual(r.rows.map((x) => x.attname), ["id", "reference", "libelle", "type_mission", "statut", "date_ouverture", "lettre_mission_statut", "lettre_mission_signee_le", "date_reprise_prevue"]);
});
test("10. banc : le client A lit la date de SON dossier décalé, jamais celle du client B ni d'un dossier caché", async () => {
  const a = await lecture(JA);
  assert.deepEqual(a.map((x) => [x.reference, x.date_reprise_prevue && new Date(x.date_reprise_prevue).toISOString().slice(0, 10)]), [["INV-A", "2027-03-01"]]);
  const texte = JSON.stringify(a);
  for (const autre of ["2027-05-15", "2027-09-09", "INV-B", "INV-A-CACHE"]) assert.ok(!texte.includes(autre), `A ne voit pas ${autre}`);
});
test("11. banc : le client B lit sa date ; son décalage déjà repris ne montre plus de date ; rien du client A", async () => {
  const b = await lecture(JB);
  const dates = Object.fromEntries(b.map((x) => [x.reference, x.date_reprise_prevue && new Date(x.date_reprise_prevue).toISOString().slice(0, 10)]));
  assert.deepEqual(dates, { "INV-B": "2027-05-15", "INV-B-REPRIS": null });
  assert.ok(!JSON.stringify(b).includes("2027-03-01") && !JSON.stringify(b).includes("INV-A"));
});
test("12. banc : le motif n'est lisible ni par la vue, ni en le demandant ; anon et compte sans lien refusés ou vides", async () => {
  for (const j of [JA, JB]) {
    const rows = await lecture(j);
    assert.ok(!/MOTIF-SECRET/.test(JSON.stringify(rows)), "aucun motif dans les lignes");
    const r = await sous(await base(), "authenticated", j, "select motif_decalage from public.portail_dossier");
    assert.ok(r.erreur && /motif_decalage/.test(r.erreur.message), "colonne motif inexistante dans la vue");
    const d = await sous(await base(), "authenticated", j, "select motif_decalage from public.invest_dossiers");
    assert.ok(d.erreur || d.rows.length === 0, "la table elle-même reste fermée au client");
  }
  const anon = await sous(await base(), "anon", null, "select * from public.portail_dossier");
  assert.ok(anon.erreur, "anon refusé");
  const libre = await sous(await base(), "authenticated", jeton(ID.libre, "libre@exemple.fr", "client_invest"), "select * from public.portail_dossier");
  assert.deepEqual(libre.rows, [], "compte sans lien : rien");
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`  ✔ ${nom}`); } catch (e) { echecs++; console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes`);
process.exit(echecs ? 1 : 0);
