#!/usr/bin/env node
// Vérifie la tâche 3k du projet « Opportunités réseaux sociaux » : e-mails du
// formulaire « Je suis intéressé » (confirmation au prospect, demande interne
// au conseiller en copie à contact@groupe-profero.com), suivi visible dans
// « Demandes reçues ».
//
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Resend est SIMULÉ (faux fetch) : aucun appel réseau, aucune base.
//   node scripts/verif-invest-opportunites-emails-demande.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as emails from "../src/Invest/opportunites/emailsDemande.mjs";
import * as demande from "../src/Invest/opportunites/demandePublique.mjs";
import * as pagePublique from "../src/Invest/opportunites/pagePublique.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";

const require = createRequire(import.meta.url);
const { signerHorodatage, creerDepot, traiterEnvoi } = require("../api/_lib/opportuniteInteret.js");
const { lirePagePublique } = require("../api/_lib/opportunitePublique.js");
const { envoyerResend } = require("../api/_lib/envoiResend.js");

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── Données fictives ───────────────────────────────────────────────────────
const JETON = "Abcdefgh-ijklmnop_qrstuvwx123456";
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const CLES = { hmac: "cle-hmac-fictive-de-test", sel: "sel-fictif-de-test" };
const ADRESSE_BIEN = "12 rue Fictive des Tests";
const CONSEILLER = "camille.fictive@groupe-profero.com";
const CONTACT = "contact@groupe-profero.com";
const EXPEDITEUR = "Profero Invest <invest@groupe-profero.com>";
// Adresse de l'application : seul domaine accepté par le modèle des e-mails clients (tâche 14b).
const APP = "https://planning-chantiers.vercel.app";
const colonne = () => ({
  titre: "Immeuble de rapport fictif", ville: "Exempleville", secteur: "exempleville", strategie: "locatif", reference_bien: "PFI-9999",
  adresse: ADRESSE_BIEN, description: "Deux T2.", points_forts: ["Gare"], mentions: [], indicateurs: [], financement: [], logements: [], photos: [],
  coordonnees: { nom: "Camille Fictive", telephone: "0637350262", email: CONSEILLER, whatsapp: "33612345678", lien_rdv: "https://calendar.app.google/exempleFictif", photo: "", source: "conseiller" },
  validite: { jusquau: "2026-12-31" },
});
let horloge = Date.parse("2026-12-10T10:00:00Z");

function fausseBase(col, donnees = {}, journal = []) {
  const etat = {
    opps: [{ id: OPP_ID, page_jeton: JETON, page_active: true, statut: "en_commercialisation", a_actualiser: false, ecarts: [], version_courante_id: "v1" }],
    versions: [{ id: "v1", opportunite_id: OPP_ID, donnees_publiques: col, donnees, validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31" }],
  };
  // Colonne « alias:colonne->clé » (chemin JSON PostgREST) : valeur de la clé, sous l'alias.
  const valeur = (l, c) => { const m = c.match(/^(\w+):(\w+)->(\w+)$/); return m ? [m[1], l[m[2]]?.[m[3]]] : [c, l[c]]; };
  const table = (nom) => {
    const filtres = []; let cols = "";
    const q = {
      select(c) { cols = c; return q; }, eq(k, v) { filtres.push([k, v]); return q; },
      async maybeSingle() {
        const l = (nom === "invest_opportunites" ? etat.opps : etat.versions).filter((r) => filtres.every(([k, v]) => r[k] === v))[0];
        journal.push({ table: nom, cols });
        return l ? { data: Object.fromEntries(cols.split(",").map((c) => valeur(l, c.trim()))), error: null } : { data: null, error: null };
      },
    };
    return q;
  };
  return { from: table, storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) } };
}

function depotMemoire({ colonnesSuivi = true, echecLimite = false } = {}) {
  const d = { lignes: [], suivisRefuses: 0 };
  d.compterRecentes = async ({ opportuniteId, ipHash, depuis }) => {
    const r = d.lignes.filter((l) => l.opportunite_id === opportuniteId && Date.parse(l.consentement_le) >= Date.parse(depuis));
    return { parIp: r.filter((l) => l.ip_hash === ipHash).length, total: r.length };
  };
  d.enAttente = async (id) => d.lignes.filter((l) => l.opportunite_id === id && l.statut === "nouvelle").map((l) => ({ email: l.email, telephone: l.telephone }));
  d.inserer = async (l) => { d.lignes.push({ ...l }); };
  d.notifier = async () => true;
  d.contexteEmail = async () => "OPP-2026-0042";
  d.confirmationsRecentes = async ({ opportuniteId, email, depuis, sauf }) => {
    if (echecLimite) throw new Error("boom");
    return d.lignes.filter((l) => l.opportunite_id === opportuniteId && l.email === email && l.id !== sauf && l.confirmation_envoyee_le && Date.parse(l.confirmation_envoyee_le) >= Date.parse(depuis)).length;
  };
  d.ecrireSuivi = async (id, champs) => {
    if (!colonnesSuivi) { d.suivisRefuses++; return false; }
    Object.assign(d.lignes.find((l) => l.id === id), champs); return true;
  };
  return d;
}

