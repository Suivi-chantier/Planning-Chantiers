#!/usr/bin/env node
// Vérifie la tâche P3 du projet « Opportunités réseaux sociaux » : essai de
// rendu « après travaux » généré par Google Gemini à partir d'une photo
// réelle intérieure.
//   1. bouton réservé à l'administrateur (admin, super_admin), refus serveur des autres rôles ;
//   2. proposé seulement sur une photo réelle, jamais sur un rendu (navigateur et serveur) ;
//   3. confirmation « photo intérieure… » obligatoire (navigateur et serveur, aucun appel sans elle) ;
//   4. coût estimé affiché avant l'envoi (relevé du 10/12/2026) ;
//   5. clé GEMINI_API_KEY absente → « Clé Gemini non configurée », aucun appel ;
//   6. clé jamais côté navigateur (dossier src) ni dans le code ;
//   7. requête Gemini construite selon la documentation relevée le 10/12/2026 ;
//   8. lecture d'une réponse (fictive) et des erreurs ; clé jamais dans un message ;
//   9. route complète (Supabase et Gemini simulés) : succès, délai dépassé, journal sans image ;
//  10. rendu gardé = visuel de projection, photo principale possible (tâche P2b) sans dispenser
//      d'une photo réelle, note `generation` ;
//  8 bis. crédit prépayé épuisé (402, « prepayment », « credits ») : message clair (tâche P2b) ;
//  11. note `generation` absente des données publiques (liste blanche) ;
//  12. prompt : même pièce, mêmes ouvertures, style, aucun texte ni personne ;
//  13. module pur, façade, aiguillage dans /api/ai (pas de nouvelle fonction Vercel), journal, workflow.
// Données : exemple issu des tests, données fictives (aucune donnée réelle,
// aucun appel réel à Gemini ni à la base).
//   node scripts/verif-invest-opportunites-rendu-ia.mjs   (après npm ci : supabase-js est chargé par la route)
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import {
  TACHE_RENDU_IA, MODELE_RENDU_IA_DEFAUT, TARIF_RENDU_IA, texteCoutRendu, LIBELLE_CONFIRMATION_RENDU, STYLES_RENDU_IA, CONSIGNE_MAX,
  MESSAGE_CLE_ABSENTE, peutGenererRendu, renduProposable, verifierDemandeRendu, construirePromptRendu, dimensionsEnvoi,
  noteGeneration, normaliserGeneration, nomFichierRendu, LIBELLE_BOUTON_RENDU_IA,
} from "../src/Invest/opportunites/renduIa.mjs";
import { construireRequeteGemini, lireReponseGemini, URL_INTERACTIONS, API_REVISION, MESSAGE_CREDIT_EPUISE, estCreditEpuise } from "../src/Invest/opportunites/renduIaGemini.mjs";
import { normaliser, ajouterPhoto, evaluerPhotoReelle, designerPrincipale } from "../src/Invest/opportunites/photosOpportunite.mjs";
import { estProjection, MENTION_PROJECTION } from "../src/Invest/opportunites/natureVisuel.mjs";
import { candidateImportee, cheminPhotoBien, nomSurPhoto } from "../src/Invest/opportunites/importPhotos.mjs";
import { simulationsDuBien, construireSource } from "../src/Invest/opportunites/sourceOpportunite.mjs";
import { preparerValidation } from "../src/Invest/opportunites/validation.mjs";
import { evaluerChecklist } from "../src/Invest/opportunites/checklist.mjs";
import { ajouterJours } from "../src/Invest/opportunites/transitions.mjs";
import { construireDonneesPubliques } from "../src/Invest/opportunites/supports/donneesPubliques.mjs";
import { reponsePublique } from "../src/Invest/opportunites/pagePublique.mjs";
import { donneesPubliquesAFiger } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";

const require = createRequire(import.meta.url);
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives ────────────────────────────────────────────────────────
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const BIEN_ID = "33333333-3333-4333-8333-333333333333";
const P1 = `${OPP_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`; // photo réelle
const R1 = `${OPP_ID}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`; // rendu importé
const G1 = `${OPP_ID}/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.jpg`; // rendu IA gardé
const CLE_FICTIVE = "CLE-FICTIVE-0123456789";
const JPEG_B64 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";
const RENDU_B64 = "/9j/RENDUFICTIFRENDUFICTIF";
const reelle = (chemin, extra = {}) => ({ chemin, principale: false, droits_verifies: true, origine: "propre", source: null, ...extra });
const rendu = (chemin, extra = {}) => ({ ...reelle(chemin, extra), nature: "projection" });
const GEN = noteGeneration({ modele: MODELE_RENDU_IA_DEFAUT, style: "bois_clair", le: "2026-12-10" });

