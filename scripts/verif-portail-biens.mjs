#!/usr/bin/env node
// Vérifie la carte « Les biens sélectionnés pour vous » de l'espace client (tâche 8 du projet portail-client-invest) :
//   - la migration 20261210120000 : trois colonnes sur invest_propositions (case « Montrer au client » fausse par
//     défaut, motif d'écart, précision), quatre contraintes, une vue client listant ses colonnes une par une
//     (champs présentables seulement), la fonction d'aperçu redéfinie ;
//   - sur un VRAI PostgreSQL (PGlite) : un bien non coché est invisible ; un bien coché n'est visible que de SON
//     client ; un bien montré écarté sans motif est refusé par la base ; aucune colonne ni valeur interne
//     (adresse, vendeur, agence, annonce, offre, notes) ; anon, compte sans portail, collaborateur refusés ;
//     aperçu admin = écran du client ; statuts traduits comme dans le bureau ; retour arrière propre ;
//   - l'affichage : vide, erreur, chargement, écarté avec motif ; aucun compteur ; aucun mot interdit ;
//     lecture seule ; jamais d'adresse ;
//   - le bureau : case « Montrer au client », motif, messages d'erreur clairs, base pas encore à jour ;
//   - le code : l'écran ne lit que les colonnes présentables ; module pur ; branché.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-biens.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import { biensSelectionnes, titreBien, surfaceFr, prixFr, precisionRefusee, libelleMotif, COLONNES_BIENS, MOTIFS_ECART, STATUTS_BIEN_CLIENT, TEXTES_BIENS } from "../src/Portail/biensVue.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";
import { clicMontrer, valeursMotif, messageErreurProposition, portailDisponible, refusDemandeMotif, TEXTES_MONTRER } from "../src/Invest/dossiers/biensMontresVue.mjs";
import { lignesRecherche, statutBien, VALEUR_PROPOSITION } from "../src/Invest/dossiers/offre2Vue.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const MIGRATION = "supabase/migrations/20261210120000_portail_client_invest_biens.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_biens_rollback.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const ROLLBACK = lire(ROLLBACK_F);
const PORTAIL = lire("src/Portail/PortailClient.jsx");
const ECRAN = lire("src/Portail/PortailEcran.jsx");
const BUREAU = lire("src/Invest/dossiers/MissionBiens.jsx");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const S = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });
// Colonnes du Stock (invest_biens) et de la proposition qui ne doivent JAMAIS être lues par la vue client.
const INTERNES_BIEN = ["adresse", "code_postal", "commentaire", "date_visite", "interlocuteur", "telephone_interlocuteur", "agence", "lien_annonce", "prix_travaux", "cout_total",
  "rendement_brut", "cashflow_estime", "lien_drive", "lien_rentabilite", "montant_offre", "statut", "date_relance", "statut_relance", "latitude", "longitude", "reference_interne",
  "conseiller_profero", "source_bien", "annonce_id", "archive_le", "created_at", "updated_at"];
const INTERNES_PROPOSITION = ["commentaire", "lien_dossier", "created_at"];

