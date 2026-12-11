#!/usr/bin/env node
// Vérifie la tâche 18 des Opportunités investisseurs : formulaire d'intérêt de la
// page publique, table d'attente et rapprochement par un collaborateur.
// Partie base : migration 20261201170000_invest_opportunite_demandes.sql sur
// PostgreSQL en mémoire (PGlite) — aucune insertion possible pour anon.
// Partie route : api/opportunite-publique.js (GET formulaire=1 et POST) exécutée pour de vrai, avec une fausse
// base et un dépôt en mémoire. Partie application : règles pures et rapprochement.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-formulaire.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { nouvelleBase, sous, J, lanceur, lire } from "./lib/banc-invest.mjs";
import {
  validerDemande, piegeRempli, texteConsentement, userAgentCourt, estDoublonEnAttente, motifLimite, saisieDepuisDemande, compterDemandesNouvelles, miseAJourTraitement,
  telephoneValide, emailValide, resumeErreurs, MESSAGES_CHAMPS, LIBELLES_CHAMPS,
  LIMITES, DELAI_MIN_MS, DELAI_MAX_MS, LIMITE_PAR_IP, LIMITE_PAR_OPPORTUNITE, MESSAGE_MERCI, SOURCE_PROSPECT, OBJETS_DEMANDE,
} from "../src/Invest/opportunites/demandePublique.mjs";
import { prospectDepuisSaisie } from "../src/Invest/opportunites/interets.mjs";
import { chercherCandidats } from "../src/Invest/crm/rapprochement.mjs";
import { rechercherCandidats } from "../src/Invest/opportunites/interetsSupabase.js";
import { rapprocherDemande, ignorerDemande } from "../src/Invest/opportunites/demandesSupabase.js";
import { creerLimiteur } from "../api/_lib/limiteDebit.js";
import { lieuPublic, memeLieu, partiesLieu } from "../src/Invest/opportunites/supports/lieuPublic.mjs";
import { textesApercu } from "../src/Invest/opportunites/pagePublique.mjs";
import { htmlLocalisation } from "../src/Invest/opportunites/supports/commun.mjs";
import { construireTextePublication } from "../src/Invest/opportunites/supports/textePublication.mjs";

const require = createRequire(import.meta.url);
const { creerHandler } = require("../api/opportunite-publique.js");
const creerHandlerLecture = creerHandler; // même fonction : la lecture publique et le formulaire par méthode HTTP
const { signerHorodatage, verifierHorodatage, hacherIp, creerDepot } = require("../api/_lib/opportuniteInteret.js");

const M5 = "supabase/migrations/20261130150000_invest_opportunites.sql";
const M13 = "supabase/migrations/20261130210000_invest_opportunites_registre.sql";
const M14 = "supabase/migrations/20261201150000_invest_opportunite_interets.sql";
const MIGRATION = "supabase/migrations/20261201170000_invest_opportunite_demandes.sql";
// Tâche 7 réseaux : colonne `canal` (provenance) ajoutée par sa propre migration additive.
const MIGRATION_CANAL = "supabase/migrations/20261210233000_invest_opportunite_demandes_canal.sql";
const TABLE = "invest_opportunite_demandes";
const BIEN = "33333333-3333-3333-3333-333333333333";
const { test, lancer } = lanceur();

