#!/usr/bin/env node
// Vérifie la tâche 7 du projet « Opportunités — réseaux sociaux » : lien de la
// page publique par réseau (`/o/<jeton>?c=linkedin`…) et provenance enregistrée
// sur la demande « Je suis intéressé ».
// Partie base : migrations sur PostgreSQL en mémoire (PGlite), aucune base réelle.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm install --no-save @electric-sql/pglite   (une fois)
//   node scripts/verif-invest-opportunites-lien-reseau.mjs
//
//  1. module pur : liste fermée, mêmes identifiants et libellés que registre.mjs ;
//  2. liens par réseau (+ lien simple) ; 3. canal inconnu / absent / mal formé → « page » (page) ;
//  4. page publique : lit `c`, l'envoie avec la demande, rien d'autre ; aperçu de lien (vercel.json, og:url) ;
//  5. serveur : canal revalidé (inconnu → « page », jamais d'erreur) et enregistré ;
//  6. colonne absente (migration pas encore appliquée) : demande enregistrée quand même ;
//  7. e-mail interne « Provenance : LinkedIn » ; confirmation au prospect sans provenance ;
//  8. migration purement additive (une colonne + contrainte nommée) ; 9. base PGlite : anciennes lignes → « page » ;
// 10. retour arrière ; 11. textes par réseau avec le lien de leur réseau, Instagram et story sans lien ;
// 12. « Demandes reçues » : provenance ; 13. éditeur (lien par réseau) ; 14. journal, workflow.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { nouvelleBase, lire } from "./lib/banc-invest.mjs";
import * as canalLien from "../src/Invest/opportunites/canalLien.mjs";
import { CANAUX, LIBELLES_CANAUX } from "../src/Invest/opportunites/registre.mjs";
import { CANAUX_INTERET } from "../src/Invest/opportunites/interets.mjs";
import * as demande from "../src/Invest/opportunites/demandePublique.mjs";
import * as emails from "../src/Invest/opportunites/emailsDemande.mjs";
import * as pagePublique from "../src/Invest/opportunites/pagePublique.mjs";
import { construireTexteReseau, construireTextesReseaux, RESEAUX_TEXTE } from "../src/Invest/opportunites/supports/textesReseaux.mjs";

const require = createRequire(import.meta.url);
const { signerHorodatage, creerDepot, traiterEnvoi } = require("../api/_lib/opportuniteInteret.js");
const { lirePagePublique } = require("../api/_lib/opportunitePublique.js");

const {
  CANAL_PAGE, PARAM_CANAL, CANAUX_LIEN, CANAUX_DEMANDE, LIBELLES_CANAUX_DEMANDE, canalValide, canalDepuisRecherche,
  libelleCanalDemande, provenanceDemande, lienParCanal, liensParCanal, canalDuTexte,
} = canalLien;

const M5 = "supabase/migrations/20261130150000_invest_opportunites.sql";
const M13 = "supabase/migrations/20261130210000_invest_opportunites_registre.sql";
const M14 = "supabase/migrations/20261201150000_invest_opportunite_interets.sql";
const M18 = "supabase/migrations/20261201170000_invest_opportunite_demandes.sql";
const M3K = "supabase/migrations/20261210150000_invest_opportunite_demandes_suivi_emails.sql";
const NOM_MIGRATION = "20261210233000_invest_opportunite_demandes_canal.sql";
const MIGRATION = `supabase/migrations/${NOM_MIGRATION}`;
const RETOUR = "sql/202612_invest_opportunite_demandes_canal_rollback.sql";
const CONTRAINTE = "invest_opportunite_demandes_canal_check";
const TABLE = "invest_opportunite_demandes";
const BIEN = "33333333-3333-3333-3333-333333333333";

const cas = [];
const test = (nom, f) => cas.push([nom, f]);
const sansCommentaires = (s) => s.replace(/--[^\n]*/g, "");

