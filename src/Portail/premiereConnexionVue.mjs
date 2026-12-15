// src/Portail/premiereConnexionVue.mjs — arrivée par le lien de l'e-mail d'invitation et création du mot de
// passe de l'espace client Profero Invest (/espace-client). Lancement du portail, tâche 5b.
//
// Le client appuie sur « Créer mon mot de passe » dans l'e-mail (tâche 5a) :
//   /espace-client?token_hash=…&type=invite     (première invitation)
//   /espace-client?token_hash=…&type=recovery   (nouveau lien, compte déjà créé)
// Supabase peut aussi ramener une erreur dans l'adresse : #error=…&error_code=…&error_description=…
//
// Ce module décide de ce que voit le client, et traduit TOUTES les erreurs de l'authentification
// en phrases claires, en français, avec une issue (nouveau lien auprès du conseiller, adresse
// contact@groupe-profero.com, connexion si le mot de passe existe déjà). Jamais un message technique
// de Supabase, jamais un écran vide.
//
// Le lien est personnel, à usage unique et valable une durée limitée : cette durée est réglée dans
// Supabase (décision de Matthieu) et n'est écrite nulle part ici. Le texte la lit dans la constante
// partagée DUREE_LIEN_INVITATION (supabase/functions/_partage/dureeLienPortail.mjs, reflet du réglage
// Supabase de Matthieu du 15/12/2026), la même que l'e-mail d'invitation (tâche 5c).
//
// Module PUR : aucun accès réseau, aucune horloge, aucun stockage, aucun effet de bord. Les erreurs
// arrivent en paramètre, telles que rendues par supabase-js ({ name, status, code, message, reasons }).
// Façade front : premiereConnexionVue.js.
import { EMAIL_CONTACT_PROFERO_INVEST, lienEmailAide } from "./connexionVue.mjs";
import { MOT_DE_PASSE_MIN } from "./portailVue.mjs";
import { DUREE_LIEN_INVITATION } from "../../supabase/functions/_partage/dureeLienPortail.mjs";

export const TYPES_LIEN = Object.freeze(["invite", "recovery"]);

/** Objet proposé quand le client écrit à Profero depuis un écran d'erreur du lien (rien ne part tout seul). */
export const OBJET_AIDE_LIEN = "Espace client : mon lien pour créer mon mot de passe ne fonctionne pas";

/** Bloc « Besoin d'un nouveau lien ? » commun à tous les écrans d'erreur. */
export const AIDE_LIEN = Object.freeze({
  titre: "Besoin d'un nouveau lien ?",
  texte: "Votre conseiller Profero peut vous en envoyer un nouveau. Vous pouvez aussi écrire à Profero Invest :",
  email: EMAIL_CONTACT_PROFERO_INVEST,
  lien: lienEmailAide(EMAIL_CONTACT_PROFERO_INVEST, OBJET_AIDE_LIEN),
});

const params = (brut, prefixe) => {
  try {
    const s = String(brut || "");
    return new URLSearchParams(s.startsWith(prefixe) ? s.slice(1) : s);
  } catch { return new URLSearchParams(""); }
};

/**
 * Ce que l'adresse apporte à l'ouverture de la page.
 * @param {string} search  window.location.search
 * @param {string} hash    window.location.hash
 * @returns {{ etat: "aucun" }
 *   | { etat: "lien", tokenHash: string, type: "invite"|"recovery" }
 *   | { etat: "incomplet" }                       lien reconnu mais coupé ou abîmé (copié en partie)
 *   | { etat: "erreur", cas: string }}            erreur renvoyée par Supabase dans l'adresse
 */
export function lireArrivee(search, hash) {
  const q = params(search, "?");
  const h = params(hash, "#");
  const code = h.get("error_code") || q.get("error_code");
  const erreur = [h.get("error"), q.get("error"), h.get("error_description"), q.get("error_description")].filter(Boolean).join(" ");
  if (code || erreur) return { etat: "erreur", cas: casDepuisCode(code, erreur) };
  const tokenHash = (q.get("token_hash") || "").trim();
  const typeBrut = q.get("type");
  const type = (typeBrut || "").trim().toLowerCase();
  if (!q.has("token_hash") && typeBrut === null) return { etat: "aucun" };
  if (!tokenHash || !TYPES_LIEN.includes(type)) return { etat: "incomplet" };
  return { etat: "lien", tokenHash, type };
}