// ── 1. Migration ─────────────────────────────────────────────────────────────────────────────────
const VUE = (CODE.match(/create view public\.portail_biens with \(security_barrier = true\) as([\s\S]*?);/) || [])[1] || "";
test("1. migration : trois colonnes et quatre contraintes sur invest_propositions, une vue, l'aperçu redéfini ; aucune suppression ni écriture de données", () => {
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["view public.portail_biens", "function public.portail_apercu_client"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|insert\s+into|update\s+public|policy)\b/i.test(CODE), "ni suppression, ni écriture, ni policy");
  const alters = [...CODE.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]);
  assert.deepEqual(alters, ["public.invest_propositions", "public.invest_propositions"], "seule table modifiée : invest_propositions");
  assert.match(CODE, /add column montrer_client boolean not null default false,\s+add column motif_ecart text,\s+add column motif_ecart_precision text;/, "case fausse par défaut");
  const contraintes = [...CODE.matchAll(/add constraint (\w+) check/g)].map((m) => m[1]);
  assert.deepEqual(contraintes, ["invest_propositions_motif_ecart_valeur", "invest_propositions_motif_precision_texte", "invest_propositions_motif_autre_precision", "invest_propositions_bien_montre_ecarte_motif"]);
  assert.match(CODE, /montrer_client is not true or lower\(btrim\(coalesce\(statut, ''\)\)\) <> 'refusé' or motif_ecart is not null/, "bien montré écarté = motif obligatoire");
});
test("2. motifs : la base accepte exactement la liste du module (même ordre), libellés lisibles", () => {
  const liste = (CODE.match(/motif_ecart in \(([^)]*)\)/) || [])[1] || "";
  assert.deepEqual(liste.split(",").map((x) => x.trim().replace(/'/g, "")), MOTIFS_ECART.map(([cle]) => cle));
  assert.deepEqual(MOTIFS_ECART.map(([, lib]) => lib), ["Prix trop élevé", "Rentabilité insuffisante", "Travaux trop lourds", "Emplacement", "État du bien ou diagnostics", "Copropriété", "Vendu entre-temps", "Autre raison"]);
  assert.equal(VALEUR_PROPOSITION.refuse, "refusé", "le bureau écrit « refusé », valeur testée par la contrainte et la vue");
});
test("3. vue client : security_barrier, colonnes listées une par une, filtrée sur portail_client_id() ET montrer_client, jamais select *", () => {
  assert.ok(VUE, "vue security_barrier");
  assert.ok(!/select\s+(\w+\.)?\*/i.test(VUE), "jamais select *");
  const cols = [...VUE.matchAll(/^\s+p\.id,$|\bas (\w+)\s*(?:,|\n\s*from)/gm)].map((m) => m[1] || "id");
  assert.deepEqual(cols, COLONNES_BIENS, "mêmes colonnes que l'écran, dans le même ordre");
  assert.match(VUE, /where p\.montrer_client is true\s+and p\.client_id = \(select public\.portail_client_id\(\)\)$/, "seulement les biens montrés, du client de la connexion");
  assert.match(CODE, /revoke all on public\.portail_biens from public, anon, authenticated;\s+grant select on public\.portail_biens to authenticated;/);
  assert.ok(!/\bcount\s*\(|\bsum\s*\(|over\s*\(/i.test(VUE), "aucun compteur dans la vue");
});
test("4. aucun champ interne lu : ni adresse, ni vendeur, ni agence, ni annonce, ni offre, ni notes ; visite_data lu clé par clé", () => {
  const b = [...new Set([...VUE.matchAll(/\bb\.(\w+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(b, ["id", "prix_vente", "ville", "visite_data"], "colonnes du Stock lues");
  for (const c of INTERNES_BIEN) assert.ok(!b.includes(c), `colonne interne du bien lue : ${c}`);
  const p = [...new Set([...VUE.matchAll(/\bp\.(\w+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(p, ["bien_id", "client_id", "date_proposition", "id", "montrer_client", "motif_ecart", "motif_ecart_precision", "statut"], "colonnes de la proposition lues");
  for (const c of INTERNES_PROPOSITION) assert.ok(!p.includes(c), `colonne interne de la proposition lue : ${c}`);
  const cles = [...new Set([...VUE.matchAll(/visite_data -> 'general' ->>? '(\w+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(cles, ["surface_totale", "type_bien"]);
  assert.equal((VUE.match(/visite_data/g) || []).length, (VUE.match(/visite_data -> 'general' ->>? '\w+'/g) || []).length, "visite_data n'est jamais lu en entier");
  assert.ok(!/photo|offre_achat|dossier_presentation|simulateur/.test(VUE), "ni photo, ni offre, ni dossier de présentation, ni simulateur");
  assert.match(VUE, /in \('Immeuble de rapport', 'Maison', 'Appartement', 'Local commercial', 'Mixte habitation \/ commerce', 'Terrain'\)/, "type : liste du bureau seulement");
  assert.match(VUE, /case when b\.prix_vente > 0 then b\.prix_vente end as prix/, "prix affiché seulement, jamais l'offre");
  assert.match(VUE, /when lower\(btrim\(coalesce\(p\.statut, ''\)\)\) = 'refusé' then p\.motif_ecart end as motif_ecart/, "motif seulement pour un bien écarté");
});
test("5. aperçu : la clé « biens » lit la vue avec les colonnes de l'écran ; administrateurs seulement, STABLE, search_path vide", () => {
  const corps = CODE.slice(CODE.indexOf("create or replace function public.portail_apercu_client"));
  assert.match(corps, /language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.match(corps, /if not \(coalesce\(public\.is_admin\(\), false\) and coalesce\(public\.est_collaborateur_actif\(\), false\)\) then\s+raise exception 'Accès refusé' using errcode = '42501';/);
  const m = corps.match(/'biens', \(select coalesce\(jsonb_agg\(to_jsonb\(x\) order by x\.propose_le desc nulls last, x\.id\), '\[\]'::jsonb\) from \(\s+select ([^\n]+)\s+from public\.portail_biens v\) x\)/);
  assert.ok(m, "clé biens");
  assert.deepEqual(m[1].split(",").map((c) => c.trim().replace(/^v\./, "")), COLONNES_BIENS);
  assert.match(corps, /revoke all on function public\.portail_apercu_client\(uuid\) from public, anon, authenticated;\s+grant execute on function public\.portail_apercu_client\(uuid\) to authenticated;/);
  assert.match(ROLLBACK, /drop view public\.portail_biens;/);
  assert.ok(!/portail_biens v\)/.test(ROLLBACK), "retour arrière : aperçu sans la clé");
  assert.match(ROLLBACK, /create table public\.invest_propositions_portail_sauvegarde_20261210 as/, "retour arrière : sauvegarde avant de retirer les colonnes");
  assert.match(ROLLBACK, /create policy profero_collaborateurs_seulement on public\.invest_propositions_portail_sauvegarde_20261210\s+as restrictive/, "sauvegarde réservée aux collaborateurs");
});

// ── 2. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
const MIG = ["20261001200000_portail_client_invest_lecture", "20261001210000_portail_client_invest_documents", "20261001220000_portail_client_invest_ecran",
  "20261002180000_portail_client_invest_reponses", "20261002200000_portail_client_invest_depots", "20261209160000_portail_client_invest_apercu",
  "20261209210000_portail_client_invest_conseiller", "20261209220000_portail_client_invest_client_doit_agir", "20261210090000_portail_client_invest_recherche"].map((f) => `supabase/migrations/${f}.sql`);
const CB = "11111111-1111-1111-1111-1111111111b7", UB = "00000000-0000-0000-0000-0000000000b7", CSANS = "11111111-1111-1111-1111-1111111111d7";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const BX = "33333333-3333-3333-3333-3333333333a1", BY = "33333333-3333-3333-3333-3333333333a2", BZ = "33333333-3333-3333-3333-3333333333a3";
const P = { a1: "44444444-4444-4444-4444-4444444444a1", a2: "44444444-4444-4444-4444-4444444444a2", a3: "44444444-4444-4444-4444-4444444444a3",
  a4: "44444444-4444-4444-4444-4444444444a4", b1: "44444444-4444-4444-4444-4444444444b1", s1: "44444444-4444-4444-4444-4444444444c1" };
// Exemple issu des tests, données fictives. Chaque bien porte des valeurs internes reconnaissables qui ne doivent jamais sortir.
const VD = (type, surface) => JSON.stringify({ general: { type_bien: type, surface_totale: surface, agence_vendeur: "AGENCE VD", mandat: "MANDAT VD", prix_affiche: "777777" },
  offre_achat: { statut: "Envoyée", arguments: "NEGO VD" }, dossier_presentation: { photo_url: "data:image/png;base64,PHOTOVD" }, conclusion: { avis: "AVIS INTERNE VD" } });
const LIRE = `select coalesce(jsonb_agg(to_jsonb(x) order by x.propose_le desc nulls last, x.id), '[]'::jsonb) as v from (select ${COLONNES_BIENS.join(", ")} from public.portail_biens) x`;
const empreinte = async () => (await db.query(`select (select count(*)::int from public.invest_propositions) as n, (select md5(string_agg(p::text, '|' order by p.id)) from public.invest_propositions p) as h,
  (select md5(string_agg(b::text, '|' order by b.id)) from public.invest_biens b) as hb`)).rows[0];

let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(`
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text,
      balle text, balle_utilisateur_id uuid, balle_tiers_libelle text);
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid, dossier_id uuid, step_label text, action_title text, status text, due_date date, completed_at timestamptz, commentaire text);
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_clients','invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions','invest_biens','invest_propositions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (public.invest_peut_voir(''crm'')) with check (public.invest_peut_voir(''crm''))', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CSANS}','Sans','Compte');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');
    insert into public.invest_biens (id, adresse, ville, code_postal, commentaire, interlocuteur, telephone_interlocuteur, agence, lien_annonce, prix_vente, montant_offre, reference_interne, conseiller_profero, lien_drive, visite_data) values
      ('${BX}','ADRESSE SECRETE X','Ville fictive','99001','NOTE BIEN X','VENDEUR FICTIF X','0699000001','AGENCE FICTIVE X','https://annonce.invalid/x', 250000, 231000, 'REF-INTERNE-X','CONSEILLER X','https://drive.invalid/x','${VD("Maison", "85,5")}'::jsonb),
      ('${BY}','ADRESSE SECRETE Y','Autre ville fictive','99002','NOTE BIEN Y','VENDEUR FICTIF Y','0699000002','AGENCE FICTIVE Y','https://annonce.invalid/y', 0, 0, 'REF-INTERNE-Y', null, null,'${VD("Autre", "")}'::jsonb),
      ('${BZ}','ADRESSE SECRETE Z','  ','99003', null, null, null, null, null, 180000, 0, 'REF-INTERNE-Z', null, null,'${VD("Appartement", "abc")}'::jsonb);`);
  for (const m of MIG) await d.exec(lire(m));
  return d;
}
const vu = async (jt, role = "authenticated") => { const r = await sous(db, role, jt, LIRE); return r.erreur ? { erreur: r.erreur } : { v: r.rows[0].v }; };
const insererPropositions = () => db.exec(`
  insert into public.invest_propositions (id, client_id, bien_id, statut, commentaire, lien_dossier, date_proposition, montrer_client, motif_ecart, motif_ecart_precision) values
    ('${P.a1}','${ID.cA}','${BX}','proposé','NOTE INTERNE A1','https://lien-interne.invalid/a1','2026-12-01', true, null, null),
    ('${P.a2}','${ID.cA}','${BY}','en analyse','NOTE INTERNE A2',null,'2026-12-02', false, null, null),
    ('${P.a3}','${ID.cA}','${BY}','refusé','NOTE INTERNE A3',null,'2026-12-03', true, 'prix_trop_eleve', '  Prix au-dessus du marché du quartier  '),
    ('${P.a4}','${ID.cA}','${BZ}','offre en cours','NOTE INTERNE A4',null,'2026-12-04', true, null, null),
    ('${P.b1}','${CB}','${BX}','visité','NOTE INTERNE B1',null,'2026-12-05', true, null, null),
    ('${P.s1}','${CSANS}','${BX}','proposé','NOTE INTERNE S1',null,'2026-12-06', true, null, null);`);
let avant;

test("6. banc : migration appliquée sur des propositions existantes (aucune ne devient visible ni ne viole une contrainte)", async () => {
  db = await base();
  await db.exec(`insert into public.invest_propositions (client_id, bien_id, statut, commentaire) values ('${ID.cA}','${BX}','refusé','existant'), ('${CB}','${BY}','intéressé','existant')`);
  avant = await empreinte();
  await db.exec(SQL);
  const r = (await db.query(`select count(*)::int as n, count(*) filter (where montrer_client)::int as m, count(motif_ecart)::int as motif from public.invest_propositions`)).rows[0];
  assert.deepEqual(r, { n: 2, m: 0, motif: 0 });
  assert.deepEqual((await vu(J.client)).v, [], "rien de montré tant que rien n'est coché");
  await db.exec(`delete from public.invest_propositions`);
  await insererPropositions();
});
test("7. banc : un bien non coché est invisible ; un bien coché n'est visible que de SON client ; ordre du plus récent au plus ancien", async () => {
  const a = await vu(J.client), b = await vu(JB);
  assert.equal(a.erreur, undefined, a.erreur?.message);
  assert.deepEqual(a.v.map((x) => x.id), [P.a4, P.a3, P.a1], "client A : ses biens cochés seulement (A2 non coché absent)");
  assert.deepEqual(b.v.map((x) => x.id), [P.b1], "client B : son seul bien coché");
  assert.ok(!JSON.stringify(a.v).includes(P.b1) && !JSON.stringify(b.v).includes(P.a1), "aucun bien d'un autre client");
});
test("8. banc : valeurs présentées (type, ville, surface, prix affiché, statut client, motif seulement pour un écarté)", async () => {
  const a = (await vu(J.client)).v;
  assert.deepEqual(a.find((x) => x.id === P.a1), { id: P.a1, type_bien: "Maison", ville: "Ville fictive", surface: 85.5, prix: 250000, statut: "propose", motif_ecart: null, motif_precision: null, propose_le: "2026-12-01" });
  assert.deepEqual(a.find((x) => x.id === P.a3), { id: P.a3, type_bien: null, ville: "Autre ville fictive", surface: null, prix: null, statut: "ecarte", motif_ecart: "prix_trop_eleve", motif_precision: "Prix au-dessus du marché du quartier", propose_le: "2026-12-03" });
  assert.deepEqual(a.find((x) => x.id === P.a4), { id: P.a4, type_bien: "Appartement", ville: null, surface: null, prix: 180000, statut: "retenu", motif_ecart: null, motif_precision: null, propose_le: "2026-12-04" });
});
test("9. banc : statuts traduits exactement comme dans le bureau (statutBien), « refusé » devenant « ecarte »", async () => {
  const bureauVersClient = { a_analyser: "propose", propose: "propose", visite_prevue: "visite_prevue", visite: "visite", retenu: "retenu", refuse: "ecarte" };
  for (const brut of ["en analyse", "À analyser", "proposé", "intéressé", "visite prévue", "Visite programmée", "visité", "retenu", "offre en cours", "Refusé", "valeur inconnue", ""]) {
    await db.query(`update public.invest_propositions set statut = $1, motif_ecart = 'emplacement' where id = $2`, [brut, P.a1]);
    const x = (await vu(J.client)).v.find((l) => l.id === P.a1);
    assert.equal(x.statut, bureauVersClient[statutBien(brut)], `statut « ${brut} »`);
    assert.ok(STATUTS_BIEN_CLIENT[x.statut], `statut client connu : ${x.statut}`);
    assert.equal(x.motif_ecart, x.statut === "ecarte" ? "emplacement" : null, `motif seulement si écarté (« ${brut} »)`);
  }
  await db.query(`update public.invest_propositions set statut = 'proposé', motif_ecart = null where id = $1`, [P.a1]);
});
test("10. banc : la base REFUSE un bien montré écarté sans motif (création, passage à « Refusé », case cochée), un motif hors liste, « Autre » sans précision, une précision interdite", async () => {
  const refus = async (sql, contrainte) => {
    await assert.rejects(db.query(sql), (e) => new RegExp(contrainte).test(e.message), `attendu : ${contrainte}`);
  };
  await refus(`insert into public.invest_propositions (client_id, bien_id, statut, montrer_client) values ('${ID.cA}','${BX}','refusé', true)`, "invest_propositions_bien_montre_ecarte_motif");
  await refus(`update public.invest_propositions set statut = 'Refusé' where id = '${P.a1}'`, "invest_propositions_bien_montre_ecarte_motif");
  await refus(`update public.invest_propositions set montrer_client = true, statut = 'refusé' where id = '${P.a2}'`, "invest_propositions_bien_montre_ecarte_motif");
  await refus(`update public.invest_propositions set motif_ecart = 'motif_inconnu' where id = '${P.a3}'`, "invest_propositions_motif_ecart_valeur");
  await refus(`update public.invest_propositions set motif_ecart = 'autre', motif_ecart_precision = null where id = '${P.a3}'`, "invest_propositions_motif_autre_precision");
  for (const t of ["L'agence refuse de baisser", "Le vendeur n'est plus pressé", "Négociation impossible", "Honoraires trop élevés", "Voir https://annonce.invalid", "Écrire à x@y.fr", "   ", "x".repeat(301)])
    await refus(`update public.invest_propositions set motif_ecart_precision = ${t.trim() ? `'${t.replace(/'/g, "''")}'` : "'   '"} where id = '${P.a3}'`, "invest_propositions_motif_precision_texte");
  await db.query(`update public.invest_propositions set motif_ecart_precision = 'Agencement des pièces mal adapté' where id = $1`, [P.a3]);
  await db.query(`update public.invest_propositions set montrer_client = false where id = $1`, [P.a3]);
  await db.query(`update public.invest_propositions set statut = 'refusé' where id = $1`, [P.a2]);
  await db.query(`update public.invest_propositions set montrer_client = true, statut = 'refusé', motif_ecart = 'prix_trop_eleve', motif_ecart_precision = '  Prix au-dessus du marché du quartier  ' where id = $1`, [P.a3]);
  await db.query(`update public.invest_propositions set statut = 'en analyse' where id = $1`, [P.a2]);
  // Les mêmes précisions sont refusées par le bureau avant l'écriture.
  for (const t of ["L'agence refuse de baisser", "Le vendeur n'est plus pressé", "Négociation impossible", "Voir www.annonce.invalid", "x".repeat(301)]) assert.ok(precisionRefusee(t), `bureau : ${t.slice(0, 20)}`);
  for (const t of ["Agencement des pièces mal adapté", "", "  ", "Toiture à refaire entièrement"]) assert.equal(precisionRefusee(t), null, `bureau accepte : ${t}`);
});
test("11. banc : aucune colonne ni valeur interne exposée (adresse, CP, vendeur, téléphone, agence, annonce, Drive, offre, notes, photo, référence)", async () => {
  const cols = await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'portail_biens' order by ordinal_position`);
  assert.deepEqual(cols.rows.map((r) => r.column_name), COLONNES_BIENS);
  for (const [jt, client] of [[J.client, ID.cA], [JB, CB]]) {
    const tout = await sous(db, "authenticated", jt, `select to_jsonb(v) as v from public.portail_biens v`);
    for (const l of tout.rows) assert.deepEqual(Object.keys(l.v).sort(), [...COLONNES_BIENS].sort());
    const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [client]);
    const texte = JSON.stringify(tout.rows) + JSON.stringify(ap.rows[0].v.biens);
    for (const interdit of ["ADRESSE SECRETE", "99001", "99002", "NOTE BIEN", "NOTE INTERNE", "VENDEUR FICTIF", "0699", "AGENCE", "annonce.invalid", "lien-interne", "drive.invalid", "231000",
      "REF-INTERNE", "CONSEILLER X", "MANDAT", "777777", "NEGO", "PHOTOVD", "AVIS INTERNE", "Envoyée"])
      assert.ok(!texte.includes(interdit), `fuite : ${interdit}`);
  }
});
test("12. banc : anon refusé ; compte sans portail, collaborateur, admin et jetons étiquetés client ne voient aucun bien ; vue et table non modifiables par le client", async () => {
  const anon = await sous(db, "anon", { role: "anon" }, `select count(*) from public.portail_biens`);
  assert.ok(anon.erreur && /permission denied/.test(anon.erreur.message), "anon : accès refusé");
  for (const [nom, jt] of [["compte sans portail", J.libre], ["commercial", J.commercial], ["admin", J.admin], ["admin étiqueté client", { ...J.admin, profero_population: "client_invest" }], ["commercial étiqueté client", J.commercialFalsifie]]) {
    const r = await vu(jt);
    assert.ok(r.erreur || r.v.length === 0, `${nom} : voit des biens`);
  }
  const w = await sous(db, "authenticated", J.client, `update public.portail_biens set statut = 'retenu'`);
  assert.ok(w.erreur, "vue non modifiable par le client");
  const t = await sous(db, "authenticated", J.client, `update public.invest_propositions set montrer_client = true where client_id = '${ID.cA}' returning id`);
  assert.ok(t.erreur || t.rows.length === 0, "le client ne coche pas lui-même ses biens");
  assert.equal((await db.query(`select montrer_client from public.invest_propositions where id = $1`, [P.a2])).rows[0].montrer_client, false);
});
test("13. banc : l'aperçu admin montre les MÊMES biens que le client ; refusé au commercial, au client et à anon", async () => {
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [client]);
    assert.equal(ap.erreur, null, ap.erreur?.message);
    assert.deepEqual(ap.rows[0].v.biens, (await vu(jt)).v, `client ${client} : aperçu ≠ écran du client`);
    assert.deepEqual(biensSelectionnes(propsApercu({ data: ap.rows[0].v, error: null }).espace.biens), biensSelectionnes(S((await vu(jt)).v)), "même carte");
  }
  for (const [role, jt] of [["authenticated", J.commercial], ["authenticated", J.client], ["anon", { role: "anon" }]]) {
    const r = await sous(db, role, jt, `select public.portail_apercu_client($1) as v`, [ID.cA]);
    assert.ok(r.erreur, "aperçu refusé hors administrateurs");
  }
});
test("14. banc : retour arrière propre (sauvegarde des choix, vue retirée, colonnes retirées ; aperçu sans biens = erreur affichée ; données d'origine intactes)", async () => {
  await db.exec(`delete from public.invest_propositions where id in ('${P.a1}','${P.a2}','${P.a3}','${P.a4}','${P.b1}','${P.s1}')`);
  await db.exec(`insert into public.invest_propositions (client_id, bien_id, statut, commentaire) values ('${ID.cA}','${BX}','refusé','existant'), ('${CB}','${BY}','intéressé','existant')`);
  await db.exec(`update public.invest_propositions set montrer_client = true, motif_ecart = 'vendu' where statut = 'refusé'`);
  await db.exec(ROLLBACK);
  assert.equal((await db.query(`select to_regclass('public.portail_biens') as v`)).rows[0].v, null);
  const sauvegarde = (await db.query(`select count(*)::int as n, bool_and(montrer_client) as m, min(motif_ecart) as motif from public.invest_propositions_portail_sauvegarde_20261210`)).rows[0];
  assert.deepEqual(sauvegarde, { n: 1, m: true, motif: "vendu" }, "choix sauvegardés avant retrait");
  const cols = (await db.query(`select column_name from information_schema.columns where table_name = 'invest_propositions' order by ordinal_position`)).rows.map((r) => r.column_name);
  assert.ok(!cols.includes("montrer_client") && !cols.includes("motif_ecart") && !cols.includes("motif_ecart_precision"));
  const ap = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v`, [ID.cA]);
  assert.equal(ap.erreur, null, ap.erreur?.message);
  assert.ok(!("biens" in ap.rows[0].v) && "recherche" in ap.rows[0].v, "aperçu de la tâche 7");
  assert.equal(biensSelectionnes(propsApercu({ data: ap.rows[0].v, error: null }).espace.biens).etat, "erreur", "jamais « aucun bien »");
  assert.ok((await vu(J.client)).erreur, "vue absente : erreur de lecture (affichée comme telle à l'écran)");
  const e = (await db.query(`select count(*)::int as n, (select md5(string_agg(b::text, '|' order by b.id)) from public.invest_biens b) as hb from public.invest_propositions`)).rows[0];
  assert.deepEqual([e.n, e.hb], [avant.n, avant.hb], "propositions et biens d'origine intacts");
});

// ── 3. Logique pure ───────────────────────────────────────────────────────────────────────────────
const LIGNES = [
  { id: "x1", type_bien: "Maison", ville: "Ville fictive", surface: 85.5, prix: 250000, statut: "propose", motif_ecart: null, motif_precision: null, propose_le: "2026-12-01" },
  { id: "x2", type_bien: "Mixte habitation / commerce", ville: "Autre ville fictive", surface: 210, prix: 420000, statut: "visite_prevue", motif_ecart: null, motif_precision: null, propose_le: "2026-12-05" },
  { id: "x3", type_bien: null, ville: "Ville fictive", surface: null, prix: null, statut: "ecarte", motif_ecart: "travaux_trop_lourds", motif_precision: "Toiture et charpente à reprendre entièrement", propose_le: "2026-12-03" },
  { id: "x4", type_bien: "Appartement", ville: null, surface: 0, prix: 0, statut: "retenu", motif_ecart: null, motif_precision: null, propose_le: "2026-12-04" },
  { id: "x5", type_bien: "Immeuble de rapport", ville: "Ville fictive", surface: 320, prix: 610000, statut: "visite", motif_ecart: null, motif_precision: null, propose_le: "2026-12-02" },
];
test("15. états : chargement, erreur, vide, prêt distincts ; une erreur n'est jamais « aucun bien »", () => {
  assert.equal(biensSelectionnes(undefined).etat, "chargement");
  assert.equal(biensSelectionnes({ etat: "chargement" }).texte, "Chargement des biens sélectionnés…");
  for (const err of [S(null, { message: "relation portail_biens does not exist" }), S([], { message: "x" }), { etat: "ok" }])
    assert.deepEqual(biensSelectionnes(err), { etat: "erreur", texte: TEXTES_BIENS.erreur });
  for (const vide of [S([]), S([{}]), S([null])]) assert.deepEqual(biensSelectionnes(vide), { etat: "vide", texte: "Votre conseiller sélectionne des biens pour vous…" });
  const r = biensSelectionnes(S(LIGNES));
  assert.equal(r.etat, "pret");
  assert.deepEqual(r.biens.map((b) => b.id), ["x2", "x4", "x3", "x5", "x1"], "plus récent d'abord");
});
const espaces = (t) => String(t).replace(/[\u202f\u00a0]/g, " ");
test("16. un bien : titre sans adresse, type et surface, prix affiché, statut client ; écarté = motif + précision ; aucun compteur", () => {
  // Les montants français utilisent l'espace fine insécable (comme la carte « Votre recherche ») : comparés en espaces simples.
  const r = JSON.parse(espaces(JSON.stringify(biensSelectionnes(S(LIGNES)))));
  const b = Object.fromEntries(r.biens.map((x) => [x.id, x]));
  assert.deepEqual(b.x1, { id: "x1", titre: "Maison à Ville fictive", details: ["85,5 m²", "Prix affiché : 250 000 €"], statut: { cle: "propose", libelle: "Proposé", ton: "actif" }, raison: null, date: "2026-12-01" });
  assert.equal(b.x2.titre, "Immeuble mixte (habitation et commerce) à Autre ville fictive");
  assert.deepEqual(b.x3.raison, { motif: "Travaux trop lourds", precision: "Toiture et charpente à reprendre entièrement" });
  assert.equal(b.x3.titre, "Bien à Ville fictive");
  assert.deepEqual([b.x4.titre, b.x4.details], ["Appartement", []], "ni « 0 m² » ni « 0 € »");
  assert.deepEqual(Object.values(STATUTS_BIEN_CLIENT).map((s) => s.libelle), ["Proposé", "Visite prévue", "Visité", "Retenu", "Écarté"]);
  assert.deepEqual(Object.keys(r).sort(), ["biens", "etat"], "aucun total, aucun compteur");
  assert.equal(titreBien({}), "Bien sélectionné pour vous");
  assert.equal(titreBien({ type_bien: "Autre", ville: "" }), "Bien sélectionné pour vous", "type hors liste non affiché");
  assert.deepEqual([surfaceFr("12.5"), surfaceFr(0), surfaceFr(null), espaces(prixFr(1234567.4)), prixFr(-1)], ["12,5 m²", null, null, "1 234 567 €", null]);
  // Écarté sans motif lisible (ne devrait pas arriver : la base l'interdit) : la raison reste annoncée, jamais vide.
  assert.deepEqual(biensSelectionnes(S([{ ...LIGNES[2], motif_ecart: "inconnu", motif_precision: "" }])).biens[0].raison, { motif: TEXTES_BIENS.raisonInconnue, precision: null });
  assert.equal(biensSelectionnes(S([{ ...LIGNES[0], statut: "statut_inconnu" }])).biens[0].statut.libelle, "Proposé", "statut inconnu lisible");
  for (const [cle] of MOTIFS_ECART) assert.ok(libelleMotif(cle));
});

// ── 4. Rendu réel (react-dom/server) ─────────────────────────────────────────────────────────────
const require = createRequire(import.meta.url);
let M2 = null;
test("17. l'écran se construit avec la carte (bundle esbuild, sans supabase)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-biens");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit : ${a.path}` }] })); } }] });
  M2 = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
});
const ESPACE = { client: { prenom: "Alice" }, dossiers: S([]), etapes: S([]), taches: S([]), documents: S([]), evenements: S([]), conseiller: S([]),
  recherche: S([{ budget: 250000, apport: null, rendement_vise: null, zones: "Ville fictive", strategie: null, travaux_acceptes: null }]) };
const html = (biens, { lectureSeule = false, ...autres } = {}) => {
  if (!M2) throw new Error("rendu indisponible (contrôle 17 en échec)");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return renderToStaticMarkup(React.createElement(M2.EspaceClientEcran, { espace: { ...ESPACE, ...autres, biens }, infos: { etat: "chargement" }, pieces: { etat: "chargement" },
    aujourdhui: "2026-12-10", lectureSeule, actions: {} })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
};
// Lancement 4b : vide = une ligne du bloc « Bientôt dans votre espace » (même id, même texte) ; sinon la carte.
const carte = (h) => { const m = h.match(/<section class="pc-carte" id="pc-biens"[\s\S]*?<\/section>/) || h.match(/<li class="pc-bientot-ligne" id="pc-biens"[\s\S]*?<\/li>/); assert.ok(m, "carte rendue"); return m[0]; };
const texteVisible = (h) => espaces(h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ")).replace(/[ \t\r\n]+/g, " ");
const CAS = {
  complet: S(LIGNES),
  ecarteSeul: S([LIGNES[2]]),
  vide: S([]),
  erreur: S(null, { message: "relation portail_biens does not exist" }),
  chargement: undefined,
};
test("18. carte juste après « Votre recherche » ; biens lisibles ; écarté avec son motif et sa précision", () => {
  const h = html(CAS.complet);
  assert.match(h, /id="pc-recherche"[\s\S]*?<\/section><section class="pc-carte" id="pc-biens"/, "juste après la carte « Votre recherche »");
  const c = texteVisible(carte(h));
  for (const t of ["Les biens sélectionnés pour vous", "Maison à Ville fictive", "85,5 m²", "Prix affiché : 250 000 €", "Proposé", "Visite prévue", "Visité", "Retenu", "Écarté",
    "Pourquoi il est écarté", "Travaux trop lourds", "Toiture et charpente à reprendre entièrement", "Sélectionné le 01/12/2026"]) assert.ok(c.includes(t), `attendu : ${t}`);
  const e = texteVisible(carte(html(CAS.ecarteSeul)));
  assert.ok(e.includes("Écarté") && e.includes("Travaux trop lourds") && e.includes("Toiture et charpente"), "écarté avec motif");
});
test("19. vide, erreur, chargement : textes distincts ; l'erreur est annoncée comme telle", () => {
  // Aucun dossier affiché : la recherche n'a pas commencé, le texte le dit (tâche 4a du lancement) ; pendant la
  // recherche seulement, « Votre conseiller sélectionne des biens pour vous… ».
  const vide = carte(html(CAS.vide));
  assert.ok(texteVisible(vide).includes(TEXTES_BIENS.avantStrategie) && !texteVisible(vide).includes("sélectionne") && !/role="alert"/.test(vide));
  const pendant = carte(html(CAS.vide, { dossiers: S([{ id: "d1", statut: "actif" }]), etapes: S([{ id: 1, dossier_id: "d1", etape: "recherche", statut: "en_cours" }]) }));
  assert.ok(texteVisible(pendant).includes("Votre conseiller sélectionne des biens pour vous…") && !/role="alert"/.test(pendant));
  const err = carte(html(CAS.erreur));
  assert.match(err, /role="alert"[^>]*>Impossible d'afficher les biens sélectionnés pour le moment/);
  assert.ok(!err.includes("sélectionne des biens pour vous") && !err.includes(TEXTES_BIENS.avantStrategie), "erreur jamais présentée comme « aucun bien »");
  assert.ok(carte(html(CAS.chargement)).includes("Chargement des biens sélectionnés…"));
  assert.ok(carte(html(S(null, { message: "x" }))).includes("Impossible"), "vue absente (base pas encore à jour) : erreur lisible, sans plantage");
});
test("20. aucun compteur global, aucun mot interdit, aucun champ ni bouton ; aperçu identique ; jamais d'adresse ni de valeur technique", () => {
  for (const [k, s] of Object.entries(CAS)) {
    const client = carte(html(s, { lectureSeule: false })), apercu = carte(html(s, { lectureSeule: true }));
    assert.equal(apercu, client, `${k} : aperçu ≠ écran du client`);
    const t = texteVisible(client);
    assert.ok(!/<button|<input|<form|<select|<textarea|<img|contenteditable/.test(client), `${k} : champ, bouton ou photo`);
    assert.deepEqual(motsInterditsTrouves(t), [], `${k} : mot interdit`);
    // Un nombre suivi de « biens », « étudiés »… = un compteur (une date « 01/12/2026 » suivie du titre « Bien à … » n'en est pas un).
    const compteur = t.match(/(?<![\d/])\d+\s*(biens?|propositions?|étudiés?|écartés?|sélectionnés?)\b/i);
    assert.ok(!compteur, `${k} : compteur affiché (${compteur?.[0]})`);
    assert.ok(!/undefined|null|NaN|propose_le|motif_ecart|ecarte\b|visite_prevue/.test(t), `${k} : valeur technique affichée`);
    assert.ok(!/\b0\s*(m²|€)/.test(t.replace(/[  ]/g, " ")), `${k} : « 0 m² » ou « 0 € »`);
  }
  assert.ok(!/\badresse\b/i.test(sansCommentaires(lire("src/Portail/biensVue.mjs"))), "le module client ne lit jamais d'adresse");
});

// ── 5. Bureau : case « Montrer au client », motif, erreurs claires, base pas à jour ──────────────────
test("21. bureau : case décochée par défaut ; cocher un bien écarté sans motif demande le motif ; écarter un bien montré demande le motif", () => {
  const avecColonnes = lignesRecherche([{ id: "p1", bien_id: "b1", statut: "refusé", montrer_client: false, motif_ecart: null, motif_ecart_precision: null, bien: {} },
    { id: "p2", bien_id: "b2", statut: "proposé", montrer_client: true, bien: {} }]);
  const sansColonnes = lignesRecherche([{ id: "p1", bien_id: "b1", statut: "proposé", bien: {} }]);
  assert.equal(portailDisponible(avecColonnes), true);
  assert.equal(portailDisponible(sansColonnes), false, "base pas encore à jour : case désactivée avec un message");
  assert.equal(sansColonnes[0].montrerClient, false, "faux par défaut");
  const refuse = avecColonnes.find((l) => l.propositionId === "p1"), propose = avecColonnes.find((l) => l.propositionId === "p2");
  assert.deepEqual(clicMontrer(refuse, true), { motifRequis: true });
  assert.deepEqual(clicMontrer(propose, false), { valeurs: { montrer_client: false } });
  assert.deepEqual(clicMontrer({ ...refuse, motifEcart: "vendu" }, true), { valeurs: { montrer_client: true } });
  assert.equal(refusDemandeMotif(propose), true);
  assert.equal(refusDemandeMotif(refuse), false);
  assert.deepEqual(valeursMotif({ motif: "vendu", precision: "  " }), { valeurs: { motif_ecart: "vendu", motif_ecart_precision: null } });
  assert.ok(valeursMotif({ motif: "", precision: "" }).erreur);
  assert.ok(valeursMotif({ motif: "autre", precision: "" }).erreur, "« Autre » sans précision");
  assert.ok(valeursMotif({ motif: "prix_trop_eleve", precision: "L'agence ne bouge pas" }).erreur, "précision interdite");
});
test("22. bureau : une écriture refusée par la base s'affiche clairement (chaque contrainte a son message)", () => {
  for (const c of [...CODE.matchAll(/add constraint (\w+) check/g)].map((m) => m[1])) {
    const msg = messageErreurProposition({ message: `new row for relation "invest_propositions" violates check constraint "${c}"` });
    assert.ok(msg && !msg.includes(c) && !msg.startsWith("Enregistrement refusé :"), `message clair pour ${c} : ${msg}`);
  }
  assert.equal(messageErreurProposition({ message: "column invest_propositions.montrer_client does not exist" }), TEXTES_MONTRER.indisponible);
  assert.match(messageErreurProposition({ message: "autre" }), /Enregistrement refusé/);
  const code = sansCommentaires(BUREAU);
  // Projet fiche-client-salesforce, tâche 5 : l'écriture est partagée avec la fiche client (propositionsEcriture.js), qui
  // traduit l'erreur de la base ; l'écran affiche le message rendu.
  const ecriture = sansCommentaires(lire("src/Invest/dossiers/propositionsEcriture.js"));
  assert.match(ecriture, /import \{[^}]*messageErreurProposition[^}]*\} from "\.\/biensMontresVue";/);
  assert.match(ecriture, /error \? messageErreurProposition\(error\)/, "erreur d'écriture traduite");
  assert.match(code, /import \{[^}]*ecrireProposition[^}]*\} from "\.\/propositionsEcriture";/);
  assert.match(code, /if \(e\) \{ setErreur\(e\)/, "erreur d'écriture affichée");
  assert.match(code, /if \(e\) \{ setEdition\(\{ \.\.\.edition, erreur: e \}\)/, "erreur de motif affichée");
  assert.match(code, /TEXTES_MONTRER\.case/);
  assert.match(code, /TEXTES_MONTRER\.indisponible/);
  assert.match(code, /MOTIFS_ECART\.map/);
  assert.match(code, /maxLength=\{PRECISION_MAX\}/);
});

// ── 6. Code ───────────────────────────────────────────────────────────────────────────────────────
test("23. l'écran du client ne lit que les colonnes présentables ; erreur de lecture conservée ; affichage pur ; aperçu même section", () => {
  const m = PORTAIL.match(/lire\("portail_biens", "([^"]+)"\)/);
  assert.ok(m, "chargement dans PortailClient.jsx");
  assert.deepEqual(m[1].split(","), COLONNES_BIENS);
  assert.ok(!/invest_propositions|invest_biens/.test(sansCommentaires(PORTAIL)), "le portail ne lit jamais les tables du bureau");
  assert.match(sansCommentaires(PORTAIL), /biens: etatSection\(bi\)/, "vue absente = erreur affichée");
  const pur = lire("src/Portail/biensVue.mjs");
  assert.ok(!/\bimport\b|supabase|fetch\(|Date\.now|new Date/.test(pur.replace(/\/\/.*$/gm, "")), "module pur, sans import ni horloge");
  assert.equal(lire("src/Portail/biensVue.js").trim(), 'export * from "./biensVue.mjs";', "façade .js");
  assert.equal(lire("src/Invest/dossiers/biensMontresVue.js").trim(), 'export * from "./biensMontresVue.mjs";', "façade .js (bureau)");
  assert.ok(!/supabase|fetch\(|Date\.now|new Date/.test(lire("src/Invest/dossiers/biensMontresVue.mjs").replace(/\/\/.*$/gm, "")), "module bureau pur");
  assert.match(sansCommentaires(ECRAN), /<CarteBiens section=\{espace\.biens\} repere=\{repere\}( nouveautes=\{nouveautes\})? \/>/);
  assert.match(lire("src/Portail/apercuVue.mjs"), /const SECTIONS = \[[^\]]*"biens"\]/, "aperçu : même section");
});
test("24. branché : workflow, journal des mises à jour", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-portail-biens\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Portail client Invest : le client voit les biens que son conseiller a choisi de lui montrer/);
});

await lancer();