// ─── Données fictives ───────────────────────────────────────────────────────
const JETON = "Abcdefgh-ijklmnop_qrstuvwx123456";
const ORIGINE = "https://planning-chantiers.vercel.app";
const LIEN = `${ORIGINE}/o/${JETON}`;
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const CLES = { hmac: "cle-hmac-fictive-de-test", sel: "sel-fictif-de-test" };
const CONSEILLER = "camille.fictive@groupe-profero.com";
const EXPEDITEUR = "Profero Invest <invest@groupe-profero.com>";
const colonne = () => ({
  titre: "Immeuble de rapport fictif", ville: "Exempleville", secteur: "Centre", strategie: "locatif", reference_bien: "PFI-9999",
  description: "Deux T2.", points_forts: ["Gare"], mentions: [], indicateurs: [], financement: [], logements: [], photos: [],
  coordonnees: { nom: "Camille Fictive", telephone: "0637350262", email: CONSEILLER, whatsapp: "33612345678", lien_rdv: "https://calendar.app.google/exempleFictif", photo: "", source: "conseiller" },
  validite: { jusquau: "2026-12-31" },
});
let horloge = Date.parse("2026-12-10T10:00:00Z");

function fausseBase(col) {
  const etat = {
    opps: [{ id: OPP_ID, page_jeton: JETON, page_active: true, statut: "en_commercialisation", a_actualiser: false, ecarts: [], version_courante_id: "v1" }],
    versions: [{ id: "v1", opportunite_id: OPP_ID, donnees_publiques: col, donnees: {}, validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31" }],
  };
  const valeur = (l, c) => { const m = c.match(/^(\w+):(\w+)->(\w+)$/); return m ? [m[1], l[m[2]]?.[m[3]]] : [c, l[c]]; };
  const table = (nom) => {
    const filtres = []; let cols = "";
    const q = {
      select(c) { cols = c; return q; }, eq(k, v) { filtres.push([k, v]); return q; },
      async maybeSingle() {
        const l = (nom === "invest_opportunites" ? etat.opps : etat.versions).filter((r) => filtres.every(([k, v]) => r[k] === v))[0];
        return l ? { data: Object.fromEntries(cols.split(",").map((c) => valeur(l, c.trim()))), error: null } : { data: null, error: null };
      },
    };
    return q;
  };
  return { from: table, storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) } };
}

function depotMemoire() {
  const d = { lignes: [] };
  d.compterRecentes = async () => ({ parIp: 0, total: 0 });
  d.enAttente = async () => [];
  d.inserer = async (l) => { d.lignes.push({ ...l }); };
  d.notifier = async () => true;
  d.contexteEmail = async () => "OPP-2026-0042";
  d.confirmationsRecentes = async () => 0;
  d.ecrireSuivi = async (id, champs) => { Object.assign(d.lignes.find((l) => l.id === id), champs); return true; };
  return d;
}
function fauxResend() {
  const appels = [];
  const f = async (url, init) => { appels.push({ url, headers: init.headers, corps: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ id: `re_${appels.length}` }) }; };
  return { f, appels };
}
const champsPar = (extra = {}) => ({ nom: "Dupont", prenom: "Alice", email: "alice@exemple.test", telephone: "06 12 34 56 78", budget: "", message: "", consentement: true, site_web: "", ...extra });

