#!/usr/bin/env node
// Vérifie la tâche 11 du projet portail-client-invest : « Intéressé » → tâche conseiller + page de réservation du
// conseiller.
//   - logique pure (reponsePropositionVue.mjs) : bloc « Prenez rendez-vous » construit à partir de carteConseiller()
//     (même lien, même règle Google Agenda que la carte « Votre conseiller ») ; lien, sans lien, aucun conseiller,
//     erreur de lecture et chargement distincts ; un seul envoi à la fois (double clic) ;
//   - sur un VRAI PostgreSQL (PGlite) chargé de toutes les migrations portail : « Intéressé » cliqué deux fois = une
//     réponse, UNE tâche conseiller ; le lien lu dans portail_conseiller par le client est celui qu'affiche le bloc ;
//   - l'écran : bloc affiché juste après « Intéressé » puis tant que la base dit « Intéressé », jamais pour les autres
//     réponses ; bouton vers la page de réservation ; jamais un bouton mort ; erreur annoncée ; aperçu admin : bouton
//     visible mais désactivé, aucun lien actif ; bouton de confirmation désactivé pendant l'envoi ; aucun mot interdit ;
//   - branchement (workflow, journal des mises à jour juste au-dessus de la tâche 10).
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-interesse-rdv.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import { TEXTES_RDV, TEXTES_REPONSE, proposerRendezVous, blocRendezVous, unSeulEnvoi, etatReponseClient } from "../src/Portail/reponsePropositionVue.mjs";
import { carteConseiller } from "../src/Portail/conseillerVue.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const S = (lignes) => etatSection({ data: lignes, error: null });
const ERREUR = etatSection({ data: null, error: { message: "panne fictive" } });
// Exemple issu des tests, données fictives.
const LIEN = "https://calendar.app.google/exempleFictifT11";
const COMPLET = { nom_complet: "Camille Exemple", photo: null, telephone: "06 00 00 00 01", whatsapp: "33600000001", lien_rdv: LIEN };
const CAS = {
  lien: S([COMPLET]),
  sansLien: S([{ ...COMPLET, lien_rdv: null }]),
  lienRefuse: S([{ ...COMPLET, lien_rdv: "https://www.icloud.com/calendar/x" }]),
  sansRien: S([{ nom_complet: "Bruno Exemple", photo: null, telephone: null, whatsapp: null, lien_rdv: null }]),
  aucun: S([]),
  erreur: ERREUR,
  chargement: undefined,
};