// ═══ 1. Base : la table d'attente, fermée aux anonymes ═══════════════════════
async function base() {
  const db = await nouvelleBase([M5, M13, M14, MIGRATION]);
  await db.query(`insert into public.invest_biens (id, adresse) values ($1, '1 rue Test')`, [BIEN]);
  const o = (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, 'locatif') returning id`, [BIEN])).rows[0].id;
  return { db, o };
}
const demande = (o, extra = "") => `insert into public.${TABLE} (opportunite_id, nom, email, consentement_texte, consentement_le${extra ? ", " + extra.split("=")[0] : ""}) values ('${o}', 'Dupont', 'a@exemple.fr', 'texte', now()${extra ? ", " + extra.split("=")[1] : ""}) returning id`;

test("1. table créée, RLS active, migration rejouable, aucune fonction ni SECURITY DEFINER, purement additive", async () => {
  const { db } = await base();
  assert.equal((await db.query(`select relrowsecurity from pg_class where oid = ('public.' || $1)::regclass`, [TABLE])).rows[0]?.relrowsecurity, true);
  await db.exec(lire(MIGRATION));
  const sql = lire(MIGRATION).replace(/--[^\n]*/g, "");
  assert.ok(!/security\s+definer/i.test(sql) && !/create\s+(or\s+replace\s+)?(function|trigger)/i.test(sql));
  assert.ok(!/\b(delete\s+from|truncate|update\s+public|drop\s+(table|column|index|function|trigger))/i.test(sql), "ne supprime ni ne réécrit aucune donnée existante");
  assert.ok(!/alter\s+table(?!\s+public\.%I enable row level security)/i.test(sql.replace(/alter table public\.%I enable row level security/g, "")), "n'altère aucune autre table");
  assert.match(lire("sql/202611_invest_opportunite_demandes_rollback.sql"), /drop table if exists public\.invest_opportunite_demandes/);
});

test("2. colonnes demandées, statut par défaut « nouvelle », statuts contrôlés, un contact obligatoire, IP en clair refusée", async () => {
  const { db, o } = await base();
  const cols = (await db.query(`select column_name from information_schema.columns where table_schema='public' and table_name=$1`, [TABLE])).rows.map((r) => r.column_name).sort();
  assert.deepEqual(cols, ["budget_declare", "consentement_le", "consentement_texte", "created_at", "email", "id", "interet_id", "ip_hash", "message", "nom", "opportunite_id", "prenom", "statut", "telephone", "traitee_le", "traitee_par", "user_agent"].sort());
  const id = (await db.query(demande(o))).rows[0].id;
  assert.equal((await db.query(`select statut, traitee_par, traitee_le, interet_id from public.${TABLE} where id=$1`, [id])).rows[0].statut, "nouvelle");
  await assert.rejects(db.query(demande(o, "statut='autre'")), /check/i, "statut inconnu");
  await assert.rejects(db.query(`insert into public.${TABLE} (opportunite_id, nom, consentement_texte, consentement_le) values ('${o}', 'X', 't', now())`), /check/i, "ni e-mail ni téléphone");
  await assert.rejects(db.query(demande(o, "ip_hash='203.0.113.7'")), /check/i, "une IP en clair n'est pas une empreinte");
  await db.query(demande(o, `ip_hash='${"a".repeat(64)}'`));
  await assert.rejects(db.query(demande(o, "budget_declare=-1")), /check/i);
  await assert.rejects(db.query(`insert into public.${TABLE} (opportunite_id, nom, email, consentement_texte, consentement_le) values ('${o}', '${"x".repeat(101)}', 'a@b.fr', 't', now())`), /check/i, "nom trop long");
  await assert.rejects(db.query(`insert into public.${TABLE} (opportunite_id, nom, email, consentement_texte) values ('${o}', 'X', 'a@b.fr', 't')`), /null value/i, "consentement daté obligatoire");
});

test("3. une RESTRICTIVE profero_collaborateurs_seulement + une PERMISSIVE invest_peut_voir ; AUCUNE policy pour anon", async () => {
  const { db } = await base();
  const r = (await db.query(`select policyname, permissive, roles, qual, with_check from pg_policies where schemaname = 'public' and tablename = $1`, [TABLE])).rows;
  assert.equal(r.length, 2);
  const restr = r.filter((p) => p.permissive === "RESTRICTIVE"), perm = r.filter((p) => p.permissive === "PERMISSIVE");
  assert.equal(restr.length, 1); assert.equal(perm.length, 1);
  assert.equal(restr[0].policyname, "profero_collaborateurs_seulement");
  assert.match(restr[0].qual, /est_collaborateur_actif/); assert.match(restr[0].with_check, /est_collaborateur_actif/);
  assert.match(perm[0].qual, /invest_peut_voir/); assert.match(perm[0].qual, /opportunites/);
  for (const p of r) assert.ok(!/anon|public/.test(String(p.roles)), `policy ${p.policyname} : rôles ${p.roles}`);
});

test("4. AUCUN accès anonyme : ni insertion, ni lecture, ni modification, ni suppression — même avec des lignes présentes", async () => {
  const { db, o } = await base();
  const id = (await db.query(demande(o))).rows[0].id;
  const anon = (sql) => sous(db, "anon", { role: "anon" }, sql);
  assert.ok((await anon(demande(o))).erreur, "insertion anonyme refusée");
  assert.ok((await anon(`select id from public.${TABLE}`)).erreur || (await anon(`select id from public.${TABLE}`)).rows.length === 0, "lecture anonyme : rien");
  assert.ok((await anon(`select id from public.${TABLE}`)).erreur, "droits retirés : erreur, pas seulement zéro ligne");
  const maj = await anon(`update public.${TABLE} set statut='ignoree' where id='${id}'`);
  assert.ok(maj.erreur, "modification anonyme refusée");
  assert.ok((await anon(`delete from public.${TABLE}`)).erreur, "suppression anonyme refusée");
  assert.equal((await db.query(`select statut from public.${TABLE} where id=$1`, [id])).rows[0].statut, "nouvelle", "ligne intacte");
  assert.match(lire(MIGRATION), /revoke all on table public\.%I from anon/);
});

test("5. même sans le retrait des droits, la RLS seule bloque anon (deux verrous indépendants)", async () => {
  const { db, o } = await base();
  await db.query(`grant all on public.${TABLE} to anon`);
  const anon = (sql) => sous(db, "anon", { role: "anon" }, sql);
  assert.ok((await anon(demande(o))).erreur, "insertion refusée par la RLS");
  assert.equal((await anon(`select id from public.${TABLE}`)).rows.length, 0);
});

test("6. collaborateur autorisé lit et traite ; client du portail, jeton falsifié et compte inconnu n'ont rien ; la clé de service écrit", async () => {
  const { db, o } = await base();
  const e = await sous(db, "service_role", { role: "service_role" }, demande(o, `ip_hash='${"b".repeat(64)}'`));
  assert.equal(e.erreur, null, e.erreur?.message);
  assert.equal((await sous(db, "authenticated", J.commercial, `select id from public.${TABLE}`)).rows.length, 1);
  const u = await sous(db, "authenticated", J.commercial, `update public.${TABLE} set statut='ignoree', traitee_le=now() returning id`);
  assert.equal(u.erreur, null, u.erreur?.message); assert.equal(u.rows.length, 1);
  for (const [nom, j] of [["client", J.client], ["falsifié", J.commercialFalsifie], ["libre", J.libre]]) {
    assert.equal((await sous(db, "authenticated", j, `select id from public.${TABLE}`)).rows.length, 0, nom);
    assert.ok((await sous(db, "authenticated", j, demande(o))).erreur, `écriture ${nom} refusée`);
  }
});

test("7. interet_id : lien vers l'intérêt créé ; supprimer l'intérêt ne supprime pas la demande", async () => {
  const { db, o } = await base();
  const p = (await db.query(`insert into public.invest_prospects (nom, prenom, email) values ('Dupont', 'Alice', 'a@exemple.fr') returning id`)).rows[0].id;
  const i = (await db.query(`insert into public.invest_opportunite_interets (opportunite_id, prospect_id, canal) values ('${o}', '${p}', 'page') returning id`)).rows[0].id;
  const d = (await db.query(demande(o, `interet_id='${i}'`))).rows[0].id;
  await db.query(`delete from public.invest_opportunite_interets where id='${i}'`);
  const r = (await db.query(`select interet_id from public.${TABLE} where id=$1`, [d])).rows;
  assert.equal(r.length, 1); assert.equal(r[0].interet_id, null);
});

// ═══ 2. Route serveur : /api/opportunite-publique (formulaire) ═════════════════════════════
const JETON = "Abcdefgh-ijklmnop_qrstuvwx123456";
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const EMAIL_CONTACT = "contact@exemple.test";
const CLES = { hmac: "cle-hmac-fictive-de-test", sel: "sel-fictif-de-test" };
const SENTINELLE = "ZZ-SENTINELLE-VISITEUR";
let horloge = Date.parse("2026-12-01T12:00:00Z");
const maintenant = () => new Date(horloge);
const colonne = { titre: "Immeuble de rapport", ville: "Exempleville", strategie: "locatif", description: "Deux T2.", points_forts: ["Gare"], mentions: [], indicateurs: [], financement: [], logements: [], photos: [],
  coordonnees: { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: EMAIL_CONTACT }, validite: { jusquau: "2026-12-31" } };
const etatInitial = () => ({
  opps: [{ id: OPP_ID, page_jeton: JETON, page_active: true, statut: "en_commercialisation", a_actualiser: false, ecarts: [], version_courante_id: "v1" }],
  versions: [{ id: "v1", opportunite_id: OPP_ID, donnees_publiques: JSON.parse(JSON.stringify(colonne)), validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31" }],
});
function fausseBase(etat) {
  const table = (nom) => {
    const filtres = []; let cols = "";
    const q = {
      select(c) { cols = c; return q; }, eq(k, v) { filtres.push([k, v]); return q; },
      async maybeSingle() {
        const l = (nom === "invest_opportunites" ? etat.opps : etat.versions).filter((r) => filtres.every(([k, v]) => r[k] === v))[0];
        return l ? { data: Object.fromEntries(cols.split(",").map((c) => c.trim()).map((c) => [c, l[c]])), error: null } : { data: null, error: null };
      },
    };
    return q;
  };
  return { from: table, storage: { from: () => ({ createSignedUrls: async () => { throw new Error("aucune photo à signer pour le formulaire"); } }) } };
}
function depotMemoire() {
  const d = { lignes: [], notifs: 0, echecNotif: false, echecInsert: false, echecLecture: false };
  d.compterRecentes = async ({ opportuniteId, ipHash, depuis }) => {
    if (d.echecLecture) throw new Error("boom");
    const recentes = d.lignes.filter((l) => l.opportunite_id === opportuniteId && Date.parse(l.consentement_le) >= Date.parse(depuis));
    return { parIp: recentes.filter((l) => l.ip_hash === ipHash).length, total: recentes.length };
  };
  d.enAttente = async (id) => d.lignes.filter((l) => l.opportunite_id === id && l.statut === "nouvelle").map((l) => ({ email: l.email, telephone: l.telephone }));
  d.inserer = async (l) => { if (d.echecInsert) throw new Error("boom"); d.lignes.push(l); };
  d.notifier = async () => { d.notifs++; if (d.echecNotif) throw new Error("boom"); };
  return d;
}
function fausseReponse() {
  const r = { statut: 0, entetes: {}, corps: "" };
  return { r, setHeader(k, v) { r.entetes[k.toLowerCase()] = String(v); }, status(s) { r.statut = s; return this; }, send(c) { r.corps = String(c); return this; }, end() { return this; } };
}
function banc({ etat = etatInitial(), limiteur = creerLimiteur({ max: 10000 }), configure = true } = {}) {
  const depot = depotMemoire();
  const handler = creerHandler({ configure, cles: CLES, admin: () => fausseBase(etat), depot: () => depot, limiteur, maintenant });
  const appeler = async ({ methode = "POST", corps, query = {}, ip = "203.0.113.7", ua = "Mozilla/5.0 (test)" } = {}) => {
    const res = fausseReponse();
    await handler({ method: methode, body: corps, query: methode === "GET" && query.formulaire === undefined ? { formulaire: "1", ...query } : query, headers: { "x-real-ip": ip, "user-agent": ua } }, res);
    return res.r;
  };
  const jeton = async (jetonUrl = JETON) => JSON.parse((await appeler({ methode: "GET", query: { jeton: jetonUrl } })).corps).t;
  // Un envoi « normal » : on affiche le formulaire, on attend 10 s, on envoie.
  const envoyer = async (champs = {}, { ip, ua, attente = 10_000 } = {}) => {
    const t = await jeton();
    horloge += attente;
    return appeler({ corps: { jeton: JETON, t, nom: "Dupont", prenom: "Alice", email: "alice@exemple.fr", telephone: "06 12 34 56 78", budget: "250000", message: "Bonjour", consentement: true, site_web: "", ...champs }, ip, ua });
  };
  return { depot, appeler, jeton, envoyer, etat };
}

test("8. GET : horodatage signé et texte de consentement exact ; POST nominal : une ligne dans la table d'attente, réponse générique", async () => {
  const b = banc();
  const g = await b.appeler({ methode: "GET", query: { jeton: JETON } });
  assert.equal(g.statut, 200);
  const j = JSON.parse(g.corps);
  assert.deepEqual(Object.keys(j).sort(), ["consentement", "t"]);
  assert.equal(j.consentement, texteConsentement(EMAIL_CONTACT));
  assert.equal(verifierHorodatage(CLES.hmac, JETON, j.t, horloge + 10_000, { delaiMinMs: DELAI_MIN_MS, delaiMaxMs: DELAI_MAX_MS }), "ok");
  const r = await b.envoyer();
  assert.equal(r.statut, 200);
  assert.deepEqual(JSON.parse(r.corps), { ok: true, message: "Merci, nous revenons vers vous." });
  assert.equal(MESSAGE_MERCI, "Merci, nous revenons vers vous.");
  assert.equal(b.depot.lignes.length, 1);
  const l = b.depot.lignes[0];
  assert.equal(l.opportunite_id, OPP_ID); assert.equal(l.nom, "Dupont"); assert.equal(l.prenom, "Alice"); assert.equal(l.email, "alice@exemple.fr");
  assert.equal(l.telephone, "06 12 34 56 78"); assert.equal(l.budget_declare, 250000); assert.equal(l.message, "Bonjour"); assert.equal(l.statut, "nouvelle");
  assert.equal(l.consentement_texte, texteConsentement(EMAIL_CONTACT));
  assert.equal(l.consentement_le, new Date(horloge).toISOString());
  assert.equal(b.depot.notifs, 1, "le consultant est prévenu une fois");
  assert.equal(r.entetes["cache-control"], "no-store");
  assert.match(r.entetes["x-robots-tag"], /noindex/);
});

test("9. texte de consentement : finalité, 3 ans, accès et suppression via l'e-mail des réglages ; figé côté serveur (le texte envoyé par le navigateur est ignoré)", async () => {
  const t = texteConsentement(EMAIL_CONTACT);
  assert.equal(t, `J'accepte que Profero Invest utilise les informations saisies dans ce formulaire pour me recontacter au sujet de cette opportunité. Elles sont conservées 3 ans après notre dernier contact, puis supprimées. Je peux demander l'accès à mes données ou leur suppression à tout moment en écrivant à ${EMAIL_CONTACT}.`);
  assert.equal(texteConsentement(""), null, "sans e-mail de contact, pas de formulaire");
  const b = banc();
  assert.equal((await b.envoyer({ consentement_texte: "TEXTE-PIRATE", consentement_le: "2000-01-01" })).statut, 200);
  assert.equal(b.depot.lignes[0].consentement_texte, t);
  assert.ok(!JSON.stringify(b.depot.lignes[0]).includes("TEXTE-PIRATE"));
  assert.ok(!Object.keys(b.depot.lignes[0]).includes("ip"));
  // pas d'e-mail de contact dans les réglages : le formulaire n'est pas offert (GET et POST)
  const etat = etatInitial(); etat.versions[0].donnees_publiques.coordonnees.email = "";
  const sans = banc({ etat });
  assert.equal((await sans.appeler({ methode: "GET", query: { jeton: JETON } })).statut, 503);
});

test("10. l'adresse IP n'est jamais conservée : seulement son empreinte HMAC-SHA256 salée ; ni IP, ni jeton, ni clé dans la ligne", async () => {
  const b = banc();
  await b.envoyer({}, { ip: "203.0.113.77", ua: "Navigateur\u0000 de test " + "x".repeat(500) });
  const l = b.depot.lignes[0];
  assert.match(l.ip_hash, /^[0-9a-f]{64}$/);
  assert.equal(l.ip_hash, hacherIp(CLES.sel, "203.0.113.77"));
  assert.notEqual(l.ip_hash, hacherIp("autre-sel", "203.0.113.77"), "le sel change l'empreinte");
  const brut = JSON.stringify(l);
  for (const interdit of ["203.0.113.77", JETON, CLES.hmac, CLES.sel]) assert.equal(brut.includes(interdit), false, interdit);
  assert.ok(l.user_agent.length <= LIMITES.userAgent && !/\u0000/.test(l.user_agent), "user-agent court, sans caractère de contrôle");
  assert.equal(b.depot.lignes[0].ip_hash === b.depot.lignes[0].ip_hash && !("ip" in l), true);
  // Les colonnes écrites existent toutes dans la migration (aucune colonne inventée).
  const sql = lire(MIGRATION) + lire(MIGRATION_CANAL).replace(/\n\s*add column if not exists /g, "\n  ");
  assert.equal(l.canal, "page", "provenance enregistrée (lien simple → « page »)");
  for (const k of Object.keys(l)) assert.ok(new RegExp(`\\n\\s{2}${k}\\s`).test(sql), `colonne ${k} absente de la migration`);
});

test("11. piège : champ caché rempli → réponse identique, aucune insertion, aucune notification", async () => {
  const b = banc();
  const normal = await banc().envoyer();
  const piege = await b.envoyer({ site_web: "http://spam.example" });
  assert.equal(piege.statut, 200);
  assert.equal(piege.corps, normal.corps, "même réponse : le robot ne sait pas qu'il est repéré");
  assert.equal(b.depot.lignes.length, 0); assert.equal(b.depot.notifs, 0);
  assert.equal(piegeRempli({ site_web: "  " }), false);
  assert.equal(piegeRempli({ site_web: "x" }), true);
});

test("12. délai : envoi trop rapide, horodatage absent, falsifié, d'une autre opportunité ou expiré → refus, aucune insertion", async () => {
  const b = banc();
  const rapide = await b.envoyer({}, { attente: 1000 });
  assert.equal(rapide.statut, 400); assert.equal(JSON.parse(rapide.corps).erreur, "trop_rapide");
  const exactement = await b.envoyer({ email: "n1@exemple.fr" }, { attente: DELAI_MIN_MS });
  assert.equal(exactement.statut, 200, "au délai minimal : accepté");
  const t = await b.jeton();
  const corps = (t_) => ({ jeton: JETON, t: t_, nom: "Dupont", email: "x@exemple.fr", consentement: true, site_web: "" });
  horloge += 10_000;
  for (const [nom, valeur] of [["absent", undefined], ["falsifié", t.replace(/.$/, (c) => (c === "0" ? "1" : "0"))], ["texte", "n'importe quoi"], ["autre jeton", signerHorodatage(CLES.hmac, "Z".repeat(32), horloge - 20_000)],
    ["autre clé", signerHorodatage("autre-cle", JETON, horloge - 20_000)], ["futur", signerHorodatage(CLES.hmac, JETON, horloge + 60_000)]]) {
    const r = await b.appeler({ corps: corps(valeur) });
    assert.equal(r.statut, 400, nom); assert.ok(["formulaire_expire", "trop_rapide"].includes(JSON.parse(r.corps).erreur), nom);
  }
  horloge += DELAI_MAX_MS + 1000;
  assert.equal(JSON.parse((await b.appeler({ corps: corps(t) })).corps).erreur, "formulaire_expire", "expiré");
  assert.equal(b.depot.lignes.length, 1, "seul l'envoi au délai minimal est enregistré");
});

test("13. consentement : obligatoire et strictement vrai ; refus listé par nom de champ seulement, sans écho de la saisie", async () => {
  for (const [nom, c] of [["absent", undefined], ["false", false], ["texte", "true"], ["un", 1], ["oui", "oui"]]) {
    const b = banc();
    const r = await b.envoyer({ consentement: c, nom: SENTINELLE });
    assert.equal(r.statut, 400, nom);
    const j = JSON.parse(r.corps);
    assert.equal(j.erreur, "invalide"); assert.deepEqual(j.champs, ["consentement"]);
    assert.equal(r.corps.includes(SENTINELLE), false, "rien de ce que le visiteur a saisi n'est renvoyé");
    assert.equal(b.depot.lignes.length, 0, nom);
  }
});

// Tâche 3j réseaux (demande de Matthieu) : l'ancienne règle « un e-mail OU un téléphone » devient
// « un e-mail ET un téléphone », avec nom et prénom obligatoires. Les cas de téléphone invalide
// n'effacent plus l'e-mail (ils l'effaçaient pour isoler le téléphone, seul contact à l'époque) :
// chaque refus est maintenant attribué à SON champ. Aucune assertion de fond retirée.
test("14. validation stricte : nom, prénom, e-mail ET téléphone, formats, longueurs, types ; aucune insertion", async () => {
  const mauvais = {
    "nom vide": { nom: "  " }, "nom trop long": { nom: "x".repeat(LIMITES.nom + 1) }, "nom objet": { nom: { a: 1 } },
    "ni e-mail ni téléphone": { email: "", telephone: "" }, "e-mail invalide": { email: "pas-un-mail" }, "e-mail à virgule": { email: "a,b@exemple.fr" }, "e-mail trop long": { email: `${"a".repeat(200)}@exemple.fr` },
    "téléphone lettres": { telephone: "abc" }, "téléphone trop court": { telephone: "12" }, "téléphone trop long": { telephone: "1".repeat(31) },
    "prénom vide": { prenom: "  " }, "e-mail absent (téléphone fourni)": { email: "" }, "téléphone absent (e-mail fourni)": { telephone: "" },
    "message trop long": { message: "m".repeat(LIMITES.message + 1) }, "budget négatif": { budget: "-5" }, "budget texte": { budget: "beaucoup" }, "budget énorme": { budget: 1e12 },
    "prénom trop long": { prenom: "p".repeat(101) }, "prénom nombre": { prenom: 12 },
  };
  for (const [nom, patch] of Object.entries(mauvais)) {
    const b = banc();
    const r = await b.envoyer({ ...patch });
    assert.equal(r.statut, 400, nom);
    assert.equal(JSON.parse(r.corps).erreur, "invalide", nom);
    assert.equal(b.depot.lignes.length, 0, nom);
  }
  const b = banc();
  assert.equal((await b.appeler({ corps: ["tableau"] })).statut, 404, "corps tableau : jeton absent donc introuvable");
  const t = await b.jeton(); horloge += 10_000;
  assert.equal((await b.appeler({ corps: { jeton: JETON, t, nom: "x".repeat(30000), consentement: true } })).statut, 404, "corps énorme : refusé comme un corps sans jeton (même 404)");
  assert.equal((await b.appeler({ corps: "pas du json{" })).statut, 404, "JSON invalide : traité comme sans jeton");
  // Valides (les 4 champs remplis) : e-mail normalisé, téléphone +33, budget avec espaces et virgule.
  // Avant la tâche 3j, « e-mail seul » et « téléphone seul » étaient acceptés ; ils sont désormais
  // refusés (l'autre champ manque) : vérifié juste après, puis acceptés une fois l'autre ajouté.
  const V = { nom: "Dupont", prenom: "Alice", email: "a@exemple.fr", telephone: "06 12 34 56 78", consentement: true };
  assert.equal(validerDemande({ ...V, email: "A@Exemple.FR " }).demande.email, "a@exemple.fr");
  assert.deepEqual(validerDemande({ nom: "Dupont", prenom: "Alice", email: "A@Exemple.FR ", consentement: true }).champs, ["telephone"], "e-mail seul : refusé, le téléphone manque");
  assert.deepEqual(validerDemande({ nom: "Dupont", prenom: "Alice", telephone: "+33 6 12 34 56 78", consentement: true }).champs, ["email"], "téléphone seul : refusé, l'e-mail manque");
  assert.equal(validerDemande({ ...V, telephone: "+33 6 12 34 56 78" }).ok, true);
  assert.equal(validerDemande({ ...V, budget: "250 000,5 €" }).demande.budget_declare, 250000.5);
  assert.equal(validerDemande({ ...V, budget: "" }).demande.budget_declare, null, "budget absent = null, pas 0");
  assert.equal(validerDemande({ ...V, message: "" }).demande.message, null, "message facultatif");
  assert.equal(validerDemande({ ...V, nom: "Dupont\u0000", message: "ligne1\r\nligne2\u0007" }).demande.message, "ligne1\nligne2");
});

test("15. limite : 3 envois par IP et par opportunité sur une heure (4e refusé), 30 par opportunité, fenêtre qui se vide", async () => {
  assert.equal(LIMITE_PAR_IP, 3); assert.equal(LIMITE_PAR_OPPORTUNITE, 30);
  const b = banc();
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await b.envoyer({ email: `n${i}@exemple.fr`, telephone: `06 00 00 00 ${String(i).padStart(2, "0")}` }, { ip: "198.51.100.1" })).statut);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  assert.equal((await b.envoyer({ email: "autre@exemple.fr", telephone: "06 00 00 01 00" }, { ip: "198.51.100.2" })).statut, 200, "une autre IP passe");
  horloge += 61 * 60 * 1000;
  assert.equal((await b.envoyer({ email: "plus-tard@exemple.fr", telephone: "06 00 00 01 01" }, { ip: "198.51.100.1" })).statut, 200, "fenêtre écoulée");
  // plafond par opportunité
  const c = banc();
  let dernier = 0;
  for (let i = 0; i < 31; i++) dernier = (await c.envoyer({ email: `p${i}@exemple.fr`, telephone: `07 00 00 00 ${String(i).padStart(2, "0")}` }, { ip: `192.0.2.${i + 1}` })).statut;
  assert.equal(dernier, 429); assert.equal(c.depot.lignes.length, 30);
  assert.equal(motifLimite({ parIp: 3, total: 3 }), "ip"); assert.equal(motifLimite({ parIp: 0, total: 30 }), "opportunite"); assert.equal(motifLimite({ parIp: 2, total: 29 }), null);
});

test("16. limite de requêtes par IP en mémoire (GET et POST) : 429 avec Retry-After", async () => {
  const b = banc({ limiteur: creerLimiteur({ max: 3, fenetreMs: 60_000, maintenant: () => horloge }) });
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await b.appeler({ methode: "GET", query: { jeton: JETON } })).statut);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  assert.equal((await b.appeler({ methode: "GET", query: { jeton: JETON } })).entetes["retry-after"], "60");
});

test("17. même 404 qu'à la lecture publique, dans tous les cas de refus (jeton inconnu, mal formé, page désactivée, non commercialisée, à actualiser, expirée…) ; rien n'est inséré", async () => {
  const variantes = {
    inconnu: { jeton: "Z".repeat(32) }, malforme: { jeton: "../../etc/passwd" }, absent: { jeton: null },
    desactivee: { modif: (e) => { e.opps[0].page_active = false; } }, non_commercialisee: { modif: (e) => { e.opps[0].statut = "reservee"; } },
    a_actualiser: { modif: (e) => { e.opps[0].a_actualiser = true; } }, ecarts: { modif: (e) => { e.opps[0].ecarts = [{ champ: "travaux" }]; } },
    expiree: { modif: (e) => { e.versions[0].valide_jusquau = "2026-11-30"; } }, non_validee: { modif: (e) => { e.versions[0].validee_le = null; } },
    sans_version: { modif: (e) => { e.opps[0].version_courante_id = null; } }, colonne_vide: { modif: (e) => { e.versions[0].donnees_publiques = {}; } },
  };
  const vues = new Set();
  for (const [nom, v] of Object.entries(variantes)) {
    const etat = etatInitial(); v.modif?.(etat);
    const jetonUrl = "jeton" in v ? v.jeton : JETON;
    const b = banc({ etat });
    const get = await b.appeler({ methode: "GET", query: { jeton: jetonUrl } });
    const t = signerHorodatage(CLES.hmac, jetonUrl || "", horloge - 60_000);
    const post = await b.appeler({ corps: { jeton: jetonUrl, t, nom: "Dupont", email: "a@exemple.fr", consentement: true, site_web: "robot" } });
    // La lecture publique d'origine donne la même réponse.
    const lecture = fausseReponse();
    await creerHandlerLecture({ configure: true, admin: () => fausseBase(etat), limiteur: creerLimiteur({ max: 100 }), maintenant, chargerApp: async () => null })({ method: "GET", query: { jeton: jetonUrl }, headers: { "x-real-ip": "203.0.113.7" } }, lecture);
    for (const r of [get, post]) {
      assert.equal(r.statut, 404, nom);
      assert.equal(r.corps, lecture.r.corps, `${nom} : même corps que la lecture publique`);
      assert.deepEqual(r.entetes, lecture.r.entetes, `${nom} : mêmes en-têtes que la lecture publique`);
      vues.add(JSON.stringify([r.statut, r.entetes, r.corps]));
    }
    assert.equal(b.depot.lignes.length, 0, nom);
  }
  assert.equal(vues.size, 1, "toutes les réponses de refus sont identiques");
});

test("18. aucune information sur l'existence d'une personne : doublon en attente, personne connue ou inconnue → même réponse ; pas de lecture du CRM", async () => {
  const b = banc();
  const premiere = await b.envoyer({ email: "alice@exemple.fr" }, { ip: "198.51.100.5" });
  // Tâche 3j : le téléphone est obligatoire ; le doublon par e-mail porte donc un autre numéro.
  const doublon = await b.envoyer({ email: "ALICE@exemple.fr", telephone: "07 11 22 33 44" }, { ip: "198.51.100.6" });
  const autre = await b.envoyer({ email: "bruno@exemple.fr", telephone: "0699999999" }, { ip: "198.51.100.7" });
  const memeTel = await b.envoyer({ email: "autre-adresse@exemple.fr", telephone: "06 12 34 56 78", nom: "Autre" }, { ip: "198.51.100.8" });
  for (const r of [premiere, doublon, autre, memeTel]) assert.deepEqual([r.statut, r.corps], [200, premiere.corps]);
  assert.equal(b.depot.lignes.length, 2, "le doublon (même e-mail, même téléphone normalisé) n'ajoute rien");
  assert.equal(estDoublonEnAttente({ email: "x@y.fr" }, [{ email: " X@Y.fr " }]), true);
  assert.equal(estDoublonEnAttente({ telephone: "+33 6 12 34 56 78" }, [{ telephone: "06 12 34 56 78" }]), true);
  assert.equal(estDoublonEnAttente({ email: "x@y.fr" }, [{ email: "z@y.fr" }]), false);
  for (const f of ["api/_lib/opportuniteInteretRoute.js", "api/_lib/opportuniteInteret.js"]) {
    const src = lire(f).replace(/\/\/[^\n]*/g, "");
    assert.equal(/invest_prospects|invest_clients|invest_opportunite_interets|select\(\s*["'`]\*/.test(src), false, `${f} : ni CRM, ni select(*)`);
  }
});