/** Faux Resend : enregistre chaque appel ; `mode` = "ok" | "refus" | "exception". */
function fauxResend(mode = "ok") {
  const appels = [];
  const f = async (url, init) => {
    appels.push({ url, headers: init.headers, corps: JSON.parse(init.body) });
    if (mode === "exception") throw new Error("réseau coupé " + ADRESSE_BIEN);
    if (mode === "refus") return { ok: false, status: 500, json: async () => ({ message: "erreur interne avec texte extérieur" }) };
    return { ok: true, status: 200, json: async () => ({ id: `re_${appels.length}` }) };
  };
  return { f, appels };
}

const champsPar = (extra = {}) => ({ nom: "Dupont", prenom: "Alice", email: "alice@exemple.test", telephone: "06 12 34 56 78", budget: "250000", message: "Bonjour, mon adresse perso est 5 impasse Secrète", consentement: true, site_web: "", ...extra });

async function envoyer({ col = colonne(), depot = depotMemoire(), resend = fauxResend(), config = {}, champs = {}, sansEmails = false, donnees = {}, avecContactInterne = false } = {}) {
  const lecture = await lirePagePublique({ jeton: JETON, admin: fausseBase(col, donnees), aujourdhui: "2026-12-10", mod: pagePublique, sansPhotos: true, avecContactInterne });
  assert.equal(lecture.ok, true, "lecture publique");
  const t = signerHorodatage(CLES.hmac, JETON, horloge);
  horloge += 10_000;
  const r = await traiterEnvoi({
    corps: { jeton: JETON, t, ...champsPar(champs) }, jeton: JETON, lecture, mod: { pagePublique, demande, emails }, depot, cles: CLES,
    maintenantMs: horloge, ip: "203.0.113.7", userAgent: "Mozilla/5.0 (test)",
    emails: sansEmails ? null : { cle: "re_cle_fictive", expediteur: EXPEDITEUR, appUrl: APP, fetch: resend.f, ...config },
  });
  return { r, depot, resend };
}
const confirmationDe = (appels) => appels.find((a) => a.headers["Idempotency-Key"].endsWith("-confirmation"));
const interneDe = (appels) => appels.find((a) => a.headers["Idempotency-Key"].endsWith("-interne"));

// ─── 1. Nominal ─────────────────────────────────────────────────────────────
test("1. nominal : demande enregistrée, puis 2 envois corrects (destinataires, copie contact@, reply-to, expéditeur, objet) ; suivi écrit ; message de la page complété", async () => {
  const { r, depot, resend } = await envoyer();
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { ok: true, message: "Merci, nous revenons vers vous. Un e-mail de confirmation vous a été envoyé." });
  assert.equal(depot.lignes.length, 1);
  assert.equal(resend.appels.length, 2);
  for (const a of resend.appels) {
    assert.equal(a.url, "https://api.resend.com/emails");
    assert.equal(a.headers.Authorization, "Bearer re_cle_fictive");
    assert.equal(a.corps.from, EXPEDITEUR);
  }
  const c = confirmationDe(resend.appels), i = interneDe(resend.appels);
  assert.deepEqual(c.corps.to, ["alice@exemple.test"]); assert.equal(c.corps.cc, undefined, "pas de copie de la confirmation");
  assert.equal(c.corps.reply_to, CONSEILLER, "réponse au conseiller");
  assert.equal(c.corps.subject, "Votre demande — Immeuble de rapport fictif (réf. OPP-2026-0042)");
  assert.deepEqual(i.corps.to, [CONSEILLER]); assert.deepEqual(i.corps.cc, [CONTACT]);
  assert.equal(i.corps.reply_to, "alice@exemple.test", "réponse directe au prospect");
  const id = depot.lignes[0].id;
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(c.headers["Idempotency-Key"], `demande-${id}-confirmation`);
  const l = depot.lignes[0];
  assert.equal(l.confirmation_envoyee_le, new Date(horloge).toISOString()); assert.equal(l.confirmation_erreur, null);
  assert.equal(l.notification_envoyee_le, new Date(horloge).toISOString()); assert.equal(l.notification_erreur, null);
});