// ── 1. Logique pure ───────────────────────────────────────────────────────────────────────────────
test("1. le bloc « Prenez rendez-vous » s'affiche juste après « Intéressé », puis tant que la base dit « Intéressé » ; jamais pour les autres réponses", () => {
  assert.equal(proposerRendezVous({ etat_reponse: "repondue", reponse: "interesse" }), true);
  assert.equal(proposerRendezVous({ etat_reponse: "en_attente", reponse: null }, "interesse"), true, "juste après l'envoi, avant la relecture");
  for (const l of [{ etat_reponse: "repondue", reponse: "question" }, { etat_reponse: "repondue", reponse: "pas_pour_moi" }, { etat_reponse: "en_attente" },
    { etat_reponse: "sans_reponse" }, { etat_reponse: "inconnu", reponse: "interesse" }, {}, null]) assert.equal(proposerRendezVous(l), false, JSON.stringify(l));
  assert.equal(proposerRendezVous({ etat_reponse: "en_attente" }, "question"), false);
  assert.equal(etatReponseClient({ etat_reponse: "repondue", reponse: "interesse" }).texte, "Votre conseiller est prévenu.", "pas de « vous recontacte » en double avec le bloc");
});
test("2. même lien que la carte « Votre conseiller » (carteConseiller, aucun recalcul) ; cinq états distincts ; jamais de bouton sans lien valable", () => {
  const b = (k) => blocRendezVous(carteConseiller(CAS[k]));
  const lien = b("lien");
  assert.deepEqual([lien.etat, lien.rdv, lien.texte], ["lien", carteConseiller(CAS.lien).rdv, TEXTES_RDV.lien("Camille Exemple")]);
  assert.equal(lien.rdv, LIEN);
  assert.match(lien.texte, /rendez-vous par téléphone/, "rendez-vous téléphonique par défaut");
  const sl = b("sansLien");
  assert.deepEqual([sl.etat, sl.rdv, sl.texte, sl.telephone?.href, sl.whatsapp], ["sans_lien", null, TEXTES_RDV.recontacte, "tel:+33600000001", "https://wa.me/33600000001"]);
  assert.equal(b("lienRefuse").etat, "sans_lien", "lien non Google Agenda : aucun bouton");
  const rien = b("sansRien");
  assert.deepEqual([rien.etat, rien.rdv, rien.telephone, rien.whatsapp, rien.notes], ["sans_lien", null, null, null, []]);
  assert.deepEqual([b("aucun").etat, b("aucun").texte, b("aucun").rdv], ["aucun", TEXTES_RDV.recontacte, null]);
  const e = b("erreur");
  assert.deepEqual([e.etat, e.rdv, e.telephone], ["erreur", null, null]);
  assert.notEqual(e.texte, TEXTES_RDV.recontacte, "erreur jamais présentée comme « pas de lien »");
  assert.equal(b("chargement").etat, "chargement");
  assert.equal(blocRendezVous(null).etat, "chargement");
});
test("3. un seul envoi à la fois : deux clics rapprochés = un seul appel ; nouvel essai possible après une réponse ou un refus", async () => {
  const garde = unSeulEnvoi();
  let appels = 0, liberer;
  const action = () => { appels += 1; return new Promise((r) => { liberer = r; }); };
  const p1 = garde(action), p2 = garde(action), p3 = garde(action);
  assert.equal(p1, p2, "même envoi rendu au second clic");
  assert.equal(p1, p3);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(appels, 1, "un seul appel à la base");
  liberer({ ok: true });
  assert.deepEqual(await p2, { ok: true });
  await garde(async () => { appels += 1; throw new Error("refus fictif"); }).catch(() => {});
  assert.equal(appels, 2, "nouvel essai après la fin du premier");
  await garde(async () => { appels += 1; });
  assert.equal(appels, 3, "nouvel essai après un refus");
});
test("4. module pur : aucun import, aucune horloge, aucun accès à la base ; façade .js", () => {
  const code = lire("src/Portail/reponsePropositionVue.mjs").replace(/\/\/.*$/gm, "");
  assert.ok(!/\bimport\b|supabase|fetch\(|Date\.now|new Date\(\)|setTimeout/.test(code));
  assert.equal(lire("src/Portail/reponsePropositionVue.js").trim(), 'export * from "./reponsePropositionVue.mjs";');
});

// ── 2. Banc réel (PGlite) : toutes les migrations portail ─────────────────────────────────────────
const PROPOSITIONS = "supabase/migrations/20261210150000_portail_client_invest_propositions.sql";
const MEMOS = "supabase/migrations/20261210170000_portail_client_invest_photos_memorandum.sql";
const REPONSE = "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql";
const M = ["supabase/migrations/20261001200000_portail_client_invest_lecture.sql", "supabase/migrations/20261001210000_portail_client_invest_documents.sql",
  "supabase/migrations/20261001220000_portail_client_invest_ecran.sql", "supabase/migrations/20261002180000_portail_client_invest_reponses.sql",
  "supabase/migrations/20261002200000_portail_client_invest_depots.sql", "supabase/migrations/20261209160000_portail_client_invest_apercu.sql",
  "supabase/migrations/20261209210000_portail_client_invest_conseiller.sql", "supabase/migrations/20261209220000_portail_client_invest_client_doit_agir.sql",
  "supabase/migrations/20261210090000_portail_client_invest_recherche.sql", "supabase/migrations/20261210120000_portail_client_invest_biens.sql",
  "supabase/migrations/20261130150000_invest_opportunites.sql", PROPOSITIONS, MEMOS, REPONSE];
const CB = "11111111-1111-1111-1111-1111111111c9", UB = "00000000-0000-0000-0000-0000000000c9";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const CONS_A = "00000000-0000-0000-0000-0000000000e1", CONS_B = "00000000-0000-0000-0000-0000000000e2";
const DA = "22222222-2222-2222-2222-2222222222c1", DB = "22222222-2222-2222-2222-2222222222c3";
const BIEN = "33333333-3333-3333-3333-3333333333c1", OA = "44444444-4444-4444-4444-4444444444c1", VA = "55555555-5555-5555-5555-5555555555c1";
const EA = "66666666-6666-6666-6666-6666666666c1", EB = "66666666-6666-6666-6666-6666666666c2";
const PUBLIQUES = { titre: "Immeuble fictif", ville: "Villetest", points_forts: [], risques: [], mentions: [], alertes: [], indicateurs: [], financement: [], logements: [] };

let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(`
    alter table public.invest_clients add column if not exists telephone text;
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text,
      balle text, balle_utilisateur_id uuid, balle_tiers_libelle text);
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid not null, dossier_id uuid, step_key text not null, step_label text not null,
      step_index int not null default 0, sort_order int not null default 0, action_title text not null, responsable text, status text not null default 'a_faire', due_date date,
      completed_at timestamptz, commentaire text, created_by text, responsable_email text, responsable_id uuid, etape text,
      due_reminder_enabled boolean not null default true, linked_entity_type text, linked_entity_id text, source_module text, source_context jsonb default '{}'::jsonb,
      constraint invest_mission_actions_unique unique (client_id, step_key, action_title));
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (true) with check (true)', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');`);
  for (const f of M) await d.exec(lire(f));
  const P = JSON.stringify(PUBLIQUES).replace(/'/g, "''");
  // Exemple issu des tests, données fictives : A a un conseiller avec lien de réservation, B un conseiller sans lien.
  await d.exec(`
    insert into public.utilisateurs (id, email, nom, role, actif) values ('${CONS_A}','cons.a@test.fr','Camille Exemple','commercial',true), ('${CONS_B}','cons.b@test.fr','Bruno Exemple','commercial',true);
    insert into public.invest_conseiller_cartes (utilisateur_id, telephone_pro, whatsapp, lien_rdv) values ('${CONS_A}','06 00 00 00 01','33600000001','${LIEN}'), ('${CONS_B}','06 00 00 00 02',null,null);
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, conseiller_id) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','actif',true,'${CONS_A}'), ('${DB}','${CB}','INV-B','Dossier fictif B','actif',true,'${CONS_B}');
    insert into public.invest_biens (id, adresse, ville, code_postal) values ('${BIEN}', '9 rue Fictive', 'Villetest', '99000');
    insert into public.invest_opportunites (id, bien_id, strategie, statut) values ('${OA}', '${BIEN}', 'locatif', 'en_commercialisation');
    insert into public.invest_opportunite_versions (id, opportunite_id, numero, donnees, donnees_publiques, validee_le, valide_jusquau) values ('${VA}', '${OA}', 1, '{}', '${P}'::jsonb, now(), current_date + 30);
    update public.invest_opportunites set version_courante_id = '${VA}' where id = '${OA}';
    insert into public.invest_opportunite_envois (id, opportunite_id, version_id, client_id, statut, envoye_le, repondre_avant) values
      ('${EA}', '${OA}', '${VA}', '${ID.cA}', 'envoyee', now(), now() + interval '72 hours'), ('${EB}', '${OA}', '${VA}', '${CB}', 'envoyee', now(), now() + interval '72 hours');`);
  return d;
}
const interesse = (jt, envoi) => sous(db, "authenticated", jt, `select public.portail_repondre_proposition($1, 'interesse') as r`, [envoi]);
const taches = async (envoi) => (await db.query(`select count(*)::int as n from public.invest_mission_actions where source_module = 'portail_reponse_proposition' and linked_entity_id = $1`, [envoi])).rows[0].n;

test("5. banc : « Intéressé » cliqué deux fois par chacun des deux clients = une réponse et UNE tâche conseiller chacun ; le second appel est refusé", async () => {
  db = await base();
  for (const [jt, envoi] of [[J.client, EA], [JB, EB]]) {
    const r1 = await interesse(jt, envoi), r2 = await interesse(jt, envoi);
    assert.equal(r1.erreur, null, r1.erreur?.message);
    assert.equal(r2.erreur?.code, "23505", "double clic refusé par la base");
    assert.equal(await taches(envoi), 1, "une seule tâche");
  }
  const ins = await sous(db, "postgres", null, `insert into public.invest_mission_actions (client_id, step_key, step_label, action_title, source_module, linked_entity_id) values ($1, 'opportunites', 'Opportunités', 'doublon fictif', 'portail_reponse_proposition', $2)`, [ID.cA, EA]);
  assert.equal(ins.erreur?.code, "23505", "une seconde tâche pour la même réponse est refusée par la base (index unique)");
});
test("6. banc : après « Intéressé », chaque client lit dans portail_conseiller le lien de SON conseiller ; le bloc affiche exactement ce lien (A) ou « vous recontacte » (B)", async () => {
  const lu = async (jt) => {
    const c = await sous(db, "authenticated", jt, `select nom_complet, photo, telephone, whatsapp, lien_rdv from public.portail_conseiller`);
    const p = await sous(db, "authenticated", jt, `select id, etat_reponse, reponse from public.portail_propositions`);
    return { conseiller: etatSection({ data: c.rows, error: c.erreur }), propositions: p.rows };
  };
  const a = await lu(J.client), b = await lu(JB);
  assert.deepEqual(a.propositions, [{ id: EA, etat_reponse: "repondue", reponse: "interesse" }]);
  assert.deepEqual(b.propositions, [{ id: EB, etat_reponse: "repondue", reponse: "interesse" }]);
  assert.ok(proposerRendezVous(a.propositions[0]) && proposerRendezVous(b.propositions[0]));
  const ba = blocRendezVous(carteConseiller(a.conseiller)), bb = blocRendezVous(carteConseiller(b.conseiller));
  assert.deepEqual([ba.etat, ba.rdv], ["lien", LIEN]);
  assert.deepEqual([bb.etat, bb.rdv, bb.telephone?.href], ["sans_lien", null, "tel:+33600000002"]);
  assert.equal((await sous(db, "authenticated", J.client, `select count(*)::int as n from public.portail_taches`)).rows[0].n, 0, "la tâche du conseiller reste invisible du client");
});

// ── 3. Écran (rendu réel, bundle esbuild sans supabase) ───────────────────────────────────────────
const require = createRequire(import.meta.url);
const cache = join(racine, "node_modules", ".cache", "verif-portail-interesse-rdv");
async function construire(entree, nom) {
  const esbuild = require("esbuild");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, `${nom}-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [join(racine, entree)], outfile: sortie, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", loader: { ".js": "jsx" }, packages: "external", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], logLevel: "silent", // comme verif-portail-ecran
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit dans l'affichage : ${a.path}` }] })); } }] });
  return import(`file://${sortie.replace(/\\/g, "/")}`);
}
const visible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
// Exemple issu des tests, données fictives.
const LIGNE = { id: "e1", envoye_le: "2026-12-10T13:05:00Z", titre: "Immeuble fictif", ville: "Villetest", indicateurs: [], financement: [], logements: [], points_forts: [], risques: [], mentions: [],
  valide_jusquau: "2027-01-10", repondre_avant: "2026-12-13T13:05:00Z", etat_reponse: "en_attente", reponse: null, reponse_motif: null, reponse_texte: null, repondu_le: null };
