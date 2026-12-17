// Vérification de la première connexion de l'espace client Profero Invest : arrivée par le lien de l'e-mail
// d'invitation, création du mot de passe, erreurs (lancement du portail, tâche 5b).
//
//   node scripts/verif-portail-premiere-connexion.mjs
//
// Contrôle sans réseau, sans base et sans dépendance : module pur premiereConnexionVue.mjs et lecture du code
// des écrans. Aucun appel à Supabase, aucun vrai jeton, aucun compte, aucun e-mail. On vérifie :
//   - le lien de l'e-mail (tâche 5a) est reconnu ; un lien coupé ou abîmé, une erreur ramenée par Supabase
//     dans l'adresse (#error=…&error_code=…) donnent chacun un écran clair ;
//   - chaque erreur connue de l'authentification (lien expiré, déjà utilisé, réseau coupé, service
//     indisponible, trop d'essais, accès fermé, mot de passe trop faible, identique, délai dépassé) est
//     traduite en français, avec une issue ; jamais un message technique en anglais ;
//   - un compte déjà connecté sur le téléphone n'est jamais remplacé sans que le client le choisisse ;
//   - le jeton est retiré de la barre d'adresse avant toute vérification et n'est jamais mémorisé (empreinte
//     seulement) ;
//   - les règles du mot de passe sont affichées avant la saisie.
// Exemples issus des tests, données fictives.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  lireArrivee, adresseANettoyer, lienSembleTronque, empreinteLien, cleMemoireLien, PREFIXE_MEMOIRE_LIEN,
  valeurMemoireLien, lireMemoireLien, decisionArrivee, casErreurLien, casErreurMotDePasse, casMotDePasseVersEcran,
  ecranLien, ecranAutreCompte, textesCreation, textesConfirmation, reglesMotDePasse, controleAvantEnvoi,
  messageMotDePasse, CONSEIL_MOT_DE_PASSE, AIDE_LIEN, OBJET_AIDE_LIEN,
} from "../src/Portail/premiereConnexionVue.mjs";
import { EMAIL_CONTACT_PROFERO_INVEST } from "../src/Portail/connexionVue.mjs";
import { MOT_DE_PASSE_MIN } from "../src/Portail/portailVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";
import { lienPortail } from "../supabase/functions/portail-inviter-client/invitation.mjs";
import { DUREE_LIEN_INVITATION, DUREE_LIEN_SECONDES } from "../supabase/functions/_partage/dureeLienPortail.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const PORTAIL = sansCommentaires(lire("src/Portail/PortailClient.jsx"));
const MEMOIRE = sansCommentaires(lire("src/Portail/memoireLien.js"));
const MODULE = lire("src/Portail/premiereConnexionVue.mjs");
const DUREE = lire("supabase/functions/_partage/dureeLienPortail.mjs");
const cas = [];
const test = (n, f) => cas.push([n, f]);