test("19. méthode, configuration et base en échec : 405, 503 sans fuite ; la notification qui échoue ne casse pas l'envoi", async () => {
  const b = banc();
  assert.equal((await b.appeler({ methode: "PUT" })).statut, 405);
  assert.equal((await b.appeler({ methode: "DELETE" })).statut, 405);
  assert.equal((await banc({ configure: false }).appeler({ methode: "GET", query: { jeton: JETON } })).statut, 503);
  const faux = creerHandler({ configure: true, cles: CLES, admin: () => ({ from: () => ({ select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: null, error: { message: "boom " + SENTINELLE } }; } }) }), depot: () => depotMemoire(), limiteur: creerLimiteur(), maintenant });
  const res = fausseReponse(); await faux({ method: "GET", query: { jeton: JETON, formulaire: "1" }, headers: {} }, res);
  assert.equal(res.r.statut, 503); assert.equal(res.r.corps.includes(SENTINELLE), false);
  const c = banc(); c.depot.echecInsert = true;
  const r = await c.envoyer(); assert.equal(r.statut, 503); assert.equal(r.corps.includes("boom"), false);
  const d = banc(); d.depot.echecLecture = true;
  assert.equal((await d.envoyer()).statut, 503, "la limite ne peut pas être vérifiée : on refuse plutôt que d'accepter sans limite");
  const e = banc(); e.depot.echecNotif = true;
  const ok = await e.envoyer(); assert.equal(ok.statut, 200); assert.equal(e.depot.lignes.length, 1);
});