// ─── 2. Resend en échec ─────────────────────────────────────────────────────
test("2. Resend en échec (refus 500 ou réseau coupé) : demande enregistrée quand même, réponse « Merci » sans la phrase de confirmation, raisons fixes tracées", async () => {
  for (const [mode, raison] of [["refus", "refusé par le service d'envoi (code 500)"], ["exception", "service d'envoi injoignable"]]) {
    const { r, depot } = await envoyer({ resend: fauxResend(mode) });
    assert.equal(r.statut, 200, mode);
    assert.deepEqual(r.corps, { ok: true, message: demande.MESSAGE_MERCI }, mode);
    assert.equal(depot.lignes.length, 1, mode);
    const l = depot.lignes[0];
    assert.equal(l.confirmation_envoyee_le, null); assert.equal(l.confirmation_erreur, raison);
    assert.equal(l.notification_envoyee_le, null); assert.equal(l.notification_erreur, raison);
    assert.ok(!JSON.stringify(l).includes("texte extérieur") && !JSON.stringify(l).includes(ADRESSE_BIEN), "jamais le texte brut du service");
  }
  // Clé Resend absente : aucun appel, deux raisons « clé ».
  const { r, depot, resend } = await envoyer({ config: { cle: "" } });
  assert.equal(r.statut, 200); assert.equal(resend.appels.length, 0); assert.equal(depot.lignes.length, 1);
  assert.equal(depot.lignes[0].confirmation_erreur, emails.RAISONS_ENVOI.cle); assert.equal(depot.lignes[0].notification_erreur, emails.RAISONS_ENVOI.cle);
});

// ─── 3. Conseiller hors domaine ─────────────────────────────────────────────
test("3. adresse du conseiller hors @groupe-profero.com (ou piégée) : demande envoyée SEULEMENT à contact@ ; note tracée", async () => {
  for (const email of ["camille@gmail.test", "x@groupe-profero.com.pirate.test", "x@pirate-groupe-profero.com", ""]) {
    const col = colonne(); col.coordonnees.email = email || CONTACT; // sans e-mail le formulaire n'est pas proposé : on prend l'adresse générale
    if (!email) col.coordonnees.source = "general";
    const { depot, resend } = await envoyer({ col });
    const i = interneDe(resend.appels);
    assert.deepEqual(i.corps.to, [CONTACT], email); assert.equal(i.corps.cc, undefined, `${email} : contact@ une seule fois`);
    if (email) assert.equal(depot.lignes[0].notification_erreur, emails.RAISONS_ENVOI.conseillerHorsDomaine);
    assert.ok(depot.lignes[0].notification_envoyee_le);
  }
  assert.deepEqual(emails.destinatairesInternes("Camille.Fictive@Groupe-Profero.com"), { to: [CONSEILLER], cc: [CONTACT], conseillerAdresse: true });
  assert.equal(emails.adresseProfero("a@b@groupe-profero.com"), "");
});

// ─── 4. Expéditeur ──────────────────────────────────────────────────────────
test("4. RESEND_FROM absent ou hors domaine : PAS de confirmation (erreur « expéditeur non configuré »), la demande interne part quand même", async () => {
  for (const from of ["", "Profero Planning <onboarding@resend.dev>", "invest@groupe-profero.com.pirate.test", "Profero <invest@autre-domaine.test>"]) {
    const { r, depot, resend } = await envoyer({ config: { expediteur: from } });
    assert.equal(r.corps.message, demande.MESSAGE_MERCI, from);
    assert.equal(confirmationDe(resend.appels), undefined, `${from} : aucune confirmation`);
    assert.equal(depot.lignes[0].confirmation_erreur, emails.RAISONS_ENVOI.expediteur);
    assert.match(emails.RAISONS_ENVOI.expediteur, /^expéditeur non configuré/);
    const i = interneDe(resend.appels);
    assert.ok(i, `${from} : demande interne tentée`);
    assert.equal(i.corps.from, from || "Profero Invest <onboarding@resend.dev>");
  }
  assert.equal(emails.expediteurValable("invest@groupe-profero.com"), true);
  assert.equal(emails.expediteurValable("Profero Invest <invest@groupe-profero.com>"), true);
});