async function envoyer(extra = {}, { avecEmails = false } = {}) {
  const lecture = await lirePagePublique({ jeton: JETON, admin: fausseBase(colonne()), aujourdhui: "2026-12-10", mod: pagePublique, sansPhotos: true, avecContactInterne: true });
  assert.equal(lecture.ok, true, "lecture publique");
  const t = signerHorodatage(CLES.hmac, JETON, horloge);
  horloge += 10_000;
  const depot = depotMemoire();
  const resend = fauxResend();
  const r = await traiterEnvoi({
    corps: { jeton: JETON, t, ...champsPar(extra) }, jeton: JETON, lecture, mod: { pagePublique, demande, emails }, depot, cles: CLES,
    maintenantMs: horloge, ip: "203.0.113.7", userAgent: "Mozilla/5.0 (test)",
    emails: avecEmails ? { cle: "re_cle_fictive", expediteur: EXPEDITEUR, appUrl: "https://planning-chantiers.vercel.app", fetch: resend.f } : null,
  });
  return { r, depot, resend };
}

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur canalLien : liste fermée, mêmes identifiants et libellés que registre.mjs, « page » des intérêts, pas de TikTok", () => {
  assert.equal(CANAL_PAGE, "page"); assert.equal(PARAM_CANAL, "c");
  assert.deepEqual([...CANAUX_LIEN], ["linkedin", "facebook", "instagram", "whatsapp", "email"]);
  assert.deepEqual([...CANAUX_DEMANDE], ["page", ...CANAUX_LIEN]);
  for (const c of CANAUX_LIEN) {
    assert.ok(CANAUX.includes(c), `${c} est un canal du registre`);
    assert.equal(LIBELLES_CANAUX_DEMANDE[c], LIBELLES_CANAUX[c], `même libellé que le registre pour ${c}`);
  }
  for (const c of CANAUX_DEMANDE) assert.ok(CANAUX_INTERET.includes(c), `${c} accepté aussi pour un intérêt`);
  assert.equal(LIBELLES_CANAUX_DEMANDE.page, "Page");
  assert.equal(CANAUX_DEMANDE.includes("tiktok"), false);
  for (const id of ["linkedin", "facebook", "instagram", "whatsapp", "email"]) assert.ok(RESEAUX_TEXTE.some((r) => r.id === id), `même identifiant que le texte ${id}`);
  const src = lire("src/Invest/opportunites/canalLien.mjs").replace(/^\s*\/\/[^\n]*/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/supabase|Date\.now|new Date|Math\.random|fetch\(|window\.|document\.|process\.env|require\(/.test(src), false, "aucun accès base, horloge ni effet de bord");
  assert.equal([...src.matchAll(/^import\s|from\s+"([^"]+)"/gm)].length, 0, "n'importe rien (chargé par la page publique)");
  assert.equal(lire("src/Invest/opportunites/canalLien.js").trim(), 'export * from "./canalLien.mjs";');
});

// ─── 2. Liens par réseau ────────────────────────────────────────────────────
test("2. liens par réseau : lien simple + LinkedIn, Facebook, Instagram, WhatsApp, E-mail ; lien vide → rien", () => {
  assert.deepEqual(liensParCanal(LIEN), [
    { canal: "page", libelle: "Lien simple", lien: LIEN },
    { canal: "linkedin", libelle: "LinkedIn", lien: `${LIEN}?c=linkedin` },
    { canal: "facebook", libelle: "Facebook", lien: `${LIEN}?c=facebook` },
    { canal: "instagram", libelle: "Instagram", lien: `${LIEN}?c=instagram` },
    { canal: "whatsapp", libelle: "WhatsApp", lien: `${LIEN}?c=whatsapp` },
    { canal: "email", libelle: "E-mail", lien: `${LIEN}?c=email` },
  ]);
  assert.equal(lienParCanal(LIEN, "tiktok"), LIEN, "canal inconnu → lien simple");
  assert.equal(lienParCanal(LIEN, "page"), LIEN);
  assert.equal(lienParCanal("", "linkedin"), ""); assert.equal(lienParCanal(null, "linkedin"), "");
  assert.deepEqual(liensParCanal(""), []);
  assert.equal(lienParCanal(pagePublique.lienPublic(ORIGINE, JETON), "linkedin"), `https://planning-chantiers.vercel.app/o/${JETON}?c=linkedin`, "construit sur le lien simple existant");
});

// ─── 3. Canal côté page ─────────────────────────────────────────────────────
test("3. canal lu dans l'adresse : liste fermée ; inconnu, absent ou mal formé → « page »", () => {
  assert.equal(canalDepuisRecherche("?c=linkedin"), "linkedin");
  assert.equal(canalDepuisRecherche("?c=LinkedIn"), "linkedin", "majuscules tolérées");
  assert.equal(canalDepuisRecherche("?utm=x&c=facebook"), "facebook");
  assert.equal(canalDepuisRecherche("?c=linkedin&c=facebook"), "linkedin", "premier paramètre");
  for (const r of ["", "?", "?c=", "?c=tiktok", "?c=page", "?c=%3Cscript%3E", "?canal=linkedin", `?c=${"a".repeat(500)}`, null, undefined, 42]) assert.equal(canalDepuisRecherche(r), "page", String(r));
  for (const v of [undefined, null, "", "tiktok", " linkedin ", 1, {}, ["linkedin"], "x".repeat(40)]) assert.equal(canalValide(v), v === " linkedin " ? "linkedin" : "page", JSON.stringify(v));
});

// ─── 4. Page publique et aperçu de lien ─────────────────────────────────────
test("4. page publique : lit `c`, l'envoie avec la demande, rien d'autre ; aperçu de lien inchangé (vercel.json, og:url sans paramètre)", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes("const canalDeLUrl = () => canalDepuisRecherche(window.location.search);"));
  assert.ok(page.includes("body: JSON.stringify({ jeton, t: acces.t, ...champs, canal }),"), "canal envoyé avec la demande");
  assert.ok(page.includes("canal={canalDeLUrl()}"));
  assert.equal((page.match(/canal/g) || []).filter(Boolean).length <= 12, true, "canal n'est utilisé que pour l'envoi");
  assert.ok(page.includes('window.location.pathname.match(/^\\/o\\/([^/]+)\\/?$/)'), "le jeton reste lu dans le chemin : `?c=…` ne le change pas");
  const imports = [...page.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(imports, ["react", "../Invest/logoGroupe.js", "../Invest/opportunites/supports/carteVille.js", "../Invest/opportunites/supports/carteConseiller.js", "../Invest/opportunites/supports/lieuPublic.js", "../Invest/opportunites/demandePublique.js", "../Invest/opportunites/natureVisuel.js", "./ConseillerFlottant.jsx"], "aucun nouvel import");
  // Aperçu de lien : la réécriture ne regarde que le chemin ; Vercel ajoute la query d'origine, que la fonction ignore.
  const vercel = JSON.parse(lire("vercel.json"));
  const r = vercel.rewrites.find((x) => x.source === "/o/:jeton");
  assert.ok(r, "réécriture des robots d'aperçu toujours sur /o/:jeton");
  assert.equal(r.destination, "/api/opportunite-publique?jeton=:jeton&format=html");
  const api = lire("api/opportunite-publique.js");
  assert.equal(/query\s*&&\s*req\.query\.c\b|req\.query\.c\b|query\.canal/.test(api), false, "la lecture publique ignore `c`");
  assert.ok(api.includes("const urlPage = /^[a-z0-9.-]+(:\\d+)?$/i.test(hote) ? `https://${hote}/o/${jeton}` : \"\";"), "og:url = adresse de la page sans paramètre");
  const og = pagePublique.balisesOpenGraph({ titre: "T", ville: "V", photos: [], indicateurs: [] }, { urlPage: LIEN });
  assert.ok(og.includes(`<meta property="og:url" content="${LIEN}">`));
});