test("20. notification interne (la cloche) : écrite côté serveur pour le consultant, sans aucune donnée du visiteur ; sans consultant, rien ; échec silencieux", async () => {
  const journal = []; const etat = { opp: { reference: "OPP-2026-0042", consultant_id: "u1" }, user: { nom: "Camille Fictive", email: "camille@exemple.test" }, echec: false };
  const admin = { from: (t) => {
    const q = { select: () => q, eq: () => q,
      maybeSingle: async () => ({ data: t === "invest_opportunites" ? etat.opp : etat.user, error: null }),
      insert: async (l) => { journal.push({ t, l }); return { error: etat.echec ? { message: "boom" } : null }; } };
    return q;
  } };
  const depot = creerDepot(admin);
  assert.equal(await depot.notifier(OPP_ID), true);
  assert.equal(journal.length, 1); assert.equal(journal[0].t, "invest_action_notifications");
  assert.equal(journal[0].l.recipient, "Camille Fictive");
  assert.match(journal[0].l.message, /OPP-2026-0042/);
  assert.equal(JSON.stringify(journal[0].l).includes("Dupont"), false);
  etat.opp = { reference: "X", consultant_id: null }; journal.length = 0;
  assert.equal(await depot.notifier(OPP_ID), false); assert.equal(journal.length, 0, "sans consultant : seul l'affichage dans l'application");
  etat.opp = { reference: "X", consultant_id: "u1" }; etat.echec = true;
  assert.equal(await depot.notifier(OPP_ID), false);
  // Notification d'origine : même table, mêmes colonnes que src/Invest/notifications.jsx
  const origine = lire("src/Invest/notifications.jsx");
  for (const col of ["recipient", "title", "message", "linked_entity_type", "priority", "status", "source_module", "created_by"]) assert.ok(origine.includes(col), col);
});