const JETON = "a".repeat(56); // jeton fictif, même forme que ceux des e-mails (56 caractères hexadécimaux)
const COUPE = "a".repeat(30);
// Erreurs telles que les rend supabase-js 2.x (mêmes champs : name, status, code, reasons, message).
const E = {
  expire: { name: "AuthApiError", status: 403, code: "otp_expired", message: "Email link is invalid or has expired" },
  reseau: { name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" },
  indispo: { name: "AuthRetryableFetchError", status: 503, message: "Service Unavailable" },
  quota: { name: "AuthApiError", status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" },
  hook: { name: "AuthApiError", status: 422, code: "unexpected_failure", message: "Accès Profero refusé : compte non lié" },
  banni: { name: "AuthApiError", status: 400, code: "user_banned", message: "User is banned" },
  validation: { name: "AuthApiError", status: 400, code: "validation_failed", message: "Verify requires a token_hash" },
  faible: { name: "AuthWeakPasswordError", status: 422, code: "weak_password", reasons: ["characters", "pwned"], message: "Password is known to be weak and easy to guess" },
  identique: { name: "AuthApiError", status: 422, code: "same_password", message: "New password should be different from the old password." },
  sansSession: { name: "AuthSessionMissingError", status: 400, message: "Auth session missing!" },
  jwt: { name: "AuthApiError", status: 401, code: "bad_jwt", message: "invalid JWT" },
  inconnue: { name: "AuthUnknownError", message: "Unexpected token < in JSON" },
};

// Aucun texte montré au client ne contient de jargon technique ni d'anglais de l'authentification.
const TECHNIQUE = /supabase|token|otp|jwt|session|expired|invalid|error|failed|hash|auth\b|api\b|code \d|http|\bnull\b|undefined/i;
const propre = (t, ou) => {
  assert.ok(typeof t === "string" && t.trim().length > 0, `${ou} : texte vide`);
  assert.ok(!TECHNIQUE.test(t), `${ou} : jargon technique « ${t} »`);
  assert.deepEqual(motsInterditsTrouves(t), [], `${ou} : mots interdits`);
};

// ── Arrivée par le lien ─────────────────────────────────────────────────────
test("1. le lien de l'e-mail d'invitation (5a) est reconnu, invitation comme nouveau lien", () => {
  for (const type of ["invite", "recovery"]) {
    const u = new URL(lienPortail("https://appli.exemple", JETON, type));
    assert.equal(u.pathname, "/espace-client");
    assert.deepEqual(lireArrivee(u.search, u.hash), { etat: "lien", tokenHash: JETON, type });
  }
  assert.deepEqual(lireArrivee(`?token_hash=${JETON}&type=INVITE`, ""), { etat: "lien", tokenHash: JETON, type: "invite" }, "majuscules tolérées");
  assert.deepEqual(lireArrivee(`?token_hash=%20${JETON}%20&type=invite`, ""), { etat: "lien", tokenHash: JETON, type: "invite" }, "espaces retirés");
  assert.deepEqual(lireArrivee("", ""), { etat: "aucun" });
  assert.deepEqual(lireArrivee("?utm=x", "#haut"), { etat: "aucun" }, "adresse ordinaire : parcours habituel");
  assert.equal(adresseANettoyer({ etat: "aucun" }), false);
});
test("2. lien coupé ou abîmé (copié en partie) : écran « incomplet », sans appel à Supabase", () => {
  for (const s of ["?token_hash=" + JETON, "?token_hash=" + JETON + "&type=", "?token_hash=&type=invite", "?type=invite", "?token_hash=" + JETON + "&type=magiclink", "?token_hash=" + JETON + "&ty"])
    assert.deepEqual(lireArrivee(s, ""), { etat: "incomplet" }, s);
  assert.deepEqual(decisionArrivee({ arrivee: { etat: "incomplet" } }), { action: "ecran", cas: "incomplet" });
  assert.equal(adresseANettoyer({ etat: "incomplet" }), true, "même un lien abîmé est retiré de l'adresse");
});
test("3. erreur ramenée par Supabase dans l'adresse (#error=…&error_code=…) : traduite, retirée de l'adresse", () => {
  const h = "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";
  assert.deepEqual(lireArrivee("", h), { etat: "erreur", cas: "expire_ou_utilise" });
  assert.deepEqual(lireArrivee("?error=access_denied&error_description=Email+link+is+invalid", ""), { etat: "erreur", cas: "expire_ou_utilise" });
  assert.deepEqual(lireArrivee("", "#error=server_error&error_code=over_request_rate_limit"), { etat: "erreur", cas: "trop_essais" });
  assert.deepEqual(lireArrivee("", "#error=server_error&error_description=Acc%C3%A8s+Profero+refus%C3%A9"), { etat: "erreur", cas: "acces_ferme" });
  assert.deepEqual(lireArrivee("", "#error=server_error&error_code=autre_chose"), { etat: "erreur", cas: "inconnu" });
  assert.deepEqual(lireArrivee(`?token_hash=${JETON}&type=invite`, "#error=access_denied&error_code=otp_expired"), { etat: "erreur", cas: "expire_ou_utilise" }, "l'erreur l'emporte");
  assert.equal(adresseANettoyer(lireArrivee("", h)), true);
});

// ── Décision avant tout appel ───────────────────────────────────────────────
test("4. décision : lien déjà servi sur ce téléphone, reprise, autre compte connecté, vérification", () => {
  const lien = { etat: "lien", tokenHash: JETON, type: "invite" };
  assert.deepEqual(decisionArrivee({ arrivee: lien }), { action: "verifier" });
  assert.deepEqual(decisionArrivee({ arrivee: lien, memoire: { etape: "cree", compte: "c1" } }), { action: "ecran", cas: "deja_utilise" });
  assert.deepEqual(decisionArrivee({ arrivee: lien, memoire: { etape: "cree", compte: "c1" }, session: { id: "c1" } }), { action: "ecran", cas: "deja_utilise" });
  assert.deepEqual(decisionArrivee({ arrivee: lien, memoire: { etape: "ouvert", compte: "c1" }, session: { id: "c1", email: "a@exemple.invalid" } }), { action: "motdepasse" }, "lien vérifié puis page fermée : on reprend");
  assert.deepEqual(decisionArrivee({ arrivee: lien, memoire: { etape: "ouvert", compte: "c1" } }), { action: "verifier" }, "sans la session du lien : Supabase juge");
  assert.deepEqual(decisionArrivee({ arrivee: lien, memoire: { etape: "ouvert", compte: "c1" }, session: { id: "c2", email: "b@exemple.invalid" } }), { action: "autreCompte", email: "b@exemple.invalid" });
  assert.deepEqual(decisionArrivee({ arrivee: lien, session: { id: "c2", email: "b@exemple.invalid" } }), { action: "autreCompte", email: "b@exemple.invalid" }, "un compte déjà connecté n'est jamais remplacé sans choix");
  assert.deepEqual(decisionArrivee({ arrivee: { etat: "aucun" }, session: { id: "c2" } }), { action: "normal" });
  assert.deepEqual(decisionArrivee({}), { action: "normal" });
});
test("5. mémoire du lien : empreinte seulement, jamais le jeton ; valeur illisible = rien de mémorisé", () => {
  assert.match(empreinteLien(JETON), /^[0-9a-f]{8}$/);
  assert.equal(empreinteLien(JETON), empreinteLien(JETON));
  assert.notEqual(empreinteLien(JETON), empreinteLien("b".repeat(56)));
  assert.equal(cleMemoireLien(JETON), PREFIXE_MEMOIRE_LIEN + empreinteLien(JETON));
  assert.ok(!cleMemoireLien(JETON).includes(JETON.slice(0, 12)), "le jeton n'apparaît pas dans la clé");
  assert.deepEqual(lireMemoireLien({ ok: true, valeur: valeurMemoireLien("cree", "c1") }), { etape: "cree", compte: "c1" });
  assert.deepEqual(lireMemoireLien({ ok: true, valeur: valeurMemoireLien("ouvert") }), { etape: "ouvert", compte: null });
  for (const l of [{ ok: false }, { ok: true, valeur: null }, { ok: true, valeur: "{" }, { ok: true, valeur: '{"etape":"autre"}' }, null])
    assert.equal(lireMemoireLien(l), null);
});

// ── Traduction des erreurs ──────────────────────────────────────────────────
test("6. erreurs de la vérification du lien : chaque cas connu a sa traduction", () => {
  assert.equal(casErreurLien(E.expire, { tokenHash: JETON }), "expire_ou_utilise");
  assert.equal(casErreurLien({ ...E.expire, code: undefined }, { tokenHash: JETON }), "expire_ou_utilise", "403 sans code");
  assert.equal(casErreurLien(E.expire, { tokenHash: COUPE }), "incomplet", "jeton refusé ET visiblement coupé");
  assert.equal(casErreurLien(E.validation, { tokenHash: JETON }), "incomplet");
  assert.equal(casErreurLien(E.reseau, { tokenHash: JETON }), "reseau");
  assert.equal(casErreurLien(E.expire, { tokenHash: JETON, enLigne: false }), "reseau", "téléphone hors ligne");
  assert.equal(casErreurLien(E.indispo, { tokenHash: JETON }), "indisponible");
  assert.equal(casErreurLien(E.quota, { tokenHash: JETON }), "trop_essais");
  assert.equal(casErreurLien(E.hook, { tokenHash: JETON }), "acces_ferme");
  assert.equal(casErreurLien({ ...E.indispo, message: "Accès Profero refusé" }, { tokenHash: JETON }), "acces_ferme", "refus de la base avant tout");
  assert.equal(casErreurLien(E.banni, { tokenHash: JETON }), "acces_ferme");
  assert.equal(casErreurLien(E.inconnue, { tokenHash: JETON }), "inconnu");
  assert.equal(casErreurLien(null), "inconnu", "réponse sans session ni erreur : jamais un écran vide");
  assert.equal(lienSembleTronque(COUPE), true);
  assert.equal(lienSembleTronque(JETON), false);
  assert.equal(lienSembleTronque("pkce_abc"), false, "autre forme : Supabase seul juge");
});
test("7. erreurs de l'enregistrement du mot de passe : faible, identique, délai dépassé, réseau…", () => {
  assert.deepEqual(casErreurMotDePasse(E.faible), { cas: "faible", raisons: ["characters", "pwned"] });
  assert.deepEqual(casErreurMotDePasse({ name: "AuthApiError", status: 422, code: "weak_password" }), { cas: "faible", raisons: [] });
  assert.equal(casErreurMotDePasse(E.identique).cas, "identique");
  assert.equal(casErreurMotDePasse(E.sansSession).cas, "session_expiree");
  assert.equal(casErreurMotDePasse(E.jwt).cas, "session_expiree");
  assert.equal(casErreurMotDePasse({ name: "AuthApiError", status: 403, code: "session_expired" }).cas, "session_expiree");
  assert.equal(casErreurMotDePasse(E.reseau).cas, "reseau");
  assert.equal(casErreurMotDePasse(E.identique, { enLigne: false }).cas, "reseau");
  assert.equal(casErreurMotDePasse(E.indispo).cas, "indisponible");
  assert.equal(casErreurMotDePasse(E.quota).cas, "trop_essais");
  assert.equal(casErreurMotDePasse(E.hook).cas, "acces_ferme");
  assert.equal(casErreurMotDePasse(E.inconnue).cas, "inconnu");
  assert.equal(casErreurMotDePasse(null).cas, "inconnu");
  assert.equal(casMotDePasseVersEcran("session_expiree"), "session_expiree", "délai dépassé : le formulaire ne peut plus servir, écran avec issue");
  for (const c of ["faible", "identique", "reseau", "indisponible", "trop_essais", "acces_ferme", "inconnu"]) assert.equal(casMotDePasseVersEcran(c), null);
});

// ── Textes ──────────────────────────────────────────────────────────────────
const CAS_LIEN = ["expire_ou_utilise", "deja_utilise", "incomplet", "reseau", "indisponible", "trop_essais", "acces_ferme", "session_expiree", "inconnu", "cas_jamais_vu"];
test("8. chaque écran d'erreur du lien : titre, explication, une issue ; français clair, vouvoiement, aucun jargon", () => {
  for (const c of CAS_LIEN) for (const session of [false, true]) for (const peutReessayer of [true, false]) {
    const e = ecranLien(c, { session, peutReessayer });
    const ou = `${c} (session ${session}, réessai ${peutReessayer})`;
    propre(e.titre, ou); propre(e.texte, ou);
    if (e.complement) propre(e.complement, ou);
    propre(e.principal.texte, ou);
    assert.ok(["connexion", "espace", "reessayer"].includes(e.principal.action), ou);
    if (!peutReessayer) assert.notEqual(e.principal.action, "reessayer", `${ou} : pas de « Réessayer » sans lien en mémoire`);
    assert.match(`${e.titre} ${e.texte} ${e.complement}`, /vous|votre|ce lien|patientez|réessayez/i, ou);
    // Une issue : nouveau lien (conseiller + adresse), ou réessayer (réseau), ou son espace.
    assert.ok(e.aide || e.principal.action !== "connexion", `${ou} : aller à la connexion seul ne suffit pas`);
  }
  assert.equal(ecranLien("expire_ou_utilise").titre, "Ce lien n'est plus valable");
  // Tâche 5c : la durée est dite (« reste valable 24 heures »), lue dans la constante partagée avec l'e-mail.
  assert.equal(ecranLien("expire_ou_utilise").texte, `Pour votre sécurité, ce lien est personnel : il ne sert qu'une seule fois et reste valable ${DUREE_LIEN_INVITATION}. Il a expiré, ou il a déjà servi.`);
  assert.match(ecranLien("expire_ou_utilise").complement, /déjà créé votre mot de passe/);
  assert.equal(ecranLien("expire_ou_utilise").principal.action, "connexion");
  assert.equal(ecranLien("deja_utilise", { session: true }).principal.action, "espace");
  assert.equal(ecranLien("reseau").principal.action, "reessayer");
  assert.ok(!/\d+\s*(heure|minute|jour|h\b)/i.test(MODULE.replace(/patientez quelques minutes|dans quelques minutes/g, "")), "durée du lien jamais écrite en dur (décision de Matthieu)");

  // La durée n'est écrite qu'à UN endroit : la constante partagée, reflet du réglage Supabase de Matthieu (15/12/2026).
  assert.match(MODULE, /^import \{ DUREE_LIEN_INVITATION \} from "\.\.\/\.\.\/supabase\/functions\/_partage\/dureeLienPortail\.mjs";$/m);
  assert.ok(!/\d+\s*(heure|minute|jour|h\b)|\b(une|deux|trois|vingt[- ]quatre)\s+(heure|jour)/i.test(MODULE.replace(/patientez quelques minutes|dans quelques minutes/g, "")), "ni en chiffres ni en lettres");
  assert.equal(DUREE_LIEN_INVITATION, "24 heures");
  assert.equal(DUREE_LIEN_SECONDES, 24 * 3600, "le texte et le réglage Supabase disent la même durée");
  assert.match(DUREE, /Matthieu du 15\/12\/2026/, "constante documentée comme reflet du réglage Supabase");
  assert.match(DUREE, /Email OTP Expiration/);
  assert.ok(!/\bimport\b/.test(DUREE.replace(/\/\/.*$/gm, "")), "constante sans aucun import");
  // Même durée dans l'e-mail d'invitation (fonction Edge et aperçu du bureau) : la constante, jamais une copie.
  const FN = lire("supabase/functions/portail-inviter-client/index.ts"), INV = lire("supabase/functions/portail-inviter-client/invitation.mjs");
  assert.equal((FN.match(/dureeValidite: DUREE_LIEN_INVITATION/g) || []).length, 2, "fonction Edge : essai avant création et vrai e-mail");
  assert.match(INV, /dureeValidite: DUREE_LIEN_INVITATION \}\)/, "aperçu du bureau");
  assert.equal((INV.match(/réponse sous 24 h ouvrées/g) || []).length, 1, "invitation : la seule mention de 24 h est l'engagement de réponse aux messages");
  for (const f of [FN, INV, lire("src/Portail/PortailClient.jsx"), lire("src/Portail/PortailEcran.jsx"), lire("src/Portail/connexionVue.mjs")]) {
    // « réponse sous 24 h ouvrées » est l'engagement de réponse aux MESSAGES (tâche 4k du projet lancement-portail-client,
    // décision de Matthieu du 17/12/2026), sans rapport avec la durée du lien : seule cette phrase exacte est tolérée.
    const sansEngagement = f.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/réponse sous 24 h ouvrées/g, "");
    assert.ok(!/24 heures|24 ?h\b|86 ?400/.test(sansEngagement), "aucune copie de la durée hors de la constante");
  }
});
test("9. issue : conseiller ou contact@groupe-profero.com (décision de Matthieu), rien ne part tout seul", () => {
  assert.equal(AIDE_LIEN.email, EMAIL_CONTACT_PROFERO_INVEST);
  assert.equal(EMAIL_CONTACT_PROFERO_INVEST, "contact@groupe-profero.com");
  assert.equal(AIDE_LIEN.lien, `mailto:contact@groupe-profero.com?subject=${encodeURIComponent(OBJET_AIDE_LIEN)}`);
  assert.match(AIDE_LIEN.texte, /conseiller/);
  propre(AIDE_LIEN.titre, "aide"); propre(AIDE_LIEN.texte, "aide");
});
test("10. compte déjà connecté : le client choisit, et sait ce qui se passe", () => {
  const e = ecranAutreCompte("autre@exemple.invalid");
  assert.match(e.texte, /autre@exemple\.invalid/);
  assert.match(e.utiliserDetail, /déconnecté de autre@exemple\.invalid/);
  assert.match(e.rester, /Rester connecté avec autre@exemple\.invalid/);
  const g = ecranAutreCompte("");
  for (const t of [g.titre, g.texte, g.utiliser, g.utiliserDetail, g.rester]) propre(t, "autre compte sans adresse");
});
test("11. création : « Créez votre mot de passe » / « Choisissez un nouveau mot de passe », puis confirmation", () => {
  assert.equal(textesCreation("invite").titre, "Créez votre mot de passe");
  assert.equal(textesCreation("recovery").titre, "Choisissez un nouveau mot de passe");
  for (const type of ["invite", "recovery", undefined]) {
    const t = textesCreation(type);
    for (const k of ["surtitre", "titre", "intro", "compte", "champ", "confirmation", "bouton", "boutonEnCours"]) propre(t[k], `${type} ${k}`);
    const c = textesConfirmation(type, "client@exemple.invalid");
    propre(c.titre, "confirmation"); propre(c.bouton, "confirmation");
    assert.match(c.texte, /client@exemple\.invalid/, "rappel de l'adresse de connexion");
    propre(textesConfirmation(type, "").texte, "confirmation sans adresse");
  }
  assert.equal(textesConfirmation("invite").bouton, "Découvrir mon espace");
});
test("12. règles du mot de passe affichées avant la saisie, cochées au fil de la frappe", () => {
  const vide = reglesMotDePasse("", "");
  assert.deepEqual(vide.map((r) => [r.cle, r.ok]), [["longueur", false], ["identiques", false]]);
  assert.equal(vide[0].texte, `Au moins ${MOT_DE_PASSE_MIN} caractères`);
  assert.deepEqual(reglesMotDePasse("1234567", "1234567").map((r) => r.ok), [false, true]);
  assert.deepEqual(reglesMotDePasse("12345678", "1234567").map((r) => r.ok), [true, false]);
  assert.deepEqual(reglesMotDePasse("12345678", "12345678").map((r) => r.ok), [true, true]);
  propre(CONSEIL_MOT_DE_PASSE, "conseil");
  assert.match(controleAvantEnvoi("", ""), /Choisissez un mot de passe/);
  assert.match(controleAvantEnvoi("1234567", "1234567"), /trop court.*au moins 8 caractères.*vous en avez saisi 7/);
  assert.match(controleAvantEnvoi("12345678", ""), /deuxième fois/);
  assert.match(controleAvantEnvoi("12345678", "12345679"), /ne sont pas identiques/);
  assert.equal(controleAvantEnvoi("12345678", "12345678"), "");
});
test("13. messages d'échec de l'enregistrement : français clair, la saisie n'est pas perdue", () => {
  for (const c of ["faible", "identique", "reseau", "indisponible", "trop_essais", "acces_ferme", "inconnu", "cas_jamais_vu"]) propre(messageMotDePasse({ cas: c }), c);
  assert.match(messageMotDePasse({ cas: "faible", raisons: ["pwned"] }), /déjà piratés/);
  assert.match(messageMotDePasse({ cas: "faible", raisons: ["characters"] }), /majuscules/);
  assert.match(messageMotDePasse({ cas: "faible", raisons: ["length", "length"] }), /^Ce mot de passe n'est pas assez sûr\. Il est trop court[^.]*\.$/);
  assert.match(messageMotDePasse({ cas: "faible", raisons: ["inconnue"] }), /plus long/);
  assert.match(messageMotDePasse({ cas: "reseau" }), /n'a pas été enregistré/);
});

// ── Écran (lecture du code) ─────────────────────────────────────────────────
test("14. le jeton est retiré de la barre d'adresse AVANT toute vérification, et n'est jamais mémorisé", () => {
  assert.match(PORTAIL, /const \[arrivee\] = useState\(\(\) => lireArrivee\(window\.location\.search, window\.location\.hash\)\)/);
  const effet = PORTAIL.slice(PORTAIL.indexOf("if (adresseANettoyer(arrivee)) {"), PORTAIL.indexOf("const deconnexion = useCallback"));
  assert.ok(effet.length > 0);
  const nettoie = effet.indexOf('window.history.replaceState({}, "", window.location.pathname);');
  assert.ok(nettoie > 0, "adresse nettoyée (chemin seul : ni jeton, ni erreur)");
  for (const appel of ["supabase.auth.getSession()", "verifierLien()"]) assert.ok(effet.indexOf(appel) > nettoie, `${appel} après le nettoyage`);
  assert.ok(/if \(!lienTraite\.current\) \{\s*lienTraite\.current = true;/.test(effet), "traité une seule fois");
  assert.equal((PORTAIL.match(/verifyOtp\(/g) || []).length, 1, "une seule vérification, dans verifierLien");
  assert.ok(/ecrireMemoireLien\(cleLien, /.test(PORTAIL) && !/ecrireMemoireLien\([^)]*tokenHash/.test(PORTAIL), "mémoire : empreinte seulement");
  assert.ok(!/sessionStorage|document\.cookie|console\.(log|info|warn|error)\([^)]*tokenHash/.test(PORTAIL));
  assert.ok(/window\.localStorage\.getItem\(cle\)/.test(MEMOIRE) && /window\.localStorage\.setItem\(cle, valeur\)/.test(MEMOIRE));
  assert.equal((MEMOIRE.match(/try \{/g) || []).length, 2, "lecture et écriture protégées : stockage refusé = jamais une panne");
});
test("15. aucun message de l'authentification n'est montré tel quel au client", () => {
  const blocs = ["function ChoixMotDePasse(", "function EcranLien(", "function EcranAutreCompte(", "export default function PortailClient("]
    .map((d) => { const i = PORTAIL.indexOf(d); assert.ok(i >= 0, d); return PORTAIL.slice(i, PORTAIL.indexOf("\n}\n", i)); });
  for (const b of blocs) assert.ok(!/\.message\b|error\.code|\.msg\b|error_description/.test(b), "aucun texte technique affiché");
  assert.ok(/casErreurLien\(error \|\| null, \{ tokenHash: arrivee\.tokenHash, enLigne: enLigne\(\) \}\)/.test(PORTAIL));
  assert.ok(/casErreurMotDePasse\(error, \{ enLigne: enLigne\(\) \}\)/.test(PORTAIL));
  assert.ok(/catch \(e\) \{ reponse = \{ data: null, error: e \}; \}/.test(PORTAIL), "vérification : une exception devient un écran, jamais une page blanche");
  assert.ok(/catch \(e\) \{ error = e; \}/.test(PORTAIL), "enregistrement : une exception devient un message");
});
test("16. compte déjà connecté : déconnecté de ce téléphone seulement, et seulement si le client le choisit", () => {
  const u = PORTAIL.match(/const utiliserLien = useCallback\([\s\S]*?\}, \[verifierLien\]\);/)[0];
  assert.ok(/signOut\(\{ scope: "local" \}\)/.test(u), "déconnexion de ce téléphone seulement");
  assert.ok(u.indexOf("signOut") < u.indexOf("verifierLien()"));
  assert.equal((PORTAIL.match(/signOut\(/g) || []).length, 2, "« Se déconnecter » et « Utiliser mon lien », rien d'autre");
  assert.ok(/<EcranAutreCompte [^\n]*onUtiliser=\{utiliserLien\} onRester=\{\(\) => decider\(sessionExistante\)\}/.test(PORTAIL));
  assert.ok(/event === "SIGNED_OUT" && !deconnexionVoulue\.current/.test(PORTAIL), "cette déconnexion-là ne renvoie pas à la connexion");
});
test("17. formulaire : règles avant les champs, liées aux champs, adresse de connexion rappelée, saisie gardée en cas d'échec", () => {
  const f = PORTAIL.slice(PORTAIL.indexOf("function ChoixMotDePasse("), PORTAIL.indexOf("function EcranLien("));
  assert.ok(f.indexOf('id="pc-regles"') > 0 && f.indexOf('id="pc-regles"') < f.indexOf('<ChampMotDePasse id="pc-nmdp"'), "règles affichées avant la saisie");
  assert.equal((f.match(/decritPar="pc-regles"/g) || []).length, 2, "règles lues par un lecteur d'écran sur les deux champs");
  assert.ok(/aria-describedby=\{decritPar\}/.test(PORTAIL));
  assert.ok(/autoComplete="username"/.test(f) && (f.match(/autoComplete="new-password"/g) || []).length === 2, "le téléphone propose d'enregistrer le mot de passe pour la bonne adresse");
  assert.ok(!/setMdp\(""\)|setConf\(""\)/.test(f), "la saisie n'est jamais effacée après une erreur");
  assert.ok(/if \(!enLigne\(\)\) \{ setErreur\(messageMotDePasse\(\{ cas: "reseau" \}\)\); return; \}/.test(f), "hors ligne : prévenu avant l'envoi");
  assert.ok(/ecrireMemoireLien\(cleLien, valeurMemoireLien\("cree"/.test(f));
  assert.ok(/onClick=\{\(\) => onTermine\(cree\.session\)\}/.test(f), "« Découvrir mon espace » ouvre l'espace (et la présentation 4f)");
  assert.ok(/onTermine=\{\(session\) => \{ setPremiereConnexion\(true\); decider\(session\); \}\}/.test(PORTAIL));
});
test("18. rien d'autre : aucun envoi d'e-mail, aucune invitation, aucune écriture en base depuis ces écrans", () => {
  assert.ok(!/resetPasswordForEmail|signInWithOtp|signUp\(|portail-inviter-client|admin\./.test(PORTAIL));
  const f = PORTAIL.slice(PORTAIL.indexOf("function ChoixMotDePasse("), PORTAIL.indexOf("async function telechargerDocument"));
  assert.ok(!/\.from\(|\.rpc\(|functions\.invoke/.test(f));
  assert.ok(!/supabase|fetch\(|import /.test(MEMOIRE));
});

let ok = 0;
for (const [n, f] of cas) {
  try { f(); ok++; console.log(`  ✓ ${n}`); }
  catch (e) { console.error(`  ✗ ${n}\n    ${e.message}`); process.exitCode = 1; }
}
console.log(`\n${ok}/${cas.length} contrôles conformes`);