// ─── 5. Serveur ─────────────────────────────────────────────────────────────
test("5. serveur : canal revalidé (inconnu → « page », jamais d'erreur), enregistré avec la demande", async () => {
  for (const [entree, attendu] of [["linkedin", "linkedin"], ["facebook", "facebook"], ["instagram", "instagram"], ["whatsapp", "whatsapp"], ["email", "email"], ["LinkedIn", "linkedin"],
    [undefined, "page"], ["", "page"], ["tiktok", "page"], ["page", "page"], [{ $ne: 1 }, "page"], [["linkedin"], "page"], [42, "page"], ["x".repeat(5000), "page"]]) {
    const { r, depot } = await envoyer(entree === undefined ? {} : { canal: entree });
    assert.equal(r.statut, 200, `réponse 200 pour ${JSON.stringify(entree)?.slice(0, 30)}`);
    assert.equal(depot.lignes.length, 1);
    assert.equal(depot.lignes[0].canal, attendu, `canal enregistré pour ${JSON.stringify(entree)?.slice(0, 30)}`);
  }
  const v = demande.validerDemande({ ...champsPar(), canal: "tiktok" });
  assert.equal(v.ok, true, "un canal inconnu n'est jamais un refus"); assert.equal(v.demande.canal, "page");
  const refus = demande.validerDemande({ ...champsPar({ nom: "" }), canal: "linkedin" });
  assert.equal(refus.ok, false); assert.equal(refus.champs.includes("canal"), false, "aucun message sur le canal");
  // Le corps 200 ne dit rien du canal.
  const { r } = await envoyer({ canal: "linkedin" });
  assert.equal(JSON.stringify(r.corps).includes("linkedin"), false);
});