test("21. limite Vercel : aucune fonction ajoutée (le formulaire est branché par méthode HTTP dans opportunite-publique.js) ; variables d'environnement nommées", () => {
  const fonctions = readdirSync(new URL("../api", import.meta.url)).filter((f) => !f.startsWith("_") && /\.(js|mjs|cjs|ts)$/.test(f));
  assert.equal(fonctions.length, 11, `${fonctions.length} fonctions : ${fonctions.join(", ")} (une place doit rester libre sur les 12 du plan)`);
  assert.ok(!fonctions.includes("opportunite-interet.js"));
  const route = lire("api/_lib/opportuniteInteretRoute.js");
  assert.match(route, /OPPORTUNITE_HMAC_SECRET/); assert.match(route, /OPPORTUNITE_IP_SEL/);
  assert.match(lire("api/opportunite-publique.js"), /creerGestionnaireInteret/);
});

// ═══ 3. Application collaborateurs : « Rapprocher » et « Ignorer » ══════════
const OPP = { id: "o1", reference: "OPP-2026-0001", version_courante_id: "v1" };
const D = (extra = {}) => ({ id: "d1", opportunite_id: "o1", nom: "Dupont", prenom: "Alice", email: "alice@exemple.fr", telephone: "06 12 34 56 78", message: "Je veux le dossier", budget_declare: 250000, statut: "nouvelle", created_at: "2026-11-30T09:15:00Z", ...extra });
const P = (id, nom, prenom, email, telephone) => ({ id, nom, prenom, email, telephone, is_deleted: false });
function fauxSupabase({ prospects = [], clients = [], demandes = [D()], echecLecture = false, echecMaj = false } = {}) {
  const tables = { invest_prospects: [...prospects], invest_clients: [...clients], invest_opportunite_interets: [], invest_prospect_actions: [], invest_notes: [], invest_opportunite_demandes: [...demandes] };
  let n = 0;
  const from = (t) => {
    const etat = { filtres: [], op: "select", ligne: null, patch: null };
    const match = (r) => etat.filtres.every(([c, v]) => r[c] === v);
    const q = {
      select: () => q, order: () => q, in: () => q, eq: (c, v) => { etat.filtres.push([c, v]); return q; },
      insert: (l) => { etat.op = "insert"; etat.ligne = { id: `n${++n}`, ...l }; return q; },
      update: (p) => { etat.op = "update"; etat.patch = p; return q; },
      range: async () => (echecLecture ? { error: { message: "lecture impossible" } } : { data: tables[t].filter(match) }),
      maybeSingle: async () => ({ data: tables[t].find(match) || null }),
      single: async () => {
        if (etat.op === "insert") {
          if (t === "invest_opportunite_interets" && tables[t].some((r) => r.opportunite_id === etat.ligne.opportunite_id && ((r.prospect_id && r.prospect_id === etat.ligne.prospect_id) || (r.client_id && r.client_id === etat.ligne.client_id)))) return { error: { message: "duplicate key value violates unique constraint" } };
          tables[t].push(etat.ligne); return { data: etat.ligne };
        }
        return { data: tables[t].find(match) };
      },
      then: (ok, ko) => {
        if (etat.op === "insert") tables[t].push(etat.ligne);
        if (etat.op === "update") {
          if (echecMaj) return Promise.resolve({ error: { message: "mise à jour refusée" } }).then(ok, ko);
          const lignes = tables[t].filter(match); lignes.forEach((r) => Object.assign(r, etat.patch));
          return Promise.resolve({ data: lignes.map((r) => ({ id: r.id })), error: null }).then(ok, ko);
        }
        return Promise.resolve({ error: null }).then(ok, ko);
      },
    };
    return q;
  };
  return { from, tables };
}
const UTIL = { id: "u1", nom: "Consultant Fictif" };

