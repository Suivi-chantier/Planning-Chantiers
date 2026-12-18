#!/usr/bin/env node
// Vérifie la carte « Votre conseiller » de l'espace client (tâches 6 et 6b du projet portail-client-invest) :
//   - la migration 20261209210000 : purement additive, table avec profero_collaborateurs_seulement,
//     vue client listant ses colonnes une par une (aucune colonne non publique), lien Google Agenda seul ;
//   - sur un VRAI PostgreSQL (PGlite) : chaque client ne voit que SON conseiller ; anon, compte sans portail,
//     collaborateur non admin ne voient rien ; aperçu admin = écran du client ; retour arrière propre ;
//   - l'affichage : sans photo (initiales), sans lien, sans conseiller, en erreur ; aucun bouton mort ;
//     rendu identique en lecture seule ; aucune colonne non publique lue par l'écran ;
//   - le bureau : réglage dans la fiche collaborateur (Réglages Invest → Utilisateurs, administrateurs).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-conseiller.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import {
  carteConseiller, initiales, lienTelephone, lienWhatsApp, lienRendezVous, photoSure, validerCarteConseiller, telephoneLisible,
  COLONNES_CONSEILLER, TEXTES_CONSEILLER,
} from "../src/Portail/conseillerVue.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION = "supabase/migrations/20261209210000_portail_client_invest_conseiller.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire("sql/202612_portail_client_invest_conseiller_rollback.sql");
const PORTAIL = lire("src/Portail/PortailClient.jsx");
const ECRAN = lire("src/Portail/PortailEcran.jsx");
const CARTE = lire("src/Portail/CarteConseillerEcran.jsx");
const REGLAGE = lire("src/Invest/ReglageCarteConseiller.jsx");
const ADMIN = lire("src/Invest/Admin.jsx");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const S = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });
// Exemple issu des tests, données fictives.
const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const COMPLET = { nom_complet: "Camille Exemple", photo: PHOTO, telephone: "06 00 00 00 01", whatsapp: "33600000001", lien_rdv: "https://calendar.app.google/exempleFictif" };