// ─── 6. Colonne absente ─────────────────────────────────────────────────────
test("6. colonne `canal` absente (migration pas encore appliquée) : demande enregistrée sans provenance ; autre refus → erreur comme avant", async () => {
  const essais = [];
  const admin = (refus) => ({ from: () => ({ insert: async (ligne) => { essais.push(ligne); return { error: refus(ligne) } } }) });
  const avertissements = []; const warn = console.warn; console.warn = (...a) => avertissements.push(a.join(" "));
  try {
    await creerDepot(admin((l) => ("canal" in l ? { message: "Could not find the 'canal' column of 'invest_opportunite_demandes' in the schema cache" } : null))).inserer({ id: "d1", nom: "X", canal: "linkedin" });
    assert.equal(essais.length, 2); assert.deepEqual(essais[1], { id: "d1", nom: "X" }, "second essai sans la colonne");
    essais.length = 0;
    await assert.rejects(creerDepot(admin(() => ({ message: "new row violates check constraint" }))).inserer({ id: "d2", canal: "page" }), /insertion impossible/);
    assert.equal(essais.length, 1, "pas de second essai pour un autre refus");
    essais.length = 0;
    await assert.rejects(creerDepot(admin(() => ({ message: "column canal: violates invest_opportunite_demandes_canal_check" }))).inserer({ id: "d3", canal: "page" }), /insertion impossible/, "contrainte en échec aussi sans la colonne → erreur");
    essais.length = 0;
    await creerDepot(admin(() => null)).inserer({ id: "d4", canal: "facebook" });
    assert.equal(essais.length, 1); assert.equal(essais[0].canal, "facebook");
  } finally { console.warn = warn; }
  assert.ok(avertissements.some((a) => /colonne canal absente/.test(a)));
});

// ─── 7. E-mails ─────────────────────────────────────────────────────────────
test("7. e-mail interne au conseiller : « Provenance : LinkedIn » ; confirmation au prospect : aucune provenance", async () => {
  const { resend } = await envoyer({ canal: "linkedin" }, { avecEmails: true });
  assert.equal(resend.appels.length, 2);
  const interne = resend.appels.find((a) => a.headers["Idempotency-Key"].endsWith("-interne")).corps;
  const conf = resend.appels.find((a) => a.headers["Idempotency-Key"].endsWith("-confirmation")).corps;
  assert.ok(interne.text.includes("Provenance : LinkedIn"), "texte");
  assert.ok(/Provenance<\/td><td[^>]*>LinkedIn</.test(interne.html), "HTML");
  for (const champ of [conf.text, conf.html, conf.subject]) {
    assert.equal(/Provenance|LinkedIn|linkedin|\?c=/.test(champ), false, "rien sur la provenance dans la confirmation");
  }
  const simple = emails.construireDemandeInterne({ reponse: colonne(), referenceOpp: "OPP-2026-0042", demande: { prenom: "A", nom: "B", email: "a@exemple.test", telephone: "0612345678" }, recueLe: "2026-12-10T10:00:00Z" });
  assert.ok(simple.text.includes("Provenance : Page"), "sans canal (demande antérieure) → « Page »");
  const c = emails.construireConfirmation({ reponse: colonne(), referenceOpp: "OPP-2026-0042", prospect: { prenom: "A", nom: "B", canal: "facebook" } });
  assert.equal(/Provenance|Facebook/.test(c.text + c.html), false);
});