test("22. rapprochement : personne déjà connue (e-mail ou téléphone écrits autrement) → rattachée, AUCUN prospect créé ; intérêt canal « page » lié ; demande « rapprochée »", async () => {
  const sb = fauxSupabase({ prospects: [P("p1", "Dupont", "Alice", "ALICE@exemple.fr", "0612345678")] });
  const c = await rechercherCandidats(sb, saisieDepuisDemande(D()));
  assert.deepEqual(c.candidats.map((x) => x.id), ["p1"]);
  const r = await rapprocherDemande(sb, { opportunite: OPP, demande: D(), choix: { type: "prospect", id: "p1" }, utilisateur: UTIL, auteur: "c@exemple.fr" });
  assert.equal(r.ok, true); assert.equal(r.prospectCree, false);
  assert.equal(sb.tables.invest_prospects.length, 1, "aucun doublon");
  const i = sb.tables.invest_opportunite_interets[0];
  assert.equal(i.canal, "page"); assert.equal(i.prospect_id, "p1"); assert.equal(i.client_id, null); assert.equal(i.date_interet, "2026-11-30"); assert.equal(i.budget, 250000);
  assert.equal(sb.tables.invest_prospect_actions.length, 1, "historique CRM écrit");
  const d = sb.tables.invest_opportunite_demandes[0];
  assert.equal(d.statut, "rapprochee"); assert.equal(d.interet_id, i.id); assert.equal(d.traitee_par, "u1"); assert.ok(d.traitee_le);
});

test("23. rapprochement : « Nouvelle personne » crée UN prospect (source « Page opportunité ») ; client existant rattaché sans prospect ; rien sans le geste", async () => {
  const sb = fauxSupabase({ clients: [P("c1", "Martin", "Bruno", "bruno@exemple.fr", null)] });
  assert.equal(sb.tables.invest_prospects.length, 0, "avant le geste : le CRM est intact");
  const r = await rapprocherDemande(sb, { opportunite: OPP, demande: D(), choix: null, utilisateur: UTIL, auteur: "c@exemple.fr" });
  assert.equal(r.ok, true); assert.equal(r.prospectCree, true);
  assert.equal(sb.tables.invest_prospects.length, 1);
  assert.equal(sb.tables.invest_prospects[0].source, "Page opportunité"); assert.equal(SOURCE_PROSPECT, "Page opportunité");
  assert.equal(sb.tables.invest_prospects[0].responsable, "Consultant Fictif");
  assert.equal(sb.tables.invest_prospects[0].budget_global, 250000);
  assert.equal(sb.tables.invest_opportunite_interets[0].canal, "page");
  const s2 = fauxSupabase({ clients: [P("c1", "Martin", "Bruno", "bruno@exemple.fr", null)], demandes: [D({ id: "d2", nom: "Martin", prenom: "Bruno", email: "bruno@exemple.fr" })] });
  const r2 = await rapprocherDemande(s2, { opportunite: OPP, demande: s2.tables.invest_opportunite_demandes[0], choix: { type: "client", id: "c1" }, utilisateur: UTIL, auteur: "c@exemple.fr" });
  assert.equal(r2.ok, true); assert.equal(s2.tables.invest_prospects.length, 0); assert.equal(s2.tables.invest_notes.length, 1);
  assert.equal(s2.tables.invest_opportunite_interets[0].client_id, "c1");
  // source par défaut de la tâche 14 inchangée
  assert.equal(prospectDepuisSaisie({ nom: "X", canal: "linkedin" }).source, "LinkedIn");
  assert.equal(prospectDepuisSaisie({ nom: "X", canal: "page" }, { source: SOURCE_PROSPECT }).source, "Page opportunité");
});

test("24. rapprochement sans doublon : personne déjà intéressée par l'opportunité → demande reliée à l'intérêt existant, aucun second intérêt ni second historique ; une demande déjà traitée ne se retraite pas", async () => {
  const sb = fauxSupabase({ prospects: [P("p1", "Dupont", "Alice", "alice@exemple.fr", null)], demandes: [D(), D({ id: "d2", email: "alice@exemple.fr" })] });
  const a = await rapprocherDemande(sb, { opportunite: OPP, demande: sb.tables.invest_opportunite_demandes[0], choix: { type: "prospect", id: "p1" }, utilisateur: UTIL, auteur: "c@exemple.fr" });
  assert.equal(a.ok, true);
  const b = await rapprocherDemande(sb, { opportunite: OPP, demande: sb.tables.invest_opportunite_demandes[1], choix: { type: "prospect", id: "p1" }, utilisateur: UTIL, auteur: "c@exemple.fr" });
  assert.equal(b.ok, true); assert.equal(b.dejaInteresse, true);
  assert.equal(sb.tables.invest_opportunite_interets.length, 1, "un seul intérêt");
  assert.equal(sb.tables.invest_prospect_actions.length, 1, "un seul historique");
  assert.equal(sb.tables.invest_opportunite_demandes[1].interet_id, sb.tables.invest_opportunite_interets[0].id);
  const c = await rapprocherDemande(sb, { opportunite: OPP, demande: sb.tables.invest_opportunite_demandes[0], choix: { type: "prospect", id: "p1" }, utilisateur: UTIL, auteur: "c@exemple.fr" });
  assert.equal(c.ok, true, "l'intérêt existe : on le relie, rien n'est dupliqué");
  assert.equal(sb.tables.invest_opportunite_interets.length, 1);
});

test("25. « Ignorer » : statut ignorée, rien dans le CRM ; lecture des doublons en échec = rien créé ; mise à jour refusée = signalée", async () => {
  const sb = fauxSupabase();
  const r = await ignorerDemande(sb, { demande: D(), utilisateur: UTIL });
  assert.equal(r.ok, true);
  assert.equal(sb.tables.invest_opportunite_demandes[0].statut, "ignoree"); assert.equal(sb.tables.invest_opportunite_demandes[0].interet_id, null);
  for (const t of ["invest_prospects", "invest_clients", "invest_opportunite_interets", "invest_prospect_actions", "invest_notes"]) assert.equal(sb.tables[t].length, 0, t);
  assert.equal((await ignorerDemande(sb, { demande: D(), utilisateur: UTIL })).ok, false, "déjà traitée");
  const ko = await rechercherCandidats(fauxSupabase({ echecLecture: true }), saisieDepuisDemande(D()));
  assert.equal(ko.ok, false); assert.deepEqual(ko.candidats, []);
  const refus = fauxSupabase({ echecMaj: true });
  assert.equal((await ignorerDemande(refus, { demande: D(), utilisateur: UTIL })).ok, false);
});

test("26. règles pures : traitement, compteur (null = « — », jamais un faux zéro), saisie du rapprochement, objets préremplis, user-agent", () => {
  assert.equal(miseAJourTraitement({ statut: "rapprochee", interetId: null, maintenant: "x" }).ok, false, "rapprochement sans intérêt refusé");
  assert.deepEqual(miseAJourTraitement({ statut: "ignoree", interetId: "i1", utilisateurId: "u1", maintenant: "t" }).champs, { statut: "ignoree", interet_id: null, traitee_par: "u1", traitee_le: "t" });
  assert.equal(miseAJourTraitement({ statut: "nouvelle", maintenant: "t" }).ok, false);
  const m = compterDemandesNouvelles([{ opportunite_id: "a", statut: "nouvelle" }, { opportunite_id: "a", statut: "nouvelle" }, { opportunite_id: "b", statut: "nouvelle" }], ["a", "b", "c"]);
  assert.deepEqual([m.get("a"), m.get("b"), m.get("c")], [2, 1, 0]);
  assert.equal(compterDemandesNouvelles(null, ["a"]), null);
  const s = saisieDepuisDemande(D({ budget_declare: null, prenom: null }));
  assert.equal(s.canal, "page"); assert.equal(s.budget, null); assert.equal(s.prenom === "", true);
  assert.equal(userAgentCourt(undefined), null);
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  for (const [cle, texte] of Object.entries(OBJETS_DEMANDE)) if (texte) assert.ok(page.includes(texte), `objet « ${cle} » prérempli sur la page`);
  assert.deepEqual(chercherCandidats({ nom: "Dupont", prenom: "Alice", email: "a@exemple.fr" }, { prospects: [P("p", "Dupont", "Alice", "a@exemple.fr")] }).map((c) => c.id), ["p"]);
});

// ═══ Tâche 3j réseaux : nom, prénom, e-mail ET téléphone obligatoires ; ville = secteur affichés une fois ═══
// Exemples issus des tests, données fictives (aucune donnée réelle).
const COMPLET = { nom: "Dupont", prenom: "Alice", email: "alice@exemple.fr", telephone: "06 12 34 56 78", consentement: true };