// ─── 5. Contenu de la confirmation ──────────────────────────────────────────
test("5. confirmation : contenu fixe (titre, références, ville une fois, carte du conseiller, lien, mention, RGPD) ; JAMAIS l'adresse du bien, ni le message, ni le budget, ni le téléphone saisis", async () => {
  const { resend } = await envoyer();
  const c = confirmationDe(resend.appels).corps;
  for (const corps of [c.html, c.text]) {
    for (const attendu of ["Immeuble de rapport fictif", "OPP-2026-0042", "PFI-9999", "Camille Fictive", "06 37 35 02 62", "https://wa.me/33612345678", "https://calendar.app.google/exempleFictif", `${APP}/o/${JETON}`, MENTION_PREVISIONNELLE, emails.phraseRgpd(CONSEILLER), "vous recontacte"]) {
      assert.ok(corps.includes(attendu.replace(/'/g, corps === c.html ? "&#39;" : "'")), `attendu : ${attendu}`);
    }
    assert.equal((corps.match(/Exempleville/gi) || []).length, 1, "ville = secteur : une seule fois");
    for (const interdit of [ADRESSE_BIEN, "impasse Secrète", "250 000", "250000", "06 12 34 56 78", "Bonjour, mon adresse"]) assert.equal(corps.includes(interdit), false, `interdit : ${interdit}`);
  }
  assert.ok(c.html.includes("Bonjour Alice Dupont"), "seuls prénom et nom repris");
  // Phrase RGPD cohérente avec le consentement du formulaire (3 ans, accès, suppression, même adresse).
  const conso = demande.texteConsentement(CONSEILLER);
  for (const morceau of ["3 ans après notre dernier contact, puis supprimées", "l'accès à", "suppression à tout moment en écrivant à " + CONSEILLER]) {
    assert.ok(conso.includes(morceau) && emails.phraseRgpd(CONSEILLER).includes(morceau), morceau);
  }
  // Coordonnées générales (repli) : pas de WhatsApp ni de rendez-vous ; e-mail général.
  const col = colonne(); col.coordonnees = { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: CONTACT, source: "general", whatsapp: "33612345678" };
  const g = emails.construireConfirmation({ reponse: pagePublique.reponsePublique(col, { opportuniteId: OPP_ID }), referenceOpp: "OPP-1", prospect: {}, lienPage: "" });
  assert.ok(!g.html.includes("wa.me") && g.html.includes("Votre conseiller vous recontacte") && g.replyTo === CONTACT);
});

// ─── 6. Demande interne et échappement ──────────────────────────────────────
test("6. demande interne complète (tous les champs, date, lien application) ; HTML échappé partout (injection dans le nom, le prénom, le message)", async () => {
  const pirate = { nom: "<script>alert(1)</script>", prenom: "\"><img src=x onerror=alert(2)>", message: "<b>gras</b>\n<a href=\"https://pirate.test\">clic</a>" };
  const { depot, resend } = await envoyer({ champs: pirate });
  assert.equal(depot.lignes.length, 1);
  const c = confirmationDe(resend.appels).corps, i = interneDe(resend.appels).corps;
  for (const html of [c.html, i.html]) {
    assert.equal(/<script|<img|onerror=alert\(2\)>|<a href="https:\/\/pirate/i.test(html), false, "aucune balise du visiteur");
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  }
  assert.ok(i.html.includes("&lt;b&gt;gras&lt;/b&gt;"), "message échappé dans la demande interne");
  assert.ok(!/[\r\n]/.test(i.subject) && !/[\r\n]/.test(c.subject), "objets sur une ligne");
  // Champs complets (exemple propre)
  const { resend: r2 } = await envoyer();
  const m = interneDe(r2.appels).corps;
  for (const attendu of ["Alice", "Dupont", "alice@exemple.test", "06 12 34 56 78", "250 000 €", "Bonjour, mon adresse perso est 5 impasse Secrète", "OPP-2026-0042", "PFI-9999", "10/12/2026 à 11:", `${APP}/`, "Demandes reçues"]) {
    assert.ok(m.html.replace(/ | /g, " ").includes(attendu), `interne : ${attendu}`);
  }
  assert.ok(!m.html.includes(ADRESSE_BIEN), "l'adresse du bien n'est jamais dans un e-mail");
});

// ─── 7. Limite 24 h ─────────────────────────────────────────────────────────
test("5b. confirmation au modèle unique des e-mails clients (tâche 14b) ; lien de page refusé par le modèle → confirmation NON envoyée, raison notée, demande interne envoyée", async () => {
  const { resend } = await envoyer();
  const c = confirmationDe(resend.appels).corps;
  assert.ok(c.html.includes("Profero <span") && c.text.startsWith("PROFERO INVEST"), "en-tête du modèle unique");
  assert.ok(c.html.includes(`href="${APP}/o/${JETON}"`), "bouton vers la page publique");
  const ko = await envoyer({ config: { appUrl: "https://app.exemple.test" } });
  assert.equal(ko.r.statut, 200, "la demande reste enregistrée");
  assert.equal(confirmationDe(ko.resend.appels), undefined, "aucune confirmation cassée envoyée");
  assert.ok(interneDe(ko.resend.appels), "demande interne envoyée");
  assert.equal(ko.depot.lignes[0].confirmation_erreur, emails.RAISONS_ENVOI.modele);
  assert.equal(emails.suiviEnvois(ko.depot.lignes[0]).confirmation.ton, "erreur", "visible au bureau dans « Demandes reçues »");
  // Titre très long : objet raccourci, e-mail toujours construit.
  const col = colonne(); col.titre = "T".repeat(200);
  const l = emails.construireConfirmation({ reponse: pagePublique.reponsePublique(col, { opportuniteId: OPP_ID }), referenceOpp: "OPP-1", prospect: { prenom: "P".repeat(100), nom: "N".repeat(100) }, lienPage: "" });
  assert.ok(l.subject.length <= 150 && l.subject.endsWith("(réf. OPP-1)"));
});

test("7. au plus une confirmation par adresse et par opportunité sur 24 h ; la demande interne part toujours ; limite illisible → pas d'envoi", async () => {
  const depot = depotMemoire();
  const a = await envoyer({ depot });
  assert.equal(a.r.corps.message, demande.MESSAGE_MERCI_CONFIRMATION);
  depot.lignes[0].statut = "rapprochee"; // traitée : ce n'est plus un doublon en attente
  horloge += 60 * 60 * 1000;
  const b = await envoyer({ depot });
  assert.equal(b.r.corps.message, demande.MESSAGE_MERCI, "pas de seconde confirmation");
  assert.equal(depot.lignes.length, 2, "la demande est enregistrée");
  assert.equal(confirmationDe(b.resend.appels), undefined); assert.ok(interneDe(b.resend.appels));
  assert.equal(depot.lignes[1].confirmation_erreur, emails.RAISONS_ENVOI.limite24h);
  depot.lignes[1].statut = "ignoree";
  horloge += 24 * 60 * 60 * 1000;
  const c = await envoyer({ depot });
  assert.equal(c.r.corps.message, demande.MESSAGE_MERCI_CONFIRMATION, "après 24 h, de nouveau");
  const e = await envoyer({ depot: depotMemoire({ echecLimite: true }) });
  assert.equal(confirmationDe(e.resend.appels), undefined); assert.equal(e.depot.lignes[0].confirmation_erreur, emails.RAISONS_ENVOI.limiteIllisible);
  // Doublon en attente (règle existante) : rien d'écrit, aucun e-mail.
  const d2 = depotMemoire(); await envoyer({ depot: d2 });
  const dbl = await envoyer({ depot: d2 });
  assert.equal(d2.lignes.length, 1); assert.equal(dbl.resend.appels.length, 0);
  // Aucune boucle : un seul appel par e-mail, même en échec.
  const f = await envoyer({ resend: fauxResend("refus") });
  assert.equal(f.resend.appels.length, 2);
});

test("7b. dépôt réel : limite lue sur confirmation_envoyee_le ; colonnes absentes → repli sur les demandes de la même adresse ; écriture du suivi refusée → false, sans exception", async () => {
  const appels = [];
  let colonnesAbsentes = false;
  const admin = { from: () => {
    const f = [];
    const q = { select: () => q, eq: (k, v) => { f.push(["eq", k, v]); return q; }, neq: (k, v) => { f.push(["neq", k, v]); return q; },
      gte: (k, v) => { f.push(["gte", k, v]); appels.push(f); const err = colonnesAbsentes && k === "confirmation_envoyee_le"; return Promise.resolve(err ? { error: { message: "column does not exist" } } : { count: 1, error: null }); },
      update: (champs) => ({ eq: async () => ({ error: colonnesAbsentes ? { message: "column does not exist" } : null, champs }) }) };
    return q;
  } };
  const depot = creerDepot(admin);
  assert.equal(await depot.confirmationsRecentes({ opportuniteId: OPP_ID, email: "a@b.test", depuis: "2026-12-09T10:00:00Z", sauf: "x" }), 1);
  assert.deepEqual(appels[0].at(-1), ["gte", "confirmation_envoyee_le", "2026-12-09T10:00:00Z"]);
  assert.ok(appels[0].some((x) => x[0] === "neq" && x[2] === "x") && appels[0].some((x) => x[1] === "email"));
  colonnesAbsentes = true; appels.length = 0;
  assert.equal(await depot.confirmationsRecentes({ opportuniteId: OPP_ID, email: "a@b.test", depuis: "2026-12-09T10:00:00Z", sauf: "x" }), 1);
  assert.deepEqual(appels.map((a) => a.at(-1)[1]), ["confirmation_envoyee_le", "created_at"]);
  assert.equal(await depot.ecrireSuivi("x", { confirmation_erreur: "y" }), false);
});

// ─── 8. Colonnes absentes ───────────────────────────────────────────────────
test("8. migration pas encore appliquée (écriture du suivi refusée) : la demande reste enregistrée, la réponse reste 200", async () => {
  const avert = console.warn; const traces = []; console.warn = (...a) => traces.push(a.join(" "));
  try {
    const { r, depot } = await envoyer({ depot: depotMemoire({ colonnesSuivi: false }) });
    assert.equal(r.statut, 200); assert.equal(depot.lignes.length, 1); assert.equal(depot.suivisRefuses, 1);
    assert.ok(traces.some((t) => /suivi des e-mails non écrit/.test(t)), "journalisé");
  } finally { console.warn = avert; }
  // Sans configuration d'e-mail (ancien banc de test) : comportement d'avant, rien n'est tenté.
  const s = await envoyer({ sansEmails: true });
  assert.equal(s.r.corps.message, demande.MESSAGE_MERCI); assert.equal(s.resend.appels.length, 0);
});

// ─── 9. Affichage bureau ────────────────────────────────────────────────────
test("9. « Demandes reçues » : trois états — ancienne demande (« envoi non suivi »), envoyé, échec — jamais « échec » ni « envoyé » pour une ancienne", () => {
  for (const ancienne of [{ id: "a" }, { id: "a", confirmation_envoyee_le: null, confirmation_erreur: null, notification_envoyee_le: null, notification_erreur: null }]) {
    const s = emails.suiviEnvois(ancienne);
    for (const x of [s.confirmation, s.conseiller]) {
      assert.match(x.texte, /envoi non suivi \(demande antérieure\)/); assert.equal(x.ton, "neutre");
      assert.equal(/échec|envoyée le|prévenu le/i.test(x.texte), false);
    }
  }
  const ok = emails.suiviEnvois({ confirmation_envoyee_le: "2026-12-10T10:29:00Z", notification_envoyee_le: "2026-12-10T10:29:00Z" });
  assert.equal(ok.confirmation.texte, "Confirmation envoyée le 10/12/2026 à 11:29"); assert.equal(ok.confirmation.ton, "ok");
  assert.equal(ok.conseiller.texte, `Conseiller prévenu le 10/12/2026 à 11:29 (copie ${CONTACT})`);
  const ko = emails.suiviEnvois({ confirmation_erreur: emails.RAISONS_ENVOI.expediteur, notification_erreur: emails.RAISONS_ENVOI.injoignable });
  assert.equal(ko.confirmation.texte, `Confirmation non envoyée : ${emails.RAISONS_ENVOI.expediteur}`); assert.equal(ko.confirmation.ton, "erreur");
  assert.equal(ko.conseiller.texte, `Conseiller non prévenu, échec : ${emails.RAISONS_ENVOI.injoignable}`); assert.equal(ko.conseiller.ton, "erreur");
  const note = emails.suiviEnvois({ notification_envoyee_le: "2026-12-10T10:29:00Z", notification_erreur: emails.RAISONS_ENVOI.conseillerHorsDomaine });
  assert.match(note.conseiller.texte, /^Demande transmise le 10\/12\/2026 à 11:29 — .*seulement à contact@groupe-profero\.com/);
  assert.equal(emails.suiviEnvois({ confirmation_erreur: emails.RAISONS_ENVOI.limite24h }).confirmation.ton, "neutre", "limite 24 h : pas une panne");
  const jsx = lire("src/Invest/opportunites/DemandesOpportunite.jsx");
  assert.ok(jsx.includes('import { suiviEnvois } from "./emailsDemande.js";') && jsx.includes("<SuiviEnvois d={d} />"));
  assert.match(lire("src/Invest/opportunites/demandesSupabase.js"), /from\(TABLE\)\.select\("\*"\)\.eq\("opportunite_id"/, "les colonnes de suivi sont lues sans les nommer : absentes = non suivi");
});

// ─── 10. Envoi Resend (module serveur) ──────────────────────────────────────
test("10. envoiResend : clé absente → aucun appel ; minuterie ; aucune donnée de la réponse brute renvoyée", async () => {
  const r = fauxResend();
  assert.deepEqual(await envoyerResend({ cle: "", fetch: r.f, message: { from: "a", to: ["b"], subject: "s", html: "h" } }), { ok: false, code: "cle" });
  assert.equal(r.appels.length, 0);
  const lent = await envoyerResend({ cle: "k", delaiMs: 20, fetch: (u, init) => new Promise((_, ko) => init.signal.addEventListener("abort", () => ko(new Error("abort")))), message: { from: "a", to: ["b"], subject: "s", html: "h" } });
  assert.deepEqual(lent, { ok: false, code: "injoignable" });
  const refus = await envoyerResend({ cle: "k", fetch: fauxResend("refus").f, message: { from: "a", to: ["b"], subject: "s", html: "h" } });
  assert.deepEqual(refus, { ok: false, code: "refus", statut: 500 });
});

// ─── 11. Branchements et invariants ─────────────────────────────────────────
test("11. module pur, adresse contact@ définie une fois, /api/send-email ni appelé ni modifié, route branchée, 11 fonctions Vercel", () => {
  const pur = lire("src/Invest/opportunites/emailsDemande.mjs").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*/gm, "");
  // Chemins d'import retirés : le modèle unique des e-mails clients vit dans supabase/functions/_partage (module pur, tâche 14b).
  assert.ok(!/supabase|Date\.now|new Date\(\)|Math\.random|fetch\(|require\(|process\.env/.test(pur.replace(/from\s+"[^"]+"/g, "")), "module pur");
  assert.deepEqual([...pur.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["../ficheClientInvestisseur.mjs", "./supports/carteConseiller.mjs", "./supports/lieuPublic.mjs", "./canalLien.mjs", "../../../supabase/functions/_partage/emailClientModele.mjs"], "tâche 7 réseaux : + la liste fermée des provenances (module pur) ; tâche 14b portail : + le modèle unique des e-mails clients (module pur)");
  assert.equal(lire("src/Invest/opportunites/emailsDemande.js").trim(), 'export * from "./emailsDemande.mjs";');
  assert.equal((pur.match(/contact@groupe-profero\.com/g) || []).length, 1, "une seule définition");
  for (const f of ["api/_lib/opportuniteEmails.js", "api/_lib/envoiResend.js", "api/_lib/opportuniteInteret.js", "api/_lib/opportuniteInteretRoute.js"]) {
    const src = lire(f).replace(/\/\/[^\n]*/g, "");
    assert.equal(src.includes("contact@groupe-profero.com"), false, `${f} : pas de copie de l'adresse`);
    assert.equal(/\/api\/send-email/.test(src), false, `${f} : n'appelle pas /api/send-email`);
  }
  assert.match(lire("api/_lib/opportuniteInteretRoute.js"), /emails: await import\("\.\.\/\.\.\/src\/Invest\/opportunites\/emailsDemande\.mjs"\)/);
  assert.match(lire("api/_lib/opportuniteInteretRoute.js"), /emails: deps\.emails/);
  assert.match(lire("api/_lib/opportuniteEmails.js"), /process\.env\.RESEND_KEY/);
  assert.match(lire("api/_lib/opportuniteEmails.js"), /process\.env\.RESEND_FROM/);
  assert.equal(/opportuniteEmails|envoiResend/.test(lire("api/send-email.js")), false, "send-email.js inchangé");
  const fonctions = readdirSync(join(racine, "api")).filter((f) => !f.startsWith("_") && /\.(js|mjs|cjs|ts)$/.test(f));
  assert.equal(fonctions.length, 11, "aucune fonction Vercel ajoutée");
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes("j.message === MESSAGE_MERCI_CONFIRMATION ? MESSAGE_MERCI_CONFIRMATION : MESSAGE_MERCI"), "la phrase n'apparaît que si le serveur l'a dite");
  assert.equal(demande.MESSAGE_MERCI_CONFIRMATION, "Merci, nous revenons vers vous. Un e-mail de confirmation vous a été envoyé.");
});

// ─── 11b. Tâche 3l réseaux : carte du conseiller retirée de la publication ───
test("11b. carte du conseiller décochée (tâche 3l) : demande interne au conseiller + copie contact@ ; confirmation avec coordonnées générales ; adresse interne jamais publique", async () => {
  const GENERALES = { nom: "Équipe Profero Invest", telephone: "01 23 45 67 89", email: CONTACT, whatsapp: "", lien_rdv: "", photo: "", source: "general" };
  const col = { ...colonne(), coordonnees: GENERALES, informations: { financement: true, logements: true, carte_ville: true, points_forts: true, projet: true, conseiller: false } };
  const donnees = { contact_interne: { email: CONSEILLER }, prix_negocie: 123456 };
  const { r, resend } = await envoyer({ col, donnees, avecContactInterne: true });
  assert.equal(r.statut, 200);
  const i = interneDe(resend.appels), c = confirmationDe(resend.appels);
  assert.deepEqual(i.corps.to, [CONSEILLER], "la demande part au conseiller");
  assert.deepEqual(i.corps.cc, [CONTACT], "copie contact@groupe-profero.com");
  assert.equal(JSON.stringify(c.corps).includes(CONSEILLER), false, "confirmation : aucune adresse du conseiller");
  assert.equal(JSON.stringify(c.corps).includes("Camille Fictive"), false, "confirmation : pas la carte du conseiller");
  assert.ok(c.corps.html.includes("01 23 45 67 89"), "confirmation : coordonnées générales");
  // Lecture serveur : même requête et même client que la lecture de la version ; l'adresse interne n'entre jamais dans la réponse publique.
  const journal = [];
  const l = await lirePagePublique({ jeton: JETON, admin: fausseBase(col, donnees, journal), aujourdhui: "2026-12-10", mod: pagePublique, sansPhotos: true, avecContactInterne: true });
  assert.deepEqual(l.contactInterne, { email: CONSEILLER });
  assert.equal(JSON.stringify(l.reponse).includes(CONSEILLER), false);
  assert.deepEqual(journal.filter((j) => j.table === "invest_opportunite_versions").map((j) => j.cols), ["donnees_publiques,validee_le,valide_jusquau,contact_interne:donnees->contact_interne"], "une seule clé de donnees, jamais donnees entier");
  const publique = await lirePagePublique({ jeton: JETON, admin: fausseBase(col, donnees), aujourdhui: "2026-12-10", mod: pagePublique, sansPhotos: true });
  assert.equal("contactInterne" in publique, false, "lecture publique : rien de plus");
  // Adresse interne hors @groupe-profero.com : ignorée → adresse publiée (ici contact@ seul).
  const hors = await envoyer({ col, donnees: { contact_interne: { email: "camille@gmail.example" } }, avecContactInterne: true });
  assert.deepEqual(interneDe(hors.resend.appels).corps.to, [CONTACT]);
  // Version validée avant la tâche 3l (pas de contact_interne) : comportement actuel, carte figée publiée.
  const avant = await envoyer({ avecContactInterne: true });
  assert.deepEqual(interneDe(avant.resend.appels).corps.to, [CONSEILLER]);
  assert.deepEqual(interneDe(avant.resend.appels).corps.cc, [CONTACT]);
  // La route du formulaire demande l'adresse interne pour un envoi (POST) seulement.
  assert.match(lire("api/_lib/opportuniteInteretRoute.js"), /avecContactInterne: req\.method === "POST"/);
});

test("12. migration additive (4 colonnes nullable), la plus récente, sans policy ni fonction ; retour arrière ; journal ; workflow", () => {
  const dossier = readdirSync(join(racine, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
  const nom = "20261210150000_invest_opportunite_demandes_suivi_emails.sql";
  assert.ok(dossier.includes(nom)); assert.ok(dossier.filter((f) => f <= "20261210120000_zzz").length === dossier.indexOf(nom), "horodatée après les migrations existantes à sa création");
  const sql = lire(`supabase/migrations/${nom}`).replace(/--[^\n]*/g, "").toLowerCase();
  for (const col of ["confirmation_envoyee_le timestamptz", "confirmation_erreur     text", "notification_envoyee_le timestamptz", "notification_erreur     text"]) assert.ok(sql.includes(`add column if not exists ${col}`), col);
  assert.equal((sql.match(/add column/g) || []).length, 4);
  assert.ok(!/policy|function|trigger|security|grant|revoke|drop|update |delete|insert|not null|default|rename|create table/.test(sql), "purement additif");
  assert.equal((sql.match(/alter table/g) || []).length, 1); assert.ok(sql.includes("alter table public.invest_opportunite_demandes"));
  const rb = lire("sql/202612_invest_opportunite_demandes_suivi_emails_rollback.sql");
  for (const col of ["confirmation_envoyee_le", "confirmation_erreur", "notification_envoyee_le", "notification_erreur"]) assert.ok(rb.includes(`drop column if exists ${col}`), col);
  // Les colonnes écrites par le serveur sont exactement celles de la migration.
  for (const col of ["confirmation_envoyee_le", "confirmation_erreur", "notification_envoyee_le", "notification_erreur"]) assert.ok(lire("api/_lib/opportuniteEmails.js").includes(`${col}:`), col);
  // Journal des mises à jour : entrée du 10/12 juste après l'entrée Plan v2 « contraintes ».
  const j = lire("src/Renovation/journalMaj.js");
  const iC = j.indexOf("Plan v2 : saisie des contraintes"), iN = j.indexOf("Opportunités : e-mail de confirmation au prospect");
  assert.ok(iC > 0 && iN > iC, "entrée présente après « contraintes »");
  assert.ok(!/titre:/.test(j.slice(iC + 40, iN - 200)), "immédiatement après");
  assert.match(j.slice(iN - 200, iN), /date: "2026-12-10"/);
  assert.match(lire(".github/workflows/verify-invest-opportunites-emails-demande.yml"), /node scripts\/verif-invest-opportunites-emails-demande\.mjs/);
});

let echecs = 0;
for (const [nom, fn] of cas) { try { await fn(); console.log(`  ✔ ${nom}`); } catch (e) { echecs++; console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); } }
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes (exemple issu des tests, données fictives)`);
process.exit(echecs ? 1 : 0);