// ─── 8. Migration (SQL) ─────────────────────────────────────────────────────
test("8. migration purement additive : une seule colonne `canal` + contrainte nommée, liste = module pur ; aucune policy, fonction ni droit ; plus récente", () => {
  const dossier = readdirSync(new URL("../supabase/migrations", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  assert.ok(dossier.includes(NOM_MIGRATION));
  assert.ok(NOM_MIGRATION > "20261210230000_zzz", "postérieure à la migration de la tâche 6");
  const sql = sansCommentaires(lire(MIGRATION));
  const instr = sql.split(";").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  assert.deepEqual(instr, [`alter table public.${TABLE} add column if not exists canal text not null default 'page' constraint ${CONTRAINTE} check (canal in (${CANAUX_DEMANDE.map((c) => `'${c}'`).join(", ")}))`]);
  assert.equal(/\b(policy|grant|revoke|function|security|definer|trigger|role|insert|update|delete|truncate|drop|rename|create)\b/i.test(sql), false, "rien d'autre");
  assert.equal(/tiktok/i.test(sql), false);
});

// ─── 9. Base PGlite ─────────────────────────────────────────────────────────
async function base({ avecMigration = true } = {}) {
  const db = await nouvelleBase([M5, M13, M14, M18, M3K]);
  await db.query(`insert into public.invest_biens (id, adresse) values ($1, '1 rue Test')`, [BIEN]);
  const o = (await db.query(`insert into public.invest_opportunites (bien_id, strategie) values ($1, 'locatif') returning id`, [BIEN])).rows[0].id;
  const inserer = (extra = {}) => {
    const cols = ["opportunite_id", "nom", "email", "consentement_texte", "consentement_le", ...Object.keys(extra)];
    const vals = [o, "Fictif", "fictif@exemple.test", "texte", new Date("2026-12-01T10:00:00Z").toISOString(), ...Object.values(extra)];
    return db.query(`insert into public.${TABLE} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, vals);
  };
  for (let i = 0; i < 3; i += 1) await inserer(); // demandes « existantes », avant la migration
  if (avecMigration) await db.exec(lire(MIGRATION));
  return { db, inserer };
}
const colonnes = async (db) => (await db.query(`select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by column_name`, [TABLE])).rows.map((r) => r.column_name);
const policies = async (db) => (await db.query(`select policyname, permissive, cmd, qual, with_check from pg_policies where tablename=$1 order by policyname`, [TABLE])).rows;
const contraintes = async (db) => (await db.query(`select conname, pg_get_constraintdef(oid) def from pg_constraint where conrelid = ('public.' || $1)::regclass order by conname`, [TABLE])).rows;

test("9. base (PGlite) : anciennes demandes → « page », nouveaux canaux acceptés, inconnu et vide refusés, policies inchangées, rejouable", async () => {
  const avant = await base({ avecMigration: false });
  const colsAvant = await colonnes(avant.db);
  assert.equal(colsAvant.includes("canal"), false);
  const { db, inserer } = await base();
  assert.deepEqual(await colonnes(db), [...colsAvant, "canal"].sort(), "une seule colonne ajoutée");
  assert.deepEqual((await db.query(`select canal, count(*)::int n from public.${TABLE} group by canal`)).rows, [{ canal: "page", n: 3 }], "anciennes lignes → page");
  for (const c of CANAUX_DEMANDE) {
    const id = (await inserer({ canal: c })).rows[0].id;
    assert.equal((await db.query(`select canal from public.${TABLE} where id=$1`, [id])).rows[0].canal, c);
  }
  assert.equal((await db.query(`select canal from public.${TABLE} where id=$1`, [(await inserer()).rows[0].id])).rows[0].canal, "page", "défaut");
  for (const c of ["tiktok", "LinkedIn", "", "autre"]) await assert.rejects(inserer({ canal: c }), new RegExp(CONTRAINTE), c);
  await assert.rejects(inserer({ canal: null }), /null/i, "jamais vide");
  const k = (await contraintes(db)).find((r) => r.conname === CONTRAINTE);
  assert.ok(k, "contrainte nommée");
  assert.deepEqual([...k.def.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]), [...CANAUX_DEMANDE], "liste en base = liste du module pur");
  assert.deepEqual(await policies(db), await policies(avant.db), "policies identiques (RESTRICTIVE comprise)");
  const nbPol = (await policies(db)).length;
  assert.ok((await policies(db)).some((p) => p.policyname === "profero_collaborateurs_seulement" && p.permissive === "RESTRICTIVE"), "RESTRICTIVE toujours là");
  assert.ok(nbPol >= 2);
  const defs = await contraintes(db);
  await db.exec(lire(MIGRATION));
  assert.deepEqual(await contraintes(db), defs, "rejouable, même résultat");
  assert.deepEqual((await contraintes(avant.db)).map((r) => r.conname), defs.map((r) => r.conname).filter((n) => n !== CONTRAINTE && n !== `${TABLE}_canal_not_null`), "aucune autre contrainte touchée (hors « not null » de la colonne, que PostgreSQL 18 nomme)");
});

// ─── 10. Retour arrière ─────────────────────────────────────────────────────
test("10. retour arrière : supprime la colonne (et sa contrainte), demandes conservées, schéma d'avant", async () => {
  const sql = lire(RETOUR);
  assert.ok(sql.includes(NOM_MIGRATION));
  assert.deepEqual(sansCommentaires(sql).split(";").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean), ["begin", `alter table public.${TABLE} drop column if exists canal`, "commit"]);
  const avant = await base({ avecMigration: false });
  const { db, inserer } = await base();
  await inserer({ canal: "linkedin" });
  await db.exec(sql);
  assert.deepEqual(await colonnes(db), await colonnes(avant.db));
  assert.deepEqual((await contraintes(db)).map((r) => r.conname), (await contraintes(avant.db)).map((r) => r.conname));
  assert.equal((await db.query(`select count(*)::int n from public.${TABLE}`)).rows[0].n, 4, "demandes conservées");
});

// ─── 11. Textes par réseau ──────────────────────────────────────────────────
const PUB = {
  titre: "Immeuble fictif", accroche: "Deux T2 près de la gare", ville: "Exempleville", secteur: "Centre", strategie: "Locatif", reference: "OPP-2026-0042",
  indicateurs: [{ cle: "prix", libelle: "Prix", texte: "150 000 €", nature: "estimé" }], points_forts: ["Gare", "Locataires en place"],
  coordonnees: { source: "conseiller", nom: "Camille Fictive", telephone: "0612345678", email: CONSEILLER, whatsapp: "33612345678", lien_rdv: "https://calendar.app.google/exempleFictif" },
  photos: [],
};
test("11. textes par réseau : LinkedIn, Facebook, WhatsApp, e-mail portent le lien de LEUR réseau ; Instagram et story sans lien ; sans page active : textes inchangés", () => {
  const avec = construireTextesReseaux(PUB, { reference: "OPP-2026-0042", lienPage: LIEN });
  const sans = construireTextesReseaux(PUB, { reference: "OPP-2026-0042" });
  assert.deepEqual(sans, construireTextesReseaux(PUB, { reference: "OPP-2026-0042", lienPage: "" }), "lien vide = textes de la tâche 5");
  for (const t of avec) {
    const canal = canalDuTexte(t.id);
    const autres = CANAUX_LIEN.filter((c) => c !== canal);
    if (canal) {
      assert.ok(t.texte.includes(`Voir l'opportunité : ${LIEN}?c=${canal}`), `${t.id} : lien de son réseau`);
      for (const c of autres) assert.equal(t.texte.includes(`?c=${c}`), false, `${t.id} : pas le lien ${c}`);
    } else {
      assert.equal(t.texte.includes(JETON) || t.texte.includes("/o/") || /https?:\/\//.test(t.texte), false, `${t.id} : aucun lien`);
      assert.equal(t.texte, sans.find((x) => x.id === t.id).texte, `${t.id} : inchangé`);
    }
    assert.equal(t.trop_long, false, `${t.id} sous la limite`);
  }
  assert.deepEqual(avec.filter((t) => canalDuTexte(t.id)).map((t) => t.id).sort(), ["email", "facebook", "linkedin", "whatsapp"]);
  // Données très longues : le lien n'est jamais retiré, la limite tient.
  const LONG = "motlong ".repeat(400);
  const long = { ...PUB, titre: LONG, accroche: LONG, points_forts: [LONG, LONG, LONG], indicateurs: Array.from({ length: 6 }, (_, i) => ({ cle: `k${i}`, libelle: LONG, texte: `${i} ${LONG}`, nature: LONG })) };
  for (const id of ["linkedin", "facebook", "whatsapp", "email"]) {
    const t = construireTexteReseau(long, id, { lienPage: LIEN });
    assert.ok(t.texte.includes(`${LIEN}?c=${id}`), `${id} (long) : lien gardé`);
    assert.equal(t.longueur <= t.limite && !t.trop_long, true, `${id} (long) : sous la limite`);
  }
});

// ─── 12. « Demandes reçues » ────────────────────────────────────────────────
test("12. « Demandes reçues » : provenance de chaque demande ; ancienne demande → « Page » ; colonne absente → dit « non suivie »", () => {
  assert.equal(provenanceDemande({ canal: "linkedin" }), "LinkedIn");
  assert.equal(provenanceDemande({ canal: "email" }), "E-mail");
  assert.equal(provenanceDemande({ canal: "page" }), "Page", "ancienne demande (défaut de la migration)");
  assert.equal(provenanceDemande({ canal: null }), "Page");
  assert.equal(provenanceDemande({ id: "x" }), "Page (provenance non suivie)", "colonne absente : jamais présenté comme sûr");
  for (const c of CANAUX_DEMANDE) assert.equal(libelleCanalDemande(c), LIBELLES_CANAUX_DEMANDE[c]);
  const ecran = lire("src/Invest/opportunites/DemandesOpportunite.jsx");
  assert.ok(ecran.includes("Provenance : {provenanceDemande(d)}"));
  assert.match(lire("src/Invest/opportunites/demandesSupabase.js"), /from\(TABLE\)\.select\("\*"\)\.eq\("opportunite_id"/, "colonne lue sans la nommer : absente = non suivie");
  // Tâche 9 réseaux (journal du 11/12) : le rapprochement reprend la provenance de la demande.
  assert.equal(demande.saisieDepuisDemande({ nom: "X", canal: "linkedin" }).canal, "linkedin", "rapprochement : l'intérêt garde le canal de la demande");
  assert.equal(demande.saisieDepuisDemande({ nom: "X", canal: "page" }).canal, "page");
  assert.equal(demande.saisieDepuisDemande({ nom: "X" }).canal, "page", "demande antérieure (sans canal) → « page »");
});

// ─── 13. Éditeur ────────────────────────────────────────────────────────────
test("13. éditeur : « Lien pour » (lien simple + 5 réseaux) dans la section Page publique ; textes avec le lien seulement si la page est active", () => {
  const pp = lire("src/Invest/opportunites/PagePubliqueOpportunite.jsx");
  assert.ok(pp.includes('import { liensParCanal, CANAL_PAGE } from "./canalLien.js";'));
  assert.ok(pp.includes("const liens = liensParCanal(lienSimple);"));
  assert.ok(pp.includes("<select data-lien-reseau"));
  assert.ok(pp.includes(">Copier le lien</button>"));
  assert.ok(pp.includes("const lienSimple = active ? lienPublic(window.location.origin, opp.page_jeton) : \"\";"), "aucun lien sans page active");
  const ed = lire("src/Invest/opportunites/supports/EditeurSupports.jsx");
  assert.ok(ed.includes('const lienPage = opp.page_active === true ? lienPublic(window.location.origin, opp.page_jeton) : "";'));
  assert.ok(ed.includes("construireTextesReseaux(pub, { filigrane, reference: opp.reference, hashtags, lienPage })"));
  const tr = lire("src/Invest/opportunites/supports/textesReseaux.mjs");
  assert.ok(tr.includes('import { lienParCanal, canalDuTexte } from "../canalLien.mjs";'));
  assert.equal(lire("src/access.js").includes("canal"), false, "aucun changement de droits d'accès");
});

// ─── 14. Journal, workflow ──────────────────────────────────────────────────
test("14. journal (juste après les canaux Facebook et Instagram, 10/12) ; workflow", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i6 = j.indexOf("Facebook et Instagram ajoutés aux canaux"), i7 = j.indexOf("un lien de la page publique par réseau");
  assert.ok(i6 > 0 && i7 > i6, "entrée après celle de la tâche 6");
  assert.equal(j.slice(i6, i7).split("\n  {\n").length, 2, "juste après");
  const debut = j.lastIndexOf("\n  {\n", i7);
  assert.ok(j.slice(debut, i7).includes('date: "2026-12-10"') && j.slice(debut, i7).includes('type: "nouveaute"'));
  const wf = lire(".github/workflows/verifications.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-lien-reseau.mjs"));
  assert.ok(wf.includes("@electric-sql/pglite"), "PGlite installé");
  assert.equal(/^\s*- name: [^'\s]/m.test(wf), false, "noms d'étapes entre guillemets simples");
  // Série unique « Vérifications » (regroupement, 12/12/2026) : lancée sur
  // toute demande de fusion, sans filtre de chemins — chaque fichier est donc
  // surveillé, y compris la migration, son retour arrière, src/PagePublique et api/_lib.
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