test("3j-a. chacun des 4 champs manquant → refus sur la page (même fonction) ET au serveur (400, message, rien d'écrit)", async () => {
  for (const k of ["nom", "prenom", "email", "telephone"]) {
    for (const vide of ["", "   ", undefined]) {
      const page = validerDemande({ ...COMPLET, [k]: vide });
      assert.equal(page.ok, false, `page : ${k} ${JSON.stringify(vide)}`);
      assert.deepEqual(page.champs, [k], `page : seul ${k} est en cause`);
      assert.equal(page.messages[k], MESSAGES_CHAMPS[k].manquant);
    }
    const b = banc();
    const r = await b.envoyer({ [k]: "", nom: k === "nom" ? "" : SENTINELLE });
    assert.equal(r.statut, 400, `serveur : ${k}`);
    const j = JSON.parse(r.corps);
    assert.equal(j.erreur, "invalide"); assert.deepEqual(j.champs, [k]);
    assert.equal(j.messages[k], MESSAGES_CHAMPS[k].manquant, `message sous le champ ${k}`);
    assert.equal(j.message, `Pour envoyer votre demande, merci de compléter ou corriger : ${LIBELLES_CHAMPS[k]}.`);
    assert.equal(r.corps.includes(SENTINELLE), false, "aucun écho de la saisie");
    assert.equal(b.depot.lignes.length, 0, `serveur : rien d'écrit sans ${k}`);
    assert.equal(b.depot.notifs, 0);
  }
  // Tout vide : les 4 champs et la case, dans l'ordre du formulaire.
  assert.deepEqual(validerDemande({}).champs, ["nom", "prenom", "email", "telephone", "consentement"]);
  assert.equal(resumeErreurs(["consentement"]), "Merci de cocher la case de consentement pour envoyer votre demande.");
  assert.equal(resumeErreurs([]), "");
  // Complet : accepté et enregistré, prénom, e-mail et téléphone conservés.
  const b = banc();
  assert.equal((await b.envoyer()).statut, 200);
  assert.deepEqual([b.depot.lignes[0].prenom, b.depot.lignes[0].email, b.depot.lignes[0].telephone], ["Alice", "alice@exemple.fr", "06 12 34 56 78"]);
});

test("3j-b. e-mail invalide et téléphone trop court refusés (page et serveur) ; numéros français et étrangers valides acceptés", async () => {
  for (const e of ["pas-un-mail", "alice@exemple", "alice@@exemple.fr", "alice exemple@exemple.fr", "alice@exemple..fr", "alice@exemple.f"]) {
    assert.equal(emailValide(e), false, e);
    assert.deepEqual(validerDemande({ ...COMPLET, email: e }).champs, ["email"], e);
  }
  for (const e of ["alice@exemple.fr", "a.b-c+d@sous.exemple.com"]) assert.equal(emailValide(e), true, e);
  const bad = ["0612", "06 12 34 56 7", "612345678", "+33 6 12 34", "+1 555", "06 12 34 56 78 9", "abc", "06-12-34-56-7a", "0044 20 7946 0958", "6+12345678"];
  for (const t of bad) {
    assert.equal(telephoneValide(t), false, t);
    const v = validerDemande({ ...COMPLET, telephone: t });
    assert.deepEqual(v.champs, ["telephone"], t);
    assert.equal(v.messages.telephone, MESSAGES_CHAMPS.telephone.format, t);
  }
  const bons = ["06 12 34 56 78", "06.12.34.56.78", "0612345678", "01 23 45 67 89", "+33 6 12 34 56 78", "+33612345678", "0033 6 12 34 56 78", "+33 (0)6 12 34 56 78",
    "+44 20 7946 0958", "+32 470 12 34 56", "+1 202 555 0143", "+41.79.123.45.67"];
  for (const t of bons) { assert.equal(telephoneValide(t), true, t); assert.equal(validerDemande({ ...COMPLET, telephone: t }).ok, true, t); }
  assert.equal(telephoneValide("+1234567"), false, "étranger : 7 chiffres, trop court");
  assert.equal(telephoneValide("+12345678"), true, "étranger : 8 chiffres");
  assert.equal(telephoneValide("+123456789012345"), true, "étranger : 15 chiffres");
  assert.equal(telephoneValide("+1234567890123456"), false, "étranger : 16 chiffres, trop long");
  // Serveur : e-mail invalide → 400 ; téléphone trop court → 400 ; numéro étranger → enregistré tel quel.
  for (const [patch, champ] of [[{ email: "pas-un-mail" }, "email"], [{ telephone: "06 12 34" }, "telephone"]]) {
    const b = banc();
    const r = await b.envoyer(patch);
    assert.equal(r.statut, 400, champ); assert.deepEqual(JSON.parse(r.corps).champs, [champ]);
    assert.equal(JSON.parse(r.corps).messages[champ], MESSAGES_CHAMPS[champ].format);
    assert.equal(b.depot.lignes.length, 0, `${champ} : rien d'écrit`);
  }
  const b = banc();
  assert.equal((await b.envoyer({ telephone: "+44 20 7946 0958" })).statut, 200, "numéro étranger valide");
  assert.equal(b.depot.lignes[0].telephone, "+44 20 7946 0958", "stockage inchangé : le numéro tel que saisi");
  // Budget et message restent facultatifs ; la case de consentement reste obligatoire.
  const c = banc();
  assert.equal((await c.envoyer({ budget: "", message: "" })).statut, 200);
  assert.equal(c.depot.lignes[0].budget_declare, null); assert.equal(c.depot.lignes[0].message, null);
  assert.deepEqual(validerDemande({ ...COMPLET, consentement: false }).champs, ["consentement"]);
});

test("3j-c. page : 4 champs marqués *, message sous chaque champ, Envoyer explique ce qui manque, ancienne consigne retirée, même validation que le serveur", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  for (const t of ['>Nom *</label>', '>Prénom *</label>', '>E-mail *</label>', '>Téléphone *</label>', "Les champs marqués * sont obligatoires.", "Budget envisagé (€, facultatif)", "Message (facultatif)"]) assert.ok(page.includes(t), t);
  assert.equal(page.includes("au moins l'un des deux"), false, "« Un e-mail ou un téléphone, au moins l'un des deux » retiré");
  assert.ok(page.includes("validerDemande(champs)"), "la page appelle la fonction du serveur");
  assert.equal(/manques\.push|!champs\.email\.trim\(\) && !champs\.telephone/.test(page), false, "plus de règle locale parallèle");
  for (const k of ["nom", "prenom", "email", "telephone", "budget", "message", "consentement"]) assert.ok(page.includes(`{sousChamp("${k}")}`), `message sous ${k}`);
  assert.ok(page.includes('id="pp-manque"') && page.includes('aria-describedby={!verif.ok ? "pp-manque" : undefined}'), "le bouton Envoyer est relié à la liste de ce qui manque");
  assert.ok(page.includes("resumeErreurs(verif.champs)"));
  // Côté serveur, le corps 400 porte les messages fabriqués par le module (jamais la saisie).
  assert.match(lire("api/_lib/opportuniteInteret.js"), /champs: v\.champs, messages: v\.messages, message: demandeMod\.resumeErreurs\(v\.champs\)/);
  // Aucune contrainte ajoutée par 3j : la table d'attente garde ses colonnes facultatives. La seule autre
  // migration de la table est celle du suivi des e-mails (tâche 3k réseaux), quatre colonnes nullable
  // sans contrainte sur les champs du formulaire (vérifiée par verif-invest-opportunites-emails-demande).
  assert.deepEqual(readdirSync(new URL("../supabase/migrations", import.meta.url)).filter((f) => /opportunite_demandes/.test(f)).sort(), ["20261201170000_invest_opportunite_demandes.sql", "20261210150000_invest_opportunite_demandes_suivi_emails.sql", "20261210233000_invest_opportunite_demandes_canal.sql"], "tâche 7 réseaux : + la colonne canal (provenance), vérifiée par verif-invest-opportunites-lien-reseau");
  assert.ok(!/\b(nom|prenom|email|telephone)\b\s+text|set not null/i.test(lire("supabase/migrations/20261210150000_invest_opportunite_demandes_suivi_emails.sql").replace(/--[^\n]*/g, "")), "3k ne touche aucun champ du formulaire");
});