const INTERESSE = { ...LIGNE, etat_reponse: "repondue", reponse: "interesse", repondu_le: "2026-12-11T08:00:00Z" };
let r;
const rdv = (h) => (h.match(/<div class="pc-rdv"[\s\S]*$/) || [""])[0];

test("7. écran client : avec lien, un bouton « Choisir un créneau » vers la page de réservation (nouvel onglet) ; sans lien, « vous recontacte » et les coordonnées ; aucun conseiller : aucun bouton ; erreur annoncée", async () => {
  const Mod = await construire("src/Portail/ReponsePropositionEcran.jsx", "reponse");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  r = (p) => renderToStaticMarkup(React.createElement(Mod.default, p)).replace(/&#x27;/g, "'");
  const onRepondre = async () => ({ ok: true });
  const avec = rdv(r({ ligne: INTERESSE, onRepondre, conseiller: CAS.lien }));
  assert.match(avec, /data-rdv="lien"/);
  assert.match(avec, new RegExp(`<a class="pc-btn pc-btn-or" href="${LIEN}" target="_blank" rel="noopener noreferrer">${TEXTES_RDV.bouton}</a>`));
  assert.ok(avec.includes(TEXTES_RDV.lien("Camille Exemple")) && avec.includes(TEXTES_RDV.nouvelOnglet));
  assert.ok(!/<button/.test(avec), "aucun bouton d'écriture dans le bloc");
  const sans = rdv(r({ ligne: INTERESSE, onRepondre, conseiller: CAS.sansLien }));
  assert.match(sans, /data-rdv="sans_lien"/);
  assert.ok(sans.includes(TEXTES_RDV.recontacte) && !sans.includes(TEXTES_RDV.bouton) && !sans.includes("calendar"));
  assert.ok(sans.includes('href="tel:+33600000001"') && sans.includes('href="https://wa.me/33600000001"') && sans.includes("06 00 00 00 01"));
  for (const k of ["sansRien", "aucun", "lienRefuse"]) {
    const h = rdv(r({ ligne: INTERESSE, onRepondre, conseiller: CAS[k] }));
    assert.ok(h.includes(TEXTES_RDV.recontacte) && !h.includes(TEXTES_RDV.bouton), `${k} : « vous recontacte », aucun bouton de réservation`);
    assert.ok(!/<button/.test(h), `${k} : jamais un bouton mort`);
    if (k !== "lienRefuse") assert.ok(!/<a\b/.test(h), `${k} : aucun lien`);
  }
  const err = rdv(r({ ligne: INTERESSE, onRepondre, conseiller: CAS.erreur }));
  assert.match(err, /data-rdv="erreur"/);
  assert.match(err, /role="alert"[^>]*>La prise de rendez-vous ne peut pas être affichée/);
  assert.ok(!/<a\b|<button/.test(err) && !err.includes(TEXTES_RDV.recontacte), "erreur distincte de « pas de lien »");
  assert.ok(rdv(r({ ligne: INTERESSE, onRepondre })).includes(TEXTES_RDV.chargement));
});
test("8. le bloc apparaît juste après l'envoi de « Intéressé », puis tant que la base dit « Intéressé » ; jamais pour « J'ai une question », « Pas pour moi », en attente, sans réponse", () => {
  assert.ok(r({ ligne: LIGNE, onRepondre: async () => ({ ok: true }), conseiller: CAS.lien, initial: { envoye: true, reponse: "interesse" } }).includes(TEXTES_RDV.bouton), "juste après la réponse");
  assert.ok(r({ ligne: LIGNE, onRepondre: async () => ({ ok: true }), conseiller: CAS.lien, initial: { envoye: true, reponse: "interesse" } }).includes(TEXTES_REPONSE.merci));
  for (const l of [LIGNE, { ...INTERESSE, reponse: "question" }, { ...INTERESSE, reponse: "pas_pour_moi", reponse_motif: "budget" }, { ...LIGNE, etat_reponse: "sans_reponse" }, { id: "e1" }])
    assert.ok(!r({ ligne: l, onRepondre: async () => ({ ok: true }), conseiller: CAS.lien }).includes('class="pc-rdv"'), JSON.stringify(l).slice(0, 80));
  assert.ok(!r({ ligne: LIGNE, onRepondre: async () => ({ ok: true }), conseiller: CAS.lien, initial: { envoye: true, reponse: "question" } }).includes('class="pc-rdv"'));
});
test("9. aperçu admin : le bouton apparaît, DÉSACTIVÉ, sans lien actif ; aucun bouton de réponse ; mêmes messages que le client sans lien / erreur", () => {
  const ap = r({ ligne: INTERESSE, lectureSeule: true, conseiller: CAS.lien });
  assert.match(rdv(ap), new RegExp(`<button type="button" class="pc-btn pc-btn-or" disabled="" aria-disabled="true">${TEXTES_RDV.bouton}</button>`));
  assert.ok(!/<a\b/.test(ap) && !ap.includes(LIEN), "aucun lien actif dans l'aperçu");
  assert.ok(ap.includes(TEXTES_RDV.apercu));
  const boutons = ap.match(/<button[^>]*>/g) || [];
  assert.ok(boutons.length === 1 && boutons.every((b) => /disabled=""/.test(b)), "un seul bouton, désactivé");
  const sans = r({ ligne: INTERESSE, lectureSeule: true, conseiller: CAS.sansLien });
  assert.ok(!/<a\b/.test(sans) && (sans.match(/<button[^>]*>/g) || []).every((b) => /disabled=""/.test(b)), "coordonnées en boutons désactivés");
  assert.ok(sans.includes(TEXTES_RDV.recontacte) && sans.includes(TEXTES_RDV.apercuContact));
  assert.match(r({ ligne: INTERESSE, lectureSeule: true, conseiller: CAS.erreur }), /data-rdv="erreur"/);
  for (const k of ["aucun", "sansRien"]) assert.ok(!/<button|<a\b/.test(r({ ligne: INTERESSE, lectureSeule: true, conseiller: CAS[k] })), `${k} : rien de cliquable`);
});
test("10. double clic : bouton de confirmation désactivé pendant l'envoi ; l'écran passe par unSeulEnvoi (un seul appel) ; aucun mot interdit dans tous les états", () => {
  const occ = r({ ligne: LIGNE, onRepondre: async () => ({ ok: true }), initial: { etape: "confirmation", reponse: "interesse", occupe: true } });
  assert.match(occ, new RegExp(`<button type="button" class="pc-btn pc-btn-or" disabled="">${TEXTES_REPONSE.envoi}</button>`));
  assert.match(occ, /<button type="button" class="pc-btn" disabled="">Annuler<\/button>/);
  const jsx = sansCommentaires(lire("src/Portail/ReponsePropositionEcran.jsx"));
  assert.match(jsx, /const garde = useRef\(null\);\s+if \(!garde\.current\) garde\.current = unSeulEnvoi\(\);/);
  assert.match(jsx, /const confirmer = \(\) => garde\.current\(async \(\) => \{/);
  assert.equal((jsx.match(/onRepondre\(/g) || []).length, 1, "un seul appel à onRepondre, dans la garde");
  assert.match(jsx, /disabled=\{occupe\} onClick=\{confirmer\}/);
  for (const [k, s] of Object.entries(CAS)) for (const lectureSeule of [false, true])
    assert.deepEqual(motsInterditsTrouves(visible(r({ ligne: INTERESSE, lectureSeule, conseiller: s, onRepondre: async () => ({ ok: true }) }))), [], `${k} : mot interdit`);
});
test("11. écran complet : le bloc reçoit la MÊME section que la carte « Votre conseiller » (même lien des deux côtés) ; aperçu : seul bouton hors onglets = réservation désactivée", async () => {
  const P = await construire("src/Portail/PortailEcran.jsx", "ecran");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const espace = { client: { prenom: "Alice" }, dossiers: S([]), etapes: S([]), taches: S([]), documents: S([]), evenements: S([]), conseiller: CAS.lien, recherche: S([]), biens: S([]),
    propositions: S([INTERESSE]), memorandums: [] };
  const rendu = (lectureSeule) => renderToStaticMarkup(React.createElement(P.EspaceClientEcran, { espace, infos: { etat: "pret", reponses: {}, connu: {}, telephone: "" },
    pieces: { etat: "pret", demandees: [], depots: [] }, aujourdhui: "2026-12-11", lectureSeule, actions: { repondreProposition: async () => ({ ok: true }) } })).replace(/&#x27;/g, "'");
  const client = rendu(false), apercu = rendu(true);
  assert.equal((client.match(new RegExp(`href="${LIEN}"`, "g")) || []).length, 2, "carte du conseiller + bloc après « Intéressé » : même lien");
  assert.ok(client.includes(`>${TEXTES_RDV.bouton}</a>`));
  assert.ok(apercu.includes(`aria-disabled="true">${TEXTES_RDV.bouton}</button>`));
  const boutons = (apercu.match(/<button[^>]*>[^<]*/g) || []).filter((b) => !/role="tab"/.test(b));
  assert.deepEqual(boutons.map((b) => b.replace(/<button[^>]*>/, "")), [TEXTES_RDV.bouton]);
  assert.ok(boutons.every((b) => /disabled=""/.test(b)));
  assert.match(sansCommentaires(lire("src/Portail/PortailEcran.jsx")), /onRepondre=\{a\.repondreProposition\} conseiller=\{espace\.conseiller\}( nouveautes=\{nouveautes\})? \/>/);
  assert.match(sansCommentaires(lire("src/Portail/PortailClient.jsx")), /lire\("portail_conseiller", "nom_complet,photo,telephone,whatsapp,lien_rdv"\)/, "une seule lecture du conseiller");
  assert.match(P.CSS_ESPACE, /\.pc-rdv-actions \.pc-btn\{width:100%;min-height:48px;text-align:center\}/, "téléphone d'abord : bouton pleine largeur, 48 px");
});

// ── 4. Branchement ────────────────────────────────────────────────────────────────────────────────
test("12. branché : workflow (script et déclencheur), journal des mises à jour juste au-dessus de la tâche 10 ; aucune migration ni droit ajouté", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-interesse-rdv\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  const j = lire("src/Renovation/journalMaj.js");
  const i11 = j.indexOf("Portail client Invest : après « Intéressé », le client réserve lui-même un rendez-vous"), i10 = j.indexOf("Portail client Invest : le client répond à une proposition");
  assert.ok(i11 > 0 && i10 > i11, "entrée juste au-dessus de la tâche 10");
  assert.equal(j.slice(i11, i10).split("titre:").length, 2, "aucune autre entrée entre les deux");
  const hook = sansCommentaires(lire("src/Portail/MesPropositions.jsx"));
  assert.deepEqual([...hook.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]), ["portail_repondre_proposition"], "toujours la seule écriture du client");
});

await lancer();