// ── 1. Migration ─────────────────────────────────────────────────────────────────────────────────
test("1. migration purement additive : une table, une vue, la fonction d'aperçu redéfinie ; aucune suppression ni réécriture", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(table|view|function|policy)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["table public.invest_conseiller_cartes", "policy invest_conseiller_cartes_admin", "policy profero_collaborateurs_seulement",
    "view public.portail_conseiller", "function public.portail_apercu_client"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|insert\s+into|update\s+public)\b/i.test(CODE), "ni suppression ni écriture de données");
  assert.deepEqual([...CODE.matchAll(/\balter\s+table\s+([\w.]+)/gi)].map((m) => m[1]), ["public.invest_conseiller_cartes"], "seule la nouvelle table est modifiée (RLS)");
  assert.deepEqual([...CODE.matchAll(/create policy \w+ on ([\w.]+)/g)].map((m) => m[1]), ["public.invest_conseiller_cartes", "public.invest_conseiller_cartes"], "policies sur la nouvelle table seulement");
});
test("2. nouvelle table : RLS, profero_collaborateurs_seulement RESTRICTIVE, écriture et lecture réservées aux administrateurs", () => {
  assert.match(CODE, /alter table public\.invest_conseiller_cartes enable row level security;/);
  assert.match(CODE, /create policy profero_collaborateurs_seulement on public\.invest_conseiller_cartes\s+as restrictive for all to authenticated\s+using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(CODE, /create policy invest_conseiller_cartes_admin on public\.invest_conseiller_cartes\s+for all to authenticated\s+using \(\(select public\.is_admin\(\)\)\) with check \(\(select public\.is_admin\(\)\)\);/);
  assert.match(CODE, /revoke all on public\.invest_conseiller_cartes from public, anon, authenticated;/);
});
test("3. vue client : colonnes publiques listées une par une, filtre sur portail_client_id(), security_barrier, lecture seule", () => {
  const vue = CODE.match(/create view public\.portail_conseiller with \(security_barrier = true\) as([\s\S]*?);/);
  assert.ok(vue, "vue security_barrier");
  const select = vue[1].match(/^\s*select\s+([\s\S]*?)\s+from \(/)[1];
  const colonnes = select.split(",").map((c) => c.trim().split(/\s+as\s+/i).pop().replace(/^\w+\./, ""));
  assert.deepEqual(colonnes, COLONNES_CONSEILLER, "mêmes colonnes que l'écran, dans le même ordre");
  assert.ok(!/\*/.test(vue[1]), "jamais select *");
  assert.ok(!/\b(email|role|branches|nav_order|prenom_planning|actif\s*,|created_at\s*,|utilisateur_id\s*,)\b/.test(select), "aucune colonne non publique");
  assert.match(vue[1], /where d\.client_id = \(select public\.portail_client_id\(\)\)/, "filtré sur le client de la connexion, jamais un identifiant passé par l'écran");
  assert.match(vue[1], /u\.actif is true/, "collaborateur désactivé : aucun conseiller présenté");
  assert.match(CODE, /revoke all on public\.portail_conseiller from public, anon, authenticated;\s+grant select on public\.portail_conseiller to authenticated;/);
});
test("4. contraintes : lien de réservation Google Agenda seulement, WhatsApp international, photo intégrée bornée", () => {
  assert.match(CODE, /lien_rdv ~ '\^https:\/\/\(calendar\\\.app\\\.google\|calendar\\\.google\\\.com\)\//);
  assert.match(CODE, /whatsapp ~ '\^\[1-9\]\[0-9\]\{7,14\}\$'/);
  assert.match(CODE, /length\(photo\) <= 300000/);
  assert.match(CODE, /photo ~ '\^data:image\/\(jpeg\|png\|webp\);base64,/);
});

// ── 2. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
const M = ["lecture", "documents", "ecran", "reponses", "depots"].map((k) => ({
  lecture: "20261001200000_portail_client_invest_lecture", documents: "20261001210000_portail_client_invest_documents", ecran: "20261001220000_portail_client_invest_ecran",
  reponses: "20261002180000_portail_client_invest_reponses", depots: "20261002200000_portail_client_invest_depots" })[k]).map((f) => `supabase/migrations/${f}.sql`);
const CB = "11111111-1111-1111-1111-1111111111b7", UB = "00000000-0000-0000-0000-0000000000b7", CC = "11111111-1111-1111-1111-1111111111c7", UC = "00000000-0000-0000-0000-0000000000c7";
const CONS_A = "00000000-0000-0000-0000-0000000000d1", CONS_B = "00000000-0000-0000-0000-0000000000d2", CONS_X = "00000000-0000-0000-0000-0000000000d3";
const JB = jeton(UB, "b@exemple.fr", "client_invest"), JC = jeton(UC, "c@exemple.fr", "client_invest");
const LIRE = `select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) as v from (select ${COLONNES_CONSEILLER.join(", ")} from public.portail_conseiller) x`;

let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(`
    alter table public.invest_clients add column if not exists telephone text;
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text);
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid, dossier_id uuid, step_label text, action_title text, status text, due_date date, completed_at timestamptz, commentaire text);
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (true) with check (true)', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr'), ('${UC}','c@exemple.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CC}','Cid','Client C');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}'), ('${CC}','${UC}');`);
  for (const m of M) await d.exec(lire(m));
  await d.exec(lire("supabase/migrations/20261209160000_portail_client_invest_apercu.sql"));
  await d.exec(SQL);
  // Exemple issu des tests, données fictives : A a un conseiller complet (et un ancien dossier clos chez un autre),
  // B un conseiller sans carte, C un conseiller désactivé ; le client Sans n'a aucun dossier.
  await d.exec(`
    insert into public.utilisateurs (id, email, nom, role, actif) values
      ('${CONS_A}','cons.a@test.fr','Camille Exemple','commercial',true), ('${CONS_B}','cons.b@test.fr','Bruno Exemple','commercial',true),
      ('${CONS_X}','cons.x@test.fr','Xavier Parti','commercial',false);
    insert into public.invest_conseiller_cartes (utilisateur_id, photo, telephone_pro, whatsapp, lien_rdv) values
      ('${CONS_A}','${PHOTO}','06 00 00 00 01','33600000001','https://calendar.app.google/exempleFictif'),
      ('${CONS_X}',null,'06 00 00 00 09',null,null);
    insert into public.invest_dossiers (id, client_id, reference, statut, conseiller_id, date_ouverture) values
      ('22222222-2222-2222-2222-2222222222e1','${ID.cA}','INV-A','actif','${CONS_A}','2026-09-01'),
      ('22222222-2222-2222-2222-2222222222e2','${ID.cA}','INV-A-OLD','clos','${CONS_B}','2026-11-01'),
      ('22222222-2222-2222-2222-2222222222e3','${CB}','INV-B','actif','${CONS_B}','2026-09-01'),
      ('22222222-2222-2222-2222-2222222222e4','${CC}','INV-C','actif','${CONS_X}','2026-09-01');`);
  return d;
}
const vu = async (jt, role = "authenticated") => { const r = await sous(db, role, jt, LIRE); return r.erreur ? { erreur: r.erreur } : { v: r.rows[0].v }; };

test("5. banc : chaque client voit SON conseiller, et lui seul (dossier en cours d'abord)", async () => {
  db = await base();
  const a = await vu(J.client), b = await vu(JB);
  assert.equal(a.erreur, undefined, a.erreur?.message);
  assert.deepEqual(a.v, [COMPLET], "client A : son conseiller complet");
  assert.deepEqual(b.v, [{ nom_complet: "Bruno Exemple", photo: null, telephone: null, whatsapp: null, lien_rdv: null }], "client B : son conseiller, sans carte");
  for (const interdit of ["Bruno", "Xavier"]) assert.ok(!JSON.stringify(a.v).includes(interdit), `client A voit ${interdit}`);
  assert.ok(!JSON.stringify(b.v).includes("Camille"), "client B voit le conseiller de A");
});
test("6. banc : conseiller désactivé ou client sans dossier = aucun conseiller (texte neutre à l'écran)", async () => {
  assert.deepEqual((await vu(JC)).v, [], "collaborateur désactivé : jamais présenté");
  await db.exec(`insert into public.invest_clients (id, prenom, nom) values ('11111111-1111-1111-1111-1111111111e9','Sans','Dossier');
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e9','sans@exemple.fr');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('11111111-1111-1111-1111-1111111111e9','00000000-0000-0000-0000-0000000000e9');`);
  assert.deepEqual((await vu(jeton("00000000-0000-0000-0000-0000000000e9", "sans@exemple.fr", "client_invest"))).v, []);
});
test("7. banc : aucune colonne non publique exposée ; le client ne lit ni n'écrit la table des cartes", async () => {
  const cols = await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'portail_conseiller' order by ordinal_position`);
  assert.deepEqual(cols.rows.map((r) => r.column_name), COLONNES_CONSEILLER);
  const tout = await sous(db, "authenticated", J.client, `select to_jsonb(v) as v from public.portail_conseiller v`);
  assert.deepEqual(Object.keys(tout.rows[0].v).sort(), [...COLONNES_CONSEILLER].sort());
  assert.ok(!JSON.stringify(tout.rows[0].v).includes("cons.a@test.fr") && !JSON.stringify(tout.rows[0].v).includes("commercial"), "ni e-mail ni rôle");
  // (utilisateurs : déjà fermée au client par profero_collaborateurs_seulement, vérifié sur la vraie base.)
  const t = await sous(db, "authenticated", J.client, `select count(*)::int as n from public.invest_conseiller_cartes`);
  assert.ok(t.erreur || t.rows[0].n === 0, "client : table des cartes lisible");
  const w = await sous(db, "authenticated", J.client, `insert into public.invest_conseiller_cartes (utilisateur_id) values ('${CONS_B}')`);
  assert.ok(w.erreur, "client : écriture dans la table refusée");
  const v = await sous(db, "authenticated", J.client, `update public.portail_conseiller set telephone = 'x'`);
  assert.ok(v.erreur, "vue non modifiable par le client");
});
test("8. banc : anon refusé ; compte authentifié sans portail, collaborateur non admin et admin étiqueté client ne voient aucun conseiller", async () => {
  const anon = await sous(db, "anon", { role: "anon" }, `select count(*) from public.portail_conseiller`);
  assert.ok(anon.erreur && /permission denied/.test(anon.erreur.message), "anon : accès refusé");
  const anonT = await sous(db, "anon", { role: "anon" }, `select count(*) from public.invest_conseiller_cartes`);
  assert.ok(anonT.erreur, "anon : table refusée");
  for (const [nom, jt] of [["compte sans portail", J.libre], ["commercial", J.commercial], ["admin étiqueté client", { ...J.admin, profero_population: "client_invest" }], ["commercial étiqueté client", J.commercialFalsifie]]) {
    const r = await vu(jt);
    assert.ok(r.erreur || r.v.length === 0, `${nom} : voit un conseiller`);
  }
});
test("9. banc : seuls les administrateurs lisent et modifient les cartes ; contraintes (Google Agenda seulement, WhatsApp international)", async () => {
  const c = await sous(db, "authenticated", J.commercial, `select count(*)::int as n from public.invest_conseiller_cartes`);
  assert.equal(c.rows[0]?.n ?? 0, 0, "commercial : aucune carte lisible");
  const ci = await sous(db, "authenticated", J.commercial, `insert into public.invest_conseiller_cartes (utilisateur_id) values ('${CONS_B}')`);
  assert.ok(ci.erreur, "commercial : écriture refusée");
  const a = await sous(db, "authenticated", J.admin, `select count(*)::int as n from public.invest_conseiller_cartes`);
  assert.equal(a.rows[0].n, 2, "admin : lit les cartes");
  const ai = await sous(db, "authenticated", J.admin, `insert into public.invest_conseiller_cartes (utilisateur_id, lien_rdv) values ('${CONS_B}','https://calendar.google.com/calendar/appointments/schedules/Exemple') returning utilisateur_id`);
  assert.equal(ai.erreur, null, ai.erreur?.message);
  for (const [col, val] of [["lien_rdv", "https://www.icloud.com/calendar/x"], ["lien_rdv", "webcal://p01-caldav.icloud.com/x"], ["lien_rdv", "javascript:alert(1)"],
    ["lien_rdv", "http://calendar.app.google/x"], ["whatsapp", "+33600000001"], ["whatsapp", "0600000001"], ["photo", "https://exemple.invalid/x.png"], ["telephone_pro", "abc"]]) {
    const r = await sous(db, "authenticated", J.admin, `update public.invest_conseiller_cartes set ${col} = $1 where utilisateur_id = '${CONS_A}'`, [val]);
    assert.ok(r.erreur && /check/i.test(r.erreur.message), `${col} = ${val} : accepté`);
  }
});
test("10. banc : l'aperçu admin montre la MÊME carte que le client ; refusé aux autres", async () => {
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB], [CC, JC]]) {
    const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [client]);
    assert.equal(ap.erreur, null, ap.erreur?.message);
    assert.deepEqual(ap.rows[0].v.conseiller, (await vu(jt)).v, `client ${client} : aperçu ≠ écran du client`);
  }
  for (const [role, jt] of [["authenticated", J.commercial], ["authenticated", J.client], ["anon", { role: "anon" }]]) {
    const r = await sous(db, role, jt, `select public.portail_apercu_client($1) as v`, [ID.cA]);
    assert.ok(r.erreur, "aperçu refusé hors administrateurs");
  }
});
test("11. banc : retour arrière propre (vue et table retirées, aperçu revenu à sa définition précédente, écran du client intact)", async () => {
  await db.exec(ROLLBACK);
  const r = await db.query(`select to_regclass('public.portail_conseiller') as v, to_regclass('public.invest_conseiller_cartes') as t`);
  assert.deepEqual([r.rows[0].v, r.rows[0].t], [null, null]);
  const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [ID.cA]);
  assert.equal(ap.erreur, null, ap.erreur?.message);
  assert.ok(!("conseiller" in ap.rows[0].v), "aperçu sans la carte");
  assert.equal(propsApercu({ data: ap.rows[0].v, error: null }).espace.conseiller.etat, "erreur", "carte absente = erreur affichée, jamais « aucun conseiller »");
  const d = await sous(db, "authenticated", J.client, `select count(*)::int as n from public.portail_client`);
  assert.equal(d.erreur, null, d.erreur?.message);
});

// ── 3. Logique pure ───────────────────────────────────────────────────────────────────────────────
test("12. carte : chargement, erreur, aucun conseiller et prêt sont quatre états distincts ; une erreur n'est jamais « aucun conseiller »", () => {
  assert.equal(carteConseiller(undefined).etat, "chargement");
  assert.equal(carteConseiller(S(null, { message: "relation portail_conseiller does not exist" })).etat, "erreur");
  assert.equal(carteConseiller(S([], { message: "x" })).etat, "erreur");
  assert.equal(carteConseiller({ etat: "ok" }).etat, "erreur", "section illisible = erreur");
  assert.deepEqual(carteConseiller(S([])), { etat: "aucun", texte: "Votre conseiller Profero vous sera présenté très bientôt." });
  const c = carteConseiller(S([COMPLET]));
  assert.equal(c.etat, "pret");
  assert.deepEqual([c.nom, c.initiales, c.photo, c.telephone, c.whatsapp, c.rdv, c.messages],
    ["Camille Exemple", "CE", PHOTO, { texte: "06 00 00 00 01", href: "tel:+33600000001" }, "https://wa.me/33600000001", "https://calendar.app.google/exempleFictif", []]);
});
test("13. sans photo, sans lien, liens invalides : initiales, aucun bouton, message clair", () => {
  assert.deepEqual(["Camille Exemple", "jean-pierre martin", "Émile", "", null, "  "].map(initiales), ["CE", "JM", "É", "P", "P", "P"]);
  assert.equal(photoSure("https://exemple.invalid/x.png"), null, "une adresse d'image externe n'est jamais affichée");
  assert.equal(photoSure("data:image/svg+xml;base64,AAAA"), null, "SVG refusé");
  const sans = carteConseiller(S([{ nom_complet: "Bruno Exemple", photo: null, telephone: null, whatsapp: null, lien_rdv: null }]));
  assert.deepEqual([sans.photo, sans.telephone, sans.whatsapp, sans.rdv, sans.messages], [null, null, null, null, ["Ses coordonnées seront bientôt disponibles ici."]]);
  const telSeul = carteConseiller(S([{ ...COMPLET, whatsapp: null, lien_rdv: null }]));
  assert.deepEqual(telSeul.messages, ["La prise de rendez-vous en ligne sera bientôt disponible."]);
  for (const mauvais of ["https://www.icloud.com/calendar/x", "webcal://x", "javascript:alert(1)", "http://calendar.app.google/x", "https://calendar.app.google.evil.example/x"])
    assert.equal(lienRendezVous(mauvais), null, `lien accepté : ${mauvais}`);
  assert.equal(lienRendezVous("https://calendar.google.com/calendar/appointments/schedules/AbC"), "https://calendar.google.com/calendar/appointments/schedules/AbC");
  assert.deepEqual(["06 12 34 56 78", "+33 6 12 34 56 78", "12", "abc", ""].map(lienTelephone), ["tel:+33612345678", "tel:+33612345678", null, null, null]);
  assert.deepEqual(["33612345678", "+33 6 12 34 56 78", "0612345678", "12", null].map(lienWhatsApp), ["https://wa.me/33612345678", "https://wa.me/33612345678", null, null, null]);
});
test("13b. numéro affiché lisible (lancement 4a) : 06 87 63 48 56 ; +33 6 … ; tout autre format laissé tel quel ; lien d'appel inchangé", () => {
  // Exemple issu des tests, données fictives.
  assert.deepEqual(["0600000001", "06.00.00.00.01", "06 00 00 00 01", "+33600000001", "+33 6 00 00 00 01", "(0)6 00 00 00 01"].map(telephoneLisible),
    ["06 00 00 00 01", "06 00 00 00 01", "06 00 00 00 01", "+33 6 00 00 00 01", "+33 6 00 00 00 01", "06 00 00 00 01"]);
  for (const tel of ["+41 22 000 00 00", "06 00 00", "poste 12", "0033 6 00 00 00 01"]) assert.equal(telephoneLisible(tel), tel, `format inattendu laissé tel quel : ${tel}`);
  assert.deepEqual([null, undefined, "", "  "].map(telephoneLisible), ["", "", "", ""]);
  const c = carteConseiller(S([{ ...COMPLET, telephone: "0600000001" }]));
  assert.deepEqual(c.telephone, { texte: "06 00 00 00 01", href: "tel:+33600000001" }, "affiché espacé, lien d'appel identique");
  assert.deepEqual(carteConseiller(S([{ ...COMPLET, telephone: "+33600000001" }])).telephone, { texte: "+33 6 00 00 00 01", href: "tel:+33600000001" });
});
test("14. saisie de la fiche collaborateur : mêmes règles que la base ; valeurs nettoyées ; vide permis", () => {
  assert.deepEqual(validerCarteConseiller({}), { valeurs: { photo: null, telephone_pro: null, whatsapp: null, lien_rdv: null }, erreurs: [] });
  const ok = validerCarteConseiller({ telephone_pro: " 06 12 34 56 78 ", whatsapp: "+33 6 12 34 56 78", lien_rdv: "https://calendar.app.google/Abc", photo: PHOTO });
  assert.deepEqual(ok, { valeurs: { photo: PHOTO, telephone_pro: "06 12 34 56 78", whatsapp: "33612345678", lien_rdv: "https://calendar.app.google/Abc" }, erreurs: [] });
  const ko = validerCarteConseiller({ telephone_pro: "abc", whatsapp: "0612345678", lien_rdv: "https://www.icloud.com/x", photo: "https://x/y.png" });
  assert.equal(ko.erreurs.length, 4);
  assert.ok(ko.erreurs.some((e) => /sans le 0/.test(e)) && ko.erreurs.some((e) => /Google Agenda/.test(e)));
  // Mêmes motifs que les contraintes de la table.
  assert.ok(CODE.includes("'^\\+?[0-9][0-9 .]{8,18}[0-9]$'"), "téléphone : même règle qu'en base");
});

// ── 4. Rendu réel (react-dom/server) ─────────────────────────────────────────────────────────────
const require = createRequire(import.meta.url);
let M2 = null;
test("15. l'écran se construit avec la carte (bundle esbuild, sans supabase)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-conseiller");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit : ${a.path}` }] })); } }] });
  M2 = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
});
const ESPACE = { client: { prenom: "Alice" }, dossiers: S([]), etapes: S([]), taches: S([]), documents: S([]), evenements: S([]) };
const html = (conseiller, lectureSeule = false) => {
  if (!M2) throw new Error("rendu indisponible (contrôle 15 en échec)");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return renderToStaticMarkup(React.createElement(M2.EspaceClientEcran, { espace: { ...ESPACE, conseiller }, infos: { etat: "chargement" }, pieces: { etat: "chargement" },
    aujourdhui: "2026-12-09", lectureSeule, actions: {} })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
};
const carte = (h) => { const m = h.match(/<section class="pc-carte" id="pc-conseiller"[\s\S]*?<\/section>/); assert.ok(m, "carte rendue"); return m[0]; };
const texteVisible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const CAS = {
  complet: S([COMPLET]),
  sansPhoto: S([{ ...COMPLET, photo: null }]),
  photoExterne: S([{ ...COMPLET, photo: "https://exemple.invalid/x.png" }]),
  sansLien: S([{ ...COMPLET, lien_rdv: null }]),
  sansRien: S([{ nom_complet: "Bruno Exemple", photo: null, telephone: null, whatsapp: null, lien_rdv: null }]),
  liensInvalides: S([{ nom_complet: "Bruno Exemple", photo: null, telephone: "abc", whatsapp: "0600000000", lien_rdv: "https://www.icloud.com/calendar/x" }]),
  aucun: S([]),
  erreur: S(null, { message: "relation portail_conseiller does not exist" }),
  chargement: undefined,
};
test("16. carte complète (compacte, lancement 4l), après « Votre avancement » et avant les messages : photo, nom, numéro écrit, trois liens valables", () => {
  const h = html(CAS.complet);
  assert.ok(h.indexOf('id="pc-ou-en-est"') < h.indexOf('id="pc-conseiller"') && h.indexOf('id="pc-conseiller"') < h.indexOf('id="pc-messages"'), "après « Votre avancement », juste avant les messages");
  assert.match(h, /<section class="pc-carte" id="pc-conseiller"[^>]*><h2 class="pc-cons-lib">Votre conseiller<\/h2>/);
  const c = carte(h);
  assert.ok(c.includes(`<img src="${PHOTO}" alt="Photo de Camille Exemple"/>`));
  assert.ok(c.includes("Camille Exemple") && c.includes("06 00 00 00 01"));
  const liens = [...c.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[2], m[1]]);
  assert.deepEqual(liens, [["Prendre rendez-vous", "https://calendar.app.google/exempleFictif"], ["Appeler", "tel:+33600000001"], ["WhatsApp", "https://wa.me/33600000001"]]);
  assert.ok(c.includes(TEXTES_CONSEILLER.rdv), "rendez-vous par téléphone annoncé");
  assert.ok(!/72 h/.test(c), "pas d'engagement de délai tant que le fil de messages n'existe pas (tâche 12)");
});
test("16b. lancement 4l : « Écrire » mène aux messages quand le fil existe, pour le client seulement ; jamais dans l'aperçu ni sans fil", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const rendu = (messages, lectureSeule) => carte(renderToStaticMarkup(React.createElement(M2.EspaceClientEcran, { espace: { ...ESPACE, conseiller: CAS.complet, messages },
    infos: { etat: "chargement" }, pieces: { etat: "chargement" }, aujourdhui: "2026-12-09", lectureSeule, actions: {} })));
  const liens = (c) => [...c.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[2], m[1]]);
  assert.deepEqual(liens(rendu(S([]), false)).at(-1), ["Écrire", "#pc-messages"], "client avec fil de messages : « Écrire » en dernier");
  for (const [m, ls] of [[S([]), true], [undefined, false], [{ etat: "indisponible", lignes: [] }, false], [S(null, { message: "x" }), false]])
    assert.ok(!liens(rendu(m, ls)).some(([t]) => t === "Écrire"), `pas de « Écrire » (${ls ? "aperçu" : JSON.stringify(m?.etat ?? "chargement")})`);
});
test("17. sans photo (ou photo externe) : initiales dans un rond, jamais une image", () => {
  for (const k of ["sansPhoto", "photoExterne", "sansRien"]) {
    const c = carte(html(CAS[k]));
    assert.ok(!/<img\b/.test(c), `${k} : image rendue`);
    assert.match(c, /data-portrait="initiales"[^>]*>(CE|BE)<\/div>/, `${k} : initiales`);
  }
});
test("18. aucun bouton mort : chaque lien mène quelque part ; sans information, pas de bouton mais un message clair", () => {
  for (const [k, s] of Object.entries(CAS)) {
    const c = carte(html(s));
    for (const [, href] of c.matchAll(/<a [^>]*href="([^"]*)"/g)) assert.match(href, /^(tel:\+\d{8,15}|https:\/\/wa\.me\/\d{8,15}|https:\/\/(calendar\.app\.google|calendar\.google\.com)\/\S+)$/, `${k} : lien ${href}`);
    assert.ok(!/<a (?![^>]*href=)/.test(c) && !/href=""|href="#"/.test(c), `${k} : lien sans destination`);
    assert.ok(!/<button\b|disabled/.test(c), `${k} : bouton inactif`);
  }
  const sans = carte(html(CAS.sansRien));
  assert.ok(!/<a\b/.test(sans) && sans.includes("Ses coordonnées seront bientôt disponibles ici."));
  const inval = carte(html(CAS.liensInvalides));
  assert.ok(!/<a\b/.test(inval) && inval.includes("Ses coordonnées seront bientôt disponibles ici."), "liens invalides : aucun bouton");
  const sansLien = carte(html(CAS.sansLien));
  assert.ok(!sansLien.includes("Prendre rendez-vous") && sansLien.includes("La prise de rendez-vous en ligne sera bientôt disponible."));
});
test("19. aucun conseiller, erreur, chargement : trois textes distincts ; l'erreur est annoncée comme telle", () => {
  const aucun = carte(html(CAS.aucun)), err = carte(html(CAS.erreur)), ch = carte(html(CAS.chargement));
  assert.ok(aucun.includes("Votre conseiller Profero vous sera présenté très bientôt.") && !/role="alert"/.test(aucun));
  assert.match(err, /role="alert"[^>]*>Impossible d'afficher votre conseiller pour le moment/);
  assert.ok(!err.includes("très bientôt") && !/<a\b/.test(err), "erreur jamais présentée comme « aucun conseiller »");
  assert.ok(ch.includes("Chargement de votre conseiller…"));
});
test("20. lecture seule (aperçu du bureau) : carte identique, liens seulement, aucune écriture ; aucun mot interdit", () => {
  for (const [k, s] of Object.entries(CAS)) {
    const client = carte(html(s, false)), apercu = carte(html(s, true));
    assert.equal(apercu, client, `${k} : aperçu ≠ écran du client`);
    assert.ok(!/<button|<input|<form|<select|<textarea/.test(apercu), `${k} : champ ou bouton d'action`);
    assert.deepEqual(motsInterditsTrouves(texteVisible(apercu)), [], `${k} : mot interdit`);
  }
  assert.match(sansCommentaires(lire("src/Invest/crm/ApercuClient.jsx")), /<EspaceClientEcran espace=\{vue\.espace\}[^>]*lectureSeule=\{true\} actions=\{\{\}\} \/>/, "l'aperçu passe l'espace complet (carte comprise)");
  const p = propsApercu({ error: null, data: { compte_portail: true, client: {}, dossiers: [], etapes: [], taches: [], documents: [], evenements: [], conseiller: [COMPLET], reponses: [], donnees_dossier: {}, pieces_demandees: [], depots: [] } });
  assert.deepEqual(p.espace.conseiller, CAS.complet, "aperçu : même section que l'écran du client");
});

// ── 5. Code : aucune colonne non publique lue, affichage pur, bureau réservé aux administrateurs ─────
test("21. l'écran du client ne lit que les colonnes publiques ; la carte n'accède jamais à la base", () => {
  const m = PORTAIL.match(/lire\("portail_conseiller", "([^"]+)"\)/);
  assert.ok(m, "chargement dans PortailClient.jsx");
  assert.deepEqual(m[1].split(","), COLONNES_CONSEILLER);
  assert.ok(!/invest_conseiller_cartes|utilisateurs/.test(sansCommentaires(PORTAIL)), "le portail ne lit jamais les tables du bureau");
  assert.match(sansCommentaires(PORTAIL), /conseiller: etatSection\(co\)/, "erreur de lecture conservée (vue absente = erreur)");
  const code = sansCommentaires(CARTE) + sansCommentaires(lire("src/Portail/conseillerVue.mjs"));
  assert.ok(!/supabase|\.(from|rpc|select|insert|update|upsert|delete|invoke)\(|fetch\(|storage/.test(code), "affichage pur");
  assert.equal(lire("src/Portail/conseillerVue.js").trim(), 'export * from "./conseillerVue.mjs";', "façade .js");
  assert.ok(!/\bimport\b/.test(lire("src/Portail/conseillerVue.mjs").replace(/\/\/.*$/gm, "")), "module pur sans import");
  assert.match(sansCommentaires(ECRAN), /<CarteConseiller section=\{espace\.conseiller\} ecrire=\{ecrire\} \/>/);
});
test("22. bureau : réglage dans la fiche collaborateur (Réglages Invest → Utilisateurs), page réservée aux administrateurs ; écrit seulement la table des cartes", () => {
  const admin = sansCommentaires(ADMIN);
  assert.match(admin, /const isAdmin = profil\?\.role === "admin";\s+if \(!isAdmin\) return \(/, "page Réglages : administrateurs seulement");
  assert.match(admin, /\{carteId === u\.id && editId !== u\.id && <ReglageCarteConseiller T=\{T\} utilisateur=\{u\} monId=\{monId\} \/>\}/);
  const r = sansCommentaires(REGLAGE);
  assert.deepEqual([...r.matchAll(/\.from\("([\w-]+)"\)/g)].map((x) => x[1]), ["invest_conseiller_cartes", "invest_conseiller_cartes"], "une seule table lue et écrite");
  assert.ok(!/\.(rpc|delete|insert|update)\(|storage|functions\./.test(r), "ni autre écriture, ni stockage");
  assert.match(r, /\.upsert\(\{\s*utilisateur_id: utilisateur\.id, \.\.\.verif\.valeurs,/, "valeurs contrôlées par validerCarteConseiller");
  assert.match(r, /<CarteConseiller section=\{apercu\} \/>/, "aperçu avec le composant du client");
  const acces = lire("src/access.js");
  assert.match(acces, /const INVEST_ADMIN_PAGES = \[[\s\S]*?"admin",\s*\];/, "page admin dans la liste par défaut d'admin");
  for (const role of ["INVEST_DIRECTION_PAGES", "INVEST_COMMERCIAL_PAGES", "INVEST_CONSEILLER_PAGES"])
    assert.ok(!new RegExp(`const ${role} = \\[[^\\]]*"admin"`).test(acces), `${role} : pas de page admin par défaut`);
});
test("23. branché : workflow, journal des mises à jour", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-conseiller\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Portail client Invest : la carte « Votre conseiller »/);
});

await lancer();