test("3j-d. ville = secteur → un seul affichage (page, aperçu de lien, texte, bloc Localisation) ; ville ≠ secteur → « ville · secteur »", () => {
  assert.equal(lieuPublic("Sablé-sur-sarthe", "Sablé-sur-sarthe"), "Sablé-sur-Sarthe"); // majuscules de commune (tâche P2c réseaux)
  assert.equal(lieuPublic("Sablé-sur-Sarthe", "  sable sur SARTHE "), "Sablé-sur-Sarthe", "sans casse, accents ni espaces");
  assert.equal(lieuPublic("Exempleville", "Centre"), "Exempleville · Centre");
  assert.equal(lieuPublic("", "Centre"), "Centre"); assert.equal(lieuPublic("Exempleville", ""), "Exempleville"); assert.equal(lieuPublic(null, undefined), "");
  assert.equal(memeLieu("", ""), false, "deux vides ne sont pas « le même lieu »");
  assert.deepEqual(partiesLieu("Angers", "Angers Centre"), ["Angers", "Angers Centre"], "un secteur plus précis reste affiché");
  // Aperçu de lien (titre Open Graph)
  assert.equal(textesApercu({ titre: "Immeuble", ville: "Sablé-sur-sarthe", secteur: "Sablé-sur-sarthe" }).titre, "Immeuble — Sablé-sur-Sarthe");
  assert.equal(textesApercu({ titre: "Immeuble", ville: "Exempleville", secteur: "Centre" }).titre, "Immeuble — Exempleville · Centre");
  // Bloc Localisation de la fiche et du mémorandum
  const loc = (ville, secteur) => htmlLocalisation({ localisation: { ville, secteur } });
  assert.equal((loc("Sablé-sur-sarthe", "sablé sur sarthe").match(/Sabl/gi) || []).length, 1);
  assert.ok(loc("Exempleville", "Centre").includes("<b>Exempleville</b><span>Centre</span>"));
  // Texte de publication
  const pub = (ville, secteur) => ({ titre: "Immeuble", ville, secteur, localisation: { ville, secteur }, indicateurs: [], points_forts: [], coordonnees: {} });
  for (const f of ["whatsapp", "neutre"]) {
    assert.equal((construireTextePublication(pub("Sablé-sur-sarthe", "Sablé-sur-Sarthe"), { format: f }).match(/Sabl/gi) || []).length, 1, f);
    assert.ok(construireTextePublication(pub("Exempleville", "Centre"), { format: f }).includes("Exempleville · Centre"), f);
  }
  // Page publique : bandeau et bloc Localisation lisent le même libellé.
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes("const lieu = lieuPublic(rep.ville, rep.secteur);"));
  assert.equal(page.includes("[rep.ville, rep.secteur]"), false, "plus d'assemblage parallèle");
  for (const f of ["src/Invest/opportunites/pagePublique.mjs", "src/Invest/opportunites/supports/textePublication.mjs", "src/Invest/opportunites/supports/commun.mjs"]) {
    assert.match(lire(f), /from "\.\/(supports\/)?lieuPublic\.mjs"/, `${f} : règle partagée`);
  }
  assert.equal([...lire("src/Invest/opportunites/supports/lieuPublic.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "lieuPublic.mjs n'importe rien");
  assert.equal(lire("src/Invest/opportunites/supports/lieuPublic.js").trim(), 'export * from "./lieuPublic.mjs";');
});

test("27. branchements : page publique (formulaire, deux boutons, piège caché, consentement), détail, compteur de la liste, journal, workflow, aucune notification vers l'extérieur", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  const imports = [...page.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  // Tâche 3h réseaux : + le module pur de la carte du conseiller (liens WhatsApp, rendez-vous, photo revérifiés côté page).
  // Tâche 3j réseaux : + le libellé du lieu (ville · secteur) et la validation du formulaire, la MÊME que le serveur.
  // Tâche P2 réseaux : + le module pur de la nature des visuels (mention « Visuel de projection, non contractuel »).
  assert.deepEqual(imports, ["react", "../Invest/logoGroupe.js", "../Invest/opportunites/supports/carteVille.js", "../Invest/opportunites/supports/carteConseiller.js", "../Invest/opportunites/supports/lieuPublic.js", "../Invest/opportunites/demandePublique.js", "../Invest/opportunites/natureVisuel.js", "./ConseillerFlottant.jsx"], "la page publique n'importe que React et des modules purs (logo, carte de la ville, carte du conseiller, lieu, validation du formulaire, nature des visuels) : ni base ni bureau");
  // Tâche 3m réseaux : + la carte du conseiller flottante, qui n'importe elle aussi que React et des modules purs.
  assert.deepEqual([...lire("src/PagePublique/ConseillerFlottant.jsx").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["react", "../Invest/opportunites/supports/conseillerFlottant.js", "../Invest/logoGroupe.js"]);
  assert.deepEqual([...lire("src/Invest/opportunites/demandePublique.mjs").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["../crm/rapprochement.mjs", "./canalLien.mjs", "./canalLien.mjs"], "validation : seulement les règles pures du rapprochement et la liste fermée des provenances (tâche 7 réseaux)");
  assert.equal([...lire("src/Invest/opportunites/canalLien.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "canalLien.mjs n'importe rien");
  assert.equal([...lire("src/Invest/crm/rapprochement.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "rapprochement.mjs n'importe rien");
  assert.deepEqual([...lire("src/Invest/opportunites/supports/carteConseiller.mjs").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["../../../Portail/conseillerVue.mjs"], "carteConseiller.mjs : seulement les règles pures de l'espace client");
  // Le module de la carte (tâche 3c réseaux) reste pur : il n'importe rien (ni base, ni bureau).
  assert.deepEqual([...lire("src/Invest/opportunites/supports/carteVille.mjs").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "carteVille.mjs n'importe rien");
  assert.deepEqual([...lire("src/Invest/opportunites/supports/carteVille.js").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./carteVille.mjs", "../../cleGoogleMaps.js"], "façade : seulement le module pur et la clé partagée (tâche 3g)");
  assert.equal([...lire("src/Invest/cleGoogleMaps.js").matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "cleGoogleMaps.js n'importe rien (ni base, ni bureau)");
  for (const t of ["/api/opportunite-publique?formulaire=1", "Je suis intéressé", "Recevoir le dossier complet", "Prendre rendez-vous", "site_web", "pp-piege", 'type="checkbox"', "acces.consentement"]) assert.ok(page.includes(t), t);
  assert.ok(/setFormulaire\("dossier"\)/.test(page) && /setFormulaire\("rendez_vous"\)/.test(page), "les deux boutons ouvrent le formulaire");
  assert.ok(!/consentement\s*:\s*true/.test(page.replace(/\/\/.*$/gm, "")), "la case n'est jamais cochée d'office");
  assert.match(lire("src/Invest/opportunites/DetailOpportunite.jsx"), /<DemandesOpportunite /);
  const dem = lire("src/Invest/opportunites/DemandesOpportunite.jsx");
  for (const t of ["Demandes reçues", "Rapprocher", "Ignorer", "rechercherCandidats", "rapprocherDemande", "ignorerDemande"]) assert.ok(dem.includes(t), t);
  assert.match(lire("src/Invest/opportunites/listeSupabase.js"), /compterDemandesParOpportunite/);
  assert.match(lire("src/Invest/opportunites/Opportunites.jsx"), /Demandes à traiter/);
  assert.equal(lire("src/Invest/opportunites/demandePublique.js").trim(), 'export * from "./demandePublique.mjs";');
  const pur = lire("src/Invest/opportunites/demandePublique.mjs").replace(/\/\/[^\n]*/g, "");
  assert.ok(!/supabase|Date\.now|new Date\(\)|Math\.random|fetch\(|node:crypto/.test(pur), "module pur");
  assert.match(lire("src/Renovation/journalMaj.js"), /Invest : formulaire d'intérêt sur la page d'une opportunité/);
  assert.match(lire(".github/workflows/verify-invest-opportunites-formulaire.yml"), /verif-invest-opportunites-formulaire\.mjs/);
  // Tâche 3k réseaux : les e-mails existent désormais, mais UNIQUEMENT par le module dédié, après l'enregistrement,
  // jamais par la route HTTP /api/send-email, et la route du formulaire ne parle pas elle-même à Resend.
  const routeEtTraitement = (lire("api/_lib/opportuniteInteretRoute.js") + lire("api/_lib/opportuniteInteret.js")).replace(/\/\/[^\n]*/g, "");
  assert.ok(!/send-email|api\.resend\.com/i.test(routeEtTraitement), "aucun appel à /api/send-email ni à Resend en direct depuis la route du formulaire");
  assert.match(routeEtTraitement, /require\("\.\/opportuniteEmails"\)/, "e-mails par api/_lib/opportuniteEmails.js seulement");
  assert.ok(routeEtTraitement.indexOf("await depot.inserer(") < routeEtTraitement.indexOf("envoyerEmailsDemande({"), "la demande est enregistrée avant tout e-mail");
});

await lancer();