// ─── Supabase et Gemini simulés pour la route ────────────────────────────────
function supabaseFictif({ profil = { id: "u1", email: "admin@exemple.test", nom: "Admin fictif", role: "admin", actif: true, branches: ["renovation", "invest"] }, photos = [reelle(P1, { principale: true }), rendu(R1)], jetonValide = true, rendusDuJour = 0 } = {}) {
  const journal = [];
  const requete = (table) => {
    const etat = { table, filtres: {}, head: false };
    const q = {
      select(_c, o) { if (o?.head) etat.head = true; return q; },
      eq(k, v) { etat.filtres[k] = v; return q; }, gte() { return q; },
      insert(ligne) { journal.push(ligne); etat.insert = true; return q; },
      async single() {
        if (etat.insert) return { data: { id: `job-${journal.length}` }, error: null };
        if (table === "utilisateurs") return profil ? { data: profil, error: null } : { data: null, error: { message: "absent" } };
        return { data: null, error: null };
      },
      async maybeSingle() {
        if (table === "invest_opportunites") return { data: etat.filtres.id === OPP_ID ? { id: OPP_ID, selection: { photos } } : null, error: null };
        return { data: null, error: null };
      },
      then(ok, ko) { return Promise.resolve(table === "ia_jobs" && etat.head ? { count: rendusDuJour, error: null } : { data: [], error: null }).then(ok, ko); },
    };
    return q;
  };
  return { journal, client: { from: requete, auth: { async getUser(t) { return jetonValide && t === "jeton-fictif" ? { data: { user: { id: "u1", email: profil?.email || "x@exemple.test" } }, error: null } : { data: null, error: { message: "invalide" } }; } } } };
}
const reponseGeminiOk = { id: "int-fictif", status: "completed", steps: [{ type: "user_input" }, { type: "model_output", content: [{ type: "text", text: "Voici le rendu." }, { type: "image", mime_type: "image/jpeg", data: RENDU_B64 }] }] };
function fetchFictif(reponse = { status: 200, json: reponseGeminiOk }) {
  const appels = [];
  const f = async (url, init) => {
    appels.push({ url, init });
    if (reponse === "delai") return new Promise((_, ko) => init.signal.addEventListener("abort", () => ko(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    return { status: reponse.status, json: async () => reponse.json };
  };
  return { appels, f };
}
const entreeOk = (extra = {}) => ({ opportunite_id: OPP_ID, chemin: P1, style: "sobre_locatif", consigne: "cuisine blanche", confirmation: true, image_base64: JPEG_B64, ...extra });
async function appelerRoute({ env = { GEMINI_API_KEY: CLE_FICTIVE }, sb = supabaseFictif(), fetchSim = fetchFictif(), entree = entreeOk(), jeton = "jeton-fictif", cfg = { active: true } } = {}) {
  const { creerGestionnaireRenduIa } = require("../api/_lib/renduIaRoute.js");
  const h = creerGestionnaireRenduIa({ env, creerAdmin: () => sb.client, fetch: fetchSim.f, chargerConfigIA: async () => cfg, maintenant: () => 1765360800000 });
  const res = { code: null, corps: null, status(c) { this.code = c; return this; }, json(o) { this.corps = o; return this; } };
  await h({ method: "POST", headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, body: { tache: TACHE_RENDU_IA, entree } }, res);
  return { res, sb, fetchSim };
}

// ─── 1. Admin seulement ──────────────────────────────────────────────────────
test("1. bouton réservé à l'administrateur ; refus serveur des autres rôles, sans appel", async () => {
  for (const r of ["admin", "super_admin", "Super Admin", " ADMIN "]) assert.equal(peutGenererRendu(r), true, r);
  for (const r of ["direction", "commercial", "conseiller", "agent_edl", "", null, undefined, "administrateur_fictif"]) assert.equal(peutGenererRendu(r), false, String(r));
  const photo = reelle(P1, { principale: true });
  assert.equal(renduProposable({ role: "admin", photo, modifiable: true, places: 3 }).ok, true);
  assert.equal(renduProposable({ role: "direction", photo, modifiable: true, places: 3 }).ok, false);
  const jsx = lire("src/Invest/opportunites/PhotosOpportunite.jsx");
  assert.ok(/renduProposable\(\{ role, photo: p, modifiable, places: ajout\.places \}\)\.ok && \(\s*<button[^>]*data-rendu-ia="bouton"/.test(jsx), "bouton affiché seulement si renduProposable l'accepte");
  assert.ok(jsx.includes("{LIBELLE_BOUTON_RENDU_IA}") && LIBELLE_BOUTON_RENDU_IA === "Générer un rendu après travaux (essai IA)");
  assert.ok(lire("src/Invest/opportunites/DetailOpportunite.jsx").includes("<PhotosOpportunite T={T} opp={opp} bien={bien} modifiable={textesModifiables} auteurId={profil?.id} role={profil?.role}"), "rôle transmis par l'écran détail");
  for (const role of ["direction", "commercial"]) {
    const { res, fetchSim } = await appelerRoute({ sb: supabaseFictif({ profil: { id: "u2", email: "c@exemple.test", role, actif: true, branches: ["invest"] } }) });
    assert.equal(res.code, 403, role); assert.equal(fetchSim.appels.length, 0, `${role} : aucun appel à Gemini`);
  }
  const sansBranche = await appelerRoute({ sb: supabaseFictif({ profil: { id: "u3", email: "r@exemple.test", role: "admin", actif: true, branches: ["renovation"] } }) });
  assert.equal(sansBranche.res.code, 403, "admin sans la branche Invest : refusé");
  const inactif = await appelerRoute({ sb: supabaseFictif({ profil: { id: "u4", email: "i@exemple.test", role: "admin", actif: false, branches: ["invest"] } }) });
  assert.equal(inactif.res.code, 403);
  const sansJeton = await appelerRoute({ jeton: null });
  assert.equal(sansJeton.res.code, 401); assert.equal(sansJeton.fetchSim.appels.length, 0);
  const jetonFaux = await appelerRoute({ jeton: "autre" });
  assert.equal(jetonFaux.res.code, 401);
});

// ─── 2. Photo réelle seulement ───────────────────────────────────────────────
test("2. proposé seulement sur une photo réelle de la sélection ; refus serveur d'un rendu ou d'une photo étrangère", async () => {
  assert.equal(renduProposable({ role: "admin", photo: rendu(R1), modifiable: true, places: 3 }).ok, false, "jamais sur un rendu");
  assert.equal(renduProposable({ role: "admin", photo: reelle(P1), modifiable: false, places: 3 }).ok, false, "sélection verrouillée");
  assert.equal(renduProposable({ role: "admin", photo: reelle(P1), modifiable: true, places: 0 }).ok, false, "plus de place");
  const surRendu = await appelerRoute({ entree: entreeOk({ chemin: R1 }) });
  assert.equal(surRendu.res.code, 400); assert.match(surRendu.res.corps.erreur.message, /photo réelle/); assert.equal(surRendu.fetchSim.appels.length, 0);
  const etrangere = await appelerRoute({ entree: entreeOk({ chemin: `${OPP_ID}/ffffffff-ffff-4fff-8fff-ffffffffffff.jpg` }) });
  assert.equal(etrangere.res.code, 400); assert.equal(etrangere.fetchSim.appels.length, 0);
  const autreOpp = await appelerRoute({ entree: entreeOk({ opportunite_id: "22222222-2222-4222-8222-222222222222" }) });
  assert.equal(autreOpp.res.code, 404); assert.equal(autreOpp.fetchSim.appels.length, 0);
});

// ─── 3. Confirmation obligatoire ─────────────────────────────────────────────
test("3. confirmation « photo intérieure… » obligatoire, côté navigateur et côté serveur", async () => {
  assert.equal(LIBELLE_CONFIRMATION_RENDU, "Photo intérieure, sans façade, sans personne ni plaque/adresse visible");
  for (const c of [undefined, false, "true", 1, "oui"]) assert.equal(verifierDemandeRendu({ style: "contemporain", confirmation: c }).ok, false, String(c));
  assert.equal(verifierDemandeRendu({ style: "contemporain", confirmation: true }).ok, true);
  assert.equal(verifierDemandeRendu({ style: "inconnu", confirmation: true }).ok, false, "style hors liste");
  assert.equal(verifierDemandeRendu({ style: "contemporain", confirmation: true, consigne: "x".repeat(CONSIGNE_MAX + 1) }).ok, false, "consigne trop longue");
  assert.equal(verifierDemandeRendu({ style: "contemporain", confirmation: true, exigerImage: true, image_base64: "iVBORw0KGgo=" }).ok, false, "image non JPEG refusée");
  const { res, fetchSim } = await appelerRoute({ entree: entreeOk({ confirmation: false }) });
  assert.equal(res.code, 400); assert.match(res.corps.erreur.message, /Photo intérieure/); assert.equal(fetchSim.appels.length, 0, "aucun appel sans confirmation");
  const jsx = lire("src/Invest/opportunites/RenduIaPanneau.jsx");
  assert.ok(/data-rendu-ia="confirmation" checked=\{confirmation\}/.test(jsx) && /data-rendu-ia="envoyer" disabled=\{!verif\.ok/.test(jsx), "bouton d'envoi grisé tant que la case n'est pas cochée");
  assert.ok(jsx.includes("verifierDemandeRendu({ style, consigne, confirmation })"));
});

// ─── 4. Coût affiché ─────────────────────────────────────────────────────────
test("4. coût estimé par image affiché AVANT l'envoi, avec la date du relevé", () => {
  assert.deepEqual({ ...TARIF_RENDU_IA }, { modele: "gemini-nano-banana-3", usd_par_image: 0.034, taille: "1K", releve_le: "2026-12-10", source: "tarif Google à confirmer" });
  const t = texteCoutRendu();
  for (const morceau of ["0,034 $", "par image", "1K", "gemini-nano-banana-3", "10/12/2026", "tarif Google à confirmer"]) assert.ok(t.includes(morceau), morceau);
  assert.match(texteCoutRendu({ usd_par_image: null }), /inconnu/, "tarif absent : dit, jamais 0 $");
  const jsx = lire("src/Invest/opportunites/RenduIaPanneau.jsx");
  const iCout = jsx.indexOf("{texteCoutRendu()}"), iEnvoi = jsx.indexOf('data-rendu-ia="envoyer"');
  assert.ok(iCout > 0 && iEnvoi > iCout, "coût affiché dans le panneau, avant le bouton d'envoi");
});

// ─── 5. Clé absente ──────────────────────────────────────────────────────────
test("5. clé absente → « Clé Gemini non configurée », aucun appel", async () => {
  for (const env of [{}, { GEMINI_API_KEY: "" }, { GEMINI_API_KEY: "   " }]) {
    const { res, fetchSim, sb } = await appelerRoute({ env });
    assert.equal(res.code, 503); assert.equal(res.corps.ok, false);
    assert.equal(res.corps.erreur.code, "cle_absente"); assert.equal(res.corps.erreur.message, MESSAGE_CLE_ABSENTE);
    assert.match(MESSAGE_CLE_ABSENTE, /^Clé Gemini non configurée/);
    assert.equal(fetchSim.appels.length, 0, "aucun appel");
    assert.equal(sb.journal.at(-1).statut, "echec");
  }
});

// ─── 6. Clé jamais côté navigateur ───────────────────────────────────────────
test("6. clé jamais côté navigateur ni écrite dans le code ; format Gemini jamais importé par le navigateur", () => {
  const fichiers = [];
  const parcourir = (d) => { for (const n of readdirSync(new URL(`../${d}`, import.meta.url))) { const c = `${d}/${n}`; if (statSync(new URL(`../${c}`, import.meta.url)).isDirectory()) parcourir(c); else if (/\.(m?js|jsx|ts|tsx|html)$/.test(n)) fichiers.push(c); } };
  parcourir("src");
  assert.ok(fichiers.length > 100);
  for (const f of fichiers) {
    const t = lire(f);
    // (Une clé « AIza… » existe côté navigateur pour Google Maps : clé publique distincte, restreinte au site.)
    assert.equal(/GEMINI_API_KEY|VITE_GEMINI|GEMINI_KEY/.test(t), false, `${f} : aucune clé Gemini côté navigateur`);
    if (f !== "src/Invest/opportunites/renduIaGemini.mjs") {
      assert.equal(/renduIaGemini|generativelanguage\.googleapis|x-goog-api-key/.test(sansCommentaires(t)), false, `${f} : n'appelle pas Gemini`);
    }
  }
  const route = lire("api/_lib/renduIaRoute.js");
  assert.ok(route.includes("env.GEMINI_API_KEY") && route.includes("env.GEMINI_IMAGE_MODEL"));
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(route + lire("api/ai.js")), false, "aucune clé écrite");
  assert.equal(/cle[,}]|cle:/.test(route.slice(route.indexOf("res.status(200)"))), false, "la clé n'est jamais renvoyée");
});

// ─── 7. Requête ──────────────────────────────────────────────────────────────
test("7. requête Gemini construite selon la documentation (Interactions API, 10/12/2026)", () => {
  const { url, init } = construireRequeteGemini({ cle: CLE_FICTIVE, modele: "gemini-nano-banana-3", prompt: "P", imageBase64: JPEG_B64, mimeType: "image/jpeg" });
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/interactions"); assert.equal(URL_INTERACTIONS, url);
  assert.equal(init.method, "POST");
  assert.deepEqual(init.headers, { "x-goog-api-key": CLE_FICTIVE, "Content-Type": "application/json", "Api-Revision": "2026-05-20" }); assert.equal(API_REVISION, "2026-05-20");
  assert.deepEqual(JSON.parse(init.body), {
    model: "gemini-nano-banana-3",
    input: [{ type: "text", text: "P" }, { type: "image", mime_type: "image/jpeg", data: JPEG_B64 }],
    response_format: { type: "image", mime_type: "image/jpeg", image_size: "1K" },
  });
  assert.equal(init.body.includes(CLE_FICTIVE), false, "la clé n'est que dans l'en-tête, jamais dans le corps ni l'URL");
});

// ─── 8. Réponse et erreurs ───────────────────────────────────────────────────
test("8. lecture de la réponse (fictive) et des erreurs ; clé masquée de tout message", () => {
  assert.deepEqual(lireReponseGemini(200, reponseGeminiOk), { ok: true, imageBase64: RENDU_B64, mimeType: "image/jpeg" });
  const attendus = [
    [401, { error: { message: "API key not valid" } }, "cle_refusee", /Clé Gemini refusée/],
    [403, { error: { message: "billing" } }, "cle_refusee", /facturation/],
    [429, { error: { message: "quota" } }, "quota", /Quota Gemini/],
    [500, null, "indisponible", /indisponible/],
    [400, { error: { message: "bad image" } }, "refus", /bad image/],
    [404, {}, "refus", /Modèle Gemini introuvable/],
  ];
  for (const [s, j, code, re] of attendus) { const r = lireReponseGemini(s, j); assert.equal(r.ok, false); assert.equal(r.code, code, String(s)); assert.match(r.message, re); }
  const texteSeul = lireReponseGemini(200, { steps: [{ type: "model_output", content: [{ type: "text", text: "I can't edit images with people." }] }] });
  assert.equal(texteSeul.code, "refus"); assert.match(texteSeul.message, /n'a pas produit d'image.*people/);
  assert.equal(lireReponseGemini(200, { status: "blocked", steps: [{ type: "model_output", content: [] }] }).code, "refus");
  assert.equal(lireReponseGemini(200, {}).code, "reponse_invalide");
  assert.equal(lireReponseGemini(200, null).code, "reponse_invalide");
  assert.equal(lireReponseGemini(200, { steps: [{ type: "model_output", content: [{ type: "image", data: "<script>" }] }] }).code, "reponse_invalide");
  assert.equal(lireReponseGemini(200, { error: { message: "x" } }).ok, false);
  const fuite = lireReponseGemini(401, { error: { message: `key ${CLE_FICTIVE} invalid` } }, CLE_FICTIVE);
  assert.equal(fuite.message.includes(CLE_FICTIVE), false, "clé masquée");
});

test("8 bis. crédit Gemini épuisé (402 / « prepayment » / « credits ») : message clair, sans l'adresse brute de Google (tâche P2b)", () => {
  assert.equal(MESSAGE_CREDIT_EPUISE, "Crédit Gemini épuisé : alimentez le prépaiement du projet Profero Invest App dans Google AI Studio (Clés API → Configurer le prépaiement), puis réessayez.");
  // Réponse fictive inspirée du refus de l'essai réel du 10/12/2026 (texte reformulé, données fictives).
  const urlGoogle = "https://ai.studio.example/projects/fictif/billing";
  const cas402 = [
    [402, { error: { message: `Your prepayment credits are depleted. Please go to ${urlGoogle} to manage your project and billing.` } }],
    [402, null],
    [402, {}],
    [429, { error: { message: "Prepayment credits depleted" } }],
    [400, { error: { status: "FAILED_PRECONDITION", message: "No credits left on this project" } }],
    [200, { error: { message: "prepayment credits depleted" } }],
  ];
  for (const [s, j] of cas402) {
    const r = lireReponseGemini(s, j, CLE_FICTIVE);
    assert.deepEqual(r, { ok: false, code: "credit_epuise", message: MESSAGE_CREDIT_EPUISE }, `${s} ${JSON.stringify(j)}`);
    assert.equal(/https?:|ai\.studio|example/.test(r.message), false, "jamais l'adresse brute de Google");
  }
  // Les autres refus gardent leur message (pas de faux « crédit épuisé »).
  assert.equal(estCreditEpuise(403, { error: { message: "billing" } }), false);
  assert.equal(lireReponseGemini(429, { error: { message: "quota" } }).code, "quota");
  assert.equal(lireReponseGemini(401, { error: { message: "API key not valid" } }).code, "cle_refusee");
  // La route renvoie ce message tel quel au navigateur (même chemin que les autres refus Gemini).
  const route = lire("api/_lib/renduIaRoute.js");
  assert.ok(route.includes("return echouer(http, lu.code === \"refus\" ? \"refus_gemini\" : lu.code, lu.message);"), "message transmis tel quel");
});

// ─── 9. Route complète ───────────────────────────────────────────────────────
test("9. route (Supabase et Gemini simulés) : succès, modèle configurable, délai, refus, journal sans image", async () => {
  const ok = await appelerRoute();
  assert.equal(ok.res.code, 200, JSON.stringify(ok.res.corps));
  assert.deepEqual(ok.res.corps.resultat, { image_base64: RENDU_B64, mime_type: "image/jpeg", modele: "gemini-nano-banana-3", style: "sobre_locatif" });
  assert.equal(ok.res.corps.meta.cout_usd, 0.034);
  assert.equal(ok.fetchSim.appels.length, 1);
  const corps = JSON.parse(ok.fetchSim.appels[0].init.body);
  assert.equal(corps.input[1].data, JPEG_B64); assert.equal(corps.model, "gemini-nano-banana-3");
  assert.equal(ok.fetchSim.appels[0].init.headers["x-goog-api-key"], CLE_FICTIVE);
  assert.ok(ok.fetchSim.appels[0].init.signal, "délai maximal posé");
  assert.equal(JSON.stringify(ok.res.corps).includes(CLE_FICTIVE), false, "clé jamais renvoyée");
  const job = ok.sb.journal.at(-1);
  assert.equal(job.statut, "succes"); assert.equal(job.tache, TACHE_RENDU_IA); assert.equal(job.entite_id, OPP_ID);
  assert.equal(JSON.stringify(job).includes(JPEG_B64) || JSON.stringify(job).includes(RENDU_B64), false, "aucune image dans ia_jobs");
  assert.ok(job.cout_eur > 0 && job.cout_eur < 0.05);
  const autreModele = await appelerRoute({ env: { GEMINI_API_KEY: CLE_FICTIVE, GEMINI_IMAGE_MODEL: "gemini-autre-modele" } });
  assert.equal(JSON.parse(autreModele.fetchSim.appels[0].init.body).model, "gemini-autre-modele", "GEMINI_IMAGE_MODEL respecté");
  const refus = await appelerRoute({ fetchSim: fetchFictif({ status: 200, json: { steps: [{ type: "model_output", content: [{ type: "text", text: "refused" }] }] } }) });
  assert.equal(refus.res.code, 502); assert.equal(refus.res.corps.erreur.code, "refus_gemini"); assert.match(refus.res.corps.erreur.message, /n'a pas produit d'image/);
  const quota = await appelerRoute({ fetchSim: fetchFictif({ status: 429, json: {} }) });
  assert.equal(quota.res.code, 429);
  const coupe = await appelerRoute({ cfg: { active: false } });
  assert.equal(coupe.res.code, 503); assert.equal(coupe.fetchSim.appels.length, 0, "coupe-circuit IA respecté");
  const plafond = await appelerRoute({ sb: supabaseFictif({ rendusDuJour: 20 }) });
  assert.equal(plafond.res.code, 429); assert.equal(plafond.fetchSim.appels.length, 0);
  const { DELAI_MAX_MS } = await import("../src/Invest/opportunites/renduIaGemini.mjs");
  assert.ok(DELAI_MAX_MS >= 30000 && DELAI_MAX_MS <= 60000);
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (f) => realSetTimeout(f, 5); // délai raccourci pour le contrôle
  try {
    const delai = await appelerRoute({ fetchSim: fetchFictif("delai") });
    assert.equal(delai.res.code, 504); assert.match(delai.res.corps.erreur.message, /n'a pas répondu/);
  } finally { globalThis.setTimeout = realSetTimeout; }
});

// ─── 10. Rendu gardé = visuel de projection ──────────────────────────────────
test("10. rendu gardé : visuel de projection (dossier projections/, mention), photo principale possible (P2b), note generation", () => {
  assert.deepEqual(GEN, { service: "gemini", modele: "gemini-nano-banana-3", style: "bois_clair", le: "2026-12-10" });
  for (const g of [null, {}, { ...GEN, service: "autre" }, { ...GEN, style: "x" }, { ...GEN, le: "10/12/2026" }, { ...GEN, modele: "a b" }]) assert.equal(normaliserGeneration(g), null, JSON.stringify(g));
  const nom = nomSurPhoto(nomFichierRendu("bois_clair"), "jpeg", 1765360800000);
  assert.equal(nom, "rendu-ia-bois_clair_1765360800000.jpg");
  assert.equal(cheminPhotoBien(BIEN_ID, nom, "projection"), `biens/${BIEN_ID}/projections/${nom}`, "même dossier qu'un import de projection");
  assert.equal(estProjection(candidateImportee(nom, "projection")), true);
  const avant = normaliser([reelle(P1, { principale: true })]);
  const apres = ajouterPhoto(avant, { chemin: G1, source: `fichier:projections/${nom}`, nature: "projection", generation: GEN });
  const g = apres.find((p) => p.chemin === G1);
  assert.equal(g.nature, "projection"); assert.equal(g.principale, false); assert.deepEqual(g.generation, GEN);
  const designe = designerPrincipale(apres, G1);
  assert.equal(designe.find((p) => p.chemin === G1).principale, true, "tâche P2b : un rendu IA peut être désigné photo principale");
  assert.equal(designe.find((p) => p.chemin === G1).nature, "projection", "désigné principal, il reste un visuel de projection");
  assert.equal(evaluerPhotoReelle(designe).ok, true, "rendu principal + une photo réelle : accepté");
  const seul = ajouterPhoto([], { chemin: G1, nature: "projection", generation: GEN });
  assert.equal(seul[0].principale, true, "seul dans la sélection : principal (P2b)"); assert.equal(evaluerPhotoReelle(seul).ok, false, "un rendu IA seul ne suffit pas (checklist bloquante)");
  assert.deepEqual(normaliser(apres), apres, "note conservée à la remise en ordre");
  assert.equal("generation" in ajouterPhoto([], { chemin: P1, generation: GEN })[0], false, "jamais sur une photo réelle");
  assert.deepEqual(normaliser([reelle(P1, { principale: true }), rendu(R1)]).map((p) => "generation" in p), [false, false], "sélections d'avant : identiques");
  const sup = lire("src/Invest/opportunites/renduIaSupabase.js");
  assert.ok(/importerPhotos\(supabase, \{[\s\S]*nature: NATURE_PROJECTION,[\s\S]*generation: noteGeneration\(\{ modele, style, le \}\)/.test(sup), "gardé = import d'un « Visuel de projection » (mention dessinée par copierPhoto)");
  assert.ok(lire("src/Invest/opportunites/importPhotosSupabase.js").includes("nature: natureDe(candidate), generation }"));
  const jsx = lire("src/Invest/opportunites/RenduIaPanneau.jsx");
  assert.ok(jsx.includes('data-rendu-ia="garder"') && jsx.includes('data-rendu-ia="jeter"') && jsx.includes("{MENTION_PROJECTION}"), "aperçu : garder ou jeter, mention visible");
  assert.equal(MENTION_PROJECTION, "Visuel de projection, non contractuel");
});

// ─── 11. Liste blanche publique ──────────────────────────────────────────────
test("11. note generation absente des données publiques (supports, version figée, page publique)", () => {
  const simDonnees = {
    inputs: { prixAffiche: 200000, prixNegocie: 187654, budgetTravaux: 53217, tauxNotaire: 0.08, surface: 80, honoraires: 0, enedis: 0, taxeFonciere: 1000, assurance: 300, compta: 200, provisions: 0, apport1: 30000, taux1: 3.5, duree1: 20 },
    selects: { gestionActive: true, selectedScenario: 1 }, lots: [{ type: "T2", loyer: 600 }, { type: "T2", loyer: 650 }],
  };
  const bien = { id: BIEN_ID, reference_interne: "PFI-9999", adresse: "7 impasse fictive", ville: "Exempleville", code_postal: "99999", agence: "Agence fictive", statut: "À analyser", visite_data: { simulateur_active_id: "sim1", simulateurs: [{ id: "sim1", nom: "Base", donnees: simDonnees }] } };
  const simulation = simulationsDuBien(bien)[0];
  const COMPLET = { prixFAI: "net", fraisAgence: "6000", honoraires: "5000", mobilier: "3000", raccordements: "0", fraisFinanciers: "0", vacancePct: "5", chargesNonRecuperables: "0", assuranceEmprunteurPct: "0.3" };
  const donnees = construireSource({ bien, simulation, strategie: "locatif", saisies: COMPLET }).donnees;
  const JOUR = "2026-12-10";
  const REGLAGES = { variante_fiche: "A", mentions_defaut: [], coordonnees: { nom: "Équipe fictive", telephone: "01 23 45 67 89", email: "contact@exemple.test" }, duree_validite_jours: 30 };
  const photos = normaliser([reelle(P1, { principale: true }), { ...rendu(G1), generation: GEN }]);
  assert.deepEqual(photos[1].generation, GEN);
  const opp = { id: OPP_ID, reference: "OPP-2026-9999", statut: "en_attente_validation", strategie: "locatif", titre: "Immeuble fictif", accroche: "Deux T2 fictifs", description: "Deux appartements fictifs.", points_forts: ["A", "B", "C"], risques: ["Vacance possible"], secteur_public: "Exempleville", consultant_id: "u-prep", a_actualiser: false, ecarts: [], selection: { photos } };
  const cases = [{ cle: "disponibilite_verifiee", coche: true, date: ajouterJours(JOUR, -1) }, { cle: "photos_sans_adresse", coche: true, photos: photos.map((p) => p.chemin).sort().join("|") }];
  const checklist = evaluerChecklist({ donnees, opportunite: opp, bien, manuel: cases, aujourdhui: JOUR });
  const prep = preparerValidation({ opportunite: opp, version: { id: "v1", numero: 1, donnees, preparee_par: "u-prep", validee_le: null, checklist: cases }, bien, simulation, utilisateur: { id: "u-admin", role: "admin" }, checklist, maintenant: "2026-12-10T10:00:00.000Z", reglages: REGLAGES });
  assert.equal(prep.ok, true, JSON.stringify(prep.raisons));
  assert.deepEqual(prep.version.donnees.photos[1].generation, GEN, "note figée dans la version (interne)");
  const URLS = { [P1]: "https://signe.example/1", [G1]: "https://signe.example/2" };
  const sorties = {
    donnees_publiques: prep.version.donnees_publiques,
    figees: donneesPubliquesAFiger({ opportunite: opp, version: { ...prep.version, validee_le: "2026-12-10T10:00:00.000Z" }, bien, reglages: REGLAGES }),
    supports: construireDonneesPubliques({ opportunite: opp, version: { id: "v1", numero: 1, donnees, validee_le: null }, bien, reglages: REGLAGES, urlsPhotos: URLS }),
    page: reponsePublique({ ...prep.version.donnees_publiques, photos: [{ chemin: P1, principale: true }, { chemin: G1, principale: false, projection: true, generation: GEN }] }, { urlsParChemin: URLS, opportuniteId: OPP_ID }),
  };
  for (const [nom, s] of Object.entries(sorties)) {
    const t = JSON.stringify(s);
    assert.equal(/generation|gemini|nano-banana|bois_clair/.test(t), false, `${nom} : aucune note de génération`);
  }
  assert.deepEqual(sorties.page.photos.map((p) => Object.keys(p).sort()), [["principale", "url"], ["principale", "projection", "url"]], "seul projection: true sort");
});

// ─── 12. Prompt ──────────────────────────────────────────────────────────────
test("12. prompt : même pièce et cadrage, ouvertures inchangées, style, photoréaliste, ni texte ni personne", () => {
  assert.deepEqual(STYLES_RENDU_IA.map((s) => s.libelle), ["Rénovation sobre locatif", "Chaleureux bois clair", "Contemporain"]);
  const p = construirePromptRendu({ style: "contemporain", consigne: "  cuisine\nouverte  " });
  for (const re of [/SAME room/, /same camera position, framing/, /windows, doors, load-bearing walls/, /unchanged/, /Photorealistic/, /No text/, /no logo/, /No people/, /contemporary renovation/, /cuisine ouverte$/]) assert.match(p, re);
  assert.equal(/Additional instruction/.test(construirePromptRendu({ style: "bois_clair" })), false, "sans consigne : rien d'ajouté");
  assert.deepEqual(dimensionsEnvoi(4000, 3000), { largeur: 1600, hauteur: 1200 });
  assert.deepEqual(dimensionsEnvoi(800, 600), { largeur: 800, hauteur: 600 }, "jamais d'agrandissement");
  assert.equal(dimensionsEnvoi(0, 10), null);
  assert.ok(lire("src/Invest/opportunites/renduIaSupabase.js").includes("dimensionsEnvoi(source.width, source.height)"), "photo réduite à 1600 px dans le navigateur");
});

// ─── 13. Module pur, aiguillage, journal, workflow ───────────────────────────
test("13. modules purs ; façade ; aiguillage /api/ai (aucune nouvelle fonction Vercel) ; journal ; workflow", () => {
  for (const f of ["src/Invest/opportunites/renduIa.mjs", "src/Invest/opportunites/renduIaGemini.mjs"]) {
    const mod = sansCommentaires(lire(f));
    assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\.|fetch\(|import\.meta|process\.env/.test(mod), false, `${f} : aucun accès, aucune horloge`);
  }
  assert.equal(lire("src/Invest/opportunites/renduIa.js").trim().split("\n").pop(), 'export * from "./renduIa.mjs";');
  const racine = readdirSync(new URL("../api", import.meta.url)).filter((n) => n.endsWith(".js"));
  assert.ok(racine.length <= 12, `au plus 12 fonctions Vercel (${racine.length})`);
  assert.equal(racine.some((n) => /rendu|gemini/i.test(n)), false, "aucune nouvelle fonction : la route passe par /api/ai");
  const ai = lire("api/ai.js");
  assert.ok(ai.includes(`const TACHE_RENDU_IA = "${TACHE_RENDU_IA}";`), "même identifiant que renduIa.mjs");
  const iAig = ai.indexOf("req.body.tache === TACHE_RENDU_IA"), iAnth = ai.indexOf("!process.env.ANTHROPIC_API_KEY");
  assert.ok(iAig > 0 && iAig < iAnth, "aiguillage avant les contrôles propres à Anthropic");
  const j = lire("src/Renovation/journalMaj.js");
  const iP = j.indexOf("importer des visuels de projection"), iR = j.indexOf("essai de rendu « après travaux » généré par IA");
  assert.ok(iP > 0 && iR > iP, "entrée après celle de P2");
  assert.equal(/titre:/.test(j.slice(j.indexOf("titre:", iP) + 6, iR)), false, "juste après celle de P2");
  const entree = j.slice(j.lastIndexOf("\n  {\n", iR), j.indexOf("\n  },\n", iR));
  assert.ok(entree.includes('date: "2026-12-10"') && entree.includes('type: "nouveaute"') && entree.includes("Visuel de projection, non contractuel") && entree.includes("0,034 $"));
  assert.equal(/\.mjs|selection\.|supabase|policy|GEMINI_API_KEY/i.test(entree), false, "langage métier");
  const wf = lire(".github/workflows/verify-invest-opportunites-rendu-ia.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-rendu-ia.mjs") && wf.includes("npm ci"));
  assert.ok(/- name: '[^'\n]*'\n\s+run: node scripts\/verif-invest-opportunites-rendu-ia\.mjs/.test(wf), "nom d'étape entre guillemets simples");
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message.split("\n").slice(0, 8).join(" / ")}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
if (ko) process.exit(1);