/** Faut-il retirer quelque chose de la barre d'adresse ? (jeton, ou erreur ramenée par Supabase) */
export const adresseANettoyer = (arrivee) => !!arrivee && arrivee.etat !== "aucun";

/**
 * Le jeton semble-t-il coupé ? Les jetons des e-mails d'invitation sont 56 caractères hexadécimaux.
 * Sert seulement à CHOISIR le message après un refus de Supabase : on ne refuse jamais un lien
 * nous-mêmes sur ce critère (Supabase reste seul juge).
 */
export function lienSembleTronque(tokenHash) {
  const t = String(tokenHash || "");
  return /^[0-9a-f]+$/i.test(t) && t.length < 56;
}

/** Empreinte courte du jeton (FNV-1a 32 bits) : le jeton lui-même n'est jamais mémorisé. */
export function empreinteLien(tokenHash) {
  let h = 0x811c9dc5;
  for (const c of String(tokenHash || "")) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
export const PREFIXE_MEMOIRE_LIEN = "profero-portail-lien:";
export const cleMemoireLien = (tokenHash) => `${PREFIXE_MEMOIRE_LIEN}${empreinteLien(tokenHash)}`;

/** Valeur mémorisée sur le téléphone pour un lien : « ouvert » (vérifié) puis « cree » (mot de passe créé). */
export const valeurMemoireLien = (etape, compte) => JSON.stringify({ etape, compte: compte || null });
/** Lecture tolérante : toute valeur illisible vaut « rien de mémorisé ». */
export function lireMemoireLien(lecture) {
  if (!lecture || !lecture.ok || typeof lecture.valeur !== "string") return null;
  try {
    const v = JSON.parse(lecture.valeur);
    return v && (v.etape === "ouvert" || v.etape === "cree") ? { etape: v.etape, compte: typeof v.compte === "string" ? v.compte : null } : null;
  } catch { return null; }
}

/**
 * Décision à l'arrivée, avant tout appel à Supabase.
 * @param arrivee        lireArrivee(…)
 * @param memoire        lireMemoireLien(…) pour ce lien, ou null
 * @param session        { id, email } du compte déjà connecté sur ce téléphone, ou null
 * @returns { action: "normal" }                      pas de lien : parcours habituel
 *        | { action: "ecran", cas }                  écran d'erreur, sans appel à Supabase
 *        | { action: "motdepasse" }                  lien déjà vérifié sur ce téléphone, même compte : on reprend
 *        | { action: "autreCompte", email }          un compte est déjà connecté : le client choisit
 *        | { action: "verifier" }                    vérifier le lien auprès de Supabase
 */
export function decisionArrivee({ arrivee, memoire = null, session = null } = {}) {
  if (!arrivee || arrivee.etat === "aucun") return { action: "normal" };
  if (arrivee.etat === "incomplet") return { action: "ecran", cas: "incomplet" };
  if (arrivee.etat === "erreur") return { action: "ecran", cas: arrivee.cas };
  if (memoire?.etape === "cree") return { action: "ecran", cas: "deja_utilise" };
  if (memoire?.etape === "ouvert" && session?.id && session.id === memoire.compte) return { action: "motdepasse" };
  if (session?.id) return { action: "autreCompte", email: session.email || "" };
  return { action: "verifier" };
}

// ── Traduction des erreurs de l'authentification ────────────────────────────

const RE_ACCES_REFUSE = /Accès Profero refusé/i; // refus du contrôle d'accès de la base (compte non client)

function casDepuisCode(code, erreur) {
  switch (code) {
    case "otp_expired": case "flow_state_expired": case "flow_state_not_found": return "expire_ou_utilise";
    case "over_request_rate_limit": case "over_email_send_rate_limit": return "trop_essais";
    case "user_banned": return "acces_ferme";
    case "request_timeout": case "hook_timeout": case "hook_timeout_after_retry": return "indisponible";
    default: break;
  }
  if (RE_ACCES_REFUSE.test(String(erreur || ""))) return "acces_ferme";
  if (/access_denied|expired|invalid/i.test(String(erreur || ""))) return "expire_ou_utilise";
  return "inconnu";
}

const estReseau = (e) => e?.name === "AuthRetryableFetchError" && !(Number(e.status) > 0);
const estIndisponible = (e) => e?.name === "AuthRetryableFetchError" && Number(e.status) >= 500;

/**
 * Erreur de la vérification du lien (verifyOtp) → cas d'écran.
 * @param error       erreur rendue par supabase-js (ou objet équivalent)
 * @param tokenHash   le jeton essayé (sert à reconnaître un lien coupé)
 * @param enLigne     le téléphone se dit-il connecté à internet ? (navigator.onLine)
 */
export function casErreurLien(error, { tokenHash = "", enLigne = true } = {}) {
  if (!error) return "inconnu";
  if (RE_ACCES_REFUSE.test(String(error.message || ""))) return "acces_ferme";
  if (estReseau(error) || enLigne === false) return "reseau";
  if (estIndisponible(error)) return "indisponible";
  if (Number(error.status) === 429) return "trop_essais";
  const cas = casDepuisCode(error.code, "");
  if (cas === "expire_ou_utilise" || (Number(error.status) === 403 && cas === "inconnu")) return lienSembleTronque(tokenHash) ? "incomplet" : "expire_ou_utilise";
  if (cas !== "inconnu") return cas;
  if (Number(error.status) === 400 || error.code === "validation_failed") return "incomplet";
  return "inconnu";
}

/**
 * Erreur de l'enregistrement du mot de passe (updateUser) → { cas, raisons }.
 * cas : faible | identique | session_expiree | reseau | indisponible | trop_essais | acces_ferme | inconnu
 */
export function casErreurMotDePasse(error, { enLigne = true } = {}) {
  if (!error) return { cas: "inconnu", raisons: [] };
  if (RE_ACCES_REFUSE.test(String(error.message || ""))) return { cas: "acces_ferme", raisons: [] };
  if (estReseau(error) || enLigne === false) return { cas: "reseau", raisons: [] };
  if (estIndisponible(error)) return { cas: "indisponible", raisons: [] };
  if (error.name === "AuthWeakPasswordError" || error.code === "weak_password")
    return { cas: "faible", raisons: Array.isArray(error.reasons) ? error.reasons.filter((r) => typeof r === "string") : [] };
  if (error.code === "same_password") return { cas: "identique", raisons: [] };
  if (Number(error.status) === 429 || error.code === "over_request_rate_limit") return { cas: "trop_essais", raisons: [] };
  if (error.code === "user_banned") return { cas: "acces_ferme", raisons: [] };
  if (error.name === "AuthSessionMissingError" || ["session_not_found", "session_expired", "bad_jwt", "reauthentication_needed", "user_not_found"].includes(error.code)
    || [401, 403].includes(Number(error.status))) return { cas: "session_expiree", raisons: [] };
  return { cas: "inconnu", raisons: [] };
}

// ── Textes des écrans ───────────────────────────────────────────────────────

/**
 * Écran affiché quand le lien ne peut pas servir. Toujours : un titre, une explication, une issue.
 * actions : "connexion" (aller à la connexion), "espace" (aller à mon espace), "reessayer" (même lien, gardé en mémoire).
 * aide : afficher le bloc « Besoin d'un nouveau lien ? » (conseiller + contact@groupe-profero.com).
 * @param cas
 * @param options.session        un compte est-il déjà connecté sur ce téléphone ? (lien déjà utilisé : « Aller à mon espace »)
 * @param options.peutReessayer  le jeton est-il encore en mémoire ? Sinon « Réessayer » devient « Aller à la connexion ».
 */
export function ecranLien(cas, { session = false, peutReessayer = true } = {}) {
  const e = ecranBrut(cas, session);
  if (e.principal.action === "reessayer" && !peutReessayer) return { ...e, principal: { action: "connexion", texte: "Aller à la connexion" }, aide: true };
  return e;
}

function ecranBrut(cas, session) {
  const connexion = { action: "connexion", texte: "Aller à la connexion" };
  const dejaCree = "Vous avez déjà créé votre mot de passe ? Connectez-vous directement.";
  switch (cas) {
    case "expire_ou_utilise": return {
      titre: "Ce lien n'est plus valable",
      texte: `Pour votre sécurité, ce lien est personnel : il ne sert qu'une seule fois et reste valable ${DUREE_LIEN_INVITATION}. Il a expiré, ou il a déjà servi.`,
      complement: dejaCree, principal: connexion, aide: true };
    case "deja_utilise": return session
      ? { titre: "Ce lien a déjà servi", texte: "Votre mot de passe a déjà été créé avec ce lien, et vous êtes connecté sur ce téléphone.",
        complement: "", principal: { action: "espace", texte: "Aller à mon espace" }, aide: false }
      : { titre: "Ce lien a déjà servi", texte: "Votre mot de passe a déjà été créé avec ce lien. Connectez-vous avec votre adresse e-mail et ce mot de passe.",
        complement: "Mot de passe oublié ? Votre conseiller peut vous envoyer un nouveau lien.", principal: connexion, aide: true };
    case "incomplet": return {
      titre: "Ce lien est incomplet",
      texte: "Il semble avoir été coupé ou abîmé, par exemple s'il a été copié en partie. Revenez à l'e-mail de Profero Invest et appuyez directement sur le bouton « Créer mon mot de passe ».",
      complement: dejaCree, principal: connexion, aide: true };
    case "reseau": return {
      titre: "Connexion internet interrompue",
      texte: "Nous n'avons pas pu vérifier votre lien. Vérifiez que votre téléphone est connecté à internet (Wi-Fi ou réseau mobile), puis réessayez.",
      complement: "Si la page a été fermée, appuyez de nouveau sur le bouton de l'e-mail : votre lien n'a pas encore servi.",
      principal: { action: "reessayer", texte: "Réessayer" }, aide: false };
    case "indisponible": return {
      titre: "Service momentanément indisponible",
      texte: "Nous n'avons pas pu vérifier votre lien pour le moment. Réessayez dans quelques minutes.",
      complement: "", principal: { action: "reessayer", texte: "Réessayer" }, aide: true };
    case "trop_essais": return {
      titre: "Trop de tentatives",
      texte: "Pour votre sécurité, patientez quelques minutes avant de réessayer.",
      complement: "", principal: { action: "reessayer", texte: "Réessayer" }, aide: true };
    case "acces_ferme": return {
      titre: "Votre accès n'est pas ouvert",
      texte: "Votre accès à l'espace client n'est pas ou plus ouvert. Votre conseiller Profero peut vous aider.",
      complement: "", principal: connexion, aide: true };
    case "session_expiree": return {
      titre: "Le délai pour créer votre mot de passe est dépassé",
      texte: "Pour votre sécurité, la création du mot de passe doit se faire dans un temps limité après l'ouverture du lien. Votre mot de passe n'a pas été enregistré.",
      complement: dejaCree, principal: connexion, aide: true };
    default: return {
      titre: "Nous n'avons pas pu vérifier votre lien",
      texte: "Une erreur inattendue est survenue. Réessayez dans un instant.",
      complement: dejaCree, principal: { action: "reessayer", texte: "Réessayer" }, aide: true };
  }
}

/** Écran « ce téléphone est déjà connecté » (avant d'utiliser le lien, qui ne sert qu'une fois). */
export function ecranAutreCompte(email) {
  const qui = String(email || "").trim();
  return {
    titre: "Ce téléphone est déjà connecté",
    texte: qui
      ? `Vous êtes connecté avec l'adresse ${qui}. Le lien que vous venez d'ouvrir sert à créer le mot de passe d'un espace client Profero Invest.`
      : "Un compte est déjà connecté sur ce téléphone. Le lien que vous venez d'ouvrir sert à créer le mot de passe d'un espace client Profero Invest.",
    utiliser: "Utiliser mon lien",
    utiliserDetail: qui ? `Ce téléphone sera déconnecté de ${qui}.` : "Le compte actuel sera déconnecté de ce téléphone.",
    rester: qui ? `Rester connecté avec ${qui}` : "Rester sur le compte actuel",
  };
}

/** Textes de l'écran de création du mot de passe, selon le lien (invitation ou nouveau lien). */
export function textesCreation(type) {
  const nouveau = type === "recovery";
  return {
    surtitre: "Votre espace client",
    titre: nouveau ? "Choisissez un nouveau mot de passe" : "Créez votre mot de passe",
    intro: nouveau
      ? "Votre lien est vérifié. Choisissez un nouveau mot de passe : il remplace l'ancien et vous servira à revenir dans votre espace."
      : "Bienvenue chez Profero Invest. Votre lien est vérifié : il ne reste qu'à choisir votre mot de passe. Il vous servira à revenir dans votre espace quand vous le souhaitez.",
    compte: "Votre adresse de connexion",
    champ: nouveau ? "Nouveau mot de passe" : "Mot de passe",
    confirmation: "Confirmez le mot de passe",
    bouton: "Enregistrer mon mot de passe",
    boutonEnCours: "Enregistrement…",
  };
}

/** Écran de confirmation, juste après l'enregistrement. */
export function textesConfirmation(type, email) {
  const qui = String(email || "").trim();
  return {
    titre: type === "recovery" ? "Votre nouveau mot de passe est enregistré" : "Votre mot de passe est créé",
    texte: qui
      ? `Pour revenir dans votre espace, il vous suffira de votre adresse ${qui} et de ce mot de passe.`
      : "Pour revenir dans votre espace, il vous suffira de votre adresse e-mail et de ce mot de passe.",
    bouton: "Découvrir mon espace",
  };
}

/** Conseil affiché avant la saisie. */
export const CONSEIL_MOT_DE_PASSE = "Conseil : une courte phrase facile à retenir, que vous n'utilisez nulle part ailleurs.";

/**
 * Règles du mot de passe, affichées AVANT la saisie et cochées au fil de la frappe.
 * Seule la longueur minimale est connue de l'application ; une exigence supplémentaire du service
 * de sécurité est traduite après l'envoi (messageMotDePasse, cas « faible »).
 */
export function reglesMotDePasse(mdp, confirmation) {
  const m = String(mdp || "");
  const c = String(confirmation || "");
  return [
    { cle: "longueur", texte: `Au moins ${MOT_DE_PASSE_MIN} caractères`, ok: m.length >= MOT_DE_PASSE_MIN },
    { cle: "identiques", texte: "Les deux saisies sont identiques", ok: m.length > 0 && c.length > 0 && m === c },
  ];
}

/** Contrôle avant envoi : message clair, ou "" si le mot de passe peut être envoyé. */
export function controleAvantEnvoi(mdp, confirmation) {
  const m = String(mdp || "");
  if (!m) return "Choisissez un mot de passe.";
  if (m.length < MOT_DE_PASSE_MIN) return `Votre mot de passe est trop court : il doit contenir au moins ${MOT_DE_PASSE_MIN} caractères (vous en avez saisi ${m.length}).`;
  if (!String(confirmation || "")) return "Saisissez une deuxième fois votre mot de passe dans « Confirmez le mot de passe ».";
  if (m !== confirmation) return "Les deux mots de passe ne sont pas identiques. Saisissez-les à nouveau ; le bouton « Afficher » vous permet de les vérifier.";
  return "";
}

const RAISONS_FAIBLE = {
  length: "Il est trop court pour notre service de sécurité : allongez-le.",
  characters: "Mélangez des lettres minuscules et majuscules, des chiffres et un symbole (par exemple ! ou ?).",
  pwned: "Il fait partie des mots de passe déjà piratés et connus sur internet : choisissez-en un autre, que vous n'utilisez nulle part ailleurs.",
};

/** Message affiché sous le formulaire quand l'enregistrement échoue (le formulaire garde la saisie). */
export function messageMotDePasse({ cas, raisons = [] } = {}) {
  switch (cas) {
    case "faible": {
      const details = [...new Set(raisons)].map((r) => RAISONS_FAIBLE[r]).filter(Boolean);
      return `Ce mot de passe n'est pas assez sûr. ${details.length ? details.join(" ") : "Choisissez-en un plus long, avec des chiffres et des lettres."}`;
    }
    case "identique": return "C'est déjà votre mot de passe actuel. Choisissez-en un nouveau, ou connectez-vous avec celui-ci.";
    case "reseau": return "La connexion internet a été interrompue : votre mot de passe n'a pas été enregistré. Vérifiez votre réseau, puis appuyez de nouveau sur « Enregistrer mon mot de passe ».";
    case "indisponible": return "Le service est momentanément indisponible : votre mot de passe n'a pas été enregistré. Réessayez dans quelques minutes.";
    case "trop_essais": return "Trop de tentatives : patientez quelques minutes, puis réessayez.";
    case "acces_ferme": return "Votre accès à l'espace client n'est pas ou plus ouvert. Votre conseiller Profero peut vous aider.";
    default: return "Votre mot de passe n'a pas pu être enregistré. Réessayez dans un instant ; si cela continue, demandez un nouveau lien à votre conseiller.";
  }
}

/** Un échec d'enregistrement qui oblige à demander un nouveau lien (le formulaire ne peut plus servir). */
export const casMotDePasseVersEcran = (cas) => (cas === "session_expiree" ? "session_expiree" : null);
